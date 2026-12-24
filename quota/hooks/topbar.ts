import type { Place } from '../types'

import { LOGO_HEIGHT, LOGO_TEXT_X, LOGO_X, drawBonsai } from './bonsai'
import { FONT, MONO, TONE_CLASS, drawFrame } from './brand'
import { escapeText } from './runway'
import { colorByPercent, formatPercent } from './usage'

export const TOP_BAR_MIN_WIDTH = 448

export const TOP_BAR_HEIGHT = 34
export const TOP_BAR_PAD = 16
export const TOP_BAR_BASELINE = 21.5
const METER_WIDTH = 56
const METER_BLOCK = METER_WIDTH + 96
const FOLDER_MAX = 28
const CHAR_PX = 6.6
const MIN_CLIPPED_CHARS = 6
const ELLIPSIS = '&#8230;'
const GAPS_PX = 26
const NOT_MEASURED = 'context not measured yet'

export type TopBar = { model: string; place: Place | null; contextPercent: number | null; width: number }

const clipToMarkup = (text: string, max: number): string =>
  text.length > max ? `${escapeText(text.slice(0, Math.max(1, max - 1)))}${ELLIPSIS}` : escapeText(text)

export const TOP_BAR_STYLE = [
  '.bar{fill:var(--surface);stroke:var(--hair)}',
  '.track{fill:var(--fill)}.fill{fill:var(--tone)}',
  `.model,.context{font:600 13px ${FONT};fill:var(--ink)}`,
  `.folder{font:400 13px ${FONT};fill:var(--ink)}`,
  `.branch{font:400 11.5px ${MONO};fill:var(--mute)}`,
  `.muted{font:400 12px ${FONT};fill:var(--mute)}`,
  '.context{font-variant-numeric:tabular-nums}',
].join('')

const drawPlace = ({ model, place, width }: TopBar): string => {
  if (place === null) {
    return `<text x="${LOGO_TEXT_X}" y="${TOP_BAR_BASELINE}"><tspan class="model">${escapeText(model)}</tspan></text>`
  }
  const roomPx = width - TOP_BAR_PAD - LOGO_TEXT_X - METER_BLOCK - GAPS_PX
  const roomChars = Math.floor(roomPx / CHAR_PX) - model.length
  const folderChars = Math.max(MIN_CLIPPED_CHARS, Math.min(place.dir.length, FOLDER_MAX, roomChars))
  const branchChars = roomChars - folderChars
  const branch = place.branch === null || branchChars < MIN_CLIPPED_CHARS ? '' : clipToMarkup(place.branch, branchChars)
  return [
    `<text x="${LOGO_TEXT_X}" y="${TOP_BAR_BASELINE}">`,
    `<tspan class="model">${escapeText(model)}</tspan>`,
    `<tspan class="folder" dx="14">${clipToMarkup(place.dir, folderChars)}</tspan>`,
    branch === '' ? '' : `<tspan class="branch" dx="10">${branch}</tspan>`,
    '</text>',
  ].join('')
}

const drawContext = ({ contextPercent, width }: TopBar): string => {
  const meterX = width - TOP_BAR_PAD - METER_WIDTH
  if (contextPercent === null) {
    return `<text class="muted" x="${width - TOP_BAR_PAD}" y="${TOP_BAR_BASELINE}" text-anchor="end">${NOT_MEASURED}</text>`
  }
  const filled = Math.round((Math.min(100, contextPercent) / 100) * METER_WIDTH * 10) / 10
  return [
    `<text x="${meterX - 10}" y="${TOP_BAR_BASELINE}" text-anchor="end"><tspan class="muted">context </tspan><tspan class="context">${formatPercent(contextPercent)}</tspan></text>`,
    `<rect class="track" x="${meterX}" y="15" width="${METER_WIDTH}" height="4" rx="2"/>`,
    `<rect class="fill" x="${meterX}" y="15" width="${filled}" height="4" rx="2"/>`,
  ].join('')
}

export const buildTopBarAlt = ({ model, place, contextPercent }: Omit<TopBar, 'width'>): string =>
  [model, place?.dir, place?.branch, contextPercent === null ? NOT_MEASURED : `context ${formatPercent(contextPercent)}`]
    .filter(part => part !== null && part !== undefined)
    .join(', ')

export const drawTopBarFrame = (width: number): string =>
  drawFrame({ className: 'bar', width, height: TOP_BAR_HEIGHT, radius: (TOP_BAR_HEIGHT - 2) / 2 })

export const drawTopBar = (bar: TopBar): string =>
  [
    `<g class="${TONE_CLASS[bar.contextPercent === null ? 'green' : colorByPercent(bar.contextPercent)]}">`,
    drawTopBarFrame(bar.width),
    drawBonsai({ x: LOGO_X, y: (TOP_BAR_HEIGHT - LOGO_HEIGHT) / 2, height: LOGO_HEIGHT, isAnimated: false }),
    drawPlace(bar),
    drawContext(bar),
    '</g>',
  ].join('')
