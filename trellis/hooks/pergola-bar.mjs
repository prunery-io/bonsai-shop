// The pergola's own bar: a row for each lane, with the names in one column, over the way into its page.
// Pure words here, and register.mjs draws them.

import { asksYou, needsYou, statusOf, waitsThere } from '../ui/assets/lane-status.js'

const BUTTON_NAME_MAX = 24

const cut = (text, max) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`)

function toneOf(lane) {
  if (needsYou(lane)) return lane.line?.summary.tone === 'critical' && !lane.handoff ? 'critical' : 'warning'
  if (lane.away) return 'neutral'
  if (lane.isStarting || lane.status === 'working') return 'info'
  return lane.line?.summary.tone === 'success' ? 'success' : 'neutral'
}

// What the bar keeps of the board: enough to draw it, and nothing a change elsewhere would redraw it for
export const barLanes = lanes => lanes.map(l => ({
  id: l.id, title: l.title, status: statusOf(l), tone: toneOf(l), note: asksYou(l) ? l.said.note : '',
  askedAt: asksYou(l) ? l.said.at ?? 0 : null, isWaiting: waitsThere(l) && !!l.desktopId,
}))

// The one press worth a button: the question that's waited longest, else a session stopped on the person
export function barPress(lanes) {
  const asked = lanes.filter(l => l.askedAt !== null).sort((a, b) => a.askedAt - b.askedAt)[0]
  if (asked) return { kind: 'answer', lane: asked.id, label: `Answer ${cut(asked.title, BUTTON_NAME_MAX)}` }
  const stopped = lanes.find(l => l.isWaiting)
  return stopped ? { kind: 'open', lane: stopped.id, label: `Go to ${cut(stopped.title, BUTTON_NAME_MAX)}` } : null
}
