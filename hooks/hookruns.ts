// Which hooks ran in this chat, read from the transcript's own records of them.
import type { Hooks } from '../types'

export const NO_HOOKS: Hooks = { sid: '', offset: 0, rows: [], recent: [] }

/** Records of one firing without a tool call id arrive within this long of each other. */
const SAME_MS = 2_000

type Line = {
  timestamp?: string
  subtype?: string
  toolUseID?: string
  hookCount?: number
  attachment?: { type?: string; hookEvent?: string; toolUseID?: string }
}

/**
 * Takes in more of the transcript. One firing of an event counts once, however many hooks answered it:
 * Stop by the engine's one summary line per turn end, a tool event by its tool call, any other by time.
 */
export function withHookRuns(cur: Hooks, text: string): Hooks {
  const rows = new Map(cur.rows.map(r => [r.event, r]))
  const recent = [...cur.recent]
  let changed = false
  for (const line of text.split('\n')) {
    if (!line.includes('"hook')) continue
    let row: Line
    try {
      row = JSON.parse(line) as Line
    } catch {
      continue
    }
    const a = row.attachment
    // A Stop firing's own records are skipped: its summary line stands for it.
    const event = a?.type?.startsWith('hook_') ? (a.hookEvent === 'Stop' ? undefined : a.hookEvent) : row.subtype === 'stop_hook_summary' && row.hookCount ? 'Stop' : undefined
    if (!event) continue
    const at = Date.parse(row.timestamp ?? '') || 0
    const id = (a ? a.toolUseID : row.toolUseID)?.replace(/-context$/, '') ?? ''
    const old = rows.get(event)
    let fired: boolean
    if (id.startsWith('toolu_')) {
      const key = `${event}:${id}`
      fired = !recent.includes(key)
      if (fired) recent.push(key)
    } else fired = !old || !a || at - old.at > SAME_MS
    rows.set(event, { event, count: (old?.count ?? 0) + (fired ? 1 : 0), at: Math.max(at, old?.at ?? 0) })
    changed = true
  }
  return changed ? { ...cur, rows: [...rows.values()], recent: recent.slice(-100) } : cur
}
