import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Reading, Row, Snapshot, StepCost, TrellisLine, UsageCache } from '../types'
import {
  EMPTY_LEDGER,
  appendStepCosts,
  buildBudget,
  buildOutlook,
  buildOutlookNote,
  followLedger,
  formatCost,
  listLineCosts,
  parseStepCosts,
  parseTrellisLine,
  toReading,
} from './line-cost'
import type { OutlookNote } from './line-cost'
import {
  BAR_CELLS,
  CACHE_MAX_AGE_MS,
  PLAN_LIMIT_COUNT,
  SESSION_NAME,
  THEME,
  appendSample,
  buildAlerts,
  buildBar,
  buildResetNotice,
  buildRowText,
  buildRows,
  buildScopedRows,
  describeLimit,
  describeRunOutInWords,
  formatClock,
  formatDurationInWords,
  formatPercent,
  findElapsedFraction,
  formatTokens,
  isCacheFresh,
  parseAlerted,
  parseUsageCache,
  toSnapshot,
  updateBaselines,
} from './usage'
import type { UsageFigures } from './usage'
import { loadFonts } from './brand'
import { COMPACT_CARD, FULL_CARD, buildRunwayAlt, buildRunwaySvg, canDrawRunway, drawRunwayCard, findCardEmphasis } from './runway'
import { buildResetCardAlt, drawResetCard } from './reset-card'
import { buildBandStrip } from './band-strip'
import { buildTopBarAlt } from './topbar'
import { LOADING_ALT, buildLoadingStrip } from './loading-strip'

const PANE = 'quota-detail'
const PANE_TITLE = 'Claude usage'
const TICK_MS = 30_000
const CACHE_REFETCH_MS = 4 * 60_000
const FETCH_TIMEOUT_MS = 15_000
const BAND_BAR_CELLS = 10
const COST_COLUMNS = 9
const ALERT_TOAST_MS = 10_000
const LOCAL_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone
const USAGE_SETTINGS_URL = 'https://claude.ai/settings/usage'
const DESKTOP_CELL_PX = 8.4

const snapshot = atom({ plugin: 'quota', key: 'snapshot' } as const, null)
const samples = atom({ plugin: 'quota', key: 'samples' } as const, [])
const baselines = atom({ plugin: 'quota', key: 'baselines' } as const, [])
const usageCache = atom({ plugin: 'quota', key: 'usageCache' } as const, null)
const place = atom({ plugin: 'quota', key: 'place' } as const, null)
const tick = atom({ plugin: 'quota', key: 'tick' } as const, 0)
const hasReplied = atom({ plugin: 'quota', key: 'hasReplied' } as const, false)
const ledger = atom({ plugin: 'quota', key: 'ledger' } as const, EMPTY_LEDGER)
const stepCosts = atom({ plugin: 'quota', key: 'stepCosts' } as const, [])
const budget = atom({ plugin: 'quota', key: 'budget' } as const, null)
const trellisLine = { plugin: 'trellis', key: 'line' } as const

const loadRows = async ($: EngineInterface, current: Snapshot): Promise<Row[]> =>
  buildRows({
    snapshot: current,
    samples: await read($, samples),
    baselines: await read($, baselines),
    usageCache: await read($, usageCache),
    now: await $.clock.now(),
  })

const raiseAlerts = async ($: EngineInterface, current: Snapshot) => {
  const now = await $.clock.now()
  const alerted = parseAlerted(await $.store.get('alerted'), now)
  const alerts = buildAlerts({ rows: await loadRows($, current), alerted, now })
  if (alerts.length === 0) {
    return
  }
  alerts.flatMap(alert => (alert.text === null ? [] : [alert.text])).forEach(text => $.ui.toast(text, { timeoutMs: ALERT_TOAST_MS }))
  await $.store.set('alerted', [...alerted, ...alerts.map(({ key, expiresAt }) => ({ key, expiresAt }))])
}

const readTrellisLine = async ($: EngineInterface): Promise<TrellisLine | null> =>
  parseTrellisLine((await $.state.get(trellisLine)).value)

const publishBudget = async ($: EngineInterface) => {
  const current = await read($, snapshot)
  if (current === null) {
    return
  }
  const next = buildBudget({ snapshot: current, usageCache: await read($, usageCache), history: await read($, stepCosts), now: await $.clock.now() })
  await update($, budget, () => next)
}

const loadStepCosts = async ($: EngineInterface) => {
  const saved = parseStepCosts(await $.store.get('stepCosts'))
  await update($, stepCosts, () => saved)
}

