// Projection and plane geometry. Nothing here knows about models or SVG.

export const C30 = Math.cos(Math.PI / 6);

/** World point to sheet point: x runs down-right, y down-left, z up (true isometric). */
export const P = (x, y, z = 0) => [(x - y) * C30, (x + y) * 0.5 - z];

/** The three visible faces of a box, as sheet polygons. `left` is the +y face, `right` the +x face. */
export function faces(x, y, z, w, d, h) {
  return {
    top: [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)],
    left: [P(x, y + d, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x, y + d, z)],
    right: [P(x + w, y + d, z + h), P(x + w, y, z + h), P(x + w, y, z), P(x + w, y + d, z)],
  };
}

/** The outline of a box on the sheet: a hexagon. */
export const silhouette = (x, y, z, w, d, h) => [
  P(x, y, z + h), P(x + w, y, z + h), P(x + w, y, z), P(x + w, y + d, z), P(x, y + d, z), P(x, y + d, z + h),
];

/** All twelve edges of a box as sheet segments, hidden ones included (for wireframes). */
export function edges(x, y, z, w, d, h) {
  const c = (i, j, k) => P(x + i * w, y + j * d, z + k * h);
  const out = [];
  for (const k of [0, 1]) out.push([c(0, 0, k), c(1, 0, k)], [c(1, 0, k), c(1, 1, k)], [c(1, 1, k), c(0, 1, k)], [c(0, 1, k), c(0, 0, k)]);
  for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) out.push([c(i, j, 0), c(i, j, 1)]);
  return out;
}

/** SVG matrix (a b c d) that lays upright text flat on a face. */
export const FACE_MATRIX = { left: [C30, 0.5, 0, 1], right: [C30, -0.5, 0, 1], top: [C30, 0.5, -C30, 0.5] };

/** SVG matrix (a b c d) that lays text on the floor: along `x` it reads down-right, along `y` up-right. */
export const FLOOR_MATRIX = { x: [C30, 0.5, -C30, 0.5], y: [C30, -0.5, C30, 0.5] };

/** A point on the cubic [p0, c1, c2, p3]. */
export function bezier([p0, c1, c2, p3], t) {
  const u = 1 - t;
  return [0, 1].map((i) => u * u * u * p0[i] + 3 * u * u * t * c1[i] + 3 * u * t * t * c2[i] + t * t * t * p3[i]);
}

/** n + 1 points along a cubic, ends included. */
export const sample = (curve, n) => Array.from({ length: n + 1 }, (_, i) => bezier(curve, i / n));

export function unit([x, y]) {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

export const rectPoints = ([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export const rectsOverlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** Does segment p-q touch the rectangle? (Liang-Barsky) */
export function segmentHitsRect(p, q, [x0, y0, x1, y1]) {
  let t0 = 0;
  let t1 = 1;
  const dx = q[0] - p[0];
  const dy = q[1] - p[1];
  for (const [den, num] of [[-dx, p[0] - x0], [dx, x1 - p[0]], [-dy, p[1] - y0], [dy, y1 - p[1]]]) {
    if (den === 0) {
      if (num < 0) return false;
      continue;
    }
    const t = num / den;
    if (den < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
  }
  return true;
}

export function pointInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** The segments of a shape {pts, closed}. */
export function* segments({ pts, closed }) {
  for (let i = 0; i + 1 < pts.length; i++) yield [pts[i], pts[i + 1]];
  if (closed && pts.length > 2) yield [pts[pts.length - 1], pts[0]];
}

/** Do segments p-q and r-s touch? */
export function segmentsCross(p, q, r, s) {
  const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const within = (a, b, c) => Math.min(a[0], b[0]) <= c[0] && c[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= c[1] && c[1] <= Math.max(a[1], b[1]);
  const [d1, d2, d3, d4] = [side(p, q, r), side(p, q, s), side(r, s, p), side(r, s, q)];
  if (d1 !== d2 && d3 !== d4) return true;
  return (d1 === 0 && within(p, q, r)) || (d2 === 0 && within(p, q, s)) || (d3 === 0 && within(r, s, p)) || (d4 === 0 && within(r, s, q));
}

/** Does the polygon touch the shape's outline, or does either hold the other? */
export function polyHitsShape(pts, shape) {
  const a = bounds(pts);
  const b = bounds(shape.pts);
  if (a[0] > b[2] || b[0] > a[2] || a[1] > b[3] || b[1] > a[3]) return false;
  for (const [p, q] of segments({ pts, closed: true })) for (const [r, s] of segments(shape)) if (segmentsCross(p, q, r, s)) return true;
  return pointInPolygon(shape.pts[0], pts) || (shape.closed && pointInPolygon(pts[0], shape.pts));
}

/** Does the rectangle touch the shape's outline, or sit wholly inside a closed shape? */
export function rectHitsShape(rect, shape) {
  for (const [p, q] of segments(shape)) if (segmentHitsRect(p, q, rect)) return true;
  return shape.closed && pointInPolygon([(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2], shape.pts);
}

/**
 * The extreme sheet y that any shape reaches inside the column x0..x1: the lowest point with
 * `Math.max`, the highest with `Math.min`. Returns `seed` when the column is empty.
 */
export function extremeY(shapes, x0, x1, pick, seed) {
  let v = seed;
  for (const shape of shapes) {
    for (const [p, q] of segments(shape)) {
      const lo = Math.max(Math.min(p[0], q[0]), x0);
      const hi = Math.min(Math.max(p[0], q[0]), x1);
      if (lo > hi) continue;
      if (p[0] === q[0]) {
        v = pick(v, p[1], q[1]);
        continue;
      }
      for (const x of [lo, hi]) v = pick(v, p[1] + ((x - p[0]) / (q[0] - p[0])) * (q[1] - p[1]));
    }
  }
  return v;
}

/** [x0, y0, x1, y1] round a list of points. */
export function bounds(points) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
