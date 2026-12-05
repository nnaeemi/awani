// =============================================================================
// FOLD-OUT FLAPS (prototype)
// =============================================================================
// The garment details live behind a fold. Four ways to open it:
//   gatefold  one panel swings in from the page edge (direction A)
//   fold-down three strips unfold upward like a folded newspaper (B)
//   tri-fold  the photo folds away in thirds to show what is behind it (C)
//   sheet     plain bottom sheet, the fallback if folds feel fiddly

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { FlapStyle } from './directions';

interface PanelProps {
  kind: Exclude<FlapStyle, 'tri-fold'>;
  open: boolean;
  label: string;
  onClose: () => void;
  /** Three parts, top to bottom: options, facts, buy. */
  sections: [ReactNode, ReactNode, ReactNode];
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className="wb-flap-close" onClick={onClose}>
      Fold away
    </button>
  );
}

function useFocusOnOpen(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => ref.current?.querySelector<HTMLElement>('.wb-flap-close')?.focus({ preventScroll: true }), 60);
    return () => window.clearTimeout(id);
  }, [open]);
  return ref;
}

export function FlapPanel({ kind, open, label, onClose, sections }: PanelProps) {
  const ref = useFocusOnOpen(open);
  const common = {
    ref,
    role: 'dialog' as const,
    'aria-label': label,
    'aria-hidden': !open || undefined,
    ...(open ? {} : { inert: '' }),
    'data-no-turn': true,
  };

  if (kind === 'fold-down') {
    return (
      <div className={`wb-flap wb-flap--fold-down${open ? ' is-open' : ''}`} {...common}>
        <div className="wb-strip wb-strip--1">
          <div className="wb-strip-face">{sections[2]}</div>
          <div className="wb-strip wb-strip--2">
            <div className="wb-strip-face">{sections[1]}</div>
            <div className="wb-strip wb-strip--3">
              <div className="wb-strip-face">
                <CloseButton onClose={onClose} />
                {sections[0]}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`wb-flap wb-flap--${kind}${open ? ' is-open' : ''}`} {...common}>
      <div className="wb-flap-body">
        <CloseButton onClose={onClose} />
        {sections[0]}
        {sections[1]}
        {sections[2]}
      </div>
      <div className="wb-flap-shade" aria-hidden />
    </div>
  );
}

// -----------------------------------------------------------------------------

interface TriFoldProps {
  open: boolean;
  image: string;
  alt: string;
  label: string;
  onOpen: () => void;
  onClose: () => void;
  sections: [ReactNode, ReactNode, ReactNode];
}

/** The photo is cut into three panels that fold away to the left. */
export function TriFold({ open, image, alt, label, onOpen, onClose, sections }: TriFoldProps) {
  const regionRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const ref = useFocusOnOpen(open);

  useLayoutEffect(() => {
    const el = regionRef.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Cover-fit a 9:16 photo across the three strips.
  const scale = Math.max(size.w / 900, size.h / 1600) || 0;
  const bw = 900 * scale;
  const bh = 1600 * scale;
  const ox = (size.w - bw) / 2;
  const oy = (size.h - bh) / 2;
  const strip = (k: number) => ({
    backgroundImage: `url(${image})`,
    backgroundSize: `${bw}px ${bh}px`,
    backgroundPosition: `${ox - (k * size.w) / 3}px ${oy}px`,
  });

  return (
    <div ref={regionRef} className={`wb-trifold${open ? ' is-open' : ''}`}>
      <div
        ref={ref}
        className="wb-trifold-under"
        role="dialog"
        aria-label={label}
        aria-hidden={!open || undefined}
        {...(open ? {} : { inert: '' })}
        data-no-turn
      >
        <CloseButton onClose={onClose} />
        {sections[0]}
        {sections[1]}
        {sections[2]}
      </div>
      <button
        type="button"
        className="wb-trifold-photo"
        aria-label={`${alt}. Unfold to see the details.`}
        aria-hidden={open || undefined}
        tabIndex={open ? -1 : 0}
        onClick={onOpen}
      >
        <span className="wb-tri wb-tri--1" style={strip(0)}>
          <span className="wb-tri-shade" />
          <span className="wb-tri wb-tri--2" style={strip(1)}>
            <span className="wb-tri-shade" />
            <span className="wb-tri wb-tri--3" style={strip(2)}>
              <span className="wb-tri-shade" />
            </span>
          </span>
        </span>
      </button>
    </div>
  );
}
