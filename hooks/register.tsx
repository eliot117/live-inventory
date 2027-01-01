import { atom, read, update } from 'claude-code'
import { claudeDirOf, findPaths, mkdirs, removeFile } from './platform'
import { freshCopy, openInSidePanel, panelCopy } from './panel'
import type { EngineInterface, Register, SessionMessage } from 'claude-code'

import type { BuildKind, GraphBuild, CallRow, CommandUse, ConnectorRow, FileRow, Inventory, Live, Plan, PlanStep, PluginItem, PluginRow, Running, SkillRow, Team } from '../types'
import type { GraphView } from '../types'
import { NO_HOOKS, withHookRuns, type Configured } from './hookruns'
import { MAX_AGENTS, NO_TEAM, closeMissing, sessionOf, statusOf as agentStatus, treeHeight, treeOf, treeSvg, withAgent, withModels, withSession, withStatus } from './agents'
import { GRAPH_H, graphHeight, LAYOUT, MAX_GRAPH_BYTES, MOST_LINKS, MOST_NODES, NO_GRAPH, READ_BYTES, graphSvg, readGraph } from './graph'
import { AMBER, CLAY, SECTION_COLOR, SECTION_GLYPH, KIND_COLOR, KIND_GLYPH, CARD_PARTS, CARD_W, connectorTile, fileColor, fileIcon, kindIcon, liveCard, gridH, monogram, altText, fewLines, progressBar, sectionIcon, stepIcon, titleSvg, TITLE_H, enlarged, MARK_H, stepText, stepHeight, planTitle, titleStrip, stripFits, arrowInset, wideFold, stripReach, COL_PX, STRIP_H, LAP_MS } from './art'
import type { Chip, SectionId } from './art'
import { NEEDS_YOU, isTestCommand, kindOf, petPose, petStep, poseExpires, type PetInput, type Pose } from './pet'
import { TICK_MS, moves, stillAt, ticker } from './motion'
import { CONNECTOR_NAMES, connectorName as nameOf, splitTool } from './connectors'
import { LOGOS as MAIN_LOGOS } from './logos'
import { EXTRA_LOGOS } from './logos-extra'

const LOGOS = { ...MAIN_LOGOS, ...EXTRA_LOGOS }
const PLUGIN = 'live-inventory'
const NAME = 'live-inventory'
const PANE = 'live-inventory'
const TITLE = 'Live Inventory'
const MAX_ROWS = 40
const MAX_CALLS = 60
// Context files show in a window this many rows tall; Up and Down move it.
const FILE_WINDOW = 10
const FILE_STEP = 5
const SECTIONS = ['todo', 'files', 'agents', 'connectors', 'plugins', 'skills', 'commands', 'hooks', 'graph'] as const
const OFF_LINE = 'Turned off. Open /mods to turn it on.'
const NO_PLAN = 'No to-do list yet. Claude makes one for jobs with 3 or more steps.'
// The plan tool helper-desk registers, and Claude's built-in list tools, all feed the To-do section.
const PLAN_TOOL = 'mcp__helper-desk__plan'
const PLAN_TOOLS = new Set([PLAN_TOOL, 'TodoWrite', 'TaskCreate', 'TaskUpdate'])

const ACCENT = CLAY
const INFO = SECTION_COLOR.files
const GOOD = SECTION_COLOR.connectors
const MAX_ITEMS = 30

const EMPTY: Inventory = { connectors: [], files: [], skills: [], plugins: [], commands: [] }
// Windows hands paths over with backslashes; every list and pattern here uses forward slashes.
const slashes = (p: string) => p.replace(/\\/g, '/')
// A chat saved by an older version has no plugins or commands list yet, and may hold backslashed paths.
const whole = (v: Partial<Inventory>): Inventory => {
  const all = { ...EMPTY, ...v }
  return { ...all, files: [...new Map(all.files.map(f => [slashes(f.path), { ...f, path: slashes(f.path) }])).values()] }
}
/** Room kept at the right of an agent line for its Open button. */
const OPEN_PX = 96
/** Non-breaking spaces each side of a fold arrow, to widen its button. */
const FOLD_PAD = '  '
const NO_FOLD: ReadonlySet<string> = new Set(['todo', 'graph'])
const IDLE: Live = { working: false, running: [] }
const liveAtom = atom({ plugin: 'live-inventory', key: 'live' } as const, IDLE)
const inv = atom({ plugin: 'live-inventory', key: 'inv' } as const, EMPTY)
const NO_STEPS: Plan = { title: '', steps: [], updatedAt: 0 }
const planAtom = atom({ plugin: 'live-inventory', key: 'plan' } as const, NO_STEPS)
const teamAtom = atom({ plugin: 'live-inventory', key: 'team' } as const, NO_TEAM)
// A chat keeps its values across a reload, so the graph carries a shape tag: one an earlier version
// stored is read as no graph, and read from the file again. Raise it when GraphView changes.
const graphAtom = atom({ plugin: 'live-inventory', key: 'graph' } as const, NO_GRAPH, { shape: 'graph-2' })
const titleAtom = atom({ plugin: 'live-inventory', key: 'title' } as const, '')
const openKey = atom({ plugin: 'live-inventory', key: 'open' } as const, '')
const offAtom = atom({ plugin: 'live-inventory', key: 'off' } as const, false)
// Whether the Graphify box shows. /graphify-box turns it off and on, for every chat.
const graphBoxAtom = atom({ plugin: 'live-inventory', key: 'graphBox' } as const, true)
const graphHtmlAtom = atom({ plugin: 'live-inventory', key: 'graphHtml' } as const, false)
const graphDirAtom = atom({ plugin: 'live-inventory', key: 'graphDir' } as const, '')
const graphNoteAtom = atom({ plugin: 'live-inventory', key: 'graphNote' } as const, '')
const NO_BUILD: GraphBuild = { kind: '', status: '', folder: '', startedAt: 0, error: '', failed: '', note: '' }
const buildAtom = atom({ plugin: 'live-inventory', key: 'graphRun' } as const, NO_BUILD)
// Which of the two graphs already exist: a button whose graph is built is not shown.
const builtAtom = atom({ plugin: 'live-inventory', key: 'graphBuilt' } as const, { folder: false, session: false, absent: false })
const BUILD_KINDS = ['folder', 'session'] as const
// + stops at this height.
const TALL_MOST = 1600
// How much taller or shorter than its own height the graph is drawn, for every chat. Its width and dots follow.
const graphTallAtom = atom({ plugin: 'live-inventory', key: 'graphTall' } as const, 0)
const TALL_STEP = 160
// Sections the person closed, and the first context file row shown. Kept per chat in $.state.
const hooksAtom = atom({ plugin: 'live-inventory', key: 'hooks' } as const, NO_HOOKS)
const foldedAtom = atom({ plugin: 'live-inventory', key: 'folded' } as const, [] as string[])
const lappedAtom = atom({ plugin: 'live-inventory', key: 'lapped' } as const, 0)
// The pixel pet's moments: when a turn ended, a test ran, the chat was compacted, and the last activity.
// `tick` only moves to redraw the card when a timed pose (hop, done, sleep...) runs out.
type PetState = { doneAt: number; allDone: boolean; danced: string; testAt: number; testOk: boolean; compactAt: number; actAt: number; ctx: number; tick: number }
const NO_PET: PetState = { doneAt: 0, allDone: false, danced: '', testAt: 0, testOk: true, compactAt: 0, actAt: 0, ctx: 0, tick: 0 }
const petAtom = atom({ plugin: 'live-inventory', key: 'pet' } as const, NO_PET)
const fileTopAtom = atom({ plugin: 'live-inventory', key: 'fileTop' } as const, 0)

// The app's own helper tools are not connectors the person added: they never open the pane.
const APP_TOOL = /^mcp__(ccd_[a-z_]+|helper-desk|terminal|visualize)__/

// Logo keys whose slug differs from the name.
const ALIAS: Record<string, string> = { googleworkspace: 'google', metaads: 'meta' }

// CLI tools in Bash that count as connectors. Matched as a command word.
const CLI_RE = /(?:^|[;&|(\n`]|\bdo\b|\bthen\b|\$\()\s*(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*(gws|firecrawl|youtube-pp-cli|browser-harness|agent-browser)\b([^;&|\n`)]*)/g
const GWS: Record<string, string> = {
  gmail: 'Gmail',
  calendar: 'Google Calendar',
  drive: 'Google Drive',
  sheets: 'Google Sheets',
  docs: 'Google Docs',
}
const CLI_NAME: Record<string, string> = {
  firecrawl: 'Firecrawl',
  'youtube-pp-cli': 'YouTube',
  'browser-harness': 'Browser',
  'agent-browser': 'Browser',
}

// Input keys worth showing, best first.
const ARG_KEYS = [
  'query', 'q', 'search', 'searchQuery', 'keyword', 'keywords', 'url', 'file_path', 'path', 'filename', 'fileName',
  'name', 'title', 'subject', 'transcriptId', 'threadId', 'messageId', 'documentId', 'spreadsheetId', 'fileId',
  'pageId', 'eventId', 'calendarId', 'id', 'email', 'channel', 'prompt', 'skill', 'command',
]
const NOT_ARGS = new Set(['tool', 'tool_use_id', 'agentId', 'hook_event_name', 'session_id', 'transcript_path', 'cwd', 'permission_mode', 'surface'])

// Module variables reset on a reload; the lists live in $.state.
let home = ''
let claudeDir = ''
/** The most files one chat remembers. */
const MAX_FILES = 300
let seq = 0
let off = false
// "live-inventory:hidden": true in switches.json closes the pane and stops it opening by itself.
let hidden = false
// "live-inventory:graphify-box": false in switches.json hides the Graphify box. Shown by default.
// Unknown until the first read, so that read always syncs the chat's saved state.
let graphBox: boolean | undefined
let opening = false
let switchTimer: unknown
const seen = new Set<string>()
let skillNames = new Set<string>()
// Installed plugin names, and every slash command with where it came from.
let pluginNames = new Set<string>()
let commandInfo = new Map<string, { source: string; plugin: string }>()

const slug = (name: string) => {
  const s = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  return ALIAS[s] ?? s
}

const clip = (s: string, n = 60) => {
  const flat = s.replace(/\s+/g, ' ').trim()
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat
}

const base = (p: string) => {
  const s = p.replace(/\\/g, '/')
  return /^([A-Za-z]:\/|[~/.])/.test(s) && s.includes('/') ? s.slice(s.replace(/\/+$/, '').lastIndexOf('/') + 1) : p
}

/** The friendly connector name for an MCP tool, or '' when the tool is not a connector's. */
function connectorName(tool: string): string {
  if (!tool.startsWith('mcp__')) return ''
  const { server, name } = splitTool(tool)
  if (!server || server.startsWith('ccd_')) return ''
  return nameOf(server, name)
}

/** "fireflies_get_transcripts" for Fireflies becomes "get transcripts". */
function humanTool(tool: string, name: string): string {
  const raw = tool.split('__').slice(2).join('__') || tool
  const words = raw.split(/[-_\s]+/).filter(Boolean).map(w => w.toLowerCase())
  const own = new Set([slug(name), ...name.toLowerCase().split(/\s+/)])
  while (words.length > 1 && (own.has(words[0]!) || /^s\d+$/.test(words[0]!))) words.shift()
  return words.join(' ')
}

/** The main argument of a call, short. */
function summaryOf(input: Record<string, unknown>): string {
  for (const k of ARG_KEYS) {
    const v = input[k]
    if (typeof v === 'string' && v.trim()) return clip(base(v))
    if (typeof v === 'number') return String(v)
  }
  for (const [k, v] of Object.entries(input)) {
    if (NOT_ARGS.has(k)) continue
    if (typeof v === 'string' && v.trim()) return clip(base(v))
  }
  for (const [k, v] of Object.entries(input)) {
    if (NOT_ARGS.has(k)) continue
    if (typeof v === 'number' || typeof v === 'boolean') return clip(`${k} ${v}`)
  }
  return ''
}

/** The main argument of a CLI line: a query or id in --params, else the rest of the line. */
function cliSummary(rest: string): string {
  const m = /\\?"(q|query|id|fileId|spreadsheetId|documentId|calendarId|url)\\?"\s*:\s*\\?"([^"\\]+)/.exec(rest)
  if (m) return clip(m[2]!)
  const url = /https?:\/\/\S+/.exec(rest)
  if (url) return clip(url[0])
  return clip(rest.replace(/<<-?\s*'?\w+'?/, '').replace(/^\s*(?:[a-z][a-zA-Z-]*\s*)+/, ''))
}

type CallHit = { kind: 'connector'; name: string; call: Omit<CallRow, 'at'> }
type PluginHit = { kind: 'plugin'; name: string; item: { kind: PluginItem['kind']; name: string; detail: string } }
type Hit =
  | CallHit
  | PluginHit
  | { kind: 'file' | 'skill'; name: string; always?: boolean }
  | { kind: 'command'; name: string; source: string }

/** Connector calls inside one Bash command line. */
function cliHits(command: string): CallHit[] {
  const out: CallHit[] = []
  const done = new Set<string>()
  for (const m of command.matchAll(CLI_RE)) {
    const cmd = m[1]!
    const rest = m[2] ?? ''
    let name = CLI_NAME[cmd] ?? ''
    let tool = ''
    if (cmd === 'gws') {
      const svc = /^\s*([a-z]+)/.exec(rest)?.[1] ?? ''
      name = GWS[svc] ?? 'Google Workspace'
      const words = rest
        .trim()
        .split(/\s+/)
        .filter(w => /^[a-z][a-zA-Z]*$/.test(w))
      tool = (GWS[svc] ? words.slice(1) : words).slice(0, 3).join(' ') || svc || 'run'
    } else if (cmd === 'firecrawl' || cmd === 'youtube-pp-cli') {
      tool = /^\s*([a-z][a-z-]*)/.exec(rest)?.[1]?.replace(/-/g, ' ') ?? 'run'
    } else {
      tool = 'run script'
    }
    const summary = cmd === 'browser-harness' || cmd === 'agent-browser' ? '' : cliSummary(rest)
    const id = `${name}|${tool}|${summary}`
    if (done.has(id)) continue
    done.add(id)
    out.push({ kind: 'connector', name, call: { tool, summary, cli: true } })
  }
  return out
}

const pluginHit = (plugin: string, kind: PluginItem['kind'], name: string, detail = ''): PluginHit => ({ kind: 'plugin', name: plugin, item: { kind, name, detail } })

