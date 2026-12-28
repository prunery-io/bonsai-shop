// The words the bar and the Work page show for where the line stands, and the press that moves it on.
// Pure, and tested without a session.

import { current, findingsOf, isCommit, kindOf, mainSteps, plural, upNext } from './line.mjs'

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

// The stops that say nothing while Claude is still going
const QUIET_WHILE_BUSY = new Set(['open', 'pick', 'hold', 'stopped', 'you', 'limit'])

// Where the line stands: `stage` and `note` in words, a tone, and the presses that fit. `action` is the
// bar's, `pageAction` and `also` the page's. A line can be held while Claude is on something else, and
// then nothing is waiting on the person yet
export function summary(line, isBusy = false) {
  const said = standing(line)
  if (!isBusy) return said
  if (line.fixingAt) return { stage: 'Fixing what it found', note: '', tone: 'info', action: null, pageAction: null }
  if (line.phase === 'work') return line.forking || line.waiting ? said : { ...said, action: null, pageAction: null }
  if (line.phase !== 'checks' || !QUIET_WHILE_BUSY.has(line.waiting)) return said
  const next = upNext(line)?.label
  return { stage: 'Working', note: line.waiting === 'you' || line.waiting === 'limit' ? 'Paused after this' : next ? `${next} waits for you after this` : '', tone: 'info', action: null, pageAction: null }
}

function standing(line) {
  if (line.waiting === 'limit' && line.phase !== 'done') {
    return { stage: 'Paused near your limit', note: line.limit.why, tone: 'warning', action: 'continue', pageAction: 'continue' }
  }
  const main = mainSteps(line)
  const total = main.length
  // A failed step is neither running nor waiting, and it's the one the stop is about
  const step = current(line) || (line.waiting === 'failed' && main.find(s => s.state === 'failed')) || upNext(line)
  if (line.phase === 'work' && line.pieces.length && !line.ending) return piecesSummary(line)
  if (line.phase === 'work') {
    if (line.ending) return { stage: 'Work', note: 'The line starts when this turn ends', tone: 'info', action: null, pageAction: null }
    const after = main.filter(s => !s.before)
    const count = kind => after.filter(s => kindOf(s) === kind).length
    const words = ['check', 'move'].filter(count).map(kind => plural(count(kind), kind)).join(' and ')
    return {
      stage: 'Work',
      note: words ? `${words} after the work` : 'Nothing lined up after the work',
      tone: 'neutral',
      // With the work under way there's one press, Done. Before any, Start runs the line on what's already here
      action: total && !line.work ? 'start' : 'done',
      pageAction: total && !line.work ? 'start' : null,
    }
  }
  if (line.phase === 'done') {
    const skipped = line.steps.filter(x => x.state === 'skipped').length
    return {
      stage: 'Done',
      note: total ? `${total - skipped} completed${skipped ? `, ${skipped} skipped` : ''}` : 'Nothing was lined up',
      tone: 'success',
      action: null,
      pageAction: total ? 'again' : null,
    }
  }
  // The work sent from the line waits behind its moves, so a stop there is about the work itself
  if (line.pendingWork && !step?.before) {
    if (line.waiting === 'failed') return { stage: "The work didn't send", note: line.error || '', tone: 'critical', action: 'retry', pageAction: 'retry' }
    if (line.waiting) return { stage: 'Work', note: 'Paused before the work', tone: 'warning', action: 'continue', pageAction: 'continue' }
    return { stage: 'Work', note: 'Starting', tone: 'info', action: null, pageAction: null }
  }
  if (line.waiting === 'pick') {
    return { stage: 'Pick what runs next', note: line.isUnconfirmed ? "Claude says it's done" : 'The reviews wait for you', tone: 'warning', action: 'these', pageAction: 'these' }
  }
  if (line.waiting === 'found') {
    const found = findingsOf(line, upNext(line)?.id)
    const stage = found.length > 1 ? `${found.length} checks need you` : `${found[0]?.label || 'A check'} needs you`
    return { stage, note: 'It has a question. Nothing else runs until you choose', tone: 'warning', action: 'fix', pageAction: 'fix', also: 'anyway' }
  }
  // Everything has run or been skipped, and Claude's turn isn't over yet
  if (!step) return { stage: 'Checks', note: 'Finishing up', tone: 'info', action: null, pageAction: null }
  // A move goes by its own name. Only checks are counted, among the checks
  const { label } = step
  const move = kindOf(step) === 'move'
  const checks = main.filter(s => kindOf(s) === 'check')
  const pos = checks.indexOf(step) + 1
  const of = move || !pos ? label : `Check ${pos} of ${checks.length}`
  const name = move || !pos ? label : `Check ${pos}`
  const said = (ofMove, ofCheck) => (move ? ofMove : ofCheck)
  switch (line.waiting) {
    case 'open': return { stage: of, note: isCommit(step) ? 'Not committed yet' : 'Claude has a question', tone: 'warning', action: 'next', pageAction: 'next' }
    case 'hold': return { stage: of, note: said('Waiting for you', `Held before ${label}`), tone: 'warning', action: 'continue', pageAction: 'continue' }
    case 'you': return { stage: of, note: said('Paused', `Paused before ${label}`), tone: 'warning', action: 'continue', pageAction: 'continue' }
    case 'fill': return { stage: of, note: said('Needs its blanks filled', `${label} needs its blanks filled`), tone: 'warning', action: null, pageAction: null }
    case 'failed': return { stage: `${name} failed`, note: line.error || label, tone: 'critical', action: 'retry', pageAction: 'retry', ...(step.repairs ? { also: 'anyway' } : {}) }
    case 'stopped': return { stage: `${name} stopped`, note: said('Interrupted', `${label} was interrupted`), tone: 'warning', action: 'continue', pageAction: 'continue' }
    default: return { stage: of, note: said('Running', label), tone: 'info', action: null, pageAction: null }
  }
}
