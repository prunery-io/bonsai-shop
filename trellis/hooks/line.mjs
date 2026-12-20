// A session's line of steps: the work first, then the checks one at a time. Pure functions over a
// Line value; register.mjs owns sending and the turn events.
//
// The work can also be split into pieces that run at the same time as background agents. A check
// either rides with one piece (`piece` is its id) or waits for every piece to land (`piece` null,
// the main line). `current` and `upNext` only ever walk the main line.
export const STEPS_MAX = 16
export const PIECES_MAX = 4
const BLANK = /\{([a-z][a-z0-9 ]*)\}/gi
export const DONE_TOOL = 'mcp__trellis__done'
const DONE_HINT = `This is a Trellis check. Call ${DONE_TOOL} once it is finished, and not before.`
export const blankLine = () => ({
  steps: [],
  pieces: [],
  forking: false,
  merge: null,
  phase: 'work',
  waiting: null,
  error: null,
  go: false,
  ending: false,
  sent: null,
})
export const blanksOf = text => [...new Set([...String(text || '').matchAll(BLANK)].map(m => m[1]))]
const clean = (value, max) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
let seq = 0
const newId = () => `s${Date.now().toString(36)}${(seq++).toString(36)}`
export const commandOf = text => (text.startsWith('/') ? text.split(/\s/)[0] : null)

// The one option a kind of step puts on its row, beside the settings every step has. Each press
// moves it to the next of its values
const MOTION = 'motion'
export const REVIEW = 'review'
// The check that turns into the checks the work's lanes suggest, once the work is done
export const SUGGESTED = '/trellis suggested'
export const isSuggested = step => String(step.text || '').trim() === SUGGESTED
const FEATURES = [
  {
    id: REVIEW,
    match: text => text.trim() === SUGGESTED,
    values: ['run', 'review'],
    start: 'run',
    view: {
      run: { icon: 'play', label: 'Run them', title: 'The suggested checks run straight through. Press to pause and review them first' },
      review: { icon: 'hand', label: 'Review first', title: 'Pauses before the suggested checks so you can look them over. Press to run them straight through' },
    },
  },
  {
    id: MOTION,
    match: text => /^\/trellis:montage(\s|$)/.test(text),
    values: ['gif', 'video', 'none'],
    start: 'gif',
    view: {
      gif: { icon: 'gif', label: 'GIF', title: 'A GIF of the screenshots. Press for video' },
      video: { icon: 'video', label: 'Video', title: 'A video of the walkthrough, and a GIF of it. Press for pictures only' },
      none: { icon: 'image', label: 'Pictures only', title: 'Just the screenshots. Press for a GIF' },
    },
  },
]
export const featureOf = step => FEATURES.find(f => f.match(String(step.text || ''))) || null
export const nextValue = (f, value) => f.values[(f.values.indexOf(value) + 1) % f.values.length]
// The piece an agent runs, by the agent's id
export const pieceOfAgent = (line, agentId) => (agentId ? line.pieces.find(p => p.agentId === agentId) || null : null)
export const isMontage = step => featureOf(step)?.id === MOTION
// How a montage check's montage moves: what it was set to, else where the toggle starts
export const motionOf = step => optionOf(step)
// A step's own option as it stands: what it was set to, else where the toggle starts
export const optionOf = step => {
  const f = featureOf(step)
  return f && f.values.includes(step.opts?.[f.id]) ? step.opts[f.id] : f?.start ?? null
}

// What a step's own option shows on its row: its value, icon, name and what a press does next
export function featureView(step) {
  const f = featureOf(step)
  if (!f) return null
  const value = optionOf(step)
  return { id: f.id, value, ...f.view[value], on: value !== 'none' && value !== 'run' }
}

