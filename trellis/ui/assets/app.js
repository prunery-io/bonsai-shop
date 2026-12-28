// Trellis's app: draws the state the mod sends and sends presses back. It keeps no state of its
// own beyond what is being typed, so a reload, a second tab or a reconnect all show the same thing.

import { docsFor } from './docs-link.js'
import { ago, args, esc, explainOf, grow, icon, iconNamed, named, plural, routeOf } from './dom.js'
import { checksParts, checksView, rowAfterPress } from './page-checks.js'
import { asksYou, needing, needsYou, statusOf } from './lane-status.js'
import { SIFT_START, noteRoom, pergolaParts, pergolaView, tendOf } from './page-pergola.js'
import { boxName, flagKey, montageParts, montageView, stepIndex } from './page-montage.js'
import { stepsParts, stepsView } from './page-steps.js'
import { toolkitsParts, toolkitsView } from './page-toolkits.js'
import { ASK_KEY, CONTROLS, FIELD, TEXT_KEY, pickedTone, toneById, tonesParts, tonesView } from './page-tones.js'

// A page is a view and the slice of state it draws from; a new tab is one module and one line here
const PAGES = {
  checks: { view: checksView, parts: checksParts },
  pergola: { view: pergolaView, parts: pergolaParts },
  montage: { view: montageView, parts: montageParts },
  toolkits: { view: toolkitsView, parts: toolkitsParts },
  steps: { view: stepsView, parts: stepsParts },
  tones: { view: tonesView, parts: tonesParts },
}

var TOAST_MS = 6000
var PENDING_MS = 400
var RETRY_MS = 1500
var REFOCUS_WAIT_MS = 3000
var TONE_PICK_KEY = 'trellis-tone'
var NOT_NOW_KEY = 'trellis-not-now'
var SIFT_KEY = 'trellis-kinds'
// What was picked before findings had a mark of their own
var OLD_SIFT_KEY = 'trellis-marks'
var NOT_NOW_MAX = 40
var TONE_STITCH_KEY = 'trellis-tone-stitch'

var state = null
var route = routeOf(location.pathname)
var drafts = {}
var ui = {
  kit: null, piece: null, filter: '', lane: null, workLanes: [], lanesOpen: false, confirm: null, refocus: null, kitFile: null, step: null, montageStep: null, moreOpen: false, flagEdit: null,
  // The lane being tended and how, on the pergola's page
  tend: null,
  // The lane whose earlier updates are open
  earlier: null,
  tone: null, toneHelp: null, tonePick: stored(TONE_PICK_KEY), toneStitch: stored(TONE_STITCH_KEY) === 'on', refocusUntil: 0,
  scrubEdit: null, shotOpen: null, slim: false, rowOpen: null, toneCatches: null, dialogFresh: false,
  // The add sheet and the spot it's for: { key, before, piece, ahead, kit, q, active, write, back }
  ins: null,
  // The sheet just opened on a spot, which the paint then scrolls to
  insFresh: false,
  // Due steps turned away with Not now, newest last
  notNow: (stored(NOT_NOW_KEY) || '').split('\n').filter(Boolean),
  // The due step just pressed, by its move, hidden until its step lands
  dueTaken: null,
  // A set blank reopened to change it: { id, blank }
  fillEdit: null,
  // A waiting step's words opened to change them: { id }
  textEdit: null,
  // The lane whose name is being typed
  naming: null,
  // Which kinds of update the pergola's lists show
  sift: stored(SIFT_KEY) ?? (stored(OLD_SIFT_KEY) ? 'finding ' + stored(OLD_SIFT_KEY) : SIFT_START),
  // The lane the open sheet, row or edit belongs to, on the pergola's page
  at: null,
}
var pending = {}
var lastNotice = null
var lastNav = null
var lastBody = ''
var lastSpoken = ''
// The filter's pending word count for the screen reader
var insSaid = null
// Puts a due step back when the add it was pressed for never landed
var dueBack = null
var mac = /Mac|iPhone|iPad/.test(navigator.userAgent)
var page = document.getElementById('page')

// A narrow panel's tabs wear these over their names. The pergola's own mark is drawn in the stylesheet, so it
// has none here
document.querySelectorAll('.tab-icon').forEach(function (el) { el.innerHTML = iconNamed(el.getAttribute('data-icon')) })
// Below this width the Work page is the slim view. It's where a wide row runs out of room for its
// name beside the status and tools
var narrow = window.matchMedia('(max-width: 560px)')
ui.slim = narrow.matches
narrow.addEventListener('change', function () {
  ui.slim = narrow.matches
  render()
})

// The lane a control sits in on the pergola's page, or null anywhere else
function laneAround(el) {
  var box = el && el.closest && el.closest('[data-lane]')
  return box ? box.getAttribute('data-lane') : null
}

// The session a press is about: the open lane on the pergola's page, else this one
function here() {
  if (route !== 'pergola') return state
  var lane = ((state.pergola || {}).lanes || []).filter(function (l) { return l.id === ui.at })[0]
  return (lane && lane.line) || state
}

// What's open belongs to one lane at a time
function enterLane(id) {
  if (ui.at === id) return
  Object.assign(ui, { at: id, ins: null, rowOpen: null, fillEdit: null, textEdit: null, piece: null })
  delete drafts['ins-q']
  delete drafts['ins-write']
}

// A pick that outlives the page; private windows and blocked storage just forget it
function stored(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key)
    localStorage.setItem(key, value)
  } catch (err) {
    return null
  }
  return value
}

// ---------- talking to the mod ----------

var ASK_FAILED = 'The session did not answer'

// The session cookie rides along on its own; the header is what a cross-site form can't send
function post(act) {
  return fetch('/api/act', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-trellis': 'page' },
    body: JSON.stringify(act),
  }).catch(function () {
    throw new Error('Trellis is reconnecting. Press that again in a moment')
  }).then(function (res) {
    if (!res.ok) throw new Error('The session did not take that (' + res.status + ')')
  })
}

// A question that waits for its own answer, as opposed to a press, whose result comes back as
// the next state
function ask(type, params) {
  return fetch('/api/ask', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-trellis': 'page' },
    body: JSON.stringify(Object.assign({ type: type }, params)),
  })
    .then(function (res) {
      if (!res.ok) throw new Error(ASK_FAILED)
      return res.json()
    })
    .then(function (answer) {
      if (!answer.ok) throw new Error(answer.error || ASK_FAILED)
      return answer.value
    })
}

var rev = 0
// The page files this page was drawn from
var build = null

// Opens a step's editor again on the words that didn't save, unless the step has run or another is open
function reopenStep(key) {
  var opened = false
  here().line.steps.forEach(function (x) {
    if (x.state !== 'next') return
    if (key === 'text-' + x.id && !ui.textEdit) {
      ui.textEdit = { id: x.id }
      opened = true
    }
    ;(x.parts || []).forEach(function (p) {
      if (!p.blank || key !== 'fill-' + x.id + '-' + p.blank || ui.fillEdit) return
      ui.fillEdit = { id: x.id, blank: p.blank }
      opened = true
    })
  })
  if (opened) render()
  return opened
}

// Opens the scrub editor again on the boxes that didn't save
function reopenBoxes(frame, boxes) {
  var picked = state.montage && state.montage.picked
  var at = picked ? picked.frames.findIndex(function (f) { return f.id === frame && f.image }) : -1
  if (route !== 'montage' || ui.scrubEdit || at < 0) return
  ui.montageStep = { key: picked.key, i: at }
  ui.scrubEdit = { frame: frame, boxes: boxes, sel: null }
  render()
}

// A failed press hands back what was typed for it, unless the field has something new in it
function restoreDraft(restore) {
  if (!restore || !restore.key) return
  if (restore.boxes) return reopenBoxes(restore.key.slice('scrub-'.length), restore.boxes)
  // Words for a lane go back in that lane, and never into one opened since
  if (restore.lane && restore.kind && !ui.tend) {
    enterLane(restore.lane)
    ui.tend = { lane: restore.lane, kind: restore.kind }
  } else if (restore.lane && !restore.kind && ui.at !== restore.lane) return
  if ((drafts[restore.key] || '').trim()) return
  drafts[restore.key] = restore.text
  if (restore.kind) render()
  if (reopenStep(restore.key)) return
  var field = page.querySelector('[data-keep="' + restore.key + '"]')
  if (!field) return
  field.value = restore.text
  if (field.tagName === 'TEXTAREA') grow(field)
}

// One submit per form until the session has it: a second press or another Enter is dropped
function submitOnce(form, button, act) {
  var key = pendingKey(form)
  pending[key] = true
  return press(button || form, act).then(function (ok) {
    delete pending[key]
    return ok
  })
}

// Opens a lane's tray on its question, for the bar's Answer button
function answerLane(id) {
  var lane = ((state.pergola || {}).lanes || []).filter(function (l) { return l.id === id })[0]
  if (!lane || !asksYou(lane)) return
  enterLane(id)
  ui.tend = { lane: id, kind: 'answer' }
  ui.refocus = 'keep:tend-' + id
  render()
}

function apply(next) {
  var isFirst = !state
  state = next
  // A bar button asked for a page: the tab goes there, unless it was opened on it just now
  var nav = state.nav
  var jump = null
  var asked = null
  if (nav && nav.id !== lastNav) {
    asked = nav.lane
    if (lastNav !== null && routeOf('/' + nav.route) !== route) jump = nav.route
    lastNav = nav.id
  }
  if (jump) go(jump)
  else render()
  if (isFirst) comeBack()
  // After the jump, which puts focus on the page and closes what was open
  if (asked) answerLane(asked)
  laneNews()
  speak()
  laneNotices()
  // The notice already showing when the page loads is old news; every one after it is new
  var notice = state.notice
  if (lastNotice !== null && notice && notice.id !== lastNotice) {
    toast(notice.text, notice.tone)
    restoreDraft(notice.restore)
  }
  lastNotice = notice ? notice.id : 0
}

// Where each lane stood at the last state, so a change is spoken and a repeat isn't. The first look is
// where things already were
var laneStood = null
function laneNews() {
  if (!state.pergola) return void (laneStood = null)
  var now = {}
  var news = []
  state.pergola.lanes.forEach(function (l) {
    var asks = l.said && l.said.needs ? l.said.note : ''
    var was = laneStood && laneStood[l.id]
    now[l.id] = { title: l.title, status: statusOf(l), asks: asks, needs: needsYou(l) }
    if (!laneStood) return
    if (!was) return news.push(l.title + ' added')
    // A question is read out itself, and so is the next one after it
    if (asks && asks !== was.asks) news.push(l.title + ' asks: ' + asks)
    // Working and back is what lanes do all day. Only what needs somebody, or ends a lane, is news
    else if (was.status !== now[l.id].status && ((now[l.id].needs && !was.needs) || l.away || l.handoff)) news.push(l.title + ': ' + now[l.id].status)
  })
  Object.keys(laneStood || {}).forEach(function (id) {
    if (!now[id]) news.push(laneStood[id].title + ' taken off')
  })
  laneStood = now
  if (news.length) saidFirst = [saidFirst].concat(news).filter(Boolean).join('. ')
}

