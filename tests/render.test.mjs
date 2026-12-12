// What a sheet must hold to: checked on generated models, on the shipped examples and through the command.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { layoutFloor } from '../skills/isofloor/scripts/floor.mjs';
import { pointInPolygon } from '../skills/isofloor/scripts/geometry.mjs';
import { ModelError, renderModel } from '../skills/isofloor/scripts/sheet.mjs';

const skill = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'skills', 'isofloor');
const cli = path.join(skill, 'scripts', 'render.mjs');
const example = (name) => JSON.parse(fs.readFileSync(path.join(skill, 'examples', `${name}.json`), 'utf8'));

const KEYS = ['R', 'G', 'A', 'H'];
const NAMES = ['PLANNINGS', 'DISPATCHX', 'BUILDINGS', 'REVIEWERS', 'LANDINGSX', 'MAINLINES', 'SEVENTHXX', 'EIGHTHXXX']; // nine characters: the widest plates allowed
const stations = (n, level = () => 3) =>
  Array.from({ length: n }, (_, i) => ({ id: `s${i}`, label: NAMES[i], blocks: KEYS.map((key, b) => ({ key, level: level(i, b), ...(b === 1 ? { state: 'ok' } : {}) })) }));

/** The problems a model is refused for; none when it draws. */
function problems(model) {
  try {
    renderModel(model);
    return [];
  } catch (err) {
    if (err instanceof ModelError) return err.problems;
    throw err;
  }
}

/** Three stations, valid as it stands. */
const small = () => ({
  title: 't',
  stations: [
    { id: 'a', label: 'A', blocks: [{ key: 'X', level: 3 }, { key: 'Y' }] },
    { id: 'b', label: 'B', blocks: [{ key: 'X' }] },
    { id: 'c', label: 'C', blocks: [{ key: 'X' }] },
  ],
});

/** A floor of cols by rows stations, each holding four blocks. */
function floor(cols, rows, level = () => 3) {
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) out.push({ id: `s${out.length}`, label: NAMES[out.length % NAMES.length], at: [c, r], blocks: KEYS.map((key, b) => ({ key, level: level(out.length, b), ...(b === 1 ? { state: 'ok' } : {}) })) });
  }
  return out;
}

/** Two stations side by side on a floor, valid as it stands. */
const pair = (transitions = []) => ({
  title: 't',
  stations: [
    { id: 'a', label: 'A', at: [0, 0], blocks: [{ key: 'X', level: 3 }, { key: 'Y' }] },
    { id: 'b', label: 'B', at: [1, 0], blocks: [{ key: 'X' }] },
  ],
  transitions,
});

/** How a belt is drawn where it passes over another: the belt under it is cut back with a patch of paper. */
const PATCH = 'stroke="#FEFDF8" stroke-width="1.5"';

test('the shipped examples draw, with every station on the sheet', () => {
  for (const name of ['software-factory', 'event-driven', 'infra', 'factory-floor', 'order-machine']) {
    const model = example(name);
    const { svg } = renderModel(model);
    for (const st of model.stations) assert.ok(svg.includes(`<g data-station="${st.id}">`), `${name}: station ${st.id} is missing`);
  }
});

test('any two stations join over or under, from any block, in either direction, with no lettering collision', () => {
  const failures = [];
  for (const n of [2, 4, 6, 8]) {
    for (const level of [() => 3, () => 4, (i, b) => (i + b) % 5]) {
      for (let u = 0; u < n - 1; u++) {
        for (let l = u + 1; l < n; l++) {
          const tries = [];
          for (let c = 0; c < 4; c++) {
            for (let d = 0; d < 4; d++) {
              const [U, L] = [`s${u}.${KEYS[c]}`, `s${l}.${KEYS[d]}`];
              tries.push([{ from: L, to: U, route: 'over' }], [{ from: U, to: L, route: 'over' }]);
            }
            // two arcs between the same pair of stations: both runs and both legs in use
            tries.push([
              { from: `s${l}.${KEYS[c]}`, to: `s${u}.${KEYS[(c + 1) % 4]}`, route: 'over' },
              { from: `s${u}.${KEYS[(c + 2) % 4]}`, to: `s${l}.${KEYS[(c + 3) % 4]}`, route: 'over' },
            ]);
          }
          tries.push([{ from: `s${l}`, to: `s${u}`, route: 'under', label: 'retry · 5 tries' }], [{ from: `s${u}`, to: `s${l}`, route: 'under', label: 'retry · 5 tries' }]);
          for (const transitions of tries) {
            for (const p of problems({ title: 't', stations: stations(n, level), transitions })) failures.push(`${n} stations, ${JSON.stringify(transitions)}: ${p}`);
          }
        }
      }
    }
  }
  assert.deepEqual(failures.slice(0, 10), []);
});

