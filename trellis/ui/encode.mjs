// `node ui/encode.mjs <job.json>`: a montage's recording made into an MP4 and a GIF, with the
// step captions drawn on. Runs the Chrome or Edge already on the machine headless and talks to it
// over a pipe: the browser decodes the screenshots and encodes H.264 with its own encoder, and
// this file writes the MP4 around it and the files to disk. Nothing to install.
//
// job: { browser, title, frames: [{ path, caption, step, steps, ms, spots }], sets, mp4, gif }, where spots
// names a set in `sets`: boxes in fractions of the frame, turned to mosaic before the caption goes on
// Prints one JSON line: { ok: true, mp4, gif, seconds } or { ok: false, error }

import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { muxMp4 } from './mp4.mjs'

const WIDTH_MAX = 1280
const GIF_WIDTH = 560
// Under the ten minutes the mod waits, so a stuck encode still cleans up and answers
const TIMEOUT_MS = 8 * 60 * 1000

const say = out => process.stdout.write(`${JSON.stringify(out)}\n`)

// The page the browser runs: draws each frame with its caption, encodes the video, builds the GIF
function pageHtml() {
  const asset = name => readFileSync(new URL(`./assets/${name}`, import.meta.url), 'utf8').replace(/^export /gm, '')
  return `<!doctype html><html><head><meta charset="utf-8"></head><body><script>${asset('gif.js')}
${asset('scrub.js')}
var CODECS = ['avc1.42E028', 'avc1.42E01F', 'avc1.4D0028']
var V = null

function even(n) { return Math.max(2, Math.floor(n / 2) * 2) }

function bar(x, w, h, caption, count) {
  var bh = Math.round(Math.max(36, h * 0.075))
  x.fillStyle = 'rgba(12, 14, 18, 0.82)'
  x.fillRect(0, h - bh, w, bh)
  x.font = '600 ' + Math.round(bh * 0.42) + 'px -apple-system, "Segoe UI", Roboto, Arial, sans-serif'
  x.textBaseline = 'middle'
  var right = 0
  if (count) {
    x.fillStyle = 'rgba(255, 255, 255, 0.6)'
    right = x.measureText(count).width + 16
    x.fillText(count, w - right, h - bh / 2)
  }
  x.fillStyle = '#fff'
  var text = caption
  var room = w - 32 - right
  while (text.length > 4 && x.measureText(text).width > room) text = text.slice(0, -2)
  if (text !== caption) text = text.slice(0, -1) + '\\u2026'
  x.fillText(text, 16, h - bh / 2)
}

async function start(bmp) {
  var w = even(Math.min(${WIDTH_MAX}, bmp.width))
  var h = even(bmp.height * w / bmp.width)
  var config = null
  for (var i = 0; i < CODECS.length && !config; i++) {
    var c = { codec: CODECS[i], width: w, height: h, bitrate: 2500000, framerate: 10, avc: { format: 'avc' } }
    if ((await VideoEncoder.isConfigSupported(c)).supported) config = c
  }
  if (!config) throw new Error('This browser has no H.264 encoder')
  V = { w: w, h: h, t: 0, n: 0, samples: [], avcC: null, error: null, gif: [] }
  V.enc = new VideoEncoder({
    output: function (chunk, meta) {
      var b = new Uint8Array(chunk.byteLength)
      chunk.copyTo(b)
      V.samples.push({ data: b, key: chunk.type === 'key' })
      if (meta && meta.decoderConfig && meta.decoderConfig.description) V.avcC = new Uint8Array(meta.decoderConfig.description)
    },
    error: function (e) { V.error = e.message },
  })
  V.enc.configure(config)
  V.canvas = new OffscreenCanvas(w, h)
  V.x = V.canvas.getContext('2d')
  V.gw = even(Math.min(${GIF_WIDTH}, w))
  V.gh = even(h * V.gw / w)
  V.small = new OffscreenCanvas(V.gw, V.gh)
  V.sx = V.small.getContext('2d', { willReadFrequently: true })
  V.gif.push(gifHeader(V.gw, V.gh))
}

window.addFrame = async function (b64, caption, count, ms, spots) {
  var blob = await (await fetch('data:image/jpeg;base64,' + b64)).blob()
  var bmp = await createImageBitmap(blob)
  if (!V) await start(bmp)
  if (V.error) throw new Error(V.error)
  var x = V.x
  x.fillStyle = '#fff'
  x.fillRect(0, 0, V.w, V.h)
  var s = Math.min(V.w / bmp.width, V.h / bmp.height)
  var w = bmp.width * s, h = bmp.height * s, ox = (V.w - w) / 2, oy = (V.h - h) / 2
  x.drawImage(bmp, ox, oy, w, h)
  bmp.close()
  mosaicSpots(x, spots, ox, oy, w, h)
  if (caption) bar(x, V.w, V.h, caption, count)
  var frame = new VideoFrame(V.canvas, { timestamp: V.t * 1000, duration: ms * 1000 })
  V.enc.encode(frame, { keyFrame: V.n % 50 === 0 })
  frame.close()
  V.t += ms
  V.n++
  V.sx.drawImage(V.canvas, 0, 0, V.gw, V.gh)
  V.gif.push(gifFrame(V.gw, V.gh, V.sx.getImageData(0, 0, V.gw, V.gh).data, Math.max(2, Math.round(ms / 10))))
  return V.n
}

function b64(bytes) {
  var bin = ''
  for (var i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768))
  return btoa(bin)
}

window.finish = async function () {
  await V.enc.flush()
  if (V.error) throw new Error(V.error)
  V.gif.push(GIF_END)
  var total = V.gif.reduce(function (n, p) { return n + p.length }, 0)
  var gif = new Uint8Array(total)
  var at = 0
  V.gif.forEach(function (p) { gif.set(p, at); at += p.length })
  return {
    width: V.w,
    height: V.h,
    avcC: V.avcC ? b64(V.avcC) : null,
    samples: V.samples.map(function (s) { return { data: b64(s.data), key: s.key } }),
    gif: b64(gif),
  }
}
</script></body></html>`
}

