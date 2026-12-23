import { describe, expect, it } from 'vitest';
import { BAG_LIMITS as SERVER_LIMITS } from '../../server/src/checkout';
import type { ShoppingBag, ShoppingBagItem } from '@/types/shoppingBag';
import { BAG_LIMITS, canAddOne } from './bagLimits';

const piece = (over: Partial<ShoppingBagItem>): ShoppingBagItem => ({
  id: over.id ?? 'a',
  categoryName: 'Poncho',
  productName: 'Onyx',
  image: '/images/ponchos.jpg',
  price: 32400,
  priceDisplay: '$324',
  size: 'One Size',
  quantity: 1,
  sku: 'AWANI-PONCHO',
  garmentColor: 'Onyx',
  addedAt: 0,
  ...over,
});
const bag = (items: ShoppingBagItem[]): ShoppingBag => ({
  items,
  totalItems: items.reduce((n, i) => n + i.quantity, 0),
  totalAmount: 0,
  totalAmountDisplay: '$0',
  updatedAt: 0,
});

describe('bag limits', () => {
  it('match what the checkout server accepts', () => {
    expect(BAG_LIMITS.perLine).toBe(SERVER_LIMITS.perLine);
    expect(BAG_LIMITS.total).toBe(SERVER_LIMITS.total);
  });

  it('stop at 5 of the same piece, size and color', () => {
    const p = piece({ quantity: 5 });
    expect(canAddOne(bag([p]), p)).toBe(false);
    const four = piece({ quantity: 4 });
    expect(canAddOne(bag([four]), four)).toBe(true);
  });

  it('count different colors of the same garment separately', () => {
    const onyx = piece({ id: 'a', quantity: 5 });
    const sage = piece({ id: 'b', garmentColor: 'Sage', productName: 'Sage', quantity: 1 });
    expect(canAddOne(bag([onyx, sage]), sage)).toBe(true);
  });

  it('stop at 10 pieces in all', () => {
    const a = piece({ id: 'a', quantity: 5 });
    const b = piece({ id: 'b', garmentColor: 'Sage', quantity: 5 });
    expect(canAddOne(bag([a, b]), b)).toBe(false);
  });
});
