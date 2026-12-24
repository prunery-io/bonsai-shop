const POT_LANDED_MS = 300
const TRUNK_GROWN_MS = 700
const PRUNE_START_MS = 1700
const FADE_START_MS = PRUNE_START_MS + 900
const FADE_END_MS = FADE_START_MS + 300
const CYCLE_MS = FADE_END_MS + 400
const PLAYS_UNTIL_REGROWN = 1 + PRUNE_START_MS / CYCLE_MS
const POP_MS = 250
const DROP_MS = 380
const POT_RISE = 6
const LEAF_FALL = 25
const EASE_OUT = 'cubic-bezier(.215,.61,.355,1)'
const EASE_IN = 'cubic-bezier(.55,.085,.68,.53)'
const VIEWBOX = '16 14 76 76'
const BONSAI_REVEAL_ID = 'bonsai-reveal'

export const LOGO_X = 14
export const LOGO_HEIGHT = 23
export const LOGO_TEXT_X = 46

type Stop = { at: number; ease?: string; css: string }

type Leaf = { name: string; popAt: number; dropAt: number; drift: number; rect: string }

const LEAVES: readonly Leaf[] = [
  { name: 'b-top', popAt: 1100, dropAt: PRUNE_START_MS + 250, drift: 0, rect: 'x="41" y="15.2" width="26" height="9" rx="4.5"' },
  { name: 'b-middle', popAt: 900, dropAt: PRUNE_START_MS + 400, drift: 0, rect: 'x="29.5" y="26.5" width="49" height="9" rx="4.5"' },
  { name: 'b-left', popAt: TRUNK_GROWN_MS, dropAt: PRUNE_START_MS + 550, drift: -6, rect: 'x="18.5" y="37.8" width="34" height="9" rx="4.5"' },
  { name: 'b-right', popAt: TRUNK_GROWN_MS, dropAt: PRUNE_START_MS + 550, drift: 6, rect: 'x="55.5" y="37.8" width="34" height="9" rx="4.5"' },
]

const POT_PATH = 'M28,74 H80 C80,81 74,85 67,85 H41 C34,85 28,81 28,74 Z'
const TRUNK_PATH = 'M62,43 C62,49 56,50.5 50,53 C40,57 33.5,63 33,75 H71 C66,69.5 60,67.5 60,63.5 C60,60 64,58.5 66.5,56.5 C70.5,53.5 72,49.5 72,43 Z'

const toPercent = (ms: number): string => `${Math.round((ms / CYCLE_MS) * 100_000) / 1000}%`

const buildKeyframes = (name: string, stops: readonly Stop[]): string => {
  const frames = stops.map(({ at, ease, css }) => `${toPercent(at)}{${css}${ease === undefined ? '' : `animation-timing-function:${ease};`}}`)
  return `@keyframes ${name}{${frames.join('')}}`
}

const leafState = (args: { opacity: number; scale: number; dx?: number; dy?: number }): string =>
  `opacity:${args.opacity};transform:translate(${args.dx ?? 0}px,${args.dy ?? 0}px) scale(${args.scale});`

const buildLeafKeyframes = (leaf: Leaf): string =>
  buildKeyframes(leaf.name, [
    { at: 0, css: leafState({ opacity: 0, scale: 0.35 }) },
    { at: leaf.popAt, ease: EASE_OUT, css: leafState({ opacity: 0, scale: 0.35 }) },
    { at: leaf.popAt + POP_MS, css: leafState({ opacity: 1, scale: 1 }) },
    { at: leaf.dropAt, ease: EASE_IN, css: leafState({ opacity: 1, scale: 1 }) },
    { at: leaf.dropAt + DROP_MS, css: leafState({ opacity: 0, scale: 1, dx: leaf.drift, dy: LEAF_FALL }) },
    { at: CYCLE_MS, css: leafState({ opacity: 0, scale: 0.35 }) },
  ])

const buildPotKeyframes = (): string =>
  buildKeyframes('b-pot', [
    { at: 0, ease: EASE_OUT, css: `opacity:0;transform:translateY(${POT_RISE}px);` },
    { at: POT_LANDED_MS, css: 'opacity:1;transform:translateY(0);' },
    { at: FADE_START_MS, css: 'opacity:1;transform:translateY(0);' },
    { at: FADE_END_MS, css: 'opacity:0;transform:translateY(0);' },
    { at: CYCLE_MS, css: `opacity:0;transform:translateY(${POT_RISE}px);` },
  ])

const buildTrunkKeyframes = (): string =>
  buildKeyframes('b-trunk', [
    { at: 0, css: 'opacity:1;' },
    { at: FADE_START_MS, css: 'opacity:1;' },
    { at: FADE_END_MS, css: 'opacity:0;' },
    { at: CYCLE_MS, css: 'opacity:0;' },
  ])

const buildRevealKeyframes = (): string =>
  buildKeyframes('b-reveal', [
    { at: 0, css: 'transform:scaleY(0);' },
    { at: POT_LANDED_MS, ease: EASE_OUT, css: 'transform:scaleY(0);' },
    { at: TRUNK_GROWN_MS, css: 'transform:scaleY(1);' },
    { at: FADE_END_MS, css: 'transform:scaleY(1);' },
    { at: CYCLE_MS, css: 'transform:scaleY(0);' },
  ])

export const BONSAI_REST_STYLE = '.b-leaf{fill:var(--green)}.b-pot{fill:var(--teal)}.b-trunk{fill:var(--brown)}'

export const buildBonsaiStyle = (): string =>
  [
    BONSAI_REST_STYLE,
    `.b-part{transform-box:fill-box;animation-duration:${CYCLE_MS}ms;animation-iteration-count:${PLAYS_UNTIL_REGROWN};animation-fill-mode:both;animation-timing-function:linear}`,
    '.b-leaf{transform-origin:50% 50%}',
    '.b-pot{animation-name:b-pot}',
    '.b-trunk{animation-name:b-trunk}',
    '.b-reveal{transform-origin:50% 100%;animation-name:b-reveal}',
    LEAVES.map(leaf => `.${leaf.name}{animation-name:${leaf.name}}`).join(''),
    buildPotKeyframes(),
    buildTrunkKeyframes(),
    buildRevealKeyframes(),
    LEAVES.map(buildLeafKeyframes).join(''),
  ].join('')

export const buildBonsaiReveal = (): string =>
  `<clipPath id="${BONSAI_REVEAL_ID}"><rect class="b-part b-reveal" x="30" y="42" width="45" height="34"/></clipPath>`

export const drawBonsai = (args: { x: number; y: number; height: number; isAnimated: boolean }): string => {
  const part = args.isAnimated ? 'b-part ' : ''
  const trunkClip = args.isAnimated ? ` clip-path="url(#${BONSAI_REVEAL_ID})"` : ''
  return [
    `<svg x="${args.x}" y="${args.y}" width="${args.height}" height="${args.height}" viewBox="${VIEWBOX}" overflow="visible">`,
    `<path class="${part}b-trunk"${trunkClip} d="${TRUNK_PATH}"/>`,
    ...LEAVES.map(leaf => `<rect class="${part}b-leaf ${leaf.name}" ${leaf.rect}/>`),
    `<g class="${part}b-pot"><path d="${POT_PATH}"/><rect x="23.3" y="70.3" width="61.4" height="7.4" rx="3.7"/><rect x="39" y="81.5" width="10" height="7" rx="3.5"/><rect x="59" y="81.5" width="10" height="7" rx="3.5"/></g>`,
    '</svg>',
  ].join('')
}
