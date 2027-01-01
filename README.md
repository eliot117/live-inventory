# Live Inventory

![Live Inventory: the whole pane with every box, next to the name and tagline](docs/media/social-preview.png)

**A side pane for Claude Code that lists everything the current chat has used (files, agents, connectors, plugins, skills, commands, hooks), with a pixel pet that acts out what Claude is doing right now.**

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

An example of the Graphify box, from a project that has a `graphify-out/graph.json` (recorded before 0.31.0; the lights on the links now stand still):

<img src="docs/media/graphify.gif" width="600" alt="Example of the Graphify box: the project's knowledge graph">

### The live card

The card shows what Claude is doing. Each counter lights up when its box is in use.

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
- **Agents**: the subagents and nested sessions this chat started, as a tree of who started whom. Each agent shows the model and effort it runs at, once its first request is answered.
- **Connectors**: MCP servers used, with their logos.
- **Plugins**: plugins used, and what each one was used for.
- **Skills** and **Commands**: the skills and slash commands that ran.
- **Hooks**: the hook events that fired in this chat, each with how many times, read from the chat's transcript. A hook that leaves no record there (it prints nothing), or that fires inside a subagent, is not counted.
- **Graphify**: a live preview of `graphify-out/graph.json` when the project has one (see Requirements). It draws every node and link (up to 5,000 nodes and 12,000 links), coloured by community, and among five or more communities the most linked one is in the middle. A community is named on the picture only when at most one sits in its middle and there is clear room; otherwise pointing at a node shows the community in its colour. The box grows with the graph, and the + and − buttons make the box and the graph in it bigger or smaller, and ↺ goes back to the default size. Point at a node for its name (in a large graph, the most connected nodes; past that, the community alone, for the largest ones), and it redraws when the file changes. In a terminal it lists the top nodes instead. Files over 24 MB are not drawn.

The **Folder** and **Session** buttons on the Graphify box ask your hooks for a graph: of the chat's folder, or of this chat, its parent and earlier chats, and their nested sessions. Nothing is sent to the chat. They run `hooks/graphify-request.py` in your Claude folder, which builds in the background on Haiku (or Kimi for extraction, with `MOONSHOT_API_KEY` set) and writes a status file the box follows. That script is your own hook and is not part of this plugin; without it the buttons are not shown. The button reads **creating** until the build ends and the other button is hidden meanwhile; a press on **creating** cancels the build (the script's `cancel --folder` command). A failure is named in the box, and neither button is shown while a graph is on the box, apart from one whose build is still running or has failed. The title row's count names which of the two it is. To build the other one then, type `/graphify folder` or `/graphify session` and follow it with `/graphify-box path .` or `/graphify-box path session`.

The pane opens on its own in every chat. Type `/inventory` to open it yourself. Type `/graphify-box` to hide the Graphify box and its counter on the live card, and again to bring it back (it shows by default). To show a graph built in another folder, for this chat only, type `/graphify-box path <folder>` (the folder that holds `graphify-out/`); `/graphify-box path session` is short for the `graphify-session` folder, `/graphify-box path` shows the choice and `/graphify-box path clear` goes back. A folder with no graph of its own shows the one in `graphify-session/graphify-out`, if there is one and no other chat family built it. A session graph is shared by a chat's family: where your graphify skill lists the chat in `~/.claude/graphify-sessions.json`, or lists a chat it came from (its parent, or one further up), the box shows that graph first, whatever folder the chat runs in, and picks up each rebuild. The graphify skill that `graphify install` adds may not write that file. A short message at the top right says when a button's graph is built, when the box starts showing a different graph, and when a graph is too large to draw or had to be trimmed. While no graph is built, **Hide** on the Graphify box hides it. Once the project has a `graphify-out/graph.html`, **Open** on the Graphify box shows that interactive graph in a new tab of the Claude app's side panel, or in your default browser when the app keeps that tab behind another. When the graph does not come to the front, the box names the page. `/graphify-box open` does the same, and because a typed command leaves the focus in the chat, the app can bring the graph to the front. The side panel gives a local file no web access, so the tab shows a copy, `graphify-out/graph-panel.html`, with the page's drawing library built in. The library is downloaded once, checked against the fingerprint `graph.html` gives for it, and kept; a script with no fingerprint is downloaded each time. Only what the page's head loads is built in. Where there is no side panel, such as in a terminal, the box says so instead. In a terminal, Claude Code shows a pane that opens by itself only when the window is at least 144 columns wide, so in a narrower terminal use `/inventory`.

## Clawd, the pixel pet

The live card's pet changes animation with what is happening in the chat. Each row shows the whole card, so you can see the counters with it.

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
- Optional: **Helper Desk**, a mod by Ben AI, for its plan and agent cards. It is not on GitHub; it comes from Ben AI: [benai.co](https://www.benai.co) · [YouTube](https://www.youtube.com/channel/UC3KK7ENB_ierAXvrxVNnbZQ).
- Optional: **[Graphify](https://graphify.com)**, a separate open-source tool by Graphify Labs that turns a project into a knowledge graph. With it, the Graphify box shows the project's `graphify-out/graph.json`. Install the `graphifyy` package (two y's), then run `graphify install` and type `/graphify .` in a chat:
  ```sh
  uv tool install graphifyy   # or: pipx install graphifyy
  graphify install
  ```
  Links: [docs](https://docs.graphify.com) · [install guide](https://docs.graphify.com/open-source/installation) · [quickstart](https://docs.graphify.com/open-source/cli-quickstart) · [GitHub](https://github.com/Graphify-Labs/graphify) · [PyPI](https://pypi.org/project/graphifyy/)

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

The mod makes one kind of network call: the first time you press **Open**, it downloads the web scripts and styles that your `graph.html` loads (graphify's page loads vis-network from unpkg.com). Nothing is sent with the request. It reads:

- the chat's transcript under `~/.claude/projects/`, and the start of the transcripts of the chats it came from
- `~/.claude/plugins/installed_plugins.json`
- Helper Desk's plan file in `~/.claude/mods-state/`
- `graphify-out/graph.json` in the project folder, in its `graphify-session` folder, in the folder you chose, or in the family's session graph folder, and the `graph.html` beside it when you press **Open**
- `~/.claude/graphify-sessions.json`
- `~/.claude/mods/switches.json`

It writes only these:

- `~/.claude/mods/switches.json`, when its switch changes
- open-request files in `~/.claude/mods/`
- an error log at `~/.claude/mods-logs/live-inventory.log`
- what **Open** downloads, in `~/.claude/live-inventory/web/`
- `graph-panel.html` beside the `graph.html` you open

## Development

```sh
claude plugin test .
claude plugin validate .
```

- **Mod code**: `hooks/register.tsx`, which pulls in `art.ts`, `motion.ts` (everything that moves), `pet.ts`, `connectors.ts`, `agents.ts`, `graph.ts` and `platform.ts`.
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
