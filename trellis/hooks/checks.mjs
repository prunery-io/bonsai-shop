// The line: the work, then the checks one at a time. Sending, advancing on turn ends, the
// person's presses on the line, and what the Work page draws of it.

import {
  AUTO, CLOSER, allFixed, isPush, openProblems, stopFixing, joinPicks, leaveUnfixed, reportOf, togglePick, wentThrough, DONE_TOOL, FINISHED, PIECES_MAX, dropStep, endOf, STEPS_MAX, asWork, blankLine, blanksOf, callsDone, current, expandSuggested, featureOf, filled, findingsOf, fixAndRecheck, insertStep, isBoundary, isCommit, lineUpAgain, isMontage, isPipeline, isSuggested, isTooLong, isTurnOf, kindOf, optionOf, mainSteps, makeStep, motionOf, movedOn, movesAhead, nextValue, noteOf, noted, oneJob, outgoing, patchStep, pause, piecesIn, piecesWait, removeStep, reset, resolved, retext, runAnyway, startChecks, stepFromMove, stepsView, TOO_LONG, unstick, upNext, workStarted, workView,
} from './line.mjs'
import { isPassed, overLimit, passLimit, pauseAtLimit } from './limits.mjs'
import { isAtWork, isBusy, notice, readBudget, readKits, readLine, readView, readPlace, untilIdle, updateLine, updateView } from './state.mjs'
import { publish } from './app.mjs'
import { noteFindings, doingOf, updatesOf } from './doing.mjs'
import { afterMontage, endMotion } from './montage.mjs'
import { PIECE_ADDED, addPiece, goPieces, mergeNote, piecePress, piecesSlice, spawnReady } from './pieces.mjs'
import { sendText } from './steps.mjs'
import { findMove, lineMoves } from './ways.mjs'
import { isPushed, lookNow, placeSlice, placeWords, settlePlace, startPlace } from './place.mjs'
import { hasJobSince } from './background.mjs'
import { startPipeline } from './pipeline.mjs'
import { summary } from './summary.mjs'
import { dueHere, suggestedSteps } from './work.mjs'

export const ACTION_LABEL = {
  done: 'Done',
  start: 'Start now',
  next: 'Next step',
  continue: 'Continue',
  retry: 'Retry',
  again: 'Run again',
  fix: 'Fix and recheck',
  anyway: 'Move on anyway',
  these: 'Run these',
}

// How addStep's answer reads when the step went in
export const isAdded = said => / added as a (check|move)$/.test(said)

// ---------- sending ----------

// A montage check says how the montage moves before it starts, so a video records from the first
// call of the montage tool
export async function motionFor($, step) {
  if (isMontage(step)) await updateView($, v => ({ ...v, motion: motionOf(step) }))
}

// The plan limit a step would run past, unless the person already went past that one. `label` is
// null for work, which has no price
export async function limitAhead($, line, label = null, running = 1) {
  const over = overLimit(await readBudget($), { label, running, now: Date.now() })
  return over && !isPassed(line, over) ? over : null
}

// What a move ahead of the work is told, since the work itself hasn't been sent yet
const ABOUT_MAX = 1000
function aboutWork(line) {
  const said = [line.pendingWork, ...line.pieces.filter(p => !FINISHED.has(p.state)).map(p => p.text)].filter(Boolean)
  return said.length ? `The work this comes before, so you know what it's for. Don't start it yet: ${said.map(t => `"${t.slice(0, ABOUT_MAX)}"`).join('; ')}` : ''
}

async function send($, step) {
  await motionFor($, step)
  const line = await readLine($)
  const place = step.before ? aboutWork(line) : await placeWords($)
  const { merge } = line
  await updateLine($, l => ({ ...patchStep(l, step.id, { state: 'run', turnId: null, ended: false, sentAt: Date.now() }), go: false, waiting: null, error: null, sent: step.id, merge: step.command ? l.merge : null }))
  try {
    // What the pieces reported rides on the first prompt check after them; a command can't carry it
    await sendText($, merge && !step.command ? `${merge}\n\n${outgoing(step)}` : outgoing(step), place)
  } catch (err) {
    await updateLine($, l => pause(patchStep(l, step.id, { state: 'next' }), 'failed', `${step.label} didn't send: ${err.message}`))
  }
}

