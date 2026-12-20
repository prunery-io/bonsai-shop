// The hover card catalog and its lookup, under `node --test tests/`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

import { EXPLAIN_FIELDS, explainFor, explainIndex, parseExplain } from '../hooks/explain.mjs'
import { explainOf, explained } from '../ui/assets/dom.js'
import { checksView } from '../ui/assets/page-checks.js'

const root = new URL('../', import.meta.url)
const catalog = JSON.parse(readFileSync(new URL('library/explain.json', root), 'utf8'))
const kits = readdirSync(new URL('toolkits/', root))
  .filter(f => f.endsWith('.json'))
  .map(f => JSON.parse(readFileSync(new URL(`toolkits/${f}`, root), 'utf8')))
  .map(k => ({ id: k.id, moves: k.moves.map(m => ({ id: m.id, text: m.run, command: m.run.startsWith('/') ? m.run.split(/\s/)[0] : null })) }))

test('Every catalog entry carries what it is, what it does and what it is used for', () => {
  const entries = parseExplain(catalog)
  assert.equal(Object.keys(entries).length, Object.keys(catalog.entries).length)
  for (const entry of Object.values(entries)) for (const f of EXPLAIN_FIELDS) assert.ok(entry[f])
})

test('The catalog keeps the repo rules: no dashes, and sentences a person reads in one pass', () => {
  for (const [key, entry] of Object.entries(catalog.entries)) {
    if (typeof entry === 'string') {
      assert.ok(typeof catalog.entries[entry] === 'object', `${key} shares a card that exists`)
      continue
    }
    for (const text of Object.values(entry)) {
      assert.doesNotMatch(text, /[\u2013\u2014]/, key)
      for (const sentence of text.split(/(?<=\.)\s/)) assert.ok(sentence.split(/\s+/).length <= 30, `${key}: ${sentence}`)
    }
  }
})

test('Every shipped move has a card, and every prompt key names a real move', () => {
  const index = explainIndex(parseExplain(catalog), kits)
  for (const kit of kits) for (const m of kit.moves) assert.ok(explainFor(index, m.text), `${kit.id}:${m.id}`)
  const real = new Set(kits.flatMap(k => k.moves.map(m => `${k.id}:${m.id}`)))
  for (const key of Object.keys(catalog.entries)) if (!key.startsWith('/')) assert.ok(real.has(key), key)
})

test('A command matches by its full text, then by the command alone; a prompt by its exact text', () => {
  const index = explainIndex(parseExplain(catalog), kits)
  assert.equal(explainFor(index, '/shears:tone some doc'), index.byCommand['/shears:tone'])
  assert.ok(explainFor(index, '/trellis suggested'))
  assert.equal(explainFor(index, 'Some prompt nobody wrote'), null)
  assert.equal(explainOf(index, '/shears:tone some doc'), explainFor(index, '/shears:tone some doc'))
})

test('The parseExplain function drops entries missing a field and survives a broken file', () => {
  assert.deepEqual(parseExplain({ entries: { '/a': { what: 'x', does: 'y' } } }), {})
  assert.deepEqual(parseExplain(null), {})
})

test('A queued check with a card is marked for the hover, and one without stays plain', () => {
  const index = explainIndex(parseExplain(catalog), kits)
  assert.match(explained(index, '/shears:helen-keller', 'Accessibility pass'), /data-explain="\/shears:helen-keller"/)
  assert.equal(explained(index, 'Nothing here', 'x'), '')
  const html = checksView({
    summary: { stage: 'Work', note: '', tone: 'info', action: null, pageAction: null },
    line: { phase: 'work', waiting: null, ending: false, max: 16, piecesMax: 4, current: null, key: 'k', forking: false, pieces: [],
      steps: [{ id: 's1', label: 'Accessibility pass', sub: '/shears:helen-keller', text: '/shears:helen-keller', command: '/shears:helen-keller', state: 'next', hold: false, piece: null, feature: null, blanks: [], canMoveUp: false, canMoveDown: false }] },
    kits: [], explain: index,
  }, { ui: { workLanes: [] }, drafts: {}, mac: true })
  assert.match(html, /class="step-body" data-explain="\/shears:helen-keller" data-explain-label="Accessibility pass"/)
})

test('Text that names a built-in property finds no card', () => {
  const index = explainIndex(parseExplain(catalog), kits)
  for (const text of ['constructor', '__proto__', 'toString', '/constructor']) {
    assert.equal(explainFor(index, text), null, text)
    assert.equal(explainOf(index, text), null, text)
  }
})
