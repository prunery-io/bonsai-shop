import { describe, expect, test } from 'claude-code/testing'

import type { Snapshot } from '../types'
import { COMPACT_CARD, FULL_CARD, buildRunwayAlt, buildRunwaySvg, findCardEmphasis } from '../hooks/runway'
import { drawResetCard } from '../hooks/reset-card'
import { buildTopBarAlt, drawTopBar } from '../hooks/topbar'
import { buildBandStrip } from '../hooks/band-strip'
import { buildLoadingStrip } from '../hooks/loading-strip'
import {
  appendSample,
  buildAlerts,
  buildBar,
  buildResetNotice,
  buildRowText,
  buildRows,
  findElapsedFraction,
  forecast,
  formatClock,
  formatDuration,
  formatDurationInWords,
  formatTokens,
  parseUsageCache,
  toSnapshot,
  updateBaselines,
} from '../hooks/usage'

const HOUR_MS = 3_600_000
const NOW = Date.parse('2026-10-16T12:00:00Z')
const ZONE = 'America/Denver'

const weeklySnapshot = (percent: number, hoursLeft: number): Snapshot => ({
  limits: [{ kind: 'seven_day', label: '7d', percent, resetsAt: NOW + hoursLeft * HOUR_MS }],
  contextTokens: 240_000,
  contextWindow: 1_000_000,
  contextPercent: 24,
})

describe('forecast', () => {
  test('projects the weekly example past 100 and runs out before reset', () => {
    const result = forecast({ kind: 'seven_day', percent: 83, resetsAt: NOW + 29.2 * HOUR_MS, now: NOW, samples: [] })

    expect(Number(result?.ratePerHour.toFixed(3))).toBe(0.598)
    expect(Number(result?.projectedAtReset.toFixed(1))).toBe(100.5)
    expect(Math.round(((NOW + 29.2 * HOUR_MS - (result?.runOutAt ?? 0)) / 60_000))).toBe(46)
  })

  test('stays quiet until the week is 12 hours along', () => {
    expect(forecast({ kind: 'seven_day', percent: 2, resetsAt: NOW + 167 * HOUR_MS, now: NOW, samples: [] })).toBeNull()
  })

  test('uses the recent session rate when it is steeper', () => {
    const resetsAt = NOW + 3 * HOUR_MS
    const samples = [{ resetsAt, at: NOW - 20 * 60_000, percent: 20 }]

    const result = forecast({ kind: 'five_hour', percent: 30, resetsAt, now: NOW, samples })

    expect(Number(result?.ratePerHour.toFixed(5))).toBe(30)
  })

  test('has no run-out when the limit lasts past reset', () => {
    const result = forecast({ kind: 'seven_day', percent: 40, resetsAt: NOW + 30 * HOUR_MS, now: NOW, samples: [] })

    expect(result?.runOutAt).toBeNull()
  })
})

describe('rows', () => {
  test('colors amber from 75% and adds the run-out tail', () => {
    const [row] = buildRows({ snapshot: weeklySnapshot(83, 29.2), samples: [], baselines: [], usageCache: null, now: NOW })

    expect(row?.color).toBe('amber')
    expect(row && buildRowText(row, NOW)).toBe('7d 83% (1d 5h) out in 1d 4h')
  })

  test('colors red when the projection passes 130%', () => {
    const [row] = buildRows({ snapshot: weeklySnapshot(60, 120), samples: [], baselines: [], usageCache: null, now: NOW })

    expect(row?.color).toBe('red')
  })

  test('adds per-model rows from a fresh usage cache only', () => {
    const usageCache = {
      fetchedAt: NOW - 60_000,
      buckets: [{ kind: 'weekly_scoped', label: 'Fable', percent: 16, color: 'green' as const, resetsAt: null, runOutAt: null }],
    }

    const fresh = buildRows({ snapshot: weeklySnapshot(10, 100), samples: [], baselines: [], usageCache, now: NOW })
    const stale = buildRows({ snapshot: weeklySnapshot(10, 100), samples: [], baselines: [], usageCache, now: NOW + HOUR_MS })

    expect(fresh.map(row => row.label)).toEqual(['7d', 'Fable'])
    expect(stale.map(row => row.label)).toEqual(['7d'])
  })

  test('reports burn since the session started in the same window', () => {
    const first = weeklySnapshot(80, 29.2)
    const baselines = updateBaselines([], first.limits)

    const [row] = buildRows({ snapshot: weeklySnapshot(83, 29.2), samples: [], baselines, usageCache: null, now: NOW })

    expect(row?.burn).toBe(3)
  })
})

