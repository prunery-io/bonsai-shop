// What each check and skill is, what it does and when people use it, for the app's hover card.
// Pure: the catalog's JSON in, an index the page looks things up in out.
//
// A catalog key is a slash command (`/shears:helen-keller`, or `/trellis suggested` with its
// argument), or `<toolkit id>:<move id>` for a move that is a plain prompt. The page finds a slash
// command by its full text first, then by the command alone, and a prompt by its exact text.
export const EXPLAIN_FIELDS = ['what', 'does', 'for']
const FIELD_MAX = 300

// Own keys only: a check's text is whatever was typed, and `constructor` must not find Object's
const own = (map, key) => (Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null)

const clean = value =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, FIELD_MAX)

// The catalog's entries that carry all three fields, by key. A value that names another key shares
// that key's card, one step deep
export function parseExplain(raw) {
  const out = {}
  const entries = raw && typeof raw.entries === 'object' && raw.entries ? raw.entries : {}
  for (const [key, named] of Object.entries(entries)) {
    const value = typeof named === 'string' ? own(entries, named) : named
    if (!value || typeof value !== 'object') continue
    const entry = Object.fromEntries(EXPLAIN_FIELDS.map(f => [f, clean(value[f])]))
    if (EXPLAIN_FIELDS.every(f => entry[f])) out[key.trim()] = entry
  }
  return out
}

// Slash commands keep their keys; a prompt move is keyed by its text, so a check made from it
// finds its card too
export function explainIndex(entries, kits) {
  const byCommand = {}
  const byText = {}
  for (const [key, entry] of Object.entries(entries)) if (key.startsWith('/')) byCommand[key] = entry
  for (const kit of kits || []) {
    for (const move of kit.moves || []) {
      const entry = entries[`${kit.id}:${move.id}`]
      if (entry && !move.command) byText[move.text] = entry
    }
  }
  return { byCommand, byText }
}

// The card for a check's or skill's text, or null
export function explainFor(index, text) {
  const t = String(text || '').trim()
  if (!index || !t) return null
  if (t.startsWith('/')) return own(index.byCommand, t) || own(index.byCommand, t.split(/\s/)[0])
  return own(index.byText, t)
}
