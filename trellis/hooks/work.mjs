// The work as the line and the bar use it: the lanes the work has touched, what each lane suggests,
// and the bar's mark.

import { changedPaths, dueList, lanesOf, lanesTouched, suggested, suggestsFor } from './lanes.mjs'
import { goalOf, isBoundary, mainSteps, stepFromMove } from './line.mjs'
import { readKits, readLine, readPlace, readWork, updateWork } from './state.mjs'
import { shortNames } from './folders.mjs'
import { lookNow } from './place.mjs'
import { findMove } from './ways.mjs'
import { policyOf, rootOf, rulesOf } from './repo.mjs'
import { passesNow, ranSince } from './library.mjs'

// The bar's mark: one ink that reads on a light or a dark bar, since the bar draws it as an image
const MARK = 'ui/assets/glyph.svg'
const PERGOLA_MARK = 'ui/assets/glyph-pergola.svg'
const HELP_MARK = 'ui/assets/glyph-help.svg'
// The most an Svg's markup may hold
const MARK_MAX = 131072

async function readMark($, path) {
  try {
    const svg = await $.fs.read(path)
    return typeof svg === 'string' && svg.trimStart().startsWith('<svg') && svg.length <= MARK_MAX ? svg : null
  } catch {
    return null
  }
}

// The repo, what its lanes suggest, and the bar's mark
export async function refreshWork($) {
  const { root } = await rootOf($)
  const w = await readWork($)
  const icon = w.icon || (await readMark($, `${$.plugin.root}/${MARK}`))
  const pergolaIcon = w.pergolaIcon || (await readMark($, `${$.plugin.root}/${PERGOLA_MARK}`))
  const helpIcon = w.helpIcon || (await readMark($, `${$.plugin.root}/${HELP_MARK}`))
  const suggests = suggestsFor(await rulesOf($), (await policyOf($, root)).raw)
  await updateWork($, x => ({ ...x, root, suggests, icon, pergolaIcon, helpIcon }))
}

// The bar's mark, the one on the pergola's own bar, and the help icon on both
export async function barIcon($) {
  return (await readWork($)).icon
}
export async function pergolaIcon($) {
  return (await readWork($)).pergolaIcon
}
export async function helpIcon($) {
  return (await readWork($)).helpIcon
}

// Which look at git was asked for last, and which one's answer is kept
let asked = 0
let answered = 0

// The files the work has committed already, from where its checkout stood when the work got there. After a move of
// the line's own, such as Commit, that round is over and they no longer count
async function committed($, root) {
  const from = (await readPlace($)).seen[root]?.head
  if (!from || mainSteps(await readLine($)).some(s => !s.before && isBoundary(s) && s.state === 'done')) return []
  const out = await $.process.run(['git', '--no-optional-locks', 'diff', '--name-only', '-z', from, 'HEAD'], { cwd: root })
  return out.exitCode === 0 ? out.stdout.split('\0').filter(Boolean) : []
}

// The lanes of the files the work has changed, by their paths alone, read when a turn ends. Answers
// whether git could say; outside a repo there's nothing to ask
export async function refreshTouched($) {
  const turn = ++asked
  const { root, project, isRepo } = await rootOf($)
  let files
  try {
    const out = await $.process.run(['git', '--no-optional-locks', 'status', '--porcelain', '-z', '--untracked-files=all'], { cwd: root })
    // Git busy or failing isn't a clean tree: what the work had touched stands until git can say
    if (out.exitCode !== 0) return !isRepo
    files = [...new Set([...changedPaths(out.stdout), ...(await committed($, root))])]
  } catch {
    return !isRepo
  }
  const r = await rulesOf($)
  const policy = await policyOf($, root)
  const touched = lanesTouched(files, rel => lanesOf(r, rel, project, policy.own).lanes)
  // Two of these can be out at once, and an older answer never lands over a newer one
  if (turn < answered) return true
  answered = turn
  // What the lanes suggest comes from the same file, and an edit to it counts for both
  await updateWork($, w => ({ ...w, touched, suggests: suggestsFor(r, policy.raw) }))
  return true
}

