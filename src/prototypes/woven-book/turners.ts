// =============================================================================
// TURNERS: how one leaf becomes the next (prototype)
// =============================================================================
// A turner describes the scene "leaf a is turning into leaf a+1" at progress
// t (0 = not started, 1 = done) as a list of layers. Turning back is the same
// scene played from t = 1 to 0. Layers are keyed by page, so a page keeps its
// DOM node (and a playing video) while it moves between roles.

import type { CSSProperties } from 'react';
import { backMatrix, curlFrame, foldGradient, matrixCss, polygonCss, type Vec } from './curl';

export type TurnKind = 'curl' | 'slide' | 'fold' | 'crossfade';

/** Page keys that make up one leaf: a single page, or a two-page spread. */
export interface LeafKeys {
  left?: string | null;
  right: string | null;
}

export interface Layer {
  key: string;
  /** Page to draw, or nothing for an effect layer. */
  pageKey?: string;
  style: CSSProperties;
  /** Optional shading drawn on top of the layer, sharing its clip and transform. */
  overlay?: CSSProperties;
  /** A copy shown only for the effect: hidden from screen readers and focus. */
  duplicate?: boolean;
}

export interface Geometry {
  W: number; // one page
  H: number;
  spread: boolean;
}

export interface SceneInput {
  from: LeafKeys;
  to: LeafKeys | null;
  t: number;
  /** Curl only: where the lifted corner is (right-page coordinates). */
  point?: Vec | null;
  grabTop?: boolean;
}

const px = (n: number) => `${n}px`;

function box(g: Geometry, side: 'left' | 'right'): CSSProperties {
  const left = g.spread && side === 'right' ? g.W : 0;
  return { left: px(left), top: 0, width: px(g.W), height: px(g.H) };
}

/** Layers for a leaf lying still. */
export function restingLayers(leaf: LeafKeys, g: Geometry, z = 2): Layer[] {
  const out: Layer[] = [];
  if (g.spread && leaf.left) out.push({ key: leaf.left, pageKey: leaf.left, style: { ...box(g, 'left'), zIndex: z } });
  if (leaf.right) out.push({ key: leaf.right, pageKey: leaf.right, style: { ...box(g, 'right'), zIndex: z } });
  return out;
}

/** The corner's path when the book turns a page by itself. */
export function autoPoint(t: number, g: Geometry, grabTop = false): Vec {
  const y0 = grabTop ? 0 : g.H;
  const lift = g.H * 0.14 * Math.sin(Math.PI * t);
  return { x: g.W - 2 * g.W * t, y: grabTop ? y0 + lift : y0 - lift };
}

export function grabCorner(g: Geometry, grabTop = false): Vec {
  return { x: g.W, y: grabTop ? 0 : g.H };
}

// -----------------------------------------------------------------------------

