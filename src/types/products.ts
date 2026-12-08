// =============================================================================
// PRODUCT TYPES
// =============================================================================
// The catalog itself lives in src/data/catalog.ts.

export interface ProductVariant {
  sku: string; // e.g. "AWANI-PONCHO-V1"
  variantName: string; // e.g. "Poncho - Option 1"
  image: string;
  price: number; // US cents
}

/**
 * A garment made to order: one SKU (the product's own), and the customer
 * chooses the garment color. AWANI pairs it with a shalina from what the
 * weavers have at the time, so the weave can't be chosen.
 */
export interface MadeToOrder {
  price: number; // US cents
  garmentColors: string[];
  /** True once Neema confirms the list. Live checkout refuses the garment until then. */
  colorsConfirmed: boolean;
}

export interface Product {
  sku: string; // Base SKU, e.g. "AWANI-PONCHO". The SKU sold when made to order.
  name: string; // e.g. "Poncho"
  category: string; // e.g. "Ponchos and Kimonos"
  displayOrder: number;
  isPopular: boolean;
  montageImage: string; // Image shown before a variant is picked
  description: string;
  sizes: string[];
  features: string[];
  /** Sold one by one, unless the garment is made to order: then these are past pieces, shown as examples. */
  variants: ProductVariant[];
  madeToOrder?: MadeToOrder;
  metadata?: {
    material?: string;
    origin?: string;
    careInstructions?: string;
  };
}
