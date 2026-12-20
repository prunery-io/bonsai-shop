// The skill index: what kind of thing each skill or command is, which lanes of work it fits, and
// which step role it could fill. Words in its name and description answer for most; Haiku answers
// for the rest once, and that answer is kept in ~/.claude/trellis/skill-index.json until the
// skill's description changes. Pure apart from reading and writing that file.

import { TRELLIS_DIR, homeOf } from './kit-files.mjs'

// The groups the Toolkits page lists skills under, in the order it lists them. First match wins,
// so a "security review" is a pass before it is anything else
export const KINDS = [
  { id: 'pass', label: 'Passes and reviews', words: /\b(pass|review|reviewer|audit|patrol|inspect|lint|judg\w*|critique)\b/i },
  { id: 'tests', label: 'Tests and QA', words: /\b(tests?|testing|qa|e2e|validate|smoke|eval\w*)\b/i },
  { id: 'data', label: 'Data', words: /\b(sql|database|schema|migrations?|mongo\w*|postgres\w*|queries|query)\b/i },
  { id: 'ship', label: 'Build and ship', words: /\b(deploy\w*|release\w*|ship|commit\w*|push|pipelines?|ci|docker|merge|pull request|mr|pr|install|setup|config\w*|sync|submit|save|restore)\b/i },
  { id: 'design', label: 'Design and UI', words: /\b(design\w*|ui|ux|figma|css|brand\w*|palette|layout|widgets?|components?|front[- ]?end|mockups?)\b/i },
  { id: 'writing', label: 'Writing and voice', words: /\b(prose|tone|voice|copy|slop|writing|stance|rewrite)\b/i },
  { id: 'docs', label: 'Docs and decks', words: /\b(docs?|documents?|readme|reports?|guides?|artifacts?|decks?|slides?|pdf|docx|pptx|xlsx|spreadsheets?|presentations?|explainer)\b/i },
  { id: 'research', label: 'Research', words: /\b(research|search|explore|investigat\w*|chatter|reddit)\b/i },
  { id: 'other', label: 'Everything else', words: null },
]

const KIND_IDS = new Set(KINDS.map(k => k.id))

// The lanes a skill fits, by the words it uses
const LANE_WORDS = {
  define: /\b(specs?|prds?|brds?|tickets?|jira|requirements?|scope|plan)\b/i,
  ux: /\b(design\w*|ux|copy|brand\w*|palette|figma|accessib\w*|a11y|wcag)\b/i,
  frontend: /\b(front[- ]?end|ui|widgets?|components?|pages?|css|react|angular|html|browser|mfe)\b/i,
  backend: /\b(back[- ]?end|apis?|services?|server|endpoints?|user input|auth\w*)\b/i,
  data: /\b(sql|database|schema|migrations?|mongo\w*|postgres\w*|queries|query)\b/i,
  infra: /\b(deploy\w*|ci|pipelines?|docker|k8s|helm|terraform|release\w*|infra\w*)\b/i,
  tests: /\b(tests?|testing|qa|e2e)\b/i,
  docs: /\b(docs?|readme|guides?|prose|writing)\b/i,
}

// The step role a skill could fill, by the words it uses
const ROLE_WORDS = {
  accessibility: /\b(accessib\w*|a11y|wcag|screen readers?)\b/i,
  security: /\b(secur\w*|vulnerab\w*|xss|injection|secrets?|patrol|pentest\w*)\b/i,
  durability: /\b(durab\w*|scale|scaling|performance|perf|load|resilien\w*)\b/i,
  housekeeping: /\b(housekeep\w*|clean ?up|tidy|dead code)\b/i,
  acceptance: /\b(accept\w*|acceptance|requirements? met|does what)\b/i,
}

const ROLES = Object.keys(ROLE_WORDS)

const INDEX_FILE = 'skill-index.json'
const ASK_MAX = 40
const NAME = /^[\w.:-]{1,80}$/

// A short, stable fingerprint of what a skill says about itself, so a changed description asks again
function fingerprint(text) {
  let h = 5381
  for (const c of String(text || '')) h = ((h * 33) ^ c.codePointAt(0)) >>> 0
  return h.toString(36)
}

