// Montages as the app and Claude use them: the montage tool (with Trellis capturing screenshots
// itself), the Montage page's presses, the PDF, attaching it to the pull request, and the cleanup at
// session start. Records on disk are montage-files.mjs, scratch images scratch.mjs.

import { isMadeUp } from './kit-files.mjs'
import { BROWSER_NAMES, checkShot, imageSize, pageUrl, screenshot, scrubUrl } from './capture.mjs'
import { NoWayIn, SEEN_BY, attach, findRequest } from './attach.mjs'
import { cancelFor, closeJob, isRunning, openJob, runningJob, stepJob } from './jobs.mjs'
import {
  FRAMES_MAX, KINDS, addFrames, asMarkdown, canRebuild, changeMontage, contentOf, dropMontage, dropOutputs, flagFrame, isOf, gifPath, kindLabel, loadMontages, montageDir,
  pdfPath, setCover, tidyMontages, videoPath,
} from './montage-files.mjs'
import { where } from './repo.mjs'
import { printGif } from './gif.mjs'
import { scrubImages } from './scrub.mjs'
import { findBrowser, printPdf, readBytes, reportHtml } from './pdf.mjs'
import { isWindows, openOutside } from './system.mjs'
import { cantRecord, encodeRecording, markStep, recording, savedRecording, startRecording, stopAny, stopRecording } from './record.mjs'
import { isMontage, motionOf, plural } from './line.mjs'
import { claim, dropFolder, heartbeat, imageName, scratchRoot, survey, sweep } from './scratch.mjs'
import { notice, readMontages, readView, updateMontages, updateView } from './state.mjs'
import { publish } from './app.mjs'

const CAPTURES_MAX = 20

export const MONTAGE_TOOL = {
  name: 'montage',
  description: [
    'Adds steps to a montage: the proof a piece of work did its job, one captioned step per thing that proves it.',
    `A step is { kind: ${[...KINDS, 'capture'].join(' | ')}, ref, caption, ok }. ref is a commit sha, a ticket key, a pull request number or a file path, or empty for a note.`,
    `A step of kind capture has Trellis screenshot the page you are driving: pass browser (${BROWSER_NAMES.join(', ')}) and target (the preview serverId or the tab id). Before a capture, confirm from the page text that the page shows what the caption claims. Never take the screenshot yourself.`,
    'Trellis reads the page address itself where it can; in the Claude Browser pane, pass url with the address you are on.',
    'The caption says what the step proves, not what the thing is called. ok: false keeps a step that shows something broken.',
    `The first call passes title and gets a key back; later calls pass montage with that key. replace: n with one step reshoots step n. ${FRAMES_MAX} steps, ${CAPTURES_MAX} captures at most.`,
    'When the montage records video, pass browser and target on the first call too, before you start walking, so the recording starts with you.',
    'qa is a QA checklist for the change, as Markdown; it replaces any earlier one and goes in the PDF with the montage. Pass frames: [] when that is all the call does.',
  ].join(' '),
  inputSchema: {
    type: 'object',
    properties: {
      montage: { type: 'string' },
      browser: { type: 'string', enum: [...BROWSER_NAMES], description: 'The browser you will drive, for a video montage' },
      target: { type: 'string', description: 'The preview serverId or tab id you will drive, for a video montage' },
      title: { type: 'string' },
      replace: { type: 'number' },
      qa: { type: 'string', description: 'A QA checklist for the change, as Markdown' },
      frames: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            kind: { type: 'string', enum: [...KINDS, 'capture'] },
            ref: { type: 'string' },
            caption: { type: 'string' },
            ok: { type: 'boolean' },
            browser: { type: 'string', enum: [...BROWSER_NAMES] },
            target: { type: 'string' },
            url: { type: 'string' },
          },
          required: ['kind', 'caption'],
        },
      },
    },
    required: ['frames'],
  },
}

export async function refreshMontages($) {
  const list = await loadMontages($)
  await updateMontages($, () => list)
  return list
}

export async function refreshWhere($) {
  const at = await where($)
  await updateView($, v => ({ ...v, at: { repo: at.repo, main: at.main, place: isMadeUp(at.root) ? '' : at.repo, branch: at.branch } }))
  return at
}

