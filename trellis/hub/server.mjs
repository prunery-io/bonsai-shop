// The pergola's hub: one small server per computer that carries lines and presses between sessions.
//
// It listens on 127.0.0.1 only, and every request carries the token from hub.json, which only this
// person can read. No page talks to it. A session's own app server draws the pages.
//
// No session owns this process. It exits by itself once none has been on it for a while, and start.mjs
// brings it back on the same port.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { NOTE_MAX } from '../hooks/words.mjs'
import * as rules from './board.mjs'
import { BOARD_FILE, HUB_FILE, readJson, versionHere, writeJson } from './home.mjs'

const { Refused } = rules
const POLL_MS = 25_000
// A session not heard from in this long has closed, or its computer slept
const LOST_MS = 90_000
// One whose request broke off without an answer was killed, unless it asks again by now
const BROKE_MS = 15_000
const EMPTY_MS = Number(process.env.TRELLIS_PERGOLA_EMPTY_MS) || 10 * 60_000
const SWEEP_MS = Math.min(Number(process.env.TRELLIS_PERGOLA_SWEEP_MS) || 15_000, EMPTY_MS)
const BODY_MAX = 4 * 1024 * 1024

const version = await versionHere()
const before = await readJson(HUB_FILE)
const newToken = () => randomBytes(24).toString('hex')
let token = /^[0-9a-f]{48}$/.test(before?.token) ? before.token : newToken()
const saved = await readJson(BOARD_FILE)
const board = rules.boardFrom(saved)

let port = 0
let rev = Date.now()
let emptySince = Date.now()
let saving = null
let dirty = false
// Goes up once this hub has said where it is, and from then on the file naming another means it's been replaced
let isUp = false
let sweptAt = Date.now()

// Session id to { ...about, status, waitingFor, seenAt, poll, commands }
const live = new Map()

// Another hub took over while this one was stuck. Two writing one board would undo each other
async function stepAside() {
  if (!isUp) return
  const now = await readJson(HUB_FILE)
  if (now?.pid && now.pid !== process.pid) process.exit(0)
}

function save() {
  dirty = true
  saving ??= (async () => {
    while (dirty) {
      dirty = false
      await new Promise(resolve => setTimeout(resolve, 150))
      await stepAside()
      await writeJson(BOARD_FILE, board).catch(() => undefined)
    }
    saving = null
  })()
}

function changed() {
  rev++
  save()
  if (board.pergola) deliver(board.pergola.id)
}

// What's waiting for a session. One that says what it got keeps it on the board until then
function waiting(id, acks) {
  const next = rules.nextFor(board, id)
  if (!next) return null
  if (acks) {
    next.sent = true
    return next
  }
  rules.gotIt(board, id, next.n)
  save()
  return next
}

// Hands a listening session its next command. The pergola also hears when the board has moved on
function deliver(id) {
  const s = live.get(id)
  if (!s?.poll) return
  const next = s.commands.shift() ?? waiting(id, s.poll.acks) ?? (board.pergola?.id === id && s.poll.after !== rev ? { type: 'board', rev, board: rules.viewOf(board, live) } : null)
  if (next) s.poll.answer(next)
}

function command(id, message) {
  const s = live.get(id)
  if (!s) return false
  s.commands.push(message)
  deliver(id)
  return true
}

// Words outlast a restart and wait for a session that's away. True when it's here to hear them now
function speak(id, message) {
  rules.sendLater(board, id, message)
  save()
  deliver(id)
  return live.has(id)
}

const statusIn = body => (['working', 'waiting', 'idle'].includes(body.status) ? { status: body.status, waitingFor: String(body.waitingFor || '').slice(0, 60) } : {})

// Puts a session that was started for a lane in its place, if this is one
function takeOver(info) {
  const was = rules.takeOver(board, info, Date.now())
  if (was) command(was.id, { type: 'off', home: was.home })
  return was
}

