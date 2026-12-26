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
  if (waitsThere(lane) || asksYou(lane)) return true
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
  if (line.phase === 'work' && !line.forking) return lane.line.busy ? 'Working' : line.work ? 'Your turn' : 'Nothing started'
  // A line that's stopped says why. Its stage alone reads the same as one that's running
  var s = lane.line.summary
  return s.tone === 'warning' && s.note ? s.note : s.stage
}
