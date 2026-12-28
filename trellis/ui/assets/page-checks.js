// The Work page: where the line stands, the Work box, and the line itself. A line is moves and
// checks in the order they run: a check ends with a verdict, a move just does its thing, and the checks
// above a move are its checks. Anything is added where it should run, from the gap between two rows.

import { ago, args, esc, explained, icon, ifCut, more, named, plural, stepIcon } from './dom.js'
import { shotStrip } from './page-montage.js'

// Set at the start of each view so the row builders below read them as they are now
var state, ui, drafts
// The add sheet, set while the rows are built because the open spot knows what's above and below it
var sheet = ''

// On the pergola a lane's words that don't fit show whole on hover. The Work page has them all on it, one
// press away
function laneCut(label, text) {
  return ui.inLane || ui.isLaneList ? ifCut(label, text) : ''
}

// The check that turns into the passes the work calls for
var PASSES_CHECK = '/trellis suggested'

// The main line's first step in a state
function mainStep(st) {
  return state.line.steps.filter(function (x) { return !x.piece && x.state === st })[0]
}

// The small label over the stage: what kind of step the line is at
function stageLabel() {
  var line = state.line
  if (line.phase === 'done') return 'Done'
  if (line.phase !== 'checks') return line.forking ? 'Pieces' : 'Work'
  var at = mainStep('run') || mainStep('next')
  if (at && at.before) return 'Before the work'
  if (line.work && line.work.state === 'next') return 'Work'
  return at && at.kind === 'move' && line.waiting !== 'found' ? 'Move' : 'Checks'
}

// Claude is on the work right now. It says when that's finished, so there's nothing to start or to mark done
// until its turn is over
function isOnWork() {
  return !!state.busy && state.line.phase === 'work' && !state.line.pieces.length
}

// On the pergola, a lane that said it isn't finished has nothing to press. Its own page keeps a quiet Done
function isOnPergola() {
  return !!(ui.inLane || ui.isLaneList)
}

// The presses that move the line on, wherever it's drawn. `onRow` and `workHasIt` leave out what a row
// in the slim view already shows
function pressesOf(onRow, workHasIt) {
  var s = state.summary
  var line = state.line
  if (isOnWork()) return ''
  var steps = line.steps
  var key = line.key
  var acts = ''
  if (s.pageAction && !onRow) acts += '<button class="btn btn-primary" data-act="act"' + args({ action: s.pageAction, lineKey: key }) + '>' + icon(s.pageAction === 'next' || s.pageAction === 'done' ? 'check' : s.pageAction === 'fix' ? 'refresh' : 'play') + esc(s.pageLabel) + '</button>'
  if (s.also && !onRow) acts += '<button class="btn btn-quiet" data-act="act"' + args({ action: s.also, lineKey: key }) + '>' + esc(s.alsoLabel) + '</button>'
  if (s.action === 'done' && s.pageAction !== 'done' && s.pageAction !== 'start' && !line.pieces.length && !workHasIt && !(line.isUnfinished && isOnPergola())) acts += '<button class="btn ' + (acts || line.isUnfinished ? '' : 'btn-primary') + '" data-act="act"' + args({ action: 'done', lineKey: key }) + '>' + icon('check') + 'Done' + (steps.length ? ', run the line' : '') + '</button>'
  if (line.phase === 'checks' && !line.waiting && (mainStep('run') || mainStep('next'))) acts += '<button class="btn btn-quiet" data-act="pause"' + args({ lineKey: key }) + '>' + icon('pause') + 'Pause</button>'
  if (line.phase === 'checks' && line.current) acts += '<button class="btn btn-quiet" data-act="skip"' + args({ lineKey: key }) + '>' + icon('skip') + 'Skip</button>'
  return acts
}

// Where the line stands: the stage, what's happening, the rail, and the one or two presses that
// move it on
function standing() {
  var s = state.summary
  var line = state.line
  var steps = line.steps
  var key = line.key
  var done = steps.filter(function (x) { return x.state === 'done' || x.state === 'skipped' }).length
  var phase = stageLabel()
  var away = state.place && state.place.away
  var segs = '<i data-state="' + (line.phase === 'work' ? 'work' : 'done') + '"></i>' +
    line.pieces.concat(steps).map(function (x) { return '<i data-state="' + esc(x.state === 'held' || x.finding ? 'next' : x.state) + '"></i>' }).join('')
  // In the slim view a press sits on the row it's about, and only what has no row stays up here. A
  // running step's row only has Mark done, so any other press, such as Continue after a pause, stays too
  var live = ui.slim ? liveStep() : null
  var onRow = !!live && (live.state !== 'run' || s.pageAction === 'next')
  var workHasIt = ui.slim && line.work && line.work.state === 'run'
  var acts = pressesOf(onRow, workHasIt)
  return '<section class="standing card" data-tone="' + esc(s.tone) + '" aria-labelledby="standing-stage">' +
    '<div class="standing-row"><div class="standing-main">' +
    (phase !== s.stage || away ? '<p class="kicker"' + (away ? ' tabindex="0"' + more('Where the work is', away.root) : '') + '>' + esc([phase !== s.stage ? phase : '', away ? 'in ' + away.name : ''].filter(Boolean).join(' ')) + '</p>' : '') +
    '<h1 id="standing-stage">' + esc(s.stage) + '</h1>' +
    '<p class="standing-note">' + esc(s.note) + '</p></div>' +
    (acts ? '<div class="standing-acts">' + acts + '</div>' : '') + '</div>' +
    (steps.length ? '<div class="rail-row"><div class="rail" aria-hidden="true">' + segs + '</div><span>' + done + ' of ' + steps.length + '</span></div>' : '') + picker() +
    '</section>'
}

// The reviews the work calls for, for the person to pick from. Nothing runs while this is up
function picker() {
  var picks = state.line.steps.filter(function (x) { return x.pick })
  if (!picks.length) return ''
  return '<div class="picker" role="group"' + named('Suggested reviews') + '>' + picks.map(function (x) {
    return '<button type="button" class="pick" role="checkbox" data-act="pick"' + args({ id: x.id }) + ' aria-checked="' + x.pick.isOn + '"><span class="pick-box">' + (x.pick.isOn ? icon('check') : '') + '</span><span class="pick-name">' + esc(x.label) + '</span><span class="pick-why">' + esc(x.pick.why) + '</span></button>'
  }).join('') + '</div>'
}

// ---------- the slim view ----------

// In a narrow panel the page is the whole line at a glance: a row is one line with its marker, its
// name and what came of it. Pressing a name opens that row with its full controls

// The main line's step the page's next press is about: the one running, the one that failed, or
// the one waiting on the person. Nothing while the work or its pieces are running
function liveStep() {
  var line = state.line
  if (line.phase !== 'checks') return null
  // Until the work has started, a stop is about the work or a move ahead of it, never a step after it
  var unsent = !!line.work && line.work.state === 'next'
  var main = line.steps.filter(function (x) { return !x.piece && (x.before || !unsent) })
  if (line.waiting === 'pick') return null
  // A problem is chosen on where it was found
  if (line.waiting === 'found') return line.steps.filter(function (x) { return !x.piece && x.finding }).pop() || null
  var first = function (st) { return main.filter(function (x) { return x.state === st })[0] }
  return first('run') || (line.waiting === 'failed' && first('failed')) || (line.waiting && first('next')) || null
}

// The piece a step rides with, or null
function pieceOfStep(line, id) {
  var step = line.steps.filter(function (x) { return x.id === id })[0]
  return (step && step.piece) || null
}

// The row left open after a press on `id`: a step inside a piece closes back to its piece, and a
// piece closes along with the step open in it
export function rowAfterPress(line, open, id) {
  if (open === id) return pieceOfStep(line, id)
  return open && pieceOfStep(line, open) === id ? null : id
}

