// =============================================================================
// THE WOVEN BOOK: DIRECTIONS AND SETTINGS (prototype)
// =============================================================================
// Each direction is a preset of the same settings, so the tuning panel can mix
// them. In the real build these settings live in a config file Neema can edit.

export type TurnStyle = 'curl' | 'slide' | 'fold';
export type HintStyle = 'peek' | 'ribbon' | 'tab' | 'none';
export type FlapStyle = 'gatefold' | 'fold-down' | 'tri-fold' | 'sheet';
export type PhotoStyle = 'plate' | 'bleed' | 'tucked';
export type FontPairing = 'garamond-lora' | 'garamond-inter';
export type DesktopLayout = 'spread' | 'single';

export interface BookSettings {
  turn: TurnStyle;
  speed: number; // ms for a full turn
  hint: HintStyle;
  nudge: boolean; // one-time turn demo on first visit
  flap: FlapStyle;
  photo: PhotoStyle;
  fonts: FontPairing;
  desktop: DesktopLayout;
  paper: {
    grain: number; // 0..1
    creases: number; // 0..1
    edges: number; // 0..1
    gutter: number; // 0..1
  };
}

export interface Direction {
  id: 'a' | 'b' | 'c';
  name: string;
  summary: string;
  settings: BookSettings;
}

export const DIRECTIONS: Direction[] = [
  {
    id: 'a',
    name: 'Hand-bound book',
    summary: 'Pages curl under your finger. Details open as a gatefold from the page edge.',
    settings: {
      turn: 'curl',
      speed: 900,
      hint: 'peek',
      nudge: true,
      flap: 'gatefold',
      photo: 'plate',
      fonts: 'garamond-lora',
      desktop: 'spread',
      paper: { grain: 0.55, creases: 0.1, edges: 0.6, gutter: 0.7 },
    },
  },
  {
    id: 'b',
    name: 'Exhibition catalog',
    summary: 'Quiet plates and captions. Pages slide. Details unfold down like a newspaper fold.',
    settings: {
      turn: 'slide',
      speed: 520,
      hint: 'ribbon',
      nudge: false,
      flap: 'fold-down',
      photo: 'bleed',
      fonts: 'garamond-inter',
      desktop: 'single',
      paper: { grain: 0.25, creases: 0, edges: 0.15, gutter: 0.25 },
    },
  },
  {
    id: 'c',
    name: 'Folded cloth',
    summary: 'Pages fold along a crease. The photo unfolds in thirds to show what is behind it.',
    settings: {
      turn: 'fold',
      speed: 800,
      hint: 'tab',
      nudge: true,
      flap: 'tri-fold',
      photo: 'tucked',
      fonts: 'garamond-lora',
      desktop: 'spread',
      paper: { grain: 0.45, creases: 0.7, edges: 0.35, gutter: 0.5 },
    },
  },
];

export function getDirection(id: string | undefined): Direction {
  return DIRECTIONS.find((d) => d.id === id) ?? DIRECTIONS[0];
}
