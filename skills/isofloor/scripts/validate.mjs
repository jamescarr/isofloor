// Says everything that is wrong with a model, one line per problem: `<path>: <what>`.
//
// A model is one JSON object. Any object in it may carry a "$comment", which is ignored.
//
//   title        SVG <title>; required, not drawn
//   desc         SVG <desc>; not drawn
//   stations     a line: 2 to 8, in belt order. A floor: 2 to 12, every one with an `at`
//     id           ^[a-z][a-z0-9-]*$, unique
//     at           [col, row] on a floor: col 0 to 5 runs down-right, row 0 to 3 down-left; one station a cell
//     label        1 to 9 characters, lettered on the station's plate
//     blocks       1 to 4 entries in the order back, right, left, front; null leaves a cell empty
//       key          1 to 3 characters, no dot or space, unique in the station; lettered on the block
//       level        0 to 4: the pips filled, and the height (10 + 10 a level; 40 with no level)
//       state        solid (default), ok (green top under dashed headroom), muted (grey top),
//                    missing (red dashed frame on a pink footprint)
//       note         a few words over a missing block; only with state missing
//   belt         a line only
//     in           lettered left of the belt's start
//     notes        [{ text, tone }], stacked under `in`; tone is muted (default), ink, ok, warn, bad or meta
//     out          lettered under the belt's end, in green
//   transitions
//     route        on a line:
//                  "under": a loop hanging below the belt; from and to are station ids
//                  "over": a dashed arc above the stations; from and to are `station` or `station.key`
//                  on a floor:
//                  "belt": a conveyor routed along the aisles; from and to are station ids. Without a
//                  `from` it comes in from outside, without a `to` it leaves
//     tone         ink, ok, warn, bad or meta; bad by default under, meta over, ink on a belt
//     label        under: a caption below the loop. belt: lettered on the floor beside it
//     fanout       over only: [`station.key`], each joined to `to` by a thin dashed line
//     maybe        belt only: true when nothing in the process decides whether work takes this belt
//                  (a judgement, chance, a race); it is drawn in dashes
//   callouts     [{ title, lines, tone (meta by default), at }]
//   panel        { title, rows: [[left, right]], at }
//                `at` is "top-right" (callouts by default) or "bottom-left" (the panel by default)
import { LINE_TONES } from './theme.mjs';

const STATES = ['solid', 'ok', 'muted', 'missing'];
const NOTE_TONES = ['muted', ...LINE_TONES];
const CORNERS = ['top-right', 'bottom-left'];
const FLOOR_COLS = 6;
const FLOOR_ROWS = 4;
// Characters DejaVu Sans Mono and Menlo both hold at one advance: ASCII, Latin-1, and a few dashes, quotes, arrows and signs.
const TYPEABLE = /[\u0020-\u007E\u00A1-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u2190-\u2193\u2212\u2264\u2265]/u;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.length > 0;

