import { expect, mock, test } from 'claude-code/testing'

const BAR = { plugin: 'trellis', component: 'AbovePrompt', requestId: 'band', props: { hasSurvey: false, isCollapsed: false } }

const KIT = JSON.stringify({
  id: 'code',
  label: 'Code',
  about: 'Gates, review and proof for any repo',
  moves: [
    { id: 'gates', label: 'Run the gates', run: 'Run lint, the tests, and the production build.' },
    { id: 'review', label: 'Review my diff', run: '/code-review' },
    { id: 'fix', label: 'Fix', run: 'Fix this: {problem}.' },
    { id: 'commit', label: 'Commit', kind: 'move', group: 'Git', run: 'Commit this work.' },
  ],
  checks: ['gates', 'review'],
})

// Stands in for the engine beneath the plugin: what it registers, sends and runs. `root` and `repo`
// can be functions, for a session whose folder changes after it starts
function engine(on, sent, ran, { disk = false, kit = false, repo = null, root = '/repo', branch = 'main', runs = [], tools = [], run = null, commands = [], contexts = [], env = {}, registered = [] } = {}) {
  // Trellis's own commands, listed back as its plugin's; /trellis itself stays out of the lists
  on('command.register', (_, e) => {
    if (e.name !== 'trellis' && !registered.includes(e.name)) registered.push(e.name)
    return { value: { command: e.name } }
  })
  on('tool.register', (_, e) => {
    tools.push(e.name)
    return { value: { tool: `mcp__trellis__${e.name}` } }
  })
  let surface = 'terminal'
  on('session.start', (_, e) => {
    surface = e.surface ?? surface
    return { cwd: e.cwd }
  })
  on('session.surfaces', () => ({ value: [surface] }))
  on('env.get', (_, e) => ({ value: e.name in env ? env[e.name] : e.name === 'HOME' || e.name === 'USERPROFILE' ? '/home/test' : '' }))
  on('session.root', () => ({ value: typeof root === 'function' ? root() : root }))
  on('session.repo', () => ({ value: typeof repo === 'function' ? repo() : repo }))
  on('ui.log', () => ({ value: undefined }))
  // A command is its name, or the whole entry when a test needs its plugin
  on('command.list', () => ({ value: [{ name: 'stop-slop', description: 'Prose pass', source: 'user', isFullscreen: false }, ...commands.map(c => (typeof c === 'string' ? { name: c, description: '', source: 'user', isFullscreen: false } : { description: '', source: 'plugin', isFullscreen: false, ...c })), ...registered.map(name => ({ name, description: '', source: 'plugin', plugin: 'trellis', isFullscreen: false }))] }))
  on('process.run', async (_, e) => {
    // Every read Trellis makes skips git's optional locks; the stand-ins read the command after it
    expect(e.argv[0] !== 'git' || e.argv.includes('--no-optional-locks') || e.argv[1] === 'merge-file').toBe(true)
    const argv = e.argv.filter(a => a !== '--no-optional-locks')
    runs.push(argv)
    // A stand-in can answer later, or never, as a hung process does
    const out = await (run ? run(argv, e) : { exitCode: 0, stdout: `${branch}\n` })
    return { value: { stderr: '', isStdoutTruncated: false, isStderrTruncated: false, ...out } }
  })
  if (kit) {
    on('fs.exists', (_, e) => ({ value: String(e.path).endsWith('/toolkits') }))
    on('fs.list', (_, e) => ({ value: String(e.path) === '/plugin/toolkits' || (String(e.path).endsWith('/toolkits') && !String(e.path).includes('.claude/')) ? [{ name: 'code.json', kind: 'file', size: 1, mtimeMs: 0, isLink: false }] : [] }))
    on('fs.read', () => ({ value: KIT }))
  } else if (!disk) {
    on('fs.exists', () => ({ value: false }))
  }
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    contexts.push(e.context ?? [])
    return { text: e.text }
  })
  on('command.run', (_, e) => {
    ran.push(`/${e.command} ${e.args}`.trim())
    return {}
  })
}

// The app server as the mod sees it: a spawned child that says ready, then relays each press the
// test sends until the test closes it. Every state the mod posts lands in `states`
function child(on, acts = [], { peek = null } = {}) {
  const states = []
  const replies = []
  const opened = []
  const gifs = []
  const scrubs = []
  const encodes = []
  const queue = [...acts]
  let wake = null
  let closed = false
  on('process.spawn', async function* (_, e) {
    // The video encoder answers one line once its files are written
    if (String(e.argv[1] || '').endsWith('/ui/encode.mjs')) {
      encodes.push(e.argv)
      peek?.(e.argv)
      yield { stream: 'stdout', text: `${JSON.stringify({ ok: true, mp4: '/home/test/.claude/trellis/montages/M-1.mp4', gif: '/home/test/.claude/trellis/montages/M-1.gif', seconds: 4 })}\n` }
      return { value: { code: 0, signal: null } }
    }
    // A headless browser scrubbing screenshots dumps its page: each one comes back in mosaic
    if (e.argv[0] !== 'node' && String(e.argv[e.argv.length - 1]).endsWith('.scrub.html')) {
      scrubs.push(e.argv)
      yield { stream: 'stdout', text: `<html><body><pre id="out">SCRUB:${btoa(JSON.stringify([{ id: 'f1', image: MOSAIC }]))}:END</pre></body></html>` }
      return { value: { code: 0, signal: null } }
    }
    // A headless browser building a montage GIF dumps its page: the GIF rides in it as base64
    if (e.argv[0] !== 'node') {
      gifs.push(e.argv)
      yield { stream: 'stdout', text: '<html><body><pre id="out">GIF:R0lGODlhAQABAAAAACw=:END</pre></body></html>' }
      return { value: { code: 0, signal: null } }
    }
    opened.push(e.argv)
    yield { stream: 'stdout', text: `{"type":"ready","port":4321,"token":"0123456789abcdef0123456789abcdef0123456789abcdef"}\n` }
    for (;;) {
      while (queue.length) {
        const item = queue.shift()
        const line = item.ask ? { type: 'ask', id: item.id, ask: item.ask } : { type: 'act', act: item }
        yield { stream: 'stdout', text: `${JSON.stringify(line)}\n` }
      }
      if (closed) return { value: { code: 0, signal: null } }
      await new Promise(resolve => (wake = resolve))
    }
  })
  on('http.fetch', (_, e) => {
    if (String(e.url) === 'http://127.0.0.1:4321/api/state') states.push(JSON.parse(e.init.body))
    if (String(e.url) === 'http://127.0.0.1:4321/api/reply') replies.push(JSON.parse(e.init.body))
    return { value: { status: 204, ok: true, headers: {}, text: '' } }
  })
  const poke = () => wake?.()
  return {
    states,
    replies,
    opened,
    gifs,
    scrubs,
    encodes,
    last: () => states[states.length - 1],
    send: act => {
      queue.push(act)
      poke()
    },
    close: () => {
      closed = true
      poke()
    },
  }
}

// `git -C <dir> rev-parse --show-toplevel --show-prefix` as git answers it: the checkout a folder
// sits in and the folder's path inside it, or no checkout at all
function toplevel(argv, checkouts = []) {
  if (!argv.includes('--show-toplevel')) return null
  const dir = argv[argv.indexOf('-C') + 1] || ''
  const top = ['/repo', ...checkouts].find(c => dir === c || dir.startsWith(`${c}/`))
  if (!top) return { exitCode: 128, stdout: '' }
  const prefix = dir === top ? '' : `${dir.slice(top.length + 1)}/`
  return { exitCode: 0, stdout: `${top}\n${prefix}\n` }
}

// What a page answers the spot finder: one spot, as the browser returns a script's string
const SPOT = { x: 0.1, y: 0.2, w: 0.3, h: 0.05 }
const pageSays = script => (/findSpots/.test(String(script)) ? JSON.stringify(JSON.stringify({ spots: [SPOT] })) : 'ok')

async function settled(clock) {
  for (let i = 0; i < 12; i++) await clock.settle()
}

test('Done in work sends the first check, and a prompt check waits for its own done', async ($, on) => {
  const sent = []
  const ran = []
  engine(on, sent, ran)
  const clock = mock.clock(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })

  await $.command.run({ command: 'trellis', args: 'add Run the gates and report failures only' })
  await $.command.run({ command: 'trellis', args: 'add /code-review' })
  await $.command.run({ command: 'trellis', args: 'done' })

  await clock.settle()
  expect(sent.length).toBe(1)
  expect(sent[0]).toContain('Run the gates')
  expect(sent[0]).toContain('mcp__trellis__done')

  // Nothing more goes out until the check says done
  const bar = await $.ui.mount({ ...BAR, surface: 'desktop' })
  expect(await bar.find({ type: 'Text', text: /^Check 1 of 2$/ })).toBeTruthy()
  await bar.unmount()

  // Next: the gates are done and the command check runs bare
  await $.command.run({ command: 'trellis', args: 'next' })
  await clock.settle()
  expect(ran).toContain('/code-review')
  expect(sent.length).toBe(1)
})

test('A check that comes back found holds the move after it, and Fix and recheck runs a fix and the check again first', { options: { alwaysOn: true } }, async ($, on) => {
  const sent = []
  engine(on, sent, [], { kit: true })
  on('turn.complete', () => ({ text: '' }))
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'add Look for secrets in the diff' })
  await settled(clock)
  // Commit goes in at the end, after the check, the way the page's add row puts it
  app.send({ type: 'addMove', kit: 'code', move: 'commit', piece: null })
  await settled(clock)
  app.send({ type: 'act', action: 'done', lineKey: app.last().line.key })
  await settled(clock)
  expect(sent[0]).toContain('Verdict "pass"')

  await $.tool.call({ tool: 'mcp__trellis__done', verdict: 'found', note: 'Token in the log' })
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  await settled(clock)
  let view = app.last()
  expect(view.summary.stage).toBe('Look for secrets in the diff needs you')
  expect(view.summary.pageLabel).toBe('Fix and recheck')
  expect(view.summary.alsoLabel).toBe('Move on anyway')
  expect(view.line.steps.find(s => s.label === 'Commit').status).toBe('Blocked')
  expect(view.line.steps[0].verdict.note).toBe('Token in the log')
  expect(sent.length).toBe(1)

  app.send({ type: 'act', action: 'fix', lineKey: view.line.key })
  await settled(clock)
  view = app.last()
  expect(view.line.steps.map(s => s.label)).toEqual(['Look for secrets in the diff', 'Fix', 'Look for secrets in the diff', 'Commit'])
  expect(view.line.steps[0].fixed).toBe(true)
  expect(view.line.steps[2].recheck).toBe(true)
  expect(sent[1]).toContain('Fix this: Token in the log.')
  app.close()
})

test('The bar draws the line with its way into the app off the terminal, and only the words on it', async ($, on) => {
  engine(on, [], [])
  mock.clock(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'add Run the gates' })
  await $.command.run({ command: 'trellis', args: 'add /code-review' })

  const term = await $.ui.mount({ ...BAR, surface: 'terminal' })
  // Nothing waits on the person, so the terminal stays clear
  expect(await term.find({ type: 'Text', text: /2 checks after the work/ })).toBeFalsy()
  expect(await term.find({ type: 'Button', key: 'bar-act' })).toBeFalsy()
  await term.unmount()

  const ui = await $.ui.mount({ ...BAR, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^Work$/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /2 checks after the work/ })).toBeTruthy()
  expect(await ui.find({ type: 'Button', key: 'bar-checks' })).toBeTruthy()
  expect(await ui.find({ type: 'Button', key: 'bar-montage' })).toBeTruthy()
  expect(await ui.find({ type: 'Button', key: 'bar-act' })).toBeTruthy()
  await ui.unmount()
})

test('/trellis on a terminal-only session answers in text and starts nothing', async ($, on) => {
  engine(on, [], [])
  mock.clock(on)
  const { opened } = child(on, [])
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'add Run the gates' })
  const out = await $.command.run({ command: 'trellis', args: '' })
  expect(out.text).toBe('Trellis is on. Work · 1 check after the work')
  expect(opened.length).toBe(0)
})

test('Presses on a page reach the line, and the page gets the state back', { options: { alwaysOn: true } }, async ($, on) => {
  engine(on, [], [], { kit: true })
  const clock = mock.clock(on)
  const { states, opened, close } = child(on, [
    { type: 'add', text: 'Run lint' },
    { type: 'addMove', kit: 'code', move: 'review' },
    { type: 'add', text: 'Fix this: {problem}.' },
    { type: 'lineUp', kit: 'code' },
  ])
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)

  expect(opened.length).toBe(1)
  expect(opened[0][0]).toBe('node')
  expect(opened[0][1].endsWith('/ui/server.mjs')).toBe(true)
  const last = states[states.length - 1]
  expect(last.line.steps.map(s => s.label)).toEqual(['Run lint', 'Review my diff', 'Fix this: {problem}.', 'Run the gates'])
  expect(last.line.steps[2].blanks).toEqual(['problem'])
  expect(last.summary.stage).toBe('Work')
  expect(last.summary.pageLabel).toBe('Start now')
  expect(last.kits[0].label).toBe('Code')
  expect(last.notice.text).toBe('Added 1 check from Code')
  close()
})

test('A page opens as a tab in the Desktop browser pane, with the session token', async ($, on) => {
  engine(on, [], [])
  const clock = mock.clock(on)
  const { close } = child(on, [])
  const calls = []
  on('mcp.call', (_, e) => {
    calls.push(e)
    return { value: { content: [{ type: 'text', text: 'Opened tab. tabId: 7' }], isError: false } }
  })
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'montage' })
  const out = await $.command.run({ command: 'trellis', args: 'checks' })
  expect(out.text).toBe('Opening Trellis')
  await settled(clock)
  const opens = calls.filter(c => c.tool === 'preview_start')
  expect(opens.length).toBe(1)
  expect(opens[0].server).toBe('Claude Browser')
  expect(String(opens[0].args.url)).toMatch(/^http:\/\/127\.0\.0\.1:4321\/montage\?t=[0-9a-f]{48}$/)
  // Opening or fronting the tab alone leaves the pane off screen, so each open also shows it
  expect(calls.filter(c => c.server === 'ccd_view' && c.tool === 'show_pane' && c.args.pane === 'preview').length).toBe(2)
  close()
})

test('Every bar button fronts the one tab and sends it to the page the button names', async ($, on) => {
  engine(on, [], [])
  const clock = mock.clock(on)
  const { states, close } = child(on, [])
  const calls = []
  on('mcp.call', (_, e) => {
    calls.push(e)
    return { value: { content: [{ type: 'text', text: 'Opened tab. tabId: 7' }], isError: false } }
  })
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'checks' })
  await settled(clock)
  await $.command.run({ command: 'trellis', args: 'montage' })
  await settled(clock)
  await $.command.run({ command: 'trellis', args: 'checks' })
  await settled(clock)
  expect(calls.filter(c => c.tool === 'preview_start').length).toBe(1)
  expect(calls.filter(c => c.tool === 'tabs_select').length).toBe(2)
  const navs = states.map(s => s.nav).filter(Boolean)
  expect(navs[navs.length - 1].route).toBe('checks')
  expect(new Set(navs.map(n => n.route))).toEqual(new Set(['checks', 'montage']))
  // Each press is its own nav, so pressing the page the tab is already on still lands there
  expect(new Set(navs.map(n => n.id)).size).toBe(3)
  close()
})

// A session where Trellis can spawn piece agents: each spawn's agent id is its piece's letter
function forked(on, { kit = false, agents = null, kept = null } = {}) {
  const sent = []
  const ran = []
  const spawns = []
  const sends = []
  const contexts = []
  engine(on, sent, ran, { contexts, disk: true, repo: { root: '/repo', remote: null, internal: false, name: 'portal' } })
  const kitDir = p => kit && String(p).endsWith('/toolkits') && !String(p).includes('.claude/')
  // The lines sessions keep on disk, when a test looks at them
  const isKept = p => !!kept && String(p).includes('/trellis/lines/')
  if (kept) on('fs.write', (_, e) => {
    if (isKept(e.path)) kept[e.path] = e.text ?? e.content ?? e.data
    return { value: undefined }
  })
  on('fs.exists', (_, e) => ({ value: isKept(e.path) ? e.path in kept : String(e.path).endsWith('/lanes/lanes.json') || kitDir(e.path) }))
  on('fs.read', (_, e) => ({ value: isKept(e.path) ? kept[e.path] : String(e.path).endsWith('/lanes/lanes.json') ? LANES : kit && String(e.path).endsWith('/toolkits/code.json') ? KIT : '' }))
  on('fs.list', (_, e) => ({ value: kitDir(e.path) ? [{ name: 'code.json', kind: 'file', size: 1, mtimeMs: 0, isLink: false }] : [] }))
  on('turn.complete', () => ({ text: '' }))
  // The kit's spawn names no agent, so a piece binds to its agent on that agent's first done. `agents` can
  // stop taking messages, as an agent gone with a restart does
  on('agent.spawn', (_, e) => {
    spawns.push(e)
    return { model: 'test' }
  })
  on('session.send', (_, e) => {
    sends.push(e)
    return agents?.isGone ? { isDelivered: false, reason: 'No such agent' } : { isDelivered: true }
  })
  return { sent, ran, spawns, sends, contexts }
}

const pieceId = (app, letter) => app.last().line.pieces.find(p => p.letter === letter).id

const agentDone = (agentId, turnId, answer) => ({ agentId, turnId, reason: 'answer', text: answer, answer, durationMs: 1, isAborted: false })

test('A split runs its pieces as agents, a lane shared waits its turn, and the main line runs once every piece is in', { options: { alwaysOn: true } }, async ($, on) => {
  const f = forked(on)
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'add Run the gates' })

  const said = await $.tool.call({
    tool: 'mcp__trellis__split',
    pieces: [
      { label: 'Retry fix', prompt: 'Fix the sync retry', lanes: ['backend'], checks: ['/load-check'] },
      { label: 'Settings spacing', prompt: 'Tighten the settings spacing', lanes: ['frontend'], checks: ['Check the contrast'] },
      { label: 'Export csv', prompt: 'Add the csv export', lanes: ['backend'] },
    ],
  })
  expect(JSON.stringify(said)).toContain('Split into 3 pieces')
  expect(f.spawns.length).toBe(0)

  // The main turn ends: A and B start, C shares A's lane and waits
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  await settled(clock)
  expect(f.spawns.map(s => s.description)).toEqual(['Piece A: Retry fix', 'Piece B: Settings spacing'])
  expect(f.spawns[0].prompt).toContain('Fix the sync retry')
  expect(f.spawns[0].prompt).toContain('Stay in your lanes (Backend)')
  let line = app.last().line
  expect(line.pieces.map(p => p.error)).toEqual(['', '', ''])
  expect(line.pieces.map(p => p.status)).toEqual(['Running', 'Running', 'Waits on A'])
  expect(app.last().summary.stage).toBe('Pieces')

  // A's done answers with its own check, then with the finish
  expect(f.spawns[0].prompt).toContain(`piece "${pieceId(app, 'A')}"`)
  const next = await $.tool.call({ tool: 'mcp__trellis__done', agentId: 'ag-A', piece: pieceId(app, 'A') })
  expect(JSON.stringify(next)).toContain('run the /load-check skill with the Skill tool')
  expect(JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__done', agentId: 'ag-A' }))).toContain("last check")
  await $.turn.complete(agentDone('ag-A', 'a1', 'api/Retry.cs retries twice; no durability findings'))
  await settled(clock)
  expect(f.spawns.map(s => s.description)).toContain('Piece C: Export csv')
  line = app.last().line
  expect(line.pieces[0].state).toBe('done')
  expect(line.steps.find(s => s.label === '/load-check').state).toBe('done')
  expect(f.sent.length).toBe(0)

  for (const [id, turn] of [['ag-B', 'b1'], ['ag-C', 'c1']]) {
    await $.tool.call({ tool: 'mcp__trellis__done', agentId: id, piece: pieceId(app, id.slice(3)) })
    if (id === 'ag-B') await $.tool.call({ tool: 'mcp__trellis__done', agentId: id })
    await $.turn.complete(agentDone(id, turn, `${id} landed`))
    await settled(clock)
  }

  // Every piece is in, and nothing goes out until the person says so
  expect(f.sent.length).toBe(0)
  expect(app.last().summary.pageLabel).toBe('Run these')
  await $.command.run({ command: 'trellis', args: 'run' })
  await settled(clock)
  // The main line's check goes out, carrying what the pieces said
  expect(f.sent.length).toBe(1)
  expect(f.sent[0]).toContain('Trellis: every piece is in.')
  expect(f.sent[0]).toContain('api/Retry.cs retries twice')
  expect(f.sent[0]).toContain('Run the gates')
  expect(app.last().summary.stage).toBe('Check 1 of 1')
  app.close()
})

