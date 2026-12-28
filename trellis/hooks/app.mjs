// The app's side of the mod: turning Trellis on, the snapshot every page draws from, and the
// routers that hand each press, question and job to the feature that owns it.
//
// The routers are plain switches on purpose: a hooks module may only hand `$` to functions it
// names, so a table of handlers looked up at run time doesn't load.

import { keepSoon } from './keep.mjs'
import { navOf, openPage, push, reply, running, startBridge } from './bridge.mjs'
import { checksPress, checksSlice, lineUpRepo } from './checks.mjs'
import { cancelJob, jobsSlice } from './jobs.mjs'
import { pergolaPress, pergolaSlice, shareLine } from './pergola.mjs'
import { montagePress, montageSlice, refreshMontages, refreshWhere, sweepMontages } from './montage.mjs'
import { clickable, isActive, isAtWork, notice, readView, updateView } from './state.mjs'
import { refreshSteps, stepsPress, stepsSlice } from './steps.mjs'
import { refreshTones, tonesAsk, tonesPress, tonesSlice } from './tones.mjs'
import { refreshKits, refreshSkills, toolkitsAsk, toolkitsPress, toolkitsSlice } from './toolkits.mjs'
import { SPLIT_TOOL } from './pieces.mjs'
import { refreshWork } from './work.mjs'
import { waysHere } from './repo.mjs'

export const ROUTES = new Set(['checks', 'pergola', 'montage', 'toolkits', 'steps', 'tones'])

// These words are in the context of every turn from here on, so each one has to earn its place
const DONE_TOOL = {
  name: 'done',
  description: 'Marks the current Trellis work or check finished. Call it only once it really is. The checks lined up run after it.',
  inputSchema: {
    type: 'object',
    properties: {
      note: { type: 'string', description: 'What happened, or what is still wrong, in ten words or fewer' },
      step: { type: 'string', description: 'The step id Trellis gave you, only for a move before the work' },
      verdict: { type: 'string', enum: ['pass', 'found', 'skipped'], description: 'A check: pass when clean or fixed, found only for what you cannot settle without the person. A move: found when it did not happen, which stops the line, skipped when it was already done' },
      piece: { type: 'string', description: 'Your piece id, only when you run a Trellis piece' },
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
    busy: await isAtWork($),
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

// Two of these can be out at once, and one asked for earlier never lands over a later one: whatever changed
// asks again after the change, so the later one has it all. One that's slow holds nothing up
let asked = 0
let shown = 0

// Never throws, since nearly everything calls it in passing
export async function publish($) {
  try {
    shareLine($)
    keepSoon($)
    if (!running()) return
    const turn = ++asked
    const state = await snapshot($)
    if (turn < shown) return
    shown = turn
    await push($, state)
  } catch (err) {
    void Promise.resolve($.ui.log(`Trellis: the page: ${err.message}`, { to: 'debug' })).catch(() => undefined)
  }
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

// A press that fails says why on the page, with what was typed or drawn for it put back
function restoreOf(a) {
  if (a.type === 'lane') {
    const inner = restoreOf(a.act ?? {})
    return inner && { ...inner, lane: String(a.lane) }
  }
  if (a.type === 'laneTend') return String(a.note || '').trim() ? { key: `tend-${a.lane}`, text: String(a.note), lane: String(a.lane), kind: String(a.kind) } : null
  if (a.type === 'montageCover' && Array.isArray(a.boxes)) return { key: `scrub-${a.frame}`, boxes: a.boxes }
  const text = a.text || a.value || a.label || a.ask
  return a.draft && text ? { key: String(a.draft), text: String(text) } : null
}

// A press on a page, relayed by the server. Each one runs on the clock, outside the read loop,
// so a submit it makes never waits on a hook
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
    case 'pick':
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
    case 'laneName':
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
