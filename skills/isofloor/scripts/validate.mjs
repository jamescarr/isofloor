// Says everything that is wrong with a model, one line per problem: `<path>: <what>`.
//
// A model is one JSON object. Any object in it may carry a "$comment", which is ignored.
//
//   title        SVG <title>; required, not drawn
//   desc         SVG <desc>; not drawn
//   stations     2 to 8, in belt order
//     id           ^[a-z][a-z0-9-]*$, unique
//     label        1 to 9 characters, lettered on the station's plate
//     blocks       1 to 4 entries in the order back, right, left, front; null leaves a cell empty
//       key          1 to 3 characters, no dot or space, unique in the station; lettered on the block
//       level        0 to 4: the pips filled, and the height (10 + 10 a level; 40 with no level)
//       state        solid (default), ok (green top under dashed headroom), muted (grey top),
//                    missing (red dashed frame on a pink footprint)
//       note         a few words over a missing block; only with state missing
//   belt
//     in           lettered left of the belt's start
//     notes        [{ text, tone }], stacked under `in`; tone is muted (default), ink, ok, warn, bad or meta
//     out          lettered under the belt's end, in green
//   transitions
//     route        "under": a loop hanging below the belt; from and to are station ids
//                  "over": a dashed arc above the stations; from and to are `station` or `station.key`
//     tone         ink, ok, warn, bad or meta; bad by default under, meta over
//     label        under only: a caption below the loop
//     fanout       over only: [`station.key`], each joined to `to` by a thin dashed line
//   callouts     [{ title, lines, tone (meta by default), at }]
//   panel        { title, rows: [[left, right]], at }
//                `at` is "top-right" (callouts by default) or "bottom-left" (the panel by default)
import { LINE_TONES } from './theme.mjs';

const STATES = ['solid', 'ok', 'muted', 'missing'];
const NOTE_TONES = ['muted', ...LINE_TONES];
const CORNERS = ['top-right', 'bottom-left'];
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
  if (!Array.isArray(stations) || stations.length < 2 || stations.length > 8) {
    bad('stations', 'must list 2 to 8 stations');
    return problems;
  }
  const index = new Map(); // station id -> its position
  const blocksOf = new Map(); // station id -> the keys of its blocks
  stations.forEach((st, i) => {
    const at = `stations[${i}]`;
    if (!isObject(st)) return bad(at, 'must be an object');
    keys(at, st, ['id', 'label', 'blocks']);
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
    if (!isObject(belt)) bad('belt', 'must be an object');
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
    keys(at, t, ['from', 'to', 'route', 'tone', 'label', 'fanout']);
    if (t.route !== 'under' && t.route !== 'over') return bad(`${at}.route`, 'must be "under" or "over"');
    const over = t.route === 'over';
    choice(`${at}.tone`, t.tone, LINE_TONES);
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