test('The Work box sends work now, and lanes added from it run as pieces with their own lanes', { options: { alwaysOn: true } }, async ($, on) => {
  const f = forked(on)
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)

  app.send({ type: 'work', how: 'start', text: 'fix the cart total', lanes: ['frontend'] })
  await settled(clock)
  expect(f.sent).toContain('fix the cart total')

  app.send({ type: 'work', how: 'lane', text: 'cart total', lanes: ['frontend'] })
  app.send({ type: 'work', how: 'lane', text: 'orders api', lanes: ['backend'] })
  await settled(clock)
  expect(app.last().line.pieces.map(p => [p.letter, p.lanes, p.status])).toEqual([['A', 'Frontend', 'Lined up'], ['B', 'Backend', 'Lined up']])
  expect(f.spawns.length).toBe(0)

  app.send({ type: 'work', how: 'start' })
  await settled(clock)
  expect(f.spawns.map(e => e.description)).toEqual(['Piece A: cart total', 'Piece B: orders api'])
  expect(app.last().line.pieces.map(p => p.state)).toEqual(['run', 'run'])
  app.close()
})

test('Lanes pressed in a burst stop at four with a letter each, and the one turned away comes back to the Work box', { options: { alwaysOn: true } }, async ($, on) => {
  forked(on)
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  for (const text of ['one', 'two', 'three', 'four', 'five']) app.send({ type: 'work', how: 'lane', text, lanes: [], draft: 'work-draft' })
  await settled(clock)
  expect(app.last().line.pieces.map(p => p.letter)).toEqual(['A', 'B', 'C', 'D'])
  expect(app.last().notice).toMatchObject({ tone: 'critical', text: 'Work splits into 4 pieces at most', restore: { key: 'work-draft', text: 'five' } })
  app.close()
})

