// The Pergola page: every lane's line, with the presses its own Work page has. A press inside a lane's
// card goes to that lane, which app.js reads off the card's `data-lane`.

import { ago, args, esc, icon, ifCut, more, named, plural } from './dom.js'
import { doingIn, isWorking, needsYou, statusOf, tendState } from './lane-status.js'
import { laneParts } from './page-checks.js'

// The ways to tend a lane, with what its box asks for. The ones that say enough alone can go empty
var TENDS = [
  { kind: 'answer', label: 'Answer', hint: 'What it needs to know' },
  { kind: 'encourage', label: 'Encourage', hint: 'What went well, or why it can do this' },
  { kind: 'ask', label: 'Ask', hint: 'Do you know what went wrong?', isAlone: true },
  { kind: 'bonk', label: 'Bonk', hint: 'What it did, and the next move' },
  { kind: 'strike', label: 'Strike', hint: 'What it did, and what that cost' },
  { kind: 'quest', label: 'Side quest', hint: 'The problem, and what to bring back' },
  { kind: 'handoff', label: 'Hand off', hint: 'Time to hand this off', isAlone: true },
]
export function tendOf(kind) {
  return TENDS.filter(function (t) { return t.kind === kind })[0] || TENDS[1]
}

// How many letters are left before a note's box starts counting them
var NEAR_MAX = 80
// How close a note is to the most it can hold, counted the way it's sent. Quiet until it's near
export function noteRoom(text, max) {
  var left = max - text.replace(/\s+/g, ' ').trim().length
  if (left > NEAR_MAX) return { level: '', words: '' }
  if (left > 0) return { level: 'near', words: left + ' left' }
  return left === 0 ? { level: 'full', words: 'At the limit' } : { level: 'over', words: -left + ' over the limit' }
}

function tendTray(lane, ctx, max) {
  var picked = tendOf(ctx.ui.tend.kind)
  var key = 'tend-' + lane.id
  var draft = ctx.drafts[key] || ''
  var room = noteRoom(draft, max)
  var isOver = room.level === 'over'
  var empty = ctx.ui.tend.isEmpty && !picked.isAlone && !draft.trim()
  return '<form class="lane-tend" data-form="laneTend"' + args({ lane: lane.id }) + '>' +
    // Seven of them don't fit a narrow card's row, so there they're one menu that's always a row high
    (ctx.ui.slim
      ? '<select class="field tend-pick" data-keep="' + esc('kind-' + lane.id) + '" data-change="tendKind"' + named('Tend ' + lane.title) + '>' + TENDS.map(function (t) {
        return '<option value="' + t.kind + '"' + (t === picked ? ' selected' : '') + '>' + t.label + '</option>'
      }).join('') + '</select>'
      : '<div class="tend-kinds" role="group"' + named('Tend ' + lane.title) + '>' + TENDS.map(function (t) {
        return '<button type="button" class="tend-kind" data-ui="tendKind"' + args({ lane: lane.id, kind: t.kind }) + ' aria-pressed="' + (t === picked) + '">' + t.label + '</button>'
      }).join('') + '</div>') +
    '<div class="tend-label"><label class="label-sm" for="' + esc(key) + '">' + esc(picked.hint) + '</label><span class="note-room" id="tend-room" data-level="' + room.level + '">' + room.words + '</span></div>' +
    '<div class="inline-form"><textarea class="field" rows="1" data-enter-sends data-keep="' + esc(key) + '" id="' + esc(key) + '" data-note-max="' + max + '" aria-describedby="tend-room' + (empty ? ' tend-error' : '') + '"' + (empty || isOver ? ' aria-invalid="true"' : '') + '>' + esc(draft) + '</textarea>' +
    '<button type="submit" class="btn btn-primary"' + (isOver ? ' disabled' : '') + '>Send</button></div>' +
    (empty ? '<p class="form-error" id="tend-error">Write a note first</p>' : '') + '</form>'
}