export function validate(model) {
  const problems = [];
  const bad = (path, what) => {
    problems.push(`${path}: ${what}`);
    return false;
  };
  const keys = (path, obj, allowed) => {
    for (const k of Object.keys(obj)) if (k !== '$comment' && !allowed.includes(k)) bad(path, `unknown key "${k}"`);
  };
  /** A string the sheet letters: non-empty, in the typeface. */
  const drawn = (path, v, { empty = false } = {}) => {
    if (typeof v !== 'string' || (!empty && v.length === 0)) return bad(path, 'must be a non-empty string');
    const ch = [...v].find((c) => !TYPEABLE.test(c));
    return ch === undefined ? true : bad(path, `${JSON.stringify(ch)} is not in the sheet's typeface`);
  };
  const choice = (path, v, list) => v === undefined || list.includes(v) || bad(path, `must be one of ${list.join(', ')}`);

  if (!isObject(model)) return ['model: must be an object'];
  keys('model', model, ['title', 'desc', 'stations', 'belt', 'transitions', 'callouts', 'panel']);
  if (!isText(model.title)) bad('title', 'must be a non-empty string');
  if (model.desc !== undefined && typeof model.desc !== 'string') bad('desc', 'must be a string');

  const { stations } = model;
  const floor = Array.isArray(stations) && stations.some((st) => isObject(st) && st.at !== undefined); // a floor, not a line
  if (!Array.isArray(stations) || stations.length < 2 || stations.length > (floor ? 12 : 8)) {
    bad('stations', floor ? 'a floor holds 2 to 12 stations' : 'must list 2 to 8 stations');
    return problems;
  }
  const index = new Map(); // station id -> its position
  const blocksOf = new Map(); // station id -> the keys of its blocks
  const cells = new Map(); // "col,row" -> the id of the station that stands there
  stations.forEach((st, i) => {
    const at = `stations[${i}]`;
    if (!isObject(st)) return bad(at, 'must be an object');
    keys(at, st, ['id', 'label', 'blocks', 'at']);
    if (floor) {
      const [col, row] = Array.isArray(st.at) && st.at.length === 2 ? st.at : [];
      if (st.at === undefined) bad(`${at}.at`, 'on a floor every station needs an "at"');
      else if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col >= FLOOR_COLS || row < 0 || row >= FLOOR_ROWS) bad(`${at}.at`, `must be [col, row], col 0 to ${FLOOR_COLS - 1} and row 0 to ${FLOOR_ROWS - 1}`);
      else if (cells.has(`${col},${row}`)) bad(`${at}.at`, `[${col}, ${row}] is taken by station "${cells.get(`${col},${row}`)}"`);
      else cells.set(`${col},${row}`, st.id);
    }
    const found = new Set();
    if (typeof st.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(st.id)) bad(`${at}.id`, 'must match ^[a-z][a-z0-9-]*$');
    else if (index.has(st.id)) bad(`${at}.id`, `"${st.id}" is used twice`);
    else {
      index.set(st.id, i);
      blocksOf.set(st.id, found);
    }
    if (typeof st.label !== 'string' || [...st.label].length < 1 || [...st.label].length > 9) bad(`${at}.label`, 'must be 1 to 9 characters');
    else drawn(`${at}.label`, st.label);
    if (!Array.isArray(st.blocks) || st.blocks.length < 1 || st.blocks.length > 4 || !st.blocks.some((b) => b !== null)) {
      return bad(`${at}.blocks`, 'must hold 1 to 4 entries (back, right, left, front), at least one of them a block');
    }
    st.blocks.forEach((b, j) => {
      if (b === null) return;
      const bt = `${at}.blocks[${j}]`;
      if (!isObject(b)) return bad(bt, 'must be a block or null');
      keys(bt, b, ['key', 'level', 'state', 'note']);
      if (typeof b.key !== 'string' || !/^[^.\s]{1,3}$/u.test(b.key)) bad(`${bt}.key`, 'must be 1 to 3 characters, with no dot or space');
      else if (found.has(b.key)) bad(`${bt}.key`, `"${b.key}" is used twice in this station`);
      else if (drawn(`${bt}.key`, b.key)) found.add(b.key);
      choice(`${bt}.state`, b.state, STATES);
      if (b.level !== undefined) {
        if (!Number.isInteger(b.level) || b.level < 0 || b.level > 4) bad(`${bt}.level`, 'must be a whole number from 0 to 4');
        else if (b.state === 'missing') bad(`${bt}.level`, 'a missing block has no level');
      }
      if (b.note !== undefined && drawn(`${bt}.note`, b.note) && b.state !== 'missing') bad(`${bt}.note`, 'only a missing block takes a note');
    });
  });

  const { belt } = model;
  if (belt !== undefined) {
    if (floor) bad('belt', 'a floor has no single belt: letter what comes in and goes out on "belt" transitions with no "from" or no "to"');
    else if (!isObject(belt)) bad('belt', 'must be an object');
    else {
      keys('belt', belt, ['in', 'out', 'notes']);
      for (const k of ['in', 'out']) if (belt[k] !== undefined) drawn(`belt.${k}`, belt[k]);
      if (belt.notes !== undefined && !Array.isArray(belt.notes)) bad('belt.notes', 'must be a list');
      (Array.isArray(belt.notes) ? belt.notes : []).forEach((n, i) => {
        const at = `belt.notes[${i}]`;
        if (!isObject(n)) return bad(at, 'must be an object');
        keys(at, n, ['text', 'tone']);
        drawn(`${at}.text`, n.text);
        choice(`${at}.tone`, n.tone, NOTE_TONES);
      });
    }
  }

  /** `station` or, where `block` allows it, `station.key`; with `block: 'required'` the key must be there. */
  const ref = (path, v, block) => {
    if (typeof v !== 'string') return bad(path, 'must be a string');
    const [id, key, ...rest] = v.split('.');
    if (!blocksOf.has(id)) return bad(path, `no station "${id}"`);
    if (rest.length > 0 || (key !== undefined && !block)) return bad(path, 'must be a station id');
    if (key === undefined) return block === 'required' ? bad(path, 'must name a block as station.key') : true;
    return blocksOf.get(id).has(key) || bad(path, `no block "${key}" in station "${id}"`);
  };

  const { transitions } = model;
  if (transitions !== undefined && !Array.isArray(transitions)) bad('transitions', 'must be a list');
  const ends = { upper: {}, lower: {}, lo: {}, hi: {} };
  const count = (side, i) => (ends[side][i] = (ends[side][i] ?? 0) + 1);
  (Array.isArray(transitions) ? transitions : []).forEach((t, i) => {
    const at = `transitions[${i}]`;
    if (!isObject(t)) return bad(at, 'must be an object');
    keys(at, t, ['from', 'to', 'route', 'tone', 'label', 'fanout', 'maybe']);
    if (!['under', 'over', 'belt'].includes(t.route)) return bad(`${at}.route`, 'must be "under", "over" or "belt"');
    if (floor !== (t.route === 'belt')) return bad(`${at}.route`, floor ? 'a floor takes only "belt" transitions' : '"belt" needs a floor: give every station an "at"');
    const over = t.route === 'over';
    choice(`${at}.tone`, t.tone, LINE_TONES);
    if (floor) {
      if (t.fanout !== undefined) bad(`${at}.fanout`, 'only an "over" transition fans out');
      if (t.label !== undefined) drawn(`${at}.label`, t.label);
      if (t.maybe !== undefined && typeof t.maybe !== 'boolean') bad(`${at}.maybe`, 'must be true or false');
      if (t.from === undefined && t.to === undefined) return bad(at, 'needs a "from", a "to" or both');
      const okFrom = t.from === undefined || ref(`${at}.from`, t.from, false);
      const okTo = t.to === undefined || ref(`${at}.to`, t.to, false);
      if (okFrom && okTo && t.from === t.to) bad(at, 'from and to are the same station');
      return;
    }
    if (t.maybe !== undefined) bad(`${at}.maybe`, 'only a "belt" transition takes "maybe"');
    const okFrom = ref(`${at}.from`, t.from, over);
    const okTo = ref(`${at}.to`, t.to, over);
    if (over) {
      if (t.label !== undefined) bad(`${at}.label`, 'an "over" transition takes no label; explain it in a callout');
      if (t.fanout !== undefined && !Array.isArray(t.fanout)) bad(`${at}.fanout`, 'must be a list');
      (Array.isArray(t.fanout) ? t.fanout : []).forEach((r, k) => ref(`${at}.fanout[${k}]`, r, 'required'));
    } else {
      if (t.fanout !== undefined) bad(`${at}.fanout`, 'only an "over" transition fans out');
      if (t.label !== undefined) drawn(`${at}.label`, t.label);
    }
    if (!okFrom || !okTo) return;
    const a = index.get(t.from.split('.')[0]);
    const b = index.get(t.to.split('.')[0]);
    if (a === b) return bad(at, 'from and to are the same station');
    const upper = Math.min(a, b);
    const lower = Math.max(a, b);
    if (over) {
      count('upper', upper);
      if (lower - upper >= 2) count('lower', lower);
    } else {
      count('lo', upper);
      count('hi', lower);
    }
  });
  // The lattice has room for two runs over a station, two legs beside one, and three loop ends on a side.
  for (const [i, n] of Object.entries(ends.upper)) if (n > 2) bad('transitions', `station "${stations[i].id}" is the upper end of more than 2 "over" transitions`);
  for (const [i, n] of Object.entries(ends.lower)) if (n > 2) bad('transitions', `station "${stations[i].id}" is the lower end of more than 2 "over" transitions that span 2 or more stations`);
  for (const side of ['lo', 'hi']) for (const [i, n] of Object.entries(ends[side])) if (n > 3) bad('transitions', `more than 3 "under" transitions attach on one side of station "${stations[i].id}"`);

  const { callouts } = model;
  if (callouts !== undefined && !Array.isArray(callouts)) bad('callouts', 'must be a list');
  (Array.isArray(callouts) ? callouts : []).forEach((c, i) => {
    const at = `callouts[${i}]`;
    if (!isObject(c)) return bad(at, 'must be an object');
    keys(at, c, ['title', 'lines', 'tone', 'at']);
    drawn(`${at}.title`, c.title);
    if (!Array.isArray(c.lines)) bad(`${at}.lines`, 'must be a list of strings');
    else c.lines.forEach((l, k) => drawn(`${at}.lines[${k}]`, l, { empty: true }));
    choice(`${at}.tone`, c.tone, LINE_TONES);
    choice(`${at}.at`, c.at, CORNERS);
  });

  const { panel } = model;
  if (panel !== undefined) {
    if (!isObject(panel)) bad('panel', 'must be an object');
    else {
      keys('panel', panel, ['title', 'rows', 'at']);
      drawn('panel.title', panel.title);
      if (!Array.isArray(panel.rows) || panel.rows.length === 0) bad('panel.rows', 'must list at least one [left, right] pair');
      else {
        panel.rows.forEach((row, k) => {
          if (!Array.isArray(row) || row.length !== 2) return bad(`panel.rows[${k}]`, 'must be a [left, right] pair');
          drawn(`panel.rows[${k}][0]`, row[0], { empty: true });
          drawn(`panel.rows[${k}][1]`, row[1], { empty: true });
        });
      }
      choice('panel.at', panel.at, CORNERS);
    }
  }
  return problems;
}
