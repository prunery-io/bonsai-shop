// Recording a montage as video: while Claude walks the flow, Trellis screenshots the page it is
// driving a few times a second into the montage's scratch folder, and marks when each step was
// captured. When the montage check ends, ui/encode.mjs turns the frames into an MP4 and a GIF,
// each frame under the caption of the step it leads to. The frames never reach Claude.

import { frameShot, knownBrowser } from './capture.mjs'
import { outputOf } from './headless.mjs'
import { ENCODE_JOB, REC_INDEX, heartbeat } from './scratch.mjs'

const FRAME_GAP_MS = 250
const FRAMES_MAX = 900
const RECORD_MS = 10 * 60 * 1000
const FAILS_MAX = 6
// How long a frame holds in the video: idle stretches are cut down, a captured step lingers
const HOLD_MIN_MS = 80
const HOLD_MAX_MS = 1200
const STEP_HOLD_MS = 1800
const END_HOLD_MS = 2500
const ENCODE_MS = 10 * 60 * 1000

const frameName = n => `r${String(n).padStart(4, '0')}.jpg`

// One recording at a time in a session
let rec = null

export const recording = key => Boolean(rec && rec.key === key && !rec.stop)

// Why this browser can't record this montage, or null when it can
export function cantRecord(browser, target) {
  if (!knownBrowser(browser) || !String(target || '')) return 'Video needs the browser and the tab or preview being driven'
  return null
}

// Starts recording a montage's page, or points a running one at a new tab
export function startRecording($, { key, dir, browser, target }) {
  if (rec && rec.key === key && !rec.stop) {
    rec.browser = browser
    rec.target = target
    return
  }
  if (rec && !rec.stop) rec.stop = true
  rec = { key, dir, browser, target, frames: [], marks: [], stop: false, started: Date.now(), done: null }
  const mine = rec
  mine.done = new Promise(resolve => $.clock.after(0, () => void loop($, mine).finally(resolve)))
}

async function loop($, r) {
  let fails = 0
  while (!r.stop && r.frames.length < FRAMES_MAX && Date.now() - r.started < RECORD_MS && fails < FAILS_MAX) {
    const at = Date.now()
    try {
      const { image, spots } = await frameShot($, r.browser, r.target)
      const name = frameName(r.frames.length + 1)
      await $.fs.write(`${r.dir}/${name}`, { base64: image })
      r.frames.push({ name, at, spots })
      fails = 0
      if (r.frames.length % 20 === 0) {
        await heartbeat($, r.dir)
        // Kept as it goes, so a session that dies mid-walk still leaves a video to build
        await saveIndex($, r)
      }
    } catch {
      fails++
    }
    const left = FRAME_GAP_MS - (Date.now() - at)
    if (left > 0) await $.clock.sleep(left)
  }
  await saveIndex($, r)
}

// Frames of a page that isn't moving share their spots, so each set is written once and a frame
// names it by place. Written out for every frame, a long walk over a busy page passes the 4 MiB a write takes
export function packSpots(frames) {
  const sets = []
  const placeOf = new Map()
  const packed = frames.map(f => {
    if (!Array.isArray(f.spots)) return f
    const text = JSON.stringify(f.spots)
    if (!placeOf.has(text)) placeOf.set(text, sets.push(f.spots) - 1)
    return { ...f, spots: placeOf.get(text) }
  })
  return { frames: packed, sets }
}

function saveIndex($, r) {
  return $.fs.write(`${r.dir}/${REC_INDEX}`, JSON.stringify({ ...packSpots(r.frames), marks: r.marks })).catch(() => undefined)
}

// A recording that ended in an earlier session, as its folder kept it; null when it's gone
export async function savedRecording($, dir) {
  try {
    const saved = JSON.parse(await $.fs.read(`${dir}/${REC_INDEX}`))
    const frames = (saved.frames || []).map(f => (typeof f.spots === 'number' ? { ...f, spots: saved.sets?.[f.spots] ?? null } : f))
    return frames.length ? { frames, marks: saved.marks || [], dir } : null
  } catch {
    return null
  }
}

// A step was just captured: the frames up to here lead to it
export function markStep(key, frameId) {
  if (rec && rec.key === key && !rec.stop) rec.marks.push({ at: Date.now(), frame: frameId })
}

// Stops whatever is recording, for a montage that will never finish
export function stopAny() {
  if (rec && !rec.stop) rec.stop = true
}

// Stops the recording and waits for its last frame; answers what it holds
export async function stopRecording(key) {
  if (!rec || rec.key !== key) return null
  const r = rec
  r.stop = true
  await r.done
  return { frames: r.frames, marks: r.marks, dir: r.dir }
}

// Each frame's caption and how long it holds: the caption of the step it leads to, idle cut down
export function timeline(frames, marks, steps) {
  const shots = steps.filter(f => f.image)
  return frames.map((f, i) => {
    const mark = marks.find(m => m.at >= f.at) || marks[marks.length - 1] || null
    const step = mark ? shots.findIndex(s => s.id === mark.frame) : -1
    const nextAt = frames[i + 1]?.at
    let ms = nextAt ? Math.min(HOLD_MAX_MS, Math.max(HOLD_MIN_MS, nextAt - f.at)) : END_HOLD_MS
    // The last frame before a step's capture is the step itself: it holds
    if (nextAt && marks.some(m => m.at >= f.at && m.at < nextAt)) ms = Math.max(ms, STEP_HOLD_MS)
    return {
      name: f.name,
      caption: step >= 0 ? shots[step].caption : '',
      step: step + 1,
      steps: shots.length,
      ms,
    }
  })
}

// What a scrub covers on each frame: what the page reported, and the boxes a person drew on the steps
// either side of it, since the walk shows a step's page before its screenshot and just after. Null for
// a frame the page couldn't be read for, which is left out so nothing goes out uncovered
export function coverFrames(frames, marks, steps) {
  const drawn = id => steps.find(s => s.id === id)?.cover || []
  return frames.map(f => {
    if (!Array.isArray(f.spots)) return null
    const next = marks.find(m => m.at >= f.at)
    const last = marks.filter(m => m.at < f.at).pop()
    return [...f.spots, ...drawn(last?.frame), ...drawn(next?.frame)]
  })
}

// The recording as an MP4 and a GIF, built by ui/encode.mjs with the browser already installed
export async function encodeRecording($, { browser, dir, title, frames, marks, steps, mp4, gif, scrub }) {
  const covers = scrub ? coverFrames(frames, marks, steps) : null
  const shown = timeline(frames, marks, steps)
    .map((f, i) => ({ ...f, caption: f.caption || title, path: `${dir}/${f.name}`, spots: covers ? covers[i] : [] }))
    .filter(f => f.spots)
  const job = { browser, title, ...packSpots(shown), mp4, gif }
  const jobPath = `${dir}/${ENCODE_JOB}`
  await $.fs.write(jobPath, JSON.stringify(job))
  try {
    const text = await outputOf($, ['node', `${$.plugin.root}/ui/encode.mjs`, jobPath], ENCODE_MS)
    const line = text.trim().split('\n').pop() || '{}'
    let out
    try {
      out = JSON.parse(line)
    } catch {
      throw new Error('The video encoder gave no answer')
    }
    if (!out.ok) throw new Error(out.error || 'The video encoder failed')
    return out
  } finally {
    await $.fs.remove(jobPath).catch(() => undefined)
  }
}
