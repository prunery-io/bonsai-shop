// Folders and the shell commands that work in them. Pure: place.mjs decides what they mean.

import { cleanPath } from './lanes.mjs'

const PATHS_MAX = 40
const isRooted = path => path.startsWith('/') || /^[a-z]:\//i.test(path)

// Whether a path is this folder or something in it, compared without case as macOS and Windows do
export function isInside(root, path) {
  const r = cleanPath(root).toLowerCase()
  const p = cleanPath(path).toLowerCase()
  return !!r && (p === r || p.startsWith(`${r}/`))
}
export const isSame = (a, b) => cleanPath(a).toLowerCase() === cleanPath(b).toLowerCase()

// Git Bash on Windows writes C:\code as /c/code, which nothing outside it can open
export const isWindowsPath = path => /^[a-z]:/i.test(path)
const fromGitBash = path => path.replace(/^\/(?:cygdrive\/)?([a-z])(?=\/|$)/i, (_, drive) => `${drive.toUpperCase()}:`)

export function resolvePath(from, path) {
  const plain = String(path).replace(/\\/g, '/')
  const p = isWindowsPath(from) ? fromGitBash(plain) : plain
  return cleanPath(isRooted(p) ? p : `${from}/${p}`)
}

// ---------- what a shell command does ----------

