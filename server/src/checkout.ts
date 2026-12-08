// Turning a shopping bag into a Stripe Checkout session. The browser sends
// only SKU, size, quantity and, for made-to-order garments, the two colors;
// every price comes from the catalog and Stripe.

import type { CatalogItem, StripeMode } from './catalog.generated.js';
import { CHECKOUT_NOTE, YOUR_COLORS, colorsText } from './copy.js';
import type { CheckoutSessionParams } from './payments.js';

export const BAG_LIMITS = { lines: 10, perLine: 5, total: 10 } as const;
export const SHIPPING_COUNTRIES = ['US', 'CA'] as const;

/**
 * Marks AWANI's sessions. The Stripe account is shared with other
 * businesses of the same LLC, so the server ignores anything without it.
 */
export const ORDER_SOURCE = 'awani.earth';

/** Public addresses for Stripe's page (Stripe can't load images from a local computer). */
const PUBLIC_SITE = 'https://awani.earth';

/** How AWANI looks on Stripe's payment page, whatever the shared account's own branding is. */
export const BRANDING = {
  display_name: 'AWANI',
  logo: { type: 'url', url: `${PUBLIC_SITE}/images/logo.png` },
  icon: { type: 'url', url: `${PUBLIC_SITE}/apple-touch-icon.png` },
  button_color: '#AF702D',
  font_family: 'lora',
} as const;

/** Added to the account's statement text on the card statement, e.g. "NAEEMLEGACY* AWANI". */
export const STATEMENT_SUFFIX = 'AWANI';

export interface BagLine {
  sku: string;
  size: string;
  quantity: number;
  garmentColor?: string;
  weaveColor?: string;
}

export interface Colors {
  garment: string;
  weave: string;
}

export interface CheckedLine {
  item: CatalogItem;
  priceId: string;
  size: string;
  quantity: number;
  /** Made-to-order pieces only. */
  colors: Colors | null;
}

export type BagCheck =
  | { kind: 'ok'; lines: CheckedLine[] }
  | { kind: 'invalid'; message: string }
  | { kind: 'not_ready'; skus: string[] };

export function checkBag(body: unknown, catalog: CatalogItem[], mode: StripeMode): BagCheck {
  const items = (body && typeof body === 'object' ? (body as { items?: unknown }).items : undefined) as unknown;
  if (!Array.isArray(items) || items.length === 0) return { kind: 'invalid', message: 'Your bag is empty.' };
  if (items.length > BAG_LIMITS.lines) return { kind: 'invalid', message: `Please check out with at most ${BAG_LIMITS.lines} different pieces.` };

  const bySku = new Map(catalog.map((i) => [i.sku, i]));
  // Same piece, size and colors twice in the bag count as one line.
  const merged = new Map<string, Omit<CheckedLine, 'priceId'>>();
  for (const raw of items) {
    const line = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === 'string' ? v : '');
    const sku = text(line.sku);
    const size = text(line.size);
    const quantity = line.quantity;
    const item = bySku.get(sku);
    if (!item) return { kind: 'invalid', message: 'One of the pieces in your bag is no longer available. Please remove it and add it again.' };
    if (!item.sizes.includes(size)) return { kind: 'invalid', message: `Please choose a size for the ${item.product.toLowerCase()}.` };
    let colors: Colors | null = null;
    if (item.colors) {
      const garment = text(line.garmentColor);
      const weave = text(line.weaveColor);
      if (!garment || !weave) {
        return { kind: 'invalid', message: `Please choose a garment color and a weave color for the ${item.product.toLowerCase()}.` };
      }
      if (!item.colors.garment.includes(garment) || !item.colors.weave.includes(weave)) {
        return { kind: 'invalid', message: `One of the colors chosen for the ${item.product.toLowerCase()} is no longer available. Please remove it from your bag and choose again.` };
      }
      colors = { garment, weave };
    }
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1) {
      return { kind: 'invalid', message: 'Please check the quantities in your bag.' };
    }
    const key = [sku, size, colors?.garment ?? '', colors?.weave ?? ''].join('|');
    const total = (merged.get(key)?.quantity ?? 0) + quantity;
    if (total > BAG_LIMITS.perLine) {
      return { kind: 'invalid', message: `You can order up to ${BAG_LIMITS.perLine} of each piece online. For more, please write to us.` };
    }
    merged.set(key, { item, size, quantity: total, colors });
  }

  const lines = [...merged.values()];
  if (lines.reduce((n, l) => n + l.quantity, 0) > BAG_LIMITS.total) {
    return { kind: 'invalid', message: `You can order up to ${BAG_LIMITS.total} pieces at once online. For more, please write to us.` };
  }
  // A live sale needs a live price and, when made to order, colors the weavers have confirmed.
  const notReady = (item: CatalogItem) => !item.prices[mode] || (mode === 'live' && item.colors !== null && !item.colors.confirmed);
  const missing = [...new Set(lines.filter((l) => notReady(l.item)).map((l) => l.item.sku))];
  if (missing.length > 0) return { kind: 'not_ready', skus: missing };
  return { kind: 'ok', lines: lines.map((l) => ({ ...l, priceId: l.item.prices[mode]! })) };
}

