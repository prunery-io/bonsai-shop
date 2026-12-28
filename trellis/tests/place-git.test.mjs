// Where the checks run and what they may touch, over real folders and real git.
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { git, repo, scratch, session } from './place-git.mjs'

// `shop` is where the session opened. `win` is a worktree of another repo, `app`
async function two(d) {
  await repo(`${d}/shop`)
  await repo(`${d}/app`)
  await git(`${d}/app`, 'worktree', 'add', '-q', '../win', '-b', 'win')
  return session(`${d}/shop`)
}
// The work was in `win`, and its check is running
async function away(d) {
  const s = await two(d)
  await s.edit(`${d}/win/main.py`)
  assert.equal(await s.settle(), `${d}/win`)
  symlinkSync(`${d}/shop`, `${d}/shoplink`)
  symlinkSync(`${d}/win`, `${d}/winlink`)
  return s
}
function it(name, want, fn) {
  test(name, async () => {
    const d = scratch()
    try {
      const got = await fn(d)
      assert.deepEqual(JSON.parse(JSON.stringify(got).replaceAll(d, '')), want)
    } finally {
      rmSync(d, { recursive: true, force: true })
    }
  })
}
const isDenied = out => !!out.deny

// ---------- where the work is ----------

it('An edit in the session folder settles there', '/shop', async d => {
  const s = await two(d)
  await s.edit(`${d}/shop/main.py`)
  return s.settle()
})
it('cd in one command and work in the next is followed', '/win', async d => {
  const s = await two(d)
  await s.sh(`cd ${d}/win`)
  await s.sh('echo x >> main.py')
  return s.settle()
})
it('A relative edit after cd is followed', '/win', async d => {
  const s = await two(d)
  await s.sh(`cd ${d}/win`)
  await s.edit('main.py')
  return s.settle()
})
it("A look at another checkout doesn't hide work in this one", '/shop', async d => {
  const s = await two(d)
  await s.sh(`git -C ${d}/win log -1; echo x >> main.py`)
  return s.settle()
})
it('Work before a cd in the same command counts too', ['/shop', '/win'], async d => {
  const s = await two(d)
  await s.sh(`echo x >> main.py; cd ${d}/win && echo x >> main.py`)
  return s.ranIn()
})
it('popd goes back', ['/shop', '/win'], async d => {
  const s = await two(d)
  await s.sh(`pushd ${d}/win; echo x >> main.py; popd; echo x >> main.py`)
  return s.ranIn()
})
it('A cd in brackets ends with them', ['/shop', '/win'], async d => {
  const s = await two(d)
  await s.sh(`(cd ${d}/win && echo x >> main.py); echo x >> main.py`)
  return s.ranIn()
})
for (const [how, words] of [['in quotes', d => `cd "${d}/my win"`], ['escaped', d => `cd ${d}/my\\ win`], ['joined up', d => `B=${d}; cd "$B"/"my win"`]]) {
  it(`A folder with a space in its name, ${how}`, '/my win', async d => {
    const s = await two(d)
    await git(`${d}/app`, 'worktree', 'add', '-q', '../my win', '-b', 'w2')
    await s.sh(`${words(d)} && echo x >> main.py`)
    return s.settle()
  })
}
it('A folder with an apostrophe in its name', "/pat's", async d => {
  const s = await two(d)
  await git(`${d}/app`, 'worktree', 'add', '-q', "../pat's", '-b', 'w2')
  await s.sh(`cd "${d}/pat's" && echo x >> main.py`)
  return s.settle()
})
it("What a heredoc says isn't a command", '/shop', async d => {
  const s = await two(d)
  await s.sh(`cat > notes.md <<'EOF'\nit's how to run\ncd ${d}/win && make\nEOF`)
  return s.settle()
})
it('A path in a script counts when its files change', '/win', async d => {
  const s = await two(d)
  await s.sh(`python3 - <<'EOF'\nopen('${d}/win/main.py','a').write('x')\nEOF`)
  return s.settle()
})
it('A symlink to a checkout is that checkout', '/win', async d => {
  const s = await two(d)
  symlinkSync(`${d}/win`, `${d}/link`)
  await s.sh(`cd ${d}/link && echo x >> main.py`)
  return s.settle()
})
it('A worktree made for the work', '/new', async d => {
  const s = await two(d)
  await s.sh('git worktree add -q ../new -b n')
  await s.sh('cd ../new && echo x >> main.py')
  return s.settle()
})
it('A worktree made, worked in and committed by one command', '/new', async d => {
  const s = await two(d)
  await s.sh('git worktree add -q ../new -b n && cd ../new && echo x >> main.py && git commit -qam x')
  return s.settle()
})
it('A worktree made and only looked at is not the work', '/shop', async d => {
  const s = await two(d)
  await s.sh('git worktree add -q ../new -b n && cd ../new && ls')
  await s.edit(`${d}/shop/main.py`)
  return s.settle()
})
it('A pull before the worktree is made is not the work', '/new', async d => {
  await repo(`${d}/up`)
  await git(d, 'clone', '-q', 'up', 'shop')
  await git(`${d}/up`, 'commit', '-q', '--allow-empty', '-m', 'theirs')
  const s = session(`${d}/shop`)
  await s.sh('git pull -q')
  await s.sh('git worktree add -q ../new -b n')
  await s.sh('cd ../new && echo x >> main.py')
  return s.settle()
})
it('A branch switched in the session folder is not the work', '/win', async d => {
  const s = await two(d)
  await git(`${d}/shop`, 'branch', 'old')
  await git(`${d}/shop`, 'commit', '-q', '--allow-empty', '-m', 'b')
  await s.sh('git checkout -q old')
  await s.edit(`${d}/win/main.py`)
  return s.settle()
})
it('An edit says more than a commit made in the session folder', '/win', async d => {
  const s = await two(d)
  await s.sh('echo x >> main.py; git commit -qam mine')
  await s.edit(`${d}/win/main.py`)
  return s.settle()
})
it('A worktree taken away before the checks leaves the session folder', '/shop', async d => {
  const s = await two(d)
  await s.edit(`${d}/win/main.py`)
  await git(`${d}/app`, 'worktree', 'remove', '--force', '../win')
  return s.settle()
})
it('A session outside any repo', '/plain', async d => {
  mkdirSync(`${d}/plain`)
  writeFileSync(`${d}/plain/a`, '')
  const s = session(`${d}/plain`)
  await s.edit(`${d}/plain/a`)
  return s.settle()
})
it('A session outside any repo with its work in one', '/win', async d => {
  await two(d)
  const s = session(d)
  await s.edit(`${d}/win/main.py`)
  return s.settle()
})
it("An agent's work counts, and of two repos the one worked in most is it", '/app', async d => {
  const s = await two(d)
  await s.edit(`${d}/app/main.py`, { agentId: 'a1' })
  await s.edit(`${d}/shop/main.py`)
  await s.sh(`cd ${d}/app && echo x >> main.py`)
  return s.settle()
})

