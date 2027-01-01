// The agents box: who this chat started, who they started, and how they connect. Pure code, no engine calls.
import type { AgentRow, SessionRow, Team } from '../types'
import { CLAUDE_PATH } from './claude-mark'
import { CLAY, AMBER, esc, orbit } from './art'
import { travels } from './motion'

/** Helper Desk's eight crab colours, in the order it hands them out. */
export const HUES = ['#dc2626', '#ea580c', '#eab308', '#16a34a', '#0d9488', '#2563eb', '#9333ea', '#db2777']
const INK = '#2b1d16'
export const MAX_AGENTS = 40
const MAX_SESSIONS = 12

export const NO_TEAM: Team = { agents: [], sessions: [], spawned: 0 }

/** Adds an agent, or updates the one with this id. A new one takes the next crab colour. */
export function withAgent(team: Team, row: Omit<AgentRow, 'hue'>): Team {
  const old = team.agents.find(a => a.id === row.id)
  if (old) {
    const next = { ...old, ...row, name: row.name || old.name, type: row.type || old.type, parentId: row.parentId || old.parentId }
    return { ...team, agents: team.agents.map(a => (a.id === row.id ? next : a)) }
  }
  const agents = [...team.agents, { ...row, hue: team.spawned % HUES.length }].slice(-MAX_AGENTS)
  return { ...team, agents, spawned: team.spawned + 1 }
}

export const withStatus = (team: Team, id: string, status: AgentRow['status']): Team => ({
  ...team,
  agents: team.agents.map(a => (a.id === id ? { ...a, status } : a)),
})

/** What the engine's list says of an agent's last request. */
type Asked = { id: string; lastRequest?: { model?: string; effort?: string | number } }

/**
 * Notes the model and effort each known agent last ran at. The engine records them as the request went out, after any
 * mod changed them. Returns the same team when nothing changed.
 */
export function withModels(team: Team, list: Asked[]): Team {
  const asked = new Map(list.map(a => [a.id, a.lastRequest]))
  let changed = false
  const agents = team.agents.map(a => {
    const last = asked.get(a.id)
    if (!last?.model) return a
    const effort = last.effort === undefined ? undefined : String(last.effort)
    if (a.model === last.model && a.effort === effort) return a
    changed = true
    const { effort: _old, ...rest } = a
    return { ...rest, model: last.model, ...(effort === undefined ? {} : { effort }) }
  })
  return changed ? { ...team, agents } : team
}

/** "claude-opus-5-5-20260101" as "Opus 5.5"; a model that is not Claude's keeps its id. */
export function modelName(id: string): string {
  const m = /claude-(?:(\d+)(?:-(\d{1,2}))?-)?([a-z]+)(?:-(\d{1,2})(?:-(\d{1,2}))?)?(?![a-z\d])/i.exec(id)
  if (!m) return id
  const version = [m[1] ?? m[4], m[1] ? m[2] : m[5]].filter(Boolean).join('.')
  return `${m[3]![0]!.toUpperCase()}${m[3]!.slice(1)}${version ? ` ${version}` : ''}`
}

/** The engine lists no such agent any more, so it is not working. */
export const closeMissing = (team: Team, listed: Set<string>): Team => ({
  ...team,
  agents: team.agents.map(a => (a.status === 'working' && !listed.has(a.id) ? { ...a, status: 'done' as const } : a)),
})

/** The engine's status words, as this box says them. */
export const statusOf = (s: string): AgentRow['status'] =>
  s === 'running' || s === 'waiting' || s === 'pending' ? 'working' : s === 'failed' || s === 'killed' ? 'failed' : 'done'

const SESSION_TOOL = /^mcp__ccd_session__(start_session|hand_off_to_session)$/

