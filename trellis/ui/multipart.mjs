// `node ui/multipart.mjs <file> <out> <filename> <type> <boundary>`: one file wrapped as a
// multipart form body, streamed to disk so a video of any size uploads. The mod's own writes stop
// at 4 MiB.

import { createReadStream, createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'

const [file, out, filename, type, boundary] = process.argv.slice(2)
const head = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`
const tail = `\r\n--${boundary}--\r\n`

async function* body() {
  yield Buffer.from(head)
  for await (const chunk of createReadStream(file)) yield chunk
  yield Buffer.from(tail)
}

try {
  await pipeline(body, createWriteStream(out))
} catch (err) {
  process.stderr.write(`${err.message}\n`)
  process.exitCode = 1
}
