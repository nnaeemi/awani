// =============================================================================
// BAG LIMITS
// =============================================================================
// The checkout server accepts up to 5 of each piece and 10 pieces per order
// (server/src/checkout.ts, BAG_LIMITS). The bag stops at the same numbers, so
// shoppers learn it before they press Checkout rather than after.

import type { ShoppingBag, ShoppingBagItem } from '@/types/shoppingBag';

export const BAG_LIMITS = { perLine: 5, total: 10 } as const;

export const BAG_LIMIT_NOTE = `You can order up to ${BAG_LIMITS.perLine} of each piece and ${BAG_LIMITS.total} pieces at once online. For more, please write to us.`;

/** Pieces in the bag that checkout counts as the same line: same SKU, size and color. */
function sameLine(a: ShoppingBagItem, b: ShoppingBagItem): boolean {
  return a.sku === b.sku && a.size === b.size && (a.garmentColor ?? '') === (b.garmentColor ?? '');
}

/** Whether one more of this bag item stays within what checkout accepts. */
export function canAddOne(bag: ShoppingBag, item: ShoppingBagItem): boolean {
  const line = bag.items.filter((i) => sameLine(i, item)).reduce((n, i) => n + i.quantity, 0);
  return line < BAG_LIMITS.perLine && bag.totalItems < BAG_LIMITS.total;
}
