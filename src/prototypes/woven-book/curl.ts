// =============================================================================
// PAGE CURL GEOMETRY (prototype)
// =============================================================================
// A leaf of width W and height H is bound at its left edge (x = 0). The reader
// lifts a point G on the outer edge and carries it to P. The fold line is the
// perpendicular bisector of G and P: everything on G's side of it is turned
// over (mirrored across the line), the rest stays flat.
//
// Everything is plain 2D: clip-path polygons plus one mirror matrix, which
// phones render quickly.

export interface Vec {
  x: number;
  y: number;
}

export interface CurlFrame {
  /** Part of the leaf still lying flat, in leaf coordinates. */
  front: Vec[];
  /** Part of the leaf that is turned over, before mirroring. */
  folded: Vec[];
  /** CSS matrix() that mirrors leaf coordinates across the fold line. */
  matrix: [number, number, number, number, number, number];
  /** Unit normal of the fold line, pointing toward G. */
  n: Vec;
  /** A point on the fold line. */
  m: Vec;
}

const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
const len = (a: Vec) => Math.hypot(a.x, a.y);

/** Keeps the turned corner attached to the spine: paper doesn't stretch. */
function constrain(W: number, H: number, G: Vec, P: Vec): Vec {
  let p = { ...P };
  const spineNear = { x: 0, y: G.y };
  const spineFar = { x: 0, y: H - G.y };
  const limits: [Vec, number][] = [
    [spineNear, W],
    [spineFar, Math.hypot(W, H)],
  ];
  for (const [anchor, max] of limits) {
    const d = sub(p, anchor);
    const l = len(d);
    if (l > max) p = { x: anchor.x + (d.x * max) / l, y: anchor.y + (d.y * max) / l };
  }
  return p;
}

/** Sutherland-Hodgman against one line: keeps points where side(p) <= 0. */
function clipPolygon(poly: Vec[], side: (p: Vec) => number): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const sa = side(a);
    const sb = side(b);
    if (sa <= 0) out.push(a);
    if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) {
      const t = sa / (sa - sb);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

export function curlFrame(W: number, H: number, G: Vec, target: Vec): CurlFrame | null {
  const P = constrain(W, H, G, target);
  const gp = sub(G, P);
  const l = len(gp);
  if (l < 0.5) return null;
  const n = { x: gp.x / l, y: gp.y / l };
  const m = { x: (G.x + P.x) / 2, y: (G.y + P.y) / 2 };
  const rect = [
    { x: 0, y: 0 },
    { x: W, y: 0 },
    { x: W, y: H },
    { x: 0, y: H },
  ];
  const side = (p: Vec) => dot(sub(p, m), n);
  const front = clipPolygon(rect, side);
  const folded = clipPolygon(rect, (p) => -side(p));
  const k = 2 * dot(m, n);
  return {
    front,
    folded,
    n,
    m,
    matrix: [1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.y, 1 - 2 * n.y * n.y, k * n.x, k * n.y],
  };
}

export function polygonCss(points: Vec[]): string {
  if (points.length < 3) return 'polygon(0 0, 0 0, 0 0)';
  return `polygon(${points.map((p) => `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`).join(', ')})`;
}

export function matrixCss(m: CurlFrame['matrix']): string {
  return `matrix(${m.map((v) => v.toFixed(5)).join(', ')})`;
}

/** Mirrors a leaf matrix so content laid out left-to-right reads correctly on the back. */
export function backMatrix(m: CurlFrame['matrix'], W: number): CurlFrame['matrix'] {
  const [a, b, c, d, e, f] = m;
  return [-a, -b, c, d, a * W + e, b * W + f];
}

/**
 * A linear-gradient whose stops are measured in px from the fold line,
 * moving in direction v, for an element of size W x H.
 */
export function foldGradient(
  W: number,
  H: number,
  v: Vec,
  linePoint: Vec,
  stops: [number, string][],
): string {
  const angle = (Math.atan2(v.x, -v.y) * 180) / Math.PI;
  const L = Math.abs(W * v.x) + Math.abs(H * v.y);
  const c = { x: W / 2, y: H / 2 };
  const s = dot(sub(linePoint, c), v) + L / 2;
  const parts = stops.map(([d, color]) => `${color} ${(s + d).toFixed(1)}px`);
  return `linear-gradient(${angle.toFixed(2)}deg, ${parts.join(', ')})`;
}
