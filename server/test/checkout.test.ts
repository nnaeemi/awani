import { describe, expect, it } from 'vitest';
import { CATALOG_ITEMS, type CatalogItem } from '../src/catalog.generated.js';
import { checkBag, checkoutParams, compactItems, type CheckedLine } from '../src/checkout.js';
import { CATALOG as SITE_CATALOG } from '../../src/data/catalog.js';
import { CATALOG, config, item, KIMONO, madeToOrderSession, paidSession, signedEvent, SITE, start } from './helpers.js';

const poncho = { sku: 'AWANI-PONCHO-V1', size: 'One Size', quantity: 1 };
const pants = { sku: 'AWANI-PANTS-V1', size: 'Medium (Waist 28-31)', quantity: 2 };
const kimono = { sku: 'AWANI-KIMONO', size: 'One Size', quantity: 1, garmentColor: 'Oat', weaveColor: 'Sand' };

describe('the server catalog', () => {
  it('matches src/data/catalog.ts (run the sync script if this fails)', () => {
    const fromSite = SITE_CATALOG.flatMap((p): Pick<CatalogItem, 'sku' | 'unitAmount' | 'sizes' | 'name' | 'colors'>[] => {
      const m = p.madeToOrder;
      if (m) {
        const colors = { garment: m.garmentColors, weave: m.weaveColors, confirmed: m.colorsConfirmed };
        return [{ sku: p.sku, unitAmount: m.price, sizes: p.sizes, name: p.name, colors }];
      }
      return p.variants.map((v) => ({ sku: v.sku, unitAmount: v.price, sizes: p.sizes, name: v.variantName, colors: null }));
    });
    expect(CATALOG_ITEMS.map(({ sku, unitAmount, sizes, name, colors }) => ({ sku, unitAmount, sizes, name, colors }))).toEqual(fromSite);
  });

  it('sells Poncho and Kimono made to order, and Pants and Leather by option', () => {
    expect(CATALOG_ITEMS.filter((i) => i.colors).map((i) => i.sku)).toEqual(['AWANI-PONCHO', 'AWANI-KIMONO']);
    expect(CATALOG_ITEMS.filter((i) => !i.colors).every((i) => /^AWANI-(PANTS|LEATHER)-V\d$/.test(i.sku))).toBe(true);
  });

  it('keeps the prices Neema set', () => {
    const price = (prefix: string) => [...new Set(CATALOG_ITEMS.filter((i) => i.sku.startsWith(prefix)).map((i) => i.unitAmount))];
    expect(price('AWANI-PONCHO')).toEqual([32400]);
    expect(price('AWANI-KIMONO')).toEqual([36000]);
    expect(price('AWANI-PANTS')).toEqual([15000]);
    expect(price('AWANI-LEATHER')).toEqual([15000]);
  });
});

describe('bag checks', () => {
  it('accepts a normal bag and prices it from the catalog', () => {
    const r = checkBag({ items: [poncho, pants] }, CATALOG, 'test');
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') expect(r.lines.map((l) => [l.priceId, l.quantity])).toEqual([['price_test_AWANI-PONCHO-V1', 1], ['price_test_AWANI-PANTS-V1', 2]]);
  });

  it('ignores any price the browser sends', () => {
    const r = checkBag({ items: [{ ...poncho, price: 1, amount: 1, unitAmount: 1 }] }, CATALOG, 'test');
    expect(r.kind === 'ok' && r.lines[0].item.unitAmount).toBe(32400);
  });

  it('refuses unknown pieces, wrong sizes and odd quantities', () => {
    expect(checkBag({ items: [{ ...poncho, sku: 'AWANI-FAKE' }] }, CATALOG, 'test').kind).toBe('invalid');
    expect(checkBag({ items: [{ ...poncho, size: 'XL' }] }, CATALOG, 'test').kind).toBe('invalid');
    for (const quantity of [0, -1, 1.5, '2', 6, 1e9]) {
      expect(checkBag({ items: [{ ...poncho, quantity }] }, CATALOG, 'test').kind).toBe('invalid');
    }
  });

  it('refuses empty or oversized bags', () => {
    expect(checkBag({ items: [] }, CATALOG, 'test').kind).toBe('invalid');
    expect(checkBag({}, CATALOG, 'test').kind).toBe('invalid');
    expect(checkBag({ items: Array(11).fill(poncho) }, CATALOG, 'test').kind).toBe('invalid');
    // 5 + 5 + 1 = 11 pieces
    const big = [{ ...poncho, quantity: 5 }, { ...pants, quantity: 5 }, { sku: 'AWANI-KIMONO-V9', size: 'One Size', quantity: 1 }];
    expect(checkBag({ items: big }, CATALOG, 'test').kind).toBe('invalid');
  });

  it('adds up the same piece listed twice', () => {
    const r = checkBag({ items: [{ ...poncho, quantity: 3 }, { ...poncho, quantity: 2 }] }, CATALOG, 'test');
    expect(r.kind === 'ok' && r.lines).toHaveLength(1);
    expect(checkBag({ items: [{ ...poncho, quantity: 3 }, { ...poncho, quantity: 3 }] }, CATALOG, 'test').kind).toBe('invalid');
  });

  it('says checkout is not ready when Stripe prices are missing', () => {
    expect(checkBag({ items: [{ sku: 'AWANI-KIMONO-V9', size: 'One Size', quantity: 1 }] }, CATALOG, 'test')).toEqual({ kind: 'not_ready', skus: ['AWANI-KIMONO-V9'] });
    expect(checkBag({ items: [poncho] }, CATALOG, 'live').kind).toBe('not_ready');
  });
});

