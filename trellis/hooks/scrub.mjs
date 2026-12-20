// Scrubbing a montage's screenshots for the PDF and the slideshow GIF: each one with spots goes
// through ui/assets/scrub.js in the browser already on the machine, and comes back with those spots
// turned to mosaic in its pixels. A box laid over the image instead would leave the real one sitting
// in the PDF underneath.

import { answerPage, inlineJson, runPage } from './headless.mjs'
import { cleanBox } from './montage-files.mjs'

const TAG = 'SCRUB'

function scrubHtml(script, jobs) {
  return answerPage(script, TAG, `
  var jobs = ${inlineJson(jobs)}
  Promise.all(jobs.map(function (job) {
    return new Promise(function (ok, no) {
      var img = new Image()
      img.onload = function () {
        var c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight)
        var x = c.getContext('2d')
        x.drawImage(img, 0, 0)
        mosaicSpots(x, job.spots, 0, 0, img.naturalWidth, img.naturalHeight)
        c.convertToBlob({ type: 'image/jpeg', quality: 0.9 }).then(function (blob) {
          var r = new FileReader()
          r.onload = function () { ok({ id: job.id, image: String(r.result).split(',')[1] }) }
          r.onerror = function () { no(new Error('A screenshot could not be read back')) }
          r.readAsDataURL(blob)
        }, no)
      }
      img.onerror = function () { no(new Error('A screenshot did not load')) }
      img.src = 'data:image/jpeg;base64,' + job.image
    })
  })).then(function (list) { answer(btoa(JSON.stringify(list))) }).catch(fail)`)
}

// The images, by frame id, with each one's spots turned to mosaic; an image with no spots comes
// back as it went
export async function scrubImages($, images, cover, htmlPath) {
  const jobs = Object.entries(images)
    .filter(([id]) => cover[id]?.length)
    .map(([id, image]) => ({ id, image, spots: cover[id].map(cleanBox) }))
  if (!jobs.length) return images
  const script = (await $.fs.read(`${$.plugin.root}/ui/assets/scrub.js`)).replace(/^export /gm, '')
  const answer = await runPage($, scrubHtml(script, jobs), htmlPath, TAG, "The browser didn't scrub the screenshots")
  const out = { ...images }
  for (const { id, image } of JSON.parse(atob(answer))) out[id] = image
  return out
}
