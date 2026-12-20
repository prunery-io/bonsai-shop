#!/usr/bin/env node
// The GPT stitch for the tone skill. The job comes on stdin: `directive:` and `rule:` lines, a `---`
// line, then the text. Sends stitch.md and the job to `codex exec` and prints the stitched text
// alone. Exit 0 printed the text, 3 means codex isn't installed, anything else failed and says why.

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const TIMEOUT_MS = 5 * 60 * 1000
const MAX_BUFFER = 16 * 1024 * 1024
const NO_CODEX = 3
const RESULT = /<<<TEXT>>>\r?\n([\s\S]*?)\r?\n?<<<END>>>/g
// Codex installs as codex.cmd on Windows, which only a shell runs
const SHELL = process.platform === 'win32'

function fail(message, code = 1) {
  process.stderr.write(`stitch: ${message}\n`)
  process.exit(code)
}

const SPLIT = /^---\s*$/m
const KEYED = /^(directive|rule):\s*(.*)$/

const input = readFileSync(0, 'utf8')
const split = SPLIT.exec(input)
if (!split) fail('the job needs a --- line between its header and the text')
const header = input.slice(0, split.index).split(/\r?\n/).map(l => KEYED.exec(l.trim())).filter(Boolean)
const job = {
  directive: header.find(m => m[1] === 'directive')?.[2] || '',
  rules: header.filter(m => m[1] === 'rule').map(m => m[2]).filter(Boolean),
}
const text = input.slice(split.index + split[0].length).trim()
if (!text) fail('the job has no text')

const version = spawnSync('codex', ['--version'], { shell: SHELL, encoding: 'utf8' })
if (version.error || version.status !== 0) fail("codex isn't installed", NO_CODEX)

const rules = (Array.isArray(job.rules) ? job.rules : []).map(r => `- ${r}`).join('\n')
const payload = [
  readFileSync(join(HERE, 'stitch.md'), 'utf8').trim(),
  '',
  `Stitching directive: ${String(job.directive || '').trim() || 'the default above'}`,
  rules ? `Rules:\n${rules}` : '',
  '',
  '<<<TEXT>>>',
  text,
  '<<<END>>>',
].join('\n')

const run = spawnSync('codex', ['exec', '--ephemeral', '--skip-git-repo-check', '--sandbox', 'read-only', '-'], {
  input: payload, shell: SHELL, encoding: 'utf8', timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER,
})
if (run.error) fail(run.error.code === 'ETIMEDOUT' ? 'codex took longer than five minutes' : run.error.message)
if (run.status !== 0) fail(`codex exited ${run.status}: ${String(run.stderr || '').trim().split('\n').slice(-3).join(' ')}`)
// The payload's own markers can echo back; the stitched text is the last block
const blocks = [...String(run.stdout).matchAll(RESULT)].map(m => m[1].trim()).filter(b => b && b !== '...the complete edited text...')
if (!blocks.length) fail('codex answered without the text markers')
process.stdout.write(`${blocks[blocks.length - 1]}\n`)
