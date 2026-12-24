// The Graphify box: the folder's own knowledge graph (graphify-out/graph.json), drawn small. No engine calls.
import type { GraphView } from '../types'
import { esc } from './art'

export const NO_GRAPH: GraphView = { nodes: 0, links: 0, top: [], edges: [], mtime: 0 }
/** A bigger graph file is not drawn. Above 4 MB it is read in pieces, the engine's limit for one read. */
export const MAX_GRAPH_BYTES = 24 * 1024 * 1024
export const READ_BYTES = 4 * 1024 * 1024
/** The most nodes and links drawn: the best connected, so a large graph stays quick. */
const SHOWN = 150
// With fewer communities than this, none of them is "in the middle".
const MIDDLE_FROM = 5
// And the groups round the middle one are drawn in toward it by this much.
const DRAW_IN = 0.86
const SHOWN_LINKS = 900
/** How tight each cluster is drawn about its middle: the room this frees is where the titles go. */
const GATHER = 0.84
/** Raise when the drawing changes, so a picture kept from an older version is worked out again. */
export const LAYOUT = 6
/** From one light on a link to the next, in pixels. */
const GLOW = 46
// The colours of graphify's own graph.html, one per community.
const COLORS = ['#4E79A7', '#F28E2B', '#E15759', '#76B7B2', '#59A14F', '#EDC948', '#B07AA1', '#FF9DA7', '#9C755F', '#BAB0AC']

/** Spreads the nodes: linked ones pull together, all push apart. Same input, same picture. */
function spread(n: number, edges: Array<[number, number]>): Array<[number, number]> {
  const x = new Float64Array(n)
  const y = new Float64Array(n)
  const dx = new Float64Array(n)
  const dy = new Float64Array(n)
  for (let i = 0; i < n; i += 1) {
    const turn = i * 2.399963
    const far = Math.sqrt((i + 0.5) / n)
    x[i] = Math.cos(turn) * far
    y[i] = Math.sin(turn) * far
  }
  const gap = 1.6 / Math.sqrt(n || 1)
  const rounds = 120
  for (let step = 0; step < rounds; step += 1) {
    dx.fill(0)
    dy.fill(0)
    for (let i = 0; i < n; i += 1)
      for (let j = i + 1; j < n; j += 1) {
        const ax = x[i]! - x[j]!
        const ay = y[i]! - y[j]!
        const push = (gap * gap) / (ax * ax + ay * ay + 1e-4)
        dx[i]! += ax * push
        dy[i]! += ay * push
        dx[j]! -= ax * push
        dy[j]! -= ay * push
      }
    for (const [a, b] of edges) {
      const ax = x[a]! - x[b]!
      const ay = y[a]! - y[b]!
      const pull = (Math.sqrt(ax * ax + ay * ay) / gap) * 0.3
      dx[a]! -= ax * pull
      dy[a]! -= ay * pull
      dx[b]! += ax * pull
      dy[b]! += ay * pull
    }
    const most = 0.15 * (1 - step / rounds) + 0.005
    for (let i = 0; i < n; i += 1) {
      // A pull to the middle keeps unlinked nodes close.
      const mx = dx[i]! - x[i]! * 0.3
      const my = dy[i]! - y[i]! * 0.3
      const len = Math.sqrt(mx * mx + my * my) || 1
      const move = Math.min(len, most)
      x[i]! += (mx / len) * move
      y[i]! += (my / len) * move
    }
  }
  return Array.from({ length: n }, (_, i) => [x[i]!, y[i]!])
}

/** Each community as its own round cluster, linked clusters near each other, the whole wider than tall. */
/** The community with the most links to other ones, when there are enough of them for one to sit in the middle. */
function hubOf(groups: number[], edges: Array<[number, number]>): number | undefined {
  if (new Set(groups).size < MIDDLE_FROM) return undefined
  const out = new Map<number, number>()
  for (const [a, b] of edges) {
    const p = groups[a]!
    const q = groups[b]!
    if (p === q) continue
    out.set(p, (out.get(p) ?? 0) + 1)
    out.set(q, (out.get(q) ?? 0) + 1)
  }
  return [...out].sort((a, b) => b[1] - a[1])[0]?.[0]
}

