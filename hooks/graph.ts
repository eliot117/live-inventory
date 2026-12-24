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
/** Few enough links to keep the light flowing along them. */
const FLOWING = 40
// The colours of graphify's own graph.html, one per community.
const COLORS = ['#4E79A7', '#F28E2B', '#E15759', '#76B7B2', '#59A14F', '#EDC948', '#B07AA1', '#FF9DA7', '#9C755F', '#BAB0AC']

/** Spreads the nodes: linked ones pull together, all push apart, communities gather. Same input, same picture. */
function layout(groups: number[], edges: Array<[number, number]>): Array<[number, number]> {
  const n = groups.length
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
      const pull = (Math.sqrt(ax * ax + ay * ay) / gap) * (groups[a] === groups[b] ? 0.5 : 0.12)
      dx[a]! -= ax * pull
      dy[a]! -= ay * pull
      dx[b]! += ax * pull
      dy[b]! += ay * pull
    }
    const most = 0.15 * (1 - step / rounds) + 0.005
    for (let i = 0; i < n; i += 1) {
      // A light pull to the middle keeps unlinked nodes in the picture.
      const mx = dx[i]! - x[i]! * 0.12
      const my = dy[i]! - y[i]! * 0.12
      const len = Math.sqrt(mx * mx + my * my) || 1
      const move = Math.min(len, most)
      x[i]! += (mx / len) * move
      y[i]! += (my / len) * move
    }
  }
  return Array.from({ length: n }, (_, i) => [Math.round(x[i]! * 1000) / 1000, Math.round(y[i]! * 1000) / 1000])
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
  const best = nodes
    .map(n => {
      const id = String(n?.id ?? '')
      const group = Number(n?.community) || 0
      const community = String(n?.community_name ?? names[String(group)] ?? `community ${group}`).slice(0, 40)
      return { id, label: String(n?.label ?? n?.id ?? '').slice(0, 40), group, community, degree: degree.get(id) ?? 0 }
    })
    .sort((a, b) => b.degree - a.degree)
    .slice(0, SHOWN)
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
  }
}

export const GRAPH_H = 240
const PAD_X = 34
const PAD_TOP = 16
const PAD_BOTTOM = 26

/** The graph fitted to the box. Pointing at a node shows its name and community. */
export function graphSvg(view: GraphView, width: number): string {
  const w = Math.max(220, Math.round(width))
  const xs = view.top.map(n => n.x)
  const ys = view.top.map(n => n.y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  // Each way is fitted by itself, so the drawing fills the box and sits in its middle.
  const place = (v: number, lo: number, hi: number, from: number, to: number) => (hi > lo ? from + ((v - lo) / (hi - lo)) * (to - from) : (from + to) / 2)
  const big = view.top.length > 40
  const spots = view.top.map(n => ({
    x: place(n.x, x0, x1, PAD_X, w - PAD_X),
    y: place(n.y, y0, y1, PAD_TOP, GRAPH_H - PAD_BOTTOM),
    r: big ? Math.min(7, 2 + Math.sqrt(n.degree) / 2) : Math.min(11, 5 + Math.sqrt(n.degree)),
  }))
  const color = (group: number) => COLORS[Math.abs(group) % COLORS.length]!
  const short = (label: string, most: number) => (label.length > most ? `${Array.from(label).slice(0, most - 1).join('')}…` : label)
  const flow = view.edges.length <= FLOWING
  // One path per colour keeps the picture small however many links there are.
  const paths = new Map<string, string>()
  for (const [a, b] of view.edges) {
    const p = spots[a]
    const q = spots[b]
    if (!p || !q) continue
    const stroke = color(view.top[a]!.group)
    paths.set(stroke, `${paths.get(stroke) ?? ''}M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${q.x.toFixed(1)} ${q.y.toFixed(1)}`)
  }
  const lines = [...paths]
    .map(([stroke, d]) =>
      flow
        ? // A dotted link whose dots stream one way. A dot every 10px, moved ten dots a turn, so the loop has no seam.
          `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1 9"><animate attributeName="stroke-dashoffset" from="100" to="0" dur="2.4s" repeatCount="indefinite"/></path>`
        : `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="0.8" stroke-opacity="0.4"/>`,
    )
    .join('')
  const font = 'font-family="-apple-system, Segoe UI, Arial, sans-serif"'
  const at = (p: { x: number; y: number; r: number }) => `x="${p.x.toFixed(1)}" y="${(p.y + p.r + 11).toFixed(1)}" text-anchor="middle" ${font} font-size="10"`
  const dots = view.top
    .map((n, i) => {
      const p = spots[i]!
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.r.toFixed(1)}" fill="${color(n.group)}"/>` + (i < NAMED ? `<text ${at(p)} fill="#8f8d84">${esc(short(n.label, 16))}</text>` : '')
    })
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
  const capped = view.nodes > view.top.length ? `<text x="4" y="${GRAPH_H - 3}" ${font} font-size="10" fill="#8f8d84">${view.top.length} most connected of ${view.nodes} nodes</text>` : ''
  const style = '<style>.n circle{stroke-opacity:0;stroke-width:2}.n text{opacity:0;pointer-events:none}.n:hover circle{stroke-opacity:1}.n:hover text{opacity:1}</style>'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${GRAPH_H}" width="${w}" height="${GRAPH_H}">${style}${lines}${dots}${capped}${hovers}</svg>`
}
