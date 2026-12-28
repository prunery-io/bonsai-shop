// A session's line of steps: the work first, then the checks one at a time. Pure functions over a
// Line value; checks.mjs owns sending and register.mjs the turn events.
//
// A step is a move or a check. A check ends with a verdict and may fix what it finds; a move just
// does its thing (a fix, a commit, a push). The checks between a move and the move before it are that move's checks, and
// a check that found something stops the line in front of that move. A move marked `before` runs
// ahead of the work, such as a new branch. The work itself is not a step: `work` holds what it is,
// and the page draws it as the row the `before` moves sit above.
//
// The work can also be split into pieces that run at the same time as background agents. A check
// either rides with one piece (`piece` is its id) or waits for every piece to land (`piece` null,
// the main line). `current` and `upNext` only ever walk the main line.
export const STEPS_MAX = 16
export const PIECES_MAX = 4
// The most characters a prompt may hold. A longer one is handed back, since a cut one could say something else
export const TEXT_MAX = 4000
export const isTooLong = text => String(text ?? '').trim().length > TEXT_MAX
export const TOO_LONG = `That's too long: a prompt holds ${TEXT_MAX.toLocaleString('en-US')} characters at most`
const BLANK = /\{([a-z][a-z0-9 ]*)\}/gi
export const DONE_TOOL = 'mcp__trellis__done'
const MOVE_HINT = `This is a Trellis step. Call ${DONE_TOOL} once it is finished, and not before. Put what happened in note, in ten words or fewer, like "Made ../shop-cart". If there was nothing to do because it was already done, call it with verdict "skipped" and why, like "Existing worktree used, ../shop-cart". If it did not go through, call it with verdict "found" and the reason in note, which keeps anything after it from running.`
const CHECK_HINT = `This is a Trellis check. Call ${DONE_TOOL} once it is finished, and not before. Fix what it finds as you go. Verdict "pass" when it came back clean or you fixed it all, with what you fixed in note. Verdict "found" only for what you can't settle without the person, with the question for them in note, in one line.`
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
  work: null,
  pendingWork: null,
  wasAsked: false,
  // Claude says the work is done and the person hasn't said so yet, so nothing after it runs
  isUnconfirmed: false,
  // When Claude started on the problems the checks left open, or 0, and whether it was asked what's left of them
  fixingAt: 0,
  isFixAsked: false,
  // What says what to build, in words: a ticket's key, a file, or `the plan`
  goal: '',
  // What the code looked like when the checks began, or after the last move that closed a round of them
  base: null,
  // The last look at it: { mark, head }
  seen: null,
  typed: [],
  theirs: null,
  // The plan limit the line stopped short of, and the reset time of one the person went past
  limit: null,
  passedLimit: null,
})
export const KINDS = new Set(['move', 'check'])
export const kindOf = step => (step?.kind === 'move' ? 'move' : 'check')
export const blanksOf = text => [...new Set([...String(text || '').matchAll(BLANK)].map(m => m[1]))]
const clean = (value, max) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
let seq = 0
const newId = () => `s${Date.now().toString(36)}${(seq++).toString(36)}`
export const commandOf = text => (text.startsWith('/') ? text.split(/\s/)[0] : null)
// Trellis's own commands that can fall through. STEP_FLAG tells their skills they run as a step and
// must call done; any other command can't be told, so its clean end counts as its done.
// They're moves however they're added, because a check that fails doesn't stop the step after it
const STEP_FLAG = '--step'
const COMMIT = '/trellis:commit'
export const isCommit = step => step?.command === COMMIT
export const isPush = step => kindOf(step) === 'move' && /^push\b/i.test(step.text)
const REPORTING = new Set([COMMIT, '/trellis:open-pr'])

