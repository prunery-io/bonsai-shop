// A GIF encoder with nothing to install: RGBA frames in, the file's bytes out. The montage's
// GIFs are built by a headless browser running this: whole for a slideshow, a frame at a time for
// a recording.
//
// Each frame gets its own palette, the 255 most common colors once each channel is cut to five
// bits, averaged inside each bin. App screenshots have few colors, so this holds up without
// dithering, which would only make text shimmer from frame to frame.

var BITS = 5
var BINS = 1 << (BITS * 3)
var COLORS = 255

function binOf(r, g, b) {
  return ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
}

// The frame's palette and each pixel's index into it
function quantize(rgba) {
  var count = new Uint32Array(BINS)
  var sums = new Float64Array(BINS * 3)
  var n = rgba.length / 4
  for (var i = 0; i < n; i++) {
    var r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2]
    var bin = binOf(r, g, b)
    count[bin]++
    sums[bin * 3] += r
    sums[bin * 3 + 1] += g
    sums[bin * 3 + 2] += b
  }
  var used = []
  for (var k = 0; k < BINS; k++) if (count[k]) used.push(k)
  used.sort(function (a, b) { return count[b] - count[a] })
  var top = used.slice(0, COLORS)
  var palette = new Uint8Array(256 * 3)
  var slot = new Int16Array(BINS).fill(-1)
  top.forEach(function (bin, p) {
    palette[p * 3] = Math.round(sums[bin * 3] / count[bin])
    palette[p * 3 + 1] = Math.round(sums[bin * 3 + 1] / count[bin])
    palette[p * 3 + 2] = Math.round(sums[bin * 3 + 2] / count[bin])
    slot[bin] = p
  })
  var indexes = new Uint8Array(n)
  for (var j = 0; j < n; j++) {
    var at = binOf(rgba[j * 4], rgba[j * 4 + 1], rgba[j * 4 + 2])
    if (slot[at] < 0) slot[at] = nearest(palette, top.length, rgba[j * 4], rgba[j * 4 + 1], rgba[j * 4 + 2])
    indexes[j] = slot[at]
  }
  return { palette: palette, indexes: indexes }
}

function nearest(palette, size, r, g, b) {
  var best = 0
  var bestD = Infinity
  for (var p = 0; p < size; p++) {
    var dr = palette[p * 3] - r, dg = palette[p * 3 + 1] - g, db = palette[p * 3 + 2] - b
    var d = dr * dr * 2 + dg * dg * 4 + db * db * 3
    if (d < bestD) {
      bestD = d
      best = p
    }
  }
  return best
}

function Out() {
  this.bytes = []
}
Out.prototype.byte = function (b) { this.bytes.push(b & 255) }
Out.prototype.word = function (w) { this.byte(w); this.byte(w >> 8) }
Out.prototype.text = function (s) { for (var i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)) }
Out.prototype.all = function (list) { for (var i = 0; i < list.length; i++) this.byte(list[i]) }

// GIF's LZW over 8-bit indexes, written in sub-blocks of up to 255 bytes
function lzw(indexes) {
  var MIN = 8
  var CLEAR = 1 << MIN
  var END = CLEAR + 1
  var packed = []
  var acc = 0
  var accBits = 0
  var size = MIN + 1
  function emit(code) {
    acc |= code << accBits
    accBits += size
    while (accBits >= 8) {
      packed.push(acc & 255)
      acc >>>= 8
      accBits -= 8
    }
  }
  var table = new Map()
  var next = END + 1
  emit(CLEAR)
  var prefix = indexes.length ? indexes[0] : 0
  for (var i = 1; i < indexes.length; i++) {
    var k = indexes[i]
    var key = prefix * 256 + k
    var hit = table.get(key)
    if (hit !== undefined) {
      prefix = hit
      continue
    }
    emit(prefix)
    if (next < 4096) {
      table.set(key, next++)
      // The decoder widens one code later than the encoder adds the entry
      if (next > (1 << size) && size < 12) size++
    } else {
      emit(CLEAR)
      table = new Map()
      next = END + 1
      size = MIN + 1
    }
    prefix = k
  }
  if (indexes.length) emit(prefix)
  emit(END)
  if (accBits > 0) packed.push(acc & 255)
  var out = [MIN]
  for (var at = 0; at < packed.length; at += 255) {
    var chunk = packed.slice(at, at + 255)
    out.push(chunk.length)
    for (var c = 0; c < chunk.length; c++) out.push(chunk[c])
  }
  out.push(0)
  return out
}

// The file's opening: the screen size and the loop-forever block
export function gifHeader(width, height) {
  var o = new Out()
  o.text('GIF89a')
  o.word(width)
  o.word(height)
  o.byte(0x00)
  o.byte(0)
  o.byte(0)
  o.all([0x21, 0xff, 11])
  o.text('NETSCAPE2.0')
  o.all([3, 1, 0, 0, 0])
  return Uint8Array.from(o.bytes)
}

// One frame, with its own 256-color table; delay in hundredths of a second
export function gifFrame(width, height, rgba, delay) {
  var o = new Out()
  var q = quantize(rgba)
  o.all([0x21, 0xf9, 4, 0x00])
  o.word(delay)
  o.all([0, 0])
  o.byte(0x2c)
  o.word(0)
  o.word(0)
  o.word(width)
  o.word(height)
  o.byte(0x87)
  o.all(q.palette)
  o.all(lzw(q.indexes))
  return Uint8Array.from(o.bytes)
}

export var GIF_END = Uint8Array.from([0x3b])

// `frames` is [{ rgba, delay }], all width x height. Loops forever
export function encodeGif(width, height, frames) {
  var parts = [gifHeader(width, height)].concat(frames.map(function (f) { return gifFrame(width, height, f.rgba, f.delay) }), [GIF_END])
  var total = parts.reduce(function (n, p) { return n + p.length }, 0)
  var out = new Uint8Array(total)
  var at = 0
  parts.forEach(function (p) {
    out.set(p, at)
    at += p.length
  })
  return out
}
