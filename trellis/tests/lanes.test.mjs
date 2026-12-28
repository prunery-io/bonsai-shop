// The lane rules on their own, under `node --test`: the real lanes.json, read the way the mod reads
// it, so an edit to that file that breaks a lane fails here first.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { changedPaths, dueList, globToRegex, lanesOf, lanesTouched, ownPlaces, ownSuggests, parseLanes, relPath, suggestsFor } from '../hooks/lanes.mjs'

const rules = parseLanes(JSON.parse(readFileSync(new URL('../lanes/lanes.json', import.meta.url), 'utf8')))

test('The lanes.json file loads every lane with a label and at least one path', () => {
  assert.deepEqual(rules.lanes.map(l => l.id), ['define', 'ux', 'frontend', 'backend', 'data', 'infra', 'tests', 'docs'])
  for (const lane of rules.lanes) {
    assert.ok(lane.label && lane.about, lane.id)
  }
})

test("A repo's own suggests names what it can't use, and the rest counts", () => {
  const { suggests, problems } = ownSuggests(rules.ids, { Data: ['security', 'nope'], docs: 'tone', wat: ['tone'], ux: [] }, new Set(['security', 'tone']))
  assert.deepEqual(suggests, { data: ['security', 'nope'], ux: [] })
  assert.equal(problems.length, 3)
  assert.match(problems.join('; '), /"nope".*"docs" should be a list.*"wat"/)
  assert.deepEqual(suggestsFor(rules, { suggests: { Data: ['gates'] } }).data, ['gates'])
  assert.equal(ownSuggests(rules.ids, ['security']).problems.length, 1)
})

const lane = rel => lanesOf(rules, rel, '').lanes.join('+') || 'none'

test('Every rule in lanes.json belongs to one lane, and every list in it is one the code reads', () => {
  assert.deepEqual(rules.clashes, [])
  assert.deepEqual(rules.shared.clashes, [])
  const raw = JSON.parse(readFileSync(new URL('../lanes/lanes.json', import.meta.url), 'utf8'))
  const known = ['label', 'about', 'suggests', 'names', 'places', 'types', 'papers', 'folders', 'loose']
  for (const [id, l] of Object.entries({ ...raw.lanes, shared: raw.shared })) {
    for (const key of Object.keys(l)) assert.ok(known.includes(key), `${id}.${key}`)
    for (const type of [...(l.types || []), ...(l.loose || [])]) assert.match(type, /^\.[^*/]+$/, `${id} ${type}`)
  }
})

test('A file has one lane or none, whatever it is', () => {
  const expected = {
    // A type that means one thing anywhere
    'web/src/Cart.tsx': 'frontend', 'src/Api/UsersController.cs': 'backend', 'db/report.sql': 'data', 'deploy/main.tf': 'infra', 'styles/theme.scss': 'ux', 'README.md': 'docs',
    // A bundle is packaging wherever it was put
    'specs/build.zip': 'infra', 'dist/release.zip': 'infra', 'docs/site.tar.gz': 'infra', 'out/App.msi': 'infra', 'certs/site.pfx': 'infra', '.env': 'infra', 'api/.env.production': 'infra',
    // Tests are tests, whatever they're written in
    'web/src/Cart.test.tsx': 'tests', 'tests/fixtures/seed.sql': 'tests', 'src/Deals.Tests/DealTests.cs': 'tests', 'api/user_test.go': 'tests', 'src/Contest.java': 'backend',
    // A place settles what's inside it
    'db/migrations/0042_add_deals.py': 'data', '.github/workflows/build.yml': 'infra', 'web/locales/en.json': 'ux', 'k8s/api/values.yaml': 'infra',
    // The longest type and the deepest folder win
    'src/cart.component.html': 'frontend', 'views/show.blade.php': 'frontend', 'client/server/start.ts': 'backend', 'server/client/start.ts': 'frontend',
    // A type any lane could hold goes with its folder
    'specs/login.md': 'define', 'docs/adr/0001-queue.md': 'define', 'docs/img/flow.png': 'docs', 'app/logo.png': 'ux', 'docs/index.html': 'docs', 'scripts/deploy.sh': 'infra',
    // A folder of papers never speaks for code
    'app/pages/decisions/Page.kt': 'frontend', 'src/tickets/list.ts': 'none', 'specs/login.ts': 'none', 'docs/snippets/a.js': 'none', 'specs/api/errors.yaml': 'define', 'src/infrastructure/db/Cache.cpp': 'none',
    // Nobody's, or anybody's guess: none
    'package-lock.json': 'none', 'web/yarn.lock': 'none', 'node_modules/x/tests/a.js': 'none', 'src/util.ts': 'none', 'index.js': 'none', 'requirements.txt': 'none', 'package.json': 'none', 'Notes.cls': 'none', 'Makefile': 'infra',
    'src/auth/tokens/issue.ts': 'none', 'src/services/deals.ts': 'none', 'ui/assets/app.js': 'none', '': 'none', '/': 'none', 'constructor': 'none', '__proto__/x': 'none',
  }
  for (const [rel, want] of Object.entries(expected)) assert.equal(lane(rel), want, rel)
  assert.equal(lane('SRC\\Web\\CART.TSX'), 'frontend')
  assert.equal(lanesOf(rules, 'package-lock.json', '').by, 'shared')
  assert.equal(lanesOf(rules, 'src/util.ts', '').by, null)
})

