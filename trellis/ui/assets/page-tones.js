// The Tones page: putting pasted text into a tone, and the tones themselves: the built-ins, the
// person's own, and the editor where a tone keeps only what it changes from the one it starts from.

import { args, esc, field, icon, named } from './dom.js'

// The six parts of a tone in plain words. The keys are what tone files and the skill call them
export var CONTROLS = [
  {
    key: 'reader', label: "Who's reading",
    help: 'What the reader already knows and can see. Anything they know gets cut, and anything they need but are missing gets explained.',
    example: 'Knows our product, has never used this API',
  },
  {
    key: 'relationship', label: "Who's talking to them",
    help: 'Who the text speaks as, and how close that is to the reader. It sets how direct, warm or formal the text sounds.',
    example: 'A teammate giving their honest read',
  },
  {
    key: 'posture', label: "What it's doing",
    help: 'The job the text does for the reader: answer, report, explain, teach, give steps, or make a case.',
    example: 'Answer first, then the one step to take',
  },
  {
    key: 'uncertainty', label: 'How sure it sounds',
    help: "How to handle what isn't certain. Say what's confirmed, what's likely and what's a guess, right next to the claim it's about.",
    example: 'Flag guesses plainly and state the rest flat',
  },
  {
    key: 'vantage', label: 'What kind of document',
    help: 'What the reader is holding, which decides its shape: a status update, a how-to, a reference page, a decision or a lesson.',
    example: 'A short status update',
  },
  {
    key: 'stitching', label: 'How sentences connect',
    help: 'Whether sentences stand alone or join up with words like because, so and but. Standalone reads clipped, joined reads relaxed.',
    example: 'Relaxed, joined where one thing causes another',
  },
]
var RULES_HELP = { help: 'Hard lines the tone never crosses, one per line.', example: 'No ticket numbers' }
var STITCH_HELP = { help: "Sends the text to GPT through your own codex login to smooth how sentences join. Nothing goes to GPT while it's off." }
export var TEXT_KEY = 'tone-text'
export var FIELD = 'tone-f-'
var DEFAULT_TONE = 'deslop'

var SOURCE = { personal: 'Personal', edited: 'Edited' }

export var ASK_KEY = 'tone-ask'
var WORDS_HELP = { help: 'Words and phrases this tone keeps as written, even where the scrub would take them out. One per line.', example: 'pipeline' }

// Set at the start of each view so the builders below read them as they are now
var ui, drafts, tones, catches

// A ? button that opens one plain explanation beside a field; one is open at a time
function help(key, label, info) {
  var open = ui.toneHelp === key
  var popId = 'help-' + key
  return '<span class="help">' +
    '<button type="button" class="icon-btn help-btn" data-ui="toneHelp"' + args({ key: key }) + named('Help: ' + label) +
    ' aria-expanded="' + open + '"' + (open ? ' aria-controls="' + popId + '"' : '') + '>' + icon('help') + '</button>' +
    (open ? '<span class="help-pop" id="' + popId + '" role="note">' + esc(info.help) +
      (info.example ? '<span class="help-eg">For example: ' + esc(info.example) + '</span>' : '') + '</span>' : '') +
    '</span>'
}

export function toneById(list, id) {
  return (list || []).filter(function (t) { return t.id === id })[0] || null
}

// The tone the apply box uses: the last one picked, else Deslop, else the first
export function pickedTone(list, id) {
  return toneById(list, id) || toneById(list, DEFAULT_TONE) || (list || [])[0] || null
}

// What a field shows when left blank: the value it inherits
function inherited(edit) {
  if (edit.id != null) {
    var t = toneById(tones, edit.id)
    // A built-in not yet edited inherits from itself
    if (t && t.source === 'builtIn') return t
    return (t && t.parent) || { label: '', about: '', voice: {}, rules: [] }
  }
  return toneById(tones, edit.from) || { label: '', about: '', voice: {}, rules: [] }
}

