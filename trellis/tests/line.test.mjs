// The line's dropStep on its own: where a dragged check lands, and the drops it refuses
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { summary } from '../hooks/summary.mjs'
import { blankLine, dropStep, movedOn, noted, removeStep, unstick } from '../hooks/line.mjs'

const line = () => ({
  pieces: [{ id: 'A', state: 'run' }, { id: 'B', state: 'done' }],
  steps: [
    { id: 'a1', state: 'next', piece: 'A' },
    { id: 'm1', state: 'next', piece: null },
    { id: 'm2', state: 'next', piece: null },
    { id: 'm3', state: 'run', piece: null },
  ],
})
const order = l => l.steps.map(s => `${s.id}:${s.piece || '-'}`).join(' ')

test('A waiting check moves before another in its group', () => {
  assert.equal(order(dropStep(line(), 'm2', null, 'm1')), 'a1:A m2:- m1:- m3:-')
})

test('A check dropped on a piece goes to the end of that piece', () => {
  assert.equal(order(dropStep(line(), 'm1', 'A', null)), 'a1:A m1:A m2:- m3:-')
})

test('A check out of a piece onto the main line, before a check there', () => {
  assert.equal(order(dropStep(line(), 'a1', null, 'm2')), 'm1:- a1:- m2:- m3:-')
})

test('A finished piece, a running check and a missing one all leave the line as it was', () => {
  const l = line()
  assert.equal(dropStep(l, 'm1', 'B', null), l)
  assert.equal(dropStep(l, 'm3', null, 'm1'), l)
  assert.equal(dropStep(l, 'nope', null, null), l)
  assert.equal(dropStep(l, 'm1', 'gone', null), l)
})

test('A before in another group falls back to the end of the target group', () => {
  assert.equal(order(dropStep(line(), 'm2', 'A', 'm1')), 'a1:A m2:A m1:- m3:-')
})

test('A move marked pause comes onto the line paused, and one without runs straight through', async () => {
  const { kitFromJson } = await import('../hooks/kit-files.mjs')
  const { stepFromMove } = await import('../hooks/line.mjs')
  const kit = kitFromJson({ id: 'code', label: 'Code', moves: [{ id: 'push', label: 'Push', run: 'Push this branch', pause: true }, { id: 'sync', label: 'Sync', run: 'Sync this branch' }] }, 'org', null)
  assert.equal(stepFromMove(kit.moves[0]).hold, true)
  assert.equal(stepFromMove(kit.moves[1]).hold, false)
})

test('The built-in Code toolkit pauses before every git step that leaves the machine', async () => {
  const { readFileSync } = await import('node:fs')
  const code = JSON.parse(readFileSync(new URL('../toolkits/code.json', import.meta.url), 'utf8'))
  const move = id => code.moves.find(m => m.id === id)
  for (const id of ['commit', 'push', 'pr']) assert.equal(move(id).pause, true, id)
  for (const id of ['branch', 'sync', 'pr-status']) assert.ok(move(id) && !move(id).pause, id)
  for (const id of ['branch', 'sync', 'commit', 'push', 'pr', 'pr-status']) assert.ok(!code.checks.includes(id), id)
})

// ---------- moves and their checks ----------

import { stepsView, lineUpAgain, checksOf, findingsOf, fixAndRecheck, insertStep, makeStep, moveOf, reset, rowView, runAnyway, startChecks, expandSuggested, togglePick, reopened, goalFile, goalIn, withGoal, SUGGESTED, pause } from '../hooks/line.mjs'

const mk = (label, kind = 'check', extra = {}) => ({ ...makeStep({ label, text: label, kind }), ...extra })
const shipLine = () => {
  const steps = [mk('Branch', 'move', { before: true, state: 'done' }), mk('Housekeeping'), mk('Gates'), mk('Security'), mk('Commit', 'move'), mk('Push', 'move'), mk('Montage'), mk('PR', 'move')]
  return { pieces: [], steps }
}
const byLabel = (l, label) => l.steps.find(s => s.label === label)