export async function buildMontage($) {
  await $.command.run({ command: 'trellis:montage', args: '' })
}

// At session start: finished or abandoned scratch goes, montages of deleted branches go, and
// PDFs past the newest ten go
export async function sweepMontages($) {
  await sweep($)
  const at = await where($)
  let branches = null
  try {
    const out = await $.process.run(['git', '--no-optional-locks', 'branch', '--format=%(refname:short)'], { cwd: at.root })
    if (out.exitCode === 0) branches = out.stdout.split('\n').map(b => b.trim()).filter(Boolean)
  } catch {
    // Not a git checkout: nothing is judged gone
  }
  await tidyMontages($, branches, at)
  await refreshMontages($)
}

// ---------- the tool ----------

// A video montage records from the first call that says which page is driven; answers a line for
// Claude when it starts, can't, or nothing when it's already running or not asked for
async function recordFrom($, m, browser, target) {
  if ((await readView($)).motion !== 'video' || !browser || recording(m.key)) return ''
  const why = cantRecord(browser, target)
  if (why) return `Not recording video: ${why}.`
  const folder = await claim($, m.key, m.scratch)
  if (m.scratch !== folder.name) await changeMontage($, m.key, x => ({ ...x, scratch: folder.name }))
  startRecording($, { key: m.key, dir: folder.dir, browser, target: String(target) })
  return 'Recording this walkthrough as video. Walk it at a steady pace; Trellis captions each stretch with the step it leads to.'
}

// Where the page is driven, from the call or its first capture
const drivenBy = input => {
  const shot = (input.frames || []).find(f => f.kind === 'capture')
  return { browser: input.browser || shot?.browser, target: input.target || shot?.target }
}

// Claude's montage tool. A capture step is screenshotted here, checked by Haiku, and written to
// this session's scratch folder; the step only carries the image's name
// A step as Claude describes it. An image, its spots and its check only ever come from a capture
const stepOf = f => ({ kind: f.kind, ref: f.ref, caption: f.caption, ok: f.ok })

// The QA checklist a montage carries to the PDF
const QA_MAX = 8000

// The montage a checklist goes with: the one named, else the branch's own when the checklist is all
// there is. A new one would take the place of the branch's montage and its steps
async function montageForQa($, input) {
  const all = await loadMontages($)
  if (input.montage) {
    const named = all.find(m => m.key === input.montage)
    if (!named) throw new Error(`No montage ${input.montage}`)
    return named
  }
  const at = await where($)
  const own = input.frames?.length ? null : all.find(m => isOf(m, at) && m.branch === at.branch)
  return own || (await addFrames($, { title: input.title, frames: [] }, at)).montage
}