// The DevTools protocol over the pipe Chrome opens on fds 3 and 4: one JSON message per NUL
function devtools(child) {
  let seq = 0
  let buffer = ''
  const waiting = new Map()
  child.stdio[4].on('data', chunk => {
    buffer += chunk.toString('utf8')
    let cut
    while ((cut = buffer.indexOf('\0')) >= 0) {
      const message = JSON.parse(buffer.slice(0, cut))
      buffer = buffer.slice(cut + 1)
      const wait = message.id && waiting.get(message.id)
      if (!wait) continue
      waiting.delete(message.id)
      if (message.error) wait.reject(new Error(message.error.message))
      else wait.resolve(message.result)
    }
  })
  // A browser that dies or never starts fails every call still waiting, instead of leaving it hanging
  let dead = null
  const fail = why => {
    dead = dead || new Error(why)
    for (const wait of waiting.values()) wait.reject(dead)
    waiting.clear()
  }
  child.on('error', err => fail(`The browser didn't start: ${err.message}`))
  child.on('exit', () => fail('The browser closed before the video was done'))
  child.stdio[3].on('error', () => fail('The browser closed before the video was done'))
  child.stdio[4].on('error', () => fail('The browser closed before the video was done'))
  return (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      if (dead) return reject(dead)
      const id = ++seq
      waiting.set(id, { resolve, reject })
      child.stdio[3].write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`)
    })
}

async function run(job) {
  const work = mkdtempSync(join(tmpdir(), 'trellis-encode-'))
  const child = spawn(job.browser, ['--headless', '--remote-debugging-pipe', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${join(work, 'profile')}`, 'about:blank'], {
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
  })
  const quit = setTimeout(() => child.kill(), TIMEOUT_MS)
  try {
    const call = devtools(child)
    const page = join(work, 'encode.html')
    writeFileSync(page, pageHtml())
    const { targetId } = await call('Target.createTarget', { url: pathToFileURL(page).href })
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
    const evaluate = async expression => {
      const out = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId)
      if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description?.split('\n')[0] || out.exceptionDetails.text)
      return out.result.value
    }
    for (let tries = 0; (await evaluate('typeof window.finish')) !== 'function'; tries++) {
      if (tries > 100) throw new Error('The encoding page did not load')
      await new Promise(r => setTimeout(r, 50))
    }
    for (const f of job.frames) {
      const image = readFileSync(f.path).toString('base64')
      const count = f.steps ? `${f.step} / ${f.steps}` : ''
      await evaluate(`addFrame(${JSON.stringify(image)}, ${JSON.stringify(f.caption || '')}, ${JSON.stringify(count)}, ${Number(f.ms) || 100}, ${JSON.stringify(job.sets[f.spots])})`)
    }
    const out = await evaluate('finish()')
    if (!out.avcC) throw new Error('The encoder gave no stream description')
    const samples = out.samples.map((s, i) => ({ data: Buffer.from(s.data, 'base64'), key: s.key, ms: Math.max(1, Math.round(Number(job.frames[i]?.ms) || 100)) }))
    writeFileSync(job.mp4, muxMp4({ width: out.width, height: out.height, avcC: Buffer.from(out.avcC, 'base64'), samples }))
    writeFileSync(job.gif, Buffer.from(out.gif, 'base64'))
    await call('Browser.close').catch(() => undefined)
    return { ok: true, mp4: job.mp4, gif: job.gif, seconds: Math.round(job.frames.reduce((n, f) => n + (Number(f.ms) || 100), 0) / 1000) }
  } finally {
    clearTimeout(quit)
    // The profile folder is only free once the browser has gone
    const gone = new Promise(resolve => (child.exitCode !== null ? resolve() : child.once('exit', resolve)))
    child.kill()
    await Promise.race([gone, new Promise(resolve => setTimeout(resolve, 5000))])
    try {
      rmSync(work, { recursive: true, force: true, maxRetries: 3 })
    } catch {
      // A leftover temp folder is the system's to clear
    }
  }
}

try {
  const job = JSON.parse(readFileSync(process.argv[2], 'utf8'))
  say(await run(job))
} catch (err) {
  say({ ok: false, error: err.message })
}
process.exit(0)
