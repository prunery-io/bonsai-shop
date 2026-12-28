// What every page draws with: the icon set, escaping, and the small helpers that build markup.


const PATHS = {
  check: '<path d="m5 12 5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  play: '<path d="M7 5v14l11-7z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  skip: '<path d="M6 5v14l9-7zM18 5v14"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4.5a1.5 1.5 0 0 1 3 0V12M14 11V6.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L3.6 15a1.5 1.5 0 0 1 2.5-1.7L8 16"/>',
  spark: '<path d="M12 2l2.6 6.8L21 12l-6.4 3.2L12 22l-2.6-6.8L3 12l6.4-3.2z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.9-4M4 4v4h4M4 13a8 8 0 0 0 14.9 4M20 20v-4h-4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  branch: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="8" r="2.5"/><path d="M6 8.5v7M18 10.5c0 4-6 3-11 5.5"/>',
  commit: '<circle cx="12" cy="12" r="4"/><path d="M2 12h6M16 12h6"/>',
  ticket: '<path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 6v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-6z"/><path d="M13 5v14"/>',
  mr: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M6 8.5v7M18 15.5V10a3 3 0 0 0-3-3h-4M13 4l-3 3 3 3"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  shot: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 8"/>',
  note: '<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4M9 9h6M9 13h4"/>',
  gif: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M9.5 10H7.2v4h2.3v-1.8H8.4M12 10v4M14.5 14v-4h2.3M14.5 12h1.8"/>',
  video: '<rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="m15.5 10.5 6-3.5v10l-6-3.5z"/>',
  broom: '<path d="M12 2.5v5.5"/><rect x="8.5" y="8" width="7" height="3" rx="1"/><path d="M8.5 11 4 20.5h16L15.5 11"/><path d="M9.6 14.5 8.3 20.5M12 14.5v6M14.4 14.5l1.3 6"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="m21 16-5-5-9 9"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  kit: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  steps: '<path d="M4 20h5v-5h5v-5h5V5"/>',
  command: '<path d="m5 8 4 4-4 4M12 16h7"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  prompt: '<path d="M4 5h16v11H8l-4 4z"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.5v.4M12 17h.01"/>',
}
// The steps' own icons: the passes by role, then the other checks Trellis ships
const STEP_PATHS = {
  accessibility: '<circle cx="12" cy="4.5" r="1.25" fill="currentColor" stroke="none"/><path d="M4 9.5h16M12 9.5v5M7 20l5-5.5 5 5.5"/>',
  security: '<path d="m12 3 8 3v6c0 4.5-4 7.5-8 9-4-1.5-8-4.5-8-9V6z"/>',
  durability: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="m5.64 5.64 3.53 3.53M14.83 14.83l3.53 3.53M5.64 18.36l3.53-3.53M14.83 9.17l3.53-3.53"/>',
  acceptance: '<path d="M9 15v-4a4 4 0 1 1 6 0v4M6 15h12l2 6H4z"/>',
  housekeeping: '<path d="M9 9V3h11v4h-6v2l3 5v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5l4-5ZM17 7l2 4"/>',
  gates: '<rect x="3" y="6" width="18" height="6" rx="1"/><path d="m8 12 4-6M4 12v9M20 12v9"/>',
  tone: '<path d="M7 3v7a5 5 0 0 0 10 0V3M12 15v6"/>',
  qa: '<rect x="3" y="7" width="18" height="10" rx="1"/><path d="M8 7v4M13 7v3M18 7v4"/>',
  explain: '<path d="M9 17v-2a6.5 6.5 0 1 1 6 0v2ZM9 21h6"/>',
  book: '<path d="M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1ZM12 6v14"/>',
}

function drawnFrom(set, name) {
  return Object.hasOwn(set, name) ? '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + set[name] + '</svg>' : ''
}

// An icon by its name, from the steps' set or the app's, or nothing when neither has it
export function iconNamed(name) {
  return drawnFrom(STEP_PATHS, name) || drawnFrom(PATHS, name)
}

