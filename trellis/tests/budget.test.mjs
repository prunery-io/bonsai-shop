// What Trellis keeps in a conversation is read on every turn, so it only grows on purpose. The docs give the token
// counts these stand for, in docs/trellis/tokens.md. Going past one means measuring again and saying so there.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const between = (text, from, to) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)))
const words = text => text.trim().split(/\s+/).length

test('The words Trellis keeps in a conversation stay short', () => {
  assert.ok(between(read('hooks/app.mjs'), 'const DONE_TOOL', 'isDeferred').length < 1150, 'the done tool')
  assert.ok(between(read('hooks/pieces.mjs'), 'const SPLIT_TOOL', 'isDeferred').length < 1250, 'the split tool')
  assert.ok(words(read('prompts/lane.md')) <= 235, 'prompts/lane.md')
  assert.ok(words(read('prompts/pergola.md')) <= 210, 'prompts/pergola.md')
})

test('Haiku is the only model Trellis calls', () => {
  for (const name of readdirSync(new URL('../hooks', import.meta.url)).filter(n => n.endsWith('.mjs'))) {
    const calls = read(`hooks/${name}`).split('model.complete(').slice(1)
    for (const call of calls) assert.match(call.slice(0, 80), /model: 'haiku'/, name)
  }
})