test('A move\'s checks are the rows since the move before it, and a check knows the move it stands in front of', () => {
  const l = shipLine()
  assert.deepEqual(checksOf(l, byLabel(l, 'Commit').id).map(s => s.label), ['Housekeeping', 'Gates', 'Security'])
  assert.deepEqual(checksOf(l, byLabel(l, 'Push').id), [])
  assert.deepEqual(checksOf(l, byLabel(l, 'PR').id).map(s => s.label), ['Montage'])
  assert.equal(moveOf(l, byLabel(l, 'Gates').id).label, 'Commit')
  // The move before the work is in a group of its own, so the work's checks never count it
  assert.deepEqual(checksOf(l, byLabel(l, 'Branch').id), [])
})

test('A finding blocks its move, and the rest of the group still reads as passed or waiting', () => {
  let l = shipLine()
  const sec = byLabel(l, 'Security')
  l = { ...l, steps: l.steps.map(s => (s.label === 'Housekeeping' ? { ...s, state: 'done', verdict: { found: false, note: '' } } : s.id === sec.id ? { ...s, state: 'done', verdict: { found: true, note: 'Token in the log' } } : s)) }
  const commit = byLabel(l, 'Commit')
  assert.deepEqual(findingsOf(l, commit.id).map(s => s.label), ['Security'])
  assert.equal(rowView(l, commit).status, 'Blocked')
  assert.equal(rowView(l, byLabel(l, 'Housekeeping')).stem, 'pass')
  assert.equal(rowView(l, byLabel(l, 'Gates')).stem, 'wait')
  assert.equal(rowView(l, byLabel(l, 'Security')).stem, 'fail')
  assert.equal(rowView(l, byLabel(l, 'Push')).status, 'After Commit')
})

test('Fix and recheck puts a Fix and the check again after the finding, inside the same move\'s checks', () => {
  let l = shipLine()
  l = { ...l, steps: l.steps.map(s => (s.label === 'Security' ? { ...s, state: 'done', verdict: { found: true, note: 'Token in the log' } } : s)) }
  const commit = byLabel(l, 'Commit')
  const fixed = fixAndRecheck(l, commit.id)
  assert.deepEqual(fixed.steps.map(s => s.label), ['Branch', 'Housekeeping', 'Gates', 'Security', 'Fix', 'Security', 'Commit', 'Push', 'Montage', 'PR'])
  const fix = fixed.steps[4]
  assert.equal(fix.kind, 'move')
  assert.equal(fix.fills.problem, 'Token in the log')
  assert.ok(fix.repairs && fix.edits)
  assert.ok(fixed.steps[5].recheck)
  assert.deepEqual(findingsOf(fixed, commit.id), [])
  assert.equal(rowView(fixed, commit).status, 'After 4 checks')
  // Run anyway waves the finding through and keeps what it said
  const waved = runAnyway(l, commit.id)
  assert.deepEqual(findingsOf(waved, commit.id), [])
  assert.equal(byLabel(waved, 'Security').verdict.note, 'Token in the log')
})

test('A step inserts before a waiting row in its group, and never above one that already ran', () => {
  const l = shipLine()
  const added = insertStep(l, mk('Durability'), byLabel(l, 'Commit').id)
  assert.deepEqual(added.steps.map(s => s.label).slice(3, 6), ['Security', 'Durability', 'Commit'])
  assert.equal(insertStep(l, mk('Nope'), byLabel(l, 'Branch').id), l)
  const ahead = insertStep(l, mk('Sync', 'move'), null, { before: true })
  assert.deepEqual(ahead.steps.map(s => s.label).slice(0, 2), ['Branch', 'Sync'])
})

test('A move before the work stays done on a new round and is skipped once the work ran without it', () => {
  const l = { ...shipLine(), steps: [...shipLine().steps, mk('Sync', 'move', { before: true })] }
  const again = reset({ ...l, steps: l.steps.map(s => ({ ...s, state: 'done' })) })
  assert.equal(byLabel(again, 'Branch').state, 'done')
  assert.equal(byLabel(again, 'Commit').state, 'next')
  assert.equal(byLabel(startChecks(l), 'Sync').state, 'skipped')
})

