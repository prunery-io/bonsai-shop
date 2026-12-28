// Scratch: the screenshots a montage is captured into, kept 3 days so a scrub can rebuild from
// them. Each capture owns a folder, ~/.claude/trellis/scratch/<montage>-<session>/, so parallel
// sessions and agents never share one. A lock in the folder carries the owner and a heartbeat;
// nobody's cleanup touches a folder whose heartbeat is live.
//
// The sweep at session start removes a folder once its heartbeat is stale and it is expired, and
// keeps the unlocked total under a budget by dropping the oldest first.
import { TRELLIS_DIR, homeOf } from './kit-files.mjs'

const LOCK = 'lock.json'
export const STALE_MS = 15 * 60 * 1000
export const EXPIRE_MS = 3 * 24 * 60 * 60 * 1000
// A recorded montage's frames run to about 100 MB, so the budget holds a few of them
export const BUDGET_BYTES = 400 * 1024 * 1024
const FOLDER = /^M-\d+-[a-z0-9]{1,16}$/
// A captured step (01.jpg), a recorded frame (r0001.jpg), and the recording's index
const IMAGE = /^(\d{2}|r\d{4})\.jpg$/
export const REC_INDEX = 'rec.json'
// What the video encoder is asked to do, left behind when a session ends mid-encode
export const ENCODE_JOB = 'encode-job.json'

export async function scratchRoot($) {
  return `${await homeOf($)}/${TRELLIS_DIR}/scratch`
}

// This session's short name, safe in a folder name. A session with no id gets one of its own for this
// load, so two such sessions never pass for one
const OWN_TAG = `s${Math.random().toString(36).slice(2, 12)}`
async function sessionTag($) {
  return String((await $.session.id()) ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) || OWN_TAG
}

const folderName = (key, tag) => `${key}-${tag}`
export const validFolder = name => FOLDER.test(String(name || ''))
export const imageName = n => `${String(n).padStart(2, '0')}.jpg`

async function readLock($, dir) {
  try {
    return JSON.parse(await $.fs.read(`${dir}/${LOCK}`))
  } catch {
    return null
  }
}

// The folder a capture writes into, claimed with a fresh heartbeat. The montage's own folder is
// taken over when nobody else is live in it, so a reshoot after a restart keeps the other steps'
// images beside it; only a session capturing the same montage at the same time gets its own
export async function claim($, key, existing) {
  const tag = await sessionTag($)
  const root = await scratchRoot($)
  let name = folderName(key, tag)
  if (validFolder(existing) && existing.startsWith(`${key}-`)) {
    const lock = await readLock($, `${root}/${existing}`)
    if (!lock || lock.session === tag || Date.now() - Number(lock.at || 0) >= STALE_MS) name = existing
  }
  const dir = `${root}/${name}`
  await $.fs.write(`${dir}/${LOCK}`, JSON.stringify({ session: tag, at: Date.now() }))
  return { name, dir }
}

export async function heartbeat($, dir, extra = {}) {
  const lock = (await readLock($, dir)) || {}
  await $.fs.write(`${dir}/${LOCK}`, JSON.stringify({ ...lock, ...extra, at: Date.now() }))
}

// Drops a folder's images and lock; only ever a folder by the name this module makes
export async function dropFolder($, name) {
  if (!validFolder(name)) return
  const dir = `${await scratchRoot($)}/${name}`
  if (!(await $.fs.exists(dir))) return
  for (const entry of await $.fs.list(dir)) {
    if (entry.kind === 'file' && (IMAGE.test(entry.name) || entry.name === LOCK || entry.name === REC_INDEX || entry.name === ENCODE_JOB || entry.name.endsWith('.html'))) {
      await $.fs.remove(`${dir}/${entry.name}`).catch(() => undefined)
    }
  }
  await $.fs.remove(dir).catch(() => undefined)
}

// Every folder with its size, age and whether someone is still working in it
export async function survey($) {
  const root = await scratchRoot($)
  if (!(await $.fs.exists(root))) return []
  const now = Date.now()
  const out = []
  for (const entry of await $.fs.list(root)) {
    if (entry.kind !== 'dir' || !validFolder(entry.name)) continue
    const dir = `${root}/${entry.name}`
    const files = await $.fs.list(dir).catch(() => [])
    const lock = await readLock($, dir)
    const at = Number(lock?.at || 0) || Math.max(0, ...files.map(f => f.mtimeMs || 0))
    out.push({
      name: entry.name,
      images: files.map(f => f.name).filter(name => IMAGE.test(name)),
      bytes: files.reduce((sum, f) => sum + (f.size || 0), 0),
      at,
      live: now - at < STALE_MS,
      pdf: lock?.pdf === true,
    })
  }
  return out
}

// What the sweep removes: stale and expired, or marked done by a lock written before scratch was
// kept for scrubbing, then the oldest stale ones over the budget
export function sweepPlan(folders, now) {
  const stale = folders.filter(f => !f.live)
  const gone = new Set(stale.filter(f => f.pdf || now - f.at > EXPIRE_MS).map(f => f.name))
  let total = stale.filter(f => !gone.has(f.name)).reduce((sum, f) => sum + f.bytes, 0)
  for (const f of stale.filter(f => !gone.has(f.name)).sort((a, b) => a.at - b.at)) {
    if (total <= BUDGET_BYTES) break
    gone.add(f.name)
    total -= f.bytes
  }
  return [...gone]
}

export async function sweep($) {
  const folders = await survey($)
  for (const name of sweepPlan(folders, Date.now())) await dropFolder($, name)
}