// The work goes out with what's lined up after it, since a prompt a mod sends carries no context beside it. A
// command hears it in the prompt.submit hook
async function workOut($, text) {
  await sendText($, text, text.startsWith('/') ? '' : workHint(await readLine($)))
}

// The work, once the moves lined up before it have run
async function sendWork($, text) {
  await startPlace($)
  await updateLine($, l => ({ ...l, phase: 'work', pendingWork: null, waiting: null, go: false, sent: null }))
  try {
    await workOut($, text)
  } catch (err) {
    await updateLine($, l => pause({ ...l, pendingWork: text, phase: 'checks' }, 'failed', `The work didn't send: ${err.message}`))
  }
}

// Notes how the code looks before any check touches it. Also for a line that's stopped, before the person's own
// turn changes something
export async function noteBase($) {
  const line = await readLine($)
  // Until the checkout is settled, this could be a look at the wrong one
  if (line.base || line.phase !== 'checks' || line.pendingWork || !(await readPlace($)).isSettled) return
  const now = await lookNow($)
  if (now) await updateLine($, l => (l.base ? l : { ...l, base: now.mark, seen: { mark: now.mark, head: now.head } }))
}

// A step ended, or a turn that wasn't one while the line stands: housekeeping goes back on the line when
// the code isn't what it last saw. Only git is asked
async function bringBack($, step = null) {
  const now = (await readPlace($)).isSettled ? await lookNow($).catch(() => null) : null
  if (!now) return
  if (step) await updateLine($, l => ({ ...patchStep(l, step.id, { mark: now.mark }), ...(isBoundary(step) ? { base: now.mark, seen: { mark: now.mark, head: now.head } } : {}) }))
  if (step && isBoundary(step)) return
  const kits = await readKits($)
  const move = findMove(kits, CLOSER)
  await updateLine($, l => lineUpAgain(l, move && stepFromMove(move), now, !step))
}

async function sendNext($) {
  const line = await readLine($)
  const next = upNext(line)
  if (line.pendingWork && (!next || !next.before)) {
    const over = await limitAhead($, line)
    if (over) return void (await updateLine($, l => pauseAtLimit(l, over)))
    return sendWork($, line.pendingWork)
  }
  // The pieces, once the moves lined up before them have run
  if (piecesWait(line) && (!next || !next.before)) {
    await startPlace($)
    await updateLine($, l => ({ ...l, phase: 'work', forking: true, waiting: null, go: false, sent: null }))
    return spawnReady($)
  }
  // A check that left a problem open stops the line right there, whatever comes next. Only the person can say
  // whether it's fixed first or let through
  if (findingsOf(line, next?.id).length) return void (await updateLine($, l => pause(l, 'found')))
  if (!next) {
    await updateLine($, l => ({ ...l, phase: 'done', waiting: null, sent: null }))
    $.ui.status(undefined)
    $.ui.toast('Trellis: checks done')
    return
  }
  // Nothing after the work runs until it's settled which checkout the work is in
  if (!next.before) await settlePlace($)
  if (!next.before) await noteBase($)
  // Claude saying it's done isn't the person saying so. They see what's suggested, and nothing runs
  // until they pick. A step that waits for them anyway is stop enough
  if (line.isUnconfirmed && !next.before && !isSuggested(next)) return void (await updateLine($, l => (next.hold ? pause({ ...l, isUnconfirmed: false }, 'hold') : pause(l, 'pick'))))
  if (next.hold && !line.go) return void (await updateLine($, l => pause(l, 'hold')))
  // Pick reviews is never sent: it becomes the passes due and the lanes' other suggestions
  if (isSuggested(next)) return expand($, next)
  if (isPipeline(next)) return startPipeline($, next)
  if (!filled(next)) return void (await updateLine($, l => pause(l, 'fill')))
  const over = await limitAhead($, line, next.label)
  if (over) return void (await updateLine($, l => pauseAtLimit(l, over)))
  await send($, next)
}

// Stops the line on a step that couldn't do its part, with nothing after it run
async function stopAt($, step, why) {
  await updateLine($, l => pause(patchStep(l, step.id, { state: 'failed' }), 'failed', why))
}