// Open by a press, or a piece whose step is open, or because the line is stopped on a blank only its
// full row can fill
function rowIsOpen(id) {
  if (ui.rowOpen === id || (ui.rowOpen && pieceOfStep(state.line, ui.rowOpen) === id)) return true
  var live = state.line.waiting === 'fill' ? liveStep() : null
  return !!live && live.id === id && live.blanks.length > 0
}

// The work's row, by the name an open row is kept under
var WORK_ROW = '*work'

function rowName(id, label, kind) {
  return '<button type="button" class="slim-name" data-ui="rowOpen"' + args({ id: id }) + ' aria-expanded="' + rowIsOpen(id) + '"' + laneCut('Step', label) + '><span class="label">' + esc(label) + '</span><span class="sr-only">, ' + esc(kind) + '</span></button>'
}

// The presses for a stopped line, on the row it stopped at
function rowActs(x) {
  var s = state.summary
  var live = liveStep()
  if (!live || live.id !== x.id || x.state === 'run' || !s.pageAction) return ''
  var key = state.line.key
  return '<div class="row-acts"><button class="btn btn-sm btn-primary" data-act="act"' + args({ action: s.pageAction, lineKey: key }) + '>' + esc(s.pageLabel) + '</button>' +
    (s.also ? '<button class="btn btn-sm" data-act="act"' + args({ action: s.also, lineKey: key }) + '>' + esc(s.alsoLabel) + '</button>' : '') + '</div>'
}

function slimRow(cls, attrs, mark, name, side, under) {
  return '<li class="' + cls + ' is-slim"' + attrs + '><span class="marker" aria-hidden="true">' + mark + '</span>' + name +
    '<div class="slim-side">' + side + '</div>' + (under ? '<div class="slim-under">' + under + '</div>' : '') + '</li>'
}

// What Pick reviews chose, as points
function picksText(x) {
  return x.picks.list.map(function (p) { return '• ' + p }).join('\n')
}
function picksList(x) {
  return x.picks ? '<ul class="points">' + x.picks.list.map(function (p) { return '<li>' + esc(p) + '</li>' }).join('') + '</ul>' : ''
}

// A step's side: its one button while it runs, else only what the marker doesn't already say
function stepSide(x, tone) {
  if (x.state === 'run') return x.piece || state.busy ? stateCell('Running', 'info') : wide('act', { action: 'next', lineKey: state.line.key }, 'Mark done: ' + x.label, 'Mark done')
  if (x.state === 'next' && x.blanks.length) return stateCell('Needs filling in', 'warning')
  if (x.blocked) return stateCell(x.status, tone)
  if (x.state === 'next') return x.hold ? '<span class="slim-hold" title="Pauses before this">' + icon('hand') + '<span class="sr-only">Pauses before this</span></span>' : ''
  if (x.picks) return '<span class="step-state"' + more(x.label, picksText(x)) + '>' + esc(x.picks.short) + '</span>'
  var said = x.verdict && !x.verdict.found && x.verdict.note
  if (said) return '<span class="step-state"' + more(x.label, (x.state === 'skipped' ? 'Skipped: ' : '') + said) + '><span class="sr-only">' + (x.state === 'skipped' ? 'Skipped' : x.state === 'failed' ? 'Failed' : x.kind === 'move' ? 'Done' : 'Passed') + '. </span>' + (x.state === 'skipped' ? '<span aria-hidden="true">Skipped: </span>' : '') + esc(said) + '</span>'
  if (x.state === 'done' && (!x.status || x.status === 'Passed')) return '<span class="sr-only">Done</span>'
  return stateCell(x.status || STATE_TEXT[x.state], tone)
}

// The shots of this branch's montage, once it has any
function strip() {
  var picked = state.montage && state.montage.picked
  if (!picked || picked.branch !== (state.at || {}).branch) return ''
  return shotStrip(picked, ui)
}

// The work: what to do, and Start, or Add lane to run several at once
function workCard() {
  var line = state.line
  var lanes = state.lanes || []
  var picked = ui.workLanes || []
  var open = !!(lanes.length && (ui.lanesOpen || picked.length))
  var waiting = line.forking ? 0 : line.pieces.filter(function (p) { return p.state === 'next' }).length
  var canLane = line.phase !== 'checks' && line.pieces.length < line.piecesMax
  var toggle = lanes.length && canLane
    ? '<button type="button" class="link-btn lanes-toggle" data-ui="lanesOpen" aria-expanded="' + open + '"' + (open ? ' aria-controls="work-lanes"' : '') + '>' + icon(open ? 'up' : 'down') + 'Lanes</button>'
    : ''
  var chips = open && canLane
    ? '<div class="work-lanes" id="work-lanes" role="group" aria-label="Lanes">' + lanes.map(function (l) {
        var on = picked.indexOf(l.id) >= 0
        return '<button type="button" class="move-chip" data-ui="workLane"' + args({ lane: l.id }) + ' aria-pressed="' + on + '">' +
          (on ? icon('check') : '') + esc(l.label) + '</button>'
      }).join('') + '</div>'
    : ''
  return '<section class="section" aria-labelledby="work-head"><div class="section-head"><h2 id="work-head">Work' +
    (waiting ? ' <span class="chip">' + plural(waiting, 'lane') + ' lined up</span>' : '') + '</h2></div>' +
    '<div class="card card-pad"><form class="composer" data-form="work">' +
    '<label class="label-sm" for="work-draft">What needs doing</label>' +
    '<textarea class="field" id="work-draft" data-keep="work-draft" rows="3" placeholder="Fix the cart total, or /command">' + esc(drafts['work-draft'] || '') + '</textarea>' +
    chips +
    '<div class="row-end work-acts">' + toggle +
    (canLane ? '<button class="btn" type="submit" name="how" value="lane">' + icon('branch') + 'Add lane</button>' : '') +
    '<button class="btn btn-primary" type="submit" name="how" value="start">' + icon('play') + (waiting > 1 ? 'Start lanes' : 'Start') + '</button>' +
    '</div></form></div></section>'
}

// ---------- the toolkits, as the line reads them ----------

function allMoves() {
  var out = []
  ;(state.kits || []).forEach(function (k) { k.moves.forEach(function (m) { out.push({ kit: k, move: m }) }) })
  return out
}

function moveById(id) {
  var hit = allMoves().filter(function (x) { return x.move.id === id })[0]
  return hit || null
}

// The toolkit move a step came from, by its prompt
function moveOfStep(x) {
  return allMoves().filter(function (m) { return m.move.text === x.text })[0] || null
}

// A step with an icon of its own wears it in the line. Without one a move says what kind it is, and a
// check wears its number
function iconInLine(x, n) {
  var m = moveOfStep(x)
  return (m && stepIcon(m.move)) || (x.kind === 'move' ? icon(x.edits ? 'pencil' : 'play') : String(n))
}

// ---------- rows ----------

// Every row has the same slots in the same places: the step's own option, pause before, move up,
// move down, then remove or the row's one action. A slot a row can't use holds its place empty
var SLOT = '<span class="icon-slot" aria-hidden="true"></span>'

var STATE_TEXT = { done: 'Done', run: 'Running', failed: 'Failed', skipped: 'Skipped' }
var STATE_TONE = { run: 'info', failed: 'critical', held: 'warning' }

function stateCell(text, tone) {
  return '<span class="step-state"' + (tone ? ' data-tone="' + tone + '"' : '') + laneCut('Status', text) + '>' + esc(text || '') + '</span>'
}

// Pick reviews can show its list before it runs any of it. It's said in words, since the pause beside it is
// a hand too
var REVIEW = 'review'
function reviewToggle(x) {
  var f = x.feature
  if (!f || f.id !== REVIEW || x.state !== 'next') return ''
  return '<button type="button" class="chip chip-sm chip-toggle" data-act="feature"' + args({ id: x.id }) + ' aria-pressed="' + !!f.on + '" title="' + esc(f.title) + '">' + (f.on ? icon('check') : '') + 'Run without asking</button>'
}