// The lanes this work is in: the lanes of what it has touched
export async function workLanes($) {
  return (await readWork($)).touched
}

// A pass no toolkit has a move for, run by its own command
function passMove(passes, id) {
  const name = passes?.names[id]
  return name ? { label: `${id[0].toUpperCase()}${id.slice(1)} pass`, text: `/${name}` } : null
}

// The passes due for the work as it stands, each with why. The page offers them where they'd run
export async function dueHere($) {
  const goal = goalOf(await readLine($))
  const w = await readWork($)
  const r = await rulesOf($)
  const label = id => r.lanes.find(l => l.id === id)?.label || id
  const passes = await passesNow($)
  return dueList(passes?.ids || [], w.touched || [], w.suggests || {}, label).filter(d => d.id === HOUSEKEEPING || (REVIEWERS.includes(d.id) && (d.id !== ACCEPTANCE || goal)))
}

// The reviewers, in the order a round goes in. These four are the only ones that come up as reviews, whatever else a
// lane suggests, and the work decides which. Acceptance comes in when something written down says what to build
const ACCEPTANCE = 'acceptance'
const REVIEWERS = ['accessibility', 'security', 'durability', ACCEPTANCE]
// Always runs, after the reviews, so it's never a choice
const HOUSEKEEPING = 'housekeeping'

// A command without its plugin, so a /security of the person's own counts as the security pass that
// shears would run
const bare = text => String(text).trim().replace(/^\/[\w-]+:(?=\S+$)/, '/')

// The checks the work calls for, as steps, and the ones left out, each with why. Read when the line reaches
// Pick reviews. What git says changed decides it, and a pass stays off only when it's known to have run since
export async function suggestedSteps($) {
  if (!(await refreshTouched($))) throw new Error("git couldn't say what changed")
  const w = await readWork($)
  const fromLanes = suggested(w.suggests, await workLanes($))
  const passes = await passesNow($)
  const ids = passes ? [...[...passes.all].filter(id => passes.ids.includes(id) || fromLanes.includes(id)), ...fromLanes.filter(id => !passes.all.has(id))] : fromLanes
  const kits = await readKits($)
  const reasons = Object.fromEntries((await dueHere($).catch(() => [])).map(d => [d.id, d.why.replace(/^Due( · )?/, '')]))
  const have = new Set((await readLine($)).steps.filter(s => !s.piece && s.state !== 'skipped').map(s => bare(s.text)))
  const ran = passes ? ranSince((await lookNow($))?.mark) : new Set()
  const steps = []
  const left = shortNames((await readPlace($)).others ?? []).map(name => ({ label: `${name} folder`, why: 'the reviews run in one folder' }))
  const goal = goalOf(await readLine($))
  for (const id of REVIEWERS.filter(r => ids.includes(r) || (r === ACCEPTANCE && goal))) {
    const move = findMove(kits, id) || passMove(passes, id)
    const label = move?.label || id
    if (!move) left.push({ label, why: 'no toolkit here has it' })
    else if (id === ACCEPTANCE && !goal) left.push({ label, why: "nothing written down says what to build, so that's you" })
    else if (have.has(bare(move.text))) left.push({ label, why: 'already on the line' })
    else if (ran.has(id)) left.push({ label, why: 'already run since the last change' })
    else {
      const step = stepFromMove(move)
      if (step) steps.push({ ...step, isReview: true, ...(id === ACCEPTANCE ? { goal, why: `Against ${goal}` } : { why: reasons[id] || '' }) })
    }
  }
  const tidy = findMove(kits, HOUSEKEEPING) || passMove(passes, HOUSEKEEPING)
  if (tidy && !have.has(bare(tidy.text))) steps.push({ ...stepFromMove(tidy), isReview: false, why: '' })
  return { steps, left }
}
