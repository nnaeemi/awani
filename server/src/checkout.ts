// Turning a shopping bag into a Stripe Checkout session. The browser sends
// only SKU, size and quantity; every price comes from the catalog and Stripe.

import type { CatalogItem, StripeMode } from './catalog.generated.js';
import { CHECKOUT_NOTE } from './copy.js';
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
}

export type BagCheck =
  | { kind: 'ok'; lines: { item: CatalogItem; priceId: string; size: string; quantity: number }[] }
  | { kind: 'invalid'; message: string }
  | { kind: 'not_ready'; skus: string[] };

export function checkBag(body: unknown, catalog: CatalogItem[], mode: StripeMode): BagCheck {
  const items = (body && typeof body === 'object' ? (body as { items?: unknown }).items : undefined) as unknown;
  if (!Array.isArray(items) || items.length === 0) return { kind: 'invalid', message: 'Your bag is empty.' };
  if (items.length > BAG_LIMITS.lines) return { kind: 'invalid', message: `Please check out with at most ${BAG_LIMITS.lines} different pieces.` };

  const bySku = new Map(catalog.map((i) => [i.sku, i]));
  // Same piece and size twice in the bag count as one line.
  const merged = new Map<string, { item: CatalogItem; size: string; quantity: number }>();
  for (const raw of items) {
    const line = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const sku = typeof line.sku === 'string' ? line.sku : '';
    const size = typeof line.size === 'string' ? line.size : '';
    const quantity = line.quantity;
    const item = bySku.get(sku);
    if (!item) return { kind: 'invalid', message: 'One of the pieces in your bag is no longer available. Please remove it and add it again.' };
    if (!item.sizes.includes(size)) return { kind: 'invalid', message: `Please choose a size for the ${item.product.toLowerCase()}.` };
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1) {
      return { kind: 'invalid', message: 'Please check the quantities in your bag.' };
    }
    const key = `${sku}|${size}`;
    const existing = merged.get(key);
    const total = (existing?.quantity ?? 0) + quantity;
    if (total > BAG_LIMITS.perLine) {
      return { kind: 'invalid', message: `You can order up to ${BAG_LIMITS.perLine} of each piece online. For more, please write to us.` };
    }
    merged.set(key, { item, size, quantity: total });
  }

  const lines = [...merged.values()];
  if (lines.reduce((n, l) => n + l.quantity, 0) > BAG_LIMITS.total) {
    return { kind: 'invalid', message: `You can order up to ${BAG_LIMITS.total} pieces at once online. For more, please write to us.` };
  }
  const missing = lines.filter((l) => !l.item.prices[mode]).map((l) => l.item.sku);
  if (missing.length > 0) return { kind: 'not_ready', skus: missing };
  return { kind: 'ok', lines: lines.map((l) => ({ ...l, priceId: l.item.prices[mode]! })) };
}

/** Short SKU and size per line, e.g. "PONCHO-V2/One Size x1; PANTS-V1/Medium (Waist 28-31) x2". */
export function compactItems(lines: { item: CatalogItem; size: string; quantity: number }[]): string {
  const text = lines.map((l) => `${l.item.sku.replace(/^AWANI-/, '')}/${l.size} x${l.quantity}`).join('; ');
  // Stripe metadata values hold up to 500 characters.
  return text.length <= 500 ? text : `${text.slice(0, 497)}...`;
}

export function checkoutParams(
  lines: Extract<BagCheck, { kind: 'ok' }>['lines'],
  siteUrl: string,
): CheckoutSessionParams {
  const items = compactItems(lines);
  return {
    mode: 'payment',
    line_items: lines.map((l) => ({ price: l.priceId, quantity: l.quantity })),
    // Shipping is included in every price, so there is no shipping option or line.
    shipping_address_collection: { allowed_countries: [...SHIPPING_COUNTRIES] },
    phone_number_collection: { enabled: true },
    billing_address_collection: 'auto',
    custom_text: { submit: { message: CHECKOUT_NOTE } },
    branding_settings: { ...BRANDING },
    payment_intent_data: {
      description: 'AWANI order',
      statement_descriptor_suffix: STATEMENT_SUFFIX,
      metadata: { source: ORDER_SOURCE, items },
    },
    metadata: { source: ORDER_SOURCE, items },
    success_url: `${siteUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/?bag=canceled`,
  };
}
