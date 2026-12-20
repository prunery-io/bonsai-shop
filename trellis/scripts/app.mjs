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
import { dropStep, featureOf, featureView, nextValue } from '../hooks/line.mjs'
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

let n = 0
const id = () => `s${++n}`
const step = (label, text, state = 'next', extra = {}) => ({
  id: id(), label, text, sub: text, command: text.startsWith('/') ? text.split(' ')[0] : null,
  state, hold: false, piece: null, feature: featureView({ text }), blanks: [], canMoveUp: false, canMoveDown: false, ...extra,
})
const piece = (pid, letter, label, text, lanes, state, status, extra = {}) => ({ id: pid, letter, label, text, lanes, state, status, hold: false, report: '', error: '', ...extra })

const kits = [
  {
    id: 'code', label: 'Code', about: 'Passes, gates, review and proof for any repo', source: 'org', sourceLabel: 'Built in',
    file: '~/.claude/plugins/trellis/toolkits/code.json', checks: ['acceptance', 'housekeeping', 'accessibility', 'security', 'durability', 'gates', 'review', 'montage'],
    moves: [
      { id: 'suggested', label: 'Passes', text: '/trellis suggested', command: '/trellis', blanks: [] },
      { id: 'acceptance', label: 'Acceptance pass', text: '/shears:simon-cowell', command: '/shears:simon-cowell', blanks: [] },
      { id: 'housekeeping', label: 'Housekeeping pass', text: '/shears:housekeeping', command: '/shears:housekeeping', blanks: [] },
      { id: 'accessibility', label: 'Accessibility pass', text: '/shears:helen-keller', command: '/shears:helen-keller', blanks: [] },
      { id: 'security', label: 'Security pass', text: '/shears:paul-blart', command: '/shears:paul-blart', blanks: [] },
      { id: 'durability', label: 'Durability pass', text: '/shears:gordon-ramsay', command: '/shears:gordon-ramsay', blanks: [] },
      { id: 'tone', label: 'Tone pass', text: '/shears:tone {what to tone}', command: '/shears:tone', blanks: ['what to tone'] },
      { id: 'gates', label: 'Run the gates', text: 'Run lint, the tests, and the production build. Report failures only, with the file and line, then fix what you can and rerun.', command: null, blanks: [] },
      { id: 'review', label: 'Review my diff', text: '/code-review', command: '/code-review', blanks: [] },
      { id: 'qa', label: 'QA checklist', text: 'Write a QA checklist for this change that a tester can run without reading the code.', command: null, blanks: [] },
      { id: 'simplify', label: 'Simplify', text: '/simplify', command: '/simplify', blanks: [] },
      { id: 'montage', label: 'Montage', text: '/trellis:montage', command: '/trellis:montage', blanks: [] },
      { id: 'explain', label: 'Explain', text: 'Explain how {thing} works in this repo.', command: null, blanks: ['thing'] },
      { id: 'fix', label: 'Fix', text: 'Fix this: {problem}. Find the cause before changing anything, then run the gates.', command: null, blanks: ['problem'] },
      { id: 'branch', label: 'New branch', text: "Create a branch for the work at hand and switch to it. Name it after the work: short, lowercase, words joined by hyphens, following the repo's own branch naming when it has one. Uncommitted changes come along.", command: null, blanks: [] },
      { id: 'sync', label: 'Sync', text: "Bring this branch up to date with its base branch: fetch, then rebase onto the base, or merge it in if this branch is already pushed and others use it. When files conflict, stop and name them rather than guessing at a resolution.", command: null, blanks: [] },
      { id: 'commit', label: 'Commit', text: "Commit this work. Stage only the files it changed, and leave out unrelated changes and anything that looks like a secret or local config. Write the message in the repo's own commit style or VOICE.md when it has one, else with /shears:tone brief: a short subject that says what changed, then why when it isn't obvious. No AI attribution or co-author lines unless the repo asks for them.", command: null, blanks: [], pause: true },
      { id: 'push', label: 'Push', text: "Push this branch to its remote, setting the upstream when it has none. Never force-push. When the push is rejected, say why and stop.", command: null, blanks: [], pause: true },
      { id: 'pr', label: 'Open PR', text: "Open a pull request for this branch with gh pr create. The title says what changed; the body says what changed and why, then how to check it. Open it as a draft when the work isn't finished. When gh isn't installed or the remote isn't on GitHub, say so and stop.", command: null, blanks: [], pause: true },
      { id: 'pr-status', label: 'PR status', text: "Report on this branch's pull request with gh pr view and gh pr checks: whether checks pass, where reviews stand, and whether it can merge. Name each failing check. When there's no pull request or no gh, say so.", command: null, blanks: [] },
    ],
  },
  {
    id: 'docs', label: 'Docs', about: 'Prose that ships', source: 'mine', sourceLabel: 'Personal',
    file: '~/.claude/trellis/toolkits/docs.json', checks: ['slop'],
    moves: [
      { id: 'slop', label: 'Stop slop', text: '/shears:stop-slop', command: '/shears:stop-slop', blanks: [] },
      { id: 'stance', label: 'Stance', text: '/shears:stance', command: '/shears:stance', blanks: [] },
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

// The work split three ways: A runs, B shares A's lane and waits, C stopped where it was told to
let line = {
  phase: 'work', waiting: null, ending: false, max: 16, piecesMax: 4, current: null, forking: true,
  pieces: [
    piece('pa', 'A', 'Sync retry fix', 'Retry the sync twice before it gives up, with backoff', 'Backend', 'run', 'Running'),
    piece('pb', 'B', 'Export to CSV', 'Add a CSV export to the deals list', 'Backend', 'next', 'Waits on A'),
    piece('pc', 'C', 'Settings spacing', 'Tighten the spacing on the settings page to the 8px grid', 'UX, Frontend', 'held', 'Waiting on you', { report: 'Spacing is on the grid in Settings.tsx and settings.css. Paused before the accessibility pass.' }),
  ],
  steps: [
    step('Durability pass', '/shears:gordon-ramsay', 'run', { piece: 'pa' }),
    step('Security pass', '/shears:paul-blart', 'next', { piece: 'pb' }),
    step('Accessibility pass', '/shears:helen-keller', 'next', { piece: 'pc', hold: true }),
    step('Run the gates', kits[0].moves.find(m => m.id === 'gates').text, 'next'),
    step('Fix', 'Fix this: {problem}. Find the cause before changing anything, then run the gates.', 'next', { blanks: ['problem'] }),
    step('Montage', '/trellis:montage', 'next', { hold: true }),
  ],
}
const main = () => line.steps.filter(s => !s.piece)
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
  const cur = main().find(s => s.state === 'run') || main().find(s => s.state === 'next')
  const pos = cur ? main().indexOf(cur) + 1 : total
  if (line.phase === 'work') return { stage: 'Work', note: total ? `${total} check${total === 1 ? '' : 's'} after the work` : 'No checks lined up', tone: 'neutral', action: 'done', pageAction: total ? 'start' : null, actionLabel: 'Done', pageLabel: total ? 'Start now' : null }
  if (line.phase === 'done') return { stage: 'Done', note: `${total} completed`, tone: 'success', action: null, pageAction: 'again', actionLabel: null, pageLabel: 'Run again' }
  if (line.waiting === 'open') return { stage: `Check ${pos} of ${total}`, note: `${cur.label} is waiting to be marked done`, tone: 'warning', action: 'next', pageAction: 'next', actionLabel: 'Next check', pageLabel: 'Next check' }
  if (line.waiting === 'you') return { stage: `Check ${pos} of ${total}`, note: `Paused before ${cur.label}`, tone: 'warning', action: 'continue', pageAction: 'continue', actionLabel: 'Continue', pageLabel: 'Continue' }
  return { stage: `Check ${pos} of ${total}`, note: cur ? cur.label : '', tone: 'info', action: null, pageAction: null, actionLabel: null, pageLabel: null }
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

function publish() {
  line.current = line.steps.find(s => s.state === 'run')?.id || null
  line.key = keyOf()
  line.steps.forEach((s, i) => {
    s.canMoveUp = s.state === 'next' && line.steps[i - 1]?.state === 'next' && line.steps[i - 1].piece === s.piece
    s.canMoveDown = s.state === 'next' && line.steps[i + 1]?.state === 'next' && line.steps[i + 1].piece === s.piece
  })
  const failed = montage.frames.filter(f => !f.ok).length
  const state = {
    explain: EXPLAIN,
    v: 1, at: { repo: 'orchard', branch: 'fix/login-redirect' }, busy, notice, jobs, summary: summary(), line, kits, skills, kinds, lanes: rules.lanes.map(l => ({ id: l.id, label: l.label })), steps: stepsNow(), mySkills: MY_SKILLS, tones: tonesNow(), catches: CATCHES,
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

// Runs the next check after a beat, so the page can be watched moving
function advance() {
  // The main line waits while pieces run
  if (line.forking) return publish()
  const run = main().find(s => s.state === 'run')
  if (run) run.state = 'done'
  const next = main().find(s => s.state === 'next')
  if (!next) {
    line.phase = 'done'
    busy = false
    return publish()
  }
  if (next.hold) {
    line.waiting = 'you'
    busy = false
    return publish()
  }
  next.state = 'run'
  busy = true
  publish()
}

// The shipped hover card catalog, indexed against the sample toolkits the way the mod does
const EXPLAIN = explainIndex(parseExplain(JSON.parse(readFileSync(new URL('../library/explain.json', import.meta.url), 'utf8'))), kits)
const moveOf = a => kits.find(k => k.id === a.kit)?.moves.find(m => m.id === a.move) || null

function addCheck(label, text, pieceId = null, hold = false) {
  const blanks = [...text.matchAll(/\{([a-z][a-z0-9 ]*)\}/gi)].map(m => m[1])
  const made = step(label, text, 'next', { blanks, piece: pieceId, hold })
  const at = pieceId ? line.steps.map(x => x.piece).lastIndexOf(pieceId) : -1
  if (at >= 0) line.steps.splice(at + 1, 0, made)
  else line.steps.push(made)
  if (line.phase === 'done') line.phase = 'checks'
  say(`${label} added as a check`, 'success')
}

function act(a) {
  const s = line.steps.find(x => x.id === a.id)
  // The mod drops a press made against an older line; the demo does the same
  if (['act', 'pause', 'skip'].includes(a.type) && a.lineKey && a.lineKey !== keyOf()) return publish()
  switch (a.type) {
    case 'add': addCheck(String(a.text || '').slice(0, 48), String(a.text || ''), a.piece || null); break
    case 'addMove': {
      const move = moveOf(a)
      if (move) addCheck(move.label, move.text, a.piece || null, Boolean(move.pause))
      break
    }
    case 'remove': line.steps = line.steps.filter(x => x.id !== a.id); break
    case 'hold': if (s) s.hold = !s.hold; break
    case 'feature': {
      const f = s && featureOf(s)
      if (f) s.feature = featureView({ text: s.text, opts: { [f.id]: nextValue(f, s.feature.value) } })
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
      say('Sent', 'success')
      break
    }
    case 'move': {
      const at = line.steps.indexOf(s)
      const to = at + (a.by < 0 ? -1 : 1)
      if (s && line.steps[to]) [line.steps[at], line.steps[to]] = [line.steps[to], line.steps[at]]
      break
    }
    case 'drop': line = dropStep(line, a.id, a.piece || null, a.before || null); break
    case 'fill': if (s) { s.blanks = s.blanks.filter(b => b !== a.blank); s.sub = s.sub.replace(`{${a.blank}}`, a.value) } break
    case 'pause': line.waiting = 'you'; break
    case 'skip': {
      const run = line.steps.find(x => x.state === 'run')
      if (run) run.state = 'skipped'
      setTimeout(advance, 600)
      break
    }
    case 'act':
      if (line.forking && a.action === 'continue') line.pieces.filter(p => p.state === 'held').forEach(p => Object.assign(p, { state: 'run', status: 'Running' }))
      else if (a.action === 'done') { line.phase = 'checks'; setTimeout(advance, 600) }
      else if (a.action === 'again') { line.steps.forEach(x => (x.state = 'next')); line.phase = 'checks'; setTimeout(advance, 600) }
      else { line.waiting = null; line.steps.filter(x => x.state === 'next').forEach(x => (x.hold = false)); setTimeout(advance, 600) }
      break
    case 'clear': line = { ...line, steps: [], pieces: [], forking: false, phase: 'work', waiting: null }; break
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
      if (t) line.steps.push(step(`${t.label} pass`, `/shears:tone ${t.id}${a.stitch ? ' stitch' : ''}`, 'next'))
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
