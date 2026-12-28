// The app server on its own, under `node --test tests/`: it is plain Node, so it is tested as the
// mod runs it, a child on pipes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer, request } from 'node:http'
import { fileURLToPath } from 'node:url'

const SERVER = fileURLToPath(new URL('../ui/server.mjs', import.meta.url))
const TOKEN = 'a'.repeat(48)

function start(token = TOKEN, extra = []) {
  const child = spawn(process.execPath, [SERVER, ...(token === null ? [] : ['--token', token]), ...extra], { stdio: ['ignore', 'pipe', 'pipe'] })
  const lines = []
  const waiters = []
  let pending = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', chunk => {
    pending += chunk
    let cut
    while ((cut = pending.indexOf('\n')) >= 0) {
      const line = JSON.parse(pending.slice(0, cut))
      pending = pending.slice(cut + 1)
      lines.push(line)
      waiters.splice(0).forEach(w => w())
    }
  })
  const next = type =>
    new Promise(resolve => {
      const look = () => {
        const at = lines.findIndex(l => l.type === type)
        if (at < 0) return waiters.push(look)
        resolve(lines.splice(at, 1)[0])
      }
      look()
    })
  const exited = new Promise(resolve => child.on('exit', code => resolve(code)))
  return { child, next, exited }
}

function call(port, path, { method = 'GET', headers = {}, body, host } = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers: { host: host || `127.0.0.1:${port}`, ...headers } }, res => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', c => (text += c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }))
    })
    req.on('error', reject)
    if (body) req.write(body)
    req.end()
  })
}

test('Refuses to start without a real token', async () => {
  const { exited } = start('short')
  assert.equal(await exited, 2)
})

test('Started with no token, the server makes its own and says it only on the ready line', async t => {
  const { child, next } = start(null)
  t.after(() => child.kill())
  const ready = await next('ready')
  assert.match(ready.token, /^[0-9a-f]{48}$/)
  assert.ok(!child.spawnargs.some(a => a.includes(ready.token)))
  const res = await call(ready.port, `/checks?t=${ready.token}`)
  assert.equal(res.status, 302)
})

test('Serves the pages and assets, and nothing outside them', async t => {
  const { child, next } = start()
  t.after(() => child.kill())
  const { port } = await next('ready')
  for (const page of ['/', '/checks', '/montage', '/toolkits', '/steps']) {
    const res = await call(port, page)
    assert.equal(res.status, 200)
    assert.match(res.text, /<title>Trellis<\/title>/)
    assert.match(res.headers['content-security-policy'], /default-src 'self'/)
  }
  assert.equal((await call(port, '/assets/trellis.css')).status, 200)
  assert.equal((await call(port, '/assets/app.js')).headers['content-type'], 'text/javascript; charset=utf-8')
  assert.equal((await call(port, '/assets/..%2Fserver.mjs')).status, 404)
  // The URL parser folds the dots away first, so this lands on /server.mjs, which isn't served either
  assert.equal((await call(port, '/assets/../server.mjs')).status, 404)
  assert.equal((await call(port, '/nope')).status, 404)
})

test('A page opened with the token trades it for a cookie and drops it from the URL', async t => {
  const { child, next } = start()
  t.after(() => child.kill())
  const { port } = await next('ready')
  assert.equal((await call(port, '/checks?t=wrong')).status, 403)
  const res = await call(port, `/montage?t=${TOKEN}`)
  assert.equal(res.status, 302)
  assert.equal(res.headers.location, '/montage')
  const [cookie] = res.headers['set-cookie']
  assert.match(cookie, new RegExp(`^trellis-${port}=${TOKEN}; HttpOnly; SameSite=Strict; Path=/$`))
})

test('Only answers to its own host name', async t => {
  const { child, next } = start()
  t.after(() => child.kill())
  const { port } = await next('ready')
  assert.equal((await call(port, '/checks', { host: 'evil.example:80' })).status, 421)
  assert.equal((await call(port, '/checks', { host: `localhost:${port}` })).status, 200)
})

const page = port => ({ cookie: `trellis-${port}=${TOKEN}`, 'x-trellis': 'page' })

test('A press wants the cookie and the page header, never a token in the URL', async t => {
  const { child, next } = start()
  t.after(() => child.kill())
  const { port } = await next('ready')
  const body = '{"type":"done"}'
  assert.equal((await call(port, '/api/act', { method: 'POST', body })).status, 403)
  assert.equal((await call(port, `/api/act?t=${TOKEN}`, { method: 'POST', body })).status, 403)
  assert.equal((await call(port, '/api/act', { method: 'POST', headers: { cookie: `trellis-${port}=${TOKEN}` }, body })).status, 403)
  assert.equal((await call(port, '/api/act', { method: 'POST', headers: { cookie: `trellis-${port}=wrong`, 'x-trellis': 'page' }, body })).status, 403)
  assert.equal((await call(port, '/api/act', { method: 'POST', headers: { cookie: `trellis-1=${TOKEN}`, 'x-trellis': 'page' }, body })).status, 403)
  // The mod's header token is for state, not presses
  assert.equal((await call(port, '/api/act', { method: 'POST', headers: { 'x-trellis-token': TOKEN }, body })).status, 403)
})

test('A press goes to the mod as an act line', async t => {
  const { child, next } = start()
  t.after(() => child.kill())
  const { port } = await next('ready')
  const res = await call(port, '/api/act', { method: 'POST', headers: { ...page(port), 'content-type': 'application/json' }, body: '{"type":"add","text":"Run lint"}' })
  assert.equal(res.status, 204)
  assert.deepEqual((await next('act')).act, { type: 'add', text: 'Run lint' })
  assert.equal((await call(port, '/api/act', { method: 'POST', headers: page(port), body: '{nope' })).status, 400)
  assert.equal((await call(port, '/api/act', { method: 'POST', headers: page(port), body: '{"x":1}' })).status, 400)
})

