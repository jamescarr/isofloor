// Lays a floor out: stations on a grid, and belts routed along the aisles between them.
//
// Every belt lies where no block can hide it. A block hides the floor behind it up to its own
// height (58 at most), so with stations 280 apart the strip from 122 to 236 in front of a row, and
// to the right of a column, is always in view. Belts meet a slab's edge at 115 or 129 along it,
// and run along an aisle at 188 or 210: all inside that strip.
import { hitsOf } from './collide.mjs';
import { FLOOR_MATRIX, P, silhouette } from './geometry.mjs';
import { box, drawBlock, finish, placeBoxes, Sheet } from './layout.mjs';
import { esc, f, polygon, text } from './svg.mjs';
import { FLOOR, INK, K, PAPER, textWidth, TONE } from './theme.mjs';

const { PITCH, TRACKS, BELT_W: W, BELT_H: H } = FLOOR;

/**
 * The sides of a slab, from the slab's origin, `s` along the edge. `out` points away from it,
 * `edge` is a port on its edge, and `line` lists where a belt from that port meets the aisle's
 * two tracks, nearest first.
 */
const SIDES = {
  front: { out: [0, 1], edge: (s) => [s, K.PLAT], line: (s) => TRACKS.map((t) => [s, t]) },
  right: { out: [1, 0], edge: (s) => [K.PLAT, s], line: (s) => TRACKS.map((t) => [t, s]) },
  back: { out: [0, -1], edge: (s) => [s, 0], line: (s) => TRACKS.map((t) => [s, t - PITCH]).reverse() },
  left: { out: [-1, 0], edge: (s) => [0, s], line: (s) => TRACKS.map((t) => [t - PITCH, s]).reverse() },
};
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const ENTRY_SIDES = ['left', 'back', 'front', 'right']; // a belt with no `from` arrives from the far side of the sheet
const EXIT_SIDES = ['right', 'front', 'back', 'left'];
/** Direction marks, by tone. */
const MARK = { ink: '#F1F0EC', ok: '#4ADE80', warn: '#FFC83D', bad: '#F87171', meta: '#A78BFA' };

const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]); // every step runs along one axis
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const axisOf = (d) => (d[0] !== 0 ? 'x' : 'y');
const stretch = (a, b) => (a.key < b.key ? `${a.key}|${b.key}` : `${b.key}|${a.key}`);

/**
 * The aisles as a graph. Two tracks run along every aisle, and there is an aisle outside the
 * first and the last row and column, so that a belt can go round. Nodes are the crossings of
 * tracks, and the points where a port's line crosses the two tracks of its aisle; the nearer of
 * those is the port's `foot`. `next` links a node to its neighbours along a track or a port's line.
 */
function network(stations) {
  const nodes = new Map();
  const node = (x, y) => {
    const key = `${x},${y}`;
    if (!nodes.has(key)) nodes.set(key, { key, p: [x, y], next: {}, uses: [] });
    return nodes.get(key);
  };
  const tracks = (cells) => {
    const lo = Math.min(...cells) - 1;
    return Array.from({ length: Math.max(...cells) - lo + 1 }, (_, i) => TRACKS.map((t) => (lo + i) * PITCH + t)).flat();
  };
  const xs = tracks(stations.map((st) => st.at[0]));
  const ys = tracks(stations.map((st) => st.at[1]));
  for (const x of xs) for (const y of ys) node(x, y);
  const ports = [];
  for (const st of stations) {
    const [ox, oy] = [st.at[0] * PITCH, st.at[1] * PITCH];
    for (const [side, S] of Object.entries(SIDES)) {
      for (const s of FLOOR.PORTS) {
        const e = S.edge(s);
        const [foot, beyond] = S.line(s).map((p) => node(ox + p[0], oy + p[1]));
        foot.next[`${S.out}`] = beyond;
        beyond.next[`${[-S.out[0], -S.out[1]]}`] = foot;
        ports.push({ station: st.id, side, out: S.out, edge: [ox + e[0], oy + e[1]], foot, taken: false });
      }
    }
  }
  const chain = (line, fwd, back) => line.forEach((n, i) => {
    if (i === 0) return;
    line[i - 1].next[fwd] = n;
    n.next[back] = line[i - 1];
  });
  const all = [...nodes.values()];
  for (const y of ys) chain(all.filter((n) => n.p[1] === y).sort((a, b) => a.p[0] - b.p[0]), '1,0', '-1,0');
  for (const x of xs) chain(all.filter((n) => n.p[0] === x).sort((a, b) => a.p[1] - b.p[1]), '0,1', '0,-1');
  return { ports, taken: new Set() };
}

