// The line: the work, then the checks one at a time. Sending, advancing on turn ends, the
// person's presses on the line, and the words the bar and the Work page show for it.

import {
  DONE_TOOL, FINISHED, PIECES_MAX, dropStep, REVIEW, STEPS_MAX, blankLine, blanksOf, current, expandSuggested, featureOf, filled, findingsOf, fixAndRecheck, insertStep, isBoundary, isMontage, isSuggested, kindOf, optionOf, mainSteps, makeStep, motionOf, nextValue, outgoing, patchStep, pause, piecesIn, reset, retext, runAnyway, startChecks, stepFromMove, stepsView, upNext, workStarted, workView,
} from './line.mjs'
import { isBusy, notice, readLine, updateLine, updateView } from './state.mjs'
import { publish } from './app.mjs'
import { afterMontage, endMotion } from './montage.mjs'
import { PIECE_ADDED, addPiece, goPieces, mergeNote, piecePress, piecesSlice, spawnReady } from './pieces.mjs'
import { sendText } from './steps.mjs'
import { dueHere, suggestedSteps } from './work.mjs'

export const ACTION_LABEL = {
  done: 'Done',
  start: 'Start now',
  next: 'Next check',
  continue: 'Continue',
  retry: 'Retry',
  again: 'Run again',
  fix: 'Fix and recheck',
  anyway: 'Run anyway',
}

export const ADDED = 'added as a check'

// ---------- sending ----------

// A montage check says how the montage moves before it starts, so a video records from the first
// call of the montage tool
export async function motionFor($, step) {
  if (isMontage(step)) await updateView($, v => ({ ...v, motion: motionOf(step) }))
}

async function send($, step) {
  await motionFor($, step)
  const merge = (await readLine($)).merge
  await updateLine($, l => ({ ...patchStep(l, step.id, { state: 'run', turnId: null, ended: false, sentAt: Date.now() }), go: false, waiting: null, error: null, sent: step.id, merge: null }))
  try {
    // What the pieces reported rides on the first prompt check after them; a command can't carry it
    await sendText($, merge && !step.command ? `${merge}\n\n${outgoing(step)}` : outgoing(step))
  } catch (err) {
    await updateLine($, l => pause(patchStep(l, step.id, { state: 'next' }), 'failed', `${step.label} didn't send: ${err.message}`))
  }
}

// The work, once the moves lined up before it have run
async function sendWork($, text) {
  await updateLine($, l => ({ ...l, phase: 'work', pendingWork: null, waiting: null, go: false, sent: null }))
  try {
    await sendText($, text)
  } catch (err) {
    await updateLine($, l => pause({ ...l, pendingWork: text, phase: 'checks' }, 'failed', `The work didn't send: ${err.message}`))
  }
}

async function sendNext($) {
  const line = await readLine($)
  const next = upNext(line)
  if (line.pendingWork && (!next || !next.before)) return sendWork($, line.pendingWork)
  if (!next) {
    await updateLine($, l => ({ ...l, phase: 'done', waiting: null, sent: null }))
    $.ui.status(undefined)
    $.ui.toast('Trellis: checks done')
    return
  }
  // What a move's checks found holds it, ahead of its own pause: Fix and recheck, or Run anyway
  if (isBoundary(next) && findingsOf(line, next.id).length) return void (await updateLine($, l => pause(l, 'found')))
  if (next.hold && !line.go) return void (await updateLine($, l => pause(l, 'hold')))
  // A Passes check is never sent: it becomes the passes due and the lanes' other suggestions
  if (isSuggested(next)) return expand($, next)
  if (!filled(next)) return void (await updateLine($, l => pause(l, 'fill')))
  await send($, next)
}

async function expand($, step) {
  const made = await suggestedSteps($)
  const review = optionOf(step) === REVIEW
  await updateLine($, l => ({ ...expandSuggested(l, step.id, made, review), go: false }))
  if (!made.length) $.ui.toast('No passes due for this work')
  return sendNext($)
}

// One advance at a time: a turn ending while a press lands would otherwise send a check twice
let advancing = Promise.resolve()

export function advance($, ended = null) {
  const step = advancing.then(() => advanceOnce($, ended))
  advancing = step.catch(() => undefined)
  return step
}

