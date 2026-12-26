import { expect, mock, test } from 'claude-code/testing'

// Stands in for the engine, Claude Desktop and the hub beneath the plugin
function engine(on, { surfaces = ['desktop'], hub = true, role = 'open', entry = '', launch = '', gone = false, record = null } = {}) {
  const posts: any[] = []
  const desk: any[] = []
  const ran: any[] = []
  const queue: any[] = []
  let wake: (() => void) | null = null
  const clock = mock.clock(on)
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__trellis__${e.name}` } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: surfaces }))
  on('session.id', () => ({ value: 'one' }))
  on('session.root', () => ({ value: '/code/orchard' }))
  on('session.repo', () => ({ value: null }))
  on('session.info', () => ({ value: { transcriptPath: '', platform: 'macos' } }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/me' : e.name === 'CLAUDE_CODE_ENTRYPOINT' ? entry : '' }))
  on('ui.log', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('command.list', () => ({ value: [] }))
  on('fs.exists', (_, e) => ({ value: e.path === '/code/orchard' ? !gone : hub && String(e.path).endsWith('/hub.json') }))
  on('fs.list', (_, e) => {
    if (record && e.path === '/home/me/.claude/sessions') return { value: [{ name: '8.json', isFile: true, isDirectory: false }, { name: '9.json', isFile: true, isDirectory: false }] }
    throw new Error('missing')
  })
  on('fs.read', (_, e) => {
    if (String(e.path).endsWith('/8.json')) return { value: 'half writ' }
    if (String(e.path).endsWith('/9.json')) return { value: JSON.stringify({ sessionId: 'one', ...record }) }
    if (String(e.path).endsWith('.md')) return { value: `the ${String(e.path).split('/').pop()} text` }
    if (String(e.path).endsWith('/hub.json')) return { value: '{"port":4321,"token":"t"}' }
    throw new Error('missing')
  })
  on('process.run', (_, e) => {
    ran.push(e.argv)
    const mine = String(e.argv[1]).endsWith('/hub/start.mjs')
    if (e.argv.includes('--bg') && launch === 'odd') return { value: { exitCode: 0, stdout: 'hm', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv.includes('--bg')) return { value: { exitCode: 0, stdout: 'Starting background service…\nbackgrounded · abcdef12 · Sleep timer\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    return { value: { exitCode: 0, stdout: mine ? '{"port":4321,"token":"t"}' : '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('process.spawn', async function* () {
    await new Promise(() => undefined)
  })
  on('mcp.call', (_, e) => {
    desk.push([e.tool, e.args])
    if (surfaces[0] === 'terminal') throw new Error('no such server')
    const text = { get_session: '{"sessionId":"local_9","title":"Sleep timer","group":{"id":"cg-old","name":"Mine"}}', create_section: '{"id":"cg-1","name":"Pergola"}' }[e.tool] ?? 'ok'
    return { value: { content: [{ type: 'text', text }] } }
  })
  on('http.fetch', async (_, e) => {
    const verb = String(e.url).split('/').pop()
    const body = JSON.parse(e.init.body)
    const answer = value => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify(value) } })
    if (verb === 'poll') {
      while (!queue.length) await new Promise<void>(resolve => (wake = resolve))
      return answer(queue.shift())
    }
    posts.push([verb, body])
    if (verb === 'tend') return answer({ title: 'Sleep timer', strikes: body.kind === 'strike' ? 1 : 0, isLast: false, canStart: true })
    if (verb === 'look') return answer({ lanes: [{ id: 'x', title: 'Sleep timer', folder: 'orchard', root: '/code/orchard', mode: 'plan', away: false, status: 'idle', waitingFor: '', stage: 'Work', note: '', win: 'It stops', said: '', strikes: 0, handoff: '/h.md', isFresh: false }] })
    return answer(verb === 'join' ? { role } : verb === 'retire' ? { home: { section: 'cg-old', title: 'Sleep timer' } } : {})
  })
  const prompts: any[] = []
  const files: any[] = []
  on('fs.write', (_, e) => {
    files.push([e.path, e.content ?? e.data ?? e.text])
    return { value: undefined }
  })
  on('prompt.submit', (_, e) => {
    prompts.push({ text: e.text, context: e.context ?? [], wait: e.wait })
    return { text: e.text }
  })
  return {
    desk, ran, prompts, files,
    posted: verb => posts.filter(p => p[0] === verb).map(p => p[1]),
    settle: async () => {
      for (let i = 0; i < 20; i++) await clock.settle()
    },
    send: command => {
      queue.push(command)
      wake?.()
    },
  }
}

const begin = async ($, at) => {
  await $.session.start({ cwd: '/code/orchard', surface: null, isInteractive: false })
  await at.settle()
}

test('with no pergola anywhere a session sends nothing and starts nothing', async ($, on) => {
  const at = engine(on, { hub: false })
  await begin($, at)
  expect(at.posted('join')).toEqual([])
  expect(at.ran.some(argv => String(argv[1]).endsWith('/hub/start.mjs'))).toBe(false)
})

test('a script run with no screen never shows up', async ($, on) => {
  const at = engine(on, { surfaces: [] })
  await begin($, at)
  expect(at.posted('join')).toEqual([])
})

test('a lane in the background stays connected with nobody looking at it', async ($, on) => {
  const at = engine(on, { surfaces: [], entry: 'claude-desktop', role: 'lane' })
  await begin($, at)
  expect(at.posted('join').length).toBe(1)
  expect(at.posted('news').some(n => n.line)).toBe(true)
})

test('a session is listed by its Desktop name, and moves nothing until it is picked', async ($, on) => {
  const at = engine(on)
  await begin($, at)
  expect(at.posted('join')).toEqual([{ id: 'one', desktopId: 'local_9', title: 'Sleep timer', folder: 'orchard', where: '', root: '/code/orchard', mode: '', ways: '' }])
  expect(at.desk.some(c => c[0] === 'move_sessions')).toBe(false)
  expect(at.posted('news').some(n => n.line)).toBe(false)
})

test('a terminal session is listed by the name Claude Code gave it, and a background one says so', async ($, on) => {
  const at = engine(on, { surfaces: ['terminal'], record: { name: 'Translations plan', kind: 'interactive' } })
  await begin($, at)
  expect(at.posted('join')[0]).toMatchObject({ title: 'Translations plan', where: 'terminal' })
})

test('a background session says so', async ($, on) => {
  const at = engine(on, { surfaces: ['terminal'], record: { name: 'Trellis', kind: 'bg' } })
  await begin($, at)
  expect(at.posted('join')[0]).toMatchObject({ title: 'Trellis', where: 'background' })
})

test('picked as a lane it files itself, sends its line, and takes a press', async ($, on) => {
  const at = engine(on)
  await begin($, at)
  at.send({ type: 'on' })
  await at.settle()
  expect(at.desk.filter(c => c[0] === 'move_sessions')).toEqual([['move_sessions', { session_ids: ['self'], section_id: 'cg-1' }]])
  expect(at.posted('news').find(n => n.home).home).toEqual({ section: 'cg-old', title: 'Sleep timer' })
  expect(at.posted('news').find(n => n.line).line.line.steps).toEqual([])

  at.send({ type: 'act', act: { type: 'insert', text: '/tidy' } })
  await at.settle()
  expect(at.posted('news').filter(n => n.line).at(-1).line.line.steps.map(s => s.text)).toEqual(['/tidy'])
})

test('taken off, it goes back where it was and stops sending', async ($, on) => {
  const at = engine(on)
  await begin($, at)
  at.send({ type: 'on' })
  await at.settle()
  at.send({ type: 'off', home: { section: 'cg-old' } })
  await at.settle()
  expect(at.desk.filter(c => c[0] === 'move_sessions').at(-1)[1].section_id).toBe('cg-old')
  const sent = at.posted('news').filter(n => n.line).length
  at.send({ type: 'act', act: { type: 'insert', text: '/tidy' } })
  await at.settle()
  expect(at.posted('news').filter(n => n.line).length).toBe(sent)
})

test('/pergola takes the pergola\'s place on top, and off gives it back', async ($, on) => {
  const at = engine(on, { hub: false })
  await begin($, at)
  expect((await $.command.run({ command: 'pergola', args: '' })).text).toBe('This session is the pergola')
  await at.settle()
  expect(at.posted('raise').length).toBe(1)
  expect(at.desk.find(c => c[0] === 'set_session_title')[1]).toEqual({ session_id: 'self', title: '★ Pergola' })
  expect((await $.command.run({ command: 'pergola', args: 'off' })).text).toMatch(/The pergola is down/)
  expect(at.posted('retire').length).toBe(1)
})

test('/trellis asks for a place the first time only', async ($, on) => {
  const at = engine(on)
  await begin($, at)
  await $.command.run({ command: 'trellis', args: 'on' })
  await at.settle()
  await $.command.run({ command: 'trellis', args: 'on' })
  await at.settle()
  expect(at.posted('ask').length).toBe(1)
})

test('/pergola in a terminal says where it lives', async ($, on) => {
  const at = engine(on, { surfaces: ['terminal'] })
  await begin($, at)
  expect((await $.command.run({ command: 'pergola', args: '' })).text).toMatch(/needs Claude Desktop/)
  expect(at.posted('raise')).toEqual([])
})

test('a lane hears once what a lane is, and a note that can wait goes in with it', async ($, on) => {
  const at = engine(on)
  await begin($, at)
  at.send({ type: 'on' })
  await at.settle()
  at.send({ type: 'note', kind: 'encourage', note: 'They loved it', later: true, isLast: false })
  await at.settle()
  expect(at.prompts).toEqual([])
  await $.prompt.submit({ text: 'carry on', origin: { kind: 'composer' } })
  await $.prompt.submit({ text: 'and again', origin: { kind: 'composer' } })
  expect(at.prompts.map(p => p.context)).toEqual([['the lane.md text', 'From the pergola: They loved it.'], []])
})

test('a note that cannot wait gives an idle lane a turn', async ($, on) => {
  const at = engine(on, { role: 'lane' })
  await begin($, at)
  at.send({ type: 'note', kind: 'bonk', note: 'You said you would start', later: false, isLast: false })
  await at.settle()
  expect(at.prompts.map(p => p.text)).toEqual(['From the pergola: Bonk. You said you would start.'])
})

test('the pergola tends a lane, and only it can', async ($, on) => {
  const at = engine(on, { role: 'pergola' })
  await begin($, at)
  const tend = args => $.tool.run({ tool: 'mcp__trellis__tend', ...args })
  expect((await tend({ kind: 'strike', lane: 'Sleep timer', note: 'It pushed' })).result).toMatch(/strike 1 of 3/)
  expect((await tend({ kind: 'bonk', lane: 'Sleep timer' })).deny).toMatch(/Say what happened/)
  expect((await tend({ kind: 'look' })).result).toMatch(/Win: It stops/)
  expect((await $.tool.run({ tool: 'mcp__trellis__tell', note: 'hi' })).result).toMatch(/isn't under/)
})

test('a fresh lane starts in the same folder and asks for permission the same way', async ($, on) => {
  const at = engine(on, { role: 'pergola' })
  await begin($, at)
  at.send({ type: 'fresh', lane: 'x' })
  await at.settle()
  const argv = at.ran.find(a => a.includes('--bg'))
  expect(argv.slice(1, 6)).toEqual(['--bg', '--name', 'Sleep timer', '--permission-mode', 'plan'])
  expect(argv.at(-1)).toMatch(/Read \/h.md first/)
  expect(at.posted('look').at(-1).lane).toBe('x')
  expect(at.posted('expect')).toEqual([{ id: 'one', lane: 'x', session: 'abcdef12' }])
})

test('a handoff is saved with what Claude knows, and a blank one is sent back', async ($, on) => {
  const at = engine(on, { role: 'lane' })
  await begin($, at)
  const save = args => $.tool.run({ tool: 'mcp__trellis__handoff', ...args })
  expect((await save({ title: 'Timer' })).deny).toMatch(/needs problem, stands, next/)
  expect(at.files.filter(f => String(f[0]).includes('/handoffs/'))).toEqual([])
  expect((await save({ title: 'Timer', problem: 'It never stops', stands: 'Half done', next: 'Stop it first' })).result).toMatch(/handoffs\/[\dT-]+-one-orchard/)
  expect(at.posted('news').some(n => String(n.handoff).includes('-one-orchard'))).toBe(true)
})

test('a launch that may have worked is never tried again', async ($, on) => {
  const at = engine(on, { role: 'pergola', launch: 'odd' })
  await begin($, at)
  at.send({ type: 'fresh', lane: 'x' })
  await at.settle()
  expect(at.ran.filter(a => a.includes('--bg')).length).toBe(1)
  expect(at.prompts.at(-1).text).toMatch(/may have started/)
})

test('a session Desktop has only just started, with no screen yet, is still Desktop', async ($, on) => {
  const at = engine(on, { surfaces: [], entry: 'claude-desktop', hub: false })
  await begin($, at)
  expect((await $.command.run({ command: 'pergola', args: '' })).text).toBe('This session is the pergola')
  expect((await $.command.run({ command: 'trellis', args: '' })).text).toBe('Opening Trellis')
})

test('a terminal session with no work yet goes by its folder', async ($, on) => {
  const at = engine(on, { surfaces: ['terminal'] })
  await begin($, at)
  expect(at.posted('join')[0].title).toBe('orchard')
})

test('added and taken off right away, it ends up off', async ($, on) => {
  const at = engine(on)
  await begin($, at)
  at.send({ type: 'on' })
  at.send({ type: 'off', home: { section: 'cg-old' } })
  await at.settle()
  expect(at.desk.filter(c => c[0] === 'move_sessions').at(-1)[1].section_id).toBe('cg-old')
  expect((await $.tool.run({ tool: 'mcp__trellis__tell', note: 'hi' })).result).toMatch(/isn't under/)
})

test('a lane whose folder is gone says so, and starts nothing', async ($, on) => {
  const at = engine(on, { role: 'pergola', gone: true })
  await begin($, at)
  at.send({ type: 'fresh', lane: 'x' })
  await at.settle()
  expect(at.ran.some(a => a.includes('--bg'))).toBe(false)
  expect(at.prompts.at(-1).text).toMatch(/that folder is gone/)
})

test('the same words handed over twice are read once', async ($, on) => {
  const at = engine(on, { role: 'lane' })
  await begin($, at)
  const note = { type: 'note', kind: 'bonk', note: 'Go on', later: false, isLast: false, n: 7 }
  at.send(note)
  at.send(note)
  await at.settle()
  expect(at.prompts.length).toBe(1)
})

const BAR = { plugin: 'trellis', component: 'AbovePrompt', requestId: 'band', props: { hasSurvey: false, isCollapsed: false }, surface: 'desktop' } as const
const LANE = { folder: 'orchard', away: false, desktopId: 'local_2', status: 'working', waitingFor: '', line: null, win: '', said: null, isLeaving: false, handoff: null, attach: null, isStarting: false }

test('the pergola has a bar of its own, and gets the usual one back when it is let go', async ($, on) => {
  const at = engine(on, { role: 'pergola' })
  await begin($, at)
  const empty = await $.ui.mount(BAR)
  expect(await empty.find({ type: 'Text', text: /No lanes yet/ })).toBeTruthy()
  await empty.unmount()

  at.send({ type: 'board', rev: 1, board: { max: 4, noteMax: 600, open: [], lanes: [
    { ...LANE, id: 'a', title: 'Sleep timer', said: { note: 'Stop it first?', needs: true, at: 1 } },
    { ...LANE, id: 'b', title: 'Pricing page', status: 'waiting', waitingFor: 'permission prompt' },
  ] } })
  await at.settle()
  const bar = await $.ui.mount(BAR)
  for (const text of [/^Sleep timer$/, /^Has a question: Stop it first\?$/, /^Pricing page$/, /^Needs your approval$/]) expect(await bar.find({ type: 'Text', text })).toBeTruthy()
  expect(await bar.find({ key: 'bar-lane' })).toBeTruthy()
  expect(await bar.find({ key: 'bar-pergola' })).toBeTruthy()
  expect(await bar.find({ key: 'bar-checks' })).toBeFalsy()
  await bar.press({ key: 'bar-help' })
  await at.settle()
  expect(at.ran.at(-1)).toEqual(['open', 'https://shop.prunery.io/trellis/pergola'])
  await bar.unmount()

  await $.command.run({ command: 'pergola', args: 'off' })
  await at.settle()
  const usual = await $.ui.mount(BAR)
  expect(await usual.find({ key: 'bar-checks' })).toBeTruthy()
  await usual.press({ key: 'bar-help' })
  await at.settle()
  expect(at.ran.at(-1)).toEqual(['open', 'https://shop.prunery.io/trellis/'])
  await usual.unmount()
})
