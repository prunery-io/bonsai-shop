// The Pergola page: every lane's line, with the presses its own Work page has. A press inside a lane's
// card goes to that lane, which app.js reads off the card's `data-lane`.

import { args, esc, icon, named } from './dom.js'
import { needsYou, statusOf } from './lane-status.js'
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
    '<div class="tend-kinds" role="group"' + named('Tend ' + lane.title) + '>' + TENDS.map(function (t) {
      return '<button type="button" class="tend-kind" data-ui="tendKind"' + args({ lane: lane.id, kind: t.kind }) + ' aria-pressed="' + (t === picked) + '">' + t.label + '</button>'
    }).join('') + '</div>' +
    '<div class="tend-label"><label class="label-sm" for="' + esc(key) + '">' + esc(picked.hint) + '</label><span class="note-room" id="tend-room" data-level="' + room.level + '">' + room.words + '</span></div>' +
    '<div class="inline-form"><textarea class="field" rows="1" data-enter-sends data-keep="' + esc(key) + '" id="' + esc(key) + '" data-note-max="' + max + '" aria-describedby="tend-room' + (empty ? ' tend-error' : '') + '"' + (empty || isOver ? ' aria-invalid="true"' : '') + '>' + esc(draft) + '</textarea>' +
    '<button type="submit" class="btn btn-primary"' + (isOver ? ' disabled' : '') + '>Send</button></div>' +
    (empty ? '<p class="form-error" id="tend-error">Write a note first</p>' : '') + '</form>'
}

function said(lane) {
  if (!lane.said || !lane.said.note) return ''
  return '<p class="lane-said" data-needs="' + !!lane.said.needs + '">' + icon('prompt') + '<span>' + esc(lane.said.note) + '</span></p>'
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
  return '<section class="card lane-card" data-lane="' + esc(lane.id) + '" data-needs="' + needsYou(lane) + '" aria-label="' + esc(lane.title) + '">' +
    '<div class="lane-head"><div class="lane-name"><h2>' + esc(lane.title) + '</h2><span class="lane-folder">' + esc(lane.folder) + '</span></div>' +
    '<span class="lane-status">' + esc(statusOf(lane)) + '</span>' + open +
    (lane.isStarting ? '<span></span>' : isGone
      ? '<button type="button" class="btn btn-sm btn-primary" data-act="laneFresh"' + args({ lane: lane.id }) + named('Start a fresh lane for ' + lane.title) + '>Start fresh</button>'
      : '<button type="button" class="btn btn-sm" data-ui="tend"' + args({ lane: lane.id }) + ' data-kind="' + (asked ? 'answer' : 'encourage') + '" aria-expanded="' + isTending + '"' + named((asked ? 'Answer ' : 'Tend ') + lane.title) + '>' + (asked ? 'Answer' : 'Tend') + '</button>') +
    '<button type="button" class="icon-btn" data-act="laneDrop"' + args({ lane: lane.id }) + named('Take ' + lane.title + ' off') + ' title="Take off the pergola">' + icon('x') + '</button></div>' +
    (lane.win ? '<p class="lane-win"><b>Win</b> ' + esc(lane.win) + '</p>' : '') + said(lane) +
    // A lane started with nobody there runs in the background, and this is the way into it
    (lane.attach && !lane.desktopId ? '<p class="lane-attach">Open it in a terminal: <code>claude attach ' + esc(lane.attach) + '</code></p>' : '') +
    (isTending ? tendTray(lane, ctx, noteMax) : '') +
    (parts
      ? (parts.list ? '<div class="lane-list slim">' + parts.list + '</div>' : '<ol class="lane-line" aria-label="Steps">' + parts.chips + '</ol>') +
        parts.found.map(function (note) { return '<p class="lane-found">' + esc(note) + '</p>' }).join('') +
        (parts.row ? '<div class="lane-row slim">' + parts.row + '</div>' : '') +
        // Desktop's own question comes first, and only that session can answer it
        (parts.acts && !asks ? '<div class="lane-acts">' + parts.acts + '</div>' : '') + parts.sheet
      : '') +
    '</section>'
}

var WHERE = { desktop: 'Desktop', terminal: 'Terminal', background: 'Background' }
// A session's folder, and where it's running when it said
function placeOf(s) {
  return [s.folder, WHERE[s.where]].filter(Boolean).join(' · ')
}

function adder(pergola) {
  if (pergola.lanes.length >= pergola.max) return ''
  var rows = pergola.open.map(function (s) {
    return '<li><button type="button" class="lane-pick" data-act="laneAdd"' + args({ lane: s.id }) + named('Add ' + s.title + ', ' + placeOf(s)) + '>' + icon('plus') + '<span class="lane-pick-name">' + esc(s.title) + '</span><span class="lane-folder">' + esc(placeOf(s)) + '</span></button></li>'
  }).join('')
  return '<section class="section lanes-add" aria-labelledby="lanes-add"><div class="section-head"><h2 id="lanes-add" tabindex="-1">Add a lane <span class="chip">' + pergola.lanes.length + ' of ' + pergola.max + '</span></h2></div>' +
    (rows ? '<ul class="card lane-picks">' + rows + '</ul>' : '<p class="lanes-none">Open another session with Trellis and it shows up here.</p>') + '</section>'
}

export function pergolaView(state, ctx) {
  var pergola = state.pergola || { lanes: [], open: [], max: 0 }
  return '<h1 class="sr-only">Pergola</h1><div class="lanes">' + pergola.lanes.map(function (l) { return laneCard(l, ctx, pergola.noteMax || 600) }).join('') + '</div>' + adder(pergola)
}

export function pergolaParts(state) {
  return state.pergola || null
}
