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

export interface Product {
  sku: string; // Base SKU, e.g. "AWANI-PONCHO"
  name: string; // e.g. "Poncho"
  category: string; // e.g. "Ponchos and Kimonos"
  displayOrder: number;
  isPopular: boolean;
  montageImage: string; // Image shown before a variant is picked
  description: string;
  sizes: string[];
  features: string[];
  variants: ProductVariant[];
  metadata?: {
    material?: string;
    origin?: string;
    careInstructions?: string;
  };
}
