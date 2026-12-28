// The Pergola page in a real browser: where focus goes and which lane a key reaches when the board changes
// under somebody's hands. Runs in the Chrome or Edge already installed, headless, and skips without one.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const BROWSER = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', '/usr/bin/google-chrome',
].find(existsSync)
const at = path => fileURLToPath(new URL(path, import.meta.url))
// Past the delay every hover card waits
const HOVER_MS = 1700
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const dir = mkdtempSync(join(tmpdir(), 'trellis-page-'))
const children = []
const KEYS = { Enter: [13, '\r'], ' ': [32, ' '] }

// The first text a child prints that matches
function printed(child, stream, pattern) {
  children.push(child)
  return new Promise((resolve, reject) => {
    let text = ''
    child[stream].on('data', d => {
      text += d
      const found = text.match(pattern)
      if (found) resolve(found[0])
    })
    child.on('exit', () => reject(new Error(`stopped: ${text.slice(0, 200)}`)))
  })
}

let cmd, sample, door, socket
const acts = []

async function look(expression) {
  const { result, exceptionDetails } = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
  return result.value
}
async function until(expression) {
  for (let n = 0; n < 600; n++) {
    if (await look(expression)) return
    await sleep(30)
  }
  throw new Error(`never happened: ${expression}`)
}
async function type(text) {
  for (const key of Array.isArray(text) ? text : [...text]) {
    const [windowsVirtualKeyCode, typed] = KEYS[key] ?? [key.toUpperCase().charCodeAt(0), key]
    await cmd('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode, text: typed })
    await cmd('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode })
  }
  await sleep(80)
}

const copy = value => JSON.parse(JSON.stringify(value))
// Lanes alike in everything but their id, with nothing lined up, so their buttons are the same too
function lane(id, more = {}) {
  const made = copy(sample.pergola.lanes.find(l => l.id === 'blur'))
  Object.assign(made.line, { busy: true, notice: null, summary: { stage: 'Work', note: '', tone: 'info', action: 'done', pageAction: null } })
  Object.assign(made.line.line, { phase: 'work', steps: [], pieces: [], forking: false, current: null, waiting: null, key: 'work:::::' })
  made.line.line.work = { ...made.line.line.work, state: 'run', label: 'Do it' }
  return { ...made, id, title: `Lane ${id}`, said: null, status: 'idle', ...more }
}
// Claude's turn is over, so its card has Done on it
function idle(id) {
  const made = lane(id)
  made.line.busy = false
  return made
}
let shown = 0
async function send(lanes, more = {}) {
  const state = { ...copy(sample), ...more, pergola: { max: 4, noteMax: 600, lanes, open: [{ id: 'mark', title: `Shown ${++shown}`, folder: 'x' }].slice(0, lanes.length < 4 ? 1 : 0) } }
  await fetch(`http://127.0.0.1:${door.port}/api/state`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-trellis-token': door.token }, body: JSON.stringify(state) })
}
async function show(lanes, more) {
  await send(lanes, more)
  await until(`document.body.textContent.includes('Shown ${shown}')`)
}
async function open(lanes) {
  await send([])
  await cmd('Page.navigate', { url: `http://127.0.0.1:${door.port}/pergola?t=${door.token}` })
  await until(`document.readyState === 'complete' && document.body.textContent.includes('Shown ${shown}')`)
  await show(lanes)
  acts.length = 0
}
const on = (id, what) => `document.querySelector('[data-lane="${id}"] ${what}')`
const focused = () => look(`(e => (e.closest('[data-lane]')?.dataset.lane ?? '') + ' ' + (e.dataset.ui ?? e.dataset.act ?? e.tagName))(document.activeElement)`)

if (BROWSER) {
  before(async () => {
    const app = spawn(process.execPath, [at('../scripts/app.mjs')], { stdio: ['ignore', 'pipe', 'ignore'] })
    const url = new URL(await printed(app, 'stdout', /http:\/\/127\S+/))
    await sleep(300)
    const cookie = (await fetch(url, { redirect: 'manual' })).headers.get('set-cookie').split(';')[0]
    sample = (await (await fetch(`${url.origin}/api/poll?after=0`, { headers: { cookie } })).json()).state
    app.kill()

    const server = spawn(process.execPath, [at('../ui/server.mjs'), '--scratch', dir], { stdio: ['ignore', 'pipe', 'ignore'] })
    door = JSON.parse(await printed(server, 'stdout', /\{"type":"ready".*\}/))
    let rest = ''
    server.stdout.on('data', d => {
      const lines = (rest + d).split('\n')
      rest = lines.pop()
      for (const line of lines) if (line.startsWith('{"type":"act"')) acts.push(JSON.parse(line).act)
    })

    const browser = spawn(BROWSER, ['--headless=new', '--mute-audio', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${join(dir, 'browser')}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
    const { port } = new URL(await printed(browser, 'stderr', /ws:\/\/\S+/))
    const tab = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')
    socket = new WebSocket(tab.webSocketDebuggerUrl)
    await new Promise(resolve => (socket.onopen = resolve))
    const waits = new Map()
    socket.onmessage = ({ data }) => {
      const { id, result } = JSON.parse(data)
      waits.get(id)?.(result)
      waits.delete(id)
    }
    let n = 0
    cmd = (method, params = {}) => new Promise(resolve => {
      waits.set(++n, resolve)
      socket.send(JSON.stringify({ id: n, method, params }))
    })
    await cmd('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 1, mobile: false })
  })
}
after(async () => {
  socket?.close()
  for (const child of children) child.kill()
  await sleep(200)
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
})

const inBrowser = { skip: BROWSER ? false : 'needs Chrome or Edge' }

test('A session that closes while a note is typed starts nothing with the rest of it', inBrowser, async () => {
  await open([lane('a'), lane('b')])
  await look(`${on('a', '[data-ui="tend"]')}.click()`)
  await type('try')
  await show([lane('a', { away: true }), lane('b')])
  await type('the other one')
  await type(['Enter'])
  assert.deepEqual(acts, [])
})

test('A note typed for a lane that went away never reaches the one in its place', inBrowser, async () => {
  await open([lane('a'), lane('b')])
  await look(`${on('a', '[data-ui="tend"]')}.click()`)
  await type('for a')
  await show([lane('b')])
  await type(' only')
  await type(['Enter'])
  assert.deepEqual(acts, [])
  assert.equal(await focused(), 'b H2')
})

test('A second Enter after taking a lane off presses nothing on the next one', inBrowser, async () => {
  const left = lane('b', { handoff: '/h.md' })
  await open([lane('a'), left])
  await look(`${on('a', '[data-act="laneDrop"]')}.focus()`)
  await type(['Enter'])
  await show([left])
  await type(['Enter'])
  assert.deepEqual(acts.map(a => [a.type, a.lane]), [['laneDrop', 'a']])
})

test('A press focused on a lane that went away is not found again on another', inBrowser, async () => {
  await open([idle('a'), idle('b')])
  await look(`${on('a', '[data-act="act"]')}.focus()`)
  await show([idle('b')])
  await type(['Enter'])
  assert.deepEqual(acts, [])
})

test('The same press on two lanes, one after the other, reaches both', inBrowser, async () => {
  await open([idle('a'), idle('b')])
  await look(`${on('a', '[data-act="act"]')}.click(); ${on('b', '[data-ui="tend"]')}.click(); ${on('b', '[data-act="act"]')}.click()`)
  await sleep(100)
  assert.deepEqual(acts.map(a => a.lane), ['a', 'b'])
})

test('A note that did not send is back in its box, on its own lane', inBrowser, async () => {
  await open([lane('a'), lane('b')])
  await show([lane('a'), lane('b')], { notice: { id: 9001, text: 'Lane a is already handing off', tone: 'critical', restore: { key: 'tend-a', text: 'Use the other key', lane: 'a', kind: 'bonk' } } })
  assert.equal(await look(`${on('a', 'textarea')}.value`), 'Use the other key')
  assert.equal(await look(`${on('a', '.tend-kind[aria-pressed="true"]')}.textContent`), 'Bonk')
  assert.equal(await look(`${on('b', 'textarea')}`), null)
})

test('What somebody is reading keeps its focus and its card while other lanes change', inBrowser, async () => {
  const long = 'Move every import over to the new reader '.repeat(6).trim()
  const told = id => { const l = lane(id, { win: long }); l.line.updates = [{ status: 'Going well', points: ['One thing'], at: Date.now(), piece: '' }]; return l }
  await open([told('a'), told('b')])
  await look(on('b', '[data-ui="earlier"]') + '.click()')
  await look(on('b', '.earlier') + '.focus()')
  await show([lane('a', { win: 'Short' }), told('b')])
  assert.equal(await look(`document.activeElement === ${on('b', '.earlier')}`), true)
  // A card opened from the keyboard stays open through the same
  await cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await look(on('b', '.fact-win .fact-words') + '.focus()')
  // A busy machine can be late with it
  for (let n = 0; n < 4 && (await look(`document.getElementById('explain-card').hidden`)); n++) await sleep(HOVER_MS)
  assert.equal(await look(`document.getElementById('explain-card').hidden`), false)
  await show([told('a'), told('b')])
  assert.equal(await look(`document.getElementById('explain-card').hidden`), false)
  assert.equal(await look(`document.activeElement === ${on('b', '.fact-win .fact-words')}`), true)
})

test('A page left open through an update starts over by itself, once nothing is being typed', inBrowser, async () => {
  await open([lane('a')])
  await look(`(real => { window.isOld = true; window.fetch = (...a) => real(...a).then(async r => (String(a[0]).includes('/api/poll') && r.status === 200 ? new Response(JSON.stringify({ ...(await r.json()), build: 'newer' })) : r)) })(window.fetch)`)
  // The poll already out answers the old way, and the next one brings the news
  await send([lane('a')])
  await sleep(300)
  await send([lane('a'), lane('b')])
  await sleep(1500)
  assert.equal(await look('window.isOld ?? false'), false)
  assert.equal(await look(`!!document.querySelector('[data-lane="b"]')`), true)
})

test('Tabs and the ways to tend a lane keep to one row in a narrow panel', inBrowser, async () => {
  for (const width of [300, 390, 540]) {
    await cmd('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await open([lane('a')])
    await look(on('a', '[data-ui="tend"]') + '.click()')
    const tabs = await look(`[...document.querySelectorAll('.tab:not([hidden])')].map(t => { const r = t.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width), t.scrollWidth > t.clientWidth + 1] })`)
    assert.equal(new Set(tabs.map(t => t[0])).size, 1, `${width}: one row`)
    assert.ok(Math.max(...tabs.map(t => t[1])) - Math.min(...tabs.map(t => t[1])) <= 1, `${width}: equal`)
    assert.equal(await look('document.documentElement.scrollWidth <= innerWidth'), true)
    assert.equal(await look(`document.querySelectorAll('.tend-kind').length + ' ' + document.querySelector('.tend-pick').options.length`), '0 7')
  }
  await look(`(s => { s.value = 'bonk'; s.dispatchEvent(new Event('change', { bubbles: true })) })(document.querySelector('.tend-pick'))`)
  assert.match(await look(`document.querySelector('.tend-label').innerText`), /What it did, and the next move/)
  await cmd('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 1, mobile: false })
})

test('Double-clicking a lane\'s name renames it, Escape leaves it, and nothing moves', inBrowser, async () => {
  await open([lane('a'), lane('b')])
  const tall = () => look(`document.querySelector('[data-lane="b"]').offsetHeight`)
  const before = await tall()
  await look(on('b', 'h2') + `.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`)
  assert.equal(await look(`document.activeElement.className + ' ' + document.activeElement.value`), 'lane-rename Lane b')
  assert.ok(Math.abs((await tall()) - before) <= 1)
  await cmd('Input.insertText', { text: 'Photo album' })
  // Another lane's news doesn't take the box or what's in it
  await show([lane('a', { win: 'Something' }), lane('b')])
  assert.equal(await look(`document.activeElement.value`), 'Photo album')
  acts.length = 0
  await type(['Enter'])
  await sleep(300)
  assert.deepEqual(acts.filter(a => a.type === 'laneName'), [{ type: 'laneName', lane: 'b', name: 'Photo album' }])
  assert.equal(await look(on('b', 'h2') + '.textContent'), 'Photo album')
  await look(on('a', 'h2') + '.focus()')
  await cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F2', windowsVirtualKeyCode: 113 })
  assert.equal(await look(`document.activeElement.className`), 'lane-rename')
  await cmd('Input.insertText', { text: 'Never mind' })
  await cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', windowsVirtualKeyCode: 27 })
  await sleep(200)
  assert.equal(acts.filter(a => a.type === 'laneName').length, 1)
  assert.equal(await look(on('a', 'h2') + '.textContent'), 'Lane a')
})

test('Picking a kind of update shows only that, moves nothing, and is remembered', inBrowser, async () => {
  const made = lane('a')
  made.line.updates = ['snag', 'good', '', '', ''].map((mood, i) => ({ mood, status: `Update ${i}`, points: [], at: Date.now() - i, piece: '' }))
  await open([made])
  await look(on('a', '[data-ui="earlier"]') + '.click()')
  const rows = () => look(`[...document.querySelectorAll('.earlier > li')].map(l => l.dataset.mood).join()`)
  const tall = () => look(`document.querySelector('[data-lane="a"]').offsetHeight`)
  assert.equal(await rows(), 'snag,good')
  const before = await tall()
  await look(`document.querySelector('.sift-by[data-mood="good"]').click()`)
  assert.deepEqual([await rows(), await tall()], ['snag', before])
  await look(`document.querySelector('.sift-by[data-mood=""]').click()`)
  assert.deepEqual([await rows(), await tall()], ['snag,,,', before])
  assert.equal(await look(`localStorage.getItem('trellis-updates')`), 'checkpoint snag step')
  await look(`localStorage.removeItem('trellis-updates')`)
})

test('A card stays the same size whatever its lane is doing, wide or slim', inBrowser, async () => {
  const says = (made, status) => { made.line.updates = status ? [{ status, points: ['One thing'], at: Date.now(), piece: '' }] : []; return made }
  const long = 'Half way through the long part, and it keeps on going for a while yet, over any two lines there are '.repeat(3)
  const states = {
    quiet: says(lane('a'), ''), short: says(lane('a'), 'Going well'), long: says(lane('a'), long), done: says(idle('a'), 'All done'),
    asks: says(lane('a', { said: { needs: true, note: long, at: Date.now() } }), 'Going well'),
  }
  for (const width of [900, 390]) {
    await cmd('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await open([lane('a')])
    const sizes = {}
    for (const [name, state] of Object.entries(states)) {
      await show([state])
      sizes[name] = await look(`document.querySelector('[data-lane="a"]').offsetHeight`)
    }
    assert.equal(new Set(Object.values(sizes)).size, 1, `${width}: ${JSON.stringify(sizes)}`)
  }
  await cmd('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 1, mobile: false })
})

test('A title cut short shows whole on hover, one that fits shows nothing, and no card runs off a short panel', inBrowser, async () => {
  const long = 'Move every import over to the new reader '.repeat(3).trim()
  await cmd('Emulation.setDeviceMetricsOverride', { width: 900, height: 420, deviceScaleFactor: 1, mobile: false })
  await open([lane('a', { title: long }), lane('b')])
  const over = async what => {
    // Scrolling closes a card, so it's over before the pointer gets there
    await look(`${what}.scrollIntoView({ block: 'center' })`)
    await sleep(150)
    const spot = await look(`(e => { const r = e.getBoundingClientRect(); return { x: r.x + 20, y: r.y + r.height / 2 } })(${what})`)
    await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
    await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', ...spot })
    // A busy machine can be late, so a card gets a second wait before it counts as never coming
    for (let n = 0; n < 2; n++) {
      await sleep(HOVER_MS)
      const words = await look(`(c => c.hidden ? null : c.textContent)(document.getElementById('explain-card'))`)
      if (words) return words
    }
    return null
  }
  assert.match(await over(on('a', 'h2')), new RegExp(long))
  // The pointer can cross to the card, over whatever is between, and read it for as long as it likes
  await over(on('a', 'h2'))
  const card = await look(`(r => ({ x: r.x + 30, y: r.y + r.height / 2, top: r.y }))(document.getElementById('explain-card').getBoundingClientRect())`)
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: card.x, y: card.top - 3 })
  await sleep(200)
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: card.x, y: card.y })
  await sleep(1200)
  assert.equal(await look(`document.getElementById('explain-card').hidden`), false)
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
  await sleep(900)
  assert.equal(await look(`document.getElementById('explain-card').hidden`), true)
  assert.equal(await over(on('b', 'h2')), null)
  const wordy = lane('a')
  wordy.line.doing.main = { act: 'All of what it wrote. '.repeat(32), at: Date.now() }
  await show([wordy, lane('b')])
  await over(on('a', '.fact-job .fact-words'))
  assert.equal(await look(`(r => r.top >= 0 && r.bottom <= innerHeight)(document.getElementById('explain-card').getBoundingClientRect())`), true)
  await cmd('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 1, mobile: false })
})
