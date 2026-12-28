// Where the work is. A session opened in one folder can do its work in another: a worktree, or a different
// repo. The checks and the commit have to run where the work is, and nowhere else.
//
// Every edit and command is noted against the checkout it was in while the work is open. Before the first
// check runs, the line settles on the checkout the work changed. With more than one, `byWork` says which.
// While a check runs, an edit or a command in any other checkout is refused.

import { byWork, isInside, isSame, isTrial, resolvePath, shellPaths, shortNames, statusOf } from './folders.mjs'
import { homeOf } from './kit-files.mjs'
import { current, isPipeline, openProblems, passedByIn, startFixing } from './line.mjs'
import { checkoutOf, forgetCheckouts, homeOfSession, rootOf } from './repo.mjs'
import { BLANK_PLACE, readLine, readPlace, updateLine, updatePlace } from './state.mjs'

export const EDITS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']
export const SHELLS = ['Bash', 'PowerShell']
// A command that can make a checkout and work in it at once
const MAKES = /\bworktree\s+add\b|\bclone\b/
// A command that can change which checkout a folder belongs to
const REMAKES = /\bworktree\b|\bclone\b|\bgit\s+init\b/
// The most changed files whose times are read
const FILES_MAX = 300
// The line waits on these looks, so a git that hangs can't hold it
const STATUS_MS = 15_000
// How far back a checkout's own history is read, and the entries in it that made a commit. The rest only moved to
// one that was already there, as a pull or a switch of branch does
const MOVES_MAX = 200
const MAKES_COMMIT = /^(commit|cherry-pick|revert|am|rebase|merge(?!.*fast-forward))/i

const fileOf = e => e.file_path ?? e.notebook_path
const quoted = path => `'${path.replace(/'/g, "'\\''")}'`

// ---------- what a checkout looks like ----------

// FNV-1a, since only whether it's the same matters
function hash(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return `${(h >>> 0).toString(36)}-${text.length.toString(36)}`
}

async function statusIn($, root) {
  return $.process.run(['git', '--no-optional-locks', 'status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all'], { cwd: root, timeoutMs: STATUS_MS })
}

// The commit, and a mark for the changed files and when each last changed. Staging one doesn't change it. Null when git can't say
async function look($, root) {
  try {
    const out = await statusIn($, root)
    if (out.exitCode !== 0) return null
    const { head, files } = statusOf(out.stdout)
    const times = await Promise.all(files.slice(0, FILES_MAX).map(f => $.fs.stat(`${root}/${f}`).then(s => `${s.mtimeMs}:${s.size}`, () => 'gone')))
    return { head, isClean: !files.length, mark: hash(files.map((f, i) => `${f} ${times[i] ?? ''}`).sort().join('\n')) }
  } catch {
    return null
  }
}

// Whether everything committed here is on the remote. A commit put on top of newer ones is a new commit there, and
// keeps its author's time and its subject
export async function isPushed($) {
  const { root } = await rootOf($)
  const commits = async range => {
    const out = await $.process.run(['git', '--no-optional-locks', 'log', '-n', String(MOVES_MAX), '--format=%at %s', range], { cwd: root, timeoutMs: STATUS_MS }).catch(() => null)
    return out?.exitCode === 0 ? out.stdout.split('\n').filter(Boolean) : null
  }
  const [here, there] = [await commits('@{upstream}..HEAD'), await commits('HEAD..@{upstream}')]
  return !!here && !!there && here.every(c => there.includes(c))
}

// How the code in the work's checkout looks right now, or null when git can't say
export async function lookNow($) {
  return look($, (await rootOf($)).root)
}