describe('pace', () => {
  test('places the weekly example about 83% through its window', () => {
    const [row] = buildRows({ snapshot: weeklySnapshot(83, 29.2), samples: [], baselines: [], usageCache: null, now: NOW })

    expect(row && Number(findElapsedFraction(row, NOW)?.toFixed(3))).toBe(0.826)
  })

  test('draws the pace tick inside the fill when ahead of pace', () => {
    expect(buildBar({ percent: 60, elapsed: 0.3, cells: 10 })).toEqual([
      { text: '━━━┃━━', isFilled: true },
      { text: '────', isFilled: false },
    ])
  })

  test('draws the pace tick on the track when behind pace', () => {
    expect(buildBar({ percent: 20, elapsed: 0.5, cells: 10 })).toEqual([
      { text: '━━', isFilled: true },
      { text: '───┃────', isFilled: false },
    ])
  })

  test('leaves the tick out when the window is unknown', () => {
    expect(buildBar({ percent: 100, elapsed: null, cells: 4 })).toEqual([{ text: '━━━━', isFilled: true }])
  })
})

describe('runway', () => {
  test('ends the projection at the ceiling with a dot when the limit runs out', () => {
    const [row] = buildRows({ snapshot: weeklySnapshot(83, 29.2), samples: [], baselines: [], usageCache: null, now: NOW })

    const svg = row ? buildRunwaySvg({ row, now: NOW, timeZone: ZONE, layout: FULL_CARD, emphasis: 'plain' }) : null

    expect(svg).toContain('<circle class="halo"')
    expect(svg).toContain('class="tone-amber"')
    expect(row && buildRunwayAlt({ row, now: NOW, timeZone: ZONE, layout: FULL_CARD, emphasis: 'plain' })).toBe('Weekly limit at 83%, resets Sat 11:12am, runs out in 1 day 4 hours')
  })

  test('ends the projection at reset when the limit lasts', () => {
    const [row] = buildRows({ snapshot: weeklySnapshot(40, 30), samples: [], baselines: [], usageCache: null, now: NOW })

    expect(row && buildRunwaySvg({ row, now: NOW, timeZone: ZONE, layout: FULL_CARD, emphasis: 'plain' })).not.toContain('<circle class="halo"')
    expect(row && buildRunwayAlt({ row, now: NOW, timeZone: ZONE, layout: FULL_CARD, emphasis: 'plain' })).toBe('Weekly limit at 40%, resets Sat 12:00pm, on pace for 49% by reset')
  })

  test('says used up once the limit is gone', () => {
    const [row] = buildRows({ snapshot: weeklySnapshot(100, 30), samples: [], baselines: [], usageCache: null, now: NOW })

    expect(row && buildRunwayAlt({ row, now: NOW, timeZone: ZONE, layout: FULL_CARD, emphasis: 'plain' })).toBe('Weekly limit at 100%, resets Sat 12:00pm, used up')
    expect(row && buildRunwaySvg({ row, now: NOW, timeZone: ZONE, layout: COMPACT_CARD, emphasis: 'plain' })).toContain('>used up<')
  })

  test('shortens the facts on the compact card', () => {
    const [row] = buildRows({ snapshot: weeklySnapshot(83, 29.2), samples: [], baselines: [], usageCache: null, now: NOW })

    const svg = row ? buildRunwaySvg({ row, now: NOW, timeZone: ZONE, layout: COMPACT_CARD, emphasis: 'plain' }) : null

    expect(svg).toContain('viewBox="0 0 220 92"')
    expect(svg).toContain('>resets Sat 11:12am<')
    expect(svg).toContain('>out in 1d 4h<')
  })

  test('rings and names the card for the model in use', () => {
    const usageCache = {
      fetchedAt: NOW - 60_000,
      buckets: [{ kind: 'weekly_scoped', label: 'Fable', percent: 16, color: 'green' as const, resetsAt: NOW + 50 * HOUR_MS, runOutAt: null }],
    }
    const [weekly, fable] = buildRows({ snapshot: weeklySnapshot(10, 100), samples: [], baselines: [], usageCache, now: NOW })

    expect(weekly && findCardEmphasis(weekly, 'Fable 5.1')).toBe('plain')
    expect(fable && findCardEmphasis(fable, 'Opus 5.5')).toBe('plain')
    expect(fable && findCardEmphasis(fable, 'Fable 5.1')).toBe('current-model')
    expect(fable && buildRunwaySvg({ row: fable, now: NOW, timeZone: ZONE, layout: COMPACT_CARD, emphasis: 'current-model' }))
      .toContain('<rect class="card card-current"')
    expect(fable && buildRunwaySvg({ row: fable, now: NOW, timeZone: ZONE, layout: COMPACT_CARD, emphasis: 'current-model' })).toContain('>Fable · in use<')
    expect(fable && buildRunwayAlt({ row: fable, now: NOW, timeZone: ZONE, layout: COMPACT_CARD, emphasis: 'current-model' })).toContain('Fable limit, for the model in use, at 16%')
  })

  test('draws nothing without a reset time', () => {
    const usageCache = {
      fetchedAt: NOW - 60_000,
      buckets: [{ kind: 'weekly_scoped', label: 'Fable', percent: 16, color: 'green' as const, resetsAt: null, runOutAt: null }],
    }
    const rows = buildRows({ snapshot: weeklySnapshot(10, 100), samples: [], baselines: [], usageCache, now: NOW })

    expect(rows[1] && buildRunwaySvg({ row: rows[1], now: NOW, timeZone: ZONE, layout: FULL_CARD, emphasis: 'plain' })).toBeNull()
  })
})

