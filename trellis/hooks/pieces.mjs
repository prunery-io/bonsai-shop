// Pieces: the work split into parts that run at the same time, each as a background agent that
// does its part and then its own checks. Once every piece is in, the main line's checks run as
// usual. Pieces sharing a lane run one after another; a piece with no lanes waits on nobody.
//
// A piece agent never runs a check by itself. It calls the done tool, and the answer tells it
// what's next: a check, a stop where the person wants to look, or that it's finished. So a check
// added to a piece while it runs still gets run.

import {
  DONE_TOOL, FINISHED, TOO_LONG, endOf, isSettled, isTooLong, reset, movedOn, PIECES_MAX, STEPS_MAX, filled, findingsOf, isMontage, kindOf, mainSteps, makePiece, makeStep, movesAhead, noteOf, passMovesAhead, patchPiece, patchStep, pieceSteps, resolved, pieceOfAgent,
} from './line.mjs'
import { passLimit, pauseAtLimit } from './limits.mjs'
import { readLine, updateLine } from './state.mjs'
import { lanesFromWords, rulesOf } from './repo.mjs'
import { routeText } from './steps.mjs'
import { kick, limitAhead, motionFor } from './checks.mjs'
import { pieceWords } from './place.mjs'
import { afterMontage, endMotion } from './montage.mjs'
import { labelOf } from './lanes.mjs'

const LETTERS = 'ABCD'
const REPORT_MAX = 2000

export const SPLIT_TOOL = {
  name: 'split',
  description: [
    `Splits the work into 2 to ${PIECES_MAX} pieces that background agents run at once.`,
    'For several separate changes in different parts of the code, before starting any.',
    "Each piece gets a label, its agent's full prompt, its lanes (pieces sharing one take turns) and any checks only it needs, as a /command or plain words.",
    "Then end your turn. The pieces start by themselves, so don't do their work.",
  ].join(' '),
  inputSchema: {
    type: 'object',
    properties: {
      pieces: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            prompt: { type: 'string' },
            lanes: { type: 'array', items: { type: 'string' } },
            checks: { type: 'array', items: { type: 'string' } },
          },
          required: ['label', 'prompt'],
        },
      },
    },
    required: ['pieces'],
  },
  isDeferred: false,
}

const letterOf = (line, id) => LETTERS[line.pieces.findIndex(p => p.id === id)] || '?'
const clash = (a, b) => a.lanes.some(l => b.lanes.includes(l))

// The earlier piece this one waits on: it shares a lane and isn't in yet
function blockerOf(line, piece) {
  for (const p of line.pieces) {
    if (p.id === piece.id) return null
    if (!FINISHED.has(p.state) && clash(p, piece)) return p
  }
  return null
}


// The piece an agent's done call is for: known by its agent id, or by the piece id its prompt
// gave it, which ties a running piece the spawn didn't name an agent for to the agent calling
export async function pieceFor($, agentId, pieceId) {
  const line = await readLine($)
  const known = pieceOfAgent(line, agentId)
  if (known) return known
  const p = line.pieces.find(x => x.id === pieceId && x.state === 'run' && !x.agentId)
  if (!p) return null
  await updateLine($, l => patchPiece(l, p.id, { agentId }))
  return { ...p, agentId }
}

// ---------- making pieces ----------

// How addPiece's answer ends when the piece went in
export const PIECE_ADDED = ' added'

// The phase and the count are checked inside the update, so two presses at once can't both take
// the last place or the same letter
export async function addPiece($, raw) {
  if (isTooLong(raw.text)) return TOO_LONG
  const piece = makePiece({ ...raw, own: true, lanes: await lanesFromWords($, (raw.lanes || []).join(' ')) })
  if (!piece) return 'A piece needs to say what it does'
  let said = ''
  await updateLine($, was => {
    const l = was.phase === 'done' && !was.pieces.some(p => p.state === 'next') ? reset(was) : was
    if (l.phase === 'checks') {
      said = 'The checks are running. Add pieces once they finish'
      return l
    }
    if (l.pieces.length >= PIECES_MAX) {
      said = `Work splits into ${PIECES_MAX} pieces at most`
      return l
    }
    said = `Piece ${LETTERS[l.pieces.length]}${PIECE_ADDED}`
    return { ...l, pieces: [...l.pieces, piece] }
  })
  kick($)
  return said
}

