// The line's dropStep on its own: where a dragged check lands, and the drops it refuses
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { dropStep } from '../hooks/line.mjs'

const line = () => ({
  pieces: [{ id: 'A', state: 'run' }, { id: 'B', state: 'done' }],
  steps: [
    { id: 'a1', state: 'next', piece: 'A' },
    { id: 'm1', state: 'next', piece: null },
    { id: 'm2', state: 'next', piece: null },
    { id: 'm3', state: 'run', piece: null },
  ],
})
const order = l => l.steps.map(s => `${s.id}:${s.piece || '-'}`).join(' ')

test('A waiting check moves before another in its group', () => {
  assert.equal(order(dropStep(line(), 'm2', null, 'm1')), 'a1:A m2:- m1:- m3:-')
})

test('A check dropped on a piece goes to the end of that piece', () => {
  assert.equal(order(dropStep(line(), 'm1', 'A', null)), 'a1:A m1:A m2:- m3:-')
})

test('A check out of a piece onto the main line, before a check there', () => {
  assert.equal(order(dropStep(line(), 'a1', null, 'm2')), 'm1:- a1:- m2:- m3:-')
})

test('A finished piece, a running check and a missing one all leave the line as it was', () => {
  const l = line()
  assert.equal(dropStep(l, 'm1', 'B', null), l)
  assert.equal(dropStep(l, 'm3', null, 'm1'), l)
  assert.equal(dropStep(l, 'nope', null, null), l)
  assert.equal(dropStep(l, 'm1', 'gone', null), l)
})

test('A before in another group falls back to the end of the target group', () => {
  assert.equal(order(dropStep(line(), 'm2', 'A', 'm1')), 'a1:A m2:A m1:- m3:-')
})

test('A move marked pause comes onto the line paused, and one without runs straight through', async () => {
  const { kitFromJson } = await import('../hooks/kit-files.mjs')
  const { stepFromMove } = await import('../hooks/line.mjs')
  const kit = kitFromJson({ id: 'code', label: 'Code', moves: [{ id: 'push', label: 'Push', run: 'Push this branch', pause: true }, { id: 'sync', label: 'Sync', run: 'Sync this branch' }] }, 'org', null)
  assert.equal(stepFromMove(kit.moves[0]).hold, true)
  assert.equal(stepFromMove(kit.moves[1]).hold, false)
})

test('The built-in Code toolkit pauses before every git step that leaves the machine', async () => {
  const { readFileSync } = await import('node:fs')
  const code = JSON.parse(readFileSync(new URL('../toolkits/code.json', import.meta.url), 'utf8'))
  const move = id => code.moves.find(m => m.id === id)
  for (const id of ['commit', 'push', 'pr']) assert.equal(move(id).pause, true, id)
  for (const id of ['branch', 'sync', 'pr-status']) assert.ok(move(id) && !move(id).pause, id)
  for (const id of ['branch', 'sync', 'commit', 'push', 'pr', 'pr-status']) assert.ok(!code.checks.includes(id), id)
})