test("A repo's own word replaces the generic one and never adds to it", () => {
  const { rules: own, problems } = ownPlaces(rules.ids, { backend: ['*.js', 'server/', './apps/api'], Frontend: ['server/admin/**/*.js', 'app/[id]/(shop)/'], none: ['legacy', 'data.tsx'], data: ['yarn.lock'] })
  assert.deepEqual(problems, [])
  const at = rel => { const r = lanesOf(rules, rel, '', own); return `${r.lanes.join('+') || 'none'} ${r.by}` }
  // A bare type says what that type is here, over a generic type or folder
  assert.equal(at('index.js'), 'backend repo')
  assert.equal(at('web/components/menu.js'), 'backend repo')
  // It isn't a claim on tests, installed packages or files with a name of their own
  assert.equal(at('web/cart.test.js'), 'tests generic')
  assert.equal(at('tests/setup.js'), 'tests generic')
  assert.equal(at('node_modules/x/index.js'), 'none shared')
  assert.equal(at('vite.config.js'), 'frontend generic')
  // A path is the last word on everything in it, at any depth when it's a name alone
  assert.equal(at('server/stripe/logo.svg'), 'backend repo')
  assert.equal(at('packages/server/a.test.js'), 'backend repo')
  assert.equal(at('apps/api/Page.tsx'), 'backend repo')
  assert.equal(at('other/apps/api/Page.tsx'), 'frontend generic')
  assert.equal(at('app/[id]/(shop)/load.py'), 'frontend repo')
  assert.equal(at('old/legacy/Cart.tsx'), 'none repo')
  assert.equal(at('yarn.lock'), 'data repo')
  // The more specific path wins, whichever lane was written first
  assert.equal(at('server/admin/menu/item.js'), 'frontend repo')
  // Anything it doesn't mention is still the generics' to place
  assert.equal(at('web/Cart.tsx'), 'frontend generic')
})

test("The repo's file beats the registry's entry for it, and the entry beats the generics", () => {
  const r = parseLanes({ lanes: { frontend: { types: ['.tsx'] }, backend: { types: ['.cs'] } }, projects: { Portal: { backend: ['apps/api/**'], nope: ['x/**'] } } })
  const own = ownPlaces(r.ids, { frontend: ['apps/api/ui/**'] }).rules
  assert.deepEqual(lanesOf(r, 'apps/api/Page.tsx', 'portal'), { lanes: ['backend'], by: 'project' })
  assert.deepEqual(lanesOf(r, 'apps/api/ui/Page.cs', 'portal', own), { lanes: ['frontend'], by: 'repo' })
  assert.deepEqual(lanesOf(r, 'apps/web/Page.tsx', 'portal'), { lanes: ['frontend'], by: 'generic' })
  // Even a bare type from the repo beats a path from the registry
  assert.deepEqual(lanesOf(r, 'apps/api/x.js', 'portal', ownPlaces(r.ids, { frontend: ['*.js'] }).rules), { lanes: ['frontend'], by: 'repo' })
  assert.deepEqual(lanesOf(r, 'x/Page.tsx', 'portal'), { lanes: ['frontend'], by: 'generic' })
})

