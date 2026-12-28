// The library: every tool Trellis knows of, by repo (library/skills.json, until the guide holds the
// registry). It bubbles the right one up for the person, in Trellis's own UI: the bar, the status
// line, /trellis and the Toolkits tab. Claude's context gets only the passes to run, on the prompt
// where the person asks for the trellis passes, and a session with no person at it (a bot,
// `claude -p`) does none of this work.

import { FOR_THIS_MAX, available, forFile, forPrompt, libraryMoves, mayRunPasses, parseLibrary, passName, passesForLanes, passesIn, ranked, suggestLine } from './library-match.mjs'
import { checkoutOf, policyOf, rootOf, rulesOf } from './repo.mjs'
import { lanesOf, relPath, suggestsFor } from './lanes.mjs'
import { TRELLIS_DIR, homeOf, kitFromJson, switchOf } from './kit-files.mjs'
import { readWork } from './state.mjs'
import { readStep, roleOfCommand } from './step-files.mjs'
import { passesAsk } from './steps.mjs'

const LIBRARY_FILE = 'library/skills.json'

let entries = null
let person = false
// What the person's last prompt asked for, and what the session's edits touched, by name
let asked = []
let touched = new Set()
// The passes the work's edits call for that haven't run since, and whether the person's last prompt
// ran passes: edits made by a pass never call for passes again, or they would chase each other
let due = new Set()
// How the code looked when each pass finished, by the pass's id, or null for one still going. Only these are safe
// to leave out: `due` starts empty after a reload, so a pass missing from it may never have run at all
let ran = new Map()
let inPass = false
// The status line last shown, so the same picks never show twice in a row
let shown = ''

// A session's start: only one a person drives gets suggestions
export function startLibrary(e) {
  entries = null
  person = e?.isInteractive === true
  asked = []
  touched = new Set()
  due = new Set()
  ran = new Map()
  inPass = false
  shown = ''
}

export const hasPerson = () => person

async function all($) {
  if (entries) return entries
  try {
    entries = parseLibrary(JSON.parse(await $.fs.read(`${$.plugin.root}/${LIBRARY_FILE}`)))
  } catch (err) {
    $.ui.log(`Trellis: library: ${err.message}`, { to: 'debug' })
    entries = []
  }
  return entries
}

async function tools($) {
  const list = await all($)
  if (!list.length) return []
  let loaded
  try {
    loaded = new Set((await $.command.list()).map(c => c.name))
  } catch {
    loaded = new Set()
  }
  return available(list, loaded)
}

// A new prompt from the person: what it asks for replaces the last one's. True when that changed
export async function noteAsk($, text) {
  if (!person) return false
  const was = asked.join(',')
  const list = await tools($)
  // A prompt that runs passes doesn't also ask for them
  asked = forPrompt(inPass ? list.filter(s => !s.pass) : list, text)
  return asked.join(',') !== was
}

// A file the session edited. True when it calls for a tool it hadn't yet
export async function noteFile($, file) {
  if (!person || !file) return false
  let at
  try {
    // An edit counts for the checkout it was in, wherever the session is
    const home = await rootOf($)
    at = { ...home, ...((await checkoutOf($, file)) ?? {}) }
  } catch {
    return false
  }
  const rel = relPath(at.root, file)
  if (!rel) return false
  const list = await tools($)
  const passes = new Set(list.filter(s => s.pass).map(s => s.name))
  const rules = await rulesOf($)
  // What the lanes suggest comes from the same checkout as the file
  const { own, raw } = await policyOf($, at.root)
  const called = [...new Set([...forFile(list, rel), ...passesForLanes(list, lanesOf(rules, rel, at.project, own).lanes, suggestsFor(rules, raw))])]
  const freshTools = called.filter(n => !passes.has(n) && !touched.has(n))
  const freshPasses = inPass ? [] : called.filter(n => passes.has(n) && !due.has(n))
  for (const n of freshTools) touched.add(n)
  for (const n of freshPasses) due.add(n)
  return freshTools.length + freshPasses.length > 0
}

// The passes due now, in the library's order: what the edits called for and the last prompt asked for
function dueIn(list) {
  return list.filter(s => s.pass && (due.has(s.name) || asked.includes(s.name)))
}

// The person's own skills each pass's step is given to, for all work or for a lane
async function givenTo($, list) {
  const out = {}
  for (const { name } of list.filter(s => s.pass)) {
    const role = roleOfCommand(name)
    if (!role) continue
    const step = await readStep($, role.name)
    out[name] = [step.use, ...Object.values(step.byLane)].filter(Boolean)
  }
  return out
}