// The one option a kind of step puts on its row, beside the settings every step has. Each press
// moves it to the next of its values
const MOTION = 'motion'
export const REVIEW = 'review'
export const AUTO = 'auto'
// The check that turns into the checks the work's lanes suggest, once the work is done
export const SUGGESTED = '/trellis suggested'
export const isSuggested = step => String(step.text || '').trim() === SUGGESTED
// The check that waits for the repo's pipeline. It's never sent either
export const PIPELINE = '/trellis pipeline'
export const isPipeline = step => String(step.text || '').trim() === PIPELINE
const OWN_LABELS = { [SUGGESTED]: 'Pick reviews', [PIPELINE]: 'Pipeline' }
const FEATURES = [
  {
    id: REVIEW,
    match: text => text.trim() === SUGGESTED,
    values: [REVIEW, AUTO],
    start: REVIEW,
    view: {
      review: { icon: 'hand', label: 'You pick', title: 'Shows you what it suggests and waits for you to pick. Press to run them without asking' },
      auto: { icon: 'play', label: 'Run without asking', title: 'The suggested reviews start by themselves. Press to pick them yourself' },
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
function featureView(step) {
  const f = featureOf(step)
  if (!f) return null
  const value = optionOf(step)
  return { id: f.id, value, ...f.view[value], on: value !== 'none' && value !== REVIEW }
}

export const makeStep = raw => {
  const text = String(raw.text ?? '')
    .trim()
    .slice(0, TEXT_MAX)
  if (!text) return null
  const command = commandOf(text)
  // A check never runs Trellis's own command, which would turn the line on itself. Pick reviews and
  // Pipeline checks name it as placeholders and are never sent
  if (command === '/trellis' && !Object.hasOwn(OWN_LABELS, text)) return null
  const fills = {}
  for (const blank of blanksOf(text)) fills[blank] = clean(raw.fills?.[blank], 2000)
  return {
    id: newId(),
    label: clean(raw.label, 48) || OWN_LABELS[text] || clean(command || text, 48),
    text,
    command,
    fills,
    // A commit or a pull request waits for the person however it's added, unless they took that off
    hold: raw.hold === undefined ? REPORTING.has(command) : Boolean(raw.hold),
    piece: raw.piece || null,
    opts: optsFor(text, raw.opts),
    // The Pick reviews that made this one, when one did
    from: raw.from || null,
    kind: REPORTING.has(command) ? 'move' : KINDS.has(raw.kind) ? raw.kind : 'check',
    // A move that changes the code, so the passes before it are due again after it
    edits: Boolean(raw.edits),
    // Runs ahead of the work, such as a new branch
    before: Boolean(raw.before),
    // A Fix made by Fix and recheck, standing for the check it repairs: it doesn't start a group
    repairs: raw.repairs || null,
    recheck: Boolean(raw.recheck),
    // Lined up again by Trellis, since the code changed after it ran
    again: Boolean(raw.again),
    // What the code looked like when it finished
    mark: null,
    // Words the person wrote, as opposed to a toolkit's or Trellis's own: only these can be changed
    own: Boolean(raw.own),
    // What came of it, once it ends: { found, note, anyway }. A move or a skipped step only has a note
    verdict: null,
    fixed: false,
    state: 'next',
    turnId: null,
    ended: false,
    // Who marked it done, 'claude' or 'you', once it's ended
    endedBy: null,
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
    .slice(0, TEXT_MAX)
  if (!text) return null
  return {
    id: `p${Date.now().toString(36)}${(seq++).toString(36)}`,
    label: clean(raw.label, 48) || clean(text, 48),
    text,
    lanes: Array.isArray(raw.lanes) ? raw.lanes.filter(x => typeof x === 'string') : [],
    hold: Boolean(raw.hold),
    // Lined up by the person and not run yet, which a split never replaces
    own: Boolean(raw.own),
    go: false,
    state: 'next',
    agentId: null,
    item: null,
    finished: false,
    report: '',
    error: '',
    // The plan limit it stopped short of
    limit: null,
  }
}
export const stepFromMove = move =>
  makeStep({ label: move.label, text: move.text, hold: move.pause, kind: move.kind, edits: move.kind === 'move' && move.group !== 'Git', before: move.at === 'before' })
export const filled = step => Object.values(step.fills).every(Boolean)
export const resolved = step => step.text.replace(BLANK, (whole, blank) => step.fills[blank] || whole)
export const callsDone = step => !step.command || REPORTING.has(step.command)
// Other commands go out bare, the way you'd type them; prompts carry the done hint
export const outgoing = step => {
  if (step.command) return callsDone(step) ? `${resolved(step)} ${STEP_FLAG}` : resolved(step)
  return `${resolved(step)}\n\n${kindOf(step) === 'check' ? CHECK_HINT : MOVE_HINT}`
}
export const FINISHED = new Set(['done', 'skipped'])
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
// What a done call's note is kept as: one line, short enough for a row
export const noteOf = said => String(said.note || '').replace(/\s+/g, ' ').trim().slice(0, 300)
export const mainSteps = line => line.steps.filter(s => !s.piece)
export const pieceSteps = (line, id) => line.steps.filter(s => s.piece === id)
export const current = line => mainSteps(line).find(s => s.state === 'run') || null
export const upNext = line => mainSteps(line).find(s => s.state === 'next') || null
// A note on a step with no verdict of its own: what a move did, or why a step never ran
export const noted = note => (note ? { found: false, note, anyway: false } : null)
// What Claude said of a move it finished. One it had no need to run is skipped, with why
export const movedOn = (said, note) => (said.verdict === 'skipped' ? { ...noted(note || 'Nothing to do'), isDone: true } : noted(note))
export const endOf = verdict => (verdict?.isDone ? 'skipped' : 'done')
// A move before the work that's behind it: it ran, or what it makes was already there
export const isSettled = s => s.state === 'done' || (s.state === 'skipped' && !!s.verdict?.isDone)
// The moves lined up before the work that haven't run
export const movesAhead = line => mainSteps(line).filter(s => s.before && s.state === 'next')
// Pieces that go out once the moves before the work have run
export const piecesWait = line => !line.forking && line.pieces.some(p => !FINISHED.has(p.state))
// One piece is just the work: it runs in the conversation, where the person sees all of it, instead of in an
// agent they can't. Its own steps come first after it
export const oneJob = line => (line.pieces.length === 1 && !line.forking && line.pieces[0].state === 'next' ? line.pieces[0] : null)
export function asWork(line, piece) {
  const own = line.steps.filter(s => s.piece === piece.id).map(s => ({ ...s, piece: null, before: false }))
  const main = mainSteps(line)
  return { ...line, pieces: [], work: { text: piece.text }, pendingWork: piece.text, steps: [...main.filter(s => s.before), ...own, ...main.filter(s => !s.before)] }
}
const PASSED_BY = 'The work started without it'
// Says where the work went, on the moves it left behind
export const passedByIn = (line, folder) => ({
  ...line,
  steps: line.steps.map(s => (s.before && s.state === 'skipped' && s.verdict?.note === PASSED_BY ? { ...s, verdict: noted(`${PASSED_BY}, in ${folder}`) } : s)),
})
// The work is under way or done, so a move still waiting to run before it never will, and says so
export const passMovesAhead = line => ({
  ...line,
  steps: line.steps.map(s => (s.before && s.state === 'next' && !s.piece ? { ...s, state: 'skipped', verdict: noted(PASSED_BY) } : s)),
})
export const piecesIn = line => line.pieces.every(p => FINISHED.has(p.state))
export const reset = line => ({
  ...line,
  // The checks Pick reviews made go, so the next round suggests from what it touches, and so do a
  // fix, its rechecks and a check lined up again. A move made before the work stays done: the branch is already there
  steps: line.steps
    .filter(s => !s.from && !s.repairs && !s.recheck && !s.again && (!s.piece || line.pieces.some(p => p.id === s.piece && p.state === 'next')))
    .map(s => (s.before && isSettled(s) ? s : { ...s, state: 'next', ended: false, turnId: null, verdict: null, fixed: false })),
  pieces: line.pieces.filter(p => p.state === 'next'),
  forking: false,
  merge: null,
  typed: [],
  theirs: null,
  phase: 'work',
  waiting: null,
  error: null,
  ending: false,
  go: false,
  sent: null,
  pendingWork: null,
  wasAsked: false,
  isUnconfirmed: false,
  fixingAt: 0,
  isFixAsked: false,
  goal: '',
  base: null,
  seen: null,
  limit: null,
  passedLimit: null,
})
// Work or pieces still to go out wait for the moves before them. `go` lets one held step through, so only the
// person's press on a stopped line sets it
export const startChecks = (line, go = false) => ({
  ...(line.pendingWork || piecesWait(line) ? line : passMovesAhead(line)),
  forking: false,
  phase: piecesWait(line) || mainSteps(line).some(s => !FINISHED.has(s.state) && (!s.before || line.pendingWork)) ? 'checks' : 'done',
  ending: false,
  waiting: null,
  error: null,
  go,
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

// ---------- whose turn it is ----------

// What the person typed while the checks run, kept until a turn starts with it
const TYPED_MAX = 10
export const typedByPerson = (line, text) => {
  const said = String(text || '').trim()
  return said && line.phase === 'checks' ? { ...line, typed: [...line.typed, said].slice(-TYPED_MAX) } : line
}

// A turn starting: the person's when it opens with something they typed, alone or on lines of its own
// among others sent together. Any other is the running step's, when that step has none yet, and the person's is
// over once it starts
export function turnStarted(line, turnId, text) {
  const opened = `\n${String(text || '').trim()}\n`
  const theirs = line.typed.filter(t => opened.includes(`\n${t}\n`))
  if (theirs.length) return { ...line, typed: line.typed.filter(t => !theirs.includes(t)), theirs: turnId }
  const step = current(line)
  return { ...(step && step.turnId === null ? patchStep(line, step.id, { turnId }) : line), theirs: null }
}

// Whether a turn that ended was the step's own
export const isTurnOf = (line, step, turnId) => turnId !== line.theirs && (step.turnId === turnId || step.turnId === null)

// A stop for a problem only stands while one is open. A stop for a blank only stands while the next step has one to fill. Once that step is gone, moved or
// reworded, the line is paused where it is, for Continue to carry on
export const unstick = line => {
  const next = upNext(line)
  if (line.waiting === 'found' && !findingsOf(line, next?.id).length) return pause(line, 'you')
  return line.waiting === 'fill' && (!next || filled(next)) ? pause(line, 'you') : line
}

// A step taken off the line. With nothing left to run the line is done, and taking off the step that
// failed leaves the rest paused, where Retry would have nothing to retry
export function removeStep(line, id) {
  const step = line.steps.find(s => s.id === id)
  if (!step || step.state === 'run') return line
  const out = { ...line, steps: line.steps.filter(s => s !== step) }
  if (line.phase !== 'checks' || step.piece) return out
  if (!line.pendingWork && !piecesWait(line) && mainSteps(out).every(s => FINISHED.has(s.state))) return { ...pause(out, null), phase: 'done', sent: null }
  return line.waiting === 'failed' && step.state === 'failed' ? pause(out, 'you') : unstick(out)
}

// The checks Pick reviews stands for, in its place: it's marked done and they follow it
export function expandSuggested(line, id, made, left = []) {
  const at = line.steps.findIndex(s => s.id === id)
  if (at < 0) return line
  const steps = line.steps.slice()
  steps[at] = { ...steps[at], state: 'done', ended: false, turnId: null, left }
  const room = Math.max(0, STEPS_MAX - steps.length)
  const added = made.slice(0, room).map(m => ({ ...m, from: id, hold: m.hold || false }))
  steps.splice(at + 1, 0, ...added)
  return { ...line, steps }
}

// While the person picks: whether a suggested review runs. One left out can be put back
const LEFT_OUT = 'You left it out'
const isPick = (line, step) => line.waiting === 'pick' && !!step?.from && !!step.isReview && (step.state === 'next' || (step.state === 'skipped' && step.verdict?.note === LEFT_OUT))
export function togglePick(line, id) {
  const step = line.steps.find(s => s.id === id)
  if (!isPick(line, step)) return line
  return patchStep(line, id, step.state === 'next' ? { state: 'skipped', verdict: noted(LEFT_OUT) } : { state: 'next', verdict: null })
}

// What the person picked goes out. The reviews go in as one round, in one turn that ends with one report, so nobody
// is sent in while the one before is still at it. The ones left out come off the line, and Pick reviews says so
export function joinPicks(line) {
  const isLeft = s => !!s.from && s.state === 'skipped' && s.verdict?.note === LEFT_OUT
  const left = line.steps.filter(isLeft)
  let steps = line.steps.filter(s => !isLeft(s)).map(s => {
    const mine = left.filter(l => l.from === s.id)
    return mine.length ? { ...s, left: [...(s.left ?? []), ...mine.map(l => ({ label: l.label, why: 'you left it out' }))] } : s
  })
  for (const { id } of steps.filter(isSuggested)) {
    const round = steps.filter(s => s.from === id && s.state === 'next' && s.isReview && s.command && filled(s))
    const goal = round.find(s => s.goal)?.goal
    // Acceptance goes with what it's judged against, which a command by itself can't carry
    if (round.length < 2 && !goal) continue
    const names = round.map((s, i) => (i ? cleanName(s.label).toLowerCase() : cleanName(s.label)))
    const one = makeStep({ label: names.join(', '), text: `${round.length > 1 ? 'Run these reviews on the work as one round, in this order, each' : 'Run this review on the work'} with the Skill tool: ${round.map(resolved).join(', ')}. ${goal ? `Acceptance is judged against ${goal}, line by line: was what it asks for built? The win is a separate question and the person's to call. ` : ''}Fix what they find as you go. Wait for anything you leave running in the background, since it isn't over until that's back. Then give one short report${round.length > 1 ? ' for all of them' : ''}.`, from: id, kind: 'check' })
    steps = steps.flatMap(s => (s === round[0] ? [{ ...one, isReview: true, round: round.map(r => ({ label: r.label, why: r.why || '' })) }] : round.includes(s) ? [] : [s]))
  }
  return { ...line, steps }
}
const cleanName = label => label.replace(/ pass$/i, '')

// What says what to build, when something does: a ticket, a plan, a handoff, requirements, or a list in the prompt.
// That's the goal, which acceptance is judged against. The win is what's better for somebody once it's there, and it's
// the person's to call. With no goal written down, so is whether the work is right
const DOC = '(?:hand-?offs?|plans?|specs?|prds?|brds?|requirements?|briefs?|proposals?|acceptance[ _-]criteria|tickets?|user stor(?:y|ies))'
const GOAL_KEY = /\b(?!(?:UTF|SHA|ISO|HTTP|RFC|MD|WCAG|GPT)-)[A-Z][A-Z0-9]{1,9}-\d+\b/
const GOAL_FILE = new RegExp(`(?<![a-z])${DOC}(?![a-z])[\\w.-]*\\.(?:md|mdx|txt|pdf|docx?|html)$`, 'i')
// Read a word at a time, since a pasted blob is one word thousands of letters long
const WORD_MAX = 200
const SAID_MAX = 20_000
const GOAL_LINK = /\/(?:issues|browse|work_items|tickets?)\/[\w-]+|(?:^|\s)#\d+\b/m
const GOAL_NAMED = new RegExp(`\\b(?:the|this|that|our|my|your|these|those|attached|approved|per|from|following)\\s+(?:[\\w-]+\\s+){0,2}?(${DOC})\\b`, 'i')
// Asking for one isn't having one
const GOAL_ASKED = new RegExp(`\\b(?:what(?:'s|s| is| are)?|write|make|draft|need|create|give me)\\s+(?:me\\s+)?(?:the|your|a|an|our)\\s+(?:[\\w-]+\\s+){0,2}?${DOC}\\b`, 'gi')
const LIST_MIN = 3
export function goalIn(text) {
  const said = String(text ?? '').slice(0, SAID_MAX)
  const key = GOAL_KEY.exec(said)?.[0] ?? goalFile(said)
  if (key) return key
  if (GOAL_LINK.test(said)) return 'the ticket'
  const named = GOAL_NAMED.exec(said.replace(GOAL_ASKED, ' '))
  if (named) return `the ${named[1].toLowerCase()}`
  return (said.match(/^[ \t]*(?:[-*]|\d+[.)])[ \t]+\S/gm) ?? []).length >= LIST_MIN ? 'the list in the prompt' : ''
}
// A file the work was read from, such as a handoff it picks up
export const goalFile = text => String(text ?? '').slice(0, SAID_MAX).split(/[^\w.-]+/).map(w => w.replace(/\.$/, '')).find(w => w.length <= WORD_MAX && GOAL_FILE.test(w)) ?? ''
export const goalOf = line => line.goal || goalIn(line.pendingWork || line.work?.text)
// What the person says outranks a file Claude only opened, and the newest thing said stands
export function withGoal(line, goal, isSaid = true) {
  return goal && line.phase === 'work' && (isSaid || !goalOf(line)) ? { ...line, goal } : line
}

// The person said something instead of picking, so the work isn't over. What was suggested is worked out again
// once it is
export const reopened = line => (line.waiting === 'pick' && line.isUnconfirmed ? { ...reset(line), goal: line.goal } : line)

// A waiting check dropped somewhere else: into a piece that can still take checks, or onto the
// main line with null, and before another waiting check of that group, or at the group's end with
// no `before`. Only a check that hasn't run moves, so nothing running or finished changes place. When
// the check it was dropped on has started since, it goes next after that one
export function dropStep(line, id, piece = null, before = null) {
  const step = line.steps.find(s => s.id === id)
  if (!step || step.state !== 'next' || id === before) return line
  const to = piece || null
  if (to) {
    const p = line.pieces.find(x => x.id === to)
    if (!p || p.finished || FINISHED.has(p.state)) return line
  }
  // A move made before the work stays before it, and nothing else crosses into that group
  const ahead = !to && !!step.before
  const moved = { ...step, piece: to, before: ahead }
  const rest = line.steps.filter(s => s.id !== id)
  const target = before ? rest.findIndex(s => s.id === before) : -1
  const inGroup = s => (s.piece || null) === to && !!s.before === ahead
  let at = target >= 0 && inGroup(rest[target]) ? rest.findIndex((s, i) => i >= target && s.state === 'next' && inGroup(s)) : -1
  if (at < 0) {
    const last = rest.map(inGroup).lastIndexOf(true)
    at = last < 0 ? (ahead ? 0 : rest.length) : last + 1
  }
  return { ...line, steps: [...rest.slice(0, at), moved, ...rest.slice(at)] }
}

// ---------- moves and their checks ----------

// A move that starts a group of its own. A Fix made by Fix and recheck stands inside the group it
// repairs, or the checks above it would become its own and it would wait on the finding it fixes
export const isBoundary = step => kindOf(step) === 'move' && !step.repairs

// The rows a step shares a group with, in order: its piece's, or the main line's before or after
// the work
const groupOf = (line, step) => line.steps.filter(s => (s.piece || null) === (step.piece || null) && !!s.before === !!step.before)

// A move's checks: every row between it and the move before it in its group, the repair Fixes too
export function checksOf(line, id) {
  const step = line.steps.find(s => s.id === id)
  if (!step || !isBoundary(step)) return []
  const group = groupOf(line, step)
  const at = group.indexOf(step)
  const out = []
  for (let i = at - 1; i >= 0 && !isBoundary(group[i]); i--) out.unshift(group[i])
  return out
}

// The move a check stands in front of, or null after the last move of its group
export function moveOf(line, id) {
  const step = line.steps.find(s => s.id === id)
  if (!step || isBoundary(step)) return null
  const group = groupOf(line, step)
  for (let i = group.indexOf(step) + 1; i < group.length; i++) if (isBoundary(group[i])) return group[i]
  return null
}

// The work has started: a move put ahead of it now would never run. Moves lined up before the work
// still running count as not started
export const workStarted = line => !line.pendingWork && !(line.phase === 'checks' && piecesWait(line)) && (line.phase !== 'work' || !!line.work || line.forking)

// What a check found and nobody has fixed or waved through
const isFinding = step => kindOf(step) === 'check' && !!step.verdict?.found && !step.verdict.anyway && !step.fixed
// among the rows since the last move that starts a group, up to the step given, or to the end of the line with none
export function findingsOf(line, id = null) {
  const step = id ? line.steps.find(s => s.id === id) : null
  if (id && !step) return []
  const group = step ? groupOf(line, step) : mainSteps(line).filter(s => !s.before)
  const above = step ? group.slice(0, group.indexOf(step)) : group
  return above.slice(above.findLastIndex(isBoundary) + 1).filter(isFinding)
}

// What a check wrote when it ended, for the timeline
const REPORT_MAX = 3000
export const reportOf = text => String(text ?? '').replace(/\*\*|`/g, '').replace(/^#+[ \t]*/gm, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, REPORT_MAX)

// What has to run again before the next move once the code changes. It runs lint, the tests and the build itself, so
// nothing else has to come back with it
export const CLOSER = 'housekeeping'

// The code changed after housekeeping ran, so it lines up again in front of the next move. `now` is how the code
// looks and `step` a fresh housekeeping. It also comes in when a check edited the code and none is there. Changes the
// checks made bring it back once, or its own edits would chase it. `isOutside` is a turn that wasn't a step
export function lineUpAgain(line, step, now, isOutside = false) {
  if (!now?.mark || line.phase !== 'checks' || line.pendingWork) return line
  const { mark, head } = now
  const out = { ...line, seen: { mark, head } }
  if (isOutside) {
    // The same as at the last look, so whatever that turn was about, it wasn't the code
    if (line.seen?.mark === mark) return out
    // It was committed by hand, and what the checks passed is what went in
    if (line.seen && line.seen.head !== head && now.isClean) return { ...out, base: mark, steps: out.steps.map(s => (s.mark ? { ...s, mark } : s)) }
  }
  if (!step) return out
  const main = mainSteps(out).filter(s => !s.before)
  const from = main.map(s => isBoundary(s) && FINISHED.has(s.state)).lastIndexOf(true) + 1
  const to = main.findIndex((s, i) => i >= from && isBoundary(s))
  const group = main.slice(from, to < 0 ? undefined : to)
  if (!group.some(s => kindOf(s) === 'check' && s.state === 'done')) return out
  const same = group.filter(s => s.text === step.text)
  if (same.some(s => s.state === 'next' || s.state === 'run')) return out
  // One that was brought back and didn't get to finish is the person's to bring back again
  if (same.at(-1)?.again && same.at(-1).state !== 'done') return out
  const last = same.filter(s => s.state === 'done').at(-1)
  if (!last && same.length) return out
  if ((last?.mark ?? out.base ?? mark) === mark || (last?.again && !isOutside)) return out
  const again = { ...step, label: last ? `${step.label.replace(/ pass$/i, '')} again` : step.label, again: true }
  // It takes the place of the last one brought back, so a line never grows by more than one
  return insertStep({ ...out, steps: out.steps.filter(s => !(s === last && s.again)) }, again, to < 0 ? null : main[to].id)
}

// A waiting step's words changed. Its name follows when it was only ever the old words, its blanks
// keep what still applies, and anything that would turn the line on itself is refused (null)
export function retext(step, text) {
  if (!step || step.state !== 'next' || !step.own) return null
  const made = makeStep({ text, fills: step.fills, kind: step.kind, edits: step.edits, before: step.before, opts: step.opts })
  if (!made) return null
  const derived = step.label === clean(step.command || step.text, 48)
  return { ...step, text: made.text, command: made.command, fills: made.fills, opts: made.opts, label: derived ? made.label : step.label, own: true }
}

// A new step put before a waiting one, in that one's group, or at the end of the group named.
// A move that usually runs ahead of the work goes where it was added once the work has started, since
// nothing can run ahead of it by then
export function insertStep(line, step, before = null, where = {}) {
  // A check Trellis brings back always has room: a full line would commit without it
  if (!step || line.steps.length >= STEPS_MAX + (step.again ? 1 : 0)) return line
  const target = before ? line.steps.find(s => s.id === before) : null
  if (target && target.state !== 'next') return line
  const placed = target ? { ...step, piece: target.piece || null, before: !!target.before } : { ...step, piece: where.piece || null, before: where.before ?? (!!step.before && !workStarted(line)) }
  const steps = line.steps.slice()
  if (target) steps.splice(steps.indexOf(target), 0, placed)
  else {
    const last = steps.map(s => (s.piece || null) === (placed.piece || null) && !!s.before === !!placed.before).lastIndexOf(true)
    // A move before the work with none there yet goes ahead of everything on the main line
    const at = last >= 0 ? last + 1 : placed.before ? 0 : steps.length
    steps.splice(at, 0, placed)
  }
  return { ...line, steps }
}

// Fix and recheck: one Fix after the last finding, its blank filled with what was found, then each
// finding's check again. The findings are marked fixed, so the move they held waits on the rechecks
export function fixAndRecheck(line, moveId) {
  const found = findingsOf(line, moveId)
  if (!found.length || line.steps.length + found.length + 1 > STEPS_MAX) return line
  const note = found.map(f => f.verdict.note || `what ${f.label} found`).join('; ')
  const fix = makeStep({ label: 'Fix', text: 'Fix this: {problem}. Find the cause before changing anything.', fills: { problem: note }, kind: 'move', edits: true, repairs: found[0].id })
  const again = found.map(f => makeStep({ label: f.label, text: f.text, fills: f.fills, kind: 'check', recheck: true, opts: f.opts }))
  const last = line.steps.indexOf(found[found.length - 1])
  const piece = found[0].piece || null
  const added = [fix, ...again].map(s => ({ ...s, piece, before: !!found[0].before }))
  const steps = line.steps.map(s => (found.includes(s) ? { ...s, fixed: true } : s))
  steps.splice(last + 1, 0, ...added)
  return { ...line, steps }
}

// The problems still open while the line is stopped. The person can have Claude fix them in their own words
export const openProblems = line => (line.phase === 'checks' && line.waiting && !current(line) ? findingsOf(line, upNext(line)?.id) : [])
export const startFixing = (line, at) => (!line.fixingAt && openProblems(line).length ? { ...line, fixingAt: at, isFixAsked: false } : line)
export const stopFixing = line => (line.fixingAt ? { ...line, fixingAt: 0, isFixAsked: false } : line)
// Claude fixed them all. The line still waits for the person, who hasn't said to go on
export function allFixed(line) {
  const open = new Set(openProblems(line).map(s => s.id))
  return pause({ ...stopFixing(line), steps: line.steps.map(s => (open.has(s.id) ? { ...s, fixed: true } : s)) }, 'you')
}

// Move on anyway: the findings stay on their checks, marked as let through, and the line goes on
export function runAnyway(line, moveId) {
  const found = new Set(findingsOf(line, moveId).map(s => s.id))
  return { ...line, steps: line.steps.map(s => (found.has(s.id) ? { ...s, verdict: { ...s.verdict, anyway: true } } : s)) }
}

// A step that didn't go through has since, some other way, so nothing waits on it
export const wentThrough = (line, step, note) => ({ ...pause(patchStep(line, step.id, { state: 'done', ended: false, turnId: null, verdict: noted(note) }), null), go: false })

// The Fix couldn't be made and the person goes on without it: what it was for is let through, and the checks that were
// going to look at it again come off
export function leaveUnfixed(line) {
  const fix = line.steps.find(s => s.state === 'failed' && s.repairs)
  if (!fix) return line
  const at = line.steps.indexOf(fix)
  const rechecks = new Set()
  for (const s of line.steps.slice(at + 1)) {
    if (!s.recheck || s.state !== 'next') break
    rechecks.add(s)
  }
  const isOf = (s, i) => i < at && s.fixed && s.verdict?.found && [...rechecks].some(r => r.text === s.text)
  return {
    ...line,
    steps: line.steps.map((s, i) => (s === fix ? { ...s, state: 'skipped' } : isOf(s, i) ? { ...s, fixed: false, verdict: { ...s.verdict, anyway: true } } : s)).filter(s => !rechecks.has(s)),
  }
}

// What a row shows beside its name: where it stands, and for a check what it found. `stem` ties a
// check into the move after it: pass, fail or wait, and null when it stands in front of no move.
// `finding` is a check whose problem is still open, with a move after it or not
export function rowView(line, step) {
  const kind = kindOf(step)
  if (kind === 'move' && isBoundary(step)) {
    const mine = checksOf(line, step.id)
    const waiting = mine.filter(s => !FINISHED.has(s.state)).length
    const group = groupOf(line, step)
    const prev = group[group.indexOf(step) - 1]
    let status = ''
    if (step.state === 'next') {
      if (mine.some(isFinding)) status = 'Blocked'
      else if (waiting) status = `After ${waiting} check${waiting === 1 ? '' : 's'}`
      else if (prev && isBoundary(prev) && prev.state !== 'done') status = `After ${prev.label}`
    }
    return { kind, status, blocked: status === 'Blocked', finding: false, isFixing: false, stem: null }
  }
  const move = moveOf(line, step.id)
  let status = ''
  const isFixing = isFinding(step) && !!line.fixingAt
  if (step.fixed) status = 'Fixed'
  else if (isFixing) status = 'Being fixed'
  else if (step.verdict?.found) status = step.verdict.anyway ? 'Moved on' : 'Needs you'
  else if (step.verdict && step.state === 'done' && kind === 'check') status = isMontage(step) ? 'Built' : 'Passed'
  const stem = !move ? null : isFinding(step) ? 'fail' : step.verdict && !step.verdict.found && step.state === 'done' ? 'pass' : 'wait'
  return { kind, status, blocked: false, finding: isFinding(step), isFixing, stem }
}

const SUGGESTED_SUB = "Picks the reviews this work needs once it's done, and skips any you've added"
const PIPELINE_SUB = 'Waits for the checks this push started'

// A prompt split at its blanks: plain text, and each blank with what fills it
export function partsOf(step) {
  const out = []
  let at = 0
  for (const m of String(step.text).matchAll(BLANK)) {
    if (m.index > at) out.push({ text: step.text.slice(at, m.index).replace(/\s+/g, ' ') })
    out.push({ blank: m[1], value: step.fills?.[m[1]] || '' })
    at = m.index + m[0].length
  }
  if (at < step.text.length) out.push({ text: step.text.slice(at).replace(/\s+/g, ' ') })
  return out
}

// What Pick reviews chose, how each one went, and what it left out, so nobody has to trust that it was right
const WENT = { next: 'waiting', run: 'running', failed: 'failed', skipped: 'skipped' }
function picksView(line, step) {
  if (!isSuggested(step) || step.state !== 'done') return null
  // Housekeeping gets lined up along with the reviews. It isn't one, and has a step of its own to see
  const chosen = line.steps.filter(s => s.from === step.id && s.isReview !== false && !isMontage(s)).flatMap(s => (s.round ?? [{}]).map(r => ({ ...s, ...r })))
  const left = step.left ?? []
  const went = s => (s.state === 'done' ? (s.verdict?.found && !s.fixed ? 'needs you' : 'passed') : WENT[s.state])
  const over = chosen.filter(s => s.state === 'done').length
  return {
    short: chosen.length ? `${chosen.length} picked, ${over} done${left.length ? `, ${left.length} left out` : ''}` : 'None picked',
    list: [
      ...chosen.map(s => `${s.label}: ${went(s)}${s.why ? ` (${s.why})` : ''}`),
      ...left.map(l => `${l.label}: left out, ${l.why}`),
      // One from before the step kept what it left out can't say why there are none
      ...(chosen.length || left.length ? [] : [step.left ? 'Nothing that changed calls for a review' : 'No review ran here']),
    ],
  }
}

// Each step as the page draws it
export function stepsView(line) {
  const same = (a, b) => a?.state === 'next' && a.piece === b.piece && !!a.before === !!b.before
  return line.steps.map((step, i) => ({
    id: step.id,
    label: step.label,
    sub: isSuggested(step) ? SUGGESTED_SUB : isPipeline(step) ? PIPELINE_SUB : resolved(step).replace(/\s+/g, ' '),
    suggested: !!step.from,
    text: step.text,
    command: step.command,
    state: step.state,
    hold: step.hold,
    piece: step.piece,
    feature: featureView(step),
    blanks: step.state === 'next' ? Object.keys(step.fills).filter(b => !step.fills[b]) : [],
    // The prompt as text and filled blanks, so the page can mark what the person wrote
    parts: Object.keys(step.fills).length ? partsOf(step) : null,
    canMoveUp: step.state === 'next' && i > 0 && same(line.steps[i - 1], step),
    canMoveDown: step.state === 'next' && same(line.steps[i + 1], step),
    ...rowView(line, step),
    edits: !!step.edits,
    before: !!step.before,
    recheck: !!step.recheck,
    again: !!step.again,
    repairs: !!step.repairs,
    fixed: !!step.fixed,
    own: !!step.own,
    pick: isPick(line, step) ? { isOn: step.state === 'next', why: step.why || '' } : null,
    picks: picksView(line, step),
    verdict: step.verdict ? { found: !!step.verdict.found, note: step.verdict.note || '', anyway: !!step.verdict.anyway } : null,
  }))
}

// The work as its row draws it: what it is, and where it stands. Pieces stand in for it when the
// work is split
export function workView(line) {
  if (line.pieces.length) return null
  const text = line.pendingWork || line.work?.text || ''
  if (!text && !line.steps.length) return null
  const state = line.pendingWork ? 'next' : line.phase === 'work' ? (text ? 'run' : 'next') : 'done'
  return { label: text.replace(/\s+/g, ' ').trim().slice(0, 120) || 'The work', state }
}
