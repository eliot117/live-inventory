import { expect, mock, test } from 'claude-code/testing'

type On = Parameters<NonNullable<Parameters<typeof test>[2]>>[1]

import { NO_TEAM, modelName, treeOf, treeSvg, withAgent, withModels, withSession } from './agents'
import { MOST_LINES, altText, fewLines, liveCard, progressBar, stepIcon, sectionIcon, kindIcon, monogram, connectorTile , titleStrip, stripFits, arrowInset, LAP_MS, petDrawings } from './art'
import { moves, stillAt, ticker, travels, turns } from './motion'
import { LAYOUT, graphHeight, graphSvg, readGraph } from './graph'
import { webParts } from './panel'
const MEMORY = [
  { path: '/Users/test/vault/CLAUDE.md', type: 'Project', tokens: 500 },
  { path: '/Users/test/dev/browser-harness/SKILL.md', type: 'User', tokens: 300 },
]

/**
 * The fake disk's key for a path. The mod finds the home folder as the part of its own folder before
 * /.claude/ (the whole folder when run from anywhere else), so everything under home/.claude/ is keyed
 * as ~/.claude/... and the tests pass wherever the package sits.
 */
const disk = (path: string) => {
  const p = path.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')
  const at = p.indexOf('/.claude/')
  return at === -1 ? p : `~${p.slice(at)}`
}

/** Mocks every $ call the mod makes. `files` is the fake disk. */
type Cmd = { name: string; description: string; source: string; plugin?: string }

// What the hooks' request script answers in this test, given its arguments.
let answerRequest: (argv: string[]) => object | Promise<object> = () => ({ ok: false, error: 'no request expected' })

// Told about every file read, for a test that watches them.
let onRead: (path: string, length?: number) => void = () => {}

/** How many times the mod has asked for the pane to be drawn again. */
let redraws = 0

function setup(on: On, files: Record<string, string>, opened: string[], runs: string[][], commands: Cmd[] = [], gate?: Promise<void>, history: unknown[] = [], onTool?: (e: unknown) => unknown, said: string[] = []) {
  on('session.start', async ($, e) => ({ cwd: e.cwd }) as never)
  on('command.register', async () => ({ value: undefined }) as never)
  on('command.list', async () => ({ value: commands }) as never)
  on('command.run', async () => ({}) as never)
  const clock = mock.clock(on, { now: 1_000_000 })
  on('session.id', async () => ({ value: 'sid' }) as never)
  on('session.cwd', async () => ({ value: '/Users/test/vault' }) as never)
  on('session.messages', async () => ({ value: history }) as never)
  on('session.usage', async () =>
    ({
      value: {
        context: {
          tokens: 1000,
          window: 1_000_000,
          breakdown: {
            memoryFiles: MEMORY,
            skills: { totalSkills: 1, includedSkills: 1, tokens: 10, skillFrontmatter: [{ name: 'video-prep', source: 'userSettings', tokens: 10 }] },
          },
        },
      },
    }) as never,
  )
  // The hooks' request script is installed unless a test says otherwise: the build buttons need it.
  on('fs.exists', async ($, e) => {
    const path = disk((e as { path: string }).path)
    return { value: path.endsWith('graphify-request.py') ? !files.noRequestScript : path in files } as never
  })
  on('fs.read', async ($, e) => {
    const { path, as, length } = e as { path: string; as?: string; length?: number }
    onRead(disk(path), length)
    const text = files[disk(path)] ?? ''
    return { value: as === 'bytes' ? { base64: btoa(String.fromCharCode(...new TextEncoder().encode(text))) } : text } as never
  })
  on('fs.rename', async ($, e) => {
    const { from, to } = e as { from: string; to: string }
    files[disk(to)] = files[disk(from)]!
    delete files[disk(from)]
    return { value: undefined } as never
  })
  on('fs.write', async ($, e) => {
    const { path, text } = e as { path: string; text: string }
    files[disk(path)] = text
    return { value: undefined } as never
  })
  on('process.run', async ($, e) => {
    const argv = [...(e as { argv: readonly string[] }).argv]
    runs.push(argv)
    if (argv.some(a => a.endsWith('graphify-request.py'))) return { value: { exitCode: 0, stdout: `${JSON.stringify(await answerRequest(argv))}\n`, stderr: '' } } as never
    const run = e as { env?: Record<string, string>; init?: { env?: Record<string, string> } }
    const env = run.init?.env ?? run.env
    // Windows passes the file to open in the environment.
    const opening = env?.MODS_PATH
    if (opening) runs.push(['MODS_PATH', opening])
    // The system's opener fails when a test says so.
    if (env?.MODS_OPEN && files.noBrowser) return { value: { exitCode: 1, stdout: '', stderr: '' } } as never
    if (argv[0] === 'rm') delete files[disk(argv[2]!)]
    // What the system's file joiner does for graph-panel.html: it puts each kept block in a tag's place, by bytes.
    if (env?.MODS_PARTS) {
      const src = new TextEncoder().encode(files[disk(env.MODS_SRC!)]!)
      let out = ''
      let at = 0
      for (const line of env.MODS_PARTS.split('\n')) {
        const [start, end, file] = line.split('\t')
        out += new TextDecoder().decode(src.slice(at, Number(start))) + files[disk(file!)]!
        at = Number(end)
      }
      files[disk(env.MODS_OUT!)] = out + new TextDecoder().decode(src.slice(at))
    }
    return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
  })
  on('ui.invalidate', async () => ((redraws += 1), { value: undefined }) as never)
  on('ui.open', async ($, e) => {
    opened.push((e as { id: string }).id)
    return { value: { id: (e as { id: string }).id } } as never
  })
  // What is open now: an open adds the pane, a close takes it away.
  on('ui.panes', async () => {
    const last = opened.filter(x => x.endsWith('live-inventory')).pop()
    return { value: last === 'live-inventory' ? [{ id: last, title: 'Live Inventory', isShown: false, isFocused: false, isPlaced: true }] : [] } as never
  })
  on('ui.close', async ($, e) => {
    opened.push(`closed:${(e as { id: string }).id}`)
    return { value: undefined } as never
  })
  on('ui.toast', async (_$, e) => (said.push(String((e as { text?: string }).text)), { value: undefined }) as never)
  on('tool.call', async (_$, e) => {
    const answer = onTool?.(e)
    if (answer) return answer as never
    if (gate) await gate
    return { result: 'ok' } as never
  })
  return clock
}

type Ui = { findAll: (q: Record<string, unknown>) => Promise<Array<{ props: Record<string, unknown>; text?: string }>> }

/** How many to-do marks of one kind show: drawn icons in the app, glyphs in the terminal. */
// A box's title row is a drawing in the app and plain text in the terminal.
async function titleRows(ui: Ui) {
  return (await ui.findAll({ type: 'Svg' })).filter(s => /^[A-Z].* box(, in use)?$/.test(String(s.props.alt)))
}

// Whether the graph box's title row, drawn in the app and text in the terminal, reads as given.
async function headSays(ui: Ui & { find: (q: Record<string, unknown>) => Promise<unknown> }, surface: string, line: RegExp) {
  if (surface === 'desktop') return (await titleRows(ui)).some(r => line.test(String(r.props.source)))
  return Boolean(await ui.find({ text: line }))
}

async function marks(ui: Ui, surface: string, kind: 'done' | 'in progress' | 'waiting') {
  if (surface === 'desktop') return (await ui.findAll({ type: 'Svg' })).filter(s => s.props.alt === kind).length
  const glyph = kind === 'done' ? /^✓$/ : kind === 'in progress' ? /^●$/ : /^○$/
  return (await ui.findAll({ type: 'Text', text: glyph })).length
}

const paneProps = { title: 'Live Inventory', isFocused: false, bodyColumns: 48, placement: 'dock' } as never