// A node carries one belt, or two that cross it at right angles. `uses` holds {belt, kind}: kind is the axis a belt runs straight through on, or 'turn'.
const canPass = (n, axis) => n.uses.length === 0 || (n.uses.length === 1 && (n.uses[0].kind === 'x' || n.uses[0].kind === 'y') && n.uses[0].kind !== axis);
const canTurn = (n) => n.uses.length === 0;

/**
 * The cheapest free way from one station to another: out of a port, along tracks, into a port.
 * Cost is length, plus FLOOR.BEND a corner and FLOOR.CROSS a crossing. Ties go to the port and
 * the direction tried first, so the same model always routes the same way. Returns the belt as
 * its two ports and the nodes between them, and marks what it uses; null when there is no way.
 */
function route(net, from, to) {
  const ends = net.ports.filter((p) => p.station === to && !p.taken);
  const open = net.ports.filter((p) => p.station === from && !p.taken).map((p) => ({ n: p.foot, d: p.out, g: dist(p.edge, p.foot.p), prev: null, port: p }));
  const done = new Set();
  let best = null;
  while (open.length > 0) {
    let k = 0;
    for (let i = 1; i < open.length; i++) if (open[i].g < open[k].g) k = i;
    const s = open.splice(k, 1)[0];
    if (best && s.g >= best.g) break;
    const id = `${s.n.key}|${s.d}`;
    if (done.has(id)) continue;
    done.add(id);
    const step = (d) => {
      if (same(d, [-s.d[0], -s.d[1]])) return null; // no turning back
      const straight = same(d, s.d);
      if (!(straight ? canPass(s.n, axisOf(d)) : canTurn(s.n))) return null;
      return s.g + (straight ? (s.n.uses.length > 0 ? FLOOR.CROSS : 0) : FLOOR.BEND);
    };
    for (const q of ends) {
      if (q.foot !== s.n) continue;
      const g = step([-q.out[0], -q.out[1]]);
      if (g !== null && (!best || g + dist(q.foot.p, q.edge) < best.g)) best = { g: g + dist(q.foot.p, q.edge), last: s, port: q };
    }
    for (const d of DIRS) {
      const m = s.n.next[`${d}`];
      if (!m || net.taken.has(stretch(s.n, m))) continue;
      const g = step(d);
      if (g !== null) open.push({ n: m, d, g: g + dist(s.n.p, m.p), prev: s });
    }
  }
  if (!best) return null;
  const states = [];
  for (let s = best.last; s; s = s.prev) states.unshift(s);
  if (new Set(states.map((s) => s.n)).size < states.length) return null; // a way that crosses itself is no way
  const belt = { start: states[0].port, end: best.port, nodes: states.map((s) => s.n) };
  states.forEach((s, i) => {
    const leave = i + 1 < states.length ? states[i + 1].d : [-best.port.out[0], -best.port.out[1]];
    if (i + 1 < states.length) net.taken.add(stretch(s.n, states[i + 1].n));
    s.n.uses.push({ belt, kind: same(leave, s.d) ? axisOf(s.d) : 'turn' });
  });
  belt.start.taken = belt.end.taken = true;
  return belt;
}

/**
 * Two belts on one side of a station cross when one runs straight to the station opposite and
 * the other turns along the aisle across its line. Changing their ports over undoes the crossing.
 */
