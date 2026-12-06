// =============================================================================
// WEAVE TO WORN (experiment)
// =============================================================================
// Opens on a tight crop of the cloth. A native range control pulls the camera
// back along the same band until the whole photo shows. The camera runs
// outside React: dragging or easing writes one transform per frame, and the
// rest of the page only re-renders when the piece or garment changes.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CATALOG } from '@/data/catalog';
import { IMAGES } from '@/data/images.generated';
import { Picture } from '@/components/ui/Picture';
import type { Product } from '@/types/products';
import { EXPERIMENT_PRODUCTS, WEAVE_FRAMING, type WeaveFraming } from './presentation';
import { cameraFrame } from './weaveCamera';
import './CollectionExperiment.scss';

const EASE_MS = 440;

const formatPrice = (cents: number) =>
  `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: cents % 100 ? 2 : 0 })}`;

const thumbOf = (src: string) => {
  const name = src.replace(/^\/images\//, '').replace(/\.[a-z]+$/i, '');
  return IMAGES[src] ? `/images/opt/${name}-160.webp` : src;
};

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

export function CollectionExperiment() {
  const [productIndex, setProductIndex] = useState(0);
  const [selections, setSelections] = useState<number[]>(() => PRODUCTS.map((p) => p.defaultIndex));
  const [chooserOpen, setChooserOpen] = useState(false);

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
      distance: distanceRef.current,
    });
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

  // A new piece keeps the current distance and redraws before paint.
  useLayoutEffect(() => {
    setDistance(distanceRef.current);
  }, [piece, setDistance]);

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

  const facts = useMemo(
    () => [product.sizes.join(', '), product.metadata?.material, product.metadata?.origin].filter(Boolean),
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
            Piece {pieceIndex + 1} of {pieces.length}
          </p>
          <div className="weave-exp__product">
            <h1 id="weave-exp-title">{product.name}</h1>
            <p className="weave-exp__price">{formatPrice(piece.price)}</p>
            <p className="weave-exp__facts">
              {facts[0]} · {facts[1]}
              <br />
              {facts[2]}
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

          <button
            type="button"
            className="weave-exp__choose"
            ref={chooseRef}
            aria-haspopup="dialog"
            onClick={() => setChooserOpen(true)}
          >
            Choose a piece
          </button>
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
                  aria-label={`Piece ${index + 1}, ${option.framing.alt}`}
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
