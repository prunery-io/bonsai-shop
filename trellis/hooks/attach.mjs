// Posting a montage to its branch's pull request as one comment, through the command line tool the
// person is already signed in with. Attaching again leaves one comment, not two.
//   GitLab  glab: the PDF, and the video or GIF, uploaded to the project
//   GitHub  gh: the video or GIF. gh takes images and videos and no PDFs
// Any other host has no way in from here, and the caller shows the person the file instead

import { plural } from './line.mjs'

const RUN_MS = 60000
const UPLOAD_MS = 300000
const BOUNDARY = 'trellis-montage-boundary'
// The first gh that takes --attach
const GH_MIN = [2, 99]

// Thrown when the host has no way to attach, so the caller can offer the file
export class NoWayIn extends Error {}

// The host and path of a git remote, in ssh, scp or https form. Nothing for a path on disk
export function remoteOf(url) {
  const m = String(url || '').trim().match(/^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/]+@)?([^:/]{2,})(?::\d+)?[:/](.+?)(?:\.git)?\/?$/i)
  return m ? { host: m[1].toLowerCase(), path: m[2] } : null
}

// Which tool a host takes. A self-hosted GitLab can have any name, so an unknown host is asked
// through glab
export function toolFor(host) {
  if (/(^|\.)github\.com$/.test(host)) return 'gh'
  if (/github|bitbucket|dev\.azure|visualstudio|codecommit/.test(host)) return null
  return 'glab'
}

async function run($, argv, root, { missing, timeoutMs = RUN_MS }) {
  let out
  try {
    out = await $.process.run(argv, { cwd: root, timeoutMs })
  } catch {
    throw new Error(missing)
  }
  if (out.exitCode !== 0) throw new Error((out.stderr || out.stdout || `${argv[0]} failed`).trim().split('\n').pop().slice(0, 200))
  return out.stdout
}

async function gitlab($, args, root, timeoutMs) {
  return run($, ['glab', ...args], root, { timeoutMs, missing: 'Attaching needs glab, installed and signed in to GitLab' })
}
async function github($, args, root, timeoutMs) {
  return run($, ['gh', ...args], root, { timeoutMs, missing: 'Attaching needs gh, installed and signed in to GitHub' })
}

const parsed = (text, from) => {
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`${from} answered with something unexpected`)
  }
}

