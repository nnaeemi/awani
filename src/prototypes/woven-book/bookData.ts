// =============================================================================
// THE WOVEN BOOK: CONTENT (prototype)
// =============================================================================
// Everything the book shows, as data. Adding a chapter means adding an entry to
// CHAPTERS with the SKUs of its garments; the page list is built from this file.
//
// Copy comes from the live site (home.json and catalog.ts). Changes made here:
// em dashes replaced, the care warning set in sentence case, "3 to 5 minutes".
// Lines marked PLACEHOLDER are new and need Neema's words.

import homeJson from '@/data/json/home.json';
import { CATALOG } from '@/data/catalog';
import type { ContentComponent } from '@/types';
import type { Product } from '@/types/products';

export interface Chapter {
  id: string;
  number: string; // "One"
  title?: string; // PLACEHOLDER: a name for the chapter, if Neema wants one
  epigraph: string;
  garments: { sku: string; plate: string; caption: string }[];
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'chapter-one',
    number: 'One',
    // From Neema's 2025 concept; suggested in the design prompt.
    epigraph: 'Woven by Land. Worn with Intention.',
    garments: [
      {
        sku: 'AWANI-PONCHO',
        plate: 'I',
        caption: 'Pure Peruvian alpaca, untreated and undyed. Handcrafted in the Sacred Valley.',
      },
      {
        sku: 'AWANI-KIMONO',
        plate: 'II',
        caption: 'Rare shalina weavings. Each piece entirely one of a kind.',
      },
      {
        sku: 'AWANI-PANTS',
        plate: 'III',
        caption: 'Pure alpaca wool in three styles. Waist 28 to 31.',
      },
      {
        sku: 'AWANI-LEATHER',
        plate: 'IV',
        caption: 'Hand-stitched by a local Peruvian artisan.',
      },
    ],
  },
];

export const STORY = {
  heading: 'Our Story',
  opening: 'Awani is the Quechua word for "I weave."',
  paragraphs: [
    'Quechua is the indigenous language family that originated in central Peru, the land where our alpaca wool is born, where our artisans weave, and where each garment begins its journey.',
    'This is a co-op project. Alpaca textiles are sourced locally and crafted by Peruvian artisans in the Sacred Valley. Designs and styles are chosen with intention. Pieces are entirely one of a kind, especially the kimono garments made with rare shalina weavings.',
  ],
  intentionHeading: 'The Intention',
  intention:
    "The intention of this project is to facilitate the sale of beautiful, natural clothing, made by Sacred Valley Peruvians. When you wear Awani, you're not just wearing a garment. You're wearing a connection to the land, to the hands that wove it, and to a way of being that honors both beauty and the earth.",
  closing:
    "This clothing is untreated, undyed, and biodegradable. When its journey is complete, it returns to the soil, just as we do. Treat it with the same reverence you'd give the land it came from.",
};

export const CARE = {
  heading: 'Care',
  warningTitle: 'Hand wash only',
  warning: 'If you put these garments through a washing machine, they will be ruined.',
  warningNote:
    'These pieces require gentle hand-wash care. They are living materials that respond to how you treat them.',
  washing: [
    'Fill a basin with cool to lukewarm water.',
    'Add a small amount of natural shampoo (no bleach, no softeners).',
    'Gently submerge the garment. Swirl softly. Do not rub, stretch, or wring.',
    'Let soak for 3 to 5 minutes. Rinse gently in clean water.',
  ],
  drying: [
    'Gently press excess water out. Do not twist.',
    'Lay flat on a towel in a shaded, ventilated space.',
    'Let it air dry fully. Avoid direct sun.',
  ],
  rememberHeading: 'Remember',
  remember:
    "Alpaca breathes with you. These garments rarely ask to be washed, just aired out, like old friends by a fire. Let them rest between wears, and they'll soften, reshape, and continue walking beside you.",
  // Short version for the product flap, the Stripe page and the email.
  short: 'Hand wash only, in cool water with natural shampoo. Lay flat to dry, out of the sun.',
};

/** FAQ for the footer drawer. Two answers are out of date; see FAQ_NEEDS_REVIEW. */
interface FaqComponent {
  metadata: { faqs: { question: string; answer: string }[] };
}
const homePages = (homeJson.components[0].metadata as { pages: { id: string; metadata: Record<string, unknown> }[] }).pages;
const faqSource = (homePages.find((p) => p.id === 'care-and-faq')?.metadata.rightComponent as FaqComponent | undefined)
  ?.metadata.faqs ?? [];

const tidy = (text: string) => text.replace(/\s*—\s*/g, ', ').replace(/(\d)–(\d)/g, '$1 to $2');

export const FAQ = faqSource.map((f) => ({ question: f.question, answer: tidy(f.answer) }));

/** Questions whose live answers conflict with current decisions. */
export const FAQ_NEEDS_REVIEW = ['What sizes are available?', 'How long does delivery take?'];

/** The cover is the live hero, unchanged. */
export const COVER: ContentComponent = homePages.find((p) => p.id === 'hero-home') as unknown as ContentComponent;