function curl(s: SceneInput, g: Geometry): Layer[] {
  const { from, to } = s;
  if (!to) return restingLayers(from, g);
  const G = grabCorner(g, s.grabTop);
  const P = s.point ?? autoPoint(s.t, g, s.grabTop);
  const frame = curlFrame(g.W, g.H, G, P);
  const layers: Layer[] = [];
  const right = box(g, 'right');

  // Still pages: the left page of the open spread, and the next right page.
  if (g.spread && from.left) layers.push({ key: from.left, pageKey: from.left, style: { ...box(g, 'left'), zIndex: 1 } });
  if (to.right) layers.push({ key: to.right, pageKey: to.right, style: { ...right, zIndex: 1 } });

  if (!frame) {
    if (from.right) layers.push({ key: from.right, pageKey: from.right, style: { ...right, zIndex: 3 } });
    // Keep the back page mounted so it doesn't reload mid-turn.
    if (g.spread && to.left) layers.push({ key: to.left, pageKey: to.left, style: { ...right, zIndex: 0, visibility: 'hidden' } });
    return layers;
  }

  const { n, m } = frame;
  const foldedCss = polygonCss(frame.folded);
  // Shadow cast by the lifted leaf onto the page underneath.
  layers.push({
    key: 'fx-cast',
    style: {
      ...right,
      zIndex: 2,
      pointerEvents: 'none',
      clipPath: foldedCss,
      background: foldGradient(g.W, g.H, n, m, [
        [0, 'rgba(40,28,18,0.32)'],
        [Math.min(60, g.W * 0.18), 'rgba(40,28,18,0)'],
      ]),
    },
  });

  if (from.right) {
    layers.push({
      key: from.right,
      pageKey: from.right,
      style: { ...right, zIndex: 3, clipPath: polygonCss(frame.front) },
      overlay: {
        background: foldGradient(g.W, g.H, { x: -n.x, y: -n.y }, m, [
          [0, 'rgba(40,28,18,0.16)'],
          [28, 'rgba(40,28,18,0)'],
        ]),
      },
    });
  }

  // The back of the leaf, mirrored across the fold line.
  const bm = backMatrix(frame.matrix, g.W);
  const mirrored = frame.folded.map((p) => ({ x: g.W - p.x, y: p.y }));
  const lineInBack = { x: g.W - m.x, y: m.y };
  const nBack = { x: -n.x, y: n.y };
  const backStyle: CSSProperties = {
    ...right,
    zIndex: 4,
    transformOrigin: '0 0',
    transform: matrixCss(bm),
    clipPath: polygonCss(mirrored),
  };
  const backShade = {
    background: foldGradient(g.W, g.H, nBack, lineInBack, [
      [0, 'rgba(40,28,18,0.22)'],
      [10, 'rgba(255,250,240,0.18)'],
      [Math.max(40, g.W * 0.3), 'rgba(40,28,18,0.02)'],
      [g.W * 1.2, 'rgba(40,28,18,0.12)'],
    ]),
  };
  if (g.spread && to.left) {
    layers.push({ key: to.left, pageKey: to.left, style: backStyle, overlay: backShade });
  } else {
    layers.push({ key: 'fx-back', style: { ...backStyle, pointerEvents: 'none', background: '#efe5d3' }, overlay: backShade });
  }
  return layers;
}

// -----------------------------------------------------------------------------

function slide(s: SceneInput, g: Geometry): Layer[] {
  const { from, to, t } = s;
  if (!to) return restingLayers(from, g);
  const SW = g.spread ? 2 * g.W : g.W;
  const layers: Layer[] = [];
  const under = 0.97 + 0.03 * t;
  const dim = `rgba(40,28,18,${(0.2 * (1 - t)).toFixed(3)})`;
  const sides: ('left' | 'right')[] = g.spread ? ['left', 'right'] : ['right'];
  for (const side of sides) {
    const kTo = to[side];
    if (kTo) {
      const b = box(g, side);
      const originX = SW / 2 - (parseFloat(String(b.left)) || 0);
      layers.push({
        key: kTo,
        pageKey: kTo,
        style: { ...b, zIndex: 1, transformOrigin: `${originX}px 50%`, transform: `scale(${under})` },
        overlay: { background: dim },
      });
    }
    const kFrom = from[side];
    if (kFrom) {
      const b = box(g, side);
      const originX = SW / 2 - (parseFloat(String(b.left)) || 0);
      layers.push({
        key: kFrom,
        pageKey: kFrom,
        style: {
          ...b,
          zIndex: 3,
          transformOrigin: `${originX}px 100%`,
          transform: `translateX(${(-t * (SW + 40)).toFixed(1)}px) rotate(${(-2.5 * t).toFixed(2)}deg)`,
          boxShadow: t > 0 ? `0 10px 40px rgba(40,28,18,${(0.28 * Math.min(1, t * 6)).toFixed(3)})` : undefined,
        },
      });
    }
  }
  return layers;
}

// -----------------------------------------------------------------------------

