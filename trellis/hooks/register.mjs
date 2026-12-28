// Trellis: the work, then checks that run one at a time in the same session.
//
// This file wires the engine's events to the features: checks.mjs runs the line, toolkits.mjs and
// montage.mjs own their pages, app.mjs turns Trellis on and routes the app's presses, questions
// and jobs, and bridge.mjs carries them to the pages in ui/.

import { STARTS_JOBS, hasJobSince, jobStopped, jobsBack, noteJob } from './background.mjs'
import { PIPELINE, SUGGESTED, current, pieceOfAgent, goalFile, goalIn, reopened, reset, withGoal, turnStarted, typedByPerson } from './line.mjs'
import { ACTION_LABEL, act, addStep, advance, aheadHint, done, dropPlaceAsk, kick, lineKey, noteBase, resumeStep, run, runMove, workHint } from './checks.mjs'
import { ROUTES, activate, open, publish } from './app.mjs'
import { MONTAGE_TOOL, attachCurrent, buildMontage, montageTool, refreshMontages } from './montage.mjs'
import { HANDOFF_TOOL, handoffTool } from './handoff.mjs'
import { askForLane, dropPergola, forgetTold, handLeft, leavePergola, nameByWork, noteHeard, noteState, noteStep, noteTurn, noteTurnStart, noteTurnStopped, pergolaPress, raisePergola, restoreWork, role, setFollowing, tellShipped, tellTool, tendTool, watchPergola, withWords, wordsBeside } from './pergola.mjs'
import { SPLIT_TOOL, orphanedPieces, pieceDone, pieceEnded, pieceFor, splitTool } from './pieces.mjs'
import { EDITS, SHELLS, lookNow, placeWords, refusal, watchPlace } from './place.mjs'
import { orphanedJobs } from './jobs.mjs'
import { bringBack, dropOldLines, keepNow } from './keep.mjs'
import { barPress } from './pergola-bar.mjs'
import { latestOf } from './doing.mjs'
import { clickable, isActive, isAtWork, readDoing, readLanes, readLine, readView, saveLanes, updateLine, updateView } from './state.mjs'
import { passesAsk, refreshSteps } from './steps.mjs'
import { resumePipeline } from './pipeline.mjs'
import { summary } from './summary.mjs'
import { openOutside } from './system.mjs'
import { refreshTones } from './tones.mjs'
import { SKILL_ASK, bootstrapSkill, refreshKits, skillAsk, tagSkill } from './toolkits.mjs'
import { barIcon, helpIcon, pergolaIcon, refreshTouched, refreshWork } from './work.mjs'
import { forThis, forgetStatus, hasPerson, moveOf, noteAsk, noteFile, passesEnded, passesNow, startLibrary, statusFor, suggestCommand, suggestion, takePasses } from './library.mjs'
import { shippedBy } from './shipped.mjs'
import { shortName } from './library-match.mjs'
import { docsFor } from '../ui/assets/docs-link.js'

// The main conversation's turn under way
let turnNow = null

// What Claude was last told is lined up. It's told again when that changes, and not with every message, where the
// same words would pile up in the conversation. One that forgets is asked once, when the work is over
let hinted = ''
function newHint(hint) {
  if (!hint || hint === hinted) return ''
  return (hinted = hint)
}

// An edit or a command, noted against the checkout it's in. While a check runs, one that belongs to some other
// checkout is refused. What a command pushed goes up to the pergola
// Work picked up from a handoff or a plan is judged against it, whether or not the person named the file
async function readGoal($, e, goal) {
  if (goal && e.agentId === undefined) await updateLine($, l => withGoal(l, goal, false))
}

async function placed($, e, next) {
  const why = await refusal($, e, turnNow)
  if (why) return { deny: why }
  const out = await watchPlace($, e, next)
  await noteJob($, e, out, Date.now())
  if ((await readLine($)).fixingAt) void publish($)
  if (SHELLS.includes(e.tool)) await readGoal($, e, goalFile(e.command))
  if (SHELLS.includes(e.tool)) $.clock.after(0, () => void shippedBy($, e, out).then(news => news && tellShipped($, news)).catch(() => undefined))
  return withWords($, e, out)
}

