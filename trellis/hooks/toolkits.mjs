// Toolkits and skills as the app and Claude use them: loading, tagging a skill in, bootstrapping a
// new one, and the presses and questions the Toolkits page sends. Files on disk are kit-files.mjs.

import { LIBRARY, addMove, dropMove, freshKit, loadKits, loadSkills, newKit, saveKit, shareKit, slug, toggleCheck } from './kit-files.mjs'
import { addMoveStep, lineUpKit, runMove } from './checks.mjs'
import { SOURCE_LABEL, notice, readKits, readSkills, updateKits, updateSkills } from './state.mjs'
import { KINDS, indexPrompt, indexSkills, keepAnswers, parseIndex, readIndex, unanswered } from './skill-files.mjs'
import { rulesOf } from './repo.mjs'
import { libraryKit } from './library.mjs'
import { publish } from './app.mjs'
import { explainIndex, parseExplain } from './explain.mjs'

const BOOTSTRAP_FILE = 'prompts/bootstrap-skill.md'
const EXPLAIN_FILE = 'library/explain.json'
const INDEX_MS = 15000
const GONE_MOVE = 'That move is gone. Refresh the toolkit'
// The library's moves come with its file and are never written back
const READ_ONLY = new Set([LIBRARY])

// The toolkit a skill goes to when none is named: never the library
const defaultKit = kits => kits.find(k => !READ_ONLY.has(k.source)) || null

// One change to the toolkits at a time: two presses at once would each save over the other's
let changing = Promise.resolve()
function inTurn(work) {
  const turn = changing.then(work)
  changing = turn.catch(() => undefined)
  return turn
}

export async function refreshKits($) {
  return inTurn(() => readShelves($))
}

async function readShelves($) {
  const kits = await loadKits($)
  // The library comes last: the first toolkit is the one a page starts on, and whose moves name a step's icon
  const library = await libraryKit($)
  if (library) kits.push(library)
  await updateKits($, () => kits)
  return kits
}

// Every skill with its kind, lanes and role. What the words can't sort goes to Haiku once, off the
// clock, and the page picks up its answers when they land
export async function refreshSkills($, { ask = true } = {}) {
  const skills = indexSkills(await loadSkills($), await readIndex($))
  await updateSkills($, () => skills)
  const todo = ask ? unanswered(skills) : []
  if (todo.length) $.clock.after(0, () => void sortRest($, todo))
  return skills
}

let sorting = false

async function sortRest($, todo) {
  if (sorting) return
  sorting = true
  try {
    const laneIds = (await rulesOf($)).lanes.map(l => l.id)
    const reply = await $.model.complete({
      model: 'haiku',
      system: 'You sort tools into groups. Answer only in the format asked.',
      prompt: indexPrompt(todo, laneIds),
      maxTokens: 40 + 24 * todo.length,
      thinking: false,
      timeoutMs: INDEX_MS,
    })
    const answers = reply.isAnswered ? parseIndex(reply.text, todo, laneIds) : {}
    await keepAnswers($, todo, answers)
    await refreshSkills($, { ask: false })
    await publish($)
  } catch (err) {
    $.ui.log(`Trellis: sorting skills: ${err.message}`, { to: 'debug' })
  } finally {
    sorting = false
  }
}

// The toolkits a page can press on
async function kitsNow($) {
  return readKits($)
}

async function kitById($, id) {
  return (await kitsNow($)).find(k => k.id === id) || null
}

async function moveById($, kitId, moveId) {
  const kit = await kitById($, kitId)
  return kit?.moves.find(m => m.id === moveId) || null
}

async function changeKit($, id, fn) {
  return inTurn(() => changeNow($, id, fn))
}

async function changeNow($, id, fn) {
  const kit = await kitById($, id)
  if (!kit || READ_ONLY.has(kit.source)) return null
  const next = fn(await freshKit($, kit))
  await saveKit($, next)
  await updateKits($, list => list.map(k => (k.id === kit.id && k.source === kit.source ? next : k)))
  return next
}

const TAGGED = ' added to '

export async function tagSkill($, skill, kitId, label) {
  return inTurn(() => tagNow($, skill, kitId, label))
}

async function tagNow($, skill, kitId, label) {
  const name = skill.trim().replace(/^\/+/, '')
  if (!name || /\s/.test(name)) return 'Name one skill and a toolkit: /trellis tag <skill> <toolkit>'
  const kits = await readKits($)
  let kit = kitId ? kits.find(k => k.id === kitId || k.id === slug(kitId) || k.label.toLowerCase() === kitId.toLowerCase()) : defaultKit(kits)
  if (!kit && kitId) {
    try {
      kit = await newKit($, kitId)
    } catch (err) {
      return err.message
    }
  }
  if (!kit) return 'No toolkit to add it to'
  if (READ_ONLY.has(kit.source)) return `Nothing can be added to ${kit.label}, which Trellis fills itself. Name another toolkit`
  kit = await freshKit($, kit)
  const text = `/${name}`
  if (kit.moves.some(m => m.text === text)) return `${text} is already in ${kit.label}`
  await saveKit($, addMove(kit, { label: label || name, text }))
  await readShelves($)
  return `${text}${TAGGED}${kit.label} (${SOURCE_LABEL[kit.source]})`
}

