// The app's side of the mod: turning Trellis on, the snapshot every page draws from, and the
// routers that hand each press, question and job to the feature that owns it.
//
// The routers are plain switches on purpose: a hooks module may only hand `$` to functions it
// names, so a table of handlers looked up at run time doesn't load.

import { navOf, openPage, push, reply, running, startBridge } from './bridge.mjs'
import { checksPress, checksSlice, lineUpRepo } from './checks.mjs'
import { cancelJob, jobsSlice } from './jobs.mjs'
import { pergolaPress, pergolaSlice, shareLine } from './pergola.mjs'
import { montagePress, montageSlice, refreshMontages, refreshWhere, sweepMontages } from './montage.mjs'
import { clickable, isActive, notice, readView, updateView } from './state.mjs'
import { refreshSteps, stepsPress, stepsSlice } from './steps.mjs'
import { refreshTones, tonesAsk, tonesPress, tonesSlice } from './tones.mjs'
import { refreshKits, refreshSkills, toolkitsAsk, toolkitsPress, toolkitsSlice } from './toolkits.mjs'
import { SPLIT_TOOL } from './pieces.mjs'
import { refreshWork } from './work.mjs'
import { waysHere } from './repo.mjs'

export const ROUTES = new Set(['checks', 'pergola', 'montage', 'toolkits', 'steps', 'tones'])

const DONE_TOOL = {
  name: 'done',
  description: 'Marks the current trellis work or check finished. Call it once the thing you were asked to do is actually done (gates run, nothing left open), never before. The checks lined up on this session run after it.',
  inputSchema: {
    type: 'object',
    properties: {
      note: { type: 'string', description: 'One line on what finished, or for a check that found something, what is still wrong' },
      verdict: { type: 'string', enum: ['pass', 'found'], description: 'For a check: pass when it came back clean or you fixed what it found, found when something is still wrong. For a move, such as a commit: found when it did not happen, which stops the line' },
      piece: { type: 'string', description: 'The piece id your prompt gave you, when you are running a Trellis piece' },
    },
  },
  isDeferred: false,
}

// The app stays out of a session until it's asked in: Claude has no done tool to call, no bar
// draws and no server runs until then
export async function activate($) {
  if (await isActive($)) return
  await updateView($, v => ({ ...v, active: true }))
  await refreshWork($).catch(err => $.ui.log(`Trellis: work: ${err.message}`, { to: 'debug' }))
  await $.tool.register(DONE_TOOL)
  await $.tool.register(SPLIT_TOOL)
  await lineUpRepo($, await waysHere($)).catch(err => $.ui.log(`Trellis: the repo's line: ${err.message}`, { to: 'debug' }))
  // Finished and abandoned captures, montages of deleted branches, PDFs past the newest ten
  await sweepMontages($).catch(err => $.ui.log(`Trellis: montage cleanup: ${err.message}`, { to: 'debug' }))
  if (await clickable($)) startBridge($).then(() => publish($)).catch(err => $.ui.log(`Trellis: ${err.message}`, { to: 'debug' }))
}

// Everything a page draws, already worded
async function snapshot($) {
  const view = await readView($)
  return {
    v: 1,
    busy: view.busy,
    notice: view.notice,
    nav: navOf(),
    jobs: await jobsSlice($),
    ...(await checksSlice($)),
    ...(await toolkitsSlice($)),
    ...(await montageSlice($)),
    ...(await stepsSlice($)),
    ...(await tonesSlice($)),
    ...pergolaSlice(),
  }
}

export async function publish($) {
  shareLine($)
  if (!running()) return
  await push($, await snapshot($))
}

export async function open($, route = 'checks', lane = null) {
  if (route === 'montage') await Promise.all([refreshMontages($), refreshWhere($)])
  if (route === 'toolkits') await Promise.all([refreshKits($), refreshSkills($)])
  if (route === 'steps') await Promise.all([refreshSteps($), refreshSkills($)])
  if (route === 'tones') await refreshTones($)
  await openPage($, ROUTES.has(route) ? route : 'checks', lane)
  await publish($)
}

// ---------- presses ----------

// A press on a page, relayed by the server. Each one runs on the clock, outside the read loop,
// so a submit it makes never waits on a hook
// A press that fails says why on the page, with what was typed or drawn for it put back
function restoreOf(a) {
  if (a.type === 'montageCover' && Array.isArray(a.boxes)) return { key: `scrub-${a.frame}`, boxes: a.boxes }
  const text = a.text || a.value || a.label || a.ask
  return a.draft && text ? { key: String(a.draft), text: String(text) } : null
}

export async function onAct($, a) {
  $.clock.after(0, () => void handle($, a)
    .catch(err => notice($, `${err.message}`, 'critical', restoreOf(a)))
    .then(() => publish($)))
}

async function handle($, a) {
  switch (a.type) {
    case 'act':
    case 'pause':
    case 'skip':
    case 'add':
    case 'insert':
    case 'retext':
    case 'remove':
    case 'move':
    case 'drop':
    case 'hold':
    case 'fill':
    case 'clear':
    case 'feature':
    case 'pieceRemove':
    case 'pieceHold':
    case 'pieceGo':
    case 'work':
      return checksPress($, a)
    case 'addMove':
    case 'lineUp':
    case 'runMove':
    case 'kitDefault':
    case 'kitDrop':
    case 'kitAdd':
    case 'tag':
    case 'newKit':
    case 'shareKit':
    case 'bootstrap':
      return toolkitsPress($, a)
    case 'montageCreate':
    case 'montagePick':
    case 'montagePrompt':
    case 'montageDrop':
    case 'montageFlag':
    case 'montageFix':
    case 'montagePdf':
    case 'montageAttach':
    case 'montageGif':
    case 'montageScrub':
    case 'montageCover':
    case 'montageVideo':
    case 'scratchClear':
      return montagePress($, a)
    case 'stepUse':
    case 'stepLane':
    case 'stepUnuse':
      return stepsPress($, a)
    case 'toneApply':
    case 'toneCheck':
    case 'toneAsk':
    case 'toneDelete':
      return tonesPress($, a)
    case 'lane':
    case 'laneAdd':
    case 'laneDrop':
    case 'laneOpen':
    case 'laneTend':
    case 'laneFresh':
      return pergolaPress($, a)
    case 'refresh': return refreshAll($)
    case 'jobCancel': return cancelJob($, String(a.id || ''))
    case 'open': return open($, a.route)
    default: return undefined
  }
}

// ---------- questions ----------

// A question from a page that waits for its own answer, such as a file's contents
export async function onAsk($, id, q) {
  $.clock.after(0, () => void answer($, id, q))
}

async function answer($, id, q) {
  try {
    const value = await ask($, q)
    if (value === undefined) throw new Error(`Nothing answers ${q?.type}`)
    await reply($, id, { ok: true, value })
  } catch (err) {
    await reply($, id, { ok: false, error: err.message })
  }
  // A question can change what pages draw, as a save does
  await publish($)
}

async function ask($, q) {
  switch (q?.type) {
    case 'kitFile': return toolkitsAsk($, q)
    case 'toneSave': return tonesAsk($, q)
    default: return undefined
  }
}

// ---------- refreshing ----------

// Reloads everything the pages draw from disk. Quick, so no job: the next state is the answer
async function refreshAll($) {
  await Promise.all([refreshKits($), refreshSkills($), refreshSteps($), refreshTones($), refreshMontages($), refreshWhere($), refreshWork($)])
}