// Claude's split: the pieces and their own checks, started when the turn ends
export async function splitTool($, input) {
  const raw = Array.isArray(input.pieces) ? input.pieces : []
  if (raw.length < 2) return 'A split needs at least two pieces. One piece is just the work: do it.'
  if (raw.length > PIECES_MAX) return `Split into ${PIECES_MAX} pieces at most`
  const line = await readLine($)
  if (line.phase === 'checks') return 'Checks are running on this session. Split once they finish'
  if (line.forking) return 'Pieces are already running'
  const ahead = line.phase === 'work' ? movesAhead(line) : []
  if (ahead.length) return `Nothing was split. The person lined these up to run before the work, so do them first and call ${DONE_TOOL} with each one's step: ${ahead.map(s => `${s.label} (step "${s.id}")`).join('; ')}`
  const lined = line.pieces.filter(p => p.own && p.state === 'next')
  if (lined.length) return `The person already lined up ${lined.map(p => `${letterOf(line, p.id)}. ${p.label}`).join('; ')}. A split would replace that, so nothing was split. Do this work without splitting it.`
  const pieces = []
  const steps = []
  for (const p of raw) {
    const lanes = await lanesFromWords($, (Array.isArray(p.lanes) ? p.lanes : []).join(' '))
    const piece = makePiece({ label: p.label, text: p.prompt, lanes })
    if (!piece) return `Piece "${p.label || '?'}" needs a prompt`
    if (isTooLong(p.prompt)) return `Nothing was split. Piece "${p.label}": ${TOO_LONG}`
    pieces.push(piece)
    for (const text of p.checks || []) {
      const step = makeStep({ text, piece: piece.id })
      if (step) steps.push(step)
    }
  }
  const kept = line.phase === 'done' ? [] : line.steps.filter(s => !s.piece)
  if (kept.length + steps.length > STEPS_MAX) return `A line holds ${STEPS_MAX} checks at most`
  // The main line's checks stay; they run once every piece is in
  await updateLine($, l => ({
    ...l,
    phase: 'work',
    waiting: null,
    error: null,
    ending: false,
    pieces,
    forking: true,
    merge: null,
    // A move made before the work stays done: the branch is already there
    steps: [...kept.map(s => (s.before ? s : { ...s, state: 'next', ended: false, turnId: null, verdict: null })), ...steps],
  }))
  const r = await rulesOf($)
  return [
    `Split into ${pieces.length} pieces:`,
    ...pieces.map((p, i) => `${LETTERS[i]}. ${p.label}${p.lanes.length ? ` (${p.lanes.map(id => labelOf(r, id)).join(', ')})` : ''}`),
    'They start when this turn ends. End it now in one line.',
  ].join('\n')
}

// ---------- running them ----------

async function promptFor($, line, piece) {
  const r = await rulesOf($)
  const others = line.pieces.filter(p => p.id !== piece.id).map(p => `${letterOf(line, p.id)}. ${p.label}`)
  const lanes = piece.lanes.map(id => labelOf(r, id)).join(', ')
  const made = mainSteps(line).filter(s => s.before && isSettled(s)).map(s => `- ${s.label}${s.verdict?.note ? `: ${s.verdict.note}` : ''}`)
  return [
    `Trellis piece ${letterOf(line, piece.id)}: ${piece.label}`,
    '',
    piece.text,
    '',
    `You are one piece of a larger change. Other pieces run at the same time in the same working tree${others.length ? ` (${others.join('; ')})` : ''}.`,
    made.length ? `These ran before the work:\n${made.join('\n')}\nWhen one made a worktree or a folder for the work, do yours there.` : '',
    lanes ? `Stay in your lanes (${lanes}) and leave other files to the other pieces.` : 'Leave files outside your piece to the other pieces.',
    "Never revert a change you didn't make, and don't commit or push.",
    `When the work is finished, call ${DONE_TOOL} with piece "${piece.id}". Its answer says what to do next: a check to run, a stop, or that you're done.`,
  ].filter((part, i) => part || i < 4).join('\n')
}

