import type { SessionUsage } from 'claude-code'

import type { Alerted, Baseline, Color, Limit, Row, Sample, Snapshot, UsageBucket, UsageCache } from '../types'

export type UsageFigures = Pick<SessionUsage, 'context' | 'rateLimits'>

export type Forecast = { ratePerHour: number; projectedAtReset: number; runOutAt: number | null }

export type ForecastInput = {
  kind: string
  percent: number
  resetsAt: number
  now: number
  samples: readonly Sample[]
}

type LimitLabel = Pick<Limit, 'kind' | 'label'>

export type Alert = { key: string; expiresAt: number; text: string | null }

export const BAR_CELLS = 20
export const SESSION_KIND = 'five_hour'
export const SCOPED_KIND = 'weekly_scoped'
export const SESSION_NAME = '5-hour'
export const PLAN_LIMIT_COUNT = 2

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const WEEKDAY_SPAN_DAYS = 6
const MINUTE_MS = 60_000
const SAME_WINDOW_MS = 120_000
const RECENT_MS = 30 * MINUTE_MS
const MIN_RECENT_SPAN_MS = 10 * MINUTE_MS
const SAMPLE_KEEP_MS = 60 * MINUTE_MS
export const CACHE_MAX_AGE_MS = 10 * MINUTE_MS
const ALERT_THRESHOLDS = [75, 90]

const WINDOWS: Record<string, { label: string; hours: number; floorHours: number; cacheKind: string; name?: string }> = {
  [SESSION_KIND]: { label: '5hr', hours: 5, floorHours: 0.5, cacheKind: 'session', name: SESSION_NAME },
  seven_day: { label: '7d', hours: 168, floorHours: 12, cacheKind: 'weekly_all', name: 'Weekly' },
  [SCOPED_KIND]: { label: '7d', hours: 168, floorHours: 12, cacheKind: SCOPED_KIND },
}

const COLOR_RANK: Record<Color, number> = { green: 0, amber: 1, red: 2 }

export const THEME: Record<Color, 'success' | 'warning' | 'error'> = {
  green: 'success',
  amber: 'warning',
  red: 'error',
}

export const toSnapshot = (usage: UsageFigures): Snapshot => ({
  limits: usage.rateLimits.map(limit => ({
    kind: limit.kind,
    label: WINDOWS[limit.kind]?.label ?? limit.kind.replace('_limit', ''),
    percent: limit.percentUsed,
    resetsAt: limit.resetsAt === undefined ? null : Date.parse(limit.resetsAt),
  })),
  contextTokens: usage.context.tokens ?? null,
  contextWindow: usage.context.window,
  contextPercent: usage.context.percent ?? null,
})

export const isSameWindow = (left: number, right: number): boolean => Math.abs(left - right) <= SAME_WINDOW_MS

export const findSessionLimit = <T extends { kind: string }>(limits: readonly T[]): T | undefined =>
  limits.find(limit => limit.kind === SESSION_KIND)

const recentRate = (input: ForecastInput): number => {
  if (input.kind !== SESSION_KIND) {
    return 0
  }
  const oldest = input.samples.find(
    sample => isSameWindow(sample.resetsAt, input.resetsAt) && input.now - sample.at <= RECENT_MS,
  )
  if (!oldest) {
    return 0
  }
  const span = input.now - oldest.at
  if (span < MIN_RECENT_SPAN_MS) {
    return 0
  }
  return Math.max(0, (input.percent - oldest.percent) / (span / HOUR_MS))
}

const findRunOutAt = (input: ForecastInput, ratePerHour: number): number | null => {
  if (input.percent >= 100) {
    return input.now
  }
  if (ratePerHour <= 0) {
    return null
  }
  const runOutAt = input.now + ((100 - input.percent) / ratePerHour) * HOUR_MS
  return runOutAt < input.resetsAt ? runOutAt : null
}

export const forecast = (input: ForecastInput): Forecast | null => {
  const window = WINDOWS[input.kind]
  if (!window) {
    return null
  }
  const elapsedHours = (input.now - (input.resetsAt - window.hours * HOUR_MS)) / HOUR_MS
  if (elapsedHours < window.floorHours) {
    return null
  }
  const ratePerHour = Math.max(input.percent / elapsedHours, recentRate(input))
  const hoursLeft = Math.max(0, (input.resetsAt - input.now) / HOUR_MS)
  return {
    ratePerHour,
    projectedAtReset: input.percent + ratePerHour * hoursLeft,
    runOutAt: findRunOutAt(input, ratePerHour),
  }
}

