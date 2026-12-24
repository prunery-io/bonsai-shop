// The session's state, one atom per concern, and the few helpers every feature shares.

import { atom, read, update } from 'claude-code'

import { blankLine } from './line.mjs'

// Change a tag when that value's fields change: it declines what an earlier version stored.
// The atoms stay in this file and everything else goes through the functions below: the engine
// reads a module's state from the file that names the atom
const lineAtom = atom({ plugin: 'trellis', key: 'line' }, blankLine(), { shape: 'line-5' })
// `motion` is how the montage being made moves (gif, video or none), as its check said, and `attachPublic`
// the montage whose next attach goes ahead on a public repo
const viewAtom = atom({ plugin: 'trellis', key: 'view' }, { active: false, montage: null, busy: false, notice: null, at: null, motion: null, attachPublic: null }, { shape: 'view-9' })
const kitsAtom = atom({ plugin: 'trellis', key: 'kits' }, [], { shape: 'kits-1' })
// Each skill carries its kind, lanes and role from the skill index (skill-files.mjs)
const skillsAtom = atom({ plugin: 'trellis', key: 'skills' }, [], { shape: 'skills-2' })
const montagesAtom = atom({ plugin: 'trellis', key: 'montages' }, [], { shape: 'montages-1' })
const stepsAtom = atom({ plugin: 'trellis', key: 'steps' }, [], { shape: 'steps-1' })
const tonesAtom = atom({ plugin: 'trellis', key: 'tones' }, [], { shape: 'tones-1' })
// The work: `touched` the lanes of the files the work has changed so far, `suggests` lane to move
// ids, `icon` Trellis's own mark for the bar, as SVG markup
const BLANK_WORK = { touched: [], suggests: {}, root: '', icon: null }
const workAtom = atom({ plugin: 'trellis', key: 'work' }, BLANK_WORK, { shape: 'work-4' })

export async function readLine($) {
  return read($, lineAtom)
}
export async function updateLine($, fn) {
  return update($, lineAtom, fn)
}
// What the quota mod says is left of the plan's limits and what steps cost, or undefined without it.
// Only quota writes it
export async function readBudget($) {
  return (await $.state.get({ plugin: 'quota', key: 'budget' })).value
}
export async function readView($) {
  return read($, viewAtom)
}
export async function updateView($, fn) {
  return update($, viewAtom, fn)
}
export async function readKits($) {
  return read($, kitsAtom)
}
export async function updateKits($, fn) {
  return update($, kitsAtom, fn)
}
export async function readSkills($) {
  return read($, skillsAtom)
}
export async function updateSkills($, fn) {
  return update($, skillsAtom, fn)
}
export async function readMontages($) {
  return read($, montagesAtom)
}
export async function updateMontages($, fn) {
  return update($, montagesAtom, fn)
}

export async function readSteps($) {
  return read($, stepsAtom)
}
export async function updateSteps($, fn) {
  return update($, stepsAtom, fn)
}

export async function readTones($) {
  return read($, tonesAtom)
}
export async function updateTones($, fn) {
  return update($, tonesAtom, fn)
}

export async function readWork($) {
  return read($, workAtom)
}
export async function updateWork($, fn) {
  return update($, workAtom, fn)
}

export const SOURCE_LABEL = { org: 'Built in', repo: 'This repo', mine: 'Personal', library: 'Library' }

// The one line a page shows as a toast after a press. Its id follows the last one in the view, which
// outlives a plugin reload, so an open page never mistakes a new notice for one it has shown.
// `restore` puts what the person typed back in its field when the press it went with failed
export async function notice($, text, tone = 'neutral', restore = null) {
  await updateView($, v => ({ ...v, notice: { id: (v.notice?.id || 0) + 1, text, tone, restore } }))
}

export async function isActive($) {
  return (await readView($)).active
}

export async function isBusy($) {
  return (await readView($)).busy
}

// The terminal can't click any of it, so the bar and the app only show where a pointer reaches
export async function clickable($) {
  return (await $.session.surfaces()).some(s => s !== 'terminal')
}
