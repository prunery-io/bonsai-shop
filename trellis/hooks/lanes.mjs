// Lanes: which kind of work a file belongs to. Pure: the rules come from lanes/lanes.json and the
// repo's .trellis.json, both read by repo.mjs, and everything here is a function of a path and those
// rules.
//
// A file has one lane or none, never two. The first of these that knows the file is the whole answer:
//   1. the repo's own .trellis.json
//   2. the entry for the repo in lanes.json's projects
//   3. shared: files no lane owns, such as lockfiles and installed packages
//   4. the generics, in the order of TIERS below
//   5. nothing: the file has no lane, which is better than a guess

const ID = /^[a-z][a-z0-9-]{0,23}$/

// A glob as a regex: ** spans folders, * and ? stay inside one, {a,b} is either
export function globToRegex(glob) {
  let out = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*') {
      if (glob[i + 1] === '*') {
        const slash = glob[i + 2] === '/'
        out += slash ? '(?:.*/)?' : '.*'
        i += slash ? 2 : 1
      } else out += '[^/]*'
    } else if (c === '?') out += '[^/]'
    else if (c === '{') {
      const end = glob.indexOf('}', i)
      if (end < 0) out += '\\{'
      else {
        out += `(?:${glob.slice(i + 1, end).split(',').map(literal).join('|')})`
        i = end
      }
    } else out += literal(c)
  }
  return new RegExp(`^${out}$`, 'i')
}

function literal(text) {
  return text.replace(/[.+^$()|[\]\\]/g, '\\$&')
}

const MOVE_ID = /^[\w-]{1,32}$/
const strings = value => (Array.isArray(value) ? value.filter(v => typeof v === 'string' && v.trim()) : [])

// How sure a generic rule is, surest first. A name settles a file wherever it is. A place settles
// what's inside it: SQL under tests is a test. Then the type, then a folder of papers, which only
// speaks for documents, since code under specs or tickets is about something else. Then a folder
// that only leans one way, then a type any lane could hold. Within a tier the most specific rule
// wins: the longest name or type, the deepest folder
const TIERS = ['names', 'places', 'types', 'papers', 'folders', 'loose']
// What counts as a document in a folder of papers
const PAPER = /\.(?:mdx?|markdown|txt|pdf|html?|png|jpe?g|gif|svg|webp|csv|ya?ml|json)$/

// One tier's rules, looked up by name so a long list costs no more than a short one. `lane` is null
// for shared. A rule two lanes both claim is kept for the first and listed in clashes
function tier() {
  return { exact: new Map(), wild: [], depth: 1 }
}

function addRule(t, rule, lane, clashes) {
  const key = rule.toLowerCase()
  t.depth = Math.max(t.depth, key.split('/').length)
  if (key.includes('*')) {
    if (t.wild.some(w => w.key === key)) clashes.push(rule)
    else t.wild.push({ key, lane, size: key.replace(/\*/g, '').length })
  } else if (t.exact.has(key)) clashes.push(rule)
  else t.exact.set(key, lane)
}

function tiersOf(entries) {
  const tiers = Object.fromEntries(TIERS.map(name => [name, tier()]))
  const clashes = []
  for (const [lane, lists] of entries) {
    for (const name of TIERS) for (const rule of strings(lists?.[name])) addRule(tiers[name], rule.trim(), lane, clashes)
  }
  // Longest first, which makes the first match the most specific
  for (const t of Object.values(tiers)) t.wild.sort((a, b) => b.size - a.size)
  return { tiers, clashes }
}

// Whether text matches a pattern whose only wildcard is *, in time that grows with their lengths and
// no faster, whatever the pattern: a repo's file is not ours to trust
function matches(pattern, text) {
  let p = 0
  let star = -1
  let mark = 0
  for (let t = 0; t < text.length; ) {
    if (p < pattern.length && pattern[p] === '*') {
      star = p++
      mark = t
    } else if (p < pattern.length && pattern[p] === text[t]) {
      p++
      t++
    } else if (star >= 0) {
      p = star + 1
      t = ++mark
    } else return false
  }
  while (pattern[p] === '*') p++
  return p === pattern.length
}

