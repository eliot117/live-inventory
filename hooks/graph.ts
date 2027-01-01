// The Graphify box: the folder's own knowledge graph (graphify-out/graph.json), drawn small. No engine calls.
import type { GraphView } from '../types'
import { esc, AWAKE, phased } from './art'
import { dashes, looping } from './motion'

export const NO_GRAPH: GraphView = { nodes: 0, links: 0, top: [], edges: [], mtime: 0 }
/** A bigger graph file is not drawn. Above 4 MB it is read in pieces, the engine's limit for one read. */
export const MAX_GRAPH_BYTES = 24 * 1024 * 1024
export const READ_BYTES = 4 * 1024 * 1024
/** The most nodes and links drawn: the best connected, so a large graph stays quick. */
// The most that one Svg can carry: every node and link up to here is drawn.
export const MOST_NODES = 5000
// With fewer communities than this, none of them is "in the middle".
const MIDDLE_FROM = 5
// And the groups round the middle one are drawn in toward it by this much.
const DRAW_IN = 0.86
const DRAW_IN_PACKED = 0.64
// The most the drawing is opened out to use the box.
const FILL = 1.4
export const MOST_LINKS = 12000
/** The most characters one Svg takes. One over, and the app refuses the whole pane. */
export const SVG_MOST = 131072
// What the pane still adds after the fit: the space that centres the graph in the box.
const SVG_SPARE = 32
/** How tight each cluster is drawn about its middle: the room this frees is where the titles go. */
const GATHER = 0.84
// With enough communities to have a middle one they are drawn larger, which closes the gaps between them.
const PACKED = 1.05
/** Raise when the drawing changes, so a picture kept from an older version is worked out again. */
export const LAYOUT = 7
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
      cy[c]! -= cy[c]! * 0.04 * cool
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

/** A node-link graph's nodes, the links among them and where each sits. Null when it is not a graph. */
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
  const shown = all.slice(0, MOST_NODES)
  const at = new Map(shown.map((n, i) => [n.id, i]))
  const edges = new Map<string, [number, number]>()
  for (const [a, b] of links) {
    const i = at.get(a)
    const j = at.get(b)
    if (i !== undefined && j !== undefined && i !== j) edges.set(`${Math.min(i, j)}-${Math.max(i, j)}`, [i, j])
  }
  const kept = [...edges.values()].slice(0, MOST_LINKS)
  const spots = layout(shown.map(n => n.group), kept)
  let cut: GraphView['cut']
  if (all.length > MOST_NODES || edges.size > MOST_LINKS) {
    const known = new Set(all.map(n => n.id))
    const pairs = new Set<string>()
    for (const [a, b] of links) if (a !== b && known.has(a) && known.has(b)) pairs.add(a < b ? `${a}\n${b}` : `${b}\n${a}`)
    cut = { nodes: all.length - shown.length, links: pairs.size - kept.length }
  }
  return {
    nodes: nodes.length,
    links: links.length,
    top: shown.map(({ label, group, community, degree: d }, i) => ({ label, group, community, degree: d, x: spots[i]![0], y: spots[i]![1] })),
    edges: kept,
    mtime,
    layout: LAYOUT,
    ...(cut ? { cut } : {}),
  }
}

export const GRAPH_H = 260

