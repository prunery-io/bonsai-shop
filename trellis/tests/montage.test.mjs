// The montage's pure parts under `node --test`: what the scratch sweep removes, the PDF report,
// the GIF and the video.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { BUDGET_BYTES, EXPIRE_MS, STALE_MS, sweepPlan, validFolder } from '../hooks/scratch.mjs'
import { reportHtml, fileUrl } from '../hooks/pdf.mjs'
import { scrubUrl } from '../hooks/capture.mjs'

const now = 10 * EXPIRE_MS
const folder = (name, ageMs, extra = {}) => ({ name, bytes: 1000, at: now - ageMs, live: ageMs < STALE_MS, pdf: false, ...extra })

test('The sweep never touches a live capture, and drops what is stale and expired or already in a PDF', () => {
  const plan = sweepPlan([
    folder('M-1-live', 1000),
    folder('M-2-old', EXPIRE_MS + 1),
    folder('M-3-done', STALE_MS + 1, { pdf: true }),
    folder('M-4-recent', STALE_MS + 1),
    folder('M-5-livepdf', 1000, { pdf: true }),
  ], now)
  assert.deepEqual(plan.sort(), ['M-2-old', 'M-3-done'])
})

test('Over budget, the oldest stale captures go first and live ones never count against it', () => {
  const big = BUDGET_BYTES / 2
  const plan = sweepPlan([
    folder('M-1-a', STALE_MS + 3000, { bytes: big }),
    folder('M-2-b', STALE_MS + 2000, { bytes: big }),
    folder('M-3-c', STALE_MS + 1000, { bytes: big }),
    folder('M-4-live', 10, { bytes: big * 4 }),
  ], now)
  assert.deepEqual(plan, ['M-1-a'])
})

test('Only folders by the name scratch makes are ever swept', () => {
  assert.ok(validFolder('M-12-abc123'))
  assert.ok(!validFolder('../M-1-a'))
  assert.ok(!validFolder('M-1-a/../../x'))
  assert.ok(!validFolder('notes'))
})