export async function montageTool($, input) {
  const raw = input.frames || []
  if (typeof input.qa === 'string' && input.qa.trim()) {
    const montage = await montageForQa($, input)
    // The PDF is built again with the checklist only while its screenshots are still here to build from
    const rebuild = await canRebuild($, montage)
    const m = await changeMontage($, montage.key, x => ({ ...x, qa: input.qa.trim().slice(0, QA_MAX), ...(rebuild ? { pdf: null } : {}) }))
    if (!raw.length) {
      await refreshMontages($)
      await updateView($, v => ({ ...v, montage: m.key }))
      return m.pdf
        ? `${m.key}: QA checklist kept, but not in the PDF. The screenshots it was made from were cleared, so it can't be built again`
        : `${m.key}: QA checklist kept. It goes in the PDF with the montage`
    }
    input = { ...input, montage: m.key, title: undefined }
  }
  const captures = raw.filter(f => f.kind === 'capture')
  const driven = drivenBy(input)
  if (!captures.length) {
    const { montage, replaced } = await addFrames($, { montage: input.montage, title: input.title, replace: input.replace, frames: raw.map(stepOf) }, await where($))
    await refreshMontages($)
    await updateView($, v => ({ ...v, montage: montage.key }))
    const rec = await recordFrom($, montage, driven.browser, driven.target)
    return [`${montage.key}: ${montage.frames.length} step${montage.frames.length === 1 ? '' : 's'}${replaced ? `, replaced ${replaced}` : ''}`, rec].filter(Boolean).join('\n')
  }
  let key = input.montage
  let replaced = null
  if (!key) {
    const made = await addFrames($, { title: input.title, frames: [] }, await where($))
    key = made.montage.key
    replaced = made.replaced
  }
  let m = (await loadMontages($)).find(x => x.key === key)
  if (!m) throw new Error(`No montage ${key}`)
  // A reshoot takes the place of the screenshot it replaces
  const reshoots = input.replace && raw.length === 1 && m.frames[input.replace - 1]?.image ? 1 : 0
  if (captures.length && m.frames.filter(f => f.image).length + captures.length - reshoots > CAPTURES_MAX) {
    throw new Error(`A montage holds ${CAPTURES_MAX} screenshots at most`)
  }

  const rec = await recordFrom($, m, driven.browser, driven.target)
  if (rec) m = (await loadMontages($)).find(x => x.key === key) || m
  const folder = await claim($, key, m.scratch)
  const frames = []
  let failed = null
  let position = input.replace && raw.length === 1 ? input.replace : m.frames.length + 1
  for (const f of raw) {
    if (f.kind !== 'capture') {
      frames.push(stepOf(f))
      position++
      continue
    }
    try {
      const { image, spots } = await screenshot($, f.browser, f.target)
      // The address at the moment of the shot, read by Trellis where it can, else as Claude gave it
      const url = scrubUrl((await pageUrl($, f.browser, f.target)) || f.url)
      const name = imageName(position)
      await $.fs.write(`${folder.dir}/${name}`, { base64: image })
      await heartbeat($, folder.dir)
      frames.push({ kind: 'shot', ref: '', caption: f.caption, ok: f.ok, image: name, url, spots, size: imageSize(image), check: await checkShot($, image, String(f.caption || '')) })
      position++
    } catch (err) {
      // The steps before it are kept; the rest of this call isn't tried
      failed = err
      break
    }
  }
  if (failed && !frames.length) throw failed

  const { montage } = await addFrames($, { montage: key, replace: failed ? undefined : input.replace, frames, scratch: folder.name }, await where($))
  if (failed) {
    await refreshMontages($)
    throw new Error(`${montage.key}: kept ${frames.length} step${frames.length === 1 ? '' : 's'}, then: ${failed.message}`)
  }
  m = montage
  // The recording marks each new screenshot step, so the stretch before it gets its caption
  for (const f of m.frames.filter(x => x.image).slice(-frames.filter(x => x.image).length)) markStep(m.key, f.id)
  await refreshMontages($)
  await updateView($, v => ({ ...v, montage: m.key }))
  const off = m.frames.filter(f => f.check && !f.check.ok)
  return [
    `${m.key}: ${m.frames.length} step${m.frames.length === 1 ? '' : 's'}${replaced ? `, replaced ${replaced}` : ''}`,
    rec,
    ...off.map(f => `Step ${m.frames.indexOf(f) + 1} doesn't match its caption (${f.check.note}). Fix the page and reshoot it with replace: ${m.frames.indexOf(f) + 1}.`),
  ].filter(Boolean).join('\n')
}

// ---------- the GIF and the PDF ----------

// The montage's screenshots as base64, by frame id, while its scratch still holds them
async function imagesOf($, m) {
  const root = await scratchRoot($)
  const images = {}
  for (const f of m.frames) {
    if (!f.image || !m.scratch) continue
    const path = `${root}/${m.scratch}/${f.image}`
    if (await $.fs.exists(path)) images[f.id] = (await readBytes($, path)).toBase64()
  }
  return images
}

// What a scrub covers on a step: the boxes a person set by hand, else what the page reported. When the page
// couldn't be read nobody knows what's on it, so that's the whole screenshot
const WHOLE = [{ x: 0, y: 0, w: 1, h: 1 }]
const coverOf = f => f.cover || f.spots || WHOLE

// The screenshots a build uses: as captured, or with their spots turned to mosaic when it's scrubbed
async function shotsFor($, m) {
  const images = await imagesOf($, m)
  if (!m.scrubbed) return images
  const cover = Object.fromEntries(m.frames.map(f => [f.id, coverOf(f)]))
  return scrubImages($, images, cover, `${await montageDir($)}/${m.key}.scrub.html`)
}

