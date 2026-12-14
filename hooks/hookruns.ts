// Which hooks ran in this chat, read from the transcript's own records of them.
import type { Hooks } from '../types'

export const NO_HOOKS: Hooks = { sid: '', offset: 0, rows: [], recent: [] }

/** Records of one firing without a tool call id arrive within this long of each other. */
const SAME_MS = 2_000

/** The hooks the person's settings configure, as settings.json spells them. */
export type Configured = Record<string, Array<{ matcher?: string; hooks?: Array<{ type?: string; command?: string }> }> | undefined>

/** A hook's own name: its script's file name, else the program it runs. */
export function hookTitle(command: string): string {
  const script = /([^\/\\\s"']+)\.(?:sh|bash|ps1|cmd|bat|py|js|mjs|cjs|ts)(?=["'\s]|$)/i.exec(command)
  return script?.[1] ?? command.trim().split(/\s+/)[0]!.split(/[\\/]/).pop()!
}

function matches(matcher: string | undefined, subject: string): boolean {
  if (!matcher || matcher === '*') return true
  // A record that does not say what it fired for cannot vouch for a hook that asks.
  if (!subject) return false
  try {
    return new RegExp(`^(?:${matcher})$`).test(subject)
  } catch {
    return false
  }
}

/**
 * Who answered a record. The transcript mostly hides the command, so the name comes from the settings
 * hooks whose matcher fits it: every one of those runs. A record under a mod's event name is a mod's.
 */
function answered(configured: Configured, event: string, hookName: string, command: string): string[] {
  if (/\s|[\\/]/.test(command) && !command.startsWith('command hook')) return [hookTitle(command)]
  if (/^[a-z]+\.[a-z.]+$/i.test(hookName) && hookName[0] === hookName[0]!.toLowerCase()) return ['mod hook']
  const subject = hookName.includes(':') ? hookName.slice(hookName.indexOf(':') + 1) : ''
  const names = (configured[event] ?? [])
    .filter(group => matches(group.matcher, subject))
    .flatMap(group => group.hooks ?? [])
    .map(h => (h.command ? hookTitle(h.command) : `${h.type ?? 'unnamed'} hook`))
  if (names.length) return [...new Set(names)]
  // Settings hooks for the event that this record cannot pick between are named by its fuller records.
  return !subject && configured[event]?.length ? [] : ['plugin hook']
}

type Line = {
  timestamp?: string
  subtype?: string
  toolUseID?: string
  hookCount?: number
  attachment?: { type?: string; hookEvent?: string; hookName?: string; command?: string; toolUseID?: string }
}

/**
 * Takes in more of the transcript. A hook counts once per firing of its event, however many records it left:
 * Stop by the engine's one summary line per turn end, a tool event by its tool call, any other by time.
 */
export function withHookRuns(cur: Hooks, text: string, configured: Configured = {}): Hooks {
  const rows = new Map(cur.rows.map(r => [`${r.event}:${r.name}`, r]))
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
    for (const name of answered(configured, event, a?.hookName ?? '', a?.command ?? '')) {
      const old = rows.get(`${event}:${name}`)
      let fired: boolean
      if (id.startsWith('toolu_')) {
        const key = `${event}:${name}:${id}`
        fired = !recent.includes(key)
        if (fired) recent.push(key)
      } else fired = !old || !a || at - old.at > SAME_MS
      rows.set(`${event}:${name}`, { event, name, count: (old?.count ?? 0) + (fired ? 1 : 0), at: Math.max(at, old?.at ?? 0) })
      changed = true
    }
  }
  return changed ? { ...cur, rows: [...rows.values()], recent: recent.slice(-300) } : cur
}