function featureSlot(x) {
  var f = x.feature
  if (!f || f.id === REVIEW) return SLOT
  return '<button class="icon-btn btn-toggle feature-cycle" data-act="feature"' + args({ id: x.id }) + ' data-on="' + !!f.on + '"' +
    (x.state === 'next' ? '' : ' disabled') + named(x.label + ': ' + f.label + '. ' + f.title) + ' title="' + esc(f.title) + '">' + icon(f.icon) + '</button>'
}

function wide(act, a, label, text) {
  return '<button class="btn btn-sm slot-wide" data-act="' + act + '"' + args(a) + named(label) + '>' + esc(text) + '</button>'
}

function holdSlot(act, id, on, label, title) {
  return '<button class="icon-btn btn-toggle" data-tone="warning" data-act="' + act + '"' + args({ id: id }) + ' aria-pressed="' + !!on + '"' + named('Pause before ' + label) + ' title="' + title + '">' + icon('hand') + '</button>'
}

function stepRow(x, n) {
  var move = x.kind === 'move'
  var next = x.state === 'next'
  var mark = move ? iconInLine(x) : x.state === 'done' && !(x.verdict && x.verdict.found) ? icon('check') : x.isFixing ? icon('play') : x.finding ? icon('flag') : x.state === 'failed' ? icon('x') : iconInLine(x, n)
  var tools = featureSlot(x)
  tools += next ? holdSlot('hold', x.id, x.hold, x.label, 'Stop and wait for you before this runs') : SLOT
  if (x.state === 'run') {
    tools += x.piece || state.busy ? SLOT + SLOT + SLOT : wide('act', { action: 'next', lineKey: state.line.key }, 'Mark done: ' + x.label, 'Mark done')
  } else {
    tools += next ? '<button class="icon-btn" data-act="move"' + args({ id: x.id, by: -1 }) + (x.canMoveUp ? '' : ' disabled') + named('Move ' + x.label + ' up') + ' title="Move up">' + icon('up') + '</button>' : SLOT
    tools += next ? '<button class="icon-btn" data-act="move"' + args({ id: x.id, by: 1 }) + (x.canMoveDown ? '' : ' disabled') + named('Move ' + x.label + ' down') + ' title="Move down">' + icon('down') + '</button>' : SLOT
    tools += '<button class="icon-btn danger" data-act="remove"' + args({ id: x.id }) + named('Remove ' + x.label) + ' title="Remove">' + icon('trash') + '</button>'
  }
  var editing = ui.fillEdit && ui.fillEdit.id === x.id && next ? ui.fillEdit.blank : null
  var open = x.blanks.concat(editing && x.blanks.indexOf(editing) < 0 ? [editing] : [])
  var fills = open.length
    ? '<div class="fills">' + open.map(function (b) {
        var key = 'fill-' + x.id + '-' + b
        var again = b === editing && x.blanks.indexOf(b) < 0
        // A blank can take a whole problem, so it's a box that grows to show all of it
        return '<div><label for="' + esc(key) + '">' + (again ? 'Change ' : 'Fill in ') + esc(b) + '</label><form class="inline-form fill-form" data-form="fill"' + args({ id: x.id, blank: b }) + '>' +
          '<textarea class="field" id="' + esc(key) + '" data-keep="' + esc(key) + '" rows="3">' + esc(drafts[key] || '') + '</textarea>' +
          '<div class="fill-acts">' + (again ? '<button class="btn btn-sm btn-quiet" type="button" data-ui="fillCancel">Cancel</button>' : '') +
          '<button class="btn btn-sm btn-primary" type="submit"' + named('Set ' + b) + '>Set</button></div></form></div>'
      }).join('') + '</div>'
    : ''
  var verdict = x.verdict && x.verdict.note
    ? '<div class="verdict"' + laneCut(x.label, x.verdict.note) + '>' + esc(x.verdict.note) + '</div>'
    : picksList(x)
  var status = (x.picks && x.picks.short) || x.status || STATE_TEXT[x.state] || ''
  var tone = x.finding ? 'warning' : STATE_TONE[x.state]
  // What a finished step came to says more than the prompt it ran
  var isOver = (x.state === 'done' || x.state === 'skipped') && !!(x.picks || (x.verdict && x.verdict.note))
  var kind = move ? 'move' : 'check'
  var cls = 'step is-' + kind + (x.piece ? ' in-piece' : '') + (x.stem ? ' in-gate gate-' + (x.stem === 'pass' ? 'pass' : 'wait') : '') + (x.fixed ? ' is-fixed' : '') + (x.finding ? x.isFixing ? ' is-fixing' : ' is-found' : '')
  var drag = next && !ui.inLane ? ' draggable="true" data-drag="' + esc(x.id) + '"' : ''
  var spot = next ? ' data-ins="' + esc(JSON.stringify(spotArgs({ piece: x.piece || null, before: x.id }))) + '"' : ''
  var attrs = ' data-state="' + esc(x.state) + '" data-step="' + esc(x.id) + '" data-group="' + esc(x.piece || '') + '"' + drag + spot
  if (ui.slim && !rowIsOpen(x.id)) {
    // On the pergola the lane's timeline has what it said
    var found = x.verdict && x.verdict.found && !ui.isLaneList ? verdict : ''
    return slimRow(cls, attrs, mark, rowName(x.id, x.label, kind), stepSide(x, tone), found + rowActs(x))
  }
  return '<li class="' + cls + '"' + attrs + '>' +
    '<span class="marker' + (next ? ' grip' : '') + '" aria-hidden="true"' + (next ? ' title="Drag to move"' : '') + '>' + mark + '</span>' +
    '<div class="step-body"' + explained(state.explain, x.text, x.label) + '><div class="step-title">' + (ui.slim ? rowName(x.id, x.label, kind) : '<span class="label">' + esc(x.label) + '</span>' +
    '<span class="sr-only">, ' + kind + (x.piece ? ', ' + esc(pieceName(x.piece)) : '') + '</span>') +
    (x.again ? '<span class="chip chip-sm" data-tone="info" title="The code changed since">Code changed</span>' : '') +
    (x.recheck ? '<span class="chip chip-sm" data-tone="info">Recheck</span>' : '') +
    (x.suggested ? '<span class="chip chip-sm">Suggested</span>' : '') + reviewToggle(x) + '</div>' +
    (ui.textEdit && ui.textEdit.id === x.id && next ? textBox(x) : ((ui.inLane || ui.isLaneList) && !(next && (x.own || x.parts))) || isOver ? '' : '<div class="step-sub"><span class="sub-kind">' + icon(x.command ? 'command' : 'prompt') + '</span><span class="sr-only">' + (x.command ? 'Command: ' : 'Prompt: ') + '</span>' + subOf(x, next) + '</div>') + verdict + '</div>' +
    stateCell(status, tone) +
    '<div class="step-tools">' + tools + '</div>' + fills + (ui.slim ? rowActs(x) : '') + '</li>'
}

// The prompt line. What the person filled in is marked, and on a waiting step it reopens its blank.
// It's a span acting as a button so a long fill wraps with the line and stays clamped with it
function subOf(x, next) {
  // Words the person wrote are marked as theirs, and on a waiting step they open whole to change.
  // A toolkit's words are its own and stay as they are
  if (!x.parts) {
    if (!x.own) return esc(x.sub)
    return next
      ? '<span class="fill-val" role="button" tabindex="0" data-ui="textEdit"' + args({ id: x.id }) + named('Edit the prompt for ' + x.label) + '>' + esc(x.sub) + '</span>'
      : '<span class="fill-val">' + esc(x.sub) + '</span>'
  }
  return x.parts.map(function (p) {
    if (p.text != null) return esc(p.text)
    if (!p.value) return '<span class="fill-open">{' + esc(p.blank) + '}</span>'
    return next
      ? '<span class="fill-val" role="button" tabindex="0" data-ui="fillEdit"' + args({ id: x.id, blank: p.blank }) + named('Change ' + p.blank + ': ' + p.value) + '>' + esc(p.value) + '</span>'
      : '<span class="fill-val">' + esc(p.value) + '</span>'
  }).join('')
}

