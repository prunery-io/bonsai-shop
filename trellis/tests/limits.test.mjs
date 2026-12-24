// Whether the next step fits in what's left of the plan's limits, and how going past one is kept
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { isPassed, overLimit, passLimit, pauseAtLimit, resetWords } from '../hooks/limits.mjs'
import { blankLine, makeStep, reset, startChecks } from '../hooks/line.mjs'
import { summary } from '../hooks/summary.mjs'

const NOW = new Date(2026, 9, 16, 12, 0).getTime()
const HOUR = 3_600_000
const budget = (left, { typical = null, byLabel = {}, resetsAt = NOW + 2 * HOUR, others = [] } = {}) => ({
  limits: [{ kind: 'five_hour', label: '5-hour', left, resetsAt }, ...others],
  prices: { typical, byLabel },
})
const over = (b, at = {}) => overLimit(b, { label: 'Commit', now: NOW, ...at })

test('Without quota, or with something else under its name, nothing stops the line', () => {
  assert.equal(over(undefined), null)
  assert.equal(over(null), null)
  assert.equal(over({ limits: 'none' }), null)
})

test('A step that fits goes, and one that costs more than is left stops with both numbers', () => {
  assert.equal(over(budget(5, { typical: 5 })), null)
  assert.deepEqual(over(budget(4, { typical: 5 })), {
    why: 'Your 5-hour limit has 4% left, and Commit usually takes about 5%. It resets at 2:00pm',
    resetsAt: NOW + 2 * HOUR,
  })
})

test("A step's own price comes before the usual one", () => {
  assert.equal(over(budget(4, { typical: 9, byLabel: { Commit: 1 } })), null)
  assert.ok(over(budget(4, { typical: 1, byLabel: { Commit: 9 } })))
  assert.equal(over(budget(4, { typical: 1, byLabel: { Commit: 9 } }), { label: 'toString' }), null)
})

test('A limit with 2% left stops anything, a step with no price and the work too', () => {
  assert.equal(over(budget(3)), null)
  assert.equal(over(budget(2)).why, 'Your 5-hour limit has 2% left. It resets at 2:00pm')
  assert.ok(over(budget(1.5), { label: null }))
})

test('The weekly limit stops the line when it is nearly out, and is never priced', () => {
  const week = left => ({ kind: 'seven_day', label: 'weekly', left, resetsAt: NOW + 48 * HOUR })
  assert.equal(over(budget(50, { typical: 5, others: [week(3)] })), null)
  assert.equal(over(budget(50, { typical: 5, others: [week(1)] })).why, 'Your weekly limit has 1% left. It resets Sunday at 12:00pm')
})

test('A limit that has reset since the last reading stops nothing', () => {
  assert.equal(over(budget(0, { resetsAt: NOW })), null)
  assert.equal(over(budget(0, { resetsAt: null })).why, 'Your 5-hour limit has 0% left')
})

test('Pieces running together each need their share', () => {
  assert.equal(over(budget(8, { typical: 4 }), { running: 2 }), null)
  assert.match(over(budget(8, { typical: 4 }), { running: 3 }).why, /has 8% left, and Commit usually takes about 4% with 3 pieces drawing on it at once/)
})

test('A reset more than a week out goes by its date', () => {
  assert.equal(resetWords(NOW + 10 * 24 * HOUR, NOW), 'Oct 26 at 12:00pm')
})

test('Going past a limit holds until it resets, and the next one stops the line again', () => {
  const limit = { why: 'Out', resetsAt: NOW }
  const paused = pauseAtLimit(blankLine(), limit)
  assert.equal(paused.waiting, 'limit')
  const passed = passLimit(paused)
  assert.equal(passed.waiting, null)
  assert.equal(isPassed(passed, { resetsAt: NOW + 60_000 }), true)
  assert.equal(isPassed(passed, { resetsAt: NOW + 5 * HOUR }), false)
  assert.equal(isPassed(blankLine(), limit), false)
  const line = { ...blankLine(), waiting: 'hold' }
  assert.equal(passLimit(line), line)
  assert.equal(startChecks(passed).passedLimit, NOW)
  assert.equal(reset(passed).passedLimit, null)
})

test('The bar says why the line paused, with Continue', () => {
  const line = { ...blankLine(), phase: 'checks', steps: [makeStep({ text: 'Run the gates' })] }
  assert.deepEqual(summary(pauseAtLimit(line, { why: 'Your 5-hour limit has 2% left', resetsAt: NOW })), {
    stage: 'Paused near your limit', note: 'Your 5-hour limit has 2% left', tone: 'warning', action: 'continue', pageAction: 'continue',
  })
})