async function spawn($, id, extra = '') {
  const line = await readLine($)
  const piece = line.pieces.find(p => p.id === id)
  if (!piece) return
  await updateLine($, l => patchPiece(l, id, { state: 'run', item: 'work', finished: false, error: '', agentId: null, limit: null }))
  let started
  try {
    started = await $.agent.spawn({ prompt: `${await promptFor($, line, piece)}${extra}`, description: `Piece ${letterOf(line, id)}: ${piece.label}`, subagentType: 'general-purpose' })
  } catch (err) {
    started = { deny: err.message }
  }
  if (started.deny) {
    await updateLine($, l => patchPiece(l, id, { state: 'failed', item: null, error: `Didn't start: ${started.deny}` }))
    return
  }
  if (started.agentId) await updateLine($, l => patchPiece(l, id, { agentId: started.agentId }))
}

const canStart = (line, p) => p.state === 'next' && !p.hold && !blockerOf(line, p)

// Starts every piece that isn't held and waits on nobody, unless a plan limit is nearly out
export async function spawnReady($) {
  const line = await readLine($)
  if (line.waiting === 'limit' || !line.pieces.some(p => canStart(line, p))) return
  const over = await limitAhead($, line)
  if (over) return void (await updateLine($, l => pauseAtLimit(l, over)))
  for (const { id } of line.pieces) {
    // Claimed as the line stands now: one held or removed while the piece before it was starting stays put
    let claimed = false
    await updateLine($, l => {
      const p = l.pieces.find(x => x.id === id)
      claimed = !!p && canStart(l, p)
      return claimed ? patchPiece(l, id, { state: 'run', item: 'work', agentId: null }) : l
    })
    if (claimed) await spawn($, id)
  }
}

// What a piece agent is told to run for a check
async function instructionOf($, step) {
  const to = await routeText($, resolved(step))
  if (to.prompt !== undefined) return to.prompt
  return `run the /${to.command} skill with the Skill tool${to.args ? `, with the arguments "${to.args}"` : ''}.`
}

const FINISH = "That was this piece's last check. End your turn with a short report: what changed, file by file, and what the checks found."
const STOP = 'Stop here: the person wants to look before the next check. End your turn with two lines on where this piece stands.'
const STOP_AT_LIMIT = "Stop here: the plan's usage limit is nearly out. End your turn with two lines on where this piece stands."

// The piece's next item: a check to run, a stop, or the finish
async function nextFor($, id) {
  const line = await readLine($)
  const piece = line.pieces.find(p => p.id === id)
  if (!piece) return FINISH
  const step = pieceSteps(line, id).find(s => s.state === 'next')
  if (!step) {
    await updateLine($, l => patchPiece(l, id, { item: null, finished: true }))
    return FINISH
  }
  // A problem one of its checks left open stops the piece there, as on the main line. Continue on the held
  // piece is the person running it anyway
  const found = findingsOf(line, step.id)
  if (found.length && !piece.go) {
    const report = `${found[0].label} found ${found[0].verdict.note || 'a problem'}. ${step.label} waits for you.`
    await updateLine($, l => patchPiece(l, id, { item: null, state: 'held', isEnding: true, go: false, report }))
    return STOP
  }
  if ((step.hold && !piece.go) || !filled(step)) {
    await updateLine($, l => patchPiece(l, id, { item: null, state: 'held', isEnding: true, go: false }))
    return STOP
  }
  // The pieces draw on the same limit at the same time, so a check has to fit alongside theirs
  const over = piece.go ? null : await limitAhead($, line, step.label, line.pieces.filter(p => p.state === 'run').length)
  if (over) {
    await updateLine($, l => patchPiece(l, id, { item: null, state: 'held', isEnding: true, go: false, limit: over }))
    return STOP_AT_LIMIT
  }
  // Gone ahead past a finding: it stays on its check, marked as run anyway
  const waved = new Set(found.map(f => f.id))
  await updateLine($, l => patchPiece(patchStep({ ...l, steps: l.steps.map(x => (waved.has(x.id) ? { ...x, verdict: { ...x.verdict, anyway: true } } : x)) }, step.id, { state: 'run', sentAt: Date.now() }), id, { item: step.id, go: false }))
  await motionFor($, step)
  const verdict = kindOf(step) === 'check' ? ', with verdict "pass" when it came back clean or you fixed what it found, or "found" with the question in note for what you can\'t settle without the person' : ', with verdict "found" and the reason in note if it did not go through,'
  return `Next check for this piece: ${await instructionOf($, step)}\n${await pieceWords($, piece.agentId)}\nCall ${DONE_TOOL} with piece "${id}"${verdict} when it's finished.`
}