// A step's words open to change, in the same box as writing your own, with Cancel and Save under it
function textBox(x) {
  var key = 'text-' + x.id
  return '<form class="ins-writer step-writer" data-form="stepText"' + args({ id: x.id }) + '>' +
    '<label class="sr-only" for="' + esc(key) + '">Prompt or /command for ' + esc(x.label) + '</label>' +
    '<textarea class="field" id="' + esc(key) + '" data-keep="' + esc(key) + '" rows="3">' + esc(drafts[key] || '') + '</textarea>' +
    '<div class="fill-acts"><button type="button" class="btn btn-sm btn-quiet" data-ui="textCancel">Cancel</button>' +
    '<button class="btn btn-sm btn-primary" type="submit">Save</button></div></form>'
}

// The work's own row: everything moved before it runs first, everything after waits for it
function workRow(w) {
  var ahead = state.line.steps.filter(function (s) { return s.before && (s.state === 'next' || s.state === 'run') }).length
  var tools = SLOT + SLOT + SLOT + SLOT + SLOT
  var spot = w.state === 'next' ? ' data-ins="' + esc(JSON.stringify(spotArgs({ piece: null, before: null, ahead: true }))) + '"' : ''
  if (ui.slim) {
    // The work has no controls to open to, so a press shows its words in full
    return slimRow('step is-work' + (rowIsOpen(WORK_ROW) ? ' is-open' : ''), ' data-state="' + esc(w.state) + '"' + spot, icon('pencil'), rowName(WORK_ROW, ui.isLaneList ? 'Work' : w.label, 'the work'),
      isOnWork() ? stateCell('Running', 'info') : w.state === 'run' && state.line.isUnfinished && isOnPergola() ? stateCell('Not finished') : w.state === 'run' ? wide('act', { action: 'done', lineKey: state.line.key }, 'Mark the work done', 'Done') : w.state === 'done' ? '<span class="sr-only">Done</span>' : '', '')
  }
  return '<li class="step is-work" data-state="' + esc(w.state) + '"' + spot + '>' +
    '<span class="marker" aria-hidden="true">' + icon('pencil') + '</span>' +
    '<div class="step-body"><div class="step-title"><span class="label">' + esc(w.label) + '</span><span class="sr-only">, the work</span></div></div>' +
    stateCell(w.state === 'run' ? (state.busy ? 'Running' : state.line.isUnfinished ? 'Not finished' : 'Your turn') : w.state === 'done' ? 'Done' : ahead ? 'After ' + plural(ahead, 'move') : '', w.state === 'run' ? 'info' : '') +
    '<div class="step-tools">' + tools + '</div></li>'
}

function takesChecks(p) {
  return p.state !== 'done' && p.state !== 'skipped' && !p.isLast
}

// What a running piece's agent is doing and when it was last heard from, on one line
function pieceNow(p) {
  var h = p.state === 'run' && (state.doing || {})[p.id]
  if (!h || !h.act) return ''
  var at = new Date(h.at).toISOString()
  return '<div class="piece-now" tabindex="0"' + more(p.label, h.act) + '><span>' + esc(h.act) + '</span><span data-ago="' + esc(at) + '">' + esc(ago(at)) + '</span></div>'
}

function pieceRow(p, picked) {
  var mark = p.state === 'done' ? icon('check') : p.state === 'failed' ? icon('x') : esc(p.letter)
  var waits = p.state === 'next' && /^(Held|Waits)/.test(p.status)
  var name = 'Piece ' + p.letter
  var tools = SLOT
  tools += p.state === 'next' ? holdSlot('pieceHold', p.id, p.hold, name, 'Wait for you before this piece starts') : SLOT
  if (p.state === 'held') tools += wide('pieceGo', { id: p.id }, 'Continue ' + name, 'Continue')
  else if (p.state === 'failed') tools += wide('pieceGo', { id: p.id }, 'Retry ' + name, 'Retry')
  else if (p.state === 'run') tools += SLOT + SLOT + SLOT
  else tools += SLOT + SLOT + '<button class="icon-btn danger" data-act="pieceRemove"' + args({ id: p.id }) + named('Remove ' + name) + ' title="Remove with its checks">' + icon('trash') + '</button>'
  var title = takesChecks(p)
    ? '<button type="button" class="piece-pick" data-ui="piece"' + args({ id: p.id }) + ' aria-pressed="' + picked + '"' + named(name + ': ' + p.label + ', defaults go here') + '>' + '<span class="label">' + esc(p.label) + '</span></button>'
    : '<span class="label"><span class="sr-only">' + esc(name) + ': </span>' + esc(p.label) + '</span>'
  var said = p.error ? p.error + (p.report ? '. ' + p.report : '') : p.report
  var sub = [p.lanes, p.text !== p.label ? p.text : ''].filter(Boolean).join(' · ')
  var here = picked ? '<span class="piece-here" aria-hidden="true">Defaults go here</span>' : ''
  var into = takesChecks(p) ? ' data-into="' + esc(p.id) + '"' : ''
  var tone = STATE_TONE[p.state] || (waits ? 'warning' : '')
  var attrs = ' data-state="' + esc(p.state === 'held' ? 'next' : p.state) + '"' + into
  if (ui.slim) {
    title = rowName(p.id, p.label, name)
    here = ''
    if (!rowIsOpen(p.id)) {
      var checks = state.line.steps.filter(function (x) { return x.piece === p.id })
      var ran = checks.filter(function (x) { return x.state === 'done' || x.state === 'skipped' }).length
      var side = p.state === 'held' ? wide('pieceGo', { id: p.id }, 'Continue ' + name, 'Continue')
        : p.state === 'failed' ? wide('pieceGo', { id: p.id }, 'Retry ' + name, 'Retry')
          : stateCell(p.status + (checks.length ? ' · ' + ran + ' of ' + checks.length : ''), tone)
      return slimRow('step piece lane-row', attrs, mark, title, side, p.error ? '<div class="verdict" data-tone="critical"' + laneCut(p.label, p.error) + '>' + esc(p.error) + '</div>' : pieceNow(p))
    }
  }
  return '<li class="step piece lane-row' + (picked ? ' picked' : '') + '"' + attrs + '>' +
    '<span class="marker" aria-hidden="true">' + mark + '</span>' +
    '<div class="step-body"><div class="step-title">' + title + here + '</div>' + pieceNow(p) +
    (sub ? '<div class="step-sub">' + esc(sub) + '</div>' : '') +
    (said ? '<div class="piece-report">' + esc(said) + '</div>' : '') + '</div>' +
    stateCell(p.status, tone) +
    '<div class="step-tools">' + tools + '</div></li>'
}

function pieceName(id) {
  var p = state.line.pieces.filter(function (x) { return x.id === id })[0]
  return p ? 'Piece ' + p.letter : 'a piece'
}

// ---------- adding where it runs ----------

// A spot between two rows: before a waiting step, or at the end of a group. `ahead` is the end of
// the moves before the work
function gapKey(at) {
  return (at.piece || '') + ':' + (at.before || 'end') + (at.ahead ? ':ahead' : '')
}

// What opening a spot carries, the same from a +, an Add button or the A key
function spotArgs(at) {
  return Object.assign({ key: gapKey(at) }, spotOf(at))
}

// A row a step or the work stands for, in the order the group runs, so a spot knows what's above it
function seqEntry(x) {
  return { step: x, label: x.label, edits: !!x.edits }
}

function editorLabel(e) {
  return e.work ? 'the work' : e.label
}