for (const surface of ['desktop', 'terminal'] as const) {
  test(`lists connectors, files and skills in the pane (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const opened: string[] = []
    const clock = setup(on, {}, opened, [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()

    // A loose signature: the full tool-input union is too heavy for tsc here.
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 't1', query: 'offer' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 't2', query: 'offer 2' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000b__fireflies_get_transcript', tool_use_id: 't3', transcriptId: 'x' })
    await call({ tool: 'Read', tool_use_id: 't4', file_path: '/Users/test/x/offer.md' })
    await call({ tool: 'Skill', tool_use_id: 't5', skill: 'video-prep' })
    await clock.settle()

    expect(opened, 'the pane opened by itself').toContain('live-inventory')

    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    for (const text of ['Gmail', 'Fireflies', 'offer.md', 'video-prep', 'CLAUDE.md', 'auto', 'browser-harness', 'always loaded']) {
      expect(await ui.find({ text: new RegExp(text) }), `${text} shows`).toBeDefined()
    }
    expect(await ui.find({ text: /SKILL\.md/ }), 'a SKILL.md is not a context file').toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /None used yet/ }), 'no empty box').toBeUndefined()
    expect(await ui.find({ text: /Slack/ }), 'an unused connector does not show').toBeUndefined()
    if (surface === 'desktop') {
      const logos = (await ui.findAll({ type: 'Svg' })).filter(l => /, \d+ calls?$/.test(String(l.props.alt)))
      expect(logos.length, 'one logo per connector').toBe(2)
      expect(String(logos.find(l => String(l.props.alt).startsWith('Gmail'))?.props.alt), 'Gmail badge').toContain('2 calls')
      expect(String(logos.find(l => String(l.props.alt).startsWith('Fireflies'))?.props.source), 'a real logo').toContain('<svg')
    } else {
      expect(await ui.find({ type: 'Text', text: /^2x$/ }), 'Gmail has two calls').toBeDefined()
      expect(await ui.find({ type: 'Text', text: /^1x$/ }), 'Fireflies has one call').toBeDefined()
    }
  })

  test(`a gws Bash call is a CLI connector; a SKILL.md read is a skill (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'Bash', tool_use_id: 'b1', command: `cd ~; gws gmail users messages list --params '{"userId":"me","q":"from:sam"}'` })
    await call({ tool: 'Bash', tool_use_id: 'b2', command: `cd ~ && gws calendar events list --params '{"calendarId":"primary"}'` })
    await call({ tool: 'Bash', tool_use_id: 'b3', command: 'echo gwsx; ls ~/gws' })
    await call({ tool: 'Read', tool_use_id: 'r1', file_path: '/Users/test/.claude/skills/foo/SKILL.md' })
    await clock.settle()

    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    expect(await ui.find({ text: /Gmail/ }), 'gws gmail is Gmail').toBeDefined()
    expect(await ui.find({ text: /Google Calendar/ }), 'gws calendar is Google Calendar').toBeDefined()
    expect(await ui.find({ text: /via CLI/ }), 'tagged via CLI').toBeDefined()
    expect(await ui.find({ text: /Google Workspace/ }), 'gwsx is not gws').toBeUndefined()
    expect(await ui.find({ text: /^\/?foo$|foo/ }), 'the skill is named for its folder').toBeDefined()
    expect(await ui.find({ text: /SKILL\.md/ }), 'not a context file').toBeUndefined()
  })

  test(`pressing a connector shows its calls; pressing again hides them (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 't1', query: 'offer from Sam' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000b__fireflies_get_transcript', tool_use_id: 't2', transcriptId: '01M46QSH' })
    await clock.settle()

    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    expect(await ui.find({ text: /search threads/ }), 'closed at first').toBeUndefined()
    await ui.press({ key: 'c:gmail' })
    expect(await ui.find({ text: /search threads/ }), 'the call shows').toBeDefined()
    expect(await ui.find({ text: /offer from Sam/ }), 'its query shows').toBeDefined()
    expect(await ui.find({ text: /get transcript/ }), 'only one list open').toBeUndefined()

    await ui.press({ key: 'c:fireflies' })
    expect(await ui.find({ text: /get transcript/ }), 'Fireflies list open').toBeDefined()
    expect(await ui.find({ text: /search threads/ }), 'Gmail list closed').toBeUndefined()

    await ui.press({ key: 'c:fireflies' })
    expect(await ui.find({ text: /get transcript/ }), 'second press closes it').toBeUndefined()
  })

  test(`switched off in switches.json, the pane draws nothing of its own (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = { '~/.claude/mods/switches.json': JSON.stringify({ 'live-inventory': false }) }
    const opened: string[] = []
    const runs: string[][] = []
    const clock = setup(on, files, opened, runs)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 't1', query: 'offer' })
    await clock.settle()

    expect(opened, 'no pane pops open while off').not.toContain('live-inventory')
    const ran = (await $.command.run({ command: 'inventory', args: '' } as never)) as { text?: string }
    expect(ran.text ?? '', 'the command says it is off').toContain('Live Inventory is off')

    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    expect(await ui.find({ text: /Connectors|Gmail|Skills/ }), 'nothing of its own').toBeUndefined()
    expect(await ui.find({ text: /Turned off/ }), 'one off line').toBeDefined()

    // Turned back on, an open request from /mods opens the pane and is removed.
    files['~/.claude/mods/switches.json'] = '{}'
    files['~/.claude/mods/.open-live-inventory-sid'] = ''
    await clock.advance(3500)
    expect(opened, 'the open request opened the pane').toContain('live-inventory')
    expect(runs.some(r => r[0] === 'rm'), 'the request file was removed').toBe(true)
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`connectors are named from the server name or the tool names, never a raw id (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    // Made-up ids: on a real account each claude.ai connector has its own random id.
    const kit = 'mcp__00000000-0000-0000-0000-0000000000c1__'
    await call({ tool: `${kit}list_landing_pages`, tool_use_id: 'k1' })
    // list_posts alone could be Kit or Circle; this server already showed it is Kit.
    await call({ tool: `${kit}list_posts`, tool_use_id: 'k2' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-0000000000c2__list_spaces', tool_use_id: 'c1' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-0000000000c3__call-actor', tool_use_id: 'a1', actor: 'demo/scraper' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-0000000000c4__notion-search', tool_use_id: 'n1', query: 'roadmap' })
    await call({ tool: 'mcp__plugin_demo_fireflies__fireflies_search', tool_use_id: 'f1', query: 'kickoff' })
    await call({ tool: 'mcp__claude_ai_Slack__slack_search_public', tool_use_id: 's1', query: 'launch' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-0000000000c5__do_something_new', tool_use_id: 'x1' })
    await clock.settle()

    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    for (const key of ['kit', 'circle', 'apify', 'notion', 'fireflies', 'slack', 'connector']) {
      expect(await ui.find({ key: `c:${key}` }), `${key} row`).toBeDefined()
    }
    expect(await ui.find({ text: /00000000|c5\b/ }), 'no raw server id').toBeUndefined()
    await ui.press({ key: 'c:kit' })
    expect(await ui.find({ text: /list landing pages/ }), 'Kit call').toBeDefined()
    expect(await ui.find({ text: /list posts/ }), 'the ambiguous call joined Kit').toBeDefined()
  })
}

const SW = '~/.claude/mods/switches.json'

for (const surface of ['desktop', 'terminal'] as const) {
  test(`there is no Hide button (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    expect(await ui.find({ key: 'hide' }), 'no Hide button').toBeUndefined()
  })

  // graph.html as graphify writes it, with a name outside ASCII before the tag: places are counted in bytes.
  const DRAWING = 'var vis={}; var end="</script>"'
  const graphPage = async (answer: string) => {
    const hash = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-384', new TextEncoder().encode(DRAWING)))))
    const html = `<html><head><title>graphify - é/graph.html</title>\n<script src="https://unpkg.com/vis.min.js"\n  integrity="sha384-${hash}"\n  crossorigin="anonymous"></script>\n<style>body{}</style></head><body>données</body></html>`
    return { html, answer }
  }
  // The fake disk, web and file joiner for Open.
  const openSetup = (on: any, page: { html: string; answer: string }, panel: () => unknown) => {
    const files: Record<string, string> = { '/Users/test/vault/graphify-out/graph.html': page.html }
    const runs: string[][] = []
    const seen = { fetched: [] as string[], tabs: [] as string[], files, runs }
    const clock = setup(on, files, [], runs, undefined, undefined, undefined, e => {
      const call = e as { tool: string; url?: string }
      if (call.tool !== 'mcp__Claude_Browser__preview_start') return undefined
      seen.tabs.push(String(call.url))
      return panel()
    })
    on('http.fetch', async (_$: unknown, e: unknown) => {
      seen.fetched.push((e as { url: string }).url)
      return { value: { status: 200, ok: true, headers: {}, text: page.answer } }
    })
    return { ...seen, clock }
  }
  const toBrowser = (runs: string[][]) => runs.some(r => r[0] === 'MODS_PATH' || r[0] === 'open' || r.join(' ').includes('xdg-open'))
  const openPane = async (engine: any, clock: { settle: () => Promise<void> }) => {
    await engine.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    return engine.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
  }

  test(`Open puts a copy that needs no web in a new side panel tab (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const page = await graphPage(DRAWING)
    const seen = openSetup(on, page, () => ({ result: 'ok' }))
    const ui = await openPane($, seen.clock)
    expect(await ui.find({ key: 'graph-hide' }), 'Open replaces Hide').toBeUndefined()
    await ui.press({ key: 'graph-open' })
    expect(seen.tabs, 'a tab of the side panel').toEqual(['file:///Users/test/vault/graphify-out/graph-panel.html'])
    const copy = seen.files['/Users/test/vault/graphify-out/graph-panel.html']!
    expect(copy, 'no web address for scripts or styles').not.toMatch(/(<script\b[^>]*\ssrc|<link\b[^>]*\shref)\s*=\s*["']?(https?:)?\/\/|@import\s+(url\()?["']?(https?:)?\/\//i)
    expect(copy, 'the library is inside, its closing tag made safe').toContain('<script>\nvar vis={}; var end="<\\/script>"\n</script>\n<style>')
    expect(copy, 'the rest is as it was').toContain('é/graph.html</title>')
    expect(copy, 'the rest is as it was').toContain('<body>données</body>')
    expect(seen.files['/Users/test/vault/graphify-out/graph.html'], 'the original is untouched').toBe(page.html)
    await ui.press({ key: 'graph-open' })
    expect(seen.tabs.length, 'opens again').toBe(2)
    expect(seen.fetched, 'fetched once').toEqual(['https://unpkg.com/vis.min.js'])
    expect(toBrowser(seen.runs), 'never the browser').toBe(false)
    expect(await ui.find({ key: 'open-note' }), 'no message').toBeUndefined()
  })

  test(`Open switches to the graph's tab when it is already open (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const page = await graphPage(DRAWING)
    const url = 'file:///Users/test/vault/graphify-out/graph-panel.html'
    const used: string[] = []
    let open = false
    setup(on, { '/Users/test/vault/graphify-out/graph.html': page.html }, [], [], undefined, undefined, undefined, e => {
      const call = e as { tool: string; tabId?: string }
      used.push(call.tool.split('__').pop()!)
      if (call.tool === 'mcp__Claude_Browser__preview_start') open = true
      if (call.tool === 'mcp__Claude_Browser__tabs_context') return { result: JSON.stringify({ tabs: open ? [{ tabId: 'tab-7', origin: url }] : [] }) }
      return { result: 'ok' }
    })
    on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: page.answer } }) as never)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    await ui.press({ key: 'graph-open' })
    used.length = 0
    await ui.press({ key: 'graph-open' })
    expect(used, 'the same tab, brought forward').toEqual(['tabs_context', 'tabs_select', 'show_pane'])
  })

  test(`Open uses the default browser when the app keeps the graph tab behind (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const page = await graphPage(DRAWING)
    const runs: string[][] = []
    const opened: string[] = []
    const said: string[] = []
    const files: Record<string, string> = { '/Users/test/vault/graphify-out/graph.html': page.html }
    setup(on, files, opened, runs, undefined, undefined, undefined, e => {
      const call = e as { tool: string }
      if (call.tool === 'mcp__ccd_view__show_pane') return { result: 'What you asked for is open as a tab, but another tab stays in front of it. Tell the user which tab to pick.' }
      return { result: 'ok' }
    }, said)
    on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: page.answer } }) as never)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    opened.length = 0
    runs.length = 0
    await ui.press({ key: 'graph-open' })
    expect(runs.some(r => /Start-Process|xdg-open/.test(r.join(' '))), 'handed to the system').toBe(true)
    expect(opened, 'own panel left as it was').toEqual([])
    expect(said.filter(t => t.includes('Browser tab')), 'no notice').toEqual([])
    expect(await ui.find({ key: 'open-note' }), 'no message').toBeUndefined()

    const typed = async () => ((await $.command.run({ command: 'graphify-box', args: 'open' } as never)) as { text?: string }).text
    expect(await typed(), 'the command names the browser').toBe('Opened the graph in your default browser.')
    files.noBrowser = 'yes'
    const unseen = /^Open: the app did not bring the graph to the front\. The page is .*graph-panel\.html/
    expect(await typed(), 'the browser failed too').toMatch(unseen)
    expect(await ui.find({ text: unseen }), 'said in the box').toBeDefined()
  })

  test(`Open names the page when nothing brought it to the front (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const page = await graphPage(DRAWING)
    const files = { '/Users/test/vault/graphify-out/graph.html': page.html }
    const clock = setup(on, files, [], [], undefined, undefined, undefined, e => ((e as { tool: string }).tool === 'mcp__ccd_view__show_pane' ? { deny: 'no window' } : { result: 'ok' }))
    on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: page.answer } }) as never)
    const ui = await openPane($, clock)
    await ui.press({ key: 'graph-open' })
    expect(await ui.find({ text: /Open: the app did not bring the graph to the front\. The page is .*graph-panel\.html/ }), 'message').toBeDefined()
  })

  test(`/graphify-box open shows the graph (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const seen = openSetup(on, await graphPage(DRAWING), () => ({ result: 'ok' }))
    await openPane($, seen.clock)
    const ran = (await $.command.run({ command: 'graphify-box', args: 'open' } as never)) as { text?: string }
    expect(ran.text).toBe('Opened the graph in the side panel.')
    expect(seen.tabs.length, 'one tab').toBe(1)
  })

  test(`Open says so in the box when the side panel cannot show it (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const seen = openSetup(on, await graphPage(DRAWING), () => ({ deny: 'no side panel here' }))
    const ui = await openPane($, seen.clock)
    await ui.press({ key: 'graph-open' })
    expect(await ui.find({ text: /Open: the side panel could not open it \(no side panel here\)\. The page is .*graph-panel\.html/ }), 'message').toBeDefined()
    expect(toBrowser(seen.runs), 'never the browser').toBe(false)
  })

  test(`Open refuses a library that does not match the page's fingerprint (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const seen = openSetup(on, await graphPage('something else'), () => ({ result: 'ok' }))
    const ui = await openPane($, seen.clock)
    await ui.press({ key: 'graph-open' })
    expect(await ui.find({ text: /Open: what unpkg\.com sent does not match the fingerprint/ }), 'message').toBeDefined()
    expect(seen.tabs, 'nothing opened').toEqual([])
    expect(seen.files['/Users/test/vault/graphify-out/graph-panel.html'], 'nothing written').toBeUndefined()
    expect(toBrowser(seen.runs), 'never the browser').toBe(false)
  })

  test(`a graph too big for one picture still draws, and the box names it (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const nodes = Array.from({ length: 900 }, (_, i) => ({ id: `n${i}`, label: `a fairly long node name number ${i}`, community: i % 9 }))
    const links = Array.from({ length: 1800 }, (_, i) => ({ source: `n${i % 900}`, target: `n${(i * 7 + (i % 9) + 1) % 900}` }))
    const big = JSON.stringify({ nodes, links })
    const view = readGraph(big, 1)!
    for (const width of [300, 420, 840]) {
      expect(graphSvg(view, width, graphHeight(view.top.length)).length, `as sent, ${width} wide`).toBeLessThanOrEqual(131072)
    }
    const clock = setup(on, { '/Users/test/vault/graphify-out/graph.json': big }, [], [])
    on('fs.stat', async () => ({ value: { size: big.length, mtimeMs: 5, kind: 'file', isLink: false } }) as never)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    expect(await ui.find({ text: /could not draw/ }), 'no error').toBeUndefined()
    expect(await headSays(ui, surface, /Folder · \d+ nodes/), 'names the graph').toBe(true)
  })

  const tiny = JSON.stringify({ nodes: [{ id: 'a', label: 'a' }, { id: 'b', label: 'b' }], links: [{ source: 'a', target: 'b' }] })
  const turnEnd = { turnId: 't1', answer: '', reason: 'answer', durationMs: 1, steps: 1 } as never

  const statusFile = (state: string, updatedAt: number, error = '') => JSON.stringify({ v: 1, state, updatedAt, error })

  for (const kind of ['folder', 'session'] as const) {
    test(`the ${kind} button asks the hooks for that graph, reads creating, then shows it (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
      const files: Record<string, string> = {}
      const runs: string[][] = []
      const folder = `/Users/test/vault${kind === 'session' ? '/graphify-session' : ''}`
      on('command.run', { command: 'graphify' }, async () => {
        throw new Error('nothing may be sent to the chat')
      })
      on('turn.complete', async () => ({ text: '' }) as never)
      answerRequest = () => ({ ok: true, state: 'running', status: '/state/s.json', folder })
      const clock = setup(on, files, [], runs)
      on('fs.stat', async () => ({ value: { size: tiny.length, mtimeMs: 9, kind: 'file', isLink: false } }) as never)
      files['/state/s.json'] = statusFile('running', Number.MAX_SAFE_INTEGER)
      await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
      await clock.settle()
      const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
      await ui.press({ key: `graph-${kind}` })
      await clock.settle()
      const calls = runs.filter(argv => argv.includes('--kind'))
      expect(calls.length, 'one request').toBe(1)
      expect(calls[0]!.slice(-6), 'kind, chat and folder').toEqual(['--kind', kind, '--sid', 'sid', '--cwd', '/Users/test/vault'])
      expect(await ui.find({ type: 'Text', text: /^ {2}creating {2}$/ }), 'reads creating').toBeDefined()
      expect(await ui.find({ text: /No graph (in|for)/ }), 'no empty line while creating').toBeUndefined()
      expect(await ui.find({ key: `graph-${kind === 'folder' ? 'session' : 'folder'}` }), 'the other button is hidden').toBeUndefined()
      expect((await ui.find({ type: 'Text', text: new RegExp(`^Your ${kind} Graphify graph is being created…$`) }))?.props.color, 'the line, in yellow').toBe('#ca8a04')

      files[`${folder}/graphify-out/graph.json`] = tiny
      files['/state/s.json'] = statusFile('done', 0)
      await clock.advance(3000)
      await clock.settle()
      expect(await ui.find({ type: 'Text', text: /^ {2}creating {2}$/ }), 'done').toBeUndefined()
      expect(await ui.find({ key: `graph-${kind}` }), 'its button is gone').toBeUndefined()
    })
  }

  test(`a refused, failed or dead build says why and offers the button again (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    let answer: object = { ok: false, error: 'The graphify Python package is not installed.' }
    answerRequest = () => answer
    const clock = setup(on, files, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    const press = async () => {
      await ui.press({ key: 'graph-folder' })
      await clock.settle()
      await clock.advance(3000)
      await clock.settle()
    }
    await press()
    expect(await ui.find({ text: /package is not installed/ }), 'refused').toBeDefined()
    answer = { ok: true, status: '/state/s.json', folder: '/Users/test/vault' }
    files['/state/s.json'] = statusFile('failed', 0, 'The build ran out of time.')
    await press()
    expect(await ui.find({ text: /ran out of time/ }), 'failed').toBeDefined()
    files['/state/s.json'] = statusFile('running', -1_000_000)
    await press()
    expect(await ui.find({ text: /stopped unexpectedly/ }), 'dead').toBeDefined()
    expect(await ui.find({ key: 'graph-folder' }), 'offered again').toBeDefined()
  })

  test(`a press on creating cancels the build (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const runs: string[][] = []
    answerRequest = argv => (argv.includes('cancel') ? { ok: true } : { ok: true, status: '/state/s.json', folder: '/Users/test/vault' })
    const clock = setup(on, files, [], runs)
    files['/state/s.json'] = statusFile('running', Number.MAX_SAFE_INTEGER)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    const press = async () => {
      await ui.press({ key: 'graph-folder' })
      await clock.settle()
    }
    const cancels = () => runs.filter(argv => argv.includes('cancel')).map(argv => argv.slice(-3))
    await press()
    await press()
    expect(cancels(), 'the job is asked to stop').toEqual([['cancel', '--folder', '/Users/test/vault']])
    expect(await ui.find({ type: 'Text', text: /^ {2}creating {2}$/ }), 'no longer creating').toBeUndefined()
    expect(await ui.find({ key: 'graph-session' }), 'both buttons are back').toBeDefined()
    expect(await ui.find({ text: /is being created/ }), 'no creating line').toBeUndefined()

    // Another chat cancelled it: the box stops quietly.
    await press()
    files['/state/s.json'] = statusFile('cancelled', 0)
    await clock.advance(3000)
    await clock.settle()
    expect(await ui.find({ type: 'Text', text: /^ {2}creating {2}$/ }), 'cancelled elsewhere').toBeUndefined()
    expect(await ui.find({ text: /build failed/ }), 'not a failure').toBeUndefined()
  })

  test(`a refused cancel says why and keeps following the build (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const said: string[] = []
    const files: Record<string, string> = {}
    answerRequest = argv => (argv.includes('cancel') ? { ok: false, error: 'It cannot be cancelled here.' } : { ok: true, status: '/state/s.json', folder: '/Users/test/vault' })
    const clock = setup(on, files, [], [], undefined, undefined, undefined, undefined, said)
    files['/state/s.json'] = statusFile('running', Number.MAX_SAFE_INTEGER)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    await ui.press({ key: 'graph-folder' })
    await clock.settle()
    await ui.press({ key: 'graph-folder' })
    await clock.settle()
    expect(said, 'why').toContain('It cannot be cancelled here.')
    expect(said.filter(t => t.startsWith('Cancelled')), 'not called cancelled').toEqual([])
    expect(await ui.find({ text: /is being created/ }), 'still followed').toBeDefined()
  })

  test(`a build cancelled before the hooks answer is stopped once they do (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const runs: string[][] = []
    let answer: (reply: object) => void = () => undefined
    const late = new Promise<object>(resolve => {
      answer = resolve
    })
    answerRequest = argv => (argv.includes('cancel') ? { ok: true } : late)
    const clock = setup(on, files, [], runs)
    files['/state/s.json'] = statusFile('running', Number.MAX_SAFE_INTEGER)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    const cancels = () => runs.filter(argv => argv.includes('cancel')).map(argv => argv.slice(-3))
    await ui.press({ key: 'graph-folder' })
    expect(await ui.find({ text: /is being created/ }), 'waiting for the answer').toBeDefined()
    await ui.press({ key: 'graph-folder' })
    expect(await ui.find({ text: /is being created/ }), 'cancelled at once').toBeUndefined()
    expect(cancels(), 'no folder to name yet').toEqual([])
    answer({ ok: true, status: '/state/s.json', folder: '/Users/test/vault' })
    await clock.settle()
    expect(cancels(), 'the job is stopped').toEqual([['cancel', '--folder', '/Users/test/vault']])
    expect(await ui.find({ text: /is being created/ }), 'stays cancelled').toBeUndefined()
  })

  for (const [name, refusal, toast] of [
    ['refused', async () => ({ ok: false, error: 'It cannot be cancelled here.' }), 'It cannot be cancelled here.'],
    ['failed', async () => Promise.reject(new Error('no python')), 'The build could not be cancelled.'],
  ] as const)
    test(`a late cancel that ${name} is said (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
      const said: string[] = []
      let answer: (reply: object) => void = () => undefined
      const late = new Promise<object>(resolve => {
        answer = resolve
      })
      answerRequest = argv => (argv.includes('cancel') ? refusal() : late)
      const clock = setup(on, {}, [], [], undefined, undefined, undefined, undefined, said)
      await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
      await clock.settle()
      const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
      await ui.press({ key: 'graph-folder' })
      await ui.press({ key: 'graph-folder' })
      expect(said, 'not said before the hooks answer').not.toContain(toast)
      answer({ ok: true, status: '/state/s.json', folder: '/Users/test/vault' })
      await clock.settle()
      expect(said, 'the build goes on').toContain(toast)
    })

  const LIST = '~/.claude/graphify-sessions.json'
  const HEAD = '~/.claude/projects/-Users-test-vault/sid.jsonl'
  const shared = JSON.stringify({ nodes: [{ id: 'x', label: 'x' }, { id: 'y', label: 'y' }, { id: 'z', label: 'z' }], links: [{ source: 'x', target: 'y' }] })
  const derived = (...ids: string[]) =>
    `{"type":"mode"}\n${JSON.stringify({ type: 'derived-from', v: 1, sessionId: 'sid', sessions: ids.map(id => ({ type: 'claude_code_session', id })) })}\n`
  const family = { '/Users/test/vault/graphify-out/graph.json': tiny, '/Users/other/fam/graphify-out/graph.json': shared }
  const cases: Array<{ name: string; files: Record<string, string>; found: boolean }> = [
    { name: "by the chat's own id", files: { ...family, [LIST]: JSON.stringify({ sid: { folder: '/Users/other/fam' } }) }, found: true },
    { name: "by an ancestor's id", files: { ...family, [LIST]: JSON.stringify({ parent: { folder: '/Users/other/fam' } }), [HEAD]: derived('gone', 'parent') }, found: true },
    { name: 'with no list file', files: { ...family }, found: false },
    { name: 'with a broken list file', files: { ...family, [LIST]: '{"sid": {' }, found: false },
    { name: 'whose folder was deleted', files: { '/Users/test/vault/graphify-out/graph.json': tiny, [LIST]: JSON.stringify({ sid: { folder: '/Users/other/fam' } }) }, found: false },
  ]
  for (const c of cases) {
    test(`the family's session graph ${c.name} (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
      const files = { ...c.files }
      const clock = setup(on, files, [], [])
      on('fs.stat', async () => ({ value: { size: 500, mtimeMs: 5, kind: 'file', isLink: false } }) as never)
      await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
      await clock.settle()
      const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
      expect(await ui.find({ text: /graph( \(shared\))?: / }), 'no line saying where the graph is').toBeUndefined()
      expect(await ui.find({ key: 'graph-session' }), 'no build button while a graph shows').toBeUndefined()
      const counted = new RegExp(`${c.found ? 'Session' : 'Folder'} · \\d`)
      if (surface === 'desktop') expect((await titleRows(ui)).some(r => counted.test(String(r.props.source))), 'the header says which graph').toBe(true)
      else expect(await ui.find({ text: counted }), 'the header says which graph').toBeDefined()
      const box = async (args: string) => ((await $.command.run({ command: 'graphify-box', args } as never)) as { text?: string }).text
      expect(await box('path session'), 'session means the family folder').toMatch(c.found ? /\/Users\/other\/fam\/graphify-out/ : /vault\/graphify-session\/graphify-out/)
      expect(await box('path clear')).toMatch(c.found ? /share/ : /own folder/)
    })
  }

  test(`a graph already built hides the button that made it (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files = { '/Users/test/vault/graphify-out/graph.json': tiny, '/Users/test/vault/graphify-session/graphify-out/graph.json': tiny }
    const clock = setup(on, files, [], [])
    on('fs.stat', async () => ({ value: { size: tiny.length, mtimeMs: 5, kind: 'file', isLink: false } }) as never)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    expect(await ui.find({ key: 'graph-folder' })).toBeUndefined()
    expect(await ui.find({ key: 'graph-session' })).toBeUndefined()
  })

  for (const source of ['startup', 'resume', 'compact', 'clear'] as const) {
    test(`a chat that starts by ${source} shows the graph its folder already has (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
      const graph = JSON.stringify({ nodes: [{ id: 'a', label: 'a' }, { id: 'b', label: 'b' }], links: [{ source: 'a', target: 'b' }] })
      const clock = setup(on, { '/Users/test/vault/graphify-out/graph.json': graph }, [], [])
      on('fs.stat', async () => ({ value: { size: graph.length, mtimeMs: 5, kind: 'file', isLink: false } }) as never)
      await $.session.start({ source, cwd: '/Users/test/vault', surface, isInteractive: true } as never)
      await clock.settle()
      const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
      expect(await headSays(ui, surface, /Folder · 2 nodes/)).toBe(true)
    })
  }

  test(`a graph an earlier version kept in the chat does not break the pane (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    // 0.11 stored nodes with no community or place, and no shape tag.
    const old = { nodes: 2, links: 1, mtime: 5, edges: [[0, 1]], top: [{ label: 'a', group: 0, degree: 1 }, { label: 'b', group: 0, degree: 1 }] }
    on('state.get', async (_$, e, next) => (JSON.stringify(e).includes('"key":"graph"') ? ({ value: { value: old, version: 1 } } as never) : next(e)))
    const clock = setup(on, {}, [], [])
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    await clock.settle()
    expect(await ui.find({ text: /could not draw/ }), 'no error').toBeUndefined()
    expect(await ui.find({ text: /No graph for this folder yet/ }), 'read as no graph').toBeDefined()
  })

  test(`no graph.html, or a hidden Graphify box, means no Open button (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const clock = setup(on, files, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    expect(await ui.find({ key: 'graph-open' }), 'no file').toBeUndefined()
    expect(await ui.find({ text: /No graph for this folder yet/ }), 'the box still draws').toBeDefined()
    expect(await ui.find({ text: /Looked for/ }), 'no path line').toBeUndefined()
    expect(await ui.find({ text: /Run \/graphify to build one\./ }), 'says how to build one').toBeDefined()
    await $.command.run({ command: 'graphify-box', args: '' } as never)
    files['/Users/test/vault/graphify-out/graph.html'] = '<html></html>'
    await clock.settle()
    expect(await ui.find({ key: 'graph-open' }), 'box hidden').toBeUndefined()
  })

  test(`with no graph built, Hide takes Open's place and hides the box (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const clock = setup(on, files, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    expect(await ui.find({ key: 'graph-open' }), 'nothing to open').toBeUndefined()
    await ui.press({ key: 'graph-hide' })
    await clock.settle()
    expect(JSON.parse(files[SW] ?? '{}'), 'flag written').toEqual({ 'live-inventory:graphify-box': false })
    expect(await ui.find({ text: /No graph for this folder yet/ }), 'box gone').toBeUndefined()
  })

  test(`/graphify-box path picks this chat's graph, and clear goes back (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const graph = (ids: string[]) => JSON.stringify({ nodes: ids.map(id => ({ id, label: id })), links: [{ source: ids[0], target: ids[1] }] })
    const files: Record<string, string> = {
      '/Users/test/vault/graphify-out/graph.json': graph(['a', 'b']),
      '/Users/test/vault/graph-a/graphify-out/graph.json': graph(['a', 'b', 'c', 'd']),
      '/Users/test/vault/graph-a/graphify-out/graph.html': '<html></html>',
    }
    const runs: string[][] = []
    const shown: string[] = []
    const clock = setup(on, files, [], runs, undefined, undefined, undefined, e => void shown.push(String((e as { url?: string }).url ?? '')))
    on('fs.stat', async ($, e) => ({ value: { size: 100, mtimeMs: 5, kind: 'file', isLink: false } }) as never)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    const box = async (args: string) => ((await $.command.run({ command: 'graphify-box', args } as never)) as { text?: string }).text
    expect(await box('path'), 'default').toMatch(/its own folder/)

    expect(await box('path "graph-a/graphify-out"'), 'set').toMatch(/vault\/graph-a\/graphify-out\.$/)
    await clock.settle()
    expect(await ui.find({ text: /Graph from/ }), 'no source line in the box').toBeUndefined()
    await ui.press({ key: 'graph-open' })
    expect(shown.filter(Boolean), 'opens that graph, as it needs nothing from the web').toEqual(['file:///Users/test/vault/graph-a/graphify-out/graph.html'])
    expect(files[SW], 'nothing shared with other chats').toBeUndefined()

    expect(await box('path session'), 'shortcut').toMatch(/vault\/graphify-session\/graphify-out/)
    expect(await box('path nowhere'), 'missing folder').toMatch(/No graph is there yet/)
    await clock.settle()
    expect(await ui.find({ key: 'graph-open' }), 'no Open').toBeUndefined()
    expect(await ui.find({ text: /No graph in .*nowhere/ }), 'box still draws').toBeDefined()
    if (surface === 'terminal') expect(await ui.find({ text: /0 nodes · 0 links/ }), 'zero counts').toBeDefined()

    expect(await box('path clear'), 'cleared').toMatch(/own folder/)
    await clock.settle()
    expect(await ui.find({ text: /No graph/ }), 'own graph back').toBeUndefined()
  })

  test(`a broken graph.json draws no preview and keeps the box (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = { '/Users/test/vault/graphify-out/graph.json': '{"nodes": [' }
    const clock = setup(on, files, [], [])
    on('fs.stat', async () => ({ value: { size: 11, mtimeMs: 5, kind: 'file', isLink: false } }) as never)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    expect(await ui.find({ text: /No graph for this folder yet/ }), 'the box still draws').toBeDefined()
    if (surface === 'desktop') expect((await ui.findAll({ type: 'Svg' })).some(s => /^Graph of/.test(String(s.props.alt))), 'no preview').toBe(false)
  })

  test(`clearing the flag lets Show open the pane again (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = { [SW]: JSON.stringify({ 'live-inventory:hidden': true }) }
    const opened: string[] = []
    const clock = setup(on, files, opened, [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 't1', query: 'offer' })
    await clock.settle()
    expect(opened, 'hidden at start').not.toContain('live-inventory')

    // Show in /mods clears the flag and writes the open request.
    files[SW] = '{}'
    files['~/.claude/mods/.open-live-inventory-sid'] = ''
    await clock.advance(3500)
    expect(opened, 'the pane opened').toContain('live-inventory')

    // /inventory also clears the flag.
    files[SW] = JSON.stringify({ 'live-inventory:hidden': true })
    await clock.advance(3500)
    await $.command.run({ command: 'inventory', args: '' } as never)
    expect(JSON.parse(files[SW] ?? '{}'), '/inventory clears the flag').toEqual({})
  })

  test(`/graphify-box turns the Graphify box off and on, shown by default (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const clock = setup(on, files, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    expect(await ui.find({ text: /No graph for this folder yet/ }), 'shown by default').toBeDefined()

    const off = (await $.command.run({ command: 'graphify-box', args: '' } as never)) as { text?: string }
    expect(off.text ?? '', 'says it is off').toMatch(/is off/)
    expect(JSON.parse(files[SW] ?? '{}'), 'flag written').toEqual({ 'live-inventory:graphify-box': false })
    await clock.settle()
    expect(await ui.find({ text: /No graph for this folder yet/ }), 'box gone').toBeUndefined()

    const back = (await $.command.run({ command: 'graphify-box', args: '' } as never)) as { text?: string }
    expect(back.text ?? '', 'says it is on').toMatch(/is on/)
    expect(JSON.parse(files[SW] ?? '{}'), 'flag cleared').toEqual({})
    await clock.settle()
    expect(await ui.find({ text: /No graph for this folder yet/ }), 'box back').toBeDefined()
  })

  test(`a saved graphify-box: false hides the box from the start (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const clock = setup(on, files, [], [])
    files[SW] = JSON.stringify({ 'live-inventory:graphify-box': false })
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    expect(await ui.find({ text: /No graph for this folder yet/ }), 'hidden from the start').toBeUndefined()
    const back = (await $.command.run({ command: 'graphify-box', args: '' } as never)) as { text?: string }
    expect(back.text ?? '', 'first press turns it on').toMatch(/is on/)
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`a section header arrow closes and opens it (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'Read', tool_use_id: 'r1', file_path: '/Users/test/x/offer.md' })
    await call({ tool: 'Skill', tool_use_id: 's1', skill: 'video-prep' })
    await clock.settle()

    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    for (const id of ['todo', 'graph']) expect(await ui.find({ key: `sec-${id}` }), `${id} has no arrow`).toBeUndefined()
    for (const id of ['files', 'connectors', 'plugins', 'skills', 'commands']) {
      expect((await ui.find({ key: `sec-${id}` }))?.text.trim() ?? '', `${id} open by default`).toBe('▼')
    }
    expect(await ui.find({ text: /offer\.md/ }), 'file listed').toBeDefined()

    await ui.press({ key: 'sec-files' })
    expect((await ui.find({ key: 'sec-files' }))?.text.trim() ?? '', 'arrow turns').toBe('►')
    expect(await ui.find({ text: /offer\.md/ }), 'files hidden').toBeUndefined()
    expect(await ui.find({ text: /video-prep/ }), 'other sections stay open').toBeDefined()

    await ui.press({ key: 'sec-files' })
    expect(await ui.find({ text: /offer\.md/ }), 'open again').toBeDefined()
  })

  test(`context files show 10 rows at a time with Up and Down (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    for (let i = 1; i <= 14; i += 1) await call({ tool: 'Read', tool_use_id: `r${i}`, file_path: `/Users/test/x/note${i}.md` })
    await clock.settle()

    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    const shown = async () => (await ui.findAll({ type: 'Text', text: /^note\d+\.md/ })).length
    // 14 read files plus CLAUDE.md: 15 in all, 10 shown.
    expect(await shown(), 'ten note rows at most').toBeLessThanOrEqual(10)
    expect(await ui.find({ text: /^1 to 10 of 15$/ }), 'where the window is').toBeDefined()
    expect(await ui.find({ key: 'files-up' }), 'no Up at the top').toBeUndefined()
    expect(await ui.find({ text: /note14\.md/ }), 'newest first').toBeDefined()

    await ui.press({ key: 'files-down' })
    expect(await ui.find({ text: /^6 to 15 of 15$/ }), 'moved down').toBeDefined()
    expect(await ui.find({ text: /note14\.md/ }), 'newest scrolled out').toBeUndefined()
    expect(await ui.find({ text: /CLAUDE\.md/ }), 'oldest in view').toBeDefined()
    expect(await ui.find({ key: 'files-down' }), 'no Down at the end').toBeUndefined()

    await ui.press({ key: 'files-up' })
    expect(await ui.find({ text: /^1 to 10 of 15$/ }), 'back up').toBeDefined()
  })
}

const PLAN_FILE = '~/.claude/mods-state/plan-sid.json'

for (const surface of ['desktop', 'terminal'] as const) {
  test(`a TodoWrite call draws three to-do rows with the right marks (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const opened: string[] = []
    const clock = setup(on, {}, opened, [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({
      tool: 'TodoWrite',
      tool_use_id: 'w1',
      todos: [
        { content: 'Read the brief', status: 'completed', activeForm: 'Reading the brief' },
        { content: 'Write the code', status: 'in_progress', activeForm: 'Writing the code' },
        { content: 'Run the checks', status: 'pending', activeForm: 'Running the checks' },
      ],
    })
    await clock.settle()
    expect(opened.filter(id => id === 'live-inventory').length, 'a plan alone opens nothing more').toBe(1)

    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    if (surface === 'desktop') expect((await titleRows(ui)).some(r => r.props.alt === 'To-do box'), 'heading').toBe(true)
    else expect(await ui.find({ text: /^To-do$/ }), 'heading').toBeDefined()
    if (surface === 'desktop') expect((await titleRows(ui)).some(r => String(r.props.source).includes('>1 of 3</text>')), 'count on the right').toBe(true)
    else expect(await ui.find({ type: 'Text', text: /^1 of 3$/ }), 'count on the right').toBeDefined()
    expect(await marks(ui, surface, 'done'), 'one done mark').toBe(1)
    expect(await marks(ui, surface, 'in progress'), 'one in-progress mark').toBe(1)
    expect(await marks(ui, surface, 'waiting'), 'one empty circle').toBe(1)
    if (surface === 'desktop') {
      const all = await ui.findAll({ type: 'Svg' })
      const drawn = (alt: string) => String(all.find(s => s.props.alt === alt)?.props.source)
      expect(drawn('Read the brief'), 'done text struck through').toContain('line-through')
      expect(drawn('Writing the code'), 'in-progress uses activeForm, bold').toContain('font-weight="700"')
      expect(drawn('Run the checks'), 'pending step').toContain('font-size="16"')
    } else {
      const done = await ui.find({ type: 'Text', text: /^Read the brief$/ })
      expect(done?.props.strikethrough, 'done text struck through').toBe(true)
      expect(done?.props.dimColor, 'done text dim').toBe(true)
      const now = await ui.find({ type: 'Text', text: /^Writing the code$/ })
      expect(now?.props.bold, 'in-progress uses activeForm, bold').toBe(true)
      expect(await ui.find({ text: /^Run the checks$/ }), 'pending step').toBeDefined()
    }
    expect(await ui.find({ text: /No to-do list yet/ }), 'no empty line').toBeUndefined()
  })

  test(`a plan file on disk is drawn and long steps wrap (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const long = 'Pull every Stripe charge for the last thirty days and match each one to a Circle member by email'
    const files: Record<string, string> = {
      [PLAN_FILE]: JSON.stringify({
        title: 'Churn check',
        steps: [
          { text: 'Find the members', status: 'completed', doneAt: '2026-10-16T09:00:00.000Z' },
          { text: 'Score them', status: 'completed', doneAt: '2026-10-16T09:05:00.000Z' },
          { text: long, status: 'in_progress' },
          { text: 'Build the sheet', status: 'pending' },
        ],
        updatedAt: '2026-10-16T09:06:00.000Z',
      }),
    }
    const clock = setup(on, files, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    await clock.advance(3500)

    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    if (surface === 'desktop') expect((await titleRows(ui)).some(r => String(r.props.source).includes('>2 of 4</text>')), 'count').toBe(true)
    else expect(await ui.find({ type: 'Text', text: /^2 of 4$/ }), 'count').toBeDefined()
    if (surface === 'desktop') expect(String((await ui.findAll({ type: 'Svg' })).find(s => /Churn check/.test(String(s.props.alt)))?.props.source), 'title sized like the steps').toContain('font-size="16"')
    else expect(await ui.find({ type: 'Text', text: /Churn check/ }), 'title in bold text').toBeDefined()
    if (surface !== 'desktop') expect(await ui.find({ text: /^Build the sheet$/ }), 'pending step').toBeDefined()
    expect(await marks(ui, surface, 'done'), 'two done marks').toBe(2)
    const lines = await ui.findAll({ type: 'Text', text: /Stripe|Circle|email/ })
    if (surface === 'desktop') {
      const step = (await ui.findAll({ type: 'Svg' })).find(s => /Stripe/.test(String(s.props.alt)))
      expect(String(step?.props.source).split('<text').length - 1, 'the long step wraps').toBeGreaterThan(1)
      const dot = (await ui.findAll({ type: 'Svg' })).find(s => s.props.alt === 'in progress')
      expect(dot?.props.width, 'a bigger dot').toBe(16)
      expect(String(dot?.props.source)).toContain('viewBox="0 -2.625 14 19.25"')
    } else {
      expect(lines.length, 'the long step wraps onto more than one line').toBeGreaterThan(1)
      for (const l of lines) expect(String(l.text ?? '').length, 'each line fits the pane').toBeLessThanOrEqual(42)
    }
  })

  test(`no plan shows one dim line; context files has no Files read line (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'Read', tool_use_id: 'r1', file_path: '/Users/test/x/offer.md' })
    await clock.settle()

    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    const empty = await ui.find({ type: 'Text', text: /^No to-do list yet\./ })
    expect(empty, 'the empty line').toBeDefined()
    expect(empty?.props.dimColor, 'dim').toBe(true)
    expect(await ui.find({ text: /of \d+$/ }), 'no count without a plan').toBeUndefined()
    expect(await ui.find({ text: /offer\.md/ }), 'the file shows').toBeDefined()
    expect(await ui.find({ text: /Files read/ }), 'no Files read line').toBeUndefined()
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`opens with the chat and every run, and leaves an open pane alone (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const opened: string[] = []
    on('turn.start', async ($, e) => ({ turnId: e.turnId }) as never)
    const clock = setup(on, {}, opened, [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const opens = () => opened.filter(id => id === 'live-inventory').length
    const run = () => $.turn.start({ turnId: 'r', text: 'hi' } as never)
    expect(opens(), 'a new chat opens it').toBe(1)

    await run()
    await clock.settle()
    expect(opens(), 'still open behind another tab: not brought forward').toBe(1)

    opened.push('closed:live-inventory') // the person closes it
    await run()
    await clock.settle()
    expect(opens(), 'closed: the next run opens it again').toBe(2)
  })

  test(`/inventory brings it forward, and tool use opens nothing more (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const opened: string[] = []
    const clock = setup(on, {}, opened, [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    await $.command.run({ command: 'inventory', args: '' } as never)
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'Agent', tool_use_id: 'h1', subagent_type: 'automode:explorer' })
    await call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 'h2', query: 'x' })
    await clock.settle()
    expect(opened.filter(id => id === 'live-inventory').length, 'the chat start and /inventory only').toBe(2)
  })
}


