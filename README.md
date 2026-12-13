# Live Inventory

*Formerly Chat Inventory.*

A Claude Code mod that adds a side pane listing what the current chat has used, plus a live card showing what Claude is doing right now.

## See it

![The Live Inventory pane scrolling through every box](docs/media/pane-tour.gif)

The pane in a short demo chat: Clawd yawns and eats popcorn while idle, then the chat reads two files, looks up docs through Context7, runs a skill and starts three helpers. The pet dances when the to-do list is finished. The first three boxes, then Agents to Commands:

<p>
  <img src="docs/media/pane-top.png" width="56%" alt="Live card, to-do list and context files">
  <img src="docs/media/pane-bottom.png" width="40%" alt="Agents, connectors, plugins, skills and commands">
</p>

An example of the Graphify box, from a project that has a `graphify-out/graph.json`:

<img src="docs/media/graphify.gif" width="600" alt="Example of the Graphify box: the project's knowledge graph with animated links">

### The live card

The card shows what Claude is doing. The bar sweeps while tools run, and each counter lights up when its box is in use.

| Asleep | Working | Juggling agents | Done |
|---|---|---|---|
| <img src="docs/media/card-sleep.gif" width="170" alt="Live card when the chat is quiet"> | <img src="docs/media/card-working.gif" width="170" alt="Live card while Claude works"> | <img src="docs/media/card-juggle.gif" width="170" alt="Live card while agents run"> | <img src="docs/media/card-done.gif" width="170" alt="Live card when a step is done"> |

### Box headers

<img src="docs/media/box-headers.gif" width="330" alt="Box headers, with a light lapping round the ones in use">

A light laps round a box's header while that box is in use.

## What it shows

- **Live card**: Claude's current activity, acted out by Clawd, a pixel pet.
- **To-do**: the chat's plan, as Helper Desk records it.
- **Context files**: files Claude read. Auto-loaded files such as CLAUDE.md are marked.
- **Connectors**: MCP servers used, with their logos.
- **Plugins**: plugins used, and what each one was used for.
- **Skills** and **Commands**: the skills and slash commands that ran.
- **Agents**: the subagents this chat started.
- **Graphify**: a summary of `graphify-out/graph.json` when the project has one.

The pane opens on its own in every chat. Type `/inventory` to open it yourself.

## Clawd, the pixel pet

The live card's pet changes animation with what is happening in the chat. Each row shows the whole card, so you can see the bar and counters with it.

| Showing | Animation | When it plays |
|---|---|---|
| <img src="docs/pet-card/idle.gif" width="110" alt="Live card: idle animation"> | Idle | Nothing is running |
| <img src="docs/pet-card/yawn.gif" width="110" alt="Live card: yawning animation"> | Yawning | Now and then while idle |
| <img src="docs/pet-card/popcorn.gif" width="110" alt="Live card: eating popcorn animation"> | Eating popcorn | Now and then while idle |
| <img src="docs/pet-card/typing.gif" width="110" alt="Live card: typing animation"> | Typing | Editing files, running commands or starting an agent |
| <img src="docs/pet-card/walking.gif" width="110" alt="Live card: walking animation"> | Walking | Reading, searching or planning |
| <img src="docs/pet-card/asking.gif" width="110" alt="Live card: asking animation"> | Asking | A question or a plan is waiting for you |
| <img src="docs/pet-card/hopping.gif" width="110" alt="Live card: hopping animation"> | Hopping | A test or check passed |
| <img src="docs/pet-card/fail.gif" width="110" alt="Live card: fail animation"> | Fail | A test or check failed |
| <img src="docs/pet-card/finished.gif" width="110" alt="Live card: finished animation"> | Finished | The turn ended, with to-do steps still left |
| <img src="docs/pet-card/dancing.gif" width="110" alt="Live card: dancing animation"> | Dancing | The turn ended, with every to-do step finished |
| <img src="docs/pet-card/juggling.gif" width="110" alt="Live card: juggling animation"> | Juggling | Three or more agents are running |
| <img src="docs/pet-card/working.gif" width="110" alt="Live card: working animation"> | Working | Three or more agents are running, and another is starting |
| <img src="docs/pet-card/scrunching.gif" width="110" alt="Live card: scrunching animation"> | Scrunching | The chat is being compacted |
| <img src="docs/pet-card/panting.gif" width="110" alt="Live card: panting animation"> | Panting | Context is 80% full or more |
| <img src="docs/pet-card/panting-walk.gif" width="110" alt="Live card: panting walk animation"> | Panting walk | Reading, searching or planning, with context 80% full or more |
| <img src="docs/pet-card/sleeping.gif" width="110" alt="Live card: sleeping animation"> | Sleeping | No activity for a minute |

Pet art comes from [glowup](https://github.com/NovusEdge/glowup) by Aliasgar Khimani, MIT licence (see `docs/pet/LICENSE-glowup.txt`).

## Requirements

- Claude Code with mod (function hook) support, desktop app or CLI.
- Optional: the `mods` switchboard. It turns Live Inventory on or off through `~/.claude/mods/switches.json`.

## Install

Live Inventory is part of the local `eliot-mods` marketplace:

```sh
claude plugin marketplace add <path-to>/eliot-mods
claude plugin install live-inventory@eliot-mods
```

Then run `/reload-plugins` in Claude Code.

**To remove it:** `claude plugin uninstall live-inventory@eliot-mods`.
**To turn it off without removing it:** switch it off in `/mods`.

## What it can reach

The mod makes no network calls. It reads:

- the chat's transcript under `~/.claude/projects/`
- `~/.claude/plugins/installed_plugins.json`
- Helper Desk's plan file in `~/.claude/mods-state/`
- `graphify-out/graph.json` in the project folder
- `~/.claude/mods/switches.json`

It writes only these:

- `~/.claude/mods/switches.json`, when its switch changes
- open-request files in `~/.claude/mods/`
- an error log at `~/.claude/mods-logs/live-inventory.log`

## Development

```sh
claude plugin test .
claude plugin validate .
```

- **Mod code**: `hooks/register.tsx`, which pulls in `art.ts`, `pet.ts`, `connectors.ts`, `agents.ts`, `graph.ts` and `platform.ts`.
- **Connector logos**: built from `assets/src/*.svg` by `assets/build-logos.py` and `assets/build-extra-logos.py`. Don't hand-edit `hooks/logos*.ts`.
- **Pet frames**: `hooks/pet-clawd.ts` is generated. Don't hand-edit it.

Each change gets a version bump in `.claude-plugin/plugin.json` and an entry in `CHANGELOG.md`.

## Credits

- Based on Chat Inventory by Ben AI (benai.co), published here under MIT with his permission. Redesign, rename and later changes: Eliot.
- Clawd pixel pet: from the glowup project, MIT licence. Only the pet is used.
- Connector logos belong to their owners. They are shown only to identify each service.

## Licence

[MIT](LICENSE). Based on Chat Inventory by Ben AI, published here under MIT with his permission.
