// The Trellis app's server: the pages the Desktop browser pane shows, and a pipe to the mod.
//
// The mod starts this with `$.process.spawn` and reads its stdout, one JSON object a line:
//   Server -> mod  { "type": "ready", "port": 1234, "token": "…" }   once, when the port is open
//   server -> mod  { "type": "act", "act": {...} }     a press on a page
//   server -> mod  { "type": "ask", "id": "q1", "ask": {...} }   a question a page waits on
// The mod sends the whole picture back with POST /api/state every time it changes, and each
// answer with POST /api/reply, which this file hands to the page request still waiting on it. The mod owns
// every bit of state; this file holds the last picture it was sent and nothing else.
//
// Node only, no dependencies, the same on macOS and Windows. It listens on 127.0.0.1 alone and
// exits once the process that started it is gone. The mod opens a page as /<page>?t=<token>; the
// server swaps the token for an HttpOnly cookie and redirects, so the token never sits in the
// page's URL, history or script. The mod's own calls carry it as a header.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { readFile, readdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ASSETS = join(HERE, 'assets')
const PAGES = new Set(['/', '/checks', '/pergola', '/montage', '/toolkits', '/steps', '/tones'])
const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }
const ACT_MAX = 256 * 1024
const STATE_MAX = 4 * 1024 * 1024
// How long a poll waits for a new state before it answers empty and the page asks again
const POLL_MS = 25_000
// How long a question waits for the mod before the page is told it went unanswered
const ASK_MS = 30_000

// How long a new server waits for the port of the one it replaces
const DOOR_TRIES = 20
const DOOR_WAIT_MS = 100

async function lastDoor() {
  let text = ''
  for await (const part of process.stdin) text += part
  try {
    const { port, token } = JSON.parse(text)
    return Number.isInteger(port) && port > 0 && port < 65536 && /^[0-9a-f]{48}$/.test(token) ? { port, token } : null
  } catch {
    return null
  }
}

const arg = name => {
  const at = process.argv.indexOf(`--${name}`)
  return at > 0 ? process.argv[at + 1] : undefined
}

// The mod's server makes its own token and says it on the ready line, so it never sits in the
// process list. The sample app (scripts/app.mjs) passes one to print a link with it
// After a reload it's told, on stdin, the port and token of the server it replaces. A page that was open
// keeps working, and neither shows in the process list
const door = process.argv.includes('--door') ? await lastDoor() : null
const newToken = () => randomBytes(24).toString('hex')
let token = arg('token') || door?.token || newToken()
// Where montage captures wait as scratch; the page asks for one by folder and step, never a path
const SCRATCH = arg('scratch') || ''
const SHOT = /^\/api\/shot\/(M-\d+-[a-z0-9]{1,16})\/(\d{2}\.jpg)$/
if (token.length < 16) {
  process.stderr.write('Trellis: a token of 16 characters or more is required\n')
  process.exit(2)
}

let state = null
let rev = 0
let port = 0
const waiting = new Set()
const asked = new Map()
let askSeq = 0

const say = message => process.stdout.write(`${JSON.stringify(message)}\n`)

// Which page files this server started with, so a page left open through an update knows it's an older one
const build = await readdir(ASSETS).then(names => Promise.all(names.sort().map(async n => `${n}:${(await stat(join(ASSETS, n))).mtimeMs}`))).then(all => createHash('sha1').update(all.join()).digest('hex').slice(0, 12)).catch(() => '')

const answer = res => send(res, 200, JSON.stringify({ rev, build, state }), 'application/json; charset=utf-8')

const broadcast = () => {
  for (const wait of waiting) wait()
}

// ---------- staying alive only as long as the session ----------

// The mod's spawn ends this child on unload; this covers a session that died without saying so.
// On macOS an orphan is handed to another parent; on Windows the old parent id stops answering
const parent = Number(arg('parent')) || process.ppid
setInterval(() => {
  try {
    if (process.ppid !== parent && !arg('parent')) process.exit(0)
    process.kill(parent, 0)
  } catch {
    process.exit(0)
  }
}, 3000).unref()
// Stdout closed means the mod is gone
process.stdout.on('error', () => process.exit(0))

// ---------- http ----------

