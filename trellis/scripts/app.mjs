// `npm run app`: the app on a sample session, no Claude needed. It runs ui/server.mjs the way the mod
// does and plays the mod's part with a small fake line, so the pages can be looked at and clicked
// through. Nothing here touches a real session, toolkit or montage.

import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { request } from 'node:http'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ROLES } from '../hooks/step-files.mjs'
import { kindLabel } from '../hooks/montage-files.mjs'
import { parseLanes } from '../hooks/lanes.mjs'
import { KINDS, indexSkills } from '../hooks/skill-files.mjs'
import { retext, workStarted, blankLine, dropStep, featureOf, findingsOf, fixAndRecheck, insertStep, isBoundary, makeStep, nextValue, patchStep, runAnyway, stepFromMove, stepsView, workView } from '../hooks/line.mjs'
import { saidIn } from '../hooks/doing.mjs'
import { kitFromJson } from '../hooks/kit-files.mjs'
import { CATCHES, blockDelete, cleanTone, planSave, resolveTones } from '../hooks/tone-files.mjs'
import { explainIndex, parseExplain } from '../hooks/explain.mjs'

const SERVER = fileURLToPath(new URL('../ui/server.mjs', import.meta.url))
const token = randomBytes(24).toString('hex')
// The sample screenshots, as scratch the server serves the way it serves real captures
const SCRATCH = mkdtempSync(join(tmpdir(), 'trellis-demo-'))
const SHOTS = 'M-4-demo'
mkdirSync(join(SCRATCH, SHOTS))
for (const n of ['01', '02', '03']) copyFileSync(fileURLToPath(new URL(`./demo-shots/${n}.jpg`, import.meta.url)), join(SCRATCH, SHOTS, `${n}.jpg`))
const child = spawn(process.execPath, [SERVER, '--token', token, '--scratch', SCRATCH], { stdio: ['ignore', 'pipe', 'inherit'] })
let port = 0

const piece = (pid, letter, label, text, lanes, state, status, extra = {}) => ({ id: pid, letter, label, text, lanes, state, status, hold: false, report: '', error: '', ...extra })

// The real Code toolkit, as the toolkits slice hands it to the page
const codeKit = kitFromJson(JSON.parse(readFileSync(fileURLToPath(new URL('../toolkits/code.json', import.meta.url)), 'utf8')), 'org', '~/.claude/plugins/trellis/toolkits/code.json')
const kits = [
  { ...codeKit, sourceLabel: 'Built in', moves: codeKit.moves.map(m => ({ ...m, group: m.group || '', kind: m.kind || 'check', at: m.at || '', wants: m.wants || [] })) },
  {
    id: 'docs', label: 'Docs', about: 'Prose that ships', source: 'mine', sourceLabel: 'Personal',
    file: '~/.claude/trellis/toolkits/docs.json', checks: ['slop'],
    moves: [
      { id: 'slop', label: 'Stop slop', text: '/shears:stop-slop', command: '/shears:stop-slop', blanks: [], group: 'Writing' },
      { id: 'stance', label: 'Stance', text: '/shears:stance', command: '/shears:stance', blanks: [], group: 'Writing' },
      { id: 'social', label: 'Social post', text: 'Draft a social post about {what}.', command: null, blanks: ['what'], group: 'Socials' },
      { id: 'feed', icon: '📣', label: 'Check the feed', text: 'Check the feed content for anything stale or off-voice.', command: null, blanks: [], group: 'Socials' },
    ],
  },
]

const skillList = [
  { name: 'paul-blart', description: 'paul blart security patrol on the uncommitted work', source: 'user' },
  { name: 'api-review', description: 'Reviews API changes for auth, input checks and breaking changes', source: 'user' },
  { name: 'shears:helen-keller', description: 'Accessibility pass on the uncommitted work or a whole branch', source: 'shears', plugin: 'shears' },
  { name: 'shears:paul-blart', description: 'Security pass on the uncommitted work or a whole branch', source: 'shears', plugin: 'shears' },
  { name: 'loop', description: 'Run a prompt or slash command on a recurring interval', source: 'builtin' },
  { name: 'code-review', description: 'Review the current diff for correctness bugs', source: 'builtin' },
  { name: 'gordon-ramsay', description: 'Dinner-rush pass on the uncommitted work', source: 'user' },
  { name: 'helen-keller', description: 'Accessibility pass on the uncommitted work', source: 'user' },
  { name: 'security-review', description: 'Security review of the pending changes', source: 'builtin' },
  { name: 'simplify', description: 'Review the changed code for reuse and simplification, then fix', source: 'builtin' },
  { name: 'stop-slop', description: 'Enforce the phrase and sentence rules that make prose read synthetic', source: 'user' },
]
const skills = indexSkills(skillList)
const kinds = KINDS.map(k => ({ id: k.id, label: k.label }))