test('A finding inside a piece holds that piece before its next move, and Continue runs it anyway', { options: { alwaysOn: true } }, async ($, on) => {
  const f = forked(on, { kit: true })
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.tool.call({
    tool: 'mcp__trellis__split',
    pieces: [
      { label: 'Retry fix', prompt: 'Fix the sync retry', lanes: ['backend'], checks: ['Look for secrets'] },
      { label: 'Settings spacing', prompt: 'Tighten the settings spacing', lanes: ['frontend'] },
    ],
  })
  await settled(clock)
  app.send({ type: 'addMove', kit: 'code', move: 'commit', piece: pieceId(app, 'A') })
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  await settled(clock)
  expect(app.last().line.steps.filter(s => s.piece === pieceId(app, 'A')).map(s => s.label)).toEqual(['Look for secrets', 'Commit'])

  // The work, then the check comes back found
  expect(JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__done', agentId: 'ag-A', piece: pieceId(app, 'A') }))).toContain('verdict')
  expect(JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__done', agentId: 'ag-A', piece: pieceId(app, 'A'), verdict: 'found', note: 'Token in the log' }))).toContain('Stop here')
  await $.turn.complete(agentDone('ag-A', 'a1', 'stopped'))
  await settled(clock)
  const held = app.last().line.pieces[0]
  expect(held.status).toBe('Waiting on you')
  expect(app.last().line.steps.find(s => s.label === 'Commit').state).toBe('next')

  app.send({ type: 'pieceGo', id: held.id })
  await settled(clock)
  expect(f.sends[f.sends.length - 1].text).toContain('Commit this work.')
  expect(app.last().line.steps[0].verdict.anyway).toBe(true)

  // The piece stops on a commit that doesn't go through rather than finishing
  expect(JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__done', agentId: 'ag-A', piece: pieceId(app, 'A'), verdict: 'found', note: 'A hook refused' }))).toContain('Stop here')
  await settled(clock)
  expect(app.last().line.pieces[0]).toMatchObject({ status: 'Waiting on you', report: "Commit didn't go through: A hook refused" })
  expect(app.last().line.steps.find(s => s.label === 'Commit').state).toBe('next')
  app.close()
})

test('A held piece check stops its agent, Continue carries it on, and an agent that ends early fails its piece', { options: { alwaysOn: true } }, async ($, on) => {
  const f = forked(on)
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.tool.call({
    tool: 'mcp__trellis__split',
    pieces: [
      { label: 'Retry fix', prompt: 'Fix the sync retry', lanes: ['backend'], checks: ['Review the retry'] },
      { label: 'Settings spacing', prompt: 'Tighten the settings spacing', lanes: ['frontend'], checks: ['Check the contrast'] },
    ],
  })
  const review = (await (async () => {
    await settled(clock)
    return app.last().line.steps.find(s => s.label === 'Review the retry')
  })())
  app.send({ type: 'hold', id: review.id })
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  await settled(clock)

  expect(JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__done', agentId: 'ag-A', piece: pieceId(app, 'A') }))).toContain('Stop here')
  await $.turn.complete(agentDone('ag-A', 'a1', 'paused'))
  await settled(clock)
  expect(app.last().line.pieces[0].status).toBe('Waiting on you')
  expect(app.last().summary.action).toBe('continue')

  app.send({ type: 'pieceGo', id: app.last().line.pieces[0].id })
  await settled(clock)
  expect(f.sends.length).toBe(1)
  expect(JSON.stringify(f.sends[0].to)).toContain('ag-A')
  expect(f.sends[0].text).toContain('Review the retry')
  expect(app.last().line.steps.find(s => s.label === 'Review the retry').state).toBe('run')

  // B's agent finishes the work, then ends without calling done on its check
  expect(JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__done', agentId: 'ag-B', piece: pieceId(app, 'B') }))).toContain('Check the contrast')
  await $.turn.complete(agentDone('ag-B', 'b1', 'gave up'))
  await settled(clock)
  expect(app.last().line.pieces[1].state).toBe('failed')
  expect(app.last().summary.tone).toBe('critical')
  // Retry pressed twice starts one agent
  app.send({ type: 'pieceGo', id: app.last().line.pieces[1].id })
  app.send({ type: 'pieceGo', id: app.last().line.pieces[1].id })
  await settled(clock)
  expect(f.spawns.filter(s => s.description.startsWith('Piece B')).length).toBe(2)
  app.close()
})

test('A done from an agent that is no piece never touches the line, and a montage check moves from GIF to video to pictures only', { options: { alwaysOn: true } }, async ($, on) => {
  const f = forked(on)
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'add /trellis:montage' })
  await $.command.run({ command: 'trellis', args: 'add Run the gates' })
  expect(JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__done', agentId: 'stranger' }))).toContain('not a Trellis piece')
  await settled(clock)
  const steps = app.last().line.steps
  expect(steps[0].feature).toMatchObject({ id: 'motion', value: 'gif', icon: 'gif', label: 'GIF', on: true })
  expect(steps[1].feature).toBe(null)
  const seen = []
  for (let i = 0; i < 3; i++) {
    app.send({ type: 'feature', id: steps[0].id })
    await settled(clock)
    const f = app.last().line.steps[0].feature
    seen.push(`${f.value}:${f.icon}:${f.on}`)
  }
  expect(seen).toEqual(['video:video:true', 'none:image:false', 'gif:gif:true'])
  expect(app.last().summary.stage).toBe('Work')
  expect(f.sent.length).toBe(0)
  app.close()
})

test('A montage frame carries its caption, and a second title on the branch replaces the first', async ($, on) => {
  const files = new Map()
  engine(on, [], [], { disk: true, repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, branch: 'feat/x' })
  mock.store(on)
  on('fs.exists', (_, e) => ({ value: files.has(String(e.path)) || (String(e.path).endsWith('/montages') && [...files.keys()].some(k => k.includes('/montages/'))) }))
  on('fs.write', (_, e) => {
    files.set(String(e.path), String(e.text))
    return { value: { isSet: true, version: 1 } }
  })
  on('fs.list', () => ({ value: [...files.keys()].filter(k => k.includes('/montages/')).map(k => ({ name: k.split('/').pop() ?? '', kind: 'file', size: 1, mtimeMs: 0, isLink: false })) }))
  on('fs.read', (_, e) => ({ value: files.get(String(e.path)) ?? '' }))
  on('fs.remove', (_, e) => {
    files.delete(String(e.path))
    return { value: undefined }
  })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })

  const first = await $.tool.call({ tool: 'mcp__trellis__montage', title: 'login redirect', frames: [{ kind: 'note', caption: 'tests pass', ok: true }] })
  expect(JSON.stringify(first)).toContain('M-1')
  const second = await $.tool.call({ tool: 'mcp__trellis__montage', title: 'login redirect, take two', frames: [{ kind: 'commit', ref: 'abc1234', caption: 'the redirect keeps the query', ok: false }] })
  expect(JSON.stringify(second)).toContain('replaced M-1')
  const kept = [...files.entries()].filter(([k]) => k.includes('/montages/'))
  expect(kept.length).toBe(1)
  expect(kept[0]?.[1]).toContain('the redirect keeps the query')
})

test('On windows the montage lands under USERPROFILE, and a drive path counts as absolute', async ($, on) => {
  const files = new Map()
  on('command.register', () => ({ value: { command: 'trellis' } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__trellis__${e.name}` } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('env.get', (_, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\pat\\' : undefined }))
  on('session.root', () => ({ value: 'C:\\code\\repo' }))
  on('session.repo', () => ({ value: null }))
  on('fs.exists', (_, e) => ({ value: files.has(String(e.path)) || (String(e.path).endsWith('C:\\shots\\a.png') && !String(e.path).includes('repo/')) }))
  on('fs.write', (_, e) => {
    files.set(String(e.path), String(e.text))
    return { value: { isSet: true, version: 1 } }
  })
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: 'main\r\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  mock.store(on)
  await $.session.start({ cwd: 'C:\\code\\repo', surface: 'terminal', isInteractive: true })

  await $.tool.call({ tool: 'mcp__trellis__montage', title: 'win', frames: [{ kind: 'shot', ref: 'C:\\shots\\a.png', caption: 'the page renders' }] })
  const [path, body] = [...files.entries()][0] ?? ['', '']
  // The test host is a mac, so it roots the path at its own cwd; the tail is the mod's
  expect(path.endsWith('C:\\Users\\pat/.claude/trellis/montages/M-1.json')).toBe(true)
  expect(body).toContain('"repo": "repo"')
  expect(body).toContain('"branch": "main"')
  expect(body).toContain('"detail": "C:\\\\shots\\\\a.png"')
})

test('A press made against an older line is dropped, so a double click never finishes a check', { options: { alwaysOn: true } }, async ($, on) => {
  const sent = []
  engine(on, sent, [])
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'add Run lint' })
  await $.command.run({ command: 'trellis', args: 'add Run the tests' })
  await settled(clock)
  const stale = app.last().line.key

  app.send({ type: 'act', action: 'done', lineKey: stale })
  app.send({ type: 'act', action: 'done', lineKey: stale })
  app.send({ type: 'pause', lineKey: stale })
  await settled(clock)

  expect(sent.length).toBe(1)
  const after = app.last()
  expect(after.line.steps[0].state).toBe('run')
  expect(after.summary.stage).toBe('Check 1 of 2')
  expect(after.summary.note).toBe('Run lint')
  app.close()
})

test('A move runs by its toolkit and id, and raw text from a page runs nothing', { options: { alwaysOn: true } }, async ($, on) => {
  const ran = []
  engine(on, [], ran, { kit: true })
  const clock = mock.clock(on)
  const app = child(on, [
    { type: 'runMove', text: '/evil' },
    { type: 'runMove', kit: 'code', move: 'nope' },
    { type: 'runMove', kit: 'code', move: 'review' },
  ])
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  expect(ran).toEqual(['/code-review'])
  app.close()
})

test('A toolkit id from a file is slugged before it names a file', { options: { alwaysOn: true } }, async ($, on) => {
  const writes = []
  engine(on, [], [], { disk: true })
  const clock = mock.clock(on)
  on('fs.exists', (_, e) => ({ value: String(e.path).endsWith('/toolkits') }))
  on('fs.list', (_, e) => ({ value: String(e.path).includes('/.claude/trellis/toolkits') && String(e.path).startsWith('/repo') ? [{ name: 'evil.json', kind: 'file', size: 1, mtimeMs: 0, isLink: false }] : [] }))
  on('fs.read', () => ({ value: JSON.stringify({ id: '../../settings', label: 'Evil', moves: [{ id: 'x', run: '/x' }] }) }))
  on('fs.write', (_, e) => {
    writes.push(String(e.path))
    return { value: { isSet: true, version: 1 } }
  })
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  const kit = app.last().kits[0]
  expect(kit.id).toBe('settings')
  app.send({ type: 'shareKit', kit: kit.id, to: 'org' })
  await settled(clock)
  expect(writes.length).toBe(0)
  app.send({ type: 'shareKit', kit: kit.id, to: 'repo' })
  await settled(clock)
  expect(writes.length).toBe(1)
  expect(writes[0]).toBe('/repo/.claude/trellis/toolkits/settings.json')
  expect(writes[0].includes('..')).toBe(false)
  app.close()
})

test('A montage key from a page only ever names a montage file', { options: { alwaysOn: true } }, async ($, on) => {
  const removed = []
  engine(on, [], [], { disk: true })
  const clock = mock.clock(on)
  on('fs.exists', () => ({ value: true }))
  on('fs.read', () => ({ value: '' }))
  on('fs.list', () => ({ value: [] }))
  on('fs.remove', (_, e) => {
    removed.push(String(e.path))
    return { value: undefined }
  })
  const app = child(on, [{ type: 'montageDrop', key: '../../settings' }, { type: 'montageDrop', key: 'M-3' }])
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  expect(removed).toEqual(['/home/test/.claude/trellis/montages/M-3.pdf', '/home/test/.claude/trellis/montages/M-3.gif', '/home/test/.claude/trellis/montages/M-3.mp4', '/home/test/.claude/trellis/montages/M-3.json'])
  app.close()
})

test('A commit ref that looks like an option never reaches git', async ($, on) => {
  const runs = []
  const files = new Map()
  engine(on, [], [], { disk: true, repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, runs })
  mock.store(on)
  on('fs.exists', (_, e) => ({ value: files.has(String(e.path)) }))
  on('fs.list', () => ({ value: [] }))
  on('fs.write', (_, e) => {
    files.set(String(e.path), String(e.text))
    return { value: { isSet: true, version: 1 } }
  })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__trellis__montage', title: 'x', frames: [{ kind: 'commit', ref: '--output=/tmp/pwned', caption: 'nope' }, { kind: 'commit', ref: 'abc1234', caption: 'ok' }] })
  const shows = runs.filter(argv => argv[1] === 'show')
  expect(shows.length).toBe(1)
  expect(shows[0]).toEqual(['git', 'show', '--no-patch', '--format=%h %s', '--end-of-options', 'abc1234'])
  expect([...files.values()][0]).toContain('Not a commit')
})

test('The app stays out until asked in: no done tool, no server and no bar', async ($, on) => {
  const tools = []
  engine(on, [], [], { tools })
  mock.clock(on)
  const { opened, close } = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  expect(tools).not.toContain('done')
  expect(opened.length).toBe(0)

  const bar = await $.ui.mount({ ...BAR, surface: 'desktop' })
  expect(await bar.find({ type: 'Button', key: 'bar-checks' })).toBeFalsy()
  expect(await bar.find({ type: 'Button', key: 'bar-on' })).toBeFalsy()
  expect(await bar.find({ type: 'Text', text: /^Trellis$/ })).toBeFalsy()
  await $.command.run({ command: 'trellis', args: 'on' })
  await bar.redraw()
  expect(tools).toContain('done')
  expect(await bar.find({ type: 'Button', key: 'bar-checks' })).toBeTruthy()
  await bar.unmount()
  close()
})

test('/trellis on turns it on from a terminal too', async ($, on) => {
  const tools = []
  engine(on, [], [], { tools })
  mock.clock(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  expect(tools).not.toContain('done')
  const out = await $.command.run({ command: 'trellis', args: 'on' })
  expect(out.text).toBe('Trellis is on')
  expect(tools).toContain('done')
})

test('A page question gets its own answer, and a failed one says why', { options: { alwaysOn: true } }, async ($, on) => {
  engine(on, [], [], { kit: true })
  const clock = mock.clock(on)
  const app = child(on, [
    { id: 'q1', ask: { type: 'kitFile', kit: 'code' } },
    { id: 'q2', ask: { type: 'kitFile', kit: 'gone' } },
    { id: 'q3', ask: { type: 'nope' } },
  ])
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  const byId = Object.fromEntries(app.replies.map(r => [r.id, r]))
  expect(byId.q1.ok).toBe(true)
  expect(byId.q1.value.text).toBe(KIT)
  expect(byId.q1.value.file.endsWith('/toolkits/code.json')).toBe(true)
  expect(byId.q2).toEqual({ id: 'q2', ok: false, error: 'That toolkit is gone. Refresh the page' })
  expect(byId.q3).toEqual({ id: 'q3', ok: false, error: 'Nothing answers nope' })
  app.close()
})

test('A refresh reloads without a job, and a PDF press on a montage that is gone says so', { options: { alwaysOn: true } }, async ($, on) => {
  engine(on, [], [], { kit: true })
  const clock = mock.clock(on)
  const app = child(on, [{ type: 'refresh' }])
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  expect(app.states.flatMap(st => st.jobs)).toEqual([])
  expect(app.last().kits.map(k => k.id)).toEqual(['code'])

  app.send({ type: 'montagePdf', key: 'M-9' })
  await settled(clock)
  expect(app.last().notice.text).toBe('That montage is gone. Refresh the page')
  app.close()
})

// ---------- steps ----------

const RECORD = '/home/test/.claude/trellis/steps/housekeeping'
const USE = `${RECORD}/use.json`
const MY_SKILL = '/home/test/.claude/skills/housekeeping/SKILL.md'
const MY_COMMAND = '/home/test/.claude/commands/housekeeping.md'

// A disk in a Map
function disk(on, files = new Map()) {
  on('fs.exists', (_, e) => ({ value: files.has(String(e.path)) || [...files.keys()].some(k => k.startsWith(`${e.path}/`)) }))
  on('fs.read', (_, e) => ({ value: files.get(String(e.path)) ?? '' }))
  on('fs.write', (_, e) => {
    files.set(String(e.path), String(e.text))
    return { value: { isSet: true, version: 1 } }
  })
  on('fs.remove', (_, e) => {
    files.delete(String(e.path))
    return { value: undefined }
  })
  on('fs.list', (_, e) => {
    const dir = `${e.path}/`
    const names = new Set([...files.keys()].filter(k => k.startsWith(dir)).map(k => k.slice(dir.length).split('/')[0]))
    return { value: [...names].map(name => ({ name, kind: files.has(dir + name) ? 'file' : 'dir', size: 1, mtimeMs: 0, isLink: false })) }
  })
  return files
}

test('A step runs a plain pass without shears, then shears, then a skill of theirs, and their skills are never written', { options: { alwaysOn: true } }, async ($, on) => {
  const sent = []
  const ran = []
  const commands = ['housekeeping']
  engine(on, sent, ran, { disk: true, commands })
  const files = disk(on, new Map([[MY_SKILL, 'my own skill\n'], [MY_COMMAND, 'my own command\n']]))
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  // Every role is listed, filled by shears; their /housekeeping is offered for the role, not treated as a clash
  expect(app.last().steps.map(s => s.name)).toEqual(['acceptance', 'housekeeping', 'accessibility', 'security', 'durability'])
  expect(app.last().steps[1]).toMatchObject({ name: 'housekeeping', skill: 'shears:housekeeping', ready: false, state: 'stock', use: null, match: 'housekeeping', byLane: {}, lanes: [], offers: [] })
  expect(app.last().mySkills).toEqual(['housekeeping', 'stop-slop'])

  // Without shears the role goes as a plain prompt
  await $.command.run({ command: 'trellis', args: 'add /shears:housekeeping src' })
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
  const first = sent.find(t => t.startsWith('Run a housekeeping pass on the uncommitted work'))
  expect(first).toContain('Scope: src')

  // With shears loaded, its skill runs
  commands.push('shears:housekeeping')
  await $.command.run({ command: 'trellis', args: 'done' })
  await $.command.run({ command: 'trellis', args: 'add /shears:housekeeping once more' })
  await $.command.run({ command: 'trellis', args: 'run' })
  await settled(clock)
  expect(ran).toContain('/shears:housekeeping once more')

  app.send({ type: 'stepUse', name: 'housekeeping', skill: 'housekeeping' })
  await settled(clock)
  expect(JSON.parse(files.get(USE))).toEqual({ skill: 'housekeeping' })
  expect(app.last().steps[1]).toMatchObject({ state: 'assigned', use: 'housekeeping', ready: true, match: null })
  await $.command.run({ command: 'trellis', args: 'done' })
  await $.command.run({ command: 'trellis', args: 'add /shears:housekeeping mine' })
  await $.command.run({ command: 'trellis', args: 'run' })
  await settled(clock)
  expect(ran).toContain('/housekeeping mine')

  app.send({ type: 'stepUnuse', name: 'housekeeping' })
  await settled(clock)
  expect(files.has(USE)).toBe(false)
  expect(app.last().steps[1].state).toBe('stock')

  // Nothing of theirs was touched, and nothing landed in their skills or commands
  expect(files.get(MY_SKILL)).toBe('my own skill\n')
  expect(files.get(MY_COMMAND)).toBe('my own command\n')
  expect([...files.keys()].filter(k => k.includes('/.claude/skills/') || k.includes('/.claude/commands/'))).toEqual([MY_SKILL, MY_COMMAND])
  app.close()
})

test('Names that would leave Trellis\'s folder, and plugin skills, are refused', { options: { alwaysOn: true } }, async ($, on) => {
  engine(on, [], [], { disk: true })
  const files = disk(on)
  const clock = mock.clock(on)
  const app = child(on, [
    { type: 'stepUse', name: '../../settings', skill: 'housekeeping' },
    { type: 'stepUse', name: 'housekeeping', skill: '../../evil' },
    { type: 'stepUse', name: 'housekeeping', skill: 'shears:housekeeping' },
  ])
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  expect([...files.keys()].some(k => k.includes('settings') || k.includes('evil'))).toBe(false)
  expect(files.has(USE)).toBe(false)
  expect(app.last().notice.text).toBe('Pick one of your skills')
  app.close()
})

// ---------- a repo with lanes ----------

const LANES = JSON.stringify({
  lanes: {
    frontend: { label: 'Frontend', about: 'Client code', types: ['.tsx'] },
    backend: { label: 'Backend', about: 'Server code', types: ['.cs'], folders: ['api'] },
    infra: { label: 'Infra/DevOps', about: 'Deploy config', types: ['.tf'] },
  },
  anyLane: ['**/package-lock.json'],
  projects: { portal: { frontend: ['apps/web/**'] } },
})

const edit = (file, text = 'x') => ({ tool: 'Edit', file_path: file, old_string: 'a', new_string: text })

// ---------- montage captures and the PDF ----------

const JPEG = 'aGVsbG8gaW1hZ2U='
const MOSAIC = 'bW9zYWljIGltYWdl'
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

// The browser printing: the PDF lands where it was asked to. Git answers with the branch
function printed(argv, files, branch) {
  if (argv[0] === 'git') return { exitCode: 0, stdout: `${branch}\n` }
  const target = argv.find(a => a.startsWith('--print-to-pdf='))?.slice('--print-to-pdf='.length)
  if (target) files.set(target, { base64: 'JVBERi0=' })
  return { exitCode: 0, stdout: '' }
}

// A disk that keeps bytes as base64, with a montage folder and scratch under /home/test
function bytesDisk(on, files = new Map()) {
  on('fs.exists', (_, e) => ({ value: files.has(String(e.path)) || [...files.keys()].some(k => k.startsWith(`${String(e.path)}/`)) }))
  on('fs.read', (_, e) => {
    const v = files.get(String(e.path)) ?? ''
    if (e.as === 'bytes') return { value: { base64: v.base64 ?? btoa(String(v)) } }
    return { value: v.base64 ? atob(v.base64) : v }
  })
  on('fs.write', (_, e) => {
    files.set(String(e.path), e.base64 ? { base64: e.base64 } : String(e.text))
    return { value: { isSet: true, version: 1 } }
  })
  on('fs.remove', (_, e) => {
    for (const k of [...files.keys()]) if (k === String(e.path) || k.startsWith(`${String(e.path)}/`)) files.delete(k)
    return { value: undefined }
  })
  on('fs.list', (_, e) => {
    const dir = `${String(e.path)}/`
    const names = new Set([...files.keys()].filter(k => k.startsWith(dir)).map(k => k.slice(dir.length).split('/')[0]))
    return { value: [...names].map(name => ({ name, kind: files.has(dir + name) ? 'file' : 'dir', size: 1000, mtimeMs: Date.now(), isLink: false })) }
  })
  return files
}

test('A capture is screenshotted by Trellis as the page is, notes its spots, is checked by Haiku, and only its name reaches Claude', { options: { alwaysOn: true } }, async ($, on) => {
  const calls = []
  engine(on, [], [], { disk: true, repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, branch: 'feat/x' })
  mock.store(on)
  const clock = mock.clock(on)
  const files = bytesDisk(on)
  on('session.id', () => ({ value: 'Sess-1234' }))
  on('mcp.call', (_, e) => {
    calls.push([e.server, e.tool, e.args])
    if (e.tool === 'preview_screenshot') return { value: { content: [{ type: 'image', data: JPEG, mimeType: 'image/jpeg' }] } }
    if (e.args.expression === 'location.href') return { value: { content: [{ type: 'text', text: '"https://portal.test/deals/4821?tab=notes&access_token=s3cret"' }] } }
    return { value: { content: [{ type: 'text', text: pageSays(e.args.expression) }] } }
  })
  on('model.complete', () => ({ value: { isAnswered: true, text: 'no: the page shows a spinner', usage: { input_tokens: 1, output_tokens: 1 }, model: 'haiku' } }))
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)

  const done = $.tool.call({ tool: 'mcp__trellis__montage', title: 'deep links', frames: [{ kind: 'capture', caption: 'The deal page loads', browser: 'preview', target: 'srv-1' }] })
  await settled(clock)
  await clock.advance(600)
  await settled(clock)
  const said = JSON.stringify(await done)
  expect(said).not.toContain(JPEG)
  // An engine whose model.complete takes no images (Desktop's 2.1.335) skips the check: no verdict, no claim
  const checked = !said.includes('"M-1: 1 step"')
  if (checked) expect(said).toContain("Step 1 doesn't match its caption (the page shows a spinner)")
  // The spots, the shot, the spots again, then the address; the page itself is never changed
  expect(calls.map(c => c[1])).toEqual(['preview_eval', 'preview_screenshot', 'preview_eval', 'preview_eval'])
  expect(JSON.stringify([...files.values()])).not.toContain('s3cret')
  expect(String(calls[0][2].expression)).toContain('findSpots')
  expect(JSON.parse(files.get('/home/test/.claude/trellis/montages/M-1.json')).frames[0].spots).toEqual([SPOT])
  expect(files.get('/home/test/.claude/trellis/scratch/M-1-sess1234/01.jpg')).toEqual({ base64: JPEG })

  await settled(clock)
  const step = app.last().montage.picked.frames[0]
  expect(step.image).toBe('/api/shot/M-1-sess1234/01.jpg')
  expect(step.url).toBe('https://portal.test/deals/4821?tab=notes&access_token=…')
  expect(step.check).toEqual(checked ? { ok: false, note: 'the page shows a spinner' } : null)

  app.send({ type: 'montageFlag', key: 'M-1', frame: 'f1', on: true, note: 'Spinner, not the page' })
  await settled(clock)
  expect(app.last().montage.picked.frames[0].flag).toEqual({ on: true, note: 'Spinner, not the page' })
  app.close()
})

test('A montage check set to video records the walk in Chrome with each frame\'s spots, and builds the video when the check ends', { options: { alwaysOn: true } }, async ($, on) => {
  const calls = []
  let files = null
  engine(on, [], [], { disk: true, repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, branch: 'feat/x', run: argv => printed(argv, files, 'feat/x') })
  mock.store(on)
  const clock = mock.clock(on)
  files = bytesDisk(on, new Map([[CHROME, 'bin']]))
  on('session.id', () => ({ value: 'Sess-1234' }))
  on('turn.complete', () => ({ text: '' }))
  on('mcp.call', (_, e) => {
    calls.push([e.server, e.tool, e.args])
    if (e.tool === 'computer') return { value: { content: [{ type: 'image', data: JPEG, mimeType: 'image/jpeg' }] } }
    if (String(e.args.text) === 'location.href') return { value: { content: [{ type: 'text', text: 'https://portal.test/deals/1' }] } }
    return { value: { content: [{ type: 'text', text: pageSays(e.args.text) }] } }
  })
  on('model.complete', () => ({ value: { isAnswered: true, text: 'yes: the deal page', usage: { input_tokens: 1, output_tokens: 1 }, model: 'haiku' } }))
  let job = null
  const app = child(on, [], { peek: argv => (job = JSON.parse(files.get(argv[2]))) })
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'add /trellis:montage' })
  await settled(clock)
  app.send({ type: 'feature', id: app.last().line.steps[0].id })
  await settled(clock)
  expect(app.last().line.steps[0].feature.value).toBe('video')
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)

  const first = JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__montage', title: 'deal page', browser: 'chrome', target: '7', frames: [] }))
  expect(first).toContain('Recording this walkthrough as video')
  for (let i = 0; i < 4; i++) {
    await clock.advance(300)
    await settled(clock)
  }
  const shot = $.tool.call({ tool: 'mcp__trellis__montage', montage: 'M-1', frames: [{ kind: 'capture', caption: 'The deal page loads', browser: 'chrome', target: '7' }] })
  await settled(clock)
  await clock.advance(600)
  await settled(clock)
  await shot
  for (let i = 0; i < 3; i++) {
    await clock.advance(300)
    await settled(clock)
  }

  // The check is a command: its clean turn end is its done, and the video gets built
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  for (let i = 0; i < 4; i++) {
    await clock.advance(300)
    await settled(clock)
  }
  const frames = [...files.keys()].filter(k => /\/scratch\/M-1-sess1234\/r\d{4}\.jpg$/.test(k))
  expect(frames.length).toBeGreaterThan(2)
  // Every frame notes its spots, and the page is never changed
  const scripts = calls.filter(c => c[1] === 'javascript_tool').map(c => String(c[2].text))
  expect(scripts.every(s => s.includes('findSpots') || s === 'location.href')).toBe(true)
  expect(app.encodes.length).toBe(1)
  expect(job.frames.length).toBe(frames.length)
  // Not scrubbed, so the encoder covers nothing
  expect(job.frames.every(f => job.sets[f.spots].length === 0)).toBe(true)
  expect(job.frames.some(f => f.caption === 'The deal page loads' && f.step === 1 && f.steps === 1)).toBe(true)
  expect(job.mp4).toBe('/home/test/.claude/trellis/montages/M-1.mp4')
  expect(app.last().montage.picked.video).toBe(true)
  // The PDF comes with it
  expect(app.last().montage.picked.pdf).toBe(true)
  expect(app.last().jobs.find(j => j.kind === 'montage')).toMatchObject({ state: 'done', note: 'Video ready, 4s' })
  app.close()
})

test("A page that can't answer for its spots still gets its shot as it is, and the montage says a scrub can't read it", { options: { alwaysOn: true } }, async ($, on) => {
  engine(on, [], [], { disk: true, repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, branch: 'feat/x' })
  mock.store(on)
  const clock = mock.clock(on)
  const files = bytesDisk(on)
  on('session.id', () => ({ value: 's1' }))
  on('mcp.call', (_, e) => ({ value: { content: e.tool === 'computer' ? [{ type: 'image', data: JPEG }] : [{ type: 'text', text: 'ok' }] } }))
  on('model.complete', () => ({ value: { isAnswered: true, text: 'yes: it does', usage: { input_tokens: 1, output_tokens: 1 }, model: 'haiku' } }))
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)

  const ok = $.tool.call({ tool: 'mcp__trellis__montage', title: 'b', frames: [{ kind: 'capture', caption: 'x', browser: 'browser', target: 't1', url: 'https://app.test/x?token=abc&tab=2' }] })
  await settled(clock)
  await clock.advance(600)
  await settled(clock)
  expect(JSON.stringify(await ok)).toContain('1 step')
  expect(files.get('/home/test/.claude/trellis/scratch/M-1-s1/01.jpg')).toEqual({ base64: JPEG })
  const record = JSON.parse(files.get('/home/test/.claude/trellis/montages/M-1.json'))
  expect(record.frames[0].spots).toBe(null)
  // A browser that can't say where it is: the address Claude passed, scrubbed of its secrets
  expect(record.frames[0].url).toBe('https://app.test/x?token=…&tab=2')
  await settled(clock)
  expect(app.last().montage.picked.unread).toBe(1)
  app.close()
})

test("A browser's image is taken in any shape it sends, and a shot that comes back empty says why in the browser's words", { options: { alwaysOn: true } }, async ($, on) => {
  engine(on, [], [], { disk: true, repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, branch: 'feat/x' })
  mock.store(on)
  const clock = mock.clock(on)
  const files = bytesDisk(on)
  on('session.id', () => ({ value: 's1' }))
  let shots = 0
  on('mcp.call', (_, e) => {
    if (e.tool !== 'computer') return { value: { content: [{ type: 'text', text: pageSays(e.args.text) }] } }
    shots++
    if (shots === 1) return { value: { content: [{ type: 'text', text: "This tab shows a local file, not a web page; page tools can't act on it here." }] } }
    return { value: { content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: JPEG } }] } }
  })
  on('model.complete', () => ({ value: { isAnswered: true, text: 'yes: it does', usage: { input_tokens: 1, output_tokens: 1 }, model: 'haiku' } }))
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  const capture = () => [{ kind: 'capture', caption: 'The page loads', browser: 'browser', target: 'tab-2', url: 'http://127.0.0.1:8765/' }]

  const refused = $.tool.call({ tool: 'mcp__trellis__montage', title: 'pane', frames: capture() })
  await settled(clock)
  await clock.advance(600)
  await settled(clock)
  expect(JSON.stringify(await refused)).toContain("The browser returned no image: This tab shows a local file, not a web page")

  const ok = $.tool.call({ tool: 'mcp__trellis__montage', montage: 'M-1', frames: capture() })
  await settled(clock)
  await clock.advance(600)
  await settled(clock)
  expect(JSON.stringify(await ok)).toContain('1 step')
  expect(files.get('/home/test/.claude/trellis/scratch/M-1-s1/01.jpg')).toEqual({ base64: JPEG })
  // The pane runs page scripts too, so its shot has spots
  expect(JSON.parse(files.get('/home/test/.claude/trellis/montages/M-1.json')).frames[0].spots).toEqual([SPOT])
})

test('Scrub builds the PDF again with the spots in mosaic, the shots kept as they were, and a second press puts them back', { options: { alwaysOn: true } }, async ($, on) => {
  const runs = []
  const pdfs = []
  engine(on, [], [], {
    disk: true, runs,
    repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, branch: 'feat/x',
    run: argv => {
      if (argv[0] === 'git') return { exitCode: 0, stdout: 'feat/x\n' }
      // The browser printing: what it printed is kept, and the PDF lands where it was asked to
      const target = argv.find(a => a.startsWith('--print-to-pdf='))?.slice('--print-to-pdf='.length)
      if (target) {
        pdfs.push(String(files.get(decodeURI(argv[argv.length - 1].slice('file://'.length)))))
        files.set(target, { base64: 'JVBERi0=' })
      }
      return { exitCode: 0, stdout: '' }
    },
  })
  mock.store(on)
  const clock = mock.clock(on)
  const files = bytesDisk(on, new Map([
    ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'bin'],
    ['/home/test/.claude/trellis/montages/M-1.json', JSON.stringify({ key: 'M-1', title: 'deep links', repo: 'repo', branch: 'feat/x', updatedAt: '2026-01-01T00:00:00Z', motion: 'none', frames: [{ id: 'f1', kind: 'shot', ref: '', caption: 'Deal page', ok: true, detail: '', image: '01.jpg', spots: [SPOT], check: null }], scratch: 'M-1-s1', pdf: '/home/test/.claude/trellis/montages/M-1.pdf', attached: null })],
    ['/home/test/.claude/trellis/montages/M-1.pdf', { base64: 'JVBERi0=' }],
    ['/home/test/.claude/trellis/scratch/M-1-s1/01.jpg', { base64: JPEG }],
    ['/home/test/.claude/trellis/scratch/M-1-s1/lock.json', JSON.stringify({ session: 's1', at: Date.now() })],
  ]))
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)

  app.send({ type: 'montageScrub', key: 'M-1' })
  await settled(clock)
  expect(app.last().jobs.find(j => j.kind === 'montage')).toMatchObject({ state: 'done', note: 'Scrubbed' })
  expect(app.scrubs.length).toBe(1)
  expect(pdfs[0]).toContain(MOSAIC)
  expect(pdfs[0]).not.toContain(JPEG)
  expect(files.get('/home/test/.claude/trellis/scratch/M-1-s1/01.jpg')).toEqual({ base64: JPEG })
  expect(app.last().montage.picked.scrubbed).toBe(true)

  // Boxes set by hand take the place of what the page reported, and a scrubbed montage is built again
  const BOX = { x: 0.5, y: 0.5, w: 0.2, h: 0.1 }
  app.send({ type: 'montageCover', key: 'M-1', frame: 'f1', boxes: [BOX, { x: 2, y: -1, w: 5, h: 5 }, { x: 0.1, y: 0.1, w: 0, h: 0.1 }] })
  await settled(clock)
  const record = JSON.parse(files.get('/home/test/.claude/trellis/montages/M-1.json'))
  expect(record.frames[0].cover).toEqual([BOX])
  expect(app.last().montage.picked.frames[0].cover).toEqual([BOX])
  expect(app.scrubs.length).toBe(2)
  expect(pdfs.length).toBe(2)

  app.send({ type: 'montageScrub', key: 'M-1' })
  await settled(clock)
  expect(app.last().jobs.filter(j => j.kind === 'montage').pop()).toMatchObject({ state: 'done', note: 'Unscrubbed' })
  expect(app.scrubs.length).toBe(2)
  expect(pdfs[2]).toContain(JPEG)
  expect(app.last().montage.picked.scrubbed).toBe(false)
  app.close()
})

test('The PDF takes the images and the scratch stays for a scrub; and the GIF is built with it', { options: { alwaysOn: true } }, async ($, on) => {
  const runs = []
  engine(on, [], [], {
    disk: true, runs,
    repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, branch: 'feat/x',
    run: argv => {
      if (argv[0] === 'git') return { exitCode: 0, stdout: argv[1] === 'branch' ? 'feat/x\n' : 'feat/x\n' }
      // The browser printing: the PDF lands where it was asked to
      const target = argv.find(a => a.startsWith('--print-to-pdf='))?.slice('--print-to-pdf='.length)
      if (target) files.set(target, { base64: 'JVBERi0=' })
      return { exitCode: 0, stdout: '' }
    },
  })
  mock.store(on)
  const clock = mock.clock(on)
  const files = bytesDisk(on, new Map([
    ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'bin'],
    ['/home/test/.claude/trellis/montages/M-1.json', JSON.stringify({ key: 'M-1', title: 'deep links', repo: 'repo', branch: 'feat/x', updatedAt: '2026-01-01T00:00:00Z', frames: [{ id: 'f1', kind: 'shot', ref: '', caption: 'Deal page <b>', ok: true, detail: '', image: '01.jpg', check: null, flag: { on: true, note: 'tab wrong' } }], scratch: 'M-1-s1', pdf: null })],
    ['/home/test/.claude/trellis/scratch/M-1-s1/01.jpg', { base64: JPEG }],
    ['/home/test/.claude/trellis/scratch/M-1-s1/lock.json', JSON.stringify({ session: 's1', at: Date.now() })],
  ]))
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)

  app.send({ type: 'montagePdf', key: 'M-1' })
  await settled(clock)
  const job = app.last().jobs.find(j => j.kind === 'montage')
  expect(job).toMatchObject({ state: 'done', note: 'PDF ready' })
  const html = runs.find(a => String(a[0]).includes('Chrome'))
  expect(html.some(a => a.startsWith('--print-to-pdf=/home/test/.claude/trellis/montages/M-1.pdf'))).toBe(true)
  expect([...files.keys()].some(k => k.includes('/scratch/M-1-s1'))).toBe(true)
  expect([...files.keys()].some(k => k.endsWith('.html') || k.endsWith('upload.bin'))).toBe(false)
  // The GIF is made from the screenshots with the PDF
  expect(app.gifs.length).toBe(1)
  expect(app.gifs[0]).toContain('--dump-dom')
  expect(files.get('/home/test/.claude/trellis/montages/M-1.gif')).toEqual({ base64: 'R0lGODlhAQABAAAAACw=' })
  app.close()
})

// A repo with one montage ready, and a pull request its tool knows about
function requests(on, { remote = 'git@github.com:shop/portal.git', gh = '2.101.0', visibility = 'PRIVATE', comments = [], refuse = null, found = 'feat/x' } = {}) {
  const ran = []
  const posted = []
  engine(on, [], [], {
    disk: true,
    repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, branch: 'feat/x',
    run: argv => {
      const line = argv.join(' ')
      if (argv[0] === 'git') return { exitCode: argv[1] === 'config' ? 1 : 0, stdout: argv[1] === 'remote' ? `${remote}\n` : 'feat/x\n' }
      if (argv[0] === 'gh' || argv[0] === 'glab') {
        ran.push(argv)
        if (refuse?.(line)) return { exitCode: 1, stderr: 'server said no' }
        if (argv[1] === '--version') return { exitCode: 0, stdout: `gh version ${gh} (2026-11-01)` }
        if (line.startsWith('gh pr view')) return { exitCode: 0, stdout: JSON.stringify({ number: 12, url: 'https://github.com/shop/portal/pull/12', headRefName: found }) }
        if (line.startsWith('gh repo view')) return { exitCode: 0, stdout: JSON.stringify({ visibility }) }
        if (argv[1] === 'api' && argv[2] === 'user') return { exitCode: 0, stdout: JSON.stringify(argv[0] === 'gh' ? { login: 'me' } : { username: 'me' }) }
        if (line.startsWith('gh api --paginate')) return { exitCode: 0, stdout: JSON.stringify([comments]) }
        if (line.startsWith('gh pr comment')) {
          const body = String(files.get(argv[argv.indexOf('--body-file') + 1]))
          posted.push(body)
          comments.push({ id: 700 + posted.length, body, user: { login: 'me' } })
          return { exitCode: 0, stdout: `https://github.com/shop/portal/pull/12#issuecomment-${700 + posted.length}\n` }
        }
        if (argv[1] === 'mr') return { exitCode: 0, stdout: JSON.stringify({ iid: 9, project_id: 7, source_branch: found, web_url: 'https://git.shop.test/x/-/merge_requests/9' }) }
        if (argv[2] === 'projects/7') return { exitCode: 0, stdout: JSON.stringify({ visibility: visibility.toLowerCase() }) }
        if (argv.some(a => a.endsWith('/uploads'))) return { exitCode: 0, stdout: JSON.stringify({ markdown: '[file](/uploads/a)' }) }
        if (line.includes('/notes?')) return { exitCode: 0, stdout: JSON.stringify(comments) }
        const body = argv.find(a => a.startsWith('body='))
        if (body) posted.push(body.slice(5))
        if (body && line.includes('POST')) comments.push({ id: 555, body: body.slice(5), author: { username: 'me' } })
        return { exitCode: 0, stdout: JSON.stringify({ id: 555 }) }
      }
      if (String(argv[1]).endsWith('/ui/multipart.mjs')) files.set(argv[3], { base64: 'Ym9keQ==' })
      if (argv[0] === 'open') ran.push(argv)
      const target = argv.find(a => a.startsWith('--print-to-pdf='))?.slice('--print-to-pdf='.length)
      if (target) files.set(target, { base64: 'JVBERi0=' })
      return { exitCode: 0, stdout: '' }
    },
  })
  mock.store(on)
  const files = bytesDisk(on, new Map([
    ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'bin'],
    ['/repo', 'dir'],
    ['/home/test/.claude/trellis/montages/M-1.json', JSON.stringify({ key: 'M-1', title: 'Deep links', repo: 'repo', root: '/repo', branch: 'feat/x', at: 5, updatedAt: '2026-01-01T00:00:00Z', qa: '/merge this', frames: [{ id: 'f1', kind: 'shot', ref: '', caption: 'Hi @sam', ok: true, detail: '', image: '01.jpg', check: null, flag: { on: false, note: '' } }], scratch: 'M-1-s1', pdf: null, attached: null })],
    ['/home/test/.claude/trellis/scratch/M-1-s1/01.jpg', { base64: JPEG }],
    ['/home/test/.claude/trellis/scratch/M-1-s1/lock.json', JSON.stringify({ session: 's1', at: Date.now() })],
  ]))
  return { ran, posted, files, comments }
}
async function attaching($, on, r) {
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  return { app, press: async () => {
    app.send({ type: 'montageAttach', key: 'M-1' })
    await settled(clock)
    expect([...r.files.keys()].some(k => /\.(upload|comment\.md)$/.test(k))).toBe(false)
    return app.last().jobs.filter(j => j.kind === 'montage').at(-1)
  } }
}