// The steps Trellis ships whose id isn't already the name of their icon
const ICON_OF = {
  montage: 'film', review: 'search', 'pr-status': 'mr', drift: 'file', plan: 'steps', premortem: 'flag', look: 'search', compare: 'copy', repo: 'book',
  worktree: 'copy', sync: 'refresh', push: 'share', pr: 'mr', fix: 'pencil', simplify: 'broom', suggested: 'spark',
}

// A toolkit step's own icon: the one its toolkit names, by name or as an emoji, else the one Trellis
// ships for it. Nothing when it has none, and each place says what to show instead
export function stepIcon(m) {
  const own = String(m.icon || '')
  if (own && !/^[a-z]/.test(own)) return '<span class="icon-own" aria-hidden="true">' + esc(own) + '</span>'
  return iconNamed(own) || iconNamed(Object.hasOwn(ICON_OF, m.id) ? ICON_OF[m.id] : m.id)
}
export const FRAME_ICON = { commit: 'commit', ticket: 'ticket', mr: 'mr', file: 'file', shot: 'shot', note: 'note' }

export function icon(name) {
  return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + (PATHS[name] || '') + '</svg>'
}

export function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function args(obj) {
  return " data-args='" + esc(JSON.stringify(obj || {})) + "'"
}

export function named(label) {
  return ' aria-label="' + esc(label) + '"'
}

export function plural(n, word) {
  return n + ' ' + word + (n === 1 ? '' : 's')
}

export function ago(iso) {
  var s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000)
  if (!isFinite(s)) return ''
  if (s < 60) return 'just now'
  if (s < 3600) return Math.round(s / 60) + 'm ago'
  if (s < 86400) return Math.round(s / 3600) + 'h ago'
  return Math.round(s / 86400) + 'd ago'
}

export function routeOf(path) {
  var r = path.replace(/^\/+|\/+$/g, '')
  return r === 'pergola' || r === 'montage' || r === 'toolkits' || r === 'steps' || r === 'tones' ? r : 'checks'
}

export function field(drafts, key, attrs) {
  var value = drafts[key] != null ? drafts[key] : ''
  return '<input class="field" data-keep="' + key + '" value="' + esc(value) + '"' + (attrs || '') + '>'
}

export function pickedKit(state, ui) {
  var kits = state.kits
  return kits.filter(function (k) { return k.id === ui.kit })[0] || kits[0] || null
}

// A textarea grows with what's typed, between these heights in pixels
var GROW_MIN = 84
var GROW_MAX = 320

export function grow(el) {
  // The add sheet's box fills the sheet instead
  if (el.closest('.ins-open')) return
  el.style.height = 'auto'
  el.style.height = Math.min(GROW_MAX, Math.max(el.rows === 1 ? 0 : GROW_MIN, el.scrollHeight + 2)) + 'px'
}

// The hover card for a check or skill: the same lookup as hooks/explain.mjs, over the index the
// state carries. A slash command matches by its full text, then by the command alone
export function explainOf(index, text) {
  var t = String(text || '').trim()
  if (!index || !t) return null
  // Own keys only: a check's text is whatever was typed, and `constructor` must not find Object's
  if (t.charAt(0) === '/') return ownKey(index.byCommand, t) || ownKey(index.byCommand, t.split(/\s/)[0])
  return ownKey(index.byText, t)
}

function ownKey(map, key) {
  return map && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null
}

// A hover card with an element's own words, for ones the page cuts to a line
export function more(label, text) {
  return text ? ' data-more="' + esc(text) + '" data-explain-label="' + esc(label) + '"' : ''
}

// The same, for words that only need the card when they don't fit
export function ifCut(label, text) {
  return text ? more(label, text) + ' data-if-cut' : ''
}

// The attributes that give an element a hover card, or nothing when the catalog has none for it
export function explained(index, text, label) {
  if (!explainOf(index, text)) return ''
  return ' data-explain="' + esc(String(text).trim()) + '" data-explain-label="' + esc(label) + '"'
}