async function buildGif($, m, images) {
  const shots = m.frames.map(f => images[f.id]).filter(Boolean)
  if (!shots.length) throw new Error('No screenshots to make a GIF from')
  const out = await printGif($, shots, `${await montageDir($)}/${m.key}.gif.html`, await gifPath($, m.key))
  return changeMontage($, m.key, x => ({ ...x, gif: contentOf(x) === contentOf(m) ? out : null }))
}

// A step or a flag can land while the PDF prints. It's printed once more then, and only one that holds
// everything counts as built
const PDF_TRIES = 2
async function buildPdf($, key) {
  for (let n = 1; n <= PDF_TRIES; n++) {
    const m = await printMontage($, key)
    if (m.pdf) return m
  }
  throw new Error('The montage kept changing while its PDF was built. Press the PDF again')
}

async function printMontage($, key) {
  const m = (await loadMontages($)).find(x => x.key === key)
  if (!m) throw new Error('That montage is gone')
  const images = await shotsFor($, m)
  // A slideshow GIF comes with the PDF, unless this montage wanted pictures only or has its GIF
  // from the recording
  if (!m.gif && m.motion !== 'none' && m.motion !== 'video' && Object.keys(images).length) {
    await buildGif($, m, images).catch(err => $.ui.log(`Trellis: GIF: ${err.message}`, { to: 'debug' }))
  }
  const dir = await montageDir($)
  const out = await printPdf($, reportHtml(m, images), `${dir}/${m.key}.html`, await pdfPath($, m.key))
  // The scratch stays, so a scrub can build it all again; the sweep clears it after 3 days
  return changeMontage($, key, x => ({ ...x, pdf: contentOf(x) === contentOf(m) ? out : null }))
}

// Montages with a build under way in this session, taken before the first wait so two presses at once
// start one build. A job's record can be cancelled while its work
// still runs, so a montage stays busy until the work itself returns
const building = new Set()
// Montages whose video waits for the build ahead of it
const videoOwed = new Set()

async function take($, key) {
  if (building.has(key)) return false
  building.add(key)
  if (!(await runningJob($, 'montage', key))) return true
  building.delete(key)
  return false
}

// Opens a taken montage's job and answers its id. The montage is let go when the job can't open
async function begin($, key, label, total = 1) {
  try {
    return await openJob($, { kind: 'montage', ref: key, label, total })
  } catch (err) {
    building.delete(key)
    throw err
  }
}

// Runs a montage's build, then whatever was waiting on it: a video, or a rebuild for boxes saved
// while it ran
async function track($, key, work) {
  try {
    await work()
  } finally {
    building.delete(key)
    // Deleted while it was being built: what the build wrote after that goes too
    if (!(await loadMontages($)).some(x => x.key === key)) {
      videoOwed.delete(key)
      await dropOutputs($, key)
      return
    }
    if (videoOwed.delete(key)) await startVideo($, key)
    else {
      const m = (await loadMontages($)).find(x => x.key === key)
      if (m?.rescrub) await startScrub($, key, false)
    }
  }
}

async function startGif($, key, open = false) {
  if (!(await take($, key))) return notice($, 'Already working on that montage')
  const id = await begin($, key, 'Building the montage GIF')
  $.clock.after(0, () => void track($, key, () => runGif($, id, key, open)))
}

// A job's work, with what every montage job does around it: the page shown it started, a failure
// closed with its reason, and the page brought up to date at the end
async function runJob($, id, work, failNote = err => err.message) {
  try {
    await publish($)
    await work()
  } catch (err) {
    await closeJob($, id, { failed: true, note: failNote(err) })
  }
  await refreshMontages($)
  await publish($)
}

function runGif($, id, key, open) {
  return runJob($, id, async () => {
    const m = (await loadMontages($)).find(x => x.key === key)
    if (!m) throw new Error('That montage is gone')
    await buildGif($, m, await shotsFor($, m))
    const wanted = open && (await isRunning($, id))
    await closeJob($, id, { note: 'GIF ready' })
    if (wanted) await openOutside($, await gifPath($, key))
  })
}

