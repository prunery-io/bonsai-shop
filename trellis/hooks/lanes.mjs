// Lanes: which kind of work a file belongs to. Pure: the rules come from lanes/lanes.json, read
// once by repo.mjs, and everything here is a function of a path and those rules.
//
// A file's lanes, first that answers:
//   1. the project's own globs, when lanes.json has an entry for the repo: they are the whole
//      answer for any file they match
//   2. anyLane: shared files (lockfiles, .gitignore) that every lane may touch
//   3. every lane whose globs match. A file can sit in two (a .test.tsx is Tests and Frontend)
//   4. nothing: the file has no lane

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

function compile(map) {
  const out = {}
  for (const [lane, globs] of Object.entries(map || {})) {
    if (ID.test(lane)) out[lane] = strings(globs).map(globToRegex)
  }
  return out
}

// The lanes from lanes.json, parsed; a bad entry is dropped, never fatal
export function parseLanes(raw) {
  const lanes = []
  const globs = {}
  const suggests = {}
  for (const [id, lane] of Object.entries(raw?.lanes || {})) {
    if (!ID.test(id) || !lane || typeof lane !== 'object') continue
    lanes.push({ id, label: String(lane.label || id).slice(0, 24), about: String(lane.about || '').slice(0, 120) })
    globs[id] = strings(lane.paths).map(globToRegex)
    suggests[id] = moveIds(lane.suggests)
  }
  const ids = new Set(lanes.map(l => l.id))
  const projects = {}
  for (const [name, map] of Object.entries(raw?.projects || {})) {
    const compiled = compile(map)
    for (const lane of Object.keys(compiled)) if (!ids.has(lane)) delete compiled[lane]
    projects[name.toLowerCase()] = compiled
  }
  return { lanes, globs, any: strings(raw?.anyLane).map(globToRegex), projects, suggests }
}

const moveIds = value => strings(value).filter(id => MOVE_ID.test(id))

// The checks each lane suggests: lanes.json's, with a repo's .trellis.json "suggests" in place of
// any lane it names
export function suggestsFor(rules, policy) {
  const out = { ...rules.suggests }
  const own = policy?.suggests
  if (own && typeof own === 'object' && !Array.isArray(own)) {
    for (const [lane, ids] of Object.entries(own)) if (lane in out) out[lane] = moveIds(ids)
  }
  return out
}

// The suggested move ids for the lanes the work is in, first lane first, each once
export function suggested(suggests, lanes) {
  const out = []
  for (const lane of lanes) for (const id of suggests[lane] || []) if (!out.includes(id)) out.push(id)
  return out
}

// A path with one kind of separator, no empty or `.` parts, and `..` resolved. A leading `..` that
// climbs past the start is kept, so it can never pass for a path inside
function cleanPath(path) {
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

const hits = (map, rel) => Object.entries(map).filter(([, res]) => res.some(re => re.test(rel))).map(([lane]) => lane)

// `{ lanes, by }`: by is 'project', 'any', 'path', or null when nothing knows the file
export function lanesOf(rules, rel, project) {
  const own = rules.projects[String(project || '').toLowerCase()]
  if (own) {
    const found = hits(own, rel)
    if (found.length) return { lanes: found, by: 'project' }
  }
  if (rules.any.some(re => re.test(rel))) return { lanes: [], by: 'any' }
  const found = hits(rules.globs, rel)
  return found.length ? { lanes: found, by: 'path' } : { lanes: [], by: null }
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