const VERBS = {
  join(body, id) {
    const info = rules.about(body)
    const was = takeOver(info)
    // It carries the lane's name on, not one made from its own first prompt
    if (was) info.title = was.title
    live.set(id, { poll: null, commands: [], status: 'idle', waitingFor: '', ...live.get(id), ...info, ...statusIn(body), seenAt: Date.now() })
    rules.refresh(board, info)
    changed()
    const lane = rules.laneOf(board, id)
    return {
      role: board.pergola?.id === id ? 'pergola' : lane ? 'lane' : 'open', takeover: was ? { title: was.title, win: was.win ?? '' } : null,
      // A session that was closed and resumed gets back what its card said
      card: lane?.line ? { doing: lane.line.doing?.main ?? null, updates: lane.line.updates ?? [] } : null,
    }
  },
  // A session with no person at it asks before it joins, so scripts never show up here
  expected: (_, id) => ({ isExpected: rules.isExpected(board, id, Date.now()) }),
  leave(_, id) {
    live.get(id)?.poll?.answer({ type: 'bye' })
    live.delete(id)
    changed()
    return {}
  },
  news(body, id) {
    const s = live.get(id)
    Object.assign(s, statusIn(body))
    if (body.title) {
      s.title = rules.about({ id, title: body.title }).title
      rules.refresh(board, s)
    }
    const lane = rules.laneOf(board, id)
    if (lane && body.line) {
      if (body.line.line?.phase === 'done' && lane.line?.line?.phase !== 'done') rules.finished(lane)
      lane.line = body.line
    }
    if (body.mode) s.mode = rules.about({ id, mode: body.mode }).mode
    if (lane && body.mode) lane.mode = s.mode
    if (lane && body.workRoot) lane.workRoot = rules.about({ id, root: body.workRoot }).root
    if (lane && Array.isArray(body.read)) rules.readTends(lane, body.read, Date.now())
    if (lane && Array.isArray(body.answered)) rules.answeredTends(lane, body.answered.filter(a => a && typeof a === 'object'), Date.now())
    if (lane && 'handoff' in body) handedOff(lane, body.handoff)
    if (body.home) rules.sat(board, id, body.home)
    changed()
    return {}
  },
  raise(_, id) {
    const was = rules.raise(board, live.get(id))
    if (was) speak(was.id, { type: 'released', home: was.home })
    changed()
    return {}
  },
  retire(_, id) {
    if (board.pergola?.id !== id) throw new Refused("This session isn't the pergola", 409)
    const { pergola, lanes } = rules.retire(board)
    for (const l of lanes) command(l.id, { type: 'off', home: l.home })
    changed()
    return { home: pergola.home }
  },
  add(body, id) {
    mustBePergola(id)
    const s = live.get(String(body.lane))
    if (!s) throw new Refused('That session has closed', 404)
    rules.addLane(board, s)
    command(s.id, { type: 'on' })
    changed()
    return {}
  },
  // A session that just turned Trellis on goes under the pergola while it has room
  ask(_, id) {
    if (!board.pergola || board.pergola.id === id || rules.laneOf(board, id)) return { lane: false }
    if (board.lanes.length >= rules.LANES_MAX) return { lane: false, full: true }
    rules.addLane(board, live.get(id))
    command(id, { type: 'on' })
    changed()
    return { lane: true }
  },
  drop(body, id) {
    mustBePergola(id)
    const lane = rules.dropLane(board, String(body.lane))
    command(lane.id, { type: 'off', home: lane.home })
    changed()
    return {}
  },
  rename(body, id) {
    mustBePergola(id)
    rules.rename(board, String(body.lane), body.name, live.get(String(body.lane))?.title)
    changed()
    return {}
  },
  // Every lane, or the one a name means
  look(body, id) {
    mustBePergola(id)
    const only = body.lane ? rules.laneNamed(board, body.lane).id : null
    return { lanes: rules.lookAt(board, live).filter(l => !only || l.id === only) }
  },
  tend(body, id) {
    mustBePergola(id)
    const lane = rules.laneNamed(board, body.lane)
    const title = lane.title || 'That session'
    if (!live.has(lane.id)) throw new Refused(`${title} has closed. Start it fresh to carry on`, 409)
    const { strikes, isLast } = rules.tend(lane, String(body.kind), !!body.later)
    speak(lane.id, { type: 'note', kind: String(body.kind), note: words(body.note), later: !!body.later, isLast, ...(body.isPerson === true ? { isPerson: true } : {}) })
    // The number it just went out under
    rules.sentTend(lane, { n: board.seq, kind: String(body.kind), note: words(body.note), isPerson: !!body.isPerson }, Date.now())
    changed()
    return { title, strikes, isLast, canStart: !lane.isFresh }
  },
  // A lane's word, to the pergola or to another lane. The pergola's page shows the last one
  tell(body, id) {
    const lane = rules.laneOf(board, id)
    if (!lane) throw new Refused("This session isn't under the pergola", 409)
    if (body.win) lane.win = words(body.win).slice(0, 200)
    if (body.track) lane.track = { state: ['on', 'updated', 'iffy'].includes(body.track.state) ? body.track.state : 'on', why: words(body.track.why).slice(0, 80), at: Date.now() }
    const note = words(body.note)
    const to = String(body.to || '').trim()
    const other = to && to.toLowerCase() !== 'pergola' ? rules.laneNamed(board, to) : null
    let title = 'the pergola'
    let isAway = false
    if (note) {
      const word = { type: 'word', from: lane.title || rules.UNNAMED, note, needs: !!body.needs }
      if (other) {
        title = other.title
        if (!live.has(other.id)) throw new Refused(`${title} has closed`, 409)
        speak(other.id, word)
      } else {
        lane.said = { note, needs: !!body.needs, at: Date.now() }
        isAway = !speak(board.pergola.id, { ...word, isAnswer: !!lane.isAsked, isDisputed: lane.leaving === 'strikes' })
        if (lane.isAsked) rules.answeredAsk(lane, note, Date.now())
        lane.isAsked = false
      }
    }
    changed()
    return { title, isAway }
  },
  // Marked before the session is started, by whoever starts it
  starting(body, id) {
    mustBePergola(id)
    const lane = rules.laneOf(board, String(body.lane))
    if (!lane) throw new Refused('That lane is off', 404)
    rules.starting(board, lane, id, Date.now())
    changed()
    return {}
  },
  notStarting(body, id) {
    rules.notStarting(board, String(body.lane), id)
    changed()
    return {}
  },
  expect(body, id) {
    rules.expect(board, String(body.lane), String(body.session), id, Date.now())
    // It may have connected before anyone said it was coming
    const here = [...live.values()].find(s => s.id.startsWith(String(body.session)))
    const was = here && takeOver(here)
    if (was) {
      here.title = was.title
      command(here.id, { type: 'on', takeover: { title: was.title, win: was.win ?? '' } })
    }
    changed()
    return {}
  },
  // The person answered a lane themselves, so what it was waiting on is settled
  heard(_, id) {
    const lane = rules.laneOf(board, id)
    if (lane?.said?.needs || lane?.handoff || lane?.leaving) {
      rules.taken(lane)
      changed()
    }
    return {}
  },
  press(body, id) {
    mustBePergola(id)
    const lane = rules.laneOf(board, String(body.lane))
    if (!lane) throw new Refused('That lane is off', 404)
    if (!rules.PRESSES.has(body.act?.type)) throw new Refused("The pergola can't press that")
    if (!command(lane.id, { type: 'act', act: body.act })) throw new Refused(`${lane.title || 'That session'} has closed`, 409)
    return {}
  },
}

