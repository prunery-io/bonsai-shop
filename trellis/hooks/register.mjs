// Trellis: the work, then checks that run one at a time in the same session.
//
// This file wires the engine's events to the features: checks.mjs runs the line, toolkits.mjs and
// montage.mjs own their pages, app.mjs turns Trellis on and routes the app's presses, questions
// and jobs, and bridge.mjs carries them to the pages in ui/.

import { PIPELINE, SUGGESTED, current, pieceOfAgent, reset, turnStarted, typedByPerson } from './line.mjs'
import { ACTION_LABEL, act, addStep, advance, done, lineKey, run, runMove, workHint } from './checks.mjs'
import { ROUTES, activate, open, publish } from './app.mjs'
import { MONTAGE_TOOL, attachCurrent, buildMontage, montageTool, refreshMontages } from './montage.mjs'
import { HANDOFF_TOOL, handoffTool } from './handoff.mjs'
import { askForLane, dropPergola, forgetTold, leavePergola, noteHeard, noteState, noteTurn, pergolaPress, raisePergola, role, tellTool, tendTool, watchPergola, wordsBeside } from './pergola.mjs'
import { SPLIT_TOOL, orphanedPieces, pieceDone, pieceEnded, pieceFor, splitTool } from './pieces.mjs'
import { barPress } from './pergola-bar.mjs'
import { clickable, isActive, readLanes, readLine, saveLanes, updateLine, updateView } from './state.mjs'
import { where } from './montage-files.mjs'
import { refreshSteps } from './steps.mjs'
import { resumePipeline } from './pipeline.mjs'
import { summary } from './summary.mjs'
import { openOutside } from './system.mjs'
import { refreshTones } from './tones.mjs'
import { bootstrapSkill, refreshKits, tagSkill } from './toolkits.mjs'
import { barIcon, helpIcon, pergolaIcon, refreshTouched, refreshWork } from './work.mjs'
import { forThis, forgetStatus, hasPerson, moveOf, noteAsk, noteFile, passesNow, startLibrary, statusFor, suggestCommand, suggestion, takePasses } from './library.mjs'
import { passesPrompt, shortName } from './library-match.mjs'
import { docsFor } from '../ui/assets/docs-link.js'