function area(key, label, placeholder, rows, info) {
  var value = drafts[key] != null ? drafts[key] : ''
  var head = '<label class="label-sm" for="' + key + '">' + esc(label) + '</label>'
  return '<div>' + (info ? '<div class="field-head">' + head + help(key, label, info) + '</div>' : head) +
    '<textarea class="field" id="' + key + '" data-keep="' + key + '" rows="' + (rows || 2) + '"' +
    (placeholder ? ' placeholder="' + esc(placeholder) + '"' : '') + '>' + esc(value) + '</textarea></div>'
}

function applyCard() {
  var picked = pickedTone(tones, ui.tonePick)
  var options = tones.map(function (t) {
    return '<option value="' + esc(t.id) + '"' + (picked && t.id === picked.id ? ' selected' : '') + '>' + esc(t.label) + '</option>'
  }).join('')
  var primary = ui.tone ? 'btn' : 'btn btn-primary'
  return '<form class="card card-pad tone-apply" data-form="toneApply">' +
    area(TEXT_KEY, 'Text', '', 6) +
    // The pick on the left; how it runs and the actions on the right, as the desk's reply row has it
    '<div class="inline-form">' +
    '<label class="label-sm" for="tone-pick">Tone</label>' +
    '<select class="field tone-pick" id="tone-pick" data-change="tonePick">' + options + '</select>' +
    '<span class="spacer"></span>' +
    '<button type="button" class="btn btn-toggle" data-ui="toneStitch" aria-pressed="' + !!ui.toneStitch + '">' + icon('spark') + 'Stitch with GPT</button>' +
    help('apply-stitch', 'Stitch with GPT', STITCH_HELP) +
    (picked ? '<button type="button" class="btn" data-act="toneCheck"' + args({ tone: picked.id, stitch: !!ui.toneStitch }) + '>' + icon('plus') + 'Add as a check</button>' : '') +
    '<button class="' + primary + '" type="submit">' + icon('play') + 'Apply tone</button>' +
    '</div>' +
    (picked && picked.about ? '<p class="hint">' + esc(picked.about) + '</p>' : '') +
    '</form>'
}

function editor(edit) {
  var base = inherited(edit)
  var builtIn = edit.id != null && toneById(tones, edit.id).source !== 'personal'
  var errorId = 'tone-error'
  var from = ''
  if (!builtIn) {
    from = '<label class="label-sm" for="tone-from">Starts from</label><select class="field" id="tone-from" data-change="toneFrom">' +
      tones.filter(function (t) { return t.id !== edit.id }).map(function (t) {
        return '<option value="' + esc(t.id) + '"' + (t.id === edit.from ? ' selected' : '') + '>' + esc(t.label) + '</option>'
      }).join('') + '</select>'
  }
  var invalid = edit.error ? ' aria-invalid="true" aria-describedby="' + errorId + '"' : ''
  var keeps = builtIn ? 'Blank fields keep the built-in.' : 'Blank fields keep what the tone it starts from says.'
  return '<form class="card-pad tone-editor" data-form="toneSave"' + args({ id: edit.id }) + '>' +
    '<p class="hint">' + keeps + '</p>' +
    '<div class="tone-grid">' +
    '<div><label class="label-sm" for="' + FIELD + 'label">Name</label>' +
    field(drafts, FIELD + 'label', ' id="' + FIELD + 'label" maxlength="60"' + (base.label ? ' placeholder="' + esc(base.label) + '"' : '') + invalid) + '</div>' +
    '<div><label class="label-sm" for="' + FIELD + 'about">Use it for</label>' +
    field(drafts, FIELD + 'about', ' id="' + FIELD + 'about" maxlength="160"' + (base.about ? ' placeholder="' + esc(base.about) + '"' : '')) + '</div>' +
    (from ? '<div>' + from + '</div>' : '') +
    '</div>' +
    CONTROLS.map(function (c) { return area(FIELD + c.key, c.label, base.voice[c.key] || '', 2, c) }).join('') +
    area(FIELD + 'rules', 'Rules, one per line', (base.rules || []).join('\n'), 3, RULES_HELP) +
    leavesAlone(edit, base) +
    (edit.error ? '<p class="form-error" id="' + errorId + '">' + esc(edit.error) + '</p>' : '') +
    '<div class="inline-form">' +
    '<button type="button" class="btn btn-toggle" data-ui="toneEditStitch" aria-pressed="' + !!edit.stitch + '">' + icon('spark') + 'Stitch with GPT by default</button>' +
    help('edit-stitch', 'Stitch with GPT', STITCH_HELP) +
    '<button class="btn btn-primary" type="submit">' + icon('check') + 'Save</button>' +
    '<button type="button" class="btn btn-quiet" data-ui="toneClose">Cancel</button>' +
    '</div></form>'
}

