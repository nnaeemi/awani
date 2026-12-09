// =============================================================================
// WEAVE TO WORN (experiment)
// =============================================================================
// A cover gives two ways into one garment: the worn photo, or a close-up of
// the weave. Each garment page has one stage, where a native range control
// moves the camera between the weave and the whole photo. The camera runs
// outside React: dragging or easing writes one transform per frame, and the
// page only re-renders when the piece, the garment or the lens side changes.
// A pinch on the photo (two fingers, or a trackpad) moves the same control,
// and the view you're in carries to the next garment.
//
// Pieces are made to order. The four photos per garment are past pieces,
// shown as examples; the customer picks garment and weave colors for a new one.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { CATALOG, formatPrice } from '@/data/catalog';
import { ColorChoice, useMadeToOrder } from '@/components/MadeToOrder/MadeToOrder';
import { IMAGES } from '@/data/images.generated';
import { Picture } from '@/components/ui/Picture';
import type { Product } from '@/types/products';
import { COVER, EXPERIMENT_PRODUCTS, GARMENT_COPY, WEAVE_FRAMING, type WeaveFraming } from './presentation';
import { cameraFrame } from './weaveCamera';
import './CollectionExperiment.scss';

const EASE_MS = 440;

/** A smaller WebP copy made by `npm run images`, or the original if there is none. */
const copyOf = (src: string, width: number) => {
  const name = src.replace(/^\/images\//, '').replace(/\.[a-z]+$/i, '');
  return IMAGES[src]?.widths.includes(width) ? `/images/opt/${name}-${width}.webp` : src;
};

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Piece {
  sku: string;
  src: string;
  price: number;
  width: number;
  height: number;
  framing: WeaveFraming;
}

function piecesOf(product: Product): Piece[] {
  return product.variants
    .filter((variant) => WEAVE_FRAMING[variant.sku])
    .map((variant) => {
      const info = IMAGES[variant.image];
      return {
        sku: variant.sku,
        src: variant.image,
        price: variant.price,
        width: info?.width ?? 900,
        height: info?.height ?? 1600,
        framing: WEAVE_FRAMING[variant.sku],
      };
    });
}

const PRODUCTS = EXPERIMENT_PRODUCTS.map(({ sku, defaultIndex }) => {
  const product = CATALOG.find((item) => item.sku === sku);
  if (!product) throw new Error(`Catalog has no ${sku}`);
  return { product, pieces: piecesOf(product), defaultIndex };
});

const COVER_PRODUCT = PRODUCTS.findIndex(({ product }) => product.sku === COVER.sku);
if (COVER_PRODUCT < 0) throw new Error(`The cover garment ${COVER.sku} is not in the experiment`);

/** Which side of the slider the visitor is on: the text and teaser follow it. */
type Lens = 'weave' | 'worn';
const lensOf = (distance: number): Lens => (distance < 50 ? 'weave' : 'worn');

/**
 * A crop of the photo around its weave anchor, as a CSS background. `size` is
 * a background-size: zoom by height ("auto 260%") for a tall, narrow tile and
 * by width ("300% auto") for a wide one, so the crop always fills the tile.
 */
function weaveCrop(piece: Piece, size: string, at = piece.framing.anchor): CSSProperties {
  const [x, y] = at;
  return {
    backgroundImage: `url("${piece.src}")`,
    backgroundSize: size,
    backgroundPosition: `${x * 100}% ${y * 100}%`,
  };
}

/** Bring an element's top into view by scrolling up or down only, never sideways. */
function scrollToTop(target: HTMLElement, smooth = false) {
  const behavior: ScrollBehavior = smooth && !prefersReducedMotion() ? 'smooth' : 'auto';
  for (let el = target.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) {
      el.scrollBy({ top: target.getBoundingClientRect().top - el.getBoundingClientRect().top, behavior });
      return;
    }
  }
  window.scrollBy({ top: target.getBoundingClientRect().top, behavior });
}