test('nested, crossing and adjacent loops keep their labels clear of each other, the belt and the corner boxes', () => {
  const extras = {
    belt: { in: '10 in →', notes: [{ text: 'a note', tone: 'warn' }], out: '9 out' },
    callouts: [{ title: 'CALLOUT · title', lines: ['line one of the callout', 'line two', 'line three', 'line four'] }],
    panel: { title: 'PANEL TITLE', rows: [['a', 'b'], ['c', 'd'], ['e', 'f'], ['g', 'h'], ['i', 'j'], ['k', 'l']] },
  };
  const combos = {
    nested: [{ from: 's4', to: 's1', route: 'under', label: 'outer loop with a long label on it' }, { from: 's3', to: 's1', route: 'under', label: 'inner loop, also long enough to matter' }],
    'three deep': [{ from: 's5', to: 's0', route: 'under', label: 'widest loop of the three' }, { from: 's4', to: 's1', route: 'under', label: 'middle loop' }, { from: 's3', to: 's2', route: 'under', label: 'innermost loop label' }],
    crossing: [{ from: 's3', to: 's0', route: 'under', label: 'first crossing loop' }, { from: 's5', to: 's2', route: 'under', label: 'second crossing loop' }],
    adjacent: [{ from: 's2', to: 's1', route: 'under', label: 'first loop back, with a long label' }, { from: 's3', to: 's2', route: 'under', label: 'second loop back, with a long label' }],
    'loop and arc': [{ from: 's4', to: 's2', route: 'under', label: 'rework' }, { from: 's5.R', to: 's0.R', route: 'over', fanout: ['s0.G', 's0.A', 's0.H'] }],
  };
  for (const [name, transitions] of Object.entries(combos)) assert.deepEqual(problems({ title: 't', stations: stations(6), transitions, ...extras }), [], name);
});

test('a note too long for its block is refused, and the refusal names both parties', () => {
  const blocks = (front) => [{ key: 'R', level: 3 }, { key: 'G', level: 3 }, { key: 'A', level: 3 }, front];
  const model = {
    title: 't',
    stations: [
      { id: 's0', label: 'ONE', blocks: blocks({ key: 'H', state: 'missing', note: 'THIS NOTE IS FAR TOO LONG TO SIT OVER ONE BLOCK' }) },
      { id: 's1', label: 'TWO', blocks: blocks({ key: 'H', level: 3 }) },
    ],
  };
  assert.throws(() => renderModel(model), { name: 'ModelError', message: 'labels collide\n  note s0.H overlaps station "s1"' });
});

test('an arc may land on a missing block and cross its note', () => {
  const model = small();
  model.stations[1].blocks = [{ key: 'R', level: 3 }, { key: 'G', state: 'missing', note: 'JUDG only' }, { key: 'A', level: 2 }];
  model.transitions = [{ from: 'c.X', to: 'b.G', route: 'over' }, { from: 'a.X', to: 'b.A', route: 'over' }];
  assert.deepEqual(problems(model), []);
});

