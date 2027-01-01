// Every drawing the pane uses, as plain SVG strings. No engine calls, so they can be previewed with node.
// Animation is CSS inside the picture (see motion.ts), so the pane never has to redraw to move.
// Motion only ever goes one way: full turns, full laps and full-length sweeps. Nothing bounces or breathes.
import { EXTRA_LOGOS } from './logos-extra'
import { CLAUDE_PATH } from './claude-mark'
import { petPose2Svg, type Pose } from './pet'
import { dashes, looping, TURN } from './motion'

/** Claude's warm palette. */
export const CLAY = '#d97757'
export const SKY = '#6a9bcc'
export const OLIVE = '#788c5d'
export const FIG = '#c46686'
export const KRAFT = '#c08a5a'
export const HEATHER = '#8b87b8'
const TEAL = '#3a9d9a'
export const CLOUD = '#b0aea5'
export const RED = '#d1453b'
export const PINK = '#e06c9f'
export const AMBER = '#ca8a04'
export const GRAPH = '#2f9e66'

export type SectionId = 'todo' | 'files' | 'agents' | 'connectors' | 'plugins' | 'skills' | 'commands' | 'hooks' | 'graph'
export type ItemKind = 'skill' | 'command' | 'tool' | 'helper' | 'hook'

export const SECTION_COLOR: Record<SectionId, string> = {
  todo: CLAY,
  files: SKY,
  agents: AMBER,
  connectors: OLIVE,
  plugins: RED,
  skills: PINK,
  commands: HEATHER,
  hooks: TEAL,
  graph: GRAPH,
}
/** Terminal stand-ins for the drawn icons. */
export const SECTION_GLYPH: Record<SectionId, string> = { todo: '☑', files: '▤', agents: '◉', connectors: '⚡', plugins: '❖', skills: '▧', commands: '⌘', hooks: '<', graph: '⬡' }
export const KIND_COLOR: Record<ItemKind, string> = { skill: PINK, command: HEATHER, tool: OLIVE, helper: CLAY, hook: TEAL }
export const KIND_GLYPH: Record<ItemKind, string> = { skill: '▧', command: '⌘', tool: '⚒', helper: '◆', hook: '<' }

// 24 by 24 line icons.
const PATHS: Record<SectionId | ItemKind, string> = {
  todo: 'M3 6l2 2 4-4M3 16l2 2 4-4M13 7h8M13 17h8',
  files: 'M4.8 19.2a1.8 1.8 0 0 1-1.8-1.8V6.6a1.8 1.8 0 0 1 1.8-1.8h3.24q1.08 0 1.71.9l.9 1.26q.54.54 1.35.54H19.2a1.8 1.8 0 0 1 1.8 1.8V17.4a1.8 1.8 0 0 1-1.8 1.8z',
  // Connectors, plugins and skills follow the icons in the Claude app's sidebar.
  connectors: 'M4 6h7v7h7v7H4zM4 13h7v7M15 3h6v6h-6z',
  plugins: 'M9 2.5V8M15 2.5V8M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v5',
  skills: 'M5 15V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v10M17 16H11v1a3 3 0 0 1-6 0M8 20h10a3 3 0 0 0 3-3v-1h-4M8.5 10c1-2 2-2 2.500 0s1.500 1 2.500-1',
  commands: 'M3 5h18v14H3zM7 9l3 3-3 3M13 15h4',
  // Hooks: the Claude app's Code icon.
  hooks: 'M7.8 7.8L3.6 12l4.2 4.2M16.2 7.8l4.2 4.2-4.2 4.2M10.8 19.656l2.4-15.3',
  hook: 'M7.8 7.8L3.6 12l4.2 4.2M16.2 7.8l4.2 4.2-4.2 4.2M10.8 19.656l2.4-15.3',
  agents: 'M5 9h14v10H5zM12 5v4M9 13h.01M15 13h.01M9 16h6',
  graph: 'M6 6h.01M18 8h.01M9 18h.01M17 17h.01M6 6l12 2M6 6l3 12M18 8l-1 9M9 18l8-1M18 8L9 18',
  // A skill row carries the same icon as the Skills box.
  skill: 'M5 15V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v10M17 16H11v1a3 3 0 0 1-6 0M8 20h10a3 3 0 0 0 3-3v-1h-4M8.5 10c1-2 2-2 2.500 0s1.500 1 2.500-1',
  command: 'M15 4L9 20',
  // Tools: the Wrench icon the Claude app shows for a tool call.
  tool: 'M9.827  9.264C9.827  6.54  12.02  4.344  14.738  4.344c0.804  0  1.536 0.192  2.208 0.528l-2.748  2.748c-0.6 0.6-0.6  1.584  0  2.184 0.6 0.6  1.584 0.6  2.184  0l2.748-2.748c0.336 0.672 0.528  1.404 0.528  2.208  0  2.712-2.196  4.908-4.92  4.908-0.636  0-1.26-0.12-1.836-0.348l-5.256  5.256c-0.756 0.756-1.98 0.756-2.724  0-0.756-0.744-0.756-1.968  0-2.724l5.256-5.256c-0.228-0.576-0.348-1.2-0.348-1.836Z',
  helper: 'M5 9h14v10H5zM12 5v4M9 13h.01M15 13h.01M9 16h6',
}