// What the tone leaves alone: whole categories as checkboxes, and its own words
function leavesAlone(edit, base) {
  var allow = edit.allow || []
  return '<fieldset class="tone-allow"><legend class="label-sm">Leaves alone</legend>' +
    catches.map(function (c) {
      var id = FIELD + 'allow-' + c.id
      return '<label class="check-line" for="' + id + '"><input type="checkbox" id="' + id + '" data-ui="toneAllow"' + args({ id: c.id }) +
        (allow.indexOf(c.id) > -1 ? ' checked' : '') + '>' + esc(c.label) + '</label>'
    }).join('') + '</fieldset>' +
    area(FIELD + 'words', 'Words it keeps as written, one per line', (base.words || []).join('\n'), 2, WORDS_HELP)
}

// What a tone scrubs, side by side with Deslop like a plan comparison: a row per category, what each
// tone does with it in words, and a box to change it by asking Claude
function catchesDialog(t) {
  var base = toneById(tones, DEFAULT_TONE)
  var cols = t.id === DEFAULT_TONE || !base ? [t] : [base, t]
  var cell = function (tone, c) {
    var allowed = (tone.allow || []).indexOf(c.id) > -1
    var changed = tone !== cols[0] && allowed !== ((cols[0].allow || []).indexOf(c.id) > -1)
    return '<td>' + (allowed ? 'Allowed' : 'Rewritten') + (changed ? ' <span class="chip">Changed</span>' : '') + '</td>'
  }
  var words = (t.words || []).length ? '<p class="hint">Words ' + esc(t.label) + ' keeps as written: ' + esc(t.words.join(', ')) + '</p>' : ''
  return '<dialog class="catch-dialog" data-tone-dialog aria-labelledby="catch-title">' +
    '<div class="catch-head"><h2 id="catch-title" tabindex="-1" data-autofocus>' + esc('What ' + t.label + ' catches') + '</h2></div>' +
    '<div class="catch-body"><table class="catch-table"><thead><tr><th scope="col">What gets scrubbed</th>' +
    cols.map(function (x) { return '<th scope="col">' + esc(x.label) + '</th>' }).join('') + '</tr></thead><tbody>' +
    catches.map(function (c) {
      return '<tr><th scope="row">' + esc(c.label) +
        '<details><summary>Example</summary><span class="catch-eg">' + esc(c.before) + '</span><span class="catch-eg">Becomes: ' + esc(c.after) + '</span></details></th>' +
        cols.map(function (x) { return cell(x, c) }).join('') + '</tr>'
    }).join('') + '</tbody></table>' + words +
    '<form class="stack" data-form="toneAsk"' + args({ id: t.id }) + '>' +
    '<label class="label-sm" for="' + ASK_KEY + '">' + esc('Change ' + t.label + ' with Claude') + '</label>' +
    '<textarea class="field" id="' + ASK_KEY + '" data-keep="' + ASK_KEY + '" rows="2">' + esc(drafts[ASK_KEY] || '') + '</textarea>' +
    '<div class="row"><button type="button" class="btn btn-quiet" data-ui="toneCatches"' + args({ id: null, back: t.id }) + '>Close</button>' +
    '<button class="btn btn-primary" type="submit">' + icon('spark') + 'Send to Claude</button></div></form></div></dialog>'
}

