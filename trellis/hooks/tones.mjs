// Tones: the voice /shears:tone writes in. Built-in tones ship with shears; a person's own sit where
// shears reads them, each holding only what it changes from the tone it starts from:
//   Built in  <shears>/skills/tone/tones/<id>.json
//   personal  ~/.claude/tones/<id>.json      with a built-in's id, it edits that built-in

import { addStep, isAdded } from './checks.mjs'
import { homeOf } from './kit-files.mjs'
import { notice, readTones, updateTones } from './state.mjs'
import { CATCHES, ID, JSON_FILE, blockDelete, cleanTone, planSave, resolveTones } from './tone-files.mjs'

// A pasted text rides in a press, under the server's cap
const TEXT_MAX = 48 * 1024
const TONE_COMMAND = 'shears:tone'
const TONES_IN = 'skills/tone/tones'

// Where shears is: beside this plugin in a checkout of the shop, else its newest install
async function shearsTones($, home) {
  const beside = `${$.plugin.root}/../shears/${TONES_IN}`
  if (await $.fs.exists(beside)) return beside
  const cache = `${home}/.claude/plugins/cache`
  try {
    for (const market of await $.fs.list(cache)) {
      if (market.kind !== 'dir') continue
      const plugin = `${cache}/${market.name}/shears`
      if (!(await $.fs.exists(plugin))) continue
      const versions = (await $.fs.list(plugin)).filter(v => v.kind === 'dir').map(v => v.name)
      versions.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      for (const v of versions) if (await $.fs.exists(`${plugin}/${v}/${TONES_IN}`)) return `${plugin}/${v}/${TONES_IN}`
    }
  } catch {
    // No plugin cache: no built-in tones
  }
  return null
}

async function dirs($) {
  const home = await homeOf($)
  return { builtIn: await shearsTones($, home), mine: `${home}/.claude/tones` }
}

// The arguments /shears:tone reads: the tone's id, `stitch` when it's on, then the ask
const toneArgs = (id, stitch, rest) => `${id}${stitch ? ' stitch' : ''}\n${rest}`

// A folder's tones; a file that doesn't parse is skipped and logged
async function readDir($, dir) {
  const out = new Map()
  if (!dir || !(await $.fs.exists(dir))) return out
  for (const f of await $.fs.list(dir)) {
    if (f.kind !== 'file' || !JSON_FILE.test(f.name)) continue
    const id = f.name.replace(JSON_FILE, '')
    if (!ID.test(id)) continue
    try {
      out.set(id, cleanTone(JSON.parse(await $.fs.read(`${dir}/${f.name}`))))
    } catch (err) {
      await $.ui.log(`Trellis: skipped tone ${f.name}: ${err.message}`, { to: 'debug' })
    }
  }
  return out
}

async function loadAll($) {
  const at = await dirs($)
  const builtIn = await readDir($, at.builtIn)
  const mine = await readDir($, at.mine)
  return { at, builtIn, mine, tones: resolveTones(builtIn, mine) }
}

export async function refreshTones($) {
  const { tones } = await loadAll($)
  await updateTones($, () => tones)
  return tones
}

// ---------- saving ----------

// A new tone (no id), or changes to a personal or built-in one. Returns the id it saved under
export async function saveTone($, input) {
  const { at, builtIn, mine } = await loadAll($)
  const { id, own } = planSave(builtIn, mine, input)
  await $.fs.write(`${at.mine}/${id}.json`, `${JSON.stringify(own, null, 2)}\n`)
  await refreshTones($)
  return id
}

// ---------- the app ----------

export async function tonesPress($, a) {
  switch (a.type) {
    case 'toneApply': return applyTone($, a)
    case 'toneCheck': return toneCheck($, a)
    case 'toneAsk': return askTone($, a)
    case 'toneDelete': return deleteTone($, String(a.id || ''))
    default: return undefined
  }
}