test('the hooks box names each hook and counts each firing once', { timeoutMs: 30000 }, async ($, on) => {
  const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString()
  const hook = (s: number, hookEvent: string, toolUseID: string, type = 'hook_success') => JSON.stringify({ timestamp: at(s), attachment: { type, hookEvent, hookName: hookEvent === 'Stop' ? 'Stop' : `${hookEvent}:Bash`, toolUseID } })
  const lines = [
    hook(1, 'PreToolUse', 'toolu_a'),
    hook(1, 'PreToolUse', 'toolu_a', 'hook_additional_context'),
    hook(2, 'PreToolUse', 'toolu_b'),
    hook(20, 'Stop', 'u1'),
    hook(21, 'Stop', 'u1', 'hook_additional_context'),
    JSON.stringify({ timestamp: at(24), subtype: 'stop_hook_summary', hookCount: 3, toolUseID: 'u2' }),
    JSON.stringify({ timestamp: at(28), subtype: 'stop_hook_summary', hookCount: 3, toolUseID: 'u3' }),
    '{"type":"user","message":"about \\"hook\\" words"}',
    '',
  ].join(String.fromCharCode(10))
  const clock = setup(on, { '~/.claude/projects/-Users-test-vault/sid.jsonl': lines }, [], [])
  on('fs.stat', async () => ({ value: { size: lines.length, mtimeMs: 1, kind: 'file', isLink: false } }) as never)
  const run = (command: string, matcher?: string) => ({ matcher, hooks: [{ type: 'command', command }] })
  const hooks = { PreToolUse: [run('bash C:/h/bash-guard.sh'), run('bash C:/h/other.sh', 'Write')], Stop: [run('bash "~/h/vault-reminder.sh"')] }
  on('settings.read', async () => ({ value: { hooks } }) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'terminal', isInteractive: true } as never)
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'live-inventory', surface: 'terminal', component: 'Pane', requestId: 'live-inventory', props: paneProps })
  for (const name of [/^bash-guard  PreToolUse$/, /^vault-reminder  Stop$/]) expect(await ui.find({ type: 'Text', text: name }), String(name)).toBeDefined()
  expect((await ui.findAll({ type: 'Text', text: /^2x$/ })).length, 'two tool calls, two stops').toBe(2)
})