// Runs when the session is idle: after a main turn ends, or after a press while nothing runs
async function advanceOnce($, ended) {
  // A piece waiting on another starts as soon as that one is in, even while the main turn runs
  if ((await readLine($)).forking) await spawnReady($)
  if (await isBusy($)) return publish($)
  let line = await readLine($)
  if (line.phase === 'work' && line.forking) {
    if (!line.pieces.length || !piecesIn(line)) return publish($)
    // Every piece is in: the main line's checks take over
    line = { ...startChecks(line), merge: mergeNote(line) }
    await updateLine($, () => line)
    if (line.phase === 'checks') await sendNext($)
    else $.ui.toast('Trellis: every piece is in')
    return publish($)
  }
  if (line.phase === 'work') {
    if (!line.ending) return publish($)
    line = startChecks(line)
    await updateLine($, () => line)
    if (line.phase === 'checks') await sendNext($)
    return publish($)
  }
  if (line.phase !== 'checks') return publish($)
  const step = current(line)
  if (step) {
    if (ended && !step.ended && (step.turnId === ended.turnId || step.turnId === null)) {
      if (ended.reason === 'aborted') {
        await updateLine($, l => pause(patchStep(l, step.id, { state: 'next' }), 'stopped'))
        await endMotion($, step)
        return publish($)
      }
      if (ended.reason !== 'answer') {
        await updateLine($, l => pause(patchStep(l, step.id, { state: 'failed' }), 'failed', `${step.label} ended on ${ended.reason === 'refusal' ? 'a refusal' : 'an error'}`))
        await endMotion($, step)
        return publish($)
      }
      // A slash command can't be told to call done, so a clean end is its done, and a check's pass
      if (step.command) {
        step.ended = true
        if (kindOf(step) === 'check' && !step.verdict) step.verdict = { found: false, note: '', anyway: false }
      }
      else {
        if (line.waiting !== 'open') await updateLine($, l => pause(l, 'open'))
        return publish($)
      }
    }
    if (!step.ended) return publish($)
    await updateLine($, l => patchStep(l, step.id, { state: 'done', ended: false, turnId: null, verdict: step.verdict ?? l.steps.find(x => x.id === step.id)?.verdict ?? null }))
    if (isMontage(step)) await afterMontage($, step)
  }
  line = await readLine($)
  if (line.waiting && line.waiting !== 'open') return publish($)
  await sendNext($)
  return publish($)
}

// Advance outside whatever hook is running: a submit from a command.run or tool.run hook would
// wait on the turn that hook holds
export function kick($) {
  $.clock.after(0, () => void advance($))
}

export function workHint(line) {
  return [
    'Trellis: this session has moves and checks lined up after the work:',
    mainSteps(line).map((s, i) => `${i + 1}. ${s.label}`).join('; '),
    `When the work the person asked for is finished, call ${DONE_TOOL}; the checks run after it, one at a time.`,
    'Don\'t call it for a question, a plan, or work that is still open.',
  ].join(' ')
}

// ---------- what changes the line ----------

// The person's Done, Next, or Claude's done tool
export async function done($, by, said = {}) {
  const line = await readLine($)
  if (line.phase === 'checks') {
    const step = current(line)
    const verdict = step && kindOf(step) === 'check' && by === 'claude' ? { found: said.verdict === 'found', note: String(said.note || '').replace(/\s+/g, ' ').trim().slice(0, 300), anyway: false } : null
    await updateLine($, l => {
      let out = step ? patchStep(l, step.id, { ended: true, ...(verdict ? { verdict } : {}) }) : by === 'you' ? { ...l, go: true } : l
      if (l.waiting === 'open' || by === 'you') out = { ...out, waiting: null, error: null }
      return out
    })
  } else if (line.phase === 'done' && by === 'claude') {
    return 'Nothing is lined up'
  } else if (line.pieces.length) {
    if (line.forking) return 'The pieces are running. The checks start once every piece is in.'
    await updateLine($, l => ({ ...l, phase: 'work', forking: true }))
    kick($)
    return 'Work handed to the pieces. They start when this turn ends.'
  } else {
    await updateLine($, l => ({ ...l, phase: 'work', ending: true }))
  }
  if (!(await isBusy($))) kick($)
  else void publish($)
  const after = await readLine($)
  if (line.phase === 'work' && !after.steps.length) return 'Work marked done. No checks are lined up.'
  return line.phase === 'checks' ? 'Check marked done. The next one runs when this turn ends.' : 'Work marked done. The checks run when this turn ends.'
}

