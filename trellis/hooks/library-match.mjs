// Matching the library (library/skills.json) against a session: which tools it has, which a prompt or
// a file calls for, and how each is used. Pure, so node tests load it on its own.

import { globToRegex } from './lanes.mjs'

export const FOR_THIS_MAX = 2

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// A word or phrase as a whole, so "db" never fires on "dbo" and "hex" never on "hexagon"
const wordRe = w => new RegExp(`(^|[^a-z0-9_])${esc(w.toLowerCase())}(?=$|[^a-z0-9_])`)

export function parseLibrary(raw) {
  const list = Array.isArray(raw?.skills) ? raw.skills : []
  return list
    .filter(s => s && typeof s.name === 'string' && s.name && typeof s.what === 'string')
    .map(s => ({
      name: s.name,
      // The pass a lane's `suggests` names it by, when its command says something else
      id: typeof s.id === 'string' && s.id ? s.id : null,
      kind: ['skill', 'command', 'agent', 'script'].includes(s.kind) ? s.kind : 'skill',
      what: s.what,
      words: (Array.isArray(s.words) ? s.words : []).map(String).filter(Boolean).map(w => ({ w, re: wordRe(w) })),
      files: (Array.isArray(s.files) ? s.files : []).map(String).filter(Boolean).map(g => globToRegex(g)),
      run: typeof s.run === 'string' && s.run ? s.run : null,
      lanes: (Array.isArray(s.lanes) ? s.lanes : []).map(String),
      // A pass runs on the uncommitted work; the passes the work calls for show together, and drop
      // off once they run. `aliases` are the other names a person calls it by
      pass: s.pass === true,
      aliases: (Array.isArray(s.aliases) ? s.aliases : []).map(String).filter(Boolean).map(w => wordRe(w)),
    }))
}

// What this session has: a skill or command counts only when it is loaded, and one name once
export function available(entries, loaded) {
  const out = []
  const seen = new Set()
  for (const s of entries) {
    if (seen.has(s.name)) continue
    if ((s.kind === 'skill' || s.kind === 'command') && !loaded.has(s.name)) continue
    seen.add(s.name)
    out.push(s)
  }
  return out
}

// The names a prompt's words call for
export function forPrompt(entries, text) {
  const t = String(text || '').toLowerCase()
  if (!t.trim()) return []
  return entries.filter(s => s.words.some(x => x.re.test(t))).map(s => s.name)
}

// The names a repo-relative path calls for
export function forFile(entries, rel) {
  if (!rel) return []
  return entries.filter(s => s.files.some(re => re.test(rel))).map(s => s.name)
}

// The work's tools, best first: only one the person's words or the files touched call for. Each of
// those counts twice, and the scope's lanes add one to break ties; then the library's order. A lane
// alone never puts a tool forward, since every repo's work has lanes
export function ranked(entries, { lanes = [], asked = [], touched = [] } = {}) {
  const called = s => (asked.includes(s.name) ? 2 : 0) + (touched.includes(s.name) ? 2 : 0)
  return entries
    .map((s, i) => ({ s, i, c: called(s) }))
    .filter(x => x.c > 0)
    .map(x => ({ ...x, n: x.c + (x.s.lanes.some(l => lanes.includes(l)) ? 1 : 0) }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map(x => x.s)
}

// A pass by the name a lane suggests it by: its id (shears:helen-keller is accessibility), else its
// command without the plugin
export const passName = s => s.id || s.name.split(':').pop()

const TRELLIS_RE = wordRe('trellis')
const PASS_RES = [wordRe('pass'), wordRe('passes')]

// Whether a prompt could run passes at all, cheap enough for every prompt: it holds a command or
// says trellis
export function mayRunPasses(text) {
  const t = String(text || '').toLowerCase()
  return t.includes('/') || TRELLIS_RE.test(t)
}

// What a prompt runs of the passes: `named` are the ones it names, by command (/shears:paul-blart) or,
// when it asks for the trellis passes in words, by name or alias. `phrase` is true for the words,
// which run every pass due when they name none
export function passesIn(entries, text) {
  const t = String(text || '').toLowerCase()
  const passes = entries.filter(s => s.pass)
  const phrase = TRELLIS_RE.test(t) && PASS_RES.some(re => re.test(t))
  const named = passes.filter(s => wordRe(`/${s.name}`).test(t) || (phrase && [wordRe(passName(s)), ...s.aliases].some(re => re.test(t))))
  return { phrase, named: named.map(s => s.name) }
}

// The passes a file's lanes suggest, by the lanes' `suggests` (lanes.json, or the repo's own): a
// pass whose name a lane suggests is called for by every file in that lane
export function passesForLanes(entries, lanes, suggests) {
  const ids = new Set(lanes.flatMap(l => suggests[l] || []))
  return entries.filter(s => s.pass && ids.has(passName(s))).map(s => s.name)
}

// What Claude is asked to do with these passes, from the prompt that runs them
const passesWork = names => `${names.map(n => `/${n}`).join(', ')} on the uncommitted work, one after another, and report what each found.`
export const passesAsk = names => `run ${passesWork(names)}`
// The same, as a prompt of its own, such as the bar's Run passes press
export const passesPrompt = names => `Run ${passesWork(names)}`

// The status line: the passes due, then the other tools for the work
export function suggestLine(passes, others) {
  return [passes.length && `Passes: ${passes.map(passName).join(', ')}`, others.length && `For this: ${others.map(shortName).join(', ')}`].filter(Boolean).join(' · ')
}

// How a person sees one, in a word
export const shortName = s => (s.kind === 'agent' ? `${s.name} agent` : s.kind === 'script' ? s.name : `/${s.name}`)

// The library as a toolkit page: one move per tool, in the person's words
export function libraryMoves(entries) {
  return entries.map(s => ({
    id: `${s.kind}-${s.name}`.slice(0, 32),
    label: s.what,
    run: s.kind === 'agent' ? `Use the ${s.name} agent for: {task}` : s.kind === 'script' ? s.run || `Use ${s.name} for: {task}` : `/${s.name}`,
  }))
}