/** The nested session a call starts or proposes, or null. `result` is absent when read from history. */
export function sessionOf(tool: string, input: Record<string, unknown>, result: unknown): SessionRow | null {
  const found = SESSION_TOOL.exec(tool)
  if (!found) return null
  const text = result === undefined ? '' : String(JSON.stringify(result))
  const id = /local_[A-Za-z0-9-]{6,}/.exec(text)?.[0] ?? ''
  const title = typeof input.title === 'string' && input.title.trim() ? input.title.trim() : 'Nested session'
  const asked = found[1] === 'hand_off_to_session' || input.initiation === 'user_asked'
  return { title, id, state: id || asked ? 'started' : 'proposed' }
}

export const withSession = (team: Team, row: SessionRow): Team => {
  const old = team.sessions.find(s => s.title === row.title)
  const next = old?.state === 'started' ? { ...row, state: 'started' as const, id: row.id || old.id } : row
  return { ...team, sessions: [...team.sessions.filter(s => s.title !== row.title), next].slice(-MAX_SESSIONS) }
}

export type TreeRow = {
  depth: number
  /** True when no later row shares this parent. */
  last: boolean
  /** Row number of the parent; -1 for this chat. */
  parent: number
  kind: 'agent' | 'session'
  name: string
  note: string
  hue: number
  working: boolean
  failed: boolean
}

/** The team as a tree under this chat, parents before their children. */
export function treeOf(team: Team): TreeRow[] {
  const ids = new Set(team.agents.map(a => a.id))
  const childrenOf = (id: string) => team.agents.filter(a => (a.parentId && ids.has(a.parentId) ? a.parentId : '') === id)
  const out: TreeRow[] = []
  const seen = new Set<string>()
  const walk = (list: AgentRow[], depth: number, parent: number, moreAfter: boolean) => {
    list.forEach((a, i) => {
      if (seen.has(a.id)) return
      seen.add(a.id)
      const at = out.length
      out.push({
        depth,
        last: i === list.length - 1 && !moreAfter,
        parent,
        kind: 'agent',
        name: a.name || a.type || 'agent',
        note: [a.model && modelName(a.model), a.effort, a.status].filter(Boolean).join(' · '),
        hue: a.hue,
        working: a.status === 'working',
        failed: a.status === 'failed',
      })
      walk(childrenOf(a.id), depth + 1, at, false)
    })
  }
  walk(childrenOf(''), 1, -1, team.sessions.length > 0)
  team.sessions.forEach((s, i) => {
    out.push({
      depth: 1,
      last: i === team.sessions.length - 1,
      parent: -1,
      kind: 'session',
      name: s.title,
      note: `nested session · ${s.state}`,
      hue: 0,
      working: false,
      failed: false,
    })
  })
  return out
}

/** Helper Desk's pixel crab, standing still, as a group at x, y (36 by 26). */
function crab(color: string, x: number, y: number): string {
  const span = (row: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => [from + i, row] as const)
  const body = [
    ...span(1, 3, 12), ...span(2, 3, 12), ...span(3, 3, 12), ...span(4, 1, 14), ...span(5, 1, 14), ...span(6, 3, 12), ...span(7, 3, 12),
    ...[4, 6, 9, 11].flatMap(c => [[c, 8] as const, [c, 9] as const]),
  ]
  const has = new Set(body.map(([a, b]) => `${a},${b}`))
  const ring = new Set<string>()
  for (const [a, b] of body) {
    for (const [c, d] of [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]]) if (!has.has(`${c},${d}`)) ring.add(`${c},${d}`)
  }
  // One path per colour, a run of pixels at a time: a full tree must stay under the Svg size limit.
  const paint = (cells: Array<readonly [number, number]>, fill: string) => {
    const sorted = [...cells].sort((p, q) => p[1] - q[1] || p[0] - q[0])
    let d = ''
    for (let i = 0; i < sorted.length; ) {
      const [a, b] = sorted[i]!
      let n = 1
      while (sorted[i + n]?.[1] === b && sorted[i + n]?.[0] === a + n) n += 1
      d += `M${a + 1} ${b + 2}h${n}v1h-${n}z`
      i += n
    }
    return `<path d="${d}" fill="${fill}"/>`
  }
  const outline = [...ring].map(k => [Number(k.split(',')[0]), Number(k.split(',')[1])] as const)
  const eyes = [[5, 3], [5, 4], [10, 3], [10, 4]] as const
  return `<g transform="translate(${x} ${y}) scale(2)" shape-rendering="crispEdges">${paint(outline, INK)}${paint(body, color)}${paint([...eyes], INK)}</g>`
}