// A skill's own name in words, without the plugin it came from: shears:housekeeping is "housekeeping"
const ownName = name => String(name || '').split(':').pop().replace(/[-_]+/g, ' ')

const kindIn = text => KINDS.find(k => k.words && k.words.test(text))?.id || null

// What the words alone say: the kind, the lanes and the role, or 'other' when nothing matched. The
// name speaks first, so a "submit" that sends work "for review" is shipping, not a review
export function guess(skill) {
  const text = `${ownName(skill.name)} ${skill.description || ''}`
  const kind = kindIn(ownName(skill.name)) || kindIn(skill.description || '') || 'other'
  const lanes = Object.keys(LANE_WORDS).filter(l => LANE_WORDS[l].test(text))
  const role = ROLES.find(r => ROLE_WORDS[r].test(text)) || null
  return { kind, lanes, role }
}

// Every skill with what it is: a kept answer for its fingerprint first, then the words
export function indexSkills(skills, kept = {}) {
  return skills.map(s => {
    const print = fingerprint(`${s.name}\n${s.description || ''}`)
    const known = kept[s.name]
    const from = known && known.print === print ? known : guess(s)
    return { ...s, kind: from.kind, lanes: from.lanes, role: from.role, print, asked: !!(known && known.print === print) }
  })
}

// The skills the words left as 'other' and Haiku hasn't answered for yet
export const unanswered = indexed => indexed.filter(s => s.kind === 'other' && !s.asked).slice(0, ASK_MAX)

export function indexPrompt(skills, laneIds) {
  return [
    'Sort each Claude Code skill below. One line per skill, in this exact form, nothing else:',
    'name | kind | lanes | role',
    `kind is one of: ${KINDS.map(k => k.id).join(', ')}.`,
    `lanes is a comma list of the work it fits, from: ${laneIds.join(', ')}; or none.`,
    `role is the review step it could stand in for, one of: ${ROLES.join(', ')}; or none.`,
    '',
    ...skills.map(s => `${s.name}: ${String(s.description || '').replace(/\s+/g, ' ').slice(0, 200)}`),
  ].join('\n')
}

// Haiku's lines as answers, keyed by name; anything it got wrong is dropped
export function parseIndex(text, skills, laneIds) {
  const names = new Set(skills.map(s => s.name))
  const lanes = new Set(laneIds)
  const out = {}
  for (const line of String(text || '').split('\n')) {
    const [name, kind, laneText, role] = line.split('|').map(x => x.trim())
    if (!names.has(name) || !KIND_IDS.has(kind)) continue
    out[name] = {
      kind,
      lanes: String(laneText || '').split(/[\s,]+/).filter(l => lanes.has(l)),
      role: ROLES.includes(role) ? role : null,
    }
  }
  return out
}

// ---------- on disk ----------

async function indexPath($) {
  return `${await homeOf($)}/${TRELLIS_DIR}/${INDEX_FILE}`
}

export async function readIndex($) {
  try {
    const raw = JSON.parse(await $.fs.read(await indexPath($)))
    const out = {}
    for (const [name, v] of Object.entries(raw || {})) {
      if (!NAME.test(name) || !v || !KIND_IDS.has(v.kind)) continue
      out[name] = { print: String(v.print || ''), kind: v.kind, lanes: Array.isArray(v.lanes) ? v.lanes.map(String) : [], role: ROLES.includes(v.role) ? v.role : null }
    }
    return out
  } catch {
    return {}
  }
}

// Haiku's answers kept with the fingerprint they answered for
export async function keepAnswers($, indexed, answers) {
  const kept = await readIndex($)
  for (const s of indexed) {
    const a = answers[s.name]
    // A skill Haiku couldn't sort is kept as other, so it isn't asked about again
    kept[s.name] = { print: s.print, ...(a || { kind: 'other', lanes: [], role: null }) }
  }
  await $.fs.write(await indexPath($), `${JSON.stringify(kept, null, 2)}\n`)
  return kept
}