// What a lane said back to a press made here. What it had already said when the page opened is old news
var laneSaid = {}
function laneNotices() {
  ((state.pergola || {}).lanes || []).forEach(function (l) {
    var said = l.line && l.line.notice
    var id = said ? said.id : 0
    if (l.id === ui.at && laneSaid[l.id] !== undefined && id && id !== laneSaid[l.id]) toast(l.title + ': ' + said.text, said.tone)
    laneSaid[l.id] = id
  })
}

// Something here would be lost by starting over: words being typed, boxes being drawn, a drag
function isMidway() {
  return !!(ui.scrubEdit || drag || stepDrag || held) || Object.keys(drafts).some(function (k) { return String(drafts[k] || '').trim() })
}

// The updated page opens where this one was
var BACK = 'trellis-back'
function startOver() {
  var on = document.activeElement
  var isIn = on && on !== page && page.contains(on)
  try {
    sessionStorage.setItem(BACK, JSON.stringify({ route: route, earlier: ui.earlier, top: window.scrollY, key: isIn ? keyOf(on) : '', lane: isIn ? laneAround(on) : null }))
  } catch (err) { /* No storage, so it opens at the top */ }
  location.reload()
}
function comeBack() {
  var was = null
  try {
    was = JSON.parse(sessionStorage.getItem(BACK))
    sessionStorage.removeItem(BACK)
  } catch (err) { /* Nothing kept */ }
  if (!was || was.route !== route) return
  ui.earlier = was.earlier
  render()
  window.scrollTo(0, was.top)
  var el = was.key && findKey(was.key, was.lane)
  if (el) el.focus({ preventScroll: true })
  saidFirst = 'Trellis was updated'
}

// Asks for the next state and waits; the server answers when one lands or after a while empty
function poll() {
  var offline = document.getElementById('offline')
  fetch('/api/poll?after=' + rev)
    .then(function (res) {
      if (res.status === 204) return null
      if (!res.ok) throw new Error('poll ' + res.status)
      return res.json()
    })
    .then(function (body) {
      offline.hidden = true
      if (body && body.state) {
        if (build === null) build = body.build
        // Trellis was updated under this page. It starts over once nothing is being typed
        else if (body.build && body.build !== build && !isMidway()) return startOver()
        rev = body.rev
        apply(body.state)
      }
      poll()
    })
    .catch(function () {
      offline.hidden = false
      setTimeout(poll, RETRY_MS)
    })
}

// ---------- drawing ----------

// What each page draws from, so a push that changes nothing on this page repaints nothing
function bodyOf() {
  return JSON.stringify({ route: route, ui: { kit: ui.kit, piece: livePiece(), filter: ui.filter, lane: ui.lane, workLanes: ui.workLanes, lanesOpen: ui.lanesOpen, confirm: ui.confirm, kitFile: ui.kitFile, step: stepShown(), montageStep: ui.montageStep, moreOpen: ui.moreOpen, flagEdit: ui.flagEdit, scrubEdit: ui.scrubEdit, shotOpen: ui.shotOpen, slim: ui.slim, rowOpen: ui.rowOpen, tone: ui.tone, toneHelp: ui.toneHelp, toneCatches: ui.toneCatches, tonePick: ui.tonePick, toneStitch: ui.toneStitch, at: ui.at, tend: ui.tend, earlier: ui.earlier, ins: ui.ins, notNow: ui.notNow, dueTaken: ui.dueTaken, fillEdit: ui.fillEdit, textEdit: ui.textEdit, naming: ui.naming, sift: ui.sift }, parts: PAGES[route].parts(state) })
}

// A control's name across repaints: the same press, field or link finds itself again
function keyOf(el) {
  if (!el || !el.getAttribute) return ''
  if (el.getAttribute('data-keep')) return 'keep:' + el.getAttribute('data-keep')
  if (el.getAttribute('data-act')) return 'act:' + el.getAttribute('data-act') + (el.getAttribute('data-args') || '')
  if (el.getAttribute('data-ui')) return 'ui:' + el.getAttribute('data-ui') + (el.getAttribute('data-args') || '')
  if (el.getAttribute('data-change')) return 'change:' + el.getAttribute('data-change')
  if (el.getAttribute('data-form')) return 'form:' + el.getAttribute('data-form') + (el.getAttribute('data-args') || '')
  if (el.getAttribute('data-focus')) return 'focus:' + el.getAttribute('data-focus')
  return el.id ? 'id:' + el.id : ''
}

// `lane` narrows it to one card. Null looks everywhere, and leaving it out means the lane in use. Two lanes
// can hold the same press, so one whose card is gone finds nothing
function findKey(key, lane) {
  var from = route === 'pergola' && (lane === undefined ? ui.at : lane)
  var root = from ? page.querySelector('[data-lane="' + CSS.escape(from) + '"]') : page
  if (!root) return null
  var all = root.querySelectorAll('button, input, textarea, select, a, [role="button"], [data-focus]')
  for (var i = 0; i < all.length; i++) if (keyOf(all[i]) === key) return all[i]
  return null
}

// A step at either end of its line can't go further that way, so focus crosses to its other Move button
function otherMove(el) {
  return el.getAttribute('data-act') === 'move' ? el.parentElement.querySelector('[data-act="move"]:not([disabled])') : null
}

function laneCards() {
  return Array.prototype.slice.call(page.querySelectorAll('.lane-card'))
}

// Where focus goes on the pergola's page when the control it was on is gone: a lane just added, the same
// lane's Tend button, the name of the lane now in that place, or the list to add one from. A key already on
// its way down, or the rest of a sentence, must not press anything on another lane or start a session, so
// those land on a name
function nearLane(key, lane, index) {
  var added = /^act:laneAdd(\{.*\})$/.exec(key)
  var id = added ? JSON.parse(added[1]).lane : lane
  if (!id) return null
  var cards = laneCards()
  var own = cards.filter(function (c) { return c.getAttribute('data-lane') === id })[0]
  var card = own || cards[Math.min(index, cards.length - 1)]
  if (!card) return document.getElementById('lanes-add')
  return (own && key.indexOf('keep:') !== 0 && own.querySelector('[data-ui="tend"]')) || card.querySelector('h2')
}

function paint() {
  page.innerHTML = PAGES[route].view(state, { ui: ui, drafts: drafts, mac: mac })
}

// Lists that keep their place through a repaint, for as long as they show the same thing
function keptScrolls() {
  return [].slice.call(page.querySelectorAll('[data-shows]')).map(function (el) {
    return { shows: el.getAttribute('data-shows'), left: el.scrollLeft, top: el.scrollTop }
  })
}

function putScrolls(kept) {
  page.querySelectorAll('[data-shows]').forEach(function (el) {
    var was = kept.filter(function (k) { return k.shows === el.getAttribute('data-shows') })[0]
    if (!was) return
    el.scrollLeft = was.left
    el.scrollTop = was.top
  })
}

// Puts right what the last paint had nowhere to draw. True when it needs drawing again
function mendOpen() {
  // A big view whose montage or strip is gone is shut, or it would open by itself when they're back
  if (ui.shotOpen && !page.querySelector('[data-shot-dialog]')) ui.shotOpen = null
  if (route === 'pergola' && ui.ins && !page.querySelector('.ins-open')) ui.ins = null
  if (route !== 'checks' || !ui.ins || page.querySelector('.ins-open')) return false
  // When the step below the open spot has started or gone, the sheet moves to the end of that group
  // with everything typed in it. With no such group left it closes
  var end = (ui.ins.piece || '') + ':end'
  if (ui.ins.key === end) {
    ui.ins = null
    return true
  }
  Object.assign(ui.ins, { key: end, before: null, ahead: false })
  saidFirst = 'That step has started, so this adds at the end'
  return true
}

var held = false
document.addEventListener('pointerdown', function () { held = true }, true)
document.addEventListener('click', function () { held = false }, true)
;['pointerup', 'pointercancel'].forEach(function (kind) {
  // The click comes right after the button is let go, and the page catches up after that
  document.addEventListener(kind, function () {
    setTimeout(function () {
      held = false
      render()
    }, 0)
  }, true)
})
// Let go somewhere the page can't see
window.addEventListener('blur', function () { held = false })

function render() {
  // A box or a check mid-drag keeps the element it's moving; the page catches up when it lets go.
  // An open toolkit menu keeps the button it hangs from the same way
  // A button held down keeps itself too, or a repaint before it's let go would lose the press
  if (!state || drag || stepDrag || kitMenu || held) return
  // The pergola moved to another session, or was let go
  if (route === 'pergola' && !state.pergola) route = 'checks'
  renderTop()
  renderJobs()
  var body = bodyOf()
  if (body === lastBody) return
  lastBody = body

  var focus = document.activeElement
  var inPage = focus && focus !== page && page.contains(focus)
  var focusKey = inPage ? keyOf(focus) : ''
  var focusLane = inPage ? laneAround(focus) : null
  var laneIndex = focusLane ? laneCards().findIndex(function (c) { return c.getAttribute('data-lane') === focusLane }) : -1
  var inStatus = inPage && !!focus.closest('.standing')
  var start = inPage && 'selectionStart' in focus ? focus.selectionStart : null
  var end = inPage && 'selectionEnd' in focus ? focus.selectionEnd : null
  var scroll = page.querySelector('.scroll-list')
  var listTop = scroll ? scroll.scrollTop : 0

  var scrolled = keptScrolls()

  isPainting = true
  paint()
  // What a view was open on can go while it's open: a step runs, a montage is rebuilt
  if (mendOpen()) {
    paint()
    lastBody = bodyOf()
  }

  var again = page.querySelector('.scroll-list')
  if (again) again.scrollTop = listTop
  putScrolls(scrolled)
  page.querySelectorAll('textarea.field').forEach(grow)
  afterPaint()
  reachCut()
  Object.keys(pending).forEach(function (key) {
    var el = findPending(key)
    if (el) markPending(el)
  })

  var target = null
  if (ui.refocus === 'menu:first') {
    target = page.querySelector('.menu-list [role="menuitem"]')
    ui.refocus = null
  } else if (ui.refocus) {
    target = findKey(ui.refocus)
    // A control the next state brings, such as a just-saved tone's row, is waited for a moment
    if (target || Date.now() > ui.refocusUntil) ui.refocus = null
  } else if (inPage) {
    target = findKey(focusKey, focusLane)
    if (target && target.disabled) target = otherMove(target)
    if (!target && route === 'pergola') target = nearLane(focusKey, focusLane, laneIndex)
    if (!target) target = page.querySelector('[data-autofocus]') || (inStatus && page.querySelector('.standing-acts .btn')) || page
  }
  if (target) {
    target.focus({ preventScroll: true })
    if (start != null && target.setSelectionRange && keyOf(target) === focusKey) target.setSelectionRange(start, end)
  }
  // After focus is back where it was, since a card opened by focus goes by that
  isPainting = false
  explainRepaint()
}
// Taking the old page out and putting focus back isn't somebody moving focus
var isPainting = false

// A status or folder that's trailed off can be reached by keyboard, to hear or see all of it
function reachCut() {
  page.querySelectorAll('.lane-status, .lane-folder[data-if-cut]').forEach(function (el) {
    if (isCut(el)) {
      el.setAttribute('data-focus', el.className)
      el.setAttribute('tabindex', '0')
    }
  })
}