const ROW_H = 40
const STEP = 30
const FONT = 'font-family="-apple-system, Segoe UI, Helvetica, Arial, sans-serif"'
const fit = (s: string, px: number, each: number) => {
  const chars = Array.from(s)
  const n = Math.max(4, Math.floor(px / each))
  return chars.length > n ? `${chars.slice(0, n - 1).join('')}…` : s
}

export const treeHeight = (rows: number) => ROW_H * (rows + 1)

/** The whole tree as one drawing: this chat on top, a line from each parent down to each child. */
export function treeSvg(rows: TreeRow[], width: number, band?: number): string {
  // `band` cuts out one 40px line of the tree (0 is "This chat"), so a button can sit beside it.
  const top0 = band === undefined ? 0 : ROW_H * band
  const high = band === undefined ? treeHeight(rows.length) : ROW_H
  const w = Math.max(220, Math.round(width))
  const mid = (i: number) => ROW_H * (i + 1) + ROW_H / 2
  const left = (depth: number) => depth * STEP
  const lines = rows
    .map((r, i) => {
      const px = left(r.depth - 1) + 18
      const from = r.parent < 0 ? ROW_H / 2 + 14 : mid(r.parent) + 13
      if (band !== undefined && (mid(i) < top0 || from > top0 + ROW_H)) return ''
      const color = r.kind === 'session' ? CLAY : AMBER
      const dash = r.kind === 'session' ? ' stroke-dasharray="4 4"' : ''
      // A working agent's line flows from parent to child, a quarter of a dash and its gap at each redraw: any faster
      // and the eye could no longer tell which way it goes.
      const flow = r.working ? ` ${travels(0.8, 8)}` : ''
      return `<path d="M${px} ${from}V${mid(i) - 8}Q${px} ${mid(i)} ${px + 8} ${mid(i)}H${left(r.depth)}" fill="none" stroke="${color}" stroke-width="2" stroke-opacity="0.75"${r.working ? ' stroke-dasharray="5 3"' : dash}${flow}/>`
    })
    .join('')
  const nodes = rows
    .map((r, i) => {
      if (band !== undefined && band !== i + 1) return ''
      const x = left(r.depth)
      const y = mid(i)
      const icon =
        r.kind === 'agent'
          ? (r.working ? orbit(x + 18, y, 18, AMBER) : '') + crab(HUES[r.hue % HUES.length]!, x, y - 14)
          : `<rect x="${x + 4}" y="${y - 12}" width="28" height="24" rx="6" fill="none" stroke="${CLAY}" stroke-width="2" stroke-dasharray="4 3"/>` +
            `<path d="${CLAUDE_PATH}" fill="${CLAY}" transform="translate(${x + 10} ${y - 8}) scale(0.67)"/>`
      const tx = x + 44
      return (
        icon +
        `<text x="${tx}" y="${y - 3}" ${FONT} font-size="13" font-weight="700" fill="${r.failed ? '#d1453b' : '#8f8d84'}">${esc(fit(r.name, w - tx, 7))}</text>` +
        `<text x="${tx}" y="${y + 12}" ${FONT} font-size="11" fill="${r.working ? AMBER : '#8f8d84'}">${esc(fit(r.note, w - tx, 6))}</text>`
      )
    })
    .join('')
  const top =
    `<path d="${CLAUDE_PATH}" fill="${CLAY}" transform="translate(6 ${ROW_H / 2 - 12})"/>` +
    `<text x="44" y="${ROW_H / 2 + 5}" ${FONT} font-size="13" font-weight="700" fill="${CLAY}">This chat</text>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${top0} ${w} ${high}" width="${w}" height="${high}">${lines}${band ? '' : top}${nodes}</svg>`
}
