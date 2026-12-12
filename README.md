# isofloor

> **Inspired by [@cleverhoods](https://x.com/cleverhoods)** (GM on X), founder of [Reporails](https://reporails.com). [Their post](https://x.com/cleverhoods/status/2130415254069014904) on the five laws of a working software factory (record, gate, context, truth, process) came with a picture: a factory drawn as an isometric sheet, with stations on a diagonal conveyor, blocks lettered R, G, C and T for the laws, a red rework loop and a purple dashed arc for the process law. That picture is where this started. isofloor keeps the record and gate blocks, the red dashed "judgment only" frame and the purple dashed arc. Its agent and human blocks, the JSON model, the renderer and the examples are its own. It is a separate implementation written from the screenshot alone, with no code or assets from them.
>
> For a hand-drawn take on isometric process sheets, see [Tinycharts](https://april-zhu.com/tinycharts) by [April Zhu](https://april-zhu.com/), which puts a statechart behind each sheet. isofloor shares no code with it.

Processes and state machines drawn as isometric factory floors. Stations stand on slabs, each with up to four lettered blocks, and conveyor belts carry the work between them. A line sheet steps its stations down one belt, with loops that send work back under it and a dashed arc for feedback over it. A floor sheet stands its stations on a grid and routes a belt for every transition, forward, backward and round corners. You write one JSON model. A dependency-free Node script checks it and writes an SVG, or a PNG through headless Chrome. It writes nothing if the model is invalid, a belt has no free way or any lettering would collide, and it names each problem. It is packaged as the Agent Skill `isofloor`, so a coding agent can model a process, draw it and look at the result.

![Isometric factory floor of six stations on a dark conveyor belt, PLAN, DISPATCH, BUILD, REVIEW, LAND and MAIN, each holding record, gate, agent and human blocks. REVIEW's gate is a red dashed frame marked JUDG only. Two red loops hang under the belt, from LAND back to BUILD and from MAIN back to LAND, and a dashed purple arc runs from MAIN back to PLAN.](docs/software-factory.png)

That is [`examples/software-factory.json`](skills/isofloor/examples/software-factory.json): an agent-driven delivery loop with seven days of its own numbers, as a line.

![Isometric factory floor of seven stations on a three-by-three grid, joined by conveyor belts with direction marks. PLAN, DISPATCH and BUILD stand in the back row; REVIEW is in front of BUILD, with LAND and MAIN to its left; BLOCKED is in front of LAND. Two dashed belts leave REVIEW, to LAND and back to BUILD. Red belts run from LAND back to BUILD and from MAIN back to LAND, an amber belt from LAND to BLOCKED and a purple belt from MAIN back to PLAN.](docs/factory-floor.png)

And that is [`examples/factory-floor.json`](skills/isofloor/examples/factory-floor.json): the same loop as a floor, with the branches a line cannot show. A solid belt is decided by an exit status. The two dashed belts out of REVIEW are decided by a reviewer.

## Sheets

| Model | Kind | Subject |
| --- | --- | --- |
| [`software-factory.json`](skills/isofloor/examples/software-factory.json) | Line | Six stations from committed plan to green main. Record, gate, agent and human blocks in the same cells at every station, a review station with no deterministic gate, two rework loops and a weekly retro arc that fans out |
| [`event-driven.json`](skills/isofloor/examples/event-driven.json) | Line | An order flow from transactional outbox to read model: a retry loop through the dead-letter queue, a replay arc from the log into the read model, and a missing lag alert (made up) |
| [`infra.json`](skills/isofloor/examples/infra.json) | Line | A request path from edge to data: a retry loop at ingress, an arc from the alerts back to the autoscaler, and a missing read replica (made up) |
| [`factory-floor.json`](skills/isofloor/examples/factory-floor.json) | Floor | The delivery loop as a state machine: seven stations and thirteen belts, with counts on the belts, one belt in and two out |
| [`order-machine.json`](skills/isofloor/examples/order-machine.json) | Floor | An order and its payment: a three-way dashed fork where the card network answers, a belt that turns two corners, and a cancelled state reached from two stations (made up) |

![Isometric factory floor of four stations, PRODUCE, BROKER, CONSUME and PROJECT, with a red retry loop from CONSUME back to BROKER and a dashed purple arc from BROKER's log down into PROJECT's read model, beside a missing lag alert marked NO ALERT.](docs/event-driven.png)

Event-driven: a retry loop under the belt and a replay arc over it.

![Isometric factory floor of five stations, EDGE, INGRESS, COMPUTE, DATA and OBSERVE, with a red retry loop from COMPUTE back to INGRESS, a missing read replica marked NO REPLICA at DATA, and a dashed purple arc from OBSERVE's alerts back to COMPUTE's autoscaler.](docs/infra.png)

Infrastructure: the request path and the control loop that scales it.

![Isometric factory floor of eight stations on a three-by-three grid. CART, CHECKOUT and AUTH stand in the back row. Three dashed belts leave AUTH: a green one forward to PAID, an amber one round a corner to PENDING and a red one back to CHECKOUT. PENDING goes on to PAID or to CANCELLED, and PAID runs forward to PACK and left to SHIP, where a green token leaves.](docs/order-machine.png)

A state machine: three outcomes of a payment that nothing in the system decides.

## Install

### Any agent (npx skills)

```sh
# into the current project; prompts for which agents to install for
npx skills add jamescarr/isofloor

# globally, for one agent
npx skills add jamescarr/isofloor -g -a claude-code -y
```

`-a` also takes `codex`, `cursor`, `opencode`, `gemini-cli`, `github-copilot` and others, and installs into that agent's skills directory (`~/.claude/skills/`, `~/.agents/skills/`, `~/.cursor/skills/`, ...). `npx skills add jamescarr/isofloor --list` shows what would be installed.

### Claude Code plugin

```sh
claude plugin marketplace add jamescarr/isofloor
claude plugin install isofloor@jamescarr-isofloor
```

The skill is then `/isofloor:isofloor`.

### omp

```sh
git clone https://github.com/jamescarr/isofloor ~/src/isofloor
ln -s ~/src/isofloor/skills/isofloor ~/.omp/agent/skills/isofloor
```

For one project only, `npx skills add jamescarr/isofloor` puts it in `.agents/skills/`, which omp loads.

### Manual

Clone as above, then symlink or `cp -r` `skills/isofloor` into `~/.claude/skills/`, `~/.agents/skills/` (Codex and other `.agents` based agents), or a project's `.claude/skills/` or `.agents/skills/`.

## Requirements

- Node >= 22. Nothing to install: the scripts have no dependencies.
- Chrome, Chromium, Brave or Edge for a PNG. `CHROME` overrides the lookup. An SVG needs no browser.
- DejaVu Sans Mono or Menlo for the lettering. Every width on the sheet is measured for them; macOS has Menlo.
- No network access.

## Use

Ask your agent for a sheet ("draw our deploy pipeline as an isofloor sheet", "draw this state machine as an isofloor floor"). It follows [`SKILL.md`](skills/isofloor/SKILL.md): it picks a line or a floor, finds the stations and block kinds, writes the model, renders it and looks at the result.

By hand:

```sh
cp skills/isofloor/examples/infra.json my-sheet.json            # a line; order-machine.json is a floor
node skills/isofloor/scripts/render.mjs my-sheet.json my-sheet.svg   # no Chrome
node skills/isofloor/scripts/render.mjs my-sheet.json my-sheet.png   # twice the sheet's size; --scale 0.5 to 4
```

`render.mjs` prints `my-sheet.png: 2182x1560 from a 1091x780 sheet, N bytes`. If it refuses the model, it exits 1, writes nothing and prints each problem on stderr:

```text
render: my-sheet.json: the model is not valid
  stations[0].label: must be 1 to 9 characters
  stations[1].blocks[0].note: only a missing block takes a note
  transitions[0].to: no station "z"
```

A floor is a model whose stations each have `at: [col, row]`. Its transitions are all `"route": "belt"`, and the renderer finds each belt a way: straight across between neighbours, along the aisles and round corners otherwise, two belts to a side of a station and two side by side in an aisle. `"maybe": true` draws a belt in dashes, for a branch that nothing in the process decides. A belt with no `from` comes in from outside, and one with no `to` leaves.

The model's grammar, the rules for a sheet and the fixes for each refusal are in [`SKILL.md`](skills/isofloor/SKILL.md).

## Develop

```sh
node --test          # 14 tests, about 5 s; no Chrome needed
npm run examples     # redraws docs/*.svg and docs/*.png from the example models
```

The tests include two sweeps. On a line: every pair of stations, joined over and under from every block, on sheets of 2 to 8 stations. On a floor: every pair of stations on grids up to 4 by 3, joined by a belt one way, both ways, and with belts coming in and going out. CI also validates the skill with the Agent Skills reference validator:

```sh
uvx --from skills-ref==0.1.1 agentskills validate skills/isofloor
```

```
.claude-plugin/     plugin and marketplace manifests
docs/               the sheets above, outside the skill folder so `npx skills add` does not copy them into every agent
skills/isofloor/
  SKILL.md          the skill
  examples/         five models
  scripts/          render.mjs, the command; sheet.mjs, layout.mjs, floor.mjs, validate.mjs and the rest of the renderer
tests/
```

## License

MIT
