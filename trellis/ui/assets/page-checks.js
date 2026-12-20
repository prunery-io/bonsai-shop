// The Checks page: where the line stands, the queue, and adding a check.

import { args, esc, explained, field as draftField, icon, named, pickedKit, plural } from './dom.js'

// Set at the start of each view so the row builders below read them as they are now
var state, ui, drafts, mac

function field(key, attrs) {
  return draftField(drafts, key, attrs)
}

// Where the line stands: the stage, what's happening, the rail of every piece and check, and the
// one or two presses that move it on
function standing() {
  var s = state.summary
  var line = state.line
  var steps = line.steps
  var key = line.key
  var done = steps.filter(function (x) { return x.state === 'done' || x.state === 'skipped' }).length
  var phase = line.phase === 'checks' ? 'Checks' : line.phase === 'done' ? 'Done' : line.forking ? 'Pieces' : 'Work'
  var segs = '<i data-state="' + (line.phase === 'work' ? 'work' : 'done') + '"></i>' +
    line.pieces.concat(steps).map(function (x) { return '<i data-state="' + esc(x.state === 'held' ? 'next' : x.state) + '"></i>' }).join('')
  var acts = ''
  if (s.pageAction) acts += '<button class="btn btn-primary" data-act="act"' + args({ action: s.pageAction, lineKey: key }) + '>' + icon(s.pageAction === 'next' || s.pageAction === 'done' ? 'check' : 'play') + esc(s.pageLabel) + '</button>'
  if (s.action === 'done' && s.pageAction !== 'done' && !line.pieces.length) acts += '<button class="btn ' + (acts ? '' : 'btn-primary') + '" data-act="act"' + args({ action: 'done', lineKey: key }) + '>' + icon('check') + 'Done' + (steps.length ? ', run checks' : '') + '</button>'
  if (line.phase === 'checks' && !line.waiting) acts += '<button class="btn btn-quiet" data-act="pause"' + args({ lineKey: key }) + '>' + icon('pause') + 'Pause</button>'
  if (line.phase === 'checks' && line.current) acts += '<button class="btn btn-quiet" data-act="skip"' + args({ lineKey: key }) + '>' + icon('skip') + 'Skip</button>'
  return '<section class="standing card" data-tone="' + esc(s.tone) + '" aria-labelledby="standing-stage">' +
    '<div class="standing-row"><div class="standing-main">' +
    (phase !== s.stage ? '<p class="kicker">' + esc(phase) + '</p>' : '') +
    '<h1 id="standing-stage">' + esc(s.stage) + '</h1>' +
    '<p class="standing-note">' + esc(s.note) + '</p></div>' +
    (acts ? '<div class="standing-acts">' + acts + '</div>' : '') + '</div>' +
    (steps.length ? '<div class="rail-row"><div class="rail" aria-hidden="true">' + segs + '</div><span>' + done + ' of ' + steps.length + '</span></div>' : '') +
    '</section>'
}

// The work: what to do, and Start, or Add lane to run several at once. Lanes opens the lanes, and
// the ones picked go with the next piece added
function workCard() {
  var line = state.line
  var lanes = state.lanes || []
  var picked = ui.workLanes || []
  var open = !!(lanes.length && (ui.lanesOpen || picked.length))
  var linedUp = line.pieces.length > 0 && !line.forking
  var canLane = line.phase !== 'checks' && line.pieces.length < line.piecesMax
  var toggle = lanes.length && canLane
    ? '<button type="button" class="link-btn lanes-toggle" data-ui="lanesOpen" aria-expanded="' + open + '" aria-controls="work-lanes">' + icon(open ? 'up' : 'down') + 'Lanes</button>'
    : ''
  var chips = open && canLane
    ? '<div class="work-lanes" id="work-lanes" role="group" aria-label="Lanes">' + lanes.map(function (l) {
        var on = picked.indexOf(l.id) >= 0
        return '<button type="button" class="move-chip" data-ui="workLane"' + args({ lane: l.id }) + ' aria-pressed="' + on + '">' +
          (on ? icon('check') : '') + esc(l.label) + '</button>'
      }).join('') + '</div>'
    : ''
  return '<section class="section" aria-labelledby="work-head"><div class="section-head"><h2 id="work-head">Work' +
    (linedUp ? ' <span class="chip">' + plural(line.pieces.length, 'lane') + ' lined up</span>' : '') + '</h2></div>' +
    '<div class="card card-pad"><form class="composer" data-form="work">' +
    '<label class="label-sm" for="work-draft">What needs doing</label>' +
    '<textarea class="field" id="work-draft" data-keep="work-draft" rows="3" placeholder="Fix the cart total, or /command">' + esc(drafts['work-draft'] || '') + '</textarea>' +
    chips +
    '<div class="row-end work-acts">' + toggle +
    (canLane ? '<button class="btn" type="submit" name="how" value="lane">' + icon('branch') + 'Add lane</button>' : '') +
    '<button class="btn btn-primary" type="submit" name="how" value="start">' + icon('play') + (linedUp ? 'Start lanes' : 'Start') + '</button>' +
    '</div></form></div></section>'
}