// The demo screenshots' size, and a found spot or two for the scrub to start from
const DEMO_SIZE = { w: 1200, h: 700 }
const DEMO_COVER = [{ x: 0.62, y: 0.06, w: 0.22, h: 0.05 }, { x: 0.08, y: 0.42, w: 0.3, h: 0.05 }]

const montage = {
  key: 'M-4', title: 'Login keeps the redirect', repo: 'orchard', branch: 'fix/login-redirect',
  at: new Date(Date.now() - 3_600_000).toISOString(), updatedAt: new Date(Date.now() - 900_000).toISOString(),
  pdf: false,
  scrubbed: false,
  frames: [
    { id: 'f1', kind: 'shot', ref: '', caption: 'Opening a deep link while signed out keeps the return path on the sign-in page', ok: true, detail: '', image: '01.jpg', url: 'https://portal.test/login?return=/deals/4821?tab=notes', check: { ok: true, note: 'Sign-in form showing return path /deals/4821?tab=notes' } },
    { id: 'f2', kind: 'shot', ref: '', caption: 'Signing in lands back on the deal, on the Notes tab', ok: true, detail: '', image: '02.jpg', url: 'https://portal.test/deals/4821?tab=notes', check: { ok: true, note: 'Acme Q3 renewal deal page with the Notes tab selected' } },
    { id: 'f3', kind: 'shot', ref: '', caption: 'An expired session keeps the query string on the way back', ok: false, detail: '', image: '03.jpg', url: 'https://portal.test/login?return=/deals/4821', check: { ok: false, note: 'Return path shows /deals/4821 with no query string' } },
    { id: 'f4', kind: 'commit', ref: 'a41c9e2', caption: 'The redirect target survives the SSO round trip instead of falling back to the dashboard', ok: true, detail: 'a41c9e2 Login keeps the redirect through SSO' },
    { id: 'f5', kind: 'note', ref: '', caption: 'Unit and e2e suites pass: 412 tests, build clean', ok: true, detail: '' },
  ].map(f => ({ ...f, flag: { on: false, note: '' }, ...(f.image ? { size: DEMO_SIZE, cover: DEMO_COVER.map(b => ({ ...b })) } : {}) })),
}

// A slow job the page can watch, as the PDF job runs in the mod
function fakeJob(label, steps, done) {
  const id = `j${Date.now()}`
  jobs = [...jobs.filter(j => j.state === 'running'), { id, kind: 'montage', label, state: 'running', done: 0, total: steps.length, note: steps[0] }]
  const tick = i => {
    const job = jobs.find(j => j.id === id)
    if (!job || job.state !== 'running') return
    if (i === steps.length) {
      Object.assign(job, { state: 'done', done: steps.length, note: done() })
    } else Object.assign(job, { done: i, note: steps[i] })
    publish()
    if (i < steps.length) setTimeout(() => tick(i + 1), 1200)
  }
  tick(0)
}

// Durability is run by a skill of the person's, Backend security goes to their API reviewer, and they
// have a /security of their own that the page offers
const MY_SKILLS = ['api-review', 'durability-check', 'release-notes', 'security']
const byLane = { security: { backend: 'api-review' } }
const used = { durability: 'durability-check' }

// The real built-in tones from shears beside this plugin, and two of the person's own
const TONES_DIR = fileURLToPath(new URL('../../shears/skills/tone/tones/', import.meta.url))
const builtInTones = new Map(existsSync(TONES_DIR) ? readdirSync(TONES_DIR).filter(f => f.endsWith('.json')).map(f => [f.slice(0, -5), cleanTone(JSON.parse(readFileSync(join(TONES_DIR, f), 'utf8')))]) : [])
const myTones = new Map([['release-notes', cleanTone({
  label: 'Release notes', about: 'Release notes for people who use the product', from: 'brief',
  voice: { reader: 'Uses the product every day and never sees the code' }, rules: ['One line per change', 'No ticket numbers'],
})], ['sales-voice', cleanTone({
  label: 'Sales voice', about: 'Notes to the sales team, where pipeline talk is the point', from: 'deslop', allow: ['sales'], words: ['pipeline', 'upsell'],
})]])
const tonesNow = () => resolveTones(builtInTones, myTones)

