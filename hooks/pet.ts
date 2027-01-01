// The pixel pet on the Claude card: glowup's Clawd (hooks/pet-clawd.ts) drawn as one SVG per pose.
// Every frame of a pose sits in the picture once and CSS switches which one shows, so the markup of a
// pose never changes between redraws and the animation runs on without restarting (the locked method).
// The pose rules follow glowup's petPose (MIT, see pet-clawd.ts), fed from what this mod already sees.
// Pure: no `$`, no module state.
import { CLAWD, type PetAnim, type PetSheet } from './pet-clawd'

export type Pose =
  | 'idle' | 'walk' | 'working' | 'hop' | 'alert' | 'done' | 'sleep' | 'fail' | 'juggle'
  | 'pant' | 'pant-walk' | 'scrunch' | 'dance' | 'work-dance'

/** What Claude is doing, worded the way glowup groups tools. */
export type PetKind = 'read' | 'search' | 'edit' | 'shell' | 'agent' | 'plan' | 'think'

export type PetInput = {
  working: boolean
  kind?: PetKind
  /** A question or plan approval is waiting for the person. */
  needsYou: boolean
  lastTest?: { passed: boolean; at: number }
  doneAt?: number
  /** The to-do list was finished in the turn that just ended: the done moment is a dance. */
  allDone?: boolean
  /** The last thing that happened, for falling asleep. */
  actAt?: number
  /** Helpers working right now. */
  agents?: number
  compactAt?: number
  /** Share of the context window in use, 0 to 100. */
  ctx?: number
}

// glowup's timings (hooks/pets.ts).
export const HOP_MS = 1200
export const FAIL_MS = 1500
export const DONE_MS = 4000
export const SCRUNCH_MS = 1500
export const SLEEP_MS = 60_000
export const JUGGLE_AGENTS = 3
export const PANT_CTX = 80

export function petPose(p: PetInput, now: number): Pose {
  if (p.needsYou) return 'alert'
  const t = p.lastTest
  if (t && !t.passed && now - t.at <= FAIL_MS) return 'fail'
  if (t && t.passed && now - t.at <= HOP_MS) return 'hop'
  if (p.compactAt !== undefined && now - p.compactAt >= 0 && now - p.compactAt <= SCRUNCH_MS) return 'scrunch'
  if (!p.working && p.doneAt !== undefined && now - p.doneAt <= DONE_MS) return p.allDone ? 'dance' : 'done'
  if ((p.agents ?? 0) >= JUGGLE_AGENTS) return p.working && p.kind === 'agent' ? 'work-dance' : 'juggle'
  const tired = (p.ctx ?? 0) >= PANT_CTX
  // Typing while he writes code, runs commands or starts helpers; walking while he reads, searches or plans.
  if (p.working) return p.kind === 'edit' || p.kind === 'shell' || p.kind === 'agent' ? 'working' : tired ? 'pant-walk' : 'walk'
  if (p.actAt !== undefined && p.actAt > 0 && now - p.actAt >= SLEEP_MS) return 'sleep'
  return tired ? 'pant' : 'idle'
}

/** When the pose next changes on its own, so a timer can redraw then; null when only an event changes it. */
export function poseExpires(p: PetInput, now: number): number | null {
  const ends = [
    p.lastTest ? p.lastTest.at + (p.lastTest.passed ? HOP_MS : FAIL_MS) : 0,
    p.compactAt !== undefined ? p.compactAt + SCRUNCH_MS : 0,
    p.doneAt !== undefined ? p.doneAt + DONE_MS : 0,
    !p.working && p.actAt ? p.actAt + SLEEP_MS : 0,
  ].filter(t => t > now)
  return ends.length ? Math.min(...ends) + 1 : null
}

/** glowup's tool groups, from a tool name. */
export function kindOf(tool: string): PetKind {
  if (tool === 'Read' || tool === 'NotebookRead') return 'read'
  if (tool === 'Grep' || tool === 'Glob' || /search|fetch|find/i.test(tool)) return 'search'
  if (tool === 'Edit' || tool === 'Write' || tool === 'NotebookEdit' || tool === 'MultiEdit') return 'edit'
  if (tool === 'Bash' || tool === 'PowerShell') return 'shell'
  if (tool === 'Agent' || tool === 'Task') return 'agent'
  if (/plan|todo/i.test(tool)) return 'plan'
  return 'think'
}

/** A shell command that runs tests or a build, whose result makes the pet hop or flinch. */
export const isTestCommand = (cmd: string) =>
  /\b(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|check)|plugin\s+(?:test|validate)|pytest|jest|vitest|node\s+--test|go\s+test|cargo\s+test|dotnet\s+test|tsc\b)/i.test(cmd)

/** Tools that wait for the person. */
export const NEEDS_YOU = new Set(['AskUserQuestion', 'ExitPlanMode'])

type Step = { anim: string; frame: number; x: number; ms: number }

const LOOPS_BEFORE_VARIANT = 6
const WALK_PX = 6

