---
name: isofloor
description: >-
  Use when a README, doc, post or slide needs a staged process drawn as an isometric
  factory floor: stations stepping down a diagonal conveyor belt, each holding up to four
  lettered blocks whose height and pips show a level, rework loops hanging under the belt,
  dashed feedback arcs over the stations, a callout and a legend panel. Fits pipelines,
  delivery factories, event-driven flows, request paths and other processes of 2 to 8
  stages in a row. A sheet is one JSON model; scripts/render.mjs checks it, refuses
  lettering that collides, and writes an SVG, or a PNG through headless Chrome (Node, no
  dependencies). Not for free-form architecture graphs, branching topologies, charts or
  hand-drawn styles.
license: MIT
compatibility: "needs node >= 22; a PNG also needs Chrome, Chromium, Brave or Edge (CHROME overrides the lookup); no network access"
metadata:
  author: jamescarr
  version: "0.1.0"
---
# Isofloor

A sheet is a staged process drawn as an isometric factory floor. Stations stand in a row down a diagonal conveyor belt, each on its own slab under a black name plate. A station holds up to four blocks, and a block's height and pips show its level. Loops that send work back hang under the belt. A dashed arc over the stations carries feedback from late in the process to early. A callout explains the arc and a panel gives the legend and the numbers. You write one JSON model. `scripts/render.mjs` checks it and writes an SVG, or a PNG through headless Chrome. It writes nothing when the model is invalid or any lettering would land on other lettering or on the drawing, and it names every problem.

Commit the SVG or PNG next to the content that shows it. A build that only runs a static site generator will not render it.

`<skill-dir>` below is the directory this skill is installed in, for example `~/.claude/skills/isofloor`, `~/.omp/agent/skills/isofloor` or `.agents/skills/isofloor`, and `skills/isofloor` in the https://github.com/jamescarr/isofloor repo.

Before writing a model, read the example closest to your subject.

| Example | Subject | Read it for |
| --- | --- | --- |
| `examples/software-factory.json` | Six stations of an agent-driven delivery loop, with seven days of numbers | The same four block kinds in the same cells at every station; levels as counts; a missing gate with a note; two rework loops; an arc that fans out; a `$comment` on each block saying what it counts |
| `examples/event-driven.json` | An order flow from outbox to read model (made up) | Three-letter keys that differ by station; `muted` and `missing` blocks; a retry loop; an arc that runs forward, from the log into the read model |
| `examples/infra.json` | A request path from edge to data, with its autoscaling loop (made up) | Five stations with different block sets; an `ok` block in the back cell; an arc back into a middle station |

## Files

| Path | What |
| --- | --- |
| `examples/*.json` | The three models above. They render as they stand. |
| `scripts/render.mjs` | The command: model to SVG or PNG. |
| `scripts/validate.mjs` | Every rule a model must follow. Its header is the grammar below. |
| `scripts/sheet.mjs`, `layout.mjs`, `collide.mjs`, `geometry.mjs`, `svg.mjs`, `theme.mjs` | Checking, layout, the collision test, projection, SVG output, sizes and colours. No need to read them. |
| `scripts/chrome.mjs` | Chrome over the DevTools pipe, for the PNG. No need to read it. |

```bash
node <skill-dir>/scripts/render.mjs MODEL.json OUT.svg
node <skill-dir>/scripts/render.mjs MODEL.json OUT.png [--scale N]
```

It exits 0 on success, 1 on failure with the reason on stderr, and 2 on a bad command line. A failed run writes nothing. On success it prints `OUT.svg: 1091x780 sheet, 35,843 bytes`, or for a PNG `OUT.png: 2182x1560 from a 1091x780 sheet, N bytes`. The PNG is `--scale` times the sheet: 2 by default, 0.5 to 4. The `.svg` form needs no Chrome and is the same drawing, so use it to check that a model draws.

## Workflow

1. **Find the stations.** List the stages work passes through, in order: 2 to 8 of them. Each gets an `id` and a `label` of up to 9 characters, lettered in capitals on its plate: `PLAN`, `BROKER`, `INGRESS`.
2. **Pick the block kinds.** Choose up to four things each station has, and give each kind its own cell at every station (back, right, left, front), so a reader can follow one kind down the belt. A station that lacks a kind leaves the cell `null`. Keys are 1 to 3 characters; spell them out in the panel.
3. **Give the blocks meaning.** `level` (0 to 4) means one thing across the whole sheet: a count, capped at 4, or how hardened the part is. `ok` marks a check that passes, `muted` a part that is there but secondary or weak, and `missing` a gap. A missing block takes a `note` of up to 10 characters: `NO ALERT`.
4. **Add the transitions.** `under` is work sent back a short way, such as a retry or a fix and re-land, with a caption under the loop. `over` is feedback from late in the process into an early station, such as a retro or an alert driving a scaler. It has no caption, so explain it in a callout. `fanout` draws thin lines from the arc's end to the other blocks it reaches.
5. **Letter the belt and the corners.** `belt.in` is what arrives, `belt.notes` is what got stuck or how the flow runs, and `belt.out` is what leaves. The panel holds the numbers and the legend for the keys.
6. **Render the SVG, then the PNG, and look at it** (Verify below).

