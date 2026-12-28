// Where a lane stands, in words. Pure, and shared by the pergola's page and its bar.

var WAITS = { 'permission prompt': 'Needs your approval', 'input needed': 'Needs your answer', 'goal proposal': 'Needs your go-ahead' }

export function asksYou(lane) {
  return !!(lane.said && lane.said.needs) && !lane.isStarting && !lane.handoff && !lane.away
}

// Its session has a question on screen that only that session can answer
export function waitsThere(lane) {
  return lane.status === 'waiting' && !lane.isStarting && !lane.handoff && !lane.away
}

// Whether a lane is stopped on the person
export function needsYou(lane) {
  if (lane.isStarting) return false
  if (lane.handoff) return true
  if (lane.away) return false
  if (waitsThere(lane) || asksYou(lane) || (lane.line && hasOpenFinding(lane.line.line))) return true
  var tone = lane.line && lane.line.summary.tone
  return tone === 'critical' || tone === 'warning'
}

export function needing(pergola) {
  return pergola.lanes.filter(needsYou)
}

export function statusOf(lane) {
  if (lane.isStarting) return 'Starting fresh'
  if (lane.handoff) return 'Handed off'
  if (lane.away) return 'Closed'
  if (lane.isLeaving) return 'Writing its handoff'
  if (lane.status === 'waiting') return WAITS[lane.waitingFor] || 'Needs you'
  if (asksYou(lane)) return 'Has a question'
  if (!lane.line) return 'Connecting'
  var line = lane.line.line
  if (piecesRun(line)) return line.pieces.some(function (p) { return p.state === 'failed' }) ? 'A piece failed' : line.pieces.some(function (p) { return p.state === 'held' }) ? 'Waiting on you' : 'Working'
  if (line.phase === 'work' && !line.forking) return lane.line.busy ? 'Working' : line.isUnfinished ? 'Not finished' : line.work ? 'Your turn' : 'Nothing started'
  // A line that's stopped says why. Its stage alone reads the same as one that's running
  if (hasOpenFinding(line)) return 'Done, with a problem found'
  if (line.steps.some(function (x) { return x.isFixing })) return 'Fixing what it found'
  if (line.waiting === 'found') return 'Needs your call'
  var s = lane.line.summary
  return s.tone === 'warning' && s.note ? s.note : s.stage
}

// The line ran to its end, and what a check found was never fixed or let through
function hasOpenFinding(line) {
  return line.phase === 'done' && line.steps.some(function (x) { return x.finding })
}

// Its pieces are out, and nothing but one of them has stopped it
function piecesRun(line) {
  return line.phase === 'work' && !!line.forking && line.waiting !== 'limit'
}

// Claude is on it right now, in the session itself or in a piece's agent
export function isWorking(lane) {
  if (lane.away || lane.handoff || lane.isStarting || !lane.line) return false
  return !!lane.line.busy || lane.status === 'working' || (piecesRun(lane.line.line) && lane.line.line.pieces.some(function (p) { return p.state === 'run' }))
}

// Where a note got to, in words, and when it got there
export function tendState(t) {
  if (t.answer) return { state: 'answered', words: t.answer, at: t.answeredAt }
  return t.readAt ? { state: 'read', words: 'Read, no answer yet', at: t.readAt } : { state: 'sent', words: 'Sent, not read yet', at: t.at }
}

// What a lane is doing, or was last: a row for each piece while they're out, else one for the session
// itself. `act` is where Claude last said it stands, or what it's running until it says, and `at` when that
// was. It stays when the work stops, is handed off or gets a fresh start, so a quiet lane still says where
// it got to
export function doingIn(lane) {
  if (!lane.line) return []
  var line = lane.line.line
  var heard = lane.line.doing || {}
  if (line.phase === 'work' && line.forking) {
    return line.pieces.map(function (p) {
      var h = heard[p.id] || {}
      var isRunning = p.state === 'run' && !lane.away && !lane.handoff && !lane.isStarting
      return { label: p.label, state: isRunning ? 'run' : p.state === 'run' ? 'next' : p.state, status: p.state === 'run' ? '' : p.status, act: h.act || (isRunning ? 'Starting' : ''), at: h.at || 0 }
    })
  }
  var h = heard.main || {}
  var busy = isWorking(lane)
  // Only the newest thing it said says where it stands. While it works, one with no short line leaves what it's running
  var newest = (lane.line.updates || []).filter(function (u) { return Array.isArray(u.points) && !u.piece })[0]
  var words = newest ? newest.status || (busy ? '' : newest.points[0]) : ''
  // One from before this turn says nothing about it, and a turn cut short is past what was said
  var isSaid = !!words && !/^Stopped/.test(h.act || '') && (!busy || newest.at >= (h.since || 0))
  var ran = h.act || (busy ? 'Starting' : h.last) || ''
  // The person's own note, until the lane says something newer than what came of it
  var tend = (lane.tends || []).filter(function (t) { return t.isPerson })[0]
  var got = tend && tendState(tend)
  if (got && got.at >= (newest ? newest.at : 0)) {
    return [{ label: lane.title, state: busy ? 'run' : 'next', status: '', isSaid: true, mood: '', tend: got.state, act: got.state === 'answered' ? got.words : 'Your note: ' + got.words.toLowerCase(), at: got.at }]
  }
  if (!isSaid && !ran) return []
  var step = line.steps.filter(function (x) { return x.id === line.current })[0]
  return [{ label: step ? step.label : (line.work && line.work.label) || lane.title, state: busy ? 'run' : 'next', status: '', isSaid: isSaid, mood: isSaid ? newest.mood : '', act: isSaid ? words : ran, at: (isSaid ? newest.at : h.at) || 0 }]
}
