// Montages: the proof a piece of work did its job, step by step. A step is a screenshot Trellis
// captured, or whatever else proves it: a commit, a ticket, a pull request, a file, or a plain note. A
// failed step stays in, captioned. The person can flag any step with a note.
//
// One montage per repo and branch. A new title on the same branch replaces the last one.
// Kept under ~/.claude/trellis/montages, never in the repo: the record (<key>.json) and, once
// built, the PDF (<key>.pdf), the GIF (<key>.gif) and, for a recorded montage, the video (<key>.mp4). Captured images are scratch (scratch.mjs), kept 3 days.
import { TRELLIS_DIR, homeOf, isAbsolute } from './kit-files.mjs'
import { dropFolder, scratchRoot } from './scratch.mjs'
export const FRAMES_MAX = 24
const PDFS_MAX = 10
const NOTE_MAX = 1000
export const KINDS = ['commit', 'ticket', 'mr', 'file', 'shot', 'note']
// A key names a file under the montage folder, so only the shape nextKey makes is ever used
const KEY = /^M-\d+$/
const clean = (value, max) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
export async function montageDir($) {
  return `${await homeOf($)}/${TRELLIS_DIR}/montages`
}
export async function loadMontages($) {
  const dir = await montageDir($)
  if (!(await $.fs.exists(dir))) return []
  const out = []
  for (const entry of await $.fs.list(dir)) {
    if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue
    try {
      const montage = JSON.parse(await $.fs.read(`${dir}/${entry.name}`))
      if (KEY.test(String(montage?.key)) && Array.isArray(montage.frames)) out.push(montage)
    } catch {
      // A record that doesn't parse is skipped
    }
  }
  return out.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
}
async function save($, montage) {
  if (!KEY.test(montage.key)) throw new Error(`Bad montage key ${montage.key}`)
  await $.fs.write(`${await montageDir($)}/${montage.key}.json`, `${JSON.stringify(montage, null, 2)}\n`)
}
export async function pdfPath($, key) {
  return `${await montageDir($)}/${key}.pdf`
}
export async function gifPath($, key) {
  return `${await montageDir($)}/${key}.gif`
}
export async function videoPath($, key) {
  return `${await montageDir($)}/${key}.mp4`
}

async function removeIf($, path) {
  if (await $.fs.exists(path)) await $.fs.remove(path)
}

// What a montage's outputs are made from: a build that ends on something else is already out of date
export const contentOf = m => JSON.stringify([m.title, m.frames, m.qa || '', m.scrubbed === true])

// Whether every screenshot is still here, so an output taken away can be built again
export async function canRebuild($, m) {
  const shots = m.frames.filter(f => f.image)
  if (shots.length && !m.scratch) return false
  const root = await scratchRoot($)
  for (const f of shots) if (!(await $.fs.exists(`${root}/${m.scratch}/${f.image}`))) return false
  return true
}

// Whether a montage is of this repo: by name, and by the checkout too where the montage kept it
export const isOf = (m, at) => m.repo === at.repo && (!m.main || !at.main || m.main === at.main)

// One change to the records at a time. Each reads a record and writes it whole, so two at once would lose one
let turn = Promise.resolve()
function inTurn(work) {
  const mine = turn.then(work)
  turn = mine.catch(() => undefined)
  return mine
}

// The files a montage builds, by its key
export async function dropOutputs($, key) {
  if (!KEY.test(String(key))) return
  for (const path of [await pdfPath($, key), await gifPath($, key), await videoPath($, key)]) await removeIf($, path)
}

// A montage and everything it left: its record, its PDF and its scratch images
export async function dropMontage($, key) {
  return inTurn(() => dropNow($, key))
}

async function dropNow($, key) {
  if (!KEY.test(String(key))) return
  const dir = await montageDir($)
  const m = (await loadMontages($)).find(x => x.key === key)
  if (m?.scratch) await dropFolder($, m.scratch)
  await dropOutputs($, key)
  await removeIf($, `${dir}/${key}.json`)
}

