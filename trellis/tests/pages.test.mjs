// The pages' renderers on their own, under `node --test tests/`: each view is a pure function from
// the state the mod sends to markup, so it is checked without a browser.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { kitFromJson } from '../hooks/kit-files.mjs'
import { ROLES } from '../hooks/step-files.mjs'
import { iconNamed, stepIcon } from '../ui/assets/dom.js'
import { checksView, dueKey, rowAfterPress } from '../ui/assets/page-checks.js'
import { montageView } from '../ui/assets/page-montage.js'
import { toolkitsView } from '../ui/assets/page-toolkits.js'
import { stepsView } from '../ui/assets/page-steps.js'
import { tonesView } from '../ui/assets/page-tones.js'

const kit = {
  id: 'code', label: 'Code', about: 'Gates and review', source: 'org', sourceLabel: 'Built in',
  file: '/plugin/toolkits/code.json', checks: ['gates'],
  moves: [
    { id: 'gates', label: 'Run the gates', text: 'Run lint and the tests', command: null, blanks: [] },
    { id: 'fix', label: 'Fix', text: 'Fix this: {problem}', command: null, blanks: ['problem'] },
  ],
}

const step = (over = {}) => ({
  id: 's1', label: 'Run the gates', sub: 'Run lint and the tests', text: 'Run lint and the tests', command: null,
  state: 'next', hold: false, piece: null, feature: null, blanks: [], canMoveUp: false, canMoveDown: false, ...over,
})

const state = (over = {}) => ({
  busy: false,
  notice: null,
  jobs: [],
  summary: { stage: 'Check 1 of 2', note: 'Run the gates', tone: 'info', action: null, pageAction: null, actionLabel: null, pageLabel: null },
  line: {
    phase: 'checks', waiting: null, ending: false, max: 12, piecesMax: 4, current: 's1', key: 'checks::::s1:s2', forking: false, pieces: [],
    steps: [step({ state: 'run' }), step({ id: 's2', label: 'Fix', sub: 'Fix this: {problem}', text: 'Fix this: {problem}', blanks: ['problem'] })],
  },
  kits: [kit],
  skills: [{ name: 'code-review', description: 'Review the diff', source: 'builtin' }],
  at: { repo: 'portal', branch: 'fix/login' },
  montage: { list: [], picked: null },
  ...over,
})

const ctx = (ui = {}) => ({ ui: { kit: null, filter: '', confirm: null, refocus: null, kitFile: null, ...ui }, drafts: {}, mac: true })

test('The checks page names every control after the check it acts on', () => {
  const html = checksView(state(), ctx())
  assert.match(html, /aria-label="Mark done: Run the gates"/)
  assert.match(html, /aria-label="Pause before Fix"/)
  assert.match(html, /aria-label="Move Fix up"/)
  assert.match(html, /aria-label="Remove Fix"/)
  assert.match(html, /<label for="fill-s2-problem">Fill in problem<\/label>/)
  // Every press made against the line carries the line it saw
  assert.match(html, /data-act="pause" data-args='\{&quot;lineKey&quot;:&quot;checks::::s1:s2&quot;\}'/)
})

