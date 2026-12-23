// A paid Stripe Checkout session becomes an order: read from Stripe's own
// line items (never from the browser), then the customer gets a confirmation
// and AWANI gets an alert. Stripe is the order record; there is no database.

import type Stripe from 'stripe';
import { escapeHtml, oneLine } from './contact.js';
import type { Colors } from './checkout.js';
import { CARE, CONFIRMATION } from './copy.js';
import type { MailMessage } from './mailer.js';
import type { CheckoutSession } from './payments.js';

export interface OrderLine {
  name: string;
  sku: string;
  size: string;
  quantity: number;
  /** US cents, for the whole line. */
  amount: number;
  /** Made-to-order pieces only. */
  colors?: Colors;
}

export interface Order {
  sessionId: string;
  paymentIntentId: string | null;
  /** Metadata on the payment, where sent emails are remembered. */
  paymentMetadata: Record<string, string>;
  /** "awani.earth" for AWANI's own checkouts; other businesses share the Stripe account. */
  source: string;
  paid: boolean;
  refunded: 'none' | 'partial' | 'full';
  live: boolean;
  /** When the payment went through (when checkout opened, if Stripe has no charge yet). */
  createdAt: Date;
  currency: string;
  total: number;
  lines: OrderLine[];
  /** The order's own line record disagrees with Stripe's line items, so colors may be missing. */
  linesMismatch: boolean;
  customer: { name: string; email: string; phone: string };
  shipping: { name: string; lines: string[] } | null;
  /** The shipping address in parts, for the CSV. */
  address: { street: string; city: string; state: string; postalCode: string; country: string } | null;
}

interface RecordedLine {
  sku: string;
  size: string;
  colors?: Colors;
  quantity: number;
}

/** The bag lines checkout.ts wrote into the session's metadata ("line_1", ...), or null if there are none. */
export function recordedLines(metadata: Record<string, string> | null | undefined): RecordedLine[] | null {
  const lines: RecordedLine[] = [];
  for (let i = 1; metadata?.[`line_${i}`] !== undefined; i++) {
    // The fourth field (a weave color, until 2026-12-08) is no longer used.
    const [sku = '', size = '', garment = '', , qty = ''] = metadata[`line_${i}`]!.split('|');
    lines.push({ sku, size, quantity: Number(qty), ...(garment ? { colors: { garment } } : {}) });
  }
  return lines.length > 0 ? lines : null;
}

/**
 * Splits Stripe's lines (one per price) into the bag's lines, with colors.
 * Stripe stays the record of what was paid: if the two disagree in any way,
 * Stripe's lines are kept as they are and the order is flagged.
 */
function splitByRecord(stripeLines: OrderLine[], recorded: RecordedLine[]): { lines: OrderLine[]; mismatch: boolean } {
  const lines: OrderLine[] = [];
  for (const sl of stripeLines) {
    const mine = recorded.filter((r) => r.sku === sl.sku);
    if (mine.reduce((n, r) => n + r.quantity, 0) !== sl.quantity) return { lines: stripeLines, mismatch: true };
    let left = sl.amount;
    mine.forEach((r, i) => {
      // Shares of the line's amount; the last one takes any rounding.
      const amount = i === mine.length - 1 ? left : Math.round((sl.amount * r.quantity) / sl.quantity);
      left -= amount;
      lines.push({ ...sl, size: r.size || sl.size, quantity: r.quantity, amount, ...(r.colors ? { colors: r.colors } : {}) });
    });
  }
  const mismatch = recorded.some((r) => !stripeLines.some((sl) => sl.sku === r.sku));
  return mismatch ? { lines: stripeLines, mismatch } : { lines, mismatch };
}