// Every row has the same slots in the same places: the step's own option, pause before, move up,
// move down, then remove or the row's one action. A slot a row can't use holds its place empty
var SLOT = '<span class="icon-slot" aria-hidden="true"></span>'

// Where a row stands, in one column of its own so every row's status lines up
var STATE_TEXT = { done: 'Done', run: 'Running', failed: 'Failed', skipped: 'Skipped' }
var STATE_TONE = { run: 'info', failed: 'critical', held: 'warning' }

function stateCell(text, tone) {
  return '<span class="step-state"' + (tone ? ' data-tone="' + tone + '"' : '') + '>' + esc(text || '') + '</span>'
}

// The step's own option: its icon says which value it's on, and each press moves to the next
function featureSlot(x) {
  var f = x.feature
  if (!f) return SLOT
  return '<button class="icon-btn btn-toggle feature-cycle" data-act="feature"' + args({ id: x.id }) + ' data-on="' + !!f.on + '"' +
    (x.state === 'next' ? '' : ' disabled') + named(x.label + ': ' + f.label + '. ' + f.title) + ' title="' + esc(f.title) + '">' + icon(f.icon) + '</button>'
}

// A row's one wide action, sized to the three slots it stands in for
function wide(act, a, label, text) {
  return '<button class="btn btn-sm slot-wide" data-act="' + act + '"' + args(a) + named(label) + '>' + esc(text) + '</button>'
}

function holdSlot(act, id, on, label, title) {
  return '<button class="icon-btn btn-toggle" data-tone="warning" data-act="' + act + '"' + args({ id: id }) + ' aria-pressed="' + !!on + '"' + named('Pause before ' + label) + ' title="' + title + '">' + icon('hand') + '</button>'
}