async function skip($, id) {
  const before = await readLine($)
  const skipping = id ? before.steps.find(s => s.id === id) : current(before)
  if (skipping?.state === 'run') await endMotion($, skipping)
  await updateLine($, l => {
    const step = id ? l.steps.find(s => s.id === id) : current(l) || upNext(l)
    if (!step || step.state === 'done' || step.state === 'skipped') return l
    const out = patchStep(l, step.id, { state: 'skipped', ended: false, turnId: null })
    return l.phase === 'checks' && (step.state === 'run' || l.waiting) ? { ...out, waiting: null, error: null, go: true } : out
  })
  kick($)
}

export async function run($) {
  const line = await readLine($)
  if (line.phase === 'work' && line.pieces.length) {
    if (line.pieces.some(p => p.state === 'held' || p.state === 'failed')) return goPieces($)
    await updateLine($, l => ({ ...l, forking: true }))
    return kick($)
  }
  await updateLine($, l => {
    if (!l.steps.length) return l
    let steps = l.steps
    if (l.waiting === 'failed' || l.waiting === 'stopped') steps = steps.map(s => (s.state === 'failed' || s.state === 'run' ? { ...s, state: 'next', ended: false } : s))
    if (!steps.some(s => !s.piece && (s.state === 'next' || s.state === 'run'))) steps = steps.map(s => (s.piece ? s : { ...s, state: 'next', ended: false, turnId: null }))
    return startChecks({ ...l, steps })
  })
  kick($)
}

// A check that rides with a piece lands after that piece's last check, so the groups stay together
const placed = (steps, step) => {
  if (!step.piece) return [...steps, step]
  const at = steps.map(s => s.piece).lastIndexOf(step.piece)
  return at < 0 ? [...steps, step] : [...steps.slice(0, at + 1), step, ...steps.slice(at + 1)]
}

// A step lands before the waiting row named, else at the end of its group: its piece, or the main
// line before or after the work
export async function addStep($, raw, at = {}) {
  const line = await readLine($)
  const piece = raw.piece ? line.pieces.find(p => p.id === raw.piece) : null
  if (raw.piece && !piece) return 'That piece is gone'
  if (piece && FINISHED.has(piece.state)) return `Piece ${piece.label} is finished`
  const step = makeStep({ ...raw, piece: piece?.id || null })
  if (!step) return 'A check needs a prompt or a command'
  if (line.steps.length >= STEPS_MAX) return `A line holds ${STEPS_MAX} steps at most`
  let target = at.before ? line.steps.find(s => s.id === at.before) : null
  // The spot ran, or went, while the add was on its way: the step lands at the end of that group
  if (at.before && target?.state !== 'next') {
    at = { ahead: target ? !!target.before : at.ahead }
    const home = target?.piece ? line.pieces.find(p => p.id === target.piece) : null
    if (home && !FINISHED.has(home.state) && !step.piece) step.piece = home.id
    target = null
  }
  const ahead = target ? !!target.before : at.ahead ?? step.before
  if (ahead && !step.piece && workStarted(line)) return 'The work has already started, so nothing more goes ahead of it'
  await updateLine($, l => {
    const steps = at.before || at.ahead !== undefined ? insertStep(l, step, at.before || null, { piece: step.piece, before: at.ahead ?? step.before }).steps : placed(l.steps, step)
    return { ...l, steps, phase: l.phase === 'done' && !step.piece && !step.before ? 'checks' : l.phase }
  })
  kick($)
  return `${step.label} ${ADDED}`
}

// A toolkit move onto the line. Moves repeat: a second housekeeping after a fix is the point
export async function addMoveStep($, move, piece = null, at = {}) {
  const said = await addStep($, { text: move.text, label: move.label, piece, hold: move.pause, kind: move.kind, edits: move.kind === 'move' && move.group !== 'Git', before: move.at === 'before' }, at)
  return notice($, said, said.endsWith(ADDED) ? 'success' : 'critical')
}