// The same over a path's parts, where ** stands for any number of folders
function matchesPath(pattern, parts) {
  let p = 0
  let star = -1
  let mark = 0
  for (let t = 0; t < parts.length; ) {
    if (p < pattern.length && pattern[p] === '**') {
      star = p++
      mark = t
    } else if (p < pattern.length && matches(pattern[p], parts[t])) {
      p++
      t++
    } else if (star >= 0) {
      p = star + 1
      t = ++mark
    } else return false
  }
  while (pattern[p] === '**') p++
  return p === pattern.length
}

const find = (t, key) => {
  if (t.exact.has(key)) return { lane: t.exact.get(key) }
  const hit = t.wild.find(w => matches(w.key, key))
  return hit ? { lane: hit.lane } : null
}

// The deepest folder a rule names: a rule can be one folder, or a few in a row
function inFolder(t, folders) {
  for (let end = folders.length; end > 0; end--) {
    for (let size = Math.min(t.depth, end); size > 0; size--) {
      const hit = find(t, folders.slice(end - size, end).join('/'))
      if (hit) return hit
    }
  }
  return null
}

// The longest ending a rule names: .test.tsx before .tsx
function byEnding(t, name) {
  for (let dot = name.indexOf('.'); dot >= 0; dot = name.indexOf('.', dot + 1)) {
    if (t.exact.has(name.slice(dot))) return { lane: t.exact.get(name.slice(dot)) }
  }
  return null
}

// Named or placed: what a file is whatever its type
const settled = ({ tiers }, folders, name) => find(tiers.names, name) || inFolder(tiers.places, folders)
const byType = ({ tiers }, folders, name) => byEnding(tiers.types, name) || (PAPER.test(name) && inFolder(tiers.papers, folders)) || inFolder(tiers.folders, folders) || byEnding(tiers.loose, name)

// The most a repo's own list may hold
const OWN_MAX = 300
const GLOB_MAX = 200
// What a repo writes for a file that should have no lane
const NO_LANE = 'none'

// The most problems worth keeping: a person reads two
const PROBLEMS_MAX = 20

// A placing with nothing in it
const nothing = () => ({ paths: [], types: new Map() })

// A repo's own placing, `{ "backend": ["*.js", "server/"], "none": ["legacy/"] }`: the rules, and
// in words anything it asked for that can't be used. Bad entries are dropped and the rest still count.
//   paths  a folder, a file or a glob: the last word on everything it matches
//   types  a bare *.js: what that type is in this repo, where a generic type would be read. A test
//          is still a test, and an installed package still nobody's
export function ownPlaces(ids, raw) {
  const rules = nothing()
  const problems = []
  const problem = text => problems.length < PROBLEMS_MAX && problems.push(text)
  if (raw === undefined || raw === null) return { rules, problems }
  if (typeof raw !== 'object' || Array.isArray(raw)) return { rules, problems: ['"lanes" should list globs under each lane'] }
  let count = 0
  for (const [key, globs] of Object.entries(raw)) {
    const id = key.toLowerCase()
    const lane = id === NO_LANE ? null : id
    if (lane && !ids.has(lane)) {
      problem(`there is no lane called "${key.slice(0, 24)}"`)
      continue
    }
    if (!Array.isArray(globs)) {
      problem(`"${id}" should be a list of globs`)
      continue
    }
    for (const glob of globs) {
      if (count >= OWN_MAX) {
        problem(`only the first ${OWN_MAX} globs count`)
        break
      }
      const text = typeof glob === 'string' ? glob.trim().replace(/\\/g, '/').replace(/^(\.?\/)+/, '').replace(/\/+$/, '').toLowerCase() : ''
      if (!text || text.length > GLOB_MAX) problem(`"${id}" has a glob that can't be used`)
      // Read as letters they would match nothing and say nothing
      else if (/^!|[{}?]/.test(text)) problem(`"${text.slice(0, 40)}" uses more than * and **, so write it as separate globs`)
      else {
        count++
        const type = /^(?:\*\*\/)?\*(\.[^*/.]+)$/.exec(text)
        if (type) {
          if (!rules.types.has(type[1])) rules.types.set(type[1], lane)
          continue
        }
        // As .gitignore reads them: a name alone matches at any depth, and a folder means all of it
        const parts = `${text.includes('/') ? '' : '**/'}${text}/**`.split('/').filter(Boolean)
        rules.paths.push({ lane, parts, whole: parts.filter(p => !p.includes('*')).length, size: text.replace(/[*/]/g, '').length })
      }
    }
  }
  // The most specific first: more folders spelled out, then more letters, then the one written first
  rules.paths.sort((a, b) => b.whole - a.whole || b.size - a.size)
  return { rules, problems }
}