// What's due at a spot, from what the line already knows: a pass is due again once a move above
// it edited the code, the lanes the work touched call for their passes, a move wants its usual
// checks in front of it, and a finding above wants a fix. Nothing is ever ruled out for having run
function suggestionsAt(seq, g) {
  var above = seq.slice(0, g)
  var below = seq[g] || null
  var lastEdit = -1
  above.forEach(function (e, i) { if (e.edits) lastEdit = i })
  var since = above.slice(lastEdit + 1)
  var earlier = above.slice(0, lastEdit + 1)
  var ran = function (list, text) { return list.some(function (e) { return e.step && e.step.text === text }) }
  var out = []
  var seen = {}
  var push = function (hit, why) {
    // The row right below already is that step, so offering it again here adds nothing
    if (!hit || seen[hit.move.id] || (below && below.step && below.step.text === hit.move.text)) return
    seen[hit.move.id] = true
    out.push({ kit: hit.kit, move: hit.move, why: why })
  }
  var dueWhy = function (hit, fallback) {
    return ran(earlier, hit.move.text) ? 'Again · ' + editorLabel(above[lastEdit]) + ' edited after it' : fallback
  }
  if (lastEdit >= 0) {
    var hk = moveById('housekeeping')
    if (hk && !ran(since, hk.move.text)) push(hk, dueWhy(hk, 'Due · after any edit'))
    ;(state.due || []).forEach(function (d) {
      var hit = moveById(d.id)
      if (hit && !ran(since, hit.move.text)) push(hit, dueWhy(hit, d.why))
    })
  }
  if (below && below.step && below.step.kind === 'move' && !below.step.repairs) {
    var m = moveOfStep(below.step)
    var mine = []
    for (var i = g - 1; i >= 0 && !(above[i].step && above[i].step.kind === 'move' && !above[i].step.repairs) && !above[i].work; i--) mine.push(above[i])
    ;((m && m.move.wants) || []).forEach(function (id) {
      var hit = moveById(id)
      if (hit && !ran(mine, hit.move.text)) push(hit, 'Before ' + below.label)
    })
  }
  var found = above.filter(function (e) { return e.step && e.step.stem === 'fail' })[0]
  var fix = moveById('fix')
  if (fix) push(fix, found ? 'From ' + found.label : '')
  return out
}

// A step's icon before it's in the line, where it has no number to fall back on
function iconFor(m) {
  return stepIcon(m) || icon(m.kind === 'move' ? 'play' : m.command ? 'command' : 'prompt')
}

function kindMark(m) {
  return '<span class="ins-mark' + (m.kind === 'move' ? ' is-sq' : '') + '" aria-hidden="true">' + iconFor(m) + '</span>'
}

// The spot the sheet is open on, as an add carries it
function spotOf(at) {
  return { before: at.before || null, piece: at.piece || null, ahead: at.ahead ? true : undefined }
}

// One option in the add sheet: a button that adds the step at this spot. `note` is read with its name
function option(hit, at, i, cls, note, inside) {
  var m = hit.move
  var active = i === (ui.ins.active || 0)
  return '<li role="none"><button type="button" role="option" id="ins-opt-' + i + '" aria-selected="' + active + '" tabindex="-1" class="ins-sug' + cls + (active ? ' active' : '') + '" data-act="addMove"' +
    args(Object.assign({ kit: hit.kit.id, move: m.id }, spotOf(at))) + named('Add ' + m.label + (m.kind === 'move' ? ', move' : ', check') + (note ? ', ' + note : '')) + '>' + kindMark(m) + inside + '</button></li>'
}

function pick(hit, at, why, i) {
  var m = hit.move
  return option(hit, at, i, '', why, '<span class="ins-label">' + esc(m.label) + (m.blanks.length ? '…' : '') + '</span>' + (why ? '<span class="ins-why">' + esc(why) + '</span>' : ''))
}

// Whether a step is already next to this spot. It stays pickable either way
function nearby(seq, g, m) {
  var below = seq[g]
  if (below && below.step && below.step.text === m.text) return 'Right below'
  var above = seq.slice(0, g).filter(function (e) { return e.step && e.step.text === m.text })
  if (!above.length) return ''
  return above.some(function (e) { return e.step.state === 'done' || e.step.state === 'failed' }) ? 'Ran above' : 'Already above'
}

// The toolkit's whole list: checks on one side, moves on the other, each in the toolkit's groups.
// A step already above or right below says so, and stays pickable
function allList(seq, g, at, kit) {
  if (!kit) return ''
  var n = 0
  var column = function (kind, title) {
    var ms = kit.moves.filter(function (m) { return (m.kind === 'move') === (kind === 'move') && m.text !== PASSES_CHECK })
    if (!ms.length) return ''
    var groups = []
    ms.forEach(function (m) { if (groups.indexOf(m.group || 'More') < 0) groups.push(m.group || 'More') })
    return '<div><p class="ins-col" aria-hidden="true">' + title + '</p>' + groups.map(function (gr) {
      // A toolkit with one group needs no heading over it
      return (groups.length > 1 ? '<p class="ins-group" aria-hidden="true">' + esc(gr) + '</p>' : '') + '<ul class="ins-sugs" role="group" aria-label="' + esc(title + ', ' + gr) + '">' + ms.filter(function (m) { return (m.group || 'More') === gr }).map(function (m) {
        return pick({ kit: kit, move: m }, at, nearby(seq, g, m), n++)
      }).join('') + '</ul>'
    }).join('') + '</div>'
  }
  return '<div class="ins-cols">' + column('check', 'Checks') + column('move', 'Moves') + '</div>'
}

// What the sheet opens on every time: the reviewers most work wants, and the montage that proves it
var PASSES = ['accessibility', 'security', 'acceptance', 'durability', 'housekeeping', 'montage']
// What each covers, short enough for a card in a narrow panel
var COVERS = {
  accessibility: 'Keyboard, focus, labels, contrast',
  security: 'Auth, secrets, untrusted input',
  acceptance: 'Does it do what was asked',
  durability: 'Retries, races, leaks',
  housekeeping: 'Dead code, loose ends',
  montage: 'Screenshots that prove it',
}
var PASSES_TAB = '*passes'

// A card's name. Under a tab that says Passes, "Security pass" is just Security, and
// "Create montage" is Montage
function cardName(label) {
  var name = label.replace(/^create /i, '').replace(/ pass$/i, '')
  return name.charAt(0).toUpperCase() + name.slice(1)
}

// One card: its icon, its name, and why it's due here or else what it covers
function passCard(hit, at, why, i) {
  var note = why.text || COVERS[hit.move.id] || ''
  return option(hit, at, i, ' ins-card' + (why.due ? ' is-called' : ''), note, '<span class="ins-label">' + esc(cardName(hit.move.label)) + '</span>' + (note ? '<span class="ins-about">' + esc(note) + '</span>' : ''))
}

// Everything this spot calls for, each with its reason, then the rest of the passes
function passList(seq, g, at) {
  var due = suggestionsAt(seq, g).filter(function (s) { return s.why })
  var rank = function (s) { var i = PASSES.indexOf(s.move.id); return i < 0 ? PASSES.length : i }
  due.sort(function (a, b) { return rank(a) - rank(b) })
  var rest = PASSES.map(moveById).filter(function (h) { return h && !due.some(function (s) { return s.move.id === h.move.id }) })
  if (!due.length && !rest.length) return ''
  return '<ul class="ins-cards" role="none">' + due.map(function (s, i) { return passCard(s, at, { due: true, text: s.why }, i) }).join('') +
    rest.map(function (h, i) { return passCard(h, at, { text: nearby(seq, g, h.move) }, due.length + i) }).join('') + '</ul>'
}

// The sheet's tabs: the passes, then each toolkit. While the filter has words in it the list is every
// toolkit's, so no tab is lit
function kitTabs(passes, on) {
  var tabs = (passes ? [{ id: PASSES_TAB, label: 'Passes' }] : []).concat(state.kits || [])
  return '<div class="ins-kits" data-shows="kits" role="group" aria-label="Show">' + tabs.map(function (t) {
    return '<button type="button" data-ui="insKit"' + args({ kit: t.id }) + ' data-kit="' + esc(t.id) + '" aria-pressed="' + (t.id === on) + '">' + esc(t.label) + '</button>'
  }).join('') +
    // Holds the tabs that don't fit. The page measures them after the paint, and drops it when all do
    '<select class="ins-more" data-keep="ins-more" data-change="insKit" aria-label="More toolkits"><option value="" disabled selected>More</option>' + tabs.map(function (t) {
      return '<option value="' + esc(t.id) + '"' + (t.id === on ? ' selected' : '') + '>' + esc(t.label) + '</option>'
    }).join('') + '</select></div>'
}