// What there is to know about a lane, each fact under its own name and always in this order. A value's height
// never follows its words: what doesn't fit shows on hover
function fact(name, value, tone) {
  return '<div class="fact"' + (tone ? ' data-tone="' + tone + '"' : '') + '><dt>' + name + '</dt><dd>' + value + '</dd></div>'
}

function agoOf(time) {
  if (!time) return ''
  var at = new Date(time).toISOString()
  return '<span class="fact-ago" data-ago="' + esc(at) + '">' + esc(ago(at)) + '</span>'
}

// Words cut to one line. The whole of them shows on hover
function words(label, text) {
  return '<span class="fact-words" data-focus="' + esc(label) + '" tabindex="0"' + ifCut(label, text) + '>' + esc(text) + '</span>'
}

function quiet(text) {
  return '<span class="fact-words is-quiet">' + text + '</span>'
}

// A session still on an older Trellis sends its updates another way, and those are left out
function toldBy(lane) {
  return ((lane.line && lane.line.updates) || []).filter(function (u) { return Array.isArray(u.points) })
}

// The mark beside an update, so the ones that matter stand out on the way down. The rest only get a dot
var MOODS = { checkpoint: ['star', 'Checkpoint'], good: ['check', 'Went well'], snag: ['flag', 'Snag'], tend: ['prompt', 'Note'], finding: ['search', 'Finding'] }
// The same marks pick what the list shows. Work steps and snags start out hidden, since the lane
// is already on them
var SIFTS = [['tend', 'Notes to it'], ['checkpoint', 'Checkpoints'], ['finding', 'Findings'], ['snag', 'Snags'], ['good', 'Went well'], ['', 'Work steps']]
export var SIFT_START = 'tend checkpoint finding good'
function moodOf(u) {
  return MOODS[u.mood] ? u.mood : ''
}

function sifter(lane, told, isShown) {
  return '<div class="sift" role="group"' + named('Show from ' + lane.title) + '>' + SIFTS.map(function (s) {
    var n = told.filter(function (u) { return moodOf(u) === s[0] }).length
    return '<button type="button" class="sift-by" data-ui="sift"' + args({ lane: lane.id, mood: s[0] }) + ' data-mood="' + s[0] + '" aria-pressed="' + isShown(s[0]) + '"' + named(s[1] + ', ' + n) + ' title="' + s[1] + '">' +
      '<span class="mood">' + (MOODS[s[0]] ? icon(MOODS[s[0]][0]) : '') + '</span><span>' + n + '</span></button>'
  }).join('') + '</div>'
}

// A note it was sent, in the words it was sent in, with where it got to under it
function tendRow(t) {
  var got = tendState(t)
  return '<li data-mood="tend"><span class="mood">' + icon('prompt') + '<span class="sr-only">Note: </span></span><div class="said"><p><span class="tend-by">' + (t.isPerson ? 'You' : 'Pergola') + '</span> ' + esc(t.note || (t.kind === 'clear' ? 'Took a strike back' : tendOf(t.kind).hint)) + '</p>' +
    '<div class="tend-got" data-state="' + got.state + '">' + (got.state === 'sent' ? '' : icon('check')) + '<span>' + esc(got.words) + '</span></div></div>' + agoOf(t.at) + '</li>'
}

