// The Graphify box: the folder's own knowledge graph (graphify-out/graph.json), drawn small. No engine calls.
import type { GraphView } from '../types'
import { esc } from './art'

export const NO_GRAPH: GraphView = { nodes: 0, links: 0, top: [], edges: [], mtime: 0 }
/** The most the engine will read in one go; a bigger graph file is not drawn. */
export const MAX_GRAPH_BYTES = 4 * 1024 * 1024
const SHOWN = 15
const COLORS = ['#2f9e66', '#6a9bcc', '#d97757', '#8b87b8', '#e06c9f', '#c08a5a', '#3f9c93', '#d1453b']

/** The best connected nodes of a node-link graph and the links among them. Null when it is not a graph. */
export function readGraph(text: string, mtime: number): GraphView | null {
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
      return { id, label: String(n?.label ?? n?.id ?? '').slice(0, 40), group: Number(n?.community) || 0, degree: degree.get(id) ?? 0 }
    })
    .sort((a, b) => b.degree - a.degree)
    .slice(0, SHOWN)
  const at = new Map(best.map((n, i) => [n.id, i]))
  const edges = new Map<string, [number, number]>()
  for (const [a, b] of links) {
    const i = at.get(a)
    const j = at.get(b)
    if (i !== undefined && j !== undefined && i !== j) edges.set(`${Math.min(i, j)}-${Math.max(i, j)}`, [i, j])
  }
  return {
    nodes: nodes.length,
    links: links.length,
    top: best.map(({ label, group, degree: d }) => ({ label, group, degree: d })),
    edges: [...edges.values()],
    mtime,
  }
}

export const GRAPH_H = 240

/** The busiest node in the middle, the rest round it. Light flows along each link, one way. */
export function graphSvg(view: GraphView, width: number): string {
  const w = Math.max(220, Math.round(width))
  const cx = w / 2
  const cy = GRAPH_H / 2
  const spots = view.top.map((n, i) => {
    if (i === 0) return { x: cx, y: cy, r: 14 }
    const turn = ((i - 1) / Math.max(1, view.top.length - 1)) * Math.PI * 2 - Math.PI / 2
    return { x: cx + Math.cos(turn) * (w / 2 - 60), y: cy + Math.sin(turn) * (GRAPH_H / 2 - 34), r: Math.min(11, 5 + Math.sqrt(n.degree)) }
  })
  const color = (group: number) => COLORS[Math.abs(group) % COLORS.length]!
  const short = (label: string) => (label.length > 16 ? `${Array.from(label).slice(0, 15).join('')}…` : label)
  // Shift the whole drawing so that what is drawn, names included, sits in the middle of the picture.
  const edges = spots.map((p, i) => {
    const half = Math.max(p.r, (short(view.top[i]!.label).length * 5.2) / 2)
    return { left: p.x - half, right: p.x + half, top: p.y - p.r, bottom: p.y + p.r + 14 }
  })
  const dx = edges.length ? cx - (Math.min(...edges.map(e => e.left)) + Math.max(...edges.map(e => e.right))) / 2 : 0
  const dy = edges.length ? cy - (Math.min(...edges.map(e => e.top)) + Math.max(...edges.map(e => e.bottom))) / 2 : 0
  const lines = view.edges
    .map(([a, b]) => {
      const p = spots[a]
      const q = spots[b]
      if (!p || !q) return ''
      const d = `M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${q.x.toFixed(1)} ${q.y.toFixed(1)}`
      const stroke = color(view.top[a]!.group)
      // A dotted link whose dots stream one way. A dot every 10px, moved ten dots a turn, so the loop has no seam.
      return (
        `<path d="${d}" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1 9">` +
        `<animate attributeName="stroke-dashoffset" from="100" to="0" dur="2.4s" repeatCount="indefinite"/></path>`
      )
    })
    .join('')
  const dots = view.top
    .map((n, i) => {
      const p = spots[i]!
      const label = short(n.label)
      return (
        `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.r.toFixed(1)}" fill="${color(n.group)}"/>` +
        `<text x="${p.x.toFixed(1)}" y="${(p.y + p.r + 11).toFixed(1)}" text-anchor="middle" font-family="-apple-system, Segoe UI, Arial, sans-serif" font-size="10" fill="#8f8d84">${esc(label)}</text>`
      )
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${GRAPH_H}" width="${w}" height="${GRAPH_H}"><g transform="translate(${dx.toFixed(1)} ${dy.toFixed(1)})">${lines}${dots}</g></svg>`
}
