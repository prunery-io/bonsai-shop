import { describe, expect, mock, test } from 'claude-code/testing'

import type { Budget, Ledger, Snapshot, StepCost, TrellisLine } from '../types'
import {
  EMPTY_LEDGER,
  appendStepCosts,
  buildBudget,
  buildOutlook,
  buildOutlookNote,
  buildPrices,
  followLedger,
  parseStepCosts,
  parseTrellisLine,
  toReading,
} from '../hooks/line-cost'

const HOUR_MS = 3_600_000
const NOW = Date.parse('2026-10-16T12:00:00Z')
const RESETS_AT = NOW + 2 * HOUR_MS
const ZONE = 'America/Denver'

type StepState = TrellisLine['steps'][number]['state']

const step = (id: string, state: StepState, label = id) => ({ id, label, text: label, state })

const line = (steps: TrellisLine['steps'], pieces: TrellisLine['pieces'] = []): TrellisLine => ({ phase: 'checks', steps, pieces })

const reading = (percent: number, resetsAt = RESETS_AT) => ({ percent, resetsAt })

const costs = (label: string, percents: number[]): StepCost[] => percents.map((percent, index) => ({ id: `${label}${index}`, label, percent }))

const follow = (ledger: Ledger, percent: number | null, current: TrellisLine) =>
  followLedger({ ledger, reading: percent === null ? null : reading(percent), line: current })

const budgetOf = (left: number, history: StepCost[]): Budget => ({
  limits: [{ kind: 'five_hour', label: '5hr', left, resetsAt: RESETS_AT }],
  prices: buildPrices(history),
})

describe('ledger', () => {
  test('charges a step what the limit moved while it ran', () => {
    const idle = follow(EMPTY_LEDGER, 10, line([step('gates', 'next')])).ledger
    const started = follow(idle, null, line([step('gates', 'run')])).ledger
    const spent = follow(started, 13, line([step('gates', 'run')])).ledger

    const { finished } = follow(spent, null, line([step('gates', 'done')]))

    expect(finished).toEqual([{ id: 'gates', label: 'gates', percent: 3 }])
  })

  test('splits what the limit moved between steps that run together', () => {
    const steps = [step('a', 'run'), step('b', 'run')]
    const started = follow(follow(EMPTY_LEDGER, 10, line([])).ledger, null, line(steps)).ledger

    const { finished } = follow(follow(started, 14, line(steps)).ledger, null, line([step('a', 'done'), step('b', 'done')]))

    expect(finished.map(cost => cost.percent)).toEqual([2, 2])
  })

  test('counts a working piece as a share and keeps no cost for it', () => {
    const piece = (state: string) => ({ id: 'A', label: 'Retry fix', state, item: 'work' })
    const running = line([step('gates', 'run')], [piece('run')])
    const started = follow(follow(EMPTY_LEDGER, 10, line([])).ledger, null, running).ledger

    const { finished } = follow(follow(started, 14, running).ledger, null, line([step('gates', 'done')], [piece('done')]))

    expect(finished).toEqual([{ id: 'gates', label: 'gates', percent: 2 }])
  })

  test('leaves out a step the limit reset under', () => {
    const running = line([step('gates', 'run')])
    const started = follow(follow(EMPTY_LEDGER, 90, line([])).ledger, null, running).ledger
    const reset = followLedger({ ledger: started, reading: reading(1, RESETS_AT + 5 * HOUR_MS), line: running }).ledger

    expect(follow(reset, null, line([step('gates', 'done')])).finished).toEqual([])
  })

  test('leaves out a step that was stopped or skipped', () => {
    const started = follow(follow(EMPTY_LEDGER, 10, line([])).ledger, null, line([step('gates', 'run')])).ledger

    expect(follow(started, 12, line([step('gates', 'skipped')])).finished).toEqual([])
    expect(follow(started, 12, line([step('gates', 'next')])).finished).toEqual([])
  })

  test('leaves out a step that ran with no limit to read', () => {
    const started = follow(EMPTY_LEDGER, null, line([step('gates', 'run')])).ledger

    expect(follow(started, null, line([step('gates', 'done')])).finished).toEqual([])
  })
})

describe('prices', () => {
  test('needs three steps before it names a price', () => {
    expect(buildPrices(costs('gates', [2, 4])).typical).toBeNull()
    expect(buildPrices(costs('gates', [2, 4, 3])).typical).toBe(3)
  })

  test('prices a step by its own name once it has run three times', () => {
    const prices = buildPrices([...costs('gates', [1, 1, 1]), ...costs('housekeeping', [5, 5])])

    expect(prices.byLabel).toEqual({ gates: 1 })
    expect(prices.typical).toBe(2.6)
  })

  test('keeps the newest sixty and drops junk', () => {
    expect(appendStepCosts(costs('old', Array.from({ length: 60 }, () => 1)), costs('new', [2]))).toHaveLength(60)
    expect(parseStepCosts([{ id: 'a', label: 'a', percent: 1 }, null, { label: 3 }])).toHaveLength(1)
    expect(parseStepCosts('junk')).toEqual([])
  })
})