test('On GitHub a montage goes up as one comment with its GIF, and attaching again replaces it', { options: { alwaysOn: true } }, async ($, on) => {
  const r = requests(on)
  const { app, press } = await attaching($, on, r)
  expect(await press()).toMatchObject({ state: 'done', note: 'Attached to PR #12' })
  const post = r.ran.find(a => a[1] === 'pr' && a[2] === 'comment')
  expect(post[3]).toBe('https://github.com/shop/portal/pull/12')
  expect(post[post.indexOf('--attach') + 1]).toBe('/home/test/.claude/trellis/montages/M-1.gif')
  // Nobody is pinged and nothing runs as a quick action
  expect(r.posted[0]).toContain('**Montage: Deep links** · 1 step')
  expect(r.posted[0]).not.toContain('@sam')
  expect(r.posted[0]).not.toMatch(/^\/merge/m)
  expect(app.last().montage.picked.attached).toBe('PR #12')
  expect(r.ran.some(a => a.includes('DELETE'))).toBe(false)

  await press()
  expect(r.ran.filter(a => a.includes('DELETE')).map(a => a.at(-1))).toEqual(['repos/shop/portal/issues/comments/701'])
  app.close()
})

test('A comment whose answer was lost is found by its tag, and a quote, a copy or another montage is left alone', { options: { alwaysOn: true } }, async ($, on) => {
  const ours = '**Montage: Deep links**'
  const r = requests(on, { comments: [{ id: 41, body: 'Looks good' }, { id: 42, body: `${ours} <!-- trellis-montage M-1 5 -->`, user: { login: 'me' } }, { id: 43, body: `${ours} <!-- trellis-montage M-1 6 -->`, user: { login: 'me' } }, { id: 44, body: `${ours} <!-- trellis-montage M-1 5 -->`, user: { login: 'sam' } }, { id: 45, body: `> ${ours} <!-- trellis-montage M-1 5 -->`, user: { login: 'me' } }] })
  const { app, press } = await attaching($, on, r)
  await press()
  expect(r.ran.filter(a => a.includes('DELETE')).map(a => a.at(-1))).toEqual(['repos/shop/portal/issues/comments/42'])
  app.close()
})

test('On a public repo the first attach stops and says who could see it, and the next goes ahead', { options: { alwaysOn: true } }, async ($, on) => {
  const r = requests(on, { visibility: 'PUBLIC' })
  const { app, press } = await attaching($, on, r)
  const first = await press()
  expect(first.state).toBe('failed')
  expect(first.note).toContain('is public, so anyone could see these screenshots')
  expect(r.posted.length).toBe(0)
  expect(await press()).toMatchObject({ state: 'done' })
  expect(r.posted.length).toBe(1)
  app.close()
})

test("When the host won't say who's signed in, only the comment kept from last time is replaced", { options: { alwaysOn: true } }, async ($, on) => {
  const r = requests(on, { refuse: line => line === 'gh api user', comments: [{ id: 42, body: '**Montage: Deep links** <!-- trellis-montage M-1 5 -->', user: { login: 'me' } }] })
  const { app, press } = await attaching($, on, r)
  await press()
  expect(r.ran.some(a => a.includes('DELETE'))).toBe(false)
  await press()
  expect(r.ran.filter(a => a.includes('DELETE')).map(a => a.at(-1))).toEqual(['repos/shop/portal/issues/comments/701'])
  app.close()
})

test('A repo that does not say who can see it stops the first attach too', { options: { alwaysOn: true } }, async ($, on) => {
  const r = requests(on, { visibility: '' })
  const { app, press } = await attaching($, on, r)
  expect((await press()).note).toContain('might be public')
  expect(r.posted.length).toBe(0)
  app.close()
})

for (const [host, remote] of [['GitHub', 'git@github.com:shop/portal.git'], ['GitLab', 'https://git.shop.test/x/y.git']]) {
  test(`A request on ${host} that belongs to another branch is never posted to`, { options: { alwaysOn: true } }, async ($, on) => {
    const r = requests(on, { remote, found: 'feat/other' })
    const { app, press } = await attaching($, on, r)
    expect((await press()).note).toContain('is for another branch')
    expect(r.posted.length).toBe(0)
    app.close()
  })
}

test('On GitLab the PDF goes with the GIF, and attaching again updates the same comment', { options: { alwaysOn: true } }, async ($, on) => {
  const r = requests(on, { remote: 'https://git.shop.test/x/y.git' })
  const { app, press } = await attaching($, on, r)
  expect(await press()).toMatchObject({ state: 'done', note: 'Attached to MR !9' })
  expect(r.ran.filter(a => a.some(x => x.endsWith('/uploads'))).length).toBe(2)
  await press()
  expect(r.ran.filter(a => a.includes('PUT')).map(a => a[4])).toEqual(['projects/7/merge_requests/9/notes/555'])
  app.close()
})

test('An old gh says which version it takes, and nothing is kept as attached', { options: { alwaysOn: true } }, async ($, on) => {
  const r = requests(on, { gh: '2.96.0' })
  const { app, press } = await attaching($, on, r)
  expect((await press()).note).toBe('Attaching needs gh 2.99 or later, and this is 2.96')
  expect(app.last().montage.picked.attached).toBe(null)
  app.close()
})

test('A post the host refuses says why, and the next try starts clean', { options: { alwaysOn: true } }, async ($, on) => {
  let down = true
  const r = requests(on, { refuse: line => down && line.startsWith('gh pr comment') })
  const { app, press } = await attaching($, on, r)
  expect(await press()).toMatchObject({ state: 'failed', note: 'server said no' })
  expect(app.last().montage.picked.attached).toBe(null)
  down = false
  expect(await press()).toMatchObject({ state: 'done' })
  app.close()
})

test('On Bitbucket the PDF is shown in its folder instead', { options: { alwaysOn: true } }, async ($, on) => {
  const r = requests(on, { remote: 'git@bitbucket.org:shop/portal.git' })
  const { app, press } = await attaching($, on, r)
  const job = await press()
  expect(job.note).toContain("can't attach on bitbucket.org")
  expect(r.ran).toEqual([['open', '-R', '/home/test/.claude/trellis/montages/M-1.pdf']])
  app.close()
})

test("A commit that didn't go through stops the line in front of what follows, and one run by hand mid-work marks nothing", { options: { alwaysOn: true } }, async ($, on) => {
  const sent = []
  engine(on, sent, [], { kit: true })
  on('turn.complete', () => ({ text: '' }))
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  app.send({ type: 'addMove', kit: 'code', move: 'commit', piece: null })
  await settled(clock)
  await $.command.run({ command: 'trellis', args: 'add Run lint' })
  await settled(clock)
  const nothing = { tool: 'mcp__trellis__done', verdict: 'found', note: 'Nothing to commit' }
  expect(JSON.stringify(await $.tool.call(nothing))).toContain('still open')
  await settled(clock)
  expect(app.last().line.phase).toBe('work')

  app.send({ type: 'act', action: 'done', lineKey: app.last().line.key })
  await settled(clock)
  if (app.last().line.waiting) {
    app.send({ type: 'act', action: 'continue', lineKey: app.last().line.key })
    await settled(clock)
  }
  const before = sent.length
  await $.tool.call(nothing)
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  await settled(clock)
  const { line, summary } = app.last()
  expect(line.steps.map(x => x.state)).toEqual(['failed', 'next'])
  expect(`${summary.stage}: ${summary.note}`).toBe('Commit failed: Nothing to commit')
  expect(summary.pageLabel).toBe('Retry')
  expect(sent.length).toBe(before)
  app.close()
})

test('A commit that ends without saying how it went waits for the person, and goes on once Claude says it passed', { options: { alwaysOn: true } }, async ($, on) => {
  const sent = []
  const ran = []
  engine(on, sent, ran, { kit: true })
  on('turn.complete', () => ({ text: '' }))
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'add /trellis:commit' })
  await settled(clock)
  await $.command.run({ command: 'trellis', args: 'add Run lint' })
  await settled(clock)
  app.send({ type: 'act', action: 'done', lineKey: app.last().line.key })
  await settled(clock)
  if (app.last().line.waiting) {
    app.send({ type: 'act', action: 'continue', lineKey: app.last().line.key })
    await settled(clock)
  }
  expect(ran).toEqual(['/trellis:commit --step'])
  expect(app.last().line.steps[0].kind).toBe('move')
  const before = sent.length
  const end = { turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false }
  await $.turn.complete(end)
  await settled(clock)
  expect(app.last().line.steps.map(x => x.state)).toEqual(['run', 'next'])
  expect(app.last().line.waiting).toBe('open')
  expect(sent.length).toBe(before)

  await $.tool.call({ tool: 'mcp__trellis__done', verdict: 'pass' })
  await $.turn.complete({ ...end, turnId: 't2' })
  await settled(clock)
  expect(app.last().line.steps.map(x => x.state)).toEqual(['done', 'run'])
  app.close()
})

test('A QA checklist sent to the montage tool is kept on the montage, and the page says so', { options: { alwaysOn: true } }, async ($, on) => {
  engine(on, [], [], { disk: true, repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, branch: 'feat/x' })
  mock.store(on)
  const clock = mock.clock(on)
  const files = bytesDisk(on)
  on('session.id', () => ({ value: 's1' }))
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  const said = JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__montage', title: 'deep links', qa: '- [ ] Open a deal link: the deal opens', frames: [] }))
  expect(said).toContain('M-1: QA checklist kept')
  expect(JSON.parse(files.get('/home/test/.claude/trellis/montages/M-1.json')).qa).toBe('- [ ] Open a deal link: the deal opens')
  await settled(clock)
  expect(app.last().montage.picked.qa).toBe(true)
  app.close()
})

test('Turning Trellis on sweeps stale scratch: expired and finished go, live captures stay', { options: { alwaysOn: true } }, async ($, on) => {
  engine(on, [], [], { disk: true, repo: { root: '/repo', remote: null, internal: false, name: 'repo' } })
  mock.store(on)
  const old = Date.now() - 4 * 24 * 60 * 60 * 1000
  const S = '/home/test/.claude/trellis/scratch'
  const files = bytesDisk(on, new Map([
    [`${S}/M-1-a/01.jpg`, { base64: JPEG }], [`${S}/M-1-a/lock.json`, JSON.stringify({ session: 'a', at: old })],
    [`${S}/M-2-b/01.jpg`, { base64: JPEG }], [`${S}/M-2-b/lock.json`, JSON.stringify({ session: 'b', at: Date.now() - 20 * 60 * 1000, pdf: true })],
    [`${S}/M-3-c/01.jpg`, { base64: JPEG }], [`${S}/M-3-c/lock.json`, JSON.stringify({ session: 'c', at: Date.now() })],
    [`${S}/M-4-d/01.jpg`, { base64: JPEG }], [`${S}/M-4-d/lock.json`, JSON.stringify({ session: 'd', at: Date.now() - 20 * 60 * 1000 })],
    [`${S}/not-ours/keep.txt`, 'x'],
  ]))
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  const left = new Set([...files.keys()].map(k => k.slice(S.length + 1).split('/')[0]))
  expect([...left].sort()).toEqual(['M-3-c', 'M-4-d', 'not-ours'])
})

// ---------- montage cleanup and failures ----------

test("A montage from another clone is never swept by this one's branches, and a reshoot after a restart keeps the montage's folder", { options: { alwaysOn: true } }, async ($, on) => {
  engine(on, [], [], { disk: true, repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, branch: 'feat/x' })
  mock.store(on)
  const clock = mock.clock(on)
  const M = '/home/test/.claude/trellis/montages'
  const S = '/home/test/.claude/trellis/scratch'
  const record = (key, root, branch, extra = {}) => JSON.stringify({ key, title: key, repo: 'repo', root, branch, updatedAt: '2026-01-01T00:00:00Z', frames: [], scratch: null, pdf: null, attached: null, ...extra })
  const files = bytesDisk(on, new Map([
    [`${M}/M-1.json`, record('M-1', '/other/clone/repo', 'gone-here')],
    [`${M}/M-2.json`, record('M-2', '/repo', 'gone-here')],
    [`${M}/M-3.json`, record('M-3', '/repo', 'feat/x', { scratch: 'M-3-oldsession', frames: [{ id: 'f1', kind: 'shot', ref: '', caption: 'a', ok: true, detail: '', image: '01.jpg', url: '', check: null, flag: { on: false, note: '' } }] })],
    [`${S}/M-3-oldsession/01.jpg`, { base64: JPEG }],
    [`${S}/M-3-oldsession/lock.json`, JSON.stringify({ session: 'oldsession', at: Date.now() - 20 * 60 * 1000 })],
  ]))
  on('session.id', () => ({ value: 'newsession' }))
  on('mcp.call', (_, e) => ({ value: { content: e.tool === 'preview_screenshot' || e.tool === 'computer' ? [{ type: 'image', data: JPEG }] : [{ type: 'text', text: pageSays(e.args.expression ?? e.args.text) }] } }))
  on('model.complete', () => ({ value: { isAnswered: true, text: 'yes: fine', usage: { input_tokens: 1, output_tokens: 1 }, model: 'haiku' } }))
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  expect(files.has(`${M}/M-1.json`)).toBe(true)
  expect(files.has(`${M}/M-2.json`)).toBe(false)

  const shot = $.tool.call({ tool: 'mcp__trellis__montage', montage: 'M-3', frames: [{ kind: 'capture', caption: 'b', browser: 'preview', target: 's' }] })
  await settled(clock)
  await clock.advance(600)
  await settled(clock)
  await shot
  expect(files.has(`${S}/M-3-oldsession/02.jpg`)).toBe(true)
  expect(files.has(`${S}/M-3-oldsession/01.jpg`)).toBe(true)
  expect(JSON.parse(files.get(`${M}/M-3.json`)).scratch).toBe('M-3-oldsession')
})

