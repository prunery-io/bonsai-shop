// The Work page: where the line stands, the Work box, and the line itself. A line is moves and
// checks in the order they run: a move changes something, a check looks, and the checks above a
// move are its checks. Anything is added where it should run, from the gap between two rows.

import { args, esc, explained, icon, named, plural } from './dom.js'

// Set at the start of each view so the row builders below read them as they are now
var state, ui, drafts

// Where the line stands: the stage, what's happening, the rail, and the one or two presses that
// move it on
function standing() {
  var s = state.summary
  var line = state.line
  var steps = line.steps
  var key = line.key
  var done = steps.filter(function (x) { return x.state === 'done' || x.state === 'skipped' }).length
  var phase = line.phase === 'checks' ? 'Checks' : line.phase === 'done' ? 'Done' : line.forking ? 'Pieces' : 'Work'
  var segs = '<i data-state="' + (line.phase === 'work' ? 'work' : 'done') + '"></i>' +
    line.pieces.concat(steps).map(function (x) { return '<i data-state="' + esc(x.state === 'held' ? 'next' : x.stem === 'fail' ? 'failed' : x.state) + '"></i>' }).join('')
  var acts = ''
  if (s.pageAction) acts += '<button class="btn btn-primary" data-act="act"' + args({ action: s.pageAction, lineKey: key }) + '>' + icon(s.pageAction === 'next' || s.pageAction === 'done' ? 'check' : s.pageAction === 'fix' ? 'refresh' : 'play') + esc(s.pageLabel) + '</button>'
  if (s.also) acts += '<button class="btn btn-quiet" data-act="act"' + args({ action: s.also, lineKey: key }) + '>' + esc(s.alsoLabel) + '</button>'
  if (s.action === 'done' && s.pageAction !== 'done' && !line.pieces.length) acts += '<button class="btn ' + (acts ? '' : 'btn-primary') + '" data-act="act"' + args({ action: 'done', lineKey: key }) + '>' + icon('check') + 'Done' + (steps.length ? ', run the line' : '') + '</button>'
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

// The work: what to do, and Start, or Add lane to run several at once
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

var MOVE_ICON = { branch: 'branch', worktree: 'copy', sync: 'refresh', commit: 'commit', push: 'share', pr: 'mr', fix: 'pencil', simplify: 'broom' }

function moveIcon(x) {
  var m = moveOfStep(x)
  return (m && MOVE_ICON[m.move.id]) || (x.edits ? 'pencil' : 'play')
}

// ---------- rows ----------

// Every row has the same slots in the same places: the step's own option, pause before, move up,
// move down, then remove or the row's one action. A slot a row can't use holds its place empty
var SLOT = '<span class="icon-slot" aria-hidden="true"></span>'

var STATE_TEXT = { done: 'Done', run: 'Running', failed: 'Failed', skipped: 'Skipped' }
var STATE_TONE = { run: 'info', failed: 'critical', held: 'warning' }

function stateCell(text, tone) {
  return '<span class="step-state"' + (tone ? ' data-tone="' + tone + '"' : '') + '>' + esc(text || '') + '</span>'
}

function featureSlot(x) {
  var f = x.feature
  if (!f) return SLOT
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
  var mark = move ? icon(moveIcon(x)) : x.state === 'done' && !(x.verdict && x.verdict.found) ? icon('check') : x.state === 'failed' || x.stem === 'fail' ? icon('x') : String(n)
  var tools = featureSlot(x)
  tools += next ? holdSlot('hold', x.id, x.hold, x.label, 'Stop and wait for you before this runs') : SLOT
  if (x.state === 'run') {
    tools += x.piece ? SLOT + SLOT + SLOT : wide('act', { action: 'next', lineKey: state.line.key }, 'Mark done: ' + x.label, 'Mark done')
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
    ? '<div class="verdict"' + (x.verdict.found && !x.fixed && !x.verdict.anyway ? ' data-tone="critical"' : '') + '>' + esc(x.verdict.note) + '</div>'
    : ''
  var status = x.status || STATE_TEXT[x.state] || ''
  var tone = x.blocked || x.stem === 'fail' ? 'critical' : STATE_TONE[x.state]
  var cls = 'step is-' + (move ? 'move' : 'check') + (x.piece ? ' in-piece' : '') + (x.stem ? ' in-gate gate-' + x.stem : '') + (x.fixed ? ' is-fixed' : '')
  var drag = next ? ' draggable="true" data-drag="' + esc(x.id) + '"' : ''
  var spot = next ? ' data-ins="' + esc(JSON.stringify(spotArgs({ piece: x.piece || null, before: x.id }))) + '"' : ''
  return '<li class="' + cls + '" data-state="' + esc(x.state) + '" data-step="' + esc(x.id) + '" data-group="' + esc(x.piece || '') + '"' + drag + spot + '>' +
    '<span class="marker' + (next ? ' grip' : '') + '" aria-hidden="true"' + (next ? ' title="Drag to move"' : '') + '>' + mark + '</span>' +
    '<div class="step-body"' + explained(state.explain, x.text, x.label) + '><div class="step-title"><span class="label">' + esc(x.label) + '</span>' +
    '<span class="sr-only">, ' + (move ? 'move' : 'check') + (x.piece ? ', ' + esc(pieceName(x.piece)) : '') + '</span>' +
    (x.recheck ? '<span class="chip chip-sm" data-tone="info">Recheck</span>' : '') +
    (x.suggested ? '<span class="chip chip-sm">Suggested</span>' : '') + '</div>' +
    (ui.textEdit && ui.textEdit.id === x.id && next ? textBox(x) : '<div class="step-sub"><span class="sub-kind">' + icon(x.command ? 'command' : 'prompt') + '</span><span class="sr-only">' + (x.command ? 'Command: ' : 'Prompt: ') + '</span>' + subOf(x, next) + '</div>') + verdict + '</div>' +
    stateCell(status, tone) +
    '<div class="step-tools">' + tools + '</div>' + fills + '</li>'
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
  var tools = w.state === 'run' ? SLOT + SLOT + wide('act', { action: 'done', lineKey: state.line.key }, 'Mark the work done', 'Done') : SLOT + SLOT + SLOT + SLOT + SLOT
  var spot = w.state === 'next' ? ' data-ins="' + esc(JSON.stringify(spotArgs({ piece: null, before: null, ahead: true }))) + '"' : ''
  return '<li class="step is-work" data-state="' + esc(w.state) + '"' + spot + '>' +
    '<span class="marker" aria-hidden="true">' + icon('pencil') + '</span>' +
    '<div class="step-body"><div class="step-title"><span class="label">' + esc(w.label) + '</span><span class="sr-only">, the work</span></div></div>' +
    stateCell(w.state === 'run' ? 'Running' : w.state === 'done' ? 'Done' : 'After ' + plural(state.line.steps.filter(function (s) { return s.before && s.state === 'next' }).length, 'move'), w.state === 'run' ? 'info' : '') +
    '<div class="step-tools">' + tools + '</div></li>'
}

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
    ? '<button type="button" class="piece-pick" data-ui="piece"' + args({ id: p.id }) + ' aria-pressed="' + picked + '"' + named(name + ': ' + p.label + ', defaults go here') + '>' + '<span class="label">' + esc(p.label) + '</span></button>'
    : '<span class="label"><span class="sr-only">' + esc(name) + ': </span>' + esc(p.label) + '</span>'
  var said = p.error ? p.error + (p.report ? '. ' + p.report : '') : p.report
  var sub = [p.lanes, p.text !== p.label ? p.text : ''].filter(Boolean).join(' · ')
  var here = picked ? '<span class="piece-here" aria-hidden="true">Defaults go here</span>' : ''
  var into = takesChecks(p) ? ' data-into="' + esc(p.id) + '"' : ''
  return '<li class="step piece lane-row' + (picked ? ' picked' : '') + '" data-state="' + esc(p.state === 'held' ? 'next' : p.state) + '"' + into + '>' +
    '<span class="marker" aria-hidden="true">' + mark + '</span>' +
    '<div class="step-body"><div class="step-title">' + title + here + '</div>' +
    (sub ? '<div class="step-sub">' + esc(sub) + '</div>' : '') +
    (said ? '<div class="piece-report">' + esc(said) + '</div>' : '') + '</div>' +
    stateCell(p.status, STATE_TONE[p.state] || (waits ? 'warning' : '')) +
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
  return { key: gapKey(at), before: at.before || null, piece: at.piece || null, ahead: at.ahead ? true : undefined }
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
    if (!hit || seen[hit.move.id] || out.length >= 4 || (below && below.step && below.step.text === hit.move.text)) return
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

function kindMark(m) {
  return m.kind === 'move'
    ? '<span class="ins-mark is-sq" aria-hidden="true">' + icon(MOVE_ICON[m.id] || 'play') + '</span>'
    : '<span class="ins-mark" aria-hidden="true"></span>'
}

// One pick in the add row. Every pick is a button that adds it at this spot
function pick(hit, at, why, i) {
  var m = hit.move
  var active = i === (ui.ins.active || 0)
  return '<li role="none"><button type="button" role="option" id="ins-opt-' + i + '" aria-selected="' + active + '" tabindex="-1" class="ins-sug' + (active ? ' active' : '') + '" data-act="addMove"' + args({ kit: hit.kit.id, move: m.id, before: at.before || null, piece: at.piece || null, ahead: at.ahead ? true : undefined }) +
    named('Add ' + m.label + (m.kind === 'move' ? ', move' : ', check') + (why ? ', ' + why : '')) + '>' + kindMark(m) +
    '<span class="ins-label">' + esc(m.label) + (m.blanks.length ? '…' : '') + '</span>' + (why ? '<span class="ins-why">' + esc(why) + '</span>' : '') + '</button></li>'
}

// The toolkit's whole list: checks on one side, moves on the other, each in the toolkit's groups.
// A step already above or right below says so, and stays pickable
function allList(seq, g, at) {
  var kits = state.kits || []
  var kit = kits.filter(function (k) { return k.id === ui.ins.kit })[0] || kits[0]
  if (!kit) return ''
  var above = seq.slice(0, g)
  var below = seq[g]
  var note = function (m) {
    if (below && below.step && below.step.text === m.text) return 'Right below'
    return above.some(function (e) { return e.step && e.step.text === m.text }) ? 'Ran above' : ''
  }
  var n = 0
  var column = function (kind, title) {
    var ms = kit.moves.filter(function (m) { return (m.kind === 'move') === (kind === 'move') && m.text !== '/trellis suggested' })
    if (!ms.length) return ''
    var groups = []
    ms.forEach(function (m) { if (groups.indexOf(m.group || 'More') < 0) groups.push(m.group || 'More') })
    return '<div><p class="ins-col" aria-hidden="true">' + title + '</p>' + groups.map(function (gr) {
      return '<p class="ins-group" aria-hidden="true">' + esc(gr) + '</p><ul class="ins-sugs" role="group" aria-label="' + esc(title + ', ' + gr) + '">' + ms.filter(function (m) { return (m.group || 'More') === gr }).map(function (m) {
        return pick({ kit: kit, move: m }, at, note(m), n++)
      }).join('') + '</ul>'
    }).join('') + '</div>'
  }
  var tabs = kits.length > 1
    ? '<div class="ins-kits" role="group" aria-label="Toolkit">' + kits.map(function (k) {
        return '<button type="button" data-ui="insKit"' + args({ kit: k.id }) + ' aria-pressed="' + (k.id === kit.id) + '">' + esc(k.label) + '</button>'
      }).join('') + '</div>'
    : ''
  return { tabs: tabs, list: '<div class="ins-cols">' + column('check', 'Checks') + column('move', 'Moves') + '</div>' }
}

// Typed words: matches from every toolkit, then the words themselves as a check
// The filter narrows every toolkit's moves and checks
function filterList(at) {
  var q = (ui.ins.q || '').trim().toLowerCase()
  // By name, or by the command a command move runs; a prompt's wording would match half the list
  var hits = allMoves().filter(function (x) { return x.move.text !== '/trellis suggested' && (x.move.label.toLowerCase().indexOf(q) >= 0 || (x.move.command || '').toLowerCase().indexOf(q) >= 0) }).slice(0, 8)
  var n = 0
  return {
    count: hits.length,
    html: hits.length ? '<ul class="ins-sugs" role="none">' + hits.map(function (h) { return pick(h, at, (state.kits || []).length > 1 ? h.kit.label : '', n++) }).join('') + '</ul>' : '',
  }
}

// The last option in every list: leave the picker and write a prompt or a /command of your own
function writeOption(i) {
  var on = i === (ui.ins.active || 0)
  return '<ul class="ins-sugs ins-write-opt" role="none"><li role="none"><button type="button" role="option" id="ins-opt-' + i + '" aria-selected="' + on + '" tabindex="-1" class="ins-sug' + (on ? ' active' : '') + '" data-ui="insWrite">' +
    '<span class="ins-mark is-sq" aria-hidden="true">' + icon('pencil') + '</span><span class="ins-label">Write your own…</span></button></li></ul>'
}

// Writing your own: a real box for a long prompt, then Cancel and Add under it as the Tones tab has them
function writeBox(at) {
  var key = 'ins-write'
  return '<form class="ins-writer" data-form="insWrite"' + args({ before: at.before || null, piece: at.piece || null, ahead: at.ahead ? true : undefined }) + '>' +
    '<label class="label-sm" for="ins-write">Prompt or /command</label>' +
    '<textarea class="field" id="ins-write" data-keep="' + key + '" rows="3" placeholder="Run lint and the tests, or /code-review">' + esc(drafts[key] || '') + '</textarea>' +
    '<div class="fill-acts"><button type="button" class="btn btn-sm btn-quiet" data-ui="insPick">Back to the list</button>' +
    '<button class="btn btn-sm btn-primary" type="submit">Add</button></div></form>'
}

function insertOpen(seq, g, at) {
  var close = '<button type="button" class="icon-btn ins-close" data-ui="insClose"' + named('Cancel adding') + ' title="Cancel (Esc)">' + icon('x') + '</button>'
  var cls = 'ins-open' + (seq.inGate && seq.inGate(g) ? ' in-gate' : '')
  if (ui.ins.write) return '<li class="' + cls + '"><div class="ins-box ins-box-write">' + writeBox(at) + close + '</div></li>'
  var q = (ui.ins.q || '').trim()
  var tabs = ''
  var body
  var count
  // With nothing due at this spot, the whole toolkit shows from the start
  var sugs = q || ui.ins.all ? [] : suggestionsAt(seq, g)
  var whole = !q && (ui.ins.all || !sugs.length)
  if (q) {
    var f = filterList(at)
    body = f.html
    count = f.count
  } else if (whole) {
    var all = allList(seq, g, at)
    tabs = all.tabs
    body = all.list
    count = (body.match(/role="option"/g) || []).length
  } else {
    body = '<ul class="ins-sugs" role="none">' + sugs.map(function (s, i) { return pick(s, at, s.why, i) }).join('') + '</ul>'
    count = sugs.length
  }
  body += writeOption(count)
  // The filter is a combobox over one listbox: the arrows light an option and a reader hears which
  return '<li class="' + cls + '">' +
    '<div class="ins-box"><div class="ins-top"><span class="ins-filter">' + icon('search') +
    '<input type="text" role="combobox" aria-expanded="true" aria-controls="ins-list" aria-autocomplete="list" aria-activedescendant="ins-opt-' + (ui.ins.active || 0) + '" data-keep="ins-q" data-ui-input="ins" autocomplete="off" placeholder="Filter" aria-label="Filter moves and checks"' + args(at) + ' value="' + esc(ui.ins.q || '') + '"></span>' +
    close + '</div>' +
    tabs +
    // A listbox holds only options, so an empty filter says so beside it
    (q && !count ? '<p class="ins-none">Nothing matches</p>' : '') +
    '<div id="ins-list" role="listbox" aria-label="Moves and checks">' + body + '</div>' +
    (q || (whole && !ui.ins.all) ? '' : '<button type="button" class="link-btn ins-all" data-ui="insAll">' + (ui.ins.all ? 'Fewer' : 'All moves and checks') + '</button>') +
    '</div></li>'
}

// The thin spot between two rows: on hover or focus a + opens the add row right there
function gap(seq, g, at) {
  if (ui.ins && ui.ins.key === gapKey(at)) return insertOpen(seq, g, at)
  var below = seq[g]
  var where = below ? 'before ' + below.label : at.ahead ? 'before the work' : 'at the end'
  return '<li class="ins-gap' + (seq.inGate && seq.inGate(g) ? ' in-gate' : '') + '" role="none" aria-hidden="true"><button type="button" class="ins-plus" tabindex="-1" data-ui="ins"' + args(spotArgs(at)) +
    named('Add here, ' + where) + ' title="Add here">' + icon('plus') + '</button></li>'
}

// The end of a group: an Add that always shows, one stop for the keyboard, opening the same row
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
    rest.forEach(function (e, i) {
      var g = offset + i
      if (e.step.state === 'next') out += gap(full, g, { piece: null, before: e.step.id })
      if (e.step.kind !== 'move') n++
      out += stepRow(e.step, n)
    })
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
  after.forEach(function (x, i) {
    if (x.state === 'next') then += gap(mseq, lead + i, { piece: null, before: x.id })
    if (x.kind !== 'move') m++
    then += stepRow(x, m)
  })
  then += addEnd(mseq, { piece: null, before: null }, 'after every piece')
  return rows + then
}

export function checksView(s, ctx) {
  state = s
  ui = ctx.ui
  drafts = ctx.drafts
  var line = state.line
  var steps = line.steps
  var kits = state.kits || []
  var kit = kits.filter(function (k) { return k.id === ui.kit })[0] || kits[0]
  var picked = ui.piece && line.pieces.some(function (p) { return p.id === ui.piece && takesChecks(p) }) ? ui.piece : null
  var any = steps.length || line.pieces.length || line.work
  var list = any
    ? '<div class="card"><ol class="steps" aria-describedby="queue-keys">' + queueRows(line, picked) + '</ol></div>'
    : '<div class="card"><ol class="steps">' + addEnd([], { piece: null, before: null }, 'to the line') + '</ol></div>'
  var clearable = (steps.length || line.pieces.length) && line.phase !== 'checks' && !line.forking
  var defaults = kit && kit.checks.length
    ? '<button class="link-btn" data-act="lineUp"' + args({ kit: kit.id }) + named('Add the defaults from ' + kit.label) + '>Add defaults</button>'
    : ''
  return standing() + workCard() +
    '<section class="section" aria-labelledby="queue-head"><div class="section-head"><h2 id="queue-head">Queue' + (steps.length ? ' <span class="chip" title="Up to ' + line.max + ' steps">' + steps.length + ' of ' + line.max + '</span>' : '') + '</h2>' +
    '<p class="sr-only" id="queue-keys">On a waiting step, press A to add a move or check before it.</p>' +
    '<div class="row-end queue-acts">' + defaults + (clearable ? '<button class="link-btn" data-act="clear">Clear all</button>' : '') + '</div></div>' + list + '</section>'
}

export function checksParts(state) {
  return { summary: state.summary, line: state.line, kits: state.kits, lanes: state.lanes, explain: state.explain, due: state.due }
}