async function applyTone($, a) {
  const text = String(a.text || '').trim()
  if (!text) return undefined
  // A throw puts the text back in its box
  if (text.length > TEXT_MAX) throw new Error('That text is too long. Keep it under 48 KB')
  const tone = (await readTones($)).find(t => t.id === a.tone)
  if (!tone) throw new Error('That tone is gone. Refresh the page')
  const loaded = (await $.command.list()).some(c => c.name === TONE_COMMAND)
  if (!loaded) throw new Error('Install shears to use tones')
  await $.command.run({ command: TONE_COMMAND, args: toneArgs(tone.id, a.stitch, `Rewrite:\n${text}`) })
  return notice($, `Sent to Claude in the ${tone.label} tone`, 'info')
}

// What a tone pass works on when nothing more is named: the prose this work touched, where it sits
const PASS_ASK = 'The human-facing text this work added or changed: UI copy, docs, messages and comments. Rewrite it in place.'

// The picked tone as a check on the line, on what the Text box names (a file, the commit message,
// something to write, or pasted text), else on the prose the work touched
async function toneCheck($, a) {
  const what = String(a.text || '').trim()
  if (what.length > TEXT_MAX) return notice($, 'That text is too long. Keep it under 48 KB', 'critical')
  const tone = (await readTones($)).find(t => t.id === a.tone)
  if (!tone) return notice($, 'That tone is gone. Refresh the page', 'critical')
  const loaded = (await $.command.list()).some(c => c.name === TONE_COMMAND)
  if (!loaded) return notice($, 'Install shears to use tones', 'critical')
  const said = await addStep($, { text: `/${TONE_COMMAND} ${toneArgs(tone.id, a.stitch, what || PASS_ASK)}`, label: `${tone.label} pass` })
  return notice($, said, isAdded(said) ? 'success' : 'critical')
}

const ASK_MAX = 2000

// A change to a tone in the person's words, handed to Claude: it writes the tone's own file with
// only what changes, the way the Tones page saves one, so the rest keeps inheriting
async function askTone($, a) {
  const ask = String(a.text || '').trim().slice(0, ASK_MAX)
  if (!ask) return undefined
  const tone = (await readTones($)).find(t => t.id === a.id)
  if (!tone) throw new Error('That tone is gone. Refresh the page')
  const now = name => JSON.stringify(tone[name] || [])
  const file = `${(await dirs($)).mine}/${tone.id}.json`
  await $.prompt.submit({
    asUser: true,
    text: [
      `Change the tone "${tone.label}" (id ${tone.id}) this way: ${ask}`,
      `Its file is ${file}. Read it if it's there, else start an empty one${tone.source === 'personal' ? '' : ' (a built-in edited keeps its id)'}.`,
      `Set only what changes. "allow" takes any of ${CATCHES.map(c => c.id).join(', ')}; "words" lists words or phrases to keep as written; "rules" are hard lines the tone never crosses. Leave every other field out so it keeps what it starts from.`,
      `A list in its file replaces the whole list it starts from, so to add to one, write it out in full. In force now: "rules" ${now('rules')}, "allow" ${now('allow')}, "words" ${now('words')}.`,
      'Then say in one line what changed.',
    ].join('\n'),
  })
  return notice($, `Sent to Claude: change ${tone.label}`, 'info')
}

// A personal tone goes; an edited built-in goes back to how it ships
async function deleteTone($, id) {
  const { at, builtIn, mine, tones } = await loadAll($)
  const blocked = blockDelete(builtIn, mine, id)
  if (blocked) return notice($, blocked, 'critical')
  await $.fs.remove(`${at.mine}/${id}.json`)
  await refreshTones($)
  const label = tones.find(t => t.id === id)?.label || id
  return notice($, builtIn.has(id) ? `${label} is back to the built-in` : `Deleted ${label}`, 'success')
}

export async function tonesAsk($, q) {
  if (q.type !== 'toneSave') return undefined
  const id = await saveTone($, q)
  const tone = (await readTones($)).find(t => t.id === id)
  await notice($, `Saved ${tone?.label || id}`, 'success')
  return { id }
}

export async function tonesSlice($) {
  return { tones: await readTones($), catches: CATCHES }
}