// Whether a commit was made in a checkout since it was at `from`, or ever, without one. True when git can't say how
// it got here from there
async function hasCommitted($, root, from = '') {
  const out = await $.process.run(['git', '--no-optional-locks', 'log', '-g', '-n', String(MOVES_MAX), '--format=%H %gs', 'HEAD'], { cwd: root }).catch(() => null)
  const moves = (out?.exitCode === 0 ? out.stdout.split('\n') : []).filter(l => /^[0-9a-f]{40,} /.test(l))
  const at = from ? moves.findIndex(l => l.startsWith(`${from} `)) : moves.length
  return at < 0 || moves.slice(0, at).some(l => MAKES_COMMIT.test(l.slice(l.indexOf(' ') + 1)))
}

// ---------- while the work is open ----------

// The work, and the moves before it. What a check changes is never what decides where it runs
const isOpen = line => line.phase !== 'checks' || !!current(line)?.before

// Notes a checkout the first time the work is in it. `isMade` is one a command made: it had no look of its
// own from before, so anything in it that isn't committed is the work's
async function note($, at, isMade = false) {
  const { seen, isSettled } = await readPlace($)
  if (!isSettled && seen[at.root]) return
  const was = await look($, at.root)
  // The command that made it can have committed in it already
  const head = was && !(isMade && (await hasCommitted($, at.root))) ? was.head : ''
  await updatePlace($, p => {
    // The line settled on an earlier round of work, and this starts the next one
    const open = p.isSettled ? { ...BLANK_PLACE, root: p.root } : p
    if (open.seen[at.root]) return open
    return { ...open, seen: { ...open.seen, [at.root]: { main: at.main, mark: isMade ? null : was?.mark ?? '', head, ran: false, edited: [] } } }
  })
}
async function mark($, root, change) {
  await updatePlace($, p => (p.seen[root] ? { ...p, seen: { ...p.seen, [root]: { ...p.seen[root], ...change(p.seen[root]) } } } : p))
}

async function checkoutsOf($, paths) {
  const found = new Map()
  for (const path of paths) {
    const at = await checkoutOf($, path)
    if (at) found.set(at.root, at)
  }
  return [...found.values()]
}

// A command can edit files too, through a script or a heredoc. One it names that changed while it ran is this
// session's edit, which other sessions changing the same checkout can't be mistaken for. Looked at after the
// command, so nothing waits on git but the settling
const NAME_MIN = 4
const SLACK_MS = 1000
let looking = Promise.resolve()
function lookForEdits($, roots, { command, from, to }, onEdit) {
  looking = looking.then(async () => {
    for (const root of roots) {
      const out = await statusIn($, root)
      const named = out.exitCode === 0 ? statusOf(out.stdout).files.filter(f => f.split('/').pop().length >= NAME_MIN && command.includes(f.split('/').pop())).slice(0, FILES_MAX) : []
      const times = await Promise.all(named.map(f => $.fs.stat(`${root}/${f}`).then(s => s.mtimeMs, () => 0)))
      if (times.some(t => t >= from - SLACK_MS && t <= to + SLACK_MS)) await onEdit(root)
    }
  }).catch(() => undefined)
}
const editedBy = (s, loop) => ({ edited: [...new Set([...s.edited, loop])], edits: (s.edits ?? s.edited.length) + 1 })

// The checks left problems open, and Claude has begun changing code between them
async function watchFixes($, e, next) {
  const from = Date.now()
  const out = await next(e)
  if (!out || out.deny !== undefined || out.isError || out.isReadOnly || !openProblems(await readLine($)).length) return out
  const start = () => updateLine($, l => startFixing(l, from))
  if (!SHELLS.includes(e.tool)) await start()
  else {
    const { dirs, paths } = shellPaths(e.command, await $.session.cwd().catch(() => ''), await homeOf($))
    lookForEdits($, (await checkoutsOf($, [...dirs, ...paths])).map(at => at.root), { command: String(e.command), from, to: Date.now() }, start)
  }
  return out
}

