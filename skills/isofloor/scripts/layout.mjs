// Lays a valid model out on the sheet: SVG fragments in paint order, plus the boxes of its
// lettering (`labels`) and the outlines of its drawing (`shapes`) for the collision check.
import { bezier, bounds, edges, extremeY, FACE_MATRIX, faces, P, rectHitsShape, rectPoints, rectsOverlap, sample, silhouette, unit } from './geometry.mjs';
import { curveTo, dot, esc, f, lines, polygon, text } from './svg.mjs';
import { INK, K, PAPER, textRect, textWidth, TONE } from './theme.mjs';

/** A solid box: side faces stippled, lit from the top. */
export function box(x, y, z, w, d, h, { top = '#FFFFFF', left = 'url(#stipple-light)', right = 'url(#stipple-dark)', width = 1.3 } = {}) {
  const F = faces(x, y, z, w, d, h);
  const edge = `stroke="${INK}" stroke-width="${width}" stroke-linejoin="round"`;
  return polygon(F.left, `fill="${left}" ${edge}`) + polygon(F.right, `fill="${right}" ${edge}`) + polygon(F.top, `fill="${top}" ${edge}`);
}

const wireframe = (x, y, z, w, d, h, stroke, dash, width) =>
  `<path d="${lines(edges(x, y, z, w, d, h))}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-dasharray="${dash}"/>`;

/** A triangle whose point is at `tip`, facing along `dir`. */
function arrowhead(tip, dir, length, half, attrs) {
  const base = [tip[0] - dir[0] * length, tip[1] - dir[1] * length];
  const n = [-dir[1], dir[0]];
  return polygon([tip, [base[0] + n[0] * half, base[1] + n[1] * half], [base[0] - n[0] * half, base[1] - n[1] * half]], attrs);
}

const blockHeight = (b) => (b.state === 'missing' || b.level === undefined ? K.H_DEFAULT : K.H_BASE + K.H_STEP * b.level);
const cell = (si, bi) => [si * K.PITCH + K.CELLS[bi][0], K.CELLS[bi][1]];
/** Top centre of a default-height block in a station's back cell. Plates and arcs are placed from it, so they keep a regular lattice whatever the blocks' heights. */
const nominal = (si) => P(si * K.PITCH + K.CELLS[0][0] + K.CELL / 2, K.CELLS[0][1] + K.CELL / 2, K.PLAT_H + K.H_DEFAULT);
const stationOf = (ref) => ref.split('.')[0];
/** The outline of a label: upright lettering is a `rect`, lettering laid on the floor a polygon `pts`. */
const outline = (l) => l.pts ?? rectPoints(l.rect);

export class Sheet {
  under = []; // belt and loops
  solids = []; // stations
  marks = []; // leaders, plates, arcs
  words = []; // loose lettering
  boxes = []; // callouts and the panel
  labels = [];
  shapes = [];

  word(name, str, x, y, opts = {}) {
    const label = { name, rect: textRect(str, x, y, opts.size ?? 12.5, opts.anchor ?? 'start', opts.spacing ?? 0), own: opts.own };
    this.labels.push(label);
    this.words.push(text(str, x, y, opts));
    return label;
  }
}

/** Where a transition attaches: the top centre of a block, or the floor of a missing one. A bare station id means its first block. */
function anchor(model, index, ref) {
  const [id, key] = ref.split('.');
  const si = index[id];
  const blocks = model.stations[si].blocks;
  const bi = key === undefined ? blocks.findIndex(Boolean) : blocks.findIndex((b) => b && b.key === key);
  const [x, y] = cell(si, bi);
  const b = blocks[bi];
  return P(x + K.CELL / 2, y + K.CELL / 2, K.PLAT_H + (b.state === 'missing' ? 0 : blockHeight(b)));
}