export async function lineUpKit($, kit, piece = null) {
  const have = new Set((await readLine($)).steps.filter(s => (s.piece || null) === (piece || null)).map(s => s.text))
  let added = 0
  for (const id of kit.checks) {
    const move = kit.moves.find(m => m.id === id)
    if (!move || have.has(move.text)) continue
    const step = stepFromMove(move)
    if (!step) continue
    step.piece = piece && (await readLine($)).pieces.some(p => p.id === piece) ? piece : null
    await updateLine($, l => (l.steps.length >= STEPS_MAX ? l : { ...l, steps: placed(l.steps, step) }))
    added++
  }
  kick($)
  return added ? `Added ${added} check${added === 1 ? '' : 's'} from ${kit.label}` : `${kit.label}'s defaults are already lined up`
}

async function moveStep($, id, by) {
  await updateLine($, l => {
    const steps = l.steps.slice()
    const at = steps.findIndex(s => s.id === id)
    const to = at + by
    if (at < 0 || to < 0 || to >= steps.length) return l
    if (steps[at]?.state !== 'next' || steps[to]?.state !== 'next') return l
    if ((steps[at].piece || null) !== (steps[to].piece || null) || !!steps[at].before !== !!steps[to].before) return l
    const [picked] = steps.splice(at, 1)
    steps.splice(to, 0, picked)
    return { ...l, steps }
  })
}

// A move run now is work: blanks land in the prompt box, the rest goes out as you'd type it
export async function runMove($, move) {
  const text = move.text
  if (blanksOf(text).length) {
    await $.prompt.fill({ text })
    return 'In the prompt box: fill the blanks and send'
  }
  await updateLine($, l => (l.phase === 'done' ? reset(l) : l))
  await sendText($, text)
  return 'Sent'
}

// The Work box's field, named so a refusal can put the typed work back in it
const WORK_DRAFT = 'work-draft'

// The Work box. Start sends the work now; Add lane lines it up as a piece of its own, held to the
// lanes picked. Start with lanes lined up adds what was typed as one more and starts them all
async function startWork($, a) {
  const text = String(a.text || '').trim()
  const lanes = Array.isArray(a.lanes) ? a.lanes.map(String) : []
  const added = said => said.endsWith(PIECE_ADDED)
  // A refusal hands the typed work back to the Work box
  const refuse = said => notice($, said, 'critical', text ? { key: WORK_DRAFT, text } : null)
  if (a.how === 'lane') {
    const said = await addPiece($, { text, lanes })
    return added(said) ? notice($, said, 'success') : refuse(said)
  }
  const line = await readLine($)
  if (line.phase === 'checks') return refuse('The checks are running. Start work once they finish')
  if (line.pieces.length && !line.forking) {
    if (text) {
      const said = await addPiece($, { text, lanes })
      if (!added(said)) return refuse(said)
    }
    await run($)
    return notice($, 'Lanes started', 'success')
  }
  if (!text) return refuse('Say what the work is')
  await updateLine($, l => ({ ...(l.phase === 'done' ? reset(l) : l), work: { text } }))
  if (mainSteps(await readLine($)).some(s => s.before && s.state === 'next')) {
    await updateLine($, l => ({ ...startChecks({ ...l, pendingWork: text }), phase: 'checks' }))
    kick($)
    return notice($, 'Started', 'success')
  }
  try {
    await sendText($, text)
  } catch (err) {
    return refuse(`The work didn't send: ${err.message}`)
  }
  return notice($, 'Sent', 'success')
}

async function fill($, id, blank, raw) {
  const value = String(raw || '').trim()
  if (!value) return
  let ran = false
  await updateLine($, l => {
    const step = l.steps.find(x => x.id === id)
    ran = !!step && step.state !== 'next'
    return step && !ran ? patchStep(l, id, { fills: { ...step.fills, [blank]: value } }) : l
  })
  if (ran) return notice($, 'That step has already run, so its blanks are kept as they were', 'critical')
  if ((await readLine($)).waiting === 'fill') {
    await updateLine($, l => ({ ...l, waiting: null }))
    kick($)
  }
}

