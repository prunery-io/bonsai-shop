// What a push sends up, against real git.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { shippedBy } from '../hooks/shipped.mjs'

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'trellis-ship-')))
after(() => rmSync(dir, { recursive: true, force: true }))
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe' }).toString()
const $ = {
  session: { cwd: async () => dir },
  env: { get: async () => dir },
  process: {
    run: async ([cmd, ...args], { cwd }) => {
      try {
        return { exitCode: 0, stdout: execFileSync(cmd, args, { cwd, stdio: 'pipe' }).toString() }
      } catch {
        return { exitCode: 1, stdout: '' }
      }
    },
  },
}

test('A push says its commit once, and a refused push or a dry run says nothing', async () => {
  git(dir, 'init', '-q', '--bare', 'up')
  git(dir, 'clone', '-q', 'up', 'shop')
  const shop = join(dir, 'shop')
  git(shop, 'commit', '-q', '--allow-empty', '-m', 'Refunds land the same day\n\nThey sat for a week.\n\n- The job runs hourly\n- Old ones catch up')
  const ran = (command, out = {}) => shippedBy($, { tool: 'Bash', command: `cd ${shop} && ${command}` }, out)
  assert.equal(await ran('git push'), null, 'nothing reached the remote')
  git(shop, 'push', '-q', 'origin', 'HEAD')
  assert.equal(await ran('git status'), null)
  assert.equal(await ran('git push --dry-run'), null)
  assert.equal(await ran('git push', { isError: true }), null)
  assert.deepEqual(await ran('git push origin HEAD'), { subject: 'Refunds land the same day', points: ['The job runs hourly', 'Old ones catch up'] })
  assert.equal(await ran('git push'), null)
})