async function expand($, step) {
  let made
  let left
  try {
    ;({ steps: made, left } = await suggestedSteps($))
  } catch (err) {
    return stopAt($, step, `Couldn't work out the passes: ${err.message}`)
  }
  const line = await readLine($)
  const room = STEPS_MAX - line.steps.length
  if (made.length > room) return stopAt($, step, `${made.length} checks are due and the line has room for ${room}. Remove some steps, then retry`)
  const isAuto = optionOf(step) === AUTO
  await updateLine($, l => ({ ...(isAuto ? joinPicks : x => x)(expandSuggested(l, step.id, made, left)), go: false, isUnconfirmed: l.isUnconfirmed && !isAuto }))
  if (!isAuto && (made.length || line.isUnconfirmed)) return void (await updateLine($, l => pause(l, 'pick')))
  return sendNext($)
}

// Whether an answer ends on a question
const isAsking = answer => /\?[\s*_"')\]]*$/.test(String(answer ?? '').trim())

// Whether the checkout is on another commit than when the line last looked
async function hasMoved($, line) {
  const now = line.seen ? await lookNow($).catch(() => null) : null
  return !!now && now.head !== line.seen.head
}

// One advance at a time: a turn ending while a press lands would otherwise send a check twice
let advancing = Promise.resolve()

export function advance($, ended = null) {
  const step = advancing.then(() => advanceOnce($, ended)).catch(err => stopped($, err)).then(() => quietStatus($))
  advancing = step.catch(() => undefined)
  return advancing
}

// The status line names the step that's running. One that's over is said on its own row, and only there
async function quietStatus($) {
  const line = await readLine($)
  if (line.phase === 'checks' && !current(line)) $.ui.status(undefined)
}

// A push or a commit that failed can go through some other way: by hand, from another session, or by Claude once the
// person has had a word. Git knows, so nobody has to say
async function settleFailed($, line) {
  const step = line.waiting === 'failed' && line.steps.find(s => s.state === 'failed' && !s.piece)
  if (!step) return line
  const note = isPush(step) && (await isPushed($)) ? 'Pushed' : isCommit(step) && (await hasMoved($, line)) ? 'Committed' : ''
  if (note) await updateLine($, l => wentThrough(l, step, note))
  return readLine($)
}

// Claude's turn ended after it started on the open problems. It's asked once what's left of them, and with no answer
// they stand as they were found
async function askIfFixed($, line, ended) {
  if (!line.fixingAt || !ended) return
  if (ended.reason === 'answer' && (await hasJobSince($, line.fixingAt))) return
  if (ended.reason !== 'answer' || line.isFixAsked) return void (await updateLine($, stopFixing))
  await updateLine($, l => ({ ...l, isFixAsked: true }))
  const open = openProblems(line).map(s => `${s.label}: ${s.verdict.note || 'something is left'}`).join('; ')
  $.clock.after(0, () => void untilIdle($).then(() => $.prompt.submit({ text: `The reviews left these for the person: ${open}. If every one is fixed, call ${DONE_TOOL} now with verdict "pass" and add nothing. If you're still on them, say so in one line and carry on. If you're stopping with some left, call it with verdict "found" and what's left in note.` })).catch(() => undefined))
}

// Claude's turn ended on work that changed something, with steps waiting and no word on whether it's finished. It
// may never have heard about the steps, when they were lined up after the work began, so it's asked. Once for
// each thing the person says, since it can also be waiting on them
async function askIfDone($, line, ended) {
  if (ended?.reason !== 'answer' || line.wasAsked || line.pieces.length || !mainSteps(line).some(s => !s.before && s.state === 'next')) return
  if (!Object.values((await readPlace($)).seen).some(s => s.ran || s.edited.length)) return
  await updateLine($, l => ({ ...l, wasAsked: true }))
  $.clock.after(0, () => void untilIdle($).then(() => $.prompt.submit({ text: `Steps are lined up to run after this work, and they wait until you say it's finished. If it is, call ${DONE_TOOL} now and add nothing. If something is left or you're waiting on the person, say what in one line and don't call it.` })).catch(() => undefined))
}

// The line couldn't move on. It stops where it is and says so, with Retry, instead of sitting there looking busy
async function stopped($, err) {
  $.ui.log(`Trellis: the line: ${err.message}`, { to: 'debug' })
  await updateLine($, l => (l.phase === 'checks' && !current(l) ? pause(l, 'failed', `Trellis couldn't go on: ${err.message}`) : l))
  await publish($)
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
    line = { ...startChecks(line), merge: mergeNote(line), isUnconfirmed: true }
    await updateLine($, () => line)
    if (line.phase === 'checks') await sendNext($)
    return publish($)
  }
  if (line.phase === 'work') {
    if (!line.ending) {
      await askIfDone($, line, ended)
      return publish($)
    }
    line = startChecks(line)
    await updateLine($, () => line)
    if (line.phase === 'checks') await sendNext($)
    return publish($)
  }
  if (line.phase !== 'checks') return publish($)
  line = await settleFailed($, line)
  const step = current(line)
  const own = step && ended && isTurnOf(line, step, ended.turnId)
  // What it was waiting on came back during somebody else's turn, so nothing would bring the step back
  if (step?.isParked && !own && ended && !step.ended && !(await hasJobSince($, step.sentAt))) {
    await updateLine($, l => patchStep(l, step.id, { isParked: false }))
    await sendText($, `What you left running for ${step.label} is back. Finish that now: read what came of it, fix what it shows, and report.${callsDone(step) ? ` Then call ${DONE_TOOL}.` : ''}`)
    return publish($)
  }
  if (step) {
    if (own && !step.ended) {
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
      // It left something running that it's waiting on, and its notice brings the step back
      if (await hasJobSince($, step.sentAt)) {
        await updateLine($, l => patchStep(l, step.id, { turnId: null, isParked: true }))
        return publish($)
      }
      if (!callsDone(step)) {
        // A command that isn't told to call done is done at a clean end, and a check passes there
        step.ended = true
        if (kindOf(step) === 'check' && !step.verdict) step.verdict = { found: false, note: '', anyway: false }
      } else if (step.turnId !== ended.turnId || isAsking(ended.answer) || (isCommit(step) && !(await hasMoved($, line)))) {
        // Claude asked the person something, or there's no commit yet, so the step waits for them. So does one whose
        // own turn hasn't been seen to start, since this can be the end of the one before it
        if (line.waiting !== 'open') await updateLine($, l => pause(l, 'open'))
        return publish($)
      } else {
        // It's over and Claude never said how it went. That's Trellis's paperwork and nobody else's, so the line goes
        // on and the step says so
        step.ended = true
        step.verdict ??= { ...noted('Finished without saying how it went'), found: false }
      }
    }
    if (!step.ended) return publish($)
    if (own && kindOf(step) === 'check' && step.verdict && ended.answer) step.verdict = { ...step.verdict, report: reportOf(ended.answer) }
    await updateLine($, l => patchStep(l, step.id, { state: endOf(step.verdict), endedAt: Date.now(), ended: false, turnId: null, verdict: step.verdict ?? l.steps.find(x => x.id === step.id)?.verdict ?? null }))
    if (isMontage(step)) await afterMontage($, step)
    if (!step.before && !step.piece) await bringBack($, step)
  }
  // The person's own turn can have changed the code, also when they've pressed Continue since
  if (ended && !own && !step) await bringBack($)
  line = await readLine($)
  // Claude marked the step done and the person stopped the turn after it: the line stops too. A step
  // the person marked done themselves goes on, since stopping Claude is how they move past it
  if (own && ended.reason === 'aborted' && step.endedBy === 'claude' && (upNext(line) || line.pendingWork || piecesWait(line))) {
    await updateLine($, l => pause(l, 'you'))
    return publish($)
  }
  if (line.waiting && line.waiting !== 'open') {
    if (!step) await askIfFixed($, line, ended)
    if (unstick(line) !== line) await updateLine($, unstick)
    return publish($)
  }
  await sendNext($)
  return publish($)
}