// ---------- explain cards ----------

// A check or skill explains itself after a long hover or a long focus: quick enough to find, slow
// enough that passing over a row never pops a card. Repaints keep the card on whatever replaced
// its row under the pointer
var EXPLAIN_MS = 1500
var EXPLAIN_GAP = 8
// Long enough to cross from the words to their card
var EXPLAIN_LEAVE_MS = 500
var leaveTimer = null
var explainCard = document.createElement('div')
explainCard.className = 'explain-card'
explainCard.id = 'explain-card'
explainCard.setAttribute('role', 'tooltip')
explainCard.hidden = true
document.body.appendChild(explainCard)
var HAS_CARD = '[data-explain], [data-more]'

// Whether the page trails any of its words off. What's there for a screen reader is always clipped
function isCut(el) {
  return [el].concat([].slice.call(el.querySelectorAll('*'))).some(function (x) {
    if (x.classList.contains('sr-only')) return false
    var css = getComputedStyle(x)
    return (x.scrollWidth > x.clientWidth + 1 && css.textOverflow === 'ellipsis') || (x.scrollHeight > x.clientHeight + 1 && css.webkitLineClamp !== 'none')
  })
}

// The nearest element with a card to show from here. One that fits has nothing more to say
function cardAt(from) {
  var el = from && from.closest && from.closest(HAS_CARD)
  while (el && el.hasAttribute('data-if-cut') && !isCut(el)) el = el.parentElement.closest(HAS_CARD)
  return el
}
var explainAt = null
// Which one that is, to find it again after a repaint: its card, its label and what kind of row it is
var explainKey = null
var explainTimer = null
var explainBy = null
var pointerAt = null

function keyOfCard(el) {
  return JSON.stringify([laneAround(el), el.getAttribute('data-explain-label'), el.tagName, el.getAttribute('data-explain')])
}

function explainSoon(el, by) {
  if (el === explainAt) return
  // Focus put back on the same words after a repaint isn't a new look at them
  if (explainAt && !explainAt.isConnected && explainKey === keyOfCard(el)) return void (explainAt = el)
  explainHide()
  explainAt = el
  explainKey = keyOfCard(el)
  explainBy = by
  explainTimer = setTimeout(explainShow, EXPLAIN_MS)
}

function explainShow() {
  explainTimer = null
  var el = explainAnchor()
  if (!el || !explainFill(el)) return explainHide()
  explainCard.hidden = false
  el.setAttribute('aria-describedby', 'explain-card')
  explainPlace(el)
}

// The card's words for an element: false when the catalog has none for it
function explainFill(el) {
  // Words cut short on the page, in full
  var more = el.getAttribute('data-more')
  if (more) {
    explainCard.innerHTML = '<p class="explain-title">' + esc(el.getAttribute('data-explain-label')) + '</p><p class="explain-more">' + esc(more) + '</p>'
    return true
  }
  var entry = explainOf(state && state.explain, el.getAttribute('data-explain'))
  if (!entry) return false
  explainCard.innerHTML = '<p class="explain-title">' + esc(el.getAttribute('data-explain-label')) + '</p><dl>' +
    '<div><dt>What it is</dt><dd>' + esc(entry.what) + '</dd></div>' +
    '<div><dt>What it does</dt><dd>' + esc(entry.does) + '</dd></div>' +
    '<div><dt>Used for</dt><dd>' + esc(entry.for) + '</dd></div></dl>'
  return true
}

function explainHide() {
  clearTimeout(explainTimer)
  clearTimeout(leaveTimer)
  leaveTimer = null
  explainTimer = null
  if (explainAt && explainAt.isConnected) explainAt.removeAttribute('aria-describedby')
  explainAt = null
  explainBy = null
  explainCard.hidden = true
}

// The element the card belongs to now: the one it started on, or the one a repaint put in its place
function explainAnchor() {
  if (explainAt && explainAt.isConnected) return explainAt
  var again = null
  if (explainBy === 'pointer' && pointerAt) {
    var under = document.elementFromPoint(pointerAt.x, pointerAt.y)
    again = cardAt(under)
  } else if (explainBy === 'focus') {
    again = cardAt(document.activeElement)
  }
  // The pointer can be on the card itself by now, or the words can have moved
  if (!again || keyOfCard(again) !== explainKey) {
    var same = [].slice.call(page.querySelectorAll(HAS_CARD)).filter(function (el) { return keyOfCard(el) === explainKey })[0]
    if (same) again = same
  }
  explainAt = again
  if (again) explainKey = keyOfCard(again)
  return again
}

// Under the element, or above it when the bottom of the window has no room. With room in neither it goes
// as low as it fits, over the element. Never off the sides
function explainPlace(el) {
  var r = el.getBoundingClientRect()
  var w = explainCard.offsetWidth
  var h = explainCard.offsetHeight
  var left = Math.max(EXPLAIN_GAP, Math.min(r.left, window.innerWidth - w - EXPLAIN_GAP))
  var top = r.bottom + EXPLAIN_GAP
  if (top + h > window.innerHeight - EXPLAIN_GAP && r.top - h - EXPLAIN_GAP >= EXPLAIN_GAP) top = r.top - h - EXPLAIN_GAP
  top = Math.max(EXPLAIN_GAP, Math.min(top, window.innerHeight - h - EXPLAIN_GAP))
  explainCard.style.left = left + 'px'
  explainCard.style.top = top + 'px'
}

// After a repaint: follow the row that replaced the old one, or let the card go
function explainRepaint() {
  if (!explainAt || explainAt.isConnected) return
  var el = explainAnchor()
  if (!el) return explainHide()
  if (!explainCard.hidden) {
    if (!explainFill(el)) return explainHide()
    el.setAttribute('aria-describedby', 'explain-card')
    explainPlace(el)
  }
}

// The pointer went somewhere else, and what it's on now gets its own turn
function explainLeave() {
  explainHide()
  var el = pointerAt && cardAt(document.elementFromPoint(pointerAt.x, pointerAt.y))
  if (el) explainSoon(el, 'pointer')
}

document.addEventListener('pointerover', function (event) {
  pointerAt = { x: event.clientX, y: event.clientY }
  // The card itself can be hovered to read it, so moving onto it keeps it open
  var isOnCard = explainCard.contains(event.target)
  var el = isOnCard ? null : cardAt(event.target)
  if (isOnCard || (el && el === explainAt)) {
    clearTimeout(leaveTimer)
    leaveTimer = null
    return
  }
  // An open card waits for the pointer to reach it, whatever it crosses on the way
  if (!explainCard.hidden && explainBy === 'pointer') {
    if (!leaveTimer) leaveTimer = setTimeout(explainLeave, EXPLAIN_LEAVE_MS)
    return
  }
  if (el) explainSoon(el, 'pointer')
  else if (explainBy === 'pointer') explainHide()
})
document.addEventListener('pointermove', function (event) {
  pointerAt = { x: event.clientX, y: event.clientY }
}, { passive: true })
document.documentElement.addEventListener('pointerleave', function () {
  if (explainBy === 'pointer') explainHide()
})
document.addEventListener('focusin', function (event) {
  if (isPainting && explainBy === 'focus') return
  var el = cardAt(event.target)
  if (el && event.target.matches(':focus-visible')) explainSoon(el, 'focus')
  else if (explainBy === 'focus') explainHide()
})
document.addEventListener('focusout', function (event) {
  if (isPainting) return
  if (explainBy === 'focus' && (!event.relatedTarget || !explainAt || !explainAt.contains(event.relatedTarget))) explainHide()
})
document.addEventListener('pointerdown', explainHide, true)
document.addEventListener('scroll', explainHide, true)
window.addEventListener('blur', explainHide)
document.addEventListener('keydown', function (event) {
  if (event.key !== 'Escape' || explainCard.hidden) return
  // One press closes one thing
  event.stopImmediatePropagation()
  explainHide()
})
// A finger can't hover, so a tap on words that are cut short opens them
document.addEventListener('click', function (event) {
  if (event.pointerType !== 'touch' || explainCard.contains(event.target)) return
  var el = event.target.closest && event.target.closest('.fact-words, .lane-name h2, .lane-status, .lane-folder') && cardAt(event.target)
  if (!el) return
  explainAt = el
  explainKey = keyOfCard(el)
  explainBy = 'touch'
  explainShow()
})

// The help link goes to the docs for the page that's open
function renderHelp() {
  var docs = docsFor(route)
  var link = document.getElementById('top-help')
  if (link.href === docs.url) return
  link.href = docs.url
  link.title = docs.label
  link.setAttribute('aria-label', docs.label + ' (opens in a new tab)')
  link.innerHTML = icon('help')
}

function renderTop() {
  document.querySelectorAll('.tab').forEach(function (a) {
    if (a.getAttribute('data-route') === route) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  })
  var pergola = state.pergola
  document.getElementById('tab-pergola').hidden = !pergola
  var needs = pergola ? needing(pergola).length : 0
  document.getElementById('tab-needs').hidden = !needs
  document.getElementById('tab-needs').textContent = needs
  var count = document.getElementById('tab-count')
  var n = state.line.steps.length
  count.hidden = !n
  count.textContent = n
  count.setAttribute('aria-label', plural(n, 'check'))
  var at = state.at || {}
  document.getElementById('top-meta').innerHTML =
    (state.busy ? '<span class="working"><span class="dot" data-state="busy"></span>Claude is working</span>' : '') +
    (at.branch ? '<span class="chip mono" title="' + esc([at.place, at.branch].filter(Boolean).join(' · ')) + '">' + icon('branch') + esc(at.branch) + '</span>' : at.place ? '<span class="chip">' + esc(at.place) + '</span>' : '')
  renderHelp()
  document.title = 'Trellis · ' + state.summary.stage
}

var lastJobs = ''
var jobStates = null

// Long work as a small chip in the top bar while it runs, with a cancel; when it ends, a toast
// says how it went and the chip goes
function renderJobs() {
  var jobs = state.jobs || []
  var sig = JSON.stringify(jobs)
  if (sig === lastJobs) return
  lastJobs = sig
  var seen = {}
  jobs.forEach(function (j) {
    seen[j.id] = j.state
    var was = jobStates && jobStates[j.id]
    if (jobStates && was !== j.state && j.state !== 'running' && j.state !== 'cancelled' && (was === 'running' || was === undefined)) {
      toast(j.note || j.label, j.state === 'failed' ? 'critical' : 'success')
    }
  })
  jobStates = seen
  document.getElementById('top-jobs').innerHTML = jobs.filter(function (j) { return j.state === 'running' }).map(function (j) {
    var where = j.total ? ' · ' + (j.done + 1) + ' of ' + j.total : ''
    return '<span class="chip job-chip" role="status"><span class="spinner spinner-sm" aria-hidden="true"></span>' + esc(j.note || j.label) + esc(where) +
      '<button type="button" class="job-x" data-act="jobCancel"' + args({ id: j.id }) + named('Cancel ' + j.label) + '>' + icon('x') + '</button></span>'
  }).join('')
}

