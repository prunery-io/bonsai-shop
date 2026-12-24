import type { Budget, Ledger, LedgerEntry, Limit, Prices, Reading, Snapshot, StepCost, TrellisLine, UsageCache } from '../types'

import { SESSION_KIND, describeLimit, findSessionLimit, findUsageBucket, formatClock, formatPercent, isSameWindow, nameLimit } from './usage'

export type Outlook = { stepCount: number; percent: number; isAtLeast: boolean }

export const EMPTY_LEDGER: Ledger = { reading: null, running: [], finished: [] }

const WORK_ITEM = 'work'
const PASSES_PLACEHOLDER = '/trellis suggested'
const HISTORY_MAX = 60
const LEDGER_MAX = 32
const SAMPLES_PER_PRICE = 8
const MIN_SAMPLES = 3

export const toReading = (snapshot: Snapshot): Reading | null => {
  const session = findSessionLimit(snapshot.limits)
  if (session === undefined || session.resetsAt === null) {
    return null
  }
  return { percent: session.percent, resetsAt: session.resetsAt }
}

export const parseTrellisLine = (raw: unknown): TrellisLine | null => {
  const line = (raw as { value?: Partial<TrellisLine> } | undefined)?.value
  if (line === undefined || !Array.isArray(line.steps) || !Array.isArray(line.pieces) || line.phase === undefined) {
    return null
  }
  return { phase: line.phase, steps: line.steps, pieces: line.pieces }
}

export const parseStepCosts = (value: unknown): StepCost[] => {
  if (!Array.isArray(value)) {
    return []
  }
  return (value as StepCost[]).filter(cost => typeof cost?.id === 'string' && typeof cost.label === 'string' && typeof cost.percent === 'number')
}

export const appendStepCosts = (history: readonly StepCost[], costs: readonly StepCost[]): StepCost[] =>
  [...history, ...costs].slice(-HISTORY_MAX)

const chargeEntry = (entry: LedgerEntry, share: number): LedgerEntry =>
  entry.percent === null ? entry : { ...entry, percent: entry.percent + share }

const chargeRunning = (ledger: Ledger, reading: Reading | null): Ledger => {
  if (reading === null) {
    return ledger
  }
  if (ledger.reading === null || !isSameWindow(ledger.reading.resetsAt, reading.resetsAt)) {
    return { ...ledger, reading, running: ledger.running.map(entry => ({ ...entry, percent: null })) }
  }
  const spent = Math.max(0, reading.percent - ledger.reading.percent)
  return { ...ledger, reading, running: ledger.running.map(entry => chargeEntry(entry, spent / ledger.running.length)) }
}

const listRunning = (line: TrellisLine): Omit<LedgerEntry, 'percent'>[] => [
  ...line.steps.filter(step => step.state === 'run').map(({ id, label }) => ({ id, label })),
  ...line.pieces.filter(piece => piece.state === 'run' && piece.item === WORK_ITEM).map(({ id, label }) => ({ id, label })),
]

const toFinishedCost = (entry: LedgerEntry, line: TrellisLine): StepCost[] => {
  const isDoneStep = line.steps.some(step => step.id === entry.id && step.state === 'done')
  if (!isDoneStep || entry.percent === null) {
    return []
  }
  return [{ id: entry.id, label: entry.label, percent: entry.percent }]
}

export const followLedger = (args: { ledger: Ledger; reading: Reading | null; line: TrellisLine | null }): { ledger: Ledger; finished: StepCost[] } => {
  const charged = chargeRunning(args.ledger, args.reading)
  const line = args.line
  if (line === null) {
    return { ledger: { ...charged, running: [] }, finished: [] }
  }
  const openingPercent = charged.reading === null ? null : 0
  const live = listRunning(line)
  const finished = charged.running
    .filter(entry => !live.some(item => item.id === entry.id))
    .flatMap(entry => toFinishedCost(entry, line))
  const kept = charged.finished.filter(cost => !finished.some(done => done.id === cost.id))
  return {
    ledger: {
      ...charged,
      running: live.map(item => charged.running.find(entry => entry.id === item.id) ?? { ...item, percent: openingPercent }),
      finished: [...kept, ...finished].slice(-LEDGER_MAX),
    },
    finished,
  }
}