// The filter narrows every toolkit's moves and checks
function filterList(at) {
  var q = (ui.ins.q || '').trim().toLowerCase()
  // By name, or by the command a command move runs; a prompt's wording would match half the list
  var hits = allMoves().filter(function (x) { return x.move.text !== PASSES_CHECK && (x.move.label.toLowerCase().indexOf(q) >= 0 || (x.move.command || '').toLowerCase().indexOf(q) >= 0) }).slice(0, 8)
  return hits.length ? '<ul class="ins-sugs" role="none">' + hits.map(function (h, i) { return pick(h, at, (state.kits || []).length > 1 ? h.kit.label : '', i) }).join('') + '</ul>' : ''
}

// Writing your own: a real box for a long prompt, then Cancel and Add under it as the Tones tab has them
function writeBox(at) {
  var key = 'ins-write'
  return '<form class="ins-writer" data-form="insWrite"' + args(spotOf(at)) + '>' +
    '<label class="label-sm" for="ins-write">Prompt or /command</label>' +
    '<textarea class="field" id="ins-write" data-keep="' + key + '" rows="3" placeholder="Run lint and the tests, or /code-review">' + esc(drafts[key] || '') + '</textarea>' +
    '<div class="fill-acts"><button type="button" class="btn btn-sm btn-quiet" data-ui="insPick">Back to the list</button>' +
    '<button class="btn btn-sm btn-primary" type="submit">Add</button></div></form>'
}

// Where the open spot is, in words: the row above it and the row below it
function spotWords(seq, g, at) {
  var prev = seq[g - 1]
  var below = seq[g]
  var after = prev ? 'After ' + editorLabel(prev) : ''
  var before = below ? 'before ' + editorLabel(below) : at.ahead ? 'before the work' : ''
  var words = [after, before].filter(Boolean).join(', ') || 'First in the line'
  return words.charAt(0).toUpperCase() + words.slice(1) + (at.piece ? ', in ' + pieceName(at.piece).toLowerCase() : '')
}

// The open spot keeps its place in the line as a marker, and the sheet at the foot of the panel holds
// what can go there. The line never moves down to make room
function insertOpen(seq, g, at) {
  sheet = addSheet(seq, g, at)
  return '<li class="ins-gap ins-here' + (at.piece ? ' in-piece' : '') + (seq.inGate && seq.inGate(g) ? ' in-gate' : '') + '" role="none" aria-hidden="true"><span>Add here</span></li>'
}

function addSheet(seq, g, at) {
  var head = '<div class="ins-top"><div class="ins-where"><h2 id="ins-title">Add a step</h2><p id="ins-spot">' + esc(spotWords(seq, g, at)) + '</p></div>' +
    '<button type="button" class="icon-btn ins-close" data-ui="insClose"' + named('Cancel adding') + ' title="Cancel (Esc)">' + icon('x') + '</button></div>'
  var open = '<section class="ins-open" role="dialog" aria-labelledby="ins-title" aria-describedby="ins-spot">' + head
  if (ui.ins.write) return open + writeBox(at) + '</section>'
  var q = (ui.ins.q || '').trim()
  var kits = state.kits || []
  var passes = passList(seq, g, at)
  var kit = kits.filter(function (k) { return k.id === ui.ins.kit })[0]
  var tab = q ? null : kit ? kit.id : passes ? PASSES_TAB : (kits[0] || {}).id
  var body = q ? filterList(at)
    : tab === PASSES_TAB ? passes
      : allList(seq, g, at, kit || kits[0])
  var any = /role="option"/.test(body)
  // Three zones that never change size or place: what to look for, the list, and writing your own.
  // The filter is a combobox over one listbox: the arrows light an option and a reader hears which
  return open + '<div class="ins-find"><span class="ins-filter">' + icon('search') +
    '<input type="text" role="combobox" aria-expanded="' + any + '" aria-autocomplete="list"' + (any ? ' aria-controls="ins-list" aria-activedescendant="ins-opt-' + (ui.ins.active || 0) + '"' : '') + ' data-keep="ins-q" data-ui-input="ins" autocomplete="off" placeholder="Filter" aria-label="Filter moves and checks"' + args(at) + ' value="' + esc(ui.ins.q || '') + '"></span>' +
    kitTabs(!!passes, tab) + '</div>' +
    // An empty filter says so in the listbox's place, since a listbox holds only options
    (any ? '<div id="ins-list" class="ins-list" data-shows="' + esc('list ' + (q || tab)) + '" role="listbox" aria-label="Moves and checks">' + body + '</div>' : '<p class="ins-list ins-none">Nothing matches</p>') +
    '<div class="ins-foot"><button type="button" class="btn" data-ui="insWrite">' + icon('pencil') + 'Write your own</button></div></section>'
}

// ---------- due steps, in the line ----------

var DUE_MAX = 2

// A due step's name for Not now: the same step for the same reason on the same work stays away, and
// new work or a new reason brings it back
export function dueKey(id, why, work) {
  return [id, why, work || ''].join('|')
}

// The steps the line is missing, by the spot each would run at. A step that's already waiting is
// never offered, and neither is one a waiting Pick reviews will bring
function dueSpots(seq) {
  // A lane on the pergola shows only what's lined up on it
  if (ui.isLaneList) return {}
  var line = state.line
  var spots = {}
  if (line.phase === 'done' || (line.work && line.work.state === 'next') || (!line.work && !line.forking)) return spots
  var waiting = line.steps.filter(function (x) { return x.state === 'next' })
  var has = function (text) { return waiting.some(function (x) { return x.text === text }) }
  var dueIds = (state.due || []).map(function (d) { return d.id })
  var at = []
  seq.forEach(function (e, g) { if (e.step && e.step.state === 'next' && e.step.kind === 'move' && !e.step.repairs) at.push(g) })
  if (!at.length) at.push(seq.length)
  var found = []
  at.forEach(function (g) {
    suggestionsAt(seq, g).forEach(function (s) {
      var id = s.move.id
      var pass = dueIds.indexOf(id) >= 0
      if (!s.why || id === 'fix' || has(s.move.text) || id === ui.dueTaken || found.some(function (f) { return f.hit.move.id === id })) return
      if ((pass || id === 'housekeeping') && has(PASSES_CHECK)) return
      var key = dueKey(id, s.why, line.work && line.work.label)
      if ((ui.notNow || []).indexOf(key) >= 0) return
      found.push({ g: g, hit: s, key: key, rank: pass && id !== 'housekeeping' ? 0 : 1 })
    })
  })
  // The passes the changed files call for come before the ones a move usually wants
  found.sort(function (a, b) { return a.rank - b.rank })
  found.slice(0, DUE_MAX).forEach(function (f) { spots[f.g] = (spots[f.g] || '') + dueRow(f, seq[f.g]) })
  return spots
}

// A due step where it would run: pressing it adds it right there
function dueRow(f, below) {
  var m = f.hit.move
  var before = below ? below.step.id : null
  var why = f.hit.why
  return '<li class="step is-due' + (below ? ' in-gate' : '') + '"><span class="marker" aria-hidden="true">' + iconFor(m) + '</span>' +
    '<button type="button" class="due-add" data-act="addMove"' + args({ kit: f.hit.kit.id, move: m.id, before: before, piece: null }) +
    named('Add ' + m.label + (below ? ' before ' + below.label : '') + '. ' + why) + explained(state.explain, m.text, m.label) + '>' +
    '<span class="label">' + esc(m.label) + '</span><span class="due-why">' + esc(why) + '</span></button>' +
    '<button type="button" class="icon-btn" data-ui="notNow"' + args({ key: f.key }) + named('Not now: ' + m.label) + ' title="Not now">' + icon('x') + '</button></li>'
}

