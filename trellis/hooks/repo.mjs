// The repo the session works in: its root, its own settings file, and the lanes lanes.json
// describes, read once per load.

import { parseLanes } from './lanes.mjs'

const RULES_FILE = 'lanes/lanes.json'
// The repo's own settings, such as what its lanes suggest
const POLICY_FILE = '.trellis.json'

let rules = null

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

// The repo's settings file, or null when it has none or it doesn't parse
export async function readPolicy($, root) {
  try {
    if (await $.fs.exists(`${root}/${POLICY_FILE}`)) return JSON.parse(await $.fs.read(`${root}/${POLICY_FILE}`))
  } catch {
    // Unreadable: lanes.json's defaults stand
  }
  return null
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
