import { expect, mock, test } from 'claude-code/testing'

const KIT = JSON.stringify({
  id: 'code', label: 'Code', moves: [
    { id: 'tidy', label: 'Tidy', run: '/tidy' },
    { id: 'push', label: 'Push', kind: 'move', group: 'Git', run: 'Push it.' },
    { id: 'pipeline', label: 'Pipeline', group: 'Git', run: '/trellis pipeline' },
    { id: 'release', label: 'Release', kind: 'move', run: 'Release it.' },
  ],
})

// A repo with its own file, on GitHub, whose checks answer whatever `runs` says at the time
function engine(on, file) {
  const at = { runs: [] as any[], asked: 0, sent: [] as string[], toasts: [] as string[], broken: false, noGit: false, head: 'abc1234def', heads: [] as string[] }
  const disk = new Map([['/repo/.trellis.json', JSON.stringify(file)], ['/plugin/toolkits/code.json', KIT]])
  const clock = mock.clock(on)
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__trellis__${e.name}` } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  // The app's server, which keeps the last state it was sent
  on('process.spawn', async function* () {
    yield { stream: 'stdout', text: `{"type":"ready","port":4321,"token":"${'0'.repeat(48)}"}\n` }
    await new Promise(() => undefined)
  })
  let state: any = null
  on('http.fetch', (_, e) => {
    if (String(e.url).endsWith('/api/state')) state = JSON.parse(e.init.body)
    return { value: { status: 204, ok: true, headers: {}, text: '' } }
  })
  on('session.root', () => ({ value: '/repo' }))
  on('session.repo', () => ({ value: { root: '/repo', name: 'repo' } }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/me' : '' }))
  on('ui.log', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', (_, e) => {
    at.toasts.push(e.text ?? JSON.stringify(e))
    return { value: undefined }
  })
  on('command.list', () => ({ value: [] }))
  const where = path => String(path).replace(/^.*\/toolkits/, String(path).includes('.claude/') ? '/none/toolkits' : '/plugin/toolkits')
  on('fs.exists', (_, e) => ({ value: disk.has(String(e.path)) || where(e.path) === '/plugin/toolkits' }))
  on('fs.list', (_, e) => ({ value: where(e.path) === '/plugin/toolkits' ? [{ name: 'code.json', kind: 'file', size: 1, mtimeMs: 0, isLink: false }] : [] }))
  on('fs.read', (_, e) => {
    const text = disk.get(String(e.path)) ?? disk.get(where(e.path))
    if (text === undefined) throw new Error('missing')
    return { value: text }
  })
  on('process.run', (_, e) => {
    const say = (stdout, exitCode = 0) => ({ value: { exitCode, stdout, stderr: exitCode ? 'no network' : '', isStdoutTruncated: false, isStderrTruncated: false } })
    const cmd = e.argv.join(' ')
    if (cmd.includes('rev-parse HEAD')) return at.noGit ? say('', 128) : say(`${at.head}\n`)
    if (cmd.includes('get-url')) return say('git@github.com:shop/portal.git\n')
    if (e.argv[0] === 'gh') {
      at.asked++
      at.heads.push(cmd.match(/commits\/(\w+)/)?.[1] ?? '')
      if (at.broken) return say('', 1)
      if (cmd.includes('/status')) return say('{"state":"pending","statuses":[]}')
      return say(cmd.includes('actions/runs') ? '{"workflow_runs":[]}' : JSON.stringify([{ check_runs: at.runs }]))
    }
    return say('')
  })
  on('prompt.submit', (_, e) => {
    at.sent.push(e.text)
    return { text: e.text }
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  return {
    ...at, at,
    settle: async () => {
      for (let i = 0; i < 12; i++) await clock.settle()
    },
    pass: async ms => {
      await clock.advance(ms)
      for (let i = 0; i < 12; i++) await clock.settle()
    },
    line: () => state.line,
  }
}

const check = (conclusion, status = 'completed') => ({ name: 'e2e', status, conclusion, html_url: 'https://ci/1' })
const open = async ($, on, file) => {
  const it = engine(on, file)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'on' })
  await it.settle()
  return it
}

test("turning Trellis on lines up the repo's own steps, once", async ($, on) => {
  const it = await open($, on, { line: ['tidy', 'push', 'nope'], proof: 'pipeline' })
  expect(it.line().steps.map(s => s.label)).toEqual(['Tidy', 'Push', 'Pipeline'])
  expect(it.at.toasts.some(t => t.includes('"nope"'))).toBe(true)
})

test('a repo that says nothing gets nothing lined up', async ($, on) => {
  const it = await open($, on, {})
  expect(it.line().steps).toEqual([])
})

test('the Pipeline check waits in code, sends Claude nothing, and passes', async ($, on) => {
  const it = await open($, on, { line: ['/trellis pipeline', 'release'] })
  it.at.runs = [check(null, 'in_progress')]
  await $.tool.run({ tool: 'mcp__trellis__done' })
  await it.settle()
  // The person's yes
  await $.command.run({ command: 'trellis', args: 'run' })
  await it.settle()
  await it.pass(60_000)
  expect(it.at.sent).toEqual([])
  expect(it.at.asked > 2).toBe(true)
  it.at.runs = [check('success')]
  await it.pass(20_000)
  // One good look isn't enough: another check can still be on its way
  expect(it.at.sent).toEqual([])
  await it.pass(20_000)
  expect(it.line().steps[0].verdict.found).toBe(false)
  expect(it.at.sent.length).toBe(1)
  expect(it.at.sent[0]).toMatch(/Release it/)
})

test('a failed pipeline stops the line, even before a slash command, and Claude is asked to fix it and not push', async ($, on) => {
  const it = await open($, on, { line: ['/trellis pipeline', '/deploy'] })
  it.at.runs = [check('failure')]
  await $.tool.run({ tool: 'mcp__trellis__done' })
  await it.settle()
  // The person's yes
  await $.command.run({ command: 'trellis', args: 'run' })
  await it.settle()
  expect([it.line().waiting, it.line().steps.map(s => s.state)]).toEqual(['failed', ['failed', 'next']])
  expect(it.at.sent.length).toBe(1)
  expect(it.at.sent[0]).toMatch(/"e2e" didn't pass[\s\S]*Don't push/)
})

test('Retry looks at the commit checked out by then', async ($, on) => {
  const it = await open($, on, { line: ['/trellis pipeline'] })
  it.at.runs = [check('failure')]
  await $.tool.run({ tool: 'mcp__trellis__done' })
  await it.settle()
  // The person's yes
  await $.command.run({ command: 'trellis', args: 'run' })
  await it.settle()
  it.at.head = 'fff9999aaa'
  it.at.runs = [check('success')]
  await $.command.run({ command: 'trellis', args: 'run' })
  await it.settle()
  await it.pass(20_000)
  expect(it.line().phase).toBe('done')
  expect(it.at.heads.at(-1) === 'abc1234def').toBe(false)
})

test("Claude's done never passes a pipeline that is still running", async ($, on) => {
  const it = await open($, on, { line: ['/trellis pipeline', 'release'] })
  it.at.runs = [check(null, 'in_progress')]
  await $.tool.run({ tool: 'mcp__trellis__done' })
  await it.settle()
  // The person's yes
  await $.command.run({ command: 'trellis', args: 'run' })
  await it.settle()
  expect((await $.tool.run({ tool: 'mcp__trellis__done', verdict: 'pass' })).result).toMatch(/still running/)
  await it.settle()
  expect(it.line().steps[0].state).toBe('run')
  expect(it.at.sent).toEqual([])
})

test('git failing stops the line instead of locking it', async ($, on) => {
  const it = await open($, on, { line: ['/trellis pipeline'] })
  it.at.noGit = true
  await $.tool.run({ tool: 'mcp__trellis__done' })
  await it.settle()
  // The person's yes
  await $.command.run({ command: 'trellis', args: 'run' })
  await it.settle()
  expect(it.line().waiting).toBe('failed')
  it.at.noGit = false
  it.at.runs = [check('success')]
  await $.command.run({ command: 'trellis', args: 'run' })
  await it.settle()
  await it.pass(20_000)
  expect(it.line().phase).toBe('done')
})

test('a commit nothing ran for ends the wait without a turn', async ($, on) => {
  const it = await open($, on, { line: ['/trellis pipeline', 'release'] })
  await $.tool.run({ tool: 'mcp__trellis__done' })
  await it.settle()
  // The person's yes
  await $.command.run({ command: 'trellis', args: 'run' })
  await it.settle()
  for (let i = 0; i < 14; i++) await it.pass(20_000)
  expect([it.line().waiting, it.line().steps[0].state]).toEqual(['failed', 'failed'])
  expect(it.at.sent).toEqual([])
})

test('skipping it stops the asking', async ($, on) => {
  const it = await open($, on, { line: ['/trellis pipeline'] })
  it.at.broken = true
  await $.tool.run({ tool: 'mcp__trellis__done' })
  await it.settle()
  // The person's yes
  await $.command.run({ command: 'trellis', args: 'run' })
  await it.settle()
  await $.command.run({ command: 'trellis', args: 'done' })
  await it.settle()
  const before = it.at.asked
  await it.pass(60_000)
  expect(it.at.asked).toBe(before)
  expect(it.at.sent).toEqual([])
})