// One sentence for the screen reader when the stage moves, and never a repeat
// Something a repaint has to say, spoken with the status after it
var saidFirst = ''
function speak() {
  var s = state.summary
  var line = s.stage + '. ' + s.note
  // What a repaint just had to say goes with it, since one line would talk over the other. A status that
  // hasn't changed isn't said again
  var isNew = line !== lastSpoken
  if (!isNew && !saidFirst) return
  lastSpoken = line
  document.getElementById('live').textContent = [saidFirst, isNew ? line : ''].filter(Boolean).join('. ')
  saidFirst = ''
}

// ---------- toasts ----------

// A toast stays while the pointer or focus is on it, and has its own close button
function toast(text, tone) {
  if (!text) return
  var box = document.getElementById(tone === 'critical' ? 'alerts' : 'notes')
  var el = document.createElement('div')
  el.className = 'toast'
  el.setAttribute('data-tone', tone || 'neutral')
  el.innerHTML = icon(tone === 'critical' ? 'x' : tone === 'success' ? 'check' : 'info') + '<span>' + esc(text) + '</span>' +
    '<button type="button" class="icon-btn toast-close" aria-label="Dismiss">' + icon('x') + '</button>'
  var timer = null
  var leave = function () {
    el.setAttribute('data-out', '')
    setTimeout(function () { el.remove() }, 220)
  }
  var arm = function () {
    clearTimeout(timer)
    timer = setTimeout(leave, TOAST_MS)
  }
  var hold = function () { clearTimeout(timer) }
  el.addEventListener('mouseenter', hold)
  el.addEventListener('focusin', hold)
  el.addEventListener('mouseleave', arm)
  el.addEventListener('focusout', arm)
  el.querySelector('.toast-close').addEventListener('click', leave)
  box.appendChild(el)
  arm()
}

// ---------- input ----------

function readArgs(el) {
  try {
    return JSON.parse(el.getAttribute('data-args') || '{}')
  } catch (err) {
    return {}
  }
}

function markPending(el) {
  el.setAttribute('data-pending', '')
  el.setAttribute('aria-busy', 'true')
  el.setAttribute('aria-disabled', 'true')
}

// What a press waits under: its lane too, since two lanes can hold the same press
function pendingKey(el) {
  return JSON.stringify([laneAround(el), keyOf(el)])
}

function findPending(key) {
  var at = JSON.parse(key)
  return findKey(at[1], at[0])
}

function clearPending(key) {
  delete pending[key]
  var el = findPending(key)
  if (!el) return
  el.removeAttribute('data-pending')
  el.removeAttribute('aria-busy')
  el.removeAttribute('aria-disabled')
}

// Resolves true once the session took it; a failure says so and resolves false
function press(el, act) {
  var lane = laneAround(el)
  if (lane && act.type.indexOf('lane') !== 0) act = { type: 'lane', lane: lane, act: act }
  var key = pendingKey(el)
  pending[key] = true
  markPending(el)
  return post(act)
    .then(function () { return true })
    .catch(function (err) {
      toast(err.message, 'critical')
      return false
    })
    .then(function (ok) {
      setTimeout(function () { clearPending(key) }, PENDING_MS)
      return ok
    })
}

// Opens or closes a toolkit's file, asked for when the person opens it; an answer for a file
// they've since closed or swapped is dropped
function openKitFile(kit) {
  var open = !(ui.kitFile && ui.kitFile.kit === kit)
  ui.kitFile = open ? { kit: kit, loading: true } : null
  if (!open) return
  ask('kitFile', { kit: kit })
    .then(function (value) { return { kit: kit, file: value.file, text: value.text } })
    .catch(function (err) { return { kit: kit, error: err.message } })
    .then(function (shown) {
      if (!ui.kitFile || ui.kitFile.kit !== kit) return
      ui.kitFile = shown
      render()
    })
}

// The open step pane
function stepShown() {
  return ui.step && { name: ui.step.name }
}

// The row's one button once a skill of theirs runs the step
function stepBackKey(name) {
  return 'act:stepUnuse' + JSON.stringify({ name: name })
}

function stepOpenKey(name) {
  return 'ui:stepOpen' + JSON.stringify({ name: name, mode: 'use' })
}

// Opens or closes a step's picker
function openStep(name) {
  var same = ui.step && ui.step.name === name
  ui.step = same ? null : { name: name }
  if (!same) ui.refocus = 'id:step-use-' + name
}

function closeStep(name) {
  ui.step = null
  ui.refocus = stepOpenKey(name)
}

// The piece new checks go to: the one picked on the queue while it can still take checks
function livePiece() {
  if (!ui.piece || !state) return null
  var p = here().line.pieces.filter(function (x) { return x.id === ui.piece })[0]
  return p && p.state !== 'done' && p.state !== 'skipped' ? p.id : null
}

function confirmOff(refocusKey) {
  ui.confirm = null
  ui.refocus = refocusKey
  render()
}

document.addEventListener('click', function (event) {
  var nav = event.target.closest('a[data-route]')
  if (nav && !event.metaKey && !event.ctrlKey) {
    event.preventDefault()
    go(nav.getAttribute('data-route'))
    return
  }
  // A click anywhere but the open menu closes it
  if (ui.moreOpen && !event.target.closest('.case-more')) {
    ui.moreOpen = false
    render()
  }
  // A click outside the open help closes it
  if (ui.toneHelp && !event.target.closest('.help')) {
    ui.toneHelp = null
    render()
  }
  // A pick in the menu closes it too
  if (ui.moreOpen && event.target.closest('.menu-list [data-act], .menu-list [data-ui]')) ui.moreOpen = false
  // A click anywhere off the add sheet closes it, adding nothing. A + moves it to that spot, and a toast is
  // no part of the page under it
  if (ui.ins && !event.target.closest('.ins-open, .ins-plus, .toast')) {
    ui.ins = null
    render()
  }
  var uiEl = event.target.closest('[data-ui]')
  if (uiEl) {
    var a = readArgs(uiEl)
    var kind = uiEl.getAttribute('data-ui')
    if (laneAround(uiEl)) enterLane(laneAround(uiEl))
    if (kind === 'kit') ui.kit = a.kit
    if (kind === 'ins') openIns(a, null)
    if (kind === 'insClose') closeIns()
    if (kind === 'insWrite' && ui.ins) {
      ui.ins.write = true
      // Words from the filter come along; with none, anything written before is still there
      if (ui.ins.q || !drafts['ins-write']) drafts['ins-write'] = ui.ins.q || ''
      ui.refocus = 'keep:ins-write'
    }
    if (kind === 'insPick' && ui.ins) {
      ui.ins.write = false
      ui.refocus = 'keep:ins-q'
    }
    if (kind === 'fillEdit') {
      var was = (here().line.steps.filter(function (x) { return x.id === a.id })[0] || {}).parts || []
      var part = was.filter(function (p) { return p.blank === a.blank })[0]
      ui.fillEdit = { id: a.id, blank: a.blank }
      drafts['fill-' + a.id + '-' + a.blank] = part ? part.value : ''
      ui.refocus = 'keep:fill-' + a.id + '-' + a.blank
    }
    if (kind === 'textEdit') {
      var it = here().line.steps.filter(function (x) { return x.id === a.id })[0]
      ui.textEdit = { id: a.id }
      drafts['text-' + a.id] = it ? it.text : ''
      ui.refocus = 'keep:text-' + a.id
    }
    if (kind === 'textCancel' && ui.textEdit) {
      ui.refocus = 'ui:textEdit' + JSON.stringify(ui.textEdit)
      delete drafts['text-' + ui.textEdit.id]
      ui.textEdit = null
    }
    if (kind === 'fillCancel' && ui.fillEdit) {
      ui.refocus = 'ui:fillEdit' + JSON.stringify(ui.fillEdit)
      delete drafts['fill-' + ui.fillEdit.id + '-' + ui.fillEdit.blank]
      ui.fillEdit = null
    }
    if (kind === 'tend') {
      ui.tend = ui.tend && ui.tend.lane === a.lane ? null : { lane: a.lane, kind: uiEl.getAttribute('data-kind') }
      if (ui.tend) ui.refocus = 'keep:tend-' + a.lane
    }
    if (kind === 'sift') {
      var kinds = ui.sift.split(' ').filter(Boolean)
      var picked = a.mood || 'step'
      ui.sift = (kinds.indexOf(picked) >= 0 ? kinds.filter(function (k) { return k !== picked }) : kinds.concat(picked)).join(' ')
      stored(SIFT_KEY, ui.sift)
    }
    if (kind === 'earlier') ui.earlier = ui.earlier === a.lane ? null : a.lane
    if (kind === 'tendKind') ui.tend = { lane: a.lane, kind: a.kind }
    if (kind === 'notNow') {
      ui.notNow = ui.notNow.concat(a.key).slice(-NOT_NOW_MAX)
      stored(NOT_NOW_KEY, ui.notNow.join('\n'))
      ui.refocus = endKey(null)
      document.getElementById('live').textContent = uiEl.getAttribute('aria-label')
    }
    if (kind === 'insKit' && ui.ins) {
      showKit(a.kit)
    }
    if (kind === 'lane') ui.lane = a.lane || null
    if (kind === 'workLane') {
      var at = ui.workLanes.indexOf(a.lane)
      ui.workLanes = at >= 0 ? ui.workLanes.filter(function (l) { return l !== a.lane }) : ui.workLanes.concat([a.lane])
    }
    // Closing the lanes drops any picked, so a new piece never carries lanes that aren't showing
    if (kind === 'lanesOpen') {
      var open = !(ui.lanesOpen || ui.workLanes.length)
      ui.lanesOpen = open
      if (!open) ui.workLanes = []
    }
    if (kind === 'piece') ui.piece = livePiece() === a.id ? null : a.id
    if (kind === 'kitFile') openKitFile(a.kit)
    if (kind === 'confirm') {
      ui.confirm = a.id
      // Cancelling goes back to what opened it: `focus` names it outright, `back` by its confirm id
      ui.refocus = a.id ? null : a.focus || 'ui:confirm' + JSON.stringify({ id: a.back || 'montage-' + state.montage.picked.key })
    }
    if (kind === 'montageStep') {
      ui.montageStep = { key: a.key, i: a.i }
      ui.scrubEdit = null
    }
    // The deck opens the step it's on; the strip names one
    if (kind === 'shotOpen') {
      if (a.i !== undefined) ui.montageStep = { key: a.key, i: a.i }
      ui.shotOpen = { key: a.key, full: false }
      ui.dialogFresh = true
    }
    if (kind === 'rowOpen') ui.rowOpen = rowAfterPress(here().line, ui.rowOpen, a.id)
    if (kind === 'shotFull' && ui.shotOpen) ui.shotOpen.full = !ui.shotOpen.full
    if (kind === 'shotClose') shotDone()
    if (kind === 'scrubEdit') {
      var shown = state.montage.picked.frames.find(function (f) { return f.id === a.frame })
      ui.scrubEdit = { frame: a.frame, boxes: shown ? shown.cover.map(function (b) { return { x: b.x, y: b.y, w: b.w, h: b.h } }) : [], sel: null }
      ui.refocus = 'ui:scrubAdd'
    }
    if (kind === 'scrubPick' && ui.scrubEdit) {
      ui.scrubEdit.sel = a.i
      ui.refocus = 'keep:scrub-box-' + a.i
    }
    if (kind === 'scrubAdd' && ui.scrubEdit) {
      ui.scrubEdit.boxes.push({ x: 0.4, y: 0.45, w: 0.2, h: 0.06 })
      ui.scrubEdit.sel = ui.scrubEdit.boxes.length - 1
      ui.refocus = 'keep:scrub-box-' + ui.scrubEdit.sel
    }
    if (kind === 'scrubRemove' && ui.scrubEdit) dropBox()
    if (kind === 'scrubCancel') scrubDone(a.frame)
    if (kind === 'flagEdit') {
      ui.flagEdit = a.frame
      ui.refocus = 'keep:' + flagKey(a.frame)
    }
    if (kind === 'flagCancel') {
      ui.flagEdit = null
      delete drafts[flagKey(a.frame)]
      ui.refocus = 'ui:flagEdit' + JSON.stringify({ frame: a.frame })
    }
    if (kind === 'montageMore') {
      ui.moreOpen = !ui.moreOpen
      if (ui.moreOpen) ui.refocus = 'menu:first'
    }
    if (kind === 'stepOpen') openStep(a.name)
    if (kind === 'stepClose') closeStep(a.name)
    if (kind === 'toneHelp') ui.toneHelp = ui.toneHelp === a.key ? null : a.key
    if (kind === 'toneOpen') openTone(a)
    if (kind === 'toneClose') closeTone()
    if (kind === 'toneStitch') stored(TONE_STITCH_KEY, (ui.toneStitch = !ui.toneStitch) ? 'on' : 'off')
    if (kind === 'toneEditStitch' && ui.tone) ui.tone.stitch = !ui.tone.stitch
    if (kind === 'toneAllow' && ui.tone) {
      var allow = ui.tone.allow || []
      ui.tone.allow = allow.indexOf(a.id) > -1 ? allow.filter(function (x) { return x !== a.id }) : allow.concat(a.id)
      ui.refocus = 'ui:toneAllow' + JSON.stringify({ id: a.id })
    }
    if (kind === 'toneCatches') {
      if (a.id) {
        ui.toneCatches = a.id
        ui.dialogFresh = true
      } else catchesDone(a.back)
    }
    render()
    return
  }
  var el = event.target.closest('[data-act]')
  if (!el || el.disabled || el.hasAttribute('data-pending')) return
  var act = readArgs(el)
  act.type = el.getAttribute('data-act')
  if (laneAround(el)) enterLane(laneAround(el))
  if ((act.type === 'addMove' || act.type === 'lineUp') && act.piece === undefined) act.piece = livePiece()
  // The second press of a double click would land on the due step that slid into its place
  if (el.closest('.is-due') && event.detail > 1) return
  // A due row goes when its step lands, and focus goes on to the line's Add
  if (el.closest('.is-due')) {
    ui.refocus = endKey(null)
    ui.refocusUntil = Date.now() + REFOCUS_WAIT_MS
    // It goes at once, before a second press can add it twice. If the add never lands it comes back
    takeDue(act.move)
  }
  // A pick from the add sheet adds it, closes the sheet, and puts focus back where it was opened from
  if (el.closest('.ins-open') && ui.ins) {
    ui.refocus = insBack()
    ui.refocusUntil = Date.now() + REFOCUS_WAIT_MS
    ui.ins = null
    // The sheet goes at once, without waiting for the step to land
    render()
  }
  // A tone check runs on what the Text box names, or on the work's own prose when it's empty
  if (act.type === 'toneCheck') {
    act.text = (drafts[TEXT_KEY] || '').trim()
    act.stitch = !!ui.toneStitch
  }
  if (act.type === 'montageDrop' || act.type === 'toneDelete') ui.confirm = null
  if (act.type === 'montageCover') {
    // The boxes as they stand now: a nudge moves a box in place without a repaint
    if (ui.scrubEdit) act.boxes = ui.scrubEdit.boxes
    scrubDone(act.frame)
  }
  if (act.type === 'toneDelete' && ui.tone && ui.tone.id === act.id) closeTone()
  // Removing a flag leaves focus on Add flag in its place
  if (act.type === 'montageFlag' && !act.on) {
    delete drafts[flagKey(act.frame)]
    ui.refocus = 'ui:flagEdit' + JSON.stringify({ frame: act.frame })
  }
  if (act.type === 'stepUse' || act.type === 'stepUnuse' || act.type === 'stepLane') {
    // The pressed button goes with the pane; focus lands on the row's one button as the next state
    // draws it: Use ours once their skill runs the step, Use mine otherwise
    ui.step = null
    ui.refocus = act.type === 'stepUse' ? stepBackKey(act.name) : stepOpenKey(act.name)
    ui.refocusUntil = Date.now() + REFOCUS_WAIT_MS
  }
  press(el, act).then(function (ok) {
    if (!ok && act.type === 'montageCover') reopenBoxes(act.frame, act.boxes)
  })
})