export const colorByPercent = (percent: number): Color => {
  const rounded = Math.round(percent)
  if (rounded >= 90) {
    return 'red'
  }
  if (rounded >= 75) {
    return 'amber'
  }
  return 'green'
}

const colorByProjection = (projected: number | null): Color => {
  if (projected === null || projected <= 100) {
    return 'green'
  }
  if (projected > 130) {
    return 'red'
  }
  return 'amber'
}

const worstColor = (colors: readonly Color[]): Color =>
  colors.reduce<Color>((worst, color) => (COLOR_RANK[color] > COLOR_RANK[worst] ? color : worst), 'green')

export const appendSample = (args: { samples: readonly Sample[]; snapshot: Snapshot; now: number }): Sample[] => {
  const kept = args.samples.filter(sample => args.now - sample.at <= SAMPLE_KEEP_MS)
  const session = findSessionLimit(args.snapshot.limits)
  if (!session || session.resetsAt === null) {
    return kept
  }
  return [...kept, { resetsAt: session.resetsAt, at: args.now, percent: session.percent }]
}

export const updateBaselines = (baselines: readonly Baseline[], limits: readonly Limit[]): Baseline[] =>
  limits.flatMap(limit => {
    if (limit.resetsAt === null) {
      return []
    }
    const resetsAt = limit.resetsAt
    const existing = baselines.find(base => base.kind === limit.kind && isSameWindow(base.resetsAt, resetsAt))
    return [existing ?? { kind: limit.kind, resetsAt, percent: limit.percent }]
  })

const toColor = (value: unknown): Color => (value === 'amber' || value === 'red' ? value : 'green')

const toEpochMs = (seconds: unknown): number | null => (typeof seconds === 'number' ? seconds * 1000 : null)

const toUsageBucket = (raw: Record<string, unknown>): UsageBucket => {
  const forecastRaw = (raw['forecast'] ?? {}) as Record<string, unknown>
  return {
    kind: String(raw['kind']),
    label: String(raw['label']),
    percent: Number(raw['percent']),
    color: toColor(raw['color']),
    resetsAt: toEpochMs(raw['resetsAt']),
    runOutAt: toEpochMs(forecastRaw['runOutAt']),
  }
}

export const parseUsageCache = (text: string): UsageCache | null => {
  try {
    const raw = JSON.parse(text) as Record<string, unknown>
    const fetchedAt = toEpochMs(raw['fetchedAt'])
    if (fetchedAt === null || !Array.isArray(raw['buckets'])) {
      return null
    }
    return { fetchedAt, buckets: (raw['buckets'] as Record<string, unknown>[]).map(toUsageBucket) }
  } catch {
    return null
  }
}

export const isCacheFresh = (usageCache: UsageCache | null, now: number): usageCache is UsageCache =>
  usageCache !== null && now - usageCache.fetchedAt <= CACHE_MAX_AGE_MS

export const findUsageBucket = (args: { usageCache: UsageCache | null; kind: string; now: number }): UsageBucket | undefined => {
  const cacheKind = WINDOWS[args.kind]?.cacheKind
  return isCacheFresh(args.usageCache, args.now) ? args.usageCache.buckets.find(bucket => bucket.kind === cacheKind) : undefined
}

const findWindowStart = (kind: string, resetsAt: number | null): number | null => {
  const window = WINDOWS[kind]
  if (!window || resetsAt === null) {
    return null
  }
  return resetsAt - window.hours * HOUR_MS
}

const buildLimitRow = (args: { limit: Limit; samples: readonly Sample[]; baselines: readonly Baseline[]; usageCache: UsageCache | null; now: number }): Row => {
  const { limit, now } = args
  const resetsAt = limit.resetsAt
  const outlook = resetsAt === null ? null : forecast({ kind: limit.kind, percent: limit.percent, resetsAt, now, samples: args.samples })
  const cachedColor = findUsageBucket({ usageCache: args.usageCache, kind: limit.kind, now })?.color
  const baseline = args.baselines.find(base => base.kind === limit.kind && resetsAt !== null && isSameWindow(base.resetsAt, resetsAt))
  return {
    key: limit.kind,
    kind: limit.kind,
    label: limit.label,
    percent: limit.percent,
    color: worstColor([colorByPercent(limit.percent), colorByProjection(outlook?.projectedAtReset ?? null), cachedColor ?? 'green']),
    resetsAt,
    windowStartAt: findWindowStart(limit.kind, resetsAt),
    runOutAt: outlook?.runOutAt ?? null,
    projectedAtReset: outlook?.projectedAtReset ?? null,
    burn: baseline ? limit.percent - baseline.percent : null,
  }
}

