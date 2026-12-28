// Which folders a shell command works in, and what git says about a checkout.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byWork, isInside, shellPaths, shortNames, statusOf } from '../hooks/folders.mjs'

const read = command => shellPaths(command, '/home/shop', '/home')

test('A command works in the session folder until it moves', () => {
  assert.deepEqual(read('git status').dirs, ['/home/shop'])
  assert.deepEqual(read('cd /home/orchard && make').dirs, ['/home/orchard'])
  assert.deepEqual(read('cd ../orchard; ls').dirs, ['/home/orchard'])
  assert.deepEqual(read('git -C ~/orchard status').dirs, ['/home/orchard'])
  assert.deepEqual(read('cd -; ls').dirs, ['/home/shop'])
})

test('A folder kept in a variable is followed, quoted or not', () => {
  assert.deepEqual(read('W=/home/orchard; cd $W/src').dirs, ['/home/orchard/src'])
  assert.deepEqual(read('W="/home/my orchard"\ncd "$W" && ls').dirs, ['/home/my orchard'])
  assert.deepEqual(read('cd "$SOMEWHERE"').dirs, ['/home/shop'])
})

test('Each command counts where it runs, and one that touches nothing counts nowhere', () => {
  assert.deepEqual(read('make; cd /home/orchard; make').dirs, ['/home/shop', '/home/orchard'])
  assert.deepEqual(read('(cd /home/orchard && make); make').dirs, ['/home/orchard', '/home/shop'])
  assert.deepEqual(read('pushd ../orchard; make; popd; make').dirs, ['/home/orchard', '/home/shop'])
  assert.deepEqual(read('git -C ../orchard log; git commit -C HEAD').dirs, ['/home/orchard', '/home/shop'])
  assert.deepEqual(read('echo hi; sleep 1').dirs, [])
  assert.deepEqual(read('if [ -d x ]; then cd /home/orchard; make; fi').dirs, ['/home/orchard'])
})

test('Quotes, escapes, comments and heredocs are read as the shell reads them', () => {
  assert.deepEqual(read('cd /home/my\\ orchard && make').dirs, ['/home/my orchard'])
  assert.deepEqual(read('H=/home; cd "$H"/"my orchard" && make').dirs, ['/home/my orchard'])
  assert.deepEqual(read('git commit -m "one\n\ncd /home/orchard && make"').dirs, ['/home/shop'])
  assert.deepEqual(read("# don't\ncd /home/orchard; make").dirs, ['/home/orchard'])
  assert.deepEqual(read("cat > a <<'END'\nit's\ncd /home/orchard > /home/orchard/x\nEND\nmake").writes, ['/home/shop/a'])
  assert.deepEqual(read('cd C:\\code\\orchard; make').dirs, ['C:/code/orchard'])
  assert.deepEqual(read('make 2>&1 >/dev/null').writes, ['/dev/null'])
  assert.deepEqual(read("python3 -c \"open('/home/orchard/a.py')\"").paths, ['/home/orchard/a.py'])
})

test('Files a command changes in place count as writes, and files it only reads do not', () => {
  assert.deepEqual(read('rm -f /home/orchard/a ../orchard/b').writes, ['/home/orchard/a', '/home/orchard/b'])
  assert.deepEqual(read('cp /home/orchard/a b').writes, ['/home/shop/b'])
  assert.ok(read("sed -i '' s/a/b/ /home/orchard/a").writes.includes('/home/orchard/a'))
  assert.deepEqual(read('sed -n 1p /home/orchard/a').writes, [])
})

test('Any text at all is read to its end', () => {
  const bits = ['cd ', '"', "'", '`', '$(', ')', '(', '\\', '\n', '<<EOF', 'EOF', '<<<', '>', '>&', '&>', '2>&1', '$', '${', '}', '#', ';', '&&', '|', ' ', '/a/b', '~', '=', 'x']
  let seed = 7
  const next = n => (seed = (seed * 48271) % 2147483647) % n
  for (let i = 0; i < 5000; i++) read(Array.from({ length: next(24) }, () => bits[next(bits.length)]).join(''))
  read(`cd ${'/a'.repeat(50000)} "${'x '.repeat(50000)}"`)
})

test('Output sent to a file counts as a write there', () => {
  assert.deepEqual(read('cd /home/orchard; echo hi > ../shop/x.txt').writes, ['/home/shop/x.txt'])
  assert.deepEqual(read('cat a | tee /home/shop/b').writes, ['/home/shop/b'])
})

test('A folder holds what is under it in any case, and never one that only starts the same', () => {
  assert.equal(isInside('/r/app', '/r/app-two/a.ts'), false)
  assert.equal(isInside('/r/App', '/r/app/x'), true)
})

test('Git status gives the commit and the changed files, and leaves out a checkout nested in this one', () => {
  const out = ['# branch.oid abc123', '# branch.head main', '# branch.ab +1 -0', '1 .M N... 100644 100644 100644 h1 h2 src/a b.ts', '2 R. N... 100644 100644 100644 h1 h2 R100 new.ts', 'old.ts', '? notes.md', '? .claude/worktrees/win/', ''].join('\0')
  const { head, files } = statusOf(out)
  assert.equal(head, 'abc123')
  assert.deepEqual(files, ['src/a b.ts', 'new.ts', 'notes.md'])
})

test('Folders with the same name are told apart by the one above', () => {
  assert.deepEqual(shortNames(['/a/one/web', '/a/two/web', '/a/api']), ['one/web', 'two/web', 'api'])
})

test('Of the checkouts that changed, the work is in the one it edited, then ran in most, and never in a folder for trying things', () => {
  const home = { root: '/code/app', main: '/code/app' }
  const seen = {
    '/code/app': { main: '/code/app', ran: true, edited: [] },
    '/code/app/.claude/worktrees/screens': { main: '/code/app', ran: true, edited: [] },
    '/private/tmp/claude-1/s/1/scratchpad/e2e/repo': { main: '/private/tmp/claude-1/s/1/scratchpad/e2e/repo', ran: true, runs: 90, edited: [''] },
  }
  const best = more => byWork(Object.keys(seen), { ...seen, ...more }, home)[0]
  // Every edit went through scripts, and another session changed the shared checkout meanwhile
  assert.equal(best(), '/code/app/.claude/worktrees/screens')
  assert.equal(best({ '/code/app': { ...seen['/code/app'], runs: 4 } }), '/code/app')
  assert.equal(best({ '/code/app': { ...seen['/code/app'], edited: [''] }, '/code/app/.claude/worktrees/screens': { main: '/code/app', runs: 9, edited: [] } }), '/code/app')
})

test('A Git Bash path on Windows is the same folder Windows knows, and /c on a Mac is only a folder', () => {
  const win = command => shellPaths(command, 'C:\\work', 'C:\\Users\\sam')
  assert.deepEqual(win('cd /c/code/shop && git push').dirs, ['C:/code/shop'])
  assert.deepEqual(win('git -C /d/shop status').dirs, ['D:/shop'])
  assert.deepEqual(win('echo x > /c/code/a.txt').writes, ['C:/code/a.txt'])
  assert.deepEqual(shellPaths('git push', '/c/code/shop', 'C:\\Users\\sam').dirs, ['C:/code/shop'])
  assert.deepEqual(shellPaths('cd /c/code && git push', '/work', '/Users/sam').dirs, ['/c/code'])
})
