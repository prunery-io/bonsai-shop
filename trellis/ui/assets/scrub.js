// The scrub: each spot on a drawn screenshot turned to mosaic. The patch is averaged down to
// blocks about half a line of text tall, each block's color is shifted by noise, and the blocks are
// drawn back square. The noise is what keeps a plain mosaic from being matched back to its text,
// so what was under it is gone from the pixels and not only hidden. Run by a headless browser for the PDF and the GIF, and by the
// video encoder frame by frame.

var BLOCK_MIN = 8
var BLOCK_MAX = 20
// How far each channel of a block's color may be pushed either way
var NOISE = 28

// `x` is a 2d context with the screenshot drawn at (ox, oy), w by h; spots in fractions of it
export function mosaicSpots(x, spots, ox, oy, w, h) {
  var cw = x.canvas.width
  var ch = x.canvas.height
  spots.forEach(function (r) {
    var sx = Math.max(0, Math.floor(ox + r.x * w))
    var sy = Math.max(0, Math.floor(oy + r.y * h))
    var sw = Math.min(cw - sx, Math.ceil(r.w * w))
    var sh = Math.min(ch - sy, Math.ceil(r.h * h))
    if (sw < 1 || sh < 1) return
    var block = Math.min(BLOCK_MAX, Math.max(BLOCK_MIN, Math.round(Math.min(sw, sh) / 2)))
    var tw = Math.max(1, Math.ceil(sw / block))
    var th = Math.max(1, Math.ceil(sh / block))
    var small = new OffscreenCanvas(tw, th)
    var sc = small.getContext('2d')
    sc.imageSmoothingEnabled = true
    sc.imageSmoothingQuality = 'high'
    sc.drawImage(x.canvas, sx, sy, sw, sh, 0, 0, tw, th)
    var px = sc.getImageData(0, 0, tw, th)
    for (var i = 0; i < px.data.length; i += 4) {
      for (var c = 0; c < 3; c++) px.data[i + c] = Math.max(0, Math.min(255, px.data[i + c] + Math.round((Math.random() * 2 - 1) * NOISE)))
    }
    sc.putImageData(px, 0, 0)
    x.save()
    // The last row and column of blocks run past the spot; the clip keeps them off its neighbors
    x.beginPath()
    x.rect(sx, sy, sw, sh)
    x.clip()
    x.imageSmoothingEnabled = false
    x.drawImage(small, 0, 0, tw, th, sx, sy, tw * block, th * block)
    x.restore()
  })
}