// The thin spot between two rows: on hover a + opens the add sheet for that spot
function gap(seq, g, at) {
  if (ui.ins && ui.ins.key === gapKey(at)) return insertOpen(seq, g, at)
  var below = seq[g]
  var where = below ? 'before ' + below.label : at.ahead ? 'before the work' : 'at the end'
  return '<li class="ins-gap' + (seq.inGate && seq.inGate(g) ? ' in-gate' : '') + '" role="none" aria-hidden="true"><button type="button" class="ins-plus" tabindex="-1" data-ui="ins"' + args(spotArgs(at)) +
    named('Add here, ' + where) + ' title="Add here">' + icon('plus') + '</button></li>'
}

// The end of a group: an Add that always shows, one stop for the keyboard, opening the same sheet
function addEnd(seq, at, where) {
  if (ui.ins && ui.ins.key === gapKey(at)) return insertOpen(seq, seq.length, at)
  return '<li class="ins-end" role="none"><button type="button" class="add-step" data-ui="ins"' + args(spotArgs(at)) + named('Add a move or check ' + where) + '>' + icon('plus') + 'Add</button></li>'
}

// A group's rows with a spot before each waiting step and one at its end. Checks are numbered
// within the group; a stem runs through a spot inside a move's checks
function stemAt(seq) {
  return function (g) {
    var prev = seq[g - 1]
    return !!(seq[g] && prev && prev.step && prev.step.stem)
  }
}

function groupRows(seq, at, canEnd, spots) {
  var out = ''
  var n = 0
  seq.inGate = stemAt(seq)
  seq.forEach(function (e, g) {
    if (spots !== false && e.step && e.step.state === 'next') out += gap(seq, g, { piece: at.piece, before: e.step.id })
    if (e.work) out += e.html
    else {
      if (e.step.kind !== 'move') n++
      out += stepRow(e.step, n)
    }
  })
  if (canEnd) out += gap(seq, seq.length, { piece: at.piece, before: null, ahead: at.ahead })
  return out
}

function queueRows(line, picked) {
  var before = line.steps.filter(function (x) { return !x.piece && x.before })
  var after = line.steps.filter(function (x) { return !x.piece && !x.before })
  var w = line.work
  // Nothing goes in ahead of the work once it has started: it would never run
  var open = !!w && w.state === 'next'
  if (!line.pieces.length) {
    var workEntry = { work: true, edits: true, label: w ? w.label : 'The work', html: w ? workRow(w) : '' }
    var head = before.map(seqEntry)
    var seq = head.concat(w ? [workEntry] : [], after.map(seqEntry))
    // The moves before the work and the line after it, as one run so a spot knows the work is above
    var out = ''
    var aheadSeq = seq.slice(0, head.length)
    out += groupRows(aheadSeq, { piece: null, ahead: true }, open, open)
    if (w) out += workEntry.html
    var rest = seq.slice(head.length + (w ? 1 : 0))
    // Spots after the work read the whole line above them
    var full = seq
    var offset = head.length + (w ? 1 : 0)
    var n = 0
    full.inGate = stemAt(full)
    var due = dueSpots(full)
    rest.forEach(function (e, i) {
      var g = offset + i
      if (e.step.state === 'next') out += gap(full, g, { piece: null, before: e.step.id })
      out += due[g] || ''
      if (e.step.kind !== 'move') n++
      out += stepRow(e.step, n)
    })
    out += due[full.length] || ''
    out += addEnd(full, { piece: null, before: null }, 'at the end')
    return out
  }
  var rows = ''
  if (before.length) {
    var bseq = before.map(seqEntry)
    rows += groupRows(bseq, { piece: null, ahead: true }, false, !line.forking)
  }
  rows += line.pieces.map(function (p) {
    var pseq = [{ work: true, edits: true, label: p.label, html: '' }].concat(line.steps.filter(function (x) { return x.piece === p.id }).map(seqEntry))
    var out = pieceRow(p, picked === p.id)
    if (ui.slim && !rowIsOpen(p.id)) return out
    var n = 0
    pseq.inGate = stemAt(pseq)
    pseq.forEach(function (e, g) {
      if (e.work) return
      if (e.step.state === 'next') out += gap(pseq, g, { piece: p.id, before: e.step.id })
      if (e.step.kind !== 'move') n++
      out += stepRow(e.step, n)
    })
    if (takesChecks(p)) out += addEnd(pseq, { piece: p.id, before: null }, 'to piece ' + p.letter)
    return out
  }).join('')
  var mseq = line.pieces.map(function (p) { return { work: true, edits: true, label: p.label, html: '' } }).concat(after.map(seqEntry))
  var lead = line.pieces.length
  var m = 0
  var then = '<li class="queue-group" data-into=""><strong>Then</strong><span class="hint">Once every piece is in</span></li>'
  mseq.inGate = stemAt(mseq)
  var mdue = dueSpots(mseq)
  after.forEach(function (x, i) {
    if (x.state === 'next') then += gap(mseq, lead + i, { piece: null, before: x.id })
    then += mdue[lead + i] || ''
    if (x.kind !== 'move') m++
    then += stepRow(x, m)
  })
  then += mdue[mseq.length] || ''
  then += addEnd(mseq, { piece: null, before: null }, 'after every piece')
  return rows + then
}

export function checksView(s, ctx) {
  state = s
  sheet = ''
  ui = ctx.ui
  drafts = ctx.drafts
  var line = state.line
  var steps = line.steps
  var kits = state.kits || []
  // The toolkit picked, else the first with a starter set: one of the person's own can come first and have none
  var kit = kits.filter(function (k) { return k.id === ui.kit })[0] || kits.filter(function (k) { return k.checks.length })[0]
  var picked = ui.piece && line.pieces.some(function (p) { return p.id === ui.piece && takesChecks(p) }) ? ui.piece : null
  var any = steps.length || line.pieces.length || line.work
  var list = any
    ? '<div class="card"><ol class="steps' + (ui.ins ? ' is-adding' : '') + '" aria-describedby="queue-keys">' + queueRows(line, picked) + '</ol></div>'
    : '<div class="card"><ol class="steps">' + addEnd([], { piece: null, before: null }, 'to the line') + '</ol></div>'
  var clearable = (steps.length || line.pieces.length) && line.phase !== 'checks' && !line.forking
  var defaults = kit && kit.checks.length
    ? '<button class="link-btn" data-act="lineUp"' + args({ kit: kit.id }) + named('Add the defaults from ' + kit.label) + '>Add defaults</button>'
    : ''
  // The Work box shows until there's work, while pieces wait for its Start, and while something is typed
  // in it
  var idle = line.phase === 'work' && !line.forking && (line.pieces.length > 0 || !line.work || line.work.state === 'next')
  if (ui.slim) {
    return '<div class="slim">' + standing() + (idle || (drafts['work-draft'] || '').trim() ? workCard() : '') +
      '<section class="section" aria-label="Queue"><p class="sr-only" id="queue-keys">On a waiting step, press A to add a move or check before it.</p>' +
      (steps.length ? '' : '<div class="row-end queue-acts">' + defaults + '</div>') + list + '</section>' + strip() + sheet + '</div>'
  }
  // Work can't start while the checks run, so its box only stays for words already typed in it
  var hasBox = line.phase !== 'checks' || !!(drafts['work-draft'] || '').trim()
  // Under pieces that are out, more can still join them, so there it moves below what's running
  var isOut = line.phase === 'work' && line.forking && !(drafts['work-draft'] || '').trim()
  return standing() + (isOut || !hasBox ? '' : workCard()) +
    '<section class="section" aria-labelledby="queue-head"><div class="section-head"><h2 id="queue-head">Queue' + (steps.length ? ' <span class="chip" title="Up to ' + line.max + ' steps">' + steps.length + ' of ' + line.max + '</span>' : '') + '</h2>' +
    '<p class="sr-only" id="queue-keys">On a waiting step, press A to add a move or check before it.</p>' +
    '<div class="row-end queue-acts">' + defaults + (clearable ? '<button class="link-btn" data-act="clear">Clear all</button>' : '') + '</div></div>' + list + '</section>' + (isOut ? workCard() : '') + sheet
}

