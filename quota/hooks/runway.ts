import type { Row } from '../types'

import { FONT, TONE_CLASS, buildSvg } from './brand'
import { describeRunOut, describeRunOutBriefly, formatClock, formatPercent } from './usage'

type Facts = { left: string; right: string | null }

export type CardEmphasis = 'plain' | 'current-model'

export type Card = { row: Row; now: number; timeZone: string; layout: CardLayout; emphasis: CardEmphasis }

const CARD_CLASS: Record<CardEmphasis, string> = { plain: 'card', 'current-model': 'card card-current' }

export type CardLayout = {
  width: number
  height: number
  pad: number
  radius: number
  headerBaseline: number
  top: number
  bottom: number
  factsRule: number
  factsBaseline: number
  labelSize: number
  figureSize: number
  factSize: number
  dotRadius: number
  haloRadius: number
  buildFacts: (card: Card) => Facts
}

export const FULL_CARD: CardLayout = {
  width: 360,
  height: 132,
  pad: 16,
  radius: 16,
  headerBaseline: 29,
  top: 44,
  bottom: 94,
  factsRule: 108,
  factsBaseline: 124,
  labelSize: 13,
  figureSize: 20,
  factSize: 12.5,
  dotRadius: 4,
  haloRadius: 8,
  buildFacts: ({ row, now, timeZone }) => ({
    left: [
      row.resetsAt === null ? '' : `resets ${formatClock({ at: row.resetsAt, now, timeZone })}`,
      row.burn === null ? '' : `, +${formatPercent(row.burn)} this session`,
    ].join(''),
    right: row.runOutAt === null ? null : describeRunOut(row.runOutAt, now),
  }),
}

export const COMPACT_CARD: CardLayout = {
  width: 220,
  height: 92,
  pad: 12,
  radius: 16,
  headerBaseline: 21,
  top: 36,
  bottom: 62,
  factsRule: 70,
  factsBaseline: 83,
  labelSize: 12,
  figureSize: 15,
  factSize: 11,
  dotRadius: 3,
  haloRadius: 6,
  buildFacts: ({ row, now, timeZone }) => ({
    left: row.resetsAt === null ? '' : `resets ${formatClock({ at: row.resetsAt, now, timeZone })}`,
    right: row.runOutAt === null ? null : describeRunOutBriefly(row.runOutAt, now),
  }),
}

type Point = { x: number; y: number }

type Runway = { start: number; reset: number; now: number }

export const buildCardStyle = (layout: CardLayout): string =>
  [
    '.card{fill:var(--surface);stroke:var(--hair)}.card-current{stroke:var(--tone);stroke-width:1.5}',
    '.rule{stroke:var(--fill)}.rule-chart{stroke:var(--control-edge)}',
    '.accent{stroke:var(--tone)}.dot{fill:var(--tone)}.halo{fill:var(--tone-wash)}',
    `.label{font:600 ${layout.labelSize}px ${FONT};fill:var(--ink)}`,
    `.figure{font:600 ${layout.figureSize}px ${FONT};fill:var(--ink);font-variant-numeric:tabular-nums}`,
    `.fact{font:400 ${layout.factSize}px ${FONT};fill:var(--mute);font-variant-numeric:tabular-nums}`,
    `.fact-warn{font:600 ${layout.factSize}px ${FONT};fill:var(--tone-ink);font-variant-numeric:tabular-nums}`,
  ].join('')

export const escapeText = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const round = (value: number): number => Math.round(value * 10) / 10

const toX = (runway: Runway, at: number, layout: CardLayout): number => {
  const fraction = Math.min(1, Math.max(0, (at - runway.start) / (runway.reset - runway.start)))
  return round(layout.pad + fraction * (layout.width - 2 * layout.pad))
}

const toY = (percent: number, layout: CardLayout): number =>
  round(layout.bottom - (Math.min(100, Math.max(0, percent)) / 100) * (layout.bottom - layout.top))

const findProjectionEnd = (card: Card, runway: Runway): Point | null => {
  const { row, layout } = card
  if (row.runOutAt !== null) {
    return { x: toX(runway, Math.max(row.runOutAt, runway.now), layout), y: layout.top }
  }
  if (row.projectedAtReset === null) {
    return null
  }
  return { x: toX(runway, runway.reset, layout), y: toY(row.projectedAtReset, layout) }
}

