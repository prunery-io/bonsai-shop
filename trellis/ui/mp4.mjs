// An MP4 file around H.264 samples the browser already encoded: one video track, the index up
// front so a player starts before the whole file has loaded. Plain Node, nothing to install.
//
// samples: [{ data: Uint8Array (length-prefixed NAL units), key: boolean, ms: duration }]
// avcC: the encoder's decoder description (its avcC record)

const u32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const u16 = n => [(n >>> 8) & 255, n & 255]
const ascii = s => [...s].map(c => c.charCodeAt(0))

function box(type, ...parts) {
  const body = Buffer.concat(parts.map(p => (Buffer.isBuffer(p) ? p : Buffer.from(p))))
  return Buffer.concat([Buffer.from([...u32(8 + body.length), ...ascii(type)]), body])
}

const full = (type, version, flags, ...parts) => box(type, [version, (flags >>> 16) & 255, (flags >>> 8) & 255, flags & 255], ...parts)

const MATRIX = [...u32(0x00010000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x00010000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x40000000)]

// Runs of equal durations, as stts stores them
function timeToSample(samples) {
  const runs = []
  for (const s of samples) {
    const last = runs[runs.length - 1]
    if (last && last.ms === s.ms) last.count++
    else runs.push({ ms: s.ms, count: 1 })
  }
  return runs
}

function moov(width, height, avcC, samples, offset) {
  const duration = samples.reduce((n, s) => n + s.ms, 0)
  const runs = timeToSample(samples)
  const keys = samples.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean)
  const avc1 = box('avc1',
    [0, 0, 0, 0, 0, 0, ...u16(1)],
    [...u16(0), ...u16(0), ...u32(0), ...u32(0), ...u32(0)],
    [...u16(width), ...u16(height), ...u32(0x00480000), ...u32(0x00480000), ...u32(0), ...u16(1)],
    new Array(32).fill(0),
    [...u16(0x0018), ...u16(0xffff)],
    box('avcC', Buffer.from(avcC)),
  )
  const stbl = box('stbl',
    full('stsd', 0, 0, u32(1), avc1),
    full('stts', 0, 0, u32(runs.length), ...runs.map(r => [...u32(r.count), ...u32(r.ms)])),
    full('stss', 0, 0, u32(keys.length), ...keys.map(k => u32(k))),
    full('stsc', 0, 0, u32(1), [...u32(1), ...u32(samples.length), ...u32(1)]),
    full('stsz', 0, 0, u32(0), u32(samples.length), ...samples.map(s => u32(s.data.length))),
    full('stco', 0, 0, u32(1), u32(offset)),
  )
  const minf = box('minf',
    full('vmhd', 0, 1, [...u16(0), ...u16(0), ...u16(0), ...u16(0)]),
    box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
    stbl,
  )
  const mdia = box('mdia',
    full('mdhd', 0, 0, [...u32(0), ...u32(0), ...u32(1000), ...u32(duration), ...u16(0x55c4), ...u16(0)]),
    full('hdlr', 0, 0, [...u32(0), ...ascii('vide'), ...u32(0), ...u32(0), ...u32(0), ...ascii('VideoHandler'), 0]),
    minf,
  )
  const trak = box('trak',
    full('tkhd', 0, 3, [...u32(0), ...u32(0), ...u32(1), ...u32(0), ...u32(duration), ...u32(0), ...u32(0), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...MATRIX, ...u32(width << 16), ...u32(height << 16)]),
    mdia,
  )
  return box('moov',
    full('mvhd', 0, 0, [...u32(0), ...u32(0), ...u32(1000), ...u32(duration), ...u32(0x00010000), ...u16(0x0100), ...u16(0), ...u32(0), ...u32(0), ...MATRIX, ...new Array(24).fill(0), ...u32(2)]),
    trak,
  )
}

export function muxMp4({ width, height, avcC, samples }) {
  if (!samples.length) throw new Error('No frames to put in the video')
  const ftyp = box('ftyp', ascii('isom'), u32(0x200), ascii('isom'), ascii('iso2'), ascii('avc1'), ascii('mp41'))
  const data = Buffer.concat(samples.map(s => Buffer.from(s.data)))
  // The index's size doesn't depend on the offset it holds, so it is built once to measure
  const size = moov(width, height, avcC, samples, 0).length
  const offset = ftyp.length + size + 8
  return Buffer.concat([ftyp, moov(width, height, avcC, samples, offset), Buffer.from(u32(8 + data.length)), Buffer.from(ascii('mdat')), data])
}
