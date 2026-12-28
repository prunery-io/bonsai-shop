import { expect, mock, test } from 'claude-code/testing'

// Stands in for the engine, Claude Desktop and the hub beneath the plugin
function engine(on, { surfaces = ['desktop'], hub = true, role = 'open', entry = '', launch = '', gone = false, record = null, root = () => '/code/orchard', title = 'Sleep timer', deleted = () => false, haiku = () => null, words = () => 'The tests pass. Trying x64 next.', refuse = () => null, card = null, doing = null, talk = [] } = {}) {
  const posts: any[] = []
  const desk: any[] = []
  const ran: any[] = []
  const queue: any[] = []
  const asked: any[] = []
  let wake: (() => void) | null = null
  const clock = mock.clock(on)
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__trellis__${e.name}` } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: surfaces }))
  on('session.id', () => ({ value: 'one' }))
  on('session.root', () => ({ value: root() }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, answer: words(), toolUses: [{ name: 'Bash', input: { command: 'x', description: 'Build for x64' } }], stopReason: 'tool_use', usage: null }
  })
  on('model.complete', (_, e) => {
    asked.push(e)
    const text = haiku()
    return { value: { isAnswered: text !== null, text: text ?? '', usage: { input_tokens: 1, output_tokens: 1 }, model: 'haiku' } }
  })
  on('session.messages', () => ({ value: talk }))
  on('session.repo', () => ({ value: null }))
  on('session.info', () => ({ value: { transcriptPath: '', platform: 'macos', ...(doing ? { state: { status: doing() } } : {}) } }))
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
  // The page's server: it says it's up, then hands over each press
  const pressed: any[] = []
  let pressWake: (() => void) | null = null
  on('process.spawn', async function* () {
    yield { stream: 'stdout', text: `${JSON.stringify({ type: 'ready', port: 4322, token: 'p'.repeat(16) })}\n` }
    while (true) {
      while (!pressed.length) await new Promise<void>(resolve => (pressWake = resolve))
      yield { stream: 'stdout', text: `${JSON.stringify({ type: 'act', act: pressed.shift() })}\n` }
    }
  })
  on('mcp.call', (_, e) => {
    desk.push([e.tool, e.args])
    if (surfaces[0] === 'terminal') throw new Error('no such server')
    if (e.tool === 'get_session' && e.args.session_id !== 'self') return { value: deleted() ? { isError: true, content: [{ type: 'text', text: `Session ${e.args.session_id} not found.` }] } : { content: [{ type: 'text', text: '{"isArchived": false}' }] } }
    if (e.tool === 'open_session_in' && deleted()) return { value: { isError: true, content: [{ type: 'text', text: `No session with id ${e.args.session_id}.` }] } }
    if (e.tool === 'set_session_title') title = e.args.title
    const text = { get_session: `{"sessionId":"local_9","title":"${title}","group":{"id":"cg-old","name":"Mine"}}`, create_section: '{"id":"cg-1","name":"Pergola"}' }[e.tool] ?? 'ok'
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
    const no = refuse(verb)
    if (no) return { value: { status: 409, ok: false, headers: {}, text: JSON.stringify({ error: no }) } }
    if (verb === 'tend') return answer({ title: 'Sleep timer', strikes: body.kind === 'strike' ? 1 : 0, isLast: false, canStart: true })
    if (verb === 'look') return answer({ lanes: [{ id: 'x', title: 'Sleep timer', folder: 'orchard', root: '/code/orchard', mode: 'plan', away: false, status: 'idle', waitingFor: '', stage: 'Work', note: '', win: 'It stops', said: '', strikes: 0, handoff: '/h.md', isFresh: false }] })
    return answer(verb === 'join' ? { role, card } : verb === 'retire' ? { home: { section: 'cg-old', title: 'Sleep timer' } } : {})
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
    desk, ran, prompts, files, asked,
    retitle: to => (title = to),
    posted: verb => posts.filter(p => p[0] === verb).map(p => p[1]),
    settle: async () => {
      for (let i = 0; i < 20; i++) await clock.settle()
    },
    pass: async ms => {
      await clock.advance(ms)
      for (let i = 0; i < 20; i++) await clock.settle()
    },
    press: act => {
      pressed.push(act)
      pressWake?.()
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

const SPARE = '/home/me/.claude/spares/spare-j9sdjr'

test('a session Desktop is only warming up stays off the list, and joins from the folder it is given', async ($, on) => {
  let root = SPARE
  const at = engine(on, { root: () => root, entry: 'claude-desktop' })
  await begin($, at)
  expect(at.posted('join')).toEqual([])
  root = '/code/orchard'
  await $.command.run({ command: 'trellis', args: 'on' })
  await at.settle()
  expect(at.posted('join').length).toBe(1)
  expect(at.posted('join')[0]).toMatchObject({ folder: 'orchard', root: '/code/orchard' })
  expect(at.posted('ask').length).toBe(1)
})

test('/trellis after a folder change joins again from the new one', async ($, on) => {
  let root = '/code/pear'
  const at = engine(on, { root: () => root })
  await begin($, at)
  root = '/code/orchard'
  await $.command.run({ command: 'trellis', args: 'on' })
  await at.settle()
  expect(at.posted('join').map(j => j.folder)).toEqual(['pear', 'orchard'])
})

test('a name made from the folder and a number is not a name', async ($, on) => {
  const at = engine(on, { surfaces: ['terminal'], record: { name: 'orchard-97', nameSource: 'derived', kind: 'interactive' } })
  await begin($, at)
  expect(at.posted('join')[0].title).toBe('orchard')
})

const work = async ($, at, text) => {
  await $.prompt.submit({ text, origin: { kind: 'composer' } })
  await $.turn.start({ turnId: 't1', text })
  await at.settle()
}
const renames = at => at.desk.filter(c => c[0] === 'set_session_title').map(c => c[1])

test('a session called Trellis gets a title from Haiku, once', async ($, on) => {
  const at = engine(on, { title: 'Trellis', haiku: () => '"Sleep timer fix."' })
  await begin($, at)
  await $.command.run({ command: 'trellis', args: 'on' })
  await work($, at, 'ok so like the timer thing from yesterday is still broken')
  await work($, at, 'and the alarm')
  expect(renames(at)).toEqual([{ session_id: 'self', title: 'Sleep timer fix' }])
  expect(at.posted('news').some(n => n.title === 'Sleep timer fix')).toBe(true)
  expect(at.asked.length).toBe(1)
  expect(at.asked[0].prompt).toContain('still broken')
})

test('a name the person gives while Haiku thinks is kept', async ($, on) => {
  const at = engine(on, { title: 'Trellis', haiku: () => (at.retitle('My timer'), 'Sleep timer fix') })
  await begin($, at)
  await $.command.run({ command: 'trellis', args: 'on' })
  await work($, at, 'Fix the sleep timer')
  expect(renames(at)).toEqual([])
})

test('with no answer from Haiku it goes by the first line of the work', async ($, on) => {
  const at = engine(on, { title: 'Trellis' })
  await begin($, at)
  await $.command.run({ command: 'trellis', args: 'on' })
  await work($, at, 'Fix the sleep timer')
  await work($, at, 'and the alarm')
  expect(renames(at)).toEqual([{ session_id: 'self', title: 'Fix the sleep timer' }])
  expect(at.posted('news').some(n => n.title === 'Fix the sleep timer')).toBe(true)
})

test('any other title is left alone', async ($, on) => {
  const at = engine(on)
  await begin($, at)
  await $.command.run({ command: 'trellis', args: 'on' })
  await work($, at, 'Fix the alarm')
  expect(renames(at)).toEqual([])
  expect(at.asked).toEqual([])
})

const CLOSED = { id: 'x', title: 'Pears', folder: 'orchard', away: true, desktopId: 'local_x', status: 'idle', waitingFor: '', line: null, said: null, handoff: null, isStarting: false }
const boardWith = (...lanes) => ({ type: 'board', rev: 1, board: { max: 4, noteMax: 600, lanes, open: [] } })

test('a deleted session comes off the pergola, unless it left a handoff', async ($, on) => {
  const at = engine(on, { role: 'pergola', deleted: () => true })
  await begin($, at)
  at.send(boardWith(CLOSED, { ...CLOSED, id: 'y', desktopId: 'local_y', handoff: '/h.md' }, { ...CLOSED, id: 'z', desktopId: 'local_z', away: false }))
  await at.settle()
  expect(at.posted('drop').map(d => d.lane)).toEqual(['x'])
})

test('a session that only closed keeps its lane', async ($, on) => {
  const at = engine(on, { role: 'pergola' })
  await begin($, at)
  at.send(boardWith(CLOSED))
  await at.settle()
  expect(at.posted('drop')).toEqual([])
})

test('Open on a session deleted since takes its lane off', async ($, on) => {
  let isDeleted = false
  const at = engine(on, { role: 'pergola', deleted: () => isDeleted })
  await begin($, at)
  at.send(boardWith(CLOSED))
  await at.settle()
  expect(at.posted('drop')).toEqual([])
  isDeleted = true
  at.send({ type: 'act', act: { type: 'laneOpen', lane: 'x' } })
  await at.settle()
  expect(at.desk.some(c => c[0] === 'open_session_in')).toBe(true)
  expect(at.posted('drop').map(d => d.lane)).toEqual(['x'])
})

test('a rename by hand reaches the pergola with no turn', async ($, on) => {
  const at = engine(on)
  await begin($, at)
  at.retitle('My timer')
  await at.pass(60_000)
  expect(at.posted('news').some(n => n.title === 'My timer')).toBe(true)
})

const step = async ($, index) => {
  const stream = $.turn.step({ turnId: 't1', index, model: 'm', messageCount: 1 })
  for await (const _ of stream) void _
}
const rows = at => at.posted('news').filter(n => n.line).map(n => n.line.doing.main?.act)

test('a lane shows what Claude is running and asks no model, until the person turns summing up on', async ($, on) => {
  const at = engine(on, { role: 'lane' })
  await begin($, at)
  await step($, 1)
  await at.pass(2000)
  expect(rows(at).at(-1)).toBe('Build for x64')
  expect(at.asked).toEqual([])
})

test('with summing up on Haiku writes the row, once a minute at most', { options: { sumUp: true } }, async ($, on) => {
  const at = engine(on, { role: 'lane', haiku: () => 'Tests pass, trying x64' })
  await begin($, at)
  for (let i = 1; i < 6; i++) await step($, i)
  await at.pass(3000)
  expect(at.asked.length).toBe(1)
  expect(at.asked[0].prompt).toContain('Trying x64 next')
  expect(rows(at).at(-1)).toBe('Tests pass, trying x64')
})

test('when Haiku rambles or fails the row keeps the free label', { options: { sumUp: true } }, async ($, on) => {
  const at = engine(on, { role: 'lane', haiku: () => 'Sure! Here is a long status that goes on well past what one row could ever hold' })
  await begin($, at)
  await step($, 1)
  await at.pass(3000)
  expect(at.asked.length).toBe(1)
  expect(rows(at).at(-1)).toBe('Build for x64')
})

test('after a reload the row still says the last thing it was doing', async ($, on) => {
  const at = engine(on, { role: 'lane' })
  on('state.get', { plugin: 'trellis', key: 'doing' }, () => ({ value: { value: { shape: 'doing-1', value: { '': { act: 'Fix the play order', isLook: false, brief: '', at: 5 } } }, version: 1 } }))
  await begin($, at)
  expect(rows(at).at(-1)).toBe('Fix the play order')
})

test('a lane taken off and added again sends its line again, changed or not', async ($, on) => {
  const at = engine(on)
  await begin($, at)
  const lines = () => at.posted('news').filter(n => n.line).length
  at.send({ type: 'on' })
  await at.settle()
  at.send({ type: 'off', home: null })
  await at.settle()
  const before = lines()
  at.send({ type: 'on' })
  await at.settle()
  expect(lines()).toBe(before + 1)
})

test('a fresh start with no lane named starts nothing', async ($, on) => {
  const at = engine(on, { role: 'pergola' })
  await begin($, at)
  for (const lane of [undefined, '  ']) expect((await $.tool.run({ tool: 'mcp__trellis__tend', kind: 'fresh', lane })).deny).toMatch(/Say which lane/)
  expect(at.ran.some(argv => argv.includes('--bg'))).toBe(false)
})

test('a note or a step that did not reach its lane comes back to be sent again', async ($, on) => {
  const at = engine(on, { role: 'pergola', refuse: verb => (verb === 'tend' || verb === 'press' ? 'Sleep timer has closed' : null) })
  await begin($, at)
  const notice = () => at.posted('state').at(-1).notice
  at.press({ type: 'laneTend', lane: 'x', kind: 'answer', note: 'Use the other key' })
  await at.settle()
  expect(notice()).toMatchObject({ tone: 'critical', restore: { key: 'tend-x', text: 'Use the other key', lane: 'x', kind: 'answer' } })
  at.press({ type: 'lane', lane: 'x', act: { type: 'fill', id: 's1', blank: 'what', value: 'the cart', draft: 'fill-s1-what' } })
  await at.settle()
  expect(notice().restore).toEqual({ key: 'fill-s1-what', text: 'the cart', lane: 'x' })
})

test('a session taken on halfway hears what a lane is with its next tool result, once', async ($, on) => {
  const at = engine(on, { role: 'lane' })
  on('tool.call', { tool: 'Read' }, () => ({ result: 'the file' }))
  on('turn.complete', () => ({ text: '' }))
  await begin($, at)
  await at.settle()
  await $.turn.start({ turnId: 't1', text: 'go' })
  await at.settle()
  const first = await $.tool.call({ tool: 'Read', file_path: '/a' })
  expect(first.context).toEqual(['the lane.md text'])
  expect((await $.tool.call({ tool: 'Read', file_path: '/a' })).context ?? []).toEqual([])
})

test('the win follows what the person says, one look for each message, and says when it moved', async ($, on) => {
  const talk = [{ role: 'user', text: 'stop retaking screenshots', toolUses: [] }, { role: 'assistant', text: 'On it', toolUses: [] }]
  let answer = 'WHO: Pat\nWIN: Screens stay current without retakes\nTRACK: on\nWHY: Plan fits'
  const at = engine(on, { role: 'lane', haiku: () => answer, talk, words: () => 'Win: The catalog exists' })
  await begin($, at)
  await at.pass(2000)
  const told = () => at.posted('tell').at(-1)
  expect(told()).toMatchObject({ win: 'Screens stay current without retakes', track: { state: 'on', why: 'Plan fits' } })
  // Nothing new was said, so nobody asks again
  await at.pass(300_000)
  expect(at.asked.length).toBe(1)

  talk.push({ role: 'user', text: 'Sam will never remember that', toolUses: [] })
  answer = "WHO: Sam\nWIN: Sam's screenshots save themselves\nTRACK: on\nWHY: Nothing to remember"
  await $.prompt.submit({ text: 'Sam will never remember that', origin: { kind: 'composer' } })
  await at.pass(50_000)
  expect(at.asked.length).toBe(2)
  expect(at.asked[1].prompt).toContain('<win>Screens stay current without retakes</win>')
  expect(told()).toMatchObject({ win: "Sam's screenshots save themselves", track: { state: 'updated' } })

  talk.push({ role: 'user', text: 'that is not what I asked for', toolUses: [] })
  answer = "WHO: Sam\nWIN: sam's screenshots save themselves.\nTRACK: iffy\nWHY: Pushback not settled"
  await $.prompt.submit({ text: 'that is not what I asked for', origin: { kind: 'composer' } })
  await at.pass(50_000)
  expect(told()).toMatchObject({ win: "Sam's screenshots save themselves", track: { state: 'iffy' } })
  expect(at.asked.every(a => a.model === 'haiku')).toBe(true)

  // Claude's own idea of it never takes the place of what the person's words came to
  const before = at.posted('tell').length
  await step($, 1)
  await at.settle()
  expect(at.posted('tell').length).toBe(before)
})

test('a lane whose turn is over still counts as working while its background agents run', async ($, on) => {
  let status = 'busy'
  const at = engine(on, { role: 'lane', doing: () => status })
  await begin($, at)
  const last = () => at.posted('news').filter(n => n.line).at(-1).line
  expect(last().busy).toBe(true)
  status = 'idle'
  await $.session.state({ status: 'idle' })
  await at.pass(3000)
  expect(last().busy).toBe(false)
})

test('a resumed lane shows where it got to before it does anything', async ($, on) => {
  const at = engine(on, { role: 'lane', card: { doing: { act: 'Run the tests', at: 5 }, updates: [{ status: 'Nearly there', points: ['One test left'], at: 4, piece: '' }] } })
  await begin($, at)
  const { doing, updates } = at.posted('news').find(n => n.line).line
  expect(doing.main.act).toBe('Run the tests')
  expect(updates).toEqual([{ mood: '', status: 'Nearly there', points: ['One test left'], at: 4, piece: '' }])
})

test('a note for a busy lane rides on its next tool result, and one that comes too late gets a turn', async ($, on) => {
  const at = engine(on, { role: 'lane' })
  on('tool.call', { tool: 'Read' }, () => ({ result: 'text' }))
  on('turn.complete', () => ({ text: '' }))
  await begin($, at)
  await $.turn.start({ turnId: 't1', text: 'go' })
  at.send({ type: 'note', kind: 'bonk', note: 'Wrong folder', later: false, isLast: false })
  await at.settle()
  expect(at.prompts).toEqual([])
  const read = await $.tool.call({ tool: 'Read', file_path: '/a' })
  expect(read.context).toEqual(['the lane.md text', 'From the pergola: Bonk. Wrong folder.'])
  expect((await $.tool.call({ tool: 'Read', file_path: '/a' })).context ?? []).toEqual([])

  at.send({ type: 'note', kind: 'bonk', note: 'One more thing', later: false, isLast: false })
  await at.settle()
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  await at.settle()
  expect(at.prompts.map(p => p.text)).toEqual(['From the pergola: Bonk. One more thing.'])
})

test('a lane says a note was read once Claude has it, and hands back the line that answers it', async ($, on) => {
  const at = engine(on, { role: 'lane', words: () => 'Got it: the rule goes in too\nBuilding both apps' })
  on('tool.call', { tool: 'Read' }, () => ({ result: 'text' }))
  await begin($, at)
  await $.turn.start({ turnId: 't1', text: 'go' })
  at.send({ type: 'note', n: 7, kind: 'encourage', note: 'Docs too', later: false, isLast: false })
  await at.settle()
  expect(at.posted('news').some(n => n.read)).toBe(false)
  const read = await $.tool.call({ tool: 'Read', file_path: '/a' })
  await at.settle()
  expect(read.context.at(-1)).toMatch(/^From the pergola: Docs too\. .*Got it:/)
  expect(at.posted('news').filter(n => n.read).map(n => n.read)).toEqual([[7]])
  await step($, 1)
  await at.pass(2000)
  expect(at.posted('news').find(n => n.answered).answered).toEqual([{ n: 7, text: 'The rule goes in too' }])
  expect(at.posted('news').filter(n => n.line).at(-1).line.updates[0].status).toBe('Building both apps')
})

test('a note that gives an idle lane a turn is read when that turn starts', async ($, on) => {
  const at = engine(on, { role: 'lane' })
  await begin($, at)
  at.send({ type: 'note', n: 8, kind: 'bonk', note: 'Wrong folder', later: false, isLast: false })
  await at.settle()
  expect(at.posted('news').some(n => n.read)).toBe(false)
  await $.turn.start({ turnId: 't1', text: at.prompts[0].text })
  await at.settle()
  expect(at.posted('news').filter(n => n.read).map(n => n.read)).toEqual([[8]])
})

test('a note the person typed says so, and the pergola\'s Claude can never pass its own off as theirs', async ($, on) => {
  const at = engine(on, { role: 'lane' })
  await begin($, at)
  at.send({ type: 'note', n: 9, kind: 'answer', note: 'Yes, push it', later: false, isLast: false, isPerson: true })
  await at.settle()
  expect(at.prompts[0].text).toMatch(/^From the person, typed on the pergola: Yes, push it\./)
})

test('a tend from the pergola\'s Claude is never marked as the person\'s', async ($, on) => {
  const at = engine(on, { role: 'pergola' })
  await begin($, at)
  await $.tool.run({ tool: 'mcp__trellis__tend', kind: 'answer', lane: 'Sleep timer', note: 'Push it', isPerson: true })
  expect(at.posted('tend').at(-1).isPerson).toBe(false)
})
