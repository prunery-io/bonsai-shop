const fs = require('fs')
const os = require('os')
const path = require('path')

const CLAUDE_DIR = path.join(os.homedir(), '.claude')
const CREDENTIALS_PATH = path.join(CLAUDE_DIR, '.credentials.json')
const CACHE_PATH = path.join(CLAUDE_DIR, 'quota-cache.json')
const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage'
const HOUR_SECONDS = 3600
const MIN_ELAPSED_HOURS = { session: 0.5, weekly_all: 12, weekly_scoped: 12 }
const WINDOW_HOURS = { session: 5, weekly_all: 168, weekly_scoped: 168 }
const AMBER_PERCENT = 75
const RED_PERCENT = 90

const readAccessToken = () => {
  const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, 'utf8'))
  const oauth = credentials.claudeAiOauth
  if (!oauth || typeof oauth.accessToken !== 'string' || oauth.expiresAt <= Date.now()) {
    return null
  }
  return oauth.accessToken
}

const findColor = percent => {
  if (percent >= RED_PERCENT) {
    return 'red'
  }
  return percent >= AMBER_PERCENT ? 'amber' : 'green'
}

const findRunOutAt = ({ kind, percent, resetsAt, now }) => {
  const windowHours = WINDOW_HOURS[kind]
  if (windowHours === undefined || percent <= 0) {
    return null
  }
  const elapsedHours = windowHours - (resetsAt - now) / HOUR_SECONDS
  if (elapsedHours < MIN_ELAPSED_HOURS[kind]) {
    return null
  }
  const runOutAt = now + ((100 - percent) / (percent / elapsedHours)) * HOUR_SECONDS
  return runOutAt < resetsAt ? Math.round(runOutAt) : null
}

const toBucket = (limit, now) => {
  const resetsAt = Math.round(Date.parse(limit.resets_at) / 1000)
  const modelName = limit.scope && limit.scope.model && limit.scope.model.display_name
  return {
    kind: limit.kind,
    label: modelName || limit.kind,
    percent: limit.percent,
    color: findColor(limit.percent),
    resetsAt,
    forecast: { runOutAt: findRunOutAt({ kind: limit.kind, percent: limit.percent, resetsAt, now }) },
  }
}

const writeCache = cache => {
  const temporaryPath = `${CACHE_PATH}.tmp`
  fs.writeFileSync(temporaryPath, JSON.stringify(cache))
  fs.renameSync(temporaryPath, CACHE_PATH)
}

const main = async () => {
  const accessToken = readAccessToken()
  if (accessToken === null) {
    return
  }
  const response = await fetch(USAGE_URL, {
    headers: { Authorization: `Bearer ${accessToken}`, 'anthropic-beta': 'oauth-2025-04-20' },
  })
  if (!response.ok) {
    return
  }
  const usage = await response.json()
  const now = Math.round(Date.now() / 1000)
  const buckets = (usage.limits || []).filter(limit => typeof limit.resets_at === 'string').map(limit => toBucket(limit, now))
  writeCache({ fetchedAt: now, buckets })
}

main().catch(() => process.exit(1))
