// Where the checks run when the session was opened in one checkout and the work went to another.
import { expect, mock, test } from 'claude-code/testing'

const SHOP = '/code/shop'
const PEAR = '/code/orchard/.claude/worktrees/pear'
const ORCHARD = '/code/orchard'
const ON = { options: { alwaysOn: true } }

// Checkouts on a pretend disk: each root's commit and changed files, which a test changes as the work would
const KIT = JSON.stringify({ id: 'code', label: 'Code', about: 'x', moves: [{ id: 'push', label: 'Push', kind: 'move', run: 'Push this branch.' }], checks: [] })
function world(on, { root = SHOP, repo = SHOP, hasKit = false } = {}) {
  const isShelf = path => hasKit && String(path).endsWith('/toolkits') && !String(path).includes('/.claude/')
  const isKit = path => hasKit && String(path).endsWith('/toolkits/code.json') && !String(path).includes('/.claude/')
  const sent = []
  const ran = []
  const contexts = []
  const git = { [SHOP]: { head: 'a1', files: { 'cartridge/rip.py': 1 } }, [ORCHARD]: { head: 'b1', files: {} }, [PEAR]: { head: 'c1', files: {}, main: ORCHARD } }
  const at = { cwd: root }
  const folders = () => Object.keys(git)
  const ownerOf = path => folders().filter(r => path === r || path.startsWith(`${r}/`)).sort((a, b) => b.length - a.length)[0]
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__trellis__${e.name}` } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('session.root', () => ({ value: root }))
  on('session.cwd', () => ({ value: at.cwd }))
  on('session.repo', () => ({ value: { root: repo, remote: null, internal: false, name: null } }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/test' : '' }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.log', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('command.list', () => ({ value: ['shears:helen-keller', 'code-review'].map(name => ({ name, description: '', source: 'plugin', isFullscreen: false })) }))
  on('fs.exists', (_, e) => ({ value: isShelf(e.path) || isKit(e.path) }))
  on('fs.list', (_, e) => ({ value: isShelf(e.path) ? [{ name: 'code.json', kind: 'file', size: 1, mtimeMs: 0, isLink: false }] : [] }))
  on('fs.read', (_, e) => {
    if (!isKit(e.path)) throw new Error('ENOENT')
    return { value: KIT }
  })
  on('fs.stat', (_, e) => {
    const owner = ownerOf(e.path)
    const file = owner && git[owner].files[e.path.slice(owner.length + 1)]
    if (file) return { value: { kind: 'file', size: 1, mtimeMs: file, isLink: false } }
    if (owner && !/\.\w+$/.test(e.path)) return { value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false } }
    throw new Error('ENOENT')
  })
  on('process.run', (_, e) => {
    const answer = (stdout, exitCode = 0) => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
    if (e.argv.includes('--show-toplevel')) {
      const owner = ownerOf(e.argv[e.argv.indexOf('-C') + 1])
      return owner ? answer(`${owner}\n${git[owner].main ?? owner}/.git\n`) : answer('', 128)
    }
    if (e.argv.includes('--porcelain=v2')) {
      const g = git[e.init?.cwd ?? e.cwd]
      if (!g || g.isBroken) return answer('', 128)
      return answer([`# branch.oid ${g.head}`, ...Object.keys(g.files).map(f => `? ${f}`), ''].join('\0'))
    }
    if (e.argv.includes('log') && String(e.argv.at(-1)).includes('@{upstream}')) return answer((String(e.argv.at(-1)).startsWith('@') ? git[SHOP].ahead : git[SHOP].behind) ?? '')
    if (e.argv.includes('--porcelain')) return answer(Object.keys(git[e.init?.cwd ?? e.cwd]?.files ?? {}).map(f => `?? ${f}\0`).join(''))
    return answer('main\n')
  })
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    contexts.push(e.context ?? [])
    return { text: e.text }
  })
  on('command.run', (_, e) => {
    ran.push(`/${e.command} ${e.args}`.trim())
    return {}
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  // The tools themselves: what reaches here was let through
  const calls = []
  let effect = null
  for (const tool of ['Edit', 'Write', 'Bash']) on('tool.call', { tool }, (_, e) => {
    calls.push(e.command ?? e.file_path)
    effect?.()
    effect = null
    return { result: 'ok' }
  })
  return { sent, ran, contexts, git, calls, at, doing: fn => (effect = fn) }
}

function pages(on) {
  const states = []
  const queue = []
  let wake = null
  let closed = false
  on('process.spawn', async function* () {
    yield { stream: 'stdout', text: `{"type":"ready","port":4321,"token":"0123456789abcdef0123456789abcdef0123456789abcdef"}\n` }
    for (;;) {
      while (queue.length) yield { stream: 'stdout', text: `${JSON.stringify({ type: 'act', act: queue.shift() })}\n` }
      if (closed) return { value: { code: 0, signal: null } }
      await new Promise(resolve => (wake = resolve))
    }
  })
  on('http.fetch', (_, e) => {
    if (String(e.url).endsWith('/api/state')) states.push(JSON.parse(e.init.body))
    return { value: { status: 204, ok: true, headers: {}, text: '' } }
  })
  return { last: () => states.at(-1), send: act => (queue.push(act), wake?.()), close: () => ((closed = true), wake?.()) }
}

async function settled(clock) {
  for (let i = 0; i < 14; i++) await clock.settle()
}

async function opened($, on, how) {
  const w = world(on, how)
  const clock = mock.clock(on)
  const app = pages(on)
  await $.session.start({ cwd: SHOP, surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'add /shears:helen-keller' })
  await settled(clock)
  return { ...w, clock, app }
}
const finish = async ($, clock) => {
  await $.command.run({ command: 'trellis', args: 'done' })
  await settled(clock)
}
const edit = ($, w, root, file, tool = 'Edit') => {
  w.doing(() => (w.git[root].files[file] = Date.now()))
  return $.tool.call({ tool, file_path: `${root}/${file}`, old_string: 'a', new_string: 'b', content: 'b' })
}

test('Work done by an agent in another worktree has its check run there, and the session folder is off limits', ON, async ($, on) => {
  const w = await opened($, on)
  w.doing(() => (w.git[PEAR].files['app.cs'] = 5))
  await $.tool.call({ tool: 'Bash', command: `cd ${PEAR} && python3 build.py`, agentId: 'ag-A' })
  await finish($, w.clock)
  expect(w.ran.length).toBe(1)
  expect(w.ran[0]).toContain('/shears:helen-keller The work is in ' + PEAR)
  expect(w.app.last().place.away).toEqual({ name: 'pear', root: PEAR })

  // The check can't touch what's uncommitted where the session was opened
  const before = w.calls.length
  expect((await $.tool.call({ tool: 'Edit', file_path: `${SHOP}/cartridge/rip.py`, old_string: 'a', new_string: 'b' })).deny).toContain('another checkout')
  expect((await $.tool.call({ tool: 'Bash', command: 'git diff' })).deny).toContain(`cd '${PEAR}'`)
  expect((await $.tool.call({ tool: 'Bash', command: `cd ${SHOP}/cartridge; python3 fix.py` })).deny).toContain(PEAR)
  expect((await $.tool.call({ tool: 'Bash', command: `cd ${PEAR}; echo x > ${SHOP}/a.txt` })).deny).toBeTruthy()
  expect((await $.tool.call({ tool: 'Write', file_path: `${ORCHARD}/a.txt`, content: 'x' })).deny).toContain('another checkout')
  expect((await $.tool.call({ tool: 'Write', file_path: '/tmp/a.txt', content: 'x' })).deny).toBe(undefined)
  expect((await $.tool.call({ tool: 'Edit', file_path: `${PEAR}/app.cs`, old_string: 'a', new_string: 'b' })).deny).toBe(undefined)
  expect((await $.tool.call({ tool: 'Bash', command: `cd ${PEAR} && git diff` })).deny).toBe(undefined)
  expect(w.calls.length).toBe(before + 3)
  w.app.close()
  await settled(w.clock)
})

test('Work in the session folder runs as it always did, with nothing added', ON, async ($, on) => {
  const w = await opened($, on)
  await edit($, w, SHOP, 'a.ts')
  await finish($, w.clock)
  expect(w.ran).toEqual(['/shears:helen-keller'])
  expect(w.app.last().place).toEqual({ away: null })
  expect((await $.tool.call({ tool: 'Bash', command: 'git diff' })).deny).toBe(undefined)
  w.app.close()
  await settled(w.clock)
})

test('Looking in another checkout never makes it the work', ON, async ($, on) => {
  const w = await opened($, on)
  w.git[PEAR].files['someone-else.cs'] = 9
  await $.tool.call({ tool: 'Bash', command: `ls ${PEAR}` })
  await edit($, w, SHOP, 'a.ts')
  await finish($, w.clock)
  expect(w.ran).toEqual(['/shears:helen-keller'])
  w.app.close()
  await settled(w.clock)
})

test('Work in two checkouts goes on in one of them', ON, async ($, on) => {
  const w = await opened($, on)
  await edit($, w, SHOP, 'a.ts')
  await edit($, w, PEAR, 'app.cs')
  await finish($, w.clock)
  expect(w.ran.length).toBe(1)
  expect(w.app.last().line.waiting).toBe(null)
  w.app.close()
  await settled(w.clock)
})

test('A checkout git cannot answer for still has its check run where the work was', ON, async ($, on) => {
  const w = await opened($, on)
  await edit($, w, PEAR, 'app.cs')
  w.git[PEAR].isBroken = true
  await finish($, w.clock)
  expect(w.ran[0]).toContain(PEAR)
  w.app.close()
  await settled(w.clock)
})

test('A worktree made and worked in by one command counts, and work already committed there does too', ON, async ($, on) => {
  const w = await opened($, on)
  const made = '/code/shop-cart'
  w.doing(() => (w.git[made] = { head: 'a1', files: { 'cart.ts': 1 }, main: SHOP }))
  await $.tool.call({ tool: 'Bash', command: 'git worktree add ../shop-cart -b cart && cd ../shop-cart && sh build.sh' })
  await finish($, w.clock)
  expect(w.ran[0]).toContain(made)
  await $.command.run({ command: 'trellis', args: 'next' })
  await settled(w.clock)
  expect(w.app.last().line.phase).toBe('done')

  // The next round goes somewhere else, and only what that round did counts
  await $.prompt.submit({ text: 'Now the pear', origin: { kind: 'composer' } })
  w.doing(() => (w.git[PEAR].head = 'c2'))
  await $.tool.call({ tool: 'Bash', command: `cd ${PEAR} && sh ship.sh` })
  await finish($, w.clock)
  expect(w.ran.at(-1)).toContain(PEAR)
  w.app.close()
  await settled(w.clock)
})

test('Your own message between checks can touch any folder', ON, async ($, on) => {
  const w = await opened($, on)
  await edit($, w, PEAR, 'app.cs')
  await finish($, w.clock)
  await $.turn.start({ turnId: 't1', text: '/shears:helen-keller' })
  expect((await $.tool.call({ tool: 'Bash', command: 'git diff' })).deny).toBeTruthy()
  await $.prompt.submit({ text: 'fix the readme here too', origin: { kind: 'composer' } })
  await $.turn.start({ turnId: 't2', text: 'fix the readme here too' })
  expect((await $.tool.call({ tool: 'Edit', file_path: `${SHOP}/README.md`, old_string: 'a', new_string: 'b' })).deny).toBe(undefined)
  w.app.close()
  await settled(w.clock)
})

test('A session opened in a worktree works on that worktree, not the checkout it was made from', ON, async ($, on) => {
  const w = await opened($, on, { root: PEAR, repo: ORCHARD })
  w.at.cwd = PEAR
  await edit($, w, PEAR, 'app.cs')
  await finish($, w.clock)
  expect(w.ran).toEqual(['/shears:helen-keller'])
  expect(w.app.last().place.away).toBe(null)
  w.app.close()
  await settled(w.clock)
})

test('Work the worktree step already did is still where the check runs', ON, async ($, on) => {
  const w = await opened($, on)
  const made = '/code/shop-cart'
  await $.command.run({ command: 'trellis', args: 'add Say what is left' })
  w.app.send({ type: 'insert', text: 'Make a worktree', ahead: true })
  await settled(w.clock)
  w.app.send({ type: 'work', how: 'start', text: 'The docstring' })
  await settled(w.clock)
  w.doing(() => (w.git[made] = { head: 'a1', files: {}, main: SHOP }))
  await $.tool.call({ tool: 'Bash', command: 'git worktree add ../shop-cart -b cart' })
  await edit($, w, made, 'cart.ts')
  await $.command.run({ command: 'trellis', args: 'next' })
  await settled(w.clock)
  await finish($, w.clock)
  expect(w.ran.at(-1)).toContain(made)
  w.app.close()
  await settled(w.clock)
})

test('Claude is asked once whether changed work is finished, and never about an answer or a plan', ON, async ($, on) => {
  const w = await opened($, on)
  const turn = async (id, text) => {
    await $.prompt.submit({ text, origin: { kind: 'composer' } })
    await $.turn.start({ turnId: id, text })
    return async () => {
      await $.turn.complete({ turnId: id, reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
      await settled(w.clock)
    }
  }
  const asks = () => w.sent.filter(t => t.includes('wait until you say')).length
  await (await turn('t1', 'what does this do?'))()
  expect(asks()).toBe(0)
  const end = await turn('t2', 'now change it')
  await edit($, w, SHOP, 'a.ts')
  await end()
  expect(asks()).toBe(1)
  await $.turn.start({ turnId: 't3', text: w.sent.at(-1) })
  await $.turn.complete({ turnId: 't3', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  await settled(w.clock)
  expect(asks()).toBe(1)
  expect(w.ran).toEqual([])
  await (await turn('t4', 'one more bit'))()
  expect(asks()).toBe(2)
  w.app.close()
  await settled(w.clock)
})

test('A folder other sessions are busy in is never taken for the work, and edits made by a script count', ON, async ($, on) => {
  const w = await opened($, on)
  // Lots ran where the session opened, and somebody else changed files there meanwhile
  for (let n = 0; n < 5; n++) await $.tool.call({ tool: 'Bash', command: `python3 look${n}.py` })
  w.git[SHOP].files['someone-else.ts'] = 9
  w.doing(() => (w.git[PEAR].files['web/cart.ts'] = Date.now()))
  await $.tool.call({ tool: 'Bash', command: `cd ${PEAR} && python3 - <<'E'\nopen('web/cart.ts', 'w').write('x')\nE` })
  await finish($, w.clock)
  expect(w.ran[0]).toContain(PEAR)
  w.app.close()
  await settled(w.clock)
})

test('A folder that was only a guess gives way to where the work is, once', ON, async ($, on) => {
  const w = await opened($, on)
  for (let n = 0; n < 5; n++) await $.tool.call({ tool: 'Bash', command: `python3 look${n}.py` })
  w.git[SHOP].files['someone-else.ts'] = 9
  w.doing(() => (w.git[PEAR].files['cart.ts'] = 5))
  await $.tool.call({ tool: 'Bash', command: `cd ${PEAR} && sh build.sh` })
  await finish($, w.clock)
  expect(w.ran).toEqual(['/shears:helen-keller'])
  expect((await $.tool.call({ tool: 'Bash', command: `cd ${PEAR} && git diff` })).deny).toBe(undefined)
  w.app.send({ type: 'refresh' })
  await settled(w.clock)
  expect(w.app.last().place.away).toEqual({ name: 'pear', root: PEAR })
  expect((await $.tool.call({ tool: 'Bash', command: `cd ${SHOP} && git diff` })).deny).toContain(PEAR)
  w.app.close()
  await settled(w.clock)
})

test('A push that failed and then went through some other way is done, with nothing left on screen about it', ON, async ($, on) => {
  const w = world(on, { hasKit: true })
  const clock = mock.clock(on)
  const app = pages(on)
  await $.session.start({ cwd: SHOP, surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'trellis', args: 'on' })
  app.send({ type: 'addMove', kit: 'code', move: 'push', piece: null })
  await settled(clock)
  await edit($, w, SHOP, 'a.ts')
  await finish($, clock)
  if (app.last().line.waiting) await $.command.run({ command: 'trellis', args: 'run' })
  await settled(clock)
  const push = () => app.last().line.steps.find(s => /^Push/.test(s.text))
  w.git[SHOP].ahead = '17 Fix the cart\n'
  w.git[SHOP].behind = '12 Somebody else\n'
  await $.turn.start({ turnId: 't1', text: w.sent.at(-1) })
  await $.tool.call({ tool: 'mcp__trellis__done', verdict: 'found', note: 'Rejected' })
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false })
  await settled(clock)
  expect(push().state).toBe('failed')

  // The same commit, on top of newer ones
  w.git[SHOP].behind = '17 Fix the cart\n12 Somebody else\n'
  await $.turn.start({ turnId: 't2', text: 'is it up?' })
  await $.turn.complete({ turnId: 't2', reason: 'answer', text: '', answer: 'Yep.', durationMs: 1, isAborted: false })
  await settled(clock)
  expect(push()).toMatchObject({ state: 'done', verdict: { note: 'Pushed' } })
  expect(app.last().summary.stage).not.toMatch(/failed/)
  app.close()
  await settled(clock)
})
