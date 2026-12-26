// The work as the line and the bar use it: the lanes the work has touched, what each lane suggests,
// and the bar's mark.

import { changedPaths, dueList, lanesOf, lanesTouched, suggested, suggestsFor } from './lanes.mjs'
import { stepFromMove } from './line.mjs'
import { readKits, readLine, readWork, updateWork } from './state.mjs'
import { policyOf, rootOf, rulesOf } from './repo.mjs'
import { passesNow } from './library.mjs'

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
    files = changedPaths(out.stdout)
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

// The checks the work calls for, as steps, leaving out any the line already has. Read when the line
// reaches Pick reviews, so they are what the finished work called for. The passes are the ones
// the status line shows, so a pass already run stays off; the lanes' other suggestions, such as a
// montage, come after them. With no person at the session nothing tracks passes, so the lanes
// suggest those too
// A pass no toolkit has a move for, run by its own command
function passMove(passes, id) {
  const i = passes ? passes.ids.indexOf(id) : -1
  return i < 0 ? null : { label: `${id[0].toUpperCase()}${id.slice(1)} pass`, text: `/${passes.due[i]}` }
}

// The passes due for the work as it stands, each with why. The page offers them where they'd run
export async function dueHere($) {
  const w = await readWork($)
  const r = await rulesOf($)
  const label = id => r.lanes.find(l => l.id === id)?.label || id
  const passes = await passesNow($)
  return dueList(passes?.ids || [], w.touched || [], w.suggests || {}, label)
}

// A command without its plugin, so a /security of the person's own counts as the security pass that
// shears would run
const bare = text => String(text).trim().replace(/^\/[\w-]+:(?=\S+$)/, '/')

export async function suggestedSteps($) {
  if (!(await refreshTouched($))) throw new Error("git couldn't say what changed")
  const w = await readWork($)
  const fromLanes = suggested(w.suggests, await workLanes($))
  const passes = await passesNow($)
  const ids = passes ? [...passes.ids, ...fromLanes.filter(id => !passes.all.has(id))] : fromLanes
  const kits = await readKits($)
  const have = new Set((await readLine($)).steps.filter(s => !s.piece && s.state !== 'skipped').map(s => bare(s.text)))
  const out = []
  for (const id of ids) {
    const move = kits.map(k => k.moves.find(m => m.id === id)).find(Boolean) || passMove(passes, id)
    if (!move || have.has(bare(move.text))) continue
    have.add(bare(move.text))
    const step = stepFromMove(move)
    if (step) out.push(step)
  }
  return out
}
