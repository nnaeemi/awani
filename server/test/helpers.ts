import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import Stripe from 'stripe';
import { afterEach } from 'vitest';
import { createApp } from '../src/app.js';
import type { CatalogItem } from '../src/catalog.generated.js';
import { loadConfig, type Config } from '../src/config.js';
import type { MailMessage, Mailer } from '../src/mailer.js';
import type { CheckoutSession, CheckoutSessionParams, Payments } from '../src/payments.js';

export const SITE = 'http://localhost:3000';
export const WEBHOOK_SECRET = 'whsec_test_secret_for_tests';
export const BASE_ENV = {
  NODE_ENV: 'test',
  ALLOWED_ORIGINS: SITE,
  CONTACT_TO: 'inbox@example.com',
  MAIL_FROM: 'AWANI <hello@example.com>',
  STRIPE_SECRET_KEY: 'sk_test_fake',
  STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
};

export function config(overrides: Record<string, string> = {}): Config {
  const r = loadConfig({ ...BASE_ENV, ...overrides });
  if (!r.ok) throw new Error(r.problems.join('\n'));
  return r.config;
}

export function item(sku: string, overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    sku,
    name: `${sku} name`,
    product: 'Poncho',
    category: 'Ponchos and Kimonos',
    sizes: ['One Size'],
    unitAmount: 32400,
    currency: 'usd',
    image: '/images/poncho1.jpg',
    colors: null,
    prices: { test: `price_test_${sku}`, live: null },
    ...overrides,
  };
}

/** Made to order, with a live price but colors not yet confirmed. */
export const KIMONO = item('AWANI-KIMONO', {
  product: 'Kimono',
  name: 'Kimono',
  unitAmount: 36000,
  colors: { garment: ['Oat', 'Ivory'], weave: ['Sand', 'Brown'], confirmed: false },
  prices: { test: 'price_test_AWANI-KIMONO', live: 'price_live_AWANI-KIMONO' },
});

export const CATALOG: CatalogItem[] = [
  item('AWANI-PONCHO-V1'),
  item('AWANI-PANTS-V1', { product: 'Pants', name: 'Pants - Option 1', sizes: ['Medium (Waist 28-31)'], unitAmount: 15000 }),
  item('AWANI-KIMONO-V9', { product: 'Kimono', prices: { test: null, live: null } }),
  KIMONO,
];

const signer = new Stripe('sk_test_fake');

/** A signed webhook body, exactly as Stripe would send it. */
export function signedEvent(type: string, object: Record<string, unknown>) {
  const payload = JSON.stringify({ id: 'evt_test_1', object: 'event', type, data: { object } });
  const header = signer.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
  return { payload, header };
}

export function paidSession(overrides: Partial<CheckoutSession> = {}): CheckoutSession {
  return {
    id: 'cs_test_abcdefghij123',
    object: 'checkout.session',
    payment_status: 'paid',
    livemode: false,
    metadata: { source: 'awani.earth', items: 'PONCHO-V1/One Size x1; PANTS-V1/Medium (Waist 28-31) x1' },
    created: 1_780_000_000,
    currency: 'usd',
    amount_total: 47400,
    customer_details: { name: 'Ana <b>Quispe</b>', email: 'ana@example.com', phone: '+15555550100' },
    collected_information: {
      shipping_details: {
        name: 'Ana Quispe',
        address: { line1: '1 Main St', line2: null, city: 'Austin', state: 'TX', postal_code: '78701', country: 'US' },
      },
    },
    payment_intent: { id: 'pi_test_1', object: 'payment_intent', metadata: {} },
    line_items: {
      object: 'list',
      data: [
        {
          description: 'Poncho - Option 1',
          quantity: 1,
          amount_total: 32400,
          price: { product: { name: 'Poncho - Option 1', metadata: { sku: 'AWANI-PONCHO-V1', size: 'One Size' } } },
        },
        {
          description: 'Pants - Option 1',
          quantity: 1,
          amount_total: 15000,
          price: { product: { name: 'Pants - Option 1', metadata: { sku: 'AWANI-PANTS-V1', size: 'Medium (Waist 28-31)' } } },
        },
      ],
    },
    ...overrides,
  } as unknown as CheckoutSession;
}