// `name: what the skill is for` as its two parts, or null when either is missing
export function skillAsk(ask) {
  const [rawName, ...rest] = String(ask || '').split(':')
  const name = rawName.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')
  const purpose = rest.join(':').trim()
  return name && purpose ? { name, purpose } : null
}
export const SKILL_ASK = 'Write it as name: what the skill is for'

export async function bootstrapSkill($, ask, kitId) {
  const asked = skillAsk(ask)
  if (!asked) throw new Error(SKILL_ASK)
  const { name, purpose } = asked
  const kits = await readKits($)
  const kit = kits.find(k => k.id === kitId && !READ_ONLY.has(k.source)) || defaultKit(kits)
  const template = await $.fs.read(`${$.plugin.root}/${BOOTSTRAP_FILE}`)
  // Filled in one pass, so what was typed is never read as a blank or as a pattern
  const fills = { name, purpose, toolkit: kit?.label || 'the toolkit picked in Trellis', 'toolkit id': kit?.id || '' }
  await $.prompt.submit({ text: template.replace(/\{(name|purpose|toolkit id|toolkit)\}/g, (_, blank) => fills[blank]), asUser: true })
  return `Bootstrapping /${name}`
}

// ---------- the app ----------

export async function toolkitsPress($, a) {
  switch (a.type) {
    case 'addMove': {
      const move = await moveById($, a.kit, a.move)
      const at = { before: a.before ? String(a.before) : null, ahead: a.ahead === undefined ? undefined : !!a.ahead }
      return move ? addMoveStep($, move, a.piece ? String(a.piece) : null, at) : notice($, GONE_MOVE, 'critical')
    }
    case 'lineUp': {
      const kit = await kitById($, a.kit)
      return kit && notice($, await lineUpKit($, kit, a.piece ? String(a.piece) : null), 'success')
    }
    case 'runMove': {
      const move = await moveById($, a.kit, a.move)
      return move ? notice($, await runMove($, move), 'info') : notice($, GONE_MOVE, 'critical')
    }
    case 'kitDefault': return (await moveById($, a.kit, a.move)) ? changeKit($, a.kit, k => toggleCheck(k, a.move)) : notice($, GONE_MOVE, 'critical')
    case 'kitDrop': return (await moveById($, a.kit, a.move)) ? changeKit($, a.kit, k => dropMove(k, a.move)) : notice($, GONE_MOVE, 'critical')
    case 'kitAdd': {
      const text = String(a.text || '').trim()
      if (!text) return undefined
      const changed = await changeKit($, a.kit, k => addMove(k, { text }))
      if (!changed) throw new Error('That toolkit is gone. Refresh the page')
      return notice($, 'Check added', 'success')
    }
    case 'tag': {
      const said = await tagSkill($, String(a.skill || ''), a.kit || null)
      return notice($, said, said.includes(TAGGED) ? 'success' : 'critical')
    }
    case 'newKit': {
      const label = String(a.label || '').trim()
      if (!label) return undefined
      const made = await inTurn(() => newKit($, label))
      await refreshKits($)
      return notice($, `${made.label} created in Personal`, 'success')
    }
    case 'shareKit': {
      const kit = await kitById($, a.kit)
      if (!kit || READ_ONLY.has(kit.source) || a.to !== 'repo') return undefined
      await inTurn(() => copyKit($, kit, a.to))
      await refreshKits($)
      return notice($, `Copied ${kit.label} to This repo`, 'success')
    }
    case 'bootstrap': return notice($, await bootstrapSkill($, String(a.ask || ''), a.kit), 'info')
    default: return undefined
  }
}

async function copyKit($, kit, to) {
  await shareKit($, await freshKit($, kit), to)
}

// A question the Toolkits page asks and waits on; the answer goes back to that page alone
export async function toolkitsAsk($, q) {
  switch (q.type) {
    case 'kitFile': {
      const kit = await kitById($, q.kit)
      if (!kit?.file) throw new Error('That toolkit is gone. Refresh the page')
      return { file: kit.file, text: await $.fs.read(kit.file) }
    }
    default: return undefined
  }
}

// The hover card catalog ships with the plugin, so it is read once per load. A file that can't be
// read shows no cards rather than stopping the page, and is read again next time
let explainEntries = null
async function readExplain($) {
  if (explainEntries) return explainEntries
  try {
    explainEntries = parseExplain(JSON.parse(await $.fs.read(`${$.plugin.root}/${EXPLAIN_FILE}`)))
  } catch {
    return {}
  }
  return explainEntries
}

export async function toolkitsSlice($) {
  const kits = await kitsNow($)
  return {
    kits: kits.map(k => ({
      id: k.id,
      label: k.label,
      about: k.about,
      source: k.source,
      sourceLabel: SOURCE_LABEL[k.source],
      file: k.file,
      checks: k.checks,
      groups: k.groups || [],
      moves: k.moves.map(m => ({ id: m.id, label: m.label, text: m.text, command: m.command, blanks: m.blanks, group: m.group || '', icon: m.icon || '', kind: m.kind || 'check', at: m.at || '', wants: m.wants || [], pause: !!m.pause })),
    })),
    skills: await readSkills($),
    kinds: KINDS.map(k => ({ id: k.id, label: k.label })),
    lanes: (await rulesOf($)).lanes.map(l => ({ id: l.id, label: l.label })),
    explain: explainIndex(await readExplain($), kits),
  }
}
