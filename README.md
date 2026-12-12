# isofloor

> **Inspired by [@cleverhoods](https://x.com/cleverhoods)** (GM on X), founder of [Reporails](https://reporails.com). [Their post](https://x.com/cleverhoods/status/2130415254069014904) on the five laws of a working software factory (record, gate, context, truth, process) came with a picture: a factory drawn as an isometric sheet, with stations on a diagonal conveyor, blocks lettered R, G, C and T for the laws, a red rework loop and a purple dashed arc for the process law. That picture is where this started. isofloor keeps the record and gate blocks, the red dashed "judgment only" frame and the purple dashed arc. Its agent and human blocks, the JSON model, the renderer and the examples are its own. It is a separate implementation written from the screenshot alone, with no code or assets from them.
>
> For a hand-drawn take on isometric process sheets, see [Tinycharts](https://april-zhu.com/tinycharts) by [April Zhu](https://april-zhu.com/), which puts a statechart behind each sheet. isofloor shares no code with it.

Staged processes drawn as isometric factory floors. Stations step down a conveyor belt, each on its own slab with up to four lettered blocks. Loops that send work back hang under the belt, and a dashed arc carries feedback from the end of the line to its start. You write one JSON model. A dependency-free Node script checks it and writes an SVG, or a PNG through headless Chrome. It writes nothing if the model is invalid or any lettering would collide, and it names each problem. It is packaged as the Agent Skill `isofloor`, so a coding agent can model a process, draw it and look at the result.

![Isometric factory floor of six stations on a dark conveyor belt, PLAN, DISPATCH, BUILD, REVIEW, LAND and MAIN, each holding record, gate, agent and human blocks. REVIEW's gate is a red dashed frame marked JUDG only. Two red loops hang under the belt, from LAND back to BUILD and from MAIN back to LAND, and a dashed purple arc runs from MAIN back to PLAN.](docs/software-factory.png)

That is [`examples/software-factory.json`](skills/isofloor/examples/software-factory.json): an agent-driven delivery loop with seven days of its own numbers.

## Sheets

| Model | Subject |
| --- | --- |
| [`software-factory.json`](skills/isofloor/examples/software-factory.json) | Six stations from committed plan to green main. Record, gate, agent and human blocks in the same cells at every station, a review station with no deterministic gate, two rework loops and a weekly retro arc that fans out |
| [`event-driven.json`](skills/isofloor/examples/event-driven.json) | An order flow from transactional outbox to read model: a retry loop through the dead-letter queue, a replay arc from the log into the read model, and a missing lag alert (made up) |
| [`infra.json`](skills/isofloor/examples/infra.json) | A request path from edge to data: a retry loop at ingress, an arc from the alerts back to the autoscaler, and a missing read replica (made up) |

![Isometric factory floor of four stations, PRODUCE, BROKER, CONSUME and PROJECT, with a red retry loop from CONSUME back to BROKER and a dashed purple arc from BROKER's log down into PROJECT's read model, beside a missing lag alert marked NO ALERT.](docs/event-driven.png)

Event-driven: a retry loop under the belt and a replay arc over it.

![Isometric factory floor of five stations, EDGE, INGRESS, COMPUTE, DATA and OBSERVE, with a red retry loop from COMPUTE back to INGRESS, a missing read replica marked NO REPLICA at DATA, and a dashed purple arc from OBSERVE's alerts back to COMPUTE's autoscaler.](docs/infra.png)

Infrastructure: the request path and the control loop that scales it.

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

Ask your agent for a sheet ("draw our deploy pipeline as an isofloor sheet"). It follows [`SKILL.md`](skills/isofloor/SKILL.md): it finds the stations and block kinds, writes the model, renders it and looks at the result.

By hand:

```sh
cp skills/isofloor/examples/infra.json my-sheet.json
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

The model's grammar, the rules for a sheet and the fixes for each refusal are in [`SKILL.md`](skills/isofloor/SKILL.md).

## Develop

```sh
node --test          # 8 tests, about 3 s; no Chrome needed
npm run examples     # redraws docs/*.svg and docs/*.png from the example models
```

The tests include a sweep of 5,700 generated layouts: every pair of stations, joined over and under from every block, on sheets of 2 to 8 stations. CI also validates the skill with the Agent Skills reference validator:

```sh
uvx --from skills-ref==0.1.1 agentskills validate skills/isofloor
```

```
.claude-plugin/     plugin and marketplace manifests
docs/               the sheets above, outside the skill folder so `npx skills add` does not copy them into every agent
skills/isofloor/
  SKILL.md          the skill
  examples/         three models
  scripts/          render.mjs, the command; sheet.mjs, layout.mjs, validate.mjs and the rest of the renderer
tests/
```

## License

MIT