// ---------- a lane's name ----------

function startName(el) {
  var lane = laneAround(el)
  if (!lane) return
  explainHide()
  ui.naming = lane
  delete drafts['name-' + lane]
  render()
  var box = page.querySelector('.lane-rename')
  if (box) {
    box.focus()
    box.select()
  }
}
// Left empty, the lane goes by its session's own name again
function saveName(box) {
  var lane = ui.naming
  if (!lane || !box) return
  var name = box.value.replace(/\s+/g, ' ').trim()
  var at = ((state.pergola || {}).lanes || []).filter(function (l) { return l.id === lane })[0]
  endName(lane, document.activeElement === box)
  if (!at || name === at.title) return
  // Shown right away, since the hub's own word is a moment behind
  if (name) at.title = name
  render()
  post({ type: 'laneName', lane: lane, name: name }).catch(function (err) { toast(err.message, 'critical') })
}
function endName(lane, isFocused) {
  ui.naming = null
  delete drafts['name-' + lane]
  if (isFocused) ui.refocus = 'focus:title'
  ui.refocusUntil = Date.now() + REFOCUS_WAIT_MS
  ui.at = isFocused ? lane : ui.at
  render()
}
document.addEventListener('dblclick', function (event) {
  var el = event.target.closest && event.target.closest('h2.lane-title')
  if (el && !ui.naming) startName(el)
})
document.addEventListener('keydown', function (event) {
  // Not Enter: focus lands on a title when the lane above it goes, and a stray one has to do nothing there
  if (event.key === 'F2' && event.target.matches && event.target.matches('h2.lane-title')) {
    event.preventDefault()
    startName(event.target)
  } else if (event.key === 'Escape' && event.target.matches && event.target.matches('.lane-rename')) {
    event.stopImmediatePropagation()
    endName(ui.naming, true)
  }
})
document.addEventListener('focusout', function (event) {
  if (!isPainting && event.target.matches && event.target.matches('.lane-rename')) saveName(event.target)
})

document.addEventListener('submit', function (event) {
  var form = event.target.closest('[data-form]')
  if (!form) return
  event.preventDefault()
  if (pending[pendingKey(form)]) return
  var kind = form.getAttribute('data-form')
  var act = readArgs(form)
  act.type = kind
  if (kind === 'stepUse') {
    act.skill = form.querySelector('select').value
    ui.step = null
    ui.refocus = stepBackKey(act.name)
    ui.refocusUntil = Date.now() + REFOCUS_WAIT_MS
    return press(form.querySelector('[type="submit"]'), act)
  }
  if (kind === 'stepLane') {
    act.lane = form.querySelector('[name="lane"]').value
    act.skill = form.querySelector('[name="skill"]').value
    ui.step = null
    ui.refocus = stepOpenKey(act.name)
    return press(form.querySelector('[type="submit"]'), act)
  }
  if (kind === 'laneName') return saveName(form.querySelector('input'))
  if (kind === 'laneTend') return submitTend(form, act)
  if (kind === 'work') return submitWork(form, act, event.submitter)
  if (kind === 'insWrite') return submitWrite(form, act)
  if (kind === 'fill') ui.fillEdit = null
  if (kind === 'stepText') {
    act.type = 'retext'
    ui.refocus = 'ui:textEdit' + JSON.stringify({ id: act.id })
    ui.refocusUntil = Date.now() + REFOCUS_WAIT_MS
    ui.textEdit = null
  }
  if (kind === 'toneSave') return saveTone(form)
  if (kind === 'toneApply') return applyTone(form, act)
  if (kind === 'toneAsk') return askTone(form, act)
  var input = form.querySelector('[data-keep]')
  var key = input.getAttribute('data-keep')
  var value = input.value.trim()
  if (!value) return input.focus()
  if (kind === 'add') {
    act.text = value
    act.piece = livePiece()
  }
  if (kind === 'fill') act.value = value
  if (kind === 'stepText') act.text = value
  if (kind === 'kitAdd') act.text = value
  if (kind === 'newKit') act.label = value
  if (kind === 'bootstrap') act.ask = value
  if (kind === 'montageFlag') {
    act.on = true
    act.note = value
    return press(form.querySelector('[type="submit"]'), act).then(function (ok) {
      if (!ok || ui.flagEdit !== act.frame) return
      ui.flagEdit = null
      delete drafts[key]
      ui.refocus = 'ui:flagEdit' + JSON.stringify({ frame: act.frame })
      render()
    })
  }
  // What was typed stays until the session takes it, and comes back if the press fails
  act.draft = key
  submitOnce(form, form.querySelector('[type="submit"]'), act).then(function (ok) {
    if (!ok) return reopenStep(key)
    var current = page.querySelector('[data-keep="' + key + '"]')
    if (current && current.value.trim() !== value) return
    drafts[key] = ''
    if (current) {
      current.value = ''
      if (current.tagName === 'TEXTAREA') grow(current)
    }
  })
})

// The count beside a note's box, kept up as it's typed. It's read out when it changes level, not at every key
function showRoom(box) {
  var room = noteRoom(box.value, Number(box.getAttribute('data-note-max')))
  var shown = document.getElementById('tend-room')
  var isOver = room.level === 'over'
  if (room.level !== shown.getAttribute('data-level')) document.getElementById('live').textContent = isOver ? room.words + '. Shorten it to send' : room.words
  shown.setAttribute('data-level', room.level)
  shown.textContent = room.words
  if (isOver) box.setAttribute('aria-invalid', 'true')
  else box.removeAttribute('aria-invalid')
  box.form.querySelector('[type="submit"]').disabled = isOver
}

// A note to a lane. Its tray closes once it's sent, and focus goes back to the button that opened it
function submitTend(form, act) {
  var box = form.querySelector('[data-keep]')
  var how = tendOf(ui.tend && ui.tend.kind)
  act.kind = how.kind
  act.note = box.value.trim()
  // Enter gets here with Send turned off
  if (noteRoom(box.value, Number(box.getAttribute('data-note-max'))).level === 'over') return
  if (!act.note && !how.isAlone) {
    ui.tend.isEmpty = true
    ui.refocus = 'keep:tend-' + act.lane
    return render()
  }
  submitOnce(form, form.querySelector('[type="submit"]'), act).then(function (ok) {
    if (!ok) return
    delete drafts['tend-' + act.lane]
    if (!ui.tend || ui.tend.lane !== act.lane) return
    ui.tend = null
    ui.refocus = 'ui:tend' + JSON.stringify({ lane: act.lane })
    render()
  })
}