function uncross(net, belts) {
  const twinOf = (port) => net.ports.find((p) => p.station === port.station && p.side === port.side && p !== port);
  const lineOf = (port) => [port.foot, port.foot.next[`${port.out}`]];
  const drop = (belt, nodes) => nodes.forEach((n) => (n.uses = n.uses.filter((u) => u.belt !== belt)));
  for (const y of belts) {
    for (const end of ['start', 'end']) {
      const seq = end === 'start' ? y.nodes : [...y.nodes].reverse(); // from this end inwards
      const mine = y[end];
      const twin = twinOf(mine);
      const [m, t] = [lineOf(mine), lineOf(twin)];
      const k = seq[1] === m[1] ? 2 : 1; // how many tracks out y turns
      if (seq[k] !== t[k - 1]) continue; // y does not turn across its twin's line
      const x = t[k - 1].uses.map((u) => u.belt).find((b) => b !== y && b.nodes.length === 2 && b.nodes.includes(t[0]) && b.nodes.includes(t[1]) && (b.start === twin || b.end === twin));
      if (!x) continue;
      const [near, far] = x.start === twin ? ['start', 'end'] : ['end', 'start']; // x's port here, and on the station opposite
      const facing = twinOf(x[far]);
      if (facing.taken) continue;
      const across = axisOf(mine.out);
      drop(y, [...m, ...t]);
      drop(x, t);
      for (const pair of [[m[k - 1], t[k - 1]], [t[0], t[1]], [m[0], m[1]]]) net.taken.delete(stretch(...pair));
      net.taken.add(stretch(m[0], m[1]));
      if (k === 2) net.taken.add(stretch(t[0], t[1]));
      for (const n of m) n.uses.push({ belt: x, kind: across });
      t.slice(0, k).forEach((n, j) => n.uses.push({ belt: y, kind: j === k - 1 ? 'turn' : across }));
      x[far].taken = false;
      x[far] = facing;
      facing.taken = true;
      x[near] = mine;
      x.nodes = near === 'start' ? [...m] : [...m].reverse();
      y[end] = twin;
      const moved = [...t.slice(0, k), ...seq.slice(k)];
      y.nodes = end === 'start' ? moved : moved.reverse();
    }
  }
}

/** The floor points a routed belt runs through. */
const pointsOf = (belt) => straighten([belt.start.edge, ...belt.nodes.map((n) => n.p), belt.end.edge]);

/**
 * A belt with one end: a stub on the first side of the station that carries no other belt, or
 * failing that the first with a free port. Its stretch of aisle must be empty, so that the stub
 * cannot be read as joining another belt.
 */
function stub(net, station, sides) {
  const mine = net.ports.filter((p) => p.station === station);
  const open = (p) => !p.taken && p.foot.uses.length === 0 && !Object.values(p.foot.next).some((m) => net.taken.has(stretch(p.foot, m)));
  const bare = sides.filter((side) => mine.every((p) => p.side !== side || open(p)));
  const p = [...bare, ...sides].flatMap((side) => mine.filter((q) => q.side === side && open(q)))[0];
  if (!p) return null;
  p.taken = true;
  p.foot.uses.push({ kind: 'stub' });
  const len = dist(p.edge, p.foot.p) - W / 2 - FLOOR.STUB;
  return { port: p, end: [p.edge[0] + p.out[0] * len, p.edge[1] + p.out[1] * len] };
}

/** Drops the points a path runs straight through. */
const straighten = (pts) => pts.filter((p, i) => i === 0 || i === pts.length - 1 || (pts[i - 1][0] === p[0]) !== (p[0] === pts[i + 1][0]));

const lengthOf = (pts) => pts.slice(1).reduce((sum, p, i) => sum + dist(pts[i], p), 0);

/** The point at distance `s` along a path, and the direction of travel there. */
function along(pts, s) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const len = dist(pts[i], pts[i + 1]);
    if (s <= len || i + 2 === pts.length) {
      const d = [Math.sign(pts[i + 1][0] - pts[i][0]), Math.sign(pts[i + 1][1] - pts[i][1])];
      return { p: [pts[i][0] + d[0] * s, pts[i][1] + d[1] * s], d };
    }
    s -= len;
  }
}

/** The part of a path between two distances along it. */
function slice(pts, s0, s1) {
  const out = [along(pts, s0).p];
  let s = 0;
  for (let i = 1; i + 1 < pts.length; i++) {
    s += dist(pts[i - 1], pts[i]);
    if (s > s0 && s < s1) out.push(pts[i]);
  }
  out.push(along(pts, s1).p);
  return out;
}

/** The outline of a band of half-width `half` round a path, corners square. */
function band(pts, half) {
  const dir = (i) => [Math.sign(pts[i + 1][0] - pts[i][0]), Math.sign(pts[i + 1][1] - pts[i][1])];
  const side = (k) => pts.map((p, i) => {
    const a = dir(Math.max(i - 1, 0));
    const b = dir(Math.min(i, pts.length - 2));
    const n = same(a, b) ? [-a[1], a[0]] : [-a[1] - b[1], a[0] + b[0]];
    return [p[0] + k * half * n[0], p[1] + k * half * n[1]];
  });
  return [...side(1), ...side(-1).reverse()];
}

