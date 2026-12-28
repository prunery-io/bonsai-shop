// Which session is the pergola and which ones are its lanes. Pure: the server saves it and carries
// it around.

import { NOTE_MAX, STRIKES } from '../hooks/words.mjs'

export const LANES_MAX = 4
export const UNNAMED = 'New session'
const PLACES = new Set(['desktop', 'terminal', 'background'])

// The presses the pergola can make on a lane. They're the ones a person has on that lane's own Work
// page, minus starting work, which belongs in the lane's own conversation
export const PRESSES = new Set([
  'act', 'pause', 'skip', 'add', 'insert', 'retext', 'remove', 'move', 'drop', 'hold', 'pick', 'feature', 'fill',
  'addMove', 'lineUp', 'pieceRemove', 'pieceHold', 'pieceGo',
])

export class Refused extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

export const blankBoard = () => ({ v: 1, pergola: null, lanes: [] })

// A board read back from disk, with anything missing or misshapen put back to empty
export function boardFrom(saved) {
  if (saved?.v !== 1) return blankBoard()
  const lanes = Array.isArray(saved.lanes) ? saved.lanes.filter(l => l && typeof l.id === 'string') : []
  const outbox = saved.outbox && typeof saved.outbox === 'object' ? saved.outbox : {}
  return {
    ...blankBoard(), ...saved, lanes: lanes.map(l => ({ ...l, title: l.title || '' })),
    pergola: typeof saved.pergola?.id === 'string' ? saved.pergola : null,
    coming: Array.isArray(saved.coming) ? saved.coming : [],
    outbox: Object.fromEntries(Object.entries(outbox).filter(([, waiting]) => Array.isArray(waiting))),
  }
}

// Words on their way to a session, kept here until it says it has them. A restart, a session that's away
// and one that reloads as they arrive never lose any
const OUTBOX_MAX = 20
const OUTBOX_KEEP_MS = 7 * 86_400_000
const isChatter = m => m.type === 'word' && !m.needs && !m.isAnswer
export function sendLater(board, id, message, now = Date.now()) {
  board.outbox ??= {}
  board.seq = (board.seq ?? 0) + 1
  const waiting = [...(board.outbox[id] ?? []), { ...message, n: board.seq, at: now }]
  // Too many, and the oldest plain update goes. A question, an answer or a job never does
  while (waiting.length > OUTBOX_MAX) {
    const at = waiting.findIndex(isChatter)
    if (at < 0) break
    waiting.splice(at, 1)
  }
  board.outbox[id] = waiting
}
export const nextFor = (board, id) => board.outbox?.[id]?.[0] ?? null
export function gotIt(board, id, n) {
  const waiting = board.outbox?.[id]
  if (waiting?.[0]?.n !== n) return false
  waiting.shift()
  if (!waiting.length) delete board.outbox[id]
  return true
}
// Words for a session that never came back
export function forgetOld(board, now) {
  for (const [id, waiting] of Object.entries(board.outbox ?? {})) if (now - (waiting.at(-1)?.at ?? 0) > OUTBOX_KEEP_MS) delete board.outbox[id]
}
const forget = (board, id) => void delete board.outbox?.[id]

const clip = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

export const about = info => ({
  id: String(info.id), title: clip(info.title, 120), folder: clip(info.folder, 120), desktopId: info.desktopId ? String(info.desktopId) : null,
  root: String(info.root ?? ''), mode: clip(info.mode, 40), ways: clip(info.ways, 900),
  where: PLACES.has(info.where) ? info.where : '',
})

// What a session said about itself this time, over what it said before. A session from an older
// version says nothing about its folder's path or its mode
const over = (was, info) => about({ ...info, title: info.title || was.title, desktopId: info.desktopId || was.desktopId, root: info.root || was.root, mode: info.mode || was.mode, ways: info.ways ?? was.ways, where: info.where || was.where })

export const laneOf = (board, id) => board.lanes.find(l => l.id === id) ?? null

// A session came back or changed its name. A place it already had is kept
export function refresh(board, info) {
  const lane = laneOf(board, info.id)
  // A name the person gave it stays, whatever its session is called
  if (lane) Object.assign(lane, over(lane, info), lane.name ? { title: lane.name } : {})
  if (board.pergola?.id === info.id) Object.assign(board.pergola, over(board.pergola, info))
}

// The person's own name for a lane, or with none its session's own again
export function rename(board, id, name, own = '') {
  const lane = laneOf(board, id)
  if (!lane) throw new Refused('That lane is gone', 404)
  lane.name = clip(name, 120)
  lane.title = lane.name || own || lane.title
}

// Makes this session the pergola and hands back the one it took over from. Its lanes stay as they are.
// A lane that becomes the pergola gives up its place
export function raise(board, info) {
  if (board.pergola?.id === info.id) return null
  const was = board.pergola
  board.lanes = board.lanes.filter(l => l.id !== info.id)
  // Anything still waiting for it was for the place it had before, such as being told it was let go
  forget(board, info.id)
  board.pergola = { ...about(info), home: null }
  // What the lanes said while nobody led them goes to whoever does now, but for a start already under way
  if (was) for (const { sent, ...m } of board.outbox?.[was.id] ?? []) if (!(sent && m.type === 'fresh')) sendLater(board, info.id, m)
  if (was) forget(board, was.id)
  return was
}

