# Live Inventory

**A side pane for Claude Code that lists everything the current chat has used (files, agents, connectors, plugins, skills, commands), with a pixel pet that acts out what Claude is doing right now.**

[![MIT licence](https://img.shields.io/badge/licence-MIT-d77757)](LICENSE)
[![Claude Code mod](https://img.shields.io/badge/Claude%20Code-mod-d77757)](https://code.claude.com/docs/en/plugins/mods/overview)

```sh
claude plugin marketplace add eliot117/live-inventory
claude plugin install live-inventory@live-inventory
```

Then run `/reload-plugins` in Claude Code, or start a new chat.

![The Live Inventory pane scrolling through every box](docs/media/pane-tour.gif)

*Formerly Chat Inventory. Based on Chat Inventory by Ben AI, published here under MIT with his permission.*

## See it

The clip above is a short demo chat: Clawd yawns and eats popcorn while idle, then the chat reads two files, looks up docs through Context7, runs a skill and starts three helpers. The pet dances when the to-do list is finished. The first three boxes, then Agents to Commands:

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

The boxes, top to bottom:

- **Live card**: Claude's current activity, acted out by Clawd, a pixel pet.
- **To-do**: the chat's plan, from Claude Code's own to-do and task tools (or Helper Desk's plan, if you use it).
- **Context files**: files Claude read. Auto-loaded files such as CLAUDE.md are marked.
- **Agents**: the subagents and nested sessions this chat started, as a tree of who started whom.
- **Connectors**: MCP servers used, with their logos.
- **Plugins**: plugins used, and what each one was used for.
- **Skills** and **Commands**: the skills and slash commands that ran.
- **Graphify**: a summary of `graphify-out/graph.json` when the project has one (see [About Graphify](#about-graphify)).

The pane opens on its own in every chat. Type `/inventory` to open it yourself. In a terminal, Claude Code shows a pane that opens by itself only when the window is at least 144 columns wide, so in a narrower terminal use `/inventory`.

## About Graphify

[Graphify](https://graphify.com) is a separate open-source tool by Graphify Labs (Apache-2.0, not part of this mod). It turns a folder of code, docs, PDFs and images into a knowledge graph your AI assistant can query instead of searching file by file. Code is parsed locally with tree-sitter.

Live Inventory only reads its output: when the project has a `graphify-out/graph.json`, the Graphify box shows the graph and its node and link counts. Without Graphify the box simply stays empty.

**Install it** (the PyPI package is `graphifyy`, with two y's; the command is `graphify`):

```sh
uv tool install graphifyy   # or: pipx install graphifyy
graphify install            # registers the /graphify skill in Claude Code
```

Then type `/graphify .` in a Claude Code chat to build the graph for the current project.

- Website: [graphify.com](https://graphify.com)
- Docs: [docs.graphify.com](https://docs.graphify.com)
- Install guide: [docs.graphify.com/open-source/installation](https://docs.graphify.com/open-source/installation)
- Quickstart: [docs.graphify.com/open-source/cli-quickstart](https://docs.graphify.com/open-source/cli-quickstart)
- Source: [github.com/Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify)
- Package: [pypi.org/project/graphifyy](https://pypi.org/project/graphifyy/)

## Clawd, the pixel pet

The live card's pet changes animation with what is happening in the chat. Each row shows the whole card, so you can see the bar and counters with it.

| Showing | Animation | When it plays |
|---|---|---|
| <img src="docs/pet-card/idle.gif" width="110" alt="Live card: idle animation"> | Idle | Nothing is running |
| <img src="docs/pet-card/yawn.gif" width="110" alt="Live card: yawning animation"> | Yawning | Now and then while idle |
| <img src="docs/pet-card/popcorn.gif" width="110" alt="Live card: eating popcorn animation"> | Eating popcorn | Now and then while idle |
| <img src="docs/pet-card/typing.gif" width="110" alt="Live card: typing animation"> | Typing | Editing files, running commands or starting an agent |
| <img src="docs/pet-card/walking.gif" width="110" alt="Live card: walking animation"> | Walking | Any other tool: reading, searching, planning and so on |
| <img src="docs/pet-card/asking.gif" width="110" alt="Live card: asking animation"> | Asking | A question or a plan is waiting for you |
| <img src="docs/pet-card/hopping.gif" width="110" alt="Live card: hopping animation"> | Hopping | A test or check passed |
| <img src="docs/pet-card/fail.gif" width="110" alt="Live card: fail animation"> | Fail | A test or check failed |
| <img src="docs/pet-card/finished.gif" width="110" alt="Live card: finished animation"> | Finished | The turn ended |
| <img src="docs/pet-card/dancing.gif" width="110" alt="Live card: dancing animation"> | Dancing | The turn ended with the to-do list just finished (once per list) |
| <img src="docs/pet-card/juggling.gif" width="110" alt="Live card: juggling animation"> | Juggling | Three or more agents are running |
| <img src="docs/pet-card/working.gif" width="110" alt="Live card: working animation"> | Working | Three or more agents are running, and another is starting |
| <img src="docs/pet-card/scrunching.gif" width="110" alt="Live card: scrunching animation"> | Scrunching | The chat is being compacted |
| <img src="docs/pet-card/panting.gif" width="110" alt="Live card: panting animation"> | Panting | Idle, with context 80% full or more |
| <img src="docs/pet-card/panting-walk.gif" width="110" alt="Live card: panting walk animation"> | Panting walk | Walking, with context 80% full or more |
| <img src="docs/pet-card/sleeping.gif" width="110" alt="Live card: sleeping animation"> | Sleeping | No activity for a minute |

Pet art comes from [glowup](https://github.com/NovusEdge/glowup) by Aliasgar Khimani, MIT licence (see `docs/pet/LICENSE-glowup.txt`).

## Requirements

- A Claude Code version with [mods](https://code.claude.com/docs/en/plugins/mods/overview): the terminal, the desktop app or VS Code.
- Optional: Helper Desk, for its plan and agent cards, and the `mods` switchboard, which turns Live Inventory on or off through `~/.claude/mods/switches.json`.

## Install

```sh
claude plugin marketplace add eliot117/live-inventory
claude plugin install live-inventory@live-inventory
```

Then run `/reload-plugins` in Claude Code.

- **To update it:** `claude plugin marketplace update live-inventory`, then `/reload-plugins`.
- **To turn it off:** `claude plugin disable live-inventory@live-inventory`.
- **To remove it:** `claude plugin uninstall live-inventory@live-inventory`.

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
- **Icon and social preview**: `assets/build-social.py` draws `.claude-plugin/icon.png` and `docs/media/social-preview.png` from the pet frames.

Each code change gets a version bump in `.claude-plugin/plugin.json` and an entry in `CHANGELOG.md`. Issues and pull requests are welcome.

## Credits

- Based on Chat Inventory by Ben AI ([benai.co](https://www.benai.co)), published here under MIT with his permission. Redesign, rename and later changes: Eliot ([eliot117](https://github.com/eliot117)).
- Clawd pixel pet: from [glowup](https://github.com/NovusEdge/glowup) by Aliasgar Khimani, MIT licence. Only the pet is used.
- Connector logos belong to their owners. They are shown only to identify each service.

## Licence

[MIT](LICENSE). Based on Chat Inventory by Ben AI, published here under MIT with his permission. The Clawd pet art keeps its own MIT notice in `docs/pet/LICENSE-glowup.txt`.