const SPACE = /[ \t\r]/
// What a backslash takes the meaning from. Before anything else it's part of a Windows path
const ESCAPED = /[\s"'`$\\()&;|<>#*?!{}[\]~]/
// A path from the root or the home folder, wherever it sits in a longer text
const INSIDE = /(?<![\w.~/\\-])(?:~|[a-z]:)?(?:\/[\w.@+-]+)+/gi

const LEADS = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', 'fi', 'done', 'esac', '!', '{', '}', 'time', 'command', 'builtin', 'exec', 'sudo', 'nohup', 'env'])
const MOVES = new Set(['cd', 'chdir', 'pushd', 'set-location', 'sl'])
const SETS = new Set(['export', 'declare', 'local', 'readonly', 'typeset'])
// These change nothing in the folder they run in. A file their output goes to still counts
const HARMLESS = new Set([':', 'true', 'false', 'echo', 'printf', 'set', 'shopt', 'sleep', 'pwd', 'test', '[', '[[', 'date', 'which', 'type', 'mkdir', 'exit', 'return', 'wait', 'for', 'case', 'unset'])
// Commands that take -C as the folder to work in
const TAKES_C = new Set(['make', 'gmake', 'tar', 'ninja', 'pnpm'])
const TAKES_FOLDER = /^--(?:work-tree|prefix|cwd|directory)(?:=(.*))?$/
// Every file these name is changed, or only the last one
const CHANGES = new Set(['rm', 'rmdir', 'unlink', 'mv', 'touch', 'truncate', 'chmod', 'chown', 'ln', 'tee', 'remove-item', 'move-item', 'set-content', 'add-content', 'out-file'])
const CHANGES_LAST = new Set(['cp', 'install', 'rsync', 'ditto', 'copy-item'])
// These change what they name only when told to with -i
const EDITORS = new Set(['sed', 'gsed', 'perl', 'ruby'])
const IN_PLACE = /^(-[a-z]*i|--in-place)/i

// The command's words and the marks between them, one at a time, so a variable set by one command is known to
// the next. A word is { text }, a file output goes to { to }, and a mark { op }. What can't be known without
// running it stays in the text as a $. `within` hears the text of quotes and heredocs
function* tokensOf(command, vars, home, within) {
  const s = String(command ?? '')
  let i = 0
  let text = null
  let isPlain = true
  let isTo = false
  const ends = []
  const add = more => (text = (text ?? '') + more)
  // A ~ only means the home folder when it starts a word and isn't quoted
  const quote = () => {
    if (text === null) isPlain = false
  }
  function* flush() {
    if (text === null) return
    const word = isPlain ? text.replace(/^~(?=\/|$)/, home) : text
    yield isTo ? { to: word } : { text: word }
    text = null
    isPlain = true
    isTo = false
  }
  // To the end of a $( ) or a pair of backticks, whose answer nobody knows yet
  const skipRun = () => {
    if (s[i] === '`') {
      const end = s.indexOf('`', i + 1)
      i = end < 0 ? s.length : end
      return
    }
    for (let depth = 0; i < s.length; i++) {
      if (s[i] === '(') depth++
      else if (s[i] === ')' && --depth === 0) return
    }
  }
  const dollar = () => {
    if (s[i + 1] === '(') {
      i++
      skipRun()
      return '$'
    }
    const m = /^\$(?:\{(\w+)\}|(\w+))/.exec(s.slice(i, i + 200))
    if (!m) return '$'
    i += m[0].length - 1
    return vars[m[1] ?? m[2]] || m[0]
  }
  for (; i < s.length; i++) {
    const c = s[i]
    if (c === '\\') {
      if (s[i + 1] === '\n') i++
      else if (ESCAPED.test(s[i + 1] ?? '')) {
        quote()
        add(s[++i])
      } else add(c)
    } else if (c === "'") {
      quote()
      const end = s.indexOf("'", i + 1)
      const said = s.slice(i + 1, end < 0 ? s.length : end)
      within(said)
      add(said)
      i = end < 0 ? s.length : end
    } else if (c === '"') {
      quote()
      let said = ''
      for (i++; i < s.length && s[i] !== '"'; i++) {
        if (s[i] === '\\' && /["\\$`\n]/.test(s[i + 1] ?? '')) said += s[++i]
        else if (s[i] === '$') said += dollar()
        else if (s[i] === '`') {
          skipRun()
          said += '$'
        } else said += s[i]
      }
      within(said)
      add(said)
    } else if (c === '$') add(dollar())
    else if (c === '`') {
      skipRun()
      add('$')
    } else if (SPACE.test(c)) yield* flush()
    else if (c === '#' && text === null) {
      const end = s.indexOf('\n', i)
      i = (end < 0 ? s.length : end) - 1
    } else if (c === '\n') {
      yield* flush()
      yield { op: ';' }
      // The heredocs this line opened come next, each up to its last line
      for (const { end, isIndented } of ends.splice(0)) {
        const from = i + 1
        for (let isOver = false; !isOver && i < s.length;) {
          const stop = s.indexOf('\n', i + 1)
          const line = s.slice(i + 1, stop < 0 ? s.length : stop)
          isOver = (isIndented ? line.replace(/^\t+/, '') : line) === end
          i = stop < 0 ? s.length : stop
        }
        within(s.slice(from, i))
      }
    } else if (c === '<') {
      yield* flush()
      const m = /^<<(-?)[ \t]*(?:"([^"\n]+)"|'([^'\n]+)'|\\?([\w.-]+))/.exec(s.slice(i, i + 200))
      if (s.startsWith('<<<', i)) i += 2
      else if (m) {
        ends.push({ end: m[2] ?? m[3] ?? m[4], isIndented: !!m[1] })
        i += m[0].length - 1
      }
    } else if (c === '>') {
      // The number of a stream, as in 2>, is no word of the command
      if (/^\d+$/.test(text ?? '')) text = null
      yield* flush()
      const [mark] = /^>(?:&(?:\d+|-)|[>|&])?/.exec(s.slice(i, i + 20))
      i += mark.length - 1
      isTo = !/&[\d-]/.test(mark)
    } else if (c === '&' && s[i + 1] === '>') yield* flush()
    else if (/[;&|()]/.test(c)) {
      yield* flush()
      yield { op: c }
    } else add(c)
  }
  yield* flush()
}

// What a shell command says about folders: `dirs` the ones it works in, `writes` the files it's told to change,
// and `paths` every path it names. Read off the words, so a path made as it runs isn't seen
export function shellPaths(command, cwd, home = '') {
  const vars = { HOME: home }
  const dirs = new Set()
  const writes = new Set()
  const paths = new Set()
  let at = isWindowsPath(home) ? resolvePath(home, cwd) : cleanPath(cwd)
  let last = at
  let isMoved = false
  const outer = []
  const pushed = []
  let words = []
  const isKnown = word => !!word && !word.includes('$')
  const named = text => {
    for (const [path] of text.matchAll(INSIDE)) paths.add(resolvePath(at, path.replace(/^~/, home)))
  }
  const change = word => {
    if (isKnown(word)) writes.add(resolvePath(at, word))
  }
  const move = to => {
    last = at
    at = to
    isMoved = true
  }
  const set = word => {
    const m = /^(\w+)=(.*)$/s.exec(word)
    if (m) vars[m[1]] = m[2]
    return !!m
  }

  // The folder a command is told to work in, when that isn't the one it's started from
  const folderOf = (name, args) => {
    let dir = at
    for (let i = 0; i < args.length; i++) {
      // After git's subcommand, -C means something else
      if (name === 'git' && !args[i].startsWith('-')) break
      const flag = TAKES_FOLDER.exec(args[i])
      const isC = args[i] === '-C' && (name === 'git' || TAKES_C.has(name))
      if (!flag && !isC) continue
      const to = flag?.[1] ?? args[++i]
      if (isKnown(to)) dir = resolvePath(dir, to)
    }
    return dir
  }

  const run = () => {
    const all = words
    words = []
    while (all.length && (LEADS.has(all[0]) || set(all[0]))) all.shift()
    if (!all.length) return
    const [first, ...args] = all
    const name = first.split(/[\\/]/).pop().toLowerCase()
    const plain = args.filter(a => !a.startsWith('-'))
    if (MOVES.has(name)) {
      if (name === 'pushd') pushed.push(at)
      isMoved = true
      if (args.includes('-')) move(last)
      else if (plain.length && isKnown(plain[0])) move(resolvePath(at, plain[0]))
      else if (!plain.length && name === 'cd' && home) move(cleanPath(home))
      return
    }
    if (name === 'popd') return move(pushed.pop() ?? at)
    if (SETS.has(name)) return args.forEach(set)
    if (HARMLESS.has(name)) return
    dirs.add(folderOf(name, args))
    if (CHANGES.has(name) || (EDITORS.has(name) && args.some(a => IN_PLACE.test(a)))) plain.forEach(change)
    else if (CHANGES_LAST.has(name)) change(plain.at(-1))
  }

  for (const t of tokensOf(command, vars, home, named)) {
    if (t.to !== undefined) change(t.to)
    else if (t.text !== undefined) {
      words.push(t.text)
      if (!isKnown(t.text)) continue
      if (isRooted(t.text.replace(/\\/g, '/')) || /^\.\.?(\/|$)/.test(t.text)) paths.add(resolvePath(at, t.text))
      else named(t.text)
    } else {
      run()
      if (t.op === '(') outer.push(at)
      if (t.op === ')') at = outer.pop() ?? at
    }
  }
  run()
  if (!dirs.size && isMoved) dirs.add(at)
  return { dirs: [...dirs], writes: [...writes], paths: [...new Set([...writes, ...paths])].slice(0, PATHS_MAX) }
}

// `git status --porcelain=v2 --branch -z`: the commit checked out and the files that differ from it. A
// checkout nested in this one is listed with a slash at its end, and its changes aren't this one's
export function statusOf(out) {
  const parts = String(out || '').split('\0')
  const files = []
  let head = ''
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]
    if (p.startsWith('# branch.oid ')) head = p.slice(13)
    if (!p || p.startsWith('#')) continue
    const kind = p[0]
    const fields = { 1: 8, 2: 9, u: 10, '?': 1 }[kind]
    if (!fields) continue
    const file = p.split(' ').slice(fields).join(' ')
    if (kind === '2') i++
    if (file.endsWith('/')) continue
    files.push(file)
  }
  return { head, files }
}