// Changes one montage's record and saves it; a key from a page only ever names a montage file
export async function changeMontage($, key, fn) {
  return inTurn(() => changeNow($, key, fn))
}

async function changeNow($, key, fn) {
  if (!KEY.test(String(key))) throw new Error('No such montage')
  const m = (await loadMontages($)).find(x => x.key === key)
  if (!m) throw new Error('That montage is gone. Refresh the page')
  const next = { ...fn(m), updatedAt: new Date().toISOString() }
  await save($, next)
  return next
}

// A step's flag and the person's note on it. The PDF prints both, so it's built again when it can be
export async function flagFrame($, key, frameId, on, note) {
  const had = (await loadMontages($)).find(x => x.key === key)
  const rebuild = Boolean(had && (await canRebuild($, had)))
  return changeMontage($, key, m => {
    if (!m.frames.some(f => f.id === frameId)) throw new Error('That step is gone. Refresh the page')
    return { ...m, ...(rebuild ? { pdf: null } : {}), frames: m.frames.map(f => (f.id === frameId ? { ...f, flag: { on: on === true, note: clean(note, NOTE_MAX) } } : f)) }
  })
}

// Past what the page reports twice over, so saving boxes never drops one it found
const BOXES_MAX = 2000

// A box on a screenshot in fractions of it, kept on the image whatever it was handed
export const cleanBox = b => {
  const x = Math.min(1, Math.max(0, Number(b?.x) || 0))
  const y = Math.min(1, Math.max(0, Number(b?.y) || 0))
  return { x, y, w: Math.min(1 - x, Math.max(0, Number(b?.w) || 0)), h: Math.min(1 - y, Math.max(0, Number(b?.h) || 0)) }
}

// The boxes a person set on a step's screenshot, in fractions of it, which a scrub covers in place
// of what the page reported
export async function setCover($, key, frameId, boxes) {
  if (!Array.isArray(boxes)) throw new Error('No boxes to keep')
  const cover = boxes.slice(0, BOXES_MAX).map(cleanBox).filter(b => b.w > 0 && b.h > 0)
  return changeMontage($, key, m => {
    if (!m.frames.some(f => f.id === frameId && f.image)) throw new Error('That step is gone. Refresh the page')
    return { ...m, frames: m.frames.map(f => (f.id === frameId ? { ...f, cover } : f)) }
  })
}

// PDFs past the newest PDFS_MAX go, and montages whose branch is gone go whole. Only a montage
// made in this checkout or a worktree of it is judged by its branches: another clone of the repo has its own
export async function tidyMontages($, branches, at) {
  const all = await loadMontages($)
  for (const m of all) {
    const isOurs = m.main ? m.main === at.main : m.root && m.root === at.root
    if (branches && isOurs && m.branch && !branches.includes(m.branch)) await dropMontage($, m.key)
  }
  const withPdf = (await loadMontages($)).filter(m => m.pdf)
  for (const m of withPdf.slice(PDFS_MAX)) {
    await removeIf($, `${await montageDir($)}/${m.key}.pdf`)
    await removeIf($, `${await montageDir($)}/${m.key}.gif`)
    await removeIf($, `${await montageDir($)}/${m.key}.mp4`)
    await save($, { ...m, pdf: null, gif: null, video: null })
  }
}
// The next key no montage has. The count can start over, as after a reinstall, while the montages stay
async function nextKey($, all) {
  let n = Number((await $.store.get('montage-seq')) ?? 0) + 1
  while (all.some(m => m.key === `M-${n}`)) n++
  await $.store.set('montage-seq', n)
  return `M-${n}`
}
// A commit's subject and stat, a file's existence: the detail a reader checks the caption against
async function detailOf($, kind, ref, root) {
  try {
    if (kind === 'commit') {
      // A ref that looks like an option would be read as one
      if (ref.startsWith('-')) return 'Not a commit'
      const out = await $.process.run(['git', '--no-optional-locks', 'show', '--no-patch', '--format=%h %s', '--end-of-options', ref], { cwd: root })
      return out.exitCode === 0 ? clean(out.stdout, 200) : 'Not found in this repo'
    }
    if (kind === 'file' || kind === 'shot') {
      const path = isAbsolute(ref) ? ref : `${root}/${ref}`
      return (await $.fs.exists(path)) ? path : 'Missing on disk'
    }
  } catch {
    // Detail is a nicety
  }
  return ''
}
// `at` is the repo, checkout and branch the work is on
export async function addFrames($, args, at) {
  return inTurn(() => addNow($, args, at))
}