/** The plugin that provided what this call used, when one did. */
function pluginOf(tool: string, input: Record<string, unknown>): PluginHit | null {
  if (tool === 'Skill' && typeof input.skill === 'string') {
    const full = input.skill.replace(/^\//, '')
    const cut = full.indexOf(':')
    if (cut > 0) return pluginHit(full.slice(0, cut), 'skill', full.slice(cut + 1))
    const owner = commandInfo.get(full)?.plugin
    return owner ? pluginHit(owner, 'skill', full) : null
  }
  if (tool === 'Agent' || tool === 'Task') {
    const type = String(input.subagent_type ?? '')
    const cut = type.indexOf(':')
    return cut > 0 ? pluginHit(type.slice(0, cut), 'helper', type.slice(cut + 1), clip(str(input.description))) : null
  }
  // A server a plugin ships is "plugin_<plugin>_<server>"; a tool a mod registers carries the mod's name.
  const shipped = /^mcp__plugin_([^_]+)_(.+?)__(.+)$/.exec(tool)
  if (shipped) return pluginHit(shipped[1]!, 'tool', `${shipped[2]!}: ${shipped[3]!.replace(/[-_]+/g, ' ')}`, summaryOf(input))
  const own = /^mcp__(.+?)__(.+)$/.exec(tool)
  if (own && pluginNames.has(own[1]!)) return pluginHit(own[1]!, 'tool', own[2]!.replace(/[-_]+/g, ' '), summaryOf(input))
  return null
}

/** What one tool call adds to the lists. */
function hitsOf(tool: string, input: Record<string, unknown>): Hit[] {
  const plugin = pluginOf(tool, input)
  return [...(plugin ? [plugin] : []), ...baseHits(tool, input)]
}

function baseHits(tool: string, input: Record<string, unknown>): Hit[] {
  // The plan tool is the To-do section, not a connector.
  if (tool === PLAN_TOOL) return []
  const connector = connectorName(tool)
  if (connector) return [{ kind: 'connector', name: connector, call: { tool: humanTool(tool, connector), summary: summaryOf(input), cli: false } }]
  if (tool === 'Bash' && typeof input.command === 'string') return cliHits(input.command)
  if (tool === 'Read' && typeof input.file_path === 'string') {
    const fp = slashes(input.file_path)
    // A skill file read on purpose is a skill, named for its folder.
    const skill = /\/([^/]+)\/SKILL\.md$/.exec(fp)
    if (skill) return [{ kind: 'skill', name: skill[1]! }]
    // Claude's own spill files (big tool results, temp copies) are not context the person gave it.
    if (/\/tool-results\/|^\/private\/tmp\/|^\/tmp\/|\/AppData\/Local\/Temp\/|\/\.claude\/projects\/[^/]+\/[0-9a-f-]{36}\//.test(fp)) return []
    return [{ kind: 'file', name: fp }]
  }
  if (tool === 'Skill' && typeof input.skill === 'string' && input.skill) return [{ kind: 'skill', name: input.skill.replace(/^\//, '') }]
  return []
}

const tilde = (p: string) => (home && p.startsWith(home) ? `~${p.slice(home.length)}` : p)
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

async function logError($: EngineInterface, where: string, err: unknown) {
  try {
    const path = `${claudeDirOf($)}/mods-logs/${PLUGIN}.log`
    let old = ''
    try {
      old = String(await $.fs.read(path))
    } catch {
      await mkdirs($, `${claudeDirOf($)}/mods-logs`)
    }
    const line = `${new Date(await $.clock.now()).toISOString()} ${where}: ${String(err instanceof Error ? err.message : err)}\n`
    await $.fs.write(path, old + line)
  } catch {
    // Nowhere left to report it.
  }
}

function bumpConnector(rows: ConnectorRow[], hit: CallHit, at: number, time: number): ConnectorRow[] {
  const key = slug(hit.name)
  const old = rows.find(r => r.key === key)
  const rest = rows.filter(r => r.key !== key)
  const calls = [...(old?.calls ?? []), { ...hit.call, at: time }].slice(-MAX_CALLS)
  return [
    ...rest,
    {
      key,
      name: hit.name,
      count: (old?.count ?? 0) + 1,
      seq: at,
      cli: (old?.cli ?? false) || hit.call.cli,
      mcp: (old?.mcp ?? false) || !hit.call.cli,
      calls,
    },
  ]
}

function bumpSkill(rows: SkillRow[], name: string, at: number, always: boolean): SkillRow[] {
  const old = rows.find(r => r.name === name)
  const rest = rows.filter(r => r.name !== name)
  if (always) return [...rest, { name, count: old?.count ?? 0, seq: old?.seq ?? at, always: true }]
  return [...rest, { name, count: (old?.count ?? 0) + 1, seq: at, always: old?.always ?? false }]
}

type Stamped = { hit: Hit; at: number; time: number }

function bumpPlugin(rows: PluginRow[], hit: PluginHit, at: number, time: number): PluginRow[] {
  const old = rows.find(r => r.name === hit.name)
  const was = old?.items.find(i => i.kind === hit.item.kind && i.name === hit.item.name)
  const others = (old?.items ?? []).filter(i => i !== was)
  const item: PluginItem = { ...hit.item, detail: hit.item.detail || was?.detail || '', count: (was?.count ?? 0) + 1, seq: at, at: time }
  return [...rows.filter(r => r.name !== hit.name), { name: hit.name, seq: at, items: [...others, item].slice(-MAX_ITEMS) }]
}

function bumpCommand(rows: CommandUse[], name: string, source: string, at: number, time: number): CommandUse[] {
  const old = rows.find(r => r.name === name)
  return [...rows.filter(r => r.name !== name), { name, source: source || old?.source || '', count: (old?.count ?? 0) + 1, seq: at, at: time }]
}

function apply(list: Inventory, hits: Stamped[]): Inventory {
  let { connectors, files, skills, plugins, commands } = whole(list)
  for (const { hit, at, time } of hits) {
    if (hit.kind === 'connector') connectors = bumpConnector(connectors, hit as CallHit, at, time)
    else if (hit.kind === 'plugin') plugins = bumpPlugin(plugins, hit, at, time)
    else if (hit.kind === 'command') commands = bumpCommand(commands, hit.name, hit.source, at, time)
    else if (hit.kind === 'skill') skills = bumpSkill(skills, hit.name, at, hit.always === true)
    else files = [...files.filter(f => f.path !== hit.name), { path: hit.name, auto: false, seq: at }]
  }
  return { connectors, files: files.slice(-MAX_FILES), skills, plugins, commands }
}

/**
 * The history re-read after a reload, laid over what the chat already had. A row keeps the larger
 * count, so reading the same history twice never doubles it, and rows older than a compaction stay.
 */
function merge(had: Inventory, read: Inventory): Inventory {
  const join = <T,>(a: T[], b: T[], key: (r: T) => string, pick: (x: T, y: T) => T): T[] => {
    const out = new Map(a.map(r => [key(r), r]))
    for (const r of b) {
      const old = out.get(key(r))
      out.set(key(r), old ? pick(old, r) : r)
    }
    return [...out.values()]
  }
  const bigger = <T extends { count: number }>(x: T, y: T) => (y.count > x.count ? y : x)
  return {
    connectors: join(had.connectors, read.connectors, r => r.key, bigger),
    files: join(had.files, read.files, r => r.path, x => x),
    skills: join(had.skills, read.skills, r => r.name, (x, y) => ({ ...bigger(x, y), always: x.always || y.always })),
    plugins: join(had.plugins, read.plugins, r => r.name, (x, y) => ({
      ...x,
      items: join(x.items, y.items, i => `${i.kind}:${i.name}`, bigger),
    })),
    commands: join(had.commands, read.commands, r => r.name, bigger),
  }
}

const lastSeq = (list: Inventory) =>
  Math.max(0, ...[list.connectors, list.files, list.skills, list.plugins, list.commands].flatMap(rows => rows.map(r => r.seq)))

/** What a running call is, worded as the app words it where it can be, and which box it lights up. */
function runningOf(id: string, tool: string, input: Record<string, unknown>, hits: Hit[]): Running {
  const of = (section: Running['section'], title: string, detail = '', key = ''): Running => ({ id, section, title, detail, key })
  if (PLAN_TOOLS.has(tool)) return of('todo', 'Updating the to-do list')
  const conn = hits.find((h): h is CallHit => h.kind === 'connector')
  if (conn) return of('connectors', `Using ${conn.name}`, `${conn.call.tool} ${conn.call.summary}`.trim(), slug(conn.name))
  if (tool === 'Skill') return of('skills', 'Loading a skill', str(input.skill), str(input.skill).replace(/^\//, ''))
  const plug = hits.find((h): h is PluginHit => h.kind === 'plugin')
  if (plug) return of('plugins', plug.item.kind === 'helper' ? `Helper from ${plug.name}` : `Using ${plug.name}`, `${plug.item.name} ${plug.item.detail}`.trim(), plug.name)
  const path = str(input.file_path)
  const file = path.slice(path.lastIndexOf('/') + 1).replace(/^.*\\/, '')
  // One line, the same one the app shows above the message box: "Writing am_patch2.py".
  if (tool === 'Read') return of('files', `Reading ${file}`)
  if (tool === 'Edit' || tool === 'Write') return of('', `${tool === 'Edit' ? 'Editing' : 'Writing'} ${file}`)
  if (tool === 'Bash' || tool === 'PowerShell') return of('', 'Running a command')
  if (tool === 'Grep' || tool === 'Glob') return of('', `Searching ${str(input.pattern)}`)
  if ((tool === 'Agent' || tool === 'Task') && str(input.description)) return of('', str(input.description))
  return of('', `Using ${tool.split('__').pop() ?? tool}`, summaryOf(input))
}

async function setLive($: EngineInterface, change: (cur: Live) => Live) {
  try {
    await update($, liveAtom, change)
  } catch (err) {
    await logError($, 'live', err)
  }
}

/** What the pet reacts to, from the live calls, the helpers at work and its own moments. */
function petInput(live: Live, team: Team, pet: PetState): PetInput {
  const main = live.running.filter(r => !r.helper)
  const now = main[main.length - 1] ?? live.running[live.running.length - 1]
  return {
    working: live.working || live.running.length > 0,
    ...(now?.tool ? { kind: kindOf(now.tool) } : {}),
    needsYou: live.running.some(r => !!r.tool && NEEDS_YOU.has(r.tool)),
    ...(pet.testAt ? { lastTest: { passed: pet.testOk, at: pet.testAt } } : {}),
    ...(pet.doneAt ? { doneAt: pet.doneAt, allDone: pet.allDone } : {}),
    ...(pet.actAt ? { actAt: pet.actAt } : {}),
    ...(pet.compactAt ? { compactAt: pet.compactAt } : {}),
    agents: team.agents.filter(a => a.status === 'working').length,
    ctx: pet.ctx,
  }
}

/** A main-chat turn ended: the done moment (a dance the first time the whole to-do list is finished), and the context share for panting. */
async function petTurnDone($: EngineInterface, ok: boolean) {
  const now = await $.clock.now()
  const plan = await read($, planAtom)
  const finished = plan.steps.length > 0 && plan.steps.every(s => s.status === 'completed')
  const sign = finished ? plan.steps.map(s => s.text).join('\n') : ''
  let ctx = 0
  try {
    const { context } = await $.session.usage()
    if (context.tokens && context.window) ctx = Math.round((context.tokens / context.window) * 100)
  } catch {
    // No count yet: the pet does not pant.
  }
  await setPet($, cur => ({
    ...cur,
    doneAt: ok ? now : 0,
    allDone: ok && finished && sign !== cur.danced,
    danced: finished ? sign : cur.danced,
    actAt: now,
    ctx,
  }))
}

/** Changes the pet's moments, then redraws the card once the pose they start runs out. */
async function setPet($: EngineInterface, change: (cur: PetState) => PetState) {
  try {
    await update($, petAtom, change)
    const [pet, live, team, now] = [await read($, petAtom), await read($, liveAtom), await read($, teamAtom), await $.clock.now()]
    const until = poseExpires(petInput(live, team, pet), now)
    if (until !== null) $.clock.after(until - now, () => void update($, petAtom, cur => ({ ...cur, tick: cur.tick + 1 })).catch(err => logError($, 'pet', err)))
  } catch (err) {
    await logError($, 'pet', err)
  }
}

// What the last full draw found out about the graph. Reading a large one back from the state takes longer than
// all the rest of a draw, so a draw that only moves something on uses it again, for as long as the 3-second poll would.
let looked: { at: number; about: string; graph: GraphView; kind: BuildKind | '' } | undefined
const LOOK_MS = 3000

/** Every change of the graph goes through here, so that no draw shows the one before. */
async function setGraph($: EngineInterface, view: GraphView) {
  await update($, graphAtom, () => view)
  looked = undefined
  $.ui.invalidate('ui.render')
}

async function setTeam($: EngineInterface, change: (cur: Team) => Team) {
  try {
    await update($, teamAtom, change)
  } catch (err) {
    await logError($, 'team', err)
  }
}

/** Takes in the engine's own list: agents the hooks missed, who started whom, and how each ended. */
async function readAgents($: EngineInterface) {
  try {
    const list = await $.agent.list()
    if (!Array.isArray(list)) return
    const listed = new Set(list.map(a => a.id))
    await setTeam($, cur =>
      withModels(list
        .slice(-MAX_AGENTS)
        .reduce((team, a) => withAgent(team, { id: a.id, parentId: a.parentId ?? '', name: a.description, type: a.type, status: agentStatus(a.status) }), closeMissing(cur, listed)), list),
    )
  } catch (err) {
    await logError($, 'agents', err)
  }
}

/** Notes the model and effort one agent runs at: only its own, so a slower read cannot undo another agent's newer one. */
async function readModel($: EngineInterface, id: string) {
  try {
    const list = await $.agent.list()
    if (Array.isArray(list)) await setTeam($, cur => withModels(cur, list.filter(a => a.id === id)))
  } catch (err) {
    await logError($, 'model', err)
  }
}

// How much of a transcript is read for the chats this one came from: that record is near its top.
const HEAD_BYTES = 256 * 1024
// How many chats up the line are followed.
const FAMILY_DEPTH = 8
// Each chat's parents once read, and where another chat's transcript is.
const parents = new Map<string, { size: number; ids: string[] }>()
const transcripts = new Map<string, string>()
// While this chat has no transcript anywhere, how long before every project folder is searched again.
const RESEARCH_MS = 30_000
let ownMissing: { sid: string; at: number } | undefined

/**
 * The chats one chat came from, as the "derived-from" records of its transcript list them.
 * `growing` is this chat's own, read again while it has no record and gets longer.
 */
async function parentIds($: EngineInterface, sid: string, path: string, growing = false): Promise<string[]> {
  const had = parents.get(sid)
  // A head read in full cannot change: a transcript only gets longer.
  if (had && (had.ids.length || !growing || had.size >= HEAD_BYTES)) return had.ids
  if (!path || !(await $.fs.exists(path))) return []
  const size = Math.min(HEAD_BYTES, (await $.fs.stat(path)).size)
  if (had && had.size === size) return had.ids
  const head = String(size >= HEAD_BYTES ? await $.fs.read(path, { offset: 0, length: HEAD_BYTES }) : await $.fs.read(path))
  let ids: string[] = []
  for (const line of head.split('\n')) {
    if (!line.startsWith('{"type":"derived-from"')) continue
    try {
      const sessions = (JSON.parse(line) as { sessions?: Array<{ id?: string }> }).sessions ?? []
      // An id names a file, so anything but a plain one is left out.
      ids.push(...sessions.map(s => String(s.id ?? '')).filter(id => /^[\w-]+$/.test(id) && id !== sid))
    } catch {
      continue
    }
  }
  parents.set(sid, { size, ids })
  return ids
}

/** Where another chat's transcript is: in any project folder. */
async function transcriptPath($: EngineInterface, sid: string): Promise<string> {
  const had = transcripts.get(sid)
  if (had !== undefined) return had
  const root = `${claudeDirOf($)}/projects`
  // The chats of one family nearly always share a folder, so this chat's own is tried before the rest.
  const beside = `${root}/${(await $.session.cwd()).replace(/[^a-zA-Z0-9]/g, '-')}/${sid}.jsonl`
  let found = (await $.fs.exists(beside)) ? beside : ''
  if (!found && (await $.fs.exists(root))) {
    for (const entry of await $.fs.list(root)) {
      if (entry.kind !== 'dir') continue
      const path = `${root}/${entry.name}/${sid}.jsonl`
      if (await $.fs.exists(path)) {
        found = path
        break
      }
    }
  }
  transcripts.set(sid, found)
  return found
}

type SessionMap = Record<string, { folder?: unknown } | undefined>
let sessionMapCache: { path: string; mtime: number; entries: SessionMap } | null = null

/** graphify-sessions.json, parsed again only when it changed: a broken one is logged once. */
async function sessionMap($: EngineInterface): Promise<SessionMap> {
  try {
    const path = `${claudeDirOf($)}/graphify-sessions.json`
    if (!(await $.fs.exists(path))) return {}
    const mtime = (await $.fs.stat(path)).mtimeMs
    if (sessionMapCache?.path === path && sessionMapCache.mtime === mtime) return sessionMapCache.entries
    let entries: SessionMap = {}
    try {
      entries = (JSON.parse(String(await $.fs.read(path))) ?? {}) as SessionMap
    } catch (err) {
      await logError($, 'family graph', err)
    }
    sessionMapCache = { path, mtime, entries }
    return entries
  } catch (err) {
    await logError($, 'family graph', err)
    return {}
  }
}

const folderOf = (folder: unknown) => (typeof folder === 'string' ? slashes(folder).replace(/\/$/, '') : '')

/**
 * The folder of the session graph this chat's family shares, or ''. `/graphify session` writes it to
 * graphify-sessions.json for every chat of the family; a chat started since is found by its ancestors,
 * nearest first.
 */
async function familyFolder($: EngineInterface): Promise<string> {
  try {
    const entries = await sessionMap($)
    if (!Object.keys(entries).length) return ''
    const built = async (id: string) => {
      const dir = folderOf(entries[id]?.folder)
      return dir && (await $.fs.exists(`${dir}/graphify-out/graph.json`)) ? dir : ''
    }
    const { sid, path } = await transcriptOf($)
    const own = await built(sid)
    if (own) return own
    const seen = new Set([sid])
    let at = path
    if (!(await $.fs.exists(at))) {
      // Not written yet: its own place is looked at every time, the other folders only now and then.
      const now = await $.clock.now()
      if (ownMissing?.sid === sid && now - ownMissing.at < RESEARCH_MS) at = ''
      else {
        at = await transcriptPath($, sid)
        ownMissing = at ? undefined : { sid, at: now }
        if (!at) transcripts.delete(sid)
      }
    }
    let line = await parentIds($, sid, at, true)
    for (let depth = 0; depth < FAMILY_DEPTH && line.length; depth += 1) {
      const fresh = [...new Set(line)].filter(id => !seen.has(id))
      for (const id of fresh) {
        seen.add(id)
        const dir = await built(id)
        if (dir) return dir
      }
      line = []
      for (const id of fresh) line.push(...(await parentIds($, id, parents.has(id) ? '' : await transcriptPath($, id))))
    }
  } catch (err) {
    await logError($, 'family graph', err)
  }
  return ''
}

/** The session corpus beside the chat's folder, when it has a graph no other family has claimed. */
async function ownSessionDir($: EngineInterface): Promise<string> {
  const dir = `${slashes(await $.session.cwd()).replace(/\/$/, '')}/graphify-session`
  if (!(await $.fs.exists(`${dir}/graphify-out/graph.json`))) return ''
  const claimed = Object.values(await sessionMap($)).some(entry => folderOf(entry?.folder).toLowerCase() === dir.toLowerCase())
  return claimed ? '' : dir
}

/**
 * The graphify-out this chat shows: in the folder it chose, else its family's, else in its own.
 * A caller that has just looked the family up passes it, so it is not looked up again.
 */
async function graphOut($: EngineInterface, family?: string): Promise<string> {
  const chosen = await read($, graphDirAtom)
  if (chosen) return `${chosen}/graphify-out`
  const shared = family ?? (await familyFolder($))
  if (shared) return `${shared}/graphify-out`
  // The folder's own graph; where there is none, the one `/graphify session` builds beside it.
  const cwd = slashes(await $.session.cwd())
  const own = `${cwd}/graphify-out`
  if (await $.fs.exists(`${own}/graph.json`)) return own
  const session = await ownSessionDir($)
  return session ? `${session}/graphify-out` : own
}
/** A path as the Graphify box writes it: from the chat's folder when it is inside it. */
const shortPath = (cwd: string, path: string) => (path.startsWith(`${cwd}/`) || path === cwd ? `${cwd.split('/').pop()}${path.slice(cwd.length)}` : path)

/** A build's name as the box writes it: Folder, Session. */
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

/** Which of the two builds made the graph in this graphify-out: a session graph is one a chat family listed. */
async function graphKind($: EngineInterface, out: string): Promise<BuildKind> {
  const dir = out.replace(/\/graphify-out$/, '')
  if (dir.toLowerCase().endsWith('/graphify-session')) return 'session'
  const listed = Object.values(await sessionMap($)).some(entry => folderOf(entry?.folder).toLowerCase() === dir.toLowerCase())
  return listed ? 'session' : 'folder'
}
const graphHtmlPath = async ($: EngineInterface) => `${await graphOut($)}/graph.html`

/** A typed folder as a full path. Takes quotes, `~`, a path from the chat's folder, or the graphify-out itself. */
async function fullFolder($: EngineInterface, typed: string) {
  let dir = slashes(typed.trim().replace(/^["']|["']$/g, ''))
  if (dir === '~' || dir.startsWith('~/')) dir = `${(await findPaths($)).home}${dir.slice(1)}`
  if (!/^([a-zA-Z]:)?\//.test(dir)) dir = `${slashes(await $.session.cwd())}/${dir}`
  const parts: string[] = []
  for (const part of dir.split('/')) {
    if (part === '..') parts.pop()
    else if (part !== '.' && (part !== '' || parts.length === 0)) parts.push(part)
  }
  if (parts.at(-1) === 'graphify-out') parts.pop()
  return parts.join('/')
}

/** `/graphify-box path`: shows, sets or clears the folder whose graph this chat shows. */
async function chooseGraph($: EngineInterface, typed: string): Promise<string> {
  const now = await read($, graphDirAtom)
  const family = await familyFolder($)
  const usual = family ? `the session graph its chats share, in ${family}` : 'the graph of its own folder'
  if (!typed) return now ? `This chat shows the graph in ${now}/graphify-out. Clear it with /graphify-box path clear.` : `This chat shows ${usual}. Choose another with /graphify-box path <folder>.`
  const dir = typed === 'clear' ? '' : typed === 'session' && family ? family : await fullFolder($, typed === 'session' ? 'graphify-session' : typed)
  // Kept with the conversation: a resume brings it back, and no other chat sees it.
  await update($, graphDirAtom, () => dir, { lasts: 'transcript' })
  await setGraph($, NO_GRAPH)
  await update($, graphNoteAtom, () => '')
  await readGraphFile($)
  $.ui.invalidate('ui.render')
  const hiddenNote = (await read($, graphBoxAtom)) ? '' : ' The Graphify box is off: /graphify-box turns it on.'
  if (!dir) return `Back to ${family ? usual.replace(' its ', ' the ') : "the graph of this chat's own folder"}.${hiddenNote}`
  const found = (await read($, graphAtom)).mtime ? '' : ' No graph is there yet; it shows once graphify builds one.'
  return `This chat now shows the graph in ${dir}/graphify-out.${found}${hiddenNote}`
}

// Which page, at which version of graph.html, Open showed last.
let openedAt = ''

/** Shows the folder's graph.html in a tab of the app's side panel, or in the default browser when the app keeps that tab behind; the box says so when neither shows it. Answers in one line. */
async function openGraphHtml($: EngineInterface): Promise<string> {
  // The first Open may be downloading; a second press meanwhile would race it.
  if (opening) return 'The graph is already being opened.'
  opening = true
  try {
    await update($, graphNoteAtom, () => '')
    const path = await graphHtmlPath($)
    if (!(await $.fs.exists(path))) {
      await update($, graphHtmlAtom, () => false)
      const gone = 'graphify-out/graph.html is no longer there.'
      $.ui.toast(gone)
      return gone
    }
    // A first load of a new tab takes the app several seconds.
    $.ui.toast('Opening the graph…')
    const at = await $.fs.stat(path).then(s => s.mtimeMs, () => 0)
    const page = (await freshCopy($, path)) || (await panelCopy($, path))
    // A tab already showing the page is only loaded again when the graph changed since it was last opened.
    const changed = openedAt !== `${page}|${at}`
    const { where, unseen } = await openInSidePanel($, page, changed).catch(err => {
      throw new Error(`the side panel could not open it (${err instanceof Error ? err.message : err}). The page is ${page}`)
    })
    openedAt = `${page}|${at}`
    if (!unseen) return `Opened the graph in ${where}.`
    await logError($, 'show graph', new Error(unseen))
    const note = `Open: the app did not bring the graph to the front. The page is ${page}`
    await update($, graphNoteAtom, () => note)
    return note
  } catch (err) {
    await logError($, 'open graph', err)
    const note = `Open: ${err instanceof Error ? err.message : String(err)}`
    await update($, graphNoteAtom, () => note)
    return note
  } finally {
    opening = false
  }
}

/** The folder whose graphify-out holds a button's graph: the chat's own, or the session corpus beside it. */
async function buildDir($: EngineInterface, kind: BuildKind) {
  const cwd = slashes(await $.session.cwd()).replace(/\/$/, '')
  return kind === 'session' ? `${cwd}/graphify-session` : cwd
}

const isBuilt = async ($: EngineInterface, kind: BuildKind, family?: string) =>
  kind === 'session' ? Boolean((family ?? (await familyFolder($))) || (await ownSessionDir($))) : Boolean(await $.fs.exists(`${await buildDir($, kind)}/graphify-out/graph.json`))

/** Notes which buttons are still needed. */
async function readBuilt($: EngineInterface, family?: string) {
  // No request script, no buttons: they could start nothing.
  const absent = !(await $.fs.exists(requestScript($)))
  const now = { folder: await isBuilt($, 'folder'), session: await isBuilt($, 'session', family), absent }
  const had = await read($, builtAtom)
  if (had.folder !== now.folder || had.session !== now.session || had.absent !== now.absent) await update($, builtAtom, () => now)
  // A graph made after all, by an answered question or by hand, is shown like any other.
  const { failed } = await read($, buildAtom)
  if (failed && now[failed]) await showBuilt($, failed)
}

/** Ends a build that made its graph, and turns the box to it. */
async function showBuilt($: EngineInterface, kind: BuildKind, built = '') {
  // Claimed in one write: the timer and a turn's end can both get here.
  let claimed = false
  await update($, buildAtom, cur => {
    claimed = cur.kind === kind || cur.failed === kind
    return claimed ? NO_BUILD : cur
  })
  if (!claimed) return
  // A family graph is shown by default, so only the other one is chosen.
  const family = await familyFolder($)
  const folder = built || (await buildDir($, kind))
  const chosen = kind === 'session' ? folder !== family : Boolean(family)
  const dir = chosen ? folder : ''
  await update($, graphDirAtom, () => dir, { lasts: 'transcript' })
  await setGraph($, NO_GRAPH)
  builtNow = { kind, out: await graphOut($) }
}

/** The hooks script that builds a graph in the background, on Haiku. */
const requestScript = ($: EngineInterface) => `${claudeDirOf($)}/hooks/graphify-request.py`

// A status file untouched this long belongs to a build that died.
const STALE_BUILD = 120_000

async function failBuild($: EngineInterface, kind: BuildKind, error: string) {
  await logError($, 'build', `${kind}: ${error}`)
  await update($, buildAtom, cur => (cur.kind === kind ? { ...NO_BUILD, failed: kind, error } : cur))
}

// Presses that asked for a build, and the last one cancelled: a request still unanswered when it was
// cancelled stops its job as soon as the answer names the folder.
let buildSeq = 0
let cancelSeq = 0

/** Runs the hooks script and reads the JSON line it ends with. */
async function askScript($: EngineInterface, args: string[]) {
  const argv = [requestScript($), ...args]
  const run = (python: string) => $.process.run([python, ...argv], { timeoutMs: 40_000 })
  const ran = await run('python').catch(() => run('python3'))
  return JSON.parse(ran.stdout.trim().split('\n').pop() || '') as { ok?: boolean; error?: string; status?: string; folder?: string }
}

/** Asks the hooks script to stop the build in a folder. False, said in a toast, when it could not. */
async function stopBuild($: EngineInterface, folder: string) {
  const reply = await askScript($, ['cancel', '--folder', folder]).catch(err => ({ ok: false, error: '', why: err instanceof Error ? err.message : String(err) }))
  if (reply.ok) return true
  await logError($, 'build', `cancel: ${'why' in reply ? reply.why : reply.error || 'refused'}`)
  $.ui.toast(reply.error || 'The build could not be cancelled.')
  return false
}

/** Asks the hooks script for one build. It starts its own worker and answers with the status file to follow. */
async function requestBuild($: EngineInterface, kind: BuildKind, seq: number) {
  try {
    const reply = await askScript($, ['start', '--kind', kind, '--sid', await $.session.id(), '--cwd', await $.session.cwd()])
    if (seq <= cancelSeq) {
      // Not stopped when the same kind was pressed again since: that press wants this job.
      const again = buildSeq > seq && (await read($, buildAtom)).kind === kind
      if (reply.ok && reply.folder && !again) await stopBuild($, reply.folder)
      return
    }
    if (!reply.ok || !reply.status || !reply.folder) return await failBuild($, kind, reply.error || 'The build request was refused.')
    const { status, folder } = reply
    await update($, buildAtom, cur => (cur.kind === kind ? { ...cur, status, folder } : cur))
  } catch (err) {
    const why = `The build could not be requested: ${err instanceof Error ? err.message : String(err)}`
    if (seq > cancelSeq) await failBuild($, kind, why)
    else await logError($, 'build', why)
  }
}

/** A press on "creating": stops the build, and gives the buttons back once its job has let go of the folder. */
async function cancelBuild($: EngineInterface, kind: BuildKind) {
  cancelSeq = buildSeq
  const { folder, startedAt } = await read($, buildAtom)
  if (folder && !(await stopBuild($, folder))) return
  await update($, buildAtom, cur => (cur.kind === kind && cur.startedAt === startedAt ? NO_BUILD : cur))
  $.ui.toast(`Cancelled the ${kind} graph build.`)
}

/** The folder and session buttons: ask the hooks for that graph. Nothing is sent to the chat. One at a time. */
async function startBuild($: EngineInterface, kind: BuildKind) {
  const startedAt = await $.clock.now()
  let claimed = false
  // Claimed in one write, so a second press while the first is starting cannot start another.
  await update($, buildAtom, cur => {
    claimed = !cur.kind
    return claimed ? { ...NO_BUILD, kind, startedAt } : cur
  })
  if (!claimed) {
    $.ui.toast(`Already creating the ${(await read($, buildAtom)).kind} graph.`)
    return
  }
  // Not awaited: collecting a chat's history takes a while, and a press must not wait.
  void requestBuild($, kind, ++buildSeq).catch(err => logError($, 'build', err))
}

/** Follows the status file the hooks script writes, until it says done or failed. */
async function finishBuild($: EngineInterface) {
  const { kind, status, folder, startedAt } = await read($, buildAtom)
  if (!kind) return
  const now = await $.clock.now()
  if (!status) {
    if (now - startedAt > STALE_BUILD) await failBuild($, kind, 'The build request got no answer.')
    return
  }
  let seen: { state?: string; error?: string; updatedAt?: number; note?: unknown }
  try {
    seen = JSON.parse(String(await $.fs.read(status)))
  } catch {
    return failBuild($, kind, "The build's status file cannot be read.")
  }
  if (seen.state === 'done') {
    await showBuilt($, kind, folder)
    // What did not get into the graph: it stays in the box until the next build.
    const note = typeof seen.note === 'string' ? seen.note.replace(/\s+/g, ' ').trim().slice(0, 2000) : ''
    if (note) await update($, buildAtom, cur => (cur.kind || cur.failed ? cur : { ...cur, note }))
    await readGraphFile($)
  } else if (seen.state === 'cancelled') await update($, buildAtom, cur => (cur.startedAt === startedAt ? NO_BUILD : cur))
  else if (seen.state !== 'running') await failBuild($, kind, seen.error || 'The build failed.')
  else if (now - (seen.updatedAt ?? 0) > STALE_BUILD) await failBuild($, kind, 'The build stopped unexpectedly.')
}

/** A file's text. Above the engine's 4 MB a read, it is taken in pieces and joined before decoding. */
async function readWhole($: EngineInterface, path: string, size: number) {
  if (size <= READ_BYTES) return String(await $.fs.read(path))
  const bytes = new Uint8Array(size)
  for (let offset = 0; offset < size; offset += READ_BYTES) {
    const part = await $.fs.read(path, { as: 'bytes', offset, length: Math.min(READ_BYTES, size - offset) })
    const raw = atob(part.base64)
    for (let i = 0; i < raw.length; i += 1) bytes[offset + i] = raw.charCodeAt(i)
  }
  return new TextDecoder().decode(bytes)
}

/** + and −: kept for every chat. Never shorter than the smallest box. */
/** One step taller or shorter; 0 goes back to the default size. */
async function resizeGraph($: EngineInterface, way: 1 | -1 | 0) {
  const own = graphHeight((await read($, graphAtom)).top.length)
  const tall = way ? Math.min(TALL_MOST - own, Math.max(GRAPH_H - own, (await read($, graphTallAtom)) + way * TALL_STEP)) : 0
  await update($, graphTallAtom, () => tall)
  try {
    await $.store.set('graphTall', tall)
  } catch (err) {
    await logError($, 'save graph height', err)
  }
}

/** Community names graphify wrote beside the graph, by number. None is fine. */
async function communityNames($: EngineInterface, folder: string): Promise<Record<string, string>> {
  try {
    const path = `${folder}/.graphify_labels.json`
    return (await $.fs.exists(path)) ? (JSON.parse(String(await $.fs.read(path))) as Record<string, string>) : {}
  } catch {
    return {}
  }
}

let readingGraph = false
// The graphify-out the box last showed: undefined until this chat's first look.
let shownGraph: string | undefined
// The graph a button just built, until its toast is out.
let builtNow: { kind: BuildKind; out: string } | null = null
// The last graph said to be cut down, so a rebuild with the same cut is not said again.
let saidCut = ''

const grouped = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ',')
const many = (n: number, word: string) => `${grouped(n)} ${word}${n === 1 ? '' : 's'}`

/** One toast for what just changed in the box: a graph built, another graph shown, or one not drawn whole. */
async function announce($: EngineInterface, out: string, view: GraphView, size: number) {
  // A graph written while its build still runs is said once, as built, when the build ends.
  const { kind, folder } = await read($, buildAtom)
  if (kind && builtNow?.out !== out && out === `${folder}/graphify-out`) return
  const built = builtNow?.out === out ? builtNow : null
  if (built) builtNow = null
  const other = shownGraph !== undefined && shownGraph !== out
  shownGraph = out
  const cut = view.tooBig ? 'big' : view.cut ? `${view.cut.nodes}|${view.cut.links}` : ''
  const newCut = Boolean(cut) && saidCut !== `${out}|${cut}`
  saidCut = cut ? `${out}|${cut}` : ''
  if (!(built || other || newCut) || !(await read($, graphBoxAtom))) return
  const where = shortPath(slashes(await $.session.cwd()).replace(/\/$/, ''), out)
  if (view.tooBig) {
    const mb = (bytes: number) => grouped(Math.ceil(bytes / (1024 * 1024)))
    $.ui.toast(`Live Inventory: graph not drawn: ${where} is ${mb(size)} MB, over the ${mb(MAX_GRAPH_BYTES)} MB limit`)
    return
  }
  const counts = `${many(view.nodes, 'node')}, ${many(view.links, 'link')}`
  const gone = view.cut ? [view.cut.nodes ? many(view.cut.nodes, 'node') : '', view.cut.links ? many(view.cut.links, 'link') : ''].filter(Boolean).join(' and ') : ''
  const left = gone ? `${gone} left out (limit ${many(MOST_NODES, 'node')}, ${many(MOST_LINKS, 'link')})` : ''
  const said = built ? `graph built: ${counts}, ${built.kind}` : other ? `now showing ${where}: ${counts}` : `${where} trimmed`
  $.ui.toast(`Live Inventory: ${said}${left ? `${built || other ? '; ' : ': '}${left}` : ''}`)
}

/** Reads graphify-out/graph.json of the chat's folder, again only when the file changed. */
async function readGraphFile($: EngineInterface) {
  try {
    // One look at the family for both: it reads the disk, and this runs every 3 s.
    const family = await familyFolder($)
    await readBuilt($, family)
    const out = await graphOut($, family)
    const hasHtml = Boolean(await $.fs.exists(`${out}/graph.html`))
    if ((await read($, graphHtmlAtom)) !== hasHtml) await update($, graphHtmlAtom, () => hasHtml)
    const path = `${out}/graph.json`
    if (!(await $.fs.exists(path))) {
      shownGraph ??= ''
      if ((await read($, graphAtom)).mtime) await setGraph($, NO_GRAPH)
      return
    }
    const stat = await $.fs.stat(path)
    const had: GraphView = await read($, graphAtom)
    if (!stat || (stat.mtimeMs === had.mtime && (had.tooBig || had.layout === LAYOUT))) {
      // Kept from before a reload: it was on screen already.
      shownGraph ??= out
      return
    }
    if (stat.size > MAX_GRAPH_BYTES) {
      const big = { ...NO_GRAPH, mtime: stat.mtimeMs, tooBig: true }
      await setGraph($, big)
      await announce($, out, big, stat.size)
      return
    }
    // The timer and a tool call can both get here; one parse of a large graph at a time.
    if (readingGraph) return
    readingGraph = true
    try {
      const view = readGraph(await readWhole($, path, stat.size), stat.mtimeMs, await communityNames($, out))
      // A half-written or broken file keeps the last good picture.
      if (view) {
        await setGraph($, view)
        await announce($, out, view, stat.size)
      }
    } finally {
      readingGraph = false
    }
  } catch (err) {
    await logError($, 'graph', err)
  }
}

/** The chat's name as the sidebar shows it: the transcript repeats it, so its last part is enough. */
async function transcriptOf($: EngineInterface) {
  const sid = await $.session.id()
  const cwd = await $.session.cwd()
  return { sid, path: `${claudeDirOf($)}/projects/${cwd.replace(/[^a-zA-Z0-9]/g, '-')}/${sid}.jsonl` }
}

let readingHooks = false
/** Counts the hooks the transcript records, reading only what was added since last time. */
async function readHooks($: EngineInterface) {
  if (readingHooks) return
  readingHooks = true
  try {
    const { sid, path } = await transcriptOf($)
    if (!(await $.fs.exists(path))) return
    const size = (await $.fs.stat(path))?.size ?? 0
    const saved = await read($, hooksAtom)
    // Rows saved before hooks had names are read again from the start.
    let next = saved.sid === sid && saved.offset <= size && saved.rows.every(r => r.name) ? saved : { ...NO_HOOKS, sid }
    let configured: Configured = {}
    // The settings only name the hooks in new lines, so they are read only when there are some.
    if (next.offset < size) {
      try {
        configured = ((await $.settings.read()) as { hooks?: Configured }).hooks ?? {}
      } catch (err) {
        await logError($, 'hook settings', err)
      }
    }
    const most = 4 * 1024 * 1024
    while (next.offset < size) {
      const length = Math.min(most, size - next.offset)
      const text = String(await $.fs.read(path, { offset: next.offset, length }))
      // Up to the last whole line; a line longer than one read is passed over.
      const end = text.lastIndexOf('\n') + 1
      if (!end && length < most) break
      // A read that starts inside a character decodes each stray byte as U+FFFD, three bytes when encoded again.
      const stray = /^\uFFFD*/.exec(text)![0].length
      next = { ...withHookRuns(next, text.slice(0, end), configured), offset: next.offset + (end ? new TextEncoder().encode(text.slice(0, end)).length - 2 * stray : length) }
    }
    if (next !== saved) await update($, hooksAtom, () => next)
  } catch (err) {
    await logError($, 'hooks', err)
  } finally {
    readingHooks = false
  }
}

async function readTitle($: EngineInterface) {
  try {
    const { path } = await transcriptOf($)
    if (!(await $.fs.exists(path))) return
    const size = (await $.fs.stat(path))?.size ?? 0
    const tail = 512 * 1024
    const text = String(size > tail ? await $.fs.read(path, { offset: size - tail, length: tail }) : await $.fs.read(path))
    // The last title line of each kind; a line cut in half at the start of the tail does not parse.
    let custom = ''
    let auto = ''
    for (const line of text.split(String.fromCharCode(10))) {
      if (!line.startsWith('{"type":"custom-title"') && !line.startsWith('{"type":"ai-title"')) continue
      const row = JSON.parse(line) as { customTitle?: string; aiTitle?: string }
      custom = row.customTitle || custom
      auto = row.aiTitle || auto
    }
    if (custom || auto) await update($, titleAtom, () => custom || auto)
  } catch (err) {
    await logError($, 'title', err)
  }
}

/** Installed plugins and the slash command list, to say which plugin a thing came from. */
async function loadSources($: EngineInterface) {
  try {
    const path = `${claudeDirOf($)}/plugins/installed_plugins.json`
    if (await $.fs.exists(path)) {
      const json = JSON.parse(String(await $.fs.read(path))) as { plugins?: Record<string, unknown> }
      pluginNames = new Set(Object.keys(json.plugins ?? {}).map(k => k.split('@')[0]!))
    }
  } catch (err) {
    await logError($, 'plugins', err)
  }
  try {
    const cmds = await $.command.list()
    commandInfo = new Map(cmds.map(c => [c.name, { source: c.source, plugin: c.plugin ?? '' }]))
  } catch (err) {
    await logError($, 'commands', err)
  }
}

/** What a typed slash command adds: the command, and the plugin it came from. */
function commandHits(name: string): Hit[] {
  const info = commandInfo.get(name)
  const cut = name.indexOf(':')
  const plugin = info?.plugin || (cut > 0 ? name.slice(0, cut) : '')
  const source = info?.source ?? (plugin ? 'plugin' : '')
  const out: Hit[] = [{ kind: 'command', name, source }]
  if (plugin) out.push(pluginHit(plugin, 'command', `/${cut > 0 ? name.slice(cut + 1) : name}`))
  return out
}

const STATUSES = new Set(['pending', 'in_progress', 'completed'])
const statusOf = (v: unknown): PlanStep['status'] => (typeof v === 'string' && STATUSES.has(v) ? (v as PlanStep['status']) : 'pending')
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** Steps from a list of objects, reading the text from the first key that has it. */
function stepsOf(raw: unknown, textKeys: string[]): PlanStep[] {
  if (!Array.isArray(raw)) return []
  const out: PlanStep[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const text = textKeys.map(k => str(o[k])).find(Boolean) ?? ''
    if (!text) continue
    const active = str(o.activeForm)
    out.push({ text, status: statusOf(o.status), ...(active ? { active } : {}) })
  }
  return out
}

/** The plan after one main-chat call to a plan tool, or null when the call changes nothing. */
function planAfter(cur: Plan, tool: string, input: Record<string, unknown>, result: unknown, time: number): Plan | null {
  if (tool === 'TodoWrite') return { title: cur.title, steps: stepsOf(input.todos, ['content']), updatedAt: time }
  if (tool === PLAN_TOOL) {
    const title = typeof input.title === 'string' ? input.title.trim() : cur.title
    return { title, steps: stepsOf(input.steps, ['text']), updatedAt: time }
  }
  if (tool === 'TaskCreate') {
    const text = str(input.subject)
    if (!text) return null
    const made = (result as { task?: { id?: unknown } } | undefined)?.task?.id
    const id = typeof made === 'string' || typeof made === 'number' ? String(made) : String(cur.steps.length + 1)
    const active = str(input.activeForm)
    return { ...cur, steps: [...cur.steps, { text, status: 'pending', id, ...(active ? { active } : {}) }], updatedAt: time }
  }
  if (tool === 'TaskUpdate') {
    const id = str(input.taskId) || (typeof input.taskId === 'number' ? String(input.taskId) : '')
    let at = cur.steps.findIndex(st => st.id === id)
    if (at < 0 && /^\d+$/.test(id) && !cur.steps.some(st => st.id)) at = Number(id) - 1
    const old = cur.steps[at]
    if (!old) return null
    if (input.status === 'deleted') return { ...cur, steps: cur.steps.filter((_, i) => i !== at), updatedAt: time }
    const text = str(input.subject) || old.text
    const active = str(input.activeForm) || old.active
    const status = input.status === undefined ? old.status : statusOf(input.status)
    const steps = cur.steps.map((st, i) => (i === at ? { ...st, text, status, ...(active ? { active } : {}) } : st))
    return { ...cur, steps, updatedAt: time }
  }
  return null
}

/** Watches a plan tool call in the main chat, so the list works with helper-desk off. */
async function watchPlan($: EngineInterface, call: Record<string, unknown> & { tool: string }, result: unknown, time: number) {
  if (!PLAN_TOOLS.has(call.tool) || call.agentId) return false
  let changed = false
  await update($, planAtom, cur => {
    const nextPlan = planAfter(cur, call.tool, call, result, Math.max(time, cur.updatedAt + 1))
    if (!nextPlan) return cur
    changed = true
    return nextPlan
  })
  return changed
}

const planPath = (sid: string) => `${claudeDir}/mods-state/plan-${sid}.json`

/** Reads the shared plan file for this chat; it wins when it is newer than what the pane has. Never throws. */
async function readPlan($: EngineInterface) {
  try {
    const path = planPath(await $.session.id())
    if (!(await $.fs.exists(path))) return
    const json = JSON.parse(String(await $.fs.read(path))) as Record<string, unknown>
    const at = typeof json.updatedAt === 'string' ? Date.parse(json.updatedAt) : typeof json.updatedAt === 'number' ? json.updatedAt : NaN
    if (!Number.isFinite(at)) return
    const cur = await read($, planAtom)
    if (at <= cur.updatedAt) return
    // Keep TodoWrite's present-tense text and TaskCreate's ids for steps the file also has.
    const steps = stepsOf(json.steps, ['text']).map(st => {
      const was = cur.steps.find(o => o.text === st.text)
      return { ...st, ...(was?.active && !st.active ? { active: was.active } : {}), ...(was?.id ? { id: was.id } : {}) }
    })
    const title = typeof json.title === 'string' ? json.title.trim() : ''
    await update($, planAtom, () => ({ title, steps, updatedAt: at }))
  } catch (err) {
    await logError($, 'plan', err)
  }
}

/** Splits text into lines no wider than `width` columns, breaking at spaces. */
function wrapLines(text: string, width: number): string[] {
  const w = Math.max(8, width)
  const lines: string[] = []
  let cur = ''
  for (const word of text.replace(/\s+/g, ' ').trim().split(' ')) {
    let rest = word
    while (rest.length > w) {
      if (cur) lines.push(cur)
      cur = ''
      // Never cut an emoji in half: step back if the cut lands inside one.
      const at = /[\uD800-\uDBFF]/.test(rest[w - 1]!) ? w - 1 : w
      lines.push(rest.slice(0, at))
      rest = rest.slice(at)
    }
    if (!rest) continue
    if (!cur) cur = rest
    else if (cur.length + 1 + rest.length <= w) cur += ` ${rest}`
    else {
      lines.push(cur)
      cur = rest
    }
  }
  if (cur || !lines.length) lines.push(cur)
  return lines
}

async function openPane($: EngineInterface) {
  await $.ui.open({ id: PANE, title: TITLE })
}

async function record($: EngineInterface, id: string, hits: Hit[]) {
  if (!hits.length) return
  if (id) {
    if (seen.has(id)) return
    seen.add(id)
  }
  const time = await $.clock.now()
  const stamped = hits.map(hit => {
    seq += 1
    return { hit, at: seq, time }
  })
  await update($, inv, list => apply(list, stamped))
}

/**
 * Puts the pane up at the start of a chat and of every run. One that is already open is left alone, so
 * the tab the person is on stays in front.
 */
async function keepOpen($: EngineInterface) {
  if (off || hidden) return
  try {
    if ((await $.ui.panes()).some(pane => pane.id === PANE)) return
    await openPane($)
  } catch (err) {
    await logError($, 'open', err)
  }
}

async function loadSkillNames($: EngineInterface) {
  const names = new Set<string>()
  try {
    const usage = await $.session.usage({ breakdown: 'summary' })
    for (const s of usage.context.breakdown?.skills?.skillFrontmatter ?? []) names.add(s.name)
  } catch {
    // No breakdown: fall back to the command list below.
  }
  if (names.size) skillNames = names
  return names
}

/** True when a typed slash command is a skill. */
async function isSkill($: EngineInterface, name: string) {
  if (!skillNames.size) await loadSkillNames($)
  if (skillNames.has(name)) return true
  if (skillNames.size) return false
  const cmds = await $.command.list()
  return cmds.some(c => c.name === name && c.source === 'user')
}

const skillOfPath = (p: string) => /\/([^/]+)\/SKILL\.md$/.exec(p)?.[1] ?? ''

/** Memory files the chat loaded at start. A SKILL.md among them is a skill, always loaded. */
async function loadMemoryFiles($: EngineInterface) {
  const usage = await $.session.usage({ breakdown: 'summary' })
  const b = usage.context.breakdown
  if (!b) return
  for (const s of b.skills?.skillFrontmatter ?? []) skillNames.add(s.name)
  const all = b.memoryFiles.map(m => slashes(m.path)).filter(Boolean)
  const skills = all.map(skillOfPath).filter(Boolean)
  const paths = all.filter(p => !skillOfPath(p))
  if (!paths.length && !skills.length) return
  await update($, inv, saved => {
    const list = whole(saved)
    const have = new Set(list.files.map(f => f.path))
    const added: FileRow[] = paths.filter(p => !have.has(p)).map((p, i) => ({ path: p, auto: true, seq: -1000 + i }))
    const files = list.files.filter(f => !skillOfPath(f.path)).map(f => (paths.includes(f.path) ? { ...f, auto: true } : f))
    let rows = list.skills
    skills.forEach((name, i) => {
      rows = bumpSkill(rows, name, -2000 + i, true)
    })
    return { ...list, files: [...files, ...added], skills: rows }
  })
}

const SLASH_RE = /<command-name>\/?([\w:.-]+)<\/command-name>|^\/([\w:.-]+)/

async function seed($: EngineInterface) {
  await loadSources($)
  const had = whole(await read($, inv))
  seq = Math.max(seq, lastSeq(had))
  const main = await $.session.messages()
  const all: SessionMessage[] = [...main]
  for (const m of main) {
    for (const u of m.toolUses) {
      if (!u.agentId) continue
      const child = await $.session.messages({ agentId: u.agentId })
      if (Array.isArray(child)) all.push(...child)
    }
  }
  // Plan calls already in the chat, oldest first, stamped old so a newer plan file still wins.
  // Replayed from nothing: TaskCreate appends, so replaying over a saved plan would double it.
  let plan: Plan = { title: '', steps: [], updatedAt: 0 }
  let planChanged = false
  for (const m of main) {
    for (const u of m.toolUses) {
      if (u.agentId || !PLAN_TOOLS.has(u.tool)) continue
      const nextPlan = planAfter(plan, u.tool, u.input, undefined, plan.updatedAt + 1)
      if (nextPlan) {
        plan = nextPlan
        planChanged = true
      }
    }
  }
  if (planChanged) await update($, planAtom, cur => (cur.steps.length ? cur : plan))
  for (const m of main) {
    for (const u of m.toolUses) {
      const session = sessionOf(u.tool, (u.input ?? {}) as Record<string, unknown>, undefined)
      if (session) await setTeam($, cur => withSession(cur, session))
    }
  }
  await readAgents($)
  await readGraphFile($)
  await readTitle($)
  const hits: Stamped[] = []
  for (const m of all) {
    if (m.role === 'user' && typeof m.text === 'string') {
      const found = SLASH_RE.exec(m.text.trim())
      const name = found?.[1] ?? found?.[2]
      // A typed path such as /Users/... also starts with a slash: count only real commands.
      if (name && name !== 'inventory' && name !== GRAPH_BOX_COMMAND) {
        const skill = await isSkill($, name)
        const add: Hit[] = found?.[1] || commandInfo.has(name) || skill ? commandHits(name) : []
        if (skill) add.push({ kind: 'skill', name })
        for (const hit of add) {
          seq += 1
          hits.push({ hit, at: seq, time: 0 })
        }
      }
    }
    for (const u of m.toolUses) {
      if (seen.has(u.tool_use_id)) continue
      const found = hitsOf(u.tool, u.input)
      if (!found.length) continue
      seen.add(u.tool_use_id)
      for (const hit of found) {
        seq += 1
        hits.push({ hit, at: seq, time: 0 })
      }
    }
  }
  if (hits.length) await update($, inv, list => merge(whole(list), apply(EMPTY, hits)))
}

const HIDE_KEY = `${NAME}:hidden`
const GRAPH_BOX_KEY = `${NAME}:graphify-box`
const GRAPH_BOX_COMMAND = 'graphify-box'
const switchesPath = () => `${claudeDir}/mods/switches.json`

async function readSwitches($: EngineInterface): Promise<Record<string, unknown>> {
  if (!(await $.fs.exists(switchesPath()))) return {}
  const json = JSON.parse(String(await $.fs.read(switchesPath()))) as unknown
  return json && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>) : {}
}

/** Reads the shared switch file and the open request for this chat. Never throws. */
async function readSwitch($: EngineInterface) {
  try {
    let next = false
    let nowHidden = false
    let box = graphBox ?? true
    try {
      const json = await readSwitches($)
      next = json[NAME] === false
      nowHidden = json[HIDE_KEY] === true
      box = json[GRAPH_BOX_KEY] !== false
    } catch {
      next = false
      nowHidden = hidden
    }
    if (box !== graphBox) {
      graphBox = box
      await update($, graphBoxAtom, () => box)
      $.ui.invalidate('ui.render')
    }
    if (nowHidden && !hidden) await $.ui.close({ id: PANE }).catch(() => undefined)
    hidden = nowHidden
    if (next !== off) {
      off = next
      await update($, offAtom, () => next)
      $.ui.invalidate('ui.render')
    }
    const sid = await $.session.id()
    const req = `${claudeDirOf($)}/mods/.open-${NAME}-${sid}`
    if (await $.fs.exists(req)) {
      await removeFile($, req)
      if (!off) await openPane($)
    }
  } catch (err) {
    await logError($, 'switch', err)
  }
}

// Read, change, write the whole file, so every chat sees the choice within 3 s.
async function setHidden($: EngineInterface, value: boolean) {
  try {
    const json = await readSwitches($)
    if (value) json[HIDE_KEY] = true
    else delete json[HIDE_KEY]
    await mkdirs($, `${claudeDirOf($)}/mods`)
    await $.fs.write(switchesPath(), `${JSON.stringify(json, null, 2)}\n`)
  } catch (err) {
    await logError($, 'save hidden', err)
  }
  hidden = value
  if (value) await $.ui.close({ id: PANE }).catch(() => undefined)
}

/** Shows or hides the Graphify box in every chat: false is saved, true clears the key (the default). */
async function setGraphBox($: EngineInterface, value: boolean): Promise<boolean> {
  let saved = true
  try {
    const json = await readSwitches($)
    if (value) delete json[GRAPH_BOX_KEY]
    else json[GRAPH_BOX_KEY] = false
    await mkdirs($, `${claudeDirOf($)}/mods`)
    await $.fs.write(switchesPath(), `${JSON.stringify(json, null, 2)}\n`)
  } catch (err) {
    await logError($, 'save graphify box', err)
    saved = false
  }
  graphBox = value
  await update($, graphBoxAtom, () => value)
  $.ui.invalidate('ui.render')
  return saved
}

const newest = <T extends { seq: number }>(rows: T[]) => [...rows].sort((a, b) => b.seq - a.seq)

/** Asks Helper Desk to open its pane: it watches for this file, as it does for /mods. */
async function openDesk($: EngineInterface) {
  try {
    if ((await readSwitches($).catch((): Record<string, unknown> => ({})))['helper-desk'] === false) {
      $.ui.toast('Helper Desk is off. Turn it on in /mods.')
      return
    }
    await mkdirs($, `${claudeDirOf($)}/mods`)
    await $.fs.write(`${claudeDirOf($)}/mods/.open-helper-desk-${await $.session.id()}`, '')
  } catch (err) {
    await logError($, 'open helper desk', err)
  }
}

async function togglePress($: EngineInterface, element: string) {
  if (!element.startsWith('c:')) return
  const key = element.slice(2)
  await update($, openKey, cur => (cur === key ? '' : key))
}

async function toggleSection($: EngineInterface, id: string) {
  await update($, foldedAtom, cur => (cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]))
}

async function moveFiles($: EngineInterface, by: number) {
  const total = (await read($, inv)).files.length
  const last = Math.max(0, total - FILE_WINDOW)
  await update($, fileTopAtom, cur => Math.min(last, Math.max(0, Math.min(cur, last) + by)))
}

// Every key a connector can carry, so each press has its own handler.
const KNOWN_KEYS = [...new Set([...Object.keys(LOGOS), ...[...CONNECTOR_NAMES, ...Object.values(GWS), ...Object.values(CLI_NAME), 'Google Workspace'].map(slug)])]

let motion = ticker()
/** A pane that was out of sight missed its redraw, which ends the movement: an open one gets going again. */
async function wake($: EngineInterface) {
  if (motion.stalled(await $.clock.now()) && (await $.ui.panes()).some(pane => pane.id === PANE)) $.ui.invalidate('ui.render')
}

export const register: Register = on => {
  motion = ticker()
  // Since when the pet has held its pose.
  let held: { pose: Pose; at: number } | undefined
  looked = undefined
  // Boxes whose title strip is lit: when each lit up, and when it goes out once its use is over.
  const laps = new Map<SectionId, { since: number; until?: number }>()
  on('session.start', async ($, e, next) => {
    home = (await findPaths($)).home
    claudeDir = claudeDirOf($)
    // A new chat in the same process re-syncs its own Graphify-box state on the first read.
    graphBox = undefined
    // What was read for another chat, or already said in one, is forgotten.
    shownGraph = undefined
    looked = undefined
    builtNow = null
    saidCut = ''
    sessionMapCache = null
    parents.clear()
    transcripts.clear()
    ownMissing = undefined
    await $.command.register({ name: 'inventory', description: 'Show the to-do list, files, connectors, plugins, skills and commands of this chat', immediate: true })
    await $.command.register({ name: GRAPH_BOX_COMMAND, description: 'Turn the Graphify box off or on; "open" shows the graph; "path <folder>" picks the graph this chat shows', immediate: true })
    try {
      const tall = Number(await $.store.get('graphTall')) || 0
      await update($, graphTallAtom, () => tall)
    } catch (err) {
      await logError($, 'graph height', err)
    }
    await readSwitch($)
    await keepOpen($)
    // A command queued before the chat was opened again is gone with it.
    if (e.source === 'startup' || e.source === 'resume' || e.source === 'clear') await update($, buildAtom, () => NO_BUILD)
    await update($, graphNoteAtom, () => '')
    if (!switchTimer)
      switchTimer = $.clock.every(3000, () => {
        void readSwitch($)
        if (!off) void readPlan($)
        if (!off) void readHooks($)
        // Live: a graph rebuilt outside this chat shows up too. Only a changed file is read.
        if (!off) void readGraphFile($)
        if (!off) void finishBuild($).catch(err => logError($, 'build', err))
        if (!off) void wake($).catch(err => logError($, 'motion', err))
      })
    void seed($)
      .then(() => readPlan($))
      .catch(err => logError($, 'seed', err))
    void readHooks($)
    void loadMemoryFiles($).catch(err => logError($, 'memory', err))
    return next(e)
  })

  on('command.run', { command: 'inventory' }, async $ => {
    if (off) return { text: 'Live Inventory is off. Turn it on with /mods.' }
    if (hidden) await setHidden($, false)
    await openPane($)
    void loadMemoryFiles($).catch(err => logError($, 'memory', err))
    return { text: 'Opened the Live Inventory pane.' }
  })

  on('command.run', { command: GRAPH_BOX_COMMAND }, async ($, e) => {
    const path = /^path(?:\s+(.*))?$/.exec(String(e.args ?? '').trim())
    if (path) return { text: await chooseGraph($, path[1]?.trim() ?? '') }
    // Typed, so the message box holds the focus and the app lets the graph come to the front.
    if (String(e.args ?? '').trim() === 'open') {
      if (!(await $.fs.exists(await graphHtmlPath($)))) return { text: 'There is no graphify-out/graph.html to open.' }
      return { text: await openGraphHtml($) }
    }
    const show = graphBox === false
    const saved = await setGraphBox($, show)
    const note = saved ? '' : ' Could not save it to switches.json, so this applies to this chat only.'
    return { text: (show ? 'The Graphify box is on.' : 'The Graphify box is off. Run /graphify-box to turn it back on.') + note }
  })

  // Every slash command, counted as it starts.
  on('command.run', async ($, e, next) => {
    const ran = await next(e)
    if (off) return ran
    try {
      if (e.command !== 'inventory' && e.command !== GRAPH_BOX_COMMAND) {
        if (!commandInfo.has(e.command)) await loadSources($)
        const hits = commandHits(e.command)
        const skill = await isSkill($, e.command)
        if (skill) hits.push({ kind: 'skill', name: e.command })
        await record($, '', hits)
      }
    } catch (err) {
      await logError($, 'command', err)
    }
    return ran
  }).catch(($, e, next) => next(e))

  // What is happening right now, for the card at the top.
  on('turn.start', async ($, e, next) => {
    if (!off) {
      const id = e.agentId
      if (id === undefined) {
        await keepOpen($)
        await setLive($, cur => ({ ...cur, working: true }))
        const at = await $.clock.now()
        await setPet($, cur => ({ ...cur, actAt: at, doneAt: 0 }))
        await readTitle($)
      }
      // A helper woken again is working again.
      else await setTeam($, cur => withStatus(cur, id, 'working'))
    }
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    if (!off) {
      if (e.agentId === undefined) {
        await setLive($, () => IDLE)
        await petTurnDone($, e.reason === 'answer')
        await readAgents($)
        await finishBuild($).catch(err => logError($, 'build', err))
        await readGraphFile($)
        await readTitle($)
      } else {
        const id = e.agentId
        const ended = e.reason === 'answer' ? 'done' : 'failed'
        await setTeam($, cur => withStatus(cur, id, ended))
        await readModel($, id)
      }
    }
    return next(e)
  })

  // The pet scrunches up when the chat is compacted.
  on('session.compact', async ($, e, next) => {
    const done = await next(e)
    if (!off) {
      const at = await $.clock.now()
      await setPet($, cur => ({ ...cur, compactAt: at, actAt: at }))
    }
    return done
  }).catch(($, e, next) => next(e))

  // Who started whom, as it happens.
  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)
    const id = (started as { agentId?: string }).agentId
    if (!off && id) {
      await setTeam($, cur => withAgent(cur, { id, parentId: e.parentAgentId ?? '', name: e.description, type: e.subagentType, status: 'working' }))
    }
    return started
  }).catch(($, e, next) => next(e))

  // Every tool call, in the main chat and in helpers: shown while it runs, counted after.
  on('tool.call', async ($, e, next) => {
    if (off) return next(e)
    const started = e as unknown as Record<string, unknown> & { tool: string; tool_use_id: string; agentId?: string }
    try {
      const doing = { ...runningOf(started.tool_use_id, started.tool, started, hitsOf(started.tool, started)), tool: started.tool, helper: started.agentId !== undefined }
      await setLive($, cur => ({ working: started.agentId ? cur.working : true, running: [...cur.running.filter(r => r.id !== doing.id), doing].slice(-8) }))
    } catch (err) {
      await logError($, 'running', err)
    }
    // A helper's call means its request was answered, so its model and effort are known. Read beside the tool, not before it.
    const modelRead = started.agentId ? readModel($, started.agentId) : undefined
    let ran: Awaited<ReturnType<typeof next>>
    try {
      ran = await next(e)
    } finally {
      await setLive($, cur => ({ ...cur, running: cur.running.filter(r => r.id !== started.tool_use_id) }))
    }
    await modelRead
    try {
      if ((ran as { deny?: unknown }).deny === undefined) {
        const call = e as unknown as Record<string, unknown> & { tool: string; tool_use_id: string }
        const hits = hitsOf(call.tool, call)
        await record($, call.tool_use_id, hits)
        await watchPlan($, call, (ran as { result?: unknown }).result, await $.clock.now())
        const session = sessionOf(call.tool, call, (ran as { result?: unknown }).result ?? '')
        if (session) await setTeam($, cur => withSession(cur, session))
        // The pet hops when a test or build passes and flinches when it fails.
        if ((call.tool === 'Bash' || call.tool === 'PowerShell') && isTestCommand(String(call.command ?? ''))) {
          const at = await $.clock.now()
          const failed = (ran as { isError?: boolean }).isError === true
          await setPet($, cur => ({ ...cur, testAt: at, testOk: !failed, actAt: at }))
        } else if (call.agentId === undefined) {
          const at = await $.clock.now()
          await setPet($, cur => ({ ...cur, actAt: at }))
        }
      }
    } catch (err) {
      await logError($, 'tool.call', err)
    }
    return ran
  }).catch(($, e, next) => next(e))

  // A press on a connector logo opens its call list; a second press closes it.
  for (const key of KNOWN_KEYS) {
    on('ui.press', { plugin: 'live-inventory', element: `c:${key}` }, async ($, e) => {
      await togglePress($, e.element)
      return { element: e.element }
    })
  }
  // The arrow on each section header opens or closes it.
  for (const id of SECTIONS) {
    on('ui.press', { plugin: 'live-inventory', element: `sec-${id}` }, async ($, e) => {
      await toggleSection($, id)
      return { element: e.element }
    })
  }
  on('ui.press', { plugin: 'live-inventory', element: 'files-up' }, async ($, e) => {
    await moveFiles($, -FILE_STEP)
    return { element: e.element }
  })
  on('ui.press', { plugin: 'live-inventory', element: 'files-down' }, async ($, e) => {
    await moveFiles($, FILE_STEP)
    return { element: e.element }
  })

  on('ui.press', { plugin: 'live-inventory', element: 'graph-hide' }, async ($, e) => {
    await setGraphBox($, false)
    $.ui.toast('Graphify box hidden. Type /graphify-box to bring it back.')
    return { element: e.element }
  })
  on('ui.press', { plugin: 'live-inventory', element: 'graph-taller' }, async ($, e) => {
    await resizeGraph($, 1)
    return { element: e.element }
  })

  on('ui.press', { plugin: 'live-inventory', element: 'graph-shorter' }, async ($, e) => {
    await resizeGraph($, -1)
    return { element: e.element }
  })

  on('ui.press', { plugin: 'live-inventory', element: 'graph-reset' }, async ($, e) => {
    await resizeGraph($, 0)
    return { element: e.element }
  })

  for (const kind of ['folder', 'session'] as const) {
    on('ui.press', { plugin: 'live-inventory', element: `graph-${kind}` }, async ($, e) => {
      // Its button reads "creating" while it builds. Not awaited: a press must not wait.
      if ((await read($, buildAtom)).kind === kind) void cancelBuild($, kind).catch(err => logError($, 'build', err))
      else await startBuild($, kind)
      return { element: e.element }
    })
  }
  on('ui.press', { plugin: 'live-inventory', element: 'graph-open' }, async ($, e) => {
    await openGraphHtml($)
    return { element: e.element }
  })
  on('ui.press', { plugin: 'live-inventory' }, async ($, e, next) => {
    if (e.element.startsWith('agent-open-')) {
      await openDesk($)
      return next(e)
    }
    const key = e.element.slice(2)
    if (!e.element.startsWith('c:') || KNOWN_KEYS.includes(key)) return next(e)
    await togglePress($, e.element)
    return { element: e.element }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const draw = async () => {
      const onTick = motion.drawn()
      const els = $.ui.resolve(e)
      const { Box, Text, Button } = els
      const width = Math.max(20, e.props.bodyColumns)
      // Inside a box's border and padding, less one column of breathing room on the left of its contents.
      const inner = width - 5
      // The top row: the card of what Claude is doing, then a wider to-do box.
      // A pane too narrow for two boxes stacks them.
      const beside = width >= 34
      const cardCols = beside ? Math.max(19, Math.round(width * 0.37)) : width
      const todoCols = beside ? width - cardCols - 1 : width
      const todoInner = todoCols - 5
      if (await read($, offAtom)) return <Text dimColor>{OFF_LINE}</Text>
      const list = whole(await read($, inv))
      const open = await read($, openKey)
      const folded = await read($, foldedAtom)
      const live = await read($, liveAtom)
      const Svg = e.surface !== 'terminal' && 'Svg' in els ? els.Svg : undefined
      const clockNow = await $.clock.now()
      // A drawing as it stands now. One with something moving in it has the pane drawn again a moment later.
      let wait = Infinity
      const still = (svg: string) => {
        if (moves(svg)) wait = TICK_MS
        return stillAt(svg, clockNow)
      }
      const isLive = (id: SectionId) => live.running.some(r => r.section === id)
      const liveKey = (key: string) => live.running.some(r => r.key === key)
      // A drawn icon in the app, a coloured glyph in the terminal.
      const icon = (key: string, source: () => string, alt: string, glyph: string, color: string, size: number) =>
        Svg ? (
          <Box key={`i:${key}`} flexShrink={0}>
            <Svg source={still(source())} alt={altText(alt)} width={size} height={size} />
          </Box>
        ) : (
          <Box key={`i:${key}`} flexShrink={0} width={2}>
            <Text color={color}>{glyph}</Text>
          </Box>
        )

      // Read so that the write at the end of a lap draws the pane again.
      await read($, lappedAtom)
      // A box in use trades its title row for the lit strip. The light always finishes a whole lap
      // before the strip goes back, however short the use was. The to-do box never does this.
      const inUse = (key: SectionId) =>
        key === 'agents' ? team.agents.some(a => a.status === 'working') : key === 'graph' ? liveKey('graphify') : isLive(key)
      const lit = (key: SectionId) => {
        if (key === 'todo') return false
        const lap = laps.get(key)
        if (inUse(key)) {
          laps.set(key, { since: lap?.since ?? clockNow })
          return true
        }
        if (!lap) return false
        const until = lap.until ?? lap.since + Math.max(1, Math.ceil((clockNow - lap.since) / LAP_MS)) * LAP_MS
        if (clockNow >= until) {
          laps.delete(key)
          return false
        }
        if (lap.until === undefined) {
          laps.set(key, { since: lap.since, until })
          $.clock.after(until - clockNow, () => void update($, lappedAtom, n => n + 1))
        }
        return true
      }

      // Every box has the same title row: icon and title, then the fold arrow and the count at the far right.
      // In the app the row is one drawing that spans the box, lit or not, with the arrow laid over it.
      const header = (key: SectionId, title: string, right: string, isOpen: boolean, cols: number, extra?: unknown, extraCols = EXTRA_COLS) => {
        const isLit = lit(key)
        // A button after the count takes its columns from the strip.
        const stripW = Math.floor((extra ? cols - extraCols : cols) * COL_PX)
        const pad = !Svg || wideFold(key, title, right, stripW) ? FOLD_PAD : ''
        // The to-do and Graphify boxes are always open, so they have no arrow.
        const fold = NO_FOLD.has(key) ? null : (
          <Button key={`sec-${key}`} plain onPress={() => undefined}>
            {/* The app sizes a button by its label: full-size arrows, held apart by spaces that stay. */}
            <Text bold>{`${pad}${isOpen ? '▼' : '►'}${pad}`}</Text>
          </Button>
        )
        // Beside a button the drawn row must still hold the whole count; 82 is its icon, gaps and arrow room.
        if (Svg && stripFits(title, stripW) && (!extra || stripW >= 82 + (title.length + right.length) * 8.5)) {
          const strip = still(titleStrip(key, title, right, stripW, isLit))
          return (
            <Box key="h" position="relative" flexDirection="row" alignItems="center" width={cols}>
              <Svg source={strip} alt={`${title} box${isLit ? ', in use' : ''}`} width={stripW + stripReach(stripW, key)} height={STRIP_H} />
              {fold ? (
                <Box position="absolute" top={0} bottom={0} right={arrowInset(key, title, right, stripW) / COL_PX} flexDirection="column" justifyContent="center">
                  {fold}
                </Box>
              ) : null}
              {extra as never}
            </Box>
          )
        }
        return (
          <Box key="h" flexDirection="row" justifyContent="space-between" alignItems="center" width={cols} gap={1}>
            <Box flexDirection="row" alignItems="center" gap={1}>
              {icon(`sec:${key}`, () => sectionIcon(key, isLive(key)), `${title} box${isLive(key) ? ', in use' : ''}`, SECTION_GLYPH[key], SECTION_COLOR[key], 30)}
              <Text bold color={SECTION_COLOR[key]}>{title}</Text>
            </Box>
            <Box flexDirection="row" alignItems="center" gap={1} flexShrink={0}>
              {isLive(key) ? <Text color={ACCENT}>{cols < 36 ? '●' : '● now'}</Text> : null}
              {fold}
              {right ? <Text bold color={SECTION_COLOR[key]}>{right}</Text> : null}
              {extra as never}
            </Box>
          </Box>
        )
      }
      const EXTRA_COLS = 9
      // The same framed button as the agents box's Open, with green text.
      const titleButton = (key: string, label: string) => (
        <Button key={key} label={label} onPress={() => undefined}>
          <Text bold color={SECTION_COLOR.graph}>{`  ${label}  `}</Text>
        </Button>
      )
      const empty = (key: string, text: string) => <Text key={key} dimColor>{text}</Text>
      const section = (key: SectionId, title: string, right: string, body: unknown, cols = width, extra?: unknown, extraCols?: number) => {
        const isOpen = NO_FOLD.has(key) || !folded.includes(key)
        return (
          <Box key={key} flexDirection="column" borderStyle="round" borderColor={SECTION_COLOR[key]} paddingX={1} width={cols} flexShrink={0}>
            {header(key, title, right, isOpen, cols - 4, extra, extraCols)}
            {isOpen ? (
              <Box key="body" flexDirection="column" paddingLeft={1} width={cols - 4} flexShrink={0}>
                {body as never}
              </Box>
            ) : null}
          </Box>
        )
      }
      const row = (key: string, left: unknown, right: unknown, cols = inner) => (
        <Box key={key} flexDirection="row" justifyContent="space-between" width={cols} height={1} gap={1}>
          <Box flexShrink={1} flexGrow={1} height={1} overflow="hidden" gap={1}>
            {left as never}
          </Box>
          {right ? <Box flexShrink={0}>{right as never}</Box> : null}
        </Box>
      )
      const capped = <T,>(rows: T[], draw: (r: T) => unknown) => {
        const shown = rows.slice(0, MAX_ROWS)
        const more = rows.length - shown.length
        return [...shown.map(draw), more > 0 ? <Text key="more" dimColor>{`+${more} more`}</Text> : null] as never
      }

      // To-do: a bar, then one row per step with the mark in a fixed column and the text wrapped beside it.
      const plan = await read($, planAtom)
      const textCols = todoInner - 3
      const todoRow = (st: PlanStep, i: number) => {
        const done = st.status === 'completed'
        const now = st.status === 'in_progress'
        const said = now && st.active ? st.active : st.text
        // In the app the text is a drawing, so it is wrapped here to the width the bar has, less the mark.
        const textPx = barWidth - 24
        const lines = Svg ? fewLines(wrapLines(said, Math.floor(textPx / (now ? 8.3 : 7.8)))) : wrapLines(said, textCols)
        const mark = done ? '✓' : now ? '●' : '○'
        return (
          <Box key={`todo:${i}`} flexDirection="row" width={Svg ? undefined : todoInner} marginTop={Svg && i > 0 ? 0.5 : 0} flexShrink={0}>
            <Box width={3} flexShrink={0} alignItems="flex-start">
              {Svg ? (
                <Svg source={still(enlarged(stepIcon(st.status)))} alt={done ? 'done' : now ? 'in progress' : 'waiting'} width={16} height={MARK_H} />
              ) : (
                <Text color={done ? GOOD : now ? ACCENT : undefined} dimColor={!done && !now}>{mark}</Text>
              )}
            </Box>
            {Svg ? (
              <Svg source={stepText(lines, st.status, textPx)} alt={altText(said)} width={textPx} height={stepHeight(lines.length)} />
            ) : (
              <Box flexDirection="column" width={textCols} flexShrink={0}>
                {lines.map((line, j) => (
                  <Text key={`l${j}`} wrap="truncate-end" color={now ? ACCENT : undefined} dimColor={done} strikethrough={done} bold={now}>
                    {line}
                  </Text>
                ))}
              </Box>
            )}
          </Box>
        )
      }
      const doneCount = plan.steps.filter(st => st.status === 'completed').length
      // From the indented contents to where the title row's count ends.
      const barWidth = Math.floor((todoCols - 4) * COL_PX) - 15
      const titleLines = !plan.title ? [] : Svg ? fewLines(wrapLines(plan.title, Math.floor(barWidth / 8.3))) : wrapLines(plan.title, todoInner)
      const todoBody = plan.steps.length
        ? [
            ...(Svg
              ? titleLines.length
                ? [<Svg key="pt" source={planTitle(titleLines, barWidth)} alt={altText(plan.title!)} width={barWidth} height={stepHeight(titleLines.length)} />]
                : []
              : titleLines.map((line, j) => <Text key={`pt${j}`} bold wrap="truncate-end">{line}</Text>)),
            Svg ? (
              <Box key="bar" marginTop={1} marginBottom={1} flexShrink={0}>
                <Svg source={progressBar(doneCount, plan.steps.length, barWidth)} alt={`${doneCount} of ${plan.steps.length} steps done`} width={barWidth} height={MARK_H} />
              </Box>
            ) : null,
            ...plan.steps.map(todoRow),
          ]
        : wrapLines(NO_PLAN, todoInner).map((line, j) => <Text key={`np${j}`} dimColor wrap="truncate-end">{line}</Text>)

      // Context files, newest first, each with an icon coloured by kind.
      const files = newest(list.files)
      const fileRow = (f: FileRow) => {
        const flat = f.path.replace(/\\/g, '/')
        const cut = flat.lastIndexOf('/')
        const name = flat.slice(cut + 1)
        const full = tilde(cut > 0 ? flat.slice(0, cut) : '/')
        // One line per file: long folders wrapped and drew over the row above on desktop.
        const parts = full.split('/').filter(Boolean)
        const folder = full.length > 28 && parts.length > 1 ? `…/${parts[parts.length - 1]}` : full
        return row(
          `f:${f.path}`,
          [
            icon(`f:${f.path}`, () => fileIcon(flat), 'file', '▪', fileColor(flat), 16),
            <Text key="n" wrap="truncate-end">
              {name}
              <Text dimColor>{`  ${folder}`}</Text>
            </Text>,
          ],
          f.auto ? <Text color={INFO}>auto</Text> : null,
        )
      }
      // A fixed window of rows: a Box cannot scroll inside a pane, so Up and Down move it.
      const top = Math.min(await read($, fileTopAtom), Math.max(0, files.length - FILE_WINDOW))
      const windowed = files.slice(top, top + FILE_WINDOW)
      const atTop = top === 0
      const atEnd = top + FILE_WINDOW >= files.length
      const fileBody = !files.length
        ? empty('nof', 'No files yet')
        : files.length <= FILE_WINDOW
          ? files.map(fileRow)
          : [
              <Box key="fwin" flexDirection="column" width={inner} height={FILE_WINDOW} overflow="hidden" flexShrink={0}>
                {windowed.map(fileRow)}
              </Box>,
              <Box key="fnav" flexDirection="row" justifyContent="space-between" width={inner} gap={1}>
                <Text dimColor wrap="truncate-end">{`${top + 1} to ${top + windowed.length} of ${files.length}`}</Text>
                <Box flexDirection="row" gap={1} flexShrink={0}>
                  {atTop ? <Text dimColor>▴ Up</Text> : <Button key="files-up" plain onPress={() => undefined}>▴ Up</Button>}
                  {atEnd ? <Text dimColor>▾ Down</Text> : <Button key="files-down" plain onPress={() => undefined}>▾ Down</Button>}
                </Box>
              </Box>,
            ]

      // Connectors: a grid of logos, then the open one's calls.
      const conns = newest(list.connectors)
      const callList = (c: ConnectorRow) => {
        const calls = [...c.calls].reverse()
        return (
          <Box key={`calls:${c.key}`} flexDirection="column" width={inner} marginTop={1}>
            <Text dimColor wrap="truncate-end">{`${c.name} calls, newest first`}</Text>
            {capped(calls, call => {
              const i = calls.indexOf(call)
              return row(
                `call:${c.key}:${i}`,
                <Text wrap="truncate-end">
                  {call.tool}
                  {call.summary ? <Text dimColor>{`  ${call.summary}`}</Text> : null}
                </Text>,
                <Text dimColor>{call.cli ? 'CLI' : ' '}</Text>,
              )
            })}
          </Box>
        )
      }
      let connectorBody: unknown = empty('noc', 'No connectors used yet')
      if (conns.length && Svg) {
        const tileCols = 12
        const perRow = Math.max(1, Math.floor(inner / tileCols))
        const rows: ConnectorRow[][] = []
        for (let i = 0; i < conns.length; i += perRow) rows.push(conns.slice(i, i + perRow))
        connectorBody = rows.map((r, ri) => (
          <Box key={`row${ri}`} flexDirection="column" width={inner}>
            <Box flexDirection="row" width={inner}>
              {r.map(c => (
                <Box key={`t:${c.key}`} flexDirection="column" alignItems="center" width={tileCols} flexShrink={0}>
                  <Svg source={still(connectorTile(LOGOS[c.key]?.svg, c.name, c.count, liveKey(c.key)))} alt={altText(`${c.name}, ${plural(c.count, 'call')}`)} width={44} height={42} />
                  <Button key={`c:${c.key}`} plain dimColor={open !== c.key} onPress={() => undefined}>
                    {c.name}
                  </Button>
                  <Text dimColor wrap="truncate-end">{c.cli && !c.mcp ? 'via CLI' : c.cli ? 'MCP + CLI' : ' '}</Text>
                </Box>
              ))}
            </Box>
            {r.some(c => c.key === open) ? callList(r.find(c => c.key === open)!) : null}
          </Box>
        ))
      } else if (conns.length) {
        // Terminal: one row per connector, the name pressable.
        connectorBody = conns.map(c => (
          <Box key={`r:${c.key}`} flexDirection="column" width={inner}>
            {row(
              `l:${c.key}`,
              <Button key={`c:${c.key}`} plain onPress={() => undefined}>
                {`${open === c.key ? '▾' : '▸'} ${c.name}`}
                {c.cli && !c.mcp ? <Text dimColor> via CLI</Text> : c.cli ? <Text dimColor> MCP + CLI</Text> : null}
              </Button>,
              <Text color={ACCENT}>{`${c.count}x`}</Text>,
            )}
            {open === c.key ? callList(c) : null}
          </Box>
        ))
      }

      // Plugins: each one, then exactly what of it was used.
      const plugins = newest(list.plugins)
      const itemRunning = (plugin: string, item: PluginItem) =>
        live.running.some(r => (r.section === 'plugins' && r.key === plugin && r.detail.startsWith(item.name)) || r.key === `${plugin}:${item.name}`)
      const pluginBody = plugins.length
        ? capped(plugins, p => {
            const items = newest(p.items)
            const total = items.reduce((n, i) => n + i.count, 0)
            const inUse = items.some(i => itemRunning(p.name, i))
            return (
              <Box key={`p:${p.name}`} flexDirection="column" width={inner} marginTop={1} flexShrink={0}>
                <Box flexDirection="row" justifyContent="space-between" alignItems="center" width={inner} gap={1}>
                  <Box flexDirection="row" alignItems="center" gap={1} flexShrink={1} overflow="hidden">
                    {icon(`p:${p.name}`, () => monogram(p.name, SECTION_COLOR.plugins, inUse), p.name, '❖', SECTION_COLOR.plugins, 28)}
                    <Text bold wrap="truncate-end">{p.name}</Text>
                  </Box>
                  <Text color={inUse ? ACCENT : undefined} dimColor={!inUse}>{inUse ? '● in use' : `${total}x`}</Text>
                </Box>
                {items.map(item => {
                  const now = itemRunning(p.name, item)
                  return (
                    <Box key={`pi:${item.kind}:${item.name}`} flexDirection="column" marginLeft={2} width={inner - 2} flexShrink={0}>
                      {row(
                        `pr:${p.name}:${item.kind}:${item.name}`,
                        [
                          icon(`k:${p.name}:${item.kind}:${item.name}`, () => kindIcon(item.kind, now), item.kind, KIND_GLYPH[item.kind], KIND_COLOR[item.kind], 16),
                          <Text key="t" wrap="truncate-end">
                            <Text color={KIND_COLOR[item.kind]}>{`${item.kind} `}</Text>
                            {item.name}
                            {item.detail ? <Text dimColor>{`  ${item.detail}`}</Text> : null}
                          </Text>,
                        ],
                        <Text color={now ? ACCENT : undefined} dimColor={!now}>{now ? 'now' : `${item.count}x`}</Text>,
                        inner - 2,
                      )}
                    </Box>
                  )
                })}
              </Box>
            )
          })
        : empty('nop', 'No plugins used yet')

      const skills = newest(list.skills)
      const skillBody = skills.length
        ? capped(skills, s =>
            row(
              `s:${s.name}`,
              [
                icon(`s:${s.name}`, () => kindIcon('skill', liveKey(s.name)), 'skill', KIND_GLYPH.skill, SECTION_COLOR.skills, 16),
                <Text key="n" wrap="truncate-end">
                  <Text color={SECTION_COLOR.skills}>/</Text>
                  {s.name}
                </Text>,
              ],
              <Text>
                {s.always ? <Text color={INFO}>always loaded</Text> : null}
                {s.always && s.count ? <Text dimColor>{'  '}</Text> : null}
                {s.count ? <Text dimColor>{`${s.count}x`}</Text> : null}
              </Text>,
            ),
          )
        : empty('nos', 'No skills used yet')

      const commands = newest(list.commands)
      const SOURCE: Record<string, string> = { builtin: 'built in', plugin: 'plugin', user: 'yours', mcp: 'connector' }
      const commandBody = commands.length
        ? capped(commands, c =>
            row(
              `m:${c.name}`,
              [
                icon(`m:${c.name}`, () => kindIcon('command', false), 'command', '⌘', SECTION_COLOR.commands, 16),
                <Text key="n" wrap="truncate-end">
                  <Text color={SECTION_COLOR.commands}>/</Text>
                  {c.name}
                  {SOURCE[c.source] ? <Text dimColor>{`  ${SOURCE[c.source]}`}</Text> : null}
                </Text>,
              ],
              <Text dimColor>{`${c.count}x`}</Text>,
            ),
          )
        : empty('nom', 'No commands run yet')

      // Agents: the tree of who this chat started. Graphify: the folder's graph and how often it was asked.
      const team = await read($, teamAtom)
      const tree = treeOf(team)
      const boxPx = Math.min(560, inner * 7)
      // Each agent line ends in an Open button for Helper Desk, held at the right edge of the box.
      const treePx = Math.min(boxPx, Math.max(220, Math.floor(inner * COL_PX) - OPEN_PX))
      const openButton = (i: number) => (
        <Box flexGrow={1} flexDirection="row" justifyContent="flex-end">
          {tree[i]!.kind === 'agent' ? <Button key={`agent-open-${i}`} label="  Open  " onPress={() => undefined} /> : null}
        </Box>
      )
      const agentBody = !tree.length ? (
        empty('noa', 'No agents or nested sessions yet')
      ) : Svg ? (
        <Box key="tree" flexDirection="column" width={inner}>
          <Svg source={still(treeSvg(tree, treePx, 0))} alt="This chat" width={treePx} height={treeHeight(0)} />
          {tree.map((r, i) => (
            <Box key={`ag:${i}`} flexDirection="row" alignItems="center" flexShrink={0}>
              <Svg source={still(treeSvg(tree, treePx, i + 1))} alt={altText(`${r.name}, ${r.note}`)} width={treePx} height={treeHeight(0)} />
              {openButton(i)}
            </Box>
          ))}
        </Box>
      ) : (
        capped(tree, r => (
          <Box key={`ag:${r.name}:${tree.indexOf(r)}`} flexDirection="row" width={inner}>
            <Text wrap="truncate-end" color={r.working ? SECTION_COLOR.agents : undefined}>
              {`${'   '.repeat(r.depth - 1)}${r.last ? '└─' : '├─'} ${r.name} (${r.note})`}
            </Text>
            {openButton(tree.indexOf(r))}
          </Box>
        ))
      )

      // Hook events that fired in this chat, the latest first.
      const hooks = [...(await read($, hooksAtom)).rows].sort((a, b) => b.at - a.at)
      const hookBody = hooks.length
        ? capped(hooks, fired =>
            row(
              `h:${fired.event}:${fired.name}`,
              [
                icon(`h:${fired.event}:${fired.name}`, () => kindIcon('hook', false), 'hook', KIND_GLYPH.hook, SECTION_COLOR.hooks, 16),
                <Text key="n" wrap="truncate-end">
                  {fired.name}
                  <Text dimColor>{`  ${fired.event}`}</Text>
                </Text>,
              ],
              <Text dimColor>{`${fired.count}x`}</Text>,
            ),
          )
        : empty('noh', 'No hooks have run yet')

      const lately = onTick && looked && clockNow - looked.at < LOOK_MS ? looked : undefined
      const graph: GraphView = lately ? lately.graph : await read($, graphAtom)
      const graphDir = await read($, graphDirAtom)
      const ownTall = graphHeight(graph.top.length)
      const graphTall = Math.min(TALL_MOST, Math.max(GRAPH_H, ownTall + (await read($, graphTallAtom))))
      // + and − size the whole graph: its width and dots follow its height, as far as the pane is wide.
      const zoom = graphTall / ownTall
      const graphPx = Math.min(inner * 7, Math.max(220, Math.round(Math.min(840, inner * 7) * zoom)))
      const showGraph = await read($, graphBoxAtom)
      const asked = list.connectors.find(c => c.name === 'Graphify')?.count ?? 0
      // Which build made the graph shown, looked up once a draw: each look reads the disk.
      const about = `${graph.mtime} ${graphDir}`
      let shownKind = lately?.kind ?? ''
      if (lately?.about !== about) {
        const family = graph.mtime && !graphDir ? await familyFolder($) : ''
        const out = graph.mtime ? await graphOut($, family) : ''
        shownKind = graph.nodes ? await graphKind($, out) : ''
        looked = { at: lately?.at ?? clockNow, about, graph, kind: shownKind }
      }
      const build = await read($, buildAtom)
      const graphBody = [
        graph.tooBig ? (
          empty('big', 'The graph for this folder is too large to draw here (over 24 MB).')
        ) : graph.mtime ? (
          Svg && graph.layout === LAYOUT ? (
            [
            // As wide as the box's inside, so the picture is centred between its borders. The app draws a
            // border a pixel wide, not a column, so the inside is two columns short of the box, not four.
            <Box key="graph" flexDirection="row" justifyContent="center" width={width - 2} marginLeft={-1} flexShrink={0}>
              {/* The one picture in a frame, which its hover names need. Nothing in it moves, so it is never loaded afresh. */}
              <Svg source={graphSvg(graph, graphPx, graphTall, Math.min(2.5, Math.sqrt(zoom)))} isInteractive alt={altText(`Graph of ${graph.top.slice(0, 8).map(n => n.label).join(', ')}`)} width={graphPx} height={graphTall} />
            </Box>,
            ]
          ) : (
            graph.top.slice(0, 8).map((n, i) => <Text key={`g:${i}:${n.label}`} wrap="truncate-end">{`⬡ ${n.label} (${plural(n.degree, 'link')})`}</Text>)
          )
        ) : build.kind ? null : (
          empty('nog', graphDir ? `No graph in ${graphDir}/graphify-out yet.` : 'No graph for this folder yet. Run /graphify to build one.')
        ),
        asked ? <Text key="asked" dimColor>{`Graphify asked ${plural(asked, 'time')} in this chat`}</Text> : null,
      ]

      // Open once there is a graph.html; Hide while no graph is built. Never both.
      const last = (await read($, graphHtmlAtom)) ? 'Open' : graph.mtime ? '' : 'Hide'
      const built = await read($, builtAtom)
      // With a graph showing there is nothing to build from here; a build running or failed keeps its button.
      // During a build only its own button shows, reading "creating".
      const kinds = build.kind ? [build.kind] : BUILD_KINDS.filter(kind => build.failed === kind || (!graph.mtime && !built.absent && !built[kind]))
      const labels = [...kinds.map(kind => (build.kind === kind ? 'creating' : capital(kind))), ...(last ? [last] : [])]
      const buttonCols = labels.reduce((sum, label) => sum + label.length + 5, 0)
      let graphCount = shownKind ? `${capital(shownKind)} · ${graph.nodes} nodes · ${graph.links} links` : ''
      // The title row keeps its name and whole count beside the buttons, or they go on the row under it.
      const inTitle = Math.floor((width - 4 - buttonCols) * COL_PX) >= 82 + (8 + graphCount.length) * 8.5
      // A terminal's title row is text, which nothing shortens: a narrow one drops the link count.
      if (!Svg && shownKind && graphCount.length > width - 16 - (inTitle ? buttonCols : 0)) graphCount = `${capital(shownKind)} · ${graph.nodes} nodes`
      const buttons = (
        <Box key="buttons" flexDirection="row" alignItems="center" gap={1} flexShrink={0}>
          {kinds.map((kind, i) => titleButton(`graph-${kind}`, labels[i]!))}
          {last === 'Open' ? titleButton('graph-open', 'Open') : last === 'Hide' ? titleButton('graph-hide', 'Hide') : null}
        </Box>
      )
      const buttonRow = (
        <Box key="build" flexDirection="row" justifyContent="flex-end" width={width - 5} flexShrink={0}>
          {buttons}
        </Box>
      )
      if (build.kind) graphBody.push(<Text key="creating" color={AMBER}>{`Your ${build.kind} Graphify graph is being created…`}</Text>)
      if (build.error) graphBody.push(<Text key="failed" color={CLAY}>{build.error}</Text>)
      // Two lines at most. The count comes first, so a cut keeps it.
      const most = Math.max(20, (width - 6) * 2)
      if (build.note) graphBody.push(<Text key="build-note" dimColor>{build.note.length > most ? `${build.note.slice(0, most - 1)}…` : build.note}</Text>)
      const note = await read($, graphNoteAtom)
      if (note) graphBody.push(<Text key="open-note" color={CLAY}>{note}</Text>)
      // +, ↺ and − sit at the bottom right of the box, under everything else in it.
      if (Svg && graph.mtime && !graph.tooBig && graph.layout === LAYOUT)
        graphBody.push(
          <Box key="size" flexDirection="row" justifyContent="flex-end" gap={1} width={width - 5} flexShrink={0}>
            {graphTall < TALL_MOST ? titleButton('graph-taller', '+') : null}
            {/* Only when there is a size to go back from. */}
            {graphTall !== Math.min(TALL_MOST, Math.max(GRAPH_H, ownTall)) ? titleButton('graph-reset', '↺') : null}
            {graphTall > GRAPH_H ? titleButton('graph-shorter', '−') : null}
          </Box>,
        )

      // The card beside the to-do list: what is happening now, and a counter per box.
      const working = live.working || live.running.length > 0
      const chips: Chip[] = [
        { id: 'todo', value: plan.steps.length ? `${doneCount}/${plan.steps.length}` : '0', live: isLive('todo') },
        { id: 'files', value: String(files.length), live: isLive('files') },
        { id: 'agents', value: String(team.agents.length + team.sessions.length), live: team.agents.some(a => a.status === 'working') },
        { id: 'connectors', value: String(conns.length), live: isLive('connectors') },
        { id: 'plugins', value: String(plugins.length), live: isLive('plugins') },
        { id: 'skills', value: String(skills.length), live: isLive('skills') },
        { id: 'commands', value: String(commands.length), live: isLive('commands') },
        { id: 'hooks', value: String(hooks.length), live: false },
        // Gone with the Graphify box.
        ...(showGraph ? [{ id: 'graph' as const, value: String(graph.nodes), links: String(graph.links), live: liveKey('graphify') }] : []),
      ]
      const textWidth = cardCols - 4
      const cardPx = Math.min(CARD_W + 40, textWidth * 8)
      // glowup's pixel pet acts out what is happening; its pose is worked out from the same state as the rest of the card.
      const pose = petPose(petInput(live, team, await read($, petAtom)), clockNow)
      if (held?.pose !== pose) held = { pose, at: clockNow }
      const poseMs = Math.max(0, clockNow - held.at)
      const drawn = liveCard({ working, chips, pose, poseMs })
      // Nothing but the pet moves most of the time, and it holds some frames for long: then the next draw can wait.
      if (Svg) wait = Math.min(wait, Math.max(TICK_MS, petStep(pose, poseMs).left ?? Infinity))
      const chatName = await read($, titleAtom)
      // Both boxes sit in one stretched row, so they are always the same height.
      const card = (
        <Box key="now" flexDirection="column" alignItems="center" justifyContent="center" borderStyle="round" borderColor={ACCENT} paddingX={1} width={cardCols} flexShrink={0}>
          {Svg ? (
            (['spark', 'grid'] as const).map(part => (
              <Svg
                key={part}
                source={still(drawn[part])}
                alt={{ spark: `Pixel pet: ${pose}`, grid: 'counts for each box' }[part]}
                width={cardPx}
                height={Math.round((cardPx * (part === 'grid' ? gridH(chips) : CARD_PARTS[part].h)) / CARD_W)}
              />
            ))
          ) : (
            [
              <Text key="s" color={ACCENT}>{working ? '✳' : '○'}</Text>,
              ...Array.from({ length: Math.ceil(chips.length / 2) }, (_, row) => row * 2).map(i => (
                <Box key={`c${i}`} flexDirection="row" gap={1}>
                  {chips.slice(i, i + 2).map(c => (
                    <Text key={c.id} color={SECTION_COLOR[c.id]}>{`${SECTION_GLYPH[c.id]} ${c.links === undefined ? c.value : `${c.value} nodes · ${c.links} links`}`}</Text>
                  ))}
                </Box>
              )),
            ]
          )}
        </Box>
      )

      const pane = (
        <Box flexDirection="column" rowGap={1} width={width}>
          {chatName ? (
            <Box key="chat-name" flexDirection="row" justifyContent="center" width={width}>
              {Svg ? (
                <Svg source={titleSvg(chatName, Math.min(560, width * 7))} alt={altText(chatName)} width={Math.min(560, width * 7)} height={TITLE_H} />
              ) : (
                <Text bold color={ACCENT} wrap="truncate-end">{chatName}</Text>
              )}
            </Box>
          ) : null}
          <Box key="lead" flexDirection={beside ? 'row' : 'column'} alignItems="stretch" gap={1} width={width} flexShrink={0}>
            {card}
            {section('todo', 'To-do', plan.steps.length ? `${doneCount} of ${plan.steps.length}` : '', todoBody, todoCols)}
          </Box>
          {section('files', 'Context files', String(files.length), fileBody)}
          {section('agents', 'Agents', String(team.agents.length + team.sessions.length), agentBody)}
          {section('connectors', 'Connectors', String(conns.length), connectorBody)}
          {section('plugins', 'Plugins', String(plugins.length), pluginBody)}
          {section('skills', 'Skills', String(skills.length), skillBody)}
          {section('commands', 'Commands', String(commands.length), commandBody)}
          {section('hooks', 'Hooks', String(hooks.length), hookBody)}
          {showGraph && section('graph', 'Graphify', graphCount, inTitle || !labels.length ? graphBody : [buttonRow, ...graphBody], width, inTitle && labels.length ? buttons : undefined, buttonCols)}
        </Box>
      )
      // Asked for last, once everything that is drawn has said whether it moves.
      if (wait < Infinity) motion.next(clockNow, await $.clock.now(), Math.ceil(wait), (ms, fn) => $.clock.after(ms, fn), () => $.ui.invalidate('ui.render'))
      return pane
    }
    try {
      return await draw()
    } catch (err) {
      // A hook that throws leaves the app's empty-pane message and no clue, so say what broke.
      await logError($, 'draw', err)
      const { Box, Text } = $.ui.resolve(e)
      return (
        <Box flexDirection="column" rowGap={1}>
          <Text>Live Inventory could not draw this pane.</Text>
          <Text dimColor>{String(err instanceof Error ? err.message : err)}</Text>
          <Text dimColor>Run /reload-plugins. If it stays, the details are in mods-logs/live-inventory.log.</Text>
        </Box>
      )
    }
  })
}