// The done tool, called by a piece agent: closes what it was on and answers what's next
export async function pieceDone($, piece, said = {}) {
  const line = await readLine($)
  const step = piece.item && piece.item !== 'work' ? line.steps.find(s => s.id === piece.item) : null
  // A move that didn't happen holds the piece in front of it, before anything after it runs as if it had
  if (step && kindOf(step) === 'move' && said.verdict === 'found') {
    const report = `${step.label} didn't go through${noteOf(said) ? `: ${noteOf(said)}` : ''}`
    await updateLine($, l => patchPiece(patchStep(l, step.id, { state: 'next' }), piece.id, { item: null, state: 'held', isEnding: true, go: false, report }))
    return STOP
  }
  if (step) {
    // A check's verdict, or a pass when the agent said nothing either way
    const verdict = kindOf(step) === 'check' ? { found: said.verdict === 'found', note: noteOf(said), anyway: false } : movedOn(said, noteOf(said))
    await updateLine($, l => patchStep(l, step.id, { state: endOf(verdict), verdict }))
    if (isMontage(step)) await afterMontage($, step)
  }
  return nextFor($, piece.id)
}

// A piece agent's turn ended: finished, stopped where it was told to, or cut short
export async function pieceEnded($, e) {
  const line = await readLine($)
  const piece = pieceOfAgent(line, e.agentId)
  if (!piece) return false
  const report = String(e.answer || '').trim().slice(0, REPORT_MAX)
  let stopped = null
  let isResuming = false
  await updateLine($, l => {
    stopped = null
    isResuming = false
    const p = l.pieces.find(x => x.id === piece.id)
    if (!p) return l
    if (p.finished) return patchPiece(l, p.id, { state: 'done', item: null, report })
    if (p.state === 'held') {
      isResuming = !!p.isResuming
      return patchPiece(l, p.id, { report, isEnding: false, isResuming: false })
    }
    // Stopped short: what it was on goes back to next, so a retry picks it up
    const back = p.item && p.item !== 'work' ? patchStep(l, p.item, { state: 'next' }) : l
    stopped = p.item && p.item !== 'work' ? l.steps.find(s => s.id === p.item) : null
    return patchPiece(back, p.id, { state: 'failed', report, error: e.reason === 'aborted' ? 'Stopped' : "Ended before it called done" })
  })
  if (stopped) await endMotion($, stopped)
  if (isResuming) await goPieces($, piece.id)
  return true
}

// The person's go on a held piece: it carries on in the same agent. The caller has already claimed it
async function carryOn($, id) {
  const text = await nextFor($, id)
  const piece = (await readLine($)).pieces.find(p => p.id === id)
  let sent
  try {
    sent = await $.session.send({ to: { agentId: piece.agentId }, text: `Carry on. ${text}` })
  } catch {
    sent = null
  }
  // An agent that can't be reached starts again, told the tree already holds its work
  if (!sent?.isDelivered) {
    await updateLine($, l => ({ ...l, steps: l.steps.map(s => (s.piece === id && s.state === 'run' ? { ...s, state: 'next', hold: false } : s)) }))
    await spawn($, id, '\n\nAn earlier run of this piece already did part of it; its changes are in the tree. Check them first.')
  }
}

async function retry($, id, piece) {
  const workDone = piece.item !== 'work' && piece.agentId
  await updateLine($, l => ({ ...l, steps: l.steps.map(s => (s.piece === id && s.state === 'failed' ? { ...s, state: 'next' } : s)) }))
  await spawn($, id, workDone ? '\n\nAn earlier run of this piece stopped partway; its changes are in the tree. Check them before you start.' : '')
}