function saveTone(id, ask) {
  try {
    const plan = planSave(builtInTones, myTones, ask)
    myTones.set(plan.id, plan.own)
    say(`Saved ${tonesNow().find(t => t.id === plan.id).label}`, 'success')
    setTimeout(publish, 0)
    return { id, ok: true, value: { id: plan.id } }
  } catch (err) {
    return { id, ok: false, error: err.message }
  }
}

function stepsNow() {
  return ROLES.map(role => {
    const name = role.name
    const use = used[name] || null
    return {
      name, description: role.description, skill: role.skill, ready: name !== 'durability', state: use ? 'assigned' : 'stock', use,
      match: MY_SKILLS.includes(name) && use !== name ? name : null,
      byLane: byLane[name] || {},
      lanes: Object.entries(byLane[name] || {}).map(([id, skill]) => ({ id, label: labels([id]), skill })),
      offers: skills.filter(k => k.role === name && MY_SKILLS.includes(k.name)).flatMap(k => k.lanes.filter(l => !(byLane[name] || {})[l]).map(l => ({ skill: k.name, lane: l, label: labels([l]) }))),
    }
  })
}

// The real lanes
const rules = parseLanes(JSON.parse(readFileSync(fileURLToPath(new URL('../lanes/lanes.json', import.meta.url)), 'utf8')))
const labels = ids => ids.map(id => rules.lanes.find(l => l.id === id)?.label || id).join(', ')

// A line already moving: a worktree made before the work, the work running, then its passes and the
// gates in front of Commit, Push straight after, and the montage in front of the PR
const fromKit = (id, extra = {}) => {
  const st = stepFromMove(kits[0].moves.find(m => m.id === id))
  return { ...st, ...extra }
}
let line = {
  ...blankLine(),
  work: { text: 'Retry the sync twice before it gives up, with backoff' },
  steps: [
    fromKit('worktree', { state: 'done' }),
    fromKit('housekeeping'),
    fromKit('gates'),
    fromKit('security'),
    fromKit('commit'),
    fromKit('push'),
    fromKit('montage'),
    fromKit('pr'),
  ],
}
// What each check finds the first time it runs, so the sample shows a finding and its fix
const SCRIPT = {
  'Housekeeping pass': { found: false, note: 'Removed 2 stray logs' },
  'Run the gates': { found: false, note: 'Lint, 73 tests and the build clean' },
  'Security pass': { found: true, note: 'The retry logs the request body, token included, in sync/retry.ts:58' },
}
const ran = new Set()
const main = () => line.steps.filter(s => !s.piece)
const upNext = () => main().find(s => s.state === 'next')
let busy = true
let jobs = []
let notice = null
let noticeId = 0

const say = (text, tone = 'neutral') => (notice = { id: ++noticeId, text, tone })

function summary() {
  if (line.forking) {
    const count = st => line.pieces.filter(p => p.state === st).length
    const note = [`${line.pieces.length} pieces`, count('run') && `${count('run')} running`, count('next') && `${count('next')} waiting`, count('held') && `${count('held')} held`, count('done') && `${count('done')} in`].filter(Boolean).join(' · ')
    if (count('held')) return { stage: 'Pieces', note, tone: 'warning', action: 'continue', pageAction: 'continue', actionLabel: 'Continue', pageLabel: 'Continue' }
    return { stage: 'Pieces', note, tone: 'info', action: null, pageAction: null, actionLabel: null, pageLabel: null }
  }
  const total = main().length
  const cur = main().find(s => s.state === 'run') || upNext()
  const pos = cur ? main().indexOf(cur) + 1 : total
  const after = main().filter(s => s.state === 'next' && !s.before).length
  if (line.phase === 'work') return { stage: 'Work', note: busy ? `Claude is on it. ${after} waiting after` : `${after} waiting after the work`, tone: busy ? 'info' : 'neutral', action: 'done', pageAction: null, actionLabel: 'Done', pageLabel: null }
  if (line.phase === 'done') return { stage: 'Done', note: `${total} completed`, tone: 'success', action: null, pageAction: 'again', actionLabel: null, pageLabel: 'Run again' }
  if (line.waiting === 'found') {
    const found = findingsOf(line, cur.id)
    return { stage: `${found[0].label} found ${found.length > 1 ? `${found.length} problems` : 'a problem'}`, note: `${cur.label} waits for a fix, or for you`, tone: 'critical', action: 'fix', pageAction: 'fix', actionLabel: 'Fix and recheck', pageLabel: 'Fix and recheck', also: 'anyway', alsoLabel: 'Run anyway' }
  }
  if (line.waiting === 'you') return { stage: `Step ${pos} of ${total}`, note: `Paused before ${cur.label}`, tone: 'warning', action: 'continue', pageAction: 'continue', actionLabel: 'Continue', pageLabel: 'Continue' }
  return { stage: `Step ${pos} of ${total}`, note: cur ? cur.label : '', tone: 'info', action: null, pageAction: null, actionLabel: null, pageLabel: null }
}

