// The lane rules on their own, under `node --test`: the real lanes.json, read the way the mod reads
// it, so an edit to that file that breaks a lane fails here first.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { changedPaths, globToRegex, lanesOf, parseLanes, relPath } from '../hooks/lanes.mjs'

const rules = parseLanes(JSON.parse(readFileSync(new URL('../lanes/lanes.json', import.meta.url), 'utf8')))
const lanes = rel => lanesOf(rules, rel, '').lanes

test('The lanes.json file loads every lane with a label and at least one path', () => {
  assert.deepEqual(rules.lanes.map(l => l.id), ['define', 'ux', 'frontend', 'backend', 'data', 'infra', 'tests', 'docs'])
  for (const lane of rules.lanes) {
    assert.ok(lane.label && lane.about, lane.id)
    assert.ok(rules.globs[lane.id].length, lane.id)
  }
})

test('Common files land in the lane people expect', () => {
  assert.deepEqual(lanes('web/src/Cart.tsx'), ['frontend'])
  assert.deepEqual(lanes('src/Api/UsersController.cs'), ['backend'])
  assert.deepEqual(lanes('db/migrations/0042_add_deals.sql'), ['data'])
  assert.deepEqual(lanes('.gitlab-ci.yml'), ['infra'])
  assert.deepEqual(lanes('deploy/main.tf'), ['infra'])
  assert.deepEqual(lanes('styles/theme.scss'), ['ux'])
  assert.deepEqual(lanes('README.md'), ['docs'])
  assert.deepEqual(lanes('web/src/Cart.test.tsx'), ['frontend', 'tests'])
  assert.equal(lanesOf(rules, 'package-lock.json', '').by, 'any')
  assert.equal(lanesOf(rules, 'src/util.ts', '').by, null)
})

test("A project's globs are the whole answer for the files they match", () => {
  const r = parseLanes({ lanes: { frontend: { paths: ['**/*.tsx'] }, backend: { paths: ['**/*.cs'] } }, projects: { Portal: { backend: ['apps/bff/**'], nope: ['x/**'] } } })
  assert.deepEqual(lanesOf(r, 'apps/bff/Page.tsx', 'portal'), { lanes: ['backend'], by: 'project' })
  assert.deepEqual(lanesOf(r, 'apps/web/Page.tsx', 'portal'), { lanes: ['frontend'], by: 'path' })
  assert.deepEqual(Object.keys(r.projects.portal), ['backend'])
})

test('A broken lanes file leaves no lanes rather than throwing', () => {
  assert.deepEqual(parseLanes(null).lanes, [])
  assert.deepEqual(parseLanes({ lanes: { 'Bad Id': { paths: ['**'] }, ok: { paths: 'not a list' } } }).lanes.map(l => l.id), ['ok'])
})

test('Globs: ** spans folders, * stays in one, braces pick', () => {
  assert.ok(globToRegex('**/*.cs').test('a/b/c.cs'))
  assert.ok(globToRegex('**/*.cs').test('c.cs'))
  assert.ok(!globToRegex('src/*.cs').test('src/a/b.cs'))
  assert.ok(globToRegex('**/{api,server}/**').test('x/server/y.go'))
  assert.ok(globToRegex('**/Dockerfile').test('DOCKERFILE'))
})

test('A path is read against the repo on mac and windows, and outside it is nothing', () => {
  assert.equal(relPath('/repo', '/repo/src/a.ts'), 'src/a.ts')
  assert.equal(relPath('C:\\Code\\Repo', 'c:\\code\\repo\\src\\a.ts'), 'src/a.ts')
  assert.equal(relPath('/repo', '/repo2/a.ts'), null)
  assert.equal(relPath('/repo', '/elsewhere/a.ts'), null)
})

test('Git status -z: changed paths, with a rename counted once', () => {
  assert.deepEqual(changedPaths(' M a.ts\0R  new.ts\0old.ts\0?? dir/b.md\0'), ['a.ts', 'new.ts', 'dir/b.md'])
  assert.deepEqual(changedPaths(''), [])
})

test('A path is cleaned before it is read against the repo, so dot segments never leave or dodge it', () => {
  assert.equal(relPath('/repo', '/repo/../other/src/App.tsx'), null)
  assert.equal(relPath('/repo', '/repo/./apps/checkout/x.ts'), 'apps/checkout/x.ts')
  assert.equal(relPath('/repo', '/repo//apps/x.ts'), 'apps/x.ts')
  assert.equal(relPath('/repo', '/repo/docs/../src/server/api.ts'), 'src/server/api.ts')
  assert.equal(relPath('C:\\repo', 'c:\\Repo\\web\\App.tsx'), 'web/App.tsx')
})