// Advance outside whatever hook is running: a submit from a command.run or tool.run hook would
// wait on the turn that hook holds
export function kick($) {
  $.clock.after(0, () => void advance($))
}

// Work typed into the conversation starts right away, so Claude runs the moves lined up before it. Whether
// a prompt is the work or a question is Claude's to tell
export function aheadHint(line) {
  const ahead = movesAhead(line)
  if (!ahead.length) return ''
  const how = s => (s.command ? `run the ${s.command} skill with the Skill tool` : resolved(s))
  const stop = s => (!filled(s) ? ` Ask the person what goes in {${blanksOf(s.text).find(b => !s.fills[b])}} first.` : s.hold ? ' Ask the person before you start this one.' : '')
  return [
    'Trellis: the person lined these up to run before the work. If this prompt starts the work, do them first, in order. If it only asks something, leave them.',
    ...ahead.map((s, i) => `${i + 1}. ${s.label} (step "${s.id}"): ${how(s)}${stop(s)}`),
    `After each one, call ${DONE_TOOL} with its step and what happened in note, in ten words or fewer, like "Made ../shop-cart". If there was nothing to do because it was already done, use verdict "skipped" and say why, like "Existing worktree used, ../shop-cart". If one doesn't go through, use verdict "found" with the reason, and ask the person before you start the work. Don't split the work before they're done.`,
  ].join('\n')
}

