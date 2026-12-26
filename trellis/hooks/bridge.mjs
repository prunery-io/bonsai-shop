// The bridge to the app: starts ui/server.mjs as a child, reads the presses and questions it
// relays on its stdout, posts it the state and the answers over 127.0.0.1, and opens its pages as
// tabs in the Desktop browser pane.
//
// Built on $.process.spawn and $.http.fetch, which every Claude Code that runs mods has (Desktop's
// bundled one included). One server per loaded module: a reload or an unload ends the spawn loop,
// which ends the child, and the server also exits on its own once its parent process is gone.

import { scratchRoot } from './scratch.mjs'
import { onAct, onAsk } from './app.mjs'
import { inDesktop, readDoor, saveDoor } from './state.mjs'

const PANE_SERVERS = ['Claude Browser', 'Claude Preview']
// Opening a tab doesn't put the browser pane on screen; Desktop's view server does
const VIEW_SERVER = 'ccd_view'
const BOOT_MS = 8000
const PANE_TRIES = 8
const PANE_WAIT_MS = 1000

let bridge = null
let booting = null
let lastSent = ''
let queued = null
let posting = null
let paneServer = null
// One tab for every page: the app moves between pages itself, and a bar button sends it to the
// page the button names
let tab = null
let nav = null
let navSeq = 0

// The page a button last asked for; the open tab goes there when the state lands
export function navOf() {
  return nav
}


export function running() {
  return bridge
}

// Starts the server once; every caller after the first waits on the same start
export async function startBridge($) {
  if (bridge) return bridge
  if (!booting) booting = boot($).finally(() => (booting = null))
  return booting
}

// The server makes its own token and says it on the ready line, which only this process reads: a
// token on the command line would show to anyone who can list processes, Claude included
async function boot($) {
  let ready
  const port = new Promise((resolve, reject) => (ready = { resolve, reject }))
  const feed = $.process.spawn({ argv: ['node', `${$.plugin.root}/ui/server.mjs`, '--scratch', await scratchRoot($), '--door'], input: JSON.stringify(await readDoor($)) })
  const self = { key: null }
  void listen($, feed, self, ready)
  const timeout = $.clock.sleep(BOOT_MS).then(() => {
    throw new Error('the app server did not start')
  })
  timeout.catch(() => undefined)
  try {
    const at = await Promise.race([port, timeout])
    bridge = { port: at.port, key: at.token }
    self.key = at.token
    await saveDoor($, { port: at.port, token: at.token })
  } catch (err) {
    // A server that missed its start is ended, so a retry never leaves two running
    await feed.return?.()
    throw err
  }
  // The same port and token as before a reload when they could be had, so an open page picks up again
  tab = null
  lastSent = ''
  return bridge
}

// The child's whole life: the ready line once, then every press. Leaving the loop ends the child
async function listen($, feed, self, ready) {
  let pending = ''
  let errors = ''
  try {
    for await (const piece of feed) {
      if (piece.stream === 'stderr') {
        errors = `${errors}${piece.text || ''}`.slice(-2000)
        continue
      }
      pending += piece.text || ''
      let cut
      while ((cut = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, cut).trim()
        pending = pending.slice(cut + 1)
        if (!line) continue
        let message
        try {
          message = JSON.parse(line)
        } catch {
          continue
        }
        if (message.type === 'ready' && typeof message.token === 'string' && message.token.length >= 16) ready.resolve({ port: message.port, token: message.token })
        else if (message.type === 'act' && message.act) await onAct($, message.act)
        else if (message.type === 'ask' && message.id && message.ask) await onAsk($, message.id, message.ask)
      }
    }
  } catch (err) {
    errors = errors || err.message
  }
  if (self.key && bridge?.key === self.key) bridge = null
  ready.reject(new Error(errors.trim() || 'the app server stopped'))
}

// Posts the state when it changed since the last post. One post at a time, newest wins: an older
// state can never land after a newer one
export async function push($, state) {
  if (!bridge) return
  const text = JSON.stringify(state)
  if (text === lastSent || text === queued) return
  queued = text
  if (!posting) posting = drain($).finally(() => (posting = null))
  await posting
}

async function drain($) {
  while (queued !== null && bridge) {
    const text = queued
    queued = null
    if (text === lastSent) continue
    const { port, key } = bridge
    try {
      const res = await $.http.fetch(`http://127.0.0.1:${port}/api/state`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-trellis-token': key },
        body: text,
        timeoutMs: 5000,
      })
      lastSent = res.ok ? text : ''
    } catch {
      lastSent = ''
    }
  }
}

// Answers one page's question: the server holds that page's request open until this lands
export async function reply($, id, payload) {
  if (!bridge) return
  const { port, key } = bridge
  try {
    await $.http.fetch(`http://127.0.0.1:${port}/api/reply`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-trellis-token': key },
      body: JSON.stringify({ id, ...payload }),
      timeoutMs: 5000,
    })
  } catch {
    // The page's own request times out and says so
  }
}

const tabIdOf = result => {
  const text = (result?.content || []).map(c => c.text || '').join(' ')
  return text.match(/tab\s*id["'\s:=]*([A-Za-z0-9_-]+)/i)?.[1] || null
}

async function showPane($) {
  try {
    await $.mcp.call(VIEW_SERVER, 'show_pane', { pane: 'preview' })
  } catch {
    // An older Desktop: the tab is open, the person brings the pane up
  }
}

// Fronts the app's tab and sends it to the route, else opens a new one in the browser pane; off
// Desktop, or where the pane refuses, the system browser opens it instead
// Opens the page in the session's own browser pane, under whichever name it has here. False without one
async function openPane($, url) {
  for (const server of paneServer ? [paneServer] : PANE_SERVERS) {
    try {
      const opened = await $.mcp.call(server, 'preview_start', { url })
      if (opened.isError) continue
      paneServer = server
      tab = tabIdOf(opened)
      return true
    } catch {
      // Not this session's pane, or not there yet
    }
  }
  return false
}

// Presses while a page is still opening only change which page it lands on
let opening = null
export async function openPage($, route) {
  nav = { id: ++navSeq, route }
  opening ??= openOnce($, route)
  try {
    await opening
  } finally {
    opening = null
  }
}

async function openOnce($, route) {
  const { port, key } = await startBridge($)
  const url = `http://127.0.0.1:${port}/${route}?t=${key}`
  if (tab && paneServer) {
    try {
      const fronted = await $.mcp.call(paneServer, 'tabs_select', { tabId: tab })
      if (!fronted.isError) return showPane($)
    } catch {
      // The tab was closed; open a fresh one below
    }
    tab = null
  }
  // A session Desktop has only just started doesn't have its pane yet, so it's asked again for a moment
  const tries = (await inDesktop($)) ? PANE_TRIES : 1
  for (let n = 1; n <= tries; n++) {
    if (await openPane($, url)) return showPane($)
    if (n < tries) await $.clock.sleep(PANE_WAIT_MS)
  }
  const windows = (await $.env.get('OS')) === 'Windows_NT'
  await $.process.run(windows ? ['rundll32', 'url.dll,FileProtocolHandler', url] : ['open', url])
}