/** Markup the app would have to play, or a mark nobody turned into a place: neither may reach the pane. */
const UNPLAYED = /animation|<animate|@keyframes|@/

test('the preview is fitted to the middle of its box, names on hover, and caps a large graph', () => {
  const ids = Array.from({ length: 400 }, (_, i) => `n${i}`)
  const text = JSON.stringify({
    nodes: ids.map((id, i) => ({ id, label: `name<${i}>`, community: i % 3 })),
    links: ids.slice(1).map((id, i) => ({ source: id, target: ids[i % 20] })),
  })
  const view = readGraph(text, 1, { '0': 'Zero club' })!
  expect([view.nodes, view.links, view.top.length], 'all counted, all drawn').toEqual([400, 399, 400])
  const svg = graphSvg(view, 400)
  expect(svg, 'no line of small print under the drawing').not.toContain('most connected')
  expect(svg, 'name and community on hover, escaped').toMatch(/name&lt;\d+&gt; · \d+ links<\/tspan><tspan [^>]*fill="#\w+">Zero club</)
  expect(svg).toContain('.n:hover text{opacity:1}')
  expect(svg, 'lights lie along the links').toContain('stroke-dasharray=')
  expect(svg, 'and stand still, so a redraw never loads the picture afresh under the pointer').not.toMatch(UNPLAYED)
  expect(graphSvg(view, 400), 'kept from one draw to the next').toBe(svg)
  expect(svg.length, 'inside the Svg limit').toBeLessThan(131072)
  // The solid dots only: the unseen rings to point at are drawn over them.
  const spots = [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" fill="#/g)].map(m => [Number(m[1]), Number(m[2]), Number(m[3])] as const)
  const xs = spots.map(s => s[0])
  const ys = spots.map(s => s[1])
  expect(spots.length, 'every node').toBe(400)
  expect(Math.abs(Math.min(...xs) + Math.max(...xs) - 400), 'in the middle, across').toBeLessThan(8)
  expect(Math.abs(Math.min(...ys) + Math.max(...ys) - graphHeight(400)), 'in the middle, down').toBeLessThan(8)
  expect(Math.max(...xs) - Math.min(...xs), 'uses the width').toBeGreaterThan(260)
  const piled = spots.flatMap((p, i) => spots.slice(i + 1).filter(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < (p[2] + q[2]) * 0.8))
  expect(piled.length, 'no dot sits on another').toBe(0)
  expect(view.layout, 'marked, so an older saved drawing is worked out again').toBe(LAYOUT)
  expect(readGraph('{"nodes": [', 1), 'broken file').toBeNull()
})

test('a graph of many communities draws all of them and names them on hover', () => {
  // Forty communities of eight; the first ten have twice the links.
  const nodes = Array.from({ length: 320 }, (_, i) => ({ id: `n${i}`, label: `node ${i}`, community: Math.floor(i / 8) }))
  const links = nodes.flatMap((n, i) => {
    const first = Math.floor(i / 8) * 8
    const tie = i === first ? [] : [{ source: n.id, target: `n${first}` }]
    return i < 80 && i !== first + 7 ? [...tie, { source: n.id, target: `n${first + 7}` }] : tie
  })
  const view = readGraph(JSON.stringify({ nodes, links }), 1)!
  expect(new Set(view.top.map(n => n.group)).size, 'all forty').toBe(40)
  const svg = graphSvg(view, 532)
  expect(svg).not.toContain('of 320 nodes')
  const dots = [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" fill="(#\w+)"/g)]
  expect(new Set(dots.map(d => d[4])).size, 'no colour twice').toBe(10)
  expect(svg, 'many communities in the middle: no title stands on the picture').not.toContain('class="name"')
  expect(svg, 'a community is named on hover, in its colour').toMatch(/<tspan x="[\d.]+" dy="16" [^>]*fill="#\w+">community \d+</)
  expect(svg.length).toBeLessThan(131072)
})

test('a small graph with clear room still titles its communities', () => {
  const nodes = Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, community: i < 6 ? 0 : 1 }))
  const links = nodes.flatMap((n, i) => (i % 6 ? [{ source: n.id, target: `n${i - (i % 6)}` }] : []))
  const svg = graphSvg(readGraph(JSON.stringify({ nodes, links }), 1, { '0': 'Left club', '1': 'Right club' })!, 532)
  expect(svg.match(/<text class="name"/g)?.length).toBe(2)
})