/** A dark slab of belt over a floor outline: the sides that face the viewer, then the top. */
function slab(outline) {
  const winding = Math.sign(outline.reduce((sum, p, i) => sum + p[0] * outline[(i + 1) % outline.length][1] - outline[(i + 1) % outline.length][0] * p[1], 0));
  let sides = '';
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const outward = [winding * (b[1] - a[1]), winding * (a[0] - b[0])];
    if (outward[0] + outward[1] <= 0) return; // faces away, or has no length
    sides += polygon([P(a[0], a[1], H), P(b[0], b[1], H), P(b[0], b[1], 0), P(a[0], a[1], 0)], `fill="${outward[1] > 0 ? '#1B1D20' : '#111214'}" stroke="${INK}" stroke-width="1" stroke-linejoin="round"`);
  });
  return sides + polygon(outline.map((p) => P(p[0], p[1], H)), `fill="#2A2D31" stroke="${INK}" stroke-width="1" stroke-linejoin="round"`);
}

/** A belt along a path: solid, or in dashes when nothing decides whether work takes it; direction marks pointing at its end. */
function drawBelt(sheet, name, pts, { tone, maybe, crossings = [] }) {
  const length = lengthOf(pts);
  let out = '';
  for (const c of crossings) {
    // the belt crossed is cut back either side, so that this one reads as passing over it
    const [hx, hy] = c.axis === 'x' ? [W / 2 + 1.5, W / 2 + 6] : [W / 2 + 6, W / 2 + 1.5];
    out += polygon(silhouette(c.p[0] - hx, c.p[1] - hy, 0, 2 * hx, 2 * hy, H), `fill="${PAPER}" stroke="${PAPER}" stroke-width="1.5"`);
  }
  const marks = []; // how far along the path each direction mark sits
  if (maybe) {
    const n = Math.max(1, Math.round((length + FLOOR.DASH_GAP) / (FLOOR.DASH + FLOOR.DASH_GAP)));
    const dash = (length - (n - 1) * FLOOR.DASH_GAP) / n;
    for (let k = 0; k < n; k++) {
      const s = k * (dash + FLOOR.DASH_GAP);
      out += slab(band(slice(pts, s, s + dash), W / 2));
      if ((n - 1 - k) % 2 === 0) marks.push(s + dash / 2);
    }
  } else {
    out += slab(band(pts, W / 2));
    for (let s = length - 14; s >= 9; s -= FLOOR.CHEVRON) marks.push(s);
  }
  for (const s of marks) {
    const { p, d } = along(pts, s);
    const q = (a, b) => P(p[0] + d[0] * a - d[1] * b, p[1] + d[1] * a + d[0] * b, H);
    out += polygon([q(4.5, 0), q(-3, 3.6), q(-3, -3.6)], `fill="${MARK[tone ?? 'ink']}"`);
  }
  sheet.under.push(out);
  for (const z of [0, H]) sheet.shapes.push({ name, pts: band(pts, W / 2).map((p) => P(p[0], p[1], z)), closed: true });
}

/** Lettering laid on the floor at world (wx, wy), along `axis`. Returns its SVG and its outline on the sheet, `pad` wider all round. */
function flat(str, wx, wy, axis, { size, anchor = 'middle', spacing = 0, pad = 0, ...rest }) {
  const w = textWidth(str, size, spacing);
  const u0 = anchor === 'end' ? -w : anchor === 'middle' ? -w / 2 : 0;
  const world = (u, v) => (axis === 'x' ? P(wx + u, wy + v) : P(wx + v, wy - u));
  const [v0, v1] = [-0.46 * size - pad, 0.6 * size + pad];
  const at = P(wx, wy);
  return {
    pts: [world(u0 - pad, v0), world(u0 + w + pad, v0), world(u0 + w + pad, v1), world(u0 - pad, v1)],
    svg: text(str, 0, size * 0.36, { size, anchor, spacing, ...rest, transform: `matrix(${FLOOR_MATRIX[axis].map(f).join(' ')} ${f(at[0])} ${f(at[1])})` }),
  };
}

/**
 * Letters a belt's label on the floor beside it: the first place that touches nothing, trying
 * the belt's longest run first, its front or right side before the other, and the middle of the
 * run before places further along. A belt with one end is lettered in line with it, beyond its
 * free end, when that is clear. When no place is free the first is used, and the collision check
 * names what it hits.
 */
