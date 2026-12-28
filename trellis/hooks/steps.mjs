// Steps as the app and the line use them: the Steps page's presses and questions, and sending a
// step so whatever fills its role runs. Files on disk are step-files.mjs.

import { assignLane, assignSkill, loadSteps, personalSkills, readStep, roleOfCommand, splitPlan, unassign, validName } from './step-files.mjs'
import { notice, readSkills, readSteps, untilIdle, updateSteps } from './state.mjs'
import { labelOf } from './lanes.mjs'
import { rulesOf } from './repo.mjs'
import { refreshTouched, workLanes } from './work.mjs'
import { takePasses } from './library.mjs'

export async function refreshSteps($) {
  const commands = await $.command.list()
  const steps = await loadSteps($, personalSkills(commands), new Set(commands.map(c => c.name)))
  await updateSteps($, () => steps)
  return steps
}

// ---------- sending ----------

// Where a /command or a prompt goes: the command that runs it, or the text to send as a prompt. A
// role's shears command runs the skill of theirs it's given to, or shears' own. Without either, the
// role goes as a plain prompt
export async function routeText($, text) {
  if (!text.startsWith('/')) return { prompt: text }
  const name = text.split(/\s/)[0]
  const args = text.slice(name.length).trim()
  const role = roleOfCommand(name)
  if (!role) return { command: name.slice(1), args }
  const s = await readStep($, role.name)
  const loaded = new Set((await $.command.list()).map(c => c.name))
  const fallback = `Run a ${role.name} pass on the uncommitted work: ${role.description}. Fix what you find, then report under a ${role.name} heading.${args ? ` Scope: ${args}` : ''}`
  // Lanes of the work given to skills of theirs run those skills; the rest runs the role as usual
  if (Object.keys(s.byLane).length) {
    // What the work touched is read now, so the lanes are the finished work's
    await refreshTouched($)
    const r = await rulesOf($)
    const rest = s.use && loaded.has(s.use) ? `/${s.use}` : loaded.has(s.skill) ? `/${s.skill}` : `a ${role.name} pass`
    const plan = splitPlan(role.name, s.byLane, await workLanes($), loaded, id => labelOf(r, id), rest)
    if (plan?.command) return { command: plan.command, args }
    if (plan) return { prompt: args ? `${plan.prompt} Scope: ${args}` : plan.prompt }
  }
  if (s.use && loaded.has(s.use)) return { command: s.use, args }
  if (loaded.has(s.skill)) return { command: s.skill, args }
  return { prompt: fallback }
}

// The passes named, as one ask that starts "run": each by the skill its step is given to. A pass split by lane
// says how after the rest
export async function passesAsk($, names) {
  const routes = []
  for (const name of names) routes.push(await routeText($, `/${name}`))
  const skills = [...new Set(routes.filter(r => r.command).map(r => `/${r.command}`))]
  const splits = routes.map(r => r.prompt).filter(Boolean)
  const whole = skills.length ? `run ${skills.join(', ')} on the uncommitted work, one after another, and report what each found.` : 'run these on the uncommitted work and report what each found.'
  return [whole, ...splits].join(' ')
}

// Commands that take words of any kind after them. What another command does with extra words is its own, so
// it hears where the work is beside its prompt instead
const TAKES_WORDS = /^(shears|trellis):/

// A /command or a prompt, sent as the person would. `place` says where the work is, when it isn't here, or what
// the work is, to a move ahead of it
export async function sendText($, text, place = '') {
  const to = await routeText($, text)
  await untilIdle($)
  if (to.prompt !== undefined) {
    // The engine doesn't tell Trellis of its own prompts, so the passes this one runs come off here
    await takePasses($, to.prompt, false)
    return $.prompt.submit({ text: [to.prompt, place].filter(Boolean).join('\n\n'), asUser: true })
  }
  return $.command.run({ command: to.command, args: TAKES_WORDS.test(to.command) ? [to.args, place].filter(Boolean).join('. ') : to.args })
}

// ---------- the app ----------

// One press at a time: two at once would each save over the other's lane
let pressing = Promise.resolve()
export function stepsPress($, a) {
  const press = pressing.then(() => pressStep($, a))
  pressing = press.catch(() => undefined)
  return press
}

async function pressStep($, a) {
  const name = String(a.name || '')
  if (!validName(name)) return undefined
  let said
  try {
    switch (a.type) {
      case 'stepUse':
        await assignSkill($, name, String(a.skill || ''))
        said = `The ${name} step runs your /${a.skill} now`
        break
      case 'stepLane': {
        const skill = String(a.skill || '')
        await assignLane($, name, String(a.lane || ''), skill || null)
        said = skill ? `The ${name} step runs your /${skill} for ${a.label || a.lane} work` : `The ${name} step runs as usual for ${a.label || a.lane} work`
        break
      }
      case 'stepUnuse':
        await unassign($, name)
        said = `The ${name} step runs shears again`
        break
      default:
        return undefined
    }
  } catch (err) {
    await refreshSteps($)
    return notice($, err.message, 'critical')
  }
  await refreshSteps($)
  return notice($, said, 'success')
}

// Skills of theirs the index says could fill a role for a lane, not given to it yet
function offersFor(steps, skills, mine) {
  const own = new Set(mine)
  const out = {}
  for (const st of steps) {
    out[st.name] = []
    for (const k of skills) {
      if (k.role !== st.name || !own.has(k.name)) continue
      for (const lane of k.lanes) if (!st.byLane[lane]) out[st.name].push({ skill: k.name, lane })
    }
  }
  return out
}

export async function stepsSlice($) {
  const steps = await readSteps($)
  const mine = personalSkills(await $.command.list())
  const r = await rulesOf($)
  const offers = offersFor(steps, await readSkills($), mine)
  const lane = id => ({ id, label: labelOf(r, id) })
  return {
    steps: steps.map(st => ({
      ...st,
      lanes: Object.entries(st.byLane || {}).map(([id, skill]) => ({ ...lane(id), skill })),
      offers: offers[st.name].slice(0, 3).map(o => ({ ...o, label: labelOf(r, o.lane) })),
    })),
    mySkills: mine,
    lanes: r.lanes.map(l => lane(l.id)),
  }
}
