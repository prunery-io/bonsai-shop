import { BONSAI_REST_STYLE } from './bonsai'
import { buildSvg } from './brand'
import { RESET_CARD_STYLE } from './reset-card'
import { COMPACT_CARD, buildCardStyle } from './runway'
import { TOP_BAR_HEIGHT, TOP_BAR_MIN_WIDTH, TOP_BAR_STYLE, buildTopBarAlt, drawTopBar } from './topbar'
import type { TopBar } from './topbar'

const STRIP_GAP = 8

// Room for the longest reset date beside the longest run-out
const MIN_CARD_WIDTH = 216

export type StripCard = { alt: string; draw: (width: number) => string }

export type StripLayout = { width: number; height: number; cardWidth: number; cardsTop: number; columns: number }

const STRIP_STYLE = [BONSAI_REST_STYLE, TOP_BAR_STYLE, buildCardStyle(COMPACT_CARD), RESET_CARD_STYLE].join('')

export const layOutStrip = (args: { width: number; cardCount: number }): StripLayout => {
  const width = Math.round(Math.max(TOP_BAR_MIN_WIDTH, args.width))
  const columnsThatFit = Math.floor((width + STRIP_GAP) / (MIN_CARD_WIDTH + STRIP_GAP))
  const columns = Math.max(1, Math.min(args.cardCount, columnsThatFit))
  const rowCount = Math.ceil(args.cardCount / columns)
  return {
    width,
    height: TOP_BAR_HEIGHT + rowCount * (STRIP_GAP + COMPACT_CARD.height),
    cardWidth: Math.round(((width - (columns - 1) * STRIP_GAP) / columns) * 10) / 10,
    cardsTop: TOP_BAR_HEIGHT + STRIP_GAP,
    columns,
  }
}

export const findCardCorner = (layout: StripLayout, index: number): { x: number; y: number } => ({
  x: Math.round((index % layout.columns) * (layout.cardWidth + STRIP_GAP) * 10) / 10,
  y: layout.cardsTop + Math.floor(index / layout.columns) * (COMPACT_CARD.height + STRIP_GAP),
})

export const buildBandStrip = (args: { topBar: Omit<TopBar, 'width'>; cards: readonly StripCard[]; width: number }): { svg: string; alt: string } => {
  const layout = layOutStrip({ width: args.width, cardCount: args.cards.length })
  const topBar = { ...args.topBar, width: layout.width }
  const cards = args.cards.map((card, index) => {
    const { x, y } = findCardCorner(layout, index)
    return `<g transform="translate(${x} ${y})">${card.draw(layout.cardWidth)}</g>`
  })

  return {
    svg: buildSvg({ width: layout.width, height: layout.height, style: STRIP_STYLE, body: [drawTopBar(topBar), ...cards].join('') }),
    alt: [buildTopBarAlt(topBar), ...args.cards.map(card => card.alt)].join('. '),
  }
}