/** Eases every cluster but the first toward an even share of the way round it, keeping their order. */
function surround(cx: number[], cy: number[]) {
  // Angles are read as if the box were as tall as it is wide.
  const others = cx
    .map((x, c) => ({ c, turn: Math.atan2(cy[c]! * 2, x), far: Math.hypot(x, cy[c]! * 2) }))
    .slice(1)
    .sort((a, b) => a.turn - b.turn)
  const share = (Math.PI * 2) / others.length
  const off = others.map((o, i) => o.turn - i * share)
  const start = Math.atan2(off.reduce((sum, a) => sum + Math.sin(a), 0), off.reduce((sum, a) => sum + Math.cos(a), 0))
  others.forEach((o, i) => {
    const gap = start + i * share - o.turn
    const turn = o.turn + Math.atan2(Math.sin(gap), Math.cos(gap)) * 0.08
    cx[o.c] = Math.cos(turn) * o.far
    cy[o.c] = (Math.sin(turn) * o.far) / 2
  })
}

function layout(groups: number[], edges: Array<[number, number]>): Array<[number, number]> {
  const hub = hubOf(groups, edges)
  const clusters = [...new Set(groups)].map(group => groups.flatMap((g, i) => (g === group ? [i] : []))).sort((a, b) => Number(groups[b[0]!] === hub) - Number(groups[a[0]!] === hub) || b.length - a.length)
  const of: number[] = []
  const local: number[] = []
  clusters.forEach((members, c) =>
    members.forEach((i, j) => {
      of[i] = c
      local[i] = j
    }),
  )
  const within: Array<Array<[number, number]>> = clusters.map(() => [])
  const across = new Map<number, number>()
  const count = clusters.length
  for (const [a, b] of edges) {
    const p = of[a]!
    const q = of[b]!
    if (p === q) within[p]!.push([local[a]!, local[b]!])
    else {
      const key = Math.min(p, q) * count + Math.max(p, q)
      across.set(key, (across.get(key) ?? 0) + 1)
    }
  }
  // Area follows the number of nodes, so every cluster is as dense as the next.
  const radius = clusters.map(members => Math.sqrt(members.length))
  const cx = radius.map((_, c) => Math.cos(c * 2.399963) * Math.sqrt(c) * 4)
  const cy = radius.map((_, c) => Math.sin(c * 2.399963) * Math.sqrt(c) * 2)
  const ties = [...across].map(([key, links]) => {
    const p = Math.floor(key / count)
    const q = key % count
    return [p, q, Math.min(1, links / Math.sqrt(clusters[p]!.length * clusters[q]!.length))] as const
  })
  const rounds = 300
  for (let step = 0; step < rounds; step += 1) {
    const cool = 1 - step / rounds
    for (const [p, q, strength] of ties) {
      const ax = (cx[q]! - cx[p]!) * 0.04 * strength * cool
      const ay = (cy[q]! - cy[p]!) * 0.04 * strength * cool
      cx[p]! += ax
      cy[p]! += ay
      cx[q]! -= ax
      cy[q]! -= ay
    }
    for (let c = 0; c < count; c += 1) {
      // Pulled in harder from above and below than from the sides: the box is wide.
      cx[c]! -= cx[c]! * 0.006 * cool
      cy[c]! -= cy[c]! * 0.11 * cool
    }
    if (hub !== undefined) surround(cx, cy)
    // No two clusters on top of each other. The smaller one gives way.
    for (let p = 0; p < count; p += 1)
      for (let q = p + 1; q < count; q += 1) {
        const ax = cx[q]! - cx[p]!
        const ay = cy[q]! - cy[p]!
        const d = Math.sqrt(ax * ax + ay * ay) || 0.01
        const need = radius[p]! + radius[q]! + 0.9
        if (d >= need) continue
        const push = (need - d) / d
        const share = radius[q]! / (radius[p]! + radius[q]!)
        cx[p]! -= ax * push * share
        cy[p]! -= ay * push * share
        cx[q]! += ax * push * (1 - share)
        cy[q]! += ay * push * (1 - share)
      }
    if (hub !== undefined) {
      const [mx, my] = [cx[0]!, cy[0]!]
      for (let c = 0; c < count; c += 1) {
        cx[c]! -= mx
        cy[c]! -= my
      }
    }
  }
  const inside = clusters.map((members, c) => {
    const spots = spread(members.length, within[c]!)
    const mx = spots.reduce((sum, p) => sum + p[0], 0) / spots.length
    const my = spots.reduce((sum, p) => sum + p[1], 0) / spots.length
    // Sized by all but the outermost tenth, and those are pulled in: one loose node must not shrink its cluster.
    const reach = spots.map(p => Math.hypot(p[0] - mx, p[1] - my)).sort((a, b) => a - b)
    const far = reach[Math.floor((reach.length - 1) * 0.9)] || reach[reach.length - 1] || 1
    return spots.map(p => {
      const out = Math.hypot(p[0] - mx, p[1] - my)
      const by = (out > far * 1.1 ? (far * 1.1) / out : 1) / far
      return [(p[0] - mx) * by * radius[c]!, (p[1] - my) * by * radius[c]!] as const
    })
  })
  const round = (v: number) => Math.round(v * 1000) / 1000
  return groups.map((_, i) => [round(cx[of[i]!]! + inside[of[i]!]![local[i]!]![0]), round(cy[of[i]!]! + inside[of[i]!]![local[i]!]![1])])
}

