import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { CATCHES, CONTROLS, blockDelete, cleanTone, planSave, resolveTones, slug } from '../hooks/tone-files.mjs'

const DIR = fileURLToPath(new URL('../../shears/skills/tone/tones/', import.meta.url))
const shipped = () => new Map(readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => [f.slice(0, -5), JSON.parse(readFileSync(DIR + f, 'utf8'))]))

const builtIn = () => new Map([
  ['deslop', cleanTone({ label: 'Deslop', about: 'Keeps the voice', voice: {}, rules: [] })],
  ['peer', cleanTone({ label: 'Peer', about: 'A coworker', voice: { reader: 'Knows the trade', posture: 'Answer' }, rules: ['Be plain'], stitch: false })],
])

test('Every shipped tone is clean, labeled, and uses only the six controls', () => {
  const tones = shipped()
  assert.ok(tones.has('deslop'))
  for (const [id, raw] of tones) {
    assert.match(id, /^[a-z0-9-]+$/)
    // Nothing shipped is long enough to be cut
    const clean = cleanTone(raw)
    assert.equal(clean.label, raw.label, id)
    assert.equal(clean.about, raw.about, id)
    assert.deepEqual(clean.voice, raw.voice, id)
    assert.deepEqual(clean.rules ?? [], raw.rules, id)
    assert.ok(raw.label && raw.about, id)
    for (const k of Object.keys(raw.voice)) assert.ok(CONTROLS.includes(k), `${id}: ${k}`)
  }
})

test('A personal tone inherits what it leaves blank from the tone it starts from', () => {
  const mine = new Map([['notes', cleanTone({ label: 'Notes', from: 'peer', voice: { posture: 'Report' } })]])
  const notes = resolveTones(builtIn(), mine).find(t => t.id === 'notes')
  assert.equal(notes.source, 'personal')
  assert.deepEqual(notes.voice, { reader: 'Knows the trade', posture: 'Report' })
  assert.deepEqual(notes.rules, ['Be plain'])
  assert.equal(notes.about, 'A coworker')
  assert.equal(notes.parent.label, 'Peer')
})

test('A personal file with a built-in id edits that built-in and still takes its updates', () => {
  const mine = new Map([['peer', cleanTone({ rules: ['No jargon'] })]])
  const ships = builtIn()
  ships.get('peer').voice.vantage = 'Update'
  const peer = resolveTones(ships, mine).find(t => t.id === 'peer')
  assert.equal(peer.source, 'edited')
  assert.equal(peer.label, 'Peer')
  assert.deepEqual(peer.rules, ['No jargon'])
  assert.equal(peer.voice.vantage, 'Update')
})

test('A loop between hand-edited files stops instead of spinning', () => {
  const mine = new Map([
    ['a', cleanTone({ label: 'A', from: 'b' })],
    ['b', cleanTone({ label: 'B', from: 'a' })],
  ])
  const ids = resolveTones(builtIn(), mine).map(t => t.id)
  assert.ok(ids.includes('a') && ids.includes('b'))
})

test('Saving keeps only what differs, and refuses names, sources and loops that do not work', () => {
  const ships = builtIn()
  const mine = new Map()
  const plan = planSave(ships, mine, { id: null, label: 'Release notes', from: 'peer', voice: { reader: '', posture: 'Report' }, rules: [], stitch: false })
  assert.deepEqual(plan, { id: 'release-notes', own: { label: 'Release notes', from: 'peer', voice: { posture: 'Report' } } })
  mine.set(plan.id, plan.own)

  assert.throws(() => planSave(ships, mine, { id: null, label: 'Peer', from: 'deslop' }), /already a tone called Peer/)
  assert.throws(() => planSave(ships, mine, { id: null, label: '  ', from: 'peer' }), /Give the tone a name/)
  assert.throws(() => planSave(ships, mine, { id: null, label: 'X', from: 'nope' }), /Pick a tone to start from/)
  assert.throws(() => planSave(ships, mine, { id: 'gone', label: 'X', from: 'peer' }), /gone/)

  mine.set('child', cleanTone({ label: 'Child', from: 'release-notes' }))
  assert.throws(() => planSave(ships, mine, { id: 'release-notes', label: 'Release notes', from: 'child' }), /starts from it/)

  // A built-in edit ignores `from` and needs no name
  const edit = planSave(ships, mine, { id: 'peer', from: 'deslop', label: '', voice: {}, rules: ['No jargon'], stitch: true })
  assert.deepEqual(edit, { id: 'peer', own: { rules: ['No jargon'], stitch: true } })
})

test('A tone others start from stays; an edited built-in can always go back', () => {
  const mine = new Map([
    ['base', cleanTone({ label: 'Base', from: 'peer' })],
    ['kid', cleanTone({ label: 'Kid', from: 'base' })],
    ['peer', cleanTone({ rules: ['x'] })],
  ])
  assert.match(blockDelete(builtIn(), mine, 'base'), /Kid starts from this tone/)
  assert.equal(blockDelete(builtIn(), mine, 'kid'), null)
  assert.equal(blockDelete(builtIn(), mine, 'peer'), null)
  assert.match(blockDelete(builtIn(), mine, 'deslop'), /gone/)
})

test('Slugs are file-safe on every system', () => {
  assert.equal(slug('  Release Notes: v2!  '), 'release-notes-v2')
  assert.equal(slug('CON'), 'con-tone')
  assert.equal(slug('***'), '')
})

test('What a tone leaves alone is known categories and short words, inherited, and saved only where it differs', () => {
  assert.deepEqual(cleanTone({ allow: ['sales', 'nope', 'sales'], words: [' pipeline ', '', 'upsell'] }), { voice: {}, allow: ['sales'], words: ['pipeline', 'upsell'] })
  assert.ok(CATCHES.every(c => c.id && c.label && c.before && c.after))
  const mine = new Map([['sales', cleanTone({ label: 'Sales', from: 'peer', allow: ['sales'], words: ['pipeline'] })], ['sales-notes', cleanTone({ label: 'Sales notes', from: 'sales' })]])
  const all = resolveTones(builtIn(), mine)
  assert.deepEqual(all.find(x => x.id === 'sales-notes').allow, ['sales'])
  assert.deepEqual(all.find(x => x.id === 'sales-notes').words, ['pipeline'])
  assert.deepEqual(all.find(x => x.id === 'peer').allow, [])
  // Same as what it starts from: nothing written; different: written
  assert.equal(planSave(builtIn(), mine, { label: 'More', from: 'sales', allow: ['sales'], words: ['pipeline'] }).own.allow, undefined)
  assert.deepEqual(planSave(builtIn(), mine, { label: 'More', from: 'sales', allow: ['sales', 'hype'] }).own.allow, ['sales', 'hype'])
})