function keyOf() {
  const run = line.steps.find(s => s.state === 'run')
  const next = line.steps.find(s => s.state === 'next')
  return [line.phase, line.waiting || '', line.ending ? 'ending' : '', run?.id || '', next?.id || ''].join(':')
}

function toServer(path, body) {
  const req = request({ host: '127.0.0.1', port, path, method: 'POST', headers: { 'x-trellis-token': token, 'content-type': 'application/json' } })
  req.on('error', () => {})
  req.end(JSON.stringify(body))
}

function answer(id, ask) {
  const kit = kits.find(k => k.id === ask.kit)
  if (ask.type === 'toneSave') {
    setTimeout(() => toServer('/api/reply', saveTone(id, ask)), 300)
  } else if (ask.type === 'kitFile' && kit) {
    const file = { id: kit.id, label: kit.label, about: kit.about, moves: kit.moves.map(m => ({ id: m.id, label: m.label, run: m.text })), checks: kit.checks }
    setTimeout(() => toServer('/api/reply', { id, ok: true, value: { file: kit.file, text: `${JSON.stringify(file, null, 2)}\n` } }), 400)
  } else {
    toServer('/api/reply', { id, ok: false, error: `Nothing answers ${ask.type}` })
  }
}

// The pergola's lanes, each a line of its own. A press on one swaps it in as the line for a moment, so
// it runs the same code as this session's
const DUE = [{ id: 'security', why: 'Due · Backend changed' }, { id: 'durability', why: 'Due · Backend changed' }]
const sampleLane = (id, title, folder, steps, more = {}) => ({
  id, title, folder, away: false, desktopId: `local_${id}`, status: 'idle', waitingFor: '', busy: false, ...more,
  own: { ...blankLine(), phase: 'checks', work: { text: title }, steps, ...more.own },
})
const lanes = [
  sampleLane('timer', 'Sleep timer', 'music-app', [fromKit('security', { state: 'done', verdict: { found: true, note: 'The timer keeps running after sign out, in Player.swift:88', anyway: false } }), fromKit('commit')], { where: 'desktop', own: { waiting: 'found' }, win: 'Music stops when the timer ends, even signed out', said: { note: 'Sign out clears the player before the timer. I would stop the timer first. OK?', needs: true, at: Date.now() - 120_000 }, track: { state: 'iffy', why: 'You asked about sign out' } }),
  sampleLane('blur', 'Blur names in screenshots', 'capture', [fromKit('housekeeping', { state: 'done' }), fromKit('security', { state: 'run' }), fromKit('commit')], {
    where: 'terminal', busy: true, status: 'working', doing: { main: { act: 'Check what crash reports send', at: Date.now() - 40_000 } },
    updates: [
      [1, 'Security is half way through'],
      [4, 'The blur covers every place a name shows\nThe picker and the share sheet both hide them\nIt holds up at 3x zoom\nExports still take under a second'],
      [9, 'Snag: Names could still be read at 3x zoom\nThe blur was one size, so a big screen showed through it'],
      [13, 'Share sheet is fixed'],
      [18, 'Reading how the share sheet draws a name'],
      [26, 'Shipped: Screenshots get a blur switch\nIt starts on for everybody\nOld screenshots keep the way they looked'],
    ].map(([min, text]) => ({ ...saidIn(text), at: Date.now() - min * 60_000, piece: '' })),
    win: 'No name is readable in a shared screenshot', track: { state: 'on', why: 'Every place a name shows is covered' },
  }),
  sampleLane('import', 'Faster imports', 'helpdesk', [{ ...fromKit('worktree', { state: 'skipped', verdict: { found: false, note: 'Existing worktree used, ../faster-imports', anyway: false } }), before: true }, { ...fromKit('sync', { state: 'skipped', verdict: { found: false, note: 'You skipped it', anyway: false } }), before: true }, fromKit('security'), fromKit('commit')], {
    where: 'terminal', doing: { pa: { act: 'Check the import page, then run every test, the linter and the release build again', at: Date.now() - 240_000 } }, updates: [{ ...saidIn('The reader streams now. Memory stays flat on the big file.'), at: Date.now() - 600_000, piece: 'Stream the CSV reader' }],
    win: 'A huge file imports without freezing the page', track: { state: 'updated', why: 'It has to work for big files' },
    own: { phase: 'work', work: null, forking: true, pieces: [piece('pa', 'A', 'Stream the CSV reader', 'Stream the CSV reader', '', 'run', 'Running'), piece('pb', 'B', 'Progress bar on the import page', 'Progress bar on the import page', '', 'done', 'Done', { report: 'The bar follows the row count, and says when it is done.' })] },
  }),
  sampleLane('search', 'Search is slow', 'store-api', [], { where: 'terminal', desktopId: null, handoff: '~/.claude/trellis/handoffs/store-api-search.md', win: 'Results in under a second', own: { phase: 'work' } }),
]
const openSessions = [{ id: 'icon', title: 'App icon', folder: 'mobile', where: 'desktop' }, { id: 'tickets', title: 'Ticket search', folder: 'helpdesk', where: 'terminal' }]