// The lanes from lanes.json, parsed; a bad entry is dropped, never fatal
export function parseLanes(raw) {
  const lanes = []
  const suggests = {}
  const entries = []
  for (const [id, lane] of Object.entries(raw?.lanes || {})) {
    if (!ID.test(id) || id === NO_LANE || !lane || typeof lane !== 'object') continue
    lanes.push({ id, label: String(lane.label || id).slice(0, 24), about: String(lane.about || '').slice(0, 120) })
    entries.push([id, lane])
    suggests[id] = moveIds(lane.suggests)
  }
  const ids = new Set(lanes.map(l => l.id))
  const projects = new Map(Object.entries(raw?.projects || {}).map(([name, map]) => [name.toLowerCase(), ownPlaces(ids, map).rules]))
  const { tiers, clashes } = tiersOf(entries)
  return { lanes, ids, tiers, clashes, shared: tiersOf([[null, raw?.shared]]), projects, suggests }
}

const moveIds = value => strings(value).filter(id => MOVE_ID.test(id))

// A repo's own `suggests`, by lane, and in words anything it asked for that can't be used. `known` is every
// step a toolkit has
export function ownSuggests(ids, raw, known = new Set()) {
  const suggests = {}
  const problems = []
  if (raw === undefined || raw === null) return { suggests, problems }
  if (typeof raw !== 'object' || Array.isArray(raw)) return { suggests, problems: ['"suggests" should list steps under each lane'] }
  for (const [key, value] of Object.entries(raw)) {
    const lane = key.toLowerCase()
    if (!ids.has(lane)) problems.push(`"suggests" names a lane that isn't one: "${key.slice(0, 24)}"`)
    else if (!Array.isArray(value)) problems.push(`"suggests" for "${lane}" should be a list of steps`)
    else {
      suggests[lane] = moveIds(value)
      const lost = value.filter(id => !suggests[lane].includes(id) || (known.size && !known.has(id)))
      if (lost.length) problems.push(`no toolkit has ${lost.slice(0, 2).map(id => `"${String(id).slice(0, 32)}"`).join(' or ')}, which "suggests" names`)
    }
    if (problems.length >= PROBLEMS_MAX) break
  }
  return { suggests, problems }
}

// The checks each lane suggests: lanes.json's, with a repo's .trellis.json "suggests" in place of
// any lane it names
export function suggestsFor(rules, policy) {
  return { ...rules.suggests, ...ownSuggests(rules.ids, policy?.suggests).suggests }
}

// The suggested move ids for the lanes the work is in, first lane first, each once
export function suggested(suggests, lanes) {
  const out = []
  for (const lane of lanes) for (const id of suggests[lane] || []) if (!out.includes(id)) out.push(id)
  return out
}