const SVG = (w: number, h: number, body: string, view = `0 0 ${w} ${h}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" width="${w}" height="${h}">${body}</svg>`

const FONT = 'font-family="-apple-system, Segoe UI, Helvetica, Arial, sans-serif"'

/** Text safe to put inside the markup: no control characters or backslashes, nothing the engine reads as a link. */
export function esc(s: string): string {
  return s
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\\/g, '/')
    .replace(/url\(/gi, 'url (')
    .replace(/data:/gi, 'data :')
    .replace(/@/g, ' at ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

const line = (d: string, color: string, width = 2) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`

/** Graphify's own logo, placed as a square of the given size. */
const graphLogo = (x: number, y: number, size: number) =>
  EXTRA_LOGOS.graphify!.svg.replace('width="32" height="32">', `x="${x}" y="${y}" width="${size}" height="${size}">`)

/**
 * The Agents icon: a filled pixel critter, 16 x 10 cells, eyes cut out so the tile shows through.
 * Arms are separate blocks (not overlapping the body) so evenodd only punches the eyes.
 */
const CRITTER =
  'M2 0h12v8H2z M0 4h2v2H0z M14 4h2v2h-2z M4 2h1v2H4z M11 2h1v2h-1z M3 8h1v2H3z M5 8h1v2H5z M10 8h1v2h-1z M12 8h1v2h-1z'
const critterAt = (x: number, y: number, size: number, color: string) =>
  `<g transform="translate(${x} ${y}) scale(${size / 24}) translate(0 4.5) scale(1.5)" shape-rendering="crispEdges"><path d="${CRITTER}" fill="${color}" fill-rule="evenodd"/></g>`

const iconAt = (id: SectionId | ItemKind, x: number, y: number, size: number, color: string, width = 2) =>
  id === 'graph'
    ? graphLogo(x, y, size)
    : id === 'agents'
    ? critterAt(x, y, size, color)
    : `<g transform="translate(${x} ${y}) scale(${size / 24})${id === 'plugins' ? ' rotate(45 12 12)' : ''}">${line(PATHS[id], color, width)}</g>`

/** One sweep of a ring takes this many seconds. */
const BEAT = 0.7
/** One lap of the border round a box in use: slower than the rings. */
export const LAP_MS = 1550

/** A ring with a bright arc that goes round and round: this thing is in use. */
export const orbit = (cx: number, cy: number, r: number, color: string) => {
  const around = 2 * Math.PI * r
  return (
    TURN +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-dasharray="${(around * 0.3).toFixed(1)} ${(around * 0.7).toFixed(1)}" ${looping('li-turn', BEAT, 'linear', `transform-origin:${cx}px ${cy}px;`)}/>`
  )
}

/** The same lap round a rounded box: a lit stretch of its border travelling one way. */
/** Round a small box the same lap looks hurried, so it takes longer. */
const SMALL_BOX = 300
const SMALL_LAP_MS = 2800
const lap = (x: number, y: number, w: number, h: number, rx: number, color: string) =>
  dashes('li-lap', 100) +
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" pathLength="100" stroke-dasharray="30 70" ${looping('li-lap', (2 * (w + h) < SMALL_BOX ? SMALL_LAP_MS : LAP_MS) / 1000)}/>`

/** The coloured tile on a box header. A ring turns round it while that box is in use. */
export function sectionIcon(id: SectionId, live: boolean): string {
  const color = SECTION_COLOR[id]
  return SVG(30, 30, `${live ? orbit(15, 15, 13.5, color) : ''}<rect x="4" y="4" width="22" height="22" rx="7" fill="${color}"/>${iconAt(id, 8, 8, 14, '#ffffff', 2.2)}`)
}

/** A small icon for one thing a plugin provided. */
export function kindIcon(kind: ItemKind, live: boolean): string {
  const color = KIND_COLOR[kind]
  return SVG(16, 16, `${live ? orbit(8, 8, 7, color) : ''}${iconAt(kind, 1, 1, 14, color, 2.2)}`)
}

/** A letter tile for a plugin or a connector without a logo. */
export function monogram(name: string, color: string, live: boolean): string {
  const letter = esc((name.replace(/[^a-z0-9]/gi, '')[0] ?? '?').toUpperCase())
  return SVG(
    28,
    28,
    `${live ? orbit(14, 14, 12.8, color) : ''}<rect x="3" y="3" width="22" height="22" rx="7" fill="${color}"/>` +
      `<text x="14" y="19" text-anchor="middle" ${FONT} font-size="13" font-weight="700" fill="#ffffff">${letter}</text>`,
  )
}

/** Done, in progress (spinning) or waiting. */
export function stepIcon(status: 'pending' | 'in_progress' | 'completed'): string {
  if (status === 'completed') return SVG(14, 14, `<circle cx="7" cy="7" r="6.5" fill="${OLIVE}"/>${line('M4 7.2l2 2 4-4.2', '#ffffff', 1.8)}`)
  if (status === 'pending') return SVG(14, 14, `<circle cx="7" cy="7" r="5.5" fill="none" stroke="${CLOUD}" stroke-width="1.6"/>`)
  return SVG(
    14,
    14,
    `<circle cx="7" cy="7" r="5.5" fill="none" stroke="${CLAY}" stroke-opacity="0.3" stroke-width="2"/>` +
      `${TURN}<g ${looping('li-turn', 0.5, 'linear', 'transform-origin:7px 7px;')}>${line('M7 1.5a5.5 5.5 0 0 1 5.5 5.5', CLAY, 2)}</g>` +
      `<circle cx="7" cy="7" r="2" fill="${CLAY}"/>`,
  )
}

export const TITLE_H = 40

/** The chat's name, large and bold in Claude orange, centred. A name too long for the line is cut. */
export function titleSvg(name: string, width: number): string {
  const w = Math.max(160, Math.round(width))
  return SVG(w, TITLE_H, `<text x="${w / 2}" y="29" text-anchor="middle" ${FONT} font-size="26" font-weight="800" fill="${CLAY}">${esc(cut(name, Math.floor(w / 14)))}</text>`)
}

export const PLAN_LINE_H = 26

/** The to-do bar. It holds still. */
export function progressBar(done: number, total: number, width: number): string {
  const w = Math.max(120, Math.round(width))
  const track = w - 52
  const share = total ? done / total : 0
  const fill = done ? Math.max(8, Math.round(track * share)) : 0
  // Green for what is done, on a grey track.
  const color = GRAPH
  return SVG(
    w,
    STEP_LINE_H,
    `<rect y="8" width="${track}" height="6" rx="3" fill="${CLOUD}" opacity="0.3"/>` +
      (fill ? `<rect y="8" width="${fill}" height="6" rx="3" fill="${color}"/>` : '') +
      `<text x="${w}" y="17" text-anchor="end" ${FONT} font-size="15" font-weight="500" fill="${color}">${Math.round(share * 100)}%</text>`,
  )
}

const FILE_KINDS: Array<[RegExp, string]> = [
  [/(^|\/)(CLAUDE|AGENTS|MEMORY)\.md$/i, CLAY],
  [/\.(md|mdx|txt|docx?|pdf)$/i, SKY],
  [/\.(tsx?|jsx?|py|sh|ps1|rs|go|java|html|css)$/i, OLIVE],
  [/\.(png|jpe?g|gif|webp|svg|mp4)$/i, FIG],
  [/\.(json|ya?ml|toml|env|ini|csv|xlsx?)$/i, KRAFT],
]
export const fileColor = (path: string) => FILE_KINDS.find(([re]) => re.test(path))?.[1] ?? CLOUD

/** A page, coloured by the kind of file. Memory files carry a spark. */
export function fileIcon(path: string): string {
  const color = fileColor(path)
  const mark = /(^|\/)(CLAUDE|AGENTS|MEMORY)\.md$/i.test(path)
    ? `<path d="M8 6.5l1.1 2.9L12 10.5l-2.9 1.1L8 14.5l-1.1-2.9L4 10.5l2.9-1.1z" fill="#ffffff"/>`
    : line('M5.5 8.5h5M5.5 11.5h5', '#ffffff', 1.3)
  return SVG(16, 16, `<path d="M3 1h7l3 3v11H3z" fill="${color}"/><path d="M10 1v3h3z" fill="#ffffff" opacity="0.55"/>${mark}`)
}

/** A connector's logo with its call count, pulsing while a call runs. */
export function connectorTile(logo: string | undefined, name: string, count: number, live: boolean): string {
  const letter = esc((name[0] ?? '?').toUpperCase())
  const tile =
    logo ??
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32"><rect width="32" height="32" rx="8" fill="${OLIVE}"/><text x="16" y="21.5" text-anchor="middle" ${FONT} font-size="16" font-weight="700" fill="#ffffff">${letter}</text></svg>`
  const label = count > 99 ? '99+' : String(count)
  const w = label.length > 1 ? 9 + label.length * 4 : 15
  const ring = live ? lap(0, 6, 34, 34, 10, CLAY) : ''
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 44 42" width="44" height="42">' +
    tile.replace('<svg ', '<svg x="1" y="7" ') +
    ring +
    `<rect x="${42 - w}" y="1" width="${w}" height="15" rx="7.5" fill="${CLAY}" stroke="#ffffff" stroke-width="1.5"/>` +
    `<text x="${42 - w / 2}" y="12" text-anchor="middle" ${FONT} font-size="10" font-weight="700" fill="#ffffff">${label}</text>` +
    '</svg>'
  )
}