describe('full reset', () => {
  test('shows a typed date until that day ends', () => {
    expect(buildResetNotice({ text: '2026-10-22', now: NOW, timeZone: ZONE })).toEqual({ kind: 'active', expires: 'Thu Oct 22', daysLeft: 6 })
    expect(buildResetNotice({ text: '2026-10-15', now: NOW, timeZone: ZONE })).toEqual({ kind: 'none' })
  })

  test('shows the time when one is given', () => {
    expect(buildResetNotice({ text: '2026-10-22T16:00:00Z', now: NOW, timeZone: ZONE })).toEqual({ kind: 'active', expires: 'Oct 22 10:00am', daysLeft: 6 })
  })

  test('hides when empty and flags text that is not a date', () => {
    expect(buildResetNotice({ text: '  ', now: NOW, timeZone: ZONE })).toEqual({ kind: 'none' })
    expect(buildResetNotice({ text: 'next thursday', now: NOW, timeZone: ZONE })).toEqual({ kind: 'unreadable', text: 'next thursday' })
  })
})

describe('reset card', () => {
  test('counts days to the expiry dot with a weekday under each day', () => {
    const svg = drawResetCard({ expires: 'Thu Oct 22', daysLeft: 6, now: NOW, timeZone: ZONE, width: 220 })

    expect(svg).toContain('>6d<')
    expect(svg).toContain('>expires Thu Oct 22<')
    expect(svg).toContain('class="tone-green"')
    expect(svg.match(/class="day"/g)).toHaveLength(7)
  })

  test('turns amber in the last two days and says today on the last one', () => {
    const svg = drawResetCard({ expires: 'Fri Oct 16', daysLeft: 0, now: NOW, timeZone: ZONE, width: 220 })

    expect(svg).toContain('>today<')
    expect(svg).toContain('class="tone-amber"')
  })
})