export function orderFromSession(session: CheckoutSession): Order {
  const stripeLines: OrderLine[] = (session.line_items?.data ?? []).map((li) => {
    const product = li.price?.product;
    const productObj = product && typeof product === 'object' && !('deleted' in product && product.deleted) ? (product as Stripe.Product) : null;
    return {
      name: productObj?.name ?? li.description ?? 'Item',
      sku: productObj?.metadata?.sku ?? '',
      size: productObj?.metadata?.size ?? '',
      quantity: li.quantity ?? 1,
      amount: li.amount_total,
    };
  });
  const recorded = recordedLines(session.metadata);
  const { lines, mismatch } = recorded ? splitByRecord(stripeLines, recorded) : { lines: stripeLines, mismatch: false };
  const pi = session.payment_intent;
  const piObj = pi && typeof pi === 'object' ? pi : null;
  const ship = session.collected_information?.shipping_details ?? null;
  const addr = ship?.address;
  const shipping = ship && addr
    ? {
        name: ship.name ?? '',
        lines: [
          addr.line1,
          addr.line2,
          [[addr.city, addr.state].filter(Boolean).join(', '), addr.postal_code].filter(Boolean).join(' '),
          addr.country,
        ].filter((l): l is string => Boolean(l)),
      }
    : null;
  return {
    sessionId: session.id,
    paymentIntentId: piObj?.id ?? (typeof pi === 'string' ? pi : null),
    paymentMetadata: (piObj?.metadata as Record<string, string> | undefined) ?? {},
    source: session.metadata?.source ?? '',
    refunded: refundState(piObj?.latest_charge),
    paid: session.payment_status === 'paid',
    live: session.livemode,
    createdAt: new Date(chargeTime(piObj?.latest_charge) ?? session.created * 1000),
    currency: session.currency ?? 'usd',
    total: session.amount_total ?? lines.reduce((n, l) => n + l.amount, 0),
    lines,
    linesMismatch: mismatch,
    customer: {
      name: session.customer_details?.name ?? '',
      email: session.customer_details?.email ?? '',
      phone: session.customer_details?.phone ?? '',
    },
    shipping,
    address: addr
      ? {
          street: [addr.line1, addr.line2].filter(Boolean).join(', '),
          city: addr.city ?? '',
          state: addr.state ?? '',
          postalCode: addr.postal_code ?? '',
          country: addr.country ?? '',
        }
      : null,
  };
}

function chargeTime(charge: unknown): number | null {
  const created = charge && typeof charge === 'object' ? (charge as { created?: unknown }).created : undefined;
  return typeof created === 'number' ? created * 1000 : null;
}

function refundState(charge: unknown): Order['refunded'] {
  if (!charge || typeof charge !== 'object') return 'none';
  const c = charge as { refunded?: boolean; amount_refunded?: number };
  if (c.refunded) return 'full';
  return (c.amount_refunded ?? 0) > 0 ? 'partial' : 'none';
}

export function money(cents: number, currency = 'usd'): string {
  const value = cents / 100;
  const text = Number.isInteger(value) ? String(value) : value.toFixed(2);
  return currency.toLowerCase() === 'usd' ? `$${text}` : `${text} ${currency.toUpperCase()}`;
}

/**
 * "Poncho, Onyx, One Size" or "Pants - Option 1, Medium (Waist 28-31)".
 * Commas, not brackets, because some sizes carry their own brackets.
 */
export function itemLabel(l: OrderLine): string {
  return [l.name, l.colors?.garment, l.size].filter(Boolean).join(', ');
}

function lineText(l: OrderLine, currency: string) {
  return `${itemLabel(l)} x${l.quantity}: ${money(l.amount, currency)}`;
}