test('The PDF report escapes what it prints, carries flags and checks, and is text a bot can read', () => {
  const html = reportHtml({
    title: 'Login <script>', repo: 'portal', branch: 'fix/x', updatedAt: '2026-01-01T00:00:00Z',
    frames: [
      { id: 'f1', kind: 'shot', ref: '', caption: 'Lands <b>here</b>', ok: true, detail: '', check: { ok: false, note: 'spinner' }, flag: { on: true, note: 'tab "wrong"' } },
      { id: 'f2', kind: 'commit', ref: 'abc', caption: 'Keeps it', ok: false, detail: 'abc Keeps it', flag: { on: false, note: '' } },
    ],
  }, { f1: 'AAAA' })
  assert.doesNotMatch(html, /<script>|<b>here/)
  assert.match(html, /Step 1 of 2/)
  assert.match(html, /Image check: doesn't match\. spinner/)
  assert.match(html, /Flagged: tab &quot;wrong&quot;/)
  assert.match(html, /src="data:image\/jpeg;base64,AAAA" alt="Lands &lt;b&gt;here&lt;\/b&gt;"/)
  assert.match(html, /2 steps · 1 failed · 1 flagged/)
  assert.doesNotMatch(html, /<script(?!>)/)
})

test("A scrubbed PDF leaves out the image check's note and the address past its path", () => {
  const frame = { id: 'f1', kind: 'shot', ref: '', caption: 'Lands', ok: true, detail: '', url: 'https://x.test/deals?owner=Pat Lee#Pat', check: { ok: true, note: 'Pat Lee on screen' }, flag: { on: false, note: '' } }
  const page = scrubbed => reportHtml({ title: 'T', repo: 'r', branch: 'b', updatedAt: '2026-01-01T00:00:00Z', scrubbed, frames: [frame] }, {})
  assert.match(page(false), /Pat Lee on screen/)
  assert.doesNotMatch(page(true), /Pat/)
  assert.match(page(true), /<p class="url">https:\/\/x\.test\/deals</)
  assert.match(page(true), /Image check: matches</)
})

test('A file URL works for a Mac path and a Windows path with spaces', () => {
  assert.equal(fileUrl('/Users/x/a.html'), 'file:///Users/x/a.html')
  assert.equal(fileUrl('C:\\Users\\Pat Lee\\a.html'), 'file:///C:/Users/Pat%20Lee/a.html')
})

test('A captured address keeps its path and plain parameters, and blanks anything that could let someone in', () => {
  assert.equal(scrubUrl('https://portal.test/deals/4821?tab=notes'), 'https://portal.test/deals/4821?tab=notes')
  assert.equal(scrubUrl('https://pat:pw@x.test/cb?code=abc&state=xyz&tab=1'), 'https://x.test/cb?code=…&state=…&tab=1')
  assert.equal(scrubUrl('https://x.test/#access_token=abc&scope=read'), 'https://x.test/#access_token=…&scope=read')
  assert.equal(scrubUrl('https://x.test/app#/deals/1'), 'https://x.test/app#/deals/1')
  assert.equal(scrubUrl('https://x.test/q?apiKey=1&keyword=deal&country_code=US&X-Amz-Signature=z'), 'https://x.test/q?apiKey=…&keyword=deal&country_code=US&X-Amz-Signature=…')
  assert.equal(scrubUrl('https://portal.test/login?return=%2Fdeals%2F4821%3Ftab%3Dnotes'), 'https://portal.test/login?return=/deals/4821?tab=notes')
  assert.equal(scrubUrl('javascript:alert(1)'), '')
  assert.equal(scrubUrl('not a url'), '')
})

test('The MP4 holds its index ahead of the samples, and the index points at them', async () => {
  const { muxMp4 } = await import('../ui/mp4.mjs')
  const samples = [
    { data: Buffer.from([0, 0, 0, 2, 0x65, 1]), key: true, ms: 300 },
    { data: Buffer.from([0, 0, 0, 2, 0x41, 2]), key: false, ms: 300 },
    { data: Buffer.from([0, 0, 0, 2, 0x41, 3]), key: false, ms: 1800 },
  ]
  const file = muxMp4({ width: 640, height: 400, avcC: Buffer.from([1, 0x42, 0xe0, 0x28, 0xff]), samples })
  const top = []
  for (let at = 0; at < file.length; at += file.readUInt32BE(at)) top.push(file.toString('latin1', at + 4, at + 8))
  assert.deepEqual(top, ['ftyp', 'moov', 'mdat'])
  const stco = file.indexOf('stco')
  const offset = file.readUInt32BE(stco + 12)
  assert.deepEqual([...file.subarray(offset, offset + 6)], [0, 0, 0, 2, 0x65, 1])
  // Two runs of durations, and the one key frame
  const stts = file.indexOf('stts')
  assert.equal(file.readUInt32BE(stts + 8), 2)
  const mvhd = file.indexOf('mvhd')
  assert.equal(file.readUInt32BE(mvhd + 20), 2400)
  assert.throws(() => muxMp4({ width: 2, height: 2, avcC: Buffer.from([1]), samples: [] }), /No frames/)
})

test('A recorded frame carries the caption of the step it leads to, idle cut short and each step held', async () => {
  const { timeline } = await import('../hooks/record.mjs')
  const frames = [0, 200, 400, 9000, 9200].map((at, i) => ({ name: `r000${i + 1}.jpg`, at }))
  const marks = [{ at: 300, frame: 'f1' }, { at: 9100, frame: 'f3' }]
  const steps = [{ id: 'f1', caption: 'The page loads', image: '01.jpg' }, { id: 'f2', caption: 'tests pass' }, { id: 'f3', caption: 'The error shows', image: '02.jpg' }]
  const t = timeline(frames, marks, steps)
  assert.deepEqual(t.map(f => [f.caption, f.step, f.steps]), [
    ['The page loads', 1, 2], ['The page loads', 1, 2], ['The error shows', 2, 2], ['The error shows', 2, 2], ['The error shows', 2, 2],
  ])
  // The frame before a capture holds, the long wait is cut, the last frame lingers
  assert.equal(t[1].ms, 1800)
  assert.equal(t[2].ms, 1200)
  assert.equal(t[4].ms, 2500)
})

test('A GIF comes out of the dumped page, and a failure says why', async () => {
  const { gifFromDump } = await import('../hooks/gif.mjs')
  assert.equal(gifFromDump('<pre id="out">GIF:R0lGOD+/=:END</pre>'), 'R0lGOD+/=')
  assert.throws(() => gifFromDump('<pre id="out">ERR:A screenshot did not load:END</pre>'), /A screenshot did not load/)
  assert.throws(() => gifFromDump('<html></html>'), /did not build/)
})

test('The QA checklist rides at the end of the PDF as text', () => {
  const m = { title: 'Deep links', frames: [{ caption: 'Lands on the deal', ok: true }] }
  const html = reportHtml({ ...m, repo: 'r', branch: 'b', updatedAt: '2026-01-01T00:00:00Z', qa: '- [ ] <b>bold</b> stays text' }, {})
  assert.match(html, /<section class="step qa"><h2>QA checklist<\/h2><pre>- \[ \] &lt;b&gt;bold&lt;\/b&gt; stays text<\/pre><\/section>/)
})

test('Data written into a headless page can never close its script', async () => {
  const { inlineJson } = await import('../hooks/headless.mjs')
  assert.equal(inlineJson([{ x: '</script><script>alert(1)</script>' }]), '[{"x":"\\u003c/script>\\u003cscript>alert(1)\\u003c/script>"}]')
})