// ---------- what a check may touch ----------

it('A worktree inside its own repo keeps its check off the repo around it', [true, false, true, false], async d => {
  const s = await two(d)
  const inner = `${d}/shop/.claude/worktrees/n`
  await s.sh('git worktree add -q .claude/worktrees/n -b n')
  await s.edit(`${inner}/main.py`)
  await s.settle()
  return [
    isDenied(await s.edit(`${d}/shop/main.py`)),
    isDenied(await s.edit(`${inner}/main.py`)),
    isDenied(await s.sh('git diff')),
    isDenied(await s.sh(`cd ${inner} && git diff`)),
  ]
})
test('A worktree taken away while the checks run says so, and the check stays off the session folder', async () => {
  const d = scratch()
  const s = await away(d)
  await git(`${d}/app`, 'worktree', 'remove', '--force', '../win')
  assert.match((await s.sh('git status')).deny, /which is gone/)
  assert.match((await s.edit(`${d}/shop/main.py`)).deny, /which is gone/)
  rmSync(d, { recursive: true, force: true })
})

it("A reload in the middle of the person's own turn leaves it free, and the check's turn held", [false, true, false, true], async d => {
  const s = await away(d)
  const home = `${d}/shop/main.py`
  await s.turn('t1', 'fix the readme here')
  const before = isDenied(await s.edit(home))
  await s.turn('t2')
  const check = isDenied(await s.edit(home))
  await s.turn('t3', 'and this one')
  s.at.turn = null
  const reloaded = isDenied(await s.edit(home))
  await s.turn('t4')
  s.at.turn = null
  return [before, check, reloaded, isDenied(await s.edit(home))]
})