// Text from captions and notes, with no @mention that would ping someone
const quiet = text => String(text || '').replace(/@(?=[\w.-])/g, '@\u200b')
// A line that opens with a slash runs as a GitLab quick action, such as /merge
const inert = line => quiet(line).replace(/^(\s*)\//, '$1\u200b/')

// A line nobody sees, so this montage's comment can be found again even when the answer to posting it
// was lost. Keys count up on each machine, so the time it was made keeps two people's apart
const tagOf = m => `<!-- trellis-montage ${m.key} ${m.at || 0} -->`

const OPENING = '**Montage: '

// The comment: the title and counts, whatever files go inline, then the steps and the QA checklist
export function commentBody(m, files = []) {
  const failed = m.frames.filter(f => !f.ok).length
  const flagged = m.frames.filter(f => f.flag?.on).length
  const counts = [plural(m.frames.length, 'step'), failed && `${failed} failed`, flagged && `${flagged} flagged`].filter(Boolean).join(' · ')
  const steps = m.frames.map((f, i) => `${i + 1}. ${f.ok ? '' : '**Failed:** '}${quiet(f.caption)}${f.flag?.on ? ` (flagged${f.flag.note ? `: ${quiet(f.flag.note)}` : ''})` : ''}`)
  const qa = m.qa ? ['', '**QA checklist**', '', ...String(m.qa).split('\n').map(inert)] : []
  return [`${OPENING}${quiet(m.title)}** · ${counts}`, '', ...files.flatMap(f => [f, '']), ...steps, ...qa, '', tagOf(m)].join('\n')
}

// gh and glab read a branch named like a number as the request with that number
function sameBranch(found, branch, label) {
  if (found !== branch) throw new Error(`Looking up ${branch} found ${label}, which is for another branch`)
}

// Who can open the request: PRIVATE for people let in, PUBLIC for anyone, UNKNOWN when the host didn't say
export const SEEN_BY = { PRIVATE: 'private', PUBLIC: 'public', UNKNOWN: 'unknown' }
function audience(visibility) {
  const said = String(visibility || '').toLowerCase()
  if (said === 'public') return SEEN_BY.PUBLIC
  return said === 'private' || said === 'internal' ? SEEN_BY.PRIVATE : SEEN_BY.UNKNOWN
}

// The branch's pull request, found by the montage's own branch, whichever one is checked out
export async function findRequest($, root, branch) {
  if (!branch) throw new Error('This montage has no branch to attach it to')
  const own = await $.process.run(['git', '--no-optional-locks', 'config', `branch.${branch}.remote`], { cwd: root })
  const name = (own.exitCode === 0 && own.stdout.trim()) || 'origin'
  const url = await $.process.run(['git', '--no-optional-locks', 'remote', 'get-url', name], { cwd: root })
  const remote = url.exitCode === 0 ? remoteOf(url.stdout) : null
  if (!remote) throw new Error('This repo has no remote to attach to')
  const tool = toolFor(remote.host)
  if (!tool) throw new NoWayIn(`Trellis can't attach on ${remote.host}`)
  if (tool === 'gh') {
    const version = /(\d+)\.(\d+)/.exec(await github($, ['--version'], root))
    if (version && (Number(version[1]) - GH_MIN[0] || Number(version[2]) - GH_MIN[1]) < 0) throw new Error(`Attaching needs gh ${GH_MIN.join('.')} or later, and this is ${version[0]}`)
    const pr = parsed(await github($, ['pr', 'view', branch, '--json', 'number,url,headRefName'], root), 'GitHub')
    if (!pr?.number || !pr.url) throw new Error('No pull request for this branch yet')
    sameBranch(pr.headRefName, branch, `PR #${pr.number}`)
    const repo = new URL(pr.url).pathname.split('/').slice(1, 3).join('/')
    const { visibility } = parsed(await github($, ['repo', 'view', repo, '--json', 'visibility'], root), 'GitHub')
    return { tool, repo, number: pr.number, url: pr.url, label: `PR #${pr.number}`, seenBy: audience(visibility) }
  }
  const mr = parsed(await gitlab($, ['mr', 'view', branch, '--output', 'json'], root), 'GitLab')
  if (!mr?.iid || !mr?.project_id) throw new Error('No merge request for this branch yet')
  sameBranch(mr.source_branch, branch, `MR !${mr.iid}`)
  const { visibility } = parsed(await gitlab($, ['api', `projects/${mr.project_id}`], root), 'GitLab')
  return { tool, repo: mr.project_id, number: mr.iid, url: mr.web_url, label: `MR !${mr.iid}`, seenBy: audience(visibility) }
}

// The upload body is built by a small Node script that streams the file, since a video can pass the
// 4 MiB a single write takes
async function upload($, to, file, scratch, root) {
  const body = `${scratch}.upload`
  try {
    const out = await $.process.run(['node', `${$.plugin.root}/ui/multipart.mjs`, file.path, body, file.name, file.type, BOUNDARY], { timeoutMs: RUN_MS })
    if (out.exitCode !== 0 || !(await $.fs.exists(body))) throw new Error(`Couldn't prepare ${file.name} for upload`)
    const up = parsed(await gitlab($, ['api', '--method', 'POST', `projects/${to.repo}/uploads`, '--input', body, '-H', `Content-Type: multipart/form-data; boundary=${BOUNDARY}`], root, UPLOAD_MS), 'GitLab')
    return up.markdown || `[${file.name}](${up.url})`
  } finally {
    await $.fs.remove(body).catch(() => undefined)
  }
}

async function postToGitlab($, m, to, { pdf, moving }, scratch, root, kept, stillOn) {
  const files = []
  for (const file of [moving, pdf]) if (file) files.push(await upload($, to, file, scratch, root))
  await stillOn()
  const body = commentBody(m, files)
  const notes = `projects/${to.repo}/merge_requests/${to.number}/notes`
  const recent = parsed(await gitlab($, ['api', `${notes}?per_page=100&order_by=created_at&sort=desc`], root), 'GitLab')
  const me = nameIn(await gitlab($, ['api', 'user'], root).catch(() => ''))
  const was = mine(m, recent, me)[0] ?? kept
  if (was) {
    try {
      await gitlab($, ['api', '--method', 'PUT', `${notes}/${was}`, '-f', `body=${body}`], root)
      return was
    } catch {
      // The comment was deleted there: post a new one
    }
  }
  return parsed(await gitlab($, ['api', '--method', 'POST', notes, '-f', `body=${body}`], root), 'GitLab').id
}

// The comments this person posted for this montage, newest first. The tag alone proves nothing: a
// quote or a copy of the comment carries it too
const mine = (m, comments, me) =>
  (me && Array.isArray(comments) ? comments : [])
    .filter(c => (c?.user?.login ?? c?.author?.username) === me && String(c.body || '').startsWith(OPENING) && c.body.includes(tagOf(m)))
    .map(c => c.id)

// The signed-in account's name, from what the host answered. Nothing when it didn't say, which leaves
// only the saved comment to replace
function nameIn(answer) {
  try {
    const who = JSON.parse(answer)
    return who.login ?? who.username ?? null
  } catch {
    return null
  }
}

// gh can only edit the person's last comment, which may not be this one, so the new comment goes up
// and then the old one comes down
async function postToGithub($, m, to, { moving }, scratch, root, kept, stillOn) {
  const path = `${scratch}.comment.md`
  const comments = `repos/${to.repo}/issues/${to.number}/comments?per_page=100`
  const me = nameIn(await github($, ['api', 'user'], root).catch(() => ''))
  const before = mine(m, parsed(await github($, ['api', '--paginate', '--slurp', comments], root), 'GitHub').flat(), me)
  const old = new Set([...before, ...(kept ? [kept] : [])])
  await stillOn()
  try {
    await $.fs.write(path, commentBody(m))
    const said = await github($, ['pr', 'comment', to.url, '--body-file', path, ...(moving ? ['--attach', moving.path] : [])], root, UPLOAD_MS)
    for (const id of old) await github($, ['api', '--method', 'DELETE', `repos/${to.repo}/issues/comments/${id}`], root).catch(() => undefined)
    return Number(/#issuecomment-(\d+)/.exec(said)?.[1]) || null
  } finally {
    await $.fs.remove(path).catch(() => undefined)
  }
}

// Posts the montage and answers what to keep, so the next attach finds this comment. `files` is
// { pdf, moving }, each { path, name, type } or null; `scratch` a path to put temporary files beside;
// `stillOn` throws when the person cancelled, and is asked right before anything shows on the request
export async function attach($, m, to, files, scratch, root, stillOn) {
  const same = m.attached && m.attached.tool === to.tool && m.attached.repo === to.repo && m.attached.number === to.number
  const kept = same ? m.attached.comment : null
  const comment = to.tool === 'gh' ? await postToGithub($, m, to, files, scratch, root, kept, stillOn) : await postToGitlab($, m, to, files, scratch, root, kept, stillOn)
  return { tool: to.tool, repo: to.repo, number: to.number, comment, url: to.url, label: to.label }
}