export function checksParts(state) {
  return { summary: state.summary, line: state.line, doing: state.doing, place: state.place, kits: state.kits, lanes: state.lanes, explain: state.explain, due: state.due, montage: state.montage, at: state.at, busy: state.busy }
}

// ---------- a line on the pergola's page ----------

var CHIP_MARK = { done: 'check', failed: 'x', found: 'flag', skipped: 'skip', run: 'play' }

// A step as a chip. Pressing it opens the step's own row under the line
function stepChip(x, isOpen) {
  var state = x.isFixing ? 'run' : x.finding ? 'found' : x.state
  var word = x.status || STATE_TEXT[x.state] || (x.hold ? 'Pauses before this' : 'Waiting')
  // What came of it: what a move made, what a check fixed, or why it never ran
  var note = !x.finding && x.state !== 'next' && x.state !== 'run' && x.verdict && x.verdict.note ? (x.state === 'skipped' ? 'Skipped: ' : '') + x.verdict.note : ''
  // The step that picks others by itself wears a spark after its name, and says what it does on hover
  var isAuto = x.text === PASSES_CHECK
  // A waiting step moves by dragging its chip. `data-side` keeps a step ahead of the work on its side
  var drag = x.state === 'next' ? ' draggable="true" data-drag="' + esc(x.id) + '" data-side="' + (x.before ? 'before' : 'after') + '"' : ''
  return '<button type="button" class="lane-step"' + drag + ' data-state="' + esc(state) + '" data-ui="rowOpen"' + args({ id: x.id }) + ' aria-expanded="' + isOpen + '"' + more(x.label, x.picks ? picksText(x) : note || word + (x.again ? '. The code changed after it last ran' : '') + (isAuto ? '. ' + x.sub : '')) + '>' +
    (CHIP_MARK[state] ? icon(CHIP_MARK[state]) : x.hold ? icon('hand') : '') + '<span>' + esc(cardName(x.label)) + '</span>' + (isAuto || x.again ? icon('spark') : '') + (note || x.picks ? icon('info') : '') + '<span class="sr-only">, ' + esc(x.picks ? x.picks.short : note || word) + '</span></button>'
}

function lanePlus(seq, g, at) {
  var here = ui.ins && ui.ins.key === gapKey(at)
  if (here) sheet = addSheet(seq, g, at)
  var below = seq[g]
  return '<button type="button" class="ins-plus lane-plus' + (below ? '' : ' at-end') + (here ? ' ins-here' : '') + '" data-ui="ins"' + args(spotArgs(at)) +
    named('Add ' + (below ? 'before ' + below.label : 'at the end')) + ' title="Add ' + (below ? 'here' : 'a step') + '">' + icon('plus') + '</button>'
}

// The same line in a narrow panel: the Work page's own slim rows, one under the other. Its rows carry
// what a check found and the presses about them, so only what has no row is left for the card
function laneRows(line) {
  Object.assign(ui, { inLane: false, isLaneList: true })
  var live = liveStep()
  var onRow = !!live && (live.state !== 'run' || state.summary.pageAction === 'next')
  var picked = ui.piece && line.pieces.some(function (p) { return p.id === ui.piece && takesChecks(p) }) ? ui.piece : null
  var any = line.steps.length || line.pieces.length || line.work
  return {
    list: '<ol class="steps' + (ui.ins ? ' is-adding' : '') + '" aria-label="Steps">' + (any ? queueRows(Object.assign({}, line, { steps: line.steps.filter(function (x) { return !x.pick }) }), picked) : addEnd([], { piece: null, before: null }, 'to the line')) + '</ol>',
    picker: picker(),
    row: '',
    acts: pressesOf(onRow, !!line.work && line.work.state === 'run'),
    sheet: sheet,
  }
}

// How a step that's over went, in place of its row
function laneResult(x) {
  if (x.picks) return '<div class="lane-result" data-state="done"><p><b>' + esc(cardName(x.label)) + '</b> ' + esc(x.picks.short) + '</p>' + picksList(x) + '</div>'
  var said = x.verdict && x.verdict.note
  return '<p class="lane-result" data-state="' + esc(x.state) + '"><b>' + esc(cardName(x.label)) + '</b> ' + esc((x.status || STATE_TEXT[x.state]) + (said ? ': ' + said : '')) + '</p>'
}

// One lane's line in parts: its chips, what a check found, its open step, its presses and the add sheet.
// The spots and the sheet are the Work page's own, so a step added here lands as it would there
export function laneParts(s, ctx) {
  state = s
  sheet = ''
  ui = Object.assign({}, ctx.ui, { slim: true, inLane: true })
  drafts = ctx.drafts
  var line = state.line
  if (ctx.ui.slim) return laneRows(line)
  // A review being picked is in the list under the line, so it's no chip as well
  var main = line.steps.filter(function (x) { return !x.piece && !x.pick })
  var w = line.work
  var seq = main.filter(function (x) { return x.before }).map(seqEntry)
    .concat(w || line.pieces.length || line.phase !== 'work' ? [{ work: true, edits: true, label: w ? w.label : 'The work', html: '' }] : [], main.filter(function (x) { return !x.before }).map(seqEntry))
  var out = line.phase === 'work' && line.forking ? line.pieces.map(function (p) { return p.state }) : []
  var workState = w ? w.state : out.indexOf('run') >= 0 ? 'run' : out.indexOf('failed') >= 0 ? 'failed' : line.phase === 'work' ? 'next' : 'done'
  // One piece is just the work
  var pieces = line.pieces.length > 1 ? line.pieces.filter(function (p) { return p.state === 'done' }).length + ' of ' + plural(line.pieces.length, 'piece') : ''
  // The row a person opened comes before one the line opened by itself
  var open = main.filter(function (x) { return x.id === ui.rowOpen })[0] || main.filter(function (x) { return rowIsOpen(x.id) })[0]
  // Each step is a cell in a grid, with the + for the spot after it behind it. The + ahead of the first
  // step is in that step's cell too, out in the card's margin
  var cells = []
  var first = ''
  seq.forEach(function (e, g) {
    if (e.work) {
      cells.push('<span class="lane-step" data-state="' + esc(workState) + '" title="' + esc(e.label) + '">' + (CHIP_MARK[workState] ? icon(CHIP_MARK[workState]) : '') + '<span>Work' + (pieces ? ' · ' + pieces : '') + '</span><span class="sr-only">, ' + esc(STATE_TEXT[workState] || 'Waiting') + '</span></span>')
      return
    }
    if (e.step.state === 'next' && (!e.step.before || workState === 'next')) {
      var plus = lanePlus(seq, g, { piece: null, before: e.step.id })
      if (g) cells[g - 1] += plus
      else first = plus.replace('lane-plus', 'lane-plus at-start')
    }
    cells.push(stepChip(e.step, e.step === open))
  })
  var end = lanePlus(seq, seq.length, { piece: null, before: null })
  if (cells.length) cells[cells.length - 1] += end
  else cells.push(end)
  cells[0] = first + cells[0]
  var chips = cells.map(function (c) { return '<li>' + c + '</li>' }).join('')
  var live = liveStep()
  return {
    chips: chips,
    picker: picker(),
    row: open && (open.state === 'done' || open.state === 'skipped') ? laneResult(open) : open ? '<ol class="steps">' + stepRow(open, main.indexOf(open) + 1) + '</ol>' : '',
    // An open row carries its own presses
    acts: open && live && open.id === live.id && open.state !== 'run' && !open.finding ? '' : pressesOf(false, false),
    sheet: sheet,
  }
}