describe('top bar', () => {
  test('names the model, folder and branch and meters context', () => {
    const bar = { model: 'Fable 5.1', place: { dir: 'netsuite-tools', branch: 'main' }, contextPercent: 28, width: 912 }

    const svg = drawTopBar(bar)

    expect(buildTopBarAlt(bar)).toBe('Fable 5.1, netsuite-tools, main, context 28%')
    expect(svg).toContain('<tspan class="branch" dx="10">main</tspan>')
    expect(svg).toContain('<tspan class="context">28%</tspan>')
    expect(svg).toContain('class="tone-green"')
  })

  test('clips a branch that would run into the context meter', () => {
    const branch = 'feature/a-very-long-branch-name-that-keeps-going-and-going'
    const svg = drawTopBar({ model: 'Fable 5.1', place: { dir: 'netsuite-tools', branch }, contextPercent: 91, width: 448 })

    expect(svg).not.toContain(branch)
    expect(svg).toContain('&#8230;</tspan>')
    expect(svg).toContain('class="tone-red"')
  })

  test('clips the folder when a long model name takes its room', () => {
    const svg = drawTopBar({ model: 'Opus 5.6 (1M context)', place: { dir: 'a-folder-with-a-long-name', branch: 'main' }, contextPercent: 28, width: 448 })

    expect(svg).toMatch(/class="folder" dx="14">a-folder[a-z-]*&#8230;</)
    expect(svg).not.toContain('class="branch"')
  })

  test('keeps the bonsai in place without animating it', () => {
    const svg = drawTopBar({ model: 'Fable 5.1', place: null, contextPercent: 28, width: 912 })

    expect(svg.match(/class="b-leaf /g)).toHaveLength(4)
    expect(svg).not.toContain('b-part')
    expect(svg).not.toContain('clip-path')
    expect(svg).toContain('<text x="46" y="21.5">')
  })
})

describe('band strip', () => {
  test('shares the band width between the cards, 8px apart', () => {
    const widths: number[] = []
    const card = { alt: 'card', draw: (width: number) => { widths.push(width); return '<rect/>' } }
    const topBar = { model: 'Fable 5.1', place: null, contextPercent: 28 }

    const strip = buildBandStrip({ topBar, cards: [card, card, card], width: 1000 })

    expect(strip.svg).toContain('viewBox="0 0 1000 134"')
    expect(strip.svg.match(/<style>/g)).toHaveLength(1)
    expect(widths).toEqual([328, 328, 328])
    expect(strip.svg).toContain('<g transform="translate(672 42)"><rect/></g>')
    expect(strip.alt).toBe('Fable 5.1, context 28%. card. card. card')
  })

  test('wraps the cards when the band is too narrow for one row', () => {
    const card = { alt: 'card', draw: () => '<rect/>' }

    const strip = buildBandStrip({ topBar: { model: 'Fable 5.1', place: null, contextPercent: 28 }, cards: [card, card, card, card], width: 500 })

    expect(strip.svg).toContain('viewBox="0 0 500 234"')
    expect(strip.svg.match(/translate\(254 42\)/g)).toHaveLength(1)
    expect(strip.svg.match(/translate\(0 142\)/g)).toHaveLength(1)
  })

  test('is just the top bar when there are no cards', () => {
    const strip = buildBandStrip({ topBar: { model: 'Fable 5.1', place: null, contextPercent: null }, cards: [], width: 900 })

    expect(strip.svg).toContain('viewBox="0 0 900 34"')
  })
})

describe('loading strip', () => {
  test('grows the bonsai, prunes it, and rests on the full tree within five seconds', () => {
    const svg = buildLoadingStrip({ width: 676, cardCount: 3 })

    expect(svg).toContain('<clipPath id="bonsai-reveal">')
    expect(svg.match(/class="b-part b-leaf /g)).toHaveLength(4)
    expect(svg).toContain('@keyframes b-reveal{')
    expect(svg).not.toContain('infinite')
    const [, cycleMs, plays] = svg.match(/animation-duration:(\d+)ms;animation-iteration-count:([\d.]+)/) ?? []
    expect(Math.round(Number(cycleMs) * Number(plays))).toBeLessThanOrEqual(5000)
    expect(svg).toContain('viewBox="0 0 676 134"')
    expect(svg.match(/<g transform="translate/g)).toHaveLength(3)
    expect(svg).toContain('>Waiting for your first reply<')
  })
})

describe('alerts', () => {
  test('toasts only the highest new threshold and remembers both', () => {
    const rows = buildRows({ snapshot: weeklySnapshot(92, 10), samples: [], baselines: [], usageCache: null, now: NOW })

    const alerts = buildAlerts({ rows, alerted: [], now: NOW })

    expect(alerts).toHaveLength(2)
    expect(alerts.filter(alert => alert.text !== null).map(alert => alert.text)).toEqual(['Weekly limit passed 90%, resets in 10 hours'])
    expect(buildAlerts({ rows, alerted: alerts, now: NOW })).toEqual([])
  })
})

describe('inputs', () => {
  test('reads session usage into a snapshot', () => {
    const result = toSnapshot({
      context: { tokens: 240_000, window: 1_000_000, percent: 24 },
      rateLimits: [{ kind: 'five_hour', percentUsed: 23.5, resetsAt: '2026-10-16T14:00:00Z' }],
    })

    expect(result.limits).toEqual([{ kind: 'five_hour', label: '5hr', percent: 23.5, resetsAt: NOW + 2 * HOUR_MS }])
  })

  test('parses the usage cache and rejects junk', () => {
    const text = JSON.stringify({
      fetchedAt: NOW / 1000,
      buckets: [{ kind: 'weekly_scoped', label: 'Fable', percent: 16, color: 'amber', resetsAt: 1, forecast: { runOutAt: 2 } }],
    })

    expect(parseUsageCache(text)?.buckets[0]).toEqual({
      kind: 'weekly_scoped', label: 'Fable', percent: 16, color: 'amber', resetsAt: 1000, runOutAt: 2000,
    })
    expect(parseUsageCache('{')).toBeNull()
  })

  test('keeps an hour of session samples', () => {
    const snapshot: Snapshot = { ...weeklySnapshot(1, 1), limits: [{ kind: 'five_hour', label: '5hr', percent: 5, resetsAt: NOW }] }
    const old = { resetsAt: NOW, at: NOW - 2 * HOUR_MS, percent: 1 }

    expect(appendSample({ samples: [old], snapshot, now: NOW })).toEqual([{ resetsAt: NOW, at: NOW, percent: 5 }])
  })
})

describe('formatting', () => {
  test('matches the status line durations', () => {
    expect(formatDuration(0)).toBe('now')
    expect(formatDuration(30_000)).toBe('<1m')
    expect(formatDuration(45 * 60_000)).toBe('45m')
    expect(formatDuration(171 * 60_000)).toBe('2h 51m')
    expect(formatDuration(29 * HOUR_MS)).toBe('1d 5h')
  })

  test('says durations in words for a screen reader', () => {
    expect(formatDurationInWords(28 * HOUR_MS)).toBe('1 day 4 hours')
    expect(formatDurationInWords(HOUR_MS + 60_000)).toBe('1 hour 1 minute')
    expect(formatDurationInWords(48 * HOUR_MS)).toBe('2 days')
    expect(formatDurationInWords(30_000)).toBe('under a minute')
  })

  test('shows resets as local clock times', () => {
    expect(formatClock({ at: NOW + 2.85 * HOUR_MS, now: NOW, timeZone: ZONE })).toBe('8:51am')
    expect(formatClock({ at: NOW + 29.2 * HOUR_MS, now: NOW, timeZone: ZONE })).toBe('Sat 11:12am')
    expect(formatClock({ at: NOW + 156 * HOUR_MS, now: NOW, timeZone: ZONE })).toBe('Oct 22 6:00pm')
  })

  test('shortens token counts', () => {
    expect(formatTokens(240_400)).toBe('240k')
    expect(formatTokens(1_000_000)).toBe('1M')
  })
})