export const makeStep = raw => {
  const text = String(raw.text ?? '')
    .trim()
    .slice(0, 4000)
  if (!text) return null
  const command = commandOf(text)
  // A check never runs Trellis's own command, which would turn the line on itself; the Passes check
  // is the one placeholder that names it and is never sent
  if (command === '/trellis' && text !== SUGGESTED) return null
  const fills = {}
  for (const blank of blanksOf(text)) fills[blank] = clean(raw.fills?.[blank], 2000)
  return {
    id: newId(),
    label: clean(raw.label, 48) || (text === SUGGESTED ? 'Passes' : clean(command || text, 48)),
    text,
    command,
    fills,
    hold: Boolean(raw.hold),
    piece: raw.piece || null,
    opts: optsFor(text, raw.opts),
    // The Passes check that made this one, when one did
    from: raw.from || null,
    state: 'next',
    turnId: null,
    ended: false,
    sentAt: 0,
  }
}
function optsFor(text, given) {
  const f = featureOf({ text })
  return f ? { [f.id]: f.values.includes(given?.[f.id]) ? given[f.id] : f.start } : {}
}
export const makePiece = raw => {
  const text = String(raw.text ?? '')
    .trim()
    .slice(0, 4000)
  if (!text) return null
  return {
    id: `p${Date.now().toString(36)}${(seq++).toString(36)}`,
    label: clean(raw.label, 48) || clean(text, 48),
    text,
    lanes: Array.isArray(raw.lanes) ? raw.lanes.filter(x => typeof x === 'string') : [],
    hold: Boolean(raw.hold),
    go: false,
    state: 'next',
    agentId: null,
    item: null,
    finished: false,
    report: '',
    error: '',
  }
}
export const stepFromMove = move => makeStep({ label: move.label, text: move.text, hold: move.pause })
export const filled = step => Object.values(step.fills).every(Boolean)
export const resolved = step => step.text.replace(BLANK, (whole, blank) => step.fills[blank] || whole)
// Commands go out bare, the way you'd type them; prompts carry the done hint
export const outgoing = step => (step.command ? resolved(step) : `${resolved(step)}\n\n${DONE_HINT}`)
export const FINISHED = new Set(['done', 'skipped'])
export const mainSteps = line => line.steps.filter(s => !s.piece)
export const pieceSteps = (line, id) => line.steps.filter(s => s.piece === id)
export const current = line => mainSteps(line).find(s => s.state === 'run') || null
export const upNext = line => mainSteps(line).find(s => s.state === 'next') || null
export const piecesIn = line => line.pieces.every(p => FINISHED.has(p.state))
export const reset = line => ({
  ...line,
  // The checks a Passes check made go, so the next round suggests from what it touches
  steps: line.steps.filter(s => !s.from).map(s => ({ ...s, state: 'next', ended: false, turnId: null })),
  pieces: line.pieces.map(p => ({ ...p, state: 'next', agentId: null, item: null, finished: false, report: '', error: '', go: false })),
  forking: false,
  merge: null,
  phase: 'work',
  waiting: null,
  error: null,
  ending: false,
  go: false,
  sent: null,
})
export const startChecks = line => ({
  ...line,
  forking: false,
  phase: mainSteps(line).some(s => !FINISHED.has(s.state)) ? 'checks' : 'done',
  ending: false,
  waiting: null,
  error: null,
  go: true,
})
export const pause = (line, waiting, error = null) => ({
  ...line,
  waiting,
  error,
})
export const patchStep = (line, id, change) => ({
  ...line,
  steps: line.steps.map(s => (s.id === id ? { ...s, ...change } : s)),
})
export const patchPiece = (line, id, change) => ({
  ...line,
  pieces: line.pieces.map(p => (p.id === id ? { ...p, ...change } : p)),
})

// The checks a Passes check stands for, in its place: it's marked done and they follow it. In
// review, the line waits before the first of them
export function expandSuggested(line, id, made, review) {
  const at = line.steps.findIndex(s => s.id === id)
  if (at < 0) return line
  const steps = line.steps.slice()
  steps[at] = { ...steps[at], state: 'done', ended: false, turnId: null }
  const room = Math.max(0, STEPS_MAX - steps.length)
  const added = made.slice(0, room).map(m => ({ ...m, from: id, hold: m.hold || false }))
  if (review && added.length) added[0] = { ...added[0], hold: true }
  steps.splice(at + 1, 0, ...added)
  return { ...line, steps }
}

// A waiting check dropped somewhere else: into a piece that can still take checks, or onto the
// main line with null, and before another waiting check of that group, or at the group's end with
// no `before`. Only a check that hasn't run moves, so nothing running or finished changes place
export function dropStep(line, id, piece = null, before = null) {
  const step = line.steps.find(s => s.id === id)
  if (!step || step.state !== 'next' || id === before) return line
  const to = piece || null
  if (to) {
    const p = line.pieces.find(x => x.id === to)
    if (!p || FINISHED.has(p.state)) return line
  }
  const moved = { ...step, piece: to }
  const rest = line.steps.filter(s => s.id !== id)
  const target = before ? rest.findIndex(s => s.id === before) : -1
  let at
  if (target >= 0 && rest[target].state === 'next' && (rest[target].piece || null) === to) at = target
  else if (to) {
    const last = rest.map(s => s.piece).lastIndexOf(to)
    at = last < 0 ? rest.length : last + 1
  } else at = rest.length
  return { ...line, steps: [...rest.slice(0, at), moved, ...rest.slice(at)] }
}