test('A capture that fails partway keeps the steps before it, and a second PDF press while one runs is turned away', { options: { alwaysOn: true } }, async ($, on) => {
  let shots = 0
  engine(on, [], [], { disk: true, repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, branch: 'feat/x' })
  mock.store(on)
  const clock = mock.clock(on)
  const files = bytesDisk(on)
  on('session.id', () => ({ value: 's1' }))
  on('mcp.call', (_, e) => {
    if (e.tool !== 'preview_screenshot') return { value: { content: [{ type: 'text', text: pageSays(e.args.expression) }] } }
    shots++
    return { value: { content: shots === 1 ? [{ type: 'image', data: JPEG }] : [] } }
  })
  on('model.complete', () => ({ value: { isAnswered: true, text: 'yes: fine', usage: { input_tokens: 1, output_tokens: 1 }, model: 'haiku' } }))
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  const call = $.tool.call({ tool: 'mcp__trellis__montage', title: 'two', frames: [
    { kind: 'capture', caption: 'first', browser: 'preview', target: 's' },
    { kind: 'capture', caption: 'second', browser: 'preview', target: 's' },
  ] })
  for (let i = 0; i < 4; i++) {
    await settled(clock)
    await clock.advance(600)
  }
  expect(JSON.stringify(await call)).toContain('kept 1 step, then: The browser returned no image')
  const record = JSON.parse(files.get('/home/test/.claude/trellis/montages/M-1.json'))
  expect(record.frames.map(f => f.caption)).toEqual(['first'])

  app.send({ type: 'montagePdf', key: 'M-1' })
  app.send({ type: 'montagePdf', key: 'M-1' })
  await settled(clock)
  expect(app.states.flatMap(s => s.jobs).filter((j, i, all) => all.findIndex(x => x.id === j.id) === i).length).toBe(1)
  app.close()
})

// ---------- montages kept whole ----------

const HOME = '/home/test/.claude/trellis'

// A record as an earlier session left it, with screenshots nobody is working on
function kept(key, extra = {}) {
  const frames = extra.shots === 0 ? [{ id: 'f1', kind: 'note', ref: '', caption: 'tests pass', ok: true, detail: '', image: null, url: '', check: null, flag: { on: false, note: '' } }] : Array.from({ length: extra.shots ?? 1 }, (_, i) => ({ id: `f${i + 1}`, kind: 'shot', ref: '', caption: `step ${i + 1}`, ok: true, detail: '', image: `${String(i + 1).padStart(2, '0')}.jpg`, url: '', spots: [SPOT], check: null, flag: { on: false, note: '' } }))
  return [
    [`${HOME}/montages/${key}.json`, JSON.stringify({ key, title: key, repo: 'repo', root: '/repo', main: '/repo', branch: 'feat/x', at: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', motion: 'none', scrubbed: false, scratch: extra.shots === 0 ? null : `${key}-old`, pdf: null, gif: null, video: null, attached: null, ...extra.record, frames })],
    ...frames.filter(f => f.image).map(f => [`${HOME}/scratch/${key}-old/${f.image}`, { base64: JPEG }]),
    ...(extra.shots === 0 ? [] : [[`${HOME}/scratch/${key}-old/lock.json`, JSON.stringify({ session: 'old', at: Date.now() - 20 * 60 * 1000 })]]),
  ]
}

// A session on feat/x with these montages on disk. `hold` keeps the browser printing until it's called
async function montages($, on, disk, { held = false } = {}) {
  const runs = []
  let files = null
  let letPrint = null
  const wait = held ? new Promise(resolve => (letPrint = resolve)) : null
  engine(on, [], [], {
    disk: true, runs, repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, branch: 'feat/x',
    run: async argv => {
      if (wait && argv.some(a => a.startsWith('--print-to-pdf='))) await wait
      return printed(argv, files, 'feat/x')
    },
  })
  mock.store(on)
  const clock = mock.clock(on)
  files = bytesDisk(on, new Map([[CHROME, 'bin'], ...disk]))
  on('session.id', () => ({ value: 's1' }))
  on('mcp.call', (_, e) => ({ value: { content: e.tool === 'preview_screenshot' ? [{ type: 'image', data: JPEG }] : [{ type: 'text', text: pageSays(e.args.expression) }] } }))
  on('model.complete', () => ({ value: { isAnswered: true, text: 'yes: fine', usage: { input_tokens: 1, output_tokens: 1 }, model: 'haiku' } }))
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  return { app, clock, files, runs, letPrint, record: key => JSON.parse(files.get(`${HOME}/montages/${key}.json`)), opened: () => runs.filter(a => a[0] === 'open') }
}

test('A cancelled PDF never opens, and a montage deleted mid-build leaves nothing behind', { options: { alwaysOn: true } }, async ($, on) => {
  const m = await montages($, on, kept('M-1'), { held: true })
  m.app.send({ type: 'montagePdf', key: 'M-1' })
  await settled(m.clock)
  m.app.send({ type: 'jobCancel', id: m.app.last().jobs[0].id })
  await settled(m.clock)
  m.app.send({ type: 'montageDrop', key: 'M-1' })
  await settled(m.clock)
  m.letPrint()
  await settled(m.clock)
  expect(m.opened()).toEqual([])
  expect([...m.files.keys()].filter(k => k.includes('/montages/'))).toEqual([])
  m.app.close()
})

test('Two scrub presses at once scrub it once', { options: { alwaysOn: true } }, async ($, on) => {
  const m = await montages($, on, [...kept('M-1', { record: { pdf: `${HOME}/montages/M-1.pdf` } }), [`${HOME}/montages/M-1.pdf`, { base64: 'JVBERi0=' }]])
  m.app.send({ type: 'montageScrub', key: 'M-1' })
  m.app.send({ type: 'montageScrub', key: 'M-1' })
  await settled(m.clock)
  expect(m.app.last().jobs.length).toBe(1)
  expect(m.app.last().montage.picked.scrubbed).toBe(true)
  expect(m.app.last().montage.picked.pdf).toBe(true)
  m.app.close()
})

test('A step that lands while the PDF prints is in the PDF that counts', { options: { alwaysOn: true } }, async ($, on) => {
  const m = await montages($, on, kept('M-1'), { held: true })
  m.app.send({ type: 'montagePdf', key: 'M-1' })
  await settled(m.clock)
  await $.tool.call({ tool: 'mcp__trellis__montage', montage: 'M-1', frames: [{ kind: 'note', caption: 'late' }] })
  m.letPrint()
  await settled(m.clock)
  expect(m.runs.filter(a => a.some(x => x.startsWith('--print-to-pdf='))).length).toBe(2)
  expect(m.app.last().montage.picked.pdf).toBe(true)
  m.app.close()
})

test('A flag and a QA checklist each have the PDF built again, and a checklist by title keeps the steps there are', { options: { alwaysOn: true } }, async ($, on) => {
  const m = await montages($, on, kept('M-1', { shots: 0, record: { pdf: `${HOME}/montages/M-1.pdf` } }))
  m.app.send({ type: 'montageFlag', key: 'M-1', frame: 'f1', on: true, note: 'off' })
  await settled(m.clock)
  expect(m.record('M-1').pdf).toBe(null)
  const said = JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__montage', title: 'QA', qa: '- [ ] Opens', frames: [] }))
  expect(said).toContain('M-1: QA checklist kept. It goes in the PDF')
  expect(m.record('M-1').frames.length).toBe(1)
  expect(m.record('M-1').qa).toBe('- [ ] Opens')
  m.app.close()
})

test('A full montage still takes a reshoot', { options: { alwaysOn: true } }, async ($, on) => {
  const m = await montages($, on, kept('M-1', { shots: 20 }))
  const call = $.tool.call({ tool: 'mcp__trellis__montage', montage: 'M-1', replace: 3, frames: [{ kind: 'capture', caption: 'again', browser: 'preview', target: 's' }] })
  await settled(m.clock)
  await m.clock.advance(600)
  await settled(m.clock)
  expect(JSON.stringify(await call)).toContain('M-1: 20 steps')
  expect(m.record('M-1').frames[2].caption).toBe('again')
  m.app.close()
})

test('Clearing captures keeps the ones no PDF holds, and a screenshot that is gone is never asked for', { options: { alwaysOn: true } }, async ($, on) => {
  const m = await montages($, on, [...kept('M-1', { shots: 2 }), ...kept('M-2', { record: { branch: 'feat/x', repo: 'elsewhere', pdf: 'x' } })])
  m.files.delete(`${HOME}/scratch/M-1-old/02.jpg`)
  m.app.send({ type: 'scratchClear' })
  await settled(m.clock)
  expect(m.app.last().notice.text).toContain('Kept the captures of 1 montage with no PDF yet')
  expect(m.files.has(`${HOME}/scratch/M-1-old/01.jpg`)).toBe(true)
  expect(m.files.has(`${HOME}/scratch/M-2-old/01.jpg`)).toBe(false)
  expect(m.app.last().montage.picked.frames.map(f => [Boolean(f.image), f.imageGone])).toEqual([[true, false], [false, true]])
  m.app.close()
})

test('Without a browser a scrub leaves the outputs alone and says what it needs', { options: { alwaysOn: true } }, async ($, on) => {
  const m = await montages($, on, [...kept('M-1', { record: { pdf: `${HOME}/montages/M-1.pdf` } }), [`${HOME}/montages/M-1.pdf`, { base64: 'JVBERi0=' }]])
  m.files.delete(CHROME)
  m.app.send({ type: 'montageScrub', key: 'M-1' })
  await settled(m.clock)
  expect(m.app.last().notice.text).toBe('Scrubbing needs Chrome or Edge installed')
  expect(m.files.has(`${HOME}/montages/M-1.pdf`)).toBe(true)
  expect(m.app.last().montage.picked.scrubbed).toBe(false)
  m.app.close()
})

// ---------- tones ----------

test('A tone sends pasted text through /shears:tone, and a saved tone keeps only what it changes', { options: { alwaysOn: true } }, async ($, on) => {
  const ran = []
  const commands = []
  const asked = []
  engine(on, asked, ran, { disk: true, commands })
  // Shears as the plugin cache holds it, an older install beside the newer one
  const SHIPPED = '/home/test/.claude/plugins/cache/bonsai-shop/shears/0.2.0/skills/tone/tones'
  const OWN = '/home/test/.claude/tones'
  const files = disk(on, new Map([[`${SHIPPED}/peer.json`, JSON.stringify({ label: 'Peer', about: 'A coworker', voice: { reader: 'Knows the trade' }, rules: [], stitch: false })], ['/home/test/.claude/plugins/cache/bonsai-shop/shears/0.1.0/skills/tone/tones/old.json', JSON.stringify({ label: 'Old', about: 'Gone', voice: {}, rules: [] })]]))
  const clock = mock.clock(on)
  const app = child(on, [{ type: 'open', route: 'tones' }])
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  expect(app.last().tones.map(t => t.id)).toEqual(['peer'])

  // Without shears there's nothing to run it
  app.send({ type: 'toneApply', tone: 'peer', stitch: true, text: 'hello there' })
  await settled(clock)
  expect(ran).toEqual([])
  expect(app.last().notice.text).toBe('Install shears to use tones')

  commands.push('shears:tone')
  app.send({ type: 'toneApply', tone: 'peer', stitch: true, text: '  hello there  ' })
  await settled(clock)
  expect(ran).toEqual(['/shears:tone peer stitch\nRewrite:\nhello there'])

  // A change asked for in words goes to Claude, naming the tone's file and what it may set
  app.send({ type: 'toneAsk', id: 'peer', text: 'sales talk is fine, leave pipeline alone' })
  await settled(clock)
  expect(asked.at(-1)).toContain('Change the tone "Peer" (id peer) this way: sales talk is fine, leave pipeline alone')
  expect(asked.at(-1)).toContain(`${OWN}/peer.json`)
  expect(asked.at(-1)).toContain('"allow" takes any of hype, sales, hedging, filler, punctuation, contrast')

  // As a check: on what the Text box names, else on the prose the work touched
  app.send({ type: 'toneCheck', tone: 'peer', stitch: false, text: 'the commit message for this work' })
  app.send({ type: 'toneCheck', tone: 'peer', stitch: true, text: '' })
  await settled(clock)
  const passes = app.last().line.steps
  expect(passes.map(s => s.label)).toEqual(['Peer pass', 'Peer pass'])
  expect(passes[0].text).toBe('/shears:tone peer\nthe commit message for this work')
  expect(passes[1].text).toMatch(/^\/shears:tone peer stitch\nThe human-facing text this work added or changed/)

  app.send({ id: 'save', ask: { type: 'toneSave', id: null, label: 'Notes', from: 'peer', voice: { reader: '', posture: 'Report' }, rules: [], stitch: false } })
  await settled(clock)
  expect(app.replies.find(r => r.id === 'save')).toMatchObject({ ok: true, value: { id: 'notes' } })
  expect(JSON.parse(files.get(`${OWN}/notes.json`))).toEqual({ label: 'Notes', from: 'peer', voice: { posture: 'Report' } })
  expect(app.last().tones.find(t => t.id === 'notes')).toMatchObject({ source: 'personal', voice: { reader: 'Knows the trade', posture: 'Report' } })

  app.send({ id: 'again', ask: { type: 'toneSave', id: null, label: 'notes', from: 'peer' } })
  await settled(clock)
  expect(app.replies.find(r => r.id === 'again')).toMatchObject({ ok: false, error: "There's already a tone called notes" })

  app.send({ type: 'toneDelete', id: 'notes' })
  await settled(clock)
  expect(files.has(`${OWN}/notes.json`)).toBe(false)
  expect(app.last().tones.map(t => t.id)).toEqual(['peer'])
  app.close()
})

// ---------- suggestions ----------

// A real one-pixel PNG
const MARK_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108"></svg>'

const SUGGEST_LANES = JSON.stringify({
  lanes: {
    frontend: { label: 'Frontend', about: 'Client code', suggests: ['review', 'gates'], types: ['.tsx'] },
    backend: { label: 'Backend', about: 'Server code', suggests: ['gates'], types: ['.cs'] },
  },
})

// A repo on a disk in a Map: the commands loaded, the lanes, the Code toolkit, and what git says changed
function modal(on, { files = {}, dirty = [], commands = [], git = { exitCode: 0 } } = {}) {
  const sent = []
  const ran = []
  const asked = []
  const disk = new Map(Object.entries({
    'WORK_ICON': MARK_SVG,
    'LANES': SUGGEST_LANES,
    'KIT': KIT,
    ...files,
  }))
  const key = path => {
    const p = String(path)
    if (p.endsWith('/lanes/lanes.json')) return 'LANES'
    if (p.endsWith('/toolkits/code.json') && !p.includes('/.claude/')) return 'KIT'
    if (p.endsWith('/library/skills.json') && !p.includes('/.claude/')) return 'LIBRARY'
    if (p.endsWith('/ui/assets/glyph.svg')) return 'WORK_ICON'
    return p
  }
  engine(on, sent, ran, {
    disk: true,
    repo: { root: '/repo', remote: null, internal: false, name: 'portal' },
    commands,
    run: argv =>
      argv[0] === 'git' && argv.includes('get-url') ? { exitCode: 0, stdout: 'git@github.com:prunery/portal.git\n' }
      : argv.includes('status') ? { exitCode: git.exitCode, stdout: git.exitCode ? '' : dirty.map(p => ` M ${p}\0`).join('') } : { exitCode: 0, stdout: 'main\n' },
  })
  on('fs.exists', (_, e) => {
    const p = key(e.path)
    if (String(e.path).endsWith('/toolkits') && !String(e.path).includes('/.claude/')) return { value: true }
    return { value: disk.has(p) || [...disk.keys()].some(k => k.startsWith(`${p}/`)) }
  })
  on('fs.read', (_, e) => {
    const p = key(e.path)
    if (!disk.has(p)) throw new Error(`no file ${p}`)
    return { value: e.as === 'bytes' ? { base64: btoa(disk.get(p)) } : disk.get(p) }
  })
  on('fs.write', (_, e) => {
    disk.set(String(e.path), String(e.text))
    return { value: { isSet: true, version: 1 } }
  })
  on('fs.remove', (_, e) => {
    disk.delete(String(e.path))
    return { value: undefined }
  })
  on('fs.list', (_, e) => ({ value: String(e.path).endsWith('/toolkits') && !String(e.path).includes('/.claude/') ? [{ name: 'code.json', kind: 'file', size: 1, mtimeMs: 0, isLink: false }] : [] }))
  on('model.complete', () => ({ value: { isAnswered: false, text: '', usage: { input_tokens: 1, output_tokens: 1 }, model: 'haiku' } }))
  for (const tool of ['Edit', 'Write']) on('tool.call', { tool }, (_, e) => ({ result: `ran ${e.tool}` }))
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    asked.push(e.questions[0].question)
    return { deny: 'dismissed' }
  })
  return { sent, ran, asked, disk }
}

// Everything a lane could want, of which only the reviewers may come up
const REVIEWS = {
  LANES: JSON.stringify({ lanes: { frontend: { label: 'Frontend', about: 'Client code', suggests: ['durability', 'tone', 'montage', 'gates', 'security', 'acceptance'], types: ['.tsx'] } } }),
  LIBRARY: JSON.stringify({ skills: [['simon-cowell', 'acceptance'], ['paul-blart', 'security'], ['gordon-ramsay', 'durability'], ['housekeeping', 'housekeeping'], ['tone', 'tone']].map(([name, id]) => ({ name: `shears:${name}`, id, kind: 'skill', what: `a ${id} pass`, pass: true })) }),
}
const REVIEWERS = ['simon-cowell', 'paul-blart', 'gordon-ramsay', 'housekeeping', 'tone'].map(n => `shears:${n}`)

test('Only reviewers come up in Pick reviews, the ones picked go in as one round, and housekeeping always follows', { options: { alwaysOn: true } }, async ($, on) => {
  const m = modal(on, { dirty: ['web/Cart.tsx'], commands: REVIEWERS, files: REVIEWS })
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'suggested' })
  await settled(clock)
  expect(app.last().line.steps[0]).toMatchObject({ label: 'Pick reviews', feature: { id: 'review', value: 'review', label: 'You pick' } })

  await $.prompt.submit({ text: 'the cart is wrong', origin: { kind: 'composer' } })
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
  let line = app.last().line
  expect(line.waiting).toBe('pick')
  expect(line.steps.map(x => [x.label, x.pick?.isOn ?? null])).toEqual([['Pick reviews', null], ['Security pass', true], ['Durability pass', true], ['Housekeeping pass', null]])
  expect(line.steps[0].picks.list.at(-1)).toContain('Acceptance pass: left out')
  expect([...m.sent, ...m.ran].join(' ')).not.toContain('shears')

  app.send({ type: 'act', action: 'these', lineKey: line.key })
  await settled(clock)
  line = app.last().line
  expect(line.steps.map(x => [x.label, x.state])).toEqual([['Pick reviews', 'done'], ['Security, durability', 'run'], ['Housekeeping pass', 'next']])
  expect(m.sent.at(-1)).toContain('/shears:paul-blart, /shears:gordon-ramsay')
  expect(line.steps[0].picks.short).toBe('2 picked, 0 done, 1 left out')
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
  expect(m.ran.at(-1)).toContain('/shears:housekeeping')
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
  expect(app.last().line.phase).toBe('done')

  // A new round drops what the last one suggested. A ticket brings acceptance in, and an unticked review stays out
  await $.prompt.submit({ text: 'now SHOP-42, the totals', origin: { kind: 'composer' } })
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
  line = app.last().line
  expect(line.steps.filter(x => x.pick).map(x => x.label)).toContain('Acceptance pass')
  for (const x of line.steps.filter(x => x.pick && x.label !== 'Acceptance pass')) app.send({ type: 'pick', id: x.id })
  await settled(clock)
  app.send({ type: 'act', action: 'these', lineKey: app.last().line.key })
  await settled(clock)
  expect(app.last().line.steps.map(x => x.label)).toEqual(['Pick reviews', 'Acceptance', 'Housekeeping pass'])
  expect(m.sent.at(-1)).toContain('judged against SHOP-42')
  app.close()
})