function drawBelt(sheet, model) {
  const x0 = -K.BELT_LEAD;
  const x1 = (model.stations.length - 1) * K.PITCH + K.PLAT + K.BELT_TAIL;
  const y0 = K.BELT_Y;
  const len = x1 - x0;
  const top = K.BELT_H;
  const F = faces(x0, y0, 0, len, K.BELT_W, top);
  const edge = `stroke="${INK}" stroke-width="1"`;
  sheet.under.push(polygon(F.left, `fill="#1B1D20" ${edge}`), polygon(F.right, `fill="#111214" ${edge}`), polygon(F.top, `fill="#2A2D31" ${edge}`));
  const slats = [];
  for (let x = x0 + K.SLAT; x < x1 - 1; x += K.SLAT) slats.push([P(x, y0, top), P(x, y0 + K.BELT_W, top)]);
  sheet.under.push(`<path d="${lines(slats)}" fill="none" stroke="#4B4F57" stroke-width="0.8"/>`);
  sheet.shapes.push({ name: 'belt', pts: silhouette(x0, y0, 0, len, K.BELT_W, top), closed: true });

  const count = Math.max(1, Math.round(len / K.TOKEN_PITCH) - 1);
  const ty = y0 + (K.BELT_W - K.TOKEN) / 2;
  for (let k = 1; k <= count; k++) {
    sheet.under.push(box(x0 + (len * k) / (count + 1) - K.TOKEN / 2, ty, top, K.TOKEN, K.TOKEN, K.TOKEN, { top: '#FFC83D', left: '#F5A623', right: '#D4881A', width: 0.8 }));
  }
  sheet.under.push(box(x1 - K.TOKEN - 1, ty, top, K.TOKEN, K.TOKEN, K.TOKEN, { top: '#4ADE80', left: '#22A35A', right: '#15803D', width: 0.8 }));

  const belt = model.belt ?? {};
  const start = P(x0, y0, top);
  const end = P(x1, y0 + K.BELT_W / 2, 0);
  if (belt.in) sheet.word('belt.in', belt.in, start[0] - 16, start[1] + 4, { weight: 700, anchor: 'end' });
  (belt.notes ?? []).forEach((note, i) => {
    const tone = note.tone ?? 'muted';
    sheet.word(`belt.notes[${i}]`, note.text, start[0] - 16, start[1] + 4 + 17 * (i + 1), { size: 11.5, weight: tone === 'muted' ? 400 : 700, fill: TONE[tone].text, anchor: 'end' });
  });
  if (belt.out) sheet.word('belt.out', belt.out, end[0], end[1] + 30, { weight: 700, fill: TONE.ok.text, anchor: 'middle' });
}