// Runs a tool call, and notes the checkouts it was in and whether it could have changed them
export async function watchPlace($, e, next) {
  const line = await readLine($)
  if (!isOpen(line)) return openProblems(line).length ? watchFixes($, e, next) : next(e)
  const cwd = await $.session.cwd().catch(() => '')
  const isShell = SHELLS.includes(e.tool)
  const said = isShell ? shellPaths(e.command, cwd, await homeOf($)) : null
  const paths = isShell ? [...said.dirs, ...said.paths] : [resolvePath(cwd, fileOf(e) ?? '')]
  const before = await checkoutsOf($, paths)
  for (const at of before) await note($, at)
  const from = Date.now()
  const out = await next(e)
  if (!out || out.deny !== undefined) return out
  if (isShell && REMAKES.test(e.command)) forgetCheckouts()
  if (isShell && MAKES.test(e.command)) {
    for (const at of await checkoutsOf($, paths)) if (!before.some(b => b.root === at.root)) {
      await note($, at, true)
      before.push(at)
    }
  }
  if (isShell && out.isReadOnly) return out
  const loop = e.agentId ?? ''
  for (const at of before) await mark($, at.root, s => (isShell ? { ran: true, runs: (s.runs ?? 0) + 1 } : out.isError ? {} : editedBy(s, loop)))
  if (isShell) lookForEdits($, before.map(at => at.root), { command: String(e.command), from, to: Date.now() }, root => mark($, root, s => editedBy(s, loop)))
  return out
}

// ---------- before the checks ----------

// The checkouts the work changed. One git can't answer for counts, since it might have
async function changed($) {
  const out = []
  for (const [root, s] of Object.entries((await readPlace($)).seen)) {
    if (!s.ran && !s.edited.length) continue
    // A worktree that's been taken away has nothing left to check
    if ((await $.fs.stat(root).catch(() => null))?.kind !== 'dir') continue
    const now = await look($, root)
    const hasEdits = now && (s.mark === null ? !now.isClean : now.mark !== s.mark)
    if (!now || hasEdits || (now.head !== s.head && (!s.head || (await hasCommitted($, root, s.head))))) out.push(root)
  }
  return out
}

// The moves before the work are over, and what they did isn't the work. One that made a checkout, or already
// did some of the work in another, says where to look if the work leaves nothing behind
export async function startPlace($) {
  const { seen } = await readPlace($)
  const home = (await homeOfSession($)).root
  const roots = await changed($)
  const made = Object.keys(seen).filter(r => seen[r].mark === null)
  const [root, ...more] = (made.length ? made : roots).filter(r => !isSame(r, home))
  await updatePlace($, p => ({ ...BLANK_PLACE, root: root && !more.length ? root : p.root }))
}

// Settles where the checks run
export async function settlePlace($) {
  await looking
  const place = await readPlace($)
  if (place.isSettled) return
  const home = await homeOfSession($)
  const [root, ...rest] = byWork(await changed($), place.seen, home)
  // Work that left nothing behind stays where the last of it was
  const last = place.root && (await $.fs.stat(place.root).catch(() => null))?.kind === 'dir' ? place.root : home.root
  const at = root ?? last
  // One this session edited too is named under Pick reviews, since nothing checks it
  const others = rest.filter(r => place.seen[r]?.edited.length && !isTrial(r, home))
  if (!isSame(at, home.root)) await updateLine($, l => passedByIn(l, shortNames([at])[0]))
  await updatePlace($, p => ({ ...p, root: at, isSettled: true, others }))
}

// ---------- while a check runs ----------

const wordsFor = root => `The work is in ${root}, which isn't the folder this session opened in. Do this there: start each shell command with cd ${quoted(root)}, and leave every other checkout alone.`

// What Claude is told when the work isn't in the session's own checkout, or nothing
export async function placeWords($) {
  const at = await rootOf($)
  return at.isAway ? wordsFor(at.root) : ''
}