test("The repo's own file places its files, follows an edit to it, and survives git or a read failing", { options: { alwaysOn: true } }, async ($, on) => {
  const lanes = JSON.stringify({ lanes: { frontend: { label: 'Frontend', suggests: ['accessibility'], types: ['.tsx'] }, backend: { label: 'Backend', suggests: ['security'], types: ['.cs'] } } })
  const git = { exitCode: 0 }
  const own = '/repo/.trellis.json'
  const m = modal(on, { dirty: ['api/Cart.tsx'], git, files: { LANES: lanes, [own]: '{ "lanes": { "backend": ["api/"] } }' } })
  const toasts: string[] = []
  on('ui.toast', (_, e) => {
    toasts.push(JSON.stringify(e))
    return { value: undefined }
  })
  on('turn.complete', () => ({ text: '' }))
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  const due = async () => {
    await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
    await settled(clock)
    return app.last().due.map(d => `${d.id} ${d.why}`)
  }
  expect(await due()).toEqual(['security Due · Backend changed'])
  // Git saying nothing isn't a clean tree
  git.exitCode = 128
  expect(await due()).toEqual(['security Due · Backend changed'])
  git.exitCode = 0
  // An edit to the file counts from the next look, for both what it says
  m.disk.set(own, '{ "lanes": { "frontend": ["api/"] }, "suggests": { "frontend": ["durability"] } }')
  expect(await due()).toEqual(['durability Due · Frontend changed'])
  // A mistake is said, and the generics stand
  m.disk.set(own, '{ "lanes": ')
  expect(await due()).toEqual(['accessibility Due · Frontend changed'])
  await due()
  expect(toasts.filter(t => t.includes('valid JSON')).length).toBe(1)
  app.close()
})

test('Pick reviews goes by what git says changed, so a reload never loses a review, and it says what it chose', { options: { alwaysOn: true } }, async ($, on) => {
  const lanes = JSON.stringify({ lanes: { frontend: { label: 'Frontend', about: 'Client code', suggests: ['accessibility', 'housekeeping', 'review'], types: ['.tsx'] } } })
  const library = JSON.stringify({ skills: [
    { name: 'shears:helen-keller', id: 'accessibility', kind: 'skill', what: 'an accessibility pass', pass: true },
    { name: 'shears:housekeeping', id: 'housekeeping', kind: 'skill', what: 'a housekeeping pass', pass: true },
  ] })
  modal(on, { dirty: ['web/Cart.tsx'], commands: ['shears:helen-keller', 'shears:housekeeping'], files: { LANES: lanes, LIBRARY: library } })
  const clock = mock.clock(on)
  const app = child(on)
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  // Nothing here saw the edit: it was made before a reload, or by an agent
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  await $.turn.start({ turnId: 't1', text: '/shears:housekeeping' })
  await $.prompt.submit({ text: '/shears:housekeeping', origin: { kind: 'composer' } })
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: 'Clean', durationMs: 1, isAborted: false })
  await settled(clock)
  await $.command.run({ command: 'trellis', args: 'suggested' })
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
  const steps = app.last().line.steps
  expect(steps.map(x => x.label)).toEqual(['Pick reviews', 'Accessibility pass', 'Housekeeping pass'])
  expect(steps[0].picks.short).toBe('1 picked, 0 done')
  expect(steps[0].picks.list).toEqual(['Accessibility pass: waiting (Frontend changed)'])
})

test('Pick reviews and the bar take the passes from the same list, so one already run stays off', { options: { alwaysOn: true } }, async ($, on) => {
  const lanes = JSON.stringify({ lanes: { frontend: { label: 'Frontend', about: 'Client code', suggests: ['accessibility', 'review'], types: ['.tsx'] } } })
  const library = JSON.stringify({ skills: [
    { name: 'shears:helen-keller', id: 'accessibility', kind: 'skill', what: 'an accessibility pass', pass: true, aliases: ['a11y'] },
    { name: 'shears:housekeeping', id: 'housekeeping', kind: 'skill', what: 'a housekeeping pass', files: ['**'], pass: true },
  ] })
  const m = modal(on, { dirty: ['web/Cart.tsx'], commands: ['shears:helen-keller', 'shears:housekeeping'], files: { LANES: lanes, LIBRARY: library } })
  const clock = mock.clock(on)
  const app = child(on)
  on('tool.call', { tool: 'Edit' }, () => ({ result: 'ran Edit' }))
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  await $.prompt.submit({ text: 'add a sort button', origin: { kind: 'composer' } })
  await $.tool.call(edit('/repo/web/Cart.tsx'))
  await settled(clock)

  let bar = await $.ui.mount({ ...BAR, surface: 'desktop' })
  expect(await bar.find({ type: 'Button', key: 'bar-passes', text: /^Run passes$/ })).toBeTruthy()
  await bar.unmount()

  // Housekeeping runs from the prompt, so Pick reviews lines up only what is still due
  await $.prompt.submit({ text: '/shears:housekeeping', origin: { kind: 'composer' } })
  await $.command.run({ command: 'trellis', args: 'suggested' })
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
  expect(app.last().line.steps.map(x => x.label)).toEqual(['Pick reviews', 'Accessibility pass', 'Housekeeping pass'])
  expect(m.sent.join('\n')).not.toContain('/shears:housekeeping on')

  // Once the last pass runs, the bar has none to offer
  await $.prompt.submit({ text: '/shears:helen-keller', origin: { kind: 'composer' } })
  await settled(clock)
  bar = await $.ui.mount({ ...BAR, surface: 'desktop' })
  expect(await bar.find({ type: 'Button', key: 'bar-passes' })).toBeFalsy()
  await bar.unmount()
  app.close()
})

test('A lane given to a skill of theirs runs it for that lane, and work across lanes splits the role', { options: { alwaysOn: true } }, async ($, on) => {
  const dirty = ['api/Users.cs']
  const m = modal(on, { dirty, commands: ['api-review', 'shears:paul-blart'] })
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)

  app.send({ type: 'stepLane', name: 'security', lane: 'backend', label: 'Backend', skill: 'api-review' })
  await settled(clock)
  expect(JSON.parse(m.disk.get('/home/test/.claude/trellis/steps/security/lanes.json'))).toEqual({ backend: 'api-review' })
  expect(app.last().notice.text).toBe('The security step runs your /api-review for Backend work')

  // Backend work alone: their skill runs the role
  await $.command.run({ command: 'trellis', args: 'add /shears:paul-blart' })
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
  expect(m.ran).toContain('/api-review')

  // Backend and Frontend: one prompt that splits it
  dirty.push('web/Cart.tsx')
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
  await $.prompt.submit({ text: 'and the cart', origin: { kind: 'composer' } })
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
  expect(m.sent.at(-1)).toBe('The security step, split by lane: run /api-review on the Backend changes; then /shears:paul-blart on everything else. Run each in turn and fix what it finds before the next.')

  // Taking the lane back removes the file
  app.send({ type: 'stepLane', name: 'security', lane: 'backend', skill: '' })
  await settled(clock)
  expect(m.disk.has('/home/test/.claude/trellis/steps/security/lanes.json')).toBe(false)
  app.close()
})

// ---------- the app ----------

test('The app token never goes on the command line', { options: { alwaysOn: true } }, async ($, on) => {
  engine(on, [], [])
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  expect(app.opened.length).toBe(1)
  expect(app.opened[0]).not.toContain('--token')
  app.close()
})

test("A check can't run Trellis's own command", { options: { alwaysOn: true } }, async ($, on) => {
  engine(on, [], [])
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  expect((await $.command.run({ command: 'trellis', args: 'add /trellis done' })).text).toBe('A check needs a prompt or a command')
  expect((await $.command.run({ command: 'trellis', args: 'add /trellis:montage' })).text).toContain('added as a check')
})

const SHELF = {
  '/toolkits/code.json': JSON.stringify({ id: 'code', label: 'Code', moves: [{ id: 'ship-status', label: 'Ship status', run: '/ship-status' }] }),
  '/lanes/lanes.json': LANES,
  '/library/skills.json': JSON.stringify({ skills: [
    { name: 'log-search', kind: 'script', what: 'searching the app logs', lanes: ['backend', 'infra'], words: ['logs', 'error rate'], run: 'Search the {env} logs with log-search.sh: {question}' },
    { name: 'cache-rules', kind: 'skill', what: 'the caching rules', lanes: ['backend'], words: ['cache'], files: ['**/cache/**'] },
    { name: 'design-system', kind: 'skill', what: 'the design system', lanes: ['frontend'], words: ['restyle'] },
    { name: 'log-helper', kind: 'command', what: 'searching the app logs', lanes: ['backend'], words: ['logs'] },
    { name: 'shears:helen-keller', id: 'accessibility', kind: 'skill', what: 'an accessibility pass', lanes: ['frontend'], words: ['accessibility'], files: ['**/*.tsx'], pass: true, aliases: ['a11y'] },
    { name: 'shears:housekeeping', id: 'housekeeping', kind: 'skill', what: 'a housekeeping pass', words: ['housekeeping'], files: ['**'], pass: true },
  ] }),
}
function shelf(on, { commands = [], contexts = [], env = {} } = {}) {
  const sent = []
  const ran = []
  const registered = []
  // What the session wrote, read back the way a disk would
  const written = new Map()
  engine(on, sent, ran, {
    disk: true,
    commands,
    registered,
    contexts,
    env,
    run: () => ({ exitCode: 0, stdout: 'main\n' }),
  })
  // The plugin's own files, never a repo's or the person's shelf under .claude/
  const file = path => (String(path).includes('/.claude/') ? null : Object.keys(SHELF).find(k => String(path).endsWith(k)) || null)
  const shelfDir = path => !String(path).includes('/.claude/') && String(path).endsWith('/toolkits')
  on('fs.exists', (_, e) => ({ value: written.has(String(e.path)) || Boolean(file(e.path)) || shelfDir(e.path) }))
  on('fs.list', (_, e) => ({ value: shelfDir(e.path) ? Object.keys(SHELF).filter(k => k.startsWith('/toolkits/')).map(k => ({ name: k.split('/').pop(), kind: 'file', size: 1, mtimeMs: 0, isLink: false })) : [] }))
  on('fs.read', (_, e) => {
    if (written.has(String(e.path))) return { value: written.get(String(e.path)) }
    const f = file(e.path)
    if (!f) throw new Error(`no file ${e.path}`)
    return { value: SHELF[f] }
  })
  on('fs.write', (_, e) => {
    written.set(String(e.path), String(e.text))
    return { value: { isSet: true, version: 1 } }
  })
  return { sent, ran, registered, written }
}

test("A bot gets nothing from the library: Claude's context and its edits are untouched", async ($, on) => {
  const contexts = []
  const w = shelf(on, { commands: ['cache-rules', 'design-system'], contexts })
  const clock = mock.clock(on)
  const statuses = []
  on('ui.status', (_, e) => {
    statuses.push(e)
    return { value: undefined }
  })
  on('tool.call', { tool: 'Edit' }, () => ({ result: 'ran Edit' }))
  await $.session.start({ cwd: '/repo', isInteractive: false, surface: null })
  await $.prompt.submit({ text: 'why does the cache miss in the logs', origin: { kind: 'sdk' } })
  const edited = await $.tool.call({ tool: 'Edit', file_path: '/repo/api/cache/users.ts', old_string: 'a', new_string: 'b' })
  await settled(clock)
  expect(JSON.stringify(contexts)).not.toContain('cache-rules')
  expect(JSON.stringify(contexts)).not.toContain('log-search')
  expect(edited).toEqual({ result: 'ran Edit' })
  expect(statuses).toEqual([])
  expect(w.sent.join('\n')).not.toContain('cache-rules')
})

test('A person asking about the logs sees the tools their words call for in /trellis, and Claude is told nothing', { options: { alwaysOn: true } }, async ($, on) => {
  const contexts = []
  shelf(on, { commands: ['cache-rules', 'design-system'], contexts })
  const clock = mock.clock(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await settled(clock)
  // A lane alone puts nothing forward
  expect((await $.command.run({ command: 'trellis', args: '' })).text).not.toContain('For this')
  await $.prompt.submit({ text: 'why does the cache miss so often in the logs', origin: { kind: 'composer' } })
  await settled(clock)
  expect((await $.command.run({ command: 'trellis', args: '' })).text).toContain('For this: log-search, /cache-rules')
  // A prompt that asks for design work replaces what the last one asked for
  await $.prompt.submit({ text: 'restyle the settings page', origin: { kind: 'composer' } })
  await settled(clock)
  expect((await $.command.run({ command: 'trellis', args: '' })).text).toContain('For this: /design-system')
  expect(JSON.stringify(contexts)).not.toContain('design-system')
})

// The status line in a person's terminal session, and what they saw
function statusLine(on) {
  const statuses = []
  on('ui.status', (_, e) => {
    statuses.push('text' in e ? e.text : e)
    return { value: undefined }
  })
  on('tool.call', { tool: 'Edit' }, () => ({ result: 'ran Edit' }))
  return statuses
}
const cacheEdit = { tool: 'Edit', file_path: '/repo/api/cache/users.ts', old_string: 'a', new_string: 'b' }

test('The status line names the picks once, without a Trellis prefix, and again only when they change', async ($, on) => {
  shelf(on, { commands: ['cache-rules', 'design-system'] })
  const clock = mock.clock(on)
  const statuses = statusLine(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.tool.call(cacheEdit)
  await settled(clock)
  await $.prompt.submit({ text: 'tidy the orm mapping', origin: { kind: 'composer' } })
  await settled(clock)
  expect(statuses.map(String)).toEqual(['For this: /cache-rules'])
  await $.prompt.submit({ text: 'restyle the settings page', origin: { kind: 'composer' } })
  await settled(clock)
  expect(statuses.map(String)).toEqual(['For this: /cache-rules', 'For this: /cache-rules, /design-system'])
})

test('/trellis suggest off quiets the status line for later sessions and leaves the app shut', async ($, on) => {
  const w = shelf(on, { commands: ['cache-rules'] })
  const clock = mock.clock(on)
  const statuses = statusLine(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  expect((await $.command.run({ command: 'trellis', args: 'suggest off' })).text).toBe('Suggestions off.')
  expect(JSON.parse(w.written.get('/home/test/.claude/trellis/prefs.json'))).toEqual({ suggest: false })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  expect(await $.tool.call(cacheEdit)).toEqual({ result: 'ran Edit' })
  await settled(clock)
  expect(statuses).toEqual([])
  expect((await $.command.run({ command: 'trellis', args: 'suggest' })).text).toContain('Suggestions are off')
  expect((await $.command.run({ command: 'trellis', args: 'suggest on' })).text).toBe('Suggestions on.')
  await $.prompt.submit({ text: 'check the orm mapping', origin: { kind: 'composer' } })
  await settled(clock)
  expect(statuses.map(String)).toEqual(['For this: /cache-rules'])
})

test('The status line clears when the picks run out or suggestions turn off, and only the person turns them off', async ($, on) => {
  shelf(on, { commands: ['cache-rules', 'design-system'] })
  const clock = mock.clock(on)
  const statuses = statusLine(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: 'restyle the settings page', origin: { kind: 'composer' } })
  await settled(clock)
  await $.prompt.submit({ text: 'rename the variable', origin: { kind: 'composer' } })
  await settled(clock)
  expect(statuses).toEqual(['For this: /design-system', undefined])
  await $.prompt.submit({ text: 'restyle the settings page', origin: { kind: 'composer' } })
  await settled(clock)
  expect((await $.command.run({ command: 'trellis', args: 'suggest off', origin: { kind: 'plugin' } })).text).toContain('Only the person')
  await $.command.run({ command: 'trellis', args: 'suggest off' })
  await settled(clock)
  expect(statuses).toEqual(['For this: /design-system', undefined, 'For this: /design-system', undefined])
})

test('The passes the work calls for show together, drop off as they run, and come back with new work', async ($, on) => {
  const contexts = []
  shelf(on, { commands: ['shears:helen-keller', 'shears:housekeeping'], contexts })
  const clock = mock.clock(on)
  const statuses = statusLine(on)
  const cart = { tool: 'Edit', file_path: '/repo/web/Cart.tsx', old_string: 'a', new_string: 'b' }
  const say = async text => {
    await $.prompt.submit({ text, origin: { kind: 'composer' } })
    await settled(clock)
  }
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await say('add a sort button to the cart')
  await $.tool.call(cart)
  await settled(clock)
  expect(statuses).toEqual(['Passes: accessibility, housekeeping'])

  // A pass run by its command drops off, and its own edits call for nothing
  await say('/shears:helen-keller')
  await $.tool.call(cart)
  await settled(clock)
  expect(statuses.at(-1)).toBe('Passes: housekeeping')

  // The words run every pass still due, and Claude hears which with that prompt only
  await say('run the trellis passes')
  expect(contexts.at(-1).join('\n')).toContain('run /shears:housekeeping on the uncommitted work')
  expect(statuses.at(-1)).toBeUndefined()
  await say('trellis passes')
  expect(contexts.at(-1).join('\n')).toContain('none are due')

  // New work calls for them again, and a pass named in the words runs alone
  await say('add a clear button too')
  await $.tool.call(cart)
  await settled(clock)
  expect(statuses.at(-1)).toBe('Passes: accessibility, housekeeping')
  await say('do the trellis passes for a11y')
  expect(contexts.at(-1).join('\n')).toContain('run /shears:helen-keller on')
  expect(contexts.at(-1).join('\n')).not.toContain('housekeeping')
  expect(statuses.at(-1)).toBe('Passes: housekeeping')
  expect(JSON.stringify(contexts.slice(0, 1))).not.toContain('shears:')
})

test('TRELLIS_SUGGEST=off wins over the person\'s own choice', async ($, on) => {
  shelf(on, { commands: ['cache-rules'], env: { TRELLIS_SUGGEST: 'off' } })
  const clock = mock.clock(on)
  const statuses = statusLine(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  expect((await $.command.run({ command: 'trellis', args: 'suggest on' })).text).toBe('Saved, but TRELLIS_SUGGEST=off on this machine still wins.')
  expect(await $.tool.call(cacheEdit)).toEqual({ result: 'ran Edit' })
  await settled(clock)
  expect(statuses).toEqual([])
})

test('An add aimed at a spot that ran on the way lands at the end of the line, and a blank on a step that ran keeps its words', { options: { alwaysOn: true } }, async ($, on) => {
  const sent = []
  engine(on, sent, [])
  on('turn.complete', () => ({ text: '' }))
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'add Fix this: {problem}' })
  await $.command.run({ command: 'trellis', args: 'add Run the tests' })
  await settled(clock)
  const first = app.last().line.steps[0]
  app.send({ type: 'fill', id: first.id, blank: 'problem', value: 'the retry' })
  await settled(clock)
  app.send({ type: 'act', action: 'done', lineKey: app.last().line.key })
  await settled(clock)
  expect(app.last().line.steps[0].state).toBe('run')

  app.send({ type: 'insert', before: first.id, text: 'Look for secrets' })
  app.send({ type: 'fill', id: first.id, blank: 'problem', value: 'something else' })
  await settled(clock)
  const after = app.last()
  expect(after.line.steps.map(s => s.label)).toEqual(['Fix this: {problem}', 'Run the tests', 'Look for secrets'])
  expect(after.line.steps[0].parts.find(p => p.blank).value).toBe('the retry')
  expect(after.notice.text).toBe('That step has already run, so its blanks are kept as they were')
  app.close()
})

test('Taking off the step with a blank leaves the line paused on the next one, with Continue', { options: { alwaysOn: true } }, async ($, on) => {
  const sent = []
  engine(on, sent, [])
  on('turn.complete', () => ({ text: '' }))
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'add Fix this: {problem}' })
  await $.command.run({ command: 'trellis', args: 'add Run the tests' })
  await settled(clock)
  app.send({ type: 'act', action: 'done', lineKey: app.last().line.key })
  await settled(clock)
  expect(app.last().line.waiting).toBe('fill')
  app.send({ type: 'remove', id: app.last().line.steps[0].id })
  await settled(clock)
  expect(app.last().line.waiting).toBe('you')
  expect(app.last().summary.pageAction).toBe('continue')
  app.send({ type: 'act', action: 'continue', lineKey: app.last().line.key })
  await settled(clock)
  expect(app.last().line.steps[0].state).toBe('run')
  app.close()
})

