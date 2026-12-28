// The Montage page: the walkthrough of the work, one step at a time. A step is a screenshot
// Trellis captured, or another piece of proof. Any step can be flagged with a note for Claude to
// fix; the PDF is what's kept.

import { FRAME_ICON, ago, args, esc, icon, named, plural } from './dom.js'

// Set at the start of each view so the builders below read them as they are now
var ui, drafts

export function flagKey(frame) {
  return 'flag-' + frame
}

// Which step is showing, kept per montage and held inside its range
export function stepIndex(ui, picked) {
  var at = ui.montageStep && ui.montageStep.key === picked.key ? ui.montageStep.i : 0
  return Math.max(0, Math.min(picked.frames.length - 1, at))
}

// One quiet line: passed or failed in words, what kind of proof, its reference
function status(f) {
  return '<p class="deck-status">' + (f.ok ? 'Passed' : '<span class="bad">Failed</span>') + ' · ' + esc(f.kindLabel) +
    (f.ref ? ' · <span class="mono">' + esc(f.ref) + '</span>' : '') + '</p>'
}

// A box's place on the screenshot in fractions of it. The page's policy refuses style attributes,
// so the app script places it from this after each paint
function place(b) {
  return [b.x, b.y, b.w, b.h].map(function (n) { return Number(n).toFixed(4) }).join(',')
}

var GRIPS = ['nw', 'ne', 'sw', 'se']

// A box's name says where it sits, so it can be placed without seeing it
export function boxName(i, b) {
  var pct = function (n) { return Math.round(n * 100) + '%' }
  return 'Scrub box ' + (i + 1) + ', ' + pct(b.x) + ' across, ' + pct(b.y) + ' down, ' + pct(b.w) + ' wide, ' + pct(b.h) + ' tall'
}

// The boxes being edited: buttons to pick, drag and resize, with corner grips on the picked one
function editLayer(edit) {
  return '<div class="scrub-layer" data-scrub-draw>' + edit.boxes.map(function (b, i) {
    var on = edit.sel === i
    return '<button type="button" class="scrub-box" data-keep="scrub-box-' + i + '" data-ui="scrubPick"' + args({ i: i }) + ' aria-pressed="' + on + '" aria-describedby="scrub-help"' +
      named(boxName(i, b)) + ' data-box="' + place(b) + '">' +
      (on ? GRIPS.map(function (g) { return '<span class="scrub-grip" data-grip="' + g + '" aria-hidden="true"></span>' }).join('') : '') + '</button>'
  }).join('') + '</div>'
}

// A quiet preview of what a scrubbed montage covers on a step
function scrubLayer(f, scrubbed) {
  var cover = f.cover || []
  if (!scrubbed || !cover.length) return ''
  return '<div class="scrub-layer" aria-hidden="true">' + cover.map(function (b) { return '<span class="scrub-box" data-box="' + place(b) + '"></span>' }).join('') + '</div>'
}

// A step's screenshot at its own shape, with a layer of boxes over it when there is one
function shot(f, n, layer) {
  var img = '<img class="deck-shot" src="' + esc(f.image) + '" alt="' + esc('Step ' + n + ': ' + f.caption) + '">'
  if (!f.size) return img
  return '<div class="deck-frame" data-ratio="' + (f.size.w / f.size.h).toFixed(4) + '">' + img + layer + '</div>'
}

function picture(f, n, picked) {
  if (f.image) return shot(f, n, scrubLayer(f, picked.scrubbed))
  if (f.imageGone) return '<div class="deck-blank"><span class="empty-icon">' + icon('shot') + '</span><span>The screenshot was cleared' + (picked.pdf ? '. It\'s still in the PDF' : '') + '</span></div>'
  return '<div class="deck-blank"><span class="empty-icon">' + icon(FRAME_ICON[f.kind] || 'note') + '</span><span>' + esc(f.kindLabel) + (f.ref ? ' ' + esc(f.ref) : '') + '</span></div>'
}

