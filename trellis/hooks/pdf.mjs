// The montage PDF: the one thing a montage keeps. A page per step, the caption over its
// screenshot with the proof and any flag under it, printed by a Chromium browser that is already
// on the machine (Chrome or Edge on a Mac or Linux, Edge or Chrome on Windows) so there is nothing to
// install. The text stays text, so a person or a bot can read it.

import { writePage } from './headless.mjs'
import { kindLabel } from './montage-files.mjs'
import { isWindows } from './system.mjs'

const READ_MAX = 4 * 1024 * 1024
const PRINT_MS = 60000

const MAC_BROWSERS = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
]
const LINUX_BROWSERS = [
  '/usr/bin/google-chrome',
  '/usr/bin/microsoft-edge',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
]
const EDGE = 'Microsoft\\Edge\\Application\\msedge.exe'
const CHROME = 'Google\\Chrome\\Application\\chrome.exe'

export async function findBrowser($) {
  if (await isWindows($)) {
    const x86 = await $.env.get('ProgramFiles(x86)')
    const files = await $.env.get('ProgramFiles')
    const local = await $.env.get('LOCALAPPDATA')
    const tries = [[x86, EDGE], [files, EDGE], [files, CHROME], [x86, CHROME], [local, CHROME]]
    for (const [base, rest] of tries) {
      if (base && (await $.fs.exists(`${base}\\${rest}`))) return `${base}\\${rest}`
    }
    return null
  }
  for (const path of [...MAC_BROWSERS, ...LINUX_BROWSERS]) if (await $.fs.exists(path)) return path
  return null
}

// A path as a file URL on either system: file:///Users/x or file:///C:/x
export const fileUrl = path => `file://${path.startsWith('/') ? '' : '/'}${encodeURI(path.replace(/\\/g, '/'))}`

// A whole file's bytes, read in the pieces the engine allows
export async function readBytes($, path) {
  const parts = []
  for (let offset = 0; ; offset += READ_MAX) {
    const { base64 } = await $.fs.read(path, { as: 'bytes', offset, length: READ_MAX })
    const bytes = Uint8Array.fromBase64(base64)
    parts.push(bytes)
    if (bytes.length < READ_MAX) break
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

const esc = value =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')


// An address with its query and fragment left off
function pageOnly(text) {
  try {
    const url = new URL(text)
    return url.origin + url.pathname
  } catch {
    return ''
  }
}

// The report as one self-contained page: images inline, print styles, no scripts.
// A scrubbed one leaves out the image check's note and the page's query, which can say what was covered
export function reportHtml(m, images) {
  const steps = m.frames.map((f, i) => {
    const img = images[f.id]
    const url = m.scrubbed ? pageOnly(f.url) : f.url
    const note = m.scrubbed ? '' : f.check?.note
    const check = f.check ? `<p class="check ${f.check.ok ? 'ok' : 'bad'}">Image check: ${f.check.ok ? 'matches' : "doesn't match"}${note ? `. ${esc(note)}` : ''}</p>` : ''
    const flag = f.flag?.on ? `<p class="flag">Flagged${f.flag.note ? `: ${esc(f.flag.note)}` : ''}</p>` : ''
    const proof = [f.ok ? 'Passed' : 'Failed', kindLabel(f.kind), f.ref].filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('')
    return `<section class="step"><h2>Step ${i + 1} of ${m.frames.length}</h2><p class="caption">${esc(f.caption)}</p>` +
      `<p class="proof">${proof}</p>${url ? `<p class="url">${esc(url)}</p>` : ''}${f.detail && f.detail !== f.ref ? `<p class="detail">${esc(f.detail)}</p>` : ''}${check}${flag}` +
      `${img ? `<img src="data:image/jpeg;base64,${img}" alt="${esc(f.caption)}">` : ''}</section>`
  })
  const failed = m.frames.filter(f => !f.ok).length
  const flagged = m.frames.filter(f => f.flag?.on).length
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(m.title)}</title><style>
@page { size: A4; margin: 14mm }
body { font: 12px/1.5 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #111 }
h1 { font-size: 20px; margin: 0 0 4px }
.meta { color: #555; margin: 0 0 14px }
.step { break-inside: avoid; page-break-inside: avoid; border-top: 1px solid #ccc; padding-top: 10px; margin-top: 12px }
.step + .step { break-before: page }
h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #555; margin: 0 }
h1, .caption, .detail, .flag { overflow-wrap: anywhere }
.caption { font-size: 15px; font-weight: 600; margin: 4px 0 }
.proof span { display: inline-block; border: 1px solid #bbb; border-radius: 10px; padding: 0 8px; margin-right: 6px; font-size: 11px }
.detail, .check { color: #444; margin: 4px 0 }
.url { font: 11px/1.4 ui-monospace, Menlo, Consolas, monospace; color: #333; margin: 4px 0; word-break: break-all }
.check.bad, .flag { color: #a40000; font-weight: 600 }
.qa pre { font: 12px/1.6 ui-monospace, Menlo, Consolas, monospace; white-space: pre-wrap; margin: 6px 0 0 }
img { display: block; max-width: 100%; max-height: 190mm; margin-top: 8px; border: 1px solid #ccc }
</style></head><body><h1>${esc(m.title)}</h1>
<p class="meta">${esc([m.repo, m.branch].filter(Boolean).join(' · '))} · ${m.frames.length} steps${failed ? ` · ${failed} failed` : ''}${flagged ? ` · ${flagged} flagged` : ''} · ${esc(new Date(m.updatedAt).toUTCString())}</p>
${steps.join('\n')}${m.qa ? `<section class="step qa"><h2>QA checklist</h2><pre>${esc(m.qa)}</pre></section>` : ''}</body></html>`
}

// Prints the report next to the montage's record and returns the PDF's path
export async function printPdf($, html, htmlPath, pdfPath) {
  const browser = await findBrowser($)
  if (!browser) throw new Error('Building the PDF needs Chrome or Edge installed')
  const files = await writePage($, html, htmlPath)
  try {
    const out = await $.process.run(
      [browser, '--headless', '--disable-gpu', '--no-pdf-header-footer', '--no-first-run', `--print-to-pdf=${pdfPath}`, fileUrl(htmlPath)],
      { timeoutMs: PRINT_MS },
    )
    if (out.exitCode !== 0 || !(await $.fs.exists(pdfPath))) throw new Error('The browser could not print the PDF')
    return pdfPath
  } finally {
    for (const file of files) await $.fs.remove(file).catch(() => undefined)
  }
}
