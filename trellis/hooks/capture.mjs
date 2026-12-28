// Capturing a montage step: Trellis takes the screenshot itself through the browser Claude is
// driving, so the image never enters Claude's context. The shot is the page as it is; beside it
// goes where the people and credentials sat, so a scrub can cover them later without touching the
// shot. Haiku then checks the image against its caption.

import { cleanBox } from './montage-files.mjs'

// Each browser Claude might be driving: the MCP server, how it screenshots, how it runs a script
const BROWSERS = {
  preview: {
    server: 'Claude Preview',
    shot: target => ['preview_screenshot', { serverId: target, scale: 0.7 }],
    run: (target, script) => ['preview_eval', { serverId: target, expression: script }],
  },
  browser: {
    server: 'Claude Browser',
    shot: target => ['computer', { action: 'screenshot', tabId: target }],
    run: (target, script) => ['javascript_tool', { action: 'javascript_exec', tabId: target, text: script }],
  },
  chrome: {
    server: 'claude-in-chrome',
    shot: target => ['computer', { action: 'screenshot', tabId: Number(target), scale: 0.7 }],
    run: (target, script) => ['javascript_tool', { action: 'javascript_exec', tabId: Number(target), text: script }],
  },
}
export const BROWSER_NAMES = Object.keys(BROWSERS)