test('a model that is not valid is refused with each problem at its path', () => {
  const cases = [
    [{ ...small(), lable: 1 }, ['model: unknown key "lable"']],
    [{ title: 't', stations: [small().stations[0]] }, ['stations: must list 2 to 8 stations']],
    [(m) => (m.stations[0].label = 'TENLETTERS'), ['stations[0].label: must be 1 to 9 characters']],
    [(m) => (m.stations[0].blocks[1].key = 'X'), ['stations[0].blocks[1].key: "X" is used twice in this station']],
    [(m) => (m.stations[0].blocks[0].note = 'hi'), ['stations[0].blocks[0].note: only a missing block takes a note']],
    [(m) => (m.stations[0].blocks[0] = { key: 'X', level: 2, state: 'missing' }), ['stations[0].blocks[0].level: a missing block has no level']],
    [(m) => (m.belt = { in: 'go 🚀' }), ['belt.in: "🚀" is not in the sheet\'s typeface']],
    [(m) => (m.transitions = [{ from: 'a', to: 'z', route: 'under' }]), ['transitions[0].to: no station "z"']],
    [(m) => (m.transitions = [{ from: 'a.X', to: 'b', route: 'under' }]), ['transitions[0].from: must be a station id']],
    [(m) => (m.transitions = [{ from: 'a.Q', to: 'b', route: 'over' }]), ['transitions[0].from: no block "Q" in station "a"']],
    [(m) => (m.transitions = [{ from: 'a.X', to: 'a.Y', route: 'over' }]), ['transitions[0]: from and to are the same station']],
    [(m) => (m.transitions = [{ from: 'a', to: 'b', route: 'over', label: 'x' }]), ['transitions[0].label: an "over" transition takes no label; explain it in a callout']],
    [(m) => (m.transitions = [1, 2, 3].map(() => ({ from: 'b', to: 'a', route: 'over' }))), ['transitions: station "a" is the upper end of more than 2 "over" transitions']],
    // every problem is reported, not only the first
    [(m) => ((m.title = ''), (m.panel = { title: 'P', rows: [['a']] })), ['title: must be a non-empty string', 'panel.rows[0]: must be a [left, right] pair']],
  ];
  for (const [change, expected] of cases) {
    let model = change;
    if (typeof change === 'function') {
      model = small();
      change(model);
    }
    assert.deepEqual(problems(model), expected);
  }
});

test('drawing is repeatable and leaves the model as it was', () => {
  for (const name of ['software-factory', 'factory-floor']) {
    const model = example(name);
    const before = structuredClone(model);
    const first = renderModel(model);
    assert.deepEqual(model, before, name);
    assert.equal(renderModel(structuredClone(before)).svg, first.svg, name);
  }
});

test('on a floor any two stations join by a belt, one way, both ways, and with belts coming in and going out, with no lettering collision', () => {
  const failures = [];
  for (const [cols, rows] of [[2, 1], [1, 2], [2, 2], [3, 3], [4, 3], [6, 2]]) {
    for (const level of [() => 4, (i, b) => (i + b) % 5]) {
      const n = cols * rows;
      for (let u = 0; u < n; u++) {
        for (let v = 0; v < n; v++) {
          if (u === v) continue;
          const [U, V] = [`s${u}`, `s${v}`];
          const tries = [
            [{ from: U, to: V, route: 'belt', label: 'retry · 5 tries' }],
            [{ from: U, to: V, route: 'belt', label: 'retry · 5 tries', maybe: true }, { from: V, to: U, route: 'belt', label: 'and back again', tone: 'bad' }],
            [{ to: U, route: 'belt', label: '10 in →' }, { from: U, to: V, route: 'belt' }, { from: V, route: 'belt', label: '9 out', tone: 'ok' }],
          ];
          for (const transitions of tries) {
            for (const p of problems({ title: 't', stations: floor(cols, rows, level), transitions })) failures.push(`${cols} by ${rows}, ${JSON.stringify(transitions)}: ${p}`);
          }
        }
      }
    }
  }
  assert.deepEqual(failures.slice(0, 10), []);
});