function list(items: string[]) {
  return `<ul style="padding-left: 20px; margin: 8px 0 16px;">${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
}

const WRAP_START = '<div style="font-family: Georgia, serif; font-size: 16px; line-height: 1.55; color: #2b2118; max-width: 560px;">';

export function confirmationEmail(order: Order, from: string, replyTo: string): MailMessage {
  const first = oneLine(order.customer.name).split(' ')[0] ?? '';
  const c = CONFIRMATION;
  const total = `${money(order.total, order.currency)} (${c.shippingIncluded.toLowerCase()})`;
  const text = [
    c.greeting(first),
    '',
    c.thanks,
    '',
    ...order.lines.map((l) => `- ${lineText(l, order.currency)}`),
    '',
    `Total: ${total}`,
    ...(order.shipping ? ['', `${c.shippingTo}:`, order.shipping.name, ...order.shipping.lines] : []),
    '',
    c.nextHeading,
    c.next,
    '',
    CARE.heading,
    CARE.warning,
    ...CARE.washing.map((s) => `- ${s}`),
    ...CARE.drying.map((s) => `- ${s}`),
    CARE.remember,
    '',
    c.signoff,
    c.signature,
  ].join('\n');

  const e = escapeHtml;
  const html = [
    WRAP_START,
    `<p>${e(c.greeting(first))}</p>`,
    `<p>${e(c.thanks)}</p>`,
    list(order.lines.map((l) => e(lineText(l, order.currency)))),
    `<p><strong>Total:</strong> ${e(total)}</p>`,
    order.shipping
      ? `<p><strong>${e(c.shippingTo)}:</strong><br>${[order.shipping.name, ...order.shipping.lines].map(e).join('<br>')}</p>`
      : '',
    `<h3 style="font-weight: normal; margin-top: 24px;">${e(c.nextHeading)}</h3>`,
    `<p>${e(c.next)}</p>`,
    `<h3 style="font-weight: normal; margin-top: 24px;">${e(CARE.heading)}</h3>`,
    `<p><strong>${e(CARE.warning)}</strong></p>`,
    list([...CARE.washing, ...CARE.drying].map(e)),
    `<p><em>${e(CARE.remember)}</em></p>`,
    `<p>${e(c.signoff)}<br>${e(c.signature)}</p>`,
    '</div>',
  ].join('\n');

  return { to: order.customer.email, from, replyTo, subject: c.subject, text, html };
}

export function orderAlertEmail(order: Order, to: string, from: string): MailMessage {
  const who = oneLine(order.customer.name) || order.customer.email || 'a customer';
  const pieces = order.lines.reduce((n, l) => n + l.quantity, 0);
  const subject = `${order.live ? '' : '[TEST] '}New order: ${money(order.total, order.currency)}, ${pieces} piece${pieces === 1 ? '' : 's'}, from ${who}`;
  const dashboard = order.paymentIntentId
    ? `https://dashboard.stripe.com/${order.live ? '' : 'test/'}payments/${order.paymentIntentId}`
    : '';
  const rows = [
    ...(order.linesMismatch
      ? ['CHECK THIS ORDER: its color record does not match what Stripe charged, so colors may be missing below. Look at the session metadata in Stripe.', '']
      : []),
    ...order.lines.map((l) => `${lineText(l, order.currency)}${l.sku ? ` [${l.sku}]` : ''}`),
    '',
    `Total: ${money(order.total, order.currency)} (shipping included)`,
    '',
    `Customer: ${order.customer.name}`,
    `Email: ${order.customer.email}`,
    `Phone: ${order.customer.phone}`,
    ...(order.shipping ? ['', 'Ship to:', order.shipping.name, ...order.shipping.lines] : ['', 'Ship to: (no address collected)']),
    '',
    `Paid: ${order.createdAt.toISOString()}`,
    `Stripe session: ${order.sessionId}`,
    ...(dashboard ? [`In Stripe: ${dashboard}`] : []),
  ];
  const text = rows.join('\n');
  const html = `${WRAP_START}\n<pre style="font-family: inherit; white-space: pre-wrap;">${escapeHtml(text)}</pre>\n</div>`;
  return {
    to,
    from,
    ...(order.customer.email ? { replyTo: order.customer.email } : {}),
    subject,
    text,
    html,
  };
}
