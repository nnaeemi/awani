// The AWANI server's routes: a health check, the contact form, Stripe
// checkout, the thank-you page summary and Stripe's payment notifications.

import express, { type ErrorRequestHandler, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { CATALOG_ITEMS, type CatalogItem } from './catalog.generated.js';
import { checkBag, checkoutParams, ORDER_SOURCE } from './checkout.js';
import type { Config } from './config.js';
import { checkContact, contactEmail } from './contact.js';
import type { Mailer } from './mailer.js';
import { confirmationEmail, orderAlertEmail, orderFromSession } from './orders.js';
import type { Payments } from './payments.js';

export interface AppOptions {
  config: Config;
  mailer: Mailer;
  payments: Payments;
  /** Defaults to the generated catalog. */
  catalog?: CatalogItem[];
  log?: (event: string, details?: Record<string, unknown>) => void;
  /** Contact messages allowed per visitor per window. */
  contactLimit?: { max: number; windowMs: number };
}

const defaultLog: NonNullable<AppOptions['log']> = (event, details) => {
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...details }));
};

const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;
const PAID_EVENTS = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded']);
/** A delayed payment method (a bank debit, for example) that did not go through: nothing to make or ship. */
const FAILED_EVENT = 'checkout.session.async_payment_failed';

export function createApp({ config, mailer, payments, catalog = CATALOG_ITEMS, log = defaultLog, contactLimit }: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  // Render puts one proxy in front of the server. Trusting exactly one hop
  // gives each visitor's real address to the rate limit, and nothing more.
  app.set('trust proxy', 1);

  app.use(securityHeaders(config.production));
  app.use(cors(config.allowedOrigins));

  /** Paid sessions whose emails are being sent right now, in this server. */
  const inFlight = new Set<string>();

  // Stripe's payment notifications. Needs the raw body to check the
  // signature, so it comes before the JSON parser.
  app.post('/stripe/webhook', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
    const signature = req.get('stripe-signature');
    if (!signature || !Buffer.isBuffer(req.body)) {
      res.status(400).json({ error: 'missing_signature' });
      return;
    }
    let event;
    try {
      event = payments.verifyWebhook(req.body, signature);
    } catch {
      log('webhook_bad_signature');
      res.status(400).json({ error: 'bad_signature' });
      return;
    }
    const object = event.data.object as { id?: string; metadata?: Record<string, string> | null };
    const sessionId = object.id ?? '';
    if (event.type === FAILED_EVENT && object.metadata?.source === ORDER_SOURCE) {
      // No email went out for this order (emails wait for payment), so
      // there is nobody to correct. Keep a record for Neema's logs.
      log('order_payment_failed', { sessionId });
      res.json({ received: true });
      return;
    }
    if (!PAID_EVENTS.has(event.type)) {
      res.json({ received: true });
      return;
    }
    // The Stripe account is shared with other businesses (the books), so
    // their sales arrive here too. Leave them alone.
    if (object.metadata?.source !== ORDER_SOURCE) {
      log('webhook_other_business', { sessionId });
      res.json({ received: true });
      return;
    }
    // Stripe can deliver the same notification twice at once (a retry while
    // the first is still sending email). Only one may send; the other asks
    // Stripe to try again later, when the sent-email marks are in place.
    if (inFlight.has(sessionId)) {
      log('webhook_duplicate_in_flight', { sessionId });
      res.status(409).json({ error: 'already_processing' });
      return;
    }
    inFlight.add(sessionId);
    try {
      await handlePaidSession(sessionId);
      res.json({ received: true });
    } catch (error) {
      // Stripe retries failed notifications for up to three days.
      log('order_processing_failed', { sessionId, reason: error instanceof Error ? error.message : String(error) });
      res.status(500).json({ error: 'processing_failed' });
    } finally {
      inFlight.delete(sessionId);
    }
  });

  async function handlePaidSession(sessionId: string) {
    const order = orderFromSession(await payments.getCheckoutSession(sessionId));
    if (order.source !== ORDER_SOURCE) {
      log('webhook_other_business', { sessionId });
      return;
    }
    if (!order.paid) {
      // Delayed payment methods report again when the money arrives.
      log('order_not_paid_yet', { sessionId });
      return;
    }
    const pieces = order.lines.reduce((n, l) => n + l.quantity, 0);
    log('order_paid', { sessionId, total: order.total, pieces });
    // Remember each sent email on the Stripe payment, so a repeated
    // notification never emails anyone twice.
    const sent = { ...order.paymentMetadata };
    const markSent = async (key: string) => {
      sent[key] = 'sent';
      if (order.paymentIntentId) await payments.markPayment(order.paymentIntentId, { [key]: 'sent' });
    };
    if (sent.awani_order_alert !== 'sent') {
      await mailer.send(orderAlertEmail(order, config.ordersTo, config.mailFrom));
      await markSent('awani_order_alert');
      log('order_alert_sent', { sessionId });
    }
    if (sent.awani_confirmation !== 'sent') {
      if (order.customer.email) {
        await mailer.send(confirmationEmail(order, config.mailFrom, config.contactTo));
        await markSent('awani_confirmation');
        log('order_confirmation_sent', { sessionId });
      } else {
        log('order_without_email', { sessionId });
      }
    }
  }

  app.use(express.json({ limit: '16kb', type: 'application/json' }));

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  const limiter = rateLimit({
    windowMs: contactLimit?.windowMs ?? 15 * 60 * 1000,
    limit: contactLimit?.max ?? 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: 'too_many_requests', message: 'Too many messages. Please try again in a little while.' });
    },
  });

  app.post('/contact', limiter, async (req, res) => {
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'unsupported_media_type' });
      return;
    }
    const check = checkContact(req.body);
    if (check.kind === 'spam') {
      // Look like success, so the bot learns nothing.
      log('contact_spam_dropped');
      res.json({ ok: true });
      return;
    }
    if (check.kind === 'invalid') {
      res.status(400).json({ error: 'invalid', fields: check.errors });
      return;
    }
    try {
      await mailer.send(contactEmail(check.input, config.contactTo, config.mailFrom));
      log('contact_sent');
      res.json({ ok: true });
    } catch (error) {
      // Log the reason, never the visitor's message or address.
      log('contact_send_failed', { reason: error instanceof Error ? error.message : String(error) });
      res.status(502).json({ error: 'send_failed' });
    }
  });

  const checkoutLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: 'too_many_requests' });
    },
  });

  app.post('/checkout', checkoutLimiter, async (req, res) => {
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'unsupported_media_type' });
      return;
    }
    const check = checkBag(req.body, catalog, config.stripe.mode);
    if (check.kind === 'invalid') {
      res.status(400).json({ error: 'invalid', message: check.message });
      return;
    }
    if (check.kind === 'not_ready') {
      log('checkout_not_ready', { mode: config.stripe.mode, skus: check.skus });
      res.status(503).json({ error: 'checkout_not_ready' });
      return;
    }
    try {
      const session = await payments.createCheckoutSession(checkoutParams(check.lines, config.siteUrl));
      if (!session.url) throw new Error('Stripe returned no checkout address');
      log('checkout_started', { sessionId: session.id, pieces: check.lines.reduce((n, l) => n + l.quantity, 0) });
      res.json({ url: session.url });
    } catch (error) {
      log('checkout_failed', { reason: error instanceof Error ? error.message : String(error) });
      res.status(502).json({ error: 'checkout_failed' });
    }
  });

  // What the thank-you page shows: no address, email or phone.
  app.get('/checkout/session/:id', checkoutLimiter, async (req, res) => {
    const id = String(req.params.id);
    if (!SESSION_ID.test(id)) {
      res.status(400).json({ error: 'bad_session_id' });
      return;
    }
    try {
      const order = orderFromSession(await payments.getCheckoutSession(id));
      if (order.source !== ORDER_SOURCE) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      res.json({
        paid: order.paid,
        total: order.total,
        currency: order.currency,
        items: order.lines.map((l) => ({
          name: l.name,
          size: l.size,
          quantity: l.quantity,
          amount: l.amount,
          ...(l.colors ? { garmentColor: l.colors.garment } : {}),
        })),
      });
    } catch (error) {
      const missing = (error as { code?: string; statusCode?: number })?.statusCode === 404;
      if (!missing) log('session_lookup_failed', { reason: error instanceof Error ? error.message : String(error) });
      res.status(missing ? 404 : 502).json({ error: missing ? 'not_found' : 'lookup_failed' });
    }
  });

  app.use((_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    const status = typeof error?.status === 'number' && error.status >= 400 && error.status < 500 ? error.status : 500;
    if (status === 500) log('server_error', { reason: error instanceof Error ? error.message : String(error) });
    res.status(status).json({ error: status === 413 ? 'too_large' : status === 500 ? 'server_error' : 'bad_request' });
  };
  app.use(onError);

  return app;
}

function securityHeaders(production: boolean): RequestHandler {
  return (_req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'same-site',
      'Cache-Control': 'no-store',
    });
    if (production) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  };
}

/** Only the listed sites may call the server from a browser. */
function cors(allowed: string[]): RequestHandler {
  const allowedSet = new Set(allowed);
  return (req, res, next) => {
    const origin = req.headers.origin;
    res.vary('Origin');
    if (origin && allowedSet.has(origin)) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Access-Control-Allow-Methods', 'GET, POST');
      res.set('Access-Control-Allow-Headers', 'Content-Type');
      res.set('Access-Control-Max-Age', '600');
    } else if (origin && req.method !== 'GET') {
      // A browser on some other site: refuse before doing any work.
      res.status(403).json({ error: 'origin_not_allowed' });
      return;
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  };
}