// The recording as an MP4 and a GIF, as a job the page shows. A recording with no frames falls back
// to the slideshow, so the montage still moves
async function startVideo($, key) {
  if (!(await take($, key))) {
    // The recording ends now; the video is built once the work ahead of it is done
    await stopRecording(key)
    videoOwed.add(key)
    return undefined
  }
  const id = await begin($, key, 'Building the montage video')
  $.clock.after(0, () => void track($, key, () => runVideo($, id, key)))
}

// The recording as an MP4 and a GIF, from this session's recorder or the folder an earlier one
// left; answers the job's note
async function buildVideo($, key) {
  const live = await stopRecording(key)
  const m = (await loadMontages($)).find(x => x.key === key)
  if (!m) throw new Error('That montage is gone')
  const held = live?.frames.length ? live : m.scratch ? await savedRecording($, `${await scratchRoot($)}/${m.scratch}`) : null
  const isCovered = !m.scrubbed || held?.frames.some(f => Array.isArray(f.spots))
  if (!held?.frames.length || !isCovered) {
    await buildGif($, m, await shotsFor($, m))
    return isCovered ? 'Nothing was recorded, so it got a GIF of the screenshots' : "The page couldn't be read while it recorded, so there's a GIF of the scrubbed screenshots instead of the video"
  }
  const browser = await findBrowser($)
  if (!browser) throw new Error('The video needs Chrome or Edge installed')
  const out = await encodeRecording($, {
    browser, dir: held.dir, title: m.title, frames: held.frames, marks: held.marks, steps: m.frames,
    mp4: await videoPath($, key), gif: await gifPath($, key), scrub: m.scrubbed === true,
  })
  await changeMontage($, key, x => ({ ...x, video: out.mp4, gif: out.gif }))
  return `Video ready, ${out.seconds}s`
}

function runVideo($, id, key) {
  return runJob($, id, async () => {
    const note = await buildVideo($, key)
    await buildPdf($, key)
    await closeJob($, id, { note })
  })
}

// A montage check that failed, stopped or was skipped: its recording ends here instead of running
// to its cap, and the next montage made by hand doesn't record
export async function endMotion($, step) {
  if (!isMontage(step)) return
  stopAny()
  await updateView($, v => ({ ...v, motion: null }))
}

// A montage check just finished: it moves the way the check said. Only the montage this check made
// or touched counts
export async function afterMontage($, step) {
  const motion = motionOf(step)
  const view = await readView($)
  await updateView($, v => ({ ...v, motion: null }))
  const m = (await loadMontages($)).find(x => x.key === view.montage)
  if (!m || Date.parse(m.updatedAt) < (step.sentAt || 0)) {
    if (m) await stopRecording(m.key)
    return
  }
  await changeMontage($, m.key, x => ({ ...x, motion }))
  if (motion === 'video') return startVideo($, m.key)
  await stopRecording(m.key)
  // The PDF is what's kept once the screenshots go, and the GIF is built with it
  if (!m.pdf) await startPdf($, m.key)
  return refreshMontages($)
}

// Jobs, so the page shows progress and nothing waits on a press. One at a time per montage
// The montage's PDF, built when it isn't there yet
async function readyPdf($, m) {
  const pdf = await pdfPath($, m.key)
  if (!m.pdf || !(await $.fs.exists(pdf))) await buildPdf($, m.key)
  return pdf
}

async function startPdf($, key, open = false) {
  if (!(await take($, key))) return notice($, 'Already working on that montage')
  const id = await begin($, key, 'Building the montage PDF')
  $.clock.after(0, () => void track($, key, () => runPdf($, id, key, open)))
}

function runPdf($, id, key, open) {
  return runJob($, id, async () => {
    await stepJob($, id, { done: 0, note: 'Building the PDF' })
    await publish($)
    const m = (await loadMontages($)).find(x => x.key === key)
    if (!m) throw new Error('That montage is gone')
    const pdf = await readyPdf($, m)
    const wanted = open && (await isRunning($, id))
    await closeJob($, id, { note: 'PDF ready' })
    if (wanted) await openOutside($, pdf)
  })
}