// Claude ran a move that was lined up before work typed into the conversation
async function aheadDone($, line, id, said) {
  const step = mainSteps(line).find(s => s.id === id && s.before && (s.state === 'next' || s.state === 'failed'))
  if (!step || line.phase !== 'work') return 'That step is not waiting to run before the work. Nothing was marked.'
  const failed = said.verdict === 'found'
  const note = noteOf(said) || (failed ? "It didn't go through" : '')
  const verdict = failed ? noted(note) : movedOn(said, note)
  await updateLine($, l => patchStep(l, id, { state: failed ? 'failed' : endOf(verdict), verdict }))
  void publish($)
  if (failed) return `Marked as not done. Ask the person before you start the work.`
  const next = movesAhead(await readLine($))[0]
  if (!next) await startPlace($)
  return next ? `Marked done. Next: ${next.label} (step "${next.id}").` : 'Marked done. That was the last one, so start the work.'
}

export function workHint(line) {
  const after = mainSteps(line).filter(s => !s.before)
  if (!after.length) return ''
  return [
    'Trellis: this session has moves and checks lined up after the work:',
    after.map((s, i) => `${i + 1}. ${s.label}`).join('; '),
    `They aren't part of what was asked. Trellis sends you each one when its turn comes, so don't run any of them yourself. When the work the person asked for is finished, call ${DONE_TOOL}.`,
    'Don\'t call it for a question, a plan, or work that is still open.',
  ].join(' ')
}

// A line kept from an older Trellis can wait on `place`, which nothing answers, so it goes on once nothing runs
export async function dropPlaceAsk($) {
  await updateLine($, l => ({ ...l, waiting: null }))
  kick($)
}

// A session that ended in the middle of a step comes back with nothing running it. The step goes back to
// waiting and the line stops there, so Continue can run it. One that was already marked done moves on
export async function resumeStep($) {
  const line = await readLine($)
  const step = line.phase === 'checks' ? current(line) : null
  // It ended between two steps, where nothing would send the next one
  if (!step && line.phase === 'checks' && !line.waiting) return void (upNext(line) || line.pendingWork ? await updateLine($, l => pause(l, 'stopped')) : kick($))
  if (!step || isPipeline(step)) return
  if (step.ended) return void kick($)
  await updateLine($, l => pause(patchStep(l, step.id, { state: 'next', turnId: null }), 'stopped'))
}

// ---------- what changes the line ----------