test('no belt runs behind a block, however tall the stations and wherever the belt goes', () => {
  // layoutFloor gives a belt two closed shapes, its outline on the floor and on its top. An outline lists
  // one side of the belt from start to end and then the other back again, so opposite points straddle its path.
  const stations = floor(4, 3, () => 4);
  const hidden = [];
  for (let u = 0; u < stations.length; u++) {
    const transitions = stations.filter((_, v) => v !== u).map((st) => ({ from: `s${u}`, to: st.id, route: 'belt' }));
    const laid = layoutFloor({ title: 't', stations, transitions: transitions.slice(0, 6) });
    assert.equal(laid.problems, undefined);
    const solids = laid.shapes.filter((s) => s.name.startsWith('station '));
    const outlines = laid.shapes.filter((s) => s.name.startsWith('belt '));
    for (let i = 0; i < outlines.length; i += 2) {
      const o = outlines[i].pts;
      const path = Array.from({ length: o.length / 2 }, (_, j) => [(o[j][0] + o[o.length - 1 - j][0]) / 2, (o[j][1] + o[o.length - 1 - j][1]) / 2]);
      path.slice(1).forEach((b, j) => {
        const a = path[j];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // a slab hides the last 8 of a belt that meets its back or left edge: look no nearer an end than 14
        for (let s = 14; s <= len - 14; s += 4) {
          const p = [a[0] + ((b[0] - a[0]) * s) / len, a[1] + ((b[1] - a[1]) * s) / len];
          if (solids.some((q) => pointInPolygon(p, q.pts))) hidden.push(`${outlines[i].name} at ${p.map(Math.round)}`);
        }
      });
    }
  }
  assert.deepEqual(hidden.slice(0, 10), []);
});

test('a belt that has to cross another passes over it, and two belts from one side of a station do not cross', () => {
  const stations = floor(2, 2);
  const diagonals = renderModel({ title: 't', stations, transitions: [{ from: 's0', to: 's3', route: 'belt' }, { from: 's1', to: 's2', route: 'belt' }] });
  assert.ok(diagonals.svg.includes(PATCH), 'the diagonals of a square cross, and one is cut back under the other');
  // s1 stands behind s3, with s0 to its left and s2 to the left of s3. The belts between s0 and s1 fill s1's left
  // side, so the belt to s2 leaves s1 by the front, beside the belt to s3, and turns along the aisle across its line.
  const both = [{ from: 's0', to: 's1', route: 'belt' }, { from: 's1', to: 's0', route: 'belt' }];
  const fork = renderModel({ title: 't', stations, transitions: [...both, { from: 's1', to: 's3', route: 'belt' }, { from: 's1', to: 's2', route: 'belt' }] });
  assert.ok(!fork.svg.includes(PATCH), 'leaving s1, the two belts change ports instead of crossing');
  const join = renderModel({ title: 't', stations, transitions: [...both, { from: 's3', to: 's1', route: 'belt' }, { from: 's2', to: 's1', route: 'belt' }] });
  assert.ok(!join.svg.includes(PATCH), 'arriving at s1, they do the same');
});

test('belts that do not fit are refused by name', () => {
  const eight = Array.from({ length: 8 }, () => ({ from: 'a', to: 'b', route: 'belt' }));
  const noWay = (i) => `transitions[${i}]: no free way from "a" to "b": each side of a station takes 2 belts, and an aisle 2 side by side`;
  assert.throws(() => renderModel(pair(eight)), { name: 'ModelError', message: `the belts do not fit\n  ${noWay(6)}\n  ${noWay(7)}` });

  // every port of the middle station is taken, two a side
  const cross = [[1, 0], [0, 1], [2, 1], [1, 2]].map((at, i) => ({ id: `n${i}`, label: 'N', at, blocks: [{ key: 'X' }] }));
  const model = {
    title: 't',
    stations: [{ id: 'mid', label: 'MID', at: [1, 1], blocks: [{ key: 'X' }] }, ...cross],
    transitions: [...cross.flatMap((st) => [{ from: 'mid', to: st.id, route: 'belt' }, { from: st.id, to: 'mid', route: 'belt' }]), { to: 'mid', route: 'belt' }],
  };
  assert.deepEqual(problems(model), ['transitions[8]: no free side on "mid" for a belt with one end']);
});