// Writing your own in the add sheet: it goes in as a check at that spot, and the sheet closes
function submitWrite(form, act) {
  var box = form.querySelector('textarea')
  var value = box.value.trim()
  if (!value) return box.focus()
  act.type = 'insert'
  act.text = value
  act.draft = 'ins-write'
  if (ui.ins) {
    ui.refocus = insBack()
    ui.refocusUntil = Date.now() + REFOCUS_WAIT_MS
  }
  var was = ui.ins
  submitOnce(form, form.querySelector('[type="submit"]'), act).then(function (ok) {
    if (!ok) return
    // Only what was sent is cleared: the sheet may be open somewhere else by now
    if (drafts['ins-write'] === undefined || (drafts['ins-write'] || '').trim() === value) delete drafts['ins-write']
    if (ui.ins !== was) return
    delete drafts['ins-q']
    ui.ins = null
    render()
  })
}

// The Work box: Start or Add lane, with the lanes picked. Start with lanes lined up needs no text
function submitWork(form, act, submitter) {
  var input = form.querySelector('[data-keep]')
  var value = input.value.trim()
  act.how = submitter && submitter.value === 'lane' ? 'lane' : 'start'
  act.text = value
  act.lanes = ui.workLanes.slice()
  var linedUp = state.line.pieces.length > 0 && !state.line.forking
  if (!value && !(act.how === 'start' && linedUp)) return input.focus()
  act.draft = 'work-draft'
  submitOnce(form, submitter, act).then(function (ok) {
    if (!ok) return
    // Words typed while it was saving are the next piece of work
    if ((drafts['work-draft'] || '').trim() === value) drafts['work-draft'] = ''
    var current = page.querySelector('[data-keep="work-draft"]')
    if (current && current.value.trim() === value) {
      current.value = ''
      grow(current)
    }
    ui.workLanes = []
    ui.lanesOpen = false
    render()
  })
}

// ---------- tones ----------

var TONE_FIELDS = ['label', 'about', 'rules', 'words'].concat(CONTROLS.map(function (c) { return c.key }))

function clearToneDrafts() {
  TONE_FIELDS.forEach(function (f) { delete drafts[FIELD + f] })
}

// Opens the editor on a tone, holding only what it sets itself, or on a new tone starting from
// another; the same press again closes it
function openTone(a) {
  var same = ui.tone && ui.tone.id === a.id && (a.id != null || ui.tone.from === a.from)
  clearToneDrafts()
  if (same) {
    ui.tone = null
    return
  }
  var t = a.id != null ? toneById(state.tones, a.id) : null
  if (a.id != null && !t) return
  if (t && t.own) {
    var own = t.own
    drafts[FIELD + 'label'] = own.label || ''
    drafts[FIELD + 'about'] = own.about || ''
    drafts[FIELD + 'rules'] = (own.rules || []).join('\n')
    CONTROLS.forEach(function (c) { drafts[FIELD + c.key] = (own.voice || {})[c.key] || '' })
  }
  var from = t ? (t.source === 'personal' ? t.from : null) : a.from
  var base = t || toneById(state.tones, a.from) || {}
  ui.tone = { id: t ? t.id : null, from: from, stitch: !!base.stitch, allow: (base.allow || []).slice() }
  if (t && t.own && t.own.words) drafts[FIELD + 'words'] = t.own.words.join('\n')
  ui.refocus = 'keep:' + FIELD + 'label'
}

function closeTone() {
  var edit = ui.tone
  clearToneDrafts()
  ui.tone = null
  if (edit) ui.refocus = edit.id != null ? 'ui:toneOpen' + JSON.stringify({ id: edit.id }) : null
}

// The editor stays open until the session saved it: a refusal shows under the fields with
// everything typed still there
function saveTone(form) {
  var edit = ui.tone
  if (!edit) return
  var read = function (f) { return (drafts[FIELD + f] || '').trim() }
  var voice = {}
  CONTROLS.forEach(function (c) { voice[c.key] = read(c.key) })
  var input = {
    id: edit.id, from: edit.from, stitch: edit.stitch, voice: voice, label: read('label'), about: read('about'),
    rules: read('rules').split('\n').map(function (r) { return r.trim() }).filter(Boolean),
    allow: edit.allow,
  }
  // Blank keeps what it starts from
  if (read('words')) input.words = read('words').split('\n').map(function (w) { return w.trim() }).filter(Boolean)
  var button = form.querySelector('[type="submit"]')
  var key = pendingKey(button)
  if (pending[key]) return
  pending[key] = true
  markPending(button)
  ask('toneSave', input)
    .then(function (saved) {
      if (ui.tone !== edit) return
      closeTone()
      ui.refocus = 'ui:toneOpen' + JSON.stringify({ id: saved.id })
      ui.refocusUntil = Date.now() + REFOCUS_WAIT_MS
    })
    .catch(function (err) {
      if (ui.tone !== edit) return
      edit.error = err.message
      ui.refocus = 'keep:' + FIELD + 'label'
    })
    .then(function () {
      clearPending(key)
      render()
    })
}

// What to change about a tone, sent to Claude, which writes the tone's file; the dialog closes once
// the session took it
function askTone(form, act) {
  var text = (drafts[ASK_KEY] || '').trim()
  if (!text) return form.querySelector('[data-keep="' + ASK_KEY + '"]').focus()
  act.text = text
  act.draft = ASK_KEY
  press(form.querySelector('[type="submit"]'), act).then(function (ok) {
    if (!ok) return
    delete drafts[ASK_KEY]
    catchesDone(act.id)
    render()
  })
}

// The pasted text goes to Claude in the picked tone; it stays in the box until the session took it
function applyTone(form, act) {
  var input = form.querySelector('[data-keep="' + TEXT_KEY + '"]')
  var text = (drafts[TEXT_KEY] || '').trim()
  if (!text) return input.focus()
  var picked = pickedTone(state.tones, ui.tonePick)
  act.text = text
  act.tone = picked.id
  act.draft = TEXT_KEY
  act.stitch = ui.toneStitch
  press(form.querySelector('[type="submit"]'), act).then(function (ok) {
    if (!ok || (drafts[TEXT_KEY] || '').trim() !== text) return
    drafts[TEXT_KEY] = ''
    var current = page.querySelector('[data-keep="' + TEXT_KEY + '"]')
    if (current) {
      current.value = ''
      grow(current)
    }
  })
}

// ---------- dragging checks ----------

// A waiting check moves by dragging: before another waiting check of any group, onto a piece's row
// to go to the end of that piece, or onto Then for the end of the main line. The up and down
// buttons stay for the keyboard
var stepDrag = null
// The lane the drag started in, on the pergola's page
var dragLane = null
var DROP_CLASSES = ['drop-before', 'drop-after', 'drop-into', 'drop-gap', 'drop-start']

function clearDrop() {
  page.querySelectorAll('.drop-before, .drop-after, .drop-into, .drop-gap, .drop-start').forEach(function (el) {
    DROP_CLASSES.forEach(function (c) { el.classList.remove(c) })
  })
}

// A chip lands beside another waiting chip on its own lane, on whichever side the pointer is nearer.
// The whole cell counts, so the gap between two chips takes a drop too. Over a step that has already
// run, or the gap after it, the drop goes in front of the next step still waiting
function chipDropAt(cell, x) {
  var from = page.querySelector('.lane-line [data-drag="' + CSS.escape(stepDrag) + '"]')
  if (!from || laneAround(cell) !== dragLane || cell.contains(from)) return null
  var side = from.getAttribute('data-side')
  var cells = Array.prototype.slice.call(cell.parentElement.children)
  var waiting = cells.map(function (c) {
    var step = c.querySelector('[data-drag][data-side="' + side + '"]')
    return step === from ? null : step
  })
  var at = cells.indexOf(cell)
  var chip = waiting[at]
  var next = waiting.slice(at + 1).filter(Boolean)[0]
  var idOf = function (c) { return c ? c.getAttribute('data-drag') : null }
  // The chevron in the gap is what lights up. Ahead of the first step there isn't one, so its + does
  var ahead = function (c) {
    var li = c.closest('li')
    return li.previousElementSibling ? { el: li.previousElementSibling, how: 'drop-gap' } : { el: li, how: 'drop-start' }
  }
  if (!chip) return next ? Object.assign({ piece: null, before: idOf(next) }, ahead(next)) : null
  var box = chip.getBoundingClientRect()
  return x < box.left + box.width / 2
    ? Object.assign({ piece: null, before: idOf(chip) }, ahead(chip))
    : { piece: null, before: idOf(next), el: cell, how: 'drop-gap' }
}

// Where a drop over this element lands: { piece, before, el, how }, or null where nothing can land
function dropAt(event) {
  var cell = event.target.closest && event.target.closest('.lane-line > li')
  if (cell && stepDrag) return chipDropAt(cell, event.clientX)
  var row = event.target.closest && event.target.closest('.steps > li')
  if (!row || !stepDrag || laneAround(row) !== dragLane) return null
  if (row.hasAttribute('data-into')) return { piece: row.getAttribute('data-into') || null, before: null, el: row, how: 'drop-into' }
  if (!row.hasAttribute('data-drag')) return null
  var group = row.getAttribute('data-group') || null
  var box = row.getBoundingClientRect()
  if (event.clientY < box.top + box.height / 2) return { piece: group, before: row.getAttribute('data-step'), el: row, how: 'drop-before' }
  // The lower half lands before the next waiting check of the same group, or at its end
  var next = row.nextElementSibling
  while (next && !(next.hasAttribute('data-drag') && (next.getAttribute('data-group') || null) === group)) {
    if (next.hasAttribute('data-into')) next = null
    else next = next.nextElementSibling
  }
  return { piece: group, before: next ? next.getAttribute('data-step') : null, el: row, how: 'drop-after' }
}

page.addEventListener('dragstart', function (event) {
  var row = event.target.closest && event.target.closest('[data-drag]')
  if (!row) return
  stepDrag = row.getAttribute('data-drag')
  dragLane = laneAround(row)
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', stepDrag)
  row.classList.add('dragging')
  explainHide()
})

page.addEventListener('dragover', function (event) {
  var at = dropAt(event)
  if (!at || at.before === stepDrag) {
    clearDrop()
    return
  }
  event.preventDefault()
  event.dataTransfer.dropEffect = 'move'
  if (at.el.classList.contains(at.how)) return
  clearDrop()
  at.el.classList.add(at.how)
})

page.addEventListener('drop', function (event) {
  var at = dropAt(event)
  if (!at) return
  event.preventDefault()
  var id = stepDrag
  stepDrag = null
  clearDrop()
  var act = { type: 'drop', id: id, piece: at.piece, before: at.before }
  post(dragLane ? { type: 'lane', lane: dragLane, act: act } : act).catch(function (err) { toast(err.message, 'critical') })
})

