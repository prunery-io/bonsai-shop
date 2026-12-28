// A push is the surest news a lane has, and git says it better than anybody: the commit's own subject and
// bullets go up as a checkpoint. Only git is asked.

import { shellPaths } from './folders.mjs'
import { homeOf } from './kit-files.mjs'

const PUSHES = /\bgit\b[^\n;&|]*\bpush\b(?![^\n;&|]*--dry-run)/
const BODY_MAX = 5
// The last commit said for each checkout, so pushing it again isn't news
const said = new Map()

// What a shell command shipped, as { subject, points }, or null when it pushed nothing new
export async function shippedBy($, e, out) {
  if (!out || out.deny !== undefined || out.isError || !PUSHES.test(String(e.command))) return null
  const { dirs } = shellPaths(e.command, await $.session.cwd().catch(() => ''), await homeOf($))
  const git = async (cwd, ...args) => {
    const ran = await $.process.run(['git', '--no-optional-locks', ...args], { cwd }).catch(() => null)
    return ran?.exitCode === 0 ? ran.stdout : ''
  }
  // The push runs where the command ended up
  for (const dir of [...dirs].reverse()) {
    // A push that was turned away leaves no remote branch with the commit in it
    const [log, on] = await Promise.all([git(dir, 'log', '-1', '--format=%H%n%B'), git(dir, 'branch', '-r', '--contains', 'HEAD')])
    if (!log || !on.trim()) continue
    const [hash, subject, ...body] = log.split('\n')
    if (said.get(dir) === hash) return null
    said.set(dir, hash)
    return { subject: subject.trim(), points: body.filter(l => /^\s*[-*]\s/.test(l)).map(l => l.replace(/^\s*[-*]\s+/, '')).slice(0, BODY_MAX) }
  }
  return null
}