// Runs in the page and answers where the people and credentials sit on it: names, emails, phone
// numbers, addresses, logins and secrets, as boxes in fractions of the viewport. It reads and never
// changes the page, so the shot stays the page as it is
function findSpots() {
  const NAMED = /\b(first|last|full|given|family|middle|display|contact|user|customer|person|owner|rep|assignee)\s?name\b|^name$/i
  const PERSONAL = /\b(e\s?mail|phone|telephone|tel|mobile|cell|fax|address|street|city|zip|zip\s?code|postal|postcode|birthday|birth\s?date|dob|ssn|username|login|contact|assignee|owner)\b/i
  const SECRET = /\b(password|passwd|pwd|secret|token|api\s?key|apikey|auth|authorization|bearer|jwt|session|credentials?|otp|cvv|card\s?number|iban|routing)\b/i
  const VALUES = [
    /[^\s@<>()"',;:=]+@[^\s@<>()"',;:=]+\.[a-z]{2,}/gi,
    /(?:\+\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g,
    // The same outside North America, which always opens with a plus
    /\+\d[\d\s().-]{7,16}\d\b/g,
    /\beyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]+)?|\b[A-Za-z0-9_]{32,}\b/g,
    // Keys that say what they are by how they start
    /\b(?:(?:sk|pk|rk|whsec|gh[opsu]|github_pat|glpat|xox[abeprs])[-_]|npm_|AKIA|ASIA|AIza|ya29\.)[\w-]{12,}/g,
  ]
  // A key and its value in free text, as JSON, a log line or a query string writes them:
  // "firstName": "Jane", owner=Jane, 'api_key': 'abc'. The value is group 3
  const KEYED = /(["']?)([A-Za-z_][\w.-]{1,40})\1\s*[:=]\s*("[^"\n]{1,200}"|'[^'\n]{1,200}'|[^\s,;&"'}\]]{1,200})/dg
  const words = s => String(s || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_\-.:[\]]+/g, ' ').trim()
  const sensitive = s => {
    const w = words(s)
    return Boolean(w) && w.length < 60 && (NAMED.test(w) || PERSONAL.test(w) || SECRET.test(w))
  }
  const W = innerWidth
  const H = innerHeight
  const MOST = 600
  const out = []
  // Where the part being read shows on the page: a frame's own place in it, or all of it
  let view = { x: 0, y: 0, left: 0, top: 0, right: W, bottom: H }
  const add = r => {
    if (!r || r.width < 2 || r.height < 2) return
    const left = Math.max(view.left, r.left + view.x - 2)
    const top = Math.max(view.top, r.top + view.y - 2)
    const right = Math.min(view.right, r.right + view.x + 2)
    const bottom = Math.min(view.bottom, r.bottom + view.y + 2)
    if (right <= left || bottom <= top) return
    const has = (a, b) => a.left <= b.left && a.top <= b.top && a.right >= b.right && a.bottom >= b.bottom
    const spot = { left, top, right, bottom }
    // An email in a cell that's covered already needs no box of its own
    if (out.some(o => has(o, spot))) return
    for (let i = out.length - 1; i >= 0; i--) if (has(spot, out[i])) out.splice(i, 1)
    out.push(spot)
  }
  const box = el => el && add(el.getBoundingClientRect())

  // One document's worth: the page, a frame in it, or a component's shadow root
  const scan = root => {
    root.querySelectorAll('input, textarea, select, [contenteditable="true"], [contenteditable=""]').forEach(el => {
      const type = String(el.getAttribute('type') || '').toLowerCase()
      if (type === 'hidden') return
      const hints = [el.name, el.id, el.getAttribute('autocomplete'), el.getAttribute('placeholder'), el.getAttribute('aria-label'), ...[...(el.labels || [])].map(l => l.textContent)]
      const value = String(('value' in el ? el.value : el.textContent) || '')
      const keyed = [...value.matchAll(KEYED)].some(m => sensitive(m[2]))
      if (['password', 'email', 'tel'].includes(type) || hints.some(sensitive) || keyed || VALUES.some(r => new RegExp(r.source, 'i').test(value))) box(el)
    })
    // A column whose header names a person or a secret: every cell under it
    const columns = (heads, rows, cellsOf) => {
      const cols = heads.map((h, i) => (sensitive(h.textContent) ? i : -1)).filter(i => i >= 0)
      if (cols.length) rows.forEach(r => cols.forEach(i => box(cellsOf(r)[i])))
    }
    root.querySelectorAll('table').forEach(t => {
      const head = t.tHead?.rows[0] || t.rows[0]
      if (!head) return
      const body = t.tBodies.length ? [...t.tBodies].flatMap(b => [...b.rows]) : [...t.rows].slice(1)
      columns([...head.cells], body.filter(r => r !== head), r => r.cells)
    })
    root.querySelectorAll('[role="grid"], [role="table"], [role="treegrid"]').forEach(g => {
      columns([...g.querySelectorAll('[role="columnheader"]')], [...g.querySelectorAll('[role="row"]')], r => r.querySelectorAll('[role="cell"], [role="gridcell"]'))
    })
    // A label beside its value: a row header, a dt, or short text ending in a colon
    root.querySelectorAll('tr').forEach(tr => {
      // A header row is all headers, so only a row of values beside its header counts
      if (tr.cells[0]?.tagName === 'TH' && tr.cells[1]?.tagName === 'TD' && sensitive(tr.cells[0].textContent)) [...tr.cells].slice(1).forEach(box)
    })
    root.querySelectorAll('dt').forEach(dt => {
      if (!sensitive(dt.textContent)) return
      for (let n = dt.nextElementSibling; n && n.tagName === 'DD'; n = n.nextElementSibling) box(n)
    })
    root.querySelectorAll('label, span, div, p, strong, b, th, td').forEach(el => {
      const text = el.children.length ? '' : el.textContent.trim()
      if (text.endsWith(':') && sensitive(text.slice(0, -1)) && el.nextElementSibling) box(el.nextElementSibling)
    })
    // An email, a phone number or a token wherever it shows up in the text: just that stretch. A
    // label written as loose text ("Owner: " then an element) covers the element after it
    const walk = document.createTreeWalker(root.body || root, NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const label = node.nodeValue.trim()
      if (label.endsWith(':') && sensitive(label.slice(0, -1)) && node.nextSibling?.nodeType === 1) box(node.nextSibling)
      const stretch = (from, to) => {
        const range = node.ownerDocument.createRange()
        range.setStart(node, from)
        range.setEnd(node, to)
        for (const rect of range.getClientRects()) add(rect)
      }
      for (const r of VALUES) for (const m of node.nodeValue.matchAll(new RegExp(r.source, r.flags))) stretch(m.index, m.index + m[0].length)
      for (const m of node.nodeValue.matchAll(KEYED)) if (sensitive(m[2])) stretch(m.indices[3][0], m.indices[3][1])
    }
    // A code block read whole: syntax highlighting splits a key and its value into separate
    // elements, so the match runs on the block's full text and maps back to the pieces it spans
    root.querySelectorAll('pre, code:not(pre code)').forEach(block => {
      const pieces = []
      let text = ''
      const inner = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
      for (let node = inner.nextNode(); node; node = inner.nextNode()) {
        pieces.push({ node, at: text.length })
        text += node.nodeValue
      }
      const spot = offset => {
        let piece = pieces[0]
        for (const p of pieces) if (p.at <= offset) piece = p
        return [piece.node, Math.min(offset - piece.at, piece.node.nodeValue.length)]
      }
      for (const m of text.matchAll(KEYED)) {
        if (!sensitive(m[2])) continue
        const range = block.ownerDocument.createRange()
        range.setStart(...spot(m.indices[3][0]))
        range.setEnd(...spot(m.indices[3][1]))
        for (const rect of range.getClientRects()) add(rect)
      }
    })
    root.querySelectorAll('a[href^="mailto:"], a[href^="tel:"], [data-scrub]').forEach(box)
    root.querySelectorAll('*').forEach(el => {
      if (el.shadowRoot) scan(el.shadowRoot)
      if (el.tagName !== 'IFRAME' && el.tagName !== 'FRAME') return
      let inner = null
      try {
        inner = el.contentDocument
      } catch {
        // Another site's frame can't be read
      }
      if (!inner?.body) return
      const r = el.getBoundingClientRect()
      const was = view
      const x = was.x + r.left + el.clientLeft
      const y = was.y + r.top + el.clientTop
      view = { x, y, left: Math.max(was.left, x), top: Math.max(was.top, y), right: Math.min(was.right, x + el.clientWidth), bottom: Math.min(was.bottom, y + el.clientHeight) }
      scan(inner)
      view = was
    })
  }
  scan(document)
  // Past the most a montage keeps, the whole page is one spot, so nothing goes out uncovered
  if (out.length > MOST) out.splice(0, out.length, { left: 0, top: 0, right: W, bottom: H })
  const part = n => Math.round(n * 1e4) / 1e4
  return JSON.stringify({ spots: out.map(o => ({ x: part(o.left / W), y: part(o.top / H), w: part((o.right - o.left) / W), h: part((o.bottom - o.top) / H) })) })
}
export const SPOTS = `(${findSpots.toString()})()`
const textOf = result => (result?.content || []).filter(x => x?.type === 'text').map(x => x.text).join(' ')
const SETTLE_MS = 500
const READ_URL = 'location.href'
const URL_MAX = 600
// A parameter whose value could let someone in: kept by name, its value blanked. A name counts by
// its parts (api_key, apiKey, access-token), so keyword or monkey stay; code and state only as the
// whole name, the way OAuth sends them
const SECRET_PART = new Set(['token', 'session', 'sessionid', 'sid', 'secret', 'password', 'passwd', 'pass', 'pwd', 'auth', 'authorization', 'sig', 'signature', 'key', 'apikey', 'jwt', 'bearer', 'otp', 'nonce', 'cred', 'creds', 'credential', 'credentials', 'ticket'])
const SECRET_WHOLE = new Set(['code', 'state'])
const BLANK = '…'