export function retire(board) {
  const { pergola, lanes } = board
  board.pergola = null
  board.lanes = []
  board.outbox = {}
  board.coming = []
  return { pergola, lanes }
}

export function addLane(board, info) {
  if (!board.pergola) throw new Refused("There's no pergola yet", 409)
  if (info.id === board.pergola.id) throw new Refused("That's the pergola", 409)
  if (laneOf(board, info.id)) return laneOf(board, info.id)
  if (board.lanes.length >= LANES_MAX) throw new Refused(`${LANES_MAX} lanes is the most. Take one off first`, 409)
  const lane = { ...about(info), home: null, line: null }
  board.lanes.push(lane)
  return lane
}

// ---------- tending ----------

export const TENDS = new Set(['answer', 'encourage', 'ask', 'bonk', 'strike', 'clear', 'quest', 'handoff'])
// How long a session that was started for a lane has to show up
const COMING_MS = 3 * 60_000

// The lane a name means: its id, its title, or the one title that starts with it
export function laneNamed(board, name) {
  const said = clip(name, 120).toLowerCase()
  const titled = test => board.lanes.filter(l => test((l.title || UNNAMED).toLowerCase()))
  const found = laneOf(board, String(name)) ? [laneOf(board, String(name))] : [titled(t => t === said), titled(t => said && t.startsWith(said))].find(f => f.length) ?? []
  if (found.length === 1) return found[0]
  const names = board.lanes.map(l => `"${l.title || UNNAMED}"`).join(', ')
  throw new Refused(found.length ? `More than one lane is called that. Use its id: ${found.map(l => l.id).join(', ')}` : names ? `No lane is called that. The lanes are ${names}` : 'There are no lanes yet', 404)
}

// Counts a strike and marks a lane that was asked to leave. The last strike asks for the handoff itself
export function tend(lane, kind, later = false) {
  if (!TENDS.has(kind)) throw new Refused(`There's no ${clip(kind, 40)}`)
  if (kind === 'clear') {
    if (!lane.strikes) throw new Refused(`${lane.title || UNNAMED} has no strikes`, 409)
    lane.strikes--
    lane.leaving = null
    lane.handoff = null
    return { strikes: lane.strikes, isLast: false }
  }
  // It disputed its last strike and the pergola looked and stands by it
  if (lane.leaving === 'strikes' && kind === 'handoff') return { strikes: lane.strikes, isLast: false }
  if (lane.leaving === 'strikes') throw new Refused(`${lane.title || UNNAMED} is already handing off`, 409)
  if (kind === 'strike') lane.strikes = (lane.strikes ?? 0) + 1
  // Work it's sent back to is no longer handed off. A note that waits doesn't send it back
  if (kind !== 'handoff' && !later) {
    lane.leaving = null
    lane.handoff = null
  }
  // Whatever it was waiting to hear, this is it
  if (lane.said) lane.said.needs = false
  // What it says back to these is an answer, and the pergola hears it right away
  lane.isAsked = kind === 'ask' || kind === 'strike'
  const isLast = kind === 'strike' && lane.strikes >= STRIKES
  if (isLast) lane.leaving = 'strikes'
  else if (kind === 'handoff') lane.leaving = 'asked'
  return { strikes: lane.strikes ?? 0, isLast }
}

// What a lane was sent, newest first, so the person can see each note land: sent, then in front of its Claude, then
// what it said back. `n` is the number the note went out under, which the lane hands back
const TENDS_MAX = 20
export function sentTend(lane, { n, kind, note, isPerson }, now) {
  lane.tends = [{ n, kind, note, isPerson, at: now, readAt: 0, answer: '', answeredAt: 0 }, ...(lane.tends ?? [])].slice(0, TENDS_MAX)
}
export function readTends(lane, numbers, now) {
  for (const t of lane.tends ?? []) if (numbers.includes(t.n) && !t.readAt) t.readAt = now
}
export function answeredTends(lane, answers, now) {
  for (const { n, text } of answers) {
    const t = (lane.tends ?? []).find(x => x.n === n && !x.answer)
    const answer = clip(text, ANSWER_MAX)
    if (t && answer) Object.assign(t, { readAt: t.readAt || now, answer, answeredAt: now })
  }
}
const ANSWER_MAX = 300
// Its Claude answers a question or a strike with a word to the pergola
export function answeredAsk(lane, text, now) {
  const t = (lane.tends ?? []).find(x => (x.kind === 'ask' || x.kind === 'strike') && !x.answer)
  if (t) answeredTends(lane, [{ n: t.n, text }], now)
}

// The job a lane was on is done, and its strikes go with it
export function finished(lane) {
  Object.assign(lane, { strikes: 0, leaving: null, isFresh: false, isFreshAsked: false })
}

// The person took a lane up themselves. One that had handed off starts over with them
export function taken(lane) {
  if (lane.said) lane.said.needs = false
  if (lane.handoff) Object.assign(lane, { handoff: null, strikes: 0, leaving: null, isFreshAsked: false })
  else if (lane.leaving === 'asked') lane.leaving = null
}