test('the pet is stretched down by one scale for the whole sprite', () => {
  const scales = liveCard({ working: false, chips: [] }).spark.match(/ scale\([^)]*\)/g) ?? []
  expect(scales.length, 'frames drawn').toBeGreaterThan(0)
  expect([...new Set(scales)], 'same stretch on every row of every frame').toEqual([' scale(5 5.6)'])
})

for (const surface of ['terminal', 'desktop'] as const) {
  for (const shown of [true, false]) {
    test(`the Graphify counter ${shown ? 'is one wide box' : 'goes with its box'} (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
      const files: Record<string, string> = shown ? {} : { [SW]: JSON.stringify({ 'live-inventory:graphify-box': false }) }
      const clock = setup(on, files, [], [])
      await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
      await clock.settle()
      const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
      if (surface === 'terminal') {
        const counter = await ui.find({ text: /⬡ 0 nodes · 0 links/ })
        if (shown) expect(counter, 'nodes and links').toBeDefined()
        else expect(counter, 'hidden').toBeUndefined()
        return
      }
      const grid = (await ui.findAll({ type: 'Svg' })).find(s => s.props.alt === 'counts for each box')!
      const source = String(grid.props.source)
      expect((source.match(/height="23" rx="8" fill=/g) ?? []).length, 'counters').toBe(shown ? 9 : 8)
      expect(source.includes('width="144"'), 'wide box').toBe(shown)
      expect(source.includes(' nodes ·</tspan>'), 'nodes and links').toBe(shown)
      expect(source, 'a row less when hidden').toContain(`viewBox="0 128 150 ${shown ? 140 : 113}"`)
    })
  }
}

test('the terminal card keeps all nine counters', { timeoutMs: 30000 }, async ($, on) => {
  const clock = setup(on, {}, [], [])
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'terminal', isInteractive: true } as never)
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'live-inventory', surface: 'terminal', component: 'Pane', requestId: 'live-inventory', props: paneProps })
  expect(await ui.find({ text: /⬡/ }), 'the Graphify counter').toBeDefined()
  expect(await ui.find({ text: /</ }), 'the Hooks counter').toBeDefined()
})

const INSTALLED = '~/.claude/plugins/installed_plugins.json'

for (const surface of ['desktop', 'terminal'] as const) {
  test(`the boxes come in order: to-do, files, agents, connectors, plugins, skills, commands, graphify (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    const heads = await ui.findAll({ type: 'Text', text: /^(To-do|Context files|Agents|Connectors|Plugins|Skills|Commands|Hooks|Graphify)$/ })
    const names = surface === 'desktop' ? (await titleRows(ui)).map(r => String(r.props.alt).replace(/ box.*$/, '')) : heads.map(h => h.text)
    expect(names, 'order').toEqual(['To-do', 'Context files', 'Agents', 'Connectors', 'Plugins', 'Skills', 'Commands', 'Hooks', 'Graphify'])
  })

  test(`the plugins box says what of each plugin was used (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files = { [INSTALLED]: JSON.stringify({ version: 2, plugins: { 'helper-desk@eliot-mods': [], 'apify@x': [] } }) }
    const commands: Cmd[] = [{ name: 'automode:usage', description: 'usage', source: 'plugin', plugin: 'automode' }]
    const clock = setup(on, files, [], [], commands)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'Skill', tool_use_id: 'k1', skill: 'automode:run' })
    await call({ tool: 'Agent', tool_use_id: 'k2', subagent_type: 'automode:explorer', description: 'Find the hooks', prompt: 'x' })
    await call({ tool: 'mcp__plugin_apify_apify__call-actor', tool_use_id: 'k3', actor: 'web-scraper' })
    await call({ tool: 'mcp__helper-desk__plan', tool_use_id: 'k4', steps: [] })
    await $.command.run({ command: 'automode:usage', args: '' } as never)
    await clock.settle()

    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    for (const text of [/^automode$/, /^apify$/, /^helper-desk$/]) expect(await ui.find({ text }), `${text} listed`).toBeDefined()
    expect(await ui.find({ text: /skill run/ }), 'the plugin skill').toBeDefined()
    expect(await ui.find({ text: /helper explorer/ }), 'the plugin helper').toBeDefined()
    expect(await ui.find({ text: /Find the hooks/ }), 'what the helper did').toBeDefined()
    expect(await ui.find({ text: /apify: call actor/ }), 'the plugin tool').toBeDefined()
    expect(await ui.find({ text: /web-scraper/ }), 'its argument').toBeDefined()
    expect(await ui.find({ text: /command \/usage/ }), 'the plugin command').toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^3x$/ }), 'automode used three times').toBeDefined()
  })

  test(`the commands box counts each slash command and says where it came from (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const commands: Cmd[] = [
      { name: 'compact', description: 'Compact', source: 'builtin' },
      { name: 'handoff-mod', description: 'Handoff', source: 'user' },
    ]
    const clock = setup(on, {}, [], [], commands)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    await $.command.run({ command: 'compact', args: '' } as never)
    await $.command.run({ command: 'compact', args: '' } as never)
    await $.command.run({ command: 'handoff-mod', args: '' } as never)
    await $.command.run({ command: 'inventory', args: '' } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    expect(await ui.find({ text: /^\/compact/ }), '/compact listed').toBeDefined()
    expect(await ui.find({ text: /built in/ }), 'source shown').toBeDefined()
    expect(await ui.find({ text: /^2x$/ }), 'run twice').toBeDefined()
    expect(await ui.find({ text: /\d\d:\d\d|×/ }), 'no time, one count format').toBeUndefined()
    expect(await ui.find({ text: /^\/handoff-mod/ }), '/handoff-mod listed').toBeDefined()
    expect(await ui.find({ text: /^\/inventory/ }), "the pane's own command is not counted").toBeUndefined()
  })

  test(`the top card shows the call that is running and lights its box (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    let release = () => undefined as void
    const gate = new Promise<void>(r => {
      release = r
    })
    const clock = setup(on, {}, [], [], [], gate)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    const pending = call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 'g1', query: 'invoice' })
    await clock.settle()

    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    if (surface === 'desktop') {
      const words = (await ui.findAll({ type: 'Svg' })).find(s => /^Using Gmail/.test(String(s.props.alt)))
      expect(words, 'the card has no action text').toBeUndefined()
      // A connector search is reading work: the pixel pet walks.
      const pet = (await ui.findAll({ type: 'Svg' })).find(s => s.props.alt === 'Pixel pet: walk')
      expect(String(pet?.props.source), 'it is drawn').toContain('crispEdges')
      expect(pet?.props.isInteractive, 'a plain picture').toBeFalsy()
    } else {
      expect(await ui.find({ text: /Using Gmail/ }), 'the card has no action text').toBeUndefined()
      expect(await ui.find({ text: /^✳$/ }), 'the mark says it is working').toBeDefined()
    }
    const lit = async () =>
      surface === 'desktop'
        ? (await ui.findAll({ type: 'Svg' })).find(s => s.props.alt === 'Connectors box, in use' && String(s.props.source).includes('stroke-dashoffset'))
        : ui.find({ text: /● now/ })
    expect(await lit(), 'the connectors box is lit').toBeDefined()

    release()
    await pending
    await clock.settle()
    if (surface === 'desktop') expect(await lit(), 'the lap is still being finished').toBeDefined()
    await clock.advance(2500)
    expect(await lit(), 'unlit once the call ends').toBeUndefined()
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`claude.ai connectors are named by their tools and wear real logos (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    const tools = ['clickup_get_task', 'execute_zapier_read_action', 'web_search_exa', 'query-docs', 'graphify_find', 'firecrawl_search']
    for (const [i, tool] of tools.entries()) {
      await call({ tool: `mcp__0000000${i}-0000-0000-0000-00000000000c__${tool}`, tool_use_id: `n${i}` })
    }
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    const names = ['ClickUp', 'Zapier', 'Exa', 'Context7', 'Graphify', 'Firecrawl']
    for (const name of names) expect(await ui.find({ text: new RegExp(name) }), `${name} named`).toBeDefined()
    expect(await ui.find({ text: /^Connector$/ }), 'none left generic').toBeUndefined()
    if (surface === 'desktop') {
      const tiles = (await ui.findAll({ type: 'Svg' })).filter(s => /, 1 call$/.test(String(s.props.alt)))
      expect(tiles.length, 'six tiles').toBe(6)
      // A made-up tile draws its first letter as text; a real mark does not.
      for (const t of tiles) expect(String(t.props.source), `${String(t.props.alt)} is a real mark`).not.toMatch(/font-size="16"/)
    }
  })

  test(`what Claude is doing sits left of a wider to-do box (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const clock = setup(on, {}, [], [])
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    const boxes = await ui.findAll({ type: 'Box' })
    const lead = boxes.find(b => b.key === 'lead')
    const card = boxes.find(b => b.key === 'now')
    const todo = boxes.find(b => b.key === 'todo')
    expect(lead?.props.flexDirection, 'side by side').toBe('row')
    expect(lead?.props.alignItems, 'same height').toBe('stretch')
    expect(card?.props.height, 'no fixed height on the card').toBeUndefined()
    expect(todo?.props.height, 'no fixed height on the list').toBeUndefined()
    expect(Number(todo?.props.width) >= Number(card?.props.width) * 1.4, `to-do ${String(todo?.props.width)} vs card ${String(card?.props.width)}`).toBe(true)
    expect(boxes.indexOf(card!) < boxes.indexOf(todo!), 'card on the left, to-do on the right').toBe(true)
  })
}

test('Windows paths: a SKILL.md is a skill and temp files are not context', { timeoutMs: 30000 }, async ($, on) => {
  const clock = setup(on, {}, [], [])
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
  await call({ tool: 'Read', tool_use_id: 'w1', file_path: 'C:\\Users\\t\\.claude\\skills\\winskill\\SKILL.md' })
  await call({ tool: 'Read', tool_use_id: 'w2', file_path: 'C:\\Users\\t\\AppData\\Local\\Temp\\claude\\scratch.txt' })
  await call({ tool: 'Read', tool_use_id: 'w3', file_path: 'C:\\Users\\t\\notes\\plan.md' })
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'live-inventory', surface: 'desktop', component: 'Pane', requestId: 'live-inventory', props: paneProps })
  expect(await ui.find({ text: /winskill/ }), 'listed as a skill').toBeDefined()
  expect(await ui.find({ text: /SKILL\.md|scratch\.txt/ }), 'neither is a context file').toBeUndefined()
  expect(await ui.find({ text: /^plan\.md/ }), 'the real file, by its name').toBeDefined()
})

test('starting again does not double the to-do list', { timeoutMs: 30000 }, async ($, on) => {
  const history = [{ role: 'assistant', text: '', toolUses: [{ id: 'k1', tool: 'TaskCreate', input: { subject: 'Draft it' } }] }]
  const clock = setup(on, {}, [], [], [], undefined, history)
  const start = { source: 'startup', cwd: '/Users/test/vault', surface: 'terminal', isInteractive: true } as never
  await $.session.start(start)
  await clock.settle()
  await $.session.start(start)
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'live-inventory', surface: 'terminal', component: 'Pane', requestId: 'live-inventory', props: paneProps })
  expect(await ui.find({ text: /0 of 1/ }), 'still one step').toBeDefined()
})

test("a helper's call does not leave the card thinking", { timeoutMs: 30000 }, async ($, on) => {
  const clock = setup(on, {}, [], [])
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'terminal', isInteractive: true } as never)
  await clock.settle()
  const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
  await call({ tool: 'Read', tool_use_id: 'h1', agentId: 'a1', file_path: '/Users/test/x/a.md' })
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'live-inventory', surface: 'terminal', component: 'Pane', requestId: 'live-inventory', props: paneProps })
  expect(await ui.find({ text: /^○$/ }), 'the card is idle').toBeDefined()
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`the agents box links each agent to who started it, and nested sessions to this chat (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const clock = setup(on, files, [], [])
    on('agent.list', async () =>
      ({
        value: [
          { id: 'a1', description: 'Review the mod', type: 'reviewer', status: 'running', model: 'claude-sonnet-5-5', effort: 'low', lastRequest: { at: 1, model: 'claude-opus-5-5', effort: 'high' } },
          { id: 'a2', parentId: 'a1', description: 'Read the files', type: 'Explore', status: 'completed' },
        ],
      }) as never,
    )
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
    await call({ tool: 'mcp__ccd_session__start_session', tool_use_id: 's1', title: 'Fix the docs', initiation: 'user_asked' })
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    if (surface === 'desktop') {
      const svgs = await ui.findAll({ type: 'Svg' })
      const bands = svgs.filter(s => /viewBox="0 (0|40|80|120) \d+ 40"/.test(String(s.props.source)))
      expect(bands.map(s => String(s.props.alt)).join('; '), 'all three').toMatch(/Review the mod, Opus 5\.5 . high . working; Read the files, done; Fix the docs, nested session . started/)
      expect(bands.map(s => String(s.props.source)).join(''), 'a line per link').toMatch(/(<path d="M[^"]+Q[\s\S]*){3}/)
    } else {
      expect(await ui.find({ text: /Review the mod \(Opus 5\.5 . high . working\)/ }), 'the model and effort that were sent').toBeDefined()
      expect(await ui.find({ text: /^ {3}.. Read the files \(done\)/ }), 'the child is indented').toBeDefined()
      expect(await ui.find({ text: /Fix the docs \(nested session/ }), 'the session shows').toBeDefined()
    }
    expect(await ui.find({ key: 'agent-open-1' }), 'each agent has Open').toBeDefined()
    expect(await ui.find({ key: 'agent-open-2' }), 'a nested session has none').toBeUndefined()
    await ui.press({ key: 'agent-open-0' })
    expect(Object.keys(files).some(k => k.endsWith('/mods/.open-helper-desk-sid')), 'asks Helper Desk to open').toBe(true)
  })

  test(`the Graphify box draws the folder's graph (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const graph = JSON.stringify({
      nodes: [{ id: 'a', label: 'register' }, { id: 'b', label: 'art' }, { id: 'c', label: 'graph' }],
      links: [{ source: 'a', target: 'b' }, { source: 'a', target: 'c' }],
    })
    const clock = setup(on, { '/Users/test/vault/graphify-out/graph.json': graph }, [], [])
    on('fs.stat', async () => ({ value: { size: graph.length, mtimeMs: 5, kind: 'file', isLink: false } }) as never)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    if (surface === 'desktop') expect((await titleRows(ui)).some(r => /3 nodes . 2 links/.test(String(r.props.source))), 'counts').toBe(true)
    else expect(await ui.find({ text: /3 nodes . 2 links/ }), 'counts').toBeDefined()
    if (surface === 'desktop') {
      expect((await ui.findAll({ type: 'Svg' })).some(s => /^Graph of register/.test(String(s.props.alt))), 'drawn').toBe(true)
      const drawn = (await ui.findAll({ type: 'Svg' })).find(s => /^Graph of/.test(String(s.props.alt)))!
      expect(drawn.props.isInteractive, 'in a frame, for the names on hover').toBe(true)
      expect(String(drawn.props.source), 'one community only: no links between groups, so no lights').not.toContain('stroke-dashoffset')
      const tall = async () => Number((await ui.findAll({ type: 'Svg' })).find(s => /^Graph of/.test(String(s.props.alt)))!.props.height)
      const was = await tall()
      const drawing = async () => (await ui.findAll({ type: 'Svg' })).find(s => /^Graph of/.test(String(s.props.alt)))!.props
      const wasWide = Number((await drawing()).width)
      const dot = async () => Math.max(...[...String((await drawing()).source).matchAll(/<circle[^>]* r="([\d.]+)"/g)].map(m => Number(m[1])))
      const wasDot = await dot()
      expect(String((await ui.find({ key: 'graph-taller' }))!.props.label), 'a plus').toBe('+')
      expect(await ui.find({ key: 'graph-shorter' }), 'already the smallest').toBeUndefined()
      await ui.press({ key: 'graph-taller' })
      await clock.settle()
      expect(await tall(), 'taller').toBe(was + 160)
      expect(Number((await drawing()).width), 'never narrower').toBeGreaterThanOrEqual(wasWide)
      expect(await dot(), 'bigger dots').toBeGreaterThan(wasDot)
      expect(String((await ui.find({ key: 'graph-shorter' }))!.props.label), 'a minus').toBe('−')
      await ui.press({ key: 'graph-shorter' })
      await clock.settle()
      expect(await tall(), 'and back').toBe(was)
      expect(await dot(), 'dots back').toBe(wasDot)
      expect(await ui.find({ key: 'graph-reset' }), 'nothing to reset').toBeUndefined()
      await ui.press({ key: 'graph-taller' })
      await ui.press({ key: 'graph-taller' })
      await clock.settle()
      await ui.press({ key: 'graph-reset' })
      await clock.settle()
      expect(await tall(), 'reset to the default').toBe(was)
    } else {
      expect(await ui.find({ text: /register \(2 links\)/ }), 'listed').toBeDefined()
    }
  })
}

test("a helper's model and effort show as soon as it calls a tool, and its status stays", { timeoutMs: 30000 }, async ($, on) => {
  const clock = setup(on, {}, [], [])
  let lastRequest: unknown
  on('agent.list', async () => ({ value: [{ id: 'a1', description: 'Look around', type: 'Explore', status: 'running', ...(lastRequest ? { lastRequest } : {}) }] }) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'terminal', isInteractive: true } as never)
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'live-inventory', surface: 'terminal', component: 'Pane', requestId: 'live-inventory', props: paneProps })
  expect(await ui.find({ text: /Look around \(working\)/ }), 'before its first request').toBeDefined()
  lastRequest = { at: 1, model: 'claude-haiku-5-5-20260101' }
  const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
  await call({ tool: 'Read', tool_use_id: 'm1', agentId: 'a1', file_path: '/Users/test/x/a.md' })
  await clock.settle()
  expect(await ui.find({ text: /Look around \(Haiku 5\.5 . working\)/ }), 'no effort sent, none shown').toBeDefined()
})

test('models read by name, and a change of model drops the old effort', () => {
  const names = { 'claude-opus-5-5': 'Opus 5.5', 'claude-haiku-5-5-20260101': 'Haiku 5.5', 'claude-opus-4-20250514': 'Opus 4', 'claude-3-5-sonnet-20241022': 'Sonnet 3.5', 'claude-3-opus-20240229': 'Opus 3', 'us.anthropic.claude-opus-5-5-v1:0': 'Opus 5.5', 'claude-opus-5-5[1m]': 'Opus 5.5', 'gpt-x': 'gpt-x' }
  for (const [id, name] of Object.entries(names)) expect(modelName(id), id).toBe(name)
  const one = withAgent(NO_TEAM, { id: 'a', parentId: '', name: 'n', type: 't', status: 'working' })
  const high = withModels(one, [{ id: 'a', lastRequest: { model: 'claude-opus-5-5', effort: 'high' } }])
  expect(treeOf(high)[0]!.note).toBe('Opus 5.5 · high · working')
  expect(withModels(high, [{ id: 'a' }]), 'a list without a request keeps what is known').toBe(high)
  expect(treeOf(withModels(high, [{ id: 'a', lastRequest: { model: 'claude-haiku-5-5' } }]))[0]!.note).toBe('Haiku 5.5 · working')
  expect(treeOf(withAgent(high, { id: 'a', parentId: '', name: '', type: '', status: 'done' }))[0]!.note, 'kept when it ends').toBe('Opus 5.5 · high · done')
})

test('a full team still draws within the Svg size limit', () => {
  let team = NO_TEAM
  for (let i = 0; i < 60; i += 1) team = withAgent(team, { id: `a${i}`, parentId: i % 2 ? `a${i - 1}` : '', name: `Agent number ${i} with a long name`, type: 'general-purpose', status: 'working' })
  for (let i = 0; i < 20; i += 1) team = withSession(team, { title: `Session ${i}`, id: '', state: 'started' })
  const source = treeSvg(treeOf(team), 560)
  expect(team.agents.length, 'capped').toBe(40)
  expect(source.length <= 131072, `${source.length} characters`).toBe(true)
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`the chat's sidebar name sits on top (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const lines = [
      JSON.stringify({ type: 'ai-title', aiTitle: 'Auto name', sessionId: 'sid' }),
      JSON.stringify({ type: 'custom-title', customTitle: 'Mods "manager"', sessionId: 'sid' }),
    ].join(String.fromCharCode(10))
    const clock = setup(on, { '~/.claude/projects/-Users-test-vault/sid.jsonl': lines }, [], [])
    on('fs.stat', async () => ({ value: { size: lines.length, mtimeMs: 1, kind: 'file', isLink: false } }) as never)
    await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    if (surface === 'desktop') {
      const drawn = (await ui.findAll({ type: 'Svg' })).find(x => x.props.alt === 'Mods "manager"')
      expect(drawn, 'the name the person gave wins').toBeDefined()
      expect(String(drawn?.props.source), 'big and bold').toContain('font-size="26" font-weight="800"')
    } else {
      const name = await ui.find({ type: 'Text', text: /^Mods "manager"$/ })
      expect(name, 'the name the person gave wins').toBeDefined()
      expect(name?.props.bold, 'bold').toBe(true)
    }
  })
}

