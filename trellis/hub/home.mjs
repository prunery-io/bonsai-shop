// Where the pergola's hub lives on disk, and the small reads and writes both hub programs share.
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

// One folder for the computer, whichever Claude account a session runs on
export const HOME = process.env.TRELLIS_PERGOLA_HOME || join(homedir(), '.claude', 'trellis', 'pergola')
export const HUB_FILE = join(HOME, 'hub.json')
export const BOARD_FILE = join(HOME, 'board.json')

export async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

// Whole or not at all, and readable by this person only
export async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const tmp = `${path}.${randomBytes(4).toString('hex')}.tmp`
  await writeFile(tmp, JSON.stringify(value), { mode: 0o600 })
  await rename(tmp, path)
}

export async function versionHere() {
  const manifest = await readJson(new URL('../.claude-plugin/plugin.json', import.meta.url))
  return String(manifest?.version || '0.0.0')
}

export function newer(a, b) {
  const [x, y] = [a, b].map(v => String(v).split('.').map(n => Number.parseInt(n, 10) || 0))
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}
