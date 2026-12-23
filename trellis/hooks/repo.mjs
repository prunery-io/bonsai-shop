// The repo the session works in: its root, its own settings file, and the lanes lanes.json
// describes, read once per load.

import { ownPlaces, parseLanes } from './lanes.mjs'

const RULES_FILE = 'lanes/lanes.json'
// The repo's own settings: which lane its files are in, and what each lane suggests
const POLICY_FILE = '.trellis.json'

// The most characters that file may hold
const POLICY_MAX = 100000

let rules = null
// The repo's settings as last read, by their text, so an edit to the file counts from the next look
let policy = null
// The last problem with that file the person was told about
let told = ''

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

export async function rootOf($) {
  const repo = await $.session.repo()
  return { root: repo?.root || (await $.session.root()), project: repo?.name || '' }
}

// The repo's settings: `raw`, the file as parsed or null, and `own`, its placing for lanesOf. With no
// file, or one that doesn't parse, lanes.json stands. What's wrong with the file is said once
export async function policyOf($, root) {
  const path = `${root}/${POLICY_FILE}`
  let text = ''
  try {
    if (await $.fs.exists(path)) text = String(await $.fs.read(path))
  } catch (err) {
    $.ui.log(`Trellis: ${POLICY_FILE} could not be read: ${err.message}`, { to: 'debug' })
    // A read that fails says nothing about the file, so what it last said stands
    if (policy?.path === path) return policy
  }
  if (policy?.path === path && policy.text === text) return policy
  const { ids } = await rulesOf($)
  const { raw, problems } = parsePolicy(text)
  // With lanes.json itself broken there are no lanes to name, and the file isn't what's wrong
  const own = ownPlaces(ids, ids.size ? raw?.lanes : null)
  problems.push(...own.problems)
  policy = { path, text, raw, own: own.rules }
  tell($, path, problems)
  return policy
}

function parsePolicy(text) {
  if (!text.trim()) return { raw: null, problems: [] }
  if (text.length > POLICY_MAX) return { raw: null, problems: ["it's too long to read, so none of it counts"] }
  try {
    // Some editors start a file with a byte order mark, which JSON doesn't allow
    return { raw: JSON.parse(text.replace(/^\uFEFF/, '')), problems: [] }
  } catch {
    return { raw: null, problems: ["it isn't valid JSON, so none of it counts"] }
  }
}

// Said once for as long as the file stays wrong the same way
function tell($, path, problems) {
  const said = problems.length ? `${POLICY_FILE}: ${problems.slice(0, 2).join('; ')}${problems.length > 2 ? `, and ${problems.length - 2} more` : ''}` : ''
  if (said && told !== path + said) $.ui.toast(said)
  told = said && path + said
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