function onLane(id, run) {
  const lane = lanes.find(l => l.id === id)
  if (!lane) return null
  const mine = [line, busy, notice]
  ;[line, busy, notice] = [lane.own, lane.busy, lane.notice ?? null]
  const out = run()
  ;[lane.own, lane.busy, lane.notice] = [line, busy, notice]
  ;[line, busy, notice] = mine
  return out
}

function pergolaNow() {
  return {
    max: 4,
    noteMax: 600,
    lanes: lanes.map(({ own, ...l }) => ({ ...l, line: onLane(l.id, () => ({ doing: l.doing, updates: l.updates ?? [], summary: summary(), line: viewNow(), busy, notice, kits, due: DUE })) })),
    open: openSessions,
  }
}

function viewNow() {
  return {
    phase: line.phase, waiting: line.waiting, ending: false, max: 16, piecesMax: 4, forking: line.forking,
    current: line.steps.find(s => s.state === 'run')?.id || null, key: keyOf(),
    pieces: line.pieces, work: workView(line), steps: stepsView(line),
  }
}

// The lane whose line is swapped in right now, so a step it starts also ends on it
let laneNow = null
function asLane(id, run) {
  laneNow = id
  onLane(id, run)
  laneNow = null
  publish()
}
function later(ms) {
  const id = laneNow
  setTimeout(() => (id ? asLane(id, advance) : advance()), ms)
}

function publish() {
  // A lane's press draws once, with every other lane, when it's done
  if (laneNow) return
  const failed = montage.frames.filter(f => !f.ok).length
  const state = {
    explain: EXPLAIN,
    v: 1, at: { repo: 'orchard', place: 'orchard', branch: 'fix/login-redirect' }, busy, notice, jobs, summary: summary(), line: viewNow(), kits, pergola: pergolaNow(),
    doing: Object.fromEntries(line.pieces.filter(p => p.state === 'run').map(p => [p.id, { act: 'Run the cart tests', at: Date.now() - 120_000 }])),
    due: DUE, skills, kinds, lanes: rules.lanes.map(l => ({ id: l.id, label: l.label })), steps: stepsNow(), mySkills: MY_SKILLS, tones: tonesNow(), catches: CATCHES,
    montage: {
      list: [{ key: montage.key, title: montage.title, branch: montage.branch, updatedAt: montage.updatedAt, frames: montage.frames.length }],
      storage: montage.pdf ? '' : '1 capture · 0.1 MB',
      picked: {
        ...montage, failed, flagged: montage.frames.filter(f => f.flag.on).length, canScrub: !montage.pdf, unread: 0,
        frames: montage.frames.map(f => ({
          ...f, kindLabel: kindLabel(f.kind),
          image: f.image && !montage.pdf ? `/api/shot/${SHOTS}/${f.image}` : null, imageGone: Boolean(f.image && montage.pdf),
        })),
      },
    },
  }
  toServer('/api/state', state)
}