// A session is being started for a lane. `by` started it, and can still say which one it is when another
// session has become the pergola since
export function starting(board, lane, by, now) {
  if (isComing(board, lane.id, now)) throw new Refused(`${lane.title || UNNAMED} is already getting a fresh start`, 409)
  board.coming = [...(board.coming ?? []), { lane: lane.id, by, session: '', until: now + COMING_MS }]
}
export function notStarting(board, laneId, by) {
  board.coming = (board.coming ?? []).filter(c => !(c.lane === laneId && c.by === by && !c.session))
  const lane = laneOf(board, laneId)
  if (lane) lane.isFreshAsked = false
}

// Which session it is, by the start of its id, which is all its launcher prints
export function expect(board, laneId, session, by, now) {
  if (!/^[0-9a-f]{8}/.test(session)) throw new Refused('That is not a session')
  const due = (board.coming ?? []).find(c => c.lane === laneId && c.by === by)
  if (!due) throw new Refused('Nothing is starting for that lane', 404)
  Object.assign(due, { session, until: now + COMING_MS })
}

// The lanes whose fresh session never showed up, with its short id when it got that far
export function noShows(board, now) {
  const late = (board.coming ?? []).filter(c => c.until <= now)
  if (!late.length) return []
  board.coming = board.coming.filter(c => c.until > now)
  return late.map(c => ({ lane: laneOf(board, c.lane), session: c.session })).filter(c => c.lane).map(c => {
    c.lane.isFreshAsked = false
    return { title: c.lane.title || UNNAMED, session: c.session }
  })
}

export const isComing = (board, laneId, now) => (board.coming ?? []).some(c => c.lane === laneId && c.until > now)
const comingFor = (board, id, now) => (board.coming ?? []).find(c => c.session && id.startsWith(c.session) && c.until > now) ?? null

// Whether a session nobody has open belongs here anyway
export const isExpected = (board, id, now) => board.pergola?.id === id || !!laneOf(board, id) || !!comingFor(board, id, now)

// Puts a session that was started for a lane in its place, and hands back the one that was there
export function takeOver(board, info, now) {
  const due = comingFor(board, info.id, now)
  if (!due) return null
  board.coming = board.coming.filter(c => c !== due)
  const was = laneOf(board, due.lane)
  if (!was) return null
  const lane = { ...about({ ...info, title: was.title, root: info.root || was.workRoot || was.root }), name: was.name ?? '', home: null, line: null, win: was.win ?? '', track: was.track ?? null, isFresh: true, attach: due.session }
  board.lanes = board.lanes.map(l => (l === was ? lane : l))
  forget(board, was.id)
  return was
}

export function dropLane(board, id) {
  const lane = laneOf(board, id)
  if (!lane) throw new Refused('That lane is already off', 404)
  board.lanes = board.lanes.filter(l => l !== lane)
  forget(board, id)
  return lane
}

// Where a session sat in the sidebar before, so it can go back there
export function sat(board, id, home) {
  const at = board.pergola?.id === id ? board.pergola : laneOf(board, id)
  if (at && !at.home) at.home = home
}

// What the pergola's page draws. `live` has the sessions here now, by id. Strikes stay off it: they're
// for the pergola itself, which asks with `look`
export function viewOf(board, live) {
  const taken = new Set([board.pergola?.id, ...board.lanes.map(l => l.id)])
  return {
    max: LANES_MAX,
    noteMax: NOTE_MAX,
    lanes: board.lanes.map(l => ({
      id: l.id, title: l.title || UNNAMED, folder: l.folder, where: l.where ?? '', away: !live.has(l.id), desktopId: l.desktopId,
      status: live.get(l.id)?.status ?? 'idle', waitingFor: live.get(l.id)?.waitingFor ?? '', line: l.line,
      win: l.win ?? '', track: l.track ?? null, said: l.said ?? null, tends: l.tends ?? [], isLeaving: !!l.leaving && !l.handoff, handoff: l.handoff ?? null, attach: l.attach ?? null,
      isStarting: isComing(board, l.id, Date.now()),
    })),
    open: [...live.values()].filter(s => !taken.has(s.id)).map(s => ({ id: s.id, title: s.title || UNNAMED, folder: s.folder, where: s.where ?? '' })),
  }
}

// Where every lane stands, for the pergola's own read
export function lookAt(board, live) {
  return board.lanes.map(l => ({
    id: l.id, title: l.title || UNNAMED, folder: l.folder, root: l.workRoot || l.root || '', mode: l.mode ?? '', away: !live.has(l.id),
    status: live.get(l.id)?.status ?? 'idle', waitingFor: live.get(l.id)?.waitingFor ?? '',
    stage: l.line?.summary?.stage ?? '', note: l.line?.summary?.note ?? '',
    win: l.win ?? '', ways: l.ways ?? '', said: l.said?.note ?? '', strikes: l.strikes ?? 0, handoff: l.handoff ?? null, isFresh: !!l.isFresh, isStarting: isComing(board, l.id, Date.now()),
  }))
}
