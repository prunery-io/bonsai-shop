import type { EngineInterface } from 'claude-code'

import type { Color } from '../types'

import { TOKENS } from './tokens'

export const FONT = "'Figtree',system-ui,sans-serif"
export const MONO = 'ui-monospace,"SF Mono",Menlo,Consolas,monospace'

const FONT_WEIGHTS = [400, 600]

// The neutral grounds Trellis sits on in the app. The brand's own dark ground is near black and
// disappears against Claude's gray
const APP_GROUNDS = `
svg{--bg:#faf9f6;--ink:#1f1e1d;--mute:#6b6a66;--hair:#e6e4df;--fill:color-mix(in srgb, var(--ink) 14%, transparent)}
@media (prefers-color-scheme:dark){
  svg{--bg:#1f1f1e;--ink:#ececea;--mute:#9d9c98;--hair:#2e2e2c}
}
`

// High contrast takes the person's own colors, and the words carry the state
const HIGH_CONTRAST = `
@media (forced-colors:active){
  svg{
    --surface:Canvas;--ink:CanvasText;--mute:CanvasText;--hair:CanvasText;--control-edge:CanvasText;
    --green:CanvasText;--teal:CanvasText;--brown:CanvasText;--bad:CanvasText;--ok-ink:CanvasText;--warn-ink:CanvasText;
  }
}
`

// Amber is too light to see as a line on a light card, so its lines take the ink its words do
const TONES = [
  '.tone-green{--tone:var(--green);--tone-ink:var(--ok-ink);--tone-wash:var(--ok-wash)}',
  '.tone-amber{--tone:var(--warn-ink);--tone-ink:var(--warn-ink);--tone-wash:var(--warn-wash)}',
  '.tone-red{--tone:var(--bad);--tone-ink:color-mix(in srgb, var(--bad) 85%, var(--ink));--tone-wash:var(--bad-wash)}',
].join('')

export const TONE_CLASS: Record<Color, string> = { green: 'tone-green', amber: 'tone-amber', red: 'tone-red' }

// Empty until the files are read, and the system font draws until then
let fontFaces = ''

export async function loadFonts($: EngineInterface) {
  const faces = await Promise.all(
    FONT_WEIGHTS.map(async weight => {
      const { base64 } = await $.fs.read(`${$.plugin.root}/assets/figtree-${weight}.woff2`, { as: 'bytes' })
      return `@font-face{font-family:'Figtree';font-weight:${weight};src:url(data:font/woff2;base64,${base64}) format('woff2')}`
    }),
  )
  fontFaces = faces.join('')
}

// A 1px border needs its rectangle a pixel in from every edge to draw whole
export const drawFrame = (args: { className: string; width: number; height: number; radius: number }): string =>
  `<rect class="${args.className}" x="1" y="1" width="${args.width - 2}" height="${args.height - 2}" rx="${args.radius}"/>`

export const buildSvg = (args: { width: number; height: number; style: string; body: string }): string =>
  [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${args.width} ${args.height}" width="${args.width}" height="${args.height}">`,
    `<style>${fontFaces}${TOKENS}${APP_GROUNDS}${HIGH_CONTRAST}${TONES}${args.style}</style>`,
    args.body,
    '</svg>',
  ].join('')