/**
 * Which nodes to draw. A large graph's best connected nodes can come from dozens of communities, which reads as confetti,
 * so only the most linked communities are drawn: as many as there are colours, none taking more than its share.
 */
function choose<T extends { group: number; degree: number }>(ranked: T[]) {
  const weight = new Map<number, number>()
  for (const n of ranked) weight.set(n.group, (weight.get(n.group) ?? 0) + n.degree)
  if (ranked.length <= SHOWN || weight.size <= COLORS.length) return { best: ranked.slice(0, SHOWN), picked: 0 }
  const groups = new Set([...weight].sort((a, b) => b[1] - a[1]).slice(0, COLORS.length).map(([group]) => group))
  const share = Math.ceil((SHOWN / groups.size) * 1.8)
  const had = new Map<number, number>()
  const best = ranked.filter(n => {
    if (!groups.has(n.group) || (had.get(n.group) ?? 0) >= share) return false
    had.set(n.group, (had.get(n.group) ?? 0) + 1)
    return true
  })
  return { best: best.slice(0, SHOWN), picked: groups.size }
}

/** The best connected nodes of a node-link graph, the links among them and where each sits. Null when it is not a graph. */
export function readGraph(text: string, mtime: number, names: Record<string, string> = {}): GraphView | null {
  let json: { nodes?: unknown; links?: unknown; edges?: unknown }
  try {
    json = JSON.parse(text)
  } catch {
    return null
  }
  const nodes = Array.isArray(json?.nodes) ? (json.nodes as Array<Record<string, unknown> | null>) : []
  const raw = Array.isArray(json?.links) ? json.links : Array.isArray(json?.edges) ? json.edges : []
  if (!nodes.length) return null
  const links = (raw as Array<Record<string, unknown> | null>).map(l => [String(l?.source ?? ''), String(l?.target ?? '')] as const)
  const degree = new Map<string, number>()
  for (const [a, b] of links) {
    degree.set(a, (degree.get(a) ?? 0) + 1)
    degree.set(b, (degree.get(b) ?? 0) + 1)
  }
  const all = nodes
    .map(n => {
      const id = String(n?.id ?? '')
      const group = Number(n?.community) || 0
      const community = String(n?.community_name ?? names[String(group)] ?? `community ${group}`).slice(0, 40)
      return { id, label: String(n?.label ?? n?.id ?? '').slice(0, 40), group, community, degree: degree.get(id) ?? 0 }
    })
    .sort((a, b) => b.degree - a.degree)
  const { best, picked } = choose(all)
  // A node with no link among those drawn floats far out and pushes the rest off centre.
  const chosen = new Set(best.map(n => n.id))
  const joined = new Set(links.filter(([a, b]) => a !== b && chosen.has(a) && chosen.has(b)).flat())
  const shown = joined.size ? best.filter(n => joined.has(n.id)) : best
  const at = new Map(shown.map((n, i) => [n.id, i]))
  const edges = new Map<string, [number, number]>()
  for (const [a, b] of links) {
    const i = at.get(a)
    const j = at.get(b)
    if (i !== undefined && j !== undefined && i !== j) edges.set(`${Math.min(i, j)}-${Math.max(i, j)}`, [i, j])
  }
  const kept = [...edges.values()].slice(0, SHOWN_LINKS)
  const spots = layout(shown.map(n => n.group), kept)
  return {
    nodes: nodes.length,
    links: links.length,
    top: shown.map(({ label, group, community, degree: d }, i) => ({ label, group, community, degree: d, x: spots[i]![0], y: spots[i]![1] })),
    edges: kept,
    mtime,
    layout: LAYOUT,
    picked,
  }
}

