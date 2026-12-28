// What a person sets up, under `claude plugin test`: toolkits, steps, tones, the repo's settings and the commands
// for them, against a disk in a Map.
import { expect, mock, test } from 'claude-code/testing'

const MINE = '/home/test/.claude/trellis'
const CODE = '/plugin/toolkits/code.json'
const KIT = JSON.stringify({
  id: 'code', label: 'Code',
  moves: [
    { id: 'gates', label: 'Run the gates', run: 'Run lint.' },
    { id: 'review', label: 'Review my diff', run: '/code-review' },
    { id: 'security', label: 'Security pass', run: '/shears:paul-blart' },
  ],
  checks: ['gates'],
})
const LANES = JSON.stringify({ lanes: {
  frontend: { label: 'Frontend', suggests: [], types: ['.tsx'] },
  backend: { label: 'Backend', suggests: ['security'], types: ['.cs'] },
} })
const LIBRARY = JSON.stringify({ skills: [
  { name: 'shears:paul-blart', id: 'security', kind: 'skill', what: 'A security pass', pass: true, aliases: ['sec'] },
  { name: 'shears:gordon-ramsay', id: 'durability', kind: 'skill', what: 'A durability pass', pass: true },
] })
const SKILL_PROMPT = 'Make /{name} for {purpose}. Tag it into {toolkit} ({toolkit id}).'
const SHEARS = ['shears:paul-blart', 'shears:gordon-ramsay', 'shears:tone']
const PEER = JSON.stringify({ label: 'Peer', voice: {}, rules: ['No jargon'], stitch: false })