const words = value => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX)

// A lane's handoff landed. One that struck out gets a fresh session by itself, once per job: when the
// second one can't do it either, the job needs the person
function handedOff(lane, path) {
  lane.handoff = String(path || '').replace(/\p{Cc}/gu, '').slice(0, 1000) || null
  if (!lane.handoff || !board.pergola) return
  if (lane.leaving === 'strikes' && !lane.isFresh) {
    // A handoff saved twice still means one fresh session
    if (lane.isFreshAsked || rules.isComing(board, lane.id, Date.now())) return
    lane.isFreshAsked = true
    return void speak(board.pergola.id, { type: 'fresh', lane: lane.id })
  }
  const parked = lane.leaving === 'strikes' ? ' It already had a fresh start, so it stops here for the person.' : ''
  speak(board.pergola.id, { type: 'word', from: lane.title || rules.UNNAMED, note: `Handed off, in ${lane.handoff}.${parked}`, needs: !!lane.leaving })
}

function mustBePergola(id) {
  if (board.pergola?.id !== id) throw new Refused('Another session is the pergola now', 409)
}

// ---------- http ----------

function same(value) {
  const a = Buffer.from(String(value || ''))
  const b = Buffer.from(token)
  return a.length === b.length && timingSafeEqual(a, b)
}