// A page on another origin, or a rebinding name pointed at this port, gets nothing
const local = req => {
  const host = String(req.headers.host || '')
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`
}

const same = value => {
  const a = Buffer.from(String(value || ''))
  const b = Buffer.from(token)
  return a.length === b.length && timingSafeEqual(a, b)
}

// Cookies ignore ports, so each server names its own: two sessions never overwrite each other
const cookieName = () => `trellis-${port}`

const cookieOf = req => {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=')
    if (part.slice(0, at).trim() === cookieName()) return part.slice(at + 1).trim()
  }
  return ''
}

const fromMod = req => same(req.headers['x-trellis-token'])
// A page press carries the cookie and a header a cross-site form can't set
const fromPage = req => same(cookieOf(req)) && req.headers['x-trellis'] === 'page'

const send = (res, status, body = '', type = 'text/plain; charset=utf-8', extra = {}) => {
  res.writeHead(status, {
    'content-type': type,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    ...extra,
  })
  res.end(body)
}

const PAGE_POLICY = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"

const readBody = (req, max) =>
  new Promise((resolve, reject) => {
    let size = 0
    const parts = []
    req.on('data', part => {
      size += part.length
      if (size > max) {
        reject(new Error('too large'))
        req.destroy()
        return
      }
      parts.push(part)
    })
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')))
    req.on('error', reject)
  })

// A request nobody could mean, such as one for `//`, is refused. Left alone it would take the server with it
const server = createServer((req, res) => void respond(req, res).catch(() => (res.headersSent ? res.end() : send(res, 400, 'Bad request'))))

async function respond(req, res) {
  if (!local(req)) return send(res, 421, 'Misdirected')
  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`)
  const path = url.pathname

  if (req.method === 'GET' && PAGES.has(path)) {
    if (url.searchParams.has('t')) {
      if (!same(url.searchParams.get('t'))) return send(res, 403, 'Forbidden')
      return send(res, 302, '', undefined, {
        location: path,
        'set-cookie': `${cookieName()}=${token}; HttpOnly; SameSite=Strict; Path=/`,
      })
    }
    const html = await readFile(join(HERE, 'index.html'), 'utf8')
    return send(res, 200, html, 'text/html; charset=utf-8', { 'content-security-policy': PAGE_POLICY })
  }

  if (req.method === 'GET' && path.startsWith('/assets/')) {
    const name = path.slice('/assets/'.length)
    if (!/^[a-z0-9-]+\.(css|js|svg|png|woff2)$/.test(name)) return send(res, 404, 'Not found')
    try {
      const body = await readFile(join(ASSETS, name))
      return send(res, 200, body, TYPES[name.slice(name.lastIndexOf('.'))])
    } catch {
      return send(res, 404, 'Not found')
    }
  }

  if (req.method === 'GET' && path.startsWith('/api/shot/')) {
    if (!same(cookieOf(req))) return send(res, 403, 'Forbidden')
    const m = SHOT.exec(path)
    if (!m || !SCRATCH) return send(res, 404, 'Not found')
    try {
      const body = await readFile(join(SCRATCH, m[1], m[2]))
      return send(res, 200, body, 'image/jpeg', { 'cache-control': 'no-store' })
    } catch {
      return send(res, 404, 'Not found')
    }
  }

  // A long poll, not an event stream: Desktop's browser pane lets a page fetch its own host, and
  // refuses an EventSource it can't trace back to the page
  if (req.method === 'GET' && path === '/api/poll') {
    if (!same(cookieOf(req))) return send(res, 403, 'Forbidden')
    const after = Number(url.searchParams.get('after')) || 0
    if (state !== null && rev !== after) return answer(res)
    let timer = null
    const done = () => {
      clearTimeout(timer)
      waiting.delete(wait)
    }
    const wait = () => {
      done()
      answer(res)
    }
    timer = setTimeout(() => {
      done()
      send(res, 204)
    }, POLL_MS)
    waiting.add(wait)
    // The response closes when the page goes away; the request's own close fires once it is read
    res.on('close', done)
    return
  }

  if (req.method === 'POST' && path === '/api/act') {
    if (!fromPage(req)) return send(res, 403, 'Forbidden')
    try {
      const act = JSON.parse(await readBody(req, ACT_MAX))
      if (!act || typeof act.type !== 'string') return send(res, 400, 'An act needs a type')
      say({ type: 'act', act })
      return send(res, 204)
    } catch {
      return send(res, 400, 'Bad act')
    }
  }

  if (req.method === 'POST' && path === '/api/ask') {
    if (!fromPage(req)) return send(res, 403, 'Forbidden')
    let q
    try {
      q = JSON.parse(await readBody(req, ACT_MAX))
    } catch {
      return send(res, 400, 'Bad question')
    }
    if (!q || typeof q.type !== 'string') return send(res, 400, 'A question needs a type')
    const id = `q${++askSeq}`
    const timer = setTimeout(() => {
      asked.delete(id)
      send(res, 504, 'The session did not answer')
    }, ASK_MS)
    asked.set(id, answer => {
      clearTimeout(timer)
      asked.delete(id)
      send(res, 200, JSON.stringify(answer), 'application/json; charset=utf-8')
    })
    res.on('close', () => {
      clearTimeout(timer)
      asked.delete(id)
    })
    say({ type: 'ask', id, ask: q })
    return
  }

  if (req.method === 'POST' && path === '/api/reply') {
    if (!fromMod(req)) return send(res, 403, 'Forbidden')
    try {
      const { id, ok, value, error } = JSON.parse(await readBody(req, STATE_MAX))
      const deliver = asked.get(id)
      if (!deliver) return send(res, 410, 'Nobody is waiting on that answer')
      deliver(ok ? { ok: true, value } : { ok: false, error: String(error || 'The session could not answer') })
      return send(res, 204)
    } catch {
      return send(res, 400, 'Bad reply')
    }
  }

  if (req.method === 'POST' && path === '/api/state') {
    if (!fromMod(req)) return send(res, 403, 'Forbidden')
    try {
      state = JSON.parse(await readBody(req, STATE_MAX))
      rev++
      broadcast()
      return send(res, 204)
    } catch {
      return send(res, 400, 'Bad state')
    }
  }

  return send(res, 404, 'Not found')
}

server.on('listening', () => {
  port = server.address().port
  say({ type: 'ready', port, token })
})
// The server being replaced can hold its port for a moment. If something else has it, any port will do, with
// a new token: the page still open on the old port has been sending the last one to whatever is there
let tries = door?.port ? DOOR_TRIES : 0
server.on('error', err => {
  if (err.code !== 'EADDRINUSE') throw err
  if (tries-- > 0) setTimeout(() => server.listen(door.port, '127.0.0.1'), DOOR_WAIT_MS)
  else {
    if (door) token = newToken()
    server.listen(0, '127.0.0.1')
  }
})
server.listen(door?.port || 0, '127.0.0.1')
