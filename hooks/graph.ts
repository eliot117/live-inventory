// The Graphify box: the folder's own knowledge graph (graphify-out/graph.json), drawn small. No engine calls.
import type { GraphView } from '../types'
import { esc } from './art'

export const NO_GRAPH: GraphView = { nodes: 0, links: 0, top: [], edges: [], mtime: 0 }
/** A bigger graph file is not drawn. Above 4 MB it is read in pieces, the engine's limit for one read. */
export const MAX_GRAPH_BYTES = 24 * 1024 * 1024
export const READ_BYTES = 4 * 1024 * 1024
/** The most nodes and links drawn: the best connected, so a large graph stays quick. */
const SHOWN = 150
const SHOWN_LINKS = 900
/** Nodes named without pointing at them. */
const NAMED = 6
/** Raise when the drawing changes, so a picture kept from an older version is worked out again. */
export const LAYOUT = 3
/** Few enough links to keep the light flowing along them. */
const FLOWING = 40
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
function layout(groups: number[], edges: Array<[number, number]>): Array<[number, number]> {
  const clusters = [...new Set(groups)].map(group => groups.flatMap((g, i) => (g === group ? [i] : []))).sort((a, b) => b.length - a.length)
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
  const shiftX = (w - Math.min(...spots.map(p => p.x)) - Math.max(...spots.map(p => p.x))) / 2
  const shiftY = (GRAPH_H - Math.min(...spots.map(p => p.y)) - Math.max(...spots.map(p => p.y))) / 2
  for (const p of spots) {
    p.x += shiftX
    p.y += shiftY
  }
}

/** The graph fitted to the box. Pointing at a node shows its name and community. */
export function graphSvg(view: GraphView, width: number): string {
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
  apart(spots, w)
  // One colour per community, the one graphify's page gives it where no other drawn community has it.
  const hue = new Map<number, string>()
  for (const { group } of view.top) {
    if (hue.has(group)) continue
    const own = COLORS[Math.abs(group) % COLORS.length]!
    const used = new Set(hue.values())
    hue.set(group, used.has(own) ? (COLORS.find(c => !used.has(c)) ?? own) : own)
  }
  const color = (group: number) => hue.get(group)!
  const short = (label: string, most: number) => (label.length > most ? `${Array.from(label).slice(0, most - 1).join('')}…` : label)
  const flow = view.edges.length <= FLOWING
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
  const lines = [...paths.values()]
    .sort((a, b) => Number(a.own) - Number(b.own))
    .map(({ stroke, own, d }) =>
      flow
        ? // A dotted link whose dots stream one way. A dot every 10px, moved ten dots a turn, so the loop has no seam.
          `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1 9"><animate attributeName="stroke-dashoffset" from="100" to="0" dur="2.4s" repeatCount="indefinite"/></path>`
        : `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${own ? 0.9 : 0.6}" stroke-opacity="${own ? 0.45 : 0.14}"/>`,
    )
    .join('')
  const font = 'font-family="-apple-system, Segoe UI, Arial, sans-serif"'
  const dots = view.top
    .map((n, i) => `<circle cx="${spots[i]!.x.toFixed(1)}" cy="${spots[i]!.y.toFixed(1)}" r="${spots[i]!.r.toFixed(1)}" fill="${color(n.group)}"/>`)
    .join('')
  // Names for the best connected node of the leading communities, only in clear space: never on a dot or another name.
  const taken: Array<[number, number, number, number]> = []
  const seen = new Set<number>()
  let names = ''
  view.top.forEach((n, i) => {
    if (taken.length >= NAMED || seen.has(n.group)) return
    seen.add(n.group)
    const p = spots[i]!
    const text = short(n.label, 18)
    const tw = text.length * 5.8 + 4
    const spot = [2, 9, 16, 24]
      .flatMap(off => {
        const d = p.r + off
        return [
          [p.x - tw / 2, p.y + d],
          [p.x - tw / 2, p.y - d - 12],
          [p.x + d, p.y - 6],
          [p.x - d - tw, p.y - 6],
          [p.x + d * 0.6, p.y + d * 0.6],
          [p.x - d * 0.6 - tw, p.y + d * 0.6],
          [p.x + d * 0.6, p.y - d * 0.6 - 12],
          [p.x - d * 0.6 - tw, p.y - d * 0.6 - 12],
        ] as Array<[number, number]>
      })
      .find(
        ([x, y]) =>
          x >= 0 &&
          y >= 0 &&
          x + tw <= w &&
          y + 12 <= GRAPH_H - 14 &&
          !taken.some(([ax, ay, bx, by]) => x < bx + 4 && x + tw > ax - 4 && y < by + 2 && y + 12 > ay - 2) &&
          !spots.some(q => Math.hypot(q.x - Math.max(x, Math.min(q.x, x + tw)), q.y - Math.max(y, Math.min(q.y, y + 12))) < q.r),
      )
    if (!spot) return
    const [x, y] = spot
    taken.push([x, y, x + tw, y + 12])
    // A name that had to sit away from its dot is tied to it by a thin line.
    const nx = Math.max(x, Math.min(p.x, x + tw))
    const ny = Math.max(y, Math.min(p.y, y + 12))
    const gap = Math.hypot(p.x - nx, p.y - ny)
    if (gap > p.r + 4)
      names += `<path d="M${(p.x + ((nx - p.x) / gap) * p.r).toFixed(1)} ${(p.y + ((ny - p.y) / gap) * p.r).toFixed(1)}L${nx.toFixed(1)} ${ny.toFixed(1)}" stroke="#a8a69c" stroke-width="0.9"/>`
    names += `<text class="name" x="${(x + tw / 2).toFixed(1)}" y="${(y + 10).toFixed(1)}" text-anchor="middle" ${font} font-size="11" fill="#e8e6dc" stroke="#1f1e1d" stroke-width="3" paint-order="stroke" stroke-linejoin="round">${esc(text)}</text>`
  })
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
  const capped = view.nodes > view.top.length ? `<text x="4" y="${GRAPH_H - 3}" ${font} font-size="10" fill="#8f8d84">${view.top.length} ${view.picked ? `of ${view.nodes} nodes, from the ${view.picked} most linked groups` : `most connected of ${view.nodes} nodes`}</text>` : ''
  const style = '<style>.n circle{stroke-opacity:0;stroke-width:2}.n text{opacity:0;pointer-events:none}.n:hover circle{stroke-opacity:1}.n:hover text{opacity:1}</style>'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${GRAPH_H}" width="${w}" height="${GRAPH_H}">${style}${lines}${dots}${names}${capped}${hovers}</svg>`
}