// A folder for trying things out, such as a repo made to test against. It's never where the work is, unless the
// session itself was opened in one
const TEMP = /^(\/private)?(\/tmp|\/var\/folders)\/|[\\/](Temp|tmp|scratchpad)[\\/]/i
export const isTrial = (root, home) => TEMP.test(`${root}/`) && !TEMP.test(`${home.root}/`)

// Which of the checkouts that changed the work is in, best first. Another session can be changing a checkout this
// one only looked in, so having changed says the least. What it edited says the most, then how much ran there, then a
// worktree over the checkout every session shares
export function byWork(roots, seen, home) {
  const rank = root => {
    const s = seen[root] ?? {}
    return [!isTrial(root, home), s.edits ?? ((s.edited ?? []).length > 0 ? 1 : 0), s.runs ?? 0, !isSame(root, s.main ?? root)].map(Number)
  }
  return [...roots].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)]
    const at = x.findIndex((n, i) => n !== y[i])
    return at < 0 ? 0 : y[at] - x[at]
  })
}

// The shortest name that tells these folders apart
export function shortNames(roots) {
  const parts = roots.map(r => cleanPath(r).split('/').filter(Boolean))
  return parts.map((p, i) => {
    for (let n = 1; n < p.length; n++) {
      const name = p.slice(-n).join('/')
      if (!parts.some((q, j) => j !== i && q.slice(-n).join('/') === name)) return name
    }
    return p.join('/')
  })
}