/** `links` is set on the Graphify counter only: it spans both columns and shows `value` nodes and `links` links. */
export type Chip = { id: SectionId; value: string; live: boolean; links?: string }

/** The Claude mark: still when idle, turning in full circles while Claude works. */
function mark(cx: number, cy: number, size: number, working: boolean): string {
  const shape = `<path d="${CLAUDE_PATH}" fill="${CLAY}" transform="translate(${-size / 2} ${-size / 2}) scale(${size / 24})"/>`
  return `<g transform="translate(${cx} ${cy})">${working ? `${TURN}<g ${looping('li-turn', 1.2)}>${shape}</g>` : shape}</g>`
}

/** The Claude mark on its own, for the top of the agent tree. */
export const claudeMark = (size: number) => SVG(size, size, mark(size / 2, size / 2, size, false))

export const CARD_W = 150
export const CARD_H = 246
const ROW_STEP = 27
/** How tall the counters are: a row for each pair, and a row of its own for the wide Graphify counter. */
export const gridH = (chips: Chip[]) => Math.ceil(chips.length / 2) * ROW_STEP + 5
/** From 10,000 a count is shortened, so both fit in the wide counter. */
const short = (n: string) => (Number(n) >= 10000 ? `${Math.round(Number(n) / 1000)}k` : n)