test("A repo's list with mistakes in it says so and keeps the parts that work", () => {
  const { rules: own, problems } = ownPlaces(rules.ids, { bakend: ['*.js'], backend: '*.js', data: ['', 7, 'x'.repeat(300), '*.{js,ts}', '!etl/x', 'etl/**'] })
  assert.equal(own.paths.length, 1)
  assert.equal(problems.length, 7)
  assert.match(problems[0], /no lane called "bakend"/)
  assert.deepEqual(ownPlaces(rules.ids, undefined), { rules: { paths: [], types: new Map() }, problems: [] })
  assert.equal(ownPlaces(rules.ids, ['x']).problems.length, 1)
  const many = ownPlaces(rules.ids, { backend: Array.from({ length: 400 }, (_, i) => `p${i}/**`) })
  assert.equal(many.rules.paths.length, 300)
  assert.equal(many.problems.length, 1)
})

test('A glob written to be slow, and a repo with a lot of changes, are still quick', () => {
  const own = ownPlaces(rules.ids, { backend: [`${'*a'.repeat(90)}b`, `${'**/a*/'.repeat(25)}z`, ...Array.from({ length: 290 }, (_, i) => `**/src/**/p${i}*/**/*.x${i}`)] }).rules
  const start = performance.now()
  lanesOf(rules, `${'a'.repeat(4000)}`, '', own)
  lanesOf(rules, `${'a/'.repeat(500)}y`, '', own)
  for (let i = 0; i < 5000; i++) lanesOf(rules, `src/area${i}/deep/er/still/file${i}.config.ts`, '', own)
  assert.ok(performance.now() - start < 3000, `${Math.round(performance.now() - start)}ms`)
})

test('A broken lanes file leaves no lanes rather than throwing', () => {
  assert.deepEqual(parseLanes(null).lanes, [])
  const r = parseLanes({ lanes: { 'Bad Id': { types: ['.x'] }, none: { types: ['.y'] }, ok: { types: 'not a list' } }, shared: 7, projects: { a: 3 } })
  assert.deepEqual(r.lanes.map(l => l.id), ['ok'])
  assert.deepEqual(lanesOf(r, 'a.x', 'a').lanes, [])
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


test('A frontend change calls for security first, and no lane crowds out what another needs most', () => {
  const suggests = suggestsFor(rules, {})
  const label = id => rules.lanes.find(l => l.id === id).label
  assert.deepEqual(dueList([], ['frontend'], suggests, label)[0], { id: 'security', why: 'Due · Frontend changed' })
  assert.deepEqual(dueList(['housekeeping', 'security'], ['ux', 'frontend'], suggests, label).map(d => `${d.id}: ${d.why}`).slice(0, 2), ['accessibility: Due · UX changed', 'security: Due · Frontend changed'])
  assert.deepEqual(dueList(['housekeeping'], [], suggests, label), [{ id: 'housekeeping', why: 'Due' }])
})

test('The lane with the most changed files suggests first, however the files are listed', () => {
  const files = ['README.md', 'docs/a.md', 'src/A.tsx', 'src/B.tsx', 'src/C.tsx', 'yarn.lock', 'db/x.sql', 'db/y.sql']
  assert.deepEqual(lanesTouched(files, rel => lanesOf(rules, rel, '').lanes), ['frontend', 'docs', 'data'])
  assert.deepEqual(lanesTouched([], () => []), [])
})
