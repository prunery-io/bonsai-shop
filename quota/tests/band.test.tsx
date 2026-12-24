import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

const NOW = Date.parse('2026-10-16T12:00:00Z')
const HOUR_MS = 3_600_000

const BAND = {
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const PANE = {
  component: 'Pane',
  requestId: 'quota-detail',
  props: {
    title: 'Claude usage',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const MEASURE = {
  context: { tokens: 240_000, window: 1_000_000, percent: 24 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 24, resetsAt: new Date(NOW + 2.85 * HOUR_MS).toISOString() },
    { kind: 'seven_day', percentUsed: 83, resetsAt: new Date(NOW + 29.2 * HOUR_MS).toISOString() },
  ],
  cost: { usd: 3.41 },
  changed: ['context', 'rateLimits', 'cost'],
} as const

test('the band shows a line on the terminal and compact cards on desktop', async ($, on) => {
  mock.clock(on, { now: NOW })
  mock.store(on)
  const toasts: string[] = []
  on('ui.toast', ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('session.info', () => ({ value: { transcriptPath: '', isScreenReader: false } }))
  on('session.model', () => ({ value: 'Opus 5.5' }))
  on('session.measure', ($, e) => ({ changed: e.changed }))

  await $.session.measure({ ...MEASURE, rateLimits: [...MEASURE.rateLimits], changed: [...MEASURE.changed] })

  const terminal = await $.ui.mount({ plugin: 'quota', surface: 'terminal', ...BAND })
  expect(await terminal.find({ type: 'Text', text: '5hr 24% (2h 51m)' })).toBeDefined()
  expect(await terminal.find({ type: 'Text', text: '7d 83% (1d 5h) out in 1d 4h' })).toBeDefined()
  expect(await terminal.find({ type: 'Text', text: '[Opus 5.5]' })).toBeDefined()
  expect(await terminal.find({ type: 'Text', text: '24% ctx' })).toBeDefined()
  await terminal.unmount()

  const desktop = await $.ui.mount({ plugin: 'quota', surface: 'desktop', ...BAND })
  const strips = await desktop.findAll({ type: 'Svg' })
  expect(strips).toHaveLength(1)
  expect(strips[0]?.props['alt']).toEqual(expect.stringMatching(/^Opus 5\.5, context 24%\. 5-hour limit at 24%, resets .+, on pace for 56% by reset\. Weekly limit at 83%, resets .+, runs out in 1 day 4 hours$/))
  expect(strips[0]?.props['source']).toContain('viewBox="0 0 1008 134"')
  await desktop.unmount()
  expect(toasts).toEqual(['Weekly limit passed 75%, runs out in 1 day 4 hours'])
})

test('the desktop band shows a typed full reset date with a link to usage settings', { options: { fullResetExpires: '2026-10-22' } }, async ($, on) => {
  mock.clock(on, { now: NOW })
  mock.store(on)
  on('ui.toast', () => ({ value: undefined }))
  on('session.model', () => ({ value: 'Opus 5.5' }))
  on('session.measure', ($, e) => ({ changed: e.changed }))

  await $.session.measure({ ...MEASURE, rateLimits: [...MEASURE.rateLimits], changed: [...MEASURE.changed] })

  const desktop = await $.ui.mount({ plugin: 'quota', surface: 'desktop', ...BAND })
  expect((await desktop.find({ type: 'Svg' }))?.props['alt']).toContain('Full reset expires Thu Oct 22, 6 days left')
  expect((await desktop.find({ type: 'Link' }))?.props['href']).toBe('https://claude.ai/settings/usage')
  await desktop.unmount()
})

test('the desktop band leaves the full reset out when no date is set', async ($, on) => {
  mock.clock(on, { now: NOW })
  mock.store(on)
  on('ui.toast', () => ({ value: undefined }))
  on('session.model', () => ({ value: 'Opus 5.5' }))
  on('session.measure', ($, e) => ({ changed: e.changed }))

  await $.session.measure({ ...MEASURE, rateLimits: [...MEASURE.rateLimits], changed: [...MEASURE.changed] })

  const desktop = await $.ui.mount({ plugin: 'quota', surface: 'desktop', ...BAND })
  expect(await desktop.find({ type: 'Link' })).toBeUndefined()
  await desktop.unmount()
})

test('the desktop band shows the loading strip until limits arrive', async ($, on) => {
  mock.clock(on, { now: NOW })
  mock.store(on)
  on('session.model', () => ({ value: 'Opus 5.5' }))

  const desktop = await $.ui.mount({ plugin: 'quota', surface: 'desktop', ...BAND })
  const strips = await desktop.findAll({ type: 'Svg' })
  expect(strips).toHaveLength(1)
  expect(strips[0]?.props['source']).toContain('viewBox="0 0 1008 134"')
  expect(String(strips[0]?.props['source']).match(/class="card"/g)).toHaveLength(2)
  expect(strips[0]?.props['alt']).toBe('Waiting for your first reply. Claude Code sends your limits with it.')
  await desktop.unmount()
})

test('the pane draws a runway chart on desktop and a pace bar on the terminal', async ($, on) => {
  mock.clock(on, { now: NOW })
  mock.store(on)
  on('ui.toast', () => ({ value: undefined }))
  on('session.info', () => ({ value: { transcriptPath: '', isScreenReader: false } }))
  on('session.model', () => ({ value: 'Opus 5.5' }))
  on('session.measure', ($, e) => ({ changed: e.changed }))

  await $.session.measure({ ...MEASURE, rateLimits: [...MEASURE.rateLimits], changed: [...MEASURE.changed] })

  const desktop = await $.ui.mount({ plugin: 'quota', surface: 'desktop', ...PANE })
  expect((await desktop.find({ type: 'Svg' }))?.props['alt']).toMatch(/^5-hour limit at 24%, resets .+, \+0% this session, on pace for 56% by reset$/)
  expect((await desktop.findAll({ type: 'Svg' })).map(card => card.props['width'])).toEqual([360, 360])
  await desktop.unmount()

  const terminal = await $.ui.mount({ plugin: 'quota', surface: 'terminal', ...PANE })
  expect(await terminal.find({ type: 'Text', text: '────┃──────────' })).toBeDefined()
  expect(await terminal.find({ type: 'Svg' })).toBeUndefined()
  await terminal.unmount()
})

test('the terminal speaks in sentences to a screen reader', async ($, on) => {
  mock.clock(on, { now: NOW })
  mock.store(on)
  on('ui.toast', () => ({ value: undefined }))
  on('session.model', () => ({ value: 'Opus 5.5' }))
  on('session.info', () => ({ value: { transcriptPath: '', isScreenReader: true } }))
  on('session.measure', ($, e) => ({ changed: e.changed }))

  await $.session.measure({ ...MEASURE, rateLimits: [...MEASURE.rateLimits], changed: [...MEASURE.changed] })

  for (const site of [BAND, PANE]) {
    const view = await $.ui.mount({ plugin: 'quota', surface: 'terminal', ...site })
    expect(await view.find({ type: 'Text', text: /5-hour/ })).toBeDefined()
    expect(await view.find({ type: 'Text', text: /[━─┃|]/ })).toBeUndefined()
    await view.unmount()
  }
  const band = await $.ui.mount({ plugin: 'quota', surface: 'terminal', ...BAND })
  expect(await band.find({ type: 'Text', text: 'Opus 5.5, context 24%' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /^Weekly limit at 83%, resets .+, runs out in 1 day 4 hours$/ })).toBeDefined()
  expect(await band.find({ type: 'Button', text: 'usage details' })).toBeDefined()
  await band.unmount()
})

const startSession = async (...[$, on]: Parameters<TestBody>): Promise<string[]> => {
  const commands: string[] = []
  mock.clock(on, { now: NOW })
  mock.store(on)
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.model', () => ({ value: 'Opus 5.5' }))
  on('session.cwd', () => ({ value: '/code/shop' }))
  on('session.usage', () => ({ value: { startedAt: NOW, context: MEASURE.context, rateLimits: [...MEASURE.rateLimits], cost: MEASURE.cost } }))
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('fs.read', () => ({ value: '' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('ui.toast', () => ({ value: undefined }))
  on('process.run', ($, e) => {
    commands.push(e.argv.join(' '))
    return { value: { stdout: 'main', stderr: '', exitCode: 0, isStdoutTruncated: false, isStderrTruncated: false } }
  })
  await $.session.start({ cwd: '/code/shop', surface: 'desktop', isInteractive: true })
  return commands
}

// Claude Desktop shows the alt text in place of a drawing that breaks one of these
test('every drawing keeps to what Claude Desktop will draw', { options: { fullResetExpires: '2026-10-22' } }, async ($, on) => {
  await startSession($, on)

  for (const site of [BAND, PANE]) {
    const desktop = await $.ui.mount({ plugin: 'quota', surface: 'desktop', ...site })
    const drawings = await desktop.findAll({ type: 'Svg' })
    expect(drawings.length).toBeGreaterThan(0)
    for (const drawing of drawings) {
      const source = String(drawing.props['source'])
      expect(source).not.toMatch(/@font-face|@import|data:/)
      expect(source.length).toBeLessThan(131_072)
    }
    await desktop.unmount()
  }
})

test('the saved login is left alone until per-model limits are on', async ($, on) => {
  const commands = await startSession($, on)

  expect(commands.filter(command => command.includes('fetch-quota.js'))).toEqual([])
})

test('per-model limits come from the script the plugin ships', { options: { perModelLimits: true } }, async ($, on) => {
  const commands = await startSession($, on)

  expect(commands.filter(command => command.endsWith('/scripts/fetch-quota.js'))).toHaveLength(1)
})