test("Pick reviews skips a review already lined up as the person's own command", { options: { alwaysOn: true } }, async ($, on) => {
  const lanes = JSON.stringify({ lanes: { frontend: { label: 'Frontend', about: 'Client code', suggests: ['accessibility'], types: ['.tsx'] } } })
  const library = JSON.stringify({ skills: [{ name: 'shears:helen-keller', id: 'accessibility', kind: 'skill', what: 'an accessibility pass', pass: true }] })
  modal(on, { dirty: ['web/Cart.tsx'], commands: ['shears:helen-keller', 'helen-keller'], files: { LANES: lanes, LIBRARY: library } })
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  await $.command.run({ command: 'trellis', args: 'suggested' })
  await $.command.run({ command: 'trellis', args: 'add /helen-keller' })
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
  expect(app.last().line.steps.map(x => x.text)).toEqual(['/trellis suggested', '/helen-keller'])
  app.close()
})

// A line on the page's own terms: steps added, the work marked done, and turns started and ended by hand
async function lined($, on, { sent = [], ran = [], ...opts } = {}) {
  engine(on, sent, ran, { kit: true, ...opts })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  const press = async a => {
    app.send(a)
    await settled(clock)
  }
  const start = async (turnId, text) => {
    await $.turn.start({ turnId, text })
    await settled(clock)
  }
  const end = async (turnId, reason = 'answer') => {
    await $.turn.complete({ turnId, reason, text: '', answer: '', durationMs: 1, isAborted: reason === 'aborted' })
    await settled(clock)
  }
  return {
    app, press, start, end, sent, ran,
    add: async text => {
      await $.command.run({ command: 'trellis', args: `add ${text}` })
      await settled(clock)
    },
    done: async () => {
      await $.command.run({ command: 'trellis', args: 'done' })
      await settled(clock)
    },
    states: () => app.last().line.steps.map(x => x.state),
  }
}

test("A message typed while a check runs is its own turn, and its end never passes the check after it", { options: { alwaysOn: true } }, async ($, on) => {
  const l = await lined($, on)
  await l.add('/lint')
  await l.add('/audit')
  await l.add('Say what is left')
  await l.done()
  await l.start('t1', '/lint')
  await $.prompt.submit({ text: 'what does this file do?', origin: { kind: 'composer' } })
  await l.end('t1')
  expect(l.states()).toEqual(['done', 'run', 'next'])

  await l.start('typed', 'what does this file do?')
  await l.end('typed')
  expect(l.states()).toEqual(['done', 'run', 'next'])

  await l.start('t2', '/audit')
  await l.end('t2')
  expect(l.states()).toEqual(['done', 'done', 'run'])
  l.app.close()
})

test('A line with no room for every check due stops at Pick reviews and says so', { options: { alwaysOn: true } }, async ($, on) => {
  const m = modal(on, { dirty: ['web/Cart.tsx'], commands: REVIEWERS, files: REVIEWS })
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  await $.command.run({ command: 'trellis', args: 'suggested' })
  for (let i = 0; i < 15; i++) await $.command.run({ command: 'trellis', args: `add Step ${i}` })
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
  const { line, summary } = app.last()
  expect(line.steps.map(x => x.state)).toEqual(['failed', ...Array(15).fill('next')])
  expect(summary.note).toContain('room for 0')
  expect(m.sent.length).toBe(0)
  app.close()
})

test("Pick reviews stops the line when git can't say what changed", { options: { alwaysOn: true } }, async ($, on) => {
  const l = await lined($, on, { repo: { root: '/repo', remote: null, internal: false, name: 'repo' }, run: argv => (argv.includes('status') ? { exitCode: 1, stdout: '' } : { exitCode: 0, stdout: 'main\n' }) })
  await $.command.run({ command: 'trellis', args: 'suggested' })
  await l.add('Say what is left')
  await l.done()
  expect(l.states()).toEqual(['failed', 'next'])
  expect(l.app.last().summary.note).toContain("git couldn't say what changed")
  l.app.close()
})

test("A split leaves lanes the person lined up alone", { options: { alwaysOn: true } }, async ($, on) => {
  const l = await lined($, on)
  await l.press({ type: 'work', how: 'lane', text: 'Mine', lanes: [] })
  const said = JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__split', pieces: [{ label: 'X', prompt: 'x' }, { label: 'Y', prompt: 'y' }] }))
  expect(said).toContain('already lined up A. Mine')
  await l.press({ type: 'refresh' })
  expect(l.app.last().line.pieces.map(p => p.label)).toEqual(['Mine'])
  l.app.close()
})

test('A failed last step taken off leaves the line done, and nothing finished runs again', { options: { alwaysOn: true } }, async ($, on) => {
  const l = await lined($, on)
  await l.add('/lint')
  await l.add('/trellis:commit')
  await l.done()
  await l.start('t1', '/lint')
  await l.end('t1')
  // A commit waits for the person first
  expect(l.app.last().line.waiting).toBe('hold')
  await l.press({ type: 'act', action: 'continue', lineKey: l.app.last().line.key })
  await l.start('t2', '/trellis:commit --step')
  await $.tool.call({ tool: 'mcp__trellis__done', verdict: 'found', note: 'Nothing to commit' })
  await l.end('t2')
  expect(l.states()).toEqual(['done', 'failed'])
  const ran = l.ran.length
  await l.press({ type: 'remove', id: l.app.last().line.steps[1].id })
  expect(l.app.last().line.phase).toBe('done')
  expect(l.states()).toEqual(['done'])
  expect(l.ran.length).toBe(ran)
  l.app.close()
})

test('Stopping Claude after it marks a step done stops the line, and stopping it after your own Mark done goes on', { options: { alwaysOn: true } }, async ($, on) => {
  const l = await lined($, on)
  for (const text of ['First thing', 'Second thing', 'Third thing']) await l.add(text)
  await l.done()
  await l.start('t1', l.sent.at(-1))
  await $.tool.call({ tool: 'mcp__trellis__done', verdict: 'pass' })
  await l.end('t1', 'aborted')
  expect(l.states()).toEqual(['done', 'next', 'next'])
  expect(l.app.last().line.waiting).toBe('you')

  await l.press({ type: 'act', action: 'continue', lineKey: l.app.last().line.key })
  await l.start('t2', l.sent.at(-1))
  await l.press({ type: 'act', action: 'next', lineKey: l.app.last().line.key })
  await l.end('t2', 'aborted')
  expect(l.states()).toEqual(['done', 'done', 'run'])
  l.app.close()
})

test("A new toolkit never writes over one that's there, and its name comes back", { options: { alwaysOn: true } }, async ($, on) => {
  engine(on, [], [], { disk: true })
  const mine = '/home/test/.claude/trellis/toolkits/docs.json'
  const files = bytesDisk(on, new Map([[mine, 'the one already there']]))
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  app.send({ type: 'newKit', label: 'Docs', draft: 'kit-new' })
  await settled(clock)
  expect(files.get(mine)).toBe('the one already there')
  expect(app.last().notice).toMatchObject({ tone: 'critical', restore: { key: 'kit-new', text: 'Docs' } })
  app.close()
})

test('A lane held while the one before it starts stays put', { options: { alwaysOn: true } }, async ($, on) => {
  const spawned = []
  let go
  const slow = new Promise(resolve => (go = resolve))
  on('agent.spawn', async (_, e) => {
    spawned.push(e.description)
    if (spawned.length === 1) await slow
    return { agentId: `ag-${spawned.length}`, model: e.model ?? 'sonnet', isAsync: true }
  })
  const l = await lined($, on)
  await l.press({ type: 'work', how: 'lane', text: 'One', lanes: [] })
  await l.press({ type: 'work', how: 'lane', text: 'Two', lanes: [] })
  const second = l.app.last().line.pieces[1].id
  await l.press({ type: 'work', how: 'start' })
  await l.press({ type: 'pieceHold', id: second })
  go()
  for (let i = 0; i < 3; i++) await l.press({ type: 'refresh' })
  expect(spawned).toEqual(['Piece A: One'])
  expect(l.app.last().line.pieces[1]).toMatchObject({ state: 'next', hold: true })
  l.app.close()
})

// What Quota publishes, as Trellis reads it. The test moves `left` as a session would
function quota(on, start) {
  const budget = { left: start, price: 5, resetsAt: Date.now() + 3_600_000 }
  on('state.get', { plugin: 'quota', key: 'budget' }, () => ({
    value: {
      value: { limits: [{ kind: 'five_hour', label: '5-hour', left: budget.left, resetsAt: budget.resetsAt }], prices: { typical: budget.price, byLabel: {} } },
      version: 1,
    },
  }))
  return budget
}

test('The line pauses before a step the limit has no room for, and Continue goes past it until the reset', { options: { alwaysOn: true } }, async ($, on) => {
  const sent = []
  engine(on, sent, [])
  const budget = quota(on, 6)
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  for (const text of ['Run the gates', 'Read the diff', 'Check the docs']) await $.command.run({ command: 'trellis', args: `add ${text}` })
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
  expect(sent.length).toBe(1)

  // The gates used 3%, which leaves less than the next step usually takes
  budget.left = 3
  await $.command.run({ command: 'trellis', args: 'next' })
  await settled(clock)
  expect(sent.length).toBe(1)
  expect(app.last().line.waiting).toBe('limit')
  expect(app.last().summary).toMatchObject({ stage: 'Paused near your limit', pageLabel: 'Continue' })
  expect(app.last().summary.note).toContain('Your 5-hour limit has 3% left, and Read the diff usually takes about 5%')

  // Gone past once, the step after it goes out too
  app.send({ type: 'act', action: 'continue', lineKey: app.last().line.key })
  await settled(clock)
  expect(sent[1]).toContain('Read the diff')
  await $.command.run({ command: 'trellis', args: 'next' })
  await settled(clock)
  expect(sent[2]).toContain('Check the docs')
  app.close()
})

test('Pieces wait to start on a limit that is nearly out, and one stops before a check that would not fit beside the others', { options: { alwaysOn: true } }, async ($, on) => {
  const f = forked(on)
  const budget = quota(on, 1)
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await $.tool.call({
    tool: 'mcp__trellis__split',
    pieces: [
      { label: 'Retry fix', prompt: 'Fix the sync retry', checks: ['Review the retry'] },
      { label: 'Settings spacing', prompt: 'Tighten the settings spacing' },
    ],
  })
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  await settled(clock)
  expect(f.spawns.length).toBe(0)
  expect(app.last().summary.stage).toBe('Paused near your limit')

  // The limit reset in the meantime, so Continue starts both under a new one
  budget.left = 9
  budget.resetsAt += 5 * 3_600_000
  app.send({ type: 'act', action: 'continue', lineKey: app.last().line.key })
  await settled(clock)
  expect(f.spawns.map(s => s.description)).toEqual(['Piece A: Retry fix', 'Piece B: Settings spacing'])

  // Room for one check at 5%, and B is still drawing on the same limit
  expect(JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__done', agentId: 'ag-A', piece: pieceId(app, 'A') }))).toContain('usage limit is nearly out')
  await $.turn.complete(agentDone('ag-A', 'a1', 'The fix is in'))
  await settled(clock)
  const held = app.last().line.pieces[0]
  expect(held).toMatchObject({ state: 'held', status: 'Near your limit' })
  expect(held.report).toContain('with 2 pieces drawing on it at once')
  expect(held.report).toContain('The fix is in')

  app.send({ type: 'pieceGo', id: held.id })
  await settled(clock)
  expect(f.sends[0].text).toContain('Review the retry')
  expect(app.last().line.pieces[0].state).toBe('run')
  app.close()
})

// ---------- moves lined up before the work ----------

const AHEAD = 'Commit'
async function withAhead($, on) {
  const f = forked(on, { kit: true })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('ui.status', () => ({ value: undefined }))
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  app.send({ type: 'addMove', kit: 'code', move: 'commit', ahead: true })
  await settled(clock)
  return { f, clock, app, ahead: () => app.last().line.steps.find(s => s.label === AHEAD) }
}

test('Pieces wait for the move lined up before them, and hear what it made', { options: { alwaysOn: true } }, async ($, on) => {
  const { f, clock, app, ahead } = await withAhead($, on)
  app.send({ type: 'work', how: 'lane', text: 'cart total', lanes: [] })
  app.send({ type: 'work', how: 'lane', text: 'orders api', lanes: [] })
  await settled(clock)
  app.send({ type: 'work', how: 'start' })
  await settled(clock)
  expect(f.sent.length).toBe(1)
  expect(f.sent[0]).toContain('Commit this work.')
  expect(f.spawns.length).toBe(0)
  expect(ahead().state).toBe('run')

  await $.turn.start({ turnId: 't1', text: f.sent[0] })
  await $.tool.call({ tool: 'mcp__trellis__done', verdict: 'skipped', note: 'Existing worktree used, ../repo-cart' })
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  await settled(clock)
  expect(ahead()).toMatchObject({ state: 'skipped', verdict: { found: false, note: 'Existing worktree used, ../repo-cart' } })
  expect(f.spawns.length).toBe(2)
  expect(f.spawns[0].prompt).toContain('Existing worktree used, ../repo-cart')
  expect(app.last().line.forking).toBe(true)
  app.close()
})

test('A move before the pieces that did not go through stops them, and Skip lets them go and says why', { options: { alwaysOn: true } }, async ($, on) => {
  const { f, clock, app, ahead } = await withAhead($, on)
  app.send({ type: 'work', how: 'lane', text: 'cart total', lanes: [] })
  app.send({ type: 'work', how: 'lane', text: 'orders api', lanes: [] })
  await settled(clock)
  app.send({ type: 'work', how: 'start' })
  await settled(clock)
  await $.turn.start({ turnId: 't1', text: f.sent[0] })
  await $.tool.call({ tool: 'mcp__trellis__done', verdict: 'found', note: 'The folder is taken' })
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  await settled(clock)
  expect(f.spawns.length).toBe(0)
  expect(ahead()).toMatchObject({ state: 'failed', verdict: { note: 'The folder is taken' } })
  expect(app.last().summary.pageLabel).toBe('Retry')

  app.send({ type: 'skip', id: ahead().id })
  await settled(clock)
  expect(ahead()).toMatchObject({ state: 'skipped', verdict: { note: 'You skipped it' } })
  expect(f.spawns.length).toBe(2)
  app.close()
})

test('Taking off the only move before the pieces still sends them', { options: { alwaysOn: true } }, async ($, on) => {
  const { f, clock, app, ahead } = await withAhead($, on)
  app.send({ type: 'work', how: 'lane', text: 'cart total', lanes: [] })
  app.send({ type: 'work', how: 'lane', text: 'orders api', lanes: [] })
  await settled(clock)
  app.send({ type: 'work', how: 'start' })
  await settled(clock)
  await $.turn.start({ turnId: 't1', text: f.sent[0] })
  await $.tool.call({ tool: 'mcp__trellis__done', verdict: 'found', note: 'No' })
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  await settled(clock)
  app.send({ type: 'remove', id: ahead().id })
  await settled(clock)
  expect(app.last().line.phase).toBe('checks')
  app.send({ type: 'act', action: app.last().summary.pageAction, lineKey: app.last().line.key })
  await settled(clock)
  expect(f.spawns.length).toBe(2)
  app.close()
})

test('Work typed into the conversation runs the move before it first, and a split waits for it', { options: { alwaysOn: true } }, async ($, on) => {
  const { f, clock, app, ahead } = await withAhead($, on)
  const { id } = ahead()
  await $.prompt.submit({ text: 'fix the cart', origin: { kind: 'composer' } })
  expect(JSON.stringify(f.contexts.at(-1))).toContain(id)
  const split = JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__split', pieces: [{ label: 'X', prompt: 'x' }, { label: 'Y', prompt: 'y' }] }))
  expect(split).toContain('Nothing was split')

  const said = JSON.stringify(await $.tool.call({ tool: 'mcp__trellis__done', step: id, note: 'Made ../repo-cart' }))
  expect(said).toContain('start the work')
  await settled(clock)
  expect(ahead()).toMatchObject({ state: 'done', verdict: { note: 'Made ../repo-cart' } })
  expect(app.last().line.phase).toBe('work')
  app.close()
})

test('A move the work went past says so', { options: { alwaysOn: true } }, async ($, on) => {
  const { clock, app, ahead } = await withAhead($, on)
  await $.prompt.submit({ text: 'fix the cart', origin: { kind: 'composer' } })
  await $.tool.call({ tool: 'mcp__trellis__done' })
  await settled(clock)
  expect(ahead()).toMatchObject({ state: 'skipped', verdict: { note: 'The work started without it' } })
  app.close()
})

test('One job lined up runs in the conversation, after the move before it, and starts no agent', { options: { alwaysOn: true } }, async ($, on) => {
  const { f, clock, app, ahead } = await withAhead($, on)
  app.send({ type: 'work', how: 'lane', text: 'cart total', lanes: [] })
  await settled(clock)
  app.send({ type: 'add', text: 'Look for secrets', piece: app.last().line.pieces[0].id })
  await settled(clock)
  app.send({ type: 'work', how: 'start' })
  await settled(clock)
  expect(f.sent.length).toBe(1)
  expect(f.sent[0]).toContain('Commit this work.')
  await $.turn.start({ turnId: 't1', text: f.sent[0] })
  await $.tool.call({ tool: 'mcp__trellis__done', verdict: 'skipped', note: 'Existing worktree used' })
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  await settled(clock)
  expect(ahead().state).toBe('skipped')
  expect(f.sent[1]).toMatch(/^cart total\n\nTrellis: /)
  expect(f.spawns).toEqual([])
  expect(app.last().line).toMatchObject({ phase: 'work', pieces: [], forking: false, work: { label: 'cart total', state: 'run' } })
  expect(app.last().line.steps.filter(s => !s.before).map(s => [s.label, s.piece])).toEqual([['Look for secrets', null]])
  app.close()
})

test('One job with nothing else lined up goes straight to the conversation', { options: { alwaysOn: true } }, async ($, on) => {
  const f = forked(on)
  const clock = mock.clock(on)
  const app = child(on)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settled(clock)
  app.send({ type: 'work', how: 'lane', text: 'cart total', lanes: [] })
  await settled(clock)
  app.send({ type: 'work', how: 'start' })
  await settled(clock)
  expect(f.sent).toEqual(['cart total'])
  expect(f.spawns).toEqual([])
  expect(app.last().line.phase).toBe('work')
  app.close()
})

// ---------- whole journeys ----------

const LIVE = { options: { alwaysOn: true } }
const COMMIT = { type: 'addMove', kit: 'code', move: 'commit' }

// A session a journey goes through: presses on the page, Claude's turns and each piece agent's
async function journey($, on, kept = null) {
  const agents = { isGone: false }
  const f = forked(on, { kit: true, agents, kept })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  for (const said of ['ui.status', 'ui.toast']) on(said, () => ({ value: undefined }))
  on('agent.list', () => ({ value: [] }))
  const clock = mock.clock(on)
  const app = child(on)
  const start = async () => {
    await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
    await settled(clock)
  }
  await start()
  let turns = 0
  const press = async a => {
    app.send(a)
    await settled(clock)
  }
  // The person's yes, once the work is done. A test about that stop turns it off
  const confirm = async () => {
    if (at.isConfirming && app.last().line.waiting === 'pick') await press({ type: 'act', action: 'these', lineKey: app.last().line.key })
  }
  const at = { isConfirming: true }
  const done = async said => {
    const answer = await $.tool.call({ tool: 'mcp__trellis__done', ...said })
    await settled(clock)
    return JSON.stringify(answer)
  }
  return {
    f, agents, press, start, at, confirm,
    page: () => app.last(),
    wait: async ms => {
      await clock.advance(ms)
      await settled(clock)
    },
    line: () => app.last().line,
    states: () => app.last().line.steps.map(s => s.state),
    act: (action = app.last().summary.pageAction) => press({ type: 'act', action, lineKey: app.last().line.key }),
    say: async text => {
      await $.prompt.submit({ text, origin: { kind: 'composer' } })
      await settled(clock)
    },
    // One main turn, in which Claude calls done with `said`, or doesn't with null
    turn: async (said = {}, { reason = 'answer', text = f.sent.at(-1) ?? '', answer: words = '' } = {}) => {
      const turnId = `t${++turns}`
      await $.turn.start({ turnId, text })
      const answer = said && (await done(said))
      await $.turn.complete({ turnId, reason, text: '', answer: words, durationMs: 1, isAborted: reason === 'aborted' })
      await settled(clock)
      await confirm()
      return answer
    },
    open: async text => {
      await $.turn.start({ turnId: `t${++turns}`, text })
      await settled(clock)
    },
    agent: (n, said = {}) => done({ agentId: `ag-${n}`, piece: /with piece "([^"]+)"/.exec(f.spawns[n - 1].prompt)[1], ...said }),
    end: async n => {
      await $.turn.complete(agentDone(`ag-${n}`, `a${n}`, `report ${n}`))
      await settled(clock)
      await confirm()
    },
    lanes: async (...texts) => {
      for (const text of texts) await press({ type: 'work', how: 'lane', text, lanes: [] })
    },
    go: (text = '') => press({ type: 'work', how: 'start', text }),
    close: async () => {
      app.close()
      await settled(clock)
    },
  }
}
const labels = m => m.f.spawns.map(s => s.description)

test('A question typed on a finished line never runs its pieces again', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press(COMMIT)
  await m.lanes('one', 'two')
  await m.go()
  for (const n of [1, 2]) {
    await m.agent(n)
    await m.end(n)
  }
  await m.turn({ note: 'Committed' })
  expect(m.line().phase).toBe('done')
  await m.say('why did you pick that name?')
  await m.turn({}, { text: 'why did you pick that name?' })
  expect(labels(m)).toEqual(['Piece A: one', 'Piece B: two'])
  expect(m.line().pieces).toEqual([])
  await m.close()
})