// What a piece's own check is told: the checkout its agent worked in, when it's only been in one
export async function pieceWords($, agentId) {
  const { seen } = await readPlace($)
  const [root, ...more] = Object.entries(seen).filter(([, s]) => s.edited.includes(agentId)).map(([r]) => r)
  if (!root || more.length) return 'Do it in the folder you did the work in, on your changes only.'
  return isSame(root, (await homeOfSession($)).root) ? '' : wordsFor(root)
}

// The checks were settled on the folder the session opened in with none of its edits to go by, and Claude is now
// working in another checkout this session changed. The guess was wrong, so the line follows the work, once
async function followWork($, place, root, home) {
  const chosen = place.seen[place.root]
  const there = place.seen[root]
  if (place.hasMoved || !isSame(place.root, home.root) || chosen?.edits || chosen?.edited.length || !there || isTrial(root, home)) return false
  if (!(await changed($)).some(r => isSame(r, root))) return false
  await updatePlace($, p => ({ ...p, root, hasMoved: true }))
  // What the code looked like was read in the wrong folder
  await updateLine($, l => ({ ...l, base: null, seen: null }))
  return true
}

// Why a tool call can't go ahead while a check runs, or nothing when it can. `turnId` is the turn under way, or
// null just after a reload. The person's own turns between checks go where they like
export async function refusal($, e, turnId) {
  const line = await readLine($)
  // A step that was skipped can still have its turn or its agent going, so the last one sent counts too
  const step = line.phase === 'checks' ? current(line) ?? line.steps.find(s => s.id === line.sent) : null
  if (!step || step.before || isPipeline(step) || (line.theirs && (!turnId || line.theirs === turnId))) return ''
  const place = await readPlace($)
  if (!place.isSettled) return ''
  const home = await homeOfSession($)
  const others = [home.root, ...Object.keys(place.seen)].filter(r => !isSame(r, place.root))
  if (!others.length) return ''
  // Every checkout of a repo the work or the session is in is off limits, seen or not
  const mains = [home.main, ...Object.values(place.seen).map(s => s.main)]
  // The checkout a path is in, when that isn't the work's. Git is asked, since a symlink can name it another way
  const elsewhere = async path => {
    const at = await checkoutOf($, path)
    const root = at?.root ?? (isInside(home.root, path) ? home.root : null)
    if (!root || isSame(root, place.root)) return null
    return others.some(r => isSame(r, root)) || mains.some(m => isSame(m, at?.main ?? root)) ? root : null
  }
  const isGone = (await $.fs.stat(place.root).catch(() => null))?.kind !== 'dir'
  const gone = `The work was in ${place.root}, which is gone. Don't do this anywhere else, and say so when you finish.`
  const cwd = await $.session.cwd().catch(() => home.root)
  if (!SHELLS.includes(e.tool)) {
    const file = resolvePath(cwd, fileOf(e) ?? '')
    const wrong = await elsewhere(file)
    if (!wrong || (await followWork($, place, wrong, home))) return ''
    return `Not edited. ${isGone ? gone : `${step.label} is for the work in ${place.root}, and ${file} is in another checkout. Leave that one alone.`}`
  }
  const { dirs, writes } = shellPaths(e.command, cwd, await homeOf($))
  for (const dir of dirs) {
    const wrong = await elsewhere(dir)
    if (wrong && (await followWork($, place, wrong, home))) return ''
    if (wrong) return `Not run. ${isGone ? gone : `${step.label} is for the work in ${place.root}, and this would run in ${wrong}. Start the command with cd ${quoted(place.root)}.`}`
  }
  for (const file of writes) {
    if (await elsewhere(file)) return `Not run. ${isGone ? gone : `${step.label} is for the work in ${place.root}, and this would change ${file}, which is in another checkout. Leave that one alone.`}`
  }
  return ''
}

// ---------- the app ----------

// Where the work is, for the page: only when it's outside the session's own checkout
export async function placeSlice($) {
  const at = await rootOf($)
  return { away: at.isAway ? { name: shortNames([at.root])[0], root: at.root } : null }
}