describe('budget', () => {
  const snapshot = (percent: number): Snapshot => ({
    limits: [{ kind: 'five_hour', label: '5hr', percent, resetsAt: RESETS_AT }],
    contextTokens: null,
    contextWindow: 1_000_000,
    contextPercent: null,
  })
  const usageCache = (percent: number, fetchedAt: number) => ({
    fetchedAt,
    buckets: [{ kind: 'session', label: 'session', percent, color: 'green' as const, resetsAt: RESETS_AT, runOutAt: null }],
  })

  test('takes the higher reading when other sessions moved the limit', () => {
    expect(buildBudget({ snapshot: snapshot(60), usageCache: usageCache(72, NOW), history: [], now: NOW }).limits[0]?.left).toBe(28)
  })

  test('names each limit the way Trellis says it in a sentence', () => {
    const week = { kind: 'seven_day', label: '7d', percent: 10, resetsAt: RESETS_AT }
    const limits = [...snapshot(60).limits, week]
    const named = buildBudget({ snapshot: { ...snapshot(60), limits }, usageCache: null, history: [], now: NOW }).limits

    expect(named.map(limit => limit.label)).toEqual(['5-hour', 'weekly'])
  })

  test('ignores an old cached reading', () => {
    expect(buildBudget({ snapshot: snapshot(60), usageCache: usageCache(72, NOW - HOUR_MS), history: [], now: NOW }).limits[0]?.left).toBe(40)
  })

  test('reads only the 5-hour limit into the ledger', () => {
    expect(toReading(snapshot(60))).toEqual({ percent: 60, resetsAt: RESETS_AT })
    expect(toReading({ ...snapshot(60), limits: [] })).toBeNull()
  })
})

describe('outlook', () => {
  const history = costs('gates', [2, 2, 2])
  const note = (left: number, current: TrellisLine) => {
    const outlook = buildOutlook(current, buildPrices(history))
    return outlook === null ? null : buildOutlookNote({ outlook, budget: budgetOf(left, history), now: NOW, timeZone: ZONE })
  }

  test('says what is left fits', () => {
    expect(note(29, line([step('a', 'done'), step('b', 'next'), step('c', 'next')]))).toEqual({
      text: '2 steps left in Trellis, about 4% of your 5-hour limit. Fits before the 8:00am reset.',
      isTight: false,
    })
  })

  test('says what is left does not fit', () => {
    expect(note(3, line([step('b', 'next'), step('c', 'next')]))).toEqual({
      text: '2 steps left in Trellis, about 4% of your 5-hour limit. You have 3% until 8:00am.',
      isTight: true,
    })
  })

  test('reads as a floor while Passes has yet to open up', () => {
    expect(note(29, line([{ id: 'p', label: 'Passes', text: '/trellis suggested', state: 'next' }]))?.text)
      .toBe('1 step left in Trellis, 2% or more of your 5-hour limit. Fits before the 8:00am reset.')
  })

  test('stays quiet with nothing left, no prices, or a limit that already reset', () => {
    const waiting = line([step('b', 'next')])
    const outlook = { stepCount: 1, percent: 2, isAtLeast: false }

    expect(note(29, line([step('a', 'done')]))).toBeNull()
    expect(buildOutlook(waiting, buildPrices([]))).toBeNull()
    expect(buildOutlookNote({ outlook, budget: budgetOf(29, history), now: RESETS_AT, timeZone: ZONE })).toBeNull()
  })

  test('reads a Trellis line, and nothing when Trellis is not there', () => {
    const current = line([step('a', 'next')])

    expect(parseTrellisLine({ shape: 'line-5', value: current })).toEqual(current)
    expect(parseTrellisLine(undefined)).toBeNull()
    expect(parseTrellisLine({ shape: 'line-9', value: { rows: [] } })).toBeNull()
  })
})

test('a step on the Trellis line is priced, saved, and shown in the band and the pane', async ($, on) => {
  mock.clock(on, { now: NOW })
  mock.store(on, { stepCosts: costs('Run the gates', [2, 2]) })
  on('ui.toast', () => ({ value: undefined }))
  on('session.model', () => ({ value: 'Opus 5.5' }))
  on('session.measure', ($, e) => ({ changed: e.changed }))
  let current = line([step('gates', 'run', 'Run the gates'), step('commit', 'next', 'Commit')])
  on('state.get', { plugin: 'trellis', key: 'line' }, () => ({ value: { value: { shape: 'line-5', value: current }, version: 1 } }))
  const measure = (percentUsed: number) => $.session.measure({
    context: { tokens: 1000, window: 1_000_000, percent: 1 },
    rateLimits: [{ kind: 'five_hour', percentUsed, resetsAt: new Date(RESETS_AT).toISOString() }],
    changed: ['rateLimits'],
  })

  await measure(10)
  await measure(12)
  current = line([step('gates', 'done', 'Run the gates'), step('commit', 'next', 'Commit')])
  await measure(12)

  const band = await $.ui.mount({
    plugin: 'quota',
    surface: 'desktop',
    component: 'AbovePrompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} },
  })
  expect(await band.find({ type: 'Text', text: /^1 step left in Trellis, about 2% of your 5-hour limit\. Fits before/ })).toBeDefined()
  await band.unmount()

  const pane = await $.ui.mount({
    plugin: 'quota',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'quota-detail',
    props: { title: 'Claude usage', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  })
  expect(await pane.find({ type: 'Text', text: 'Run the gates' })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: '2%' })).toBeDefined()
  await pane.unmount()
})
