// The session's state, one atom per concern, and the few helpers every feature shares.

import { atom, read, update } from 'claude-code'

import { blankLine } from './line.mjs'

// Change a tag when that value's fields change: it declines what an earlier version stored.
// The atoms stay in this file and everything else goes through the functions below: the engine
// reads a module's state from the file that names the atom
const lineAtom = atom({ plugin: 'trellis', key: 'line' }, blankLine(), { shape: 'line-5' })
// `motion` is how the montage being made moves (gif, video or none), as its check said, and `attachPublic`
// the montage whose next attach goes ahead on a public repo. `isLined` says the repo's usual line was lined
// up already in this session. `jobs` holds when each thing left running in the background started, by its id
const viewAtom = atom({ plugin: 'trellis', key: 'view' }, { active: false, montage: null, busy: false, notice: null, at: null, motion: null, attachPublic: null, isLined: false, jobs: {} }, { shape: 'view-11' })
const kitsAtom = atom({ plugin: 'trellis', key: 'kits' }, [], { shape: 'kits-1' })
// Each skill carries its kind, lanes and role from the skill index (skill-files.mjs)
const skillsAtom = atom({ plugin: 'trellis', key: 'skills' }, [], { shape: 'skills-2' })
const montagesAtom = atom({ plugin: 'trellis', key: 'montages' }, [], { shape: 'montages-1' })
const stepsAtom = atom({ plugin: 'trellis', key: 'steps' }, [], { shape: 'steps-1' })
const tonesAtom = atom({ plugin: 'trellis', key: 'tones' }, [], { shape: 'tones-1' })
// The work: `touched` the lanes of the files the work has changed so far, `suggests` lane to move
// ids, `icon` Trellis's own mark for the bar, as SVG markup
const BLANK_WORK = { touched: [], suggests: {}, root: '', icon: null, pergolaIcon: null, helpIcon: null }
const workAtom = atom({ plugin: 'trellis', key: 'work' }, BLANK_WORK, { shape: 'work-5' })

// Where the app's server listens, so one started after a reload answers the page that's already open
const doorAtom = atom({ plugin: 'trellis', key: 'door' }, null, { shape: 'door-1' })

// The words between the pergola and its lanes: `told` the role Claude has been told it has and which wording
// of it, and `held` the notes that go in with the next prompt. `soon` is the ones a running turn takes with its
// next tool result. `owed` is a handoff the hub hasn't heard about yet, `win` the lane's win as it stands, and `isWinRead`
// whether that came from the person's words. A note the hub numbered is `{ text, n }` in `held` and `soon`, and any
// other words are only text. `asked` holds the turns asked for to carry notes, and `unanswered` the numbers of the
// notes Claude has read and not answered yet
export const BLANK_WORDS = { told: null, held: [], soon: [], owed: null, win: '', asked: [], unanswered: [] }
const wordsAtom = atom({ plugin: 'trellis', key: 'words' }, BLANK_WORDS, { shape: 'words-3' })

// The lanes as the pergola's bar draws them. Null in any session that isn't the pergola
const lanesAtom = atom({ plugin: 'trellis', key: 'lanes' }, null, { shape: 'lanes-1' })

// Where the work is. `seen` holds each checkout the work has been in, by its root: what it looked like before the
// work first touched it, whether a command `ran` there and how many `runs`, and the loops that `edited` files in it. `root` is the
// one the checks run in once `isSettled`, and `others` the ones the work also edited, which nothing checks
export const BLANK_PLACE = { seen: {}, root: null, isSettled: false, others: [] }
const placeAtom = atom({ plugin: 'trellis', key: 'place' }, BLANK_PLACE, { shape: 'place-1' })
export async function readPlace($) {
  return read($, placeAtom)
}
export async function updatePlace($, fn) {
  return update($, placeAtom, fn)
}

// What each job was last doing, by loop, so a row on the pergola never goes blank over a reload
const doingAtom = atom({ plugin: 'trellis', key: 'doing' }, {}, { shape: 'doing-1' })
export async function readDoing($) {
  return read($, doingAtom)
}
export async function saveDoing($, doing) {
  return update($, doingAtom, () => doing)
}

export async function readLanes($) {
  return read($, lanesAtom)
}
export async function saveLanes($, lanes) {
  return update($, lanesAtom, () => lanes)
}

export async function readWords($) {
  return read($, wordsAtom)
}
export async function updateWords($, fn) {
  return update($, wordsAtom, fn)
}
export async function readDoor($) {
  return read($, doorAtom)
}
export async function saveDoor($, door) {
  return update($, doorAtom, () => door)
}

export async function readLine($) {
  return read($, lineAtom)
}
export async function updateLine($, fn) {
  return update($, lineAtom, fn)
}
// What Quota says is left of the plan's limits and what steps cost, or undefined without it.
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
// The same, and agents it left running in the background count too. That's what a person sees as working, and
// Claude Code says it for free. Whether the next step can be sent goes by the turn alone
export async function isAtWork($) {
  return (await isBusy($)) || (await $.session.info().catch(() => null))?.state?.status === 'busy'
}

// Desktop starts a session before it draws one, and lets go of its screen when the person looks at another.
// So a Desktop session goes by how it was started
export async function inDesktop($) {
  return (await $.env.get('CLAUDE_CODE_ENTRYPOINT')) === 'claude-desktop'
}

// The terminal can't click any of it, so the bar and the app only show where a pointer reaches
export async function clickable($) {
  return (await inDesktop($)) || (await $.session.surfaces()).some(s => s !== 'terminal')
}

// Waits out the moment after a turn ends. A prompt sent before the session is idle can sit in the queue and never
// start. A session kept busy by its background agents never gets there, so the wait has an end
const IDLE_LOOK_MS = 100
const IDLE_LOOKS = 30
export async function untilIdle($) {
  for (let n = 0; n < IDLE_LOOKS; n++) {
    const state = (await $.session.info().catch(() => null))?.state
    if (state?.status !== 'busy') return
    await $.clock.sleep(IDLE_LOOK_MS)
  }
}
