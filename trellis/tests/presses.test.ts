// What a press on the Work page does to the line, and what the page gets back.
import { expect, mock, test } from 'claude-code/testing'

const ON = { options: { alwaysOn: true } }
const END = { turnId: 't1', reason: 'answer', text: '', answer: '', durationMs: 1, isAborted: false }

async function opened($, on) {
  const sent = []
  const prompts = []
  const states = []
  const slow = []
  const queue = []
  let wake = null
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__trellis__${e.name}` } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('session.root', () => ({ value: '/repo' }))
  on('session.repo', () => ({ value: null }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/test' : '' }))
  for (const name of ['ui.toast', 'ui.log', 'ui.status']) on(name, () => ({ value: undefined }))
  on('command.list', async () => {
    await slow.shift()
    return { value: [] }
  })
  on('fs.exists', () => ({ value: false }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('prompt.submit', (_, e) => {
    sent.push(e.text.split('\n')[0])
    prompts.push({ text: e.text })
    return { text: e.text }
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('process.spawn', async function* () {
    yield { stream: 'stdout', text: `{"type":"ready","port":4321,"token":"0123456789abcdef0123456789abcdef0123456789abcdef"}\n` }
    for (;;) {
      while (queue.length) yield { stream: 'stdout', text: `${JSON.stringify({ type: 'act', act: queue.shift() })}\n` }
      await new Promise(resolve => (wake = resolve))
    }
  })
  on('http.fetch', (_, e) => {
    if (String(e.url).endsWith('/api/state')) states.push(JSON.parse(e.init.body))
    return { value: { status: 204, ok: true, headers: {}, text: '' } }
  })
  const clock = mock.clock(on)
  const settle = async () => {
    for (let i = 0; i < 14; i++) await clock.settle()
  }
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settle()
  const last = () => states.at(-1)
  const press = async act => {
    queue.push({ lineKey: last().line.key, ...act })
    wake?.()
    await settle()
  }
  // Steps by name, the ones ending in ! with Pause before on
  const lineUp = async (...names) => {
    for (const name of names) {
      await press({ type: 'add', text: name.replace('!', '') })
      if (name.endsWith('!')) await press({ type: 'hold', id: last().line.steps.at(-1).id })
    }
  }
  const claudeDone = async (said = {}) => {
    await $.turn.start({ turnId: 't1', text: '' })
    await $.tool.call({ tool: 'mcp__trellis__done', verdict: 'pass', ...said })
    await $.turn.complete(END)
    await settle()
  }
  return { sent, prompts, slow, last, press, lineUp, claudeDone, settle }
}
const says = view => `${view.line.waiting}: ${view.line.steps.map(s => s.state).join(' ')}`

test('Claude finishing the work stops in front of a first step that is held', ON, async ($, on) => {
  const s = await opened($, on)
  await s.lineUp('Ship it!')
  await s.claudeDone()
  expect(says(s.last())).toBe('hold: next')
  expect(s.sent).toEqual([])
  await s.press({ type: 'act', action: 'continue' })
  expect(s.sent).toEqual(['Ship it'])
})

test('Done and Start now stop in front of a first step that is held', ON, async ($, on) => {
  const s = await opened($, on)
  await s.lineUp('Ship it!')
  await s.press({ type: 'act', action: 'done' })
  expect(says(s.last())).toBe('hold: next')
  await s.press({ type: 'act', action: 'continue' })
  await s.claudeDone()
  expect(s.last().line.phase).toBe('done')
  await s.press({ type: 'act', action: 'again' })
  expect(says(s.last())).toBe('hold: next')
  expect(s.sent).toEqual(['Ship it'])
})

test('Skip goes no further than the next held step', ON, async ($, on) => {
  const s = await opened($, on)
  await s.lineUp('Look', 'Ship it!', 'Tell people!')
  await s.press({ type: 'act', action: 'done' })
  expect(s.sent).toEqual(['Look'])
  await s.press({ type: 'skip' })
  expect(says(s.last())).toBe('hold: skipped next next')
  await s.press({ type: 'skip' })
  expect(says(s.last())).toBe('hold: skipped skipped next')
  expect(s.sent).toEqual(['Look'])
})

test('Continue on a step still running is not a go for the held one after it', ON, async ($, on) => {
  const s = await opened($, on)
  await s.lineUp('Look', 'Ship it!')
  await s.press({ type: 'act', action: 'done' })
  await s.press({ type: 'pause' })
  await s.press({ type: 'act', action: 'continue' })
  await s.claudeDone()
  expect(says(s.last())).toBe('hold: done next')
  expect(s.sent).toEqual(['Look'])
})

test('A picture of the line that took longer to draw never lands over a newer one', ON, async ($, on) => {
  const s = await opened($, on)
  let go = null
  s.slow.push(new Promise(resolve => (go = resolve)))
  await s.press({ type: 'add', text: 'One' })
  await s.press({ type: 'add', text: 'Two' })
  expect(s.last().line.steps.map(x => x.label)).toEqual(['One', 'Two'])
  const { id } = s.last().notice
  go()
  await s.settle()
  expect(s.last().line.steps.map(x => x.label)).toEqual(['One', 'Two'])
  expect(s.last().notice.id).toBe(id)
})

test('Words a spot turns away come back to the box they were typed in', ON, async ($, on) => {
  const s = await opened($, on)
  await s.press({ type: 'insert', text: '/trellis nonsense', before: null, draft: 'ins-write' })
  expect(s.last().notice.tone).toBe('critical')
  expect(s.last().notice.restore).toEqual({ key: 'ins-write', text: '/trellis nonsense' })
})

test('A prompt too long to keep whole is handed back, and never cut', ON, async ($, on) => {
  const s = await opened($, on)
  const text = 'word '.repeat(900).trim()
  for (const act of [{ type: 'insert', draft: 'ins-write' }, { type: 'work', how: 'lane', draft: 'work-draft' }]) {
    await s.press({ ...act, text })
    expect(s.last().notice.text).toContain('4,000 characters')
    expect(s.last().notice.restore.text).toBe(text)
  }
  await s.lineUp('Look')
  await s.press({ type: 'retext', id: s.last().line.steps[0].id, text, draft: 'text-x' })
  expect(s.last().notice.text).toContain('4,000 characters')
  expect(s.last().line.steps.map(x => x.text)).toEqual(['Look'])
  expect(s.last().line.pieces).toEqual([])
})

test('Work sent from the Work box hears what is lined up after it, as typed work does', ON, async ($, on) => {
  const s = await opened($, on)
  await s.lineUp('Look')
  await s.press({ type: 'work', how: 'start', text: 'Fix the total' })
  expect(s.sent).toEqual(['Fix the total'])
  expect(s.prompts[0].text).toContain('call mcp__trellis__done')
  expect(s.last().line.work.label).toBe('Fix the total')
  await s.claudeDone()
  // Nothing goes on Claude's word alone
  expect(s.sent).toEqual(['Fix the total'])
  await s.press({ type: 'act', action: 'these' })
  expect(s.sent).toEqual(['Fix the total', 'Look'])
})

test('Work with nothing lined up after it goes out as it was typed', ON, async ($, on) => {
  const s = await opened($, on)
  await s.press({ type: 'work', how: 'start', text: 'Fix the total' })
  expect(s.prompts[0].text).toBe('Fix the total')
})

test('A move before the work is told what the work is', ON, async ($, on) => {
  const s = await opened($, on)
  await s.press({ type: 'add', text: 'Look' })
  await s.press({ type: 'insert', text: 'Make a branch', ahead: true })
  await s.press({ type: 'work', how: 'start', text: 'Fix the total' })
  expect(s.sent).toEqual(['Make a branch'])
  expect(s.prompts[0].text).toContain('"Fix the total"')
  await s.claudeDone()
  expect(s.sent[1]).toBe('Fix the total')
})

test('What is added says whether it is a check or a move', ON, async ($, on) => {
  const s = await opened($, on)
  await s.press({ type: 'add', text: '/trellis:commit' })
  expect(s.last().notice.text).toBe('/trellis:commit added as a move')
  expect(s.last().notice.tone).toBe('success')
})