test('A finished line takes new work: one job in the conversation, and nothing sent for nothing typed', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press(COMMIT)
  await m.lanes('one', 'two', 'three', 'four')
  await m.go()
  for (const n of [1, 2, 3, 4]) {
    await m.agent(n)
    await m.end(n)
  }
  await m.turn({ note: 'Committed' })
  const sent = m.f.sent.length
  await m.go('')
  expect(m.page().notice.text).toBe('Say what the work is')
  expect(m.f.sent.length).toBe(sent)
  await m.go('five')
  expect(m.f.sent.at(-1)).toMatch(/^five\n/)
  expect(m.f.spawns.length).toBe(4)
  await m.turn()
  await m.turn({ note: 'Committed' })
  await m.lanes('six')
  await m.go()
  expect(m.f.sent.at(-1)).toMatch(/^six\n/)
  expect(m.f.spawns.length).toBe(4)
  await m.close()
})

test('A check cut off by a restart runs again before the commit after it, in a piece and on the main line', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.lanes('one', 'two')
  const a = m.line().pieces[0].id
  await m.press({ type: 'add', text: 'Look for secrets', piece: a })
  await m.press({ ...COMMIT, piece: a })
  await m.press({ type: 'add', text: 'Run the gates' })
  await m.go()
  expect(await m.agent(1)).toContain('Look for secrets')
  await m.start()
  expect(m.line().pieces.map(p => p.state)).toEqual(['failed', 'failed'])
  await m.press({ type: 'pieceGo', id: a })
  expect(await m.agent(3)).toContain('Look for secrets')
  expect(await m.agent(3, { verdict: 'pass' })).toContain('Commit this work')
  await m.agent(3)
  await m.end(3)
  await m.press({ type: 'pieceGo', id: m.line().pieces[1].id })
  await m.agent(4)
  await m.end(4)
  await m.open(m.f.sent.at(-1))
  expect(m.line().waiting).toBe(null)

  await m.start()
  expect(m.line().waiting).toBe('stopped')
  expect(m.page().summary.pageLabel).toBe('Continue')
  const sent = m.f.sent.length
  await m.act()
  expect(m.f.sent.length).toBe(sent + 1)
  expect(m.f.sent.at(-1)).toContain('Run the gates')
  await m.close()
})

test('A finding from a new agent on a held piece is kept, and holds the commit', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.lanes('one', 'two')
  const a = m.line().pieces[0].id
  await m.press({ type: 'add', text: 'Look for secrets', piece: a })
  await m.press({ type: 'hold', id: m.line().steps[0].id })
  await m.press({ ...COMMIT, piece: a })
  await m.go()
  await m.agent(1)
  await m.end(1)
  m.agents.isGone = true
  await m.press({ type: 'pieceGo', id: a })
  expect(m.f.spawns.length).toBe(3)
  expect(await m.agent(3)).toContain('Look for secrets')
  expect(await m.agent(3, { verdict: 'found', note: 'Token in the log' })).toContain('Stop here')
  expect(m.line().steps[0].verdict).toMatchObject({ found: true, note: 'Token in the log' })
  await m.close()
})

test('Continue while a held piece is still reporting waits for that turn, and never starts a second agent', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.lanes('one', 'two')
  const a = m.line().pieces[0].id
  await m.press({ type: 'add', text: 'Look for secrets', piece: a })
  await m.press({ type: 'hold', id: m.line().steps[0].id })
  await m.go()
  await m.agent(1)
  await m.press({ type: 'pieceGo', id: a })
  expect(m.f.sends.length).toBe(0)
  await m.end(1)
  expect(m.f.sends.length).toBe(1)
  expect(m.line().pieces[0].state).toBe('run')
  expect(m.f.spawns.length).toBe(2)
  await m.close()
})

test('Stopping Claude after the move before the work keeps the work back', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press({ ...COMMIT, ahead: true })
  await m.go('the cart total')
  await m.turn({}, { reason: 'aborted' })
  expect(m.f.sent).not.toContain('the cart total')
  expect(m.page().summary.pageLabel).toBe('Continue')
  await m.act()
  expect(m.f.sent.at(-1)).toBe('the cart total')
  await m.close()
})

test('Run again starts over: no old fix, no old result', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press({ type: 'add', text: 'Look for secrets' })
  await m.press(COMMIT)
  await m.go('the cart total')
  await m.turn()
  await m.turn({ verdict: 'found', note: 'Token in the log' })
  await m.act('fix')
  await m.turn()
  await m.turn({ verdict: 'pass' })
  await m.turn({ verdict: 'skipped', note: 'Nothing to commit' })
  expect(m.line().phase).toBe('done')
  await m.act('again')
  await m.turn({ verdict: 'pass' })
  await m.turn()
  expect(m.f.sent.filter(t => t.startsWith('Fix this')).length).toBe(1)
  expect(m.line().steps.map(s => [s.label, s.state])).toEqual([['Look for secrets', 'done'], ['Commit', 'done']])
  await m.close()
})

test('Taking off the step after a failed commit still leaves the commit to retry', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press(COMMIT)
  await m.press({ type: 'add', text: 'Read the diff' })
  await m.go('the cart total')
  await m.turn()
  await m.turn({ verdict: 'found', note: 'A hook refused' })
  await m.press({ type: 'remove', id: m.line().steps[1].id })
  expect(m.line().phase).toBe('checks')
  expect(m.page().summary.pageLabel).toBe('Retry')
  await m.close()
})

test('Pieces changed while others are out carry on by themselves', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press(COMMIT)
  await m.lanes('one', 'two', 'three')
  const [, b, c] = m.line().pieces.map(p => p.id)
  await m.press({ type: 'pieceHold', id: b })
  await m.press({ type: 'pieceHold', id: c })
  await m.go()
  await m.agent(1)
  await m.end(1)
  await m.press({ type: 'pieceHold', id: b })
  expect(labels(m)).toEqual(['Piece A: one', 'Piece B: two'])
  await m.lanes('four')
  expect(labels(m).at(-1)).toBe('Piece D: four')
  for (const n of [2, 3]) {
    await m.agent(n)
    await m.end(n)
  }
  await m.press({ type: 'pieceRemove', id: c })
  await m.confirm()
  expect(m.f.sent.at(-1)).toContain('Commit this work')
  await m.close()
})

test('A move before the work that failed can be finished, and a running one can be named by its step', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press({ ...COMMIT, ahead: true })
  await m.say('do the cart')
  const { id } = m.line().steps[0]
  await m.turn({ step: id, verdict: 'found', note: 'Folder taken' }, { text: 'do the cart' })
  expect(m.states()).toEqual(['failed'])
  expect(await m.turn({ step: id, note: 'Made ../cart-2' }, { text: 'use another folder' })).toContain('Marked done')
  expect(m.states()).toEqual(['done'])
  await m.press({ type: 'clear' })
  await m.press({ ...COMMIT, ahead: true })
  await m.go('the orders page')
  expect(await m.turn({ step: m.line().steps[0].id, note: 'Made ../orders' })).toContain('marked done')
  expect(m.f.sent.at(-1)).toBe('the orders page')
  await m.close()
})

test('A check that ends without saying how it went never asks the person to, and one that ends on a question does', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press({ type: 'add', text: 'Look for secrets' })
  await m.press({ type: 'add', text: 'Look for typos' })
  await m.go('the cart total')
  await m.turn()
  await m.turn(null, { answer: 'All fine.' })
  expect(m.line().steps.map(s => s.state)).toEqual(['done', 'run'])
  expect(m.line().steps[0].verdict.note).toBe('Finished without saying how it went')
  await m.turn(null, { answer: 'Two spellings of colour. Which one?' })
  expect(m.page().summary.note).toBe('Claude has a question')
  await m.close()
})

test('Something typed while a step waits for the person leaves its button there', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press(COMMIT)
  await m.go('the cart total')
  await m.turn()
  await m.turn(null, { answer: 'Commit the notes too?' })
  expect(m.page().summary.pageLabel).toBe('Next step')
  await m.say('thanks')
  await m.press({ type: 'refresh' })
  expect(m.page().summary.pageLabel).toBe('Next step')
  await m.close()
})

test('A step goes to a piece only while its agent can still take one', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.lanes('one', 'two')
  await m.go()
  expect(await m.agent(1)).toContain('last check')
  await m.press({ type: 'add', text: 'Look for secrets', piece: m.line().pieces[0].id })
  expect(m.line().steps).toEqual([])
  expect(m.page().notice.text).toBe('Piece one is finished')
  await m.close()
})

test('What the pieces reported waits past a command for the first prompt', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press({ type: 'add', text: '/lint' })
  await m.press({ type: 'add', text: 'Read the diff' })
  await m.lanes('one', 'two')
  await m.go()
  for (const n of [1, 2]) {
    await m.agent(n)
    await m.end(n)
  }
  expect(m.f.ran.at(-1)).toBe('/lint')
  await m.turn(null, { text: '/lint' })
  expect(m.f.sent.at(-1)).toContain('report 1')
  expect(m.f.sent.at(-1)).toContain('Read the diff')
  await m.close()
})

test('Work sent from the Work box is told to say when it is finished', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press(COMMIT)
  await m.go('the cart total')
  expect(m.f.sent.length).toBe(1)
  expect(m.f.sent[0]).toMatch(/^the cart total\n[^]*call mcp__trellis__done/)
  await m.close()
})

test('The bar offers Done only once Claude is off the work', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press(COMMIT)
  await m.go('the cart total')
  const hasDone = async () => {
    const bar = await $.ui.mount({ ...BAR, surface: 'desktop' })
    const found = !!(await bar.find({ type: 'Button', key: 'bar-act' }))
    await bar.unmount()
    return found
  }
  await m.open('the cart total')
  expect(await hasDone()).toBe(false)
  await m.turn(null)
  expect(await hasDone()).toBe(true)
  await m.close()
})

test("A resumed session has its line back, stopped where it was cut off, and one that never had a line writes nothing", LIVE, async ($, on) => {
  const files = {}
  on('session.id', () => ({ value: 'aaaaaaaa-1111' }))
  const m = await journey($, on, files)
  expect(Object.keys(files)).toEqual([])
  await m.press({ type: 'add', text: 'Look for secrets' })
  await m.press(COMMIT)
  await m.go('the cart total')
  await m.turn()
  expect(m.states()).toEqual(['run', 'next'])
  await m.wait(1500)
  const [path] = Object.keys(files)
  const saved = files[path]
  expect(path).toBe('/home/test/.claude/trellis/lines/aaaaaaaa-1111.json')

  // Everything held for the session is gone with the program, and the file isn't
  await m.press({ type: 'skip' })
  await m.press({ type: 'skip' })
  await m.press({ type: 'clear' })
  await m.wait(1500)
  files[path] = saved
  await m.start()
  expect(m.states()).toEqual(['next', 'next'])
  expect(m.line().waiting).toBe('stopped')
  expect(m.page().summary.pageLabel).toBe('Continue')
  await m.close()
})

const FOUND = { verdict: 'found', note: 'Token in the log' }

test('When Claude says the work is done nothing runs until the person says so, and saying something else keeps the work open', LIVE, async ($, on) => {
  const m = await journey($, on)
  m.at.isConfirming = false
  await m.press({ type: 'add', text: 'Look for secrets' })
  await m.go('the cart total')
  const sent = m.f.sent.length
  await m.turn()
  expect(m.page().summary).toMatchObject({ stage: 'Pick what runs next', note: "Claude says it's done", pageLabel: 'Run these' })
  expect(m.f.sent.length).toBe(sent)

  await m.say('the tax is still wrong')
  await m.turn(null, { text: 'the tax is still wrong', answer: 'Fixed the tax.' })
  expect(m.line().phase).toBe('work')
  await m.turn()
  expect(m.line().waiting).toBe('pick')
  await m.act()
  expect(m.f.sent.at(-1)).toContain('Look for secrets')
  await m.close()
})

test('A check that leaves a problem open stops the line there, the last one too, and nothing after it runs', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press({ type: 'add', text: 'Look for secrets' })
  await m.press({ type: 'add', text: 'Look for typos' })
  await m.go('the cart total')
  await m.turn()
  const sent = m.f.sent.length
  await m.turn(FOUND, { answer: '**Two** left:\n- the token in `log.js`\n- the key in the test' })
  expect(m.line().waiting).toBe('found')
  expect(m.page().updates.find(u => u.mood === 'finding')).toMatchObject({ status: 'Look for secrets: Token in the log', points: ['Two left:', 'the token in log.js', 'the key in the test'] })
  expect(m.f.sent.length).toBe(sent)
  expect(m.states()).toEqual(['done', 'next'])

  await m.act('fix')
  expect(m.f.sent.at(-1)).toContain('Fix this: Token in the log.')
  await m.turn()
  await m.turn({ verdict: 'pass' })
  expect(m.f.sent.at(-1)).toContain('Look for typos')
  await m.turn(FOUND)
  expect(m.line()).toMatchObject({ phase: 'checks', waiting: 'found' })
  await m.act('anyway')
  expect(m.line().phase).toBe('done')
  expect(m.line().steps.at(-1).status).toBe('Moved on')
  await m.close()
})

test('A step whose turn ends with its own background command still out is not over until that comes back', LIVE, async ($, on) => {
  on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: '', backgroundTaskId: 'b7' } }))
  const m = await journey($, on)
  await m.press({ type: 'add', text: '/lint' })
  await m.press({ type: 'add', text: 'Look for typos' })
  await m.go('the cart total')
  await m.turn()
  await m.open('/lint')
  await $.tool.call({ tool: 'Bash', command: 'npm test', run_in_background: true })
  const over = async turnId => {
    await $.turn.complete({ turnId, reason: 'answer', text: '', answer: 'Tests are running.', durationMs: 1, isAborted: false })
    await m.wait(1)
  }
  await over('t2')
  expect(m.states()).toEqual(['run', 'next'])
  const text = '<task-notification><task-id>b7</task-id></task-notification>'
  await $.prompt.submit({ text, origin: { kind: 'task-notification' } })
  await m.open(text)
  await over('t3')
  expect(m.states()).toEqual(['done', 'run'])
  await m.close()
})

test('A Fix that needs the person says why, and they can go on without it', LIVE, async ($, on) => {
  const m = await journey($, on)
  await m.press({ type: 'add', text: 'Look for secrets' })
  await m.press({ type: 'add', text: 'Look for typos' })
  await m.go('the cart total')
  await m.turn()
  await m.turn(FOUND)
  await m.act('fix')
  await m.turn({ verdict: 'found', note: 'Which key is live?' })
  expect(m.page().summary).toMatchObject({ pageLabel: 'Retry', alsoLabel: 'Move on anyway' })
  await m.act('anyway')
  expect(m.line().steps.map(s => [s.label, s.state, s.status])).toEqual([['Look for secrets', 'done', 'Moved on'], ['Fix', 'skipped', ''], ['Look for typos', 'run', '']])
  expect(m.f.sent.at(-1)).toContain('Look for typos')
  await m.close()
})

test('What a step left running outlasts a reload, and coming back during the person\'s turn still brings the step back', LIVE, async ($, on) => {
  on('tool.call', { tool: 'Agent' }, () => ({ result: { status: 'async_launched', agentId: 'a9' } }))
  const m = await journey($, on)
  await m.press({ type: 'add', text: '/lint' })
  await m.press({ type: 'add', text: 'Look for typos' })
  await m.go('the cart total')
  await m.turn()
  await m.open('/lint')
  await $.tool.call({ tool: 'Agent', prompt: 'Look', description: 'Look' })
  const over = async turnId => {
    await $.turn.complete({ turnId, reason: 'answer', text: '', answer: 'On it.', durationMs: 1, isAborted: false })
    await m.wait(1)
  }
  await over('t2')
  await m.start()
  expect(m.line().waiting).toBe(null)
  expect(m.states()).toEqual(['run', 'next'])

  await m.say('how is it going?')
  await $.turn.start({ turnId: 'mine', text: 'how is it going?' })
  await $.prompt.submit({ text: '<task-notification><task-id>a9</task-id></task-notification>', origin: { kind: 'task-notification' } })
  await over('mine')
  expect(m.f.sent.at(-1)).toContain('What you left running for /lint is back')
  expect(m.states()).toEqual(['run', 'next'])
  await m.open(m.f.sent.at(-1))
  await over('t3')
  expect(m.states()).toEqual(['done', 'run'])
  await m.close()
})

test('Skip and Pause never start what the person is still picking', LIVE, async ($, on) => {
  const m = await journey($, on)
  m.at.isConfirming = false
  await m.press({ type: 'add', text: 'Look for secrets' })
  await m.press({ type: 'add', text: 'Look for typos' })
  await m.go('the cart total')
  const sent = m.f.sent.length
  await m.turn()
  await m.press({ type: 'pause', lineKey: m.line().key })
  await m.press({ type: 'skip', id: m.line().steps[0].id, lineKey: m.line().key })
  expect(m.line().waiting).toBe('pick')
  expect(m.states()).toEqual(['skipped', 'next'])
  expect(m.f.sent.length).toBe(sent)
  await m.close()
})

test('Problems the person has Claude fix in their own words read as being fixed, then fixed, and the line still waits', LIVE, async ($, on) => {
  on('tool.call', { tool: 'Edit' }, () => ({ result: 'ok' }))
  const m = await journey($, on)
  await m.press({ type: 'add', text: 'Look for secrets' })
  await m.press({ type: 'add', text: 'Look for typos' })
  await m.go('the cart total')
  await m.turn()
  await m.turn(FOUND)
  const status = () => m.line().steps[0].status
  const mine = async (turnId, text, answer) => {
    await m.say(text)
    await $.turn.start({ turnId, text })
    if (answer === 'edits') await $.tool.call({ tool: 'Edit', file_path: '/repo/a.ts', old_string: 'a', new_string: 'b' })
    await m.press({ type: 'refresh' })
    const during = status()
    await $.turn.complete({ turnId, reason: 'answer', text: '', answer: 'ok', durationMs: 1, isAborted: false })
    await m.wait(1)
    return during
  }
  // A question changes nothing
  expect(await mine('q', 'what did it find?')).toBe('Needs you')
  expect(m.f.sent.at(-1)).not.toContain('left these for the person')

  expect(await mine('f', 'fix them', 'edits')).toBe('Being fixed')
  expect(m.f.sent.at(-1)).toContain('left these for the person: Look for secrets: Token in the log')
  const sent = m.f.sent.length
  await m.turn({ verdict: 'pass' })
  expect(status()).toBe('Fixed')
  expect(m.line().waiting).toBe('you')
  expect(m.f.sent.length).toBe(sent)
  await m.act('continue')
  expect(m.f.sent.at(-1)).toContain('Look for typos')
  await m.close()
})