export const GRAPH_H = 240
const PAD_X = 30
const PAD_Y = 24
/** How far one direction may be stretched past the other to use the room. */
const STRETCH = 1.5
/** The height of a title's line. */
const TITLE = 12
/** How much a title is held to the outer side of its community. */
const OUTWARD = 70
/** How many times, and by how many pixels, two communities are eased apart to clear a title. */
const NUDGES = 3
const NUDGE = 12
/** A title with another community this close straight above or below it would be read as that one's. */
const SHADOW = 24
/** The clear space a title tries to keep from the next one. */
const APART = 36

type Spot = { x: number; y: number; r: number }

/** Pushes dots off each other, then puts the drawing back exactly in the middle. */
function apart(spots: Spot[], w: number) {
  for (let pass = 0; pass < 40; pass += 1) {
    let moved = false
    for (let i = 0; i < spots.length; i += 1)
      for (let j = i + 1; j < spots.length; j += 1) {
        const p = spots[i]!
        const q = spots[j]!
        const need = p.r + q.r + 2
        const ax = q.x - p.x
        const ay = q.y - p.y
        if (Math.abs(ax) >= need || Math.abs(ay) >= need) continue
        const d = Math.hypot(ax, ay)
        if (d >= need) continue
        // Two dots in one place part along a direction of their own.
        const ux = d ? ax / d : Math.cos(j * 2.399963)
        const uy = d ? ay / d : Math.sin(j * 2.399963)
        const by = (need - d) / 2
        p.x -= ux * by
        p.y -= uy * by
        q.x += ux * by
        q.y += uy * by
        moved = true
      }
    for (const p of spots) {
      p.x = Math.min(w - PAD_X / 2, Math.max(PAD_X / 2, p.x))
      p.y = Math.min(GRAPH_H - PAD_Y / 2, Math.max(PAD_Y / 2, p.y))
    }
    if (!moved) break
  }
  if (!spots.length) return
  const shiftX = (w - Math.min(...spots.map(p => p.x - p.r)) - Math.max(...spots.map(p => p.x + p.r))) / 2
  const shiftY = (GRAPH_H - Math.min(...spots.map(p => p.y - p.r)) - Math.max(...spots.map(p => p.y + p.r))) / 2
  for (const p of spots) {
    p.x += shiftX
    p.y += shiftY
  }
}

