// Jobs: work that takes longer than a press, such as building a montage's PDF or attaching it. A job
// is a record in state the page draws as a progress row; the work itself runs on the clock outside any hook, steps the record as it goes and checks between steps whether the person
// cancelled it.

import { atom, read, update } from 'claude-code'

const jobsAtom = atom({ plugin: 'trellis', key: 'jobs' }, [], { shape: 'jobs-2' })

// Finished jobs stay in view this long so their result can be read, then drop off
const KEEP_MS = 60_000
const KEPT_MAX = 8

let jobSeq = 0

export async function openJob($, { kind, label, total = 0, ref = '' }) {
  const id = `j${++jobSeq}`
  const now = await $.clock.now()
  await update($, jobsAtom, list => [
    ...list.filter(j => j.state === 'running' || now - j.endedAt < KEEP_MS).slice(-(KEPT_MAX - 1)),
    { id, kind, ref, label, state: 'running', done: 0, total, note: '', startedAt: now, endedAt: 0 },
  ])
  return id
}

export async function stepJob($, id, { done, note }) {
  await update($, jobsAtom, list => list.map(j => (j.id === id && j.state === 'running' ? { ...j, done: done ?? j.done + 1, note: note ?? j.note } : j)))
}

export async function closeJob($, id, { failed = false, note = '' } = {}) {
  const now = await $.clock.now()
  await update($, jobsAtom, list => list.map(j => (j.id === id && j.state === 'running' ? { ...j, state: failed ? 'failed' : 'done', done: failed ? j.done : j.total, note, endedAt: now } : j)))
}

export async function cancelJob($, id) {
  const now = await $.clock.now()
  await update($, jobsAtom, list => list.map(j => (j.id === id && j.state === 'running' ? { ...j, state: 'cancelled', note: 'Cancelled', endedAt: now } : j)))
}

// Cancels whatever is running for this thing, for when the thing itself goes
export async function cancelFor($, kind, ref) {
  for (const j of await read($, jobsAtom)) if (j.state === 'running' && j.kind === kind && j.ref === ref) await cancelJob($, j.id)
}

// A reload ends the work and keeps the record, so a job still marked running at session start is over
export async function orphanedJobs($) {
  if (!(await read($, jobsAtom)).some(j => j.state === 'running')) return
  const now = await $.clock.now()
  await update($, jobsAtom, list => list.map(j => (j.state === 'running' ? { ...j, state: 'failed', note: 'Stopped when Trellis reloaded. Press it again', endedAt: now } : j)))
}

// Whether this job is still on, since a cancel closes it while its work runs
export async function isRunning($, id) {
  return (await read($, jobsAtom)).some(j => j.id === id && j.state === 'running')
}

// Whether a job of this kind is already running for this thing
export async function runningJob($, kind, ref) {
  return (await read($, jobsAtom)).some(j => j.state === 'running' && j.kind === kind && j.ref === ref)
}

export async function jobsSlice($) {
  const now = await $.clock.now()
  return (await read($, jobsAtom))
    .filter(j => j.state === 'running' || now - j.endedAt < KEEP_MS)
    .map(j => ({ id: j.id, kind: j.kind, label: j.label, state: j.state, done: j.done, total: j.total, note: j.note }))
}
