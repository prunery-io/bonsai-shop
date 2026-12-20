// The montage GIF: the screenshots played in order, kept next to the PDF. Built by the same
// Chromium browser that prints the PDF, running ui/assets/gif.js headless and handing the file
// back through the page it dumps, so there is nothing to install. Only screenshot steps go in.

import { answerOf, answerPage, inlineJson, runPage } from './headless.mjs'

// A write over 4 MiB is refused, so a GIF that comes out bigger is built again narrower
const WIDTHS = [800, 560]
const WRITE_MAX = 4 * 1024 * 1024 - 1024
// Hundredths of a second on each step, and longer on the last before it loops
const STEP_CS = 200
const LAST_CS = 400
const TAG = 'GIF'
const NO_GIF = 'The browser did not build the GIF'

function gifHtml(encoder, images, width) {
  return answerPage(String(encoder).replace(/^export /gm, ''), TAG, `
  var srcs = ${inlineJson(images.map(b64 => `data:image/jpeg;base64,${b64}`))}
  Promise.all(srcs.map(function (src) {
    return new Promise(function (ok, no) {
      var img = new Image()
      img.onload = function () { ok(img) }
      img.onerror = function () { no(new Error('A screenshot did not load')) }
      img.src = src
    })
  })).then(function (imgs) {
    var W = Math.min(${width}, imgs[0].naturalWidth)
    var H = Math.round(imgs[0].naturalHeight * W / imgs[0].naturalWidth)
    var c = document.createElement('canvas')
    c.width = W
    c.height = H
    var x = c.getContext('2d', { willReadFrequently: true })
    var frames = imgs.map(function (img, i) {
      x.fillStyle = '#fff'
      x.fillRect(0, 0, W, H)
      var s = Math.min(W / img.naturalWidth, H / img.naturalHeight)
      var w = img.naturalWidth * s, h = img.naturalHeight * s
      x.drawImage(img, (W - w) / 2, (H - h) / 2, w, h)
      return { rgba: x.getImageData(0, 0, W, H).data, delay: i === imgs.length - 1 ? ${LAST_CS} : ${STEP_CS} }
    })
    var bytes = encodeGif(W, H, frames)
    var bin = ''
    for (var i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768))
    answer(btoa(bin))
  }).catch(fail)`)
}

// The answer out of the dumped page: the GIF's base64, or the reason it failed
export const gifFromDump = text => answerOf(text, TAG, NO_GIF)

// Builds the GIF from base64 JPEGs and writes it; answers its path
export async function printGif($, images, htmlPath, gifPath) {
  if (!images.length) throw new Error('A GIF needs at least one screenshot')
  const encoder = await $.fs.read(`${$.plugin.root}/ui/assets/gif.js`)
  for (const width of WIDTHS) {
    const gif = await runPage($, gifHtml(encoder, images, width), htmlPath, TAG, NO_GIF)
    if (gif.length * 0.75 > WRITE_MAX) continue
    await $.fs.write(gifPath, { base64: gif })
    return gifPath
  }
  throw new Error('The GIF came out over 4 MB even at its smallest')
}