const buildScopedRow = (bucket: UsageBucket, now: number): Row => {
  const resetsAt = bucket.resetsAt
  const outlook = resetsAt === null ? null : forecast({ kind: bucket.kind, percent: bucket.percent, resetsAt, now, samples: [] })
  return {
    key: `scoped-${bucket.label}`,
    kind: bucket.kind,
    label: bucket.label,
    percent: bucket.percent,
    color: bucket.color,
    resetsAt,
    windowStartAt: findWindowStart(bucket.kind, resetsAt),
    runOutAt: bucket.runOutAt,
    projectedAtReset: outlook?.projectedAtReset ?? null,
    burn: null,
  }
}

export const buildScopedRows = (usageCache: UsageCache | null, now: number): Row[] =>
  isCacheFresh(usageCache, now)
    ? usageCache.buckets.filter(bucket => bucket.kind === SCOPED_KIND).map(bucket => buildScopedRow(bucket, now))
    : []

export const buildRows = (args: { snapshot: Snapshot; samples: readonly Sample[]; baselines: readonly Baseline[]; usageCache: UsageCache | null; now: number }): Row[] => {
  const limitRows = args.snapshot.limits.map(limit => buildLimitRow({ ...args, limit }))
  return [...limitRows, ...buildScopedRows(args.usageCache, args.now)]
}

export type BarSegment = { text: string; isFilled: boolean }

export const findElapsedFraction = (row: Row, now: number): number | null => {
  if (row.windowStartAt === null || row.resetsAt === null) {
    return null
  }
  const span = row.resetsAt - row.windowStartAt
  return Math.min(1, Math.max(0, (now - row.windowStartAt) / span))
}

export const buildBar = (args: { percent: number; elapsed: number | null; cells: number }): BarSegment[] => {
  const filled = Math.min(args.cells, Math.max(0, Math.round((args.percent / 100) * args.cells)))
  const tickAt = args.elapsed === null ? -1 : Math.min(args.cells - 1, Math.round(args.elapsed * args.cells))
  const glyphs = Array.from({ length: args.cells }, (_, index) => {
    if (index === tickAt) {
      return '┃'
    }
    return index < filled ? '━' : '─'
  })
  return [
    { text: glyphs.slice(0, filled).join(''), isFilled: true },
    { text: glyphs.slice(filled).join(''), isFilled: false },
  ].filter(segment => segment.text.length > 0)
}

export const formatDuration = (ms: number): string => {
  if (ms <= 0) {
    return 'now'
  }
  const minutes = Math.floor(ms / MINUTE_MS)
  const hours = Math.floor(ms / HOUR_MS)
  if (hours >= 24) {
    return `${Math.floor(hours / 24)}d ${hours % 24}h`
  }
  if (hours >= 1) {
    return `${hours}h ${minutes % 60}m`
  }
  if (minutes < 1) {
    return '<1m'
  }
  return `${minutes}m`
}

const countUnits = (count: number, unit: string): string => (count === 0 ? '' : `${count} ${unit}${count === 1 ? '' : 's'}`)

// A screen reader says "1d 4h" as letters
export const formatDurationInWords = (ms: number): string => {
  const minutes = Math.floor(ms / MINUTE_MS)
  const hours = Math.floor(ms / HOUR_MS)
  if (minutes < 1) {
    return 'under a minute'
  }
  const parts = hours >= 24
    ? [countUnits(Math.floor(hours / 24), 'day'), countUnits(hours % 24, 'hour')]
    : [countUnits(hours, 'hour'), countUnits(minutes % 60, 'minute')]
  return parts.filter(part => part !== '').join(' ')
}

export const nameLimit = ({ kind, label }: LimitLabel): string => WINDOWS[kind]?.name ?? label

export const describeLimit = (limit: LimitLabel): string => `${nameLimit(limit)} limit`

const USED_UP = 'used up'

export const describeRunOutInWords = (runOutAt: number, now: number): string =>
  runOutAt <= now ? USED_UP : `runs out in ${formatDurationInWords(runOutAt - now)}`

export const describeRunOutBriefly = (runOutAt: number, now: number): string =>
  runOutAt <= now ? USED_UP : `out in ${formatDuration(runOutAt - now)}`

const toDayKey = (at: number, timeZone: string): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)

export const formatClock = (args: { at: number; now: number; timeZone: string }): string => {
  const { at, now, timeZone } = args
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
    .format(at)
    .replace(/\s/g, '')
    .toLowerCase()
  if (toDayKey(at, timeZone) === toDayKey(now, timeZone)) {
    return time
  }
  const dayFormat: Intl.DateTimeFormatOptions = (at - now) / DAY_MS < WEEKDAY_SPAN_DAYS
    ? { timeZone, weekday: 'short' }
    : { timeZone, month: 'short', day: 'numeric' }
  return `${new Intl.DateTimeFormat('en-US', dayFormat).format(at)} ${time}`
}

