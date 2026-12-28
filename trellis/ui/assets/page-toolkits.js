// The Toolkits page: a toolkit's moves, the session's skills and commands, and creating either.

import { args, esc, explained, field as draftField, icon, named, pickedKit } from './dom.js'

// Set at the start of each view so the row builders below read them as they are now
var state, ui, drafts

function laneLabel(id) {
  var lane = (state.lanes || []).filter(function (l) { return l.id === id })[0]
  return lane ? lane.label : id
}

function field(key, attrs) {
  return draftField(drafts, key, attrs)
}

export function toolkitsView(s, ctx) {
  state = s
  ui = ctx.ui
  drafts = ctx.drafts
  var kit = pickedKit(state, ui)
  var kits = state.kits
  // Where a new skill goes: the picked toolkit, or the first one that can be changed
  var home = kit && kit.source !== 'library' ? kit : kits.filter(function (k) { return k.source !== 'library' })[0]
  var inKit = {}
  if (kit) kit.moves.forEach(function (m) { if (m.command) inKit[m.command] = true })
  var q = ui.filter.trim().toLowerCase()
  var skills = state.skills.filter(function (x) {
    if (ui.lane && (x.lanes || []).indexOf(ui.lane) < 0) return false
    return !q || x.name.toLowerCase().indexOf(q) >= 0 || String(x.description || '').toLowerCase().indexOf(q) >= 0
  })

  var picker = kits.length
    ? '<div class="seg" role="group" aria-label="Toolkit">' + kits.map(function (k) {
        return '<button type="button" data-ui="kit"' + args({ kit: k.id }) + ' aria-pressed="' + !!(kit && k.id === kit.id) + '">' + icon('kit') + esc(k.label) + '</button>'
      }).join('') + '</div>'
    : '<div class="empty"><strong>No toolkits yet</strong><span>Create one below.</span></div>'

  var kitCard = ''
  if (kit) {
    // Trellis fills the library itself, so there's nothing in it to change or share
    var fixed = kit.source === 'library'
    var shareTo = fixed || kit.source === 'repo' ? [] : ['repo']
    var viewing = !!(ui.kitFile && ui.kitFile.kit === kit.id)
    var rows = kit.moves.length
      ? kit.moves.map(function (m) {
          var isDefault = kit.checks.indexOf(m.id) >= 0
          var runLabel = m.blanks.length ? 'Fill in' : 'Run'
          return '<li class="list-row"><div class="list-main"' + explained(state.explain, m.text, m.label) + '><div class="list-title"><span class="label">' + esc(m.label) + '</span></div>' +
            '<div class="list-sub mono">' + esc(m.text) + '</div></div>' +
            '<div class="list-acts">' +
            '<button class="btn btn-sm" data-act="runMove"' + args({ kit: kit.id, move: m.id }) + named(runLabel + ' ' + m.label) + ' title="' + (m.blanks.length ? 'Insert into the prompt box to fill in' : 'Send it now as work') + '">' + icon('play') + runLabel + '</button>' +
            (fixed ? '' : '<button class="btn btn-sm btn-toggle" data-tone="info" data-act="kitDefault"' + args({ kit: kit.id, move: m.id }) + ' aria-pressed="' + isDefault + '"' + named('Default check: ' + m.label) + ' title="Added to the queue by Add defaults">' + icon('star') + 'Default</button>' +
            '<button class="icon-btn danger" data-act="kitDrop"' + args({ kit: kit.id, move: m.id }) + named('Remove ' + m.label) + ' title="Remove">' + icon('trash') + '</button>') +
            '</div></li>'
        }).join('')
      : '<li class="list-row"><span class="hint">No moves yet. Add a /command or a prompt below, or add a skill.</span></li>'
    kitCard = '<div class="card kit-card"><div class="card-pad kit-head"><div><h2>' + esc(kit.label) + ' <span class="chip">' + esc(kit.sourceLabel) + '</span></h2>' +
      (kit.about ? '<p class="kit-about">' + esc(kit.about) + '</p>' : '') + (fixed ? '</div>' : '<div class="kit-file">' + esc(kit.file) + '</div></div>' +
      '<button type="button" class="btn btn-sm" data-ui="kitFile"' + args({ kit: kit.id }) + ' aria-expanded="' + viewing + '" aria-controls="kit-file-view">' + icon('file') + (viewing ? 'Hide file' : 'View file') + '</button>') + '</div>' +
      (viewing ? fileView(ui.kitFile) : '') +
      '<ul class="list" aria-label="Moves in ' + esc(kit.label) + '">' + rows + '</ul>' +
      (fixed ? '' : '<div class="list-foot stack"><form class="inline-form" data-form="kitAdd"' + args({ kit: kit.id }) + '>' +
      '<label class="sr" for="kit-add">Add a move to ' + esc(kit.label) + '</label>' + field('kit-add', ' id="kit-add" placeholder="/command, or a prompt with {blanks}" autocomplete="off"') +
      '<button class="btn btn-primary" type="submit">' + icon('plus') + 'Add</button></form>' +
      (shareTo.length ? '<div class="inline-form share-row" role="group" aria-label="Share ' + esc(kit.label) + '"><span class="hint">' + icon('share') + 'Share this toolkit</span>' + shareTo.map(function (to) {
        return '<button class="btn btn-sm" data-act="shareKit"' + args({ kit: kit.id, to: to }) + '>Copy to This repo</button>'
      }).join('') + '</div>' : '') + '</div>') +
      '</div>'
  }

  var skillRow = function (x) {
    var added = kit && inKit['/' + x.name]
    return '<li class="list-row"><div class="list-main"' + explained(state.explain, '/' + x.name, '/' + x.name) + '><div class="list-title"><span class="label skill-name">/' + esc(x.name) + '</span></div>' +
      '<div class="list-sub">' + esc(x.description || 'No description') + '</div>' +
      ((x.lanes || []).length ? '<div class="list-meta">' + x.lanes.map(function (l) { return '<span class="chip chip-lane">' + esc(laneLabel(l)) + '</span>' }).join('') + '</div>' : '') + '</div>' +
      '<div class="list-acts">' + (added
        ? '<span class="chip">' + icon('check') + 'In ' + esc(kit.label) + '</span>'
        : kit && kit.source !== 'library' ? '<button class="btn btn-sm" data-act="tag"' + args({ skill: x.name, kit: kit.id }) + named('Add /' + x.name + ' to ' + kit.label) + '>' + icon('plus') + 'Add</button>' : '') +
      '</div></li>'
  }
  // Each kind is a group; inside it, three or more skills from one plugin fold under the plugin
  var searching = !!(q || ui.lane)
  var groups = (state.kinds || [{ id: 'other', label: 'Skills' }]).map(function (k) {
    var mine = skills.filter(function (x) { return (x.kind || 'other') === k.id })
    if (!mine.length) return ''
    var byPlugin = {}
    mine.forEach(function (x) { if (x.plugin) (byPlugin[x.plugin] = byPlugin[x.plugin] || []).push(x) })
    var folded = Object.keys(byPlugin).filter(function (p) { return byPlugin[p].length >= 3 }).sort()
    var loose = mine.filter(function (x) { return !x.plugin || folded.indexOf(x.plugin) < 0 })
    var rows = loose.map(skillRow).join('') + folded.map(function (p) {
      return '<li class="plugin-group"><details' + (searching ? ' open' : '') + '><summary><span class="label">' + esc(p) + '</span> <span class="chip chip-sm">' + byPlugin[p].length + '</span></summary>' +
        '<ul class="list">' + byPlugin[p].map(skillRow).join('') + '</ul></details></li>'
    }).join('')
    return '<details class="kind-group"' + (searching || k.id !== 'other' ? ' open' : '') + '><summary><h3 class="kind-head">' + esc(k.label) + ' <span class="chip chip-sm">' + mine.length + '</span></h3></summary>' +
      '<ul class="list" aria-label="' + esc(k.label) + '">' + rows + '</ul></details>'
  }).join('')
  var skillList = groups || '<p class="card-pad hint">' + (state.skills.length ? 'Nothing matches.' : 'Loading skills…') + '</p>'
  var laneIds = []
  state.skills.forEach(function (x) { (x.lanes || []).forEach(function (l) { if (laneIds.indexOf(l) < 0) laneIds.push(l) }) })
  var laneSeg = laneIds.length
    ? '<div class="seg seg-sm lane-filter" role="group" aria-label="Filter by lane"><button type="button" data-ui="lane"' + args({ lane: null }) + ' aria-pressed="' + !ui.lane + '">All</button>' +
      laneIds.map(function (l) { return '<button type="button" data-ui="lane"' + args({ lane: l }) + ' aria-pressed="' + (ui.lane === l) + '">' + esc(laneLabel(l)) + '</button>' }).join('') + '</div>'
    : ''

  return '<div class="section-head"><h2 id="kits-head">Toolkits</h2><button class="btn btn-sm btn-quiet" data-act="refresh">' + icon('refresh') + 'Refresh</button></div>' +
    picker + kitCard +
    '<section class="section" aria-labelledby="skills-head"><div class="section-head"><h2 id="skills-head">Skills and commands <span class="chip">' + state.skills.length + '</span></h2></div>' +
    '<div class="card"><div class="card-pad search-pad"><div class="search-field">' + icon('search') +
    '<label class="sr" for="skill-filter">Filter skills and commands</label><input class="field" type="search" id="skill-filter" data-keep="skill-filter" data-ui-input="filter" value="' + esc(ui.filter) + '" autocomplete="off"></div>' +
    laneSeg + '</div><div class="scroll-list skill-groups" aria-labelledby="skills-head" role="group" tabindex="0">' + skillList + '</div></div></section>' +
    '<section class="section" aria-labelledby="create-head"><div class="section-head"><h2 id="create-head">Create</h2></div><div class="card card-pad stack">' +
    '<form data-form="newKit"><label class="label-sm" for="kit-new">New toolkit</label><div class="inline-form">' + field('kit-new', ' id="kit-new" autocomplete="off"') +
    '<button class="btn" type="submit">' + icon('kit') + 'Create toolkit</button></div></form>' +
    '<form data-form="bootstrap"' + args({ kit: home && home.id }) + '><label class="label-sm" for="skill-new">New skill</label><div class="inline-form">' + field('skill-new', ' id="skill-new" aria-describedby="skill-new-hint" placeholder="name: what it should do" autocomplete="off"') +
    '<button class="btn" type="submit">' + icon('spark') + 'Create skill</button></div>' +
    '<p class="hint form-note" id="skill-new-hint">Write it as name: what it should do. Claude writes the skill from your existing ones and adds it to ' + esc(home ? home.label : 'the selected toolkit') + '.</p></form>' +
    '</div></section>'
}

// The toolkit's JSON as it sits on disk, asked for when the person opens it
function fileView(shown) {
  var body = shown.loading
    ? '<div class="loading"><div class="spinner"></div><span>Loading the file…</span></div>'
    : shown.error
      ? '<p class="hint">' + esc(shown.error) + '</p>'
      : '<pre class="file-view" tabindex="0" aria-label="' + esc(shown.file) + '">' + esc(shown.text) + '</pre>'
  return '<div class="card-pad file-pane" id="kit-file-view">' + body + '</div>'
}

export function toolkitsParts(state) {
  return { kits: state.kits, skills: state.skills, kinds: state.kinds, lanes: state.lanes, explain: state.explain }
}
