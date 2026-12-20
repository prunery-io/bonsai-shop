// Tone files, pure: what a tone file may hold, and how a tone inherits from the one it starts from.
// The skill reads tones the same way, so a tone works without Trellis too.

export const CONTROLS = ['reader', 'relationship', 'posture', 'uncertainty', 'vantage', 'stitching']
export const ID = /^[a-z0-9][a-z0-9-]{0,39}$/
export const JSON_FILE = /\.json$/
const LABEL_MAX = 60
const ABOUT_MAX = 160
const CONTROL_MAX = 600
const RULE_MAX = 200
const RULES_MAX = 20
const DEPTH = 3
const WORD_LEN = 40
const WORDS_MAX = 40

// What every tone scrubs out, in plain categories with one example each. A tone's `allow` names the
// categories it leaves alone and its `words` the words and phrases it keeps; the skill reads both
export const CATCHES = [
  { id: 'hype', label: 'Hype words', before: 'This seamless, robust update lets you leverage the new view.', after: 'This update adds the new view.' },
  { id: 'sales', label: 'Sales and lead talk', before: "Let's circle back on pipeline and see where the upsell lands.", after: "Let's check the deals again next week." },
  { id: 'hedging', label: 'Hedging', before: "It's worth noting that this might potentially help.", after: 'This helps.' },
  { id: 'filler', label: 'Filler openers and closers', before: 'Great question! Here it is. Let me know if you need anything else.', after: 'Here it is.' },
  { id: 'punctuation', label: 'Punctuation tics', before: 'This is huge!!! Fast, reliable, and simple.', after: 'This is fast and reliable.' },
  { id: 'contrast', label: 'Staged contrast', before: "It's not a bug, it's a feature.", after: 'It works that way on purpose.' },
]
const CATCH_IDS = new Set(CATCHES.map(c => c.id))

const line = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

// Names Windows keeps for devices, which no file can take
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/

export const slug = label => {
  const s = line(label, LABEL_MAX).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 34)
  return RESERVED.test(s) ? `${s}-tone` : s
}

// A tone file's fields, cleaned; a field left out or blank is inherited
export function cleanTone(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const out = { voice: {} }
  if (line(r.label, LABEL_MAX)) out.label = line(r.label, LABEL_MAX)
  if (line(r.about, ABOUT_MAX)) out.about = line(r.about, ABOUT_MAX)
  if (ID.test(String(r.from || ''))) out.from = r.from
  for (const k of CONTROLS) if (line(r.voice?.[k], CONTROL_MAX)) out.voice[k] = line(r.voice[k], CONTROL_MAX)
  if (Array.isArray(r.rules)) {
    const rules = r.rules.map(x => line(x, RULE_MAX)).filter(Boolean).slice(0, RULES_MAX)
    if (rules.length) out.rules = rules
  }
  if (typeof r.stitch === 'boolean') out.stitch = r.stitch
  // An empty list is kept: it says the tone leaves nothing alone, whatever it starts from
  if (Array.isArray(r.allow)) out.allow = [...new Set(r.allow.filter(x => CATCH_IDS.has(x)))]
  if (Array.isArray(r.words)) out.words = [...new Set(r.words.map(x => line(x, WORD_LEN)).filter(Boolean))].slice(0, WORDS_MAX)
  return out
}

const BLANK = { label: '', about: '', voice: {}, rules: [], stitch: false, allow: [], words: [] }

function merge(parent, own) {
  const p = parent || BLANK
  return {
    label: own.label || p.label,
    about: own.about ?? p.about,
    voice: { ...p.voice, ...own.voice },
    rules: own.rules ?? p.rules,
    stitch: own.stitch ?? p.stitch,
    allow: own.allow ?? p.allow ?? [],
    words: own.words ?? p.words ?? [],
  }
}