function secret(name) {
  const lower = name.toLowerCase()
  if (SECRET_WHOLE.has(lower)) return true
  return name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/).some(part => SECRET_PART.has(part))
}

async function call($, browser, [tool, args]) {
  return $.mcp.call(BROWSERS[browser].server, tool, args)
}

// The image in a browser's answer, in any of the shapes browsers send it
function imageOf(result) {
  for (const b of result?.content || []) {
    const data = b?.type === 'image' ? (b.data ?? b.source?.data) : b?.type === 'resource' && /^image\//.test(b.resource?.mimeType || '') ? b.resource.blob : null
    if (typeof data === 'string' && data) return data
  }
  return null
}

// Why a browser sent no image, in its own words where it gave any
function noImage(result) {
  const said = textOf(result).replace(/\s+/g, ' ').trim().slice(0, 240)
  return new Error(said ? `The browser returned no image: ${said}` : 'The browser returned no image')
}

// The page's address without anything that could let someone in: no user or password, and the
// values of secret-looking parameters blanked, in the query and in a hash that holds parameters
export function scrubUrl(raw) {
  let url
  try {
    url = new URL(String(raw || '').trim())
  } catch {
    return ''
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
  url.username = ''
  url.password = ''
  for (const name of [...url.searchParams.keys()]) if (secret(name)) url.searchParams.set(name, BLANK)
  if (/^#[^/]*=/.test(url.hash)) {
    const hash = new URLSearchParams(url.hash.slice(1))
    for (const name of [...hash.keys()]) if (secret(name)) hash.set(name, BLANK)
    url.hash = hash.toString()
  }
  // For reading, never for following: an encoded return path shows as the path it is
  let text = url.toString()
  try {
    text = decodeURIComponent(text)
  } catch {
    // A malformed escape stays as it was
  }
  return text.slice(0, URL_MAX)
}

// The address the page is on, read with a page script; '' where the browser can't say
export async function pageUrl($, browser, target) {
  const b = BROWSERS[browser]
  if (!b?.run) return ''
  try {
    const result = await call($, browser, b.run(target, READ_URL))
    const text = textOf(result)
    return /https?:\/\/[^\s"'<>]+/.exec(text)?.[0] || ''
  } catch {
    return ''
  }
}


// The spots the page reports, checked and clamped; null where the browser can't run the script or
// the script didn't answer, so a scrub there has nothing to go on
async function spotsOf($, browser, target) {
  const b = BROWSERS[browser]
  if (!b?.run) return null
  try {
    const result = await call($, browser, b.run(target, SPOTS))
    if (result?.isError) return null
    const json = /\{"spots":\[.*\]\}/s.exec(textOf(result).replace(/\\"/g, '"'))?.[0]
    if (!json) return null
    return JSON.parse(json).spots.map(cleanBox)
  } catch {
    return null
  }
}

// Two reads of one page as one list: a spot the first read already has isn't kept twice
const NEAR = 0.002
function together(before, after) {
  const same = (a, b) => ['x', 'y', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) <= NEAR)
  return [...before, ...after.filter(a => !before.some(b => same(a, b)))]
}

// The screenshot as base64 JPEG, the page as it is, with the spots a scrub would cover: read
// before and after the shot, so something that moved while it was taken is covered where it was
// and where it went
export async function screenshot($, browser, target) {
  const b = BROWSERS[browser]
  if (!b) throw new Error(`Capture works in ${BROWSER_NAMES.join(', ')}`)
  if (!String(target || '')) throw new Error('Capture needs the server or tab id being driven')
  // A beat for the page to settle after the last click
  await $.clock.sleep(SETTLE_MS)
  const before = await spotsOf($, browser, target)
  const answer = await call($, browser, b.shot(target))
  const image = imageOf(answer)
  if (!image) throw noImage(answer)
  const after = await spotsOf($, browser, target)
  return { image, spots: before && after ? together(before, after) : null }
}

// One frame of a recording: fast, no settle, its spots read just before
export async function frameShot($, browser, target) {
  const b = BROWSERS[browser]
  const spots = await spotsOf($, browser, target)
  const answer = await call($, browser, b.shot(target))
  const image = imageOf(answer)
  if (!image) throw noImage(answer)
  return { image, spots }
}

export const knownBrowser = browser => Boolean(BROWSERS[browser])

const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])
// The header is near the start, so only the first stretch is read
const HEAD_CHARS = 64 * 1024

// A screenshot's width and height from its header, a JPEG's frame or a PNG's IHDR; null when it
// can't be read
export function imageSize(b64) {
  let bytes
  try {
    bytes = Uint8Array.fromBase64(String(b64).slice(0, HEAD_CHARS))
  } catch {
    return null
  }
  const be32 = at => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return bytes.length >= 24 ? { w: be32(16), h: be32(20) } : null
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  for (let i = 2; i + 8 < bytes.length; ) {
    if (bytes[i] !== 0xff) return null
    const marker = bytes[i + 1]
    if (SOF.has(marker)) return { w: (bytes[i + 7] << 8) | bytes[i + 8], h: (bytes[i + 5] << 8) | bytes[i + 6] }
    i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3])
  }
  return null
}

// How a PNG's base64 always opens
const PNG_START = 'iVBOR'

// Haiku's look at the image against what the caption claims; null when it couldn't look
export async function checkShot($, image, caption) {
  try {
    const reply = await $.model.complete({
      model: 'haiku',
      prompt: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: String(image).startsWith(PNG_START) ? 'image/png' : 'image/jpeg', data: image } },
            { type: 'text', text: `Does this screenshot show this? "${caption}"\nAnswer yes or no, a colon, then what is actually on screen in under 15 words.` },
          ],
        },
      ],
      maxTokens: 48,
      thinking: false,
      timeoutMs: 15000,
    })
    if (!reply.isAnswered) return null
    const m = /^\s*(yes|no)\b[\s:.,-]*(.*)$/is.exec(reply.text)
    return m ? { ok: m[1].toLowerCase() === 'yes', note: m[2].trim().slice(0, 160) } : null
  } catch {
    return null
  }
}
