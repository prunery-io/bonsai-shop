// Steps on disk. A step is a role, such as housekeeping, that one of two things fills:
//   shears' reviewer   the skill ROLES names for it, such as /shears:helen-keller for accessibility
//   a skill of theirs  ~/.claude/trellis/steps/<name>/use.json names it, and Trellis runs it for
//                      the role
//   by lane            ~/.claude/trellis/steps/<name>/lanes.json maps a lane to a skill of theirs,
//                      which runs the role for work in that lane: an API reviewer for Backend, say
// Trellis never writes into ~/.claude/skills or ~/.claude/commands: a skill of the person's keeps
// its own name and file, and assigning it to a role only records the name.

import { TRELLIS_DIR, homeOf } from './kit-files.mjs'

// A skill or command as Claude Code names it, plugin ones included
const SKILL = /^[\w.-]+(:[\w.-]+)?$/
const LANE = /^[a-z][a-z0-9-]{0,23}$/

// The roles, in the order the Steps page lists them, and the shears skill that fills each
export const ROLES = [
  { name: 'acceptance', skill: 'shears:simon-cowell', description: 'Does the work do what was asked: every line of the ask gets a yes or no with proof' },
  { name: 'housekeeping', skill: 'shears:housekeeping', description: 'Leftovers, dead code and loose ends in the uncommitted work' },
  { name: 'accessibility', skill: 'shears:helen-keller', description: 'Keyboard, screen readers, focus, labels and contrast, fixed where found' },
  { name: 'security', skill: 'shears:paul-blart', description: 'Injection, auth, secrets and untrusted input, fixed where found' },
  { name: 'durability', skill: 'shears:gordon-ramsay', description: 'Races, retries, partial failures and leaks, fixed where found' },
]

export const validName = name => ROLES.some(r => r.name === String(name || ''))

// The role a slash command fills by default: /shears:helen-keller is accessibility
export const roleOfCommand = command => ROLES.find(r => r.skill === String(command || '').replace(/^\//, '')) || null

function checkName(name) {
  if (!validName(name)) throw new Error('Not a step name')
}

async function paths($, name) {
  const record = `${await homeOf($)}/${TRELLIS_DIR}/steps/${name}`
  return { record, use: `${record}/use.json`, lanes: `${record}/lanes.json` }
}

async function readIf($, path) {
  return (await $.fs.exists(path)) ? $.fs.read(path) : null
}

// The skill assigned to a role, or null; a file that doesn't parse counts as none
async function readUse($, path) {
  const raw = await readIf($, path)
  if (raw == null) return null
  try {
    const skill = String(JSON.parse(raw).skill || '')
    return SKILL.test(skill) ? skill : null
  } catch {
    return null
  }
}

// The lanes given to skills of theirs; anything that doesn't parse counts as none
async function readLanes($, path) {
  const raw = await readIf($, path)
  if (raw == null) return {}
  try {
    const out = {}
    for (const [lane, skill] of Object.entries(JSON.parse(raw) || {})) {
      if (LANE.test(lane) && SKILL.test(String(skill)) && !String(skill).includes(':')) out[lane] = String(skill)
    }
    return out
  } catch {
    return {}
  }
}

// `stock`: shears' reviewer runs. `assigned`: a skill of theirs runs
export async function readStep($, name) {
  checkName(name)
  const role = ROLES.find(r => r.name === name)
  const at = await paths($, name)
  const use = await readUse($, at.use)
  const byLane = await readLanes($, at.lanes)
  return { name, skill: role.skill, description: role.description, use, byLane, state: use ? 'assigned' : 'stock', at }
}

// A skill or command the person has that isn't a plugin's or built in: what a role can be given
export const personalSkills = commands => commands
  .filter(c => c.source !== 'builtin' && !c.plugin && SKILL.test(c.name) && !c.name.includes(':') && !c.name.startsWith('mcp__'))
  .map(c => c.name)
  .sort((a, b) => a.localeCompare(b))

export async function loadSteps($, mine = [], loaded = new Set()) {
  const out = []
  for (const role of ROLES) {
    const s = await readStep($, role.name)
    out.push({
      name: s.name,
      description: s.description,
      skill: s.skill,
      // Whether shears is installed to run it
      ready: loaded.has(s.skill),
      state: s.state,
      use: s.use,
      // A skill of theirs by the same name, offered for the role
      match: mine.includes(s.name) && s.use !== s.name ? s.name : null,
      byLane: s.byLane,
    })
  }
  return out
}

// A skill of theirs fills the role. Only the name is recorded
export async function assignSkill($, name, skill) {
  checkName(name)
  if (!SKILL.test(String(skill || '')) || String(skill).includes(':')) throw new Error('Pick one of your skills')
  await $.fs.write((await paths($, name)).use, `${JSON.stringify({ skill }, null, 2)}\n`)
}

// Gives one lane of the role to a skill of theirs, or takes it back with no skill
export async function assignLane($, name, lane, skill) {
  checkName(name)
  if (!LANE.test(String(lane || ''))) throw new Error('Pick a lane')
  const at = await paths($, name)
  const lanes = await readLanes($, at.lanes)
  if (skill) {
    if (!SKILL.test(String(skill)) || String(skill).includes(':')) throw new Error('Pick one of your skills')
    lanes[lane] = String(skill)
  } else delete lanes[lane]
  if (Object.keys(lanes).length) await $.fs.write(at.lanes, `${JSON.stringify(lanes, null, 2)}\n`)
  else await $.fs.remove(at.lanes).catch(() => undefined)
}

// How a role runs for work in these lanes, when some of them are given to skills of theirs: the
// one skill, when it covers every lane, else a prompt that splits the role by lane. Null when no
// lane of the work is given to a skill that is loaded
export function splitPlan(name, byLane, lanes, loaded, labelOf, rest) {
  const mine = lanes.filter(l => byLane[l] && loaded.has(byLane[l]))
  if (!mine.length) return null
  const skills = [...new Set(mine.map(l => byLane[l]))]
  const others = lanes.filter(l => !mine.includes(l))
  if (skills.length === 1 && !others.length) return { command: skills[0] }
  const parts = skills.map(skill => `run /${skill} on the ${mine.filter(l => byLane[l] === skill).map(labelOf).join(' and ')} changes`)
  return {
    prompt: [
      `The ${name} step, split by lane: ${parts.join('; ')}${others.length ? `; then ${rest} on everything else` : ''}.`,
      'Run each in turn and fix what it finds before the next.',
    ].join(' '),
  }
}

export async function unassign($, name) {
  checkName(name)
  await $.fs.remove((await paths($, name)).use).catch(() => undefined)
}
