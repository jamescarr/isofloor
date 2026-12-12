---
name: isofloor
description: >-
  Use when a README, doc, post or slide needs a process or a state machine drawn as an
  isometric factory floor: stations holding up to four lettered blocks whose height and
  pips show a level, joined by conveyor belts. A line sheet steps 2 to 8 stages down one
  belt, with rework loops under it and dashed feedback arcs over it. A floor sheet stands
  up to 12 states on a grid and routes a belt for every transition, forward, backward and
  round corners, with dashed belts for branches nothing decides. Fits pipelines, delivery
  factories, event-driven flows, request paths, agent loops and workflow state machines.
  A sheet is one JSON model; scripts/render.mjs checks it, refuses lettering that collides
  and belts that do not fit, and writes an SVG, or a PNG through headless Chrome (Node, no
  dependencies). Not for free-form architecture graphs, charts or hand-drawn styles.
license: MIT
compatibility: "needs node >= 22; a PNG also needs Chrome, Chromium, Brave or Edge (CHROME overrides the lookup); no network access"
metadata:
  author: jamescarr
  version: "0.2.0"
---
# Isofloor

A sheet is a process drawn as an isometric factory floor. Stations stand on slabs. A station holds up to four blocks, and a block's height and pips show its level. Conveyor belts carry the work between them. You write one JSON model. `scripts/render.mjs` checks it and writes an SVG, or a PNG through headless Chrome. It writes nothing when the model is invalid, when a belt has no free way, or when any lettering would land on other lettering or on the drawing, and it names every problem.

There are two kinds of sheet.

| | Line | Floor |
| --- | --- | --- |
| For | A process whose stages follow one another | A state machine: branches, joins, cycles |
| Stations | 2 to 8 in a row down one belt, under hanging name plates | 2 to 12 on a grid, each given `at: [col, row]`, with a name mat on the floor in front |
| Transitions | The belt itself; `under` loops that send work back; `over` arcs for feedback | `belt` only: one conveyor a transition, routed along the aisles, straight or round corners |
| Nothing decides a branch | Not shown | `maybe: true` draws that belt in dashes |
| What comes in and goes out | `belt.in`, `belt.notes`, `belt.out` | A `belt` transition with no `from`, or no `to` |

A model with `at` on its stations is a floor. A model without is a line. The two do not mix.

Commit the SVG or PNG next to the content that shows it. A build that only runs a static site generator will not render it.

`<skill-dir>` below is the directory this skill is installed in, for example `~/.claude/skills/isofloor`, `~/.omp/agent/skills/isofloor` or `.agents/skills/isofloor`, and `skills/isofloor` in the https://github.com/jamescarr/isofloor repo.

Before writing a model, read the example closest to your subject.

| Example | Kind | Subject | Read it for |
| --- | --- | --- | --- |
| `examples/software-factory.json` | Line | Six stations of an agent-driven delivery loop, with seven days of numbers | The same four block kinds in the same cells at every station; levels as counts; a missing gate with a note; two rework loops; an arc that fans out; a `$comment` on each block saying what it counts |
| `examples/event-driven.json` | Line | An order flow from outbox to read model (made up) | Three-letter keys that differ by station; `muted` and `missing` blocks; a retry loop; an arc that runs forward |
| `examples/infra.json` | Line | A request path from edge to data, with its autoscaling loop (made up) | Five stations with different block sets; an arc back into a middle station |
| `examples/factory-floor.json` | Floor | The same delivery loop as a state machine: seven stations, thirteen belts | A flow that runs right, then forward, then back left; pairs of belts between neighbours, one each way; two dashed belts where a reviewer decides; counts on the belts; one belt in and two out |
| `examples/order-machine.json` | Floor | An order and its payment (made up) | A three-way dashed fork with shares; a belt that turns two corners; an end state reached from two stations |

## Files

| Path | What |
| --- | --- |
| `examples/*.json` | The five models above. They render as they stand. |
| `scripts/render.mjs` | The command: model to SVG or PNG. |
| `scripts/validate.mjs` | Every rule a model must follow. Its header is the grammar below. |
| `scripts/layout.mjs`, `floor.mjs` | The line layout; the floor layout and its belt router. No need to read them. |
| `scripts/sheet.mjs`, `collide.mjs`, `geometry.mjs`, `svg.mjs`, `theme.mjs` | Checking, the collision test, projection, SVG output, sizes and colours. No need to read them. |
| `scripts/chrome.mjs` | Chrome over the DevTools pipe, for the PNG. No need to read it. |