/** Transitions routed under the belt: a hanging loop between two points on the belt's near edge. */
function drawLoops(sheet, model, index) {
  const loops = model.transitions.filter((t) => t.route === 'under').map((t) => {
    const a = index[t.from];
    const b = index[t.to];
    return { t, lo: Math.min(a, b), hi: Math.max(a, b), back: a > b, name: `transition ${t.from}→${t.to}` };
  });
  // Loops that share a station fan out along the belt; the widest takes the outermost point.
  const taken = { lo: {}, hi: {} };
  for (const loop of [...loops].sort((p, q) => q.hi - q.lo - (p.hi - p.lo))) {
    loop.kLo = taken.lo[loop.lo] = (taken.lo[loop.lo] ?? -1) + 1;
    loop.kHi = taken.hi[loop.hi] = (taken.hi[loop.hi] ?? -1) + 1;
  }
  const centre = (i) => i * K.PITCH + K.PLAT / 2;
  const edgeY = K.BELT_Y + K.BELT_W - 2;
  for (const loop of loops) {
    const tone = TONE[loop.t.tone ?? 'bad'];
    const p0 = P(centre(loop.lo) + 47 + 14 * loop.kLo, edgeY, K.BELT_H);
    const p3 = P(centre(loop.hi) - 33 - 14 * loop.kHi, edgeY, K.BELT_H);
    const dx = p3[0] - p0[0];
    const drop = (46 + 0.3 * Math.hypot(dx, p3[1] - p0[1])) / 0.75; // the curve sags three quarters of its control offset
    const curve = [p0, [p0[0] + 0.06 * dx, p0[1] + drop], [p3[0] - 0.06 * dx, p3[1] + drop], p3];
    sheet.under.push(`<path d="M${f(p0[0])} ${f(p0[1])}${curveTo(curve)}" fill="none" stroke="${tone.stroke}" stroke-width="5" stroke-linecap="round"/>`);
    for (let k = 0; k < 4; k++) {
      const q = bezier(curve, (k + 0.5) / 4);
      sheet.under.push(`<rect x="${f(q[0] - 5.5)}" y="${f(q[1] - 5.5)}" width="11" height="11" fill="${tone.fill}" stroke="${tone.dark}" stroke-width="1"/>`);
    }
    const [tip, from] = loop.back ? [p0, curve[1]] : [p3, curve[2]];
    const dir = unit([tip[0] - from[0], tip[1] - from[1]]);
    sheet.under.push(arrowhead([tip[0] + dir[0], tip[1] + dir[1]], dir, 14, 7, `fill="${tone.fill}" stroke="${tone.dark}" stroke-width="0.8" stroke-linejoin="round"`));
    loop.shape = { name: loop.name, pts: sample(curve, 48), closed: false };
    loop.x = (p0[0] + p3[0]) / 2;
    sheet.shapes.push(loop.shape);
  }
  // Each label takes the nearest free slot under its own loop, clear of the belt, every loop and the lettering already placed.
  for (const loop of loops) {
    if (!loop.t.label) continue;
    const grown = (y) => {
      const r = textRect(loop.t.label, loop.x, y, 12.5, 'middle');
      return [r[0] - 4, r[1] - 4, r[2] + 4, r[3] + 4];
    };
    let y = Math.max(...loop.shape.pts.map((p) => p[1])) + 26;
    while (sheet.shapes.some((s) => rectHitsShape(grown(y), s)) || sheet.labels.some((l) => rectsOverlap(grown(y), l.rect))) y += 6;
    sheet.word(`${loop.name} label`, loop.t.label, loop.x, y, { weight: 700, fill: TONE[loop.t.tone ?? 'bad'].text, anchor: 'middle' });
  }
}

/** Which face carries a block's key: a side that nothing stands in front of, else the top. */
function keyFace(blocks, bi, h) {
  if (h < 18) return 'top'; // too low to letter a side
  if (bi >= 2) return 'left';
  if (bi === 1) return 'right';
  if (!blocks[2]) return 'left';
  if (!blocks[1]) return 'right';
  return 'top';
}

