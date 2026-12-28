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
import { adoptDoing, allDoing, gotIn, isSumming, noteDoing, noteShipped, noteWords, restoreDoing, saidIn, setSumming, startDoing, stopDoing, winIn, withoutGot } from './doing.mjs'
import { TRELLIS_DIR, baseName, homeOf, isMadeUp, isSpare } from './kit-files.mjs'
import { PERGOLA_TITLE, bringUp, fileIn, fileOut, isGone, nameSelf, self } from './sidebar.mjs'
import { reopened, typedByPerson } from './line.mjs'
import { rootOf, waysHere } from './repo.mjs'
import { waysInWords } from './ways.mjs'
import { barLanes } from './pergola-bar.mjs'
import { BLANK_WORDS, inDesktop, isActive, isAtWork, isBusy, notice, readDoing, readLine, readView, readWords, saveDoing, saveLanes, untilIdle, updateLine, updateWords } from './state.mjs'
import { toolkitsSlice } from './toolkits.mjs'
import { KINDS, NOTELESS, NOTE_MAX, freshPrompt, isSameWin, nameFrom, noteFor, standing, startedId, tended, titleAsk, titleFrom, winAsk, winFrom, withReply, wordFrom } from './words.mjs'

const LOOK_MS = 20_000
const TITLE_MS = 15_000
// Steps can come several a second, and the page only needs the latest
const DOING_MS = 1500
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
let lastTitle = ''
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
// either, it goes by its folder. A derived name is only the folder and a number
async function nameOf($, kept) {
  if (typeof kept?.name === 'string' && kept.name.trim() && kept.nameSource !== 'derived') return kept.name
  const { work } = await readLine($)
  return nameFrom(work?.text)
}

async function whereOf($, kept) {
  if (await inDesktop($)) return 'desktop'
  if (kept?.kind === 'bg') return 'background'
  return (await $.session.surfaces()).includes('terminal') ? 'terminal' : ''
}

// Whether a person has this session open, and it isn't a script's `claude -p`
async function hasPerson($) {
  return (await inDesktop($)) || (await $.session.surfaces()).length > 0
}

