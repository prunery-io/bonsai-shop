// The Steps page: each step is a role that shears' reviewer fills, or a skill of the person's own,
// for all of the work or for one lane of it.

import { args, esc, explained, icon, named, iconNamed } from './dom.js'

// Set at the start of each view so the row builders below read them as they are now
var ui, skills, lanes, explain

// What runs the step, on the row's state line, with the offers that change it for a lane
function standing(s) {
  var out
  if (s.state === 'assigned') {
    out = '<span class="chip">Yours</span><span class="mono">/' + esc(s.use) + '</span>'
  } else {
    out = '<span class="chip">Shears</span><span class="mono">/' + esc(s.skill) + '</span>'
    if (!s.ready) out += '<span class="hint">Shears isn\'t installed, so this runs as a plain prompt</span>'
  }
  // Lanes given to skills of theirs, each with the way back
  ;(s.lanes || []).forEach(function (l) {
    out += '<span class="chip">' + esc(l.label) + '</span><span class="mono">/' + esc(l.skill) + '</span>' +
      '<button class="link-btn" data-act="stepLane"' + args({ name: s.name, lane: l.id, label: l.label, skill: '' }) + named('Run the ' + s.name + ' step as usual for ' + l.label + ' work') + '>Use the step</button>'
  })
  // Skills of theirs the index says fit this role for a lane: an offer, one press
  ;(s.offers || []).forEach(function (o) {
    out += '<button class="link-btn" data-act="stepLane"' + args({ name: s.name, lane: o.lane, label: o.label, skill: o.skill }) + named('Run the ' + s.name + ' step with your /' + o.skill + ' for ' + o.label + ' work') + '>Use your /' + esc(o.skill) + ' for ' + esc(o.label) + '</button>'
  })
  // A skill of theirs by this name is an offer, never a clash
  if (s.match) {
    out += '<button class="link-btn" data-act="stepUse"' + args({ name: s.name, skill: s.match }) + named('Run the ' + s.name + ' step with your /' + s.match) + '>Use your /' + esc(s.match) + '</button>'
  }
  return out
}

// The row's one button: Use mine picks a skill of theirs, and once one runs the step, Use ours
// gives the step back to shears
function opener(s) {
  if (s.state === 'assigned') {
    return '<button type="button" class="btn btn-sm" data-act="stepUnuse"' + args({ name: s.name }) + named('Run the ' + s.name + ' step with /' + s.skill + ' again') + '>' + icon('refresh') + 'Use ours</button>'
  }
  var on = !!(ui.step && ui.step.name === s.name)
  return '<button type="button" class="btn btn-sm" data-ui="stepOpen"' + args({ name: s.name, mode: 'use' }) +
    ' aria-expanded="' + on + '" aria-controls="step-pane-' + esc(s.name) + '">' + icon('branch') + 'Use mine</button>'
}

// One of their skills for the role; the skill itself is never copied or changed
function picker(s) {
  var mine = skills || []
  if (!mine.length) return '<p class="hint">No skills or commands of your own yet.</p>'
  var picked = s.use || s.match || mine[0]
  var id = 'step-use-' + s.name
  return '<form class="step-editor" data-form="stepUse"' + args({ name: s.name }) + '>' +
    '<label class="label-sm" for="' + id + '">Your skill for ' + esc(s.name) + '</label>' +
    '<select class="field step-use" id="' + id + '">' + mine.map(function (n) {
      return '<option value="' + esc(n) + '"' + (n === picked ? ' selected' : '') + '>/' + esc(n) + '</option>'
    }).join('') + '</select>' +
    '<div class="inline-form">' +
    '<button class="btn btn-primary" type="submit">' + icon('check') + 'Use this skill</button>' +
    '<button type="button" class="btn btn-quiet" data-ui="stepClose"' + args({ name: s.name }) + '>Cancel</button>' +
    '</div></form>' + lanePicker(s, mine, picked)
}

// One of their skills for one lane of the role: an API reviewer for Backend, shears for the rest
function lanePicker(s, mine, picked) {
  if (!lanes.length) return ''
  var laneId = 'step-lane-' + s.name
  var skillId = 'step-lane-skill-' + s.name
  return '<form class="step-editor" data-form="stepLane"' + args({ name: s.name }) + '>' +
    '<span class="label-sm">Or for one lane only</span><div class="inline-form">' +
    '<label class="sr" for="' + laneId + '">Lane</label><select class="field step-use" id="' + laneId + '" name="lane">' + lanes.map(function (l) {
      return '<option value="' + esc(l.id) + '">' + esc(l.label) + '</option>'
    }).join('') + '</select>' +
    '<label class="sr" for="' + skillId + '">Your skill for that lane</label><select class="field step-use" id="' + skillId + '" name="skill">' + mine.map(function (n) {
      return '<option value="' + esc(n) + '"' + (n === picked ? ' selected' : '') + '>/' + esc(n) + '</option>'
    }).join('') + '</select>' +
    '<button class="btn" type="submit">' + icon('check') + 'Use for this lane</button></div></form>'
}

export function stepsView(state, ctx) {
  ui = ctx.ui
  skills = state.mySkills
  lanes = state.lanes || []
  explain = state.explain
  var steps = state.steps || []
  var rows = steps.map(function (s) {
    var shown = ui.step && ui.step.name === s.name
    var title = s.name.charAt(0).toUpperCase() + s.name.slice(1)
    return '<li class="step-row"><div class="list-row"><span class="marker" aria-hidden="true">' + iconNamed(s.name) + '</span><div class="list-main"' + explained(explain, '/' + s.skill, title) + '>' +
      '<div class="list-title"><span class="label">' + esc(title) + '</span></div>' +
      '<div class="list-sub">' + esc(s.description) + '</div>' +
      '<div class="list-meta">' + standing(s) + '</div></div>' +
      '<div class="list-acts">' + opener(s) + '</div></div>' +
      (shown ? '<div class="card-pad step-pane" id="step-pane-' + esc(s.name) + '">' + picker(s) + '</div>' : '') + '</li>'
  }).join('')
  return '<div class="section-head"><h2 id="steps-head">Steps <span class="chip">' + steps.length + '</span></h2>' +
    '<button class="btn btn-sm btn-quiet" data-act="refresh">' + icon('refresh') + 'Refresh</button></div>' +
    '<div class="card"><ul class="list" aria-labelledby="steps-head">' + rows + '</ul></div>'
}

export function stepsParts(state) {
  return { steps: state.steps, mySkills: state.mySkills, lanes: state.lanes, explain: state.explain }
}
