// The pergola: one session whose page has the line of every lane under it, with that line's own
// presses.
//
// Each lane still runs its own line. It sends the pergola the same picture its Work page draws, and a
// press on the pergola's page comes back here as if it were made on the lane's own page. The hub
// (hub/server.mjs) carries both. Nothing connects until somebody runs /pergola: until then a session
// only looks for the hub's file now and then.
//
// The words between them go the same way. The pergola tends a lane, a lane tells the pergola or another
// lane, and each one lands in the running turn, in a turn of its own, or beside the next prompt.

import { activate, onAct, publish } from './app.mjs'
import { checksSlice } from './checks.mjs'
import { TRELLIS_DIR, baseName, homeOf } from './kit-files.mjs'
import { PERGOLA_TITLE, bringUp, fileIn, fileOut, self } from './sidebar.mjs'
import { typedByPerson } from './line.mjs'
import { waysHere } from './repo.mjs'
import { waysInWords } from './ways.mjs'
import { barLanes } from './pergola-bar.mjs'
import { inDesktop, isActive, isBusy, notice, readLine, readView, readWords, saveLanes, updateLine, updateWords } from './state.mjs'
import { toolkitsSlice } from './toolkits.mjs'
import { KINDS, NOTELESS, NOTE_MAX, freshPrompt, nameFrom, noteFor, standing, startedId, tended, wordFrom } from './words.mjs'

const LOOK_MS = 20_000
// The first looks come sooner: a session started to take a lane over can be up before its place is
const FIRST_LOOKS_MS = [2000, 3000, 5000]
const START_MS = 45_000
const EXPECT_TRIES = 6
const NOT_THERE = /ENOENT|not found|no such file/i
const HELD_MAX = 12
const RETRY_MS = 3000
const POLL_TIMEOUT_MS = 40_000
const STATUS = { busy: 'working', waiting: 'waiting', idle: 'idle' }

let hub = null
// { id, root, role } once connected. The role is pergola, lane or open
let me = null
// Goes up each time this session connects or leaves, so an older listening loop knows to stop
let round = 0
let board = null
let rev = 0
let lastSent = ''
let sharing = null
// The last words the hub handed over, said back on the next ask so it can let go of them
let got = 0
let again = false

export function role() {
  return me?.role ?? null
}

// ---------- the hub ----------

async function running($) {
  const home = (await $.env.get('TRELLIS_PERGOLA_HOME')) || `${await homeOf($)}/${TRELLIS_DIR}/pergola`
  try {
    if (!(await $.fs.exists(`${home}/hub.json`))) return null
    const found = JSON.parse(await $.fs.read(`${home}/hub.json`))
    return found.port && found.token ? { port: found.port, token: found.token } : null
  } catch {
    return null
  }
}

async function start($) {
  const out = await $.process.run(['node', `${$.plugin.root}/hub/start.mjs`], { timeoutMs: 20_000 })
  if (out.exitCode !== 0) throw new Error(out.stderr.trim() || "the pergola didn't start")
  return JSON.parse(out.stdout)
}