// A prompt that runs passes takes them off the line. When the person asks for the trellis passes in
// words, Claude gets the passes to run with that prompt, and only then. `changed` says the line moved
export async function takePasses($, text, fromPerson) {
  inPass = false
  if (!person || !mayRunPasses(text)) return { context: null, changed: false }
  const list = await tools($)
  const { phrase, named } = passesIn(list, text, { mine: await givenTo($, list), isPerson: fromPerson })
  inPass = phrase || named.length > 0
  if (!inPass) return { context: null, changed: false }
  const run = named.length ? named : dueIn(list).map(s => s.name)
  for (const n of run) due.delete(n)
  for (const s of list) if (run.includes(s.name)) ran.set(passName(s), null)
  asked = asked.filter(n => !run.includes(n))
  if (!phrase) return { context: null, changed: true }
  const context = run.length ? `Trellis passes, as the person asked: ${await passesAsk($, run)}` : 'Trellis passes: none are due for this work. Tell the person so.'
  return { context, changed: true }
}

async function order($) {
  const list = await tools($)
  const lanes = (await readWork($)).touched
  const best = ranked(list.filter(s => !s.pass), { lanes, asked, touched: [...touched] })
  return { best, rest: list.filter(s => !best.includes(s)), passes: dueIn(list), all: list.filter(s => s.pass) }
}

// The tools for the work at hand other than the passes, best first, at most FOR_THIS_MAX
export async function forThis($) {
  if (!person) return []
  return (await order($)).best.slice(0, FOR_THIS_MAX)
}

// The passes due, for the bar and the checks: `due` by their command names, `ids` by the move ids
// lanes suggest them by and `all` every pass this session has. Null with no person at the session,
// where nothing tracks them
export async function passesNow($) {
  if (!person) return null
  const { passes, all } = await order($)
  return { due: passes.map(s => s.name), ids: passes.map(passName), all: new Set(all.map(passName)), names: Object.fromEntries(all.map(s => [passName(s), s.name])) }
}

// The turn is over. Passes it ran to the end are done with the code as it is, and one cut short never ran
export async function passesEnded(reason, look) {
  const going = [...ran].filter(([, mark]) => mark === null).map(([id]) => id)
  if (!going.length) return
  const mark = reason === 'answer' ? (await look().catch(() => null))?.mark : null
  for (const id of going) {
    if (mark) ran.set(id, mark)
    else ran.delete(id)
  }
}
// The passes that ran with nothing changed since, however it changed
export const ranSince = mark => new Set([...ran].filter(([, at]) => at && at === mark).map(([id]) => id))

// The passes and tools for the work, as one line for the status line and /trellis. Every pass due
// shows, since they run together; the other tools stop at FOR_THIS_MAX
export async function suggestion($) {
  if (!person) return ''
  const { best, passes } = await order($)
  return suggestLine(passes, best.slice(0, FOR_THIS_MAX))
}

// Whether the status line suggests tools: the machine's TRELLIS_SUGGEST wins, then the person's own
// choice from /trellis suggest, kept in Trellis's folder so it holds across sessions. On by default
const PREFS = `${TRELLIS_DIR}/prefs.json`

async function readPrefs($) {
  try {
    const file = `${await homeOf($)}/${PREFS}`
    return (await $.fs.exists(file)) ? JSON.parse(await $.fs.read(file)) || {} : {}
  } catch {
    // Half written or broken: the defaults stand, and the next choice writes it whole
    return {}
  }
}

async function machineSuggest($) {
  return switchOf(await $.env.get('TRELLIS_SUGGEST'))
}

async function suggestOn($) {
  return (await machineSuggest($)) ?? (await readPrefs($)).suggest !== false
}

// /trellis suggest on|off: the person's choice, kept for every session after this one
export async function suggestCommand($, word, person = true) {
  const w = String(word || '').trim().toLowerCase()
  if (w !== 'on' && w !== 'off') return `Suggestions are ${(await suggestOn($)) ? 'on' : 'off'}. Use /trellis suggest on or /trellis suggest off.`
  if (!person) return 'Only the person turns suggestions on or off, from their own prompt'
  await $.fs.write(`${await homeOf($)}/${PREFS}`, `${JSON.stringify({ ...(await readPrefs($)), suggest: w === 'on' }, null, 2)}\n`)
  const machine = await machineSuggest($)
  return machine !== null && machine !== (w === 'on') ? `Saved, but TRELLIS_SUGGEST=${machine ? 'on' : 'off'} on this machine still wins.` : `Suggestions ${w}.`
}

// What the status line does for these picks: { line } to show, { line: undefined } to clear the
// picks it showed (none left, or suggestions turned off), or null to leave it as it is
export async function statusFor($) {
  const line = (await suggestOn($)) ? await suggestion($) : ''
  if (line === shown) return null
  shown = line
  return { line: line || undefined }
}

// Something else took the status line, such as a running check, so the next picks show again
export const forgetStatus = () => {
  shown = ''
}

// A tool as a move the bar can press
export const moveOf = s => ({ text: libraryMoves([s])[0].run })

// The Toolkits tab's page of every tool this session has, the work's first, or null when none
export async function libraryKit($) {
  if (!person) return null
  const { best, rest } = await order($)
  if (!best.length && !rest.length) return null
  const about = "Every tool Trellis knows of. The work's come first"
  return kitFromJson({ id: 'library', label: 'Library', about, moves: libraryMoves([...best, ...rest]) }, 'library', null)
}
