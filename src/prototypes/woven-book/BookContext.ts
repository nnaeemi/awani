import { createContext, useContext } from 'react';
import type { BookSettings } from './directions';

export interface BookUi {
  settings: BookSettings;
  /** Key of the page whose flap is open, if any. Turning is locked while one is open. */
  openFlap: string | null;
  setOpenFlap: (key: string | null) => void;
  /** Chosen option (0 to 3) for each garment, by SKU. */
  variants: Record<string, number>;
  setVariant: (sku: string, index: number) => void;
  goToPage: (key: string) => void;
  spread: boolean;
  reducedMotion: boolean;
}

export const BookUiContext = createContext<BookUi | null>(null);

export function useBookUi(): BookUi {
  const ui = useContext(BookUiContext);
  if (!ui) throw new Error('useBookUi must be used inside the Woven Book');
  return ui;
}