// The step's screenshot in the deck, pressed to open it big
function figure(picked, f, n) {
  var pic = picture(f, n, picked)
  if (!f.image) return pic
  return '<button type="button" class="deck-open" data-keep="deck-open" data-ui="shotOpen"' + args({ key: picked.key }) +
    named('Enlarge step ' + n + ': ' + f.caption) + ' title="Enlarge">' + pic + '</button>'
}

// The step in a dialog that fills the window. Actual size shows the screenshot's own pixels and
// scrolls, since in a narrow panel the whole window can still be too small to read it
function lightbox(picked, f, i) {
  var open = ui.shotOpen && ui.shotOpen.key === picked.key ? ui.shotOpen : null
  if (!open) return ''
  var n = i + 1
  var total = picked.frames.length
  var full = !!(open.full && f.image)
  // Stepping keeps focus where it is, and the control it's on says which step is showing
  var says = ' aria-describedby="shot-title"'
  var nav = function (keep, to, off, label, name) {
    return '<button type="button" class="icon-btn" data-keep="' + keep + '" data-ui="montageStep"' + args({ key: picked.key, i: to }) + (off ? ' disabled' : '') + named(label) + says + '>' + icon(name) + '</button>'
  }
  return '<dialog class="shot-dialog" data-shot-dialog aria-labelledby="shot-title">' +
    '<div class="shot-head"><h2 id="shot-title"><span class="deck-count">Step ' + n + ' of ' + total + '</span> <span class="shot-caption">' + esc(f.caption) + '</span></h2>' +
    '<div class="shot-acts">' +
    (f.image ? '<button type="button" class="btn btn-sm" data-keep="shot-full" data-ui="shotFull" aria-pressed="' + full + '">Actual size</button>' : '') +
    nav('shot-prev', i - 1, !i, 'Previous step', 'left') +
    nav('shot-next', i + 1, n >= total, 'Next step', 'right') +
    '<button type="button" class="icon-btn" data-keep="shot-close" data-ui="shotClose" data-autofocus' + named('Close') + says + ' title="Close">' + icon('x') + '</button></div></div>' +
    '<div class="shot-stage" data-shows="' + esc('shot ' + f.id + (full ? ' full' : '')) + '" data-keep="shot-stage"' + (full ? ' data-full tabindex="0" role="region" aria-label="Screenshot at actual size"' : '') + '>' +
    // The picture takes a press too; the Actual size button is the same thing from the keyboard
    (f.image ? '<div class="shot-pic" data-ui="shotFull">' + picture(f, n, picked) + '</div>' : picture(f, n, picked)) + '</div></dialog>'
}

// A flag is a note on what needs fixing, as the Workshop keeps them: Add flag opens a small form,
// a saved one reads as a line with Edit and Remove
function flagBox(key, f, n) {
  var on = f.flag && f.flag.on
  var k = flagKey(f.id)
  if (ui.flagEdit === f.id) {
    if (drafts[k] == null) drafts[k] = on ? f.flag.note : ''
    return '<form class="stack flag-form" data-form="montageFlag"' + args({ key: key, frame: f.id }) + '>' +
      '<label class="label-sm" for="' + k + '">What needs fixing in step ' + n + '</label>' +
      '<textarea class="field" id="' + k + '" data-keep="' + k + '" rows="2">' + esc(drafts[k]) + '</textarea>' +
      '<div class="row"><button type="button" class="btn btn-quiet" data-ui="flagCancel"' + args({ frame: f.id }) + '>Cancel</button>' +
      '<button class="btn" type="submit">' + (on ? 'Save flag' : 'Add flag') + '</button></div></form>'
  }
  if (!on) return '<button type="button" class="link-btn" data-ui="flagEdit"' + args({ frame: f.id }) + '>' + icon('flag') + 'Add flag</button>'
  return '<div class="flag-line">' + icon('flag') + '<span>' + esc(f.flag.note || 'Flagged') + '</span>' +
    '<button type="button" class="icon-btn" data-ui="flagEdit"' + args({ frame: f.id }) + named('Edit the flag on step ' + n) + ' title="Edit">' + icon('pencil') + '</button>' +
    '<button type="button" class="icon-btn" data-act="montageFlag"' + args({ key: key, frame: f.id, on: false, note: '' }) + named('Remove the flag on step ' + n) + ' title="Remove">' + icon('trash') + '</button></div>'
}