// Attaching: the PDF built if it isn't yet, then posted. A public repo shows the screenshots to anyone,
// for good. The first press on one stops and says that, and the next goes ahead
async function startAttach($, key) {
  if (!(await take($, key))) return notice($, 'Already working on that montage')
  const id = await begin($, key, 'Attaching the montage', 3)
  $.clock.after(0, () => void track($, key, () => runAttach($, id, key)))
}

function runAttach($, id, key) {
  return runJob($, id, async () => {
    const step = async (done, note) => {
      await stepJob($, id, { done, note })
      await publish($)
    }
    const stillOn = async () => {
      if (!(await isRunning($, id))) throw new Error('Cancelled')
    }
    await step(0, 'Finding the pull request')
    let m = (await loadMontages($)).find(x => x.key === key)
    if (!m) throw new Error('That montage is gone')
    const root = m.root && (await $.fs.exists(m.root)) ? m.root : (await where($)).root
    let to
    try {
      to = await findRequest($, root, m.branch)
    } catch (err) {
      if (!(err instanceof NoWayIn)) throw err
      await step(1, 'Building the PDF')
      const pdf = await readyPdf($, m)
      await stillOn()
      await revealFile($, pdf)
      return closeJob($, id, { note: `${err.message}. The PDF is showing in its folder so you can add it yourself` })
    }
    if (to.seenBy !== SEEN_BY.PRIVATE && !m.scrubbed && (await readView($)).attachPublic !== key) {
      await updateView($, v => ({ ...v, attachPublic: key }))
      throw new Error(`${to.label} ${to.seenBy === SEEN_BY.PUBLIC ? 'is' : 'might be'} public, so anyone could see these screenshots. Scrub them, or attach again to post them as they are`)
    }
    await step(1, 'Building the files')
    const pdf = await readyPdf($, m)
    m = (await loadMontages($)).find(x => x.key === key) || m
    const file = async (made, path, ext, type) => (made && (await $.fs.exists(path)) ? { path, name: `${key}-montage.${ext}`, type } : null)
    let moving = (await file(m.video, await videoPath($, key), 'mp4', 'video/mp4')) || (await file(m.gif, await gifPath($, key), 'gif', 'image/gif'))
    // A montage of pictures alone goes to GitHub as a slideshow, since it takes no PDF
    if (!moving && to.tool === 'gh') {
      m = await buildGif($, m, await shotsFor($, m))
      moving = await file(m.gif, await gifPath($, key), 'gif', 'image/gif')
    }
    await stillOn()
    await step(2, `Posting to ${to.label}`)
    const attached = await attach($, m, to, { pdf: { path: pdf, name: `${key}-montage.pdf`, type: 'application/pdf' }, moving }, `${await montageDir($)}/${key}`, root, stillOn)
    await changeMontage($, key, x => ({ ...x, attached }))
    await updateView($, v => ({ ...v, attachPublic: null }))
    await closeJob($, id, { note: `Attached to ${to.label}` })
  })
}

// `/trellis attach`: this branch's montage
export async function attachCurrent($) {
  const at = await where($)
  const m = (await loadMontages($)).find(x => isOf(x, at) && x.branch === at.branch)
  if (!m) return 'No montage on this branch yet. Make one first: /trellis:montage'
  await startAttach($, m.key)
  return `Attaching ${m.title}`
}

// The broom: the PDF, GIF and video built again with the people and credentials painted over, or
// back to the page as it was. The screenshots themselves never change. `flip` false rebuilds a
// scrubbed montage whose boxes changed
async function startScrub($, key, flip = true) {
  if (!(await take($, key))) {
    // Boxes saved mid-build: marked, and rebuilt once the build ahead finishes
    if (!flip) await changeMontage($, key, x => ({ ...x, rescrub: true }))
    return flip ? notice($, 'Already working on that montage') : undefined
  }
  let id = null
  let had
  try {
    had = await readyScrub($, key, flip)
    if (had) id = await begin($, key, had.scrubbed ? 'Scrubbing the montage' : 'Unscrubbing the montage')
  } finally {
    if (!id) building.delete(key)
  }
  if (id) $.clock.after(0, () => void track($, key, () => runScrub($, id, key, had)))
}

