// =============================================================================
// BOOK ENGINE (prototype)
// =============================================================================
// Owns which leaf is open and plays turns: by drag, tap at the page edges,
// arrow keys, or a call from the folio bar and hints.

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Vec } from './curl';
import { autoPoint, grabCorner, sceneLayers, type Geometry, type LeafKeys, type TurnKind } from './turners';

export interface BookHandle {
  next: () => void;
  prev: () => void;
  goTo: (index: number) => void;
  nudge: () => void;
}

interface BookProps {
  leaves: LeafKeys[];
  pages: Record<string, ReactNode>;
  geometry: Geometry;
  turn: TurnKind;
  speed: number;
  locked: boolean;
  initialIndex: number;
  onIndexChange: (index: number) => void;
  label: string;
}

interface Scene {
  a: number;
  t: number;
  point?: Vec | null;
  grabTop?: boolean;
}

const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

const INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role="button"], [data-no-turn]';

export const Book = forwardRef<BookHandle, BookProps>(function Book(
  { leaves, pages, geometry: g, turn, speed, locked, initialIndex, onIndexChange, label },
  ref,
) {
  const [scene, setScene] = useState<Scene>({ a: initialIndex, t: 0 });
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const animRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const last = leaves.length - 1;

  const busy = () => animRef.current !== null || dragRef.current?.mode === 'drag';

  // Report the open leaf once a turn settles.
  useEffect(() => {
    if (scene.t === 0 && !scene.point) onIndexChange(scene.a);
  }, [scene.a, scene.t, scene.point, onIndexChange]);

  // Keep the open leaf valid if the layout changes (phone to desktop, say).
  useEffect(() => {
    setScene({ a: Math.min(initialIndex, last), t: 0 });
    // Only when the set of leaves changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaves]);

  const stop = () => {
    if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    animRef.current = null;
  };

  /** Plays t from its current value to target, then settles on a leaf. */
  const animate = useCallback(
    (target: 0 | 1, opts: { duration?: number; ease?: (x: number) => number; releasePoint?: Vec | null; settle?: boolean } = {}) => {
      stop();
      const start = sceneRef.current;
      const t0 = start.t;
      const duration = opts.duration ?? Math.max(140, speed * Math.abs(target - t0));
      const ease = opts.ease ?? easeOut;
      const offset =
        opts.releasePoint && turn === 'curl'
          ? (() => {
              const auto = autoPoint(t0, g, start.grabTop);
              return { x: opts.releasePoint.x - auto.x, y: opts.releasePoint.y - auto.y };
            })()
          : null;
      const began = performance.now();
      const step = (now: number) => {
        const k = clamp01((now - began) / duration);
        const e = ease(k);
        const t = t0 + (target - t0) * e;
        let point: Vec | null = null;
        if (offset) {
          const auto = autoPoint(t, g, start.grabTop);
          point = { x: auto.x + offset.x * (1 - e), y: auto.y + offset.y * (1 - e) };
        }
        if (k < 1) {
          setScene({ a: start.a, t, point, grabTop: start.grabTop });
          animRef.current = requestAnimationFrame(step);
        } else {
          animRef.current = null;
          if (opts.settle === false) setScene({ a: start.a, t: 0 });
          else setScene({ a: target === 1 ? start.a + 1 : start.a, t: 0 });
        }
      };
      animRef.current = requestAnimationFrame(step);
    },
    [g, speed, turn],
  );

  const current = scene.t === 0 && !scene.point ? scene.a : null;

  const next = useCallback(() => {
    const s = sceneRef.current;
    if (busy() || s.t !== 0 || s.a >= last) return;
    setScene({ a: s.a, t: 0.0001 });
    sceneRef.current = { a: s.a, t: 0.0001 };
    animate(1, { duration: speed, ease: easeInOut });
     
  }, [animate, last, speed]);

  const prev = useCallback(() => {
    const s = sceneRef.current;
    if (busy() || s.t !== 0 || s.a <= 0) return;
    sceneRef.current = { a: s.a - 1, t: 0.9999 };
    setScene(sceneRef.current);
    animate(0, { duration: speed, ease: easeInOut });
     
  }, [animate, speed]);

  const goTo = useCallback(
    (index: number) => {
      const s = sceneRef.current;
      if (busy() || index < 0 || index > last || index === s.a) return;
      if (index === s.a + 1) return next();
      if (index === s.a - 1) return prev();
      stop();
      setScene({ a: index, t: 0 });
    },
     
    [last, next, prev],
  );

  /** A small lift of the next page and back, to show the book turns. */
  const nudge = useCallback(() => {
    const s = sceneRef.current;
    if (busy() || s.t !== 0 || s.a >= last) return;
    const began = performance.now();
    const duration = 1400;
    const step = (now: number) => {
      const k = clamp01((now - began) / duration);
      const t = 0.09 * Math.sin(Math.PI * k) * (k < 0.5 ? 1 : 1);
      if (k < 1) {
        setScene({ a: s.a, t: Math.max(0.0001, t) });
        animRef.current = requestAnimationFrame(step);
      } else {
        animRef.current = null;
        setScene({ a: s.a, t: 0 });
      }
    };
    animRef.current = requestAnimationFrame(step);
     
  }, [last]);

  useImperativeHandle(ref, () => ({ next, prev, goTo, nudge }), [next, prev, goTo, nudge]);

  useEffect(() => () => stop(), []);

  // ---------------------------------------------------------------------------
  // Keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (locked) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, select, [contenteditable="true"], .wb-drawer, .wb-tuning')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        prev();
      } else if (e.key === 'Home') {
        goTo(0);
      } else if (e.key === 'End') {
        goTo(last);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [locked, next, prev, goTo, last]);

  // ---------------------------------------------------------------------------
  // Drag and tap
  const dragRef = useRef<{
    id: number;
    x0: number;
    y0: number;
    mode: 'pending' | 'drag' | 'ignore';
    dir?: 'next' | 'prev';
    grabTop?: boolean;
    vx: number;
    lastX: number;
    lastT: number;
    point?: Vec | null;
    target: EventTarget | null;
  } | null>(null);

  const stageWidth = g.spread ? 2 * g.W : g.W;

  const progressFor = (dir: 'next' | 'prev', dx: number) => {
    if (turn === 'curl') {
      return dir === 'next' ? clamp01(-dx / (2 * g.W)) : clamp01(1 - dx / (g.spread ? 2 * g.W : g.W));
    }
    return dir === 'next' ? clamp01(-dx / stageWidth) : clamp01(1 - dx / stageWidth);
  };

  const pointFor = (dir: 'next' | 'prev', dx: number, dy: number, grabTop: boolean): Vec => {
    const G = grabCorner(g, grabTop);
    if (dir === 'next') return { x: G.x + dx, y: G.y + dy * 0.6 };
    return { x: -g.W + dx * (g.spread ? 1 : 2), y: G.y + dy * 0.6 };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (locked || busy() || sceneRef.current.t !== 0) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const rect = stageRef.current!.getBoundingClientRect();
    dragRef.current = {
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      mode: 'pending',
      grabTop: e.clientY - rect.top < rect.height * 0.4,
      vx: 0,
      lastX: e.clientX,
      lastT: performance.now(),
      target: e.target,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId || d.mode === 'ignore') return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    const now = performance.now();
    d.vx = 0.7 * ((e.clientX - d.lastX) / Math.max(1, now - d.lastT)) + 0.3 * d.vx;
    d.lastX = e.clientX;
    d.lastT = now;
    if (d.mode === 'pending') {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        d.mode = 'ignore';
        return;
      }
      const dir = dx < 0 ? 'next' : 'prev';
      const a = sceneRef.current.a;
      if ((dir === 'next' && a >= last) || (dir === 'prev' && a <= 0)) {
        d.mode = 'ignore';
        return;
      }
      d.mode = 'drag';
      d.dir = dir;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // Capture can fail if the pointer is already gone.
      }
      if (dir === 'prev') sceneRef.current = { a: a - 1, t: 1 };
    }
    if (d.mode === 'drag' && d.dir) {
      const t = progressFor(d.dir, dx);
      const point = turn === 'curl' ? pointFor(d.dir, dx, dy, !!d.grabTop) : null;
      d.point = point;
      const s = { a: sceneRef.current.a, t: Math.max(0.0001, t), point, grabTop: d.grabTop };
      sceneRef.current = s;
      setScene(s);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    if (d.mode === 'drag' && d.dir) {
      const t = sceneRef.current.t;
      const fling = d.vx;
      let target: 0 | 1;
      if (d.dir === 'next') target = (t > 0.15 && fling < 0.4) || fling < -0.35 ? 1 : 0;
      else target = (1 - t > 0.15 && fling > -0.4) || fling > 0.35 ? 0 : 1;
      animate(target, { releasePoint: d.point ?? null, duration: Math.max(160, speed * 0.75 * Math.abs(target - t)) });
      return;
    }
    if (d.mode === 'pending' && e.type === 'pointerup') {
      // A tap. Edges of the book turn; anything interactive is left alone.
      const el = d.target as HTMLElement | null;
      if (el?.closest?.(INTERACTIVE)) return;
      const rect = stageRef.current!.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      if (x > 0.85) next();
      else if (x < 0.15) prev();
    }
  };

  // ---------------------------------------------------------------------------
  const layers = useMemo(() => {
    const from = leaves[scene.a];
    const to = leaves[scene.a + 1] ?? null;
    return sceneLayers(turn, { from, to, t: scene.t, point: scene.point, grabTop: scene.grabTop }, g);
  }, [leaves, scene, turn, g]);

  // Stable DOM order: sort by key so pages never move in the DOM, only restyle.
  const ordered = useMemo(() => [...layers].sort((x, y) => (x.key < y.key ? -1 : 1)), [layers]);
  const visibleKeys = current !== null ? [leaves[current]?.left, leaves[current]?.right].filter(Boolean) : [];

  return (
    <div
      ref={stageRef}
      className={`wb-stage wb-stage--${turn}${g.spread ? ' wb-stage--spread' : ''}`}
      style={{ width: stageWidth, height: g.H }}
      role="region"
      aria-roledescription="book"
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {ordered.map((l) => {
        const open = !l.duplicate && !!l.pageKey && visibleKeys.includes(l.pageKey);
        const hidden = l.duplicate || (current !== null && !open);
        return (
          <div
            key={l.key}
            className={`wb-layer${l.pageKey ? '' : ' wb-layer--fx'}`}
            style={l.style}
            aria-hidden={hidden || undefined}
            {...(hidden ? { inert: '' } : {})}
          >
            {l.pageKey ? pages[l.pageKey] : null}
            {l.overlay ? <div className="wb-layer-shade" style={l.overlay} /> : null}
          </div>
        );
      })}
    </div>
  );
});