// ---------- what the line says ----------

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

function piecesSummary(line) {
  const count = state => line.pieces.filter(p => p.state === state).length
  const n = line.pieces.length
  if (!line.forking) {
    return { stage: 'Work', note: `${plural(n, 'piece')} lined up`, tone: 'neutral', action: 'done', pageAction: 'start' }
  }
  const failed = count('failed')
  const held = count('held')
  const parts = [plural(n, 'piece'), count('run') && `${count('run')} running`, count('next') && `${count('next')} waiting`, held && `${held} held`, failed && `${failed} failed`, count('done') && `${count('done')} in`]
  const note = parts.filter(Boolean).join(' · ')
  if (failed) return { stage: 'Pieces', note, tone: 'critical', action: 'retry', pageAction: 'retry' }
  if (held) return { stage: 'Pieces', note, tone: 'warning', action: 'continue', pageAction: 'continue' }
  return { stage: 'Pieces', note, tone: 'info', action: null, pageAction: null }
}

export function summary(line) {
  const main = mainSteps(line)
  const total = main.length
  const step = current(line) || upNext(line)
  const pos = step ? main.indexOf(step) + 1 : total
  const of = `Check ${pos} of ${total}`
  if (line.phase === 'work' && line.pieces.length && !line.ending) return piecesSummary(line)
  if (line.phase === 'work') {
    if (line.ending) return { stage: 'Work', note: 'Checks start when this turn ends', tone: 'info', action: null, pageAction: null }
    return {
      stage: 'Work',
      note: total ? `${total} check${total === 1 ? '' : 's'} after the work` : 'No checks lined up',
      tone: 'neutral',
      action: 'done',
      pageAction: total ? 'start' : null,
    }
  }
  if (line.phase === 'done') {
    const skipped = line.steps.filter(x => x.state === 'skipped').length
    return {
      stage: 'Done',
      note: total ? `${total - skipped} completed${skipped ? `, ${skipped} skipped` : ''}` : 'No checks were lined up',
      tone: 'success',
      action: null,
      pageAction: total ? 'again' : null,
    }
  }
  const label = step?.label || 'the next check'
  switch (line.waiting) {
    case 'open': return { stage: of, note: `${label} is waiting to be marked done`, tone: 'warning', action: 'next', pageAction: 'next' }
    case 'hold': return { stage: of, note: `Held before ${label}`, tone: 'warning', action: 'continue', pageAction: 'continue' }
    case 'you': return { stage: of, note: `Paused before ${label}`, tone: 'warning', action: 'continue', pageAction: 'continue' }
    case 'fill': return { stage: of, note: `${label} needs its blanks filled`, tone: 'warning', action: null, pageAction: null }
    case 'found': {
      const found = step ? findingsOf(line, step.id) : []
      const n = found.length
      return { stage: `${found[0]?.label || 'A check'} found ${n > 1 ? `${n} problems` : 'a problem'}`, note: `${label} waits for a fix, or for you`, tone: 'critical', action: 'fix', pageAction: 'fix', also: 'anyway' }
    }
    case 'failed': return { stage: `Check ${pos} failed`, note: line.error || label, tone: 'critical', action: 'retry', pageAction: 'retry' }
    case 'stopped': return { stage: `Check ${pos} stopped`, note: `${label} was interrupted`, tone: 'warning', action: 'continue', pageAction: 'continue' }
    default: return { stage: of, note: label, tone: 'info', action: null, pageAction: null }
  }
}

// Where the line stands, as a press saw it: a press made against an older line is dropped, so a
// double click on Done can't also finish the check the first click started
export function lineKey(line) {
  return [line.phase, line.waiting || '', line.ending ? 'ending' : '', current(line)?.id || '', upNext(line)?.id || '', line.pieces.map(p => p.state[0]).join('')].join(':')
}

async function pressedOn($, key) {
  return !key || key === lineKey(await readLine($))
}

