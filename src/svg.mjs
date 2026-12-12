// SVG text, a fragment at a time. Numbers are rounded to hundredths so the same model always gives the same bytes.
import { INK } from './theme.mjs';

export const f = (v) => (Math.round(v * 100) / 100).toString();

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const polygon = (pts, attrs) => `<polygon points="${pts.map((p) => `${f(p[0])},${f(p[1])}`).join(' ')}" ${attrs}/>`;

/** Path data for separate segments [[p, q], ...]. */
export const lines = (segs) => segs.map(([p, q]) => `M${f(p[0])} ${f(p[1])}L${f(q[0])} ${f(q[1])}`).join('');

/** Path data that continues a path along the cubic [p0, c1, c2, p3]. */
export const curveTo = ([, c1, c2, p3]) => `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p3[0])} ${f(p3[1])}`;

export const dot = (p, r, fill) => `<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${r}" fill="${fill}"/>`;

/** A line of text. `halo` is a colour to outline it in, so that a line drawn under it does not run through the letters. */
export function text(str, x, y, { size = 12.5, weight = 400, fill = INK, anchor = 'start', spacing = 0, transform, halo } = {}) {
  const extra = `${spacing ? ` letter-spacing="${spacing}"` : ''}${transform ? ` transform="${transform}"` : ''}${halo ? ` stroke="${halo}" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke"` : ''}`;
  return `<text x="${f(x)}" y="${f(y)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${extra}>${esc(str)}</text>`;
}