test('redraws keep their pace however long a draw takes', () => {
  const motion = ticker()
  const asked: number[] = []
  let run = () => {}
  const after = (ms: number, fn: () => void) => {
    asked.push(ms)
    run = fn
    return { cancel: () => {} }
  }
  motion.drawn()
  motion.next(1000, 1040, 100, after, () => {})
  expect(asked.at(-1), 'the 40 ms spent drawing come out of the wait').toBe(60)
  run()
  motion.drawn()
  motion.next(1112, 1152, 100, after, () => {})
  expect(asked.at(-1), 'a draw that arrived 12 ms late does not push the rest back').toBe(48)
  run()
  motion.drawn()
  motion.next(1200, 1350, 100, after, () => {})
  expect(asked.at(-1), 'a draw longer than the wait asks for the next one at once').toBe(10)
})

test('a redraw carries a spinner on from where it was, never back to its start', () => {
  const spin = stepIcon('in_progress')
  expect(moves(spin)).toBe(true)
  expect(stillAt(spin, 0), 'at zero').toContain('rotate(0.0 7 7)')
  expect(stillAt(spin, 2200), 'one turn and five sixths').toContain('rotate(300.0 7 7)')
  expect(moves(stillAt(spin, 2200)), 'a still picture').toBe(false)
})