// What it said lately, a line and a few points each, under the whole of anything it's asking. Whatever's longer
// is in the session itself
function details(lane, asks, sift) {
  var told = toldBy(lane).concat((lane.tends || []).map(function (t) { return { mood: 'tend', at: t.at, tend: t } })).sort(function (a, b) { return b.at - a.at })
  // With nothing picked there's nothing to narrow it by, so it's all there
  var isShown = function (mood) { return sift.split(' ').indexOf(mood || 'step') >= 0 }
  var rows = told.filter(function (u) { return !sift || isShown(moodOf(u)) }).map(function (u) {
    if (u.tend) return tendRow(u.tend)
    // Every update has a headline, so one with no status opens with its first point
    var points = u.status ? u.points : u.points.slice(1)
    var head = [u.piece, u.status || u.points[0]].filter(Boolean).join(': ')
    var mood = MOODS[u.mood]
    return '<li data-mood="' + moodOf(u) + '"><span class="mood">' + (mood ? icon(mood[0]) + '<span class="sr-only">' + mood[1] + ': </span>' : '') + '</span><div class="said">' + (head ? '<p>' + esc(head) + '</p>' : '') +
      (points.length ? '<ul class="points">' + points.map(function (p) { return '<li>' + esc(p) + '</li>' }).join('') + '</ul>' : '') + '</div>' + agoOf(u.at) + '</li>'
  }).join('')
  return '<div class="told">' + sifter(lane, told, isShown) +
    '<ol class="earlier" data-focus="earlier" data-shows="' + esc('earlier ' + lane.id) + '" tabindex="0" aria-label="' + esc('What ' + lane.title + ' said') + '">' +
    (asks ? '<li data-tone="warning"><span class="mood">' + icon('flag') + '</span><div class="said"><p>Asks</p><div class="points">' + esc(asks) + '</div></div>' + agoOf(lane.said.at) + '</li>' : '') +
    (rows || (asks ? '' : '<li class="told-none">Nothing of that kind yet</li>')) + '</ol></div>'
}

function hasMore(lane) {
  return !!(toldBy(lane).length || (lane.tends || []).length)
}

// What stopped the line, when it's a check's question or a step that didn't go through
function heldBy(lane) {
  var line = lane.line && lane.line.line
  if (!line || isWorking(lane)) return null
  var said = function (test) { return line.steps.filter(function (x) { return !x.piece && test(x) && x.verdict && x.verdict.note }) }
  var open = line.waiting === 'found' ? said(function (x) { return x.finding }) : []
  var newest = toldBy(lane).filter(function (u) { return u.mood === 'finding' })[0]
  if (open.length) return { name: 'Asks', text: open[0].verdict.note + (open.length > 1 ? ', and ' + (open.length - 1) + ' more under Findings' : ''), at: newest && newest.at }
  var stuck = line.waiting === 'failed' ? said(function (x) { return x.state === 'failed' })[0] : null
  return stuck ? { name: 'Now', text: stuck.verdict.note, at: 0 } : null
}

var DOING_MARK = { done: 'check', failed: 'x', run: 'play', held: 'hand' }
// Where it stands, in a few words. Only pieces go by name: the card's title already says what a lane by
// itself is on. A question takes the same place, so a card never changes size when one comes in
function now(lane, isOpen, asks, isSlim) {
  var jobs = doingIn(lane)
  var isSplit = !!lane.line && lane.line.line.phase === 'work' && lane.line.line.forking
  var side = asks || hasMore(lane) ? '<button type="button" class="link-btn" data-ui="earlier"' + args({ lane: lane.id }) + ' aria-expanded="' + isOpen + '"' + named((isOpen ? 'Less' : 'More') + ' from ' + lane.title) + '>' + (isOpen ? 'Less' : 'More') + '</button>' : ''
  var row = function (words, at) { return '<div class="fact-job is-main">' + words + '<span class="fact-side">' + agoOf(at) + side + '</span></div>' }
  // Whole in what More opens, so it needs no hover of its own
  if (asks) return fact('Asks', row('<span class="fact-words">' + esc(asks) + '</span>', lane.said.at), 'warning')
  var held = heldBy(lane)
  if (held) return fact(held.name, row(words(held.name, held.text), held.at), held.name === 'Asks' ? 'warning' : '')
  if (!jobs.length) return fact('Now', row(quiet('Nothing running')))
  // The steps under a narrow card list the pieces with what each is doing, so here they're only counted
  if (isSplit && isSlim) {
    var out = jobs.filter(function (d) { return d.state === 'run' }).length
    return fact('Now', row(words('Now', out + ' of ' + plural(jobs.length, 'piece') + ' working')))
  }
  return fact('Now', jobs.map(function (d, i) {
    // What it ran last is still worth seeing, as long as it doesn't pass for what's running
    var isOver = d.state === 'next' && !d.status && !d.isSaid && !!d.act
    var act = d.status || (isOver ? 'Nothing running. Last: ' + d.act : d.act)
    return '<div class="fact-job' + (isSplit ? '' : ' is-main') + '" data-state="' + esc(d.state) + '"' + '>' + (d.tend ? icon('prompt') : DOING_MARK[d.state] ? icon(DOING_MARK[d.state]) : '') +
      (isSplit ? '<span class="fact-name">' + esc(d.label) + '</span>' : '') + (act ? words(isSplit ? d.label : 'Now', act) : '<span class="fact-words"></span>') +
      '<span class="fact-side">' + agoOf(d.at) + (i === jobs.length - 1 ? side : '') + '</span></div>'
  }).join(''))
}

