/** One call a connector made in this chat. */
export type CallRow = {
  /** Humanised tool name: "search threads". */
  tool: string
  /** The main argument, short: a query, an id, a file name. */
  summary: string
  /** Milliseconds since the epoch; 0 when unknown. */
  at: number
  /** True for a CLI call made through Bash. */
  cli: boolean
}

/** One connector, with every call it made. */
export type ConnectorRow = {
  /** Logo key and press address: "gmail", "fireflies". */
  key: string
  name: string
  count: number
  /** Order of last use: higher is newer. */
  seq: number
  /** Used through a CLI in Bash. */
  cli: boolean
  /** Used through an MCP tool. */
  mcp: boolean
  /** Newest last; capped. */
  calls: CallRow[]
}

/** One skill, with how many times this chat used it. */
export type SkillRow = {
  name: string
  count: number
  seq: number
  /** Loaded at start through a memory file (CLAUDE.md import). */
  always: boolean
}

/** One file in the chat's context. */
export type FileRow = {
  /** Absolute path. */
  path: string
  /** True for a memory file the chat loaded at start (CLAUDE.md, AGENTS.md, MEMORY.md). */
  auto: boolean
  seq: number
}

/** One thing a plugin provided that this chat used. */
export type PluginItem = {
  kind: 'skill' | 'command' | 'tool' | 'helper'
  name: string
  /** The last call's main argument or task, short. */
  detail: string
  count: number
  seq: number
  /** Milliseconds since the epoch of the last use; 0 when unknown. */
  at: number
}

export type PluginRow = {
  name: string
  seq: number
  items: PluginItem[]
}

/** One slash command run in this chat. */
export type CommandUse = {
  name: string
  /** builtin, plugin, user, mcp, or '' when unknown. */
  source: string
  count: number
  seq: number
  at: number
}

export type Inventory = {
  connectors: ConnectorRow[]
  files: FileRow[]
  skills: SkillRow[]
  plugins: PluginRow[]
  commands: CommandUse[]
}

/** One tool call running right now. */
export type Running = {
  id: string
  /** The box it belongs to; '' for a plain tool such as a shell command. */
  section: '' | 'todo' | 'files' | 'connectors' | 'plugins' | 'skills' | 'commands'
  title: string
  detail: string
  /** Connector key, plugin name or skill name, to light up its own row. */
  key: string
  /** The tool's own name, for the pet's pose; absent in older saved state. */
  tool?: string
  /** True for a call made by a helper rather than the main chat. */
  helper?: boolean
}

export type Live = { working: boolean; running: Running[] }

/** One step of this chat's to-do list. */
export type PlanStep = {
  text: string
  status: 'pending' | 'in_progress' | 'completed'
  /** TodoWrite's present-tense form, shown while the step is in progress. */
  active?: string
  /** TaskCreate's id, so TaskUpdate finds the step. */
  id?: string
}

/** The to-do list: from the shared plan file, or from Claude's own plan tool calls. Newest wins. */
export type Plan = {
  title: string
  steps: PlanStep[]
  /** Milliseconds since the epoch of the last change; 0 for none. */
  updatedAt: number
}

declare module 'claude-code' {
  interface PluginState {
    'live-inventory': {
      inv: Inventory
      /** The to-do list shown at the top of the pane. */
      plan: Plan
      /** What Claude is doing right now. */
      live: Live
      /** Key of the connector whose call list is open; '' for none. */
      open: string
      /** True when switches.json turns the mod off. */
      off: boolean
      /** Sections the person closed with the header arrow: todo, files, connectors, plugins, skills, commands. */
      folded: string[]
      /** Counts title strips whose last lap has ended, so the pane is drawn again. */
      lapped: number
      /** The pixel pet's moments (turn ended, test ran, compacted, last activity); tick redraws when a timed pose ends. */
      pet: { doneAt: number; allDone: boolean; danced: string; testAt: number; testOk: boolean; compactAt: number; actAt: number; ctx: number; tick: number }
      /** First context file row shown in the 10-row window. */
      fileTop: number
      /** Subagents, teammates and nested sessions of this chat. */
      team: Team
      /** The folder's Graphify graph, cut down for the box. */
      graph: GraphView
      /** The graph being built by a button, or what stopped the last one. */
      graphRun: GraphBuild
      /** Which of the two buttons' graphs exist. */
      graphBuilt: { folder: boolean; session: boolean }
      /** Whether the Graphify box shows; /graphify-box turns it off and on. */
      graphBox: boolean
      /** Whether the folder has a graphify-out/graph.html to open. */
      graphHtml: boolean
      /** Why the last Open could not show graph.html in the side panel; '' when it did. */
      graphNote: string
      /** The folder this chat chose with `/graphify-box path`; empty for the chat's own folder. */
      graphDir: string
      /** Pixels added to the graph's own height with Taller, or taken with Shorter. */
      graphTall: number
      /** Which hooks ran in this chat, from its transcript. */
      hooks: Hooks
      /** The chat's name in the sidebar; '' until it has one. */
      title: string
    }
  }
}

/** Which button built, or is building, a graph. */
export type BuildKind = 'folder' | 'session'

/** One build: `kind` is empty when none runs, `ran` once its command's prompt went in, `ended` once that turn did. */
export type GraphBuild = {
  kind: BuildKind | ''
  ran: boolean
  ended: boolean
  error: string
  failed: BuildKind | ''
  /** The command came back; with `ran` still false, its prompt was never submitted. */
  resolved?: boolean
  /** Timer looks in a row that found the chat idle and no graph. */
  idle?: number
}

/** Hook firings by event, and how far into the transcript they are read. */
export type Hooks = {
  sid: string
  offset: number
  rows: Array<{ event: string; name: string; count: number; at: number }>
  /** Tool calls already counted. */
  recent: string[]
}

/** One subagent or teammate this chat knows of. */
export type AgentRow = {
  id: string
  /** The agent that started it; '' for this chat. */
  parentId: string
  name: string
  type: string
  status: 'working' | 'done' | 'failed'
  /** The model that answered its last request, as an id; absent before the first. */
  model?: string
  /** The effort that request carried; absent when none was sent. */
  effort?: string
  /** Which of Helper Desk's crab colours it wears. */
  hue: number
}
/** A nested session this chat started or proposed. */
export type SessionRow = { title: string; id: string; state: 'started' | 'proposed' }
export type Team = { agents: AgentRow[]; sessions: SessionRow[]; spawned: number }

/** The folder's Graphify graph, cut down to what the box draws. mtime 0 means none was found. */
export type GraphView = {
  nodes: number
  links: number
  top: Array<{ label: string; group: number; community: string; degree: number; x: number; y: number }>
  edges: Array<[number, number]>
  mtime: number
  /** Which version of the drawing worked the positions out. */
  layout?: number
  /** The file is there but too large to draw. */
  tooBig?: boolean
  /** Nodes and links left out to keep the picture within its limits. */
  cut?: { nodes: number; links: number }
}