test('A request nobody could mean is refused, and the page stays up', async t => {
  const { child, next } = start()
  t.after(() => child.kill())
  const { port } = await next('ready')
  assert.equal((await call(port, '//')).status, 400)
  assert.equal((await call(port, '/nowhere')).status, 404)
})

test('A poll answers with the newest state, or waits for the next one', async t => {
  const { child, next } = start()
  t.after(() => child.kill())
  const { port } = await next('ready')
  const state = n => call(port, '/api/state', { method: 'POST', headers: { 'x-trellis-token': TOKEN }, body: JSON.stringify({ n }) })
  const poll = after => call(port, `/api/poll?after=${after}`, { headers: { cookie: `trellis-${port}=${TOKEN}` } })
  assert.equal((await call(port, '/api/state', { method: 'POST', body: '{"n":0}' })).status, 403)
  assert.equal((await call(port, '/api/state', { method: 'POST', headers: page(port), body: '{"n":0}' })).status, 403)
  assert.equal((await call(port, `/api/poll?t=${TOKEN}`)).status, 403)
  assert.equal((await state(1)).status, 204)

  const first = await poll(0)
  const { build, ...said } = JSON.parse(first.text)
  assert.match(build, /^[0-9a-f]{12}$/)
  assert.deepEqual(said, { rev: 1, state: { n: 1 } })

  // Caught up: the poll holds until the next state lands
  const waiting = poll(1)
  await new Promise(r => setTimeout(r, 50))
  await state(2)
  assert.deepEqual(JSON.parse((await waiting).text), { rev: 2, build, state: { n: 2 } })
})

test('A question waits for the mod\'s answer, and only the mod can answer it', async t => {
  const { child, next } = start()
  t.after(() => child.kill())
  const { port } = await next('ready')
  const reply = body => call(port, '/api/reply', { method: 'POST', headers: { 'x-trellis-token': TOKEN }, body: JSON.stringify(body) })
  assert.equal((await call(port, '/api/ask', { method: 'POST', body: '{"type":"kitFile"}' })).status, 403)
  assert.equal((await call(port, '/api/ask', { method: 'POST', headers: page(port), body: '{"nope":1}' })).status, 400)

  const pending = call(port, '/api/ask', { method: 'POST', headers: page(port), body: '{"type":"kitFile","kit":"code"}' })
  const { id, ask } = await next('ask')
  assert.deepEqual(ask, { type: 'kitFile', kit: 'code' })
  assert.equal((await call(port, '/api/reply', { method: 'POST', headers: page(port), body: JSON.stringify({ id, ok: true, value: 1 }) })).status, 403)
  assert.equal((await reply({ id, ok: true, value: { text: '{}' } })).status, 204)
  assert.deepEqual(JSON.parse((await pending).text), { ok: true, value: { text: '{}' } })
  assert.equal((await reply({ id, ok: true, value: 2 })).status, 410)

  const failing = call(port, '/api/ask', { method: 'POST', headers: page(port), body: '{"type":"kitFile"}' })
  const second = await next('ask')
  await reply({ id: second.id, ok: false, error: 'That toolkit is gone' })
  assert.deepEqual(JSON.parse((await failing).text), { ok: false, error: 'That toolkit is gone' })
})

test('Exits once the process that started it is gone', async () => {
  const parent = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 400)'])
  const { next, exited } = start(TOKEN, ['--parent', String(parent.pid)])
  await next('ready')
  assert.equal(await exited, 0)
})

test('A server started after a reload answers the page the last one opened', async t => {
  const run = door => {
    const child = spawn(process.execPath, [SERVER, '--door'], { stdio: ['pipe', 'pipe', 'inherit'] })
    child.stdin.end(JSON.stringify(door))
    t.after(() => child.kill())
    return { child, ready: new Promise(resolve => child.stdout.once('data', d => resolve(JSON.parse(String(d).split('\n')[0])))) }
  }
  const first = run(null)
  const door = await first.ready
  const second = run({ port: door.port, token: door.token })
  setTimeout(() => first.child.kill(), 250)
  const again = await second.ready
  assert.deepEqual([again.port, again.token], [door.port, door.token])
  const cookie = `trellis-${door.port}=${door.token}`
  assert.equal((await call(again.port, '/api/act', { method: 'POST', headers: { cookie, 'x-trellis': 'page' }, body: '{"type":"refresh"}' })).status, 204)
  // Nonsense on stdin is a fresh start
  assert.match((await run({ port: 'x', token: '../' }).ready).token, /^[0-9a-f]{48}$/)
})

test('A server that can\'t have its old port back never uses the old token', async t => {
  const squatter = createServer(() => undefined)
  await new Promise(resolve => squatter.listen(0, '127.0.0.1', resolve))
  t.after(() => squatter.close())
  const old = { port: squatter.address().port, token: 'a'.repeat(48) }
  const child = spawn(process.execPath, [SERVER, '--door'], { stdio: ['pipe', 'pipe', 'inherit'] })
  child.stdin.end(JSON.stringify(old))
  t.after(() => child.kill())
  const ready = await new Promise(resolve => child.stdout.once('data', d => resolve(JSON.parse(String(d).split('\n')[0]))))
  assert.notEqual(ready.port, old.port)
  assert.notEqual(ready.token, old.token)
  assert.equal((await call(ready.port, `/checks?t=${old.token}`)).status, 403)
})
