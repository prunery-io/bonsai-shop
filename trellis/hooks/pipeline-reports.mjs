// What GitHub and GitLab say about a commit's checks, as one answer. Pure.

export const PASSED = 'passed'
export const FAILED = 'failed'
export const PENDING = 'pending'
export const NONE = 'none'
const NAMES_MAX = 5
const NAME_MAX = 80
const URL_MAX = 300

// Whoever wrote the workflow picked these, and they go in front of Claude
const nameOf = name => `"${String(name ?? '').replace(/[\s"]+/g, ' ').trim().slice(0, NAME_MAX)}"`
const linkOf = url => (/^https?:\/\/[^\s"<>]+$/.test(url) && url.length <= URL_MAX ? url : '')

const GOOD = new Set(['success', 'neutral', 'skipped'])

// Check runs come from Actions and apps, in pages. Statuses come from older integrations, and a combined
// status with nothing in it still says pending. A workflow run can be there before any of its checks.
// `key` is what the answer was made of, so two looks can be told apart
export function fromGithub(checkPages, status, workflows) {
  const checks = [checkPages].flat().flatMap(p => p?.check_runs || [])
  const runs = checks.map(r => ({ name: r.name, url: r.html_url, done: r.status === 'completed', good: GOOD.has(r.conclusion) }))
  const older = (status?.statuses || []).map(s => ({ name: s.context, url: s.target_url, done: s.state !== 'pending', good: s.state === 'success' }))
  const all = [...runs, ...older]
  const isWaiting = (workflows?.workflow_runs || []).some(w => w.status !== 'completed')
  if (!all.length) return { state: isWaiting ? PENDING : NONE, failed: [] }
  if (isWaiting || all.some(x => !x.done)) return { state: PENDING, failed: [] }
  const failed = all.filter(x => !x.good)
  // More statuses than one page holds: the combined state has seen them all
  if (!failed.length && older.length && status.state !== 'success') return { state: status.state === 'pending' ? PENDING : FAILED, failed: status.state === 'pending' ? [] : ['A status'], url: '' }
  return { state: failed.length ? FAILED : PASSED, failed: failed.map(f => f.name), url: failed[0]?.url || '', key: `${all.length}` }
}

const GITLAB = { success: PASSED, skipped: PASSED, failed: FAILED, canceled: FAILED }
// A manual pipeline has run everything it runs by itself and waits for a person to press the rest
export function fromGitlab(pipeline, jobs) {
  if (!pipeline) return { state: NONE, failed: [] }
  const state = pipeline.status === 'manual' ? PASSED : GITLAB[pipeline.status] || PENDING
  // A job that's allowed to fail didn't fail the pipeline
  const failed = (jobs || []).filter(j => !j.allow_failure).map(j => j.name)
  return { state, failed: state === FAILED ? (failed.length ? failed : [pipeline.status]) : [], url: pipeline.web_url || '', key: String(pipeline.id ?? '') }
}

export function pipelineNote({ failed = [], url = '' }) {
  const names = failed.slice(0, NAMES_MAX).map(nameOf).join(', ') + (failed.length > NAMES_MAX ? ` and ${failed.length - NAMES_MAX} more` : '')
  const link = linkOf(url)
  return `${names || 'The pipeline'} didn't pass.${link && ` ${link}`}`
}