describe('made-to-order pieces', () => {
  it('records the two colors chosen', () => {
    const r = checkBag({ items: [kimono] }, CATALOG, 'test');
    expect(r.kind === 'ok' && r.lines[0].colors).toEqual({ garment: 'Oat', weave: 'Sand' });
  });

  it('needs both colors, each from its own list', () => {
    const { garmentColor: _g, ...noGarment } = kimono;
    const missing = checkBag({ items: [noGarment] }, CATALOG, 'test');
    expect(missing.kind === 'invalid' && missing.message).toMatch(/choose a garment color and a weave color for the kimono/);
    expect(checkBag({ items: [{ ...kimono, weaveColor: '' }] }, CATALOG, 'test').kind).toBe('invalid');
    expect(checkBag({ items: [{ ...kimono, garmentColor: 'Purple' }] }, CATALOG, 'test').kind).toBe('invalid');
    // A garment color is not a weave color.
    expect(checkBag({ items: [{ ...kimono, weaveColor: 'Oat' }] }, CATALOG, 'test').kind).toBe('invalid');
  });

  it('ignores colors sent for a piece sold by option', () => {
    const r = checkBag({ items: [{ ...poncho, garmentColor: 'Oat', weaveColor: 'Sand' }] }, CATALOG, 'test');
    expect(r.kind === 'ok' && r.lines[0].colors).toBeNull();
  });

  it('keeps different colors apart and adds up the same colors', () => {
    const r = checkBag({ items: [kimono, { ...kimono, garmentColor: 'Ivory' }, { ...kimono, quantity: 2 }] }, CATALOG, 'test');
    expect(r.kind === 'ok' && r.lines.map((l) => [l.colors?.garment, l.quantity])).toEqual([['Oat', 3], ['Ivory', 1]]);
  });

  it('refuses a live sale until the weavers confirm the colors', () => {
    expect(checkBag({ items: [kimono] }, CATALOG, 'live')).toEqual({ kind: 'not_ready', skus: ['AWANI-KIMONO'] });
    const confirmed = [{ ...KIMONO, colors: { ...KIMONO.colors!, confirmed: true } }];
    expect(checkBag({ items: [kimono] }, confirmed, 'live').kind).toBe('ok');
  });
});

