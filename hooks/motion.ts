// Everything that moves in the pane. The app plays no animation inside a mod's picture, by CSS or by SVG's own
// timing, so every picture is a still one: a drawing marks what moves, `stillAt` puts each mark where it stands at
// a given moment, and `ticker` has the pane drawn again while anything does move.
// A mark is written between two @ signs. `esc` takes those out of every text, so no name can look like one.

/** The pane is drawn again this often while something moves: the app takes ten redraws a second and no more. */
export const TICK_MS = 100

/** The attribute of an element that goes round (cx, cy), one whole turn in this many seconds. */
export const turns = (seconds: number, cx = 0, cy = 0) => `transform="rotate(@t${seconds}@ ${cx} ${cy})"`

/** The attribute of a dashed line whose dashes travel this far along it in this many seconds. */
export const travels = (seconds: number, far: number) => `stroke-dashoffset="@d${seconds},${far}@"`

/** Whether anything in the drawing moves. */
export const moves = (svg: string) => svg.includes('@')

/** The drawing as it stands at `now`. It follows from the clock alone, so a redraw carries on where the last one was. */
export const stillAt = (svg: string, now: number) =>
  svg.replace(/@([td])([\d.]+)(?:,([\d.]+))?@/g, (_, kind: string, seconds: string, far?: string) => {
    const gone = (now % (Number(seconds) * 1000)) / (Number(seconds) * 1000)
    return kind === 't' ? (360 * gone).toFixed(1) : (Number(far) * (1 - gone)).toFixed(2)
  })

type Timer = { cancel: () => void }

/**
 * The one timer behind all movement. Each draw that shows something moving asks for the next one, so it stops by
 * itself once nothing moves or the pane is no longer drawn, and there is never more than one wait.
 */
export function ticker() {
  let waiting: { timer: Timer; due: number } | undefined
  let fired: number | undefined
  // When the draw now under way was due, if the timer asked for it: the next one is counted from there.
  let beat: number | undefined
  return {
    /** Called as a draw starts: true when it was the timer that asked for it. */
    drawn(): boolean {
      beat = fired
      fired = undefined
      return beat !== undefined
    },
    /**
     * Asks for a draw `wait` ms after the one that began at `began`, less what drawing it has taken by `now`, so
     * draws keep their pace however long each takes. One already due by then is kept, unless it is long overdue
     * and so lost.
     */
    next(began: number, now: number, wait: number, after: (ms: number, fn: () => void) => Timer, redraw: () => void) {
      // A draw the timer asked for arrives a little late: counted from its due time, lateness does not add up.
      const from = beat !== undefined && began >= beat && began - beat < wait ? beat : began
      const due = from + wait
      if (waiting && waiting.due <= due && waiting.due > now - 1000) return
      waiting?.timer.cancel()
      const mine = { timer: undefined as unknown as Timer, due }
      waiting = mine
      mine.timer = after(Math.max(10, due - now), () => {
        if (waiting !== mine) return
        waiting = undefined
        fired = due
        redraw()
      })
    },
    /** True when the timer asked for a draw a while ago and none came: the pane was closed, or only out of sight. */
    stalled: (now: number) => fired !== undefined && now - fired > 2000,
    /** Whether a draw is on its way. */
    isRunning: () => waiting !== undefined,
  }
}