export const NEXT_CHAPTER = {
  heading: 'The next chapter',
  // PLACEHOLDER copy
  text: 'Every collection adds a chapter to this book. Leave your email and we will write when the next one is woven.',
};

export const LETTER = {
  heading: 'Write to us',
  text: 'Questions about a piece, its care, or its making? We read every letter.', // PLACEHOLDER
};

export const ORDER = {
  heading: 'Order card',
  shippingNote: 'Shipping to the US and Canada is included in every price.',
  preorderPlaceholder: 'Preorder terms appear here when preorders open.',
};

// -----------------------------------------------------------------------------
// Page list
// -----------------------------------------------------------------------------

export type BookPage =
  | { kind: 'endpaper' }
  | { kind: 'cover' }
  | { kind: 'story'; part: 1 | 2 }
  | { kind: 'chapter'; chapter: Chapter; part?: 'contents' | 'epigraph' }
  | { kind: 'garment'; product: Product; plate: string; caption: string; view: 'photo' | 'details' | 'both' }
  | { kind: 'care'; part: 1 | 2 }
  | { kind: 'letter' }
  | { kind: 'next-chapter' }
  | { kind: 'order' };

export interface PageEntry {
  key: string;
  page: BookPage;
  label: string; // for screen readers and the contents
}

const productBySku = (sku: string) => {
  const product = CATALOG.find((p) => p.sku === sku);
  if (!product) throw new Error(`Woven Book: no product ${sku} in the catalog`);
  return product;
};

/** One page per screen: phones, and the single-page desktop layout. */
export function buildSinglePages(): PageEntry[] {
  const pages: PageEntry[] = [
    { key: 'cover', page: { kind: 'cover' }, label: 'Cover' },
    { key: 'story-1', page: { kind: 'story', part: 1 }, label: 'Our Story' },
    { key: 'story-2', page: { kind: 'story', part: 2 }, label: 'The Intention' },
  ];
  for (const chapter of CHAPTERS) {
    pages.push({ key: chapter.id, page: { kind: 'chapter', chapter }, label: `Chapter ${chapter.number}` });
    for (const g of chapter.garments) {
      const product = productBySku(g.sku);
      pages.push({
        key: `${chapter.id}-${g.sku}`,
        page: { kind: 'garment', product, plate: g.plate, caption: g.caption, view: 'both' },
        label: `Plate ${g.plate}, ${product.name}`,
      });
    }
  }
  pages.push(
    { key: 'care-1', page: { kind: 'care', part: 1 }, label: 'Care' },
    { key: 'care-2', page: { kind: 'care', part: 2 }, label: 'Care, continued' },
    { key: 'letter', page: { kind: 'letter' }, label: 'Write to us' },
    { key: 'next-chapter', page: { kind: 'next-chapter' }, label: 'The next chapter' },
    { key: 'order', page: { kind: 'order' }, label: 'Order card' },
  );
  return pages;
}

/** Two pages per screen: desktop spreads. Each entry is [left, right]. */
export function buildSpreads(): [PageEntry | null, PageEntry | null][] {
  const spreads: [PageEntry | null, PageEntry | null][] = [
    [null, { key: 'cover', page: { kind: 'cover' }, label: 'Cover' }],
    [
      { key: 'story-1', page: { kind: 'story', part: 1 }, label: 'Our Story' },
      { key: 'story-2', page: { kind: 'story', part: 2 }, label: 'The Intention' },
    ],
  ];
  for (const chapter of CHAPTERS) {
    spreads.push([
      { key: `${chapter.id}-contents`, page: { kind: 'chapter', chapter, part: 'contents' }, label: `Chapter ${chapter.number}` },
      { key: `${chapter.id}-epigraph`, page: { kind: 'chapter', chapter, part: 'epigraph' }, label: chapter.epigraph },
    ]);
    for (const g of chapter.garments) {
      const product = productBySku(g.sku);
      spreads.push([
        { key: `${chapter.id}-${g.sku}-photo`, page: { kind: 'garment', product, plate: g.plate, caption: g.caption, view: 'photo' }, label: `Plate ${g.plate}, ${product.name}` },
        { key: `${chapter.id}-${g.sku}-details`, page: { kind: 'garment', product, plate: g.plate, caption: g.caption, view: 'details' }, label: `${product.name}, details` },
      ]);
    }
  }
  spreads.push(
    [
      { key: 'care-1', page: { kind: 'care', part: 1 }, label: 'Care' },
      { key: 'care-2', page: { kind: 'care', part: 2 }, label: 'Care, continued' },
    ],
    [
      { key: 'letter', page: { kind: 'letter' }, label: 'Write to us' },
      { key: 'next-chapter', page: { kind: 'next-chapter' }, label: 'The next chapter' },
    ],
    [{ key: 'order', page: { kind: 'order' }, label: 'Order card' }, { key: 'endpaper-back', page: { kind: 'endpaper' }, label: 'Back endpaper' }],
  );
  return spreads;
}