// A session on a disk, with the app open when the test asks for a page
function session(on, { files = {}, commands = SHEARS, dirty = [] as string[], checkouts = ['/repo'] } = {}) {
  const disk = new Map(Object.entries({
    [CODE]: KIT,
    '/plugin/lanes/lanes.json': LANES,
    '/plugin/library/skills.json': LIBRARY,
    '/plugin/prompts/bootstrap-skill.md': SKILL_PROMPT,
    '/home/test/.claude/plugins/cache/shop/shears/0.1.0/skills/tone/tones/peer.json': PEER,
    ...files,
  }))
  const s = { disk, commands, dirty, sent: [] as string[], ran: [] as string[], toasts: [] as string[], contexts: [] as string[], states: [] as any[], queue: [] as any[], wake: null as any, lags: [] as number[], isClosed: false }
  let surface = 'terminal'
  on('session.start', (_, e) => {
    surface = e.surface ?? surface
    return { cwd: e.cwd }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__trellis__${e.name}` } }))
  on('session.surfaces', () => ({ value: [surface] }))
  on('session.root', () => ({ value: '/repo' }))
  on('session.repo', () => ({ value: { root: '/repo', remote: null, internal: false, name: 'shop' } }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/test' : '' }))
  on('ui.log', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', (_, e) => {
    s.toasts.push(JSON.stringify(e))
    return { value: undefined }
  })
  on('command.list', async () => {
    await new Promise(resolve => setTimeout(resolve, s.lags.shift() ?? 0))
    return { value: s.commands.map(name => ({ name, description: '', source: 'user', isFullscreen: false, ...(name.includes(':') ? { source: 'plugin', plugin: name.split(':')[0] } : {}) })) }
  })
  on('process.run', (_, e) => {
    const dir = e.argv[e.argv.indexOf('-C') + 1] || ''
    const top = checkouts.find(c => dir === c || dir.startsWith(`${c}/`))
    const stdout = e.argv.includes('--show-toplevel') ? (top ? `${top}\n/repo/.git\n` : '') : e.argv.includes('status') ? s.dirty.map(p => ` M ${p}\0`).join('') : 'main\n'
    return { value: { exitCode: e.argv.includes('--show-toplevel') && !top ? 128 : 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  // The plugin's own files are read from wherever the test keeps the plugin
  const at = path => (String(path).includes('/.claude/') ? String(path) : String(path).replace(/^.*?(?=\/(toolkits|lanes|library|prompts)(\/|$))/, '/plugin'))
  const isDir = path => [...disk.keys()].some(k => k.startsWith(`${path}/`))
  on('fs.exists', (_, e) => ({ value: disk.has(at(e.path)) || isDir(at(e.path)) }))
  on('fs.stat', (_, e) => {
    if (!disk.has(at(e.path)) && !isDir(at(e.path))) throw new Error('nothing there')
    return { value: { kind: disk.has(at(e.path)) ? 'file' : 'dir', size: 1, mtimeMs: 0, isLink: false } }
  })
  // A disk takes a moment, which is what lets two presses cross
  const moment = () => new Promise(resolve => setTimeout(resolve, 4))
  on('fs.read', async (_, e) => {
    await moment()
    if (!disk.has(at(e.path))) throw new Error(`no file ${e.path}`)
    return { value: disk.get(at(e.path)) }
  })
  on('fs.write', async (_, e) => {
    await moment()
    disk.set(at(e.path), String(e.text))
    return { value: { isSet: true, version: 1 } }
  })
  on('fs.remove', (_, e) => {
    disk.delete(at(e.path))
    return { value: undefined }
  })
  on('fs.list', (_, e) => {
    const dir = `${at(e.path)}/`
    const names = new Set([...disk.keys()].filter(k => k.startsWith(dir)).map(k => k.slice(dir.length).split('/')[0]))
    return { value: [...names].map(name => ({ name, kind: disk.has(dir + name) ? 'file' : 'dir', size: 1, mtimeMs: 0, isLink: false })) }
  })
  on('prompt.submit', (_, e) => {
    s.sent.push(e.text)
    s.contexts.push((e.context ?? []).join('\n'))
    return { text: e.text }
  })
  on('command.run', (_, e) => {
    s.ran.push(`/${e.command} ${e.args}`.trim())
    return {}
  })
  on('tool.call', { tool: 'Edit' }, () => ({ result: 'ran Edit' }))
  on('process.spawn', async function* () {
    yield { stream: 'stdout', text: '{"type":"ready","port":4321,"token":"0123456789abcdef0123456789abcdef0123456789abcdef"}\n' }
    while (!s.isClosed) {
      while (s.queue.length) yield { stream: 'stdout', text: `${JSON.stringify({ type: 'act', act: s.queue.shift() })}\n` }
      if (!s.isClosed) await new Promise(resolve => (s.wake = resolve))
    }
    return { code: 0, signal: null }
  })
  on('http.fetch', (_, e) => {
    if (String(e.url).endsWith('/api/state')) s.states.push(JSON.parse(e.init.body))
    return { value: { status: 204, ok: true, headers: {}, text: '' } }
  })
  const clock = mock.clock(on)
  const settle = async () => {
    for (let i = 0; i < 14; i++) {
      await clock.settle()
      await new Promise(resolve => setTimeout(resolve, 8))
    }
  }
  return Object.assign(s, {
    last: () => s.states[s.states.length - 1],
    json: path => JSON.parse(disk.get(path) as string),
    settle,
    // Every press given goes out together, as fast fingers or two tabs would
    press: async (...acts) => {
      s.queue.push(...acts)
      s.wake?.()
      await settle()
    },
    close: () => {
      s.isClosed = true
      s.wake?.()
    },
  })
}

const OPEN = { cwd: '/repo', surface: 'desktop', isInteractive: true } as const
const ON = { options: { alwaysOn: true } }
const say = ($, args) => $.command.run({ command: 'trellis', args }).then(r => r.text)
const edit = file => ({ tool: 'Edit', file_path: file, old_string: 'a', new_string: 'b' })

test('The first toolkit is one with a starter set to add, and the library comes last', ON, async ($, on) => {
  const s = session(on)
  await $.session.start(OPEN)
  await s.settle()
  expect(s.last().kits.map(k => k.id)).toEqual(['code', 'library'])
  s.close()
})

test('Tagging needs a skill, takes a toolkit name of several words, and leaves the library alone', async ($, on) => {
  const s = session(on)
  await $.session.start(OPEN)
  expect(await say($, 'tag')).toContain('Name one skill')
  expect(s.disk.get(CODE)).toBe(KIT)
  expect(await say($, 'tag my-skill My New Kit')).toBe('/my-skill added to My New Kit (Personal)')
  expect(s.json(`${MINE}/toolkits/my-new-kit.json`).moves[0].run).toBe('/my-skill')
  expect(await say($, 'tag other my new kit')).toBe('/other added to My New Kit (Personal)')
  expect(await say($, 'tag my-skill Library')).toContain('Nothing can be added to Library')
  expect(s.disk.has(`${MINE}/toolkits/library.json`)).toBe(false)
})

test('A new toolkit never hides one by the same name', ON, async ($, on) => {
  const s = session(on)
  await $.session.start(OPEN)
  await s.press({ type: 'newKit', label: 'Code', draft: 'kit-new' })
  expect(s.last().notice).toMatchObject({ tone: 'critical', restore: { key: 'kit-new', text: 'Code' } })
  expect(s.last().kits[0].moves.length).toBe(3)
  s.close()
})

test('Two presses on a toolkit at once both count, and a change made by hand since it was read is kept', ON, async ($, on) => {
  const s = session(on)
  await $.session.start(OPEN)
  await s.press({ type: 'kitDefault', kit: 'code', move: 'review' }, { type: 'kitDefault', kit: 'code', move: 'security' }, { type: 'kitAdd', kit: 'code', text: 'Check the docs' })
  expect(s.json(CODE).checks).toEqual(['gates', 'review', 'security'])
  expect(s.json(CODE).moves.length).toBe(4)
  s.disk.set(CODE, JSON.stringify({ ...s.json(CODE), about: 'By hand' }))
  await s.press({ type: 'kitDrop', kit: 'code', move: 'gates' })
  expect(s.json(CODE)).toMatchObject({ about: 'By hand', checks: ['review', 'security'] })
  // A file being edited by hand is never written over
  s.disk.set(CODE, '{ "id": "code", ')
  await s.press({ type: 'kitDrop', kit: 'code', move: 'review' })
  expect(s.disk.get(CODE)).toBe('{ "id": "code", ')
  expect(s.last().notice.tone).toBe('critical')
  s.close()
})

test('Two lanes given away at once are both kept', ON, async ($, on) => {
  const s = session(on, { commands: [...SHEARS, 'api-review', 'ui-review'] })
  await $.session.start(OPEN)
  await s.press({ type: 'stepLane', name: 'security', lane: 'backend', skill: 'api-review' }, { type: 'stepLane', name: 'security', lane: 'frontend', skill: 'ui-review' })
  expect(s.json(`${MINE}/steps/security/lanes.json`)).toEqual({ backend: 'api-review', frontend: 'ui-review' })
  s.close()
})

test('A pass given to a skill of theirs runs that skill from the words and the bar, and is off the list once it ran', ON, async ($, on) => {
  const s = session(on, { commands: [...SHEARS, 'my-audit'], files: { [`${MINE}/steps/security/use.json`]: '{ "skill": "my-audit" }' } })
  await $.session.start(OPEN)
  await $.prompt.submit({ text: 'change the api', origin: { kind: 'composer' } })
  await $.tool.call(edit('/repo/api/Users.cs'))
  await s.settle()
  const bar = await $.ui.mount({ plugin: 'trellis', component: 'AbovePrompt', requestId: 'band', props: { hasSurvey: false, isCollapsed: false }, surface: 'desktop' })
  await bar.press({ key: 'bar-passes' })
  await s.settle()
  await bar.unmount()
  expect(s.sent.at(-1)).toMatch(/^Run \/my-audit on the uncommitted work/)
  // Trellis isn't told of a prompt it sends itself, so the press takes them off
  await $.prompt.submit({ text: 'trellis passes', origin: { kind: 'composer' } })
  expect(s.contexts.at(-1)).toContain('none are due')

  await $.prompt.submit({ text: 'and again', origin: { kind: 'composer' } })
  await $.tool.call(edit('/repo/api/Users.cs'))
  await s.settle()
  await $.prompt.submit({ text: 'trellis passes', origin: { kind: 'composer' } })
  expect(s.contexts.at(-1)).toContain('run /my-audit on the uncommitted work')

  await $.prompt.submit({ text: 'once more', origin: { kind: 'composer' } })
  await $.tool.call(edit('/repo/api/Users.cs'))
  await s.settle()
  await $.prompt.submit({ text: '/my-audit', origin: { kind: 'composer' } })
  await $.prompt.submit({ text: 'trellis passes', origin: { kind: 'composer' } })
  expect(s.contexts.at(-1)).toContain('none are due')
  s.close()
})

test("A check Trellis sends in its own words leaves the passes due", ON, async ($, on) => {
  const s = session(on)
  await $.session.start(OPEN)
  await $.prompt.submit({ text: 'change the api', origin: { kind: 'composer' } })
  await $.tool.call(edit('/repo/api/Users.cs'))
  await s.settle()
  await say($, 'add check the readme')
  await say($, 'done')
  await s.settle()
  // Its hint to Claude says both Trellis and pass
  expect(s.sent.at(-1)).toMatch(/check the readme[\s\S]*Trellis check[\s\S]*pass/)
  await $.prompt.submit({ text: 'trellis passes', origin: { kind: 'composer' } })
  expect(s.contexts.at(-1)).toContain('/shears:paul-blart')
  s.close()
})

test('An edit in another checkout takes its passes from the settings there', async ($, on) => {
  const s = session(on, {
    checkouts: ['/repo-win', '/repo'],
    files: { '/repo/a.cs': '', '/repo-win/a.cs': '', '/repo-win/.trellis.json': '{ "suggests": { "Backend": ["durability"] } }' },
  })
  await $.session.start(OPEN)
  await $.prompt.submit({ text: 'change it', origin: { kind: 'composer' } })
  await $.tool.call(edit('/repo-win/a.cs'))
  await s.settle()
  await $.prompt.submit({ text: 'trellis passes', origin: { kind: 'composer' } })
  expect(s.contexts.at(-1)).toContain('/shears:gordon-ramsay')
  expect(s.contexts.at(-1)).not.toContain('/shears:paul-blart')
})

test("A mistake in the repo's settings is said once, with two checkouts in play", ON, async ($, on) => {
  const s = session(on, {
    checkouts: ['/repo-win', '/repo'],
    files: { '/repo/a.cs': '', '/repo-win/a.cs': '', '/repo/.trellis.json': '{ "suggests": { "backend": ["nonesuch"] } }' },
  })
  await $.session.start(OPEN)
  for (const file of ['/repo-win/a.cs', '/repo/a.cs', '/repo-win/a.cs', '/repo/a.cs']) {
    await $.prompt.submit({ text: 'change it', origin: { kind: 'composer' } })
    await $.tool.call(edit(file))
    await s.settle()
  }
  expect(s.toasts.filter(t => t.includes('nonesuch')).length).toBe(1)
  s.close()
})

test('A skill ask with no purpose says how to write it and keeps the words, and what was typed goes out as typed', ON, async ($, on) => {
  const s = session(on)
  await $.session.start(OPEN)
  expect(await say($, 'skill notes')).toContain('Write it as name:')
  await s.press({ type: 'bootstrap', ask: 'notes', kit: 'library', draft: 'skill-new' })
  expect(s.last().notice).toMatchObject({ tone: 'critical', restore: { key: 'skill-new', text: 'notes' } })
  expect(s.sent).toEqual([])
  await s.press({ type: 'bootstrap', ask: "notes: turning $& and {toolkit} into notes", kit: 'library' })
  expect(s.sent).toEqual(['Make /notes for turning $& and {toolkit} into notes. Tag it into Code (code).'])
  s.close()
})

test("Text a tone couldn't take comes back to its box, and a change to a tone shows Claude the lists it would replace", ON, async ($, on) => {
  const s = session(on, { commands: ['notes'] })
  await $.session.start(OPEN)
  await s.press({ type: 'open', route: 'tones' })
  await s.press({ type: 'toneApply', tone: 'peer', text: 'my words', draft: 'tone-text' })
  expect(s.last().notice).toMatchObject({ text: 'Install shears to use tones', tone: 'critical', restore: { key: 'tone-text', text: 'my words' } })
  await s.press({ type: 'toneAsk', id: 'peer', text: 'no exclamation marks' })
  expect(s.sent.at(-1)).toContain('"rules" ["No jargon"]')
  s.close()
})

test('The page never gets an older state after a newer one', ON, async ($, on) => {
  const s = session(on)
  await $.session.start(OPEN)
  // The first picture is slow to draw, and the ones after it are quick
  s.lags.push(90)
  await s.press({ type: 'bootstrap', ask: 'notes' }, { type: 'newKit', label: 'Mine' }, { type: 'kitAdd', kit: 'code', text: 'Check the docs' }, { type: 'bootstrap', ask: 'notes' })
  const ids = s.states.map(x => x.notice?.id ?? 0)
  expect(ids.at(-1)).toBe(4)
  expect(ids).toEqual([...ids].sort((a, b) => a - b))
  s.close()
})

test('Run with nothing lined up says so, and a command reads the same in any case', async ($, on) => {
  session(on)
  await $.session.start(OPEN)
  expect(await say($, 'run')).toBe('Nothing is lined up')
  expect(await say($, 'ON')).toBe('Trellis is on')
  expect(await say($, 'bogus')).toContain('tones')
})
