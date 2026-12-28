// The Pipeline check: waits for the checks a push started on the repo's host. Code does the waiting, so
// it costs no tokens, and Claude hears about it only when something failed.

import { advance } from './checks.mjs'
import { publish } from './app.mjs'
import { current, isPipeline, patchStep, pause } from './line.mjs'
import { rootOf } from './repo.mjs'
import { readLine, updateLine } from './state.mjs'
import { FAILED, NONE, PASSED, PENDING, fromGithub, fromGitlab, pipelineNote } from './pipeline-reports.mjs'

const LOOK_MS = 20_000
// How long a push has to start anything before it's called missing
const START_MS = 4 * 60_000
const ASK_MS = 30_000
// A host that can't be reached is asked again, up to this many times in a row
const MISSES_MAX = 6
// Marks the step as running with no turn of its own, so a message typed meanwhile is never taken for it
const NO_TURN = 'pipeline'

// The wait under way, by a number of its own: one that's been replaced or let go stops at its next look
let waits = 0
let watching = 0

async function out($, root, argv) {
  const ran = await $.process.run(argv, { cwd: root, timeoutMs: ASK_MS })
  if (ran.exitCode !== 0) throw new Error((ran.stderr || ran.stdout).trim().split('\n')[0].slice(0, 200) || `${argv[0]} failed`)
  return ran.stdout
}
async function json($, root, argv) {
  return JSON.parse((await out($, root, argv)) || 'null')
}

async function hostOf($, root) {
  const url = await out($, root, ['git', '--no-optional-locks', 'remote', 'get-url', 'origin'])
  return /github/i.test(url) ? 'github' : 'gitlab'
}

// Every page of a GitHub list, as the pages it came in
async function pages($, root, path) {
  return json($, root, ['gh', 'api', '--paginate', '--slurp', path])
}

async function askGithub($, { root, sha }) {
  const [checks, status, runs] = await Promise.all([
    pages($, root, `repos/{owner}/{repo}/commits/${sha}/check-runs?per_page=100`),
    json($, root, ['gh', 'api', `repos/{owner}/{repo}/commits/${sha}/status?per_page=100`]),
    // A workflow shows up here before its jobs do. A repo without Actions, or a token that can't see
    // them, still has its checks
    json($, root, ['gh', 'api', `repos/{owner}/{repo}/actions/runs?head_sha=${sha}&per_page=100`]).catch(() => null),
  ])
  return fromGithub(checks, status, runs)
}

async function askGitlab($, { root, sha, branch }) {
  let [last] = (await json($, root, ['glab', 'api', `projects/:id/pipelines?sha=${sha}&per_page=1`])) || []
  if (!last) {
    // A merge request's pipeline can run on the merged result, a commit of its own with this one as a parent
    const [mr] = (await json($, root, ['glab', 'api', `projects/:id/merge_requests?state=opened&source_branch=${encodeURIComponent(branch)}&per_page=1`])) || []
    const [newest] = mr ? (await json($, root, ['glab', 'api', `projects/:id/merge_requests/${mr.iid}/pipelines?per_page=1`])) || [] : []
    const merged = newest ? await json($, root, ['glab', 'api', `projects/:id/repository/commits/${newest.sha}`]) : null
    if (merged?.parent_ids?.includes(sha)) last = newest
  }
  if (!last) return fromGitlab(null, [])
  const jobs = last.status === 'failed' ? await json($, root, ['glab', 'api', `projects/:id/pipelines/${last.id}/jobs?scope[]=failed&per_page=100`]) : []
  return fromGitlab(last, jobs)
}

async function running($) {
  const step = current(await readLine($))
  return step && isPipeline(step) ? step : null
}

export async function startPipeline($, step) {
  await updateLine($, l => ({ ...patchStep(l, step.id, { state: 'run', turnId: NO_TURN, ended: false, verdict: null, wait: null, sentAt: Date.now() }), go: false, waiting: null, error: null, sent: step.id }))
  void publish($)
  const mine = (watching = ++waits)
  // Off the line's own path: whatever this ends with moves the line, which is still busy starting it
  $.clock.after(0, () => void begin($, step.id, mine))
}

// Picks the wait up again after a reload, on the commit it was waiting for
export async function resumePipeline($) {
  const step = await running($)
  if (!step) return
  const mine = (watching = ++waits)
  $.clock.after(0, () => void (step.wait ? look($, step.id, mine, step.wait, { misses: 0, seen: '' }) : begin($, step.id, mine)))
}

async function begin($, id, mine) {
  let at
  try {
    const { root } = await rootOf($)
    const sha = (await out($, root, ['git', '--no-optional-locks', 'rev-parse', 'HEAD'])).trim()
    const branch = (await out($, root, ['git', '--no-optional-locks', 'branch', '--show-current'])).trim()
    at = { root, sha, branch, host: await hostOf($, root), since: await $.clock.now() }
  } catch (err) {
    return stop($, id, mine, `Couldn't look for the pipeline: ${err.message}`)
  }
  await updateLine($, l => patchStep(l, id, { wait: at }))
  return look($, id, mine, at, { misses: 0, seen: '' })
}

async function look($, id, mine, at, { misses, seen }) {
  // Skipped, marked done, taken off or started again while it waited
  if (watching !== mine || (await running($))?.id !== id) return
  let found
  try {
    found = at.host === 'github' ? await askGithub($, at) : await askGitlab($, at)
    misses = 0
  } catch (err) {
    if (++misses >= MISSES_MAX) return stop($, id, mine, `Couldn't ask about the pipeline: ${err.message}`)
    found = { state: PENDING }
  }
  if (found.state === FAILED) return stop($, id, mine, pipelineNote(found), true)
  // Something can still be on its way right after a push, so a pass has to look the same twice
  if (found.state === PASSED && seen === found.key) return pass($, id, mine)
  if (found.state === NONE && (await $.clock.now()) - at.since >= START_MS) return stop($, id, mine, `Nothing started for ${at.sha.slice(0, 7)}. Is it pushed?`)
  $.clock.after(LOOK_MS, () => void look($, id, mine, at, { misses, seen: found.state === PASSED ? found.key : '' }))
}

// Whether this wait still speaks for the step
async function settles($, id, mine) {
  return watching === mine && (await running($))?.id === id
}

async function pass($, id, mine) {
  if (!(await settles($, id, mine))) return
  watching = 0
  await updateLine($, l => patchStep(l, id, { ended: true, endedBy: 'code', verdict: { found: false, note: '', anyway: false } }))
  await advance($)
}

// The line stops here whatever comes next, since a deploy can follow. Retry looks again at whatever is
// checked out by then, which is the fix once it's pushed
async function stop($, id, mine, note, isFailure = false) {
  if (!(await settles($, id, mine))) return
  watching = 0
  await updateLine($, l => pause(patchStep(l, id, { state: 'failed', turnId: null }), 'failed', note))
  void publish($)
  if (isFailure) await $.prompt.submit({ text: `The pipeline failed. ${note} Read the failed job's log, fix what's wrong and check it here. Then say what you changed. Don't push until the person okays it. Once it's pushed, Retry on the line looks again.` })
}