// Runs the next step after a beat, so the page can be watched moving. A check ends with its verdict;
// a move held by what its checks found waits for Fix and recheck or Run anyway
function advance() {
  if (line.forking || line.phase === 'work') return publish()
  const run = main().find(s => s.state === 'run')
  if (run) {
    const scripted = SCRIPT[run.label]
    const verdict = run.kind === 'check' ? (scripted && !ran.has(run.label) ? scripted : { found: false, note: run.recheck ? 'Clean now' : '' }) : null
    ran.add(run.label)
    line = patchStep(line, run.id, { state: 'done', verdict: verdict && { ...verdict, anyway: false } })
  }
  const next = upNext()
  if (!next) {
    line.phase = 'done'
    busy = false
    return publish()
  }
  if (isBoundary(next) && findingsOf(line, next.id).length) {
    line.waiting = 'found'
    busy = false
    return publish()
  }
  if (next.hold && !line.go) {
    line.waiting = 'you'
    busy = false
    return publish()
  }
  line.go = false
  line = patchStep(line, next.id, { state: 'run' })
  busy = true
  publish()
  later(1400)
}

// The shipped hover card catalog, indexed against the sample toolkits the way the mod does
const EXPLAIN = explainIndex(parseExplain(JSON.parse(readFileSync(new URL('../library/explain.json', import.meta.url), 'utf8'))), kits)
const moveOf = a => kits.find(k => k.id === a.kit)?.moves.find(m => m.id === a.move) || null

// A step lands where it was put: before a waiting row, or at the end of its group
function addAt(made, a) {
  if (!made) return say('A check needs a prompt or a command', 'critical')
  const target = a.before ? line.steps.find(s => s.id === a.before) : null
  if ((target ? target.before : a.ahead ?? made.before) && workStarted(line)) return say('The work has already started, so nothing more goes ahead of it', 'critical')
  const at = a.before || a.ahead !== undefined
  line = at ? insertStep(line, made, a.before || null, { piece: a.piece || null, before: a.ahead }) : insertStep(line, made, null, { piece: a.piece || null })
  if (line.phase === 'done' && !made.before) line.phase = 'checks'
  say(`${made.label} added as a ${made.kind}`, 'success')
}