function letterBelt(sheet, name, str, pts, tone, free) {
  const size = FLOOR.LABEL_SIZE;
  const off = W / 2 + FLOOR.LABEL_GAP + 0.53 * size; // from the belt's centre line to the middle of the lettering
  const mid = 0.07 * size; // the middle of a line of lettering lies this far below its origin
  const tries = [];
  if (free) {
    const { p, out } = free;
    const gap = 20; // clear of the token at the free end
    if (out[0] !== 0) tries.push([p[0] + out[0] * gap, p[1] - mid, 'x', out[0] < 0 ? 'end' : 'start']);
    else tries.push([p[0] - mid, p[1] + out[1] * gap, 'y', out[1] < 0 ? 'start' : 'end']);
  }
  const runs = pts.slice(1).map((b, i) => [pts[i], b]).sort((s, t) => dist(...t) - dist(...s));
  const reach = textWidth(str, size) / 2;
  for (const far of FLOOR.LABEL_ROWS) {
    for (const [a, b] of runs) {
      for (const side of [1, -1]) {
        const across = side * (off + far + (side < 0 ? H + 1 : 0)) - mid; // behind a belt, its height covers that much more floor
        const centre = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        // slide along the run from its middle, either way by turns, until the lettering has left it
        for (let k = 0; k * FLOOR.LABEL_STEP <= dist(a, b) / 2 + reach; k++) {
          for (const shift of k === 0 ? [0] : [k * FLOOR.LABEL_STEP, -k * FLOOR.LABEL_STEP]) {
            tries.push(a[1] === b[1] ? [centre[0] + shift, a[1] + across, 'x', 'middle'] : [a[0] + across, centre[1] + shift, 'y', 'middle']);
          }
        }
      }
    }
  }
  const made = (t) => flat(str, t[0], t[1], t[2], { size, anchor: t[3], pad: 2, weight: 700, fill: TONE[tone ?? 'ink'].text });
  let clear;
  for (const t of tries) {
    const m = made(t);
    if (hitsOf({ name, pts: m.pts }, sheet.labels, sheet.shapes).length > 0) continue;
    clear = m;
    break;
  }
  const { svg, pts: outline } = clear ?? made(tries[0]);
  sheet.under.push(svg);
  sheet.labels.push({ name, pts: outline });
}

/** A station's name: a black mat on the floor in front of its slab. */
function drawMat(sheet, st, X, Y) {
  const w = textWidth(st.label, FLOOR.MAT_SIZE, FLOOR.MAT_SPACING) + 2 * FLOOR.MAT_PAD;
  const [x, y] = [X + FLOOR.MAT_X, Y + FLOOR.MAT_Y];
  const pts = [P(x, y), P(x + w, y), P(x + w, y + FLOOR.MAT_D), P(x, y + FLOOR.MAT_D)];
  const { svg } = flat(st.label, x + w / 2 + FLOOR.MAT_SPACING / 2, y + FLOOR.MAT_D / 2 - 0.07 * FLOOR.MAT_SIZE, 'x', { size: FLOOR.MAT_SIZE, spacing: FLOOR.MAT_SPACING, weight: 700, fill: '#FFFFFF' });
  sheet.under.push(polygon(pts, 'fill="#15171A"') + svg);
  sheet.labels.push({ name: `plate "${st.label}"`, pts });
}

const TOKEN = {
  ok: { top: '#4ADE80', left: '#22A35A', right: '#15803D' },
  warn: { top: '#FFC83D', left: '#F5A623', right: '#D4881A' },
  bad: { top: '#F87171', left: '#DC2626', right: '#991B1B' },
  meta: { top: '#A78BFA', left: '#6D43E0', right: '#3B1FA3' },
};

/** A token on the free end of a belt with one end, in the belt's tone. With no tone it is orange coming in and green going out, as on a line's belt. */
const token = ({ p, out }, leaving, tone) => {
  const at = [p[0] - out[0] * 6, p[1] - out[1] * 6];
  return box(at[0] - K.TOKEN / 2, at[1] - K.TOKEN / 2, H, K.TOKEN, K.TOKEN, K.TOKEN, { ...(TOKEN[tone] ?? (leaving ? TOKEN.ok : TOKEN.warn)), width: 0.8 });
};

/**
 * Routes every belt of a floor. Belts with two ends go first, nearest stations first so that
 * neighbours get the straight way between them, and in model order among equals. A belt left
 * with no way is moved to the front and everything is routed again, once for each such belt.
 * Belts with one end come last. Returns the belts by transition, the order they were routed
 * in, and a problem for each belt that still has no way.
 */