describe('Stripe checkout for made-to-order pieces', () => {
  const r = checkBag({ items: [kimono, { ...kimono, garmentColor: 'Ivory', weaveColor: 'Brown' }, pants] }, CATALOG, 'test');
  if (r.kind !== 'ok') throw new Error('bag should be ok');
  const params = checkoutParams(r.lines, 'https://awani.earth');
  const note = () => {
    const submit = params.custom_text?.submit;
    return submit && typeof submit === 'object' ? submit.message : '';
  };

  it('puts the same garment on one Stripe line, whatever the colors', () => {
    expect(params.line_items).toEqual([{ price: 'price_test_AWANI-KIMONO', quantity: 2 }, { price: 'price_test_AWANI-PANTS-V1', quantity: 2 }]);
  });

  it('records every bag line, with colors, in the order metadata', () => {
    expect(params.metadata).toMatchObject({
      line_1: 'AWANI-KIMONO|One Size|Oat|Sand|1',
      line_2: 'AWANI-KIMONO|One Size|Ivory|Brown|1',
      line_3: 'AWANI-PANTS-V1|Medium (Waist 28-31)|||2',
      items: 'KIMONO/One Size/Oat+Sand x1; KIMONO/One Size/Ivory+Brown x1; PANTS-V1/Medium (Waist 28-31) x2',
    });
  });

  it('shows the colors on the payment page, before the care note', () => {
    expect(note()).toMatch(/^Your colors: Kimono, Oat with a Sand weave\. Kimono, Ivory with a Brown weave\. Made by hand/);
    expect(note()).not.toContain('—');
  });

  it('stays within Stripe limits with a full bag', () => {
    const full: CheckedLine[] = Array.from({ length: 10 }, () => ({
      item: KIMONO,
      priceId: 'price_test_AWANI-KIMONO',
      size: 'One Size',
      quantity: 1,
      colors: { garment: 'Chestnut', weave: 'Charcoal' },
    }));
    const p = checkoutParams(full, 'https://awani.earth');
    const submit = p.custom_text?.submit;
    expect(submit && typeof submit === 'object' ? submit.message.length : 0).toBeLessThanOrEqual(1200);
    expect(Object.keys(p.metadata ?? {}).length).toBeLessThanOrEqual(50);
    expect(Object.values(p.metadata ?? {}).every((v) => String(v).length <= 500)).toBe(true);
  });
});

describe('Stripe checkout settings', () => {
  const r = checkBag({ items: [poncho, pants] }, CATALOG, 'test');
  if (r.kind !== 'ok') throw new Error('bag should be ok');
  const params = checkoutParams(r.lines, 'https://awani.earth');

  it('uses Stripe prices, never amounts', () => {
    expect(params.line_items).toEqual([{ price: 'price_test_AWANI-PONCHO-V1', quantity: 1 }, { price: 'price_test_AWANI-PANTS-V1', quantity: 2 }]);
    expect(JSON.stringify(params)).not.toMatch(/unit_amount|price_data/);
  });

  it('ships to the US and Canada with no shipping line', () => {
    expect(params.shipping_address_collection).toEqual({ allowed_countries: ['US', 'CA'] });
    expect(params.shipping_options).toBeUndefined();
    expect(params.phone_number_collection).toEqual({ enabled: true });
  });

  it('labels the payment and keeps metadata short', () => {
    expect(params.payment_intent_data?.description).toBe('AWANI order');
    expect(params.metadata?.items).toBe('PONCHO-V1/One Size x1; PANTS-V1/Medium (Waist 28-31) x2');
    const many = Array.from({ length: 40 }, () => ({ item: item('AWANI-SOMETHING-LONG-V1', { sizes: ['A very long size name indeed'] }), size: 'A very long size name indeed', quantity: 5, colors: null }));
    expect(compactItems(many).length).toBeLessThanOrEqual(500);
  });

  it('returns to the site, not wherever the request came from', () => {
    expect(params.success_url).toBe('https://awani.earth/payment/success?session_id={CHECKOUT_SESSION_ID}');
    expect(params.cancel_url).toBe('https://awani.earth/?bag=canceled');
  });

  it('looks like AWANI on the shared Stripe account', () => {
    expect(params.branding_settings?.display_name).toBe('AWANI');
    expect(params.branding_settings?.logo).toEqual({ type: 'url', url: 'https://awani.earth/images/logo.png' });
    expect(params.payment_intent_data?.statement_descriptor_suffix).toBe('AWANI');
    expect(params.metadata?.source).toBe('awani.earth');
    expect(params.payment_intent_data?.metadata?.source).toBe('awani.earth');
  });

  it('shows a care note with no em dashes', () => {
    const submit = params.custom_text?.submit;
    const note = submit && typeof submit === 'object' ? submit.message : '';
    expect(note).toMatch(/Hand wash only/i);
    expect(note).toMatch(/Shipping is included/);
    expect(note).not.toContain('—');
    expect(note.length).toBeLessThanOrEqual(1200);
  });
});