test('The Code toolkit marks its moves, runs new branch and worktree ahead of the work, and tells commit what to want', async () => {
  const { readFileSync } = await import('node:fs')
  const code = JSON.parse(readFileSync(new URL('../toolkits/code.json', import.meta.url), 'utf8'))
  const move = id => code.moves.find(m => m.id === id)
  for (const id of ['branch', 'worktree', 'sync', 'commit', 'push', 'pr', 'fix', 'simplify']) assert.equal(move(id).kind, 'move', id)
  for (const id of ['gates', 'housekeeping', 'review', 'montage', 'pr-status']) assert.ok(!move(id).kind, id)
  for (const id of ['branch', 'worktree', 'sync']) assert.equal(move(id).at, 'before', id)
  assert.deepEqual(move('commit').wants, ['housekeeping'])
})

test('The work counts as started once it runs, and not while moves lined up before it still run', async () => {
  const { workStarted, blankLine } = await import('../hooks/line.mjs')
  assert.equal(workStarted(blankLine()), false)
  assert.equal(workStarted({ ...blankLine(), work: { text: 'Fix it' } }), true)
  assert.equal(workStarted({ ...blankLine(), work: { text: 'Fix it' }, pendingWork: 'Fix it', phase: 'checks' }), false)
  assert.equal(workStarted({ ...blankLine(), phase: 'checks' }), true)
})

test('A prompt splits at its blanks into text and what fills each one', async () => {
  const { partsOf } = await import('../hooks/line.mjs')
  assert.deepEqual(partsOf({ text: 'Fix this: {problem}. Then {next}', fills: { problem: 'the retry', next: '' } }), [
    { text: 'Fix this: ' }, { blank: 'problem', value: 'the retry' }, { text: '. Then ' }, { blank: 'next', value: '' },
  ])
})

test('Words the person wrote take new words while waiting, the name follows only when it was the old words, and a toolkit prompt or Trellis itself is refused', async () => {
  const { retext } = await import('../hooks/line.mjs')
  const typed = makeStep({ text: 'Do it', own: true })
  const moved = retext(typed, 'Do it properly, then run the gates')
  assert.equal(moved.text, 'Do it properly, then run the gates')
  assert.equal(moved.label, 'Do it properly, then run the gates')
  const named = makeStep({ label: 'Run the gates', text: 'Run lint', own: true })
  assert.equal(retext(named, 'Run lint and the tests').label, 'Run the gates')
  // A toolkit's words are its own
  assert.equal(retext(makeStep({ label: 'Commit', text: 'Commit this work.' }), 'x'), null)
  assert.equal(retext({ ...typed, state: 'done' }, 'x'), null)
  assert.equal(retext(typed, '/trellis run'), null)
})

test('The status names a move and counts only checks, and a work that never sent says so', () => {
  const check = over => ({ ...makeStep({ text: 'Run lint' }), label: 'Lint', ...over })
  const move = over => ({ ...makeStep({ text: 'Commit this work' }), label: 'Commit', kind: 'move', ...over })
  const at = (steps, over = {}) => { const s = summary({ ...blankLine(), phase: 'checks', steps, ...over }); return `${s.stage} | ${s.note}` }
  assert.equal(at([check({ state: 'done' }), check({ state: 'run' }), move()]), 'Check 2 of 2 | Lint')
  assert.equal(at([check({ state: 'done' }), move({ state: 'run' })]), 'Commit | Running')
  assert.equal(at([check({ state: 'done' }), move()], { waiting: 'hold' }), 'Commit | Waiting for you')
  assert.equal(at([check({ state: 'done' }), move()], { waiting: 'failed', error: 'No answer' }), 'Commit failed | No answer')
  assert.equal(at([check({ state: 'failed' }), check(), move()], { waiting: 'failed', error: 'No answer' }), 'Check 1 failed | No answer')
  assert.equal(at([move({ state: 'failed' }), check()], { waiting: 'failed', error: 'A hook refused' }), 'Commit failed | A hook refused')
  assert.equal(at([move({ label: 'New branch', before: true, state: 'run' }), check()], { pendingWork: 'Fix it' }), 'New branch | Running')
  assert.equal(at([check()], { pendingWork: 'Fix it', waiting: 'failed', error: 'No answer' }), "The work didn't send | No answer")
  assert.equal(at([check(), check(), move()], { phase: 'work' }), 'Work | 2 checks and 1 move after the work')
})

