// The work as the line and the bar use it: the lanes the work has touched, what each lane suggests,
// and the bar's mark.

import { changedPaths, lanesOf, suggested, suggestsFor } from './lanes.mjs'
import { stepFromMove } from './line.mjs'
import { readKits, readLine, readWork, updateWork } from './state.mjs'
import { readPolicy, rootOf, rulesOf } from './repo.mjs'
import { passesNow } from './library.mjs'

// The bar's mark: one ink that reads on a light or a dark bar, since the bar draws it as an image
const MARK = 'ui/assets/glyph.svg'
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
  const suggests = suggestsFor(await rulesOf($), await readPolicy($, root))
  await updateWork($, x => ({ ...x, root, suggests, icon }))
}

// The bar's mark
export async function barIcon($) {
  return (await readWork($)).icon
}

// The lanes of the files the work has changed, by their globs alone, read when a turn ends
export async function refreshTouched($) {
  const { root, project } = await rootOf($)
  let files = []
  try {
    const out = await $.process.run(['git', '--no-optional-locks', 'status', '--porcelain', '-z', '--untracked-files=all'], { cwd: root })
    if (out.exitCode === 0) files = changedPaths(out.stdout)
  } catch {
    return
  }
  const r = await rulesOf($)
  const touched = []
  for (const rel of files) for (const lane of lanesOf(r, rel, project).lanes) if (!touched.includes(lane)) touched.push(lane)
  await updateWork($, w => ({ ...w, touched }))
}

// The lanes this work is in: the lanes of what it has touched
export async function workLanes($) {
  return (await readWork($)).touched
}

// The checks the work calls for, as steps, leaving out any the line already has. Read when the line
// reaches its Passes check, so they are what the finished work called for. The passes are the ones
// the status line shows, so a pass already run stays off; the lanes' other suggestions, such as a
// montage, come after them. With no person at the session nothing tracks passes, so the lanes
// suggest those too
// A pass no toolkit has a move for, run by its own command
function passMove(passes, id) {
  const i = passes ? passes.ids.indexOf(id) : -1
  return i < 0 ? null : { label: `${id[0].toUpperCase()}${id.slice(1)} pass`, text: `/${passes.due[i]}` }
}

// The passes due for the work as it stands, each with why: the status line's, then each touched
// lane's suggestions. The page offers them in the gap where they're due
export async function dueHere($) {
  const w = await readWork($)
  const r = await rulesOf($)
  const label = id => r.lanes.find(l => l.id === id)?.label || id
  const out = []
  const passes = await passesNow($)
  for (const id of passes?.ids || []) out.push({ id, why: 'Due' })
  for (const lane of w.touched || []) {
    for (const id of w.suggests?.[lane] || []) if (!out.some(d => d.id === id)) out.push({ id, why: `Due · ${label(lane)} changed` })
  }
  return out
}

export async function suggestedSteps($) {
  await refreshTouched($)
  const w = await readWork($)
  const fromLanes = suggested(w.suggests, await workLanes($))
  const passes = await passesNow($)
  const ids = passes ? [...passes.ids, ...fromLanes.filter(id => !passes.all.has(id))] : fromLanes
  const kits = await readKits($)
  const have = new Set((await readLine($)).steps.filter(s => !s.piece && s.state !== 'skipped').map(s => s.text))
  const out = []
  for (const id of ids) {
    const move = kits.map(k => k.moves.find(m => m.id === id)).find(Boolean) || passMove(passes, id)
    if (!move || have.has(move.text)) continue
    have.add(move.text)
    const step = stepFromMove(move)
    if (step) out.push(step)
  }
  return out
}
