// Toolkits: named sets of moves (a slash command or a prompt, `{blanks}` allowed), plus the moves
// a toolkit lines up as checks by default. Each one is a JSON file, so a toolkit is shared by
// putting its file where the people who want it will read it:
//   Org   the mod's own toolkits/ folder: the built-in ones, updated with Trellis
//   repo  .claude/trellis/toolkits/ in the project, for one team's repo
//   mine  ~/.claude/trellis/toolkits/, yours alone
import { blanksOf, commandOf } from './line.mjs'
const clean = (value, max) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
export const slug = value =>
  clean(value, 40)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'kit'
// The toolkit Trellis makes from its library, which has no file
export const LIBRARY = 'library'
// Where Trellis keeps its files, under the home folder or a repo
export const TRELLIS_DIR = '.claude/trellis'

// HOME on mac, USERPROFILE on windows (HOME is only there under git bash)
export async function homeOf($) {
  const home = (await $.env.get('HOME')) || (await $.env.get('USERPROFILE')) || ''
  return String(home).replace(/[\\/]+$/, '')
}
// A machine switch's value, such as TRELLIS_SUGGEST's: false for 0, false, no or off, true for
// 1, true, yes or on, null when unset or anything else. The caller reads the variable by its literal
// name, which the engine requires
export function switchOf(value) {
  const v = String(value || '').trim()
  if (/^(0|false|no|off)$/i.test(v)) return false
  if (/^(1|true|yes|on)$/i.test(v)) return true
  return null
}
// An absolute path on either system: /x, \\server\x, C:\x or C:/x
export const isAbsolute = path => /^([a-zA-Z]:[\\/]|[\\/])/.test(path)
export const baseName = path => path.split(/[\\/]/).filter(Boolean).pop() || path
// Desktop warms a session up in a folder of its own before anybody asks for one, then moves it to theirs
export const isSpare = root => /[\\/]spares[\\/]spare-[^\\/]+[\\/]*$/.test(root)
// A folder the app made up, whose name means nothing to a person: a spare's, or the dated one Desktop
// gives a session with no folder
export const isMadeUp = root => isSpare(root) || /[\\/]scratch-workspaces[\\/]/.test(root)
async function dirs($) {
  const home = await homeOf($)
  const root = await $.session.root()
  return {
    org: `${$.plugin.root}/toolkits`,
    repo: `${root}/${TRELLIS_DIR}/toolkits`,
    mine: `${home}/${TRELLIS_DIR}/toolkits`,
  }
}
// An icon by name, or one emoji. The page draws nothing it doesn't know
const EMOJI = /^\p{Extended_Pictographic}/u
const iconOf = value => {
  const own = clean(value, 24)
  if (/^[a-z][a-z-]*$/.test(own)) return own
  const [first] = new Intl.Segmenter().segment(own)
  return first && EMOJI.test(first.segment) ? first.segment : ''
}
const normalizeMove = (raw, n) => {
  const text = String(raw?.run ?? raw?.text ?? '')
    .trim()
    .slice(0, 4000)
  if (!text) return null
  return {
    id: clean(raw.id, 32) || `move-${n + 1}`,
    label: clean(raw.label, 48) || clean(text, 48),
    text,
    command: commandOf(text),
    blanks: blanksOf(text),
    // Added as a check, it waits for the person before it runs
    pause: raw.pause === true,
    group: clean(raw.group, 24),
    icon: iconOf(raw.icon),
    // A check ends with a verdict and may fix what it finds; a move just does its thing
    kind: raw.kind === 'move' ? 'move' : 'check',
    // A move that runs ahead of the work, such as a new branch
    at: raw.at === 'before' ? 'before' : '',
    // The checks this move wants in front of it, which the page offers there
    wants: (Array.isArray(raw.wants) ? raw.wants : []).map(w => clean(w, 32)).filter(Boolean),
  }
}
const freeId = (id, taken) => {
  let free = id
  for (let i = 2; taken.has(free); i++) free = `${id}-${i}`
  return free
}
const normalizeKit = (raw, source, file) => {
  const moves = (Array.isArray(raw?.moves) ? raw.moves : []).map((m, n) => normalizeMove(m, n)).filter(m => Boolean(m))
  // A press names a move by its id, so two never share one: the first keeps it
  const taken = new Set()
  for (const m of moves) taken.add((m.id = freeId(m.id, taken)))
  // The id names the file a share writes, so it is slugged whatever the file says
  const id = slug(String(raw?.id || raw?.label || ''))
  if (!id) return null
  const ids = new Set(moves.map(m => m.id))
  return {
    id,
    label: clean(raw.label, 32) || id,
    about: clean(raw.about, 200),
    source,
    file,
    moves,
    groups: (Array.isArray(raw.groups) ? raw.groups : []).map(g => clean(g, 24)).filter(Boolean),
    checks: (Array.isArray(raw.checks) ? raw.checks : []).map(c => clean(c, 32)).filter(c => ids.has(c)),
  }
}
// A toolkit from its JSON
export const kitFromJson = (raw, source, file) => normalizeKit(raw, source, file)
// What goes back on disk: the shape a person edits by hand
const kitFile = kit => ({
  id: kit.id,
  label: kit.label,
  ...(kit.about ? { about: kit.about } : {}),
  moves: kit.moves.map(m => ({ id: m.id, label: m.label, run: m.text, ...(m.pause ? { pause: true } : {}), ...(m.group ? { group: m.group } : {}), ...(m.icon ? { icon: m.icon } : {}), ...(m.kind === 'move' ? { kind: 'move' } : {}), ...(m.at ? { at: m.at } : {}), ...(m.wants?.length ? { wants: m.wants } : {}) })),
  ...(kit.groups?.length ? { groups: kit.groups } : {}),
  ...(kit.checks.length ? { checks: kit.checks } : {}),
})
async function readDir($, dir, source) {
  if (!(await $.fs.exists(dir))) return []
  const out = []
  for (const entry of await $.fs.list(dir)) {
    if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue
    const file = `${dir}/${entry.name}`
    try {
      const kit = normalizeKit(JSON.parse(await $.fs.read(file)), source, file)
      if (kit) out.push(kit)
    } catch {
      // A broken file is skipped, never fatal
    }
  }
  return out.sort((a, b) => a.label.localeCompare(b.label))
}
// The repo's, then yours, then the built-in ones: the nearest copy of an id wins
export async function loadKits($) {
  const where = await dirs($)
  const seen = new Set()
  const out = []
  for (const source of ['repo', 'mine', 'org']) {
    for (const kit of await readDir($, where[source], source)) {
      if (seen.has(kit.id)) continue
      seen.add(kit.id)
      out.push(kit)
    }
  }
  return out
}
export async function saveKit($, kit) {
  await $.fs.write(kit.file, `${JSON.stringify(kitFile(kit), null, 2)}\n`)
}
// A toolkit as its file has it now, so a change made by hand or in another session is built on, never undone
export async function freshKit($, kit) {
  let raw
  try {
    raw = JSON.parse(await $.fs.read(kit.file))
  } catch {
    throw new Error(`${baseName(kit.file)} is gone or isn't valid JSON, so it was left as it is`)
  }
  return normalizeKit(raw, kit.source, kit.file)
}
export async function newKit($, label, source = 'mine') {
  const where = await dirs($)
  const id = slug(label)
  // The nearest toolkit with an id wins, so an empty one by the same name would hide the one that's there
  const same = id === LIBRARY || (await loadKits($)).some(k => k.id === id)
  if (same) throw new Error(`There's already a toolkit called ${clean(label, 32)}. Pick another name`)
  const kit = { id, label: clean(label, 32), about: '', source, file: `${where[source]}/${id}.json`, moves: [], checks: [] }
  if (await $.fs.exists(kit.file)) throw new Error(`There's already a toolkit file called ${id}.json. Pick another name`)
  await saveKit($, kit)
  return kit
}
// Copy a toolkit into this project's shelf, for the people working in it
export async function shareKit($, kit, to) {
  const where = await dirs($)
  const copy = { ...kit, source: to, file: `${where[to]}/${kit.id}.json` }
  // A file there that isn't the toolkit shown is one Trellis couldn't read, or one under another id
  if (await $.fs.exists(copy.file)) throw new Error(`There's already a ${kit.id}.json there. Fix or move it first`)
  await saveKit($, copy)
  return copy
}
export const addMove = (kit, raw) => {
  const n = kit.moves.length
  const move = normalizeMove(
    { id: slug(raw.label || commandOf(raw.text)?.slice(1) || raw.text).slice(0, 32), label: raw.label, run: raw.text },
    n,
  )
  if (!move) return kit
  return { ...kit, moves: [...kit.moves, { ...move, id: freeId(move.id, new Set(kit.moves.map(m => m.id))) }] }
}
export const dropMove = (kit, id) => ({
  ...kit,
  moves: kit.moves.filter(m => m.id !== id),
  checks: kit.checks.filter(c => c !== id),
})
export const toggleCheck = (kit, id) => ({
  ...kit,
  checks: kit.checks.includes(id) ? kit.checks.filter(c => c !== id) : [...kit.checks, id],
})
// Every slash command the session can run that came from a skill, a command file or a plugin:
// The ones worth tagging into a toolkit. Built-ins like /clear are left out.
export async function loadSkills($) {
  const list = await $.command.list()
  return list
    .filter(c => c.source !== 'builtin')
    .map(c => ({ name: c.name, description: clean(c.description, 160), source: c.plugin || c.source, plugin: c.plugin || null }))
    .sort((a, b) => a.name.localeCompare(b.name))
}