test('the pet, the to-do spinner and the lights stand further on at each redraw', { timeoutMs: 30000 }, async ($, on) => {
  let release = () => {}
  const clock = setup(on, {}, [], [], [], new Promise<void>(done => (release = done)))
  on('turn.start', async ($, e) => ({ turnId: e.turnId }) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
  await $.turn.start({ text: 'go', turnId: 'turn-1' } as never)
  const pending = [
    call({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 'g1', query: 'invoice' }),
    call({ tool: 'Skill', tool_use_id: 's1', skill: 'video-prep' }),
  ]
  await clock.settle()
  const look = async () => {
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface: 'desktop', component: 'Pane', requestId: 'live-inventory', props: paneProps })
    const all = await ui.findAll({ type: 'Svg' })
    await ui.unmount()
    return all.map(a => a.props)
  }
  const draws = [await look()]
  for (let i = 0; i < 3; i += 1) {
    await clock.advance(200)
    draws.push(await look())
  }
  for (const props of draws.flat()) {
    expect(String(props.source), `${props.alt}: nothing for the app to play`).not.toMatch(UNPLAYED)
    expect(props.isInteractive, `${props.alt}: a plain picture`).toBeFalsy()
  }
  for (const alt of ['Pixel pet: walk', 'Connectors box, in use', 'Skills box, in use', 'counts for each box']) {
    const seen = draws.map(d => d.find(p => p.alt === alt)?.source)
    expect(seen[0], `${alt} is drawn`).toBeDefined()
    expect(new Set(seen).size, `${alt} moves at every redraw`).toBe(4)
  }
  release()
  await Promise.all(pending)
  await clock.settle()
})

test('one timer redraws the pane while something moves, and stops with it', { timeoutMs: 30000 }, async ($, on) => {
  const opened: string[] = []
  const clock = setup(on, {}, opened, [])
  redraws = 0
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const draw = async (surface: 'desktop' | 'terminal') => {
    const ui = await $.ui.mount({ plugin: 'live-inventory', surface, component: 'Pane', requestId: 'live-inventory', props: paneProps })
    await ui.unmount()
  }
  const during = async (ms: number) => {
    const before = redraws
    await clock.advance(ms)
    return redraws - before
  }
  await draw('desktop')
  // The idle pet holds its first frame for half a second.
  expect(await during(450), 'no redraw before the next frame').toBe(0)
  expect(await during(100), 'then one').toBe(1)
  const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
  await call({ tool: 'TodoWrite', tool_use_id: 'w1', todos: [{ content: 'Spin', status: 'in_progress', activeForm: 'Spinning' }] })
  for (let i = 0; i < 5; i += 1) await draw('desktop')
  expect(await during(210), 'five draws still share one wait').toBe(1)
  expect(await during(1500), 'a pane that is not drawn again is left alone').toBe(0)
  expect(await during(6000), 'an open pane that was out of sight is asked again').toBeGreaterThan(0)
  opened.push('closed:live-inventory')
  await during(3000)
  expect(await during(20_000), 'a closed pane never is').toBe(0)
  await draw('terminal')
  expect(await during(20_000), 'nothing moves in a terminal').toBe(0)
})

test('control characters and endless texts do not blank the pane', { timeoutMs: 30000 }, async ($, on) => {
  const evil = 'a\u001b[31mb\u007fc\u0085d\u0000e\u009ff\ud83d'
  const clock = setup(on, { '/Users/test/vault/graphify-out/graph.json': JSON.stringify({ nodes: [{ id: 'a', label: evil }, { id: 'b', label: 'b' }], links: [{ source: 'a', target: 'b' }] }) }, [], [])
  on('fs.stat', async () => ({ value: { size: 200, mtimeMs: 5, kind: 'file', isLink: false } }) as never)
  on('agent.spawn', async () => ({ agentId: 'x1', model: 'haiku' }) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const call = $.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>
  await call({ tool: 'mcp__helper-desk__plan', tool_use_id: 'p1', title: `${evil} ${'long title '.repeat(900)}`, steps: [{ text: evil, status: 'pending' }, { text: 'word '.repeat(2400), status: 'in_progress' }, { text: 'x'.repeat(12_000), status: 'completed' }] })
  await ($.agent.spawn as unknown as (input: Record<string, unknown>) => Promise<unknown>)({ description: evil, prompt: 'p', subagentType: 'general-purpose' })
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'live-inventory', surface: 'desktop', component: 'Pane', requestId: 'live-inventory', props: paneProps })
  const all = (await ui.findAll({ type: 'Svg' })).map(s => s.props)
  expect(all.some(p => /^Graph of a \[31mb c d e f, b$/.test(String(p.alt))), 'the graph, its names cleaned').toBe(true)
  expect(all.filter(p => /^(word|x{9})/.test(String(p.alt))).length, 'both long steps').toBe(2)
  for (const p of all) {
    expect(String(p.alt)).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/)
    expect(Array.from(String(p.alt)).length).toBeLessThanOrEqual(200)
    expect(Number(p.height), String(p.alt).slice(0, 20)).toBeLessThanOrEqual(4096)
  }
  await ui.unmount()
  expect(altText('\ud83d\ude00'.repeat(300)).endsWith('\ud83d\ude00…'), 'never half an emoji').toBe(true)
  expect(fewLines(['a', 'b'])).toEqual(['a', 'b'])
  const cut = fewLines(Array.from({ length: 400 }, () => 'line'))
  expect([cut.length, cut[cut.length - 1]]).toEqual([MOST_LINES, 'lin…'])
})

test('the progress bar is grey with a green fill and nothing moving', () => {
  const bar = progressBar(1, 4, 200)
  expect(bar).toContain('fill="#b0aea5" opacity="0.3"')
  expect(bar).not.toMatch(UNPLAYED)
  expect(bar).not.toContain('#d97757')
})

test('every ring and light goes one way round, and a new count does not start it over', () => {
  const rings = [sectionIcon('agents', true), kindIcon('skill', true), monogram('automode', '#d1453b', true)]
  for (const ring of rings) expect(stillAt(ring, 1000)).toMatch(/rotate\(154\.3 /)
  const light = (count: number, now: number) => /stroke-dashoffset="([\d.]+)"/.exec(stillAt(connectorTile(undefined, 'Notion', count, true), now))![1]
  expect([light(2, 0), light(2, 700), light(3, 1400)], 'a quarter of its lap at a time').toEqual(['100.00', '75.00', '50.00'])
  expect(moves(sectionIcon('agents', false)), 'at rest, nothing moves').toBe(false)
})

test('a narrow title keeps the node count and which graph it is', () => {
  const drawn = titleStrip('graph', 'Graphify', 'folder · 121 nodes · 201 links', 270, false)
  expect(drawn).toContain('folder · 121 nodes<')
})

test('the lit title strip never lets the count run into the title', () => {
  expect(stripFits('To-do', 42), 'too narrow: the ordinary title row stays').toBe(false)
  expect(titleStrip('todo', 'To-do', '3 of 12', 300, true)).toContain('>3 of 12</text>')
  expect(titleStrip('todo', 'To-do', '3 of 12', 165, true), 'cut short').toContain('>3/12</text>')
  expect(titleStrip('graph', 'Graphify', '812 nodes · 2040 links', 240, true)).toContain('>812 nodes</text>')
  expect(titleStrip('todo', 'To-do', '3 of 12', 95, true), 'left out').not.toContain('12</text>')
})

test('a title row keeps its icon, title and count in place when it lights up', () => {
  const rest = titleStrip('files', 'Context files', '17', 480, false)
  const lit = titleStrip('files', 'Context files', '17', 480, true)
  expect(rest, 'no light at rest').not.toContain('<rect')
  expect(lit.replace(/<style>[^<]*<\/style>|<rect[^>]*\/>/g, ''), 'otherwise the same drawing').toBe(rest)
})

test('the fold arrow stands further from the count, except in the to-do box', () => {
  expect(arrowInset('todo', 'To-do', '1 of 3', 480), 'to-do unchanged').toBe(8 + 6 * 8.5 + 6)
  expect(arrowInset('files', 'Context files', '17', 480), 'further left').toBe(8 + 2 * 8.5 + 6 + 12 + 8)
  expect(arrowInset('graph', 'Graphify', '17', 480), 'Graphify unchanged').toBe(8 + 2 * 8.5 + 6 + 12)
})

test('a folder with no graph of its own shows the session graph', { timeoutMs: 30000 }, async ($, on) => {
  const text = JSON.stringify({ nodes: [{ id: 'a' }, { id: 'b' }], links: [{ source: 'a', target: 'b' }] })
  const clock = setup(on, { '/Users/test/vault/graphify-session/graphify-out/graph.json': text }, [], [])
  on('fs.stat', async () => ({ value: { size: text.length, mtimeMs: 7, kind: 'file', isLink: false } }) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/test/vault', surface: 'terminal', isInteractive: true } as never)
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'live-inventory', surface: 'terminal', component: 'Pane', requestId: 'live-inventory', props: paneProps })
  expect(await ui.find({ text: /2 nodes . 1 link/ }), 'drawn from graphify-session').toBeDefined()
  expect((await titleRows(ui)).concat(await ui.findAll({ type: 'Text' }) as never).some(r => /Session · \d/.test(String(r.props.source ?? r.text))), 'named a session graph').toBe(true)
  expect(await ui.find({ key: 'graph-folder' }), 'a graph shows: nothing to build').toBeUndefined()
})

type Dollar = Parameters<NonNullable<Parameters<typeof test>[2]>>[0]
const VAULT = '/Users/test/vault'
const FOLDER = `${VAULT}/graphify-out/graph.json`
const FAMILY_LIST = '~/.claude/graphify-sessions.json'
const HERE = '~/.claude/projects/-Users-test-vault/sid.jsonl'
const CREATING = { type: 'Text', text: /^ {2}creating {2}$/ } as const
const DONE = { turnId: 't1', answer: '', reason: 'answer', durationMs: 1, steps: 1 } as never
const nodesOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `n${i}`, label: `n${i}` }))
const graphOf = (n: number) => JSON.stringify({ nodes: nodesOf(n), links: [{ source: 'n0', target: 'n1' }] })
const cameFrom = (sid: string, id: string) => `${JSON.stringify({ type: 'derived-from', v: 1, sessionId: sid, sessions: [{ id }] })}\n`

/** A started chat with its pane open, and every toast it sends. Extra hooks go in before this is called. */
async function start($: Dollar, on: On, files: Record<string, string>, size?: number) {
  const said: string[] = []
  const clock = setup(on, files, [], [], [], undefined, [], undefined, said)
  on('fs.stat', async (_$, e) => ({ value: { size: size ?? (files[disk((e as { path: string }).path)] ?? '').length, mtimeMs: 5, kind: 'file', isLink: false } }) as never)
  await $.session.start({ source: 'startup', cwd: VAULT, surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'live-inventory', surface: 'desktop', component: 'Pane', requestId: 'live-inventory', props: paneProps })
  const tick = async (times = 1) => {
    for (let i = 0; i < times; i += 1) {
      await clock.advance(3000)
      await clock.settle()
    }
  }
  const box = (args: string) => $.command.run({ command: 'graphify-box', args } as never)
  return { ui, clock, said, tick, box }
}

/** The hooks script, stood in for: every press is answered with STATUS, which the test writes. */
const STATUS = '/state/s.json'
function buildHooks(files: Record<string, string>, state = 'running', error = '') {
  files[STATUS] = JSON.stringify({ v: 1, state, error, updatedAt: Number.MAX_SAFE_INTEGER })
  answerRequest = () => ({ ok: true, status: STATUS, folder: VAULT })
}
const ends = (files: Record<string, string>, state: string, error = '') => (files[STATUS] = JSON.stringify({ v: 1, state, error, updatedAt: 0 }))

test('a build that left files out says so, quietly and cut to fit', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  buildHooks(files)
  const { ui, clock, tick } = await start($, on, files)
  await ui.press({ key: 'graph-folder' })
  await clock.settle()
  files[FOLDER] = graphOf(2)
  const note = `missed 40 files: ${Array.from({ length: 40 }, (_, i) => `file${i}.md`).join(', ')}`
  files[STATUS] = JSON.stringify({ v: 1, state: 'done', note, updatedAt: 0 })
  await tick(2)
  const shown = await ui.find({ type: 'Text', text: /^missed 40 files: file0\.md/ })
  expect(shown, 'said, count first').toBeDefined()
  expect(shown!.text.length, 'cut short').toBeLessThan(note.length)
  expect(shown!.props.dimColor, 'quiet').toBe(true)
})

test('without the hooks script the box offers no build buttons', { timeoutMs: 30000 }, async ($, on) => {
  const { ui } = await start($, on, { noRequestScript: '1' })
  expect(await ui.find({ key: 'graph-folder' })).toBeUndefined()
  expect(await ui.find({ key: 'graph-session' })).toBeUndefined()
})

test('a failed build keeps its button while another graph shows', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = { [`${VAULT}/graph-a/graphify-out/graph.json`]: graphOf(2) }
  buildHooks(files)
  const { ui, clock, tick, box } = await start($, on, files)
  await ui.press({ key: 'graph-folder' })
  await clock.settle()
  await box('path graph-a')
  ends(files, 'failed', 'The build ran out of time.')
  await tick(2)
  expect(await ui.find({ text: /ran out of time/ }), 'says why').toBeDefined()
  expect(await ui.find({ key: 'graph-folder' }), 'can be tried again').toBeDefined()
  expect(await ui.find({ key: 'graph-session' }), 'the other stays hidden').toBeUndefined()
})

test('a graph that arrives after the failure is shown, and said once', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  buildHooks(files, 'failed', 'Graphify made no graph.')
  const { ui, clock, said, tick, box } = await start($, on, files)
  await box('path empty')
  await clock.settle()
  await ui.press({ key: 'graph-folder' })
  await clock.settle()
  await tick()
  expect(await ui.find({ text: /made no graph/ })).toBeDefined()
  files[FOLDER] = graphOf(2)
  await tick(2)
  expect(await ui.find({ text: /made no graph/ }), 'the message goes').toBeUndefined()
  expect((await titleRows(ui)).some(r => /Folder · 2 nodes · 1 links/.test(String(r.props.source))), 'the box turns from the chosen folder to the new graph').toBe(true)
  expect(said).toEqual(['Live Inventory: graph built: 2 nodes, 1 link, folder'])
})

