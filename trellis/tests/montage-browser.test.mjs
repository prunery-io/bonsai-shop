// The montage's work that only a browser can prove: what the page script finds, what a scrub leaves in
// the pixels, and a page too big for one write. Runs in the Chrome or Edge installed here, headless,
// and is skipped without one.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { SPOTS } from '../hooks/capture.mjs'
import { answerOf, answerPage, writePage } from '../hooks/headless.mjs'
import { findBrowser } from '../hooks/pdf.mjs'

const MB4 = 4 * 1024 * 1024
const $ = {
  env: { get: async name => process.env[name] || '' },
  fs: {
    exists: async p => existsSync(p),
    write: async (p, text) => {
      if (Buffer.byteLength(text) > MB4) throw new Error('over 4 MiB')
      writeFileSync(p, text)
    },
  },
}
const browser = await findBrowser($)
const skip = !browser && 'no Chrome or Edge here'
const dir = mkdtempSync(join(tmpdir(), 'trellis-browser-'))
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }))

async function run(html) {
  const path = join(dir, 'page.html')
  await writePage($, html, path)
  const out = execFileSync(browser, ['--headless', '--disable-gpu', '--no-first-run', '--window-size=1000,1400', '--virtual-time-budget=20000', '--dump-dom', `file://${path}`], { encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(atob(answerOf(out, 'T', 'no answer')))
}

// Runs the spot finder on a body, then says whether the middle of each marked piece is covered
const spotsOn = body => run(answerPage('', 'T', `
  document.body.insertAdjacentHTML('beforeend', ${JSON.stringify(body)})
  var host = document.getElementById('host')
  if (host) host.attachShadow({ mode: 'open' }).innerHTML = '<p>shadow: <i data-is="shadow">in@shadow.org</i></p>'
  setTimeout(function () {
    var spots = JSON.parse(${SPOTS}).spots
    var covered = {}
    var look = function (root, dx, dy) {
      root.querySelectorAll('[data-is]').forEach(function (el) {
        var r = el.getBoundingClientRect()
        var x = (r.left + r.width / 2 + dx) / innerWidth, y = (r.top + r.height / 2 + dy) / innerHeight
        covered[el.getAttribute('data-is')] = spots.some(function (s) { return s.x <= x && s.x + s.w >= x && s.y <= y && s.y + s.h >= y })
      })
    }
    look(document, 0, 0)
    if (host) look(host.shadowRoot, 0, 0)
    var frame = document.querySelector('iframe')
    if (frame) { var f = frame.getBoundingClientRect(); look(frame.contentDocument, f.left, f.top) }
    answer(btoa(JSON.stringify({ count: spots.length, covered: covered })))
  }, 500)`))

test('The page script finds people and keys in the page, in a frame and in a shadow root, and leaves the rest', { skip }, async () => {
  const { covered } = await spotsOn(`
    <p><i data-is="email">jane@x.org</i> <i data-is="phone">555-201-4477</i> <i data-is="uk">+44 20 7946 0958</i></p>
    <p><i data-is="key">sk-ant-api03-AbCd-EfGh1234567890</i> <i data-is="aws">AKIAIOSFODNN7EXAMPLE</i> <i data-is="plain">Roof tiles, 12 in stock</i></p>
    <label>Password <input data-is="password" name="password" value="hunter2"></label>
    <div id="host"></div><iframe srcdoc="<p>frame: <i data-is='frame'>in@frame.org</i></p>"></iframe>`)
  assert.deepEqual(covered, { email: true, phone: true, uk: true, key: true, aws: true, plain: false, password: true, shadow: true, frame: true })
})

test('A page with more spots than a montage keeps is covered to the last one', { skip }, async () => {
  const cell = i => `<span style="display:inline-block;width:38px;font:5px Arial">a${i}@x.org</span>`
  const { count, covered } = await spotsOn(`<div>${Array.from({ length: 700 }, (_, i) => cell(i)).join('')}</div><i data-is="last">last@x.org</i>`)
  assert.equal(count, 1)
  assert.equal(covered.last, true)
})

test('A scrub changes the pixels under its box and no others', { skip }, async () => {
  const scrub = readFileSync(new URL('../ui/assets/scrub.js', import.meta.url), 'utf8').replace(/^export /gm, '')
  const { inside, outside } = await run(answerPage(scrub, 'T', `
    var c = new OffscreenCanvas(400, 200), x = c.getContext('2d')
    x.fillStyle = '#fff'; x.fillRect(0, 0, 400, 200)
    x.fillStyle = '#000'; x.font = '20px Arial'; x.fillText('jane@x.org', 110, 110)
    var was = x.getImageData(0, 0, 400, 200).data
    mosaicSpots(x, [{ x: 0.25, y: 0.4, w: 0.5, h: 0.2 }], 0, 0, 400, 200)
    var now = x.getImageData(0, 0, 400, 200).data
    var inside = 0, outside = 0
    for (var i = 0; i < now.length; i += 4) {
      var px = (i / 4) % 400, py = Math.floor(i / 1600)
      if (now[i] === was[i] && now[i + 1] === was[i + 1] && now[i + 2] === was[i + 2]) continue
      if (px >= 100 && px < 300 && py >= 80 && py < 120) inside++
      else outside++
    }
    answer(btoa(JSON.stringify({ inside: inside / 8000, outside: outside })))`))
  // The blocks' tones are random, so a few of them can come out white on white
  assert.ok(inside > 0.7, `${inside} of the box changed`)
  assert.equal(outside, 0)
})

test('A page past the write cap goes in parts and loads whole', { skip }, async () => {
  const big = 'é<'.repeat(2.5 * 1024 * 1024)
  const got = await run(answerPage('', 'T', `var s = ${JSON.stringify(big).replace(/</g, '\\u003c')}; answer(btoa(JSON.stringify({ n: s.length, end: s.charCodeAt(s.length - 2) })))`))
  assert.deepEqual(got, { n: big.length, end: 233 })
  assert.ok(readdirSync(dir).some(name => name.endsWith('.js')))
})