// The person's Done, Next, or Claude's done tool
export async function done($, by, said = {}) {
  const line = await readLine($)
  if (by === 'claude' && said.step && said.step !== current(line)?.id) return aheadDone($, line, String(said.step), said)
  // Nothing runs while the person picks, and going on is their yes
  if (line.waiting === 'pick') {
    if (by === 'claude') return 'Already marked done. The person picks what runs next, so there is nothing to do.'
    await run($)
    return 'Running what you picked'
  }
  // Claude can't pass it: the answer is the host's
  if (by === 'claude' && line.phase === 'checks' && current(line) && isPipeline(current(line))) return 'The pipeline is still running, and Trellis is waiting for it. Nothing to mark.'
  const failed = by === 'claude' && said.verdict === 'found'
  const note = noteOf(said)
  // A move that didn't happen stops the line before anything after it runs as if it had
  const stuck = failed && line.phase === 'checks' && current(line)
  if (stuck && kindOf(stuck) === 'move') {
    await updateLine($, l => pause(patchStep(l, stuck.id, { state: 'failed', ended: false, verdict: noted(note) }), 'failed', note || `${stuck.label} didn't go through`))
    void publish($)
    return 'Marked as not done. The line waits for the person. If it goes through later, call this again.'
  }
  // How the open problems came out
  const open = by === 'claude' && line.fixingAt ? openProblems(line) : []
  if (open.length) {
    await updateLine($, l => (failed ? { ...patchStep(stopFixing(l), open.at(-1).id, { verdict: { ...open.at(-1).verdict, note: note || open.at(-1).verdict.note } }), waiting: 'found' } : allFixed(l)))
    void publish($)
    return failed ? 'Marked as still open. The person chooses what happens next.' : 'Marked fixed. The person says when the line goes on, so there is nothing to do.'
  }
  // What failed went through after all
  const late = by === 'claude' && !failed && line.waiting === 'failed' && !current(line) && line.steps.find(s => s.state === 'failed' && !s.piece)
  if (late) {
    await updateLine($, l => wentThrough(l, late, note))
    if (!(await isBusy($))) kick($)
    else void publish($)
    return `${late.label} marked done.`
  }
  // Something run by hand while the work is still open says nothing about the work
  if (failed && line.phase !== 'checks') return 'Nothing in the line to mark. The work is still open.'
  if (line.phase === 'checks') {
    const step = current(line)
    const verdict = !step || by !== 'claude' ? null : kindOf(step) === 'check' ? { found: failed, note, anyway: false } : movedOn(said, note)
    await updateLine($, l => {
      let out = step ? patchStep(l, step.id, { ended: true, endedBy: by, ...(verdict ? { verdict } : {}) }) : by === 'you' ? { ...l, go: !!l.waiting } : l
      if (l.waiting === 'open' || by === 'you') out = { ...passLimit(out), waiting: null, error: null }
      return out
    })
  } else if (line.phase === 'done' && by === 'claude') {
    return 'Nothing is lined up'
  } else if (line.pieces.length) {
    if (line.forking) return 'The pieces are running. The checks start once every piece is in.'
    await updateLine($, sendPieces)
    kick($)
    return 'Work handed to the pieces. They start when this turn ends.'
  } else {
    await updateLine($, l => ({ ...l, phase: 'work', ending: true, isUnconfirmed: by === 'claude' }))
  }
  if (!(await isBusy($))) kick($)
  else void publish($)
  const after = await readLine($)
  if (line.phase === 'work' && !after.steps.length) return 'Work marked done. No checks are lined up.'
  if (failed) return 'Marked as found. The line stops here for the person, so end your turn by listing what is still wrong, one short line each.'
  return line.phase === 'checks' ? 'Check marked done. The next one runs when this turn ends.' : by === 'claude' ? 'Work marked done. The person picks what runs next, so end your turn with one line on what they have now.' : 'Work marked done. The checks run when this turn ends.'
}

async function skip($, id) {
  const before = await readLine($)
  const skipping = id ? before.steps.find(s => s.id === id) : current(before)
  if (skipping?.state === 'run') await endMotion($, skipping)
  await updateLine($, l => {
    const step = id ? l.steps.find(s => s.id === id) : current(l) || upNext(l)
    if (!step || step.state === 'done' || step.state === 'skipped') return l
    const out = patchStep(l, step.id, { state: 'skipped', ended: false, turnId: null, verdict: noted('You skipped it') })
    // Leaving one out says nothing about running the rest
    if (l.waiting === 'pick' || l.waiting === 'found') return unstick(out)
    return l.phase === 'checks' && (step.state === 'run' || l.waiting) ? { ...out, waiting: null, error: null, go: false } : out
  })
  kick($)
}

// The pieces go out, behind any move still waiting to run before them
function sendPieces(line) {
  const one = oneJob(line)
  if (one) return { ...startChecks(asWork({ ...line, phase: 'work' }, one)), phase: 'checks' }
  return movesAhead(line).length ? startChecks({ ...line, phase: 'work' }) : { ...line, phase: 'work', forking: true }
}