const drawProjection = ({ row, layout }: Card, from: Point, end: Point | null): string => {
  if (end === null) {
    return ''
  }
  const line = `<line class="accent" x1="${from.x}" y1="${from.y}" x2="${end.x}" y2="${end.y}" stroke-width="1.5" stroke-dasharray="4 3"/>`
  if (row.runOutAt === null) {
    return line
  }
  const halo = `<circle class="halo" cx="${end.x}" cy="${end.y}" r="${layout.haloRadius}"/>`
  return `${line}${halo}<circle class="dot" cx="${end.x}" cy="${end.y}" r="${layout.dotRadius}"/>`
}

export const drawCardHeader = ({ layout, label, figure }: { layout: CardLayout; label: string; figure: string }): string =>
  [
    `<text class="label" x="${layout.pad}" y="${layout.headerBaseline}">${escapeText(label)}</text>`,
    `<text class="figure" x="${layout.width - layout.pad}" y="${layout.headerBaseline + 2}" text-anchor="end">${figure}</text>`,
  ].join('')

const buildCardLabel = ({ row, emphasis }: Card): string => (emphasis === 'current-model' ? `${row.label} · in use` : row.label)

const drawFacts = (card: Card): string => {
  const { layout } = card
  const facts = layout.buildFacts(card)
  const right = facts.right === null
    ? ''
    : `<text class="fact-warn" x="${layout.width - layout.pad}" y="${layout.factsBaseline}" text-anchor="end">${facts.right}</text>`
  return [
    `<line class="rule" x1="${layout.pad}" y1="${layout.factsRule}" x2="${layout.width - layout.pad}" y2="${layout.factsRule}"/>`,
    `<text class="fact" x="${layout.pad}" y="${layout.factsBaseline}">${facts.left}</text>`,
    right,
  ].join('')
}

const drawChart = (card: Card, runway: Runway): string => {
  const { row, layout } = card
  const origin = { x: toX(runway, runway.start, layout), y: layout.bottom }
  const current = { x: toX(runway, runway.now, layout), y: toY(row.percent, layout) }
  const area = `${origin.x},${layout.bottom} ${current.x},${current.y} ${current.x},${layout.bottom}`
  const right = layout.width - layout.pad
  return [
    `<line class="rule-chart" x1="${layout.pad}" y1="${layout.top}" x2="${right}" y2="${layout.top}" stroke-dasharray="2 3"/>`,
    `<line class="rule-chart" x1="${layout.pad}" y1="${layout.bottom}" x2="${right}" y2="${layout.bottom}"/>`,
    `<line class="rule-chart" x1="${current.x}" y1="${layout.top}" x2="${current.x}" y2="${layout.bottom}"/>`,
    `<polygon class="halo" points="${area}"/>`,
    `<line class="accent" x1="${origin.x}" y1="${origin.y}" x2="${current.x}" y2="${current.y}" stroke-width="2" stroke-linecap="round"/>`,
    drawProjection(card, current, findProjectionEnd(card, runway)),
  ].join('')
}

export const findCardEmphasis = (row: Row, model: string): CardEmphasis =>
  row.kind === 'weekly_scoped' && model.toLowerCase().includes(row.label.toLowerCase()) ? 'current-model' : 'plain'

const describePace = ({ row, now }: Card): string => {
  if (row.runOutAt !== null) {
    return describeRunOut(row.runOutAt, now)
  }
  return row.projectedAtReset === null ? '' : `on pace for ${formatPercent(row.projectedAtReset)} by reset`
}

export const buildRunwayAlt = (card: Card): string => {
  const { row, emphasis } = card
  const name = emphasis === 'current-model' ? `${row.label} limit, for the model in use,` : `${row.label} limit`
  return [`${name} at ${formatPercent(row.percent)}`, card.layout.buildFacts(card).left, describePace(card)]
    .filter(part => part !== '')
    .join(', ')
}

export const canDrawRunway = (row: Row): boolean => row.windowStartAt !== null && row.resetsAt !== null

export const drawRunwayCard = (card: Card): string => {
  const { row, layout } = card
  if (row.windowStartAt === null || row.resetsAt === null) {
    return ''
  }
  const runway = { start: row.windowStartAt, reset: row.resetsAt, now: card.now }

  return [
    `<g class="${TONE_CLASS[row.color]}">`,
    `<rect class="${CARD_CLASS[card.emphasis]}" x="1" y="1" width="${layout.width - 2}" height="${layout.height - 2}" rx="${layout.radius}"/>`,
    drawCardHeader({ layout, label: buildCardLabel(card), figure: formatPercent(row.percent) }),
    drawChart(card, runway),
    drawFacts(card),
    '</g>',
  ].join('')
}

export const buildRunwaySvg = (card: Card): string | null => {
  const { width, height } = card.layout
  return canDrawRunway(card.row) ? buildSvg({ width, height, style: buildCardStyle(card.layout), body: drawRunwayCard(card) }) : null
}