async function connect($, begin) {
  // Nobody has asked for this one yet, and it moves to their folder when they do
  if (!begin && isSpare(await $.session.root())) return false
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
  const folder = isMadeUp(root) ? 'No folder' : baseName(root)
  const joined = await post($, 'join', { id, desktopId, title: title || (await nameOf($, kept)) || (isMadeUp(root) ? '' : folder), folder, where: await whereOf($, kept), root, mode: await modeOf($), ways: waysInWords(await waysHere($).catch(() => undefined)), ...(await statusNow($)) })
  me = { id, root, role: joined.role }
  if (joined.card) adoptDoing(joined.card)
  lastTitle = ''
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

// Its first prompt carried what a lane is told, its work goes by the lane's name, and the win is still the win
async function takePlace($, { title, win = '' }) {
  await updateWords($, w => ({ ...w, told: toldAs('lane'), win, isWinRead: !!win }))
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
  else await quietly($, me.role === 'pergola' ? clearGone($) : shareTitle($))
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
      await publish($)
      return clearGone($)
    case 'act':
      return onAct($, command.act)
    case 'on':
    case 'off':
    case 'released':
      return changePlace($, command)
    case 'note': {
      const text = noteFor(command.kind, command.note, command.isLast, command.isPerson === true)
      return hand($, command.n ? { text: withReply(command.kind, text), n: command.n } : text, !command.later)
    }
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
  lastWin = ''
  winSeen = ''
  winSoon($, 1000)
  // Its card starts empty, so the line goes even when it's the same as the last one sent
  lastSent = ''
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
  const slice = await checksSlice($)
  // A piece's report goes up the way an update does. The Work page has it whole
  const short = text => {
    const { status, points } = saidIn(text)
    return [status, ...points].filter(Boolean).join('\n')
  }
  return {
    ...slice,
    line: { ...slice.line, pieces: slice.line.pieces.map(p => ({ ...p, report: short(p.report) })) },
    busy: await isAtWork($),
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

// The win as it stands, and whether the work is on it: `on`, `updated` when it just moved, or `iffy`. `isRead` is
// one read out of what the person said, which outranks what the lane's Claude calls it
async function setWin($, win, { state = 'on', why = '', isRead = false } = {}) {
  if (!win || me?.role !== 'lane') return
  const { win: was, isWinRead } = await readWords($)
  if (was && isWinRead && !isRead) return
  const isNew = !!was && !isSameWin(was, win)
  // The same win in other words isn't an update
  const kept = was && !isNew ? was : win
  await post($, 'tell', { win: kept, track: { state: isNew && state === 'on' ? 'updated' : state, why } })
  await updateWords($, w => ({ ...w, win: kept, isWinRead: isRead }))
}

// The win a lane says in its own words, once for as long as it says the same one
let lastWin = ''
async function shareWin($, win) {
  if (!win || win === lastWin) return
  await setWin($, win)
  lastWin = win
}

// What the person says moves the win, so each thing they say gets one look at it by Haiku, once Claude has begun to
// answer. Nothing else does: a long turn costs no more than a short one
const WIN_WAIT_MS = 20_000
const WIN_MS = 30_000
let isFollowing = true
let isWinDue = false
let winSeen = ''
export const setFollowing = on => void (isFollowing = on)
function winSoon($, wait = WIN_WAIT_MS) {
  if (isWinDue || !isFollowing || me?.role !== 'lane') return
  isWinDue = true
  $.clock.after(wait, () => {
    isWinDue = false
    void quietly($, followWin($))
  })
}
async function followWin($) {
  if (me?.role !== 'lane') return
  const said = await $.session.messages({ last: 2000 })
  const { win, isWinRead } = await readWords($)
  // Claude's own idea of the win isn't handed over as the one to keep
  const ask = Array.isArray(said) ? winAsk(said, isWinRead ? win : '') : null
  if (!ask || ask.latest === winSeen) return
  const reply = await $.model.complete({ model: 'haiku', system: ask.system, prompt: ask.prompt, maxTokens: 100, thinking: false, timeoutMs: WIN_MS })
  const found = reply.isAnswered ? winFrom(reply.text, ask.prompt) : null
  // One that didn't come back is asked for again when the turn ends
  if (!found) return
  winSeen = ask.latest
  // Nobody has pushed back on anything with their first message
  await setWin($, found.win, { state: ask.isFirst ? 'on' : found.state, why: found.why, isRead: true })
}

// A step of the session or one of its agents came in
let isDoingDue = false
export function noteStep($, e, step) {
  if (e.index === 0) $.clock.after(0, () => void nameByWork($).catch(() => undefined))
  const loop = e.agentId ?? ''
  if (!loop) void quietly($, shareWin($, winIn(step?.answer)))
  const got = !loop && unanswered.length ? gotIn(step?.answer) : []
  if (got.length) void quietly($, answerNotes($, got))
  // The answer shows under the note it's for, so it isn't an update of its own too
  const isNew = noteDoing(loop, got.length ? { ...step, answer: withoutGot(step.answer) } : step, Date.now())
  if (isNew) shareSoon($)
  if (isSumming() && me?.role === 'lane') void noteLoop($, loop, step)
}

// The session pushed something
export function tellShipped($, news) {
  noteShipped(news, Date.now())
  shareSoon($)
}

// A turn of the session's own began, or was cut short
export function noteTurnStart($, text = '') {
  startDoing(Date.now())
  void quietly($, startedWith($, String(text)))
  shareSoon($)
}
export function noteTurnStopped($) {
  stopDoing(Date.now())
  shareSoon($)
}

// Only the session and its pieces have a row, so no other agent's words are summed up
async function noteLoop($, loop, step) {
  const line = await readLine($)
  if (loop && !line.pieces.some(p => p.agentId === loop)) return
  noteWords($, loop, step, async () => {
    const now = await readLine($)
    return now.pieces.find(p => p.agentId === loop)?.text ?? now.steps.find(s => s.state === 'run' && !s.piece)?.label ?? now.work?.text ?? ''
  }, () => shareSoon($))
}

export async function restoreWork($, isSummed) {
  setSumming(isSummed)
  restoreDoing(await readDoing($))
  unanswered = (await readWords($)).unanswered ?? []
}

function shareSoon($) {
  if (isDoingDue) return
  isDoingDue = true
  $.clock.after(DOING_MS, () => {
    isDoingDue = false
    void quietly($, saveDoing($, allDoing()).then(() => publish($)))
  })
}

export function noteState($, e) {
  if (me) void quietly($, modeOf($).then(mode => me && post($, 'news', { status: STATUS[e.status], waitingFor: e.waitingFor ?? '', mode })))
}

// A folder can change under a session, and it joins again from the new one. Answers whether it did
async function rejoinIfMoved($) {
  if (!me || (await $.session.root()) === me.root) return false
  await leavePergola($)
  await join($)
  return true
}

// Once the work is known, a session still called Trellis goes by its work, on the left and on the pergola
let isNamed = false
let isNaming = false
export async function nameByWork($) {
  if (isNamed || isNaming || me?.role === 'pergola' || !(await isActive($))) return
  isNaming = true
  try {
    const { work, pieces } = await readLine($)
    // Work split into pieces is only said by them
    const text = String(work?.text ?? pieces.map(p => p.text).join('\n')).trim()
    // A command says nothing about the work
    if (!text || text.startsWith('/')) return
    const title = await nameSelf($, () => titleOf($, text))
    if (!title) return
    isNamed = true
    if (me) await post($, 'news', { title })
  } finally {
    isNaming = false
  }
}

// Haiku's title for the work, or the work's own first line when it can't say
async function titleOf($, text) {
  try {
    const reply = await $.model.complete({ model: 'haiku', ...titleAsk(text), maxTokens: 32, thinking: false, timeoutMs: TITLE_MS })
    return (reply.isAnswered && titleFrom(reply.text)) || nameFrom(text)
  } catch {
    return nameFrom(text)
  }
}

// Desktop names a session once its first turn is under way
export async function noteTurn($) {
  winSoon($, 1000)
  await nameByWork($)
  if (!me || (await rejoinIfMoved($))) return
  await shareTitle($)
}

// The person can rename a session at any time, with no turn to say so
async function shareTitle($) {
  const title = (await self($)).title || (await nameOf($, await ownRecord($)))
  if (!title || title === PERGOLA_TITLE || title === lastTitle) return
  await post($, 'news', { title })
  lastTitle = title
}

// Turning Trellis on puts a session under the pergola, when there is one with room
export async function askForLane($) {
  await rejoinIfMoved($).catch(() => undefined)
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
  unanswered = []
  await updateWords($, () => BLANK_WORDS)
}

// Puts words in front of this session's Claude. A running turn gets them with its next tool result, or in a turn
// of their own once it's over. An idle session gets a turn of its own only when they can't wait, since that
// turn reads the whole context again
async function hand($, text, isNow) {
  if (await isBusy($)) {
    await updateWords($, w => (isNow ? { ...w, soon: [...w.soon, text].slice(-HELD_MAX) } : { ...w, held: [...w.held, text].slice(-HELD_MAX) }))
    // The turn can have ended while they were put down
    if (isNow && !(await isBusy($))) await handLeft($)
    return
  }
  if (!isNow) return void (await updateWords($, w => ({ ...w, held: [...w.held, text].slice(-HELD_MAX) })))
  await askNow($, [text])
}

const textOf = words => (typeof words === 'string' ? words : words.text)
const numbersOf = all => all.map(w => w.n).filter(Boolean)

async function askNow($, all) {
  const text = all.map(textOf).join('\n\n')
  const numbers = numbersOf(all)
  // They count as read once the turn that carries them starts
  if (numbers.length) await updateWords($, w => ({ ...w, asked: [...(w.asked ?? []), { text, numbers }].slice(-HELD_MAX) }))
  // Its turn is its own, and never the running step's
  await updateLine($, l => typedByPerson(l, text))
  $.clock.after(0, () => void quietly($, untilIdle($).then(() => $.prompt.submit({ text }))))
}

// The notes Claude has read and still owes an answer, by number
let unanswered = []

// Notes are in front of Claude now. The hub hears it, and the lane is asked again whether its work is finished,
// since a note can change that
async function readNotes($, numbers) {
  if (!numbers.length) return
  unanswered = [...unanswered, ...numbers].slice(-HELD_MAX)
  await updateWords($, w => ({ ...w, unanswered }))
  await updateLine($, l => reopened(l.wasAsked ? { ...l, wasAsked: false } : l))
  await receipt($, { read: numbers })
}

// One line for each note, oldest first. When there are fewer lines than notes, the last one answers the rest
async function answerNotes($, lines) {
  const answered = unanswered.map((n, i) => ({ n, text: lines[Math.min(i, lines.length - 1)] }))
  unanswered = []
  await updateWords($, w => ({ ...w, unanswered }))
  await receipt($, { answered })
}

// The hub can be restarting right then, and a note that was read would say it wasn't for good
const RECEIPT_TRIES = 3
let receipts = Promise.resolve()
function receipt($, body) {
  receipts = receipts.then(() => quietly($, sendReceipt($, body)))
  return receipts
}
async function sendReceipt($, body) {
  for (let n = 1; ; n++) {
    try {
      return await post($, 'news', body)
    } catch (err) {
      if (n >= RECEIPT_TRIES) throw err
      await $.clock.sleep(RETRY_MS)
    }
  }
}

// A turn asked for to carry notes has started
async function startedWith($, text) {
  let numbers = []
  await updateWords($, w => {
    const asked = w.asked ?? []
    const isHere = a => text.includes(a.text)
    numbers = asked.filter(isHere).flatMap(a => a.numbers)
    return numbers.length ? { ...w, asked: asked.filter(a => !isHere(a)) } : w
  })
  await readNotes($, numbers)
}

// Taken as they're cleared, so no two take the same ones
async function takeSoon($) {
  let taken = []
  await updateWords($, w => {
    taken = w.soon
    return taken.length ? { ...w, soon: [] } : w
  })
  return taken
}

// What a tool answered, with any words waiting for this turn beside it
export async function withWords($, e, out) {
  if (!me || e.agentId !== undefined || !out || out.deny !== undefined) return out
  const words = await readWords($)
  // A session taken on in the middle of its work hears what a lane is now, instead of with the person's next
  // message, which can be an hour away
  const isNew = me.role === 'lane' && words.told !== toldAs('lane')
  if (!isNew && !words.soon.length) return out
  const taken = [...(await takeSoon($))]
  if (isNew) {
    const text = await roleText($, 'lane')
    // Two tools can answer at once, and only one of them carries it
    let isMine = false
    await updateWords($, w => {
      isMine = w.told !== toldAs('lane')
      return isMine ? { ...w, told: toldAs('lane') } : w
    })
    if (isMine) taken.unshift(text)
  }
  void quietly($, readNotes($, numbersOf(taken)))
  return taken.length ? { ...out, context: [...(out.context ?? []), ...taken.map(textOf)] } : out
}

// The turn is over and ran no tool after they came, so they get one of their own
export async function handLeft($) {
  const taken = await takeSoon($)
  if (taken.length) await askNow($, taken)
}

// Goes up when prompts/lane.md or pergola.md says something new, so sessions already going hear it too
const ROLE_WORDS = 3
const toldAs = role => `${role}-${ROLE_WORDS}`

async function roleText($, role, isHere = true) {
  const text = (await $.fs.read(`${$.plugin.root}/prompts/${role}.md`)).trim()
  const ways = role === 'lane' && isHere ? waysInWords(await waysHere($).catch(() => undefined)) : ''
  return ways ? `${text}\n\nHow this repo works, from its .trellis.json: ${ways}` : text
}

// What goes in beside a prompt: what this session's place means, the first time, and any notes held
export async function wordsBeside($) {
  const role = me?.role
  if (role !== 'pergola' && role !== 'lane') return []
  const text = (await readWords($)).told === toldAs(role) ? [] : [await roleText($, role)]
  // Taken as they're cleared, so one that lands meanwhile is either here or still held
  let held = []
  await updateWords($, w => {
    held = [...w.soon, ...w.held]
    return { ...w, told: toldAs(role), held: [], soon: [] }
  })
  void quietly($, readNotes($, numbersOf(held)))
  return [...text, ...held.map(textOf)]
}

// A compacted conversation may have lost what it was told
export async function forgetTold($, isLeaving = false) {
  if (me || isLeaving) await updateWords($, w => ({ ...w, told: null }))
}

export function noteHeard($) {
  winSoon($)
  if (me?.role === 'lane') void quietly($, post($, 'heard'))
}

export async function noteHandoff($, path) {
  if (me?.role !== 'lane') return
  // Kept until the hub has it, since a restart in between would leave the lane stopped and nobody told
  await updateWords($, w => ({ ...w, owed: path }))
  await post($, 'news', { handoff: path, workRoot: (await rootOf($)).root })
  await updateWords($, w => ({ ...w, owed: null }))
}

export async function tendTool($, e) {
  if (me?.role !== 'pergola') return "This session isn't the pergola"
  if (e.kind === 'look') return standing((await post($, 'look')).lanes)
  if (e.kind === 'fresh') return `A fresh lane is picking up ${await startFresh($, String(e.lane || ''), { note: e.note })}. It takes the place once it's up`
  return tendLane($, e)
}

async function sendTend($, { lane, kind, note = '', later = false, isPerson = false }) {
  if (!String(note).trim() && !NOTELESS.has(kind)) throw new Error('Say what happened in a note')
  return post($, 'tend', { lane, kind, note, later, isPerson })
}
async function tendLane($, e) {
  return tended({ ...(await sendTend($, { ...e, isPerson: false })), kind: e.kind, isHeld: e.later === true })
}
// The page only hears that it went. How many strikes a lane has is for the pergola's Claude
async function tendFromPage($, a) {
  const { title, strikes } = await sendTend($, { ...a, isPerson: true })
  // The person's own strike counts too, so the Claude that keeps track of them hears about it
  if (a.kind === 'strike' || a.kind === 'clear') await hand($, `From the page, the person ${a.kind === 'strike' ? `gave "${title}" a strike` : `took a strike back from "${title}"`}. It has ${strikes} now.`, false)
  return title
}

export async function tellTool($, e) {
  if (me?.role !== 'lane') return "This session isn't under the pergola"
  if (!e.note && !e.win) return 'Nothing to tell: pass a note or a win'
  const { title, isAway } = await post($, 'tell', { to: e.to, note: e.note, needs: e.needs === true })
  if (e.win) await setWin($, e.win)
  if (isAway) return 'The pergola is away right now, and gets this when it is back. Do what you can without it.'
  return e.note ? `Told ${title}.${e.needs ? ' The answer comes to you, so end your turn if there is nothing else to do.' : ''}` : 'Got it.'
}

// ---------- a fresh lane ----------

// Starts a session that picks up a lane's job with nobody at the keyboard. It asks for permission the
// way the lane did. One per job, unless the person asks for another
async function startFresh($, name, { isPerson = false, note = '' } = {}) {
  if (!name.trim()) throw new Error('Say which lane')
  const lane = (await post($, 'look', { lane: name })).lanes[0]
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

// Takes off the lanes whose session the person deleted or archived. One that handed off stays, since
// its handoff can still start a fresh lane
let isClearing = false
async function clearGone($) {
  if (isClearing || me?.role !== 'pergola') return
  isClearing = true
  try {
    for (const l of board?.lanes ?? []) {
      if (l.away && l.desktopId && !l.handoff && !l.isStarting && (await isGone($, l.desktopId))) await post($, 'drop', { lane: l.id })
    }
  } finally {
    isClearing = false
  }
}

async function openLane($, id) {
  const desktopId = board?.lanes.find(l => l.id === id)?.desktopId
  if (!desktopId) return notice($, "That session isn't in Claude Desktop", 'critical')
  try {
    await bringUp($, desktopId)
  } catch (err) {
    if (!(await isGone($, desktopId))) throw err
    await notice($, 'That session was deleted or archived', 'critical')
    await clearGone($)
  }
}

export async function pergolaPress($, a) {
  const lane = String(a.lane || '')
  switch (a.type) {
    case 'lane': return post($, 'press', { lane, act: a.act })
    case 'laneAdd': return post($, 'add', { lane })
    case 'laneDrop': return post($, 'drop', { lane })
    case 'laneName': return post($, 'rename', { lane, name: String(a.name ?? '') })
    case 'laneTend': return notice($, `Sent to ${await tendFromPage($, a)}`, 'success')
    case 'laneFresh': return notice($, `A fresh lane is picking up ${await startFresh($, lane, { isPerson: true })}`, 'success')
    case 'laneOpen': return openLane($, lane)
    default: return undefined
  }
}
