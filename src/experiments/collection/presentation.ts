// =============================================================================
// WEAVE-TO-WORN PRESENTATION DATA (experiment)
// =============================================================================
// How each photo is framed on the garment pages (home page, page 2). Prices, names, sizes and
// SKUs come from src/data/catalog.ts; this file only says where the camera
// looks. Keyed by variant SKU, so a piece keeps its framing if the catalog
// order changes. "Option N" on screen matches the shop, the bag and checkout.

export interface WeaveFraming {
  /** Point the close view centres on, as a fraction of the photo (0 to 1). */
  anchor: [number, number];
  /** Extra zoom at the close end, beyond the cover fit of the stage. */
  closeZoom: number;
  alt: string;
  /** Label for the far end: "As worn", or "Full photo" for detail and off-body shots. */
  wideLabel: 'As worn' | 'Full photo';
  /** A matched close-up photograph of the same motif, once one exists. */
  macroSrc?: string;
  /**
   * Show this piece pulled back to the whole photo when it is chosen, rather
   * than at the current distance. Visitors can still slide in to the weave.
   */
  openWide?: boolean;
}

export const WEAVE_FRAMING: Record<string, WeaveFraming> = {
  'AWANI-KIMONO-V1': {
    // Up close, this band's hooked-cross motif reads as a swastika to many US
    // visitors, so the piece is never shown close up first.
    openWide: true,
    anchor: [0.43, 0.57],
    closeZoom: 2.5,
    wideLabel: 'As worn',
    alt: 'Brown kimono with cream woven bands, worn against a stone wall',
  },
  'AWANI-KIMONO-V2': {
    anchor: [0.5, 0.56],
    closeZoom: 2.0,
    wideLabel: 'Full photo',
    alt: 'Light kimono with a narrow patterned brown band, a close worn view',
  },
  'AWANI-KIMONO-V3': {
    anchor: [0.45, 0.53],
    closeZoom: 2.4,
    wideLabel: 'As worn',
    alt: 'Ivory kimono with a dark brown woven band, worn against a gray wall',
  },
  'AWANI-KIMONO-V4': {
    anchor: [0.54, 0.64],
    closeZoom: 2.4,
    wideLabel: 'As worn',
    alt: 'Light blue kimono with contrasting woven bands, worn in front of a mural',
  },
  'AWANI-PONCHO-V1': {
    anchor: [0.35, 0.55],
    closeZoom: 2.3,
    wideLabel: 'As worn',
    alt: 'Dark hooded poncho with a brown woven band down the back',
  },
  'AWANI-PONCHO-V2': {
    anchor: [0.63, 0.54],
    closeZoom: 2.0,
    wideLabel: 'Full photo',
    alt: 'Olive poncho with a contrasting cream-and-black band, shown in detail',
  },
  'AWANI-PONCHO-V3': {
    anchor: [0.45, 0.68],
    closeZoom: 2.5,
    wideLabel: 'As worn',
    alt: 'Cream hooded poncho with a dark center band, worn in front of a mural',
  },
  'AWANI-PONCHO-V4': {
    anchor: [0.48, 0.31],
    closeZoom: 2.2,
    wideLabel: 'Full photo',
    alt: 'Gray hooded poncho with a striped trim, displayed indoors',
  },
};

/**
 * The garments in the experiment, in tab order (the shop's order), with the
 * piece each opens on. The page opens on Poncho option 3.
 */
export const EXPERIMENT_PRODUCTS = [
  { sku: 'AWANI-PONCHO', defaultIndex: 2 },
  { sku: 'AWANI-KIMONO', defaultIndex: 2 },
] as const;

/**
 * Text beside the lens, keyed by garment SKU. "cut" shows near the As worn end
 * and "weave" near the Weave end. Wording from the Follow the weave prototype.
 */
export const GARMENT_COPY: Record<string, { cut: string; weave: string }> = {
  'AWANI-PONCHO': {
    cut: 'A hooded alpaca layer with a fringed edge and a woven panel down the back.',
    weave: 'On these ponchos, long bands of weave run down from the hood. The pattern and its scale vary by piece.',
  },
  'AWANI-KIMONO': {
    cut: 'An open front, with shalina running from the collar down both edges.',
    weave:
      'One front panel carries small repeats. Another opens into a line of larger diamonds. Each shalina motif varies from piece to piece.',
  },
};

/**
 * The cover's two ways in: this garment, opened at the worn photo or at the
 * weave. `crop` centres the narrow close-up tile on the dark band, a little
 * right of the stage's anchor.
 */
export const COVER = { sku: 'AWANI-PONCHO', pieceIndex: 2, crop: [0.5, 0.6] as [number, number] } as const;
