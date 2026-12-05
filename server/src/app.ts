// The AWANI server's routes. Phase 2: a health check and the contact form.
// Phase 3 adds Stripe checkout here.

import express, { type ErrorRequestHandler, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Config } from './config.js';
import { checkContact, contactEmail } from './contact.js';
import type { Mailer } from './mailer.js';

export interface AppOptions {
  config: Config;
  mailer: Mailer;
  log?: (event: string, details?: Record<string, unknown>) => void;
  /** Contact messages allowed per visitor per window. */
  contactLimit?: { max: number; windowMs: number };
}

const defaultLog: NonNullable<AppOptions['log']> = (event, details) => {
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...details }));
};

export function createApp({ config, mailer, log = defaultLog, contactLimit }: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  // Render puts one proxy in front of the server. Trusting exactly one hop
  // gives each visitor's real address to the rate limit, and nothing more.
  app.set('trust proxy', 1);

  app.use(securityHeaders(config.production));
  app.use(cors(config.allowedOrigins));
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