async function addNow($, args, at) {
  const now = new Date().toISOString()
  const all = await loadMontages($)
  let montage = args.montage ? all.find(m => m.key === args.montage) : undefined
  let replaced = null
  if (args.montage && !montage) throw new Error(`No montage ${args.montage}`)
  if (!montage) {
    const title = clean(args.title, 120)
    if (!title) throw new Error('A new montage needs a title')
    const old = all.find(m => isOf(m, at) && m.branch === at.branch)
    // Dropped whole, scratch and PDF included, before the new one starts
    if (old) {
      await dropNow($, old.key)
      replaced = old.key
    }
    montage = { key: await nextKey($, all), title, repo: at.repo, root: at.root, main: at.main, branch: at.branch, at: now, updatedAt: now, frames: [], scrubbed: false, scratch: null, pdf: null, gif: null, video: null, attached: null }
  }
  const made = []
  for (const raw of args.frames) {
    const kind = KINDS.includes(String(raw.kind)) ? raw.kind : 'note'
    const ref = clean(raw.ref, 200)
    const caption = clean(raw.caption, 400)
    if (!caption) throw new Error('Every frame needs a caption that says what it proves')
    made.push({
      id: `f${montage.frames.length + made.length + 1}`,
      kind,
      ref,
      caption,
      ok: raw.ok !== false,
      detail: raw.image ? '' : await detailOf($, kind, ref, at.root),
      image: raw.image || null,
      url: raw.image ? String(raw.url || '').slice(0, 600) : '',
      check: raw.check || null,
      // Where a scrub would cover; null when the page couldn't be read
      ...(raw.image ? { spots: Array.isArray(raw.spots) ? raw.spots : null, size: raw.size || null } : {}),
      flag: { on: false, note: '' },
    })
  }
  let frames = montage.frames
  if (args.replace && made.length === 1) {
    const n = args.replace - 1
    if (!frames[n]) throw new Error(`No frame ${args.replace} to replace`)
    frames = frames.map((f, i) => (i === n ? { ...made[0], id: f.id } : f))
  } else {
    frames = [...frames, ...made]
  }
  if (frames.length > FRAMES_MAX) throw new Error(`A montage holds ${FRAMES_MAX} frames at most`)
  // A new step makes the built PDF, GIF and video stale
  if (montage.pdf) await removeIf($, montage.pdf)
  if (montage.gif) await removeIf($, montage.gif)
  if (montage.video) await removeIf($, montage.video)
  montage = { ...montage, frames, updatedAt: now, ...(args.scratch ? { scratch: args.scratch } : {}), pdf: null, gif: null, video: null }
  await save($, montage)
  return { montage, replaced }
}
const KIND_LABEL = {
  commit: 'Commit',
  ticket: 'Ticket',
  mr: 'PR',
  file: 'File',
  shot: 'Screenshot',
  note: 'Note',
}
export const kindLabel = kind => KIND_LABEL[kind]
export const asMarkdown = m =>
  [
    `**${m.title}**${m.branch ? ` · \`${m.branch}\`` : ''}`,
    '',
    ...m.frames.map(
      (f, i) => `${i + 1}. ${f.ok ? 'Proves:' : 'Broke:'} ${f.caption}${f.ref ? ` (${KIND_LABEL[f.kind]} \`${f.ref}\`)` : ''}`,
    ),
  ].join('\n')