const saveStepCosts = async ($: EngineInterface, costs: readonly StepCost[]) => {
  const saved = appendStepCosts(parseStepCosts(await $.store.get('stepCosts')), costs)
  await $.store.set('stepCosts', saved)
  await update($, stepCosts, () => saved)
}

const followLine = async ($: EngineInterface, reading: Reading | null) => {
  const line = await readTrellisLine($)
  let finished: StepCost[] = []
  await update($, ledger, held => {
    const followed = followLedger({ ledger: held, reading, line })
    finished = followed.finished
    return followed.ledger
  })
  if (finished.length > 0) {
    await saveStepCosts($, finished)
  }
  await publishBudget($)
}

const loadOutlookNote = async ($: EngineInterface, now: number): Promise<OutlookNote | null> => {
  const line = await readTrellisLine($)
  const current = await read($, budget)
  if (line === null || current === null) {
    return null
  }
  const outlook = buildOutlook(line, current.prices)
  return outlook === null ? null : buildOutlookNote({ outlook, budget: current, now, timeZone: LOCAL_TIME_ZONE })
}

const loadLineCosts = async ($: EngineInterface): Promise<StepCost[]> => {
  const line = await readTrellisLine($)
  return line === null ? [] : listLineCosts(await read($, ledger), line)
}

const record = async ($: EngineInterface, usage: UsageFigures) => {
  const now = await $.clock.now()
  const current = toSnapshot(usage)
  await update($, snapshot, () => current)
  await update($, samples, list => appendSample({ samples: list, snapshot: current, now }))
  await update($, baselines, list => updateBaselines(list, current.limits))
  await followLine($, toReading(current))
  await raiseAlerts($, current)
}

const readUsageCache = async ($: EngineInterface, home: string) => {
  const text = await $.fs.read(`${home}/.claude/quota-cache.json`).catch(() => null)
  return text === null ? null : parseUsageCache(text)
}

const refreshUsageCache = async ($: EngineInterface) => {
  const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
  if (home === undefined) {
    return
  }
  const cached = await readUsageCache($, home)
  const now = await $.clock.now()
  if (cached === null || now - cached.fetchedAt > CACHE_REFETCH_MS) {
    await $.process.run(['node', `${$.plugin.root}/scripts/fetch-quota.js`], { timeoutMs: FETCH_TIMEOUT_MS }).catch(() => null)
  }
  const latest = await readUsageCache($, home)
  await update($, usageCache, () => latest)
}

const readBranch = async ($: EngineInterface): Promise<string | null> => {
  const result = await $.process
    .run(['git', 'rev-parse', '--abbrev-ref', 'HEAD'], { timeoutMs: 5000 })
    .catch(() => null)
  if (result === null || result.exitCode !== 0) {
    return null
  }
  return result.stdout.trim()
}

const refreshPlace = async ($: EngineInterface) => {
  const cwd = await $.session.cwd()
  const dir = cwd.split(/[\\/]/).filter(Boolean).at(-1) ?? cwd
  const branch = await readBranch($)
  await update($, place, () => ({ dir, branch }))
}

const openPane = ($: EngineInterface) => $.ui.open({ id: PANE, title: PANE_TITLE })

const findNoteColor = (note: OutlookNote): 'warning' | 'text' => (note.isTight ? 'warning' : 'text')

const describeUsageCache = (cache: UsageCache | null, now: number): string =>
  isCacheFresh(cache, now)
    ? `Per-model limits updated ${formatDurationInWords(now - cache.fetchedAt)} ago`
    : `Per-model limits hidden: no update in ${formatDurationInWords(CACHE_MAX_AGE_MS)}`

const buildRowBar = (row: Row, now: number, cells: number) =>
  buildBar({ percent: row.percent, elapsed: findElapsedFraction(row, now), cells })

const describePlace = async ($: EngineInterface, model: string) => {
  const where = await read($, place)
  const branch = where?.branch ? ` (${where.branch})` : ''
  return { model: `[${model}]`, folder: where ? `📁 ${where.dir}${branch}` : null }
}

