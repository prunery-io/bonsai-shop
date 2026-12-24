import { findCardCorner, layOutStrip } from './band-strip'
import type { StripLayout } from './band-strip'
import { LOGO_HEIGHT, LOGO_TEXT_X, LOGO_X, buildBonsaiReveal, buildBonsaiStyle, drawBonsai } from './bonsai'
import { buildSvg } from './brand'
import { COMPACT_CARD, buildCardStyle } from './runway'
import { TOP_BAR_HEIGHT, TOP_BAR_STYLE } from './topbar'

const PLACEHOLDER_CARDS = 3
const SWEEP_WIDTH = 140
const SWEEP_PLAYS = 2
const TITLE = 'Waiting for your first reply'
const ASIDE = 'Claude Code sends your limits with it'

export const LOADING_ALT = `${TITLE}. ${ASIDE}.`

const buildStyle = (layout: StripLayout): string => [
  TOP_BAR_STYLE,
  buildCardStyle(COMPACT_CARD),
  '.ghost{fill:var(--fill)}',
  buildBonsaiStyle(),
  '.shine{stop-color:var(--ink)}',
  `.sweep{animation:sweep 1.8s ease-in-out ${SWEEP_PLAYS} both}@keyframes sweep{from{transform:translateX(-${SWEEP_WIDTH + 20}px)}to{transform:translateX(${layout.width + 40}px)}}`,
  '@media (prefers-reduced-motion:reduce){.sweep{display:none}.b-part{animation:none}}',
].join('')

const drawLogo = (): string => drawBonsai({ x: LOGO_X, y: (TOP_BAR_HEIGHT - LOGO_HEIGHT) / 2, height: LOGO_HEIGHT, isAnimated: true })

const drawWaitingBar = (layout: StripLayout): string =>
  [
    `<rect class="bar" x="1" y="1" width="${layout.width - 2}" height="${TOP_BAR_HEIGHT - 2}" rx="${(TOP_BAR_HEIGHT - 2) / 2}"/>`,
    drawLogo(),
    `<text class="model" x="${LOGO_TEXT_X}" y="21.5">${TITLE}</text>`,
    `<text class="muted" x="${layout.width - 16}" y="21.5" text-anchor="end">${ASIDE}</text>`,
  ].join('')

const drawPlaceholderCard = (layout: StripLayout, index: number): string => {
  const { x, y } = findCardCorner(layout, index)
  return [
    `<g transform="translate(${x} ${y})">`,
    `<rect class="card" x="1" y="1" width="${layout.cardWidth - 2}" height="${COMPACT_CARD.height - 2}" rx="${COMPACT_CARD.radius}"/>`,
    '<rect class="ghost" x="12" y="14" width="44" height="8" rx="4"/>',
    `<rect class="ghost" x="${layout.cardWidth - 48}" y="11" width="36" height="13" rx="5"/>`,
    `<line class="rule" x1="12" y1="${COMPACT_CARD.bottom}" x2="${layout.cardWidth - 12}" y2="${COMPACT_CARD.bottom}"/>`,
    `<line class="rule" x1="12" y1="${COMPACT_CARD.factsRule}" x2="${layout.cardWidth - 12}" y2="${COMPACT_CARD.factsRule}"/>`,
    '<rect class="ghost" x="12" y="77" width="78" height="7" rx="3.5"/>',
    '</g>',
  ].join('')
}

const drawDefs = (layout: StripLayout): string => {
  const cardClips = Array.from({ length: PLACEHOLDER_CARDS }, (_, index) => {
    const { x, y } = findCardCorner(layout, index)
    return `<rect x="${x + 1}" y="${y + 1}" width="${layout.cardWidth - 2}" height="${COMPACT_CARD.height - 2}" rx="${COMPACT_CARD.radius}"/>`
  }).join('')
  return [
    '<defs>',
    buildBonsaiReveal(),
    `<clipPath id="cards">${cardClips}</clipPath>`,
    '<linearGradient id="shine" x1="0" x2="1">',
    '<stop class="shine" offset="0" stop-opacity="0"/><stop class="shine" offset=".5" stop-opacity=".07"/><stop class="shine" offset="1" stop-opacity="0"/>',
    '</linearGradient>',
    '</defs>',
  ].join('')
}

export const buildLoadingStrip = (width: number): string => {
  const layout = layOutStrip({ width, cardCount: PLACEHOLDER_CARDS })
  return buildSvg({
    width: layout.width,
    height: layout.height,
    style: buildStyle(layout),
    body: [
      drawDefs(layout),
      drawWaitingBar(layout),
      ...Array.from({ length: PLACEHOLDER_CARDS }, (_, index) => drawPlaceholderCard(layout, index)),
      `<g clip-path="url(#cards)"><rect class="sweep" x="0" y="${layout.cardsTop}" width="${SWEEP_WIDTH}" height="${layout.height - layout.cardsTop}" fill="url(#shine)"/></g>`,
    ].join(''),
  })
}
