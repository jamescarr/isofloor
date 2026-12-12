// What a sheet must hold to: checked on generated models, on the shipped examples and through the command.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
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

test('the shipped examples draw, with every station on the sheet', () => {
  for (const name of ['software-factory', 'event-driven', 'infra']) {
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
  const model = example('software-factory');
  const before = structuredClone(model);
  const first = renderModel(model);
  assert.deepEqual(model, before);
  assert.equal(renderModel(structuredClone(before)).svg, first.svg);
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
