import type { Color } from '../types'

import { FONT, TONE_CLASS } from './brand'
import { COMPACT_CARD, drawCardHeader } from './runway'
import type { CardLayout } from './runway'

const DAY_MS = 86_400_000
const URGENT_DAYS = 2
const LABELED_DAYS_MAX = 7
const STRIP_Y = 44
const DAY_LABEL_Y = 58

type ResetCard = { expires: string; daysLeft: number; now: number; timeZone: string; width: number }

type Track = { today: number; expiry: number }

const round = (value: number): number => Math.round(value * 10) / 10

const toLayout = (width: number): CardLayout => ({ ...COMPACT_CARD, width })

const toTrack = (layout: CardLayout): Track => ({
  today: layout.pad + 4,
  expiry: layout.width - layout.pad - layout.haloRadius - 2,
})

const toX = (track: Track, day: number, daysLeft: number): number =>
  round(track.today + ((track.expiry - track.today) * day) / daysLeft)

const describeDaysLeft = (daysLeft: number): string => {
  if (daysLeft === 0) {
    return 'today'
  }
  return daysLeft === 1 ? '1 day left' : `${daysLeft} days left`
}

const formatDaysLeft = (daysLeft: number): string => (daysLeft === 0 ? 'today' : `${daysLeft}d`)

const drawDayTicks = (track: Track, daysLeft: number): string =>
  Array.from({ length: Math.max(0, daysLeft - 1) }, (_, index) => {
    const x = toX(track, index + 1, daysLeft)
    return `<line class="rule-chart" x1="${x}" y1="${STRIP_Y - 3}" x2="${x}" y2="${STRIP_Y + 3}"/>`
  }).join('')

const drawDayLabels = (track: Track, { daysLeft, now, timeZone }: ResetCard): string => {
  if (daysLeft === 0 || daysLeft > LABELED_DAYS_MAX) {
    return ''
  }
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'narrow' })
  return Array.from({ length: daysLeft + 1 }, (_, day) =>
    `<text class="day" x="${toX(track, day, daysLeft)}" y="${DAY_LABEL_Y}" text-anchor="middle">${weekday.format(now + day * DAY_MS)}</text>`,
  ).join('')
}

const drawStrip = (layout: CardLayout, card: ResetCard): string => {
  const track = toTrack(layout)
  const today = card.daysLeft === 0 ? '' : `<circle class="today" cx="${track.today}" cy="${STRIP_Y}" r="2.5"/>`
  return [
    `<line class="rule-chart" x1="${track.today}" y1="${STRIP_Y}" x2="${track.expiry}" y2="${STRIP_Y}" stroke-dasharray="2 3"/>`,
    drawDayTicks(track, card.daysLeft),
    today,
    `<circle class="halo" cx="${track.expiry}" cy="${STRIP_Y}" r="${layout.haloRadius}"/>`,
    `<circle class="dot" cx="${track.expiry}" cy="${STRIP_Y}" r="${layout.dotRadius}"/>`,
    drawDayLabels(track, card),
  ].join('')
}

const drawFacts = (layout: CardLayout, expires: string): string =>
  [
    `<line class="rule" x1="${layout.pad}" y1="${layout.factsRule}" x2="${layout.width - layout.pad}" y2="${layout.factsRule}"/>`,
    `<text class="fact" x="${layout.pad}" y="${layout.factsBaseline}">expires ${expires}</text>`,
  ].join('')

export const buildResetCardAlt = ({ expires, daysLeft }: { expires: string; daysLeft: number }): string =>
  `Full reset expires ${expires}, ${describeDaysLeft(daysLeft)}`

export const RESET_CARD_STYLE = `.today{fill:var(--mute)}.day{font:400 11px ${FONT};fill:var(--mute)}`

export const drawResetCard = (card: ResetCard): string => {
  const layout = toLayout(card.width)
  const tone: Color = card.daysLeft <= URGENT_DAYS ? 'amber' : 'green'
  return [
    `<g class="${TONE_CLASS[tone]}">`,
    `<rect class="card" x="1" y="1" width="${layout.width - 2}" height="${layout.height - 2}" rx="${layout.radius}"/>`,
    drawCardHeader({ layout, label: 'Full reset', figure: formatDaysLeft(card.daysLeft) }),
    drawStrip(layout, card),
    drawFacts(layout, card.expires),
    '</g>',
  ].join('')
}