// With a person at the session, the file an edit touched can bubble a tool up in Trellis's UI, after
// the edit is done; the edit and Claude's read of it are unchanged
async function editAndNote($, e, next) {
  const out = await placed($, e, next)
  if (hasPerson() && out && out.deny === undefined) {
    const file = e.file_path ?? e.notebook_path
    $.clock.after(0, () => void bubble($, () => noteFile($, file)))
  }
  return out
}

// The library's picks for the work, shown again when something changed them
async function bubble($, note = async () => true) {
  try {
    if (!(await note())) return
    await refreshKits($)
    void publish($)
    if (current(await readLine($))) return forgetStatus()
    const next = await statusFor($)
    if (next) $.ui.status(next.line)
  } catch (err) {
    $.ui.log(`Trellis: library: ${err.message}`, { to: 'debug' })
  }
}

// Every pass due, from one press on the bar
async function runPasses($, due) {
  const ask = await passesAsk($, due)
  await runMove($, { text: `${ask[0].toUpperCase()}${ask.slice(1)}` })
  // They're off the list now, so the status line follows
  await bubble($)
}

// Where the person's own prompts and commands come from
const PERSON = new Set(['composer', 'sdk', 'bridge'])

const TAG_TOOL = {
  name: 'tag',
  description: 'Tags a skill or slash command into a trellis toolkit as a move, so it can run as work or be lined up as a check. Makes the toolkit (in ~/.claude/trellis/toolkits) when none has that name.',
  inputSchema: {
    type: 'object',
    properties: {
      skill: { type: 'string', description: 'The command name, with or without its slash' },
      toolkit: { type: 'string', description: 'Toolkit ID or label' },
      label: { type: 'string' },
    },
    required: ['skill', 'toolkit'],
  },
}

// The bar's mark, in pixels
const MARK_PX = 16

// Theme keys, so the bar follows the person's light or dark theme
const TONE = { neutral: 'subtle', info: 'suggestion', success: 'success', warning: 'warning', critical: 'error' }
const DOT = {
  next: { glyph: '○', color: 'inactive' },
  run: { glyph: '●', color: 'suggestion' },
  done: { glyph: '✓', color: 'success' },
  failed: { glyph: '✕', color: 'error' },
  skipped: { glyph: '−', color: 'inactive' },
  held: { glyph: '‖', color: 'warning' },
}

// The way to the docs, at the top right of either bar. An icon alone, or a plain ? where no icon can draw
function helpButton($, e, route, icon) {
  const { Button, Svg } = $.ui.resolve(e)
  const { label, url } = docsFor(route)
  const onPress = () => void openOutside($, url).catch(err => $.ui.toast(`The docs didn't open: ${err.message}`))
  const mark = icon && Svg ? h(Svg, { source: icon, width: MARK_PX, height: MARK_PX, alt: label }) : '?'
  return h(Button, { key: 'bar-help', plain: true, label, onPress }, mark)
}

// The pergola's bar. Every column but the last has a set width, so the names line up, and a word that
// doesn't fit is cut instead of pushing the rest
function pergolaBar($, e, lanes, icon, help) {
  const { Box, Text, Button, Svg } = $.ui.resolve(e)
  const page = (lane = null) => open($, 'pergola', lane)
  const press = barPress(lanes)
  const go = work => () => void work().catch(err => $.ui.toast(`Trellis: ${err.message}`))
  const row = l => h(Box, { key: `lane-${l.id}`, flexDirection: 'row', alignItems: 'center', gap: 1, flexShrink: 0, overflow: 'hidden' },
    h(Text, { color: TONE[l.tone] }, '●'),
    h(Box, { width: '34%', flexShrink: 0, overflow: 'hidden' }, h(Text, { color: 'text', weight: 'semibold', wrap: 'truncate-end' }, l.title)),
    h(Box, { flexGrow: 1, flexShrink: 1, minWidth: 0, overflow: 'hidden' }, h(Text, { color: TONE[l.tone], wrap: 'truncate-end' }, !l.note ? l.status : l.tone === 'info' ? l.note : `${l.status}: ${l.note}`)),
  )
  return h(Box, { flexDirection: 'column', gap: 1 },
    h(Box, { flexDirection: 'row', alignItems: 'flex-start', gap: 1, flexShrink: 0 },
      icon && Svg ? h(Svg, { source: icon, width: MARK_PX, height: MARK_PX, alt: 'Pergola' }) : null,
      h(Box, { flexDirection: 'column', flexGrow: 1, flexShrink: 1, minWidth: 0 }, ...(lanes.length ? lanes.map(row) : [h(Text, { color: 'subtle' }, 'No lanes yet. Open the pergola to add one')])),
      helpButton($, e, 'pergola', help),
    ),
    h(Box, { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 1, flexShrink: 0 },
      press ? h(Button, { key: 'bar-lane', variant: 'primary', onPress: go(() => (press.kind === 'answer' ? page(press.lane) : pergolaPress($, { type: 'laneOpen', lane: press.lane }))) }, press.label) : null,
      h(Button, { key: 'bar-pergola', variant: press ? 'secondary' : 'primary', onPress: go(() => page()) }, 'Open'),
    ),
  )
}