function send(res, value, status = 200) {
  if (res.headersSent || res.destroyed) return
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(value))
}

async function bodyOf(req) {
  let size = 0
  const parts = []
  for await (const part of req) {
    size += part.length
    if (size > BODY_MAX) throw new Refused('That is too big', 413)
    parts.push(part)
  }
  const value = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')
  if (!value || typeof value !== 'object') throw new Refused('That is not an object')
  return value
}

// Holds a session's request open until there's something for it. The newest request wins, so a
// reloaded plugin takes over from the copy it replaced
function listen(id, { after, got, acks }, res) {
  const s = live.get(id)
  if (!s) return send(res, { type: 'rejoin' })
  if (got && rules.gotIt(board, id, got)) save()
  s.poll?.answer({ type: 'replaced' })
  s.seenAt = Date.now()
  s.brokeAt = 0
  const poll = { after, acks: acks === true }
  const stop = () => {
    clearTimeout(poll.timer)
    if (s.poll === poll) s.poll = null
  }
  poll.answer = value => {
    stop()
    send(res, value)
  }
  poll.timer = setTimeout(() => poll.answer({ type: 'none' }), POLL_MS)
  res.on('close', () => {
    if (s.poll === poll && !res.writableEnded) s.brokeAt = Date.now()
    stop()
  })
  s.poll = poll
  deliver(id)
}

async function handle(req, res) {
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(String(req.headers.host || ''))) return send(res, { error: 'Misdirected' }, 421)
  if (!same(req.headers['x-trellis-pergola'])) return send(res, { error: 'Forbidden' }, 403)
  const verb = new URL(req.url || '/', 'http://hub').pathname.slice(1)
  if (verb === 'health') return send(res, { version })
  if (req.method !== 'POST') return send(res, { error: 'POST only' }, 405)
  if (verb === 'quit') {
    // Saved before it answers, so whoever asked can start the next one right away
    await settle()
    res.on('finish', () => process.exit(0))
    return send(res, {})
  }
  const body = await bodyOf(req)
  const id = String(body.id || '')
  if (!id) throw new Refused('A session needs an id')
  if (verb === 'poll') return listen(id, body, res)
  if (!Object.hasOwn(VERBS, verb)) return send(res, { error: 'Not found' }, 404)
  if (verb !== 'join' && verb !== 'expected' && !live.has(id)) throw new Refused("This session isn't connected yet", 409)
  return send(res, VERBS[verb](body, id))
}

const server = createServer((req, res) => {
  handle(req, res).catch(err => {
    const known = err instanceof Refused
    send(res, { error: known ? err.message : err instanceof SyntaxError ? 'That is not JSON' : `Something went wrong: ${err.message}` }, known ? err.status : err instanceof SyntaxError ? 400 : 500)
  })
})

async function settle() {
  await saving
  await writeJson(BOARD_FILE, board).catch(() => undefined)
}
async function quit() {
  await settle()
  process.exit(0)
}
process.on('SIGTERM', quit)

setInterval(async () => {
  await stepAside()
  const now = Date.now()
  // The computer slept, or its clock moved. Nobody was late, and everyone gets a full turn to check in
  if (Math.abs(now - sweptAt) > LOST_MS) for (const s of live.values()) Object.assign(s, { seenAt: now, brokeAt: 0 })
  sweptAt = now
  const lost = [...live.values()].filter(s => !s.poll && (now - s.seenAt > LOST_MS || (s.brokeAt && now - s.brokeAt > BROKE_MS)))
  for (const s of lost) live.delete(s.id)
  const missing = rules.noShows(board, now)
  if (board.pergola) for (const m of missing) speak(board.pergola.id, { type: 'missing', ...m })
  rules.forgetOld(board, now)
  if (lost.length || missing.length) changed()
  if (live.size) emptySince = now
  else if (now - emptySince > EMPTY_MS) void quit()
}, SWEEP_MS)

// The old port is taken by something else, so any free one will do. The token changes with it, since a
// session still calling the old port hands the last one to whatever is there
server.once('error', () => {
  token = newToken()
  server.listen(0, '127.0.0.1')
})
server.on('listening', () => {
  port = server.address().port
  void writeJson(HUB_FILE, { port, token, pid: process.pid, version }).then(() => (isUp = true))
})
server.listen(Number(before?.port) || 0, '127.0.0.1')