export type CardPart = 'spark' | 'grid'
/** Where each part of the card starts and how tall it is; together they make CARD_H. */
export const CARD_PARTS: Record<CardPart, { y: number; h: number }> = {
  spark: { y: 0, h: 106 },
  grid: { y: 128, h: 140 },
}

// The pet's frames take long to build and follow from its pose alone, so the last drawing is kept.
let drawnPet: { pose: Pose; body: string } | undefined
/** How many times the pet has been drawn afresh, for the tests. */
export const petDrawings = { count: 0 }
function petBody(pose: Pose, cx: number): string {
  if (drawnPet?.pose !== pose) {
    petDrawings.count += 1
    drawnPet = { pose, body: petPose2Svg(pose, cx, 84, 5, undefined, 5.6) }
  }
  return drawnPet.body
}

/**
 * The narrow card beside the to-do list: the pixel pet and one counter for each box.
 * No background of its own, so it sits inside the pane's box in a light or a dark theme.
 * Each part is its own image: only a part whose content changed is drawn again.
 */
export function liveCard(args: { working: boolean; chips: Chip[]; pose?: Pose }): Record<CardPart, string> {
  const { working, chips, pose = working ? 'working' : 'idle' } = args
  const mid = CARD_W / 2
  // The counters stand in two columns.
  const [cols, narrow, step, top] = [2, 70, 74, 130]
  const grid = chips
    .map((c, i) => {
      const x = 3 + (i % cols) * step
      const y = top + Math.floor(i / cols) * ROW_STEP
      // Eight counters stand before it, so the wide one always starts a row.
      const w = c.links === undefined ? narrow : step + narrow
      const unit = (word: string) => `<tspan font-size="9.5" font-weight="500"> ${word}</tspan>`
      const text = c.links === undefined ? esc(c.value) : `${esc(short(c.value))}${unit('nodes ·')} ${esc(short(c.links))}${unit('links')}`
      const color = SECTION_COLOR[c.id]
      return (
        `<rect x="${x}" y="${y}" width="${w}" height="23" rx="8" fill="${color}" fill-opacity="${c.live ? 0.4 : 0.2}" stroke="${color}" stroke-opacity="0.45"/>` +
        (c.live ? lap(x, y, w, 23, 8, color) : '') +
        iconAt(c.id, x + 8, y + 5, 13, color, 2.4) +
        `<text x="${x + w - 8}" y="${y + 16}" text-anchor="end" ${FONT} font-size="${c.links === undefined ? 12 : 11}" font-weight="700" fill="${color}">${text}</text>`
      )
    })
    .join('')
  const part = (id: CardPart, body: string, h = CARD_PARTS[id].h) => SVG(CARD_W, h, body, `0 ${CARD_PARTS[id].y} ${CARD_W} ${h}`)
  return {
    // glowup's pixel pet in place of the Claude mark: 5 units a pixel across and a little more down, feet a little below the middle.
    spark: part('spark', petBody(pose, mid)),
    grid: part('grid', grid, gridH(chips)),
  }
}