/** One block of a station whose slab has its origin at world (X, Y). */
export function drawBlock(sheet, st, X, Y, bi) {
  const b = st.blocks[bi];
  const x = X + K.CELLS[bi][0];
  const y = Y + K.CELLS[bi][1];
  const z = K.PLAT_H;
  const c = K.CELL;
  const h = blockHeight(b);
  const owner = `station "${st.id}"`;
  const face = keyFace(st.blocks, bi, h);
  const chars = [...b.key].length;
  const size = face === 'top' ? Math.min(14, (c - 10) / (chars * K.ADVANCE)) : Math.min(17, h - 5, (c - 8) / (chars * K.ADVANCE));
  const at = face === 'left' ? P(x + c / 2, y + c, z + h / 2) : face === 'right' ? P(x + c, y + c / 2, z + h / 2) : P(x + c / 2, y + 31, z + h);
  const key = (fill) => text(b.key, 0, size * 0.36, { size, weight: 700, fill, anchor: 'middle', transform: `matrix(${FACE_MATRIX[face].map(f).join(' ')} ${f(at[0])} ${f(at[1])})` });

  if (b.state === 'missing') {
    sheet.shapes.push({ name: owner, pts: silhouette(x, y, z, c, c, h), closed: true });
    if (b.note) {
      const q = P(x + c / 2, y + c / 2, z + h);
      sheet.word(`note ${st.id}.${b.key}`, b.note, q[0], q[1] + 4, { size: 11.5, weight: 700, fill: TONE.bad.text, anchor: 'middle', own: owner, halo: PAPER });
    }
    return polygon([P(x, y, z), P(x + c, y, z), P(x + c, y + c, z), P(x, y + c, z)], `fill="${TONE.bad.tint}"`) + wireframe(x, y, z, c, c, h, TONE.bad.fill, '5 4', 1.3) + key(TONE.bad.text);
  }

  const ok = b.state === 'ok';
  let out = box(x, y, z, c, c, h, { top: ok ? TONE.ok.tint : b.state === 'muted' ? TONE.ink.tint : '#FFFFFF' });
  if (b.level !== undefined) {
    const pw = 6.5;
    const pd = 4.5;
    const gap = 2.2;
    const u0 = x + (c - (4 * pw + 3 * gap)) / 2;
    const v0 = y + (face === 'top' ? 9 : (c - pd) / 2); // a key on the top takes the front half
    const colour = ok ? TONE.ok.dark : '#111214';
    for (let k = 0; k < 4; k++) {
      const u = u0 + k * (pw + gap);
      out += polygon([P(u, v0, z + h), P(u + pw, v0, z + h), P(u + pw, v0 + pd, z + h), P(u, v0 + pd, z + h)], `fill="${k < b.level ? colour : '#FFFFFF'}" stroke="${colour}" stroke-width="0.8" stroke-linejoin="round"`);
    }
  }
  out += key(INK);
  if (ok) {
    const F = faces(x, y, z + h, c, c, K.CAP);
    out += polygon(F.left, `fill="${TONE.ok.fill}" fill-opacity="0.16"`) + polygon(F.right, `fill="${TONE.ok.fill}" fill-opacity="0.24"`) + polygon(F.top, `fill="${TONE.ok.fill}" fill-opacity="0.1"`);
    out += wireframe(x, y, z + h, c, c, K.CAP, TONE.ok.stroke, '3 3', 1.2);
  }
  sheet.shapes.push({ name: owner, pts: silhouette(x, y, z, c, c, h + (ok ? K.CAP : 0)), closed: true });
  return out;
}

function drawStations(sheet, model) {
  const plateW = Math.max(...model.stations.map((st) => textWidth(st.label, K.PLATE_SIZE, K.PLATE_SPACING))) + 2 * K.PLATE_PAD;
  model.stations.forEach((st, si) => {
    const X = si * K.PITCH;
    let out = box(X, 0, 0, K.PLAT, K.PLAT, K.PLAT_H, { top: '#F1F0EC' });
    sheet.shapes.push({ name: `station "${st.id}"`, pts: silhouette(X, 0, 0, K.PLAT, K.PLAT, K.PLAT_H), closed: true });
    st.blocks.forEach((b, bi) => {
      if (b) out += drawBlock(sheet, st, X, 0, bi);
    });
    sheet.solids.push(`<g data-station="${esc(st.id)}">${out}</g>`);

    // The plate hangs on a dotted leader that ends on the back block's top back corner.
    const n = nominal(si);
    const cx = n[0] + K.PLATE_DX;
    const bottom = n[1] + K.PLATE_DY;
    const rect = [cx - plateW / 2, bottom - K.PLATE_H, cx + plateW / 2, bottom];
    const b0 = st.blocks[0];
    const [bx, by] = cell(si, 0);
    const target = b0 ? P(bx, by, K.PLAT_H + blockHeight(b0) + (b0.state === 'ok' ? K.CAP : 0)) : P(bx + K.CELL / 2, by + K.CELL / 2, K.PLAT_H);
    sheet.marks.push(`<path d="${lines([[[cx, bottom], target]])}" fill="none" stroke="${INK}" stroke-width="1.3" stroke-dasharray="0.1 4" stroke-linecap="round"/>`);
    sheet.marks.push(`<rect x="${f(rect[0])}" y="${f(rect[1])}" width="${f(plateW)}" height="${K.PLATE_H}" fill="#15171A"/>`);
    sheet.marks.push(text(st.label, cx + K.PLATE_SPACING / 2, bottom - 7.5, { size: K.PLATE_SIZE, weight: 700, fill: '#FFFFFF', anchor: 'middle', spacing: K.PLATE_SPACING }));
    sheet.labels.push({ name: `plate "${st.label}"`, rect });
  });
}