test('Add defaults lines up the first toolkit that has a starter set, or the one picked', () => {
  const own = { ...kit, id: 'a-own', label: 'A own', checks: [] }
  assert.match(checksView(state({ kits: [own, kit] }), ctx()), /Add the defaults from Code"/)
  assert.match(checksView(state({ kits: [kit, { ...kit, id: 'docs', label: 'Docs' }] }), ctx({ kit: 'docs' })), /Add the defaults from Docs"/)
  assert.doesNotMatch(checksView(state({ kits: [own] }), ctx()), /data-act="lineUp"/)
  assert.doesNotMatch(checksView(state({ kits: [own, kit] }), ctx({ kit: 'a-own' })), /data-act="lineUp"/)
})

test('The work waits behind the moves lined up before it, and says nothing with none', () => {
  const drawn = steps => checksView(state({ line: { ...state().line, phase: 'work', work: { label: 'The work', state: 'next' }, steps } }), ctx())
  assert.match(drawn([step({ before: true })]), /After 1 move</)
  assert.match(drawn([step({ before: true, state: 'run' })]), /After 1 move</)
  assert.doesNotMatch(drawn([step()]), /After 0 moves/)
})

test('Every spot between rows opens an add row there, and nothing in it is ever disabled for having run', () => {
  const html = checksView(state(), ctx())
  // The spot between rows is for the pointer: out of the tab order and hidden from readers
  assert.match(html, /<li class="ins-gap" role="none" aria-hidden="true"><button type="button" class="ins-plus" tabindex="-1" data-ui="ins"[^>]*aria-label="Add here, before Fix"/)
  // The end of the line always shows an Add, and A on a waiting row opens the spot above it
  assert.match(html, /<button type="button" class="add-step" data-ui="ins"[^>]*aria-label="Add a move or check at the end">/)
  assert.match(html, /data-step="s2"[^>]*data-ins="\{&quot;key&quot;:&quot;:s2&quot;,&quot;before&quot;:&quot;s2&quot;,&quot;piece&quot;:null\}"/)
  assert.match(html, /aria-describedby="queue-keys"/)
  const at = { key: ':s2', before: 's2', piece: null, ahead: false, all: false, kit: null, q: '', active: 0 }
  const open = checksView(state(), ctx({ ins: at }))
  assert.match(open, /class="ins-open/)
  assert.match(open, /aria-label="Cancel adding"/)
  // The field is a combobox over one listbox, pointing at the lit option
  assert.match(open, /role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="ins-list" aria-activedescendant="ins-opt-0"/)
  assert.match(open, /<div id="ins-list" class="ins-list"[^>]* role="listbox"/)
  assert.match(open, /role="option" id="ins-opt-0" aria-selected="true"/)
  assert.match(open, /data-act="addMove" data-args='\{&quot;kit&quot;:&quot;code&quot;,&quot;move&quot;:&quot;fix&quot;,&quot;before&quot;:&quot;s2&quot;,&quot;piece&quot;:null\}'/)
  assert.doesNotMatch(open, /class="ins-sug[^"]*"[^>]* disabled/)
  // The whole toolkit is right there, says what already ran, and stays pickable
  const all = open
  assert.match(all, /aria-label="Add Run the gates, check, Already above"/)
  const ran = { ...state().line, steps: [step({ state: 'done' }), state().line.steps[1]] }
  assert.match(checksView(state({ line: ran }), ctx({ ins: at })), /aria-label="Add Run the gates, check, Ran above"/)
  assert.match(all, /aria-label="Add Fix, check, Right below"/)
  // The line keeps its place: the spot is a marker in it, and the sheet comes after the list and says where
  assert.match(open, /<li class="ins-gap ins-here"[^>]*><span>Add here<\/span><\/li>/)
  assert.ok(open.indexOf('class="ins-open"') > open.lastIndexOf('</ol>'))
  assert.match(open, /<h2 id="ins-title">Add a step<\/h2><p id="ins-spot">After Run the gates, before Fix<\/p>/)
  // The filter narrows every toolkit, and writing your own is always the last option
  const typed = checksView(state(), ctx({ ins: { ...at, q: 'gates' } }))
  assert.match(typed, /aria-label="Filter moves and checks"/)
  assert.match(typed, /aria-label="Add Run the gates, check"/)
  // Writing your own is in the footer, never a row of the list, and there whatever the list holds
  for (const sheet of [open, typed]) {
    assert.match(sheet, /<\/div><div class="ins-foot"><button type="button" class="btn" data-ui="insWrite">.*Write your own<\/button><\/div><\/section>/)
    assert.doesNotMatch(sheet, /role="option"[^>]*insWrite/)
  }
  const none = checksView(state(), ctx({ ins: { ...at, q: 'zzz' } }))
  assert.match(none, /Nothing matches/)
  assert.match(none, /data-ui="insWrite"/)
  assert.doesNotMatch(none, /aria-activedescendant/)
  // The tabs sit above the list, and what the spot calls for opens first when there is any
  assert.match(open, /aria-pressed="true">Code<\/button><select class="ins-more"[^>]*aria-label="More toolkits">.*<\/select><\/div><\/div><div id="ins-list"/)
  const edited = [{ ...kit, moves: [...kit.moves, { id: 'housekeeping', label: 'Housekeeping', text: '/tidy', command: '/tidy', blanks: [] }] }]
  const worked = { ...state().line, work: { label: 'Fix it', state: 'done' } }
  const called = over => checksView(state({ kits: edited, line: worked }), ctx({ ins: { ...at, ...over } }))
  assert.match(called(), /aria-pressed="true">Passes<\/button>.*aria-pressed="false">Code</)
  assert.match(called(), /aria-label="Add Housekeeping, check, Due · after any edit"/)
  assert.match(called({ kit: 'code' }), /aria-pressed="false">Passes<\/button>.*aria-pressed="true">Code</)
  // Writing is a box of its own with Back and Add, posting the text as an insert at that spot
  const writing = checksView(state(), ctx({ ins: { ...at, write: true } }))
  assert.match(writing, /<form class="ins-writer" data-form="insWrite" data-args='\{&quot;before&quot;:&quot;s2&quot;,&quot;piece&quot;:null\}'>/)
  assert.match(writing, /<textarea class="field" id="ins-write" data-keep="ins-write"/)
  assert.match(writing, />Back to the list<\/button><button class="btn btn-sm btn-primary" type="submit">Add<\/button>/)
})

test('A due step waits in the line where it would run, until it is added, turned away or already lined up', () => {
  const pass = id => ({ id, label: `${id} pass`, text: `/shears:${id}`, command: `/shears:${id}`, blanks: [] })
  const kits = [{ ...kit, moves: [...kit.moves, pass('security'), pass('durability'), pass('acceptance'), { id: 'commit', label: 'Commit', text: 'Commit this work', kind: 'move', command: null, blanks: [], wants: ['gates'] }] }]
  const due = [{ id: 'security', why: 'Due · Backend changed' }, { id: 'durability', why: 'Due · Backend changed' }, { id: 'acceptance', why: 'Due · Frontend changed' }]
  const commit = step({ id: 'c1', label: 'Commit', text: 'Commit this work', kind: 'move' })
  const draw = (line, ui = {}) => checksView(state({ kits, due, line: { ...state().line, phase: 'work', current: null, work: { label: 'Fix it', state: 'run' }, steps: [commit], ...line } }), ctx({ ins: null, notNow: [], ...ui }))
  const names = html => [...html.matchAll(/class="due-add"[^>]*aria-label="([^"]+)"/g)].map(m => m[1])
  // Two at most, the ones the changed files call for first, each added right above the move
  assert.deepEqual(names(draw()), ['Add security pass before Commit. Due · Backend changed', 'Add durability pass before Commit. Due · Backend changed'])
  assert.match(draw(), /class="due-add" data-act="addMove" data-args='[^']*&quot;before&quot;:&quot;c1&quot;/)
  assert.ok(draw().indexOf('is-due') < draw().indexOf('data-step="c1"'))
  // One already waiting isn't offered, and a waiting Pick reviews brings them all itself
  assert.doesNotMatch(names(draw({ steps: [step({ id: 's', text: '/shears:security' }), commit] })).join(), /security/)
  assert.doesNotMatch(names(draw({ steps: [step({ id: 'p', text: '/trellis suggested' }), commit] })).join(), /security|durability|acceptance/)
  // Turned away, it stays away for this work and this reason, and new work brings it back
  const notNow = [dueKey('security', 'Due · Backend changed', 'Fix it')]
  assert.doesNotMatch(names(draw({}, { notNow })).join(), /security/)
  assert.match(names(draw({ work: { label: 'Something new', state: 'run' } }, { notNow })).join(), /security/)
  // Nothing is due before there's work, or once the line is done
  assert.equal(names(draw({ work: { label: 'The work', state: 'next' } })).length, 0)
  assert.equal(names(draw({ phase: 'done' })).length, 0)
  // With no move waiting they sit at the end
  assert.match(draw({ steps: [] }), /&quot;before&quot;:null/)
})

test('Every pass opens the add sheet with what it covers, the due ones first with why', () => {
  const pass = id => ({ id, label: `${id} pass`, text: `/x:${id}`, command: `/x:${id}`, blanks: [] })
  const kits = [{ ...kit, moves: [...kit.moves, ...['acceptance', 'housekeeping', 'accessibility', 'security', 'durability'].map(pass)] }]
  const line = { ...state().line, work: { label: 'Fix it', state: 'done' }, steps: [step({ id: 'h', text: '/x:housekeeping', state: 'done' }), step({ id: 'c', label: 'Commit', kind: 'move' })] }
  const html = checksView(state({ kits, line, due: [{ id: 'durability', why: 'Due · Backend changed' }] }), ctx({ ins: { key: ':c', before: 'c', piece: null, kit: null, q: '', active: 0 } }))
  const names = [...html.matchAll(/role="option"[^>]*aria-label="Add ([^"]+)"/g)].map(m => m[1])
  assert.deepEqual(names, ['durability pass, check, Due · Backend changed', 'accessibility pass, check, Keyboard, focus, labels, contrast', 'security pass, check, Auth, secrets, untrusted input', 'acceptance pass, check, Does it do what was asked', 'housekeeping pass, check, Ran above'])
  assert.equal(html.match(/ins-card is-called/g).length, 1)
  assert.match(html, /<span class="ins-label">Accessibility<\/span><span class="ins-about">Keyboard, focus, labels, contrast<\/span>/)
})

test('A pass wears its own icon wherever it shows, and gives way to how it ended', () => {
  const pass = { id: 'security', label: 'Security pass', text: '/x:sec', command: '/x:sec', blanks: [] }
  const kits = [{ ...kit, moves: [...kit.moves, pass] }]
  const shield = iconNamed('security')
  assert.match(shield, /<svg/)
  assert.equal(iconNamed('constructor'), '')
  for (const role of ROLES) assert.match(iconNamed(role.name), /<svg/, role.name)
  const marker = (over, more = {}) => checksView(state({ kits, line: { ...state().line, steps: [step({ id: 'p', label: 'Security pass', text: '/x:sec', ...over })] }, ...more }), ctx({ ins: null }))
  assert.ok(marker({}).includes(`${shield}</span><div class="step-body"`))
  assert.ok(marker({ state: 'run' }).includes(shield))
  assert.ok(!marker({ state: 'done' }).includes(shield))
  assert.match(marker({ text: 'My own words' }), /class="marker grip"[^>]*>1<\/span>/)
  assert.ok(stepsView(state({ steps: [{ name: 'security', description: '', skill: 'x:sec', state: 'stock', ready: true }], mySkills: [] }), ctx({ step: null })).includes(shield))
})

test('The montage rides with the passes: a card of its own, and its icon in the line', () => {
  const montage = { id: 'montage', label: 'Create montage', text: '/trellis:montage', command: '/trellis:montage', blanks: [] }
  const kits = [{ ...kit, moves: [...kit.moves, montage] }]
  const line = { ...state().line, steps: [step({ id: 'm', label: 'Create montage', text: '/trellis:montage' }), step({ id: 'o', label: 'Mine', text: 'My own words' })] }
  const html = checksView(state({ kits, line }), ctx({ ins: { key: ':end', before: null, piece: null, kit: null, q: '', active: 0 } }))
  assert.match(html, /class="ins-sug ins-card[^"]*"[^>]*aria-label="Add Create montage, check, Already above".*<span class="ins-label">Montage</)
  assert.match(html, /data-step="m"[^>]*><span class="marker grip"[^>]*><svg/)
  assert.match(html, /data-step="o"[^>]*><span class="marker grip"[^>]*>2</)
})

test('A toolkit names its own icon for a step, and every step Trellis ships has one', () => {
  for (const id of ['code', 'docs', 'plan', 'research']) {
    const file = JSON.parse(readFileSync(new URL(`../toolkits/${id}.json`, import.meta.url), 'utf8'))
    for (const m of file.moves) assert.match(stepIcon(m), /<svg/, `${id} ${m.id}`)
  }
  const icons = ['star', '🧪 lab', '<b>', 'not-a-thing', undefined].map(icon => ({ id: 'mine', run: 'Do it', icon }))
  const made = kitFromJson({ id: 'k', moves: icons }, 'mine', null).moves
  assert.deepEqual(made.map(m => m.icon), ['star', '🧪', '', 'not-a-thing', ''])
  assert.deepEqual(made.map(m => stepIcon(m) && (/<svg/.test(stepIcon(m)) ? 'drawn' : 'emoji')), ['drawn', 'emoji', '', '', ''])
  // It wins over the one Trellis ships, and shows in the line in place of the number
  assert.equal(stepIcon({ id: 'security', icon: 'star' }), iconNamed('star'))
  const kits = [{ ...kit, moves: [{ ...made[1], id: 'mine' }] }]
  assert.match(checksView(state({ kits, line: { ...state().line, steps: [step({ text: 'Do it' })] } }), ctx()), /class="marker grip"[^>]*><span class="icon-own" aria-hidden="true">🧪<\/span>/)
})

test('Two steps a toolkit file gives one id each get their own, so a press never lands on the wrong one', () => {
  const made = kitFromJson({ id: 'k', moves: [{ id: 'a', run: 'One' }, { id: 'a', run: 'Two' }, { run: 'Three' }], checks: ['a'] }, 'mine', null)
  assert.deepEqual(made.moves.map(m => m.id), ['a', 'a-2', 'move-3'])
  assert.deepEqual(made.checks, ['a'])
})

test('The library can be run from and never changed', () => {
  const library = { ...kit, id: 'library', label: 'Library', source: 'library', sourceLabel: 'Library', file: null, checks: [] }
  const html = toolkitsView(state({ kits: [kit, library] }), ctx({ kit: 'library' }))
  assert.match(html, /data-act="runMove"/)
  for (const gone of ['kitDefault', 'kitDrop', 'shareKit', 'tag']) assert.doesNotMatch(html, new RegExp(`data-act="${gone}"`))
  assert.doesNotMatch(html, /data-form="kitAdd"|View file/)
  assert.match(html, /adds it to Code\./)
})

test('Nothing in the add sheet shows an empty marker, whatever the toolkit holds', () => {
  const check = (id, command = null) => ({ id, label: id, text: command || id, command, blanks: [] })
  const kits = [{ ...kit, moves: [check('gates'), check('montage', '/m'), check('constructor'), check('mine', '/mine'), { ...check('commit'), kind: 'move' }] }]
  const html = checksView(state({ kits }), ctx({ ins: { key: ':end', before: null, piece: null, kit: 'code', q: '', active: 0 } }))
  assert.equal(html.match(/class="ins-mark/g).length, 5)
  assert.equal(html.match(/class="ins-mark[^"]*" aria-hidden="true"><svg[^>]*><(path|rect|circle)/g).length, 5)
})

test('No spot opens ahead of the work once it is running, and the spots after it stay', () => {
  const branch = step({ id: 'b1', label: 'New branch', text: 'Create a branch', kind: 'move', before: true, state: 'done' })
  const gates = step({ id: 'g1' })
  const running = checksView(state({ line: { ...state().line, phase: 'work', current: null, work: { label: 'Fix it', state: 'run' }, steps: [branch, gates] } }), ctx())
  assert.doesNotMatch(running, /aria-label="Add here, before the work"/)
  assert.match(running, /aria-label="Add here, before Run the gates"/)
  const waiting = checksView(state({ line: { ...state().line, phase: 'checks', current: null, work: { label: 'Fix it', state: 'next' }, steps: [branch, gates] } }), ctx())
  assert.match(waiting, /aria-label="Add here, before the work"/)
})

test('What the person filled in is marked, and on a waiting step it reopens its blank with Cancel', () => {
  const toned = step({ id: 't1', label: 'Tone pass', text: '/shears:tone {what to tone}', command: '/shears:tone', parts: [{ text: '/shears:tone ' }, { blank: 'what to tone', value: 'the release notes' }] })
  const html = checksView(state({ line: { ...state().line, steps: [toned] } }), ctx())
  assert.match(html, /\/shears:tone <span class="fill-val" role="button" tabindex="0" data-ui="fillEdit"[^>]*aria-label="Change what to tone: the release notes">the release notes<\/span>/)
  const editing = checksView(state({ line: { ...state().line, steps: [toned] } }), { ...ctx({ fillEdit: { id: 't1', blank: 'what to tone' } }), drafts: { 'fill-t1-what to tone': 'the release notes' } })
  assert.match(editing, /<label for="fill-t1-what to tone">Change what to tone<\/label>/)
  assert.match(editing, />the release notes<\/textarea>/)
  assert.match(editing, /data-ui="fillCancel">Cancel<\/button>/)
  // Once a step runs, what was filled in is shown but can't be reopened
  const ran = checksView(state({ line: { ...state().line, steps: [{ ...toned, state: 'done' }] } }), ctx())
  assert.match(ran, /<span class="fill-val">the release notes<\/span>/)
})

test('Words the person wrote are marked as theirs and open to change while waiting; a toolkit prompt never does', () => {
  const html = checksView(state(), ctx())
  assert.doesNotMatch(html, /data-ui="textEdit"[^>]*\{&quot;id&quot;:&quot;s1&quot;\}/)
  const typed = step({ id: 's3', label: 'Do it', text: 'Do it', sub: 'Do it', own: true })
  const line = { ...state().line, steps: [...state().line.steps, typed] }
  // Only words the person wrote: a toolkit's prompt stays plain
  assert.doesNotMatch(html, /data-ui="textEdit"/)
  assert.match(checksView(state({ line }), ctx()), /<span class="fill-val" role="button" tabindex="0" data-ui="textEdit"[^>]*aria-label="Edit the prompt for Do it">Do it<\/span>/)
  const editing = checksView(state({ line }), { ...ctx({ textEdit: { id: 's3' } }), drafts: { 'text-s3': 'Do it' } })
  assert.match(editing, /<form class="ins-writer step-writer" data-form="stepText"[^>]*>/)
  assert.match(editing, />Do it<\/textarea>/)
  assert.match(editing, /data-ui="textCancel">Cancel<\/button><button class="btn btn-sm btn-primary" type="submit">Save<\/button>/)
})

test('A move draws square with its checks tied into it, and what a check found blocks it', () => {
  const found = step({ id: 's1', label: 'Security pass', state: 'done', kind: 'check', stem: 'fail', finding: true, status: 'Needs you', verdict: { found: true, note: 'Token in the log', anyway: false } })
  const commit = step({ id: 's2', label: 'Commit', text: 'Commit this work', sub: 'Commit this work', kind: 'move', status: 'Blocked', blocked: true })
  const html = checksView(state({ line: { ...state().line, steps: [found, commit] } }), ctx())
  assert.match(html, /class="step is-check in-gate gate-wait is-found"/)
  assert.match(html, /<div class="verdict">Token in the log<\/div>/)
  assert.match(html, /class="step is-move"[\s\S]*?<span class="step-state">Blocked<\/span>/)
  assert.match(html, /<span class="sr-only">, move<\/span>/)
})

test('A narrow panel shows the line one row each, with a press only on the row it is about', () => {
  const steps = [
    step({ id: 'a', label: 'Housekeeping', state: 'done', kind: 'check', stem: 'pass', status: 'Passed', verdict: { found: false, note: 'Removed 2 logs' } }),
    step({ id: 'b', label: 'Security <pass>', state: 'done', kind: 'check', stem: 'fail', finding: true, status: 'Needs you', verdict: { found: true, note: 'Token in the log', anyway: false } }),
    step({ id: 'c', label: 'Commit', kind: 'move', status: 'Blocked', blocked: true, hold: true }),
    step({ id: 'd', label: 'Push', kind: 'move', hold: true }),
  ]
  const summary = { stage: 'Security needs you', note: '', tone: 'warning', action: 'fix', pageAction: 'fix', pageLabel: 'Fix and recheck', also: 'anyway', alsoLabel: 'Move on anyway' }
  const line = { ...state().line, waiting: 'found', current: null, work: { label: 'Fix it', state: 'done' }, steps }
  const draw = (ui = {}, over = {}) => checksView(state({ summary, line, ...over }), ctx({ slim: true, rowOpen: null, ...ui }))
  const html = draw()
  const row = id => html.split('<li ').find(r => r.includes(`data-step="${id}"`))
  assert.doesNotMatch(html, /class="step-sub"|class="step-tools"|id="work-draft"/)
  assert.match(row('a'), /Removed 2 logs/)
  assert.match(row('b'), /data-ui="rowOpen"[^>]*aria-expanded="false"><span class="label">Security &lt;pass&gt;/)
  assert.match(row('b'), /class="verdict"[^>]*>Token in the log/)
  assert.match(row('b'), /&quot;fix&quot;[^>]*>Fix and recheck<[\s\S]*&quot;anyway&quot;[^>]*>Move on anyway</)
  assert.equal(html.match(/Fix and recheck/g).length, 1, 'the press is on its row and nowhere else')
  assert.match(row('d'), /Pauses before this/)
  assert.doesNotMatch(row('d'), /<button class="btn/)
  // A row opens to its full controls, and keeps the presses it had
  const open = draw({ rowOpen: 'c' })
  assert.match(open, /aria-expanded="true"/)
  assert.match(open, /aria-label="Remove Commit"/)
  assert.match(open, /Fix and recheck/)
  // A line stopped on a blank opens that row by itself
  assert.match(draw({}, { line: { ...line, waiting: 'fill', steps: [step({ id: 'f', label: 'Fix', blanks: ['problem'] })] } }), /<label for="fill-f-problem">/)
  // Before there's work the Work box is there to start from
  assert.match(draw({}, { line: { ...line, phase: 'work', waiting: null, work: null, steps: [] } }), /id="work-draft"/)
})

test('In a narrow panel nothing is only on hover, and what came back clean is said in words', () => {
  const line = { ...state().line, current: null, work: { label: 'A long ask', state: 'done' }, steps: [step({ id: 'a', state: 'done', verdict: { found: false, note: 'Removed 2 logs' } })] }
  const draw = ui => checksView(state({ line }), ctx({ slim: true, rowOpen: null, ...ui }))
  assert.match(draw(), /data-ui="rowOpen" data-args='\{&quot;id&quot;:&quot;\*work&quot;\}' aria-expanded="false"><span class="label">A long ask</)
  assert.match(draw({ rowOpen: '*work' }), /class="step is-work is-open is-slim"/)
  assert.match(draw(), /<span class="sr-only">Passed\. <\/span>Removed 2 logs/)
})

test('A due step that was just pressed is gone until its step lands', () => {
  const pass = { id: 'security', label: 'Security', text: '/x:sec', command: '/x:sec', blanks: [] }
  const over = { kits: [{ ...kit, moves: [...kit.moves, pass] }], due: [{ id: 'security', why: 'Due' }], line: { ...state().line, work: { label: 'Fix it', state: 'done' } } }
  assert.match(checksView(state(over), ctx({ ins: null })), /class="due-add"[^>]*aria-label="Add Security/)
  assert.doesNotMatch(checksView(state(over), ctx({ ins: null, dueTaken: 'security' })), /aria-label="Add Security/)
})

test('In a narrow panel the next press is never lost, and never lands on a step past the work', () => {
  const summary = { stage: 'Paused', note: '', tone: 'warning', action: 'continue', pageAction: 'continue', pageLabel: 'Continue' }
  const draw = (line, over = {}) => checksView(state({ summary: { ...summary, ...over }, line: { ...state().line, ...line } }), ctx({ slim: true, rowOpen: null }))
  // Paused while a step is still running: its row has Mark done, and Continue stays in the card
  const running = [step({ id: 'a', label: 'Gates', state: 'run' }), step({ id: 'b', label: 'Security' })]
  assert.equal(draw({ waiting: 'you', steps: running }).match(/>Continue</g)?.length, 1)
  // Mark done already is the next press
  assert.doesNotMatch(draw({ waiting: 'open', steps: running }, { pageAction: 'next', pageLabel: 'Next step' }), /Next step/)
  // The work never got sent: Retry is about the work, not the check after it
  const unsent = draw({ waiting: 'failed', work: { label: 'Fix it', state: 'next' }, steps: [step({ id: 'c', label: 'Lint' })] }, { pageAction: 'retry', pageLabel: 'Retry' })
  assert.equal(unsent.match(/Retry</g)?.length, 1)
  assert.doesNotMatch(unsent, /class="row-acts"/)
  // A move ahead of the work still carries its own
  assert.match(draw({ waiting: 'you', work: { label: 'Fix it', state: 'next' }, steps: [step({ id: 'd', label: 'New branch', kind: 'move', before: true })] }), /class="row-acts"/)
})

test("Opening a piece's step keeps the piece open, and the piece still closes", () => {
  const line = { ...state().line, phase: 'work', forking: true, current: null, pieces: [piece()], steps: [step({ id: 'x', label: 'Lint', piece: 'pa' }), step({ id: 'y', label: 'Types', piece: 'pa' })] }
  const html = checksView(state({ line }), ctx({ slim: true, rowOpen: 'y' }))
  assert.match(html, /data-step="x"/)
  assert.match(html, /quot;:&quot;pa&quot;\}' aria-expanded="true"/)
  assert.match(html, /quot;:&quot;y&quot;\}' aria-expanded="true"/)
  assert.equal(rowAfterPress(line, null, 'pa'), 'pa')
  assert.equal(rowAfterPress(line, 'pa', 'y'), 'y')
  assert.equal(rowAfterPress(line, 'y', 'x'), 'x')
  assert.equal(rowAfterPress(line, 'y', 'y'), 'pa')
  assert.equal(rowAfterPress(line, 'y', 'pa'), null)
  assert.equal(rowAfterPress(line, 'pa', 'pa'), null)
})

test('A check with a question still open is waiting in the bar and says so on its row, with no move after it', () => {
  const found = step({ id: 's1', label: 'Security', state: 'done', stem: null, finding: true, status: 'Needs you', verdict: { found: true, note: 'Token in the log', anyway: false } })
  const html = checksView(state({ line: { ...state().line, steps: [found] } }), ctx())
  assert.doesNotMatch(html, /<i data-state="failed">|critical/)
  assert.match(html, /class="step-state" data-tone="warning">Needs you</)
})

test('In a narrow panel a piece folds its checks away, and shots of this branch open big', () => {
  const pieces = [piece(), piece({ id: 'pb', letter: 'B', label: 'Docs', state: 'failed', status: 'Failed', error: 'Agent stopped' })]
  const line = { ...state().line, phase: 'work', forking: true, current: null, pieces, steps: [step({ id: 'x', label: 'Lint', state: 'done', piece: 'pa' }), step({ id: 'y', label: 'Types', piece: 'pa' })] }
  const shut = checksView(state({ line }), ctx({ slim: true, rowOpen: null }))
  assert.match(shut, /Running · 1 of 2/)
  assert.doesNotMatch(shut, /Types/)
  assert.match(shut, /aria-label="Retry Piece B"/)
  assert.match(shut, /Agent stopped/)
  assert.doesNotMatch(shut, /id="work-draft"/)
  assert.match(checksView(state({ line: { ...line, forking: false, pieces: pieces.map(p => ({ ...p, state: 'next', status: 'Lined up' })) } }), ctx({ slim: true, rowOpen: null })), />Start lanes</)
  assert.match(checksView(state({ line }), ctx({ slim: true, rowOpen: 'pa' })), /Types/)

  const frames = [{ id: 'f1', kind: 'shot', caption: 'Lands', ok: true, image: '/api/shot/a/01.jpg', cover: [] }, { id: 'f2', kind: 'commit', caption: 'abc', ok: true, image: null }]
  const picked = { key: 'M', branch: 'fix/login', frames }
  const strip = p => checksView(state({ line, montage: { list: [], picked: p } }), ctx({ slim: true }))
  assert.equal(strip(picked).match(/data-ui="shotOpen"/g).length, 1)
  assert.doesNotMatch(strip({ ...picked, branch: 'other' }), /shotOpen/)
})

const piece = (over = {}) => ({
  id: 'pa', letter: 'A', label: 'Retry fix', text: 'Fix the crm retry', lanes: 'Backend', state: 'run', status: 'Running', hold: false, report: '', error: '', ...over,
})

// The slots a row's tools take, in order: a control or an empty place holder. A wide action
// stands in for three
const slotsOf = row => [...row.match(/<div class="step-tools">([\s\S]*?)<\/div>/)[1].matchAll(/<(button|span)[^>]*class="([^"]*)"/g)].flatMap(m => (/slot-wide/.test(m[2]) ? [m[2], m[2], m[2]] : [m[2]]))

test('Every row has the same five slots, and a step with nothing of its own holds the first one empty', () => {
  const montage = step({ id: 's3', label: 'Create montage', text: '/trellis:montage', command: '/trellis:montage', feature: { id: 'motion', value: 'gif', icon: 'gif', label: 'GIF', title: 'A GIF of the screenshots', on: true } })
  const html = checksView(state({ line: { ...state().line, steps: [step({ state: 'done' }), step({ id: 's2' }), montage] } }), ctx())
  const rows = html.split('<li class="step').slice(1)
  for (const row of rows) assert.equal(slotsOf(row).length, 5)
  assert.match(slotsOf(rows[1])[0], /icon-slot/)
  assert.match(html, /data-act="feature" data-args='\{&quot;id&quot;:&quot;s3&quot;\}' data-on="true" aria-label="Create montage: GIF\. [^"]+"/)
  // Pause before is an icon toggle named for its check
  assert.match(html, /class="icon-btn btn-toggle" data-tone="warning" data-act="hold"[^>]*aria-label="Pause before Create montage"/)
})

test('The montage toggle draws a different icon for a GIF, a video and pictures only', () => {
  const views = {
    gif: { id: 'motion', value: 'gif', icon: 'gif', label: 'GIF', title: 'g', on: true },
    video: { id: 'motion', value: 'video', icon: 'video', label: 'Video', title: 'v', on: true },
    none: { id: 'motion', value: 'none', icon: 'image', label: 'Pictures only', title: 'n', on: false },
  }
  const icons = Object.entries(views).map(([value, feature]) => {
    const html = checksView(state({ line: { ...state().line, steps: [step({ id: 'm', label: 'Montage', text: '/trellis:montage', command: '/trellis:montage', feature })] } }), ctx())
    const button = /<button[^>]*data-act="feature"[^>]*>([\s\S]*?)<\/button>/.exec(html)
    assert.match(button[0], value === 'none' ? /data-on="false"/ : /data-on="true"/)
    // The name says the value and what a press does next
    assert.match(button[0], new RegExp(`aria-label="Montage: ${feature.label}\\. ${feature.title}"`))
    return button[1]
  })
  assert.equal(new Set(icons).size, 3)
})

test('Pieces group their own checks, the main line sits under Then, and a picked piece takes new checks', () => {
  const line = {
    ...state().line,
    phase: 'work', forking: true, current: null,
    pieces: [piece(), piece({ id: 'pb', letter: 'B', label: 'Settings spacing', lanes: 'UX', state: 'next', status: 'Waits on A' }), piece({ id: 'pc', letter: 'C', label: 'Export', state: 'failed', status: 'Failed', error: 'Ended before it called done' })],
    steps: [step({ id: 's1', label: 'Durability pass', piece: 'pa' }), step({ id: 's2', label: 'Accessibility pass', piece: 'pb' }), step({ id: 's3', label: 'Run the gates' })],
  }
  const html = checksView(state({ line }), ctx({ piece: 'pb' }))
  const order = ['Piece A: Retry fix', 'label">Durability pass<', 'Piece B: Settings spacing', 'label">Accessibility pass<', 'Piece C: Export', '<strong>Then</strong>', 'label">Run the gates<'].map(t => html.indexOf(t))
  assert.deepEqual([...order].sort((a, b) => a - b), order)
  assert.match(html, /Waits on A/)
  assert.match(html, /aria-label="Retry Piece C"/)
  assert.match(html, /data-ui="piece" data-args='\{&quot;id&quot;:&quot;pb&quot;\}' aria-pressed="true"/)
  assert.match(html, /Defaults go here/)
  // A running piece can't be removed or paused, and a piece's running check has no Mark done
  assert.ok(!/aria-label="Remove Piece A"/.test(html))
  for (const row of html.split('<li class="step').slice(1)) assert.equal(slotsOf(row).length, 5)
})

test('Text from the session is escaped wherever it lands', () => {
  const evil = '<img src=x onerror=alert(1)>'
  const html = checksView(state({ summary: { ...state().summary, note: evil }, line: { ...state().line, steps: [step({ label: evil, sub: evil })] } }), ctx())
  assert.ok(!html.includes('<img'))
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)
})

test('The montage deck shows one step with its image, says where it is, and names every thumbnail', () => {
  const picked = {
    key: 'M-1', title: 'login', branch: 'fix/login', updatedAt: new Date().toISOString(), failed: 1, flagged: 1, pdf: false,
    frames: [
      { id: 'f1', kind: 'shot', kindLabel: 'Screenshot', ref: '', caption: 'Lands on the deal', ok: true, detail: '', url: 'https://portal.test/deals/1?tab=<notes>', image: '/api/shot/M-1-s/01.jpg', imageGone: false, check: { ok: true, note: 'Deal page' }, flag: { on: false, note: '' } },
      { id: 'f2', kind: 'ticket', kindLabel: 'Ticket', ref: 'SHOP-1', caption: 'Drops the query', ok: false, detail: '', image: null, imageGone: false, check: null, flag: { on: true, note: 'Query lost' } },
    ],
  }
  const html = montageView(state({ montage: { list: [{ key: 'M-1' }], picked, storage: '1 capture · 0.2 MB' } }), ctx({ montageStep: null }))
  assert.match(html, /Step 1 of 2/)
  assert.match(html, /<img class="deck-shot" src="\/api\/shot\/M-1-s\/01.jpg" alt="Step 1: Lands on the deal">/)
  assert.match(html, /Image check: matches the caption\. Deal page/)
  assert.match(html, /<p class="deck-url mono">https:\/\/portal.test\/deals\/1\?tab=&lt;notes&gt;<\/p>/)
  assert.match(html, /<h1>login<\/h1>/)
  assert.match(html, /<span class="chip status" data-tone="critical">1 failed<\/span>/)
  assert.match(html, /2 steps<span class="sep" aria-hidden="true"><\/span>1 flagged/)
  // The head's slots do the same thing whatever state the montage is in, and one that can't apply isn't drawn
  assert.match(html, /data-act="montagePdf"[^>]*aria-label="Open the PDF"/)
  assert.doesNotMatch(html, /montageScrub|montageGif|montageVideo/)
  assert.doesNotMatch(html, /Build PDF|Open PDF|Unscrub/)
  const built = montageView(state({ montage: { list: [{ key: 'M-1' }], picked: { ...picked, pdf: true, gif: true, scrubbed: true, canScrub: true } } }), ctx({ montageStep: null }))
  assert.match(built, /data-act="montagePdf"[^>]*aria-label="Open the PDF"/)
  assert.match(built, /data-act="montageScrub" aria-pressed="true"[^>]*aria-label="Scrub"/)
  assert.match(built, /data-act="montageGif"[^>]*aria-label="Open the GIF"/)
  assert.match(html, /aria-haspopup="menu" aria-expanded="false"/)
  assert.doesNotMatch(html, /role="menu"/)
  assert.doesNotMatch(html, /btn-primary/)
  assert.match(html, /aria-label="Previous step" disabled|disabled aria-label="Previous step"/)
  assert.match(html, /aria-current="step" aria-label="Step 1: Lands on the deal"/)
  assert.match(html, /aria-label="Step 2, failed, flagged: Drops the query"/)
  assert.match(html, /Screenshots on this machine: 1 capture · 0.2 MB/)

  assert.match(html, /data-ui="flagEdit"[^>]*>.*Add flag<\/button>/)

  const second = montageView(state({ montage: { list: [{ key: 'M-1' }], picked } }), ctx({ montageStep: { key: 'M-1', i: 1 } }))
  assert.match(second, /Step 2 of 2/)
  assert.match(second, /class="flag-line">.*<span>Query lost<\/span>/)
  assert.match(second, /aria-label="Edit the flag on step 2"/)
  assert.match(second, /aria-label="Remove the flag on step 2"/)

  const editing = montageView(state({ montage: { list: [{ key: 'M-1' }], picked } }), ctx({ montageStep: { key: 'M-1', i: 1 }, flagEdit: 'f2' }))
  assert.match(editing, /<label class="label-sm" for="flag-f2">What needs fixing in step 2<\/label>/)
  assert.match(editing, /Query lost<\/textarea>/)
  assert.match(editing, />Save flag<\/button>/)
})

test('A screenshot opens big, steps from there, and shows its own pixels at actual size', () => {
  const frame = (id, over = {}) => ({ id, kind: 'shot', kindLabel: 'Screenshot', ref: '', caption: `Page <${id}>`, ok: true, detail: '', url: '', image: `/api/shot/M-1-s/${id}.jpg`, imageGone: false, check: null, flag: { on: false, note: '' }, size: { w: 1200, h: 700 }, cover: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.05 }], ...over })
  const picked = { key: 'M-1', title: 'deal', branch: 'x', updatedAt: new Date().toISOString(), failed: 0, flagged: 0, pdf: true, scrubbed: true, canScrub: true, unread: 0, frames: [frame('f1'), frame('f2', { kind: 'commit', kindLabel: 'Commit', image: null })] }
  const draw = ui => montageView(state({ montage: { list: [{ key: 'M-1' }], picked } }), ctx({ montageStep: null, ...ui }))

  const shut = draw({})
  assert.match(shut, /<button type="button" class="deck-open"[^>]*data-ui="shotOpen"[^>]*aria-label="Enlarge step 1: Page &lt;f1&gt;"/)
  assert.doesNotMatch(shut, /<dialog/)
  assert.doesNotMatch(draw({ shotOpen: { key: 'M-2', full: false } }), /<dialog/)

  const big = draw({ shotOpen: { key: 'M-1', full: false } })
  const dialog = big.slice(big.indexOf('<dialog class="shot-dialog"'))
  assert.match(dialog, /aria-labelledby="shot-title"/)
  assert.match(dialog, /Step 1 of 2/)
  assert.match(dialog, /data-ui="shotFull" aria-pressed="false">Actual size/)
  assert.match(dialog, /data-keep="shot-prev"[^>]* disabled/)
  assert.match(dialog, /class="scrub-box" data-box=/, 'a scrubbed montage stays covered in the big view')
  assert.doesNotMatch(dialog, / data-full| style="/)

  assert.match(draw({ shotOpen: { key: 'M-1', full: true } }), /class="shot-stage"[^>]* data-full tabindex="0"/)

  const proof = draw({ montageStep: { key: 'M-1', i: 1 }, shotOpen: { key: 'M-1', full: true } })
  assert.doesNotMatch(proof, /class="deck-open"|data-ui="shotFull"| data-full/)
  assert.match(proof, /data-keep="shot-next"[^>]* disabled/)
})

test('Scrub boxes are named buttons with their pressed state, placed from data, and Save carries them', () => {
  const shot = { id: 'f1', kind: 'shot', kindLabel: 'Screenshot', ref: '', caption: 'Deal page', ok: true, detail: '', url: '', image: '/api/shot/M-1-s/01.jpg', imageGone: false, check: null, flag: { on: false, note: '' }, size: { w: 1200, h: 700 }, cover: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.05 }] }
  const picked = { key: 'M-1', title: 'deal', branch: 'x', updatedAt: new Date().toISOString(), failed: 0, flagged: 0, pdf: true, attached: null, scrubbed: true, canScrub: true, unread: 0, frames: [shot] }
  const view = montageView(state({ montage: { list: [{ key: 'M-1' }], picked } }), ctx({ montageStep: null }))
  assert.match(view, /class="deck-frame" data-ratio="1.7143"/)
  assert.match(view, /<div class="scrub-layer" aria-hidden="true"><span class="scrub-box" data-box="0.1000,0.2000,0.3000,0.0500"><\/span>/)
  assert.match(view, /data-act="montageScrub" aria-pressed="true"/)
  assert.match(view, /data-ui="scrubEdit"[^>]*>.*Edit scrub boxes<\/button>/)
  assert.doesNotMatch(view, / style="/)

  const boxes = [{ x: 0.1, y: 0.2, w: 0.3, h: 0.05 }, { x: 0.5, y: 0.5, w: 0.1, h: 0.1 }]
  const editing = montageView(state({ montage: { list: [{ key: 'M-1' }], picked } }), ctx({ montageStep: null, scrubEdit: { frame: 'f1', boxes, sel: 1 } }))
  assert.match(editing, /<div class="scrub-layer" data-scrub-draw>/)
  assert.match(editing, /aria-pressed="false" aria-describedby="scrub-help" aria-label="Scrub box 1, 10% across, 20% down, 30% wide, 5% tall"/)
  assert.match(editing, /aria-pressed="true" aria-describedby="scrub-help" aria-label="Scrub box 2, 50% across, 50% down, 10% wide, 10% tall"/)
  assert.equal((editing.match(/class="scrub-grip"/g) || []).length, 4)
  assert.match(editing, /<p class="hint" id="scrub-help">/)
  assert.match(editing, /<dialog class="scrub-dialog" data-scrub-dialog aria-labelledby="scrub-title" aria-describedby="scrub-help">/)
  assert.match(editing, /<h2 id="scrub-title">Scrub boxes on step 1<\/h2>/)
  assert.match(editing, /data-ui="scrubRemove">/)
  const save = /data-act="montageCover" data-args='([^']*)'/.exec(editing)
  assert.deepEqual(JSON.parse(save[1].replace(/&quot;/g, '"')), { key: 'M-1', frame: 'f1', boxes })

  const none = montageView(state({ montage: { list: [{ key: 'M-1' }], picked } }), ctx({ montageStep: null, scrubEdit: { frame: 'f1', boxes, sel: null } }))
  assert.match(none, /data-ui="scrubRemove" disabled>/)
})

test('The montage page with nothing yet offers to create one', () => {
  assert.match(montageView(state(), ctx()), /No montage for this repo yet/)
})

test('The toolkits page opens a toolkit file on request and shows what came back', () => {
  const closed = toolkitsView(state(), ctx())
  assert.match(closed, /aria-expanded="false"[^>]*>.*View file/)
  const loading = toolkitsView(state(), ctx({ kitFile: { kit: 'code', loading: true } }))
  assert.match(loading, /Loading the file/)
  const shown = toolkitsView(state(), ctx({ kitFile: { kit: 'code', file: '/plugin/toolkits/code.json', text: '{"id":"code"}' } }))
  assert.match(shown, /aria-expanded="true"/)
  assert.match(shown, /<pre class="file-view"[^>]*>\{&quot;id&quot;:&quot;code&quot;\}<\/pre>/)
  const failed = toolkitsView(state(), ctx({ kitFile: { kit: 'code', error: 'That toolkit is gone' } }))
  assert.match(failed, /That toolkit is gone/)
})

test('The toolkits page names each move action after its move', () => {
  const html = toolkitsView(state(), ctx())
  assert.match(html, /aria-label="Run Run the gates"/)
  assert.match(html, /aria-label="Fill in Fix"/)
  assert.match(html, /aria-label="Default check: Fix"/)
  assert.match(html, /aria-label="Add \/code-review to Code"/)
})

test('Each step says what runs it, offers a skill of theirs by the same name, and keeps its one button in the same slot', () => {
  const steps = [
    { name: 'housekeeping', description: 'Cleanup pass', skill: 'shears:housekeeping', ready: true, state: 'stock', use: null, match: null },
    { name: 'security', description: 'Security pass', skill: 'shears:paul-blart', ready: false, state: 'stock', use: null, match: 'security' },
    { name: 'durability', description: 'Durability pass', skill: 'shears:gordon-ramsay', ready: true, state: 'assigned', use: 'durability-check', match: null },
  ]
  const html = stepsView(state({ steps, mySkills: ['durability-check', 'security'] }), ctx({ step: null }))
  const row = name => html.split('<li class="step-row">').find(r => r.includes('>' + name.charAt(0).toUpperCase() + name.slice(1) + '<'))
  assert.match(row('housekeeping'), />Shears<\/span><span class="mono">\/shears:housekeeping</)
  assert.doesNotMatch(row('housekeeping'), /plain prompt/)
  assert.match(row('security'), /Shears isn't installed, so this runs as a plain prompt/)
  assert.match(row('security'), /aria-label="Run the security step with your \/security">Use your \/security</)
  assert.match(row('durability'), />Yours<\/span><span class="mono">\/durability-check</)
  assert.match(row('durability'), /data-act="stepUnuse"[^>]*>.*Use ours<\/button>/)
  for (const name of ['housekeeping', 'security']) {
    assert.match(row(name).split('<div class="list-acts">')[1], /data-ui="stepOpen"[^>]*>.*Use mine<\/button>/, name)
  }
  assert.doesNotMatch(row('durability'), /stepOpen/)
})

test('The use pane picks from their own skills, starting at the matching one', () => {
  const steps = [{ name: 'security', description: 'Security pass', skill: 'shears:paul-blart', ready: true, state: 'stock', use: null, match: 'security' }]
  const html = stepsView(state({ steps, mySkills: ['audit', 'security'] }), ctx({ step: { name: 'security' } }))
  assert.match(html, /<label class="label-sm" for="step-use-security">Your skill for security<\/label>/)
  assert.match(html, /<option value="security" selected>\/security<\/option>/)
  const none = stepsView(state({ steps, mySkills: [] }), ctx({ step: { name: 'security' } }))
  assert.match(none, /No skills or commands of your own yet/)
})

test('The Work box comes first, with its lanes as pressed-or-not chips for the next piece', () => {
  const lanes = [{ id: 'frontend', label: 'Frontend' }, { id: 'backend', label: 'Backend' }]
  const work = { ...state().line, phase: 'work', current: null, steps: [], pieces: [] }
  const html = checksView(state({ lanes, line: work }), ctx({ workLanes: ['backend'] }))
  assert.ok(html.indexOf('id="work-head"') < html.indexOf('id="queue-head"'))
  assert.match(html, /data-ui="workLane" data-args='\{&quot;lane&quot;:&quot;backend&quot;\}' aria-pressed="true"/)
  assert.match(html, /data-ui="workLane" data-args='\{&quot;lane&quot;:&quot;frontend&quot;\}' aria-pressed="false"/)
  assert.match(html, /value="lane">.*Add lane<\/button>/)
  assert.match(html, /value="start">.*Start<\/button>/)
  assert.doesNotMatch(html, /Outside the lanes|Claimed/)
  const lined = checksView(state({ lanes, line: { ...work, pieces: [{ id: 'A', letter: 'A', label: 'Cart', text: 'Cart', lanes: 'Frontend', state: 'next', status: 'Lined up', hold: false, report: '', error: '' }] } }), ctx())
  assert.match(lined, /1 lane lined up/)
  assert.match(lined, /<\/svg>Start<\/button>/)
})

test('The lanes stay folded until Lanes opens them', () => {
  const lanes = [{ id: 'frontend', label: 'Frontend' }, { id: 'backend', label: 'Backend' }]
  const work = { ...state().line, phase: 'work', current: null, steps: [], pieces: [] }
  const folded = checksView(state({ lanes, line: work }), ctx({ workLanes: [] }))
  assert.doesNotMatch(folded, /data-ui="workLane"/)
  assert.match(folded, /data-ui="lanesOpen" aria-expanded="false">.*Lanes<\/button>/)
  const open = checksView(state({ lanes, line: work }), ctx({ workLanes: [], lanesOpen: true }))
  assert.match(open, /aria-expanded="true"/)
  assert.match(open, /id="work-lanes"[^>]*>.*data-ui="workLane"/)
})

const tone = (over = {}) => ({
  id: 'peer', label: 'Peer', about: 'A coworker', source: 'builtIn', from: null, own: null, parent: null,
  voice: { reader: 'Knows the trade' }, rules: [], stitch: false, ...over,
})
const tones = [
  tone(),
  tone({ id: 'notes', label: 'Notes <b>', about: 'Mine', source: 'personal', from: 'peer', own: { label: 'Notes <b>', voice: {} }, parent: { label: 'Peer', about: 'A coworker', voice: { reader: 'Knows the trade' }, rules: ['Be plain'], stitch: false } }),
]
const toneUi = (over = {}) => ({ confirm: null, tone: null, tonePick: null, toneStitch: false, ...over })

test('The tones page labels the text, the tone pick and the stitch toggle, with one primary button', () => {
  const html = tonesView(state({ tones }), { ui: toneUi(), drafts: {} })
  assert.match(html, /<label class="label-sm" for="tone-text">Text<\/label>/)
  assert.match(html, /<label class="label-sm" for="tone-pick">Tone<\/label>/)
  assert.match(html, /aria-pressed="false">.*Stitch with GPT/)
  assert.equal((html.match(/btn-primary/g) || []).length, 1)
  assert.match(html, /Notes &lt;b&gt;/)
  assert.doesNotMatch(html, /<b>/)
  // Only a personal tone can be deleted, and the delete names it
  assert.match(html, /aria-label="Delete Notes &lt;b&gt;"/)
  assert.doesNotMatch(html, /aria-label="Delete Peer"/)
  assert.match(html, /Starts from Peer/)
})

test('What a tone catches is a table beside Deslop in words, with what changed marked, and a box to change it', () => {
  const catches = [{ id: 'hype', label: 'Hype words', before: 'Seamless', after: 'Works' }, { id: 'sales', label: 'Sales and lead talk', before: 'Circle back', after: 'Check again' }]
  const list = [tone({ id: 'deslop', label: 'Deslop', allow: [], words: [] }), tone({ id: 'jet', label: 'Jet sales', source: 'personal', from: 'deslop', allow: ['sales'], words: ['pipeline'] })]
  const html = tonesView(state({ tones: list, catches }), { ui: toneUi({ toneCatches: 'jet' }), drafts: {} })
  assert.match(html, /<dialog class="catch-dialog" data-tone-dialog aria-labelledby="catch-title">/)
  assert.match(html, /<th scope="col">Deslop<\/th><th scope="col">Jet sales<\/th>/)
  assert.match(html, /<th scope="row">Hype words<details><summary>Example<\/summary>/)
  assert.match(html, /Sales and lead talk.*<td>Rewritten<\/td><td>Allowed <span class="chip">Changed<\/span><\/td>/)
  assert.match(html, /Words Jet sales keeps as written: pipeline/)
  assert.match(html, /<label class="label-sm" for="tone-ask">Change Jet sales with Claude<\/label>/)

  const editing = tonesView(state({ tones: list, catches }), { ui: toneUi({ tone: { id: 'jet', from: 'deslop', stitch: false, allow: ['sales'] } }), drafts: {} })
  assert.match(editing, /<legend class="label-sm">Leaves alone<\/legend>/)
  assert.match(editing, /<label class="check-line" for="tone-f-allow-sales"><input type="checkbox" id="tone-f-allow-sales"[^>]* checked>Sales and lead talk<\/label>/)
  assert.match(editing, /<label class="check-line" for="tone-f-allow-hype"><input type="checkbox" id="tone-f-allow-hype"[^>]*>Hype words<\/label>/)
})

test('The tone editor shows what a blank field inherits and ties a save error to the name', () => {
  const ui = toneUi({ tone: { id: 'notes', from: 'peer', stitch: false, error: 'Give the tone a name' } })
  const html = tonesView(state({ tones }), { ui, drafts: { 'tone-f-label': '' } })
  assert.match(html, /id="tone-f-reader"[^>]*placeholder="Knows the trade"/)
  assert.match(html, /id="tone-f-rules"[^>]*placeholder="Be plain"/)
  assert.match(html, /aria-invalid="true" aria-describedby="tone-error"/)
  assert.match(html, /id="tone-error">Give the tone a name/)
  // The editor's Save is the one primary while it's open
  assert.equal((html.match(/btn-primary/g) || []).length, 1)
  assert.match(html, /<label class="label-sm" for="tone-from">Starts from<\/label>/)
})

test('A built-in tone edits in place: no start-from pick', () => {
  const html = tonesView(state({ tones }), { ui: toneUi({ tone: { id: 'peer', from: null, stitch: false } }), drafts: {} })
  assert.doesNotMatch(html, /tone-from/)
})

test('Each part of a tone has a named help button that opens one plain explanation', () => {
  const closed = tonesView(state({ tones }), { ui: toneUi({ tone: { id: 'notes', from: 'peer', stitch: false } }), drafts: {} })
  assert.match(closed, /aria-label="Help: Who&#39;s reading" aria-expanded="false">/)
  assert.doesNotMatch(closed, /help-pop/)
  const open = tonesView(state({ tones }), { ui: toneUi({ tone: { id: 'notes', from: 'peer', stitch: false }, toneHelp: 'tone-f-vantage' }), drafts: {} })
  assert.match(open, /aria-expanded="true" aria-controls="help-tone-f-vantage">/)
  assert.match(open, /id="help-tone-f-vantage" role="note">What the reader is holding/)
  assert.equal((open.match(/help-pop/g) || []).length, 1)
})

test('A waiting check drags, a running one does not, and pieces and Then take drops', () => {
  const pieces = [
    { id: 'A', letter: 'A', label: 'Cart', text: 'Cart', lanes: [], state: 'run', status: '', hold: false, report: '', error: '' },
    { id: 'B', letter: 'B', label: 'Done one', text: 'Done one', lanes: [], state: 'done', status: '', hold: false, report: '', error: '' },
  ]
  const steps = [step({ id: 'p1', label: 'In a piece', piece: 'A' }), step({ id: 'r1', label: 'Running', state: 'run' }), step({ id: 's3', label: 'Lined up' })]
  const html = checksView(state({ line: { ...state().line, phase: 'work', forking: true, pieces, steps } }), ctx())
  assert.match(html, /data-step="p1" data-group="A" draggable="true" data-drag="p1"/)
  assert.match(html, /data-step="s3" data-group="" draggable="true" data-drag="s3"/)
  assert.doesNotMatch(html, /data-drag="r1"/)
  assert.match(html, /class="step piece[^"]*"[^>]*data-into="A"/)
  assert.doesNotMatch(html, /data-into="B"/)
  assert.match(html, /class="queue-group" data-into=""/)
  // The keyboard keeps its own way: up and down buttons on every waiting check
  assert.match(html, /aria-label="Move Lined up up"/)
})

test('A check a Suggested check made says so on its row', () => {
  const html = checksView(state({ line: { ...state().line, steps: [step({ suggested: true, label: 'Security pass' })] } }), ctx())
  assert.match(html, /Security pass<\/span><span class="sr-only">, check<\/span><span class="chip chip-sm">Suggested<\/span>/)
})

test('Skills are grouped by kind, a lane filters them, and three from one plugin fold under it', () => {
  const skills = [
    { name: 'paul-blart', description: 'security patrol', kind: 'pass', lanes: ['backend'], role: 'security' },
    { name: 'garden:save', description: 'Save', kind: 'ship', lanes: [], plugin: 'garden' },
    { name: 'garden:sync', description: 'Sync', kind: 'ship', lanes: [], plugin: 'garden' },
    { name: 'garden:submit', description: 'Submit', kind: 'ship', lanes: [], plugin: 'garden' },
  ]
  const kinds = [{ id: 'pass', label: 'Passes and reviews' }, { id: 'ship', label: 'Build and ship' }]
  const lanes = [{ id: 'backend', label: 'Backend' }]
  const html = toolkitsView(state({ skills, kinds, lanes }), ctx())
  assert.match(html, /Passes and reviews <span class="chip chip-sm">1<\/span>/)
  assert.match(html, /<summary><span class="label">garden<\/span> <span class="chip chip-sm">3<\/span><\/summary>/)
  assert.match(html, /<span class="chip chip-lane">Backend<\/span>/)
  const filtered = toolkitsView(state({ skills, kinds, lanes }), ctx({ lane: 'backend' }))
  assert.doesNotMatch(filtered, /Build and ship/)
  assert.match(filtered, /data-ui="lane" data-args='\{&quot;lane&quot;:&quot;backend&quot;\}' aria-pressed="true"/)
})

test('A step names each lane given to a skill of theirs, and offers a fitting skill for a lane in one press', () => {
  const html = stepsView({
    steps: [{
      name: 'security', description: 'Security pass', skill: 'shears:paul-blart', ready: true, state: 'stock', use: null, match: null, byLane: { backend: 'api-review' },
      lanes: [{ id: 'backend', label: 'Backend', skill: 'api-review' }],
      offers: [{ skill: 'paul-blart', lane: 'infra', label: 'Infra' }],
    }],
    mySkills: ['paul-blart', 'api-review'],
    lanes: [{ id: 'infra', label: 'Infra' }, { id: 'backend', label: 'Backend' }],
  }, ctx({ step: null }))
  assert.match(html, /<span class="chip">Backend<\/span><span class="mono">\/api-review<\/span>/)
  assert.match(html, /aria-label="Run the security step as usual for Backend work">Use the step</)
  assert.match(html, /aria-label="Run the security step with your \/paul-blart for Infra work">Use your \/paul-blart for Infra</)
})

test('A running piece says what its agent is doing in one line, with the Work box below it', () => {
  const piece = (id, state) => ({ id, letter: id.toUpperCase(), label: `Job ${id}`, text: `Job ${id}`, lanes: '', state, status: state === 'run' ? 'Running' : 'Done', hold: false, report: '', error: '' })
  const line = { ...state().line, phase: 'work', forking: true, current: null, pieces: [piece('a', 'run'), piece('b', 'done')], steps: [] }
  const doing = { a: { act: 'Run the <tests>', at: Date.now() - 180_000 }, b: { act: 'Old news', at: 1 } }
  const html = checksView(state({ line, doing }), ctx())
  assert.match(html, /Job a.*class="piece-now"[^>]*><span>Run the &lt;tests&gt;<\/span><span data-ago="[^"]+">3m ago/s)
  assert.doesNotMatch(html, /Old news/)
  assert.ok(html.indexOf('piece-now') < html.indexOf('data-form="work"'))
})
