// The repo the session works in: its root, its own settings file, and the lanes lanes.json
// describes, read once per load.

import { isSame, resolvePath } from './folders.mjs'
import { baseName } from './kit-files.mjs'
import { ownPlaces, ownSuggests, parseLanes } from './lanes.mjs'
import { readKits, readPlace } from './state.mjs'
import { waysOf } from './ways.mjs'

const RULES_FILE = 'lanes/lanes.json'
// The repo's own settings: which lane its files are in, what each lane suggests, and how it works
const POLICY_FILE = '.trellis.json'

// The most characters that file may hold
const POLICY_MAX = 100000

let rules = null
// Each checkout's settings as last read, by the file's path, kept with its text. An edit to the file counts
// from the next look
const policies = new Map()
// The last problem with each file the person was told about
const told = new Map()

// The lanes from lanes.json, read once; a missing or broken file leaves no lanes
export async function rulesOf($) {
  if (rules) return rules
  try {
    rules = parseLanes(JSON.parse(await $.fs.read(`${$.plugin.root}/${RULES_FILE}`)))
  } catch (err) {
    $.ui.log(`Trellis: ${RULES_FILE} did not load: ${err.message}`, { to: 'debug' })
    rules = parseLanes({})
  }
  return rules
}

// The checkout a path is in: its root, and `main`, the root of the checkout it was made from, which is its own
// unless it's a worktree. Null outside git. Only answers are kept, since a folder can become one
const checkouts = new Map()
export async function checkoutOf($, path) {
  let dir = resolvePath('', path)
  while (dir && !checkouts.has(dir) && !(await isFolder($, dir))) dir = dir.slice(0, dir.lastIndexOf('/'))
  if (!dir) return null
  if (checkouts.has(dir)) return checkouts.get(dir)
  try {
    const out = await $.process.run(['git', '--no-optional-locks', '-C', dir, 'rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir'])
    const [root, common] = out.exitCode === 0 ? out.stdout.trim().split('\n') : []
    if (!common) return null
    const found = { root, main: common.endsWith('/.git') ? common.slice(0, -5) : root }
    checkouts.set(dir, found)
    return found
  } catch {
    return null
  }
}
// For after a command that can turn a folder into a checkout of its own, or take one away
export const forgetCheckouts = () => checkouts.clear()
async function isFolder($, path) {
  try {
    return (await $.fs.stat(path)).kind === 'dir'
  } catch {
    return false
  }
}

// The checkout the session is in. `$.session.repo()` answers the main one even from a worktree, so it only
// names the repo here
export async function homeOfSession($) {
  const [repo, at] = [await $.session.repo(), await $.session.root()]
  const here = repo && (await checkoutOf($, at))
  const root = here?.root || repo?.root || at
  return { root, main: here?.main || repo?.root || root, project: repo?.name || '', isRepo: Boolean(repo) }
}

// Where the work is: the checkout the line settled on, or while it's open the only one it has edited, or
// else the session's own
export async function rootOf($) {
  const home = await homeOfSession($)
  const place = await readPlace($)
  const edited = Object.entries(place.seen).filter(([, s]) => s.edited.length).map(([root]) => root)
  const root = place.isSettled ? place.root : edited.length === 1 ? edited[0] : null
  if (!root || isSame(root, home.root)) return home
  const main = place.seen[root]?.main ?? (await checkoutOf($, root))?.main ?? root
  return { root, main, project: isSame(main, home.main) ? home.project : '', isRepo: true, isAway: true }
}

// The repo's name wherever the work is, the same from any of its worktrees
const repoName = at => at.project || baseName(at.main)

// The repo's settings: `raw`, the file as parsed or null, and `own`, its placing for lanesOf. With no
// file, or one that doesn't parse, lanes.json stands. What's wrong with the file is said once
export async function policyOf($, root) {
  const path = `${root}/${POLICY_FILE}`
  let text = ''
  try {
    if (await $.fs.exists(path)) text = String(await $.fs.read(path))
  } catch (err) {
    $.ui.log(`Trellis: ${POLICY_FILE} could not be read: ${err.message}`, { to: 'debug' })
    // What the file last said stands when a read fails
    if (policies.has(path)) return policies.get(path)
  }
  if (policies.get(path)?.text === text) return policies.get(path)
  const { ids } = await rulesOf($)
  const { raw, problems } = parsePolicy(text)
  // With lanes.json itself broken there are no lanes to name, and the file isn't what's wrong
  const own = ownPlaces(ids, ids.size ? raw?.lanes : null)
  const asked = waysOf(raw)
  problems.push(...own.problems, ...(ids.size ? ownSuggests(ids, raw?.suggests, await stepNames($)).problems : []), ...asked.problems)
  const policy = { path, text, raw, own: own.rules, ways: asked.ways }
  policies.set(path, policy)
  tell($, path, problems)
  return policy
}

// Every step a toolkit has, by its id. Empty before the toolkits are read, when no name can be called wrong
async function stepNames($) {
  return new Set((await readKits($)).flatMap(k => k.moves.map(m => m.id)))
}

function parsePolicy(text) {
  if (!text.trim()) return { raw: null, problems: [] }
  if (text.length > POLICY_MAX) return { raw: null, problems: ["it's too long to read, so none of it counts"] }
  try {
    // Some editors start a file with a byte order mark, which JSON doesn't allow
    const raw = JSON.parse(text.replace(/^\uFEFF/, ''))
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { raw: null, problems: ['it has to be an object, like { "proof": "pipeline" }'] }
    return { raw, problems: [] }
  } catch {
    return { raw: null, problems: ["it isn't valid JSON, so none of it counts"] }
  }
}

// Said once for as long as the file stays wrong the same way
function tell($, path, problems) {
  const said = problems.length ? `${POLICY_FILE}: ${problems.slice(0, 2).join('; ')}${problems.length > 2 ? `, and ${problems.length - 2} more` : ''}` : ''
  if (said && told.get(path) !== said) $.ui.toast(said)
  told.set(path, said)
}

export async function waysHere($) {
  return (await policyOf($, (await rootOf($)).root)).ways
}

// Lane ids from what a person typed or picked: ids or labels, any case, comma or space apart
export async function lanesFromWords($, words) {
  const r = await rulesOf($)
  const out = []
  for (const word of String(words || '').toLowerCase().split(/[\s,]+/)) {
    const lane = r.lanes.find(l => l.id === word || l.label.toLowerCase() === word || l.label.toLowerCase().split('/').includes(word))
    if (lane) out.push(lane.id)
  }
  return [...new Set(out)]
}

// The repo and branch the work is on, as montages are filed. `main` is the checkout its worktrees come
// from, which tells two repos with one name apart
export async function where($) {
  const at = await rootOf($)
  const { root } = at
  let branch = ''
  try {
    const out = await $.process.run(['git', '--no-optional-locks', 'rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root })
    if (out.exitCode === 0) branch = out.stdout.trim()
  } catch {
    // Not a git checkout; the montage keeps an empty branch
  }
  return { repo: repoName(at), root, main: at.main || root, branch }
}
