// Whether the next step fits in what's left of the plan's limits. Pure functions over what the quota
// mod publishes: each limit with the points it has left, and what steps have cost before in points of
// the 5-hour limit. Without quota there's no budget, and nothing here ever stops the line.

const PRICED_KIND = 'five_hour'
// A limit this close to empty stops the line whatever the next step costs
const NEARLY_OUT = 2
// The same reset time is reported a little differently from one reading to the next
const SAME_RESET_MS = 120_000
// A weekday names a reset closer than this. Any further and it could be read as this week's
const WEEKDAY_SPAN_MS = 6 * 86_400_000

const priceOf = (prices, label) => {
  if (label === null || !prices) return null
  return Object.hasOwn(prices.byLabel ?? {}, label) ? prices.byLabel[label] : prices.typical ?? null
}

const dayOf = at => new Date(at).toDateString()

export function resetWords(at, now) {
  const time = new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '').toLowerCase()
  if (dayOf(at) === dayOf(now)) return `at ${time}`
  const day = at - now < WEEKDAY_SPAN_MS ? { weekday: 'long' } : { month: 'short', day: 'numeric' }
  return `${new Date(at).toLocaleDateString('en-US', day)} at ${time}`
}

// A limit rounds down, so one with a little left never reads as having more
const leftWords = limit => `Your ${limit.label} limit has ${Math.floor(limit.left)}% left`

// The limit the next step would run past, with why in words, or null when it fits. `label` is the
// step's name, or null for work nobody can price. `running` counts the steps drawing on the limit at
// the same time, this one included
export function overLimit(budget, { label = null, running = 1, now }) {
  if (!Array.isArray(budget?.limits)) return null
  for (const limit of budget.limits) {
    if (limit.resetsAt !== null && limit.resetsAt <= now) continue
    const price = limit.kind === PRICED_KIND ? priceOf(budget.prices, label) : null
    const need = price === null ? 0 : price * running
    if (limit.left > NEARLY_OUT && limit.left >= need) continue
    const beside = running > 1 ? ` with ${running} pieces drawing on it at once` : ''
    const cost = limit.left < need ? `, and ${label} usually takes about ${Math.ceil(price)}%${beside}` : ''
    const resets = limit.resetsAt === null ? '' : `. It resets ${resetWords(limit.resetsAt, now)}`
    return { why: `${leftWords(limit)}${cost}${resets}`, resetsAt: limit.resetsAt ?? 0 }
  }
  return null
}

export const pauseAtLimit = (line, limit) => ({ ...line, waiting: 'limit', error: null, limit })

// The person's go past a limit holds until that limit resets, so the steps after it don't each stop
// `pieceLimit` is the one a held piece stopped at, when it's a piece going ahead
export function passLimit(line, pieceLimit = null) {
  const isPaused = line.waiting === 'limit'
  const passed = pieceLimit ?? (isPaused ? line.limit : null)
  if (!passed) return line
  return { ...line, waiting: isPaused ? null : line.waiting, limit: null, passedLimit: passed.resetsAt }
}

export const isPassed = (line, limit) => line.passedLimit !== null && Math.abs(limit.resetsAt - line.passedLimit) <= SAME_RESET_MS