test('a floor that is not valid is refused with each problem at its path', () => {
  const line = { title: 't', stations: small().stations };
  const cases = [
    [(m) => delete m.stations[1].at, ['stations[1].at: on a floor every station needs an "at"']],
    [(m) => (m.stations[1].at = [6, 0]), ['stations[1].at: must be [col, row], col 0 to 5 and row 0 to 3']],
    [(m) => (m.stations[1].at = '1,0'), ['stations[1].at: must be [col, row], col 0 to 5 and row 0 to 3']],
    [(m) => (m.stations[1].at = [0, 0]), ['stations[1].at: [0, 0] is taken by station "a"']],
    [{ title: 't', stations: Array.from({ length: 13 }, (_, i) => ({ id: `s${i}`, label: 'S', at: [i % 6, Math.floor(i / 6)], blocks: [{ key: 'X' }] })) }, ['stations: a floor holds 2 to 12 stations']],
    [(m) => (m.belt = { in: '10 in →' }), ['belt: a floor has no single belt: letter what comes in and goes out on "belt" transitions with no "from" or no "to"']],
    [(m) => (m.transitions = [{ from: 'a', to: 'b', route: 'under' }]), ['transitions[0].route: a floor takes only "belt" transitions']],
    [(m) => (m.transitions = [{ from: 'a', to: 'b', route: 'tube' }]), ['transitions[0].route: must be "under", "over" or "belt"']],
    [(m) => (m.transitions = [{ route: 'belt' }]), ['transitions[0]: needs a "from", a "to" or both']],
    [(m) => (m.transitions = [{ from: 'a', to: 'a', route: 'belt' }]), ['transitions[0]: from and to are the same station']],
    [(m) => (m.transitions = [{ from: 'a.X', to: 'b', route: 'belt' }]), ['transitions[0].from: must be a station id']],
    [(m) => (m.transitions = [{ from: 'a', to: 'b', route: 'belt', maybe: 'yes' }]), ['transitions[0].maybe: must be true or false']],
    [{ ...line, transitions: [{ from: 'a', to: 'b', route: 'belt' }] }, ['transitions[0].route: "belt" needs a floor: give every station an "at"']],
    [{ ...line, transitions: [{ from: 'a', to: 'b', route: 'under', maybe: true }] }, ['transitions[0].maybe: only a "belt" transition takes "maybe"']],
  ];
  for (const [change, expected] of cases) {
    let model = change;
    if (typeof change === 'function') {
      model = pair();
      change(model);
    }
    assert.deepEqual(problems(model), expected);
  }
});

test('a label too long to lie beside its belt is refused, and the refusal names what it lands on', () => {
  const model = pair([{ from: 'a', to: 'b', route: 'belt', label: 'a label far too long to lie beside a belt between two neighbours, whatever is tried' }]);
  assert.throws(() => renderModel(model), { name: 'ModelError', message: 'labels collide\n  belt a→b label overlaps station "a"\n  belt a→b label overlaps station "b"' });
});

test('the command writes an SVG, and for a model it refuses writes nothing and says why', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isofloor-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

  const out = path.join(dir, 'nested', 'infra.svg');
  const ok = run(path.join(skill, 'examples', 'infra.json'), out);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /infra\.svg: \d+x\d+ sheet, [\d,]+ bytes\n$/);
  assert.equal(fs.readFileSync(out, 'utf8'), renderModel(example('infra')).svg);

  const badModel = path.join(dir, 'bad.json');
  fs.writeFileSync(badModel, JSON.stringify({ title: 't', stations: [] }));
  const refused = run(badModel, path.join(dir, 'bad.svg'));
  assert.equal(refused.status, 1);
  assert.equal(refused.stderr, `render: ${badModel}: the model is not valid\n  stations: must list 2 to 8 stations\n`);
  assert.equal(fs.existsSync(path.join(dir, 'bad.svg')), false);

  const notJson = path.join(dir, 'broken.json');
  fs.writeFileSync(notJson, '{');
  const broken = run(notJson, path.join(dir, 'broken.svg'));
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /^render: .*broken\.json: /);

  assert.equal(run().status, 2);
  assert.equal(run(badModel, path.join(dir, 'out.jpg')).status, 2);
  assert.equal(run(badModel, path.join(dir, 'out.png'), '--scale', '9').status, 2);
});
