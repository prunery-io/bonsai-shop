// What the session left running in the background: commands, agents and workflows, by the id their notice carries. A
// turn that ends with one still out isn't the end of what it was doing. Kept in the view, which outlives a reload
// and ends with the program, as the work itself does.

import { readView, updateView } from './state.mjs'

const JOBS_MAX = 50
export const STARTS_JOBS = ['Agent', 'Workflow']
const idIn = result => result?.backgroundTaskId ?? (result?.status === 'async_launched' ? result.agentId ?? result.taskId : null)

export async function noteJob($, e, out, at) {
  const id = e.agentId === undefined && out?.deny === undefined ? idIn(out?.result) : null
  if (id) await updateView($, v => ({ ...v, jobs: Object.fromEntries([...Object.entries(v.jobs ?? {}), [id, at]].slice(-JOBS_MAX)) }))
}

// Takes off the ones `isOver` picks, and answers whether that was the last of them
async function drop($, isOver) {
  const { jobs = {} } = await readView($)
  if (Object.keys(jobs).some(isOver)) await updateView($, v => ({ ...v, jobs: Object.fromEntries(Object.entries(v.jobs ?? {}).filter(([id]) => !isOver(id))) }))
  return !Object.keys((await readView($)).jobs ?? {}).length
}
export async function jobsBack($, notice) {
  return drop($, id => String(notice).includes(`<task-id>${id}</task-id>`))
}
// One that was stopped sends no notice
export async function jobStopped($, e) {
  return drop($, id => id === e.task_id || id === e.shell_id)
}

// Whether one started since then is still out. One from before, such as a server left up, says nothing about it
export async function hasJobSince($, at) {
  return Object.values((await readView($)).jobs ?? {}).some(t => t >= at)
}
