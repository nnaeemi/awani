// =============================================================================
// WEAVE TO WORN (experiment)
// =============================================================================
// Opens on a tight crop of the cloth. A native range control pulls the camera
// back along the same band until the whole photo shows. The camera runs
// outside React: dragging or easing writes one transform per frame, and the
// rest of the page only re-renders when the piece or garment changes. A pinch
// on the photo (two fingers, or a trackpad) moves the same control.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CATALOG, formatPrice } from '@/data/catalog';
import { useShoppingBag } from '@/contexts/ShoppingBagContext';
import { useToast } from '@/contexts/ToastContext';
import { IMAGES } from '@/data/images.generated';
import { Picture } from '@/components/ui/Picture';
import type { Product } from '@/types/products';
import { EXPERIMENT_PRODUCTS, WEAVE_FRAMING, type WeaveFraming } from './presentation';
import { cameraFrame } from './weaveCamera';
import './CollectionExperiment.scss';

const EASE_MS = 440;

const thumbOf = (src: string) => {
  const name = src.replace(/^\/images\//, '').replace(/\.[a-z]+$/i, '');
  return IMAGES[src] ? `/images/opt/${name}-160.webp` : src;
};

interface Piece {
  sku: string;
  /** "Poncho - Option 3", as the bag, checkout and order emails name it. */
  variantName: string;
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
        variantName: variant.variantName,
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

export function CollectionExperiment() {
  const [productIndex, setProductIndex] = useState(0);
  const [selections, setSelections] = useState<number[]>(() => PRODUCTS.map((p) => p.defaultIndex));
  const [chooserOpen, setChooserOpen] = useState(false);
  const { addItem, openBag } = useShoppingBag();
  const toast = useToast();

  const { product, pieces } = PRODUCTS[productIndex];
  const pieceIndex = selections[productIndex];
  const piece = pieces[pieceIndex];

  const stageRef = useRef<HTMLElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const weaveRef = useRef<HTMLButtonElement>(null);
  const wideRef = useRef<HTMLButtonElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const distanceRef = useRef(0);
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

  /** Moves the camera and the control together, without a React render. */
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
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced || start === target) {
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
    let startDistance = 0;
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      stopEasing();
      startGap = gap(event.touches);
      startDistance = distanceRef.current;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !startGap) return;
      event.preventDefault(); // Stop the browser zooming the whole page.
      zoomBy(startDistance, gap(event.touches) / startGap);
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

  // Dark page behind iOS overscroll, only while this route is open.
  useEffect(() => {
    document.body.classList.add('weave-exp-body');
    return () => document.body.classList.remove('weave-exp-body');
  }, []);

  useEffect(() => {
    document.title = `AWANI | ${product.name} ${pieceIndex + 1}`;
  }, [product.name, pieceIndex]);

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

  const addToBag = () => {
    addItem({
      categoryName: product.name,
      productName: piece.variantName,
      image: piece.src,
      price: piece.price,
      priceDisplay: formatPrice(piece.price),
      size: product.sizes[0] ?? '',
      description: product.description,
      categoryDescription: product.description,
      sku: piece.sku,
    });
    toast.success('Added to shopping bag');
    openBag();
  };

  // "One Size · Pure Alpaca Wool" on one line, the origin on the next; a
  // missing fact is left out rather than leaving a stray dot.
  const facts = useMemo(
    () => ({
      line: [product.sizes.join(', '), product.metadata?.material].filter(Boolean).join(' · '),
      origin: product.metadata?.origin,
    }),
    [product],
  );

  return (
    <div className="weave-exp">
      <header className="weave-exp__head">
        <span className="weave-exp__wordmark">AWANI</span>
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
          style={{ '--preview': `url("${thumbOf(piece.src)}")` } as CSSProperties}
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
            Option {pieceIndex + 1} of {pieces.length}
          </p>
          <div className="weave-exp__product">
            <h1 id="weave-exp-title">{product.name}</h1>
            <p className="weave-exp__price">{formatPrice(piece.price)}</p>
            <p className="weave-exp__facts">
              {facts.line}
              {facts.origin && (
                <>
                  <br />
                  {facts.origin}
                </>
              )}
            </p>
          </div>

          <div className="weave-exp__lens">
            <button type="button" ref={weaveRef} aria-pressed="true" onClick={() => easeTo(0)}>
              Weave
            </button>
            <input
              ref={rangeRef}
              type="range"
              min={0}
              max={100}
              step={1}
              defaultValue={0}
              aria-label="Photo distance"
              aria-valuetext="Weave detail"
              onChange={(event) => {
                stopEasing();
                setDistance(Number(event.currentTarget.value));
              }}
            />
            <button type="button" ref={wideRef} aria-pressed="false" onClick={() => easeTo(100)}>
              {piece.framing.wideLabel}
            </button>
          </div>

          <div className="weave-exp__actions">
            <button type="button" className="weave-exp__add" onClick={addToBag}>
              Add to bag
            </button>
            <button
              type="button"
              className="weave-exp__choose"
              ref={chooseRef}
              aria-haspopup="dialog"
              onClick={() => setChooserOpen(true)}
            >
              All options
            </button>
          </div>
        </section>
      </main>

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
              <h2 id="weave-exp-chooser-title">Choose a {product.name.toLowerCase()}</h2>
              <button type="button" onClick={() => dialogRef.current?.close()}>
                Close
              </button>
            </div>
            <div className="weave-exp__grid">
              {pieces.map((option, index) => (
                <button
                  key={option.sku}
                  type="button"
                  aria-pressed={index === pieceIndex}
                  aria-label={`Option ${index + 1}, ${option.framing.alt}`}
                  onClick={() => choosePiece(index)}
                >
                  <Picture src={option.src} sizes="120px" alt="" loading="lazy" decoding="async" />
                  <span>Option {index + 1}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