export type ResetNotice =
  | { kind: 'none' }
  | { kind: 'unreadable'; text: string }
  | { kind: 'active'; expires: string; daysLeft: number }

type ResetExpiry = { endsAt: number; label: string }

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

const UTC_WEEKDAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' })
const UTC_MONTH_DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })

const readDateOnly = ([, year, month, day]: RegExpMatchArray): ResetExpiry => {
  const date = Date.UTC(Number(year), Number(month) - 1, Number(day))
  return {
    endsAt: Date.parse(`${year}-${month}-${day}T23:59:59`),
    label: `${UTC_WEEKDAY.format(date)} ${UTC_MONTH_DAY.format(date)}`,
  }
}

const readDateTime = (text: string, clock: { now: number; timeZone: string }): ResetExpiry | null => {
  const at = Date.parse(text)
  if (Number.isNaN(at)) {
    return null
  }
  return { endsAt: at, label: formatClock({ at, ...clock }) }
}

const countDaysLeft = (args: { endsAt: number; now: number; timeZone: string }): number => {
  const toUtcDay = (at: number) => Date.parse(`${toDayKey(at, args.timeZone)}T00:00:00Z`)
  return Math.round((toUtcDay(args.endsAt) - toUtcDay(args.now)) / DAY_MS)
}

export const buildResetNotice = (args: { text: string; now: number; timeZone: string }): ResetNotice => {
  const text = args.text.trim()
  if (text === '') {
    return { kind: 'none' }
  }
  const dateOnly = text.match(DATE_ONLY)
  const expiry = dateOnly ? readDateOnly(dateOnly) : readDateTime(text, args)
  if (expiry === null) {
    return { kind: 'unreadable', text }
  }
  if (expiry.endsAt <= args.now) {
    return { kind: 'none' }
  }
  return { kind: 'active', expires: expiry.label, daysLeft: countDaysLeft({ endsAt: expiry.endsAt, ...args }) }
}

export const formatTokens = (tokens: number): string => {
  if (tokens >= 1_000_000) {
    return `${Number((tokens / 1_000_000).toFixed(1))}M`
  }
  return `${Math.round(tokens / 1000)}k`
}

export const formatPercent = (percent: number): string => `${Math.round(percent)}%`

export const buildRowText = (row: Row, now: number): string => {
  const reset = row.resetsAt === null ? '' : ` (${formatDuration(row.resetsAt - now)})`
  const runOut = row.color !== 'green' && row.runOutAt !== null ? ` ${describeRunOutBriefly(row.runOutAt, now)}` : ''
  return `${row.label} ${formatPercent(row.percent)}${reset}${runOut}`
}

const alertKey = (row: Row, threshold: number): string =>
  `${row.kind}|${Math.round((row.resetsAt ?? 0) / (10 * MINUTE_MS))}|${threshold}`

const buildAlertText = (row: Row, threshold: number, now: number): string => {
  if (row.runOutAt !== null) {
    return `${describeLimit(row)} passed ${threshold}%, ${describeRunOutInWords(row.runOutAt, now)}`
  }
  if (row.resetsAt !== null) {
    return `${describeLimit(row)} passed ${threshold}%, resets in ${formatDurationInWords(row.resetsAt - now)}`
  }
  return `${describeLimit(row)} passed ${threshold}%`
}

const buildRowAlerts = (args: { row: Row; alerted: readonly Alerted[]; now: number }): Alert[] => {
  const { row } = args
  if (row.resetsAt === null) {
    return []
  }
  const fresh = ALERT_THRESHOLDS.filter(threshold => Math.round(row.percent) >= threshold)
    .map(threshold => ({ key: alertKey(row, threshold), expiresAt: row.resetsAt ?? args.now, threshold }))
    .filter(alert => !args.alerted.some(done => done.key === alert.key))
  const highest = fresh.at(-1)
  return fresh.map(alert => ({
    key: alert.key,
    expiresAt: alert.expiresAt,
    text: alert === highest ? buildAlertText(row, alert.threshold, args.now) : null,
  }))
}

export const buildAlerts = (args: { rows: readonly Row[]; alerted: readonly Alerted[]; now: number }): Alert[] =>
  args.rows.flatMap(row => buildRowAlerts({ ...args, row }))

export const parseAlerted = (value: unknown, now: number): Alerted[] => {
  if (!Array.isArray(value)) {
    return []
  }
  return (value as Alerted[]).filter(entry => typeof entry?.key === 'string' && entry.expiresAt > now)
}