export async function run($) {
  const line = await readLine($)
  if (line.phase === 'work' && line.pieces.length) {
    if (line.waiting === 'limit' || line.pieces.some(p => p.state === 'held' || p.state === 'failed')) return goPieces($)
    await updateLine($, sendPieces)
    return kick($)
  }
  // Going on past an open problem is a press of its own
  if (line.waiting === 'found') return
  await updateLine($, before => {
    const was = before.waiting === 'pick' ? joinPicks(before) : before
    // Run again starts a finished line over
    const l = was.phase === 'done' ? reset(was) : was
    if (!l.steps.length && !l.pendingWork && !piecesWait(l)) return l
    let steps = l.steps
    if (l.waiting === 'failed' || l.waiting === 'stopped') steps = steps.map(s => (s.state === 'failed' || s.state === 'run' ? { ...s, state: 'next', ended: false, verdict: null } : s))
    // Continue on a step still running takes the pause back, and says nothing about the step after it
    const out = startChecks({ ...passLimit(l), steps, isUnconfirmed: false }, !!was.waiting && was.waiting !== 'pick' && !steps.some(s => !s.piece && s.state === 'run'))
    // Work still to be sent goes out even when the moves before it are gone
    return l.pendingWork ? { ...out, phase: 'checks' } : out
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
  if (piece && (piece.finished || FINISHED.has(piece.state))) return `Piece ${piece.label} is finished`
  if (isTooLong(raw.text)) return TOO_LONG
  const step = makeStep({ ...raw, piece: piece?.id || null })
  if (!step) return 'A check needs a prompt or a command'
  if (line.steps.length >= STEPS_MAX) return `A line holds ${STEPS_MAX} steps at most`
  let target = at.before ? line.steps.find(s => s.id === at.before) : null
  // The spot ran, or went, while the add was on its way: the step lands at the end of that group
  if (at.before && target?.state !== 'next') {
    at = { ahead: target ? !!target.before : at.ahead }
    const home = target?.piece ? line.pieces.find(p => p.id === target.piece) : null
    if (home && !home.finished && !FINISHED.has(home.state) && !step.piece) step.piece = home.id
    target = null
  }
  // A move that usually runs ahead of the work lands where it was added once the work has started
  const ahead = target ? !!target.before : at.ahead ?? (!!step.before && !workStarted(line))
  step.before = ahead
  if (ahead && !step.piece && workStarted(line)) return 'The work has already started, so nothing more goes ahead of it'
  await updateLine($, l => {
    const steps = at.before || at.ahead !== undefined ? insertStep(l, step, at.before || null, { piece: step.piece, before: at.ahead }).steps : placed(l.steps, step)
    return unstick({ ...l, steps, phase: l.phase === 'done' && !step.piece && !step.before ? 'checks' : l.phase })
  })
  kick($)
  return `${step.label} added as a ${step.kind}`
}

// A toolkit move onto the line. Moves repeat: a second housekeeping after a fix is the point
export async function addMoveStep($, move, piece = null, at = {}) {
  const said = await addStep($, { text: move.text, label: move.label, piece, hold: move.pause, kind: move.kind, edits: move.kind === 'move' && move.group !== 'Git', before: move.at === 'before' }, at)
  return notice($, said, isAdded(said) ? 'success' : 'critical')
}

export async function lineUpKit($, kit, piece = null) {
  const have = new Set((await readLine($)).steps.filter(s => (s.piece || null) === (piece || null)).map(s => s.text))
  let added = 0
  let left = 0
  for (const id of kit.checks) {
    const move = kit.moves.find(m => m.id === id)
    if (!move || have.has(move.text)) continue
    const step = stepFromMove(move)
    if (!step) continue
    step.piece = piece && (await readLine($)).pieces.some(p => p.id === piece) ? piece : null
    let fits = true
    await updateLine($, l => {
      fits = l.steps.length < STEPS_MAX
      return fits ? { ...l, steps: placed(l.steps, step), phase: l.phase === 'done' && !step.piece && !step.before ? 'checks' : l.phase } : l
    })
    if (fits) added++
    else left++
  }
  kick($)
  if (left) return `Added ${added} from ${kit.label}. ${left} didn't fit: a line holds ${STEPS_MAX} steps at most`
  return added ? `Added ${added} check${added === 1 ? '' : 's'} from ${kit.label}` : `${kit.label}'s defaults are already lined up`
}

// The repo's usual line, on an empty one, once a session. What it has already is the person's, and a line
// they cleared stays cleared
export async function lineUpRepo($, ways) {
  const { steps: have, pieces } = await readLine($)
  if (!ways.line.length || have.length || pieces.length || (await readView($)).isLined) return
  const { moves, unknown } = lineMoves(ways, await readKits($))
  const steps = moves.map(stepFromMove).filter(Boolean)
  await updateLine($, l => (l.steps.length || l.phase !== 'work' ? l : { ...l, steps }))
  await updateView($, v => ({ ...v, isLined: true }))
  if (unknown.length) $.ui.toast(`.trellis.json: no toolkit has ${unknown.map(id => `"${id}"`).join(' or ')}`)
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
    return unstick({ ...l, steps })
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
  await sendText($, text, await placeWords($))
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
  if (line.pieces.some(p => !FINISHED.has(p.state)) && !line.forking) {
    if (text) {
      const said = await addPiece($, { text, lanes })
      if (!added(said)) return refuse(said)
    }
    const { length } = (await readLine($)).pieces
    await run($)
    return notice($, length > 1 ? 'Lanes started' : 'Started', 'success')
  }
  if (!text) return refuse('Say what the work is')
  await updateLine($, l => ({ ...(l.phase === 'done' ? reset(l) : l), work: { text } }))
  if (mainSteps(await readLine($)).some(s => s.before && s.state === 'next')) {
    await updateLine($, l => ({ ...startChecks({ ...l, pendingWork: text }), phase: 'checks' }))
    kick($)
    return notice($, 'Started', 'success')
  }
  try {
    await workOut($, text)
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
    if (action === 'anyway' && line.waiting === 'failed') {
      await updateLine($, l => ({ ...leaveUnfixed(l), waiting: null, error: null }))
      return kick($)
    }
    const next = upNext(line)
    if (line.waiting !== 'found') return
    let full = false
    await updateLine($, l => {
      const after = action === 'fix' ? fixAndRecheck(l, next?.id) : runAnyway(l, next?.id)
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

// What came of adding words the person typed. A refusal hands them back to the box they were typed in
async function addSaid($, a, said) {
  if (isAdded(said)) return notice($, said, 'success')
  return notice($, said, 'critical', a.draft && a.text ? { key: String(a.draft), text: String(a.text) } : null)
}

export async function checksPress($, a) {
  switch (a.type) {
    case 'act': return act($, a.action, a.lineKey)
    case 'pause': return (await pressedOn($, a.lineKey)) && updateLine($, l => (l.waiting === 'pick' || l.waiting === 'found' ? l : pause(l, 'you')))
    case 'skip': return (await pressedOn($, a.lineKey)) && skip($, a.id || null)
    case 'add': {
      const said = await addStep($, { text: String(a.text || ''), piece: a.piece ? String(a.piece) : null, own: true })
      return addSaid($, a, said)
    }
    case 'insert': {
      const at = { before: a.before ? String(a.before) : null, ahead: a.ahead === undefined ? undefined : !!a.ahead }
      const said = await addStep($, { text: String(a.text || ''), piece: a.piece ? String(a.piece) : null, own: true }, at)
      return addSaid($, a, said)
    }
    case 'retext': {
      const step = (await readLine($)).steps.find(x => x.id === a.id)
      const next = isTooLong(a.text) ? null : retext(step, String(a.text || ''))
      if (!next) return notice($, !step?.own ? 'Only words you wrote can be changed' : step.state !== 'next' ? 'That step has already run' : isTooLong(a.text) ? TOO_LONG : 'That would run Trellis on itself, so it was kept as it was', 'critical', a.draft && a.text ? { key: String(a.draft), text: String(a.text) } : null)
      return updateLine($, l => unstick({ ...l, steps: l.steps.map(x => (x.id === step.id ? next : x)) }))
    }
    case 'pick': return updateLine($, l => togglePick(l, String(a.id || '')))
    case 'remove': return updateLine($, l => removeStep(l, a.id))
    case 'move': return moveStep($, a.id, a.by < 0 ? -1 : 1)
    case 'drop': return updateLine($, l => unstick(dropStep(l, String(a.id || ''), a.piece ? String(a.piece) : null, a.before ? String(a.before) : null)))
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
  noteFindings(line)
  const s = summary(line, await isAtWork($))
  return {
    summary: { ...s, actionLabel: s.action && ACTION_LABEL[s.action], pageLabel: s.pageAction && ACTION_LABEL[s.pageAction], alsoLabel: s.also && ACTION_LABEL[s.also] },
    due: await dueHere($).catch(() => []),
    doing: doingOf(line),
    updates: updatesOf(line),
    place: await placeSlice($),
    line: {
      phase: line.phase,
      waiting: line.waiting,
      // Claude was asked and said there's more to do, or it would have moved the line on
      isUnfinished: line.phase === 'work' && !!line.wasAsked,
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