function routeAll(model, transitions) {
  const oneEnded = (t) => t.from === undefined || t.to === undefined;
  const cell = Object.fromEntries(model.stations.map((st) => [st.id, st.at]));
  const apart = (i) => dist(cell[transitions[i].from], cell[transitions[i].to]);
  let order = transitions.map((t, i) => i).filter((i) => !oneEnded(transitions[i])).sort((i, j) => apart(i) - apart(j) || i - j);
  const promoted = new Set();
  for (;;) {
    const net = network(model.stations);
    const belts = transitions.map(() => null);
    const stuck = [];
    for (const i of order) {
      belts[i] = route(net, transitions[i].from, transitions[i].to);
      if (!belts[i]) stuck.push(i);
    }
    if (stuck.length > 0 && !promoted.has(stuck[0])) {
      promoted.add(stuck[0]);
      order = [stuck[0], ...order.filter((i) => i !== stuck[0])];
      continue;
    }
    const problems = stuck.map((i) => [i, `no free way from "${transitions[i].from}" to "${transitions[i].to}": each side of a station takes ${FLOOR.PORTS.length} belts, and an aisle ${TRACKS.length} side by side`]);
    if (stuck.length === 0) uncross(net, order.map((i) => belts[i]));
    const routed = [...order];
    transitions.forEach((t, i) => {
      if (!oneEnded(t)) return;
      const leaving = t.to === undefined;
      const s = stub(net, leaving ? t.from : t.to, leaving ? EXIT_SIDES : ENTRY_SIDES);
      if (!s) return problems.push([i, `no free side on "${leaving ? t.from : t.to}" for a belt with one end`]);
      belts[i] = { pts: leaving ? [s.port.edge, s.end] : [s.end, s.port.edge], free: { p: s.end, out: s.port.out }, leaving };
      routed.push(i);
    });
    return { belts, order: routed, problems: problems.sort((a, b) => a[0] - b[0]).map(([i, what]) => `transitions[${i}]: ${what}`) };
  }
}

/** Lays a valid floor model out. Returns what `layout` returns, or `{ problems }` when a belt has no free way. */
export function layoutFloor(model) {
  const sheet = new Sheet();
  const transitions = model.transitions ?? [];
  const { belts, order, problems } = routeAll(model, transitions);
  if (problems.length > 0) return { problems };

  const stations = [...model.stations].sort((a, b) => a.at[0] + a.at[1] - b.at[0] - b.at[1] || a.at[0] - b.at[0]); // back to front
  for (const st of stations) drawMat(sheet, st, st.at[0] * PITCH, st.at[1] * PITCH);
  const names = transitions.map((t) => `belt ${t.from ?? ''}→${t.to ?? ''}`);
  for (const i of order) {
    // in the order routed: a belt that crosses another was routed after it, and is drawn passing over it
    const belt = belts[i];
    if (belt.nodes) {
      belt.pts = pointsOf(belt);
      const earlier = (n) => n.uses.length === 2 && n.uses.every((u) => u.belt === belt || order.indexOf(belts.indexOf(u.belt)) < order.indexOf(i));
      belt.crossings = belt.nodes.filter(earlier).map((n) => ({ p: n.p, axis: n.uses.find((u) => u.belt === belt).kind }));
    }
    drawBelt(sheet, names[i], belt.pts, { tone: transitions[i].tone, maybe: transitions[i].maybe, crossings: belt.crossings });
    if (belt.free) sheet.under.push(token(belt.free, belt.leaving, transitions[i].tone));
  }
  for (const st of stations) {
    const [X, Y] = [st.at[0] * PITCH, st.at[1] * PITCH];
    let out = box(X, Y, 0, K.PLAT, K.PLAT, K.PLAT_H, { top: '#F1F0EC' });
    sheet.shapes.push({ name: `station "${st.id}"`, pts: silhouette(X, Y, 0, K.PLAT, K.PLAT, K.PLAT_H), closed: true });
    st.blocks.forEach((b, bi) => {
      if (b) out += drawBlock(sheet, st, X, Y, bi);
    });
    sheet.solids.push(`<g data-station="${esc(st.id)}">${out}</g>`);
  }
  transitions.forEach((t, i) => {
    if (t.label) letterBelt(sheet, `${names[i]} label`, t.label, belts[i].pts, t.tone, belts[i].free);
  });
  placeBoxes(sheet, model);
  return finish(sheet);
}
