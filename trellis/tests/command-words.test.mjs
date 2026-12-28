// What the pergola says about a command Claude ran without a description.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wordsForCommand } from '../hooks/command-words.mjs'

const says = command => wordsForCommand(command).act

test('A command says what it runs, past the setup in front of it', () => {
  assert.equal(says('cd /w/shop; (time (dotnet build apps/Shop.csproj -c Debug 2>&1 | tail -5)) 2>&1; dotnet test'), 'Running dotnet build')
  assert.equal(says('cd app && npm run lint'), 'Running npm run lint')
  assert.equal(says('FOO=1 git --no-pager diff HEAD'), 'Running git diff')
  assert.equal(says("docker images --format '{{.Repository}}' | head -30; docker ps"), 'Running docker images')
  assert.equal(says('node --test tests/a.test.mjs'), 'Running a.test.mjs')
})

test('Reading files names them, and never counts as more than a look', () => {
  assert.deepEqual(wordsForCommand('cd x; cat app/Order.swift app/Total.swift app/Price.swift'), { act: 'Reading Order.swift and 2 more', isLook: true })
  assert.deepEqual(wordsForCommand('tail -n +431 Core/Cart.swift; cat Core/Cart.swift'), { act: 'Reading Cart.swift', isLook: true })
  assert.equal(says('grep -rn foo src | head'), 'Searching the code')
  assert.equal(says('ls -la'), 'Looking through the files')
})

test('A script typed into the command is a script, and nothing in it is read as a command', () => {
  assert.equal(says("python3 - <<'E'\nimport os\nrm -rf nothing\nE"), 'Running a script')
  assert.equal(says("cat > a.txt <<'E'\nnpm run deploy\nE\nnpm test"), 'Running npm test')
})

test('Reading with sed is a look, and editing with it is not', () => {
  assert.deepEqual(wordsForCommand("sed -n 1,40p hooks/a.mjs"), { act: 'Reading a.mjs', isLook: true })
  assert.deepEqual(wordsForCommand("sed -i '' s/a/b/ hooks/a.mjs"), { act: 'Editing files', isLook: false })
})

test('Two scripts in one command are both left out, and git is named past its folder', () => {
  assert.equal(says("cat > a <<'A' && cat > b <<'B'\nrm x\nA\nrm y\nB\ndocker build ."), 'Running docker build')
  assert.equal(says('git -C . status'), 'Running git status')
})

test('An empty or odd command still says something', () => {
  for (const c of ['', '   ', '&&', 'cd x', '"', "echo 'hi'"]) assert.ok(says(c).length > 5, c)
  assert.ok(says(`./${'x'.repeat(400)}`).length <= 61)
})

test('A value set in front of a command is never its name, however it is quoted', () => {
  for (const command of ['TOKEN="glpat-secret" curl https://x.org', "PASS='secret' curl x", 'KEY=ab"secret"cd curl x', 'A="secret one" B=\'secret\' curl x']) assert.equal(wordsForCommand(command).act, 'Running curl')
  const began = Date.now()
  wordsForCommand('"' + '\\"'.repeat(40_000))
  assert.ok(Date.now() - began < 1000)
})

test('PowerShell reads the same way, and what it puts in a variable is never shown', () => {
  for (const command of ['$env:TOKEN="hidden"; npm test', "$env:TOKEN = 'hidden'\nnpm test", '$token = "hidden"; npm test', '${env:TOKEN}="hidden"; npm test']) assert.equal(wordsForCommand(command).act, 'Running npm test')
  assert.equal(wordsForCommand('$token = "hidden"').act, 'Running a command')
  assert.doesNotMatch(wordsForCommand('[Environment]::SetEnvironmentVariable("TOKEN", "hidden")').act, /hidden/)
  assert.equal(wordsForCommand('& "C:\\Program Files\\Git\\bin\\git.exe" push').act, 'Running git push')
  assert.deepEqual(wordsForCommand('Get-Content C:\\code\\notes.txt'), { act: 'Reading notes.txt', isLook: true })
  assert.equal(wordsForCommand('Get-ChildItem C:\\code').act, 'Looking through the files')
  assert.equal(wordsForCommand('Select-String total *.cs').act, 'Searching the code')
  assert.equal(wordsForCommand('Set-Location C:\\code; dotnet build').act, 'Running dotnet build')
})
