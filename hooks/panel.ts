import type { EngineInterface } from 'claude-code'
import { claudeDirNow, isWin, mkdirs, ps, removeFile } from './platform'

// ---- graph.html in the app's side panel ----
// The side panel gives a local file no web access, and graph.html loads its drawing library from
// the web. So the panel is shown a copy, graph-panel.html, with those scripts and styles built in.
// Each is fetched once, checked against the fingerprint graph.html gives, and kept.

// The web tags sit in the page's head; only that much is read here.
const HEAD_BYTES = 65536
const WEB = /^(https?:)?\/\//i
const SCRIPT = /<script\b[^>]*>\s*<\/script>/gi
const LINK = /<link\b[^>]*>/gi
// What may not be left in the head of the copy: a script or stylesheet from the web.
const LEFT = [/<script\b[^>]*\ssrc\s*=\s*["']?\s*(https?:)?\/\//i, /@import\s+(url\()?\s*["']?\s*(https?:)?\/\//i]

type Part = { start: number; end: number; url: string; integrity: string; style: boolean }

const CANNOT = 'it loads something from the web that cannot be built in'
const attr = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)?.slice(1).find(v => v !== undefined) ?? ''
const isSheet = (tag: string) => /\bstylesheet\b/i.test(attr(tag, 'rel')) && WEB.test(attr(tag, 'href'))

/** The web scripts and styles a page's head loads, by their place in bytes. Throws for one it cannot build in. */
export function webParts(head: string): Part[] {
  const parts: Part[] = []
  for (const [pattern, style] of [[SCRIPT, false], [LINK, true]] as const) {
    for (const found of head.matchAll(pattern)) {
      const tag = found[0]
      const url = attr(tag, style ? 'href' : 'src')
      if (style ? !isSheet(tag) : !WEB.test(url)) continue
      // Built in, these would run at another time, or apply where they should not.
      if (style ? !/^(all|screen)?$/i.test(attr(tag, 'media')) : /\s(defer|async)\b|type\s*=\s*["']?module/i.test(tag)) throw new Error(CANNOT)
      parts.push({ start: found.index, end: found.index + tag.length, url: url.startsWith('//') ? `https:${url}` : url, integrity: attr(tag, 'integrity'), style })
    }
  }
  parts.sort((a, b) => a.start - b.start)
  let rest = ''
  let at = 0
  for (const part of parts) {
    rest += head.slice(at, part.start)
    at = part.end
  }
  rest += head.slice(at)
  if (LEFT.some(pattern => pattern.test(rest)) || (rest.match(LINK) ?? []).some(isSheet)) throw new Error(CANNOT)
  return parts
}

/** The fingerprints in an integrity attribute that a browser would check. */
const hashes = (integrity: string) =>
  integrity.split(/\s+/).flatMap(token => {
    const found = /^sha(256|384|512)-([A-Za-z0-9+/=]+)/.exec(token)
    return found ? [{ algorithm: `SHA-${found[1]}`, hash: found[2]! }] : []
  })

/** Whether the text is what the page's integrity attribute says; true where it says nothing. */
async function isAsPromised(text: string, integrity: string): Promise<boolean> {
  const wanted = hashes(integrity)
  const bytes = new TextEncoder().encode(text)
  for (const { algorithm, hash } of wanted) {
    const digest = new Uint8Array(await crypto.subtle.digest(algorithm, bytes))
    if (btoa(String.fromCharCode(...digest)) === hash) return true
  }
  return !wanted.length
}

/** The file holding the ready-to-insert element for one web script or style, fetched on first use. */
async function kept($: EngineInterface, part: Part): Promise<string> {
  const id = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${part.url} ${part.integrity}`)))
  const dir = `${await claudeDirNow($)}/live-inventory/web`
  const path = `${dir}/${[...id.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('')}.html`
  // Without a fingerprint nothing vouches for what was kept, so it is fetched again each time.
  if (hashes(part.integrity).length && (await $.fs.exists(path))) return path
  const host = part.url.split('/')[2]
  const got = await $.http.fetch(part.url, { timeoutMs: 30_000 }).catch(err => {
    throw new Error(`could not reach ${host}, needed once for the graph's drawing library (${err instanceof Error ? err.message : err})`)
  })
  if (!got.ok) throw new Error(`${host} answered ${got.status} for the graph's drawing library`)
  if (!(await isAsPromised(got.text, part.integrity))) throw new Error(`what ${host} sent does not match the fingerprint in graph.html`)
  // A sign-in or error page is not a library.
  if (!got.text.trim() || got.text.trimStart().startsWith('<')) throw new Error(`${host} sent a web page, not the graph's drawing library`)
  const element = part.style ? 'style' : 'script'
  // Text that would end the element early, or leave it open, cannot go inside it.
  if (part.style ? LEFT[1]!.test(got.text) : /<!--(?:(?!-->)[\s\S])*<script/i.test(got.text)) throw new Error(CANNOT)
  const safe = got.text.replace(new RegExp(`</(?=${element})`, 'gi'), '<\\/')
  await mkdirs($, dir)
  // Written aside and moved into place, so a half-written file is never used.
  const aside = `${path}.${crypto.randomUUID()}.part`
  await $.fs.write(aside, `<${element}>\n${safe}\n</${element}>`)
  await $.fs.rename(aside, path)
  return path
}

// The system joins the files: a large graph.html is past what the mod may write in one go.
const JOIN_PS = `$src=[IO.File]::ReadAllBytes($env:MODS_SRC); $tmp=$env:MODS_TMP; $out=[IO.File]::Create($tmp); $at=0
try { foreach ($line in ($env:MODS_PARTS -split [char]10)) { $s,$e,$f = $line -split [char]9; $out.Write($src,$at,[int]$s-$at); $b=[IO.File]::ReadAllBytes($f); $out.Write($b,0,$b.Length); $at=[int]$e }
$out.Write($src,$at,$src.Length-$at) } finally { $out.Close() }
Move-Item -LiteralPath $tmp -Destination $env:MODS_OUT -Force`
const JOIN_SH = `printf '%s\\n' "$MODS_PARTS" | { at=0; while IFS="$(printf '\\t')" read -r s e f; do tail -c +$((at+1)) "$MODS_SRC" | head -c $((s-at)); cat "$f" || exit 1; at=$e; done; tail -c +$((at+1)) "$MODS_SRC"; } > "$MODS_TMP" && mv -f "$MODS_TMP" "$MODS_OUT"`

/** The page to show for this graph.html: the file itself when it needs nothing from the web, else a fresh graph-panel.html beside it. */
export async function panelCopy($: EngineInterface, html: string): Promise<string> {
  const { base64 } = await $.fs.read(html, { as: 'bytes', length: HEAD_BYTES })
  // One character for each byte, so a match's place is its place in the file.
  let head = atob(base64)
  const end = head.search(/<\/head>/i)
  if (end >= 0) head = head.slice(0, end)
  else if (head.length >= HEAD_BYTES) throw new Error(CANNOT)
  const parts = webParts(head)
  if (!parts.length) return html
  const lines: string[] = []
  for (const part of parts) lines.push(`${part.start}\t${part.end}\t${await kept($, part)}`)
  const out = html.replace(/[^/\\]*$/, 'graph-panel.html')
  const aside = `${out}.${crypto.randomUUID()}.part`
  const env = { MODS_SRC: html, MODS_OUT: out, MODS_TMP: aside, MODS_PARTS: lines.join('\n') }
  const done = (await isWin($)) ? await ps($, JOIN_PS, env, { timeoutMs: 30_000 }) : await $.process.run(['sh', '-c', JOIN_SH], { env, timeoutMs: 30_000 })
  if (done.exitCode !== 0) {
    await removeFile($, aside)
    throw new Error(`could not write graph-panel.html (${done.stderr.trim().slice(0, 200) || `exit ${done.exitCode}`})`)
  }
  return out
}

/** graph-panel.html where it is at least as new as the graph.html it copies, else ''. Saves building it again. */
export async function freshCopy($: EngineInterface, html: string): Promise<string> {
  const out = html.replace(/[^/\\]*$/, 'graph-panel.html')
  try {
    if (!(await $.fs.exists(out))) return ''
    const [made, from] = [await $.fs.stat(out), await $.fs.stat(html)]
    return made.mtimeMs >= from.mtimeMs ? out : ''
  } catch {
    return ''
  }
}

const plain = (url: string) => {
  try {
    return decodeURIComponent(url).toLowerCase()
  } catch {
    return url.toLowerCase()
  }
}

/** The side panel tab already showing this address, or ''. */
async function tabShowing($: EngineInterface, url: string): Promise<string> {
  try {
    const ran = await $.tool.call({ tool: 'mcp__Claude_Browser__tabs_context' })
    const said = ran.text ?? (typeof ran.result === 'string' ? ran.result : '')
    for (const [, id, at] of said.matchAll(/"tabId":\s*"([^"]+)",\s*"origin":\s*"([^"]+)"/g)) if (plain(at!) === plain(url)) return id!
  } catch {
    // No list of tabs: a new one is opened.
  }
  return ''
}

/**
 * Shows a local page in the app's side panel: the tab that already has it, loaded again when `changed`, else a
 * new tab. Throws when the panel cannot; nothing else opens it.
 *
 * The app will not put a tab in front of the one the person last clicked in: it opens it behind and says so.
 * Then the page is opened in the default browser, which brings itself forward.
 * Answers where it was shown, or with `unseen`, what the app said when nothing brought it forward.
 */
export async function openInSidePanel($: EngineInterface, path: string, changed: boolean): Promise<{ where: 'the side panel' | 'your default browser' | ''; unseen: string }> {
  const url = `file:///${encodeURI(path.replace(/\\/g, '/').replace(/^\//, '')).replace(/#/g, '%23').replace(/\?/g, '%3F')}`
  const tabId = await tabShowing($, url)
  const ran = tabId ? await $.tool.call({ tool: 'mcp__Claude_Browser__tabs_select', tabId }) : await $.tool.call({ tool: 'mcp__Claude_Browser__preview_start', url })
  if (ran.deny !== undefined) throw new Error(ran.deny)
  if (ran.isError) throw new Error('the side panel refused the page')
  if (tabId && changed) await $.tool.call({ tool: 'mcp__Claude_Browser__navigate', tabId, url }).catch(() => undefined)
  const said = await showBrowser($)
  if (BEHIND.test(said) && (await openOutside($, path))) return { where: 'your default browser', unseen: '' }
  return NOT_SHOWN.test(said) ? { where: '', unseen: said } : { where: 'the side panel', unseen: '' }
}

const BEHIND = /another tab stays in front/i
const NOT_SHOWN = /another tab stays in front|brought forward|open in any window|window of its own|nothing was shown/i

/** Opens the page with the system's own handler. False when that failed. */
async function openOutside($: EngineInterface, path: string): Promise<boolean> {
  const env = { MODS_OPEN: path }
  try {
    const done = (await isWin($))
      ? await ps($, 'Start-Process -FilePath $env:MODS_OPEN', env, { timeoutMs: 15_000 })
      : await $.process.run(['sh', '-c', 'if command -v open >/dev/null; then open "$MODS_OPEN"; else xdg-open "$MODS_OPEN"; fi'], { env, timeoutMs: 15_000 })
    return done.exitCode === 0
  } catch {
    return false
  }
}

/** Brings the app's Browser pane forward, and answers with what the app said of it. */
async function showBrowser($: EngineInterface): Promise<string> {
  try {
    const ran = await $.tool.call({ tool: 'mcp__ccd_view__show_pane', pane: 'preview' })
    if (ran.deny !== undefined) return `nothing was shown: ${ran.deny}`
    return ran.text ?? (typeof ran.result === 'string' ? ran.result : JSON.stringify(ran.result ?? ''))
  } catch (err) {
    return `nothing was shown: ${err instanceof Error ? err.message : err}`
  }
}