/** How many of these lines pass through the box. Written flat: it runs for every place a title is tried. */
function crossings(lines: Array<readonly [number, number, number, number]>, left: number, top: number, right: number, bottom: number) {
  let count = 0
  for (let i = 0; i < lines.length; i += 1) {
    const [x0, y0, x1, y1] = lines[i]!
    if ((x0 < left && x1 < left) || (x0 > right && x1 > right) || (y0 < top && y1 < top) || (y0 > bottom && y1 > bottom)) continue
    // Its ends are not both off one side, so it misses only when all four corners lie on one side of it.
    const dx = x1 - x0
    const dy = y1 - y0
    const a = dx * (top - y0) - dy * (left - x0)
    const b = dx * (top - y0) - dy * (right - x0)
    const c = dx * (bottom - y0) - dy * (left - x0)
    const d = dx * (bottom - y0) - dy * (right - x0)
    if ((a > 0 && b > 0 && c > 0 && d > 0) || (a < 0 && b < 0 && c < 0 && d < 0)) continue
    count += 1
  }
  return count
}

/** `beside` is the community a title is still too close above or below, when there is one. */
type Title = { group: number; text: string; x: number; y: number; wide: number; beside?: number }

/**
 * A title beside each community: never on another title, on no dot wherever there is room, and across as few links as can be.
 */
function titlesFor(view: GraphView, spots: Spot[], w: number, twice = false): Title[] {
  const members = new Map<number, number[]>()
  view.top.forEach((n, i) => members.set(n.group, [...(members.get(n.group) ?? []), i]))
  const lines = view.edges.map(([a, b]) => [spots[a]!.x, spots[a]!.y, spots[b]!.x, spots[b]!.y] as const)
  const placed: Title[] = []
  // The smallest first: they have the fewest places that still read as theirs.
  const clusters = [...members].sort((a, b) => b[1].length - a[1].length).slice(0, COLORS.length).reverse()
  // Twice round: the second time each title is placed again knowing where all the others are.
  for (const [group, ids] of twice ? [...clusters, ...clusters] : clusters) {
    const old = placed.findIndex(o => o.group === group)
    if (old >= 0) placed.splice(old, 1)
    const name = view.top[ids[0]!]!.community
    const text = name.length > 26 ? `${Array.from(name).slice(0, 25).join('')}…` : name
    const wide = text.length * 5.6 + 4
    const own = ids.map(i => spots[i]!)
    const mx = own.reduce((sum, p) => sum + p.x, 0) / own.length
    const my = own.reduce((sum, p) => sum + p.y, 0) / own.length
    const out = Math.hypot(mx - w / 2, my - GRAPH_H / 2) || 1
    const ox = (mx - w / 2) / out
    const oy = (my - GRAPH_H / 2) / out
    const reach = 36
    const left = Math.max(1, Math.min(...own.map(p => p.x)) - wide - reach)
    const right = Math.min(w - wide - 1, Math.max(...own.map(p => p.x)) + reach)
    const top = Math.max(1, Math.min(...own.map(p => p.y)) - TITLE - reach)
    const bottom = Math.min(GRAPH_H - TITLE - 1, Math.max(...own.map(p => p.y)) + reach)
    let best: { x: number; y: number; cost: number; beside?: number } | null = null
    // Only links that reach the searched patch can cross a title put there.
    const close = lines.filter(([x0, y0, x1, y1]) => Math.max(x0, x1) >= left && Math.min(x0, x1) <= right + wide && Math.max(y0, y1) >= top && Math.min(y0, y1) <= bottom + TITLE)
    for (let y = top; y <= bottom; y += 6)
      for (let x = left; x <= right; x += 6) {
        if (placed.some(o => x < o.x + o.wide + 3 && x + wide + 3 > o.x && y < o.y + TITLE && y + TITLE > o.y)) continue
        let near = Infinity
        let next = Infinity
        let covered = 0
        let shadow = Infinity
        let under = group
        for (let i = 0; i < spots.length; i += 1) {
          const p = spots[i]!
          const ax = p.x < x ? x - p.x : p.x > x + wide ? p.x - x - wide : 0
          const ay = p.y < y ? y - p.y : p.y > y + TITLE ? p.y - y - TITLE : 0
          const far = Math.sqrt(ax * ax + ay * ay) - p.r
          if (far < 1) covered += 1
          if (view.top[i]!.group === group) near = Math.min(near, far)
          else {
            next = Math.min(next, far)
            if (ax - p.r < 6 && ay - p.r < shadow) {
              shadow = ay - p.r
              under = view.top[i]!.group
            }
          }
        }
        // A title nearer another community than its own would be read as that one's.
        let cost = covered * 1000 + (next < near + 10 ? 160 : 0) + near * 4.5 + (shadow < SHADOW ? 300 + (SHADOW - shadow) * 12 : 0)
        // 0 on the side facing out of the drawing, up to twice this on the side facing in.
        const tx = x + wide / 2 - mx
        const ty = y + TITLE / 2 - my
        cost += (1 - (tx * ox + ty * oy) / (Math.hypot(tx, ty) || 1)) * OUTWARD
        for (const o of placed) {
          const gap = Math.hypot(Math.max(o.x - x - wide, x - o.x - o.wide, 0), Math.max(Math.abs(o.y - y) - TITLE, 0))
          if (gap < APART) cost += (APART - gap) * 4
        }
        // Links are counted last, only for a place that could still win.
        if (best && cost >= best.cost) continue
        const total = cost + crossings(close, x, y, x + wide, y + TITLE) * 3
        if (!best || total < best.cost) best = { x, y, cost: total, beside: shadow < SHADOW ? under : undefined }
      }
    if (best) placed.push({ group, text, x: best.x, y: best.y, wide, beside: best.beside })
  }
  return placed
}

