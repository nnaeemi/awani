// Launch-readiness checks (2026-12-23): one synthetic order followed from the
// bag to the shipped email, plus failures, duplicate notifications and email
// rendering. Test fixtures only: a fake Stripe, signed with a test secret, and
// a mailer that keeps messages in memory.

import { describe, expect, it } from 'vitest';
import { ordersCsv, planOrderEmail, productionEmail, shippedEmail } from '../src/admin.js';
import * as copy from '../src/copy.js';
import type { MailMessage, Mailer } from '../src/mailer.js';
import { confirmationEmail, orderAlertEmail, orderFromSession } from '../src/orders.js';
import { CATALOG, item, madeToOrderSession, paidSession, signedEvent, SITE, start } from './helpers.js';

const CONFIRMED_KIMONO = item('AWANI-KIMONO', {
  product: 'Kimono',
  name: 'Kimono',
  unitAmount: 36000,
  colors: { garment: ['Oat', 'Ivory'], confirmed: true },
  prices: { test: 'price_test_AWANI-KIMONO', live: null },
});
const LAUNCH_CATALOG = [...CATALOG.filter((i) => i.sku !== 'AWANI-KIMONO'), CONFIRMED_KIMONO];
const SESSION = 'cs_test_abcdefghij123';
const paidEvent = () => signedEvent('checkout.session.completed', { id: SESSION, metadata: { source: 'awani.earth' } });

describe('an order from bag to shipped (synthetic)', () => {
  it('prices the bag on the server, emails once, and walks through production and shipping', async () => {
    const { postJson, webhook, base, stripe, sent } = await start({ catalog: LAUNCH_CATALOG });

    // 1. Checkout: the browser's price is ignored, the color is kept.
    const res = await postJson('/checkout', {
      items: [
        { sku: 'AWANI-KIMONO', size: 'One Size', quantity: 1, garmentColor: 'Oat', price: 1 },
        { sku: 'AWANI-KIMONO', size: 'One Size', quantity: 1, garmentColor: 'Ivory' },
        { sku: 'AWANI-PANTS-V1', size: 'Medium (Waist 28-31)', quantity: 1 },
      ],
    });
    expect(res.status).toBe(200);
    const params = stripe.created[0];
    expect(params.line_items).toEqual([
      { price: 'price_test_AWANI-KIMONO', quantity: 2 },
      { price: 'price_test_AWANI-PANTS-V1', quantity: 1 },
    ]);
    expect(params.metadata).toMatchObject({ line_1: 'AWANI-KIMONO|One Size|Oat||1', line_2: 'AWANI-KIMONO|One Size|Ivory||1' });

    // 2. Stripe reports the payment: one alert, one confirmation.
    stripe.sessions.set(SESSION, madeToOrderSession());
    const { payload, header } = paidEvent();
    expect((await webhook(payload, header)).status).toBe(200);
    expect(sent.map((m) => m.to)).toEqual(['inbox@example.com', 'ana@example.com']);
    expect(sent[1].text).toContain('Kimono, Oat (One Size) x1: $360');
    expect(sent[1].text).toContain('Kimono, Ivory (One Size) x1: $360');

    // 3. The thank-you page sees the colors, and no address, email or phone.
    const summary = await (await fetch(`${base}/checkout/session/${SESSION}`)).json();
    expect(summary).toMatchObject({ paid: true, total: 87000 });
    expect(JSON.stringify(summary)).not.toMatch(/ana@example.com|Main St|5555550100/);

    // 4. Neema's CSV: one row per garment, colors in their own column.
    const order = orderFromSession(stripe.sessions.get(SESSION)!);
    const csv = ordersCsv([order]).trim().split('\r\n');
    expect(csv).toHaveLength(4);
    expect(csv[1]).toContain(',Oat,');
    expect(csv[2]).toContain(',Ivory,');

    // 5. "Being made", then "shipped": each once unless asked again.
    const opts = { from: 'AWANI <hello@example.com>', replyTo: 'inbox@example.com' };
    const made = planOrderEmail(order, 'production', opts);
    expect(made.ok).toBe(true);
    if (made.ok) await stripe.markPayment('pi_test_1', made.mark);
    const marked = orderFromSession(stripe.sessions.get(SESSION)!);
    expect(planOrderEmail(marked, 'production', opts)).toMatchObject({ ok: false });
    const shipped = planOrderEmail(marked, 'shipped', { ...opts, carrier: 'USPS', tracking: '9400 1000 0000 0000 0000 00' });
    expect(shipped).toMatchObject({ ok: true, mark: { awani_shipped: 'USPS 9400100000000000000000' } });

    // 6. A refunded order gets no further emails.
    const refunded = orderFromSession(
      madeToOrderSession({ payment_intent: { id: 'pi_test_1', object: 'payment_intent', metadata: {}, latest_charge: { refunded: true, amount_refunded: 87000 } } } as never),
    );
    expect(planOrderEmail(refunded, 'shipped', { ...opts, carrier: 'usps', tracking: '9400100000000000000000' })).toMatchObject({ ok: false });
  });
});