function act(a) {
  if (a.type === 'lane') return asLane(a.lane, () => act(a.act))
  const s = line.steps.find(x => x.id === a.id)
  // The mod drops a press made against an older line; the demo does the same
  if (['act', 'pause', 'skip'].includes(a.type) && a.lineKey && a.lineKey !== keyOf()) return publish()
  switch (a.type) {
    case 'laneAdd': {
      const s = openSessions.find(x => x.id === a.lane)
      if (s) lanes.push(sampleLane(s.id, s.title, s.folder, [], { own: { phase: 'work', work: null } }))
      openSessions.splice(openSessions.indexOf(s), 1)
      break
    }
    case 'laneName': {
      const lane = lanes.find(l => l.id === a.lane)
      if (lane && a.name) lane.title = a.name
      break
    }
    case 'laneDrop': {
      const [off] = lanes.splice(lanes.findIndex(l => l.id === a.lane), 1)
      openSessions.push({ id: off.id, title: off.title, folder: off.folder })
      break
    }
    case 'laneTend': {
      const l = lanes.find(x => x.id === a.lane)
      if (a.kind === 'handoff') l.isLeaving = true
      if (l.said) l.said.needs = false
      say(`Sent to ${l.title}`, 'success')
      break
    }
    case 'laneFresh': {
      const l = lanes.find(x => x.id === a.lane)
      Object.assign(l, { isStarting: true })
      setTimeout(() => { Object.assign(l, { isStarting: false, handoff: null, isLeaving: false, attach: 'b02943e9', status: 'working', busy: true }); publish() }, 2500)
      say(`A fresh lane is picking up ${l.title}`, 'success')
      break
    }
    case 'laneOpen': say(`Desktop would open ${lanes.find(l => l.id === a.lane)?.title}`, 'info'); break
    case 'add':
    case 'insert': addAt(makeStep({ text: String(a.text || ''), piece: a.piece || null, own: true }), a); break
    case 'addMove': {
      const move = moveOf(a)
      if (move) addAt({ ...stepFromMove(move), piece: a.piece || null }, a)
      break
    }
    case 'remove': line = { ...line, steps: line.steps.filter(x => x.id !== a.id) }; break
    case 'retext': {
      const next = retext(s, String(a.text || ''))
      if (next) line = { ...line, steps: line.steps.map(x => (x.id === s.id ? next : x)) }
      else say('That step has already run', 'critical')
      break
    }
    case 'hold': if (s) line = patchStep(line, s.id, { hold: !s.hold }); break
    case 'feature': {
      const f = s && featureOf(s)
      if (f) line = patchStep(line, s.id, { opts: { ...s.opts, [f.id]: nextValue(f, s.opts?.[f.id]) } })
      break
    }
    case 'pieceHold': { const p = line.pieces.find(x => x.id === a.id); if (p) p.hold = !p.hold; break }
    case 'pieceRemove': line.pieces = line.pieces.filter(x => x.id !== a.id); line.steps = line.steps.filter(x => x.piece !== a.id); line.forking = line.pieces.length > 0; break
    case 'pieceGo': { const p = line.pieces.find(x => x.id === a.id); if (p) Object.assign(p, { state: 'run', status: 'Running' }); break }
    case 'work': {
      const text = String(a.text || '')
      const laned = labels(Array.isArray(a.lanes) ? a.lanes : [])
      const addLane = () => {
        const letter = 'ABCD'[line.pieces.length]
        if (letter) line.pieces.push(piece(`p${letter.toLowerCase()}`, letter, text.slice(0, 48), text, laned, 'next', line.forking ? 'Starting' : 'Lined up'))
        return letter ? `Piece ${letter} added` : 'Work splits into 4 pieces at most'
      }
      if (a.how === 'lane') { say(addLane(), 'success'); break }
      if (line.pieces.length && !line.forking) {
        if (text) addLane()
        line.forking = true
        line.pieces.forEach(p => { if (p.state === 'next') Object.assign(p, { state: 'run', status: 'Running' }) })
        say('Lanes started', 'success')
        break
      }
      line = { ...line, work: { text }, phase: 'work' }
      busy = true
      say('Sent', 'success')
      break
    }
    case 'move': {
      const steps = line.steps.slice()
      const at = steps.indexOf(s)
      const to = at + (a.by < 0 ? -1 : 1)
      if (s && steps[to]) [steps[at], steps[to]] = [steps[to], steps[at]]
      line = { ...line, steps }
      break
    }
    case 'drop': line = dropStep(line, a.id, a.piece || null, a.before || null); break
    case 'fill': if (s) line = patchStep(line, s.id, { fills: { ...s.fills, [a.blank]: String(a.value || '') } }); break
    case 'pause': line.waiting = 'you'; break
    case 'skip': {
      const run = line.steps.find(x => x.state === 'run')
      if (run) line = patchStep(line, run.id, { state: 'skipped' })
      later(600)
      break
    }
    case 'act':
      if (line.forking && a.action === 'continue') line.pieces.filter(p => p.state === 'held').forEach(p => Object.assign(p, { state: 'run', status: 'Running' }))
      else if (a.action === 'done') { line.phase = 'checks'; busy = true; later(600) }
      else if (a.action === 'again') { line = { ...line, steps: line.steps.map(x => (x.before ? x : { ...x, state: 'next', verdict: null, fixed: false })) }; ran.clear(); line.phase = 'checks'; later(600) }
      else if (a.action === 'fix' || a.action === 'anyway') {
        const move = upNext()
        line = { ...(a.action === 'fix' ? fixAndRecheck(line, move.id) : runAnyway(line, move.id)), waiting: null }
        busy = true
        later(600)
      } else { line.waiting = null; line.go = true; later(600) }
      break
    case 'clear': line = { ...blankLine(), work: line.work }; break
    case 'lineUp': say('Added 2 checks from Code', 'success'); break
    case 'runMove': say(moveOf(a) ? 'Sent' : 'That move is gone. Refresh the toolkit', moveOf(a) ? 'info' : 'critical'); break
    case 'tag': say(`/${a.skill} added to ${a.kit}`, 'success'); break
    case 'montageCreate': say('Claude is building the montage', 'info'); break
    case 'montagePrompt': say('Montage is in the prompt box', 'success'); break
    case 'stepUse': used[a.name] = a.skill; say(`The ${a.name} step runs your /${a.skill} now`, 'success'); break
    case 'stepLane': {
      byLane[a.name] = byLane[a.name] || {}
      if (a.skill) byLane[a.name][a.lane] = a.skill
      else delete byLane[a.name][a.lane]
      say(a.skill ? `The ${a.name} step runs your /${a.skill} for ${a.label || a.lane} work` : `The ${a.name} step runs as usual for ${a.label || a.lane} work`, 'success')
      break
    }
    case 'stepUnuse': delete used[a.name]; say(`The ${a.name} step runs shears again`, 'success'); break
    case 'refresh': break
    case 'toneApply': {
      const tone = tonesNow().find(t => t.id === a.tone)
      say(tone ? `Sent to Claude in the ${tone.label} tone` : 'That tone is gone. Refresh the page', tone ? 'info' : 'critical')
      break
    }
    case 'toneDelete': {
      const blocked = blockDelete(builtInTones, myTones, a.id)
      if (blocked) {
        say(blocked, 'critical')
        break
      }
      const label = tonesNow().find(t => t.id === a.id).label
      myTones.delete(a.id)
      say(builtInTones.has(a.id) ? `${label} is back to the built-in` : `Deleted ${label}`, 'success')
      break
    }
    case 'montageFlag': {
      const f = montage.frames.find(x => x.id === a.frame)
      if (f) f.flag = { on: a.on === true, note: String(a.note || '') }
      break
    }
    case 'montageFix': say('Sent the flagged steps to Claude', 'info'); break
    case 'toneAsk': say('Sent to Claude', 'info'); break
    case 'toneCheck': {
      const t = tonesNow().find(x => x.id === a.tone)
      if (t) line = insertStep(line, makeStep({ label: `${t.label} pass`, text: `/shears:tone ${t.id}${a.stitch ? ' stitch' : ''}` }))
      say(t ? `${t.label} pass added as a check` : 'That tone is gone. Refresh the page', t ? 'success' : 'critical')
      break
    }
    case 'montageScrub': fakeJob(montage.scrubbed ? 'Unscrubbing the montage' : 'Scrubbing the montage', ['Building the PDF'], () => { montage.scrubbed = !montage.scrubbed; return montage.scrubbed ? 'Scrubbed' : 'Unscrubbed' }); break
    case 'montageCover': {
      const f = montage.frames.find(x => x.id === a.frame)
      if (f && Array.isArray(a.boxes)) f.cover = a.boxes
      say('Scrub boxes saved', 'success')
      break
    }
    case 'montageAttach': fakeJob('Attaching the montage', ['Finding the pull request', 'Building the files', 'Posting to PR #318'], () => { montage.pdf = true; montage.attached = 'PR #318'; return 'Attached to PR #318' }); break
    case 'montagePdf':
      if (montage.pdf) say('Opened the PDF', 'info')
      else fakeJob('Building the montage PDF', ['Building the PDF'], () => { montage.pdf = true; return 'PDF ready' })
      break
    case 'montageGif': say('Opened the GIF', 'info'); break
    case 'scratchClear': say('Cleared finished captures', 'success'); break
    case 'jobCancel': {
      const job = jobs.find(j => j.id === a.id)
      if (job && job.state === 'running') Object.assign(job, { state: 'cancelled', note: 'Cancelled' })
      break
    }
    default: break
  }
  publish()
}

let pending = ''
child.stdout.setEncoding('utf8')
child.stdout.on('data', chunk => {
  pending += chunk
  let cut
  while ((cut = pending.indexOf('\n')) >= 0) {
    const message = JSON.parse(pending.slice(0, cut))
    pending = pending.slice(cut + 1)
    if (message.type === 'ready') {
      port = message.port
      publish()
      console.log(`Trellis app on a sample session:\n  http://127.0.0.1:${message.port}/checks?t=${token}`)
    }
    if (message.type === 'act') act(message.act)
    if (message.type === 'ask') answer(message.id, message.ask)
  }
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  child.kill()
  rmSync(SCRATCH, { recursive: true, force: true })
  process.exit(0)
})
// The review check finishes on its own after a bit, so the rail moves
setTimeout(advance, 6000)