```bash
node <skill-dir>/scripts/render.mjs MODEL.json OUT.svg
node <skill-dir>/scripts/render.mjs MODEL.json OUT.png [--scale N]
```

It exits 0 on success, 1 on failure with the reason on stderr, and 2 on a bad command line. A failed run writes nothing. On success it prints `OUT.svg: 1091x780 sheet, 35,859 bytes`, or for a PNG `OUT.png: 2182x1560 from a 1091x780 sheet, N bytes`. The PNG is `--scale` times the sheet: 2 by default, 0.5 to 4. The `.svg` form needs no Chrome and is the same drawing, so use it to check that a model draws.

## Workflow

1. **Pick the kind.** Stages that follow one another, with a few ways back: a line. States with branches, joins or cycles, or a flow that has to turn: a floor.
2. **Find the stations.** Each gets an `id` and a `label` of up to 9 characters, lettered in capitals: `PLAN`, `BROKER`, `PENDING`.
3. **Pick the block kinds.** Choose up to four things each station has, and give each kind its own cell at every station (back, right, left, front), so a reader can follow one kind across the sheet. A station that lacks a kind leaves the cell `null`. Keys are 1 to 3 characters; spell them out in the panel.
4. **Give the blocks meaning.** `level` (0 to 4) means one thing across the whole sheet: a count, capped at 4, or how hardened the part is. `ok` marks a check that passes, `muted` a part that is there but secondary or weak, and `missing` a gap. A missing block takes a `note` of up to 10 characters: `NO ALERT`.
5. **Add the transitions**, for a line or for a floor (below).
6. **Letter the corners.** A callout explains what the sheet cannot say for itself. The panel holds the numbers and the legend for the keys.
7. **Render the SVG, then the PNG, and look at it** (Verify below).

### Transitions on a line

`under` is work sent back a short way, such as a retry or a fix and re-land, with a caption under the loop. `over` is feedback from late in the process into an early station, such as a retro or an alert driving a scaler. It has no caption, so explain it in a callout. `fanout` draws thin lines from the arc's end to the other blocks it reaches. `belt.in` is what arrives, `belt.notes` is what got stuck or how the flow runs, and `belt.out` is what leaves.

### Transitions on a floor

1. **Place the stations** so that most transitions join neighbours. `at: [col, row]`: columns run down-right on the sheet, rows down-left, so `[1, 0]` is to the right of `[0, 0]` and `[0, 1]` in front of it. Let the main flow snake: right along a row, forward, then back left along the next. Cells may stay empty.
2. **Write one `belt` transition for each way work can move.** Two stations may be joined both ways, and more than once. Give each a `label` of up to about 14 characters: the event, the outcome, a count or a share (`declined 12%`).
3. **Mark what nothing decides.** A belt is solid when a rule, an exit status or an event sends work down it. Set `maybe: true` when nothing in the process decides: a model's or a person's judgement, chance, a race, an answer from outside. Say in a callout or the panel what dashed means on this sheet.
4. **Use tone for the kind of move**: none for the main flow, `ok` for done, `bad` for rework and failure, `warn` for a stop or a wait, `meta` for feedback.
5. **Add what comes in and goes out**: a belt with only a `to` arrives from outside, one with only a `from` leaves. Their labels say what and how many.

The renderer routes the belts. Each side of a station takes 2, and each aisle 2 side by side. Neighbours are joined straight across. Other belts run along the aisles and turn. Where two must cross, one is drawn passing over the other.

## The model

