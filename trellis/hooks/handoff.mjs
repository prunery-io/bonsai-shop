// The handoff: what a session writes down so another one can pick its work up. Claude says what only it
// knows, and the folder, the branch, the changed files and the line are filled in here.

import { noteHandoff } from './pergola.mjs'
import { changedPaths } from './lanes.mjs'
import { readLine } from './state.mjs'
import { handoffName, handoffText } from './words.mjs'

const KEEP_MS = 60 * 86_400_000
const OURS = /^\d{4}-\d\d-\d\dT[\w-]+\.md$/
const NEEDED = ['title', 'problem', 'stands', 'next']

export const HANDOFF_TOOL = {
  name: 'handoff',
  description: 'Saves a handoff so another session can pick this work up cold. Use it when you stop for any reason: stuck, waiting, low on context, or asked to. Write for someone who was not here. Trellis adds the folder, branch, changed files and where the line stands.',
  inputSchema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'The work in a few words' },
      problem: { type: 'string', description: 'Why this work exists' },
      win: { type: 'string', description: 'What has to be true for it to be done' },
      stands: { type: 'string', description: 'Where it stands, and what the person already decided or okayed' },
      tried: { type: 'string', description: 'What did not work, and why' },
      bites: { type: 'string', description: 'What will trip up the next one' },
      next: { type: 'string', description: 'The next move' },
    },
    required: NEEDED,
  },
}

async function git($, root, args) {
  try {
    const out = await $.process.run(['git', '--no-optional-locks', ...args], { cwd: root })
    return out.exitCode === 0 ? out.stdout : ''
  } catch {
    return ''
  }
}

// Handoffs nobody could still be picking up. Only files named the way this names them are looked at
async function dropOld($, shelf, now) {
  for (const f of await $.fs.list(shelf)) {
    if (f.kind === 'file' && OURS.test(f.name) && now - Date.parse(f.name.slice(0, 10)) > KEEP_MS) await $.fs.remove(`${shelf}/${f.name}`)
  }
}

export async function handoffTool($, e) {
  // A blank one would send the next session digging for what this one knows
  const missing = NEEDED.filter(k => !String(e[k] ?? '').trim())
  if (missing.length) throw new Error(`it needs ${missing.join(', ')}`)
  const root = await $.session.root()
  const line = await readLine($)
  const [branch, status] = await Promise.all([
    git($, root, ['branch', '--show-current']),
    git($, root, ['status', '--porcelain', '-z', '--untracked-files=all']),
  ])
  const at = new Date(await $.clock.now()).toISOString()
  const text = handoffText(e, {
    title: e.title, root, branch: branch.trim(), files: changedPaths(status), at: at.slice(0, 16).replace('T', ' ') + ' UTC',
    steps: line.steps.map(s => `${s.label} (${s.verdict?.found ? 'found something' : s.state})`),
  })
  const home = (await $.env.get('HOME')) || (await $.env.get('USERPROFILE'))
  const folder = root.split(/[\\/]/).filter(Boolean).pop() || 'work'
  const shelf = `${home}/.claude/trellis/handoffs`
  const path = `${shelf}/${handoffName({ folder, branch: branch.trim(), at, session: await $.session.id() })}`
  await $.fs.write(path, text)
  await dropOld($, shelf, Date.parse(at)).catch(err => $.ui.log(`Trellis: old handoffs: ${err.message}`, { to: 'debug' }))
  await noteHandoff($, path).catch(err => $.ui.log(`Trellis: handoff: ${err.message}`, { to: 'debug' }))
  return `Handed off in ${path}. To pick it up, a session reads that file.`
}
