// =============================================================================
// PAYMENT SERVICE
// =============================================================================
// Starts Stripe Checkout through the AWANI server (server/ folder). The bag
// sends only which piece, size, quantity and, when made to order, the two
// colors; the server sets every price.

import type { ShoppingBagItem } from '@/types/shoppingBag';

const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export interface CheckoutSummary {
  paid: boolean;
  total: number; // US cents
  currency: string;
  items: { name: string; size: string; quantity: number; amount: number; garmentColor?: string; weaveColor?: string }[];
}

/** A problem the customer can act on, with words safe to show them. */
export class CheckoutError extends Error {}

export async function startCheckout(items: ShoppingBagItem[]): Promise<string> {
  if (items.some((item) => !item.sku)) {
    throw new CheckoutError('One of the pieces in your bag needs to be added again. Please remove it and add it again.');
  }
  let response: Response;
  try {
    response = await fetch(`${API_URL}/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: items.map(({ sku, size, quantity, garmentColor, weaveColor }) => ({ sku, size, quantity, garmentColor, weaveColor })),
      }),
    });
  } catch {
    throw new CheckoutError("We couldn't reach checkout. Please check your connection and try again.");
  }
  const body = (await response.json().catch(() => null)) as { url?: string; message?: string } | null;
  if (response.ok && body?.url) return body.url;
  if (response.status === 400 && body?.message) throw new CheckoutError(body.message);
  if (response.status === 429) throw new CheckoutError('Too many tries in a short time. Please wait a few minutes and try again.');
  throw new CheckoutError("Checkout isn't available right now. Please try again in a few minutes.");
}

export async function getCheckoutSummary(sessionId: string): Promise<CheckoutSummary> {
  const response = await fetch(`${API_URL}/checkout/session/${encodeURIComponent(sessionId)}`);
  if (!response.ok) throw new Error(`status ${response.status}`);
  return (await response.json()) as CheckoutSummary;
}