export const register: Register = (on, options) => {
  const hasPerModelLimits = options['perModelLimits'] === true
  const fullResetText = typeof options['fullResetExpires'] === 'string' ? options['fullResetExpires'] : ''

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'quota', description: 'Show plan usage, forecasts and context in a pane' })
    await loadFonts($).catch(() => $.ui.log('Figtree did not load, so the system font stands in'))
    await loadStepCosts($)
    if (hasPerModelLimits) {
      await refreshUsageCache($)
    }
    await record($, await $.session.usage())
    await refreshPlace($)
    $.clock.every(TICK_MS, async () => {
      if (hasPerModelLimits) {
        await refreshUsageCache($)
      }
      await followLine($, null)
      await update($, tick, count => count + 1)
    })

    return started
  })

  on('session.measure', async ($, e, next) => {
    await record($, e)

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    await followLine($, null)

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    await refreshPlace($)
    await update($, hasReplied, () => true)

    return next(e)
  })

  on('command.run', { command: 'quota' }, async $ => {
    await openPane($)

    return { text: 'Usage pane opened.' }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }
    const current = await read($, snapshot)
    const now = await $.clock.now()
    const notice = buildResetNotice({ text: fullResetText, now, timeZone: LOCAL_TIME_ZONE })
    const stripWidth = e.props.bodyColumns * DESKTOP_CELL_PX
    const isWaiting = (current === null || current.limits.length === 0) && !(await read($, hasReplied))
    if (e.surface !== 'terminal' && isWaiting) {
      const { Svg } = $.ui.resolve(e)
      const scopedRows = buildScopedRows(await read($, usageCache), now)
      const cardCount = PLAN_LIMIT_COUNT + scopedRows.length + (notice.kind === 'active' ? 1 : 0)
      return <Svg source={buildLoadingStrip({ width: stripWidth, cardCount })} alt={LOADING_ALT} />
    }
    if (current === null) {
      return next(e)
    }
    await read($, tick)
    const { Box, Button, Text } = $.ui.resolve(e)
    const rows = await loadRows($, current)
    const outlookNote = await loadOutlookNote($, now)
    const model = await $.session.model()
    const identity = await describePlace($, model)
    const context = current.contextPercent === null ? 'ctx not measured' : `${formatPercent(current.contextPercent)} ctx`
    const topBar = { model, place: await read($, place), contextPercent: current.contextPercent }
    const toCard = (row: Row) => ({ row, now, timeZone: LOCAL_TIME_ZONE, layout: COMPACT_CARD, emphasis: findCardEmphasis(row, model) })
    const Svg = e.surface === 'terminal' ? null : $.ui.resolve(e).Svg
    if (Svg !== null) {
      const { Link } = $.ui.resolve(e)
      const limitCards = rows.filter(canDrawRunway).map(row => {
        const card = toCard(row)
        return {
          alt: buildRunwayAlt(card),
          draw: (width: number) => drawRunwayCard({ ...card, layout: { ...COMPACT_CARD, width } }),
        }
      })
      const textRows = rows.filter(row => !canDrawRunway(row))
      const resetCards = notice.kind === 'active'
        ? [{ alt: buildResetCardAlt(notice), draw: (width: number) => drawResetCard({ ...notice, now, timeZone: LOCAL_TIME_ZONE, width }) }]
        : []
      const strip = buildBandStrip({
        topBar,
        cards: [...limitCards, ...resetCards],
        width: stripWidth,
      })

      return (
        <Box flexDirection="column" rowGap="xs">
          <Svg source={strip.svg} alt={strip.alt} />
          {notice.kind === 'active' && (
            <Box flexDirection="row" justifyContent="flex-end">
              <Link href={USAGE_SETTINGS_URL} label="Open usage settings" />
            </Box>
          )}
          {textRows.map(row => (
            <Text key={row.key} color={THEME[row.color]}>{buildRunwayAlt(toCard(row))}</Text>
          ))}
          {outlookNote !== null && <Text color={findNoteColor(outlookNote)}>{outlookNote.text}</Text>}
          {notice.kind === 'unreadable' && (
            <Text color="warning">Full reset date "{notice.text}" isn't a date. Use the form 2026-10-22.</Text>
          )}
        </Box>
      )
    }

    const detailsButton = <Button key="details" plain label="usage details" onPress={() => void openPane($)} />
    if ((await $.session.info()).isScreenReader) {
      return (
        <Box flexDirection="column">
          <Text>{buildTopBarAlt(topBar)}</Text>
          {rows.map(row => <Text key={row.key}>{buildRunwayAlt(toCard(row))}</Text>)}
          {outlookNote !== null && <Text>{outlookNote.text}</Text>}
          {detailsButton}
        </Box>
      )
    }

    return (
      <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
        <Text dimColor>{identity.model}</Text>
        {identity.folder && <Text dimColor>{identity.folder}</Text>}
        <Text dimColor>|</Text>
        <Text>{context}</Text>
        {rows.map(row => (
          <Box key={row.key} flexDirection="row" columnGap={1}>
            <Text dimColor>|</Text>
            <Text>
              {buildRowBar(row, now, BAND_BAR_CELLS).map(segment => (
                <Text key={String(segment.isFilled)} color={segment.isFilled ? THEME[row.color] : undefined} dimColor={!segment.isFilled}>
                  {segment.text}
                </Text>
              ))}
            </Text>
            <Text color={THEME[row.color]}>{buildRowText(row, now)}</Text>
          </Box>
        ))}
        {outlookNote !== null && (
          <Box flexDirection="row" columnGap={1}>
            <Text dimColor>|</Text>
            <Text color={findNoteColor(outlookNote)}>{outlookNote.text}</Text>
          </Box>
        )}
        {detailsButton}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const Svg = e.surface === 'terminal' ? null : $.ui.resolve(e).Svg
    const current = await read($, snapshot)
    await read($, tick)
    if (current === null) {
      return <Text dimColor>No usage reading yet. It shows up after the first reply.</Text>
    }
    const now = await $.clock.now()
    const rows = await loadRows($, current)
    const model = await $.session.model()
    const identity = await describePlace($, model)
    const lineCosts = await loadLineCosts($)
    const hasTextBars = Svg === null && !(await $.session.info()).isScreenReader
    const cached = await read($, usageCache)
    const cacheNote = hasPerModelLimits ? describeUsageCache(cached, now) : 'Per-model limits are off. Turn them on in the plugin settings.'

    return (
      <Box flexDirection="column" rowGap={1}>
        {rows.length === 0 && <Text dimColor>No plan limits reported. Usage limits only show on a subscription.</Text>}
        {rows.map(row => {
          const burn = row.burn === null ? '' : `, +${formatPercent(row.burn)} this session`
          const card = { row, now, timeZone: LOCAL_TIME_ZONE, layout: FULL_CARD, emphasis: findCardEmphasis(row, model) }
          const runway = buildRunwaySvg(card)
          if (Svg !== null && runway !== null) {
            return <Svg key={row.key} source={runway} alt={buildRunwayAlt(card)} />
          }

          return (
            <Box key={row.key} flexDirection="column">
              <Box flexDirection="row" justifyContent="space-between">
                <Text>{describeLimit(row)}</Text>
                <Text bold color={THEME[row.color]}>{formatPercent(row.percent)}</Text>
              </Box>
              {hasTextBars && (
                <Text>
                  {buildRowBar(row, now, BAR_CELLS).map(segment => (
                    <Text key={String(segment.isFilled)} color={segment.isFilled ? THEME[row.color] : undefined} dimColor={!segment.isFilled}>
                      {segment.text}
                    </Text>
                  ))}
                </Text>
              )}
              <Box flexDirection="row" justifyContent="space-between">
                <Text dimColor>
                  {row.resetsAt === null ? '' : `resets ${formatClock({ at: row.resetsAt, now, timeZone: LOCAL_TIME_ZONE })}`}
                  {burn}
                </Text>
                {row.runOutAt !== null && (
                  <Text color={THEME[row.color]}>{describeRunOutInWords(row.runOutAt, now)}</Text>
                )}
              </Box>
            </Box>
          )
        })}
        {lineCosts.length > 0 && (
          <Box flexDirection="column">
            <Text>Trellis steps, share of your {SESSION_NAME} limit</Text>
            {lineCosts.map(cost => (
              <Box key={cost.id} flexDirection="row" justifyContent="space-between">
                <Text dimColor>{cost.label}</Text>
                <Box width={COST_COLUMNS} flexShrink={0}>
                  <Text tabular>{formatCost(cost.percent)}</Text>
                </Box>
              </Box>
            ))}
          </Box>
        )}
        <Box flexDirection="column">
          <Text>
            Context{' '}
            {current.contextTokens === null
              ? 'not measured yet'
              : `${formatTokens(current.contextTokens)} of ${formatTokens(current.contextWindow)} (${formatPercent(current.contextPercent ?? 0)})`}
          </Text>
          <Text dimColor>
            {identity.model}
            {identity.folder === null ? '' : ` ${identity.folder}`}
          </Text>
          <Text dimColor>{cacheNote}</Text>
        </Box>
      </Box>
    )
  })
}