type LineDetail = Pick<CheckedLine, 'item' | 'size' | 'quantity' | 'colors'>;

/** Short SKU, size and colors per line, e.g. "PONCHO/One Size/Ivory+Sand x1; PANTS-V1/Medium (Waist 28-31) x2". */
export function compactItems(lines: LineDetail[]): string {
  const text = lines
    .map((l) => `${l.item.sku.replace(/^AWANI-/, '')}/${l.size}${l.colors ? `/${l.colors.garment}+${l.colors.weave}` : ''} x${l.quantity}`)
    .join('; ');
  // Stripe metadata values hold up to 500 characters.
  return text.length <= 500 ? text : `${text.slice(0, 497)}...`;
}

/**
 * The order's own record of each bag line, which Stripe's line items can't
 * hold: "line_1" = "AWANI-PONCHO|One Size|Ivory|Sand|1". The server writes
 * these, never the browser, and orders.ts reads them back.
 */
export function lineMetadata(lines: LineDetail[]): Record<string, string> {
  return Object.fromEntries(
    lines.map((l, i) => [`line_${i + 1}`, [l.item.sku, l.size, l.colors?.garment ?? '', l.colors?.weave ?? '', l.quantity].join('|')]),
  );
}

/** "Your colors: Poncho, Ivory with a Sand weave. Kimono, ... x2." for Stripe's page, or nothing. */
export function colorsNote(lines: LineDetail[]): string {
  const chosen = lines.filter((l) => l.colors);
  if (chosen.length === 0) return '';
  const pieces = chosen.map((l) => `${l.item.product}, ${colorsText(l.colors!.garment, l.colors!.weave)}${l.quantity > 1 ? ` x${l.quantity}` : ''}`);
  return `${YOUR_COLORS} ${pieces.join('. ')}.`;
}

export function checkoutParams(lines: CheckedLine[], siteUrl: string): CheckoutSessionParams {
  const items = compactItems(lines);
  // One Stripe line per price: the same garment in two color pairs is one line of 2.
  const perPrice = new Map<string, number>();
  for (const l of lines) perPrice.set(l.priceId, (perPrice.get(l.priceId) ?? 0) + l.quantity);
  return {
    mode: 'payment',
    line_items: [...perPrice].map(([price, quantity]) => ({ price, quantity })),
    // Shipping is included in every price, so there is no shipping option or line.
    shipping_address_collection: { allowed_countries: [...SHIPPING_COUNTRIES] },
    phone_number_collection: { enabled: true },
    billing_address_collection: 'auto',
    custom_text: { submit: { message: [colorsNote(lines), CHECKOUT_NOTE].filter(Boolean).join(' ') } },
    branding_settings: { ...BRANDING },
    payment_intent_data: {
      description: 'AWANI order',
      statement_descriptor_suffix: STATEMENT_SUFFIX,
      metadata: { source: ORDER_SOURCE, items },
    },
    metadata: { source: ORDER_SOURCE, items, ...lineMetadata(lines) },
    success_url: `${siteUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/?bag=canceled`,
  };
}
