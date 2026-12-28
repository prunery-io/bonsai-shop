// A session's line on disk, so resuming the session brings the line back with it. What Claude Code holds for a
// session outlives a reload and not the program itself.
//
// One file for each session that has a line, in ~/.claude/trellis/lines. Nothing is written for one that
// doesn't.

import { TRELLIS_DIR, homeOf } from './kit-files.mjs'
import { readDoing, readLine, readPlace, readView, saveDoing, updateLine, updatePlace, updateView } from './state.mjs'

const SHAPE = 1
const SOON_MS = 1000
const KEEP_MS = 30 * 86_400_000
// A session id names its file, so only one that looks like an id is used
const ID = /^[\w-]{8,80}$/
const FILE = /^[\w-]{8,80}\.json$/

const hasLine = line => line.steps.length > 0 || line.pieces.length > 0 || !!line.work || !!line.pendingWork

let isDue = false
let last = ''

async function pathOf($) {
  const id = await $.session.id()
  return ID.test(id) ? `${await homeOf($)}/${TRELLIS_DIR}/lines/${id}.json` : null
}

// Written a moment after a change, the newest standing for any before it
export function keepSoon($) {
  if (isDue) return
  isDue = true
  $.clock.after(SOON_MS, () => {
    isDue = false
    void keepNow($).catch(err => $.ui.log(`Trellis: keeping the line: ${err.message}`, { to: 'debug' }))
  })
}

export async function keepNow($) {
  const [line, view] = [await readLine($), await readView($)]
  if (!view.active || (!last && !hasLine(line))) return
  const body = { v: SHAPE, line, place: await readPlace($), doing: await readDoing($), isLined: view.isLined }
  const text = JSON.stringify(body)
  if (text === last) return
  const path = await pathOf($)
  if (!path) return
  await $.fs.write(path, text)
  last = text
}

// Puts a resumed session's line back, and answers whether there was one. A session that still has its line,
// as after a reload, keeps the one it has
export async function bringBack($) {
  last = ''
  if (hasLine(await readLine($))) return false
  const path = await pathOf($)
  if (!path || !(await $.fs.exists(path))) return false
  let saved
  try {
    saved = JSON.parse(await $.fs.read(path))
  } catch {
    // Half written when the session ended
    return false
  }
  if (saved?.v !== SHAPE || !saved.line?.steps || !hasLine(saved.line)) return false
  await updateLine($, l => ({ ...l, ...saved.line }))
  await updatePlace($, p => ({ ...p, ...saved.place }))
  await saveDoing($, saved.doing ?? {})
  await updateView($, v => ({ ...v, active: true, isLined: saved.isLined === true }))
  return true
}

// Lines nobody has come back to
export async function dropOldLines($) {
  const dir = `${await homeOf($)}/${TRELLIS_DIR}/lines`
  if (!(await $.fs.exists(dir))) return
  const now = await $.clock.now()
  for (const f of await $.fs.list(dir)) if (f.kind === 'file' && FILE.test(f.name) && now - f.mtimeMs > KEEP_MS) await $.fs.remove(`${dir}/${f.name}`)
}