// The command that does what the bar's button would, for the presses a stopped line waits on
const TYPED = { these: '/trellis run, or say what is left', fix: '/trellis fix, or /trellis anyway to move on', next: '/trellis done', continue: '/trellis run', retry: '/trellis run' }

// A terminal can't press anything, so when the line waits on the person it gets one row that says what for, and
// what to type
async function terminalRow($, e, next) {
  const line = await readLine($)
  if (!line.steps.length && !line.pieces.length) return next(e)
  const { Box, Text } = $.ui.resolve(e)
  const s = summary(line, await isAtWork($))
  // Anything else is Claude at work, which the terminal already shows
  if (s.tone !== 'warning' && s.tone !== 'critical') return next(e)
  const how = TYPED[s.action] ?? 'Tell Claude what to do, or choose on the pergola'
  return h(Box, { flexDirection: 'row', gap: 1 },
    h(Text, { color: TONE[s.tone] }, '●'),
    h(Text, { color: 'text', weight: 'semibold' }, s.stage),
    h(Text, { color: TONE[s.tone], wrap: 'truncate-end' }, [s.note, how].filter(Boolean).join(' · ')),
  )
}

export const register = (on, options = {}) => {
  on('session.start', async ($, e, next) => {
    startLibrary(e)
    await $.command.register({
      name: 'trellis',
      description: 'Turn Trellis on and open it (checks, montage, toolkits, steps, tones), or: on, done, run, fix, anyway, attach, add <check>, suggested, pipeline, skill <name: purpose>, tag <skill> <toolkit>',
      argumentHint: '[on | checks | montage | toolkits | steps | tones | done | run | fix | anyway | attach | add <check> | suggested | pipeline | skill <name: purpose> | tag <skill> <toolkit>]',
    })
    await $.command.register({
      name: 'pergola',
      description: 'Make this session the pergola: up to four other sessions under it, with their Trellis lines and buttons on one page',
      argumentHint: '[off]',
    })
    await $.tool.register(MONTAGE_TOOL)
    await $.tool.register(TAG_TOOL)
    await $.tool.register(HANDOFF_TOOL)
    const started = await next(e)
    // Whoever was the pergola before a restart hears it from the hub again
    await saveLanes($, null)
    // A plugin reload can land in the middle of a turn, which carries on. A session that's only just up has none,
    // and one that's busy with its pieces alone had none before either
    await bringBack($).catch(err => $.ui.log(`Trellis: the line didn't come back: ${err.message}`, { to: 'debug' }))
    const was = await readView($)
    const isLive = was.busy && ((await $.session.info().catch(() => null))?.state?.status ?? 'idle') !== 'idle'
    await updateView($, v => ({ ...v, active: false, busy: isLive, notice: null, attachPublic: null }))
    await refreshKits($)
    await refreshMontages($)
    await refreshSteps($)
    await refreshWork($).catch(err => $.ui.log(`Trellis: work: ${err.message}`, { to: 'debug' }))
    await restoreWork($, options.sumUp === true)
    setFollowing(options.followWin !== false)
    await orphanedPieces($)
    if ((await readLine($)).waiting === 'place') await dropPlaceAsk($)
    // It can have gone through while this session was away
    else if ((await readLine($)).waiting === 'failed') kick($)
    else if (!isLive && !(await hasJobSince($, current(await readLine($))?.sentAt ?? Infinity))) await resumeStep($)
    await orphanedJobs($)
    await resumePipeline($)
    // The app comes back by itself where it was already open, or the line under it would have no way on
    const line = await readLine($)
    if (options.alwaysOn === true || (was.active && (line.steps.length || line.pieces.length))) await activate($)
    await dropOldLines($).catch(() => undefined)
    watchPergola($)
    return started
  })

  on('session.end', async ($, e, next) => {
    await keepNow($).catch(() => undefined)
    await leavePergola($)
    return next(e)
  })

  on('session.state', async ($, e, next) => {
    noteState($, e)
    // Background agents starting or finishing change this with no turn to say so
    $.clock.after(0, () => void publish($))
    return next(e)
  })

  on('command.run', { command: 'pergola' }, async ($, e) => {
    const verb = e.args.trim().toLowerCase()
    try {
      if (verb === 'off') return { text: await dropPergola($) }
      if (verb) return { text: `Unknown command: ${verb}. Try /pergola or /pergola off` }
      if (!(await clickable($))) return { text: 'The pergola needs Claude Desktop. A session in a terminal can still be one of its lanes' }
      await raisePergola($)
    } catch (err) {
      return { text: `The pergola didn't start: ${err.message}` }
    }
    $.clock.after(0, () => void open($, 'pergola').catch(err => $.ui.toast(`Trellis didn't open: ${err.message}`)))
    const context = await wordsBeside($).catch(() => [])
    return { text: 'This session is the pergola', ...(context.length ? { context } : {}) }
  })

  on('command.run', { command: 'trellis' }, async ($, e) => {
    const [word = '', ...rest] = e.args.trim().split(/\s+/)
    const verb = word.toLowerCase()
    const tail = rest.join(' ')
    // A preference, not a way into the app, so it leaves the app as it was. Only the person's own
    // line changes it; the status line follows at once
    if (verb === 'suggest') {
      const said = await suggestCommand($, tail, !e.origin || PERSON.has(e.origin.kind))
      if (hasPerson()) $.clock.after(0, () => void bubble($))
      return { text: said }
    }
    // Only the first time, so a lane taken off stays off
    if (!(await isActive($))) $.clock.after(0, () => void askForLane($).catch(err => $.ui.log(`Trellis: pergola: ${err.message}`, { to: 'debug' })))
    await activate($)
    if (!verb || ROUTES.has(verb)) {
      if (!(await clickable($))) {
        const s = summary(await readLine($))
        const picks = await suggestion($)
        return { text: `Trellis is on. ${s.stage} · ${s.note}${picks ? ` · ${picks}` : ''}` }
      }
      $.clock.after(0, () => void open($, verb || (role() === 'pergola' ? 'pergola' : 'checks')).catch(err => $.ui.toast(`Trellis didn't open: ${err.message}`)))
      return { text: 'Opening Trellis' }
    }
    if (verb === 'on') return { text: 'Trellis is on' }
    if (verb === 'done' || verb === 'next') return { text: await done($, 'you') }
    if (verb === 'fix' || verb === 'anyway') {
      if ((await readLine($)).waiting !== 'found') return { text: 'Nothing is waiting on a fix' }
      await act($, verb)
      return { text: verb === 'fix' ? 'Fixing it, then checking again' : 'Moving on. What it found stays on its step' }
    }
    if (verb === 'run') {
      const line = await readLine($)
      if (!line.steps.length && !line.pieces.length && !line.pendingWork) return { text: 'Nothing is lined up' }
      await run($)
      return { text: 'Checks running' }
    }
    if (verb === 'add') return { text: await addStep($, { text: tail, own: true }) }
    if (verb === 'suggested') return { text: await addStep($, { text: SUGGESTED }) }
    if (verb === 'pipeline') return { text: await addStep($, { text: PIPELINE }) }
    if (verb === 'skill') {
      const ask = skillAsk(tail)
      if (!ask) return { text: SKILL_ASK }
      $.clock.after(0, () => void bootstrapSkill($, tail).catch(err => $.ui.toast(`The skill wasn't drafted: ${err.message}`)))
      return { text: `Drafting /${ask.name}` }
    }
    if (verb === 'attach') return { text: await attachCurrent($) }
    if (verb === 'tag') {
      const [skill = '', ...kit] = rest
      return { text: await tagSkill($, skill, kit.join(' ') || null) }
    }
    return { text: `Unknown command: ${verb}. Try on, suggest, checks, montage, toolkits, steps, tones, done, run, fix, anyway, attach, add, suggested, pipeline, skill or tag.` }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    turnNow = e.turnId
    noteTurnStart($, e.text)
    await updateView($, v => ({ ...v, busy: true }))
    await updateLine($, l => turnStarted(l, e.turnId, e.text))
    const line = await readLine($)
    const step = current(line)
    if (step && line.theirs !== e.turnId) {
      forgetStatus()
      $.ui.status(step.label)
    }
    void publish($)
    $.clock.after(0, () => void nameByWork($).catch(() => undefined))
    if (line.waiting && !line.base) $.clock.after(0, () => void noteBase($).catch(() => undefined))
    return next(e)
  })

  // Only listens: each step passes through as it came
  on('turn.step', async function* ($, e, next) {
    const step = yield* next(e)
    noteStep($, e, step)
    return step
  })

  on('turn.complete', async ($, e, next) => {
    const out = await next(e)
    if (e.agentId !== undefined) {
      // A piece's agent finished, stopped where it was told to, or was cut short
      $.clock.after(0, () => void pieceEnded($, e).then(was => (was ? advance($) : undefined)))
      return out
    }
    await updateView($, v => ({ ...v, busy: false }))
    if (e.reason === 'aborted') noteTurnStopped($)
    const ended = { turnId: e.turnId, reason: e.reason, answer: e.answer }
    await passesEnded(e.reason, () => lookNow($))
    // Sending the next check waits for the engine to settle this turn
    $.clock.after(0, () => void advance($, ended))
    // What the work touched decides the checks its lanes suggest
    $.clock.after(0, () => void isActive($).then(active => (active ? refreshTouched($).then(() => publish($)) : undefined)).catch(() => undefined))
    $.clock.after(0, () => void handLeft($).catch(() => undefined))
    $.clock.after(0, () => void noteTurn($).catch(() => undefined))
    // A tone Claude just changed shows on the Tones tab without a refresh
    $.clock.after(0, () => void refreshTones($).then(() => publish($)).catch(() => undefined))
    return out
  })

  on('session.compact', async ($, e, next) => {
    const out = await next(e)
    if (e.trigger !== 'precompute' && !('skip' in out)) {
      hinted = ''
      await forgetTold($)
    }
    return out
  })

  // Typing into a finished line reopens the work, with every check back to next
  on('prompt.submit', async ($, asked, next) => {
    const beside = await wordsBeside($).catch(() => [])
    const e = beside.length ? { ...asked, context: [...(asked.context ?? []), ...beside] } : asked
    const fromPerson = PERSON.has(e.origin.kind)
    // What the work was waiting on came back, so Claude can be asked again whether it's finished
    if (e.origin.kind === 'task-notification' && (await jobsBack($, e.text))) await updateLine($, l => (l.wasAsked ? { ...l, wasAsked: false } : l))
    if (fromPerson) noteHeard($)
    // A prompt that runs passes, the person's or a check's, takes them off the line
    const took = await takePasses($, e.text, fromPerson)
    if (took.changed && !fromPerson) $.clock.after(0, () => void bubble($))
    // The person's own prompts, typed or sent by the host running a headless session or a bot
    if (fromPerson) {
      await updateLine($, before => {
        const l = withGoal(before, goalIn(e.text))
        // The prompt that opens the work names its row
        if (l.phase === 'done' && l.steps.length) return { ...reset(l), goal: goalIn(e.text), work: { text: String(e.text || '') } }
        if (l.phase === 'work' && !l.work && !l.pendingWork) return { ...l, work: { text: String(e.text || '') } }
        if (l.waiting === 'pick' && l.isUnconfirmed && !e.command) return withGoal(reopened(l), goalIn(e.text))
        return { ...typedByPerson(l, e.text), wasAsked: false }
      })
      // The done hint rides on the person's own prompt: a system-prompt section can be skipped by a
      // security mod that runs first
      const line = await readLine($)
      // What the prompt asks for bubbles up in Trellis's UI, after the prompt is on its way
      if (hasPerson()) $.clock.after(0, () => void bubble($, async () => (await noteAsk($, e.text)) || took.changed))
      const isOpen = line.phase === 'work' && !line.forking
      const hints = [isOpen && aheadHint(line), line.phase === 'work' && newHint(workHint(line)), took.context].filter(Boolean)
      if (hints.length) return next({ ...e, context: [...(e.context ?? []), ...hints] })
      return next(e)
    }
    // A check that's a command of somebody else's hears where the work is beside its prompt
    const line = e.command ? await readLine($) : null
    const place = line && line.phase === 'checks' && current(line)?.command ? await placeWords($) : ''
    // Work that's a command, sent from the Work box, hears what's lined up after it
    const hint = line && e.origin.kind === 'plugin' && line.phase === 'work' && !line.forking ? workHint(line) : ''
    const told = [place, hint].filter(Boolean)
    return next(told.length ? { ...e, context: [...(e.context ?? []), ...told] } : e)
  })

  // Every edit Claude makes can call for a tool in the library
  for (const tool of EDITS) on('tool.call', { tool }, ($, e, next) => editAndNote($, e, next))
  for (const tool of SHELLS) on('tool.call', { tool }, ($, e, next) => placed($, e, next))
  // A note for a running turn rides on whatever it does next
  for (const tool of STARTS_JOBS) on('tool.call', { tool }, async ($, e, next) => {
    const out = await next(e)
    await noteJob($, e, out, Date.now())
    return out
  })
  on('tool.call', { tool: 'TaskStop' }, async ($, e, next) => {
    const out = await next(e)
    await jobStopped($, e)
    return out
  })
  on('tool.call', { tool: 'ExitPlanMode' }, async ($, e, next) => {
    const out = await next(e)
    if (e.agentId === undefined && out && out.deny === undefined && !out.isError) await updateLine($, l => withGoal(l, 'the plan'))
    return out
  })
  on('tool.call', { tool: 'Read' }, async ($, e, next) => {
    await readGoal($, e, goalFile(e.file_path))
    return withWords($, e, await next(e))
  })
  for (const tool of ['Grep', 'Glob']) on('tool.call', { tool }, async ($, e, next) => withWords($, e, await next(e)))

  on('tool.run', { tool: 'mcp__trellis__done' }, async ($, e) => {
    if (e.agentId !== undefined) {
      const piece = await pieceFor($, e.agentId, String(e.piece || ''))
      if (!piece) return { result: 'Nothing to mark: this agent is not a Trellis piece' }
      const said = await pieceDone($, piece, { verdict: e.verdict, note: e.note })
      void publish($)
      return { result: said }
    }
    const said = await done($, 'claude', { verdict: e.verdict, note: e.note, step: e.step })
    return { result: said }
  })

  on('tool.run', { tool: `mcp__trellis__${SPLIT_TOOL.name}` }, async ($, e) => {
    if (e.agentId !== undefined) return { result: 'Only the main conversation splits work' }
    const said = await splitTool($, e)
    void publish($)
    return { result: said }
  })

  // A piece's report stays with the piece: the main conversation hears about the pieces once,
  // when they're all in, instead of being woken by each one
  on('agent.report', async ($, e, next) => {
    const piece = pieceOfAgent(await readLine($), e.agentId)
    if (!piece) return next(e)
    await updateLine($, l => ({ ...l, pieces: l.pieces.map(p => (p.id === piece.id && e.text ? { ...p, report: String(e.text).trim().slice(0, 2000) } : p)) }))
    return { consumed: 'Trellis keeps the piece report with the piece' }
  })

  on('tool.run', { tool: 'mcp__trellis__montage' }, async ($, e) => {
    try {
      const said = await montageTool($, e)
      void publish($)
      return { result: said }
    } catch (err) {
      return { deny: err.message }
    }
  })

  on('tool.run', { tool: 'mcp__trellis__handoff' }, async ($, e) => {
    try {
      return { result: await handoffTool($, e) }
    } catch (err) {
      return { deny: `The handoff wasn't saved: ${err.message}` }
    }
  })

  on('tool.run', { tool: 'mcp__trellis__tend' }, async ($, e) => {
    if (e.agentId !== undefined) return { result: 'Only the pergola itself tends its lanes' }
    try {
      return { result: await tendTool($, e) }
    } catch (err) {
      return { deny: err.message }
    }
  })

  on('tool.run', { tool: 'mcp__trellis__tell' }, async ($, e) => {
    if (e.agentId !== undefined) return { result: 'Report to the conversation that started you, and it tells the pergola' }
    try {
      return { result: await tellTool($, e) }
    } catch (err) {
      return { deny: err.message }
    }
  })

  on('tool.run', { tool: 'mcp__trellis__tag' }, async ($, e) => {
    const said = await tagSkill($, String(e.skill || ''), String(e.toolkit || '') || null, e.label)
    void publish($)
    return { result: said }
  })

  // Trellis's own words between Claude and the line need nobody's say-so. A rule or a hook that asks or
  // refuses still stands
  for (const name of ['done', 'split', 'tell', 'handoff']) on('tool.check', { tool: `mcp__trellis__${name}` }, async ($, e, next) => {
    const said = await next(e)
    return said.decision === 'ask' && !said.rule && !said.hook && !said.setting ? { decision: 'allow' } : said
  })

  // The bar above the prompt: where the line stands, the one action that matters, and the way
  // into the app. A terminal gets a row only when the line waits on the person
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    if (e.surface === 'terminal') return (await isActive($)) ? terminalRow($, e, next) : next(e)
    const { Box, Text, Button, Svg } = $.ui.resolve(e)
    // No bar until /trellis asks for the app
    if (!(await isActive($))) return next(e)
    const lanes = await readLanes($)
    if (lanes) return pergolaBar($, e, lanes, await pergolaIcon($), await helpIcon($))
    const line = await readLine($)
    const told = summary(line, await isAtWork($))
    const now = line.forking && told.tone === 'info' ? latestOf(line, await readDoing($)) : ''
    const s = now ? { ...told, stage: 'Working', note: now } : told
    const key = lineKey(line)
    const icon = await barIcon($)
    // Its own item in the row, so the dots and words keep their places
    const mark = icon && Svg ? h(Svg, { source: icon, width: MARK_PX, height: MARK_PX, alt: 'Trellis' }) : null
    const opener = route => () => void open($, route).catch(err => $.ui.toast(`Trellis didn't open: ${err.message}`))
    // The passes due run together from one press; the library's other tools, one press each
    const passes = await passesNow($)
    const picks = await forThis($)

    // Claude says when the work is finished, so Done waits for its turn to end
    const isOnWork = line.phase === 'work' && !line.pieces.length && (await isAtWork($))

    // Two rows, always: where the line stands on top, the buttons under it on the right
    // Neither row may shrink in the column, or the taller buttons ride up over the words
    return h(Box, { flexDirection: 'column', gap: 1 },
      // The mark, the dots and the words share one row, so the words sit on the dots' line
      h(Box, { flexDirection: 'row', alignItems: 'center', gap: 1, flexShrink: 0 },
        mark,
        h(Text, { color: line.phase === 'done' ? 'success' : 'suggestion' }, '●'),
        ...line.pieces.map(p => h(Text, { color: DOT[p.state].color }, DOT[p.state].glyph)),
        ...line.steps.filter(step => !step.piece).map(step => h(Text, { color: DOT[step.state].color }, DOT[step.state].glyph)),
        h(Box, { flexDirection: 'row', gap: 1, flexGrow: 1, flexShrink: 1 },
          h(Text, { color: 'text', weight: 'semibold' }, s.stage),
          h(Text, { color: TONE[s.tone], wrap: 'truncate-end' }, s.note),
        ),
        helpButton($, e, 'checks', await helpIcon($)),
      ),
      // The buttons sit at the bottom right, the way other mods place their actions
      h(Box, { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 1, flexShrink: 0 },
        h(Button, { key: 'bar-checks', variant: 'secondary', onPress: opener('checks') }, 'Checks'),
        h(Button, { key: 'bar-montage', variant: 'secondary', onPress: opener('montage') }, 'Montage'),
        s.action && !isOnWork ? h(Button, { key: 'bar-act', variant: 'primary', onPress: () => act($, s.action, key) }, ACTION_LABEL[s.action]) : null,
        line.phase === 'done' ? h(Button, { key: 'bar-montage-create', variant: 'primary', onPress: () => void buildMontage($) }, 'Create montage') : null,
        passes?.due.length ? h(Button, { key: 'bar-passes', variant: 'secondary', onPress: () => void runPasses($, passes.due).catch(err => $.ui.toast(`Trellis: ${err.message}`)) }, 'Run passes') : null,
        ...picks.map(t => h(Button, { key: `bar-tool-${t.name}`, variant: 'secondary', onPress: () => void runMove($, moveOf(t)).catch(err => $.ui.toast(`Trellis: ${err.message}`)) }, shortName(t))),
      ),
    )
  })
}