```text
title        SVG <title>; required, not drawn
desc         SVG <desc>; not drawn
stations     a line: 2 to 8, in belt order. A floor: 2 to 12, every one with an `at`
  id           ^[a-z][a-z0-9-]*$, unique
  at           [col, row] on a floor: col 0 to 5 runs down-right, row 0 to 3 down-left; one station a cell
  label        1 to 9 characters, lettered on the station's plate
  blocks       1 to 4 entries in the order back, right, left, front; null leaves a cell empty
    key          1 to 3 characters, no dot or space, unique in the station; lettered on the block
    level        0 to 4: the pips filled, and the height (10 + 10 a level; 40 with no level)
    state        solid (default), ok (green top under dashed headroom), muted (grey top),
                 missing (red dashed frame on a pink footprint)
    note         a few words over a missing block; only with state missing
belt         a line only
  in           lettered left of the belt's start
  notes        [{ text, tone }], stacked under `in`; tone is muted (default), ink, ok, warn, bad or meta
  out          lettered under the belt's end, in green
transitions
  route        on a line:
               "under": a loop hanging below the belt; from and to are station ids
               "over": a dashed arc above the stations; from and to are `station` or `station.key`
               on a floor:
               "belt": a conveyor routed along the aisles; from and to are station ids. Without a
               `from` it comes in from outside, without a `to` it leaves
  tone         ink, ok, warn, bad or meta; bad by default under, meta over, ink on a belt
  label        under: a caption below the loop. belt: lettered on the floor beside it
  fanout       over only: [`station.key`], each joined to `to` by a thin dashed line
  maybe        belt only: true when nothing in the process decides whether work takes this belt
               (a judgement, chance, a race); it is drawn in dashes
callouts     [{ title, lines, tone (meta by default), at }]
panel        { title, rows: [[left, right]], at }
             `at` is "top-right" (callouts by default) or "bottom-left" (the panel by default)
$comment     allowed on any object, ignored
```

A small line that draws as it stands:

```json
{
  "title": "Release pipeline: commit to production",
  "stations": [
    { "id": "build", "label": "BUILD", "blocks": [{ "key": "CI", "level": 3, "state": "ok" }, { "key": "ART", "level": 2 }] },
    { "id": "stage", "label": "STAGE", "blocks": [{ "key": "E2E", "level": 2 }, { "key": "SMK", "state": "missing", "note": "NO SMOKE" }] },
    { "id": "prod", "label": "PROD", "blocks": [{ "key": "CAN", "level": 3 }, { "key": "MON", "level": 4, "state": "ok" }] }
  ],
  "belt": { "in": "40 commits →", "out": "38 shipped" },
  "transitions": [
    { "from": "stage", "to": "build", "route": "under", "label": "flaky e2e → rerun" },
    { "from": "prod.MON", "to": "build.CI", "route": "over" }
  ],
  "callouts": [{ "title": "ROLLBACK", "lines": ["error budget spent → revert"] }],
  "panel": { "title": "RELEASES · 7 DAYS", "rows": [["shipped", "38"], ["rolled back", "2"], ["CI ART", "checks · artifact"]] }
}
```

A small floor that draws as it stands:

```json
{
  "title": "An agent's turn: plan, act, check",
  "stations": [
    { "id": "plan", "label": "PLAN", "at": [0, 0], "blocks": [{ "key": "LLM", "level": 3 }, { "key": "CTX", "level": 2 }] },
    { "id": "act", "label": "ACT", "at": [1, 0], "blocks": [{ "key": "TL", "level": 3 }] },
    { "id": "ask", "label": "ASK", "at": [0, 1], "blocks": [{ "key": "HUM", "level": 1, "state": "muted" }] },
    { "id": "check", "label": "CHECK", "at": [1, 1], "blocks": [{ "key": "TST", "level": 3, "state": "ok" }, { "key": "JDG", "state": "missing", "note": "NO EVAL" }] }
  ],
  "transitions": [
    { "to": "plan", "route": "belt", "label": "task →" },
    { "from": "plan", "to": "act", "route": "belt", "maybe": true, "label": "has a plan" },
    { "from": "plan", "to": "ask", "route": "belt", "maybe": true, "tone": "warn", "label": "unsure" },
    { "from": "ask", "to": "plan", "route": "belt", "label": "answered" },
    { "from": "act", "to": "check", "route": "belt", "label": "edits made" },
    { "from": "check", "to": "plan", "route": "belt", "tone": "bad", "label": "red → replan" },
    { "from": "check", "route": "belt", "tone": "ok", "label": "green" }
  ],
  "callouts": [{ "title": "DASHED · the model decides", "lines": ["no rule picks between act and ask"] }]
}
```

## Rules for a sheet

* **Same kind, same cell.** When stations share block kinds, put each kind in the same cell everywhere. The eye reads a column of `G`s across the sheet and sees the one that is missing.
* **One meaning per level and per tone.** Say in the panel what a pip counts. Red is for rework and gaps, purple for feedback, green for what passes and what leaves.
* **On a line, an arc is explained by a callout.** A loop carries its own caption. An arc does not.
* **On a floor, neighbours first.** A belt between neighbours is short and straight. A belt between stations far apart goes round, and a sheet with many of those is hard to read: move a station before you add a long belt.
* **Dashed means the same thing on the whole sheet**, and the sheet says what: `DASHED · a reviewer decides`.
* **Numbers go in the panel**, with the period they cover in its title, or on the belts they count. Mark made-up sheets as such: `ILLUSTRATIVE · …`.
* **Write `title` and `desc`.** They are the SVG's accessible name and description. `desc` says in a few sentences what the sheet shows.
* **Lettering:** ASCII, Latin-1, `– — ‘ ’ “ ” • … ← ↑ → ↓ − ≤ ≥`. Nothing else, emoji included: a wide glyph would break every width the layout computes.