// The desktop pauses every animation in a mod's frame once the app rests, and a frame loaded then shows one still picture.
// Its rule is `body[marginwidth="1"] *{animation-play-state:paused!important}`: this one is more specific, so the loops run.
export const AWAKE = '<style>body[marginwidth] svg,body[marginwidth] svg *{animation-play-state:running!important}</style>'

/** A whole picture with a loop in it, made to keep moving in a frame the app has paused. */
export const awake = (svg: string) => (svg.startsWith('<svg') && svg.includes('animation:') ? svg.replace('>', `>${AWAKE}`) : svg)

/**
 * A redraw reloads a picture and would snap every loop back to its start, which looks like rocking.
 * This starts each loop where the clock says it already is, so circles carry on round.
 */
export function phased(svg: string, now: number): string {
  return awake(svg.replace(/(animation:[\w-]+ ([\d.]+)s [\w-]+) infinite/g, (_, head, dur) => `${head} -${((now % (Number(dur) * 1000)) / 1000).toFixed(3)}s infinite`))
}

/** True for a drawing with something travelling round: a spinning ring, or a light lapping a box. */
const goesRound = (svg: string) => /animation:li-(turn|lap) /.test(svg)

/**
 * How to draw a picture so its circles run all the way round, the way the logo does: in a frame,
 * with markup that stays the same from one redraw to the next. Only a real change to the picture
 * (a count, a name) draws it again, and then from the point the circle had reached.
 */
export function turning() {
  const held = new Map<string, { plain: string; source: string }>()
  // `framed`: a picture drawn in a frame, held still however it moves, since a new source reloads it.
  return (key: string, plain: string, now: number, framed = false): { source: string; isInteractive: boolean } => {
    if (!framed && !goesRound(plain)) {
      held.delete(key)
      return { source: phased(plain, now), isInteractive: false }
    }
    const last = held.get(key)
    const source = last?.plain === plain ? last.source : phased(plain, now)
    held.set(key, { plain, source })
    return { source, isInteractive: true }
  }
}

/**
 * A to-do mark drawn bigger (16px), level with the middle of its step's first line.
 * Only the frame around the drawing changes; the drawing and its spin are untouched.
 */
export const MARK_H = 22
export const enlarged = (svg: string) => svg.replace('viewBox="0 0 14 14" width="14" height="14"', `viewBox="0 -2.625 14 19.25" width="16" height="${MARK_H}"`)

/** The plan's name, the same size as the steps under it. */
export function planTitle(lines: string[], width: number): string {
  return SVG(
    width,
    stepHeight(lines.length),
    lines.map((line, i) => `<text x="0" y="${i * STEP_LINE_H + 17}" ${FONT} font-size="16" font-weight="700" fill="#e8e6dc">${esc(line)}</text>`).join(''),
  )
}

/** One step's text, larger than the app's own. Lines are already wrapped; a done step is grey and struck out. */
export const STEP_LINE_H = MARK_H
export const stepHeight = (lines: number) => lines * STEP_LINE_H
export function stepText(lines: string[], status: 'pending' | 'in_progress' | 'completed', width: number): string {
  const look =
    status === 'completed' ? `fill="#8f8d84" text-decoration="line-through"` : status === 'in_progress' ? `fill="${CLAY}" font-weight="700"` : `fill="#a8a69d"`
  return SVG(
    width,
    stepHeight(lines.length),
    lines.map((line, i) => `<text x="0" y="${i * STEP_LINE_H + 17}" ${FONT} font-size="16" ${look}>${esc(line)}</text>`).join(''),
  )
}