// Setting a step's scrub boxes by hand, in a dialog that fills the window so the screenshot is as
// big as it gets: what the page found to start, then drawn, moved, resized or removed, by pointer
// or by keyboard
function scrubTools(key, f, n) {
  if (!f.image || !f.size) return ''
  var open = '<button type="button" class="link-btn" data-ui="scrubEdit"' + args({ frame: f.id }) + '>' + icon('broom') + 'Edit scrub boxes</button>'
  var edit = ui.scrubEdit && ui.scrubEdit.frame === f.id ? ui.scrubEdit : null
  if (!edit) return open
  return open + '<dialog class="scrub-dialog" data-scrub-dialog aria-labelledby="scrub-title" aria-describedby="scrub-help">' +
    '<div class="scrub-head"><h2 id="scrub-title">' + esc('Scrub boxes on step ' + n) + '</h2>' +
    '<p class="hint" id="scrub-help">Drag on the screenshot to add a box. Arrows move the picked box, Shift and arrows resize it, Delete removes it.</p></div>' +
    '<div class="scrub-stage">' + shot(f, n, editLayer(edit)) + '</div>' +
    '<div class="scrub-tools row"><button type="button" class="btn" data-ui="scrubAdd">' + icon('plus') + 'Add box</button>' +
    '<button type="button" class="btn" data-ui="scrubRemove"' + (edit.sel == null ? ' disabled' : '') + '>' + icon('trash') + 'Remove box</button>' +
    '<button type="button" class="btn btn-quiet" data-ui="scrubCancel"' + args({ frame: f.id }) + '>Cancel</button>' +
    '<button type="button" class="btn btn-primary" data-act="montageCover"' + args({ key: key, frame: f.id, boxes: edit.boxes }) + '>Save boxes</button></div></dialog>'
}

// The montage's shots in a row for the Work page's slim view. Each opens in the big view, which
// steps through the whole montage from there
export function shotStrip(picked, shared) {
  ui = shared
  if (!picked.frames.some(function (f) { return f.image })) return ''
  var i = stepIndex(ui, picked)
  return '<section class="section" aria-label="Montage" data-deck><ol class="thumbs strip" data-shows="thumbs">' + picked.frames.map(function (f, j) {
    if (!f.image) return ''
    return '<li><button type="button" class="thumb" data-keep="thumb-' + j + '" data-ui="shotOpen"' + args({ key: picked.key, i: j }) + named('Enlarge step ' + (j + 1) + (f.ok ? '' : ', failed') + ': ' + f.caption) + '>' +
      '<img src="' + esc(f.image) + '" alt=""><span class="thumb-n" aria-hidden="true">' + (j + 1) + '</span>' +
      (f.ok ? '' : '<span class="thumb-mark" aria-hidden="true">' + icon('x') + '</span>') + '</button></li>'
  }).join('') + '</ol>' + lightbox(picked, picked.frames[i], i) + '</section>'
}