// The timeline a pose plays, frame by frame. Idle mixes in its two variants now and then, as glowup does;
// a walk goes right and comes back with the sheet's own "-left" frames.
function timeline(sheet: PetSheet, pose: Pose): { steps: Step[]; loop: boolean } {
  const A = sheet.animations
  const play = (name: string, x = 0) => (A[name] ?? A.idle!).frames.map((f, i) => ({ anim: A[name] ? name : 'idle', frame: i, x, ms: f.ms }))
  if (pose === 'idle') {
    const idle = () => Array.from({ length: LOOPS_BEFORE_VARIANT }, () => play('idle')).flat()
    return { steps: [...idle(), ...play('idle2'), ...idle(), ...play('idle3')], loop: true }
  }
  if (pose === 'walk' || pose === 'pant-walk') {
    const steps: Step[] = []
    let x = 0
    const go = (name: string, sign: 1 | -1) => {
      const a = A[name]!
      while (sign > 0 ? x < WALK_PX : x > 0) {
        for (const [i, f] of a.frames.entries()) {
          steps.push({ anim: name, frame: i, x, ms: f.ms })
          x += f.dx ?? 0
          if (sign > 0 ? x >= WALK_PX : x <= 0) break
        }
      }
    }
    go(pose, 1)
    go(`${pose}-left`, -1)
    return { steps, loop: true }
  }
  const a: PetAnim = A[pose] ?? A.idle!
  return { steps: play(pose), loop: a.loop }
}

// One path per colour: the engine caps a picture's source, so runs of pixels become rectangles in one path.
function framePaths(px: string[], palette: Record<string, string>): string {
  const byColour = new Map<string, string>()
  px.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const c = row[x]!
      if (c === '.' || !palette[c]) { x++; continue }
      let end = x
      while (row[end + 1] === c) end++
      byColour.set(c, (byColour.get(c) ?? '') + `M${x} ${y}h${end - x + 1}v1h-${end - x + 1}z`)
      x = end + 1
    }
  })
  return [...byColour].map(([c, d]) => `<path d="${d}" fill="${palette[c]}"/>`).join('')
}

const ft = (n: number) => String(Math.round(n * 10000) / 10000)

/**
 * The pet in one pose, as SVG content (no <svg> wrapper) placed with its feet on `ground` and centred
 * on `cx`, `scale` screen units per pixel across and `tall` down. A looping pose repeats forever; a once
 * pose holds its last frame.
 */
export function petPose2Svg(pose: Pose, cx: number, ground: number, scale: number, sheet: PetSheet = CLAWD, tall: number = scale): string {
  const { steps, loop } = timeline(sheet, pose)
  const total = steps.reduce((t, s) => t + s.ms, 0)
  // Each distinct frame at each spot is drawn once; it shows during every step that uses it.
  const groups = new Map<string, { anim: string; frame: number; x: number; spans: [number, number][] }>()
  let at = 0
  for (const s of steps) {
    const key = `${s.anim}:${s.frame}:${s.x}`
    const g = groups.get(key) ?? { anim: s.anim, frame: s.frame, x: s.x, spans: [] }
    const last = g.spans[g.spans.length - 1]
    if (last && last[1] === at) last[1] = at + s.ms
    else g.spans.push([at, at + s.ms])
    groups.set(key, g)
    at += s.ms
  }
  // Standing poses sit dead centre on cx. Walking poses pace 0..WALK_PX, so their box is
  // widened by WALK_PX and centred, which keeps the pace swinging evenly around cx.
  const walks = steps.some(s => s.x !== 0)
  const left = cx - ((sheet.w + (walks ? WALK_PX : 0)) * scale) / 2
  const top = ground - sheet.h * tall
  const steady: string[] = []
  const body = [...groups.values()]
    .map((g, i) => {
      const values: string[] = []
      const times: number[] = []
      let shown = false
      const flip = (t: number, v: boolean) => {
        if (times.length && times[times.length - 1] === t / total) values[values.length - 1] = v ? 'visible' : 'hidden'
        else { times.push(t / total); values.push(v ? 'visible' : 'hidden') }
        shown = v
      }
      if (g.spans[0]![0] > 0) flip(0, false)
      for (const [s, e] of g.spans) {
        flip(s, true)
        if (e < total) flip(e, false)
      }
      const always = values.length === 1 && shown
      let anim = ''
      if (!always) {
        // Each value holds until the next step (step-end), and the last one to the end.
        const name = `li-${pose}-${i}`
        const at = (v: string) => [...times.filter((_, n) => values[n] === v).map(x => `${ft(x * 100)}%`), ...(values[values.length - 1] === v ? ['100%'] : [])]
        const steps = ['visible', 'hidden'].filter(v => at(v).length).map(v => `${at(v).join(',')}{visibility:${v}}`)
        steady.push(`@keyframes ${name}{${steps.join('')}}`)
        anim = ` style="animation:${name} ${ft(total / 1000)}s step-end ${loop ? 'infinite' : '1 forwards'}"`
      }
      const px = sheet.animations[g.anim]!.frames[g.frame]!.px
      return `<g visibility="${g.spans[0]![0] === 0 ? 'visible' : 'hidden'}" transform="translate(${ft(left + g.x * scale)} ${ft(top)}) scale(${scale}${tall === scale ? '' : ` ${tall}`})"${anim}>${framePaths(px, sheet.palette)}</g>`
    })
    .join('')
  return `<style>${steady.join('')}</style><g shape-rendering="crispEdges">${body}</g>`
}

/** Every pose the pet has, for tests and previews. */
export const POSES: Pose[] = ['idle', 'walk', 'working', 'hop', 'alert', 'done', 'sleep', 'fail', 'juggle', 'pant', 'pant-walk', 'scrunch', 'dance', 'work-dance']