export const STRIP_H = 34

// Where the title starts, and a safe width for one character of the strip's bold 13px text.
const STRIP_TEXT_X = 36
const STRIP_CHAR = 8.5
// The count ends this far from the strip's right edge, and the fold arrow takes this much just left of it.
const STRIP_END = 8
const STRIP_ARROW = 28

/** One column of the pane in the app, in pixels: the strip is sized by it to reach the box's right edge. */
export const COL_PX = 7.5

/**
 * The app's columns run a little wider than COL_PX, so the drawing reaches this much further right.
 * Only the lit rectangle uses it: the gap to the box's border then matches the one on the left.
 */
// The Graphify strip is a few pixels longer, so its count stands nearer the button beside it.
export const stripReach = (width: number, id?: SectionId) => Math.round(width * 0.03) + (id === 'graph' ? 5 : 0)

/** The narrowest strip that holds this title. Anything narrower keeps the ordinary title row. */
export const stripFits = (title: string, width: number) => width >= STRIP_TEXT_X + title.length * STRIP_CHAR + 12

/** The count that fits beside the title: as written, then cut short, then none. */
function stripCount(title: string, right: string, width: number, arrow = STRIP_ARROW, char = STRIP_CHAR): string {
  const room = width - STRIP_TEXT_X - title.length * STRIP_CHAR - 10 - STRIP_END - arrow
  const parts = right.replace(' of ', '/').split(' · ')
  // Three parts (which graph, nodes, links) lose the links first, then the graph's name.
  const three = parts.length > 2
  const short = three ? `${parts[0]} · ${parts[1]}` : parts[0]!
  return [right, short, parts[three ? 1 : 0]!].find(r => r.length * char <= room) ?? ''
}

/** Whether a wide fold button fits between the title and the arrow's place. */
export const wideFold = (id: SectionId, title: string, right: string, width: number) =>
  width - arrowInset(id, title, right, width) - STRIP_TEXT_X - title.length * STRIP_CHAR >= 52

/** How far from the strip's right edge the fold arrow's own right edge sits: just left of the count. */
export const arrowInset = (id: SectionId, title: string, right: string, width: number) => {
  const count = stripCount(title, right, width)
  if (!count) return STRIP_END
  const wide = STRIP_END + count.length * STRIP_CHAR + 6
  // The to-do box is spaced as it should be. The others get the same gap you see there, measured
  // against what their digits really take up, and never less than before.
  if (id === 'todo') return wide
  const spaced = Math.max(wide, STRIP_END + count.length * 7.5 + 20)
  // Graphify stays where it was; every other box has its arrow a little further left.
  return id === 'graph' ? spaced : spaced + 8
}

/**
 * A box's title row. In use it gains the card's lit rectangle, with the same light going round it;
 * the icon, title and count are in the same places either way, so nothing moves when it lights.
 */
export function titleStrip(id: SectionId, title: string, right: string, width: number, lit: boolean): string {
  const w = Math.round(width)
  const full = w + stripReach(w, id)
  const color = SECTION_COLOR[id]
  const label = (x: number, anchor: string, said: string) =>
    `<text x="${x}" y="22" text-anchor="${anchor}" ${FONT} font-size="13" font-weight="700" fill="${color}">${esc(said)}</text>`
  return SVG(
    full,
    STRIP_H,
    (lit
      ? `<rect x="1" y="1" width="${full - 2}" height="${STRIP_H - 2}" rx="10" fill="${color}" fill-opacity="0.2" stroke="${color}" stroke-opacity="0.45"/>` +
        lap(1, 1, full - 2, STRIP_H - 2, 10, color)
      : '') +
      iconAt(id, 6, 4, 26, color, 2) +
      label(STRIP_TEXT_X, 'start', title) +
      // The Graphify count ends 11px short: clear of the lit outline's light, with a little air before the button.
      // The graph box has no fold arrow, so its longer count gets that room, at what its digits really take up.
      label(id === 'graph' ? full - 11 : w - STRIP_END, 'end', id === 'graph' ? stripCount(title, right, full - 8, 0, 7.5) : stripCount(title, right, w)),
  )
}