function deck(picked) {
  var i = stepIndex(ui, picked)
  var f = picked.frames[i]
  var n = i + 1
  var total = picked.frames.length
  var check = f.check
    ? '<p class="deck-check">Image check: ' + (f.check.ok ? 'matches the caption' : "doesn't match the caption") + (f.check.note ? '. ' + esc(f.check.note) : '') + '</p>'
    : ''
  var thumbs = picked.frames.map(function (x, j) {
    var marks = [x.ok ? '' : 'failed', x.flag && x.flag.on ? 'flagged' : ''].filter(Boolean)
    return '<li><button type="button" class="thumb" data-keep="thumb-' + j + '" data-ui="montageStep"' + args({ key: picked.key, i: j }) + (j === i ? ' aria-current="step"' : '') +
      named('Step ' + (j + 1) + (marks.length ? ', ' + marks.join(', ') : '') + ': ' + x.caption) + '>' +
      (x.image ? '<img src="' + esc(x.image) + '" alt="">' : '<span class="thumb-icon" aria-hidden="true">' + icon(FRAME_ICON[x.kind] || 'note') + '</span>') +
      '<span class="thumb-n" aria-hidden="true">' + (j + 1) + '</span>' +
      (marks.length ? '<span class="thumb-mark" aria-hidden="true">' + icon(x.ok ? 'flag' : 'x') + '</span>' : '') + '</button></li>'
  }).join('')
  return '<section class="card deck" aria-labelledby="deck-caption" data-deck>' +
    '<div class="deck-bar"><span class="deck-count">Step ' + n + ' of ' + total + '</span><span class="deck-nav">' +
    '<button type="button" class="icon-btn" data-keep="deck-prev" data-ui="montageStep"' + args({ key: picked.key, i: i - 1 }) + (i ? '' : ' disabled') + named('Previous step') + '>' + icon('left') + '</button>' +
    '<button type="button" class="icon-btn" data-keep="deck-next" data-ui="montageStep"' + args({ key: picked.key, i: i + 1 }) + (n < total ? '' : ' disabled') + named('Next step') + '>' + icon('right') + '</button>' +
    '</span></div>' +
    '<div class="deck-figure">' + figure(picked, f, n) + '</div>' +
    '<div class="card-pad deck-body"><h3 id="deck-caption">' + esc(f.caption) + '</h3>' +
    status(f) +
    (f.url ? '<p class="deck-url mono">' + esc(f.url) + '</p>' : '') +
    (f.detail && f.detail !== f.ref ? '<div class="frame-detail">' + esc(f.detail) + '</div>' : '') + check +
    flagBox(picked.key, f, n) + scrubTools(picked.key, f, n) + '</div>' +
    '<ol class="thumbs" data-shows="thumbs" aria-label="Steps">' + thumbs + '</ol>' + lightbox(picked, f, i) + '</section>'
}

// A slot in the head: an icon with its name, doing the same thing in every state, so nothing up
// here moves or changes under the pointer
function slot(name, label, attrs) {
  return '<button type="button" class="icon-btn"' + attrs + named(label) + ' title="' + esc(label) + '">' + icon(name) + '</button>'
}

function more(picked, storage) {
  var open = !!ui.moreOpen
  var key = args({ key: picked.key })
  var opt = function (name, label, attrs, cls) {
    return '<button type="button" role="menuitem" class="menu-opt' + (cls ? ' ' + cls : '') + '"' + attrs + '>' + icon(name) + '<span>' + label + '</span></button>'
  }
  // A closed menu isn't in the page at all, so nothing finds or focuses its items
  return '<div class="menu case-more"><button type="button" class="icon-btn" data-ui="montageMore" aria-haspopup="menu" aria-expanded="' + open + '"' + (open ? ' aria-controls="montage-more"' : '') + named('More') + ' title="More">' + icon('more') + '</button>' +
    (open
      ? '<div class="menu-list" role="menu" id="montage-more">' +
        // Only what applies to this montage is listed
        (picked.flagged ? opt('spark', 'Fix flagged steps', ' data-act="montageFix"' + key) : '') +
        opt('refresh', 'Rebuild montage', ' data-act="montageCreate"') +
        opt('copy', 'Insert into prompt', ' data-act="montagePrompt"' + key) +
        (storage ? opt('trash', 'Clear finished captures', ' data-act="scratchClear"') : '') +
        opt('trash', 'Delete montage', ' data-ui="confirm"' + args({ id: 'montage-' + picked.key }), 'danger') +
        '</div>'
      : '') +
    '</div>'
}

