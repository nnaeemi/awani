import { describe, expect, it } from 'vitest';
import { confirmationEmail, money, orderAlertEmail, orderFromSession } from '../src/orders.js';
import { paidSession } from './helpers.js';

const order = orderFromSession(paidSession());

describe('orders from Stripe', () => {
  it('reads lines, customer and address from the session', () => {
    expect(order.paid).toBe(true);
    expect(order.total).toBe(47400);
    expect(order.lines.map((l) => [l.sku, l.size, l.quantity, l.amount])).toEqual([
      ['AWANI-PONCHO-V1', 'One Size', 1, 32400],
      ['AWANI-PANTS-V1', 'Medium (Waist 28-31)', 1, 15000],
    ]);
    expect(order.shipping?.lines).toEqual(['1 Main St', 'Austin TX 78701', 'US']);
    expect(order.paymentIntentId).toBe('pi_test_1');
  });

  it('dates the order when it was paid, not when checkout opened', () => {
    expect(order.createdAt.getTime()).toBe(1_780_000_000_000);
    const paid = orderFromSession(
      paidSession({ payment_intent: { id: 'pi_1', metadata: {}, latest_charge: { created: 1_780_000_600 } } } as never),
    );
    expect(paid.createdAt.getTime()).toBe(1_780_000_600_000);
  });

  it('formats money simply', () => {
    expect(money(32400)).toBe('$324');
    expect(money(1999)).toBe('$19.99');
  });
});

describe('confirmation email', () => {
  const mail = confirmationEmail(order, 'AWANI <hello@example.com>', 'inbox@example.com');

  it('lists the pieces, the total and the address, with shipping included and no shipping line', () => {
    expect(mail.to).toBe('ana@example.com');
    expect(mail.text).toContain('Poncho - Option 1 (One Size) x1: $324');
    expect(mail.text).toContain('Total: $474 (shipping included)');
    expect(mail.text).toContain('1 Main St');
    expect(mail.text).not.toMatch(/^Shipping: \$/m);
  });

  it('includes the full care instructions', () => {
    expect(mail.text).toMatch(/Hand wash only/);
    expect(mail.text).toMatch(/Lay flat on a towel/);
    expect(mail.html).toMatch(/Hand wash only/);
  });

  it('escapes the customer name in HTML and has no em dashes', () => {
    expect(mail.html).not.toContain('<b>Quispe');
    expect(mail.text + mail.html + mail.subject).not.toContain('—');
    expect(mail.text.startsWith('Hi Ana,')).toBe(true);
  });
});

describe('order alert for AWANI', () => {
  const mail = orderAlertEmail(order, 'orders@example.com', 'AWANI <hello@example.com>');

  it('has everything needed to make and ship the order', () => {
    expect(mail.text).toContain('[AWANI-PONCHO-V1]');
    expect(mail.text).toContain('Email: ana@example.com');
    expect(mail.text).toContain('Phone: +15555550100');
    expect(mail.text).toContain('Austin TX 78701');
    expect(mail.text).toContain('https://dashboard.stripe.com/test/payments/pi_test_1');
    expect(mail.replyTo).toBe('ana@example.com');
  });

  it('marks test orders and escapes HTML', () => {
    expect(mail.subject.startsWith('[TEST] ')).toBe(true);
    expect(mail.html).not.toContain('<b>Quispe');
    const live = orderAlertEmail(orderFromSession(paidSession({ livemode: true })), 'o@example.com', 'a@example.com');
    expect(live.subject.startsWith('New order')).toBe(true);
    expect(live.text).toContain('https://dashboard.stripe.com/payments/pi_test_1');
  });
});