// Takes the outputs a scrub builds again out of the way and answers which there were, or null when
// there's nothing it can do, with the reason said
async function readyScrub($, key, flip) {
  const m = (await loadMontages($)).find(x => x.key === key)
  if (!m) return null
  if (!m.scratch || !(await $.fs.exists(`${await scratchRoot($)}/${m.scratch}`))) {
    await notice($, "The screenshots are gone, so this montage can't be scrubbed. Rebuild it to scrub it", 'critical')
    return null
  }
  const had = { pdf: Boolean(m.pdf), gif: Boolean(m.gif), video: Boolean(m.video) }
  const hasOutputs = had.pdf || had.gif || had.video
  if (!flip && !hasOutputs) return null
  // With nothing to build them with, the outputs there are stay
  if (hasOutputs && !(await findBrowser($))) {
    await notice($, 'Scrubbing needs Chrome or Edge installed', 'critical')
    return null
  }
  await dropOutputs($, key)
  const scrubbed = flip ? !m.scrubbed : m.scrubbed
  await changeMontage($, key, x => ({ ...x, scrubbed, rescrub: false, pdf: null, gif: null, video: null }))
  return { ...had, scrubbed }
}

function runScrub($, id, key, had) {
  return runJob($, id, async () => {
    if (had.video) await buildVideo($, key)
    else if (had.gif) {
      const m = (await loadMontages($)).find(x => x.key === key)
      await buildGif($, m, await shotsFor($, m))
    }
    if (had.pdf) await buildPdf($, key)
    const m = (await loadMontages($)).find(x => x.key === key)
    const done = m?.scrubbed ? 'Scrubbed' : 'Unscrubbed'
    await closeJob($, id, { note: m?.attached ? `${done}. Attach it again to swap it on ${m.attached.label}` : done })
  }, err => `${err.message}. Press the PDF to build it again`)
}

// Shows a file in its folder, picked out
async function revealFile($, path) {
  await $.process.run((await isWindows($)) ? ['explorer', `/select,${path.replace(/\//g, '\\')}`] : ['open', '-R', path])
}

// The flagged steps as one prompt for Claude to work through
function fixPrompt(m) {
  const flagged = m.frames.map((f, i) => ({ f, n: i + 1 })).filter(x => x.f.flag?.on)
  return [
    `Fix what was flagged in the montage "${m.title}" (${m.key}):`,
    ...flagged.map(x => `- Step ${x.n}, "${x.f.caption}": ${x.f.flag.note || 'flagged with no note'}`),
    'Then reshoot each of those steps with the montage tool, replace: <step>.',
  ].join('\n')
}

// ---------- the app ----------

export async function montagePress($, a) {
  switch (a.type) {
    case 'montageCreate': {
      await buildMontage($)
      return notice($, 'Claude is building the montage', 'info')
    }
    case 'montagePick': return updateView($, v => ({ ...v, montage: a.key || null }))
    case 'montagePrompt': {
      const m = (await readMontages($)).find(x => x.key === a.key)
      if (!m) return undefined
      await $.prompt.fill({ text: asMarkdown(m), mode: 'insert' })
      return notice($, 'Montage is in the prompt box', 'success')
    }
    case 'montageFlag': {
      await flagFrame($, String(a.key || ''), String(a.frame || ''), a.on === true, a.note)
      return refreshMontages($)
    }
    case 'montageFix': {
      const m = (await readMontages($)).find(x => x.key === a.key)
      if (!m || !m.frames.some(f => f.flag?.on)) return undefined
      await $.prompt.submit({ text: fixPrompt(m), asUser: true })
      return notice($, 'Sent the flagged steps to Claude', 'info')
    }
    // PDF and GIF each mean "give me this": opened when it's built, else built and then opened.
    // The path is rebuilt from the key, never taken from the record
    case 'montagePdf': {
      const m = (await readMontages($)).find(x => x.key === a.key)
      if (!m) return notice($, 'That montage is gone. Refresh the page', 'critical')
      const pdf = await pdfPath($, m.key)
      return m.pdf && (await $.fs.exists(pdf)) ? openOutside($, pdf) : startPdf($, m.key, true)
    }
    case 'montageGif': {
      const m = (await readMontages($)).find(x => x.key === a.key)
      if (!m) return notice($, 'That montage is gone. Refresh the page', 'critical')
      const gif = await gifPath($, m.key)
      return m.gif && (await $.fs.exists(gif)) ? openOutside($, gif) : startGif($, m.key, true)
    }
    case 'montageVideo': {
      const m = (await readMontages($)).find(x => x.key === a.key)
      const video = m && (await videoPath($, m.key))
      if (!video || !(await $.fs.exists(video))) return notice($, 'No video for this montage', 'critical')
      return openOutside($, video)
    }
    case 'montageAttach': return startAttach($, String(a.key || ''))
    case 'montageScrub': return startScrub($, String(a.key || ''))
    case 'montageCover': {
      const m = await setCover($, String(a.key || ''), String(a.frame || ''), a.boxes)
      await refreshMontages($)
      return m.scrubbed ? startScrub($, m.key, false) : undefined
    }
    case 'montageDrop': {
      await cancelFor($, 'montage', String(a.key || ''))
      await stopRecording(a.key)
      await dropMontage($, a.key)
      await refreshMontages($)
      await updateView($, v => ({ ...v, montage: null }))
      return notice($, 'Montage deleted')
    }
    case 'scratchClear': {
      // Screenshots no PDF holds yet are the only copy, so they stay
      const needed = new Set((await refreshMontages($)).filter(m => !m.pdf && m.scratch).map(m => m.scratch))
      const done = (await survey($)).filter(x => !x.live)
      for (const f of done) if (!needed.has(f.name)) await dropFolder($, f.name)
      const left = done.filter(f => needed.has(f.name)).length
      if (left) return notice($, `Kept the captures of ${plural(left, 'montage')} with no PDF yet. Open the PDF to build it, then clear again`, 'info')
      return notice($, 'Cleared finished captures', 'success')
    }
    default: return undefined
  }
}