// Every tone as it runs. `builtIn` and `mine` map an id to its cleaned file. A personal tone starts
// from the tone its `from` names, or else from the built-in with its id; a chain stops at DEPTH
export function resolveTones(builtIn, mine) {
  function parentOf(id) {
    const own = mine.get(id)
    if (own?.from && own.from !== id) return own.from
    if (own && builtIn.has(id)) return id
    return builtIn.get(id)?.from || null
  }
  function resolve(id, depth, fromBuiltIn) {
    if (depth > DEPTH) return null
    const own = fromBuiltIn ? builtIn.get(id) : mine.get(id) || builtIn.get(id)
    if (!own) return null
    const up = fromBuiltIn ? own.from || null : parentOf(id)
    // A personal tone with a built-in's id inherits that built-in, never itself
    const parent = up == null ? null : up === id ? resolve(id, depth + 1, true) : resolve(up, depth + 1, false)
    return merge(parent, own)
  }
  const ids = [...new Set([...builtIn.keys(), ...mine.keys()])]
  return ids
    .map(id => {
      const tone = resolve(id, 0, false)
      if (!tone) return null
      const up = parentOf(id)
      const parent = up == null ? null : up === id ? resolve(id, 1, true) : resolve(up, 1, false)
      const source = mine.has(id) ? (builtIn.has(id) ? 'edited' : 'personal') : 'builtIn'
      return { id, ...tone, label: tone.label || id, source, from: up, own: mine.get(id) || null, parent }
    })
    .filter(Boolean)
    .sort((a, b) => (a.source === 'personal') - (b.source === 'personal') || a.label.localeCompare(b.label))
}

// The fields a save writes: blanks are left out so they keep inheriting, and stitch only when it
// differs from what it would inherit
function toWrite(input, parent, from) {
  const own = cleanTone({ ...input, from })
  if (parent && own.stitch === parent.stitch) delete own.stitch
  const same = (a, b) => JSON.stringify([...(a || [])].sort()) === JSON.stringify([...(b || [])].sort())
  if (own.allow && same(own.allow, parent ? parent.allow : [])) delete own.allow
  if (own.words && same(own.words, parent ? parent.words : [])) delete own.words
  if (!Object.keys(own.voice).length) delete own.voice
  return own
}

// A save, checked: a new tone (no id), or changes to a personal or built-in one. Returns the id
// and what to write, or throws why it's refused
export function planSave(builtIn, mine, input) {
  const tones = resolveTones(builtIn, mine)
  const known = id => tones.find(t => t.id === id)
  const editing = input.id == null ? null : String(input.id)
  if (editing != null && !known(editing)) throw new Error('That tone is gone. Refresh the page')
  const id = editing ?? slug(input.label)
  if (!ID.test(id)) throw new Error('Give the tone a name')
  if (editing == null && known(id)) throw new Error(`There's already a tone called ${line(input.label, LABEL_MAX)}`)
  // A built-in always starts from itself; a personal tone from the one picked
  const from = builtIn.has(id) ? null : String(input.from || '')
  if (from != null) {
    if (!known(from) || from === id) throw new Error('Pick a tone to start from')
    for (let hop = from, n = 0; hop != null && n <= DEPTH; n++) {
      if (hop === id) throw new Error("A tone can't start from one that starts from it")
      hop = known(hop)?.from ?? null
    }
  }
  const parent = from != null ? known(from) : resolveTones(builtIn, new Map()).find(t => t.id === id)
  const own = toWrite(input, parent, from ?? undefined)
  if (!builtIn.has(id) && !own.label) throw new Error('Give the tone a name')
  return { id, own }
}

// Why a tone can't be deleted, or null. An edited built-in can always go back to how it ships
export function blockDelete(builtIn, mine, id) {
  if (!mine.has(id)) return 'That tone is gone. Refresh the page'
  if (builtIn.has(id)) return null
  const child = resolveTones(builtIn, mine).find(t => t.from === id && t.id !== id)
  return child ? `${child.label} starts from this tone. Change it first` : null
}
