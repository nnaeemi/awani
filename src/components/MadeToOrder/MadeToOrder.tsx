// =============================================================================
// MADE TO ORDER: color choice and Add to bag
// =============================================================================
// Shared by the shop cards and the garment pages, so both put the same item in
// the bag: one SKU, its made-to-order price, and the two colors chosen.

import React, { useState } from 'react';
import { useShoppingBag } from '@/contexts/ShoppingBagContext';
import { useToast } from '@/contexts/ToastContext';
import { colorsText, formatPrice } from '@/data/catalog';
import type { Product } from '@/types/products';

/** The two color choices for a made-to-order garment, and adding it to the bag. */
export function useMadeToOrder(product: Product | undefined) {
  const { addItem, openBag } = useShoppingBag();
  const toast = useToast();
  const [garmentColor, setGarmentColor] = useState<string | null>(null);
  const [weaveColor, setWeaveColor] = useState<string | null>(null);
  const made = product?.madeToOrder;

  /** Adds the garment with its colors; returns false if a color is missing. */
  const addToBag = (): boolean => {
    if (!product || !made) return false;
    if (!garmentColor || !weaveColor) {
      toast.error('Please choose a garment color and a weave color');
      return false;
    }
    addItem({
      categoryName: product.name,
      productName: colorsText(garmentColor, weaveColor),
      image: product.montageImage,
      price: made.price,
      priceDisplay: formatPrice(made.price),
      size: product.sizes?.[0] || '',
      description: product.description,
      categoryDescription: product.description,
      sku: product.sku,
      garmentColor,
      weaveColor,
    });
    toast.success('Added to shopping bag');
    openBag();
    return true;
  };

  return { made, garmentColor, setGarmentColor, weaveColor, setWeaveColor, addToBag };
}

/** One row of color buttons. `className` lets each page keep its own look. */
export const ColorChoice: React.FC<{
  label: string;
  options: string[];
  value: string | null;
  onChange: (color: string) => void;
  className: string;
}> = ({ label, options, value, onChange, className }) => (
  <div className={className} role="group" aria-label={label}>
    <span className="size-label">{label}</span>
    <div className="color-options">
      {options.map((color) => (
        <button
          key={color}
          type="button"
          className="color-option"
          aria-pressed={value === color}
          onClick={() => onChange(color)}
        >
          {color}
        </button>
      ))}
    </div>
  </div>
);