let last: { key: string; svg: string } | null = null

/**
 * Places the titles. Where one can only sit above or below another community, just those two are eased apart and it is
 * placed again, so the rest of the drawing keeps its own spacing. The clearest round is kept.
 */
function clearTitles(view: GraphView, spots: Spot[], w: number): Title[] {
  let kept: { titles: Title[]; at: Array<[number, number]>; bad: number } | null = null
  for (let round = 0; round < NUDGES; round += 1) {
    const titles = titlesFor(view, spots, w)
    const bad = titles.filter(o => o.beside !== undefined)
    if (!kept || bad.length < kept.bad) kept = { titles, at: spots.map(p => [p.x, p.y]), bad: bad.length }
    if (!bad.length) break
    for (const o of bad) {
      const own = spots.filter((_, i) => view.top[i]!.group === o.group)
      const other = spots.filter((_, i) => view.top[i]!.group === o.beside)
      const mid = (of: 'x' | 'y', list: Spot[]) => list.reduce((sum, p) => sum + p[of], 0) / list.length
      const ax = mid('x', own) - mid('x', other)
      const ay = mid('y', own) - mid('y', other)
      const d = Math.hypot(ax, ay) || 1
      for (const [list, way] of [[own, 1], [other, -1]] as const)
        for (const p of list) {
          p.x += (ax / d) * way * NUDGE
          p.y += (ay / d) * way * NUDGE
        }
    }
    apart(spots, w)
  }
  kept!.at.forEach(([x, y], i) => Object.assign(spots[i]!, { x, y }))
  // Placed once more knowing where all the others are, unless that leaves more of them beside another community.
  const again = titlesFor(view, spots, w, true)
  return again.filter(o => o.beside !== undefined).length > kept!.bad ? kept!.titles : again
}

/** The graph fitted to the box, a title by each community. Pointing at a node shows its name. */
export function graphSvg(view: GraphView, width: number): string {
  // The pane is drawn often and the graph seldom changes, so the last drawing is kept.
  const key = JSON.stringify([width, view])
  if (last?.key !== key) last = { key, svg: drawGraph(view, width) }
  return last.svg
}