test('A move that runs ahead of the work goes where it was added once the work has started', () => {
  const branch = { ...makeStep({ text: 'Create a branch' }), id: 'b', kind: 'move', before: true }
  const line = { ...blankLine(), steps: [{ ...makeStep({ text: 'Run lint' }), id: 'l' }] }
  const at = l => insertStep(l, branch).steps.map(s => `${s.id}${s.before ? ' ahead' : ''}`)
  assert.deepEqual(at(line), ['b ahead', 'l'])
  assert.deepEqual(at({ ...line, work: { text: 'Fix it' } }), ['l', 'b'])
})

test('A stop for a blank goes when nothing next has one, and stays while something does', () => {
  const blank = makeStep({ text: 'Fix {problem}' })
  const plain = makeStep({ text: 'Run lint' })
  const at = steps => ({ ...blankLine(), phase: 'checks', waiting: 'fill', steps })
  assert.equal(unstick(at([blank, plain])).waiting, 'fill')
  assert.equal(unstick(at([plain, blank])).waiting, 'you')
  assert.equal(removeStep(at([blank, plain]), blank.id).waiting, 'you')
  assert.equal(removeStep(at([blank, plain]), plain.id).waiting, 'fill')
})

test('A check dropped before one that started since goes next after it', () => {
  const l = line()
  const states = { m1: 'run', m3: 'next' }
  const started = { ...l, steps: l.steps.map(s => ({ ...s, state: states[s.id] || s.state })) }
  assert.equal(order(dropStep(started, 'm3', null, 'm1')), 'a1:A m1:- m3:- m2:-')
})

test('A move that was already done stays settled into the next round, and one that was passed over runs again', () => {
  const move = (label, verdict) => ({ ...makeStep({ text: label, label, kind: 'move' }), before: true, state: 'skipped', verdict })
  const line = { ...blankLine(), phase: 'done', steps: [move('Used', movedOn({ verdict: 'skipped' }, 'Existing worktree used')), move('Passed', noted('You skipped it'))] }
  assert.deepEqual(reset(line).steps.map(s => [s.state, s.verdict?.note]), [['skipped', 'Existing worktree used'], ['next', undefined]])
})

test('A commit written in by hand waits for the person, as the toolkit one does', () => {
  assert.equal(makeStep({ text: '/trellis:commit' }).hold, true)
  assert.equal(makeStep({ text: '/trellis:open-pr', hold: false }).hold, false)
  assert.equal(makeStep({ text: '/lint' }).hold, false)
})