/** Two kimonos in different colors (one Stripe line of 2) and one pants, as checkout.ts records them. */
export function madeToOrderSession(overrides: Partial<CheckoutSession> = {}): CheckoutSession {
  return paidSession({
    amount_total: 87000,
    metadata: {
      source: 'awani.earth',
      items: 'KIMONO/One Size/Oat+Sand x1; KIMONO/One Size/Ivory+Brown x1; PANTS-V1/Medium (Waist 28-31) x1',
      line_1: 'AWANI-KIMONO|One Size|Oat|Sand|1',
      line_2: 'AWANI-KIMONO|One Size|Ivory|Brown|1',
      line_3: 'AWANI-PANTS-V1|Medium (Waist 28-31)|||1',
    },
    line_items: {
      object: 'list',
      data: [
        {
          description: 'Kimono',
          quantity: 2,
          amount_total: 72000,
          price: { product: { name: 'Kimono', metadata: { sku: 'AWANI-KIMONO', size: 'One Size' } } },
        },
        {
          description: 'Pants - Option 1',
          quantity: 1,
          amount_total: 15000,
          price: { product: { name: 'Pants - Option 1', metadata: { sku: 'AWANI-PANTS-V1', size: 'Medium (Waist 28-31)' } } },
        },
      ],
    },
    ...overrides,
  } as unknown as Partial<CheckoutSession>);
}

export interface FakeStripe extends Payments {
  created: CheckoutSessionParams[];
  marks: { id: string; metadata: Record<string, string> }[];
  sessions: Map<string, CheckoutSession>;
  failCreate?: boolean;
}

export function fakeStripe(): FakeStripe {
  const fake: FakeStripe = {
    created: [],
    marks: [],
    sessions: new Map(),
    async createCheckoutSession(params) {
      if (fake.failCreate) throw new Error('Stripe is down');
      fake.created.push(params);
      return { id: 'cs_test_new', url: 'https://checkout.stripe.com/c/pay/cs_test_new' };
    },
    async getCheckoutSession(id) {
      const s = fake.sessions.get(id);
      if (!s) throw Object.assign(new Error('No such checkout.session'), { statusCode: 404 });
      return s;
    },
    async listCompletedSessions() {
      return [...fake.sessions.values()].map((s) => ({ id: s.id, metadata: (s.metadata ?? {}) as Record<string, string> }));
    },
    async markPayment(id, metadata) {
      fake.marks.push({ id, metadata });
      // Stripe keeps the metadata, so the next lookup sees it.
      for (const s of fake.sessions.values()) {
        const pi = s.payment_intent as { id: string; metadata: Record<string, string> } | null;
        if (pi && typeof pi === 'object' && pi.id === id) Object.assign(pi.metadata, metadata);
      }
    },
    verifyWebhook(rawBody, signature) {
      return signer.webhooks.constructEvent(rawBody, signature, WEBHOOK_SECRET);
    },
  };
  return fake;
}

const servers: Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

export async function start(opts: { mailer?: Mailer; max?: number; cfg?: Config; stripe?: FakeStripe; catalog?: CatalogItem[] } = {}) {
  const sent: MailMessage[] = [];
  const events: string[] = [];
  const stripe = opts.stripe ?? fakeStripe();
  const mailer: Mailer = opts.mailer ?? { send: async (m) => void sent.push(m) };
  const app = createApp({
    config: opts.cfg ?? config(),
    mailer,
    payments: stripe,
    catalog: opts.catalog ?? CATALOG,
    log: (e) => void events.push(e),
    contactLimit: { max: opts.max ?? 100, windowMs: 60_000 },
  });
  const server = app.listen(0);
  servers.push(server);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const postJson = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: SITE, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  const post = (body: unknown, headers: Record<string, string> = {}) => postJson('/contact', body, headers);
  const webhook = (payload: string, signature?: string) =>
    fetch(`${base}/stripe/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(signature ? { 'Stripe-Signature': signature } : {}) },
      body: payload,
    });
  return { base, post, postJson, webhook, sent, events, stripe };
}