page.addEventListener('dragend', function () {
  stepDrag = null
  clearDrop()
  page.querySelectorAll('.dragging').forEach(function (el) { el.classList.remove('dragging') })
  lastBody = ''
  render()
})

// Tabbing out of the add sheet closes it before focus lands on something the sheet covers
document.addEventListener('focusin', function (event) {
  if (!ui.ins || event.target.contains(page.querySelector('.ins-open')) || event.target.closest('.ins-open, .ins-plus, .toast')) return
  ui.ins = null
  render()
})

// Tabbing out of the open menu closes it
document.addEventListener('focusin', function (event) {
  if (!ui.moreOpen || (event.target.closest && event.target.closest('.case-more'))) return
  ui.moreOpen = false
  render()
})

document.addEventListener('input', function (event) {
  var el = event.target
  var key = el.getAttribute && el.getAttribute('data-keep')
  if (key) drafts[key] = el.value
  if (ui.tone && ui.tone.error && key && key.indexOf(FIELD) === 0) {
    ui.tone.error = null
    var invalid = document.getElementById(FIELD + 'label')
    if (invalid) invalid.removeAttribute('aria-invalid')
    var said = document.getElementById('tone-error')
    if (said) said.remove()
  }
  if (el.tagName === 'TEXTAREA') grow(el)
  if (el.hasAttribute('data-note-max')) showRoom(el)
  if (el.getAttribute('data-ui-input') === 'filter') {
    ui.filter = el.value
    render()
  }
  if (el.getAttribute('data-ui-input') === 'ins' && ui.ins) {
    ui.ins.q = el.value
    ui.ins.active = 0
    render()
    // What the filter left, said once it settles, since the list changes without moving focus
    var found = page.querySelectorAll('#ins-list [role="option"]').length
    clearTimeout(insSaid)
    insSaid = setTimeout(function () {
      document.getElementById('live').textContent = el.value.trim() ? (found ? found + (found === 1 ? ' match' : ' matches') : 'Nothing matches') : ''
    }, 400)
  }
})

document.addEventListener('change', function (event) {
  var el = event.target
  var kind = el.getAttribute && el.getAttribute('data-change')
  if (kind === 'insKit' && ui.ins) {
    // Picked with the keyboard, focus stays so the arrows can go on through the menu
    var byKey = !kitMenu
    kitMenu = false
    showKit(el.value)
    if (byKey) ui.refocus = 'keep:ins-more'
    render()
  }
  if (kind === 'tendKind' && ui.tend) {
    ui.tend = { lane: ui.tend.lane, kind: el.value }
    render()
  }
  if (kind === 'montagePick') post({ type: 'montagePick', key: el.value }).catch(function (err) { toast(err.message, 'critical') })
  if (kind === 'tonePick') {
    ui.tonePick = stored(TONE_PICK_KEY, el.value)
    render()
  }
  if (kind === 'toneFrom' && ui.tone) {
    // What it hadn't changed from the old start follows the new one
    var was = toneById(state.tones, ui.tone.from) || {}
    var now = toneById(state.tones, el.value) || {}
    var same = function (a, b) { return (a || []).slice().sort().join() === (b || []).slice().sort().join() }
    if (same(ui.tone.allow, was.allow)) ui.tone.allow = (now.allow || []).slice()
    if (!!ui.tone.stitch === !!was.stitch) ui.tone.stitch = !!now.stitch
    ui.tone.from = el.value
    render()
  }
})

// Opens the add sheet for a spot. `back` is the control to return to when it closes: the one the A key
// was pressed on, else the Add at the end of the spot's group
function openIns(a, back) {
  ui.ins = { key: a.key, before: a.before || null, piece: a.piece || null, ahead: !!a.ahead, kit: null, q: '', active: 0, back: back }
  drafts['ins-q'] = ''
  ui.insFresh = true
  ui.refocus = 'keep:ins-q'
}

// A tab, or a pick from the menu, is a fresh look at its own list, and the arrows and Enter go on
// working from the filter
function showKit(id) {
  ui.ins.kit = id
  ui.ins.active = 0
  ui.ins.q = ''
  drafts['ins-q'] = ''
  ui.refocus = 'keep:ins-q'
}

// The tabs that don't fit go in the menu at the end of the row; with room for all there's no menu.
// The menu's fixed width holds the row still when its label changes
var KIT_MENU_ROOM = 100
function fitKits() {
  var row = page.querySelector('.ins-kits')
  var more = row && row.querySelector('.ins-more')
  if (!more) return
  var on = more.value
  more.remove()
  if (row.scrollWidth <= row.clientWidth) return
  var room = row.getBoundingClientRect().left + row.clientWidth - KIT_MENU_ROOM
  var spare = [].slice.call(row.querySelectorAll('[data-kit]')).filter(function (tab, i) { return i > 0 && tab.getBoundingClientRect().right > room })
  var ids = spare.map(function (tab) { return tab.getAttribute('data-kit') })
  spare.forEach(function (tab) { tab.remove() })
  ;[].slice.call(more.options).forEach(function (o) { if (o.value && ids.indexOf(o.value) < 0) o.remove() })
  // Set again, since taking the picked option out makes the browser pick the next one
  more.value = ids.indexOf(on) >= 0 ? on : ''
  more.classList.toggle('is-on', !!more.value)
  row.appendChild(more)
}

// The browser draws an open menu itself and says nothing when it shuts without a pick, so the first
// sign of the page being used again counts as shut
var kitMenu = false
function kitMenuShut() {
  if (!kitMenu) return
  kitMenu = false
  render()
}
document.addEventListener('pointerdown', function (event) {
  if (event.target.matches && event.target.matches('.ins-more')) kitMenu = true
  else kitMenuShut()
})
document.addEventListener('pointermove', kitMenuShut, { passive: true })
document.addEventListener('focusout', function (event) {
  if (event.target.matches && event.target.matches('.ins-more')) kitMenuShut()
})
window.addEventListener('resize', function () {
  if (!ui.ins) return
  lastBody = ''
  render()
})

// The Add at the end of a group: where focus lands when the control it was on is gone
function endKey(piece) {
  return 'ui:ins' + JSON.stringify({ key: (piece || '') + ':end', before: null, piece: piece || null })
}

function takeDue(move) {
  ui.dueTaken = move
  render()
  clearTimeout(dueBack)
  dueBack = setTimeout(function () {
    ui.dueTaken = null
    render()
  }, REFOCUS_WAIT_MS)
}

function insBack() {
  if (ui.ins.back) return ui.ins.back
  return endKey(ui.ins.piece)
}

// The add sheet closes with nothing added, and focus goes back where it was opened from
function closeIns() {
  clearTimeout(insSaid)
  if (!ui.ins) return
  ui.refocus = insBack()
  ui.ins = null
  delete drafts['ins-q']
}

// A span acting as a button presses with Enter or Space, as a button does
document.addEventListener('keydown', function (event) {
  var t = event.target
  if ((event.key !== 'Enter' && event.key !== ' ') || !t.matches || !t.matches('span[role="button"][data-ui]')) return
  event.preventDefault()
  t.click()
})

// A on any control in a waiting row opens the add sheet for the spot right above it
document.addEventListener('keydown', function (event) {
  if (route !== 'checks' || ui.ins || event.key.toLowerCase() !== 'a' || event.metaKey || event.ctrlKey || event.altKey) return
  var t = event.target
  if (!t.closest || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return
  var row = t.closest('[data-ins]')
  if (!row) return
  event.preventDefault()
  openIns(JSON.parse(row.getAttribute('data-ins')), keyOf(t))
  render()
})

// Where an arrow takes the lit pick, or null when the key isn't one that moves it. A list wraps. The
// cards sit two across, so up and down go by the row and stop at the edge, and left and right go by the
// card while the filter has no words for them to move through
function nextPick(key, picks) {
  if (!picks.length) return null
  var at = ui.ins.active || 0
  var cards = picks[0].matches('.ins-card')
  var sideways = key === 'ArrowLeft' || key === 'ArrowRight'
  if (!sideways && key !== 'ArrowUp' && key !== 'ArrowDown') return null
  if (sideways && (!cards || ui.ins.q)) return null
  var by = (cards && !sideways ? 2 : 1) * (key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1)
  var to = at + by
  if (cards && !sideways) return to >= 0 && to < picks.length ? to : at
  return (to + picks.length) % picks.length
}

// Escape closes the tray a lane is tended from, and keeps what was typed
document.addEventListener('keydown', function (event) {
  if (event.key !== 'Escape' || !ui.tend || !event.target.closest || !event.target.closest('.lane-tend')) return
  event.preventDefault()
  ui.refocus = 'ui:tend' + JSON.stringify({ lane: ui.tend.lane })
  ui.tend = null
  render()
})

// In the add sheet's field: the arrows walk the picks, Enter adds the one lit, Escape cancels
document.addEventListener('keydown', function (event) {
  if (!ui.ins || !event.target.closest) return
  // A press on a bare part of the sheet leaves focus on the page around it, and Escape still closes it from there
  var isAround = event.key === 'Escape' && event.target.contains(page.querySelector('.ins-open'))
  if (!isAround && !event.target.closest('.ins-open')) return
  // The toolkit menu's keys are its own, but for Escape while it's shut
  if (event.target.matches('.ins-more') && event.key !== 'Escape') return
  var picks = page.querySelectorAll('.ins-open .ins-sug')
  if (event.key === 'Escape') {
    event.preventDefault()
    // Writing goes back to the list first; from the list, Escape closes the sheet
    if (ui.ins.write) {
      ui.ins.write = false
      ui.refocus = 'keep:ins-q'
    } else closeIns()
    render()
  } else if (nextPick(event.key, picks) !== null) {
    event.preventDefault()
    ui.ins.active = nextPick(event.key, picks)
    lastBody = ''
    render()
    var lit = page.querySelector('.ins-sug.active')
    if (lit) lit.scrollIntoView({ block: 'nearest' })
  } else if (event.key === 'Enter' && event.target.getAttribute('data-ui-input') === 'ins') {
    event.preventDefault()
    // With nothing matching, Enter takes the words on to Write your own
    var chosen = picks[ui.ins.active || 0] || page.querySelector('[data-ui="insWrite"]')
    if (chosen) chosen.click()
  }
})

// A note goes with Enter, as in the chat, and Shift+Enter starts a line
document.addEventListener('keydown', function (event) {
  if (event.key !== 'Enter' || event.shiftKey || event.metaKey || event.ctrlKey || event.isComposing || !event.target.matches || !event.target.matches('textarea[data-enter-sends]')) return
  event.preventDefault()
  event.target.form.requestSubmit()
})

document.addEventListener('keydown', function (event) {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && event.target.tagName === 'TEXTAREA' && event.target.form) {
    event.preventDefault()
    event.target.form.requestSubmit()
  }
  // A picked scrub box moves with the arrows, resizes with Shift and arrows, and goes with Delete;
  // Escape leaves the boxes as they were saved
  if (ui.scrubEdit && event.target.closest && event.target.closest('[data-deck]')) {
    if (event.key === 'Escape') {
      event.preventDefault()
      scrubDone(ui.scrubEdit.frame)
      render()
      return
    }
    // The keys act on the box that has focus, which becomes the picked one
    var boxEl = event.target.closest('.scrub-box')
    var at = boxEl ? readArgs(boxEl).i : null
    var box = at != null ? ui.scrubEdit.boxes[at] : null
    var repick = box && ui.scrubEdit.sel !== at
    if (box) ui.scrubEdit.sel = at
    if (box && (event.key === 'Delete' || event.key === 'Backspace')) {
      event.preventDefault()
      dropBox()
      render()
      return
    }
    var NUDGE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (box && NUDGE) {
      event.preventDefault()
      var step = 0.01
      if (event.shiftKey) {
        box.w = clampFrac(box.w + NUDGE[0] * step, BOX_MIN, 1 - box.x)
        box.h = clampFrac(box.h + NUDGE[1] * step, BOX_MIN, 1 - box.y)
      } else {
        box.x = clampFrac(box.x + NUDGE[0] * step, 0, 1 - box.w)
        box.y = clampFrac(box.y + NUDGE[1] * step, 0, 1 - box.h)
      }
      // Moved in place, its name saying where it went; a repaint only when the pick moved to it
      if (repick) {
        ui.refocus = 'keep:scrub-box-' + at
        render()
      } else {
        boxStyle(boxEl, box)
        boxEl.setAttribute('data-box', [box.x, box.y, box.w, box.h].join(','))
        boxEl.setAttribute('aria-label', boxName(at, box))
      }
      return
    }
  }
  // Left and right step through a montage while focus is in it, and not in its note
  var deck = event.target.closest && event.target.closest('[data-deck]')
  // At actual size the arrows scroll the screenshot while it has focus
  var scrolls = ui.shotOpen && ui.shotOpen.full && event.target.closest && event.target.closest('.shot-stage')
  if (deck && !ui.scrubEdit && !scrolls && (event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !/^(TEXTAREA|INPUT)$/.test(event.target.tagName)) {
    var picked = state.montage.picked
    var at = stepIndex(ui, picked) + (event.key === 'ArrowLeft' ? -1 : 1)
    if (at >= 0 && at < picked.frames.length) {
      event.preventDefault()
      ui.montageStep = { key: picked.key, i: at }
      ui.scrubEdit = null
      // In the big view, focus stays on the control it's on
      if (!ui.shotOpen) ui.refocus = 'keep:thumb-' + at
      render()
    }
  }
  if (event.key === 'Escape' && ui.toneHelp) {
    event.preventDefault()
    ui.refocus = 'ui:toneHelp' + JSON.stringify({ key: ui.toneHelp })
    ui.toneHelp = null
    render()
    return
  }
  if (event.key === 'Escape' && ui.moreOpen) {
    event.preventDefault()
    ui.moreOpen = false
    ui.refocus = 'ui:montageMore'
    render()
    return
  }
  // Up and down move through an open menu's items
  var item = event.target.closest && event.target.closest('.menu-list [role="menuitem"]')
  if (item && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault()
    var items = [].slice.call(item.parentNode.querySelectorAll('[role="menuitem"]'))
    var at = (items.indexOf(item) + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length
    items[at].focus()
  }
  if (event.key === 'Escape' && ui.confirm) {
    event.preventDefault()
    confirmOff('ui:confirm' + JSON.stringify({ id: ui.confirm }))
  }
})

// ---------- scrub boxes ----------

// The smallest a box gets, so it can still be picked
var BOX_MIN = 0.01
function clampFrac(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n))
}