test('Housekeeping lines up again before Commit when a review changed the code, once, and brings nothing else with it', () => {
  const hk = () => makeStep({ text: '/shears:housekeeping', label: 'Housekeeping pass' })
  const gates = () => makeStep({ text: 'Run lint', label: 'Run the gates' })
  const did = (step, mark, more = {}) => ({ ...step, state: 'done', mark, ...more })
  const commit = makeStep({ text: '/trellis:commit', label: 'Commit' })
  const push = makeStep({ text: 'Push it', label: 'Push', kind: 'move' })
  const at = (...steps) => ({ ...blankLine(), phase: 'checks', base: 'a', steps })
  const now = (mark, head = 'h') => ({ mark, head, isClean: false })
  const names = (line, mark, isOutside) => lineUpAgain(line, hk(), mark && now(mark), isOutside).steps.map(s => s.label)
  const review = makeStep({ text: '/shears:paul-blart', label: 'Security pass' })
  // The review edited after housekeeping
  assert.deepEqual(names(at(did(hk(), 'a'), did(review, 'b'), commit, push), 'b'), ['Housekeeping pass', 'Security pass', 'Housekeeping again', 'Commit', 'Push'])
  // So did gates somebody added by hand, which don't come back themselves
  assert.deepEqual(names(at(did(hk(), 'a'), did(gates(), 'b'), commit), 'b'), ['Housekeeping pass', 'Run the gates', 'Housekeeping again', 'Commit'])
  // Nothing changed, or nobody can say
  for (const mark of ['a', null]) assert.equal(names(at(did(hk(), 'a'), did(gates(), 'a'), commit), mark).length, 3)
  // None was on the line, and a check edited
  assert.deepEqual(names(at(did(review, 'b'), commit), 'b'), ['Security pass', 'Housekeeping pass', 'Commit'])
  // Its own edits don't chase it
  const twice = at(did(hk(), 'b', { again: true, label: 'Housekeeping again' }), commit)
  assert.equal(names(twice, 'c').length, 2)
  // A change of the person's own brings it back in place of the last one, so the line doesn't grow
  const seen = { ...twice, seen: { mark: 'c', head: 'h' } }
  assert.deepEqual(names(seen, 'd', true), ['Housekeeping again', 'Commit'])
  assert.ok(lineUpAgain(seen, hk(), now('d'), true).steps[0].state === 'next')
  // A question that changed nothing brings nothing back, however the last checks left the code
  assert.equal(lineUpAgain(seen, hk(), now('c'), true).steps.filter(s => s.state === 'next').length, 1)
  // Neither does committing what passed by hand
  const byHand = lineUpAgain(seen, hk(), { mark: 'e', head: 'h2', isClean: true }, true)
  assert.deepEqual([byHand.steps.filter(s => s.state === 'next').length, byHand.base], [1, 'e'])
  // After the commit there's no round of checks left to redo
  assert.equal(names(at(did(hk(), 'a'), did(commit, 'z'), push), 'q', true).length, 3)
  // Skipped by the person stays skipped, brought back or not
  assert.equal(names(at({ ...hk(), state: 'skipped' }, did(review, 'b'), commit), 'b').length, 3)
  for (const state of ['skipped', 'failed']) assert.equal(names(at(did(hk(), 'a'), { ...hk(), again: true, state }, did(gates(), 'b'), commit), 'b').length, 4)
  // A full line still has room, and one a repo's toolkit made keeps its pause
  const full = at(did(hk(), 'a'), ...Array.from({ length: 14 }, (_, i) => did(makeStep({ text: `Look ${i}` }), 'b')), commit)
  assert.equal(names(full, 'b').length, 17)
  assert.equal(lineUpAgain(at(did(review, 'b'), commit), { ...hk(), hold: true }, now('b')).steps[1].hold, true)
  assert.equal(reset(lineUpAgain(at(did(hk(), 'a'), did(review, 'b'), commit), hk(), now('b'))).steps.length, 3)
})

test('A line held while Claude is on something else says Working, with nothing to press, until the turn is over', () => {
  const steps = [makeStep({ text: '/trellis:commit', label: 'Commit' })]
  for (const waiting of ['hold', 'stopped', 'open', 'you', 'limit']) {
    const line = { ...blankLine(), phase: 'checks', steps, waiting, limit: { why: 'Close' } }
    const busy = summary(line, true)
    assert.deepEqual([busy.stage, busy.tone, busy.action, busy.pageAction], ['Working', 'info', null, null])
    assert.equal(summary(line).tone, 'warning')
    assert.ok(summary(line).pageAction)
  }
  assert.equal(summary({ ...blankLine(), phase: 'checks', steps, waiting: 'hold' }, true).note, 'Commit waits for you after this')
  assert.deepEqual([summary({ ...blankLine(), steps }, true).pageAction, summary({ ...blankLine(), steps }).pageAction], [null, 'start'])
  // What a check found still shows
  for (const waiting of ['found', 'failed']) assert.ok(summary({ ...blankLine(), phase: 'checks', steps, waiting }, true).pageAction)
})