function drawGraph(view: GraphView, width: number): string {
  const w = Math.max(220, Math.round(width))
  const xs = view.top.map(n => n.x)
  const ys = view.top.map(n => n.y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const fitX = x1 > x0 ? (w - 2 * PAD_X) / (x1 - x0) : Infinity
  const fitY = y1 > y0 ? (GRAPH_H - 2 * PAD_Y) / (y1 - y0) : Infinity
  const fit = Math.min(fitX, fitY)
  const scale = (own: number) => (Number.isFinite(fit) ? Math.min(own, fit * STRETCH) : 0)
  const big = view.top.length > 40
  const spots: Spot[] = view.top.map(n => ({
    x: w / 2 + (n.x - (x0 + x1) / 2) * scale(fitX),
    y: GRAPH_H / 2 + (n.y - (y0 + y1) / 2) * scale(fitY),
    r: big ? Math.min(7, 2.2 + Math.sqrt(n.degree) / 2) : Math.min(11, 5 + Math.sqrt(n.degree)),
  }))
  // Each cluster is drawn in toward its own middle, leaving clear bands between them.
  const span = (axis: 'x' | 'y') => [Math.min(...spots.map(p => p[axis])), Math.max(...spots.map(p => p[axis]))] as const
  const before = { x: span('x'), y: span('y') }
  for (const group of new Set(view.top.map(n => n.group))) {
    const own = spots.filter((_, i) => view.top[i]!.group === group)
    const mx = own.reduce((sum, p) => sum + p.x, 0) / own.length
    const my = own.reduce((sum, p) => sum + p.y, 0) / own.length
    for (const p of own) {
      p.x = mx + (p.x - mx) * GATHER
      p.y = my + (p.y - my) * GATHER
    }
  }
  // Then the whole is opened out to the width and height it had.
  for (const axis of ['x', 'y'] as const) {
    const [lo, hi] = span(axis)
    const [from, to] = before[axis]
    if (hi > lo) for (const p of spots) p[axis] = from + ((p[axis] - lo) / (hi - lo)) * (to - from)
  }
  const hub = hubOf(view.top.map(n => n.group), view.edges)
  if (hub !== undefined) {
    const groups = [...new Set(view.top.map(n => n.group))].map(group => ({ group, own: spots.filter((_, i) => view.top[i]!.group === group) }))
    for (const [axis, size, pad] of [['x', w, PAD_X], ['y', GRAPH_H, PAD_Y]] as const) {
      const mids = groups.map(g => g.own.reduce((sum, p) => sum + p[axis], 0) / g.own.length)
      const at = mids[groups.findIndex(g => g.group === hub)]!
      const [lo, hi] = span(axis)
      // Groups move whole, so their shapes hold: each side of the hub is opened out to its own edge.
      const below = Math.min(...mids)
      const above = Math.max(...mids)
      const down = at > below ? (size / 2 - pad - (below - lo)) / (at - below) : 0
      const up = above > at ? (size / 2 - pad - (hi - above)) / (above - at) : 0
      groups.forEach((g, i) => {
        const mid = mids[i]!
        const by = size / 2 + (mid - at) * Math.max(0, mid < at ? down : up) * DRAW_IN - mid
        for (const p of g.own) p[axis] += by
      })
    }
  }
  apart(spots, w)
  const titles = clearTitles(view, spots, w)
  // One colour per community, the one graphify's page gives it where no other drawn community has it.
  const hue = new Map<number, string>()
  for (const { group } of view.top) {
    if (hue.has(group)) continue
    const own = COLORS[Math.abs(group) % COLORS.length]!
    const used = new Set(hue.values())
    hue.set(group, used.has(own) ? (COLORS.find(c => !used.has(c)) ?? own) : own)
  }
  const color = (group: number) => hue.get(group)!
  // One path per colour keeps the picture small however many links there are. Links between communities stay faint.
  const paths = new Map<string, { stroke: string; own: boolean; d: string }>()
  for (const [a, b] of view.edges) {
    const p = spots[a]
    const q = spots[b]
    if (!p || !q) continue
    const stroke = color(view.top[a]!.group)
    const own = view.top[a]!.group === view.top[b]!.group
    const path = paths.get(`${own}${stroke}`) ?? { stroke, own, d: '' }
    path.d += `M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${q.x.toFixed(1)} ${q.y.toFixed(1)}`
    paths.set(`${own}${stroke}`, path)
  }
  // The wide soft dash is left off a very large drawing: an Svg over 131,072 characters is refused.
  const halo = [...paths.values()].reduce((sum, p) => sum + p.d.length, 0) < 20000
  const lines = [...paths.values()]
    .sort((a, b) => Number(a.own) - Number(b.own))
    .map(({ stroke, own, d }) => {
      // Over each link, a soft light that travels from its source to its target: a wide faint dash under a fine one.
      // Both move one whole gap a turn, so the loop has no seam.
      const light = (wide: number, seen: number) =>
        `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${wide}" stroke-opacity="${seen}" stroke-linecap="round" stroke-dasharray="2 ${GLOW - 2}"><animate attributeName="stroke-dashoffset" from="${GLOW}" to="0" dur="${own ? 2.6 : 4.2}s" repeatCount="indefinite"/></path>`
      return (
        `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${own ? 1.1 : 0.8}" stroke-opacity="${own ? 0.65 : 0.28}"/>` +
        (halo ? light(own ? 5 : 4, own ? 0.2 : 0.14) : '') +
        light(own ? 2 : 1.6, own ? 0.9 : 0.6)
      )
    })
    .join('')
  const font = 'font-family="-apple-system, Segoe UI, Arial, sans-serif"'
  const dots = view.top
    .map((n, i) => `<circle cx="${spots[i]!.x.toFixed(1)}" cy="${spots[i]!.y.toFixed(1)}" r="${spots[i]!.r.toFixed(1)}" fill="${color(n.group)}"/>`)
    .join('')
  // A title that could still be taken for a neighbour's, or sits away from its dots, is tied to the nearest of them.
  const tie = (o: Title) => {
    const ends = spots
      .filter((_, i) => view.top[i]!.group === o.group)
      .map(p => {
        const x = Math.max(o.x, Math.min(p.x, o.x + o.wide))
        const y = Math.max(o.y, Math.min(p.y, o.y + TITLE))
        return { p, x, y, gap: Math.hypot(p.x - x, p.y - y) }
      })
      .sort((a, b) => a.gap - b.gap)[0]!
    if (ends.gap - ends.p.r < (o.beside === undefined ? 14 : 4)) return ''
    return `<path d="M${ends.x.toFixed(1)} ${ends.y.toFixed(1)}L${ends.p.x.toFixed(1)} ${ends.p.y.toFixed(1)}" stroke="${color(o.group)}" stroke-width="1" stroke-dasharray="2 2"/>`
  }
  const names = titles
    .map(
      o =>
        tie(o) +
        `<text class="name" x="${(o.x + o.wide / 2).toFixed(1)}" y="${(o.y + 9.5).toFixed(1)}" text-anchor="middle" ${font} font-size="10.5" font-weight="600" fill="${color(o.group)}" stroke="#1f1e1d" stroke-width="2.5" paint-order="stroke" stroke-linejoin="round">${esc(o.text)}</text>`,
    )
    .join('')
  // Drawn last, so the name shown under the pointer is above everything. A wider unseen ring is easier to point at.
  const hovers = view.top
    .map((n, i) => {
      const p = spots[i]!
      const said = `${n.label} · ${n.community} · ${n.degree} links`
      const half = Math.min(w / 2, said.length * 2.9)
      const tx = Math.min(w - half, Math.max(half, p.x))
      return (
        `<g class="n"><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${Math.max(6, p.r + 2).toFixed(1)}" fill="transparent" stroke="${color(n.group)}"/>` +
        `<text x="${tx.toFixed(1)}" y="${Math.max(11, p.y - p.r - 5).toFixed(1)}" text-anchor="middle" ${font} font-size="11" font-weight="600" fill="#ffffff" stroke="#1f1e1d" stroke-width="3" paint-order="stroke">${esc(said)}</text></g>`
      )
    })
    .join('')
  const style = '<style>.n circle{stroke-opacity:0;stroke-width:2}.n text{opacity:0;pointer-events:none}.n:hover circle{stroke-opacity:1}.n:hover text{opacity:1}</style>'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${GRAPH_H}" width="${w}" height="${GRAPH_H}">${style}${lines}${dots}${names}${hovers}</svg>`
}