const average = (costs: readonly StepCost[]): number | null => {
  if (costs.length < MIN_SAMPLES) {
    return null
  }
  return costs.reduce((total, cost) => total + cost.percent, 0) / costs.length
}

export const buildPrices = (history: readonly StepCost[]): Prices => {
  const labels = [...new Set(history.map(cost => cost.label))]
  const byLabel = labels.flatMap(label => {
    const price = average(history.filter(cost => cost.label === label).slice(-SAMPLES_PER_PRICE))
    return price === null ? [] : [[label, price] as const]
  })
  return { typical: average(history), byLabel: Object.fromEntries(byLabel) }
}

const findPrice = (prices: Prices, label: string): number | null =>
  Object.hasOwn(prices.byLabel, label) ? prices.byLabel[label] ?? null : prices.typical

const findHighestPercent = ({ limit, usageCache, now }: { limit: Limit; usageCache: UsageCache | null; now: number }): number => {
  const bucket = findUsageBucket({ usageCache, kind: limit.kind, now })
  if (limit.kind !== SESSION_KIND || limit.resetsAt === null || bucket === undefined || bucket.resetsAt === null) {
    return limit.percent
  }
  return isSameWindow(bucket.resetsAt, limit.resetsAt) ? Math.max(limit.percent, bucket.percent) : limit.percent
}

export const buildBudget = (args: { snapshot: Snapshot; usageCache: UsageCache | null; history: readonly StepCost[]; now: number }): Budget => ({
  limits: args.snapshot.limits.map(limit => ({
    kind: limit.kind,
    label: nameLimit(limit).toLowerCase(),
    left: Math.max(0, 100 - findHighestPercent({ limit, usageCache: args.usageCache, now: args.now })),
    resetsAt: limit.resetsAt,
  })),
  prices: buildPrices(args.history),
})

export const buildOutlook = (line: TrellisLine, prices: Prices): Outlook | null => {
  const waiting = line.phase === 'done' ? [] : line.steps.filter(step => step.state === 'next')
  if (waiting.length === 0 || prices.typical === null) {
    return null
  }
  return {
    stepCount: waiting.length,
    percent: waiting.reduce((total, step) => total + (findPrice(prices, step.label) ?? 0), 0),
    isAtLeast: waiting.some(step => step.text.trim() === PASSES_PLACEHOLDER),
  }
}

export const formatCost = (percent: number): string => (percent < 1 ? 'under 1%' : formatPercent(percent))

const formatOutlookCost = ({ percent, isAtLeast }: Outlook): string => {
  if (isAtLeast) {
    return `${formatPercent(Math.max(1, percent))} or more`
  }
  return percent < 1 ? formatCost(percent) : `about ${formatCost(percent)}`
}

export type OutlookNote = { text: string; isTight: boolean }

export const buildOutlookNote = (args: { outlook: Outlook; budget: Budget; now: number; timeZone: string }): OutlookNote | null => {
  const session = findSessionLimit(args.budget.limits)
  if (session === undefined || session.resetsAt === null || session.resetsAt <= args.now) {
    return null
  }
  const { outlook } = args
  const resets = formatClock({ at: session.resetsAt, now: args.now, timeZone: args.timeZone })
  const steps = `${outlook.stepCount} ${outlook.stepCount === 1 ? 'step' : 'steps'} left in Trellis`
  const isTight = outlook.percent > session.left
  const fit = isTight ? `You have ${formatPercent(session.left)} until ${resets}` : `Fits before the ${resets} reset`
  return { text: `${steps}, ${formatOutlookCost(outlook)} of your ${describeLimit(session)}. ${fit}.`, isTight }
}

export const listLineCosts = (ledger: Ledger, line: TrellisLine): StepCost[] =>
  line.steps.flatMap(step => ledger.finished.filter(cost => cost.id === step.id))