export async function act($, action, key) {
  if (!(await pressedOn($, key))) return
  if (action === 'done' || action === 'next') return done($, 'you')
  if (action === 'fix' || action === 'anyway') {
    const line = await readLine($)
    const move = upNext(line)
    if (line.waiting !== 'found' || !move) return
    let full = false
    await updateLine($, l => {
      const after = action === 'fix' ? fixAndRecheck(l, move.id) : runAnyway(l, move.id)
      full = after === l
      return full ? l : { ...after, waiting: null, error: null }
    })
    if (full) return notice($, `No room for a fix: a line holds ${STEPS_MAX} steps at most`, 'critical')
    return kick($)
  }
  if (action === 'continue' || action === 'retry') {
    const line = await readLine($)
    if (line.phase === 'work' && line.pieces.length) return goPieces($)
  }
  return run($)
}

// ---------- the app ----------

export async function checksPress($, a) {
  switch (a.type) {
    case 'act': return act($, a.action, a.lineKey)
    case 'pause': return (await pressedOn($, a.lineKey)) && updateLine($, l => pause(l, 'you'))
    case 'skip': return (await pressedOn($, a.lineKey)) && skip($, a.id || null)
    case 'add': {
      const said = await addStep($, { text: String(a.text || ''), piece: a.piece ? String(a.piece) : null, own: true })
      if (said.endsWith(ADDED)) return notice($, said, 'success')
      return notice($, said, 'critical', a.draft && a.text ? { key: String(a.draft), text: String(a.text) } : null)
    }
    case 'insert': {
      const at = { before: a.before ? String(a.before) : null, ahead: a.ahead === undefined ? undefined : !!a.ahead }
      const said = await addStep($, { text: String(a.text || ''), piece: a.piece ? String(a.piece) : null, own: true }, at)
      return notice($, said, said.endsWith(ADDED) ? 'success' : 'critical')
    }
    case 'retext': {
      const step = (await readLine($)).steps.find(x => x.id === a.id)
      const next = retext(step, String(a.text || ''))
      if (!next) return notice($, !step?.own ? 'Only words you wrote can be changed' : step.state !== 'next' ? 'That step has already run' : 'That would run Trellis on itself, so it was kept as it was', 'critical', a.draft && a.text ? { key: String(a.draft), text: String(a.text) } : null)
      return updateLine($, l => ({ ...l, steps: l.steps.map(x => (x.id === step.id ? next : x)) }))
    }
    case 'remove': return updateLine($, l => ({ ...l, steps: l.steps.filter(x => x.id !== a.id || x.state === 'run') }))
    case 'move': return moveStep($, a.id, a.by < 0 ? -1 : 1)
    case 'drop': return updateLine($, l => dropStep(l, String(a.id || ''), a.piece ? String(a.piece) : null, a.before ? String(a.before) : null))
    case 'hold': return updateLine($, l => patchStep(l, a.id, { hold: !l.steps.find(x => x.id === a.id)?.hold }))
    case 'feature': return updateLine($, l => {
      const step = l.steps.find(x => x.id === a.id)
      const f = step && featureOf(step)
      return f && step.state === 'next' ? patchStep(l, step.id, { opts: { ...step.opts, [f.id]: nextValue(f, step.opts?.[f.id]) } }) : l
    })
    case 'pieceRemove':
    case 'pieceHold':
    case 'pieceGo':
      return piecePress($, a)
    case 'work': return startWork($, a)
    case 'fill': return fill($, a.id, a.blank, a.value)
    case 'clear': return updateLine($, l => (l.phase === 'checks' || l.forking ? l : blankLine()))
    default: return undefined
  }
}

export async function checksSlice($) {
  const line = await readLine($)
  const s = summary(line)
  return {
    summary: { ...s, actionLabel: s.action && ACTION_LABEL[s.action], pageLabel: s.pageAction && ACTION_LABEL[s.pageAction], alsoLabel: s.also && ACTION_LABEL[s.also] },
    due: await dueHere($).catch(() => []),
    line: {
      phase: line.phase,
      waiting: line.waiting,
      ending: line.ending,
      max: STEPS_MAX,
      piecesMax: PIECES_MAX,
      current: current(line)?.id || null,
      key: lineKey(line),
      forking: line.forking,
      work: workView(line),
      pieces: await piecesSlice($, line),
      steps: stepsView(line),
    },
  }
}