## The model

```text
title        SVG <title>; required, not drawn
desc         SVG <desc>; not drawn
stations     2 to 8, in belt order
  id           ^[a-z][a-z0-9-]*$, unique
  label        1 to 9 characters, lettered on the station's plate
  blocks       1 to 4 entries in the order back, right, left, front; null leaves a cell empty
    key          1 to 3 characters, no dot or space, unique in the station; lettered on the block
    level        0 to 4: the pips filled, and the height (10 + 10 a level; 40 with no level)
    state        solid (default), ok (green top under dashed headroom), muted (grey top),
                 missing (red dashed frame on a pink footprint)
    note         a few words over a missing block; only with state missing
belt
  in           lettered left of the belt's start
  notes        [{ text, tone }], stacked under `in`; tone is muted (default), ink, ok, warn, bad or meta
  out          lettered under the belt's end, in green
transitions
  route        "under": a loop hanging below the belt; from and to are station ids
               "over": a dashed arc above the stations; from and to are `station` or `station.key`
  tone         ink, ok, warn, bad or meta; bad by default under, meta over
  label        under only: a caption below the loop
  fanout       over only: [`station.key`], each joined to `to` by a thin dashed line
callouts     [{ title, lines, tone (meta by default), at }]
panel        { title, rows: [[left, right]], at }
             `at` is "top-right" (callouts by default) or "bottom-left" (the panel by default)
$comment     allowed on any object, ignored
```

A small model that draws as it stands:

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

## Rules for a sheet

* **Same kind, same cell.** When stations share block kinds, put each kind in the same cell everywhere. The eye reads a column of `G`s down the belt and sees the one that is missing.
* **One meaning per level and per tone.** Say in the panel what a pip counts. Red is for rework and gaps, purple for feedback, green for what passes and what leaves.
* **An arc is explained by a callout.** A loop carries its own caption. An arc does not.
* **Numbers go in the panel**, with the period they cover in its title. Mark made-up sheets as such: `ILLUSTRATIVE · …`.
* **Write `title` and `desc`.** They are the SVG's accessible name and description. `desc` says in a few sentences what the sheet shows.
* **Lettering:** ASCII, Latin-1, `– — ‘ ’ “ ” • … ← ↑ → ↓ − ≤ ≥`. Nothing else, emoji included: a wide glyph would break every width the layout computes.

## Verify

Run these after the last edit, not between edits.

1. Render the SVG. Exit 0, and the summary line gives the sheet's size. On exit 1, fix each named problem (Pitfalls below) and render again.
2. Render the PNG and look at it. Check that every plate and every block's key can be read, that each loop and arc ends in an arrowhead at its `to`, that the callout and the panel sit in the two empty corners, and that no lettering sits on other lettering or on the drawing.
3. Render the SVG again to a second file and compare: the bytes are identical.

## Embed

* One image line with alt text that says what is drawn: `![Isometric factory floor of five stations on a conveyor belt, EDGE to OBSERVE, with a red retry loop under the belt and a dashed purple arc from the alerts back to the autoscaler.](images/request-path.png)`
* Commit the model and the image together.

## Pitfalls

| Message | Cause | Fix |
| --- | --- | --- |
| `stations[0]: unknown key "lable"` | A misspelt key. Every key is checked, so nothing is silently ignored | Fix the spelling |
| `stations[0].label: must be 1 to 9 characters` | Plates stand on a fixed lattice | Abbreviate; put the full name in `desc` or the panel |
| `….key: must be 1 to 3 characters, with no dot or space` | Keys are lettered on a 46-unit face | Abbreviate; spell the key out in the panel |
| `belt.in: "🚀" is not in the sheet's typeface` | A character outside the list above | Reword, or use `→` |
| `….note: only a missing block takes a note` | A note on a block that is there | Put it in the panel or a callout |
| `….level: a missing block has no level` | `level` on a `missing` block | Drop the level |
| `transitions[0].label: an "over" transition takes no label; explain it in a callout` | A caption on an arc | Move it into a callout |
| `transitions: station "a" is the upper end of more than 2 "over" transitions` | Room for two arcs over a station, and two legs beside one | Merge arcs, or reach the other blocks with `fanout` |
| `transitions: more than 3 "under" transitions attach on one side of station "a"` | Room for three loop ends a side | Merge loops |
| `labels collide` / `note s.K overlaps station "t"` | A note longer than about 10 characters on a back or left block reaches the next station | Shorten the note, or move the missing block to the right or front cell |
| `no Chrome or Chromium found; set CHROME to its executable` | No browser for the PNG | Set `CHROME`, or write the `.svg` |
| The PNG's lettering is narrower or wider than its plates | The machine has neither DejaVu Sans Mono nor Menlo | Install DejaVu Sans Mono, or render the PNG on a machine that has one |
