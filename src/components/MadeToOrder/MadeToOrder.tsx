// =============================================================================
// MADE TO ORDER: color choice and Add to bag
// =============================================================================
// Shared by the shop cards and the garment pages, so both put the same item in
// the bag: one SKU, its made-to-order price, and the color chosen. AWANI pairs
// the shalina (the woven band) from what the weavers have at the time.

import React, { useState } from 'react';
import { useShoppingBag } from '@/contexts/ShoppingBagContext';
import { useToast } from '@/contexts/ToastContext';
import { COLOR_SWATCHES, formatPrice } from '@/data/catalog';
import type { Product } from '@/types/products';
import './MadeToOrder.scss';

/** The color choice for a made-to-order garment, and adding it to the bag. */
export function useMadeToOrder(product: Product | undefined) {
  const { addItem, openBag } = useShoppingBag();
  const toast = useToast();
  const [garmentColor, setGarmentColor] = useState<string | null>(null);
  const made = product?.madeToOrder;

  /** Adds the garment in its color; returns false if no color is chosen. */
  const addToBag = (): boolean => {
    if (!product || !made) return false;
    if (!garmentColor) {
      toast.error('Please choose a color');
      return false;
    }
    addItem({
      categoryName: product.name,
      productName: garmentColor,
      image: product.montageImage,
      price: made.price,
      priceDisplay: formatPrice(made.price),
      size: product.sizes?.[0] || '',
      description: product.description,
      categoryDescription: product.description,
      sku: product.sku,
      garmentColor,
    });
    toast.success('Added to shopping bag');
    openBag();
    return true;
  };

  return { made, garmentColor, setGarmentColor, addToBag };
}

/** The color swatches. `className` lets each page keep its own label style. */
export const ColorChoice: React.FC<{
  label: string;
  options: string[];
  value: string | null;
  onChange: (color: string) => void;
  className: string;
}> = ({ label, options, value, onChange, className }) => (
  <div className={className} role="group" aria-label={label}>
    <span className="size-label">
      {label}
      {value && <span className="color-choice__picked">{value}</span>}
    </span>
    <div className="color-swatches">
      {options.map((color) => (
        <button
          key={color}
          type="button"
          className="color-swatch"
          aria-pressed={value === color}
          onClick={() => onChange(color)}
          style={{ '--swatch': COLOR_SWATCHES[color] ?? '#999' } as React.CSSProperties}
        >
          <span className="color-swatch__chip" aria-hidden="true" />
          <span className="color-swatch__name">{color}</span>
        </button>
      ))}
    </div>
  </div>
);