export function montageView(s, ctx) {
  ui = ctx.ui
  drafts = ctx.drafts
  var m = s.montage
  var at = s.at || {}
  var picked = m.picked
  var where = [esc(at.place || 'This session'), at.branch ? '<span class="mono">' + esc(at.branch) + '</span>' : ''].filter(Boolean)
  if (!picked) {
    return '<div class="case-head"><h1>Montage</h1><div class="case-acts"><button class="btn btn-primary" data-act="montageCreate">' + icon('spark') + 'Create montage</button></div></div>' +
      '<p class="case-meta">' + where.join('<span class="sep" aria-hidden="true"></span>') + '</p>' +
      '<div class="section"><div class="empty"><span class="empty-icon">' + icon('film') + '</span><strong>No montage for this repo yet</strong>' +
      '<span>Claude walks the flow and Trellis screenshots each step. Flag anything off, then keep it as a PDF or attach it to the pull request.</span></div></div>' +
      (m.storage ? '<div class="row-end storage"><span class="hint">Screenshots on this machine: ' + esc(m.storage) + '</span><button class="link-btn" data-act="scratchClear">Clear finished captures</button></div>' : '')
  }
  var pick = m.list.length > 1
    ? '<div class="montage-pick"><label class="label-sm" for="montage-pick">Montage</label><select class="field" id="montage-pick" data-change="montagePick">' +
      m.list.map(function (x) {
        return '<option value="' + esc(x.key) + '"' + (x.key === picked.key ? ' selected' : '') + '>' + esc(x.title + ' · ' + (x.branch || 'No branch')) + '</option>'
      }).join('') + '</select></div>'
    : ''
  var meta = where.concat([
    plural(picked.frames.length, 'step'),
    picked.flagged ? picked.flagged + ' flagged' : '',
    picked.attached ? 'On ' + esc(picked.attached) : picked.pdf ? 'PDF ready' : '',
    picked.video ? 'Video ready' : picked.gif ? 'GIF ready' : '',
    picked.qa ? 'QA checklist' : '',
    picked.scrubbed ? 'Scrubbed' + (picked.unread ? ', ' + plural(picked.unread, 'step') + " couldn't be read, so covered whole" : '') : '',
    picked.updatedAt ? 'Updated <span id="montage-ago" data-at="' + esc(picked.updatedAt) + '">' + esc(ago(picked.updatedAt)) + '</span>' : '',
  ]).filter(Boolean)
  var status = picked.failed ? '<span class="chip status" data-tone="critical">' + picked.failed + ' failed</span>' : '<span class="chip status">Passed</span>'
  var key = args({ key: picked.key })
  // As the desk's case head has it: slots that do the same thing in every state, the less common
  // moves in More, and the status last at one width. A slot that can't apply isn't drawn, and the
  // one that comes and goes sits last so the others never move
  var motion = picked.video
    ? slot('video', 'Open the video', ' data-act="montageVideo"' + key)
    : picked.gif || picked.canGif ? slot('gif', 'Open the GIF', ' data-act="montageGif"' + key) : ''
  var acts = '<div class="case-acts">' +
    slot('file', 'Open the PDF', ' data-act="montagePdf"' + key) +
    slot('mr', 'Attach to the pull request', ' data-act="montageAttach"' + key) +
    (picked.canScrub ? slot('broom', 'Scrub', ' data-act="montageScrub" aria-pressed="' + (picked.scrubbed === true) + '"' + key) : '') +
    motion + more(picked, m.storage) + status + '</div>'
  var confirm = ui.confirm === 'montage-' + picked.key
    ? '<div class="row-end"><span class="confirm" role="group" aria-label="Delete this montage?"><span class="hint">Delete it and its PDF?</span><button class="btn btn-sm btn-danger" data-act="montageDrop"' + args({ key: picked.key }) + '>Delete</button><button class="btn btn-sm btn-quiet" data-ui="confirm"' + args({ id: null, focus: 'ui:montageMore' }) + ' data-autofocus>Keep</button></span></div>'
    : ''
  return '<div class="case-head"><h1>' + esc(picked.title) + '</h1>' + acts + '</div>' +
    '<p class="case-meta">' + meta.join('<span class="sep" aria-hidden="true"></span>') + '</p>' + confirm + pick +
    (picked.frames.length ? deck(picked) : '<div class="empty"><strong>No steps yet</strong><span>They land here as Claude captures them.</span></div>') +
    (m.storage ? '<p class="hint storage">Screenshots on this machine: ' + esc(m.storage) + '</p>' : '')
}

export function montageParts(state) {
  return { montage: state.montage, at: state.at }
}
