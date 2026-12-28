// The pergola's own bar: a row for each lane, with the names in one column, over the way into its page.
// Pure words here, and register.mjs draws them.

import { asksYou, doingIn, isWorking, needsYou, statusOf, waitsThere } from '../ui/assets/lane-status.js'

const BUTTON_NAME_MAX = 24
// A tagline. The page has the rest
const NOTE_MAX = 48

const cut = (text, max) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`)
// The same, ending on a whole word
const tag = text => (text.length <= NOTE_MAX ? text : `${text.slice(0, NOTE_MAX).replace(/\s+\S*$/, '').replace(/[,;:.]$/, '')}…`)

function toneOf(lane) {
  if (needsYou(lane)) return lane.line?.summary.tone === 'critical' && !lane.handoff ? 'critical' : 'warning'
  if (lane.away) return 'neutral'
  if (lane.isStarting || isWorking(lane)) return 'info'
  return lane.line?.summary.tone === 'success' ? 'success' : 'neutral'
}

// A few words beside where a lane stands: its question, the step it's stopped at, or what it's doing.
// The page has more
function noteOf(lane) {
  if (asksYou(lane)) return tag(lane.said.note)
  if (lane.away || waitsThere(lane)) return ''
  if (needsYou(lane)) {
    const stage = lane.line?.summary.tone === 'warning' ? lane.line.summary.stage : ''
    return stage === statusOf(lane) ? '' : tag(stage)
  }
  return isWorking(lane) ? tag(doingIn(lane).find(d => d.state === 'run')?.act ?? '') : ''
}

// What the bar keeps of the board: enough to draw it, and nothing a change elsewhere would redraw it for
export const barLanes = lanes => lanes.map(l => ({
  id: l.id, title: l.title, status: statusOf(l), tone: toneOf(l), note: noteOf(l),
  askedAt: asksYou(l) ? l.said.at ?? 0 : null, isWaiting: waitsThere(l) && !!l.desktopId,
}))

// The one press worth a button: the question that's waited longest, else a session stopped on the person
export function barPress(lanes) {
  const asked = lanes.filter(l => l.askedAt !== null).sort((a, b) => a.askedAt - b.askedAt)[0]
  if (asked) return { kind: 'answer', lane: asked.id, label: `Answer ${cut(asked.title, BUTTON_NAME_MAX)}` }
  const stopped = lanes.find(l => l.isWaiting)
  return stopped ? { kind: 'open', lane: stopped.id, label: `Go to ${cut(stopped.title, BUTTON_NAME_MAX)}` } : null
}
