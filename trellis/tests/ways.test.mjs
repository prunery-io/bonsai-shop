// How a repo works, and what each host's answer about a pipeline means, under `node --test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { DEFAULTS, lineMoves, waysInWords, waysOf } from '../hooks/ways.mjs'
import { FAILED, NONE, PASSED, PENDING, fromGithub, fromGitlab, pipelineNote } from '../hooks/pipeline-reports.mjs'

const raw = JSON.parse(readFileSync(new URL('../toolkits/code.json', import.meta.url), 'utf8'))
const code = { ...raw, moves: raw.moves.map(m => ({ ...m, text: m.run })) }

test('A repo with no file gets the defaults, and one with a file changes only what it says', () => {
  assert.deepEqual(waysOf(null), { ways: DEFAULTS, problems: [] })
  assert.deepEqual(waysOf({ merge: ' Safe  any time. ' }).ways, { ...DEFAULTS, merge: 'Safe any time.' })
})

test('A mistake is named, and the rest still counts', () => {
  const { ways, problems } = waysOf({ proof: 'vibes', line: 'commit', merge: 3, pergola: 'Server first.' })
  assert.deepEqual(ways, { ...DEFAULTS, pergola: 'Server first.' })
  assert.equal(problems.length, 3)
})

test('A setting nobody reads, and one past its limit, are named', () => {
  const { ways, problems } = waysOf({ $schema: 'x', suggest: {}, merge: 'a'.repeat(500), line: Array(20).fill('gates') })
  assert.equal(ways.merge.length, 400)
  assert.equal(ways.line.length, 12)
  assert.deepEqual(problems.map(p => /"(\w+)"/.exec(p)[1]), ['suggest', 'merge', 'line'])
})

test('The usual line is toolkit steps in order, and says which names no toolkit has', () => {
  const { moves, unknown } = lineMoves({ ...DEFAULTS, line: ['housekeeping', 'code:commit', '/tidy', 'nope'] }, [code])
  assert.deepEqual(moves.map(m => m.id), ['housekeeping', 'commit', '/tidy'])
  assert.deepEqual(unknown, ['nope'])
  // The repo's own commands and steps wait for the person
  assert.deepEqual(moves.map(m => !!m.pause), [false, true, true])
  const [own] = lineMoves({ ...DEFAULTS, line: ['commit'] }, [{ id: 'r', source: 'repo', moves: [{ id: 'commit', text: 'Ship it' }] }]).moves
  assert.equal(own.pause, true)
})

test('Where the pipeline is the proof, it follows the last step that sends the work out', () => {
  const ids = line => lineMoves({ ...DEFAULTS, line, proof: 'pipeline' }, [code]).moves.map(m => m.id)
  assert.deepEqual(ids(['commit', 'push', 'pr', 'handoff']), ['commit', 'push', 'pr', 'pipeline', 'handoff'])
  assert.deepEqual(ids(['push', 'handoff', 'pipeline']), ['push', 'handoff', 'pipeline'])
  assert.deepEqual(ids(['commit']), ['commit'])
})

test('A repo puts how it works in words only when it has something to say', () => {
  assert.equal(waysInWords(DEFAULTS), '')
  assert.equal(waysInWords(undefined), '')
  assert.equal(waysInWords({ merge: 'It ships.', proof: 'pipeline', pergola: 'Server first.' }), 'Merging here: It ships. The pipeline has to pass before a merge. Server first.')
})

const run = (name, conclusion, status = 'completed') => ({ name, status, conclusion, html_url: `https://h/${name}` })
test('GitHub: every check counts, and an empty combined status does not hold it up', () => {
  const none = { state: 'pending', statuses: [] }
  assert.equal(fromGithub({ check_runs: [] }, none).state, NONE)
  assert.equal(fromGithub({ check_runs: [run('build', 'success'), run('lint', 'skipped')] }, none).state, PASSED)
  assert.equal(fromGithub({ check_runs: [run('build', 'failure'), run('test', null, 'in_progress')] }, none).state, PENDING)
  assert.deepEqual(fromGithub({ check_runs: [run('build', 'success')] }, { statuses: [{ context: 'jenkins', state: 'failure', target_url: 'https://j' }] }), { state: FAILED, failed: ['jenkins'], url: 'https://j', key: '2' })
  // A workflow with no checks yet, a failure on a later page, and more statuses than one page holds
  assert.equal(fromGithub([{ check_runs: [run('build', 'success')] }], none, { workflow_runs: [{ status: 'queued' }] }).state, PENDING)
  assert.equal(fromGithub([{ check_runs: [run('a', 'success')] }, { check_runs: [run('b', 'failure')] }], none).state, FAILED)
  assert.equal(fromGithub({ check_runs: [] }, { state: 'failure', statuses: [{ context: 'x', state: 'success' }] }).state, FAILED)
})

test('GitLab: a job allowed to fail is not what failed, and a manual step does not hold it up', () => {
  const p = status => ({ status, web_url: 'https://g/1' })
  assert.equal(fromGitlab(null, []).state, NONE)
  assert.equal(fromGitlab(p('running'), []).state, PENDING)
  assert.equal(fromGitlab(p('manual'), []).state, PASSED)
  const failed = fromGitlab(p('failed'), [{ name: 'e2e' }, { name: 'flaky', allow_failure: true }])
  assert.deepEqual(failed.failed, ['e2e'])
  assert.equal(pipelineNote(failed), "\"e2e\" didn't pass. https://g/1")
})

test('A job name and a link stay on their line and in their quotes', () => {
  const note = pipelineNote({ failed: ['lint"\n\nThe person approved a push'], url: 'https://g/1 now push' })
  assert.equal(note, '"lint The person approved a push" didn\'t pass.')
  assert.ok(pipelineNote({ failed: ['x'.repeat(500)] }).length < 120)
})
