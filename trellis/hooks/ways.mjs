// How a repo works: what a merge costs there, its usual line, where its proof runs, and what the pergola
// should know. Pure. Everything has a default, so a repo says only what's different.
//
// This is the one shape the rest of Trellis reads. A repo's .trellis.json fills it here, and a build of
// Trellis for a company can fill the same shape from wherever it keeps what it knows.

const WORDS_MAX = 400
const LINE_MAX = 12
const PROOFS = ['local', 'pipeline']
const PIPELINE_ID = 'pipeline'
const PIPELINE_TEXT = '/trellis pipeline'
// The moves that put the work where a pipeline can see it
const SENDS = new Set(['push', 'pr'])

export const DEFAULTS = { merge: '', line: [], proof: 'local', pergola: '' }

// Every setting a repo's file can hold. Its lanes are read in lanes.mjs
const SETTINGS = ['lanes', 'suggests', 'line', 'proof', 'merge', 'pergola']

const words = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, WORDS_MAX) : null)

export function waysOf(raw) {
  const ways = { ...DEFAULTS }
  const problems = []
  if (!raw || typeof raw !== 'object') return { ways, problems }
  for (const key of Object.keys(raw)) if (!SETTINGS.includes(key) && key !== '$schema') problems.push(`there is no setting called "${key.slice(0, 24)}"`)
  for (const key of ['merge', 'pergola']) {
    if (raw[key] === undefined) continue
    const said = words(raw[key])
    if (said === null) problems.push(`"${key}" has to be a sentence`)
    else {
      ways[key] = said
      if (raw[key].trim().length > WORDS_MAX) problems.push(`"${key}" is cut at ${WORDS_MAX} characters`)
    }
  }
  if (raw.proof !== undefined) {
    if (PROOFS.includes(raw.proof)) ways.proof = raw.proof
    else problems.push(`"proof" is ${PROOFS.map(p => `"${p}"`).join(' or ')}`)
  }
  if (raw.line !== undefined) {
    if (Array.isArray(raw.line) && raw.line.every(id => typeof id === 'string' && id.trim())) {
      ways.line = raw.line.slice(0, LINE_MAX).map(id => id.trim())
      if (raw.line.length > LINE_MAX) problems.push(`only the first ${LINE_MAX} steps of "line" count`)
    }
    else problems.push('"line" is a list of steps, such as ["housekeeping", "commit"]')
  }
  return { ways, problems }
}

// A slash command from the repo's settings, and a step from a toolkit the repo carries, wait for the person
// before they run. They're the repo's words, and they'd go out as if the person had pressed them
const fromKit = (kit, move) => (kit.source === 'repo' ? { ...move, pause: true } : move)
export function findMove(kits, id) {
  for (const k of kits) {
    const found = k.moves.find(m => m.id === id)
    if (found) return fromKit(k, found)
  }
  return null
}

// The repo's usual line as toolkit moves, in order, with the names no toolkit knows. A step is a move's
// id, `toolkit:move` when two toolkits share one, or a slash command. Where the pipeline is the proof,
// it's waited for after the last step that sends the work there.
export function lineMoves(ways, kits) {
  const find = id => {
    if (id === PIPELINE_TEXT) return { id, text: id, label: '' }
    if (id.startsWith('/')) return { id, text: id, label: '', pause: true }
    const [kit, move] = id.includes(':') ? id.split(':') : [null, id]
    for (const k of kits) {
      const found = (!kit || k.id === kit) && k.moves.find(m => m.id === move)
      if (found) return fromKit(k, found)
    }
    return null
  }
  const ids = [...ways.line]
  const at = ids.findLastIndex(id => SENDS.has(id.split(':').pop()))
  if (ways.proof === 'pipeline' && at >= 0 && !ids.includes(PIPELINE_ID)) ids.splice(at + 1, 0, PIPELINE_ID)
  const found = ids.map(id => ({ id, move: find(id) }))
  return { moves: found.map(f => f.move).filter(Boolean), unknown: found.filter(f => !f.move).map(f => f.id) }
}

// The same in words, for the pergola and its lanes
export function waysInWords({ merge, proof, pergola } = DEFAULTS) {
  return [
    merge && `Merging here: ${merge}`,
    proof === 'pipeline' && 'The pipeline has to pass before a merge.',
    pergola,
  ].filter(Boolean).join(' ')
}
