# Changelog

This file follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [SemVer](https://semver.org/).

## [0.31.1] - 2027-01-01
### Changed
- Movement is drawn ten times a second instead of five, the most the app takes, and the agent line's dashes travel twice as fast.
- The to-do spinner takes 1.2 s a turn instead of half a second, so it still reads as turning.

### Fixed
- The time each draw takes no longer comes on top of the wait, which kept the rate well under ten a second.

## [0.31.0] - 2027-01-01
### Changed
- The pet, rings, box lights, the agents' lines and the to-do spinner move by the mod's own timer: the app plays no animation inside a mod's picture, so each one is now a still picture drawn again up to five times a second. The timer waits for the pet's next frame when nothing else moves, and stops when the pane is closed.
- The lights on the graph's links stand still, so the names on hover keep working.
- The dashes on a working agent's line travel slower, so their direction can be seen at five pictures a second.
- A draw with a large graph takes about as long as one without: the graph is no longer read back for every redraw.

### Fixed
- A control character in the name of a step, plan, agent, connector, chat or graph node no longer blanks the pane.
- A step or plan name of more than 12 lines is cut short. A very long one used to blank the pane.

## [0.30.13] - 2027-01-01
### Fixed
- The pet, rings, box lights, to-do spinner and graph lights stood still: the app pauses every animation in a mod's frame while it rests, and a drawing redrawn then showed one new picture and stopped. The drawings now say to keep running.

## [0.30.12] - 2027-01-01
### Fixed
- Rings, box lights, the to-do spinner, the pet and the graph's lights could stand still from the moment they appeared. The app draws them in sandboxed frames, where SVG's own animation does not always start. They now move by CSS.

## [0.30.11] - 2027-01-01
### Added
- A ↺ button between + and − puts the Graphify box back to its default size. It shows only when the size was changed.

### Changed
- The light round a small box takes 2.8 s a lap instead of 1.55 s.

### Removed
- The line in the Graphify box that said where the shown graph is. The title row still says Folder or Session.

## [0.30.10] - 2026-12-31
### Fixed
- `/graphify-box open` says where the graph opened: the side panel or the default browser. It always said the side panel.
- When a build is cancelled before the hooks answer and they then cannot stop it, a second message says so. Before, only "Cancelled" showed while the build went on.
- A build whose answer arrives at the very moment it is cancelled is stopped too.

## [0.30.9] - 2026-12-30
### Fixed
- When neither the side panel nor the default browser brings the graph to the front, the Graphify box says so and names the page. Since 0.30.7, Open could seem to do nothing.

## [0.30.8] - 2026-12-26
### Added
- When a build ends with files left out, the Graphify box says so in a dim line or two, from the `note` in the build's status file.

### Changed
- The line during a build now reads "Your session Graphify graph is being created…" (or "folder").

### Fixed
- Less disk work while a chat sits there, with nothing changed on screen. A chat with no transcript yet no longer searches every project folder every 3 seconds, a draw and a timer tick each look up the family graph once, settings are read only when there are new hook lines, and the pet's frames are built once per pose. Loading no longer reads the whole transcript for call times, which the pane stopped showing in 0.14.0.

## [0.30.7] - 2026-12-25
### Fixed
- When the app keeps the graph tab behind (you just clicked in a panel), Open now opens the page in your default browser. The "click the Browser tab" notice is gone, and Live Inventory stays open.

### Changed
- While a graph is being created, only its own button shows, and the box no longer says there is no graph yet.
- The line under it now reads "Your folder graph is being created…" (or "session"), in yellow.
- A press on "creating" cancels the build. This needs the `cancel` command of the hooks' `graphify-request.py`.

## [0.30.6] - 2026-12-25
### Added
- `/graphify-box open` shows the graph. A typed command leaves the focus in the chat, so the app can bring the graph to the front.

### Fixed
- Open no longer says nothing when the app keeps the graph behind the Live Inventory panel. It closes that panel so the graph can come forward (`/inventory` brings it back); where other panels hold the same tab, the panel stays and a note says to click the Browser tab.

### Changed
- Open says it is opening as soon as it is pressed.

## [0.30.5] - 2026-12-25
### Changed
- Highlighting in the Graphify preview is grey instead of blue.

## [0.30.4] - 2026-12-25
### Changed
- Pointing at a node widens its links, shows it and its neighbours in full colour, and fades the rest of the graph.

## [0.30.3] - 2026-12-25
### Changed
- Node colours in the Graphify preview have a little less contrast.

## [0.30.2] - 2026-12-25
### Changed
- The Graphify title line sits a little further left, with more space before its button.

## [0.30.1] - 2026-12-25
### Changed
- The Graphify title line names the graph first: Folder · 121 nodes · 201 links.
- The travelling lights run only on links between groups; links inside a group are still lines.
- Open switches to the graph's tab when one is already there, and reuses the built copy while graph.html is unchanged, so it is faster.

## [0.30.0] - 2026-12-25
### Changed
- The Folder and Session buttons no longer run `/graphify` in the chat. They ask the `graphify-request.py` hook to build the graph in the background on Haiku, and the box follows its status file. Without that hook the buttons are not shown.

## [0.29.3] - 2026-12-24
### Changed
- Taller and Shorter on the Graphify box are now + and −. They size the whole graph: the box height, the spread, the width (as far as the pane allows) and the dots.

## [0.29.2] - 2026-12-24
### Changed
- In the Graphify box, the build buttons and the word beside the node count are capitalised: Folder and Session.
- With no graph yet, the box says to run `/graphify` and no longer lists the paths it looked for.

## [0.29.1] - 2026-12-24
### Changed
- The node name that shows on hover in the Graphify box sits a little higher above its dot.

## [0.29.0] - 2026-12-24
### Changed
- **Open** on the Graphify box shows the graph in a new tab of the app's side panel again, and never opens your browser.
- Where the side panel cannot show it, the box says why.

### Added
- `graphify-out/graph-panel.html`, a copy of `graph.html` with its drawing library built in, so it draws with no web access. The library is downloaded once, checked against the fingerprint in `graph.html` where it gives one, and kept in `~/.claude/live-inventory/web/`.

## [0.28.1] - 2026-12-24
### Changed
- The count on the Graphify box ends with **folder** or **session**, naming the graph shown.
- The count stands 2px further right, a little nearer the button beside it.
- While a graph is showing, neither build button is shown. A build still running, or one that failed, keeps its button.

### Fixed
- The graph preview is centred between the box's borders at every pane width. It sat further right the wider the pane.

## [0.28.0] - 2026-12-24
### Added
- A session graph shows in every chat of its family: the box reads `~/.claude/graphify-sessions.json`, by this chat's id or the ids of the chats it came from. The box says **Session graph (shared)**, the **session** button is not shown, and `/graphify-box path session` means that folder.
- Messages at the top right when a button's graph is built (with its node and link counts), when the box starts showing a different graph, and when a graph is too large to draw or had to be trimmed.

### Changed
- The light round a box in use takes 1.55 s a lap instead of 0.7 s. Icon rings keep their speed.
- The lights along the graph's links are about a quarter slower.

### Fixed
- **creating** no longer stays when a button's command is answered or dropped before it reaches the chat, and the box says why.
- A build is reported as failed only after two quiet checks in a row, with no agent running, waiting or about to start.
- A graph that appears after a failed build is shown.
- A `graphify-session` graph built by another chat family no longer hides the **session** button.
- A broken `graphify-sessions.json` is logged once, not every 3 seconds.

## [0.27.0] - 2026-12-24
### Added
- **folder** and **session** buttons on the Graphify box run `/graphify folder` and `/graphify session` in the chat. The button reads **creating** until it ends; a button whose graph is already built is not shown.

### Changed
- **Open** shows `graph.html` in your browser again: the app's Browser pane gives a local file no web access, so the graph could not draw there.
- **Taller** and **Shorter** sit at the bottom right of the box, up to a greatest height.
- Lights on the graph's links move much faster, and with five or more communities the groups are drawn closer together.
- A graph you picked with `/graphify-box path` no longer has a "Chosen graph" line.

### Fixed
- The graph preview no longer blinks off and on each time the pane redraws.
- The graph sits in the middle of the Graphify box in the app, and the node and link count stands a little further right.

## [0.26.2] - 2026-12-24
### Added
- The Graphify box says which graph it shows, or where it looked and found none.

### Fixed
- A graph big enough to fill the picture no longer leaves the whole pane empty: the drawing keeps room for the moving lights, and a graph whose links alone overflow draws fewer of them.

## [0.26.1] - 2026-12-24
### Changed
- **Open** on the Graphify box shows `graph.html` in a tab of the app's Browser pane when the graph is in the chat's own folder. Elsewhere, and in a terminal, it opens in your browser as before.
- The lit boxes, spinners and link lights move about three times faster.
- The Graphify count stands clear of the lit box's right edge.

### Fixed
- A chat that kept a graph from an earlier version no longer draws an empty pane after `/reload-plugins`. If the pane ever fails to draw, it says why.

## [0.26.0] - 2026-12-24
### Added
- A folder with no graph of its own shows the one `/graphify session` built in `graphify-session/`.
- `/graphify-box path session` picks that graph.

## [0.25.1] - 2026-12-24
### Changed
- Community titles in the graph preview are a little bigger.

## [0.25.0] - 2026-12-24
### Changed
- Community titles are off the graph preview unless at most one community is in the middle and a title has clear room, covering no node or link.
- Pointing at a node shows its community on a second line, in its colour.

## [0.24.0] - 2026-12-24
### Added
- Taller and Shorter under the graph preview. The height is kept for every chat.

### Changed
- The graph preview draws every node and link (up to 5,000 and 12,000), not the 150 most connected.
- The box grows with the size of the graph, and dots spread across it.
- In a large graph the lights along the links are thinned or left off, and hover names cover the most connected nodes, to fit what one picture can hold.

## [0.23.5] - 2026-12-24
### Changed
- In a graph with five or more communities, the one with the most links to the others is drawn in the middle, with the rest round it.

### Fixed
- The graph preview sits in the exact middle of its box, and the node and link count stands a little further right.

## [0.23.4] - 2026-12-24
### Changed
- Links in the graph preview are a little thicker and stronger, and the community titles keep further apart, on the outer side of their community where there is room.
- Soft lights travel along the preview's links, from source to target.
- Clusters are tighter and further apart, so a title sits clear of the groups it does not name.

## [0.23.3] - 2026-12-24
### Changed
- The graph preview has a title for each coloured community, in its colour, placed off the nodes and across as few links as possible. These replace the node names.

### Removed
- The line under the graph saying how many nodes are drawn.

## [0.23.2] - 2026-12-24
### Changed
- A large graph's preview draws up to 150 nodes from its 10 most linked communities, each in its own colour, instead of the best connected nodes of dozens.
- Names never sit on a dot; one set apart from its node has a thin line to it.
- The preview is back to its earlier height, and the clusters spread across its width.

## [0.23.1] - 2026-12-24
### Fixed
- The graph preview draws each community as its own cluster, fills and sits in the middle of the box, and keeps dots and names from covering each other. Unlinked nodes no longer float off and squash the rest.
- A preview saved by an older version is redrawn, even when `graph.json` has not changed.

## [0.23.0] - 2026-12-24
### Changed
- The Graphify box draws a live preview of the graph: the 150 most connected nodes, coloured by community as in graphify's own page, with a node's name and link count on pointing at it. It redraws when `graph.json` changes, including a rebuild from outside the chat.
- Graph files up to 24 MB are drawn (was 4 MB).

## [0.22.2] - 2026-12-24
### Removed
- The "Graph from …" line in the Graphify box. `/graphify-box path` still tells you which graph the chat shows.

## [0.22.1] - 2026-12-24
### Changed
- The nodes and links count on the Graphify box sits a little further right, and the graph is centred in the box.

## [0.22.0] - 2026-12-24
### Added
- `/graphify-box path <folder>` chooses the graph one chat shows, so chats in the same project can each have their own. `path` shows it and `path clear` goes back to the chat's own folder.

## [0.21.1] - 2026-12-24
### Changed
- **Open** and **Hide** on the Graphify box have the same frame as **Open** in the agents box.

## [0.21.0] - 2026-12-24
### Added
- While no graph is built, a **Hide** button on the Graphify box stands where **Open** does and hides the box, the same as `/graphify-box`.

## [0.20.1] - 2026-12-24
### Changed
- **Open** on the Graphify box is plain green text the size of the links count, with no icon or frame; it fills light grey under the pointer.

## [0.20.0] - 2026-12-24
### Added
- An **Open ↗** button on the Graphify box opens the project's `graphify-out/graph.html` in your browser.

### Removed
- The Hide button. `/mods` still hides and shows the pane.

## [0.19.0] - 2026-12-24
### Changed
- The Graphify counter on the live card spans both columns and shows nodes and links.
- Hiding the Graphify box with `/graphify-box` hides its counter too.

## [0.18.1] - 2026-12-24
### Changed
- The pixel pet on the live card is taller, at the same width.

## [0.18.0] - 2026-12-24
### Changed
- The counters on the live card stand in two columns.
- The boxes under the card and to-do list are back to one column; 0.17.0 put them in two by mistake.

## [0.17.0] - 2026-12-24
### Changed
- Under the live card and to-do list, the boxes stand in two columns when the pane is at least 56 columns wide.
- The pixel pet is a little bigger.

### Removed
- The orange activity bar on the live card.

## [0.16.0] - 2026-12-14
### Changed
- The Hooks box lists each hook by name, with its event in grey. Names come from your settings, since the transcript hides most commands: a mod's hook shows as `mod hook`, a plugin's as `plugin hook`.

## [0.15.1] - 2026-12-14
### Changed
- A skill row carries the Skills box icon instead of a star.
- The Hooks box and its rows use the Claude app's Code icon instead of Lightning.
- A tool row carries the wrench the Claude app shows for a tool call.
- README images and the social preview match.

## [0.15.0] - 2026-12-14
### Added
- Hooks box under Commands, with the Claude app's Lightning icon: the hook events that fired in this chat and how many times. A hook that leaves no record in the transcript, or fires inside a subagent, is not counted.
### Changed
- With nine counters the live card shows them three across.

## [0.14.0] - 2026-12-14
### Changed
- Every box counts the same way: `1x`, `2x` (was `1 use`, `×1`, `1 call`).
### Removed
- The clock time beside plugin items, commands and connector calls.
- README images and the social preview match.

## [0.13.1] - 2026-12-14
### Changed
- Plugin author is `eliot117`. The Ben AI credit stays in the README.
- Social preview shows every box of the pane, the Graphify box included.

## [0.13.0] - 2026-12-14
### Changed
- Agents box: each agent shows the model and effort of its last request (`Opus 5.5 · high · working`) instead of its type. They are what was really sent, after any other mod changed them; an agent shows only its status until its first request is answered.
### Removed
- Context files: the "Files read" line and its number. The box title still counts every file, auto-loaded ones included.

## [0.12.1] - 2026-12-13
### Fixed
- Declared the `graphBox` state in the types contract, so `claude plugin validate` passes again.

## [0.12.0] - 2026-12-13
### Added
- `/graphify-box` turns the Graphify box off and on in every chat. It shows by default; off is saved as `"live-inventory:graphify-box": false` in `~/.claude/mods/switches.json`.
- README Requirements: Graphify and Helper Desk listed as optional, with official links and Graphify's install steps.
- MIT `LICENSE`; the Ben AI and glowup credits are in the README.
- `.claude-plugin/marketplace.json`: the repo is its own marketplace, so `claude plugin marketplace add eliot117/live-inventory` installs it.
- Plugin icon (`.claude-plugin/icon.png`) and a GitHub social preview (`docs/media/social-preview.png`), drawn from the pet frames by `assets/build-social.py`.
### Changed
- README opens with a one-line pitch, the install commands and the pane clip.
- README matches the code: boxes listed in pane order, To-do also reads Claude Code's own to-do and task tools, Agents includes nested sessions, and the Walking, Finished, Dancing, Panting and Panting walk rows say when each really plays. Notes the 144-column terminal width for a pane that opens by itself.
- README screenshots and short clips: the pane, the live card and the box headers (in `docs/media/`).
- README pet table: each animation with when it plays.
- Pane tour clip and the two pane stills re-recorded from a new demo chat (idle yawn and popcorn, all boxes in use, three helpers).
- Wider pane crops with even borders, and a Graphify box example clip.
- Pet table: yawning, eating popcorn and panting walk added (GIFs rendered from the pet's own frames).
- Pet table shows each animation inside the live card (`docs/pet-card/`), rendered from the mod's own art.

## [0.11.3] - 2026-12-09
### Changed
- The folder icon is 10% smaller.

## [0.11.2] - 2026-12-09
### Changed
- The Context files box icon is now a soft outlined folder (rounded corners, curved tab).

## [0.11.1] - 2026-12-09
### Changed
- The Agents box icon is now a filled pixel critter (eyes cut out), in the box header and on the live card.

## [0.11.0] - 2026-12-09
### Changed
- Renamed from Chat Inventory to Live Inventory (plugin id `live-inventory`), because another mod already uses the Chat Inventory name. The `/inventory` command is unchanged.
### Added
- Git repo, README and CHANGELOG.
- `homepage`, `repository` and `keywords` in plugin.json.

## [0.10.1] - 2026-12-09
### Fixed
- The standing pet is centred on the card. Only walking poses widen it.

## [0.10.0] - 2026-12-09
### Changed
- The live card shows Clawd, glowup's pixel pet, in place of the Claude logo. It acts out what Claude is doing.

## [0.9.1]
### Changed
- The Claude mark is smaller: 76 px, down from 92.

## [0.8.0] - 2026-12-08
### Added
- Agents and Graphify boxes, the Claude logo, and one-way animations.

## [0.7.0]
### Changed
- Plugins are red and Skills are pink. Renamed the pane to "Chat Inventory". Adjusted spacing and calmed the animation.

## [0.6.0]
### Changed
- Real connector logos. The live card sits to the left of a wider to-do box.

## [0.5.0]
### Changed
- Redesign: Claude colours, an icon per box, and a live animated card. Box order: to-do, context files, connectors, plugins (with what each was used for), skills, commands.
