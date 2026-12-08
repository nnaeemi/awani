// Neema's order tools: the CSV production and packing list, and the
// "being made" and "shipped" emails. Used by the scripts in server/scripts.

import { escapeHtml, oneLine } from './contact.js';
import { CONFIRMATION, PRODUCTION, SHIPPED } from './copy.js';
import type { MailMessage } from './mailer.js';
import { itemLabel, money, type Order } from './orders.js';

// ---------------------------------------------------------------------------
// CSV: one row per garment line, so it reads as a list for the weavers. The
// order's details repeat on each of its rows; "Order total" is per order.

export const CSV_COLUMNS = [
  'Date',
  'Order',
  'Status',
  'Customer',
  'Email',
  'Phone',
  'Item',
  'Garment color',
  'Weave color',
  'Size',
  'Quantity',
  'SKU',
  'Ship to name',
  'Address',
  'City',
  'State',
  'Postal code',
  'Country',
  'Order total',
  'Check colors',
  'In production email',
  'Shipped (tracking)',
  'Stripe link',
] as const;

/** One cell. Quotes when needed, and defuses text a spreadsheet would run as a formula. */
export function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function orderStatus(order: Order): string {
  if (order.refunded === 'full') return 'Refunded';
  if (order.refunded === 'partial') return 'Partly refunded';
  if (!order.paid) return 'Awaiting payment';
  if (order.paymentMetadata.awani_shipped) return 'Shipped';
  return 'Paid';
}

export function stripeLink(order: Order): string {
  return order.paymentIntentId ? `https://dashboard.stripe.com/${order.live ? '' : 'test/'}payments/${order.paymentIntentId}` : '';
}