// Whether the work is still on its win, or the win just moved
var TRACKS = { on: ['check', 'On track'], updated: ['spark', 'Updated'], iffy: ['flag', 'Iffy'] }
function track(at) {
  var t = at && TRACKS[at.state]
  return t ? '<span class="win-track" data-state="' + at.state + '"' + (at.why ? ' data-focus="track" tabindex="0"' + more(t[1], at.why) : '') + '>' + icon(t[0]) + t[1] + '</span>' : ''
}

function facts(lane, isOpen, isSlim, sift) {
  var asks = lane.said && lane.said.needs ? lane.said.note : ''
  return '<dl class="lane-facts">' +
    fact('Win', '<div class="fact-win">' + (lane.win ? words('Win', lane.win) + track(lane.track) : quiet('Not said yet')) + '</div>') +
    now(lane, isOpen, asks, isSlim) + '</dl>' + (isOpen && (asks || hasMore(lane)) ? details(lane, asks, sift) : '')
}

// A lane's name. Double-clicking it, or F2 on it, turns it into a box to type another
function title(lane, ctx) {
  if (ctx.ui.naming !== lane.id) return '<h2 class="lane-title" data-focus="title" tabindex="0" aria-describedby="rename-hint"' + ifCut('Lane', lane.title) + '>' + esc(lane.title) + '</h2>'
  return '<h2 class="lane-title"><form data-form="laneName"' + args({ lane: lane.id }) + '><input class="lane-rename" data-keep="' + esc('name-' + lane.id) + '" maxlength="120" value="' + esc(ctx.drafts['name-' + lane.id] ?? lane.title) + '"' + named('Name for ' + lane.title) + '></form></h2>'
}