// A path with one kind of separator, no empty or `.` parts, and `..` resolved. A leading `..` that
// climbs past the start is kept, so it can never pass for a path inside
export function cleanPath(path) {
  const text = String(path || '').replace(/\\/g, '/')
  const lead = text.startsWith('/') ? '/' : ''
  const parts = []
  for (const part of text.split('/')) {
    if (!part || part === '.') continue
    if (part === '..' && parts.length && parts[parts.length - 1] !== '..') parts.pop()
    else parts.push(part)
  }
  return lead + parts.join('/')
}

// The repo's path of a file, with forward slashes, or null for a file outside the repo. Both paths
// are cleaned first and compared without case, as macOS and Windows file systems do
export function relPath(root, file) {
  const r = cleanPath(root)
  const f = cleanPath(file)
  if (!r || !f) return null
  const head = f.slice(0, r.length + 1)
  return head.toLowerCase() === `${r}/`.toLowerCase() ? f.slice(r.length + 1) : null
}

// `{ lanes, by }`: one lane or none, and by is 'repo', 'project', 'shared', 'generic', or null when
// nothing knows the file. `own` is the repo's placing, from ownPlaces
export function lanesOf(rules, rel, project, own = null) {
  const parts = cleanPath(rel).toLowerCase().split('/').filter(Boolean)
  const name = parts[parts.length - 1]
  if (!name) return { lanes: [], by: null }
  const folders = parts.slice(0, -1)
  const ending = name.includes('.') ? name.slice(name.lastIndexOf('.')) : ''
  const said = (hit, by) => ({ lanes: hit.lane ? [hit.lane] : [], by })
  // What it is wherever it sits, worked out once and only when a layer needs it
  let fixed
  const fixedHit = () => {
    if (fixed === undefined) {
      const shared = settled(rules.shared, folders, name) || byType(rules.shared, folders, name)
      const hit = shared ? null : settled(rules, folders, name)
      fixed = shared ? { lanes: [], by: 'shared' } : hit ? said(hit, 'generic') : null
    }
    return fixed
  }
  // The repo first, whole, then the registry's entry for it
  for (const [layer, by] of [[own, 'repo'], [rules.projects.get(String(project || '').toLowerCase()), 'project']]) {
    if (!layer) continue
    const path = layer.paths.find(r => matchesPath(r.parts, parts))
    if (path) return said(path, by)
    if (layer.types.has(ending)) return fixedHit() || said({ lane: layer.types.get(ending) }, by)
  }
  const generic = fixedHit()
  if (generic) return generic
  const typed = byType(rules, folders, name)
  return typed ? said(typed, 'generic') : { lanes: [], by: null }
}

export const labelOf = (rules, id) => rules.lanes.find(l => l.id === id)?.label || id

// `git status --porcelain -z`: the paths with changes, a rename's new name only
export function changedPaths(out) {
  const parts = String(out || '').split('\0')
  const paths = []
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]
    if (entry.length < 4) continue
    paths.push(entry.slice(3))
    if (entry[0] === 'R' || entry[0] === 'C') i++
  }
  return paths
}

// The lanes a set of files is in, the one with the most files first. That keeps a changed doc from
// putting its lane's suggestions ahead of the code's. Lanes with as many keep the order they came in
export function lanesTouched(files, laneOf) {
  const counts = new Map()
  for (const file of files) for (const lane of laneOf(file)) counts.set(lane, (counts.get(lane) || 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1]).map(([lane]) => lane)
}

// What's due, each with its reason: every touched lane's first suggestion, then every lane's
// second, and so on. No lane's list crowds out what another needs most. Passes due for another
// reason, such as a file they name, come after
export function dueList(ids, touched, suggests, label) {
  const out = []
  const add = (id, why) => out.some(d => d.id === id) || out.push({ id, why })
  const lists = touched.map(lane => ({ lane, wants: suggests[lane] || [] }))
  const longest = Math.max(0, ...lists.map(l => l.wants.length))
  for (let i = 0; i < longest; i++) {
    for (const { lane, wants } of lists) if (wants[i]) add(wants[i], `Due · ${label(lane)} changed`)
  }
  for (const id of ids) add(id, 'Due')
  return out
}