/**
 * Transitions routed over the stations. Plates stand on a lattice (one station apart: 155.88
 * across, 90 down), so the route is fixed against it: up from the lower anchor, a level run 10
 * above the upper station's nominal point (under the next plate, over the one after), then
 * down into the upper anchor. One station apart, the leg rises straight from the anchor. Further
 * apart it first changes lanes into the gap between the lower station's plate and the next
 * plate, 50 right of its nominal point, and stays vertical while it passes that plate.
 */
function drawArcs(sheet, model, index) {
  const arcs = model.transitions.filter((t) => t.route === 'over').map((t) => {
    const a = index[stationOf(t.from)];
    const b = index[stationOf(t.to)];
    return { t, upper: Math.min(a, b), lower: Math.max(a, b), back: a > b };
  });
  const legs = {};
  for (const arc of arcs) if (arc.lower - arc.upper >= 2) legs[arc.lower] = (legs[arc.lower] ?? 0) + 1;
  const runsAt = {};
  const legsAt = {};
  for (const arc of arcs) {
    const { t } = arc;
    const tone = TONE[t.tone ?? 'meta'];
    const from = anchor(model, index, t.from);
    const to = anchor(model, index, t.to);
    const [U, L] = arc.back ? [to, from] : [from, to];
    const span = arc.lower - arc.upper;
    const kU = (runsAt[arc.upper] = (runsAt[arc.upper] ?? -1) + 1);
    const kL = span >= 2 ? (legsAt[arc.lower] = (legsAt[arc.lower] ?? -1) + 1) : 0;
    const run = nominal(arc.upper)[1] - 10 + 18 * kU;
    const n = nominal(arc.lower);
    const legX = span === 1 ? L[0] : n[0] + 50 - 8 * (legs[arc.lower] - 1) + 16 * kL;
    const legY = span === 1 ? L[1] : n[1] - 106; // the leg is vertical from here up
    const r = span === 1 ? Math.min(40, 0.4 * (L[0] - U[0])) : Math.min(60, 90 * span - 152);
    const corner = [[legX, run + r], [legX, run + 0.45 * r], [legX - 0.55 * r, run], [legX - r, run]];
    const r2 = Math.min(80, 0.5 * (legX - r - U[0]));
    const drop = [[U[0] + r2, run], [U[0] + 0.45 * r2, run], [U[0] + 0.3 * r2, U[1] - 0.35 * (U[1] - run)], U];
    const lane = [L, [L[0], L[1] - 0.45 * (L[1] - legY)], [legX, legY + 0.45 * (L[1] - legY)], [legX, legY]];
    const d = `M${f(L[0])} ${f(L[1])}${span === 1 ? '' : curveTo(lane)}L${f(legX)} ${f(run + r)}${curveTo(corner)}L${f(drop[0][0])} ${f(run)}${curveTo(drop)}`;
    sheet.marks.push(`<path d="${d}" fill="none" stroke="${tone.stroke}" stroke-width="3.2" stroke-dasharray="10 7"/>`);

    // The head points into the `to` anchor: along the drop into the upper one, straight down into the lower one.
    const dir = arc.back ? unit([U[0] - drop[2][0], U[1] - drop[2][1]]) : [0, 1];
    sheet.marks.push(arrowhead([to[0] - dir[0] * 7, to[1] - dir[1] * 7], dir, 12, 6, `fill="${tone.fill}"`));
    for (const ref of t.fanout ?? []) {
      const q = anchor(model, index, ref);
      sheet.marks.push(`<path d="${lines([[to, q]])}" fill="none" stroke="${tone.stroke}" stroke-width="1.3" stroke-dasharray="4 4"/>`, dot(q, 3.2, tone.fill));
    }
    sheet.marks.push(dot(from, 3.4, tone.fill), dot(to, 5.2, tone.fill));
    sheet.shapes.push({ name: `transition ${t.from}→${t.to}`, pts: [...(span === 1 ? [L] : sample(lane, 24)), ...sample(corner, 24), ...sample(drop, 24)], closed: false });
  }
}

