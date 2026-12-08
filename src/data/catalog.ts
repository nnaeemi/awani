// =============================================================================
// AWANI CATALOG
// =============================================================================
// Single source of truth for what AWANI sells. The shop renders straight from
// this file, so products show instantly and don't depend on any backend.
//
// Copied from the live Firestore `products` collection on 2026-12-04.
// Prices are in US cents. The checkout server only accepts what is listed
// here: a made-to-order garment as one SKU with its colors, any other
// garment's variants one by one (server/scripts/syncStripeCatalog.ts).

import type { Product } from '@/types/products';

const CARE_INSTRUCTIONS =
  'Hand wash only. Use cool to lukewarm water with natural shampoo. Lay flat to air dry.';

/** Shown with the color choices of a made-to-order garment. DRAFT, waiting for Neema's words. */
export const MADE_TO_ORDER_NOTE =
  'Made to order in the color you choose. Our weavers pair it with a hand-woven shalina from what they are weaving now, so every piece is one of a kind.';

/**
 * The made-to-order garment colors, confirmed by Neema on 2026-12-08, with the
 * swatch each color button shows. The hex values are clean screen colors for
 * the fabrics in Neema's photos, not samples of the (low-resolution) photos.
 */
const GARMENT_COLORS = ['Mist', 'Glacier', 'Storm Blue', 'Indigo', 'Sage', 'Rosewood', 'Mulberry', 'Cacao', 'Espresso', 'Onyx'];

export const COLOR_SWATCHES: Record<string, string> = {
  Mist: '#C3C7CB',
  Glacier: '#7A8C96',
  'Storm Blue': '#4C5A78',
  Indigo: '#2E3456',
  Sage: '#858B68',
  Rosewood: '#8C5E5E',
  Mulberry: '#4A3647',
  Cacao: '#6B4E3D',
  Espresso: '#3D2E24',
  Onyx: '#1E1D1F',
};

/** Four variants that share a price, named "<Product> - Option N". */
function variants(baseSku: string, productName: string, price: number, images: string[]) {
  return images.map((image, index) => ({
    sku: `${baseSku}-V${index + 1}`,
    variantName: `${productName} - Option ${index + 1}`,
    image,
    price,
  }));
}

export const CATALOG: Product[] = [
  {
    sku: 'AWANI-PONCHO',
    name: 'Poncho',
    category: 'Ponchos and Kimonos',
    displayOrder: 1,
    isPopular: true,
    montageImage: '/images/ponchos.jpg',
    description:
      'Handcrafted ponchos in pure Peruvian alpaca wool. Each piece is unique, with natural variations that tell the story of the fiber and the artisan who wove it. Available in various styles and natural colors.',
    sizes: ['One Size'],
    features: [
      'Pure alpaca, zero synthetics',
      'Handcrafted in Sacred Valley',
      'One-of-a-kind pieces',
      'Untreated and undyed',
      'Biodegradable by design',
      'Natural color variations',
    ],
    variants: variants('AWANI-PONCHO', 'Poncho', 32400, [
      '/images/poncho1.jpg',
      '/images/poncho2.jpg',
      '/images/poncho3.jpg',
      '/images/poncho4.jpg',
    ]),
    madeToOrder: {
      price: 32400,
      garmentColors: [...GARMENT_COLORS],
      colorsConfirmed: true,
    },
    metadata: {
      material: 'Pure Alpaca Wool',
      origin: 'Sacred Valley, Peru',
      careInstructions: CARE_INSTRUCTIONS,
    },
  },
  {
    sku: 'AWANI-KIMONO',
    name: 'Kimono',
    category: 'Ponchos and Kimonos',
    displayOrder: 2,
    isPopular: false,
    montageImage: '/images/kimonos.jpg',
    description:
      'Exceptional kimono pieces featuring rare shalina weavings. Each is entirely unique, showcasing traditional Peruvian weaving techniques passed down through generations. These are collector pieces.',
    sizes: ['One Size'],
    features: [
      'Rare shalina weavings',
      'Entirely one-of-a-kind',
      'Traditional techniques',
      'Sacred Valley craftsmanship',
      'Limited availability',
      'Contact for details',
    ],
    variants: variants('AWANI-KIMONO', 'Kimono', 36000, [
      '/images/kimono1.jpg',
      '/images/kimono2.jpg',
      '/images/kimono3.jpg',
      '/images/kimono4.jpg',
    ]),
    madeToOrder: {
      price: 36000,
      garmentColors: [...GARMENT_COLORS],
      colorsConfirmed: true,
    },
    metadata: {
      material: 'Pure Alpaca Wool',
      origin: 'Sacred Valley, Peru',
      careInstructions: CARE_INSTRUCTIONS,
    },
  },
  {
    sku: 'AWANI-PANTS',
    name: 'Pants',
    category: 'Pants and Accessories',
    displayOrder: 3,
    isPopular: false,
    montageImage: '/images/pants.jpg',
    description:
      'Handcrafted alpaca wool pants in three styles. Unfortunately, these pants only come in approximately medium size (waist 28-31). Each pair is one-of-a-kind, crafted with the same reverence for natural materials.',
    sizes: ['Medium (Waist 28-31)'],
    features: [
      'Three styles available',
      'Pure alpaca wool',
      'Handcrafted in Peru',
      'Limited sizes (waist 28-31)',
      'One-of-a-kind',
      'Contact for availability',
    ],
    variants: variants('AWANI-PANTS', 'Pants', 15000, [
      '/images/pants1.jpg',
      '/images/pants2.jpg',
      '/images/pants3.jpg',
      '/images/pants4.jpg',
    ]),
    metadata: {
      material: 'Pure Alpaca Wool',
      origin: 'Sacred Valley, Peru',
      careInstructions: CARE_INSTRUCTIONS,
    },
  },
  {
    sku: 'AWANI-LEATHER',
    name: 'Leather',
    category: 'Pants and Accessories',
    displayOrder: 4,
    isPopular: false,
    montageImage: '/images/leathers.jpg',
    description:
      'Beautiful hand-stitched leatherwork by a local Peruvian artisan. Holsters and bags that carry the same reverence for natural materials and traditional craftsmanship. Various styles available.',
    sizes: ['One Size'],
    features: [
      'Hand-stitched leather',
      'Local Peruvian artisan',
      'Traditional craftsmanship',
      'Various styles available',
      'Contact for pictures',
      'Supporting local craft',
    ],
    variants: variants('AWANI-LEATHER', 'Leather', 15000, [
      '/images/leather-front.jpg',
      '/images/leather-front2.jpg',
      '/images/leather-front-brown.jpg',
      '/images/leather-back-brown.jpg',
    ]),
    metadata: {
      material: 'Hand-stitched Leather',
      origin: 'Sacred Valley, Peru',
      careInstructions: CARE_INSTRUCTIONS,
    },
  },
];

/** "$324" from 32400. */
export function formatPrice(cents: number): string {
  const dollars = cents / 100;
  return Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`;
}

/**
 * Products in one or more categories, in display order.
 * With no category, returns the whole catalog.
 */
export function getProducts(category?: string | string[]): Product[] {
  const categories = category === undefined ? null : Array.isArray(category) ? category : [category];
  // Fetch per category in the order given, matching how the page asks for them.
  const groups = categories
    ? categories.map((cat) => CATALOG.filter((p) => p.category === cat))
    : [CATALOG];
  return groups.flatMap((group) => [...group].sort((a, b) => a.displayOrder - b.displayOrder));
}