const mb = bytes => `${Math.max(0.1, bytes / (1024 * 1024)).toFixed(1)} MB`

export async function montageSlice($) {
  const view = await readView($)
  const montages = await readMontages($)
  const at = view.at || { repo: '', place: '', branch: '' }
  const here = montages.filter(m => !at.repo || isOf(m, at))
  const picked = here.find(m => m.key === view.montage) || here.find(m => m.branch === at.branch) || here[0] || null
  const folders = await survey($)
  const held = folders.find(f => f.name === picked?.scratch)
  const has = f => Boolean(f.image && held?.images.includes(f.image))
  return {
    at: { repo: at.repo, place: at.place, branch: at.branch },
    montage: {
      list: here.map(m => ({ key: m.key, title: m.title, branch: m.branch, updatedAt: m.updatedAt, frames: m.frames.length })),
      storage: folders.length ? `${folders.length} capture${folders.length === 1 ? '' : 's'} · ${mb(folders.reduce((n, f) => n + f.bytes, 0))}` : '',
      picked: picked && {
        key: picked.key,
        title: picked.title,
        branch: picked.branch,
        updatedAt: picked.updatedAt,
        failed: picked.frames.filter(f => !f.ok).length,
        flagged: picked.frames.filter(f => f.flag?.on).length,
        pdf: Boolean(picked.pdf),
        gif: Boolean(picked.gif),
        video: Boolean(picked.video),
        scrubbed: picked.scrubbed === true,
        canScrub: picked.frames.some(has),
        // Shots the page couldn't be read for, so a scrub has nothing to cover on them
        unread: picked.frames.filter(f => f.image && !Array.isArray(f.spots) && !f.cover).length,
        canGif: picked.frames.some(has),
        qa: Boolean(picked.qa),
        attached: picked.attached?.label || null,
        frames: picked.frames.map(f => ({
          id: f.id,
          kind: f.kind,
          kindLabel: kindLabel(f.kind),
          ref: f.ref,
          caption: f.caption,
          ok: f.ok,
          detail: f.detail,
          url: f.url || '',
          check: f.check || null,
          flag: f.flag || { on: false, note: '' },
          // The page asks the server for it by folder and name; gone once the 3-day sweep clears it
          image: has(f) ? `/api/shot/${picked.scratch}/${f.image}` : null,
          size: f.image && f.size ? f.size : null,
          cover: f.image ? coverOf(f) : [],
          imageGone: Boolean(f.image && !has(f)),
        })),
      },
    },
  }
}
