// A pretend session over real folders and real git. The tests of where the work is run on it.
// The engine's state is a map here. The files and the shell are the machine's own.
import { registerHooks } from 'node:module'
import { execFile } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const STATE = `
export const atom = (at, first) => ({ key: at.key, first })
export const read = async ($, a) => ($.store.has(a.key) ? $.store.get(a.key) : a.first)
export const update = async ($, a, fn) => void $.store.set(a.key, fn(await read($, a)))`
registerHooks({
  resolve: (name, context, next) => (name === 'claude-code' ? { url: `data:text/javascript,${encodeURIComponent(STATE)}`, shortCircuit: true } : next(name, context)),
})
const { refusal, settlePlace, watchPlace } = await import('../hooks/place.mjs')
const { blankLine, makeStep, patchStep, turnStarted, typedByPerson } = await import('../hooks/line.mjs')
const { readPlace, updateLine } = await import('../hooks/state.mjs')

const WHO = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' }
const run = (argv, cwd) =>
  new Promise(done => {
    execFile(argv[0], argv.slice(1), { cwd, env: { ...process.env, ...WHO } }, (err, stdout, stderr) => done({ exitCode: err ? err.code ?? 1 : 0, stdout, stderr }))
  })

export const scratch = () => realpathSync(mkdtempSync(join(tmpdir(), 'trellis-place-')))
export const git = (root, ...argv) => run(['git', ...argv], root)
export async function repo(root) {
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'main.py'), 'one\n')
  writeFileSync(join(root, 'b.py'), 'two\n')
  await git(root, 'init', '-qb', 'main')
  await git(root, 'add', '.')
  await git(root, 'commit', '-qm', 'start')
  return root
}

export function session(root) {
  const at = { cwd: root, turn: 'turn' }
  const $ = {
    store: new Map(),
    process: { run: (argv, how = {}) => run(argv, how.cwd ?? root) },
    fs: {
      stat: async path => {
        const s = statSync(path)
        return { kind: s.isDirectory() ? 'dir' : 'file', size: s.size, mtimeMs: s.mtimeMs }
      },
    },
    env: { get: async name => (name === 'HOME' ? '/home/nobody' : '') },
    ui: { log: () => undefined, toast: () => undefined },
    session: {
      cwd: async () => at.cwd,
      root: async () => root,
      repo: async () => {
        const out = await git(root, 'rev-parse', '--path-format=absolute', '--git-common-dir')
        return out.exitCode ? null : { root: dirname(out.stdout.trim()), name: null }
      },
    },
  }
  // What the tool hooks do: refuse the call, or run it and note where it was
  const call = async (e, tool) => {
    const why = await refusal($, e, at.turn)
    return why ? { deny: why } : watchPlace($, e, tool)
  }
  const full = path => (path.startsWith('/') ? path : join(at.cwd, path))
  return {
    $,
    at,
    sh: (command, more = {}) =>
      call({ tool: 'Bash', command, ...more }, async () => {
        const out = await run(['bash', '-c', `${command}\necho "@@$PWD"`], at.cwd)
        const to = out.stdout.match(/@@(.*)\n$/)?.[1]
        // An agent's cd ends with its command, and the session's own stays
        if (to && !more.agentId) at.cwd = realpathSync(to)
        return { result: out.stdout + out.stderr }
      }),
    edit: (file_path, more = {}) =>
      call({ tool: 'Edit', file_path, ...more }, async () => {
        writeFileSync(full(file_path), `${readFileSync(full(file_path))}x\n`)
        return { result: 'ok' }
      }),
    // A turn starts: the person's, with what they typed, or the check's own
    async turn(id, typed = '') {
      at.turn = id
      await updateLine($, l => turnStarted(typed ? typedByPerson(l, typed) : l, id, typed || 'the check'))
    },
    skip: () => updateLine($, l => patchStep(l, l.sent, { state: 'skipped' })),
    // The checkouts something ran in
    ranIn: async () => Object.entries((await readPlace($)).seen).filter(([, c]) => c.ran).map(([root]) => root).sort(),
    // The work is done: answers where the checks run
    async settle() {
      const step = { ...makeStep({ text: 'Look it over' }), state: 'run' }
      await updateLine($, () => ({ ...blankLine(), phase: 'checks', sent: step.id, steps: [step, makeStep({ text: 'And again' })] }))
      await settlePlace($)
      return (await readPlace($)).root
    },
  }
}