function fold(s: SceneInput, g: Geometry): Layer[] {
  const { from, to, t } = s;
  if (!to) return restingLayers(from, g);
  const lift = Math.sin(Math.PI * t);
  const shade = (a: number) => ({ background: `rgba(40,28,18,${a.toFixed(3)})` });
  const angle = -180 * t;

  if (g.spread) {
    const layers: Layer[] = [];
    const L = box(g, 'left');
    const R = box(g, 'right');
    if (from.left) layers.push({ key: from.left, pageKey: from.left, style: { ...L, zIndex: 1 }, overlay: shade(0.18 * lift * (t > 0.5 ? 1 : 0.4)) });
    if (to.right) layers.push({ key: to.right, pageKey: to.right, style: { ...R, zIndex: 1 }, overlay: shade(0.22 * (1 - t)) });
    if (from.right)
      layers.push({
        key: from.right,
        pageKey: from.right,
        style: { ...R, zIndex: 3, transformOrigin: '0 50%', transform: `rotateY(${angle}deg)`, backfaceVisibility: 'hidden' },
        overlay: shade(0.3 * t),
      });
    if (to.left)
      layers.push({
        key: to.left,
        pageKey: to.left,
        style: { ...L, zIndex: 3, transformOrigin: '100% 50%', transform: `rotateY(${180 + angle}deg)`, backfaceVisibility: 'hidden' },
        overlay: shade(0.3 * (1 - t)),
      });
    return layers;
  }

  // One page folds along its middle crease, like cloth folded in half.
  const full = box(g, 'right');
  const layers: Layer[] = [];
  if (from.right) {
    layers.push({ key: from.right, pageKey: from.right, style: { ...full, zIndex: 1, clipPath: 'inset(0 50% 0 0)' }, overlay: shade(0.16 * lift * (t > 0.5 ? 1 : 0.3)) });
    layers.push({
      key: `${from.right}~fold`,
      pageKey: from.right,
      duplicate: true,
      style: { ...full, zIndex: 3, clipPath: 'inset(0 0 0 50%)', transformOrigin: '50% 50%', transform: `rotateY(${angle}deg)`, backfaceVisibility: 'hidden' },
      overlay: shade(0.32 * t),
    });
  }
  if (to.right) {
    layers.push({ key: to.right, pageKey: to.right, style: { ...full, zIndex: 1, clipPath: 'inset(0 0 0 50%)' }, overlay: shade(0.22 * (1 - t)) });
    layers.push({
      key: `${to.right}~fold`,
      pageKey: to.right,
      duplicate: true,
      style: { ...full, zIndex: 3, clipPath: 'inset(0 50% 0 0)', transformOrigin: '50% 50%', transform: `rotateY(${180 + angle}deg)`, backfaceVisibility: 'hidden' },
      overlay: shade(0.32 * (1 - t)),
    });
  }
  return layers;
}

// -----------------------------------------------------------------------------

function crossfade(s: SceneInput, g: Geometry): Layer[] {
  const { from, to, t } = s;
  if (!to) return restingLayers(from, g);
  return [
    ...restingLayers(to, g, 1).map((l) => ({ ...l, style: { ...l.style, opacity: t } })),
    ...restingLayers(from, g, 2).map((l) => ({ ...l, style: { ...l.style, opacity: 1 - t } })),
  ];
}

export function sceneLayers(kind: TurnKind, s: SceneInput, g: Geometry): Layer[] {
  if (s.t <= 0 && !s.point) {
    // At rest: draw the open leaf, and keep the next one mounted but hidden so
    // its photos are already decoded when a turn starts.
    const rest = restingLayers(s.from, g);
    if (s.to) {
      const shown = new Set(rest.map((l) => l.key));
      for (const l of restingLayers(s.to, g, 0)) {
        if (!shown.has(l.key)) rest.push({ ...l, style: { ...l.style, visibility: 'hidden' } });
      }
    }
    return rest;
  }
  if (kind === 'curl') return curl(s, g);
  if (kind === 'slide') return slide(s, g);
  if (kind === 'fold') return fold(s, g);
  return crossfade(s, g);
}