async function post($, verb, body = {}, timeoutMs = 15_000) {
  const res = await $.http.fetch(`http://127.0.0.1:${hub.port}/${verb}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-trellis-pergola': hub.token },
    body: JSON.stringify({ id: me?.id, ...body }),
    timeoutMs,
  })
  const value = JSON.parse(res.text || '{}')
  if (!res.ok) throw new Error(value.error || `The pergola answered ${res.status}`)
  return value
}

// What Claude Code keeps about this session while it runs: the name it gave it, and whether it runs in
// the background. It isn't a documented file, so anything unexpected reads as nothing known
async function ownRecord($) {
  try {
    const dir = `${(await $.env.get('CLAUDE_CONFIG_DIR')) || `${await homeOf($)}/.claude`}/sessions`
    const id = await $.session.id()
    for (const entry of await $.fs.list(dir)) {
      if (!entry.name.endsWith('.json')) continue
      const kept = await $.fs.read(`${dir}/${entry.name}`).then(JSON.parse).catch(() => null)
      if (kept?.sessionId === id) return kept
    }
  } catch {
    // No such folder, or this session can't read it
  }
  return null
}

// A name for a session Desktop has none for: Claude Code's own, else one from its work. Before there is
// either, it goes by its folder
async function nameOf($, kept) {
  if (typeof kept?.name === 'string' && kept.name.trim()) return kept.name
  const { work } = await readLine($)
  return nameFrom(work?.text)
}

async function whereOf($, kept) {
  if (await inDesktop($)) return 'desktop'
  if (kept?.kind === 'bg') return 'background'
  return (await $.session.surfaces()).includes('terminal') ? 'terminal' : ''
}

// Desktop gives a session with no folder one of its own, named by date
const isScratch = root => /[\\/]scratch-workspaces[\\/]/.test(root)

// Whether a person has this session open, and it isn't a script's `claude -p`
async function hasPerson($) {
  return (await inDesktop($)) || (await $.session.surfaces()).length > 0
}

async function connect($, begin) {
  const isAttended = await hasPerson($)
  if (!isAttended && !(await running($))) return false
  const found = begin ? await start($) : await running($)
  if (!found) return false
  hub = found
  const id = await $.session.id()
  // With nobody at it, it's a script's `claude -p` unless the pergola has a place for it
  if (!isAttended && !(await post($, 'expected', { id })).isExpected) return false
  const root = await $.session.root()
  const { desktopId, title } = await self($)
  const kept = await ownRecord($)
  const folder = isScratch(root) ? 'No folder' : baseName(root)
  const joined = await post($, 'join', { id, desktopId, title: title || (await nameOf($, kept)) || (isScratch(root) ? '' : folder), folder, where: await whereOf($, kept), root, mode: await modeOf($), ways: waysInWords(await waysHere($).catch(() => undefined)), ...(await statusNow($)) })
  me = { id, root, role: joined.role }
  if (joined.takeover) await takePlace($, joined.takeover)
  lastSent = ''
  rev = 0
  void listen($, ++round)
  if (me.role === 'lane') await takeOn($)
  if (me.role === 'pergola') await lead($)
  return true
}

// Where this session stands as it joins, so a hub that restarted knows who's waiting on the person
async function statusNow($) {
  const state = (await $.session.info().catch(() => null))?.state
  return state ? { status: STATUS[state.status], waitingFor: state.waitingFor ?? '' } : {}
}

// Its first prompt carried what a lane is told, and its work goes by the lane's name
async function takePlace($, { title }) {
  await updateWords($, w => ({ ...w, told: 'lane' }))
  await updateLine($, l => ({ ...l, work: { text: title } }))
}

// How this session asks for permission, so one that takes its place asks the same way
async function modeOf($) {
  return (await $.state.get({ plugin: 'engine', key: 'mode' }).catch(() => null))?.value ?? ''
}

let connecting = null
async function join($, begin = false) {
  if (connecting) await connecting.catch(() => undefined)
  if (me && !begin) return true
  connecting = connect($, begin)
  try {
    return await connecting
  } finally {
    connecting = null
  }
}

function quietly($, work) {
  return work.catch(err => $.ui.log(`Trellis: pergola: ${err.message}`, { to: 'debug' }))
}

// Looks for a pergola some other session started, until this session is connected to it
export function watchPergola($) {
  $.clock.after(0, () => void look($, 0))
}
async function look($, n) {
  if (!me) await join($).catch(() => undefined)
  $.clock.after(FIRST_LOOKS_MS[n] ?? LOOK_MS, () => void look($, n + 1))
}

export async function leavePergola($) {
  if (!me) return
  round++
  await post($, 'leave').catch(() => undefined)
  me = null
  board = null
  await saveLanes($, null)
  // Its notes stay: it may only be changing folders, and joins again
  await putDown()
  await forgetTold($, true)
}

// ---------- listening ----------

async function listen($, mine) {
  while (mine === round && me) {
    let command
    try {
      command = await post($, 'poll', { after: rev, got, acks: true }, POLL_TIMEOUT_MS)
    } catch {
      command = { type: 'lost' }
    }
    if (mine !== round || command.type === 'replaced' || command.type === 'bye') return
    if (command.type === 'none') continue
    // Handed over twice, since the first time was never said back
    if (command.n && command.n === got) continue
    if (command.n) got = command.n
    if (command.type === 'lost' || command.type === 'rejoin') {
      await $.clock.sleep(RETRY_MS)
      if (mine !== round) return
      // The pergola and its lanes bring the hub back. Anyone else waits for it
      const needed = me.role !== 'open'
      if (await join($, true).catch(() => false)) return
      if (needed) continue
      me = null
      return
    }
    $.clock.after(0, () => void quietly($, obey($, command)))
    if (command.type === 'board') rev = command.rev
  }
}

async function obey($, command) {
  switch (command.type) {
    case 'board':
      board = command.board
      await saveLanes($, barLanes(board.lanes))
      return publish($)
    case 'act':
      return onAct($, command.act)
    case 'on':
    case 'off':
    case 'released':
      return changePlace($, command)
    case 'note':
      return hand($, noteFor(command.kind, command.note, command.isLast), !command.later)
    case 'word':
      return hand($, wordFrom(command), command.needs || !!command.isAnswer)
    case 'fresh':
      return startFresh($, command.lane).then(title => hand($, `A fresh lane has picked up "${title}".`, false), err => hand($, `The fresh lane didn't start: ${err.message}`, true))
    case 'missing':
      return hand($, `The fresh lane for "${command.title}" never showed up${command.session ? `. \`claude logs ${command.session}\` may say why` : ''}. It can be started again.`, true)
    default:
  }
}

// One change of place at a time, in the order they came: a lane taken off while it's still settling in
// settles first, then leaves
let placing = Promise.resolve()
async function changePlace($, command) {
  const before = placing
  let finish
  placing = new Promise(resolve => (finish = resolve))
  await before
  try {
    if (command.type === 'on') {
      me.role = 'lane'
      if (command.takeover) await takePlace($, command.takeover)
      await takeOn($)
    } else if (command.type === 'raise') {
      await post($, 'raise')
      me.role = 'pergola'
      rev = 0
      // The open request was made as an ordinary session. A new one asks for the board
      void listen($, ++round)
      await lead($)
    } else if (command.type === 'sit') {
      if (me?.role === 'pergola') await sit($, PERGOLA_TITLE)
    } else {
      me.role = 'open'
      board = null
      await saveLanes($, null)
      await disarm($)
      await fileOut($, command.home)
      await publish($)
    }
  } finally {
    finish()
  }
}

// This session is a lane now: Trellis comes on, its line goes to the pergola, and it files itself
// under it on the left
async function takeOn($) {
  const wasOn = await isActive($)
  await activate($)
  await arm($, TELL_TOOL, wasOn)
  const { owed } = await readWords($)
  if (owed) await noteHandoff($, owed)
  shareLine($)
  await sit($)
}

async function sit($, title = null) {
  const home = await fileIn($, title)
  if (home) await post($, 'news', { home })
}

// ---------- what a lane sends ----------

const MOVE_KEYS = ['id', 'label', 'text', 'command', 'blanks', 'group', 'icon', 'kind', 'at', 'wants']

async function picture($) {
  const { kits } = await toolkitsSlice($)
  return {
    ...(await checksSlice($)),
    busy: await isBusy($),
    notice: (await readView($)).notice,
    kits: kits.map(k => ({ id: k.id, label: k.label, checks: k.checks, moves: k.moves.map(m => Object.fromEntries(MOVE_KEYS.map(key => [key, m[key]]))) })),
  }
}

// Sends the line when it changed since the last time. One at a time, and the newest wins
export function shareLine($) {
  if (me?.role !== 'lane') return
  again = true
  sharing ??= quietly($, drain($)).then(() => (sharing = null))
}

async function drain($) {
  while (again && me?.role === 'lane') {
    again = false
    const line = await picture($)
    const text = JSON.stringify(line)
    if (text === lastSent) continue
    await post($, 'news', { line })
    lastSent = text
  }
}

export function noteState($, e) {
  if (me) void quietly($, modeOf($).then(mode => me && post($, 'news', { status: STATUS[e.status], waitingFor: e.waitingFor ?? '', mode })))
}

// Desktop names a session once its first turn is under way, and a folder can change under it
export async function noteTurn($) {
  if (!me) return
  if ((await $.session.root()) !== me.root) {
    await leavePergola($)
    return void (await join($))
  }
  const title = (await self($)).title || (await nameOf($, await ownRecord($)))
  if (title && title !== PERGOLA_TITLE) await post($, 'news', { title })
}

// Turning Trellis on puts a session under the pergola, when there is one with room
export async function askForLane($) {
  if (!(await join($).catch(() => false)) || me.role !== 'open') return
  if ((await post($, 'ask')).full) $.ui.toast('The pergola has four lanes already, so this session is on its own')
}

// ---------- words between them ----------

const TEND_TOOL = {
  name: 'tend',
  description: [
    'Leads the lanes under this pergola. kind says how:',
    'look: where every lane stands, with no lane or note.',
    'answer: what a lane asked for, or anything it needs to know.',
    'encourage: something true it can use when it doubts itself, lost something or did well.',
    'ask: "Do you know what went wrong?", for when something did.',
    'bonk: a light nudge for a silly slip.',
    'strike: it knew better and did it anyway. Check that it happened before you send one. The third hands the job to a fresh lane.',
    'clear: takes back a strike that turned out wrong.',
    'quest: a side job near what the lane already knows. It sends a Sonnet and keeps going.',
    'handoff: it writes the work up and stops.',
    'fresh: a new session picks up a lane that handed off or closed.',
    'note is what the lane reads: a sentence or two, facts only.',
    'later: true lets it wait for the lane\'s next prompt, for a note that shouldn\'t start a turn.',
  ].join(' '),
  inputSchema: {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: ['look', ...KINDS, 'fresh'] },
      lane: { type: 'string', description: 'The lane by its title' },
      note: { type: 'string', maxLength: NOTE_MAX },
      later: { type: 'boolean' },
    },
    required: ['kind'],
  },
}

const TELL_TOOL = {
  name: 'tell',
  description: 'Tells the pergola, or another lane, something it needs: you are blocked, done, changing the plan, or touching its work. win sets the win for your whole job, the one line the pergola judges it by. A side quest never changes it. needs: true only when you cannot go on without an answer, and then note says what you would do.',
  inputSchema: {
    type: 'object',
    properties: {
      note: { type: 'string', maxLength: NOTE_MAX },
      to: { type: 'string', description: 'A lane by its title. Leave it out for the pergola' },
      needs: { type: 'boolean' },
      win: { type: 'string', maxLength: 200 },
    },
  },
}

// The tool this session's place gives it, taken off again with the place
let armed = null
// A tool that joins a conversation already under way waits behind ToolSearch, so the prompt cache holds
async function arm($, tool, isUnderWay) {
  if (armed?.name === tool.name) return
  await putDown()
  const { dispose } = await $.tool.register({ ...tool, isDeferred: isUnderWay })
  armed = { name: tool.name, dispose }
}
async function putDown() {
  const was = armed
  armed = null
  await was?.dispose?.()
}
async function disarm($) {
  await putDown()
  await updateWords($, () => ({ told: null, held: [], owed: null }))
}

// Puts words in front of this session's Claude. A running turn takes them at its next step. An idle
// session gets a turn of its own only when they can't wait, since that turn reads the whole context again
async function hand($, text, isNow) {
  const busy = await isBusy($)
  if (!busy && !isNow) return void (await updateWords($, w => ({ ...w, held: [...w.held, text].slice(-HELD_MAX) })))
  // Its turn is its own, and never the running step's
  await updateLine($, l => typedByPerson(l, text))
  $.clock.after(0, () => void quietly($, $.prompt.submit({ text, ...(busy ? { wait: false } : {}) })))
}

async function roleText($, role, isHere = true) {
  const text = (await $.fs.read(`${$.plugin.root}/prompts/${role}.md`)).trim()
  const ways = role === 'lane' && isHere ? waysInWords(await waysHere($).catch(() => undefined)) : ''
  return ways ? `${text}\n\nHow this repo works, from its .trellis.json: ${ways}` : text
}

// What goes in beside a prompt: what this session's place means, the first time, and any notes held
export async function wordsBeside($) {
  const role = me?.role
  if (role !== 'pergola' && role !== 'lane') return []
  const text = (await readWords($)).told === role ? [] : [await roleText($, role)]
  // Taken as they're cleared, so one that lands meanwhile is either here or still held
  let held = []
  await updateWords($, w => {
    held = w.held
    return { ...w, told: role, held: [] }
  })
  return [...text, ...held]
}

// A compacted conversation may have lost what it was told
export async function forgetTold($, isLeaving = false) {
  if (me || isLeaving) await updateWords($, w => ({ ...w, told: null }))
}

export function noteHeard($) {
  if (me?.role === 'lane') void quietly($, post($, 'heard'))
}

export async function noteHandoff($, path) {
  if (me?.role !== 'lane') return
  // Kept until the hub has it, since a restart in between would leave the lane stopped and nobody told
  await updateWords($, w => ({ ...w, owed: path }))
  await post($, 'news', { handoff: path })
  await updateWords($, w => ({ ...w, owed: null }))
}

export async function tendTool($, e) {
  if (me?.role !== 'pergola') return "This session isn't the pergola"
  if (e.kind === 'look') return standing((await post($, 'look')).lanes)
  if (e.kind === 'fresh') return `A fresh lane is picking up ${await startFresh($, String(e.lane || ''), { note: e.note })}. It takes the place once it's up`
  return tendLane($, e)
}

async function sendTend($, { lane, kind, note = '', later = false }) {
  if (!String(note).trim() && !NOTELESS.has(kind)) throw new Error('Say what happened in a note')
  return post($, 'tend', { lane, kind, note, later })
}
async function tendLane($, e) {
  return tended({ ...(await sendTend($, e)), kind: e.kind, isHeld: e.later === true })
}
// The page only hears that it went. How many strikes a lane has is for the pergola's Claude
async function tendFromPage($, a) {
  return (await sendTend($, a)).title
}

export async function tellTool($, e) {
  if (me?.role !== 'lane') return "This session isn't under the pergola"
  if (!e.note && !e.win) return 'Nothing to tell: pass a note or a win'
  const { title, isAway } = await post($, 'tell', { to: e.to, note: e.note, needs: e.needs === true, win: e.win })
  if (isAway) return 'The pergola is away right now, and gets this when it is back. Do what you can without it.'
  return e.note ? `Told ${title}.${e.needs ? ' The answer comes to you, so end your turn if there is nothing else to do.' : ''}` : 'Got it.'
}

// ---------- a fresh lane ----------

// Starts a session that picks up a lane's job with nobody at the keyboard. It asks for permission the
// way the lane did. One per job, unless the person asks for another
async function startFresh($, name, { isPerson = false, note = '' } = {}) {
  const lane = (await post($, 'look', { lane: name })).lanes[0]
  if (!lane) throw new Error('Say which lane')
  const { id } = lane
  if (!lane.handoff && !lane.away) throw new Error(`${lane.title} is still on it. Ask for a handoff first`)
  if (lane.isStarting) throw new Error(`${lane.title} is already getting a fresh start`)
  if (lane.isFresh && !isPerson) throw new Error(`${lane.title} already had a fresh start, so the next one is the person's call`)
  if (!lane.root) throw new Error(`There's no telling which folder ${lane.title} was in`)
  if (!(await $.fs.exists(lane.root))) throw new Error(`${lane.title} was in ${lane.root}, and that folder is gone`)
  await post($, 'starting', { lane: id })
  try {
    const prompt = freshPrompt({ laneText: await roleText($, 'lane', false), ways: lane.ways, handoff: lane.handoff, win: lane.win, note })
    const session = await launch($, ['--bg', '--name', lane.title, ...(lane.mode ? ['--permission-mode', lane.mode] : []), prompt], lane.root)
    await expectIt($, { lane: id, session })
    return lane.title
  } catch (err) {
    await post($, 'notStarting', { lane: id }).catch(() => undefined)
    throw err
  }
}

// The session is up by now, so a hub that's restarting is waited for instead of losing track of it
async function expectIt($, body) {
  for (let n = 1; ; n++) {
    try {
      return await post($, 'expect', body)
    } catch (err) {
      if (n === EXPECT_TRIES) throw new Error(`it started, but the pergola lost track of it. Open it with: claude attach ${body.session}`)
      await $.clock.sleep(RETRY_MS)
    }
  }
}

// Desktop's own path rarely has `claude` on it, so the copy running this session is tried first
async function launch($, args, cwd) {
  const home = await homeOf($)
  const bins = [await $.env.get('CLAUDE_CODE_EXECPATH'), 'claude', home && `${home}/.local/bin/claude`].filter(Boolean)
  for (const bin of bins) {
    let out
    try {
      out = await $.process.run([bin, ...args], { cwd, timeoutMs: START_MS })
    } catch (err) {
      // Only a copy that isn't there is passed over. Anything else may have started one, and trying
      // again would put two on the same job
      if (NOT_THERE.test(err.message)) continue
      throw new Error(`${err.message}. It may still have started, so check \`claude agents\` first`)
    }
    const id = startedId(out.stdout)
    if (id) return id
    if (out.exitCode === 0) throw new Error('it may have started without saying so. Check `claude agents` first')
    throw new Error((out.stderr.trim() || out.stdout.trim()).split('\n')[0].slice(0, 200) || "Claude Code didn't start it")
  }
  throw new Error("Claude Code isn't where this session can find it")
}

// ---------- the pergola itself ----------

export async function raisePergola($) {
  await join($, true)
  if (me.role !== 'pergola') await changePlace($, { type: 'raise' })
  else await lead($)
  $.clock.after(0, () => void quietly($, changePlace($, { type: 'sit' })))
}

async function lead($) {
  const wasOn = await isActive($)
  await activate($)
  await arm($, TEND_TOOL, wasOn)
  await saveLanes($, barLanes(board?.lanes ?? []))
}

export async function dropPergola($) {
  if (me?.role !== 'pergola') return "This session isn't the pergola"
  const { home } = await post($, 'retire')
  await changePlace($, { type: 'released', home })
  return 'The pergola is down. The lanes carry on by themselves'
}

export function pergolaSlice() {
  return me?.role === 'pergola' ? { pergola: board ?? { max: 0, lanes: [], open: [] } } : {}
}

export async function pergolaPress($, a) {
  const lane = String(a.lane || '')
  switch (a.type) {
    case 'lane': return post($, 'press', { lane, act: a.act })
    case 'laneAdd': return post($, 'add', { lane })
    case 'laneDrop': return post($, 'drop', { lane })
    case 'laneTend': return notice($, `Sent to ${await tendFromPage($, a)}`, 'success')
    case 'laneFresh': return notice($, `A fresh lane is picking up ${await startFresh($, lane, { isPerson: true })}`, 'success')
    case 'laneOpen': {
      const desktopId = board?.lanes.find(l => l.id === lane)?.desktopId
      return desktopId ? bringUp($, desktopId) : notice($, "That session isn't in Claude Desktop", 'critical')
    }
    default: return undefined
  }
}