export function CollectionExperiment() {
  const [entry, setEntry] = useState<{ distance: number } | null>(null);

  // Moving between the cover and a garment brings the top of this block into
  // view (it sits inside the home page), but not on first load. Only vertical
  // scrolling: scrollIntoView would also slide the book's page strip sideways.
  const rootRef = useRef<HTMLDivElement>(null);
  const shownEntry = useRef(entry);
  useLayoutEffect(() => {
    if (shownEntry.current === entry) return; // first load (also React's dev double run)
    shownEntry.current = entry;
    if (rootRef.current) scrollToTop(rootRef.current);
  }, [entry]);

  return (
    <div ref={rootRef} id="collection" className="weave-exp-root">
      {entry ? (
        <GarmentView
          startProduct={COVER_PRODUCT}
          startPiece={COVER.pieceIndex}
          startDistance={entry.distance}
          onCover={() => setEntry(null)}
        />
      ) : (
        <Cover onEnter={(distance) => setEntry({ distance })} />
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Cover: two ways into the same garment, the slider's two ends.
// -----------------------------------------------------------------------------

function Cover({ onEnter }: { onEnter: (distance: number) => void }) {
  const { product, pieces } = PRODUCTS[COVER_PRODUCT];
  const piece = pieces[COVER.pieceIndex];

  return (
    <div className="weave-exp">
      <header className="weave-exp__head">
        <span className="weave-exp__wordmark">AWANI</span>
        <span className="weave-exp__origin">Sacred Valley, Peru</span>
      </header>
      <main>
        <div className="weave-exp__cover">
          <button
            type="button"
            className="weave-exp__cover-worn"
            aria-label={`${product.name}: see the cut`}
            onClick={() => onEnter(100)}
          >
            <img src={piece.src} alt="" width={piece.width} height={piece.height} draggable={false} />
            <span className="weave-exp__cover-label">
              <strong>{product.name}</strong>
              <span>See the cut</span>
            </span>
          </button>
          <button
            type="button"
            className="weave-exp__cover-weave"
            style={weaveCrop(piece, 'auto 260%', COVER.crop)}
            aria-label={`${product.name}: see the weave`}
            onClick={() => onEnter(0)}
          >
            <span className="weave-exp__cover-label">
              <span>See the weave</span>
            </span>
          </button>
        </div>
        <section className="weave-exp__intro">
          <h2 className="weave-exp__title">Follow the weave</h2>
          <p>Start with the cut or look close at the cloth. Carry that view to the next piece.</p>
        </section>
      </main>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Garment page: the stage, the lens and the text that goes with it.
// -----------------------------------------------------------------------------

interface GarmentViewProps {
  startProduct: number;
  startPiece: number;
  /** 0 opens at the weave, 100 at the whole photo. */
  startDistance: number;
  onCover: () => void;
}

function GarmentView({ startProduct, startPiece, startDistance, onCover }: GarmentViewProps) {
  const [productIndex, setProductIndex] = useState(startProduct);
  const [selections, setSelections] = useState<number[]>(() =>
    PRODUCTS.map((p, i) => (i === startProduct ? startPiece : p.defaultIndex)),
  );
  const [chooserOpen, setChooserOpen] = useState(false);
  const [lens, setLens] = useState<Lens>(lensOf(startDistance));

  const { product, pieces } = PRODUCTS[productIndex];
  const pieceIndex = selections[productIndex];
  const piece = pieces[pieceIndex];
  const copy = GARMENT_COPY[product.sku];

  const stageRef = useRef<HTMLElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const weaveRef = useRef<HTMLButtonElement>(null);
  const wideRef = useRef<HTMLButtonElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const distanceRef = useRef(startDistance);
  const lensRef = useRef(lens);
  const closeScaleRef = useRef(1);
  const frameRef = useRef(0);
  const pieceRef = useRef(piece);
  pieceRef.current = piece;

  const draw = useCallback(() => {
    const stage = stageRef.current;
    const img = imgRef.current;
    if (!stage || !img) return;
    const current = pieceRef.current;
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height) return;
    const frame = cameraFrame({
      stage: { width, height },
      photo: { width: current.width, height: current.height },
      anchor: current.framing.anchor,
      closeZoom: current.framing.closeZoom,
      pixelRatio: window.devicePixelRatio || 1,
      distance: distanceRef.current,
    });
    closeScaleRef.current = frame.closeScale;
    img.style.width = `${frame.width}px`;
    img.style.height = `${frame.height}px`;
    img.style.transform = frame.transform;
  }, []);

  /**
   * Moves the camera and the control together. React renders only when the
   * visitor crosses the middle, to swap the text beside the lens.
   */
  const setDistance = useCallback(
    (value: number) => {
      distanceRef.current = value;
      const rounded = Math.round(value);
      const near = rounded === 0;
      const far = rounded === 100;
      const range = rangeRef.current;
      if (range) {
        range.value = String(rounded);
        range.style.setProperty('--progress', `${value}%`);
        range.setAttribute(
          'aria-valuetext',
          near ? 'Weave detail' : far ? pieceRef.current.framing.wideLabel : `Photo distance ${rounded} percent`,
        );
      }
      weaveRef.current?.setAttribute('aria-pressed', String(near));
      wideRef.current?.setAttribute('aria-pressed', String(far));
      const side = lensOf(value);
      if (side !== lensRef.current) {
        lensRef.current = side;
        setLens(side);
      }
      draw();
    },
    [draw],
  );

  const stopEasing = useCallback(() => {
    cancelAnimationFrame(frameRef.current);
    frameRef.current = 0;
  }, []);

  const easeTo = useCallback(
    (target: number) => {
      stopEasing();
      const start = distanceRef.current;
      if (prefersReducedMotion() || start === target) {
        setDistance(target);
        return;
      }
      const began = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - began) / EASE_MS);
        const eased = t * t * (3 - 2 * t);
        setDistance(start + (target - start) * eased);
        frameRef.current = t < 1 ? requestAnimationFrame(step) : 0;
      };
      frameRef.current = requestAnimationFrame(step);
    },
    [setDistance, stopEasing],
  );

  // A new piece keeps the current distance (or starts pulled back, if its
  // framing says so) and redraws before paint.
  useLayoutEffect(() => {
    setDistance(piece.framing.openWide ? 100 : distanceRef.current);
  }, [piece, setDistance]);

  // Pinch on the photo: spreading the fingers moves in towards the weave.
  // Scale is exponential in distance, so a pinch that doubles the gap between
  // the fingers doubles the photo's size, as a pinch-zoom would.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const zoomBy = (from: number, ratio: number) => {
      const steps = Math.log(closeScaleRef.current);
      if (steps <= 0 || !Number.isFinite(ratio) || ratio <= 0) return;
      setDistance(Math.max(0, Math.min(100, from - (100 * Math.log(ratio)) / steps)));
    };
    const gap = (touches: TouchList) =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

    let startGap = 0;
    let startAt = 0;
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      stopEasing();
      startGap = gap(event.touches);
      startAt = distanceRef.current;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !startGap) return;
      event.preventDefault(); // Stop the browser zooming the whole page.
      zoomBy(startAt, gap(event.touches) / startGap);
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) startGap = 0;
    };
    // A trackpad pinch arrives as a wheel event with the Ctrl key set.
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      stopEasing();
      zoomBy(distanceRef.current, Math.exp(-event.deltaY / 100));
    };
    // Safari's own pinch-to-zoom of the page.
    const onGesture = (event: Event) => event.preventDefault();

    stage.addEventListener('touchstart', onTouchStart, { passive: true });
    stage.addEventListener('touchmove', onTouchMove, { passive: false });
    stage.addEventListener('touchend', onTouchEnd);
    stage.addEventListener('touchcancel', onTouchEnd);
    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('gesturestart', onGesture);
    return () => {
      stage.removeEventListener('touchstart', onTouchStart);
      stage.removeEventListener('touchmove', onTouchMove);
      stage.removeEventListener('touchend', onTouchEnd);
      stage.removeEventListener('touchcancel', onTouchEnd);
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('gesturestart', onGesture);
    };
  }, [setDistance, stopEasing]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => draw());
    observer.observe(stage);
    return () => {
      observer.disconnect();
      stopEasing();
    };
  }, [draw, stopEasing]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (chooserOpen && dialog && !dialog.open) dialog.showModal();
  }, [chooserOpen]);

  const choosePiece = (index: number) => {
    stopEasing();
    setSelections((prev) => prev.map((value, i) => (i === productIndex ? index : value)));
    dialogRef.current?.close();
  };

  const switchProduct = (index: number) => {
    if (index === productIndex) return;
    stopEasing();
    setProductIndex(index);
  };

  // The next garment, shown in the current lens. A piece that never opens
  // close up (Kimono 1) is shown worn even from the weave side.
  const nextIndex = (productIndex + 1) % PRODUCTS.length;
  const next = PRODUCTS[nextIndex];
  const nextPiece = next.pieces[selections[nextIndex]];
  const nextLens: Lens = nextPiece.framing.openWide ? 'worn' : lens;
  const goNext = () => {
    switchProduct(nextIndex);
    const collection = document.getElementById('collection');
    if (collection) scrollToTop(collection, true);
  };

  return (
    <div className="weave-exp">
      <header className="weave-exp__head">
        <button type="button" className="weave-exp__wordmark" aria-label="AWANI, back to the cover" onClick={onCover}>
          AWANI
        </button>
        <nav className="weave-exp__nav" aria-label="Collection">
          {PRODUCTS.map(({ product: item }, index) => (
            <button
              key={item.sku}
              type="button"
              aria-pressed={index === productIndex}
              onClick={() => switchProduct(index)}
            >
              {item.name}
            </button>
          ))}
        </nav>
      </header>

      <main className="weave-exp__main">
        <figure
          className="weave-exp__stage"
          ref={stageRef}
          style={{ '--preview': `url("${copyOf(piece.src, 160)}")` } as CSSProperties}
        >
          <img
            key={piece.src}
            ref={imgRef}
            src={piece.src}
            alt={piece.framing.alt}
            decoding="async"
            draggable={false}
          />
        </figure>

        <section className="weave-exp__panel" aria-labelledby="weave-exp-title" data-sku={piece.sku}>
          <p className="weave-exp__piece" role="status">
            Past piece {pieceIndex + 1} of {pieces.length}
          </p>
          <div className="weave-exp__product">
            <h2 id="weave-exp-title" className="weave-exp__title">{product.name}</h2>
            <p className="weave-exp__price">Made to order / Alpaca / {formatPrice(piece.price)}</p>
            <p className="weave-exp__facts">
              Shipping included
              {product.metadata?.origin && (
                <>
                  <br />
                  {product.metadata.origin}
                </>
              )}
            </p>
          </div>

          <div className="weave-exp__lens">
            <button
              type="button"
              ref={weaveRef}
              aria-pressed={Math.round(startDistance) === 0}
              onClick={() => easeTo(0)}
            >
              Weave
            </button>
            <input
              ref={rangeRef}
              type="range"
              min={0}
              max={100}
              step={1}
              defaultValue={startDistance}
              aria-label="Photo distance"
              onChange={(event) => {
                stopEasing();
                setDistance(Number(event.currentTarget.value));
              }}
            />
            <button
              type="button"
              ref={wideRef}
              aria-pressed={Math.round(startDistance) === 100}
              onClick={() => easeTo(100)}
            >
              {piece.framing.wideLabel}
            </button>
          </div>

          {copy && (
            <div className="weave-exp__note">
              <h2>{lens === 'weave' ? 'Shalina up close' : 'The shape on the body'}</h2>
              <p>{lens === 'weave' ? copy.weave : copy.cut}</p>
            </div>
          )}

          <GarmentBuy key={product.sku} product={product} />

          <button
            type="button"
            className="weave-exp__choose"
            ref={chooseRef}
            aria-haspopup="dialog"
            onClick={() => setChooserOpen(true)}
          >
            Past pieces
          </button>
        </section>
      </main>

      <button type="button" className="weave-exp__next" onClick={goNext}>
        <span className="weave-exp__next-copy">
          <span className="weave-exp__micro">{nextLens === 'weave' ? 'Next in this view' : 'Next in the catalog'}</span>
          <strong>{next.product.name}</strong>
          <span className="weave-exp__next-link">
            {nextLens === 'weave' ? `See the ${next.product.name.toLowerCase()} weave` : 'See the cut'}
          </span>
        </span>
        <span
          className="weave-exp__next-photo"
          aria-hidden="true"
          style={
            nextLens === 'weave'
              ? weaveCrop(nextPiece, '300% auto')
              : { backgroundImage: `url("${copyOf(nextPiece.src, 480)}")` }
          }
        />
      </button>

      <dialog
        ref={dialogRef}
        className="weave-exp__chooser"
        aria-labelledby="weave-exp-chooser-title"
        onClose={() => {
          setChooserOpen(false);
          chooseRef.current?.focus();
        }}
        onClick={(event) => {
          // A tap on the dimmed backdrop closes the chooser.
          const dialog = dialogRef.current;
          if (!dialog || event.target !== dialog) return;
          const box = dialog.getBoundingClientRect();
          const inside =
            event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
          if (!inside) dialog.close();
        }}
      >
        {chooserOpen && (
          <>
            <div className="weave-exp__chooser-head">
              <h2 id="weave-exp-chooser-title">Past {product.name.toLowerCase()}s</h2>
              <button type="button" onClick={() => dialogRef.current?.close()}>
                Close
              </button>
            </div>
            <p className="weave-exp__chooser-note">
              Pieces made before. Each shalina motif varies from piece to piece, so yours will differ.
            </p>
            <div className="weave-exp__grid">
              {pieces.map((option, index) => (
                <button
                  key={option.sku}
                  type="button"
                  aria-pressed={index === pieceIndex}
                  aria-label={`Past piece ${index + 1}, ${option.framing.alt}`}
                  onClick={() => choosePiece(index)}
                >
                  <Picture src={option.src} sizes="120px" alt="" loading="lazy" decoding="async" />
                  <span>Piece {index + 1}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Buying: the photos are past pieces, so the customer picks the color for a
// new one. Same item in the bag as the shop cards (see MadeToOrder.tsx).

function GarmentBuy({ product }: { product: Product }) {
  const { made, garmentColor, setGarmentColor, addToBag } = useMadeToOrder(product);
  if (!made) return null;
  return (
    <div className="weave-exp__buy">
      <ColorChoice
        className="weave-exp__colors"
        label="Color"
        options={made.garmentColors}
        value={garmentColor}
        onChange={setGarmentColor}
      />
      <button type="button" className="weave-exp__add" onClick={addToBag}>
        Add to bag / {formatPrice(made.price)}
      </button>
    </div>
  );
}