## Verify

Run these after the last edit, not between edits.

1. Render the SVG. Exit 0, and the summary line gives the sheet's size. On exit 1, fix each named problem (Pitfalls below) and render again.
2. Render the PNG and look at it. Check that every name and every block's key can be read, and that no lettering sits on other lettering or on the drawing.
   - On a line: each loop and arc ends in an arrowhead at its `to`, and the callout and the panel sit in the two empty corners.
   - On a floor: follow each belt from its `from` to its `to` by its direction marks; each label lies beside its own belt; a belt that goes the long way round has a reason to.
3. Render the SVG again to a second file and compare: the bytes are identical.

## Embed

* One image line with alt text that says what is drawn: `![Isometric factory floor of five stations on a conveyor belt, EDGE to OBSERVE, with a red retry loop under the belt and a dashed purple arc from the alerts back to the autoscaler.](images/request-path.png)`
* Commit the model and the image together.

## Pitfalls

| Message | Cause | Fix |
| --- | --- | --- |
| `stations[0]: unknown key "lable"` | A misspelt key. Every key is checked, so nothing is silently ignored | Fix the spelling |
| `stations[0].label: must be 1 to 9 characters` | Plates and mats have a fixed width to fit | Abbreviate; put the full name in `desc` or the panel |
| `….key: must be 1 to 3 characters, with no dot or space` | Keys are lettered on a 46-unit face | Abbreviate; spell the key out in the panel |
| `belt.in: "🚀" is not in the sheet's typeface` | A character outside the list above | Reword, or use `→` |
| `….note: only a missing block takes a note` | A note on a block that is there | Put it in the panel or a callout |
| `….level: a missing block has no level` | `level` on a `missing` block | Drop the level |
| `transitions[0].label: an "over" transition takes no label; explain it in a callout` | A caption on an arc | Move it into a callout |
| `transitions: station "a" is the upper end of more than 2 "over" transitions` | Room for two arcs over a station, and two legs beside one | Merge arcs, or reach the other blocks with `fanout` |
| `transitions: more than 3 "under" transitions attach on one side of station "a"` | Room for three loop ends a side | Merge loops |
| `labels collide` / `note s.K overlaps station "t"` | A note longer than about 10 characters reaches the next station | Shorten the note, or move the missing block to the right or front cell |
| `stations[1].at: on a floor every station needs an "at"` | Some stations have `at` and some do not | Give every station an `at`, or none |
| `stations[1].at: [0, 0] is taken by station "a"` | Two stations in one cell | Move one |
| `transitions[0].route: a floor takes only "belt" transitions` | `under` or `over` on a floor | Make it a `belt`; say what kind of move it is with `tone` |
| `transitions[0].route: "belt" needs a floor: give every station an "at"` | `belt` on a line | Use `under` or `over`, or turn the sheet into a floor |
| `belt: a floor has no single belt: …` | `belt.in` or `belt.out` on a floor | A `belt` transition with only a `to`, or only a `from` |
| `the belts do not fit` / `transitions[6]: no free way from "a" to "b": …` | Each side of a station takes 2 belts, and an aisle 2 side by side | Move the two stations next to each other or apart from a crowded aisle; merge belts that say the same thing |
| `the belts do not fit` / `transitions[8]: no free side on "a" for a belt with one end` | Every side of the station has a belt whose aisle is in use | Let the belt come in at, or leave from, a station at the edge of the floor |
| `labels collide` / `belt a→b label overlaps …` | No room beside the belt for its label | Shorten the label to about 14 characters, or move its numbers to the panel |
| `no Chrome or Chromium found; set CHROME to its executable` | No browser for the PNG | Set `CHROME`, or write the `.svg` |
| The PNG's lettering is narrower or wider than its plates | The machine has neither DejaVu Sans Mono nor Menlo | Install DejaVu Sans Mono, or render the PNG on a machine that has one |