export function ordersCsv(orders: Order[], timeZone = 'America/Managua'): string {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const rows = orders.flatMap((o) =>
    o.lines.map((l) => [
      date.format(o.createdAt),
      o.sessionId,
      orderStatus(o),
      o.customer.name,
      o.customer.email,
      o.customer.phone,
      l.name,
      l.colors?.garment ?? '',
      l.colors?.weave ?? '',
      l.size,
      l.quantity,
      l.sku,
      o.shipping?.name ?? '',
      o.address?.street ?? '',
      o.address?.city ?? '',
      o.address?.state ?? '',
      o.address?.postalCode ?? '',
      o.address?.country ?? '',
      money(o.total, o.currency),
      o.linesMismatch ? 'Yes, see Stripe' : '',
      o.paymentMetadata.awani_production ? 'Sent' : '',
      o.paymentMetadata.awani_shipped ?? '',
      stripeLink(o),
    ].map(csvCell)),
  );
  return [CSV_COLUMNS.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------------------
// Tracking

export const CARRIERS = {
  usps: { name: 'USPS', url: (n: string) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}` },
  ups: { name: 'UPS', url: (n: string) => `https://www.ups.com/track?tracknum=${n}` },
  fedex: { name: 'FedEx', url: (n: string) => `https://www.fedex.com/fedextrack/?trknbr=${n}` },
  dhl: { name: 'DHL', url: (n: string) => `https://www.dhl.com/us-en/home/tracking/tracking-express.html?tracking-id=${n}` },
  canadapost: { name: 'Canada Post', url: (n: string) => `https://www.canadapost-postescanada.ca/track-reperage/en#/details/${n}` },
} as const;

export type Carrier = keyof typeof CARRIERS;

/** Letters, digits and dashes only, so it is safe in a link and an email. */
export function cleanTracking(value: string): string | null {
  const t = value.replace(/\s+/g, '').toUpperCase();
  return /^[A-Z0-9-]{6,40}$/.test(t) ? t : null;
}

// ---------------------------------------------------------------------------
// Emails

const WRAP_START = '<div style="font-family: Georgia, serif; font-size: 16px; line-height: 1.55; color: #2b2118; max-width: 560px;">';

function itemsText(order: Order) {
  return order.lines.map((l) => `- ${itemLabel(l)} x${l.quantity}`);
}

function firstName(order: Order) {
  return oneLine(order.customer.name).split(' ')[0] ?? '';
}

export function productionEmail(order: Order, from: string, replyTo: string): MailMessage {
  const text = [
    CONFIRMATION.greeting(firstName(order)),
    '',
    ...PRODUCTION.body.flatMap((p) => [p, '']),
    ...itemsText(order),
    '',
    CONFIRMATION.signoff,
    CONFIRMATION.signature,
  ].join('\n');
  const e = escapeHtml;
  const html = [
    WRAP_START,
    `<p>${e(CONFIRMATION.greeting(firstName(order)))}</p>`,
    ...PRODUCTION.body.map((p) => `<p>${e(p)}</p>`),
    `<ul>${itemsText(order).map((l) => `<li>${e(l.slice(2))}</li>`).join('')}</ul>`,
    `<p>${e(CONFIRMATION.signoff)}<br>${e(CONFIRMATION.signature)}</p>`,
    '</div>',
  ].join('\n');
  return { to: order.customer.email, from, replyTo, subject: PRODUCTION.subject, text, html };
}

export function shippedEmail(order: Order, tracking: string, carrier: Carrier, from: string, replyTo: string): MailMessage {
  const c = CARRIERS[carrier];
  const link = c.url(tracking);
  const text = [
    CONFIRMATION.greeting(firstName(order)),
    '',
    ...SHIPPED.body.flatMap((p) => [p, '']),
    ...itemsText(order),
    '',
    `${SHIPPED.tracking} (${c.name}): ${tracking}`,
    `${SHIPPED.trackingLink}: ${link}`,
    '',
    SHIPPED.closing,
    '',
    CONFIRMATION.signoff,
    CONFIRMATION.signature,
  ].join('\n');
  const e = escapeHtml;
  const html = [
    WRAP_START,
    `<p>${e(CONFIRMATION.greeting(firstName(order)))}</p>`,
    ...SHIPPED.body.map((p) => `<p>${e(p)}</p>`),
    `<ul>${itemsText(order).map((l) => `<li>${e(l.slice(2))}</li>`).join('')}</ul>`,
    `<p>${e(SHIPPED.tracking)} (${e(c.name)}): <strong>${e(tracking)}</strong><br><a href="${e(link)}">${e(SHIPPED.trackingLink)}</a></p>`,
    `<p>${e(SHIPPED.closing)}</p>`,
    `<p>${e(CONFIRMATION.signoff)}<br>${e(CONFIRMATION.signature)}</p>`,
    '</div>',
  ].join('\n');
  return { to: order.customer.email, from, replyTo, subject: SHIPPED.subject, text, html };
}

// ---------------------------------------------------------------------------
// Deciding whether an update email may go out

export type Stage = 'production' | 'shipped';

export type EmailPlan =
  | { ok: true; mail: MailMessage; mark: Record<string, string> }
  | { ok: false; reason: string };

export function planOrderEmail(
  order: Order,
  stage: Stage,
  opts: { tracking?: string; carrier?: string; again?: boolean; from: string; replyTo: string },
): EmailPlan {
  if (order.source !== 'awani.earth') return { ok: false, reason: 'That order is not an AWANI order (another business on the same Stripe account).' };
  if (!order.paid) return { ok: false, reason: 'That order is not paid.' };
  if (order.refunded === 'full') return { ok: false, reason: 'That order was refunded.' };
  if (!order.customer.email) return { ok: false, reason: 'That order has no customer email.' };
  if (stage === 'production') {
    if (order.paymentMetadata.awani_production && !opts.again) {
      return { ok: false, reason: 'The "being made" email was already sent. Add --again to send it again.' };
    }
    return { ok: true, mail: productionEmail(order, opts.from, opts.replyTo), mark: { awani_production: 'sent' } };
  }
  const carrier = (opts.carrier ?? '').toLowerCase().replace(/[\s-]/g, '') as Carrier;
  if (!(carrier in CARRIERS)) return { ok: false, reason: `Add --carrier with one of: ${Object.keys(CARRIERS).join(', ')}.` };
  const tracking = cleanTracking(opts.tracking ?? '');
  if (!tracking) return { ok: false, reason: 'Add --tracking with the tracking number (letters and digits).' };
  if (order.paymentMetadata.awani_shipped && !opts.again) {
    return { ok: false, reason: `The shipped email was already sent (${order.paymentMetadata.awani_shipped}). Add --again to send it again.` };
  }
  return {
    ok: true,
    mail: shippedEmail(order, tracking, carrier, opts.from, opts.replyTo),
    mark: { awani_shipped: `${CARRIERS[carrier].name} ${tracking}` },
  };
}
