// Running work in the Chromium browser already on the machine: a page whose script does the work and
// writes its answer into the page, which the browser dumps for the mod to read back. The GIF and
// the scrub both run this way, so there is nothing to install.

import { fileUrl, findBrowser } from './pdf.mjs'

const RUN_MS = 120000

// Data written into a page's script, with nothing in it that could close the script
export const inlineJson = value => JSON.stringify(value).replace(/</g, '\\u003c')

// A page around `body`, which ends by calling answer(base64) or fail(error). The answer goes into
// the page with every script removed first, so the dump carries only the answer and not the images
// it was made from
export function answerPage(script, tag, body) {
  return `<!doctype html><html><head><meta charset="utf-8"></head><body><pre id="out"></pre><script>${script}
(function () {
  var out = document.getElementById('out')
  var done = function (text) {
    Array.prototype.slice.call(document.querySelectorAll('script')).forEach(function (s) { s.remove() })
    out.textContent = text
  }
  var answer = function (b64) { done(${inlineJson(tag)} + ':' + b64 + ':END') }
  var fail = function (err) { done('ERR:' + err.message + ':END') }
${body}
})()</script></body></html>`
}

// The answer out of a dumped page: its base64, or the reason it failed
export function answerOf(text, tag, otherwise) {
  const ok = new RegExp(`${tag}:([A-Za-z0-9+/=]+):END`).exec(text)
  if (ok) return ok[1]
  const failed = /ERR:([^:<]*):END/.exec(text)
  throw new Error(failed ? failed[1] : otherwise)
}

// The whole stdout of a child; spawned rather than run, since a dump can pass run's cap
export async function outputOf($, argv, waitMs = RUN_MS) {
  const feed = $.process.spawn({ argv })
  let text = ''
  const read = (async () => {
    for await (const piece of feed) if (piece.stream === 'stdout') text += piece.text || ''
    return text
  })()
  const timeout = $.clock.sleep(waitMs).then(() => {
    throw new Error('The browser took too long')
  })
  timeout.catch(() => undefined)
  try {
    return await Promise.race([read, timeout])
  } finally {
    await feed.return?.()
  }
}

// The engine refuses a write over 4 MiB, and a page carrying a montage's screenshots passes that
const WRITE_MAX = 4 * 1024 * 1024 - 1024
// Characters in one part. Each takes three bytes at most, so a part always fits in a write
const PART_CHARS = 1024 * 1024

// Writes a page for the browser to open and answers every file it took. One too big for a single
// write goes in parts, as scripts beside a small page that puts them back together as it loads
export async function writePage($, html, htmlPath) {
  if (new TextEncoder().encode(html).length <= WRITE_MAX) {
    await $.fs.write(htmlPath, html)
    return [htmlPath]
  }
  const files = []
  let tags = ''
  for (let at = 0; at < html.length; at += PART_CHARS) {
    const part = `${htmlPath}.${files.length + 1}.js`
    files.push(part)
    await $.fs.write(part, `parts.push(${JSON.stringify(html.slice(at, at + PART_CHARS))})`)
    tags += `<script src="${part.split('/').pop()}"></script>`
  }
  await $.fs.write(htmlPath, `<!doctype html><meta charset="utf-8"><script>var parts = []</script>${tags}<script>document.write(parts.join(''))</script>`)
  return [...files, htmlPath]
}

// Writes the page, runs it headless and answers what it wrote back; its files go either way
export async function runPage($, html, htmlPath, tag, otherwise) {
  const browser = await findBrowser($)
  if (!browser) throw new Error('This needs Chrome or Edge installed')
  const files = await writePage($, html, htmlPath)
  try {
    const text = await outputOf($, [browser, '--headless', '--disable-gpu', '--no-first-run', '--virtual-time-budget=60000', '--dump-dom', fileUrl(htmlPath)])
    return answerOf(text, tag, otherwise)
  } finally {
    for (const file of files) await $.fs.remove(file).catch(() => undefined)
  }
}
