import { describe, expect, it } from 'vitest';
import { cleanTracking, csvCell, ordersCsv, orderStatus, planOrderEmail } from '../src/admin.js';
import { orderFromSession, type Order } from '../src/orders.js';
import { madeToOrderSession, paidSession } from './helpers.js';

const opts = { from: 'AWANI <hello@example.com>', replyTo: 'inbox@example.com' };

function order(overrides: Partial<Order> = {}, meta: Record<string, string> = {}): Order {
  const o = orderFromSession(paidSession());
  return { ...o, paymentMetadata: { ...meta }, ...overrides };
}

describe('CSV export', () => {
  it('has one row per garment line with what is needed to make and pack it', () => {
    const csv = ordersCsv([order()]);
    const [header, ...rows] = csv.trim().split('\r\n');
    expect(header.split(',')).toEqual(expect.arrayContaining(['Item', 'Garment color', 'Weave color', 'Order total', 'Shipped (tracking)']));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('cs_test_abcdefghij123');
    expect(rows[0]).toContain('Poncho - Option 1,,,One Size,1,AWANI-PONCHO-V1');
    expect(rows[1]).toContain('Pants - Option 1,,,Medium (Waist 28-31),1,AWANI-PANTS-V1');
    expect(rows[1]).toContain('1 Main St,Austin,TX,78701,US,$474');
    expect(rows[1]).toContain('https://dashboard.stripe.com/test/payments/pi_test_1');
  });

  it('lists the colors of made-to-order pieces, one row each', () => {
    const rows = ordersCsv([orderFromSession(madeToOrderSession())]).trim().split('\r\n').slice(1);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('Kimono,Oat,Sand,One Size,1,AWANI-KIMONO');
    expect(rows[1]).toContain('Kimono,Ivory,Brown,One Size,1,AWANI-KIMONO');
    expect(rows.every((r) => r.includes('$870'))).toBe(true);
  });

  it('quotes commas and quotes, and defuses spreadsheet formulas', () => {
    expect(csvCell('a, "b"')).toBe('"a, ""b"""');
    expect(csvCell('=HYPERLINK("http://evil")')).toBe(`"'=HYPERLINK(""http://evil"")"`);
    expect(csvCell('+1 555')).toBe("'+1 555");
    expect(csvCell(474)).toBe('474');
  });

  it('shows each order status', () => {
    expect(orderStatus(order())).toBe('Paid');
    expect(orderStatus(order({}, { awani_shipped: 'USPS 9400' }))).toBe('Shipped');
    expect(orderStatus(order({ refunded: 'full' }))).toBe('Refunded');
    expect(orderStatus(order({ refunded: 'partial' }))).toBe('Partly refunded');
    expect(orderStatus(order({ paid: false }))).toBe('Awaiting payment');
  });

  it('reads refunds from Stripe', () => {
    const refunded = paidSession({ payment_intent: { id: 'pi_1', metadata: {}, latest_charge: { refunded: true, amount_refunded: 47400 } } } as never);
    expect(orderFromSession(refunded).refunded).toBe('full');
    const partial = paidSession({ payment_intent: { id: 'pi_1', metadata: {}, latest_charge: { refunded: false, amount_refunded: 100 } } } as never);
    expect(orderFromSession(partial).refunded).toBe('partial');
  });
});

describe('update emails', () => {
  it('writes the "being made" email and marks it', () => {
    const plan = planOrderEmail(order(), 'production', opts);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.mail.to).toBe('ana@example.com');
    expect(plan.mail.subject).toBe('Your AWANI piece is being made');
    expect(plan.mail.text).toContain('Poncho - Option 1 (One Size) x1');
    expect(plan.mark).toEqual({ awani_production: 'sent' });
  });

  it('writes the shipped email with a tracking link', () => {
    const plan = planOrderEmail(order(), 'shipped', { ...opts, carrier: 'USPS', tracking: '9400 1000 0000 0000 0000 00' });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.mail.text).toContain('Tracking number (USPS): 9400100000000000000000');
    expect(plan.mail.html).toContain('href="https://tools.usps.com/go/TrackConfirmAction?tLabels=9400100000000000000000"');
    expect(plan.mark).toEqual({ awani_shipped: 'USPS 9400100000000000000000' });
  });

  it('never sends twice by accident', () => {
    expect(planOrderEmail(order({}, { awani_production: 'sent' }), 'production', opts)).toMatchObject({ ok: false });
    expect(planOrderEmail(order({}, { awani_production: 'sent' }), 'production', { ...opts, again: true }).ok).toBe(true);
    expect(planOrderEmail(order({}, { awani_shipped: 'UPS 1Z999' }), 'shipped', { ...opts, carrier: 'ups', tracking: '1Z999AA10123456784' })).toMatchObject({ ok: false });
  });

  it('refuses refunded, unpaid, other-business and email-less orders', () => {
    expect(planOrderEmail(order({ refunded: 'full' }), 'production', opts).ok).toBe(false);
    expect(planOrderEmail(order({ paid: false }), 'production', opts).ok).toBe(false);
    expect(planOrderEmail(order({ source: '' }), 'production', opts).ok).toBe(false);
    expect(planOrderEmail(order({ customer: { name: 'A', email: '', phone: '' } }), 'production', opts).ok).toBe(false);
  });

  it('needs a known carrier and a clean tracking number', () => {
    expect(planOrderEmail(order(), 'shipped', { ...opts, carrier: 'pigeon', tracking: '123456' }).ok).toBe(false);
    expect(planOrderEmail(order(), 'shipped', { ...opts, carrier: 'usps', tracking: '<script>' }).ok).toBe(false);
    expect(cleanTracking('1z 999 aa1')).toBe('1Z999AA1');
    expect(cleanTracking('abc')).toBeNull();
  });

  it('has no em dashes and escapes the customer name', () => {
    for (const stage of ['production', 'shipped'] as const) {
      const plan = planOrderEmail(order(), stage, { ...opts, carrier: 'canadapost', tracking: 'AB123456789CA' });
      if (!plan.ok) throw new Error(plan.reason);
      expect(plan.mail.text + plan.mail.html + plan.mail.subject).not.toContain('—');
      expect(plan.mail.html).not.toContain('<b>Quispe');
    }
  });
});