function dropBox() {
  var edit = ui.scrubEdit
  if (edit.sel == null) return
  edit.boxes.splice(edit.sel, 1)
  edit.sel = null
  ui.refocus = 'ui:scrubAdd'
}

function scrubDone(frame) {
  ui.scrubEdit = null
  ui.refocus = 'ui:scrubEdit' + JSON.stringify({ frame: frame })
}

// Drawing on the screenshot: drag on empty space for a new box, drag a box to move it, drag a
// picked box's corner to resize it. The box follows the pointer directly and the page repaints once
// when it lets go
var drag = null

function fracAt(layer, event) {
  var r = layer.getBoundingClientRect()
  return { x: clampFrac((event.clientX - r.left) / r.width, 0, 1), y: clampFrac((event.clientY - r.top) / r.height, 0, 1) }
}

// After each paint: dialogs open modal, and what the markup carries as data and the page's policy
// won't take as a style attribute is applied
function afterPaint() {
  page.querySelectorAll('dialog[data-scrub-dialog], dialog[data-tone-dialog], dialog[data-shot-dialog]').forEach(function (d) {
    if (d.open) return
    d.showModal()
    // A dialog just opened starts at its heading, above what it's there to show
    var start = ui.dialogFresh && d.querySelector('[data-autofocus]')
    if (start) start.focus()
  })
  ui.dialogFresh = false
  fitKits()
  // The spot being added to stays in sight above the sheet
  var here = ui.insFresh && page.querySelector('.ins-here')
  if (here) here.scrollIntoView({ block: 'nearest' })
  ui.insFresh = false
  // Behind the sheet only the spots it can move to are live, to a reader as much as to the eye
  if (ui.ins) page.querySelectorAll('.standing, .section:not(:has(.is-adding)), .section-head, .queue-acts, .is-adding > :not(.ins-gap), .lane-head, .lane-tend, .lane-step, .lane-acts, .lane-row, .lanes-add').forEach(function (el) { el.inert = true })
  page.querySelectorAll('[data-ratio]').forEach(function (el) { el.style.setProperty('--ratio', el.getAttribute('data-ratio')) })
  page.querySelectorAll('[data-box]').forEach(function (el) {
    var n = el.getAttribute('data-box').split(',').map(Number)
    boxStyle(el, { x: n[0], y: n[1], w: n[2], h: n[3] })
  })
}

function boxStyle(el, b) {
  el.style.left = b.x * 100 + '%'
  el.style.top = b.y * 100 + '%'
  el.style.width = b.w * 100 + '%'
  el.style.height = b.h * 100 + '%'
}

document.addEventListener('pointerdown', function (event) {
  var layer = event.target.closest && event.target.closest('[data-scrub-draw]')
  if (!layer || !ui.scrubEdit || event.button !== 0) return
  var at = fracAt(layer, event)
  var boxEl = event.target.closest('.scrub-box')
  var i = boxEl ? readArgs(boxEl).i : -1
  var grip = event.target.getAttribute('data-grip')
  var el = boxEl
  if (!boxEl) {
    el = document.createElement('span')
    el.className = 'scrub-box'
    layer.appendChild(el)
  }
  drag = { layer: layer, el: el, i: i, grip: grip, at: at, b0: i > -1 ? Object.assign({}, ui.scrubEdit.boxes[i]) : { x: at.x, y: at.y, w: 0, h: 0 }, moved: false }
  drag.box = Object.assign({}, drag.b0)
  layer.setPointerCapture(event.pointerId)
  event.preventDefault()
})

document.addEventListener('pointermove', function (event) {
  if (!drag) return
  var n = fracAt(drag.layer, event)
  var dx = n.x - drag.at.x
  var dy = n.y - drag.at.y
  var b0 = drag.b0
  var b
  if (drag.i < 0) {
    b = { x: Math.min(drag.at.x, n.x), y: Math.min(drag.at.y, n.y), w: Math.abs(dx), h: Math.abs(dy) }
  } else if (drag.grip) {
    var left = drag.grip.indexOf('w') > -1 ? b0.x + dx : b0.x
    var right = drag.grip.indexOf('e') > -1 ? b0.x + b0.w + dx : b0.x + b0.w
    var top = drag.grip.indexOf('n') > -1 ? b0.y + dy : b0.y
    var bottom = drag.grip.indexOf('s') > -1 ? b0.y + b0.h + dy : b0.y + b0.h
    b = { x: clampFrac(Math.min(left, right - BOX_MIN), 0, 1), y: clampFrac(Math.min(top, bottom - BOX_MIN), 0, 1) }
    b.w = clampFrac(Math.max(right, left + BOX_MIN), 0, 1) - b.x
    b.h = clampFrac(Math.max(bottom, top + BOX_MIN), 0, 1) - b.y
  } else {
    b = { x: clampFrac(b0.x + dx, 0, 1 - b0.w), y: clampFrac(b0.y + dy, 0, 1 - b0.h), w: b0.w, h: b0.h }
  }
  drag.box = b
  drag.moved = drag.moved || Math.abs(dx) > 0.003 || Math.abs(dy) > 0.003
  boxStyle(drag.el, b)
})

function letGo() {
  if (!drag) return
  var d = drag
  drag = null
  var edit = ui.scrubEdit
  if (!edit) return
  // A click on empty space, or a box too small to pick, isn't a box
  if (d.i < 0) {
    if (d.box.w > BOX_MIN && d.box.h > BOX_MIN) {
      edit.boxes.push(d.box)
      edit.sel = edit.boxes.length - 1
    } else {
      d.el.remove()
    }
  } else {
    if (d.moved) edit.boxes[d.i] = d.box
    edit.sel = d.i
  }
  if (edit.sel != null) ui.refocus = 'keep:scrub-box-' + edit.sel
  render()
}
// A dialog's own Escape closes it the way its Cancel or Close does
document.addEventListener('cancel', function (event) {
  if (!event.target.matches) return
  if (event.target.matches('[data-scrub-dialog]') && ui.scrubEdit) scrubDone(ui.scrubEdit.frame)
  else if (event.target.matches('[data-shot-dialog]') && ui.shotOpen) shotDone()
  else if (event.target.matches('[data-tone-dialog]') && ui.toneCatches) catchesDone(ui.toneCatches)
  else return
  event.preventDefault()
  render()
}, true)

function shotDone() {
  ui.shotOpen = null
  // A step with no screenshot has nothing to press in the deck, so focus goes to its thumbnail. The
  // strip has none for it either, so there focus goes to the first
  var thumb = 'keep:thumb-' + stepIndex(ui, state.montage.picked)
  ui.refocus = page.querySelector('.deck-open') ? 'keep:deck-open' : findKey(thumb) ? thumb : keyOf(page.querySelector('.thumb'))
}

function catchesDone(id) {
  ui.toneCatches = null
  ui.refocus = 'ui:toneCatches' + JSON.stringify({ id: id })
}
document.addEventListener('pointerup', letGo)
document.addEventListener('pointercancel', letGo)

function go(next) {
  enterLane(null)
  route = routeOf('/' + next)
  history.pushState(null, '', '/' + route)
  ui.confirm = null
  render()
  page.focus({ preventScroll: true })
  window.scrollTo(0, 0)
  // The new tab's data, refreshed quietly: the next state is the answer
  if (route !== 'checks' && route !== 'pergola') post({ type: 'refresh' }).catch(function () {})
}

window.addEventListener('popstate', function () {
  enterLane(null)
  route = routeOf(location.pathname)
  render()
})

// The "3m ago" on a montage and on a lane keeps up without a repaint
setInterval(function () {
  var chip = document.getElementById('montage-ago')
  if (chip) chip.textContent = ago(chip.getAttribute('data-at'))
  document.querySelectorAll('[data-ago]').forEach(function (el) { el.textContent = ago(el.getAttribute('data-ago')) })
}, 60000)

poll()