test('Pick reviews lists reviews, and never the montage or the gates that came with them', () => {
  const pick = { ...makeStep({ text: '/trellis suggested' }), state: 'done', left: [] }
  const from = (text, label, more = {}) => ({ ...makeStep({ text, label }), from: pick.id, state: 'done', verdict: { found: false, note: '' }, ...more })
  const montage = from('/trellis:montage', 'Create montage')
  const picks = steps => stepsView({ ...blankLine(), phase: 'checks', steps })[0].picks
  assert.deepEqual(picks([pick, from('/shears:paul-blart', 'Security pass'), montage, from('Run lint', 'Run the gates', { isReview: false })]), { short: '1 picked, 1 done', list: ['Security pass: passed'] })
  assert.deepEqual(picks([pick, montage]), { short: 'None picked', list: ['Nothing that changed calls for a review'] })
  assert.deepEqual(picks([{ ...pick, left: undefined }, montage]).list, ['No review ran here'])
  assert.equal(stepsView({ ...blankLine(), phase: 'checks', steps: [montage] })[0].status, 'Built')
})

test('The person picks which suggested reviews run, and can put one back', () => {
  const pick = makeStep({ text: SUGGESTED })
  const made = ['Security', 'Durability'].map(label => ({ ...makeStep({ text: `/${label}`, label }), isReview: true }))
  let l = pause({ ...expandSuggested({ ...blankLine(), phase: 'checks', steps: [pick, makeStep({ text: 'gates' })] }, pick.id, made), isUnconfirmed: true }, 'pick')
  const [, security, , gates] = l.steps
  assert.deepEqual(stepsView(l).map(s => s.pick?.isOn ?? null), [null, true, true, null])
  l = togglePick(l, security.id)
  assert.deepEqual(stepsView(l).map(s => s.pick?.isOn ?? null), [null, false, true, null])
  assert.equal(togglePick(l, security.id).steps[1].state, 'next')
  // Only what was suggested is ticked, and only while it's being picked
  assert.equal(togglePick(l, gates.id), l)
  assert.equal(togglePick({ ...l, waiting: null }, security.id).steps[1].state, 'skipped')
  assert.deepEqual([reopened(l).phase, reopened(l).steps.length], ['work', 2])
})

test('Acceptance has something to judge against when anything says what to build, and not when somebody only described a problem', () => {
  const goals = {
    'SHOP-42': 'do SHOP-42', 'HANDOFF.md': 'pick up from .claude/HANDOFF.md', 'cart-plan.md': 'build docs/cart-plan.md', 'the plan': 'ok go with the plan', 'the handoff': 'carry on from that handoff',
    'the requirements': 'here are the new requirements for checkout', 'the acceptance criteria': 'meet the acceptance criteria', 'the ticket': 'https://github.com/shop/cart/issues/12',
    'the list in the prompt': 'the cart needs:\n- a total\n- tax\n- a coupon box',
  }
  for (const [goal, text] of Object.entries(goals)) assert.equal(goalIn(text), goal, text)
  for (const text of ['the titles are lower than the other three, this is not good', "what's the plan?", 'write me a plan', 'i plan to ship it', 'use UTF-8', 'fix the plane icon', 'it fails in cart.spec.ts', 'inspect the special cart']) assert.equal(goalIn(text), '', text)
  assert.equal(goalFile('cat docs/PLAN.md | head'), 'PLAN.md')
  assert.equal(goalFile('src/planner.md'), '')
  const from = Date.now()
  for (const blob of ['a'.repeat(200_000), 'plan'.repeat(50_000), 'the '.repeat(50_000), `the ${'x-'.repeat(50_000)}`]) goalIn(blob)
  assert.ok(Date.now() - from < 1000, 'a pasted blob is read in no time')
  // The person's word stands over a file Claude opened
  const said = withGoal({ ...blankLine(), work: { text: 'x' } }, 'SHOP-42')
  assert.equal(withGoal(said, 'PLAN.md', false).goal, 'SHOP-42')
  assert.equal(withGoal({ ...blankLine(), phase: 'checks' }, 'PLAN.md', false).goal, '')
  assert.equal(reopened({ ...said, waiting: 'pick', isUnconfirmed: true, phase: 'checks' }).goal, 'SHOP-42')
  assert.equal(reset(said).goal, '')
})