it('A check skipped while its agent still works keeps that agent off the session folder', [true, true, false], async d => {
  const s = await away(d)
  await s.skip()
  return [
    isDenied(await s.edit(`${d}/shop/main.py`, { agentId: 'a1' })),
    isDenied(await s.sh(`cd ${d}/shop && echo x >> main.py`)),
    isDenied(await s.edit(`${d}/win/main.py`, { agentId: 'a1' })),
  ]
})

const REFUSED = {
  'an edit in the session folder': d => ({ edit: `${d}/shop/main.py` }),
  'an edit there through a symlink': d => ({ edit: `${d}/shoplink/main.py` }),
  'an edit in the repo the worktree came from': d => ({ edit: `${d}/app/main.py` }),
  'cd there through a symlink': d => ({ sh: `cd ${d}/shoplink && echo x >> main.py` }),
  'sed -i there': d => ({ sh: `cd ${d}/win && sed -i.bak s/one/1/ ${d}/shop/main.py` }),
  'rm there': d => ({ sh: `cd ${d}/win && rm ${d}/shop/main.py` }),
  'cp into it': d => ({ sh: `cd ${d}/win && cp main.py ${d}/shop/main.py` }),
  'output sent there': d => ({ sh: `cd ${d}/win && echo x>>${d}/shop/main.py` }),
  'output sent there by a relative path': d => ({ sh: `cd ${d}/win && echo x > ../shop/main.py` }),
  'a command there before the cd': d => ({ sh: `git checkout main.py; cd ${d}/win && ls` }),
  'a command there after git -C': d => ({ sh: `git -C ${d}/win status; git checkout main.py` }),
  'a command there after a cd in brackets': d => ({ sh: `(cd ${d}/win && ls); git checkout main.py` }),
}
const ALLOWED = {
  'an edit in the work': d => ({ edit: `${d}/win/main.py` }),
  'an edit in the work through a symlink': d => ({ edit: `${d}/winlink/main.py` }),
  'cd through a symlink': d => ({ sh: `cd ${d}/winlink && ls` }),
  'echo before the cd': d => ({ sh: `echo hi; cd ${d}/win && ls` }),
  'set and export before the cd': d => ({ sh: `set -e; export A=1; cd ${d}/win && ls` }),
  'a comment before the cd': d => ({ sh: `# don't look at ${d}/shop\ncd ${d}/win && ls` }),
  'a message that names the other folder': d => ({ sh: `cd ${d}/win && echo "fix\n\ncd ${d}/shop && make"` }),
  'a heredoc that names the other folder': d => ({ sh: `cd ${d}/win && cat > n.md <<'EOF'\ncd ${d}/shop > ${d}/shop/x\nEOF` }),
  'reading a file there': d => ({ sh: `cd ${d}/win && diff main.py ${d}/shop/main.py` }),
  'copying a file out of there': d => ({ sh: `cd ${d}/win && cp ${d}/shop/b.py c.py` }),
  'a folder in a variable': d => ({ sh: `W=${d}/win\ncd "$W" && ls` }),
  'a path joined from quotes': d => ({ sh: `D=${d}; cd "$D"/win && ls` }),
  'git -C': d => ({ sh: `git -C ${d}/win diff` }),
  'a cd in brackets': d => ({ sh: `(cd ${d}/win && ls)` }),
  'cd with two dashes': d => ({ sh: `cd -- ${d}/win && ls` }),
  'a file outside any checkout': d => ({ sh: `cd ${d}/win && ls > ${d}/out.txt 2>/dev/null` }),
  'a loop': d => ({ sh: `cd ${d}/win && for f in *.py; do echo "$f"; done` }),
  'an if before the cd': d => ({ sh: `if [ -d ${d}/win ]; then cd ${d}/win; ls; fi` }),
}
for (const [set, want] of [[REFUSED, true], [ALLOWED, false]]) {
  for (const [name, of] of Object.entries(set)) {
    it(`A check ${want ? "can't do" : 'can do'} ${name}`, want, async d => {
      const s = await away(d)
      const { edit, sh } = of(d)
      return isDenied(await (edit ? s.edit(edit) : s.sh(sh)))
    })
  }
}