function stepRow(x, i) {
  var mark = x.state === 'done' ? icon('check') : x.state === 'failed' ? icon('x') : String(i + 1)
  var next = x.state === 'next'
  var tools = featureSlot(x)
  tools += next ? holdSlot('hold', x.id, x.hold, x.label, 'Stop and wait for you before this check runs') : SLOT
  // A running check's one action takes the last three slots; a piece's agent marks its own done
  if (x.state === 'run') {
    tools += x.piece ? SLOT + SLOT + SLOT : wide('act', { action: 'next', lineKey: state.line.key }, 'Mark done: ' + x.label, 'Mark done')
  } else {
    tools += next ? '<button class="icon-btn" data-act="move"' + args({ id: x.id, by: -1 }) + (x.canMoveUp ? '' : ' disabled') + named('Move ' + x.label + ' up') + ' title="Move up">' + icon('up') + '</button>' : SLOT
    tools += next ? '<button class="icon-btn" data-act="move"' + args({ id: x.id, by: 1 }) + (x.canMoveDown ? '' : ' disabled') + named('Move ' + x.label + ' down') + ' title="Move down">' + icon('down') + '</button>' : SLOT
    tools += '<button class="icon-btn danger" data-act="remove"' + args({ id: x.id }) + named('Remove ' + x.label) + ' title="Remove">' + icon('trash') + '</button>'
  }
  var fills = x.blanks.length
    ? '<div class="fills">' + x.blanks.map(function (b) {
        var key = 'fill-' + x.id + '-' + b
        return '<div><label for="' + esc(key) + '">Fill in ' + esc(b) + '</label><form class="inline-form" data-form="fill"' + args({ id: x.id, blank: b }) + '>' +
          field(esc(key), ' id="' + esc(key) + '" autocomplete="off"') +
          '<button class="btn btn-sm btn-primary" type="submit"' + named('Set ' + b) + '>Set</button></form></div>'
      }).join('') + '</div>'
    : ''
  // A waiting check drags by its marker, within its group or into another piece
  var drag = next ? ' draggable="true" data-drag="' + esc(x.id) + '"' : ''
  return '<li class="step' + (x.piece ? ' in-piece' : '') + '" data-state="' + esc(x.state) + '" data-step="' + esc(x.id) + '" data-group="' + esc(x.piece || '') + '"' + drag + '>' +
    '<span class="marker' + (next ? ' grip' : '') + '" aria-hidden="true"' + (next ? ' title="Drag to move"' : '') + '>' + mark + '</span>' +
    '<div class="step-body"' + explained(state.explain, x.text, x.label) + '><div class="step-title"><span class="label">' + esc(x.label) + '</span>' + (x.piece ? '<span class="sr-only">, ' + esc(pieceName(x.piece)) + '</span>' : '') +
    (x.suggested ? '<span class="chip chip-sm">Suggested</span>' : '') + '</div>' +
    '<div class="step-sub"><span class="sub-kind">' + icon(x.command ? 'command' : 'prompt') + '</span><span class="sr-only">' + (x.command ? 'Command: ' : 'Prompt: ') + '</span>' + esc(x.sub) + '</div>' + fills + '</div>' +
    stateCell(STATE_TEXT[x.state], STATE_TONE[x.state]) +
    '<div class="step-tools">' + tools + '</div></li>'
}

// A piece's header row: pick it to send new checks its way. Same slots as a check
// A piece can still be picked to take new checks until it's done or skipped
function takesChecks(p) {
  return p.state !== 'done' && p.state !== 'skipped'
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
    ? '<button type="button" class="piece-pick" data-ui="piece"' + args({ id: p.id }) + ' aria-pressed="' + picked + '"' + named(name + ': ' + p.label + ', new checks go here') + '>' + '<span class="label">' + esc(p.label) + '</span></button>'
    : '<span class="label"><span class="sr-only">' + esc(name) + ': </span>' + esc(p.label) + '</span>'
  var said = p.error ? p.error + (p.report ? '. ' + p.report : '') : p.report
  // The lanes, then the prompt when it says more than the label
  var sub = [p.lanes, p.text !== p.label ? p.text : ''].filter(Boolean).join(' · ')
  // The piece new checks go to says so in words, not with a fill
  var here = picked ? '<span class="piece-here" aria-hidden="true">New checks go here</span>' : ''
  var into = takesChecks(p) ? ' data-into="' + esc(p.id) + '"' : ''
  return '<li class="step piece' + (picked ? ' picked' : '') + '" data-state="' + esc(p.state === 'held' ? 'next' : p.state) + '"' + into + '>' +
    '<span class="marker" aria-hidden="true">' + mark + '</span>' +
    '<div class="step-body"><div class="step-title">' + title + here + '</div>' +
    (sub ? '<div class="step-sub">' + esc(sub) + '</div>' : '') +
    (said ? '<div class="piece-report">' + esc(said) + '</div>' : '') + '</div>' +
    stateCell(p.status, STATE_TONE[p.state] || (waits ? 'warning' : '')) +
    '<div class="step-tools">' + tools + '</div></li>'
}

// Which piece a check rides with, for anyone who can't see the indent
function pieceName(id) {
  var p = state.line.pieces.filter(function (x) { return x.id === id })[0]
  return p ? 'Piece ' + p.letter : 'a piece'
}

function queueRows(line, picked) {
  if (!line.pieces.length) return line.steps.map(stepRow).join('')
  var rows = line.pieces.map(function (p) {
    return pieceRow(p, picked === p.id) + line.steps.filter(function (x) { return x.piece === p.id }).map(stepRow).join('')
  })
  var main = line.steps.filter(function (x) { return !x.piece })
  rows.push('<li class="queue-group" data-into=""><strong>Then</strong><span class="hint">Once every piece is in</span></li>' + main.map(stepRow).join(''))
  return rows.join('')
}