/** How tall the drawing is: more nodes, more room, plus what was added or taken with + and −. */
export const graphHeight = (nodes: number, extra = 0) => Math.max(GRAPH_H, Math.max(GRAPH_H, Math.min(900, Math.round(Math.sqrt(nodes) * 24))) + extra)
const PAD_X = 30
const PAD_Y = 24
/** How far one direction may be stretched past the other to use the room. */
const STRETCH = 1.5
/** The height of a title's line. */
const TITLE = 15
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
function apart(spots: Spot[], w: number, h: number) {
  const cell = Math.max(4, ...[spots.reduce((most, p) => Math.max(most, p.r), 0) * 2 + 2])
  for (let pass = 0; pass < 40; pass += 1) {
    let moved = false
    const near = new Map<number, number[]>()
    spots.forEach((p, i) => {
      const key = Math.floor(p.x / cell) * 100000 + Math.floor(p.y / cell)
      const held = near.get(key)
      if (held) held.push(i)
      else near.set(key, [i])
    })
    for (let i = 0; i < spots.length; i += 1) {
      const p = spots[i]!
      const gx = Math.floor(p.x / cell)
      const gy = Math.floor(p.y / cell)
      for (let ox = -1; ox <= 1; ox += 1)
        for (let oy = -1; oy <= 1; oy += 1)
          for (const j of near.get((gx + ox) * 100000 + gy + oy) ?? []) {
            if (j <= i) continue
            const q = spots[j]!
            const need = p.r + q.r + 2
            const ax = q.x - p.x
            const ay = q.y - p.y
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
    }
    for (const p of spots) {
      p.x = Math.min(w - PAD_X / 2, Math.max(PAD_X / 2, p.x))
      p.y = Math.min(h - PAD_Y / 2, Math.max(PAD_Y / 2, p.y))
    }
    if (!moved) break
  }
  if (!spots.length) return
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const p of spots) {
    left = Math.min(left, p.x - p.r)
    right = Math.max(right, p.x + p.r)
    top = Math.min(top, p.y - p.r)
    bottom = Math.max(bottom, p.y + p.r)
  }
  for (const p of spots) {
    p.x += (w - left - right) / 2
    p.y += (h - top - bottom) / 2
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
function titlesFor(view: GraphView, spots: Spot[], w: number, h: number, twice = false): Title[] {
  const members = new Map<number, number[]>()
  view.top.forEach((n, i) => members.set(n.group, [...(members.get(n.group) ?? []), i]))
  const lines = view.edges.map(([a, b]) => [spots[a]!.x, spots[a]!.y, spots[b]!.x, spots[b]!.y] as const)
  const placed: Title[] = []
  // The smallest first: they have the fewest places that still read as theirs.
  const clusters = [...members].sort((a, b) => b[1].length - a[1].length).filter(([, ids]) => ids.length > 2).slice(0, COLORS.length).reverse()
  // Twice round: the second time each title is placed again knowing where all the others are.
  for (const [group, ids] of twice ? [...clusters, ...clusters] : clusters) {
    const old = placed.findIndex(o => o.group === group)
    if (old >= 0) placed.splice(old, 1)
    const name = view.top[ids[0]!]!.community
    const text = name.length > 26 ? `${Array.from(name).slice(0, 25).join('')}…` : name
    const wide = text.length * 6.7 + 4
    const own = ids.map(i => spots[i]!)
    const mx = own.reduce((sum, p) => sum + p.x, 0) / own.length
    const my = own.reduce((sum, p) => sum + p.y, 0) / own.length
    const out = Math.hypot(mx - w / 2, my - h / 2) || 1
    const ox = (mx - w / 2) / out
    const oy = (my - h / 2) / out
    let best = null as { x: number; y: number; cost: number; beside?: number } | null
    // Close by first; further out only where every place close by would cover a dot.
    for (const reach of [36, 100]) {
      const left = Math.max(1, Math.min(...own.map(p => p.x)) - wide - reach)
      const right = Math.min(w - wide - 1, Math.max(...own.map(p => p.x)) + reach)
      const top = Math.max(1, Math.min(...own.map(p => p.y)) - TITLE - reach)
      const bottom = Math.min(h - TITLE - 1, Math.max(...own.map(p => p.y)) + reach)
      // Only links that reach the searched patch can cross a title put there.
      const close = lines.filter(([x0, y0, x1, y1]) => Math.max(x0, x1) >= left && Math.min(x0, x1) <= right + wide && Math.max(y0, y1) >= top && Math.min(y0, y1) <= bottom + TITLE)
      const around = spots.map((_, i) => i).filter(i => spots[i]!.x > left - 60 && spots[i]!.x < right + wide + 60 && spots[i]!.y > top - 60 && spots[i]!.y < bottom + TITLE + 60)
      const every = spots.length > 400 ? 12 : 6
      for (let y = top; y <= bottom; y += every)
        for (let x = left; x <= right; x += every) {
          if (placed.some(o => x < o.x + o.wide + 3 && x + wide + 3 > o.x && y < o.y + TITLE && y + TITLE > o.y)) continue
          let near = Infinity
          let next = Infinity
          let covered = 0
          let shadow = Infinity
          let under = group
          for (const i of around) {
            const p = spots[i]!
            const ax = p.x < x ? x - p.x : p.x > x + wide ? p.x - x - wide : 0
            const ay = p.y < y ? y - p.y : p.y > y + TITLE ? p.y - y - TITLE : 0
            const far = Math.sqrt(ax * ax + ay * ay) - p.r
            if (far < 1) covered += 1
            if (best && covered * 1000 > best.cost) break
            if (view.top[i]!.group === group) near = Math.min(near, far)
            else {
              next = Math.min(next, far)
              if (ax - p.r < 6 && ay - p.r < shadow) {
                shadow = ay - p.r
                under = view.top[i]!.group
              }
            }
          }
          if (best && covered * 1000 > best.cost) continue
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
          const total = cost + crossings(close, x, y, x + wide, y + TITLE) * 400
          if (!best || total < best.cost) best = { x, y, cost: total, beside: shadow < SHADOW ? under : undefined }
        }
      if (best && best.cost < 1000) break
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
function clearTitles(view: GraphView, spots: Spot[], w: number, h: number): Title[] {
  let kept: { titles: Title[]; at: Array<[number, number]>; bad: number } | null = null
  for (let round = 0; round < (spots.length > 300 ? 1 : NUDGES); round += 1) {
    const titles = titlesFor(view, spots, w, h)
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
    apart(spots, w, h)
  }
  kept!.at.forEach(([x, y], i) => Object.assign(spots[i]!, { x, y }))
  // Placed once more knowing where all the others are, unless that leaves more of them beside another community.
  if (spots.length > 300) return kept!.titles
  const again = titlesFor(view, spots, w, h, true)
  return again.filter(o => o.beside !== undefined).length > kept!.bad ? kept!.titles : again
}

/**
 * Links as trails: a link that starts where the last one ended adds only its step, so thousands fit in one Svg.
 * With `oneWay` each is walked from source to target, the way the lights travel; without, either way, for longer trails.
 */
function trails(spots: Spot[], edges: Array<[number, number]>, oneWay: boolean): string {
  const ends = new Map<number, number[]>()
  const spare = new Map<number, number>()
  const hold = (at: number, edge: number) => {
    const held = ends.get(at)
    if (held) held.push(edge)
    else ends.set(at, [edge])
  }
  edges.forEach(([a, b], i) => {
    hold(a, i)
    if (!oneWay) hold(b, i)
    spare.set(a, (spare.get(a) ?? 0) + 1)
    spare.set(b, (spare.get(b) ?? 0) - 1)
  })
  const used = new Uint8Array(edges.length)
  const take = (at: number): number | undefined => {
    const held = ends.get(at)
    while (held?.length) {
      const i = held.pop()!
      if (used[i]) continue
      used[i] = 1
      return edges[i]![0] === at ? edges[i]![1] : edges[i]![0]
    }
    return undefined
  }
  const pair = (x: number, y: number) => `${x}${y < 0 ? '' : ' '}${y}`
  let d = ''
  let last: Spot | undefined
  // Starts where more links leave than arrive come first: the trails from them run longest.
  for (const start of [...ends.keys()].sort((a, b) => (spare.get(b) ?? 0) - (spare.get(a) ?? 0)))
    for (let to = take(start); to !== undefined; to = take(start)) {
      let at = start
      d += last ? `m${pair(spots[at]!.x - last.x, spots[at]!.y - last.y)}l` : `M${pair(spots[at]!.x, spots[at]!.y)}l`
      for (let steps = 0; to !== undefined; steps += 1) {
        const dx = spots[to]!.x - spots[at]!.x
        const step = pair(dx, spots[to]!.y - spots[at]!.y)
        d += steps && dx >= 0 ? ` ${step}` : step
        at = to
        to = take(at)
      }
      last = spots[at]!
    }
  return d
}

/** The titles that cover no dot, cross no link and stand right by their own community. */
function clearOnly(view: GraphView, spots: Spot[], titles: Title[]): Title[] {
  const lines = view.edges.map(([a, b]) => [spots[a]!.x, spots[a]!.y, spots[b]!.x, spots[b]!.y] as const)
  return titles.filter(o => {
    let own = Infinity
    for (let i = 0; i < spots.length; i += 1) {
      const p = spots[i]!
      const gap = Math.hypot(Math.max(o.x - p.x, p.x - o.x - o.wide, 0), Math.max(o.y - p.y, p.y - o.y - TITLE, 0)) - p.r
      if (gap < 1) return false
      if (view.top[i]!.group === o.group) own = Math.min(own, gap)
    }
    return o.beside === undefined && own <= 36 && !crossings(lines, o.x, o.y, o.x + o.wide, o.y + TITLE)
  })
}

/** The whole graph fitted to the box, a title by each large community. Pointing at a node shows its name. */
/** `zoom` sizes the dots: the spread already follows the width and height. */
export function graphSvg(view: GraphView, width: number, height = graphHeight(view.top.length), zoom = 1): string {
  // The pane is drawn often and the graph seldom changes, so the last drawing is kept.
  const key = JSON.stringify([width, height, zoom, view])
  if (last?.key !== key) {
    let edges = view.edges
    let svg = drawGraph(view, width, height, zoom)
    // Dots and links alone can be more than one picture holds: then a quarter of the links go, until it fits.
    while (phased(svg, 0).length > SVG_MOST - SVG_SPARE && edges.length) {
      edges = edges.filter((_, i) => i % 4 !== 3)
      svg = drawGraph({ ...view, edges }, width, height, zoom)
    }
    last = { key, svg }
  }
  return last.svg
}

function drawGraph(view: GraphView, width: number, height: number, zoom: number): string {
  const w = Math.max(220, Math.round(width))
  const h = Math.max(GRAPH_H, Math.round(height))
  const n = view.top.length
  const extent = (values: number[]) => values.reduce(([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)] as const, [Infinity, -Infinity] as const)
  const [x0, x1] = extent(view.top.map(o => o.x))
  const [y0, y1] = extent(view.top.map(o => o.y))
  const fitX = x1 > x0 ? (w - 2 * PAD_X) / (x1 - x0) : 0
  const fitY = y1 > y0 ? (h - 2 * PAD_Y) / (y1 - y0) : 0
  // Within a community both ways are scaled alike, so it keeps its shape, as large as the box lets it be.
  const own = fitX && fitY ? Math.min(Math.sqrt(fitX * fitY), Math.min(fitX, fitY) * STRETCH) : fitX || fitY
  const members = new Map<number, number[]>()
  view.top.forEach((o, i) => {
    const held = members.get(o.group)
    if (held) held.push(i)
    else members.set(o.group, [i])
  })
  const mean = (ids: number[], axis: 'x' | 'y') => ids.reduce((sum, i) => sum + view.top[i]![axis], 0) / ids.length
  const groups = [...members].map(([group, ids]) => ({ group, ids, x: mean(ids, 'x'), y: mean(ids, 'y') }))
  const hub = hubOf(view.top.map(o => o.group), view.edges)
  const spots: Spot[] = new Array(n)
  const [gather, drawIn] = groups.length < MIDDLE_FROM ? [GATHER, DRAW_IN] : [PACKED, DRAW_IN_PACKED]
  const base = Math.min(4.5, Math.max(1.3, Math.sqrt((w * h) / (n || 1)) / 7)) * zoom
  view.top.forEach((o, i) => (spots[i] = { x: 0, y: 0, r: Math.min(base * 2.4, base + (Math.sqrt(o.degree) * base) / 6) }))
  for (const [axis, size, pad, fit, lo, hi] of [['x', w, PAD_X, fitX, x0, x1], ['y', h, PAD_Y, fitY, y0, y1]] as const) {
    const [first, final] = extent(groups.map(g => g[axis]))
    // The most linked community is the middle, where there is one; else the middle of them all.
    const at = groups.find(g => g.group === hub)?.[axis] ?? (lo + hi) / 2
    // Each side of the middle is opened out to its own edge, leaving room for the community that reaches it.
    const reach = (far: number, over: number) => (Math.abs(far - at) > 1e-6 ? Math.max(0, size / 2 - pad - over * own * gather) / Math.abs(far - at) : fit)
    const down = reach(first, first - lo)
    const up = reach(final, hi - final)
    for (const g of groups) {
      const mid = size / 2 + (g[axis] - at) * (g[axis] < at ? down : up) * drawIn
      for (const i of g.ids) spots[i]![axis] = mid + (view.top[i]![axis] - g[axis]) * own * gather
    }
  }
  // Then opened out about the middle until the farthest dot is near the edge: room to read, the middle unmoved.
  for (const [axis, size, pad] of [['x', w, PAD_X], ['y', h, PAD_Y]] as const) {
    const far = spots.reduce((most, p) => Math.max(most, Math.abs(p[axis] - size / 2)), 0)
    const by = far ? Math.min(FILL, (size / 2 - pad) / far) : 1
    if (by > 1) for (const p of spots) p[axis] = size / 2 + (p[axis] - size / 2) * by
  }
  apart(spots, w, h)
  // Titles stand on the picture only where at most one community is in its middle, and only where one has clear room.
  const inMiddle = groups.filter(g => {
    const at = (axis: 'x' | 'y') => g.ids.reduce((sum, i) => sum + spots[i]![axis], 0) / g.ids.length
    return Math.abs(at('x') - w / 2) < w / 4 && Math.abs(at('y') - h / 2) < h / 4
  }).length
  const titles = inMiddle > 1 ? [] : clearOnly(view, spots, clearTitles(view, spots, w, h))
  // One colour per community, the one graphify's page gives it where no larger community has it.
  const hue = new Map<number, string>()
  for (const { group } of [...groups].sort((a, b) => b.ids.length - a.ids.length)) {
    const mine = COLORS[Math.abs(group) % COLORS.length]!
    const used = new Set(hue.values())
    hue.set(group, used.has(mine) ? (COLORS.find(c => !used.has(c)) ?? mine) : mine)
  }
  const color = (group: number) => hue.get(group)!
  // A very large graph is drawn on a grid of two pixels: the numbers are shorter and all of it fits.
  const q = view.edges.length + n > 6000 ? 2 : 1
  const grid = spots.map(p => ({ x: Math.round(p.x / q), y: Math.round(p.y / q), r: p.r / q }))
  const scaled = (body: string) => (q === 1 ? body : `<g transform="scale(${q})">${body}</g>`)
  // One path per colour keeps the picture small however many links there are. Links between communities stay faint.
  const paths = new Map<string, { stroke: string; own: boolean; edges: Array<[number, number]> }>()
  for (const [a, b] of view.edges) {
    if (!grid[a] || !grid[b]) continue
    const stroke = color(view.top[a]!.group)
    const inside = view.top[a]!.group === view.top[b]!.group
    const path = paths.get(`${inside}${stroke}`) ?? { stroke, own: inside, edges: [] }
    path.edges.push([a, b])
    paths.set(`${inside}${stroke}`, path)
  }
  // So many links that no light would fit are walked either way: shorter still.
  const oneWay = view.edges.length < 4000
  const drawn = [...paths.values()].sort((a, b) => Number(a.own) - Number(b.own)).map(o => ({ ...o, d: trails(grid, o.edges, oneWay) }))
  // Only links between communities carry a light; a link inside one is a still line.
  const long = drawn.reduce((sum, p) => sum + (p.own ? 0 : p.d.length), 0)
  // The lights repeat every path, so a large graph does without the wide soft one, and a very large one without both.
  const halo = long < 16000
  const lit = long < 36000
  // The more links there are, the finer and fainter each is, so they stay readable.
  const fine = view.edges.length > 700 ? 0.7 : 1
  const moving = lit && drawn.some(p => !p.own) ? dashes('li-lights', GLOW / q) : ''
  const lines = moving + drawn
    .map(({ stroke, own, d }) => {
      // Over each link between communities, a soft light that travels from its source to its target: a wide faint dash under a fine one.
      // Both move one whole gap a turn, so the loop has no seam.
      const light = (wide: number, seen: number) =>
        `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${wide / q}" stroke-opacity="${seen}" stroke-linecap="round" stroke-dasharray="${2 / q} ${(GLOW - 2) / q}" ${looping('li-lights', 0.4)}/>`
      return (
        `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${((own ? 1.1 : 0.8) * fine) / q}" stroke-opacity="${(own ? 0.65 : 0.28) * fine}"/>` +
        (halo && !own ? light(4, 0.14) : '') +
        (lit && !own ? light(1.6, 0.6) : '')
      )
    })
    .join('')
  const font = 'font-family="-apple-system, Segoe UI, Arial, sans-serif"'
  const order = new Map(groups.map((g, k) => [g.group, k]))
  const inGroup = groups.map(() => '')
  if (n <= 600)
    view.top.forEach((o, i) => {
      inGroup[order.get(o.group)!] += `<circle cx="${spots[i]!.x.toFixed(1)}" cy="${spots[i]!.y.toFixed(1)}" r="${spots[i]!.r.toFixed(1)}" fill="${color(o.group)}"/>`
    })
  else {
    // Many dots: one path for each community and size, a round-ended stroke of no length for each dot.
    const alike = new Map<string, { k: number; stroke: string; wide: number; d: string; x: number; y: number }>()
    // In order across the picture, each a short step from the last of its kind.
    for (const i of view.top.map((_, i) => i).sort((a, b) => grid[a]!.x - grid[b]!.x || grid[a]!.y - grid[b]!.y)) {
      const k = order.get(view.top[i]!.group)!
      const wide = Math.max(1, Math.round(spots[i]!.r * 2)) / q
      const key = `${k}|${wide}`
      const held = alike.get(key)
      const { x, y } = grid[i]!
      if (!held) alike.set(key, { k, stroke: color(view.top[i]!.group), wide, d: `M${x} ${y}h0`, x, y })
      else {
        held.d += `m${x - held.x}${y < held.y ? '' : ' '}${y - held.y}h0`
        held.x = x
        held.y = y
      }
    }
    for (const o of alike.values()) inGroup[o.k] += `<path d="${o.d}" stroke="${o.stroke}" stroke-width="${o.wide}" stroke-linecap="round"/>`
  }
  // Dots are let through to the dark ground a little, so their colours stand out less sharply.
  const dots = inGroup.map((body, k) => `<g class="c${k}" opacity="0.87">${body}</g>`).join('')
  const names = titles
    .map(
      o =>
        `<text class="name" x="${(o.x + o.wide / 2).toFixed(1)}" y="${(o.y + 11.5).toFixed(1)}" text-anchor="middle" ${font} font-size="13" font-weight="700" fill="${color(o.group)}" stroke="#1f1e1d" stroke-width="2.5" paint-order="stroke" stroke-linejoin="round">${esc(o.text)}</text>`,
    )
    .join('')
  // A text near the edge is held inside the picture.
  const held = (x: number, said: string, wide = 2.9) => {
    const half = Math.min(w / 2, said.length * wide)
    return Math.min(w - half, Math.max(half, x)).toFixed(1)
  }
  const shown = `${font} text-anchor="middle" font-size="11" font-weight="600" stroke="#1f1e1d" stroke-width="3" paint-order="stroke"`
  // A large graph has too many nodes to name each: pointing at any dot still shows its community's name.
  const style = '<style>svg::selection,svg ::selection{background:rgba(140,140,140,.35)}.n circle{stroke-opacity:0;stroke-width:2}.n text,.t{opacity:0;pointer-events:none}.n:hover circle{stroke-opacity:1}.n:hover text{opacity:1}.hl{opacity:0;pointer-events:none}.n:hover .hl{opacity:1}svg:has(.n:hover>.hl) .base{opacity:.12}.t{font:700 13.5px -apple-system,Segoe UI,Arial,sans-serif;text-anchor:middle;stroke:#1f1e1d;stroke-width:3px;paint-order:stroke}</style>'
  // Everything at rest is one group, so pointing at a node can fade it all behind that node's own links.
  const body = `<g class="base">${scaled(lines)}${n <= 600 ? dots : scaled(dots)}${names}</g>`
  // The pane stamps each moving light with the time it has reached: that room is kept free.
  const room = SVG_MOST - AWAKE.length - (phased(body, 0).length - body.length)
  let rules = ''
  let titled = ''
  if (n > 300)
    for (const [g, k] of groups.map((g, k) => [g, k] as const).sort((a, b) => b[0].ids.length - a[0].ids.length)) {
      if (g.ids.length < 3) break
      const said = view.top[g.ids[0]!]!.community
      const x = g.ids.reduce((sum, i) => sum + spots[i]!.x, 0) / g.ids.length
      const y = g.ids.reduce((most, i) => Math.min(most, spots[i]!.y), h)
      const rule = `svg:has(.c${k}:hover) .t${k}{opacity:1}`
      const text = `<text class="t t${k}" x="${Math.round(Number(held(x, said, 3.5)))}" y="${Math.round(Math.max(11, y - 6))}" fill="${color(g.group)}">${esc(said)}</text>`
      // Room is left for the <style> around the rules and for the tags that open and close the picture.
      if (style.length + body.length + rules.length + titled.length + rule.length + text.length + 200 > room) break
      rules += rule
      titled += text
    }
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${style}${rules ? `<style>${rules}</style>` : ''}${body}`
  // Drawn last, so the name shown under the pointer is above everything. A wider unseen ring is easier to point at.
  let hovers = ''
  const near = view.top.map(() => new Set<number>())
  for (const [a, b] of view.edges) {
    if (!spots[a] || !spots[b] || a === b) continue
    near[a]!.add(b)
    near[b]!.add(a)
  }
  // Room for every node's plain hover comes first; what is left holds the highlights.
  let spare = room - open.length - titled.length - 6 - n * 520
  const dot = (i: number) => `<circle cx="${spots[i]!.x.toFixed(1)}" cy="${spots[i]!.y.toFixed(1)}" r="${spots[i]!.r.toFixed(1)}" fill="${color(view.top[i]!.group)}"/>`
  // The node, its links a little wider, and the nodes they reach, all in their full colours.
  const highlight = (i: number) => {
    const p = spots[i]!
    const d = [...near[i]!].map(j => `M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${spots[j]!.x.toFixed(1)} ${spots[j]!.y.toFixed(1)}`).join('')
    const links = d && `<path d="${d}" fill="none" stroke="${color(view.top[i]!.group)}" stroke-width="1.8" stroke-opacity="0.9"/>`
    return `<g class="hl">${links}${[...near[i]!, i].map(dot).join('')}</g>`
  }
  for (let i = 0; i < n; i += 1) {
    const o = view.top[i]!
    const p = spots[i]!
    const said = `${o.label} · ${o.degree} links`
    // Two lines, the node and under it its community in its colour: above the dot, or below it at the top edge.
    const top = p.y - p.r - 21
    // Above the dot it sits 4px higher still, short of the picture's top edge.
    const y = top < 11 ? p.y + p.r + 14 : Math.max(11, top - 4)
    const extra = highlight(i)
    const lit = extra.length <= spare
    if (lit) spare -= extra.length
    const one =
      `<g class="n">${lit ? extra : ''}<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${Math.max(6, p.r + 2).toFixed(1)}" fill="transparent" stroke="${color(o.group)}"/>` +
      `<text y="${y.toFixed(1)}" ${shown} fill="#ffffff"><tspan x="${held(p.x, said)}">${esc(said)}</tspan><tspan x="${held(p.x, o.community, 3.5)}" dy="16" font-size="13.5" font-weight="700" fill="${color(o.group)}">${esc(o.community)}</tspan></text></g>`
    if (open.length + hovers.length + one.length + titled.length + 6 > room) break
    hovers += one
  }
  return `${open}${hovers}${titled}</svg>`
}