function acts(t) {
  var confirming = ui.confirm === 'tone-drop-' + t.id
  if (confirming) {
    var ask = t.source === 'edited' ? 'Put ' + t.label + ' back to the built-in?' : 'Delete ' + t.label + '?'
    return '<span class="confirm" role="group" aria-label="' + esc(ask) + '"><span class="hint">' + esc(ask) + '</span>' +
      '<button class="btn btn-sm btn-danger" data-act="toneDelete"' + args({ id: t.id }) + '>' + icon(t.source === 'edited' ? 'refresh' : 'trash') + (t.source === 'edited' ? 'Reset' : 'Delete') + '</button>' +
      '<button type="button" class="btn btn-sm btn-quiet" data-ui="confirm"' + args({ id: null, back: 'tone-drop-' + t.id }) + ' data-autofocus>Keep</button></span>'
  }
  var on = !!(ui.tone && ui.tone.id === t.id)
  var out = '<button type="button" class="btn btn-sm" data-ui="toneOpen"' + args({ id: t.id }) + ' aria-expanded="' + on + '" aria-controls="tone-pane-' + esc(t.id) + '">' + icon('pencil') + 'Edit</button>' +
    '<button type="button" class="icon-btn" data-ui="toneOpen"' + args({ id: null, from: t.id }) + named('New tone from ' + t.label) + ' title="New tone from this one">' + icon('copy') + '</button>'
  if (t.source !== 'builtIn') {
    var verb = t.source === 'edited' ? 'Reset ' + t.label + ' to the built-in' : 'Delete ' + t.label
    out += '<button type="button" class="icon-btn" data-ui="confirm"' + args({ id: 'tone-drop-' + t.id }) + named(verb) + ' title="' + esc(verb) + '">' + icon(t.source === 'edited' ? 'refresh' : 'trash') + '</button>'
  } else out += '<span class="icon-slot" aria-hidden="true"></span>'
  return out
}

function row(t) {
  var shown = ui.tone && ui.tone.id === t.id
  var from = t.source === 'personal' && t.from ? toneById(tones, t.from) : null
  // Only what isn't stock gets a line: a personal tone and what it starts from, or an edit
  var meta = t.source === 'builtIn' ? '' : '<div class="list-meta"><span class="chip">' + SOURCE[t.source] + '</span>' +
    (from ? '<span>Starts from ' + esc(from.label) + '</span>' : '') + '</div>'
  return '<li class="tone-row"><div class="list-row"><div class="list-main">' +
    '<div class="list-title"><span class="label">' + esc(t.label) + '</span></div>' +
    (t.about ? '<div class="list-sub">' + esc(t.about) + '</div>' : '') + meta +
    '<button type="button" class="link-btn" data-ui="toneCatches"' + args({ id: t.id }) + named('What ' + t.label + ' catches') + '>What it catches</button>' +
    (ui.toneCatches === t.id ? catchesDialog(t) : '') +
    '</div><div class="list-acts">' + acts(t) + '</div></div>' +
    (shown ? '<div id="tone-pane-' + esc(t.id) + '">' + editor(ui.tone) + '</div>' : '') + '</li>'
}

export function tonesView(state, ctx) {
  ui = ctx.ui
  drafts = ctx.drafts
  tones = state.tones || []
  catches = state.catches || []
  if (!tones.length) {
    return '<div class="section-head"><h2>Tones</h2><button class="btn btn-sm btn-quiet" data-act="refresh">' + icon('refresh') + 'Refresh</button></div>' +
      '<div class="card card-pad"><p class="hint">No tones found. Install the shears plugin, then refresh.</p></div>'
  }
  var fresh = ui.tone && ui.tone.id == null
  return '<div class="section-head"><h2 id="apply-head">Apply a tone</h2></div>' + applyCard() +
    '<div class="section-head"><h2 id="tones-head">Tones <span class="chip">' + tones.length + '</span></h2>' +
    '<div class="list-acts"><button type="button" class="btn btn-sm" data-ui="toneOpen"' + args({ id: null, from: tones[0].id }) + ' aria-expanded="' + !!fresh + '">' + icon('plus') + 'New tone</button>' +
    '<button class="btn btn-sm btn-quiet" data-act="refresh">' + icon('refresh') + 'Refresh</button></div></div>' +
    '<div class="card">' + (fresh ? '<div class="tone-new">' + editor(ui.tone) + '</div>' : '') +
    '<ul class="list" aria-labelledby="tones-head">' + tones.map(row).join('') + '</ul></div>'
}

export function tonesParts(state) {
  return { tones: state.tones, catches: state.catches }
}