describe('failures and duplicate submission', () => {
  it('sends the emails once when Stripe delivers the same notification twice at the same time', async () => {
    const sent: MailMessage[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow: Mailer = {
      send: async (m) => {
        await gate;
        sent.push(m);
      },
    };
    const { webhook, stripe, events } = await start({ mailer: slow });
    stripe.sessions.set(SESSION, paidSession());
    const { payload, header } = paidEvent();

    const first = webhook(payload, header);
    // Let the first request reach the mailer before the second arrives.
    await new Promise((r) => setTimeout(r, 50));
    const second = await webhook(payload, header);
    expect(second.status).toBe(409);
    release();
    expect((await first).status).toBe(200);
    expect(sent).toHaveLength(2);

    // Stripe retries the refused copy later: nothing more is sent.
    expect((await webhook(payload, header)).status).toBe(200);
    expect(sent).toHaveLength(2);
    expect(events).toContain('webhook_duplicate_in_flight');
  });

  it('records a delayed payment that failed, and emails nobody', async () => {
    const { webhook, sent, events } = await start();
    const { payload, header } = signedEvent('checkout.session.async_payment_failed', { id: SESSION, metadata: { source: 'awani.earth' } });
    expect((await webhook(payload, header)).status).toBe(200);
    expect(sent).toHaveLength(0);
    expect(events).toEqual(['order_payment_failed']);
  });

  it('ignores a failed payment from another business', async () => {
    const { webhook, events } = await start();
    const { payload, header } = signedEvent('checkout.session.async_payment_failed', { id: SESSION, metadata: {} });
    expect((await webhook(payload, header)).status).toBe(200);
    expect(events).toEqual([]);
  });

  it('starts one Stripe checkout per request and refuses a bag Stripe would reject', async () => {
    const { postJson, stripe } = await start({ catalog: LAUNCH_CATALOG });
    const tooMany = await postJson('/checkout', { items: [{ sku: 'AWANI-PANTS-V1', size: 'Medium (Waist 28-31)', quantity: 6 }] });
    expect(tooMany.status).toBe(400);
    expect(stripe.created).toHaveLength(0);
  });

  it('refuses a checkout from another site before calling Stripe', async () => {
    const { postJson, stripe } = await start({ catalog: LAUNCH_CATALOG });
    const res = await postJson('/checkout', { items: [{ sku: 'AWANI-PANTS-V1', size: 'Medium (Waist 28-31)', quantity: 1 }] }, { Origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    expect(stripe.created).toHaveLength(0);
    expect(SITE).not.toBe('https://evil.example');
  });
});

describe('email rendering', () => {
  const hostile = madeToOrderSession({
    customer_details: { name: 'Ana "><img src=x onerror=alert(1)>\r\nBcc: x@evil.example', email: 'ana@example.com', phone: '+15555550100' },
    collected_information: {
      shipping_details: {
        name: '<script>alert(1)</script>',
        address: { line1: '1 Main St <b>', line2: null, city: 'Austin', state: 'TX', postal_code: '78701', country: 'US' },
      },
    },
  } as never);
  const order = orderFromSession(hostile);
  const mails = [
    confirmationEmail(order, 'AWANI <hello@example.com>', 'inbox@example.com'),
    orderAlertEmail(order, 'orders@example.com', 'AWANI <hello@example.com>'),
    productionEmail(order, 'AWANI <hello@example.com>', 'inbox@example.com'),
    shippedEmail(order, '9400100000000000000000', 'usps', 'AWANI <hello@example.com>', 'inbox@example.com'),
  ];

  it('escapes everything the customer typed in the HTML part', () => {
    for (const m of mails) {
      expect(m.html).not.toMatch(/<script|<img|<b>/i);
    }
    expect(mails[0].html).toContain('&lt;script&gt;');
  });

  it('keeps line breaks out of the subject line', () => {
    for (const m of mails) expect(m.subject).not.toMatch(/[\r\n]/);
  });

  it('has a plain-text part with the same order lines as the HTML', () => {
    for (const m of mails.filter((x) => x.to === 'ana@example.com')) {
      expect(m.text).toContain('Kimono, Oat (One Size)');
      expect(m.html).toContain('Kimono, Oat (One Size)');
    }
  });

  it('uses no em dashes in any customer email or server copy', () => {
    for (const m of mails) expect(`${m.subject}\n${m.text}\n${m.html}`).not.toContain('\u2014');
    expect(JSON.stringify(copy, (_k, v) => (typeof v === 'function' ? v('Ana') : v))).not.toContain('\u2014');
  });

  it('marks test-mode order alerts, so a test never reads as a real sale', () => {
    expect(mails[1].subject.startsWith('[TEST] ')).toBe(true);
    const live = orderAlertEmail(orderFromSession(madeToOrderSession({ livemode: true } as never)), 'o@example.com', 'AWANI <hello@example.com>');
    expect(live.subject.startsWith('[TEST]')).toBe(false);
  });
});