// With a person at the session, the file an edit touched can bubble a tool up in Trellis's UI, after
// the edit is done; the edit and Claude's read of it are unchanged
async function editAndNote($, e, next) {
  const out = await next(e)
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
    h(Box, { flexGrow: 1, flexShrink: 1, minWidth: 0, overflow: 'hidden' }, h(Text, { color: TONE[l.tone], wrap: 'truncate-end' }, l.note ? `${l.status}: ${l.note}` : l.status)),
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

export const register = (on, options = {}) => {
  on('session.start', async ($, e, next) => {
    startLibrary(e)
    await $.command.register({
      name: 'trellis',
      description: 'Turn Trellis on and open it (checks, montage, toolkits, steps, tones), or: on, done, run, attach, add <check>, suggested, pipeline, skill <name: purpose>, tag <skill> <toolkit>',
      argumentHint: '[on | checks | montage | toolkits | steps | tones | done | run | attach | add <check> | suggested | pipeline | skill <name: purpose> | tag <skill> <toolkit>]',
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
    await updateView($, v => ({ ...v, active: false, busy: false, notice: null, attachPublic: null }))
    await refreshKits($)
    await refreshMontages($)
    await refreshSteps($)
    await refreshWork($).catch(err => $.ui.log(`Trellis: work: ${err.message}`, { to: 'debug' }))
    await orphanedPieces($)
    await resumePipeline($)
    if (options.alwaysOn === true) await activate($)
    watchPergola($)
    return started
  })

  on('session.end', async ($, e, next) => {
    await leavePergola($)
    return next(e)
  })

  on('session.state', async ($, e, next) => {
    noteState($, e)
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
    const [verb = '', ...rest] = e.args.trim().split(/\s+/)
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
    if (verb === 'run') {
      await run($)
      return { text: 'Checks running' }
    }
    if (verb === 'add') return { text: await addStep($, { text: tail, own: true }) }
    if (verb === 'suggested') return { text: await addStep($, { text: SUGGESTED }) }
    if (verb === 'pipeline') return { text: await addStep($, { text: PIPELINE }) }
    if (verb === 'skill') {
      $.clock.after(0, () => void bootstrapSkill($, tail).then(said => $.ui.toast(said)))
      return { text: 'Bootstrapping a skill' }
    }
    if (verb === 'attach') return { text: await attachCurrent($) }
    if (verb === 'tag') {
      const [skill = '', kit = null] = rest
      return { text: await tagSkill($, skill, kit) }
    }
    return { text: `Unknown command: ${verb}. Try on, suggest, checks, montage, toolkits, steps, done, run, attach, add, suggested, pipeline, skill or tag.` }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    await updateView($, v => ({ ...v, busy: true }))
    await updateLine($, l => turnStarted(l, e.turnId, e.text))
    const line = await readLine($)
    const step = current(line)
    if (step && line.theirs !== e.turnId) {
      forgetStatus()
      $.ui.status(step.label)
    }
    void publish($)
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const out = await next(e)
    if (e.agentId !== undefined) {
      // A piece's agent finished, stopped where it was told to, or was cut short
      $.clock.after(0, () => void pieceEnded($, e).then(was => (was ? advance($) : undefined)))
      return out
    }
    await updateView($, v => ({ ...v, busy: false }))
    const ended = { turnId: e.turnId, reason: e.reason }
    // Sending the next check waits for the engine to settle this turn
    $.clock.after(0, () => void advance($, ended))
    // What the work touched decides the checks its lanes suggest
    $.clock.after(0, () => void isActive($).then(active => (active ? refreshTouched($).then(() => publish($)) : undefined)).catch(() => undefined))
    $.clock.after(0, () => void noteTurn($).catch(() => undefined))
    // A tone Claude just changed shows on the Tones tab without a refresh
    $.clock.after(0, () => void refreshTones($).then(() => publish($)).catch(() => undefined))
    return out
  })

  on('session.compact', async ($, e, next) => {
    const out = await next(e)
    if (e.trigger !== 'precompute' && !('skip' in out)) await forgetTold($)
    return out
  })

  // Typing into a finished line reopens the work, with every check back to next
  on('prompt.submit', async ($, asked, next) => {
    const beside = await wordsBeside($).catch(() => [])
    const e = beside.length ? { ...asked, context: [...(asked.context ?? []), ...beside] } : asked
    const fromPerson = PERSON.has(e.origin.kind)
    if (fromPerson) noteHeard($)
    // A prompt that runs passes, the person's or a check's, takes them off the line
    const took = await takePasses($, e.text, fromPerson)
    if (took.changed && !fromPerson) $.clock.after(0, () => void bubble($))
    // The person's own prompts, typed or sent by the host running a headless session or a bot
    if (fromPerson) {
      await updateLine($, l => {
        // The prompt that opens the work names its row
        if (l.phase === 'done' && l.steps.length) return { ...reset(l), work: { text: String(e.text || '') } }
        if (l.phase === 'work' && !l.work && !l.pendingWork) return { ...l, work: { text: String(e.text || '') } }
        const kept = typedByPerson(l, e.text)
        return l.phase === 'checks' && l.waiting === 'open' ? { ...kept, waiting: null } : kept
      })
      // The done hint rides on the person's own prompt: a system-prompt section can be skipped by a
      // security mod that runs first
      const line = await readLine($)
      // What the prompt asks for bubbles up in Trellis's UI, after the prompt is on its way
      if (hasPerson()) $.clock.after(0, () => void bubble($, async () => (await noteAsk($, e.text)) || took.changed))
      const hints = [line.steps.length && line.phase === 'work' && workHint(line), took.context].filter(Boolean)
      if (hints.length) return next({ ...e, context: [...(e.context ?? []), ...hints] })
      return next(e)
    }
    return next(e)
  })

  // Every edit Claude makes can call for a tool in the library
  for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) on('tool.call', { tool }, ($, e, next) => editAndNote($, e, next))

  on('tool.run', { tool: 'mcp__trellis__done' }, async ($, e) => {
    if (e.agentId !== undefined) {
      const piece = await pieceFor($, e.agentId, String(e.piece || ''))
      if (!piece) return { result: 'Nothing to mark: this agent is not a Trellis piece' }
      const said = await pieceDone($, piece, { verdict: e.verdict, note: e.note })
      void publish($)
      return { result: said }
    }
    const said = await done($, 'claude', { verdict: e.verdict, note: e.note })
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

  // The bar above the prompt: where the line stands, the one action that matters, and the way
  // into the app. Off the terminal only
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || e.surface === 'terminal') return next(e)
    const { Box, Text, Button, Svg } = $.ui.resolve(e)
    // No bar until /trellis asks for the app
    if (!(await isActive($))) return next(e)
    const lanes = await readLanes($)
    if (lanes) return pergolaBar($, e, lanes, await pergolaIcon($), await helpIcon($))
    const line = await readLine($)
    const s = summary(line)
    const key = lineKey(line)
    const icon = await barIcon($)
    // Its own item in the row, so the dots and words keep their places
    const mark = icon && Svg ? h(Svg, { source: icon, width: MARK_PX, height: MARK_PX, alt: 'Trellis' }) : null
    const opener = route => () => void open($, route).catch(err => $.ui.toast(`Trellis didn't open: ${err.message}`))
    // The passes due run together from one press; the library's other tools, one press each
    const passes = await passesNow($)
    const picks = await forThis($)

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
        s.action ? h(Button, { key: 'bar-act', variant: 'primary', onPress: () => act($, s.action, key) }, ACTION_LABEL[s.action]) : null,
        line.phase === 'done' ? h(Button, { key: 'bar-montage-create', variant: 'primary', onPress: () => void buildMontage($) }, 'Create montage') : null,
        passes?.due.length ? h(Button, { key: 'bar-passes', variant: 'secondary', onPress: () => void runMove($, { text: passesPrompt(passes.due) }).catch(err => $.ui.toast(`Trellis: ${err.message}`)) }, 'Run passes') : null,
        ...picks.map(t => h(Button, { key: `bar-tool-${t.name}`, variant: 'secondary', onPress: () => void runMove($, moveOf(t)).catch(err => $.ui.toast(`Trellis: ${err.message}`)) }, shortName(t))),
      ),
    )
  })
}