function laneCard(lane, ctx, noteMax) {
  var ui = ctx.ui
  var mine = ui.at === lane.id
  // What's open belongs to the lane it was opened in, so every other card draws closed
  var own = mine ? ui : Object.assign({}, ui, { ins: null, rowOpen: null, fillEdit: null, textEdit: null, piece: null })
  // Its session is finished with the job, so what's left is somebody new
  var isGone = lane.away || !!lane.handoff || lane.isStarting
  var asked = !!lane.said && lane.said.needs
  var isTending = !isGone && !!ui.tend && ui.tend.lane === lane.id
  var parts = lane.line && !isGone ? laneParts(lane.line, { ui: own, drafts: ctx.drafts }) : null
  var asks = lane.status === 'waiting' && !lane.away
  var open = lane.desktopId
    ? '<button type="button" class="btn btn-sm' + (asks ? ' btn-primary' : '') + '" data-act="laneOpen"' + args({ lane: lane.id }) + named('Open ' + lane.title) + '>Open</button>'
    : '<span></span>'
  // The folder the work is in, which isn't always the one the session opened in
  var away = lane.line && lane.line.place && lane.line.place.away
  return '<section class="card lane-card" data-lane="' + esc(lane.id) + '" data-needs="' + needsYou(lane) + '" data-working="' + isWorking(lane) + '" aria-label="' + esc(lane.title) + '">' +
    '<div class="lane-head"><div class="lane-name">' + title(lane, ctx) + '<span class="lane-folder"' + (away ? ' data-focus="folder" tabindex="0"' + more('Where the work is', away.root) : ifCut('Folder', placeOf({ folder: lane.folder, where: lane.where }))) + '>' + place({ folder: away ? away.name : lane.folder, where: lane.where }) + '</span></div>' +
    '<span class="lane-status"' + ifCut(lane.title, statusOf(lane)) + '>' + esc(statusOf(lane)) + '</span>' + open +
    (lane.isStarting ? '<span></span>' : isGone
      ? '<button type="button" class="btn btn-sm btn-primary" data-act="laneFresh"' + args({ lane: lane.id }) + named('Start a fresh lane for ' + lane.title) + '>Start fresh</button>'
      : '<button type="button" class="btn btn-sm" data-ui="tend"' + args({ lane: lane.id }) + ' data-kind="' + (asked ? 'answer' : 'encourage') + '" aria-expanded="' + isTending + '"' + named((asked ? 'Answer ' : 'Tend ') + lane.title) + '>' + (asked ? 'Answer' : 'Tend') + '</button>') +
    '<button type="button" class="icon-btn" data-act="laneDrop"' + args({ lane: lane.id }) + named('Take ' + lane.title + ' off') + ' title="Take off the pergola">' + icon('x') + '</button></div>' +
    facts(lane, ui.earlier === lane.id, ui.slim, ui.sift) +
    // A lane started with nobody there runs in the background, and this is the way into it
    (lane.attach && !lane.desktopId ? '<p class="lane-attach">Open it in a terminal: <code>claude attach ' + esc(lane.attach) + '</code></p>' : '') +
    (isTending ? tendTray(lane, ctx, noteMax) : '') +
    (parts
      ? (parts.list ? '<div class="lane-list slim">' + parts.list + '</div>' : '<ol class="lane-line" aria-label="Steps">' + parts.chips + '</ol>') +
        (parts.row ? '<div class="lane-row slim">' + parts.row + '</div>' : '') +
        // Desktop's own question comes first, and only that session can answer it
        (asks ? '' : parts.picker) + '<div class="lane-acts">' + (asks ? '' : parts.acts) + '</div>' + parts.sheet
      : '') +
    '</section>'
}

var WHERE = { desktop: 'Desktop', terminal: 'Terminal', background: 'Background' }
// A session's folder, and where it's running when it said
function placeOf(s) {
  return [s.folder, WHERE[s.where]].filter(Boolean).join(' · ')
}
// The same, with an icon for where. It goes first, so a long folder never pushes it out of sight
var WHERE_ICON = { desktop: 'monitor', terminal: 'command' }
function place(s) {
  if (!WHERE_ICON[s.where]) return esc(placeOf(s))
  return '<span class="lane-where" title="' + WHERE[s.where] + '">' + icon(WHERE_ICON[s.where]) + '<span class="sr-only">' + WHERE[s.where] + ', </span></span>' + esc(s.folder)
}

function adder(pergola) {
  if (pergola.lanes.length >= pergola.max) return ''
  var rows = pergola.open.map(function (s) {
    return '<li><button type="button" class="lane-pick" data-act="laneAdd"' + args({ lane: s.id }) + named('Add ' + s.title + ', ' + placeOf(s)) + '>' + icon('plus') + '<span class="lane-pick-name">' + esc(s.title) + '</span><span class="lane-folder">' + place(s) + '</span></button></li>'
  }).join('')
  return '<section class="section lanes-add" aria-labelledby="lanes-add"><div class="section-head"><h2 id="lanes-add" tabindex="-1">Add a lane <span class="chip">' + pergola.lanes.length + ' of ' + pergola.max + '</span></h2></div>' +
    (rows ? '<ul class="card lane-picks">' + rows + '</ul>' : '<p class="lanes-none">Open another session with Trellis and it shows up here.</p>') + '</section>'
}

export function pergolaView(state, ctx) {
  var pergola = state.pergola || { lanes: [], open: [], max: 0 }
  return '<h1 class="sr-only">Pergola</h1><p class="sr-only" id="rename-hint">Press F2 to rename</p><div class="lanes">' + pergola.lanes.map(function (l) { return laneCard(l, ctx, pergola.noteMax || 600) }).join('') + '</div>' + adder(pergola)
}

export function pergolaParts(state) {
  return state.pergola || null
}