export function checksView(s, ctx) {
  state = s
  ui = ctx.ui
  drafts = ctx.drafts
  mac = ctx.mac
  var line = state.line
  var steps = line.steps
  var kit = pickedKit(state, ui)
  var picked = ui.piece && line.pieces.some(function (p) { return p.id === ui.piece && takesChecks(p) }) ? ui.piece : null
  var pickedPiece = line.pieces.filter(function (p) { return p.id === picked })[0]
  var queued = {}
  steps.forEach(function (x) { if (x.state === 'next' && (x.piece || null) === picked) queued[x.text] = true })
  var list = (steps.length || line.pieces.length
    ? '<div class="card"><ol class="steps">' + queueRows(line, picked) + '</ol></div>'
    : '<div class="empty"><span class="empty-icon">' + icon('steps') + '</span><strong>No checks lined up</strong>' +
      '<span>Add one below. They run one at a time after the work.</span></div>')
  var clearable = (steps.length || line.pieces.length) && line.phase !== 'checks' && !line.forking
  var into = line.pieces.length ? ' <span class="chip"><span class="sr-only">into </span>' + (pickedPiece ? 'Piece ' + esc(pickedPiece.letter) : 'Then') + '</span>' : ''

  var seg = state.kits.length > 1
    ? '<div class="seg" role="group" aria-label="Toolkit">' + state.kits.map(function (k) {
        return '<button type="button" data-ui="kit"' + args({ kit: k.id }) + ' aria-pressed="' + !!(kit && k.id === kit.id) + '">' + esc(k.label) + '</button>'
      }).join('') + '</div>'
    : ''
  var moves = kit
    ? '<div class="moves">' + kit.moves.map(function (m) {
        var on = queued[m.text]
        var label = m.label + (m.blanks.length ? '…' : '')
        return '<button type="button" class="move-chip" data-act="addMove"' + args({ kit: kit.id, move: m.id }) + explained(state.explain, m.text, m.label) +
          (on ? ' disabled' + named(m.label + ', in the queue') : named('Add ' + m.label)) + '>' +
          icon(on ? 'check' : 'plus') + esc(label) + '</button>'
      }).join('') + '</div>' +
      (kit.about ? '<p class="kit-about">' + esc(kit.about) + '</p>' : '') +
      (kit.checks.length ? '<div class="row-end"><span class="hint">' + plural(kit.checks.length, 'default check') + ' in ' + esc(kit.label) + '</span><button class="btn btn-sm" data-act="lineUp"' + args({ kit: kit.id }) + named('Add defaults from ' + kit.label) + '>' + icon('star') + 'Add defaults</button></div>' : '')
    : '<p class="hint">No toolkits yet. Create one on the Toolkits tab.</p>'

  var key = mac ? '⌘' : 'Ctrl'
  return standing() + workCard() +
    '<section class="section" aria-labelledby="queue-head"><div class="section-head"><h2 id="queue-head">Queue' + (steps.length ? ' <span class="chip" title="Up to ' + line.max + ' checks">' + steps.length + ' of ' + line.max + '</span>' : '') + '</h2>' +
    (clearable ? '<button class="link-btn" data-act="clear">Clear all</button>' : '') + '</div>' + list + '</section>' +
    '<section class="section" aria-labelledby="add-head"><div class="section-head"><h2 id="add-head">Add a check' + into + '</h2></div>' +
    '<div class="card card-pad"><form class="composer" data-form="add">' +
    '<label class="label-sm" for="draft">Check</label>' +
    '<textarea class="field" id="draft" data-keep="draft" rows="3" aria-describedby="draft-hint" placeholder="Run lint and the tests, or /code-review">' + esc(drafts.draft || '') + '</textarea>' +
    '<div class="row-end"><span class="hint" id="draft-hint">Plain words or a /command. {Blanks} get filled in before it runs. <kbd>' + key + '</kbd> <kbd>Enter</kbd> adds it.</span>' +
    '<button class="btn btn-primary" type="submit">' + icon('plus') + 'Add check</button></div></form>' +
    '<div class="section-head"><h2>From a toolkit</h2></div>' +
    seg + moves +
    '</div></section>'
}

export function checksParts(state) {
  return { summary: state.summary, line: state.line, kits: state.kits, lanes: state.lanes, explain: state.explain }
}
