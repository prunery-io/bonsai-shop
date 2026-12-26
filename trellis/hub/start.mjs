// Makes sure one hub is running on this computer and prints where it is, as one JSON line.
//
// Any session can run this at any time. The hub is its own process, so it outlives the session that
// started it, and a lock file keeps two sessions from starting two. A hub from an older version of
// the plugin is asked to stop first; a newer one is left alone.
import { spawn } from 'node:child_process'
import { open, mkdir, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HOME, HUB_FILE, newer, readJson, versionHere } from './home.mjs'

const LOCK = join(HOME, 'hub.lock')
const LOCK_STALE_MS = 15_000
const WAIT_MS = 10_000
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function health() {
  const hub = await readJson(HUB_FILE)
  if (!hub?.port || !hub.token) return null
  try {
    const res = await fetch(`http://127.0.0.1:${hub.port}/health`, { headers: { 'x-trellis-pergola': hub.token }, signal: AbortSignal.timeout(2000) })
    return res.ok ? { ...hub, version: (await res.json()).version } : null
  } catch {
    return null
  }
}

async function lock() {
  try {
    await (await open(LOCK, 'wx')).close()
    return true
  } catch {
    const held = await stat(LOCK).catch(() => null)
    if (held && Date.now() - held.mtimeMs > LOCK_STALE_MS) await unlink(LOCK).catch(() => undefined)
    return false
  }
}

async function ensure() {
  await mkdir(HOME, { recursive: true, mode: 0o700 })
  const mine = await versionHere()
  const until = Date.now() + WAIT_MS
  while (Date.now() < until) {
    const hub = await health()
    if (hub && !newer(mine, hub.version)) return hub
    if (!(await lock())) {
      await sleep(150)
      continue
    }
    try {
      const again = await health()
      if (again && !newer(mine, again.version)) return again
      if (again) {
        await fetch(`http://127.0.0.1:${again.port}/quit`, { method: 'POST', headers: { 'x-trellis-pergola': again.token } }).catch(() => undefined)
        while ((await health()) && Date.now() < until) await sleep(100)
      }
      spawn(process.execPath, [fileURLToPath(new URL('./server.mjs', import.meta.url))], { detached: true, stdio: 'ignore', windowsHide: true, cwd: HOME }).unref()
      while (Date.now() < until) {
        const up = await health()
        if (up) return up
        await sleep(100)
      }
    } finally {
      await unlink(LOCK).catch(() => undefined)
    }
  }
  throw new Error('the pergola did not start')
}

ensure().then(
  hub => process.stdout.write(`${JSON.stringify({ port: hub.port, token: hub.token })}\n`),
  err => {
    process.stderr.write(`${err.message}\n`)
    process.exit(1)
  },
)