test("a grandparent's session graph is found, in any project folder", { timeoutMs: 30000 }, async ($, on) => {
  on('fs.list', async () => ({ value: ['-Users-test-vault', 'other'].map(name => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false })) }) as never)
  const { ui } = await start($, on, {
    [FOLDER]: graphOf(2),
    '/Users/other/fam/graphify-out/graph.json': graphOf(3),
    [FAMILY_LIST]: JSON.stringify({ grand: { folder: '/Users/other/fam' } }),
    [HERE]: cameFrom('sid', 'parent'),
    '~/.claude/projects': '',
    '~/.claude/projects/other/parent.jsonl': cameFrom('parent', 'grand') + cameFrom('parent', 'sid'),
  })
  expect((await titleRows(ui)).some(r => /Session · 3 nodes/.test(String(r.props.source))), 'the family graph shows').toBe(true)
  expect(await ui.find({ key: 'graph-session' }), 'already built').toBeUndefined()
})

test("another family's session graph beside the folder does not count", { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {
    [`${VAULT}/graphify-session/graphify-out/graph.json`]: graphOf(3),
    [FAMILY_LIST]: JSON.stringify({ stranger: { folder: `${VAULT}/graphify-session` } }),
  }
  const { ui, tick } = await start($, on, files)
  expect(await ui.find({ key: 'graph-session' }), 'this chat has none yet').toBeDefined()
  files[FOLDER] = graphOf(2)
  await tick(2)
  expect(await ui.find({ key: 'graph-session' }), 'a graph shows: nothing to build').toBeUndefined()
  expect(await headSays(ui, 'desktop', /Folder · 2 nodes/)).toBe(true)
})

test('a broken family list is logged once, however often it is looked at', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = { [FOLDER]: graphOf(2), [FAMILY_LIST]: '{"sid": {' }
  const { tick } = await start($, on, files)
  await tick(3)
  expect((files['~/.claude/mods-logs/live-inventory.log'] ?? '').split('family graph').length - 1).toBe(1)
})

test('a toast says when the box starts showing another graph, and only then', { timeoutMs: 30000 }, async ($, on) => {
  const { said, tick, box, clock } = await start($, on, { [FOLDER]: graphOf(2), [`${VAULT}/graph-a/graphify-out/graph.json`]: graphOf(4) })
  await tick(2)
  expect(said, 'the first look says nothing').toEqual([])
  await box('path graph-a')
  await clock.settle()
  await tick(2)
  expect(said).toEqual(['Live Inventory: now showing vault/graph-a/graphify-out: 4 nodes, 1 link'])
})

test('a toast says what a trimmed graph leaves out, once', { timeoutMs: 30000 }, async ($, on) => {
  const nodes = nodesOf(200)
  const links = nodes.flatMap((a, i) => nodes.slice(i + 1).map(b => ({ source: a.id, target: b.id })))
  const { said, tick } = await start($, on, { [FOLDER]: JSON.stringify({ nodes, links }) })
  await tick(2)
  expect(said).toEqual(['Live Inventory: vault/graphify-out trimmed: 7,900 links left out (limit 5,000 nodes, 12,000 links)'])
})

test('a toast says when a graph is too big to draw, once', { timeoutMs: 30000 }, async ($, on) => {
  const { said, tick } = await start($, on, { [FOLDER]: graphOf(2) }, 30 * 1024 * 1024)
  await tick(2)
  expect(said).toEqual(['Live Inventory: graph not drawn: vault/graphify-out is 30 MB, over the 24 MB limit'])
})

test('the light round a box in use laps in 1.55 s, slower round a small one; its rings stay quick', () => {
  expect(LAP_MS).toBe(1550)
  expect(titleStrip('graph', 'Graphify', '', 270, true)).toContain(travels(1.55, 100))
  expect(connectorTile(undefined, 'Notion', 2, true)).toContain(travels(2.8, 100))
  expect(sectionIcon('agents', true)).toContain(turns(0.7, 15, 15))
})

test('a graph seen while its build still runs is said once, as built', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  buildHooks(files)
  const { ui, clock, said, tick } = await start($, on, files)
  await ui.press({ key: 'graph-folder' })
  await clock.settle()
  files[FOLDER] = graphOf(2)
  await tick(2)
  expect(said, 'nothing while the build runs').toEqual([])
  ends(files, 'done')
  await tick(2)
  expect(said).toEqual(['Live Inventory: graph built: 2 nodes, 1 link, folder'])
})

test("the chat's own record is found after it moved to another folder", { timeoutMs: 30000 }, async ($, on) => {
  on('fs.list', async () => ({ value: [{ name: 'other', kind: 'dir', size: 0, mtimeMs: 0, isLink: false }] }) as never)
  const two = JSON.stringify({ type: 'derived-from', v: 1, sessionId: 'sid', sessions: [{ id: 'stranger' }] })
  const { ui } = await start($, on, {
    [FOLDER]: graphOf(2),
    '/Users/other/fam/graphify-out/graph.json': graphOf(3),
    [FAMILY_LIST]: JSON.stringify({ parent: { folder: '/Users/other/fam' } }),
    '~/.claude/projects': '',
    '~/.claude/projects/other/sid.jsonl': `${two}\n${cameFrom('sid', 'parent')}`,
  })
  expect((await titleRows(ui)).some(r => /Session · 3 nodes/.test(String(r.props.source))), 'the family graph shows').toBe(true)
})

test('every web script and stylesheet in a head is found, and anything else from the web is refused', () => {
  const head = `<link rel="preconnect" href="https://fonts.example"><link href='//fonts.example/a.css' rel='stylesheet'><link rel="stylesheet" href="local.css"><script>var a</script><script src=" local.js"></script><script src="http://cdn.example/x.js"></script>`
  expect(webParts(head).map(p => [p.url, p.style])).toEqual([
    ['https://fonts.example/a.css', true],
    ['http://cdn.example/x.js', false],
  ])
  expect(webParts('<style>body{}</style>'), 'nothing to build in').toEqual([])
  expect(() => webParts('<style>@import url("https://fonts.example/b.css");</style>')).toThrow(/cannot be built in/)
  expect(() => webParts('<script src=https://cdn.example/x.js></script>'), 'an address with no quotes').toThrow(/cannot be built in/)
})

test('the hover label sits above its dot, or below it at the top edge', () => {
  const view = readGraph(JSON.stringify({ nodes: ['a', 'b', 'c', 'd'].map(id => ({ id, label: id })), links: [{ source: 'a', target: 'b' }, { source: 'c', target: 'd' }] }), 1)!
  const picture = graphSvg(view, 420, 260)
  const dots = [...picture.matchAll(/<g class="n">(?:<g class="hl">.*?<\/g>)?<circle cx="[\d.]+" cy="([\d.]+)" r="([\d.]+)"[^>]*\/><text y="([\d.]+)"/g)].map(m => m.slice(1).map(Number))
  expect(dots.length, 'every node has a label').toBe(4)
  for (const [cy, ring, y] of dots) {
    // The ring is the dot's radius plus 2, and at least 6.
    const above = cy! - y!
    if (above > 0) expect(y === 11 || (above >= (ring! > 6 ? ring! - 2 : 0) + 24.8 && above <= ring! + 25.2), `4px higher than the old 21, ${above} over ring ${ring}`).toBe(true)
    else expect(-above <= ring! + 14.1, 'below, as before').toBe(true)
  }
  expect(dots.some(([cy, , y]) => cy! > y!), 'some sit above').toBe(true)
})

test('a tag that cannot be built in without changing what it does is refused', () => {
  for (const tag of ['<script defer src="https://cdn.example/x.js"></script>', '<script type="module" src="https://cdn.example/x.js"></script>', '<link rel="stylesheet" media="print" href="https://cdn.example/a.css">'])
    expect(() => webParts(tag), tag).toThrow(/cannot be built in/)
})


// ---- What a chat costs while it sits there: the disk is looked at on a timer and at every draw. ----

/** Like start(), counting how often one file is looked at. */
async function startWatching($: Dollar, on: On, files: Record<string, string>, watched: string) {
  const looked = { n: 0 }
  const clock = setup(on, files, [], [])
  on('fs.stat', async (_$, e) => {
    const path = disk((e as { path: string }).path)
    if (path === watched) looked.n += 1
    return { value: { size: (files[path] ?? '').length, mtimeMs: 5, kind: 'file', isLink: false } } as never
  })
  await $.session.start({ source: 'startup', cwd: VAULT, surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'live-inventory', surface: 'desktop', component: 'Pane', requestId: 'live-inventory', props: paneProps })
  const tick = async (times = 1) => {
    for (let i = 0; i < times; i += 1) {
      await clock.advance(3000)
      await clock.settle()
    }
  }
  return { ui, clock, tick, looked }
}
const PROJECTS = { '~/.claude/projects': '' }
const SHARED = '/Users/other/fam/graphify-out/graph.json'
const folders = (on: On) => {
  const seen = { n: 0 }
  on('fs.list', async () => {
    seen.n += 1
    return { value: ['-Users-test-vault', 'other'].map(name => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false })) } as never
  })
  return seen
}

test('a chat with no transcript yet does not search every project folder on every tick', { timeoutMs: 30000 }, async ($, on) => {
  const listed = folders(on)
  const files: Record<string, string> = { ...PROJECTS, [FOLDER]: graphOf(2), [SHARED]: graphOf(3), [FAMILY_LIST]: JSON.stringify({ parent: { folder: '/Users/other/fam' } }) }
  const { ui, tick } = await start($, on, files)
  const atStart = listed.n
  await tick(5)
  expect(listed.n - atStart, 'none within half a minute').toBe(0)
  await tick(8)
  expect(listed.n - atStart, 'then looked for again').toBe(1)
  // Its own place is still looked at every time.
  files[HERE] = cameFrom('sid', 'parent')
  await tick(2)
  expect((await titleRows(ui)).some(r => /Session · \d+ nodes/.test(String(r.props.source))), 'the family graph shows').toBe(true)
})

test("an ancestor's transcript beside this chat's is found without listing the project folders", { timeoutMs: 30000 }, async ($, on) => {
  const listed = folders(on)
  const { ui } = await start($, on, {
    ...PROJECTS,
    [FOLDER]: graphOf(2),
    [SHARED]: graphOf(3),
    [FAMILY_LIST]: JSON.stringify({ grand: { folder: '/Users/other/fam' } }),
    [HERE]: cameFrom('sid', 'parent'),
    '~/.claude/projects/-Users-test-vault/parent.jsonl': cameFrom('parent', 'grand'),
  })
  expect((await titleRows(ui)).some(r => /Session · 3 nodes/.test(String(r.props.source))), 'the family graph shows').toBe(true)
  expect(listed.n).toBe(0)
})

test('a long transcript with no family record is not looked at again for one', { timeoutMs: 30000 }, async ($, on) => {
  const files = { [FOLDER]: graphOf(2), [HERE]: `${'x'.repeat(300 * 1024)}\n`, [FAMILY_LIST]: JSON.stringify({ other: { folder: '/Users/other/fam' } }) }
  const { tick, looked } = await startWatching($, on, files, HERE)
  const atStart = looked.n
  await tick(4)
  expect(looked.n - atStart, 'once a tick, to count hooks').toBe(4)
})

test('a tick and a draw each look the family graph up once', { timeoutMs: 30000 }, async ($, on) => {
  const files = { [FOLDER]: graphOf(2), [HERE]: cameFrom('sid', 'parent'), [FAMILY_LIST]: JSON.stringify({ other: { folder: '/Users/other/fam' } }) }
  const { ui, clock, tick, looked } = await startWatching($, on, files, FAMILY_LIST)
  await tick()
  let before = looked.n
  await tick(3)
  expect(looked.n - before, 'once a tick').toBe(3)
  before = looked.n
  await ui.press({ key: 'sec-files' })
  await clock.settle()
  expect(await headSays(ui, 'desktop', /Folder · 2 nodes/)).toBe(true)
  expect(looked.n - before, 'the folder once, the kind of graph once').toBe(2)
})

test('the settings are read only when the transcript has new lines to name hooks in', { timeoutMs: 30000 }, async ($, on) => {
  const read = { n: 0 }
  on('settings.read', async () => {
    read.n += 1
    return { value: {} } as never
  })
  const files: Record<string, string> = { [HERE]: '{"type":"user"}\n' }
  const { tick } = await start($, on, files)
  const atStart = read.n
  await tick(4)
  expect(read.n - atStart, 'nothing new').toBe(0)
  files[HERE] += '{"type":"user"}\n'
  await tick()
  expect(read.n - atStart, 'once for the new line').toBe(1)
})

test('a long transcript is never read whole when a chat with earlier calls loads', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = { [HERE]: `${'x'.repeat(5 * 1024 * 1024)}\n` }
  const history = [{ role: 'assistant', text: '', toolUses: [{ tool_use_id: 'u1', tool: 'mcp__claude_ai_Notion__notion-search', input: {} }] }]
  const clock = setup(on, files, [], [], [], undefined, history)
  on('fs.stat', async (_$, e) => ({ value: { size: (files[disk((e as { path: string }).path)] ?? '').length, mtimeMs: 5, kind: 'file', isLink: false } }) as never)
  const whole: string[] = []
  onRead = (path, length) => void (path === HERE && length === undefined && whole.push(path))
  await $.session.start({ source: 'startup', cwd: VAULT, surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const ui = await $.ui.mount({ plugin: 'live-inventory', surface: 'desktop', component: 'Pane', requestId: 'live-inventory', props: paneProps })
  expect(await ui.find({ text: /Notion/ }), 'the earlier call is still counted').toBeDefined()
  onRead = () => {}
  expect(whole).toEqual([])
})

test("the pet's frames are built once for a pose, not at every draw", () => {
  const card = (pose: 'work-dance' | 'hop') => liveCard({ working: false, chips: [], pose }).spark
  card('hop')
  const before = petDrawings.count
  const first = card('work-dance')
  expect(card('work-dance')).toBe(first)
  expect(petDrawings.count - before, 'one drawing for two draws').toBe(1)
  expect(card('hop'), 'another pose is another picture').not.toBe(first)
  expect(card('work-dance'), 'and back again is the same one').toBe(first)
})