// Continue on held pieces, Retry on failed ones; with an id, just that piece
export async function goPieces($, id = null) {
  // Claimed in one update, so a second press finds nothing left to start
  let claimed = []
  await updateLine($, l => {
    claimed = []
    const stopped = l.pieces.find(p => p.state === 'held' && p.limit && (!id || p.id === id))
    return {
      ...passLimit(l, stopped?.limit),
      pieces: l.pieces.map(p => {
        if (id && p.id !== id) return p
        // Its agent is still writing where it stands. It carries on once that turn is over
        if (p.state === 'held' && p.isEnding) return { ...p, isResuming: true }
        if (p.state === 'held') {
          claimed.push({ ...p })
          return { ...p, state: 'run', go: true, limit: null }
        }
        if (p.state === 'failed') {
          claimed.push({ ...p })
          return { ...p, state: 'run' }
        }
        if (p.state === 'next' && p.hold && id) return { ...p, hold: false }
        return p
      }),
    }
  })
  for (const p of claimed) {
    if (p.state === 'held') await carryOn($, p.id)
    else await retry($, p.id, p)
  }
  if (!(await readLine($)).forking) await updateLine($, l => ({ ...l, forking: l.pieces.length > 0 && l.phase === 'work' }))
  kick($)
}

export async function piecePress($, a) {
  const done = await piecePressed($, a)
  kick($)
  return done
}
async function piecePressed($, a) {
  switch (a.type) {
    case 'pieceRemove':
      return updateLine($, l => {
        const p = l.pieces.find(x => x.id === a.id)
        if (!p || p.state === 'run') return l
        const out = { ...l, pieces: l.pieces.filter(x => x.id !== p.id), steps: l.steps.filter(s => s.piece !== p.id) }
        return out.pieces.length ? out : { ...out, forking: false }
      })
    case 'pieceHold':
      return updateLine($, l => {
        const p = l.pieces.find(x => x.id === a.id)
        return p && p.state === 'next' ? patchPiece(l, p.id, { hold: !p.hold }) : l
      })
    case 'pieceGo':
      return goPieces($, String(a.id || ''))
    default:
      return undefined
  }
}

// A running piece whose agent the session no longer has, as after a restart, fails with a reason,
// so Retry can pick it up instead of the line waiting on it forever
export async function orphanedPieces($) {
  // The pieces are out, so a move still waiting ahead of them would never run
  await updateLine($, l => (l.forking && movesAhead(l).length ? passMovesAhead(l) : l))
  await updateLine($, l => (l.pieces.some(p => p.isEnding) ? { ...l, pieces: l.pieces.map(p => ({ ...p, isEnding: false, isResuming: false })) } : l))
  const line = await readLine($)
  if (!line.pieces.some(p => p.state === 'run')) return
  let live
  try {
    live = new Set((await $.agent.list()).map(x => x.id))
  } catch {
    return
  }
  await updateLine($, l => ({
    ...l,
    pieces: l.pieces.map(p => (p.state === 'run' && (!p.agentId || !live.has(p.agentId)) ? { ...p, state: 'failed', error: 'Its agent stopped with the session' } : p)),
    steps: l.steps.map(s => (s.piece && s.state === 'run' && l.pieces.some(p => p.id === s.piece && p.state === 'run' && (!p.agentId || !live.has(p.agentId))) ? { ...s, state: 'next' } : s)),
  }))
}

// How each piece reads on the page
export async function piecesSlice($, line) {
  const r = await rulesOf($)
  return line.pieces.map(p => {
    const blocker = p.state === 'next' && line.forking ? blockerOf(line, p) : null
    const status = {
      next: p.hold ? 'Held' : blocker ? `Waits on ${letterOf(line, blocker.id)}` : line.forking ? 'Starting' : 'Lined up',
      run: 'Running',
      held: p.limit ? 'Near your limit' : 'Waiting on you',
      done: 'Done',
      failed: 'Failed',
      skipped: 'Skipped',
    }[p.state]
    return {
      id: p.id,
      letter: letterOf(line, p.id),
      label: p.label,
      text: p.text,
      lanes: p.lanes.map(id => labelOf(r, id)).join(', '),
      state: p.state,
      status,
      isLast: p.finished,
      hold: p.hold,
      report: p.limit ? [p.limit.why, p.report].filter(Boolean).join('. ') : p.report,
      error: p.error,
    }
  })
}

// The main line's first check after the merge carries what each piece reported
export function mergeNote(line) {
  if (!line.pieces.length) return null
  return [
    'Trellis: every piece is in.',
    ...line.pieces.map(p => `- ${letterOf(line, p.id)}. ${p.label} (${p.state}): ${(p.report || p.error || 'no report').replace(/\s+/g, ' ').slice(0, 600)}`),
  ].join('\n')
}