function calloutBox(c) {
  const tone = TONE[c.tone ?? 'meta'];
  const w = Math.max(textWidth(c.title, 12, 1.2), ...c.lines.map((l) => textWidth(l, 12))) + 24;
  const h = 20 + 17 * (c.lines.length + 1);
  const draw = (x, y) =>
    `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${PAPER}" stroke="${tone.stroke}" stroke-width="1.6"/>` +
    text(c.title, x + 12, y + 22, { size: 12, weight: 700, fill: tone.text, spacing: 1.2 }) +
    c.lines.map((l, i) => text(l, x + 12, y + 22 + 17 * (i + 1), { size: 12 })).join('');
  return { at: c.at ?? 'top-right', name: `callout "${c.title}"`, w, h, draw };
}

function panelBox(p) {
  const w = Math.max(textWidth(p.title, 11, 2), ...p.rows.map(([a, b]) => textWidth(a, 12.5) + 28 + textWidth(b, 12.5))) + 28;
  const h = 45 + 18 * p.rows.length;
  const draw = (x, y) =>
    `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="#FAFAF8" stroke="${INK}" stroke-width="1.4"/>` +
    text(p.title, x + 14, y + 23, { size: 11, fill: TONE.muted.text, spacing: 2 }) +
    p.rows.map(([a, b], i) => text(a, x + 14, y + 47 + 18 * i, { size: 12.5 }) + text(b, x + w - 14, y + 47 + 18 * i, { size: 12.5, weight: 700, anchor: 'end' })).join('');
  return { at: p.at ?? 'bottom-left', name: 'panel', w, h, draw };
}

/**
 * Callouts and the panel go in the two corners the diagonal leaves empty. A box keeps to the
 * drawing's own edge when the column under (or over) it is free, and otherwise moves out
 * until it clears everything in that column, boxes placed before it included.
 */
export function placeBoxes(sheet, model) {
  const taken = () => [...sheet.shapes, ...sheet.labels.map((l) => ({ pts: outline(l), closed: true }))];
  const drawing = bounds(taken().flatMap((s) => s.pts));
  const todo = [...(model.callouts ?? []).map(calloutBox), ...(model.panel ? [panelBox(model.panel)] : [])];
  for (const b of todo) {
    let x;
    let y;
    if (b.at === 'bottom-left') {
      x = drawing[0];
      y = Math.max(extremeY(taken(), x - 12, x + b.w + 12, Math.max, -Infinity) + 16, drawing[3] - b.h);
    } else {
      x = drawing[2] - b.w;
      y = Math.min(extremeY(taken(), x - 12, x + b.w + 12, Math.min, Infinity) - 16 - b.h, drawing[1]);
    }
    sheet.boxes.push(b.draw(x, y));
    sheet.labels.push({ name: b.name, rect: [x, y, x + b.w, y + b.h] });
  }
}

export function layout(model) {
  const sheet = new Sheet();
  const index = Object.fromEntries(model.stations.map((st, i) => [st.id, i]));
  const m = { ...model, transitions: model.transitions ?? [] };
  drawBelt(sheet, m);
  drawLoops(sheet, m, index);
  drawStations(sheet, m);
  drawArcs(sheet, m, index);
  placeBoxes(sheet, m);
  return finish(sheet);
}

/** What a layout hands back: the fragments in paint order, the lettering, the drawing, and the bounds of both. */
export function finish(sheet) {
  const box = bounds([...sheet.shapes.flatMap((s) => s.pts), ...sheet.labels.flatMap(outline)]);
  return { fragments: [...sheet.under, ...sheet.solids, ...sheet.marks, ...sheet.words, ...sheet.boxes], labels: sheet.labels, shapes: sheet.shapes, box };
}