describe('POST /checkout', () => {
  it('starts a Stripe checkout and returns its address', async () => {
    const { postJson, stripe, events } = await start();
    const res = await postJson('/checkout', { items: [poncho] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: 'https://checkout.stripe.com/c/pay/cs_test_new' });
    expect(stripe.created).toHaveLength(1);
    expect(stripe.created[0].success_url).toContain(SITE);
    expect(events).toEqual(['checkout_started']);
  });

  it('explains what is wrong with a bag', async () => {
    const { postJson, stripe } = await start();
    const res = await postJson('/checkout', { items: [{ ...poncho, size: 'XL' }] });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toMatch(/choose a size/);
    expect(stripe.created).toHaveLength(0);
  });

  it('says so when checkout is not set up', async () => {
    const { postJson } = await start();
    const res = await postJson('/checkout', { items: [{ sku: 'AWANI-KIMONO-V9', size: 'One Size', quantity: 1 }] });
    expect(res.status).toBe(503);
  });

  it('reports a Stripe failure', async () => {
    const { postJson, stripe, events } = await start();
    stripe.failCreate = true;
    const res = await postJson('/checkout', { items: [poncho] });
    expect(res.status).toBe(502);
    expect(events).toEqual(['checkout_failed']);
  });

  it('refuses other sites', async () => {
    const { postJson, stripe } = await start();
    const res = await postJson('/checkout', { items: [poncho] }, { Origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    expect(stripe.created).toHaveLength(0);
  });
});

describe('GET /checkout/session/:id', () => {
  it('returns only what the thank-you page needs', async () => {
    const { base, stripe } = await start();
    stripe.sessions.set('cs_test_abcdefghij123', paidSession());
    const res = await fetch(`${base}/checkout/session/cs_test_abcdefghij123`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      paid: true,
      total: 47400,
      currency: 'usd',
      items: [
        { name: 'Poncho - Option 1', size: 'One Size', quantity: 1, amount: 32400 },
        { name: 'Pants - Option 1', size: 'Medium (Waist 28-31)', quantity: 1, amount: 15000 },
      ],
    });
    expect(JSON.stringify(body)).not.toMatch(/ana@|Main St|555/);
  });

  it('includes the colors of made-to-order pieces', async () => {
    const { base, stripe } = await start();
    stripe.sessions.set('cs_test_abcdefghij123', madeToOrderSession());
    const body = await (await fetch(`${base}/checkout/session/cs_test_abcdefghij123`)).json();
    expect(body.items).toEqual([
      { name: 'Kimono', size: 'One Size', quantity: 1, amount: 36000, garmentColor: 'Oat', weaveColor: 'Sand' },
      { name: 'Kimono', size: 'One Size', quantity: 1, amount: 36000, garmentColor: 'Ivory', weaveColor: 'Brown' },
      { name: 'Pants - Option 1', size: 'Medium (Waist 28-31)', quantity: 1, amount: 15000 },
    ]);
  });

  it('refuses odd IDs and unknown sessions', async () => {
    const { base } = await start();
    expect((await fetch(`${base}/checkout/session/../../admin`)).status).toBe(404);
    expect((await fetch(`${base}/checkout/session/not-a-session`)).status).toBe(400);
    expect((await fetch(`${base}/checkout/session/cs_test_doesnotexist1`)).status).toBe(404);
  });
});

describe('POST /stripe/webhook', () => {
  it('turns a paid session into an order alert and a confirmation, once', async () => {
    const { webhook, stripe, sent, events } = await start({ cfg: config({ ORDERS_TO: 'orders@example.com' }) });
    stripe.sessions.set('cs_test_abcdefghij123', paidSession());
    const { payload, header } = signedEvent('checkout.session.completed', { id: 'cs_test_abcdefghij123', metadata: { source: 'awani.earth' } });

    const first = await webhook(payload, header);
    expect(first.status).toBe(200);
    expect(sent.map((m) => m.to)).toEqual(['orders@example.com', 'ana@example.com']);
    expect(sent[0].subject).toBe('[TEST] New order: $474, 2 pieces, from Ana <b>Quispe</b>');
    expect(sent[1].replyTo).toBe('inbox@example.com');
    expect(stripe.marks.map((m) => Object.keys(m.metadata)[0])).toEqual(['awani_order_alert', 'awani_confirmation']);

    // Stripe sends the same notification again: nobody is emailed twice.
    const again = await webhook(payload, header);
    expect(again.status).toBe(200);
    expect(sent).toHaveLength(2);
    expect(events.filter((e) => e === 'order_paid')).toHaveLength(2);
  });

  it('builds the order from Stripe, not from what the event says', async () => {
    const { webhook, stripe, sent } = await start();
    stripe.sessions.set('cs_test_abcdefghij123', paidSession());
    const { payload, header } = signedEvent('checkout.session.completed', { id: 'cs_test_abcdefghij123', metadata: { source: 'awani.earth' }, amount_total: 1, customer_details: { email: 'attacker@example.com' } });
    await webhook(payload, header);
    expect(sent.map((m) => m.to)).toContain('ana@example.com');
    expect(sent.map((m) => m.to)).not.toContain('attacker@example.com');
    expect(sent[0].text).toContain('Total: $474');
  });

  it('refuses unsigned or forged notifications', async () => {
    const { webhook, stripe, sent, events } = await start();
    stripe.sessions.set('cs_test_abcdefghij123', paidSession());
    const { payload, header } = signedEvent('checkout.session.completed', { id: 'cs_test_abcdefghij123', metadata: { source: 'awani.earth' } });
    expect((await webhook(payload)).status).toBe(400);
    expect((await webhook(payload.replace('cs_test', 'cs_TEST'), header)).status).toBe(400);
    expect((await webhook(payload, header.replace(/v1=[a-f0-9]+/, 'v1=' + '0'.repeat(64)))).status).toBe(400);
    expect(sent).toHaveLength(0);
    expect(events).toContain('webhook_bad_signature');
  });

  it('waits for delayed payments to arrive', async () => {
    const { webhook, stripe, sent, events } = await start();
    stripe.sessions.set('cs_test_abcdefghij123', paidSession({ payment_status: 'unpaid' }));
    const { payload, header } = signedEvent('checkout.session.completed', { id: 'cs_test_abcdefghij123', metadata: { source: 'awani.earth' } });
    expect((await webhook(payload, header)).status).toBe(200);
    expect(sent).toHaveLength(0);
    expect(events).toEqual(['order_not_paid_yet']);
  });

  it('acknowledges other events without doing anything', async () => {
    const { webhook, sent } = await start();
    const { payload, header } = signedEvent('checkout.session.expired', { id: 'cs_test_abcdefghij123', metadata: { source: 'awani.earth' } });
    expect((await webhook(payload, header)).status).toBe(200);
    expect(sent).toHaveLength(0);
  });

  it('asks Stripe to retry when an email fails, without re-sending what already went out', async () => {
    let calls = 0;
    const sent: string[] = [];
    const flaky = { send: async (m: { to: string }) => { calls++; if (calls === 2) throw new Error('smtp down'); sent.push(m.to); } };
    const { webhook, stripe } = await start({ mailer: flaky });
    stripe.sessions.set('cs_test_abcdefghij123', paidSession());
    const { payload, header } = signedEvent('checkout.session.completed', { id: 'cs_test_abcdefghij123', metadata: { source: 'awani.earth' } });
    expect((await webhook(payload, header)).status).toBe(500);
    expect((await webhook(payload, header)).status).toBe(200);
    expect(sent).toEqual(['inbox@example.com', 'ana@example.com']);
  });

  it('ignores sales from the other businesses on the same Stripe account', async () => {
    const { webhook, stripe, sent, events } = await start();
    const book = paidSession({ id: 'cs_test_bookorder12345', metadata: {} });
    stripe.sessions.set('cs_test_bookorder12345', book);
    // No AWANI mark on the event: ignored without even asking Stripe.
    const plain = signedEvent('checkout.session.completed', { id: 'cs_test_bookorder12345', metadata: {} });
    expect((await webhook(plain.payload, plain.header)).status).toBe(200);
    // A forged mark on the event still fails, because the order is read from Stripe.
    const forged = signedEvent('checkout.session.completed', { id: 'cs_test_bookorder12345', metadata: { source: 'awani.earth' } });
    expect((await webhook(forged.payload, forged.header)).status).toBe(200);
    expect(sent).toHaveLength(0);
    expect(stripe.marks).toHaveLength(0);
    expect(events).toEqual(['webhook_other_business', 'webhook_other_business']);
  });
});

describe('thank-you summary on a shared account', () => {
  it("won't show another business's order", async () => {
    const { base, stripe } = await start();
    stripe.sessions.set('cs_test_bookorder12345', paidSession({ id: 'cs_test_bookorder12345', metadata: {} }));
    expect((await fetch(`${base}/checkout/session/cs_test_bookorder12345`)).status).toBe(404);
  });
});
