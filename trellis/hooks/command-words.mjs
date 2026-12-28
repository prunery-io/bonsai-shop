// What a shell command is doing, in a few words, for one Claude ran without describing it. Pure.

import { baseName } from './kit-files.mjs'

const WORDS_MAX = 60
// Enough to say what a command is for, and short enough that nothing below is slow on a huge one
const READ_MAX = 8000
// Setup in front of what a command is for
const SETUP = new Set(['cd', 'pushd', 'popd', 'export', 'set', 'source', '.', 'sleep', 'echo', 'printf', 'true', 'date', 'pwd', 'mkdir', 'unset', 'trap', 'wait'])
// Words in front of a program that aren't one
const WRAPS = new Set(['sudo', 'time', 'env', 'nohup', 'nice', 'timeout', 'command', 'exec', 'do', 'then', 'else', 'if', 'while', 'until', '!', '{', '(', '(('])
const SHELL_WORDS = new Set(['for', 'case', 'done', 'fi', 'esac', '}', ')', 'in', 'function'])
const READS = new Set(['cat', 'head', 'tail', 'less', 'bat', 'nl'])
const SEARCHES = new Set(['grep', 'rg', 'ag', 'ack', 'egrep', 'fgrep'])
const LISTS = new Set(['ls', 'find', 'fd', 'tree', 'wc', 'du', 'stat', 'file', 'which', 'mdfind'])
// Programs whose next word says what they do
const HAS_VERBS = new Set(['git', 'npm', 'pnpm', 'yarn', 'bun', 'npx', 'dotnet', 'cargo', 'go', 'docker', 'gh', 'glab', 'swift', 'gradle', './gradlew', 'make', 'terraform', 'kubectl', 'claude', 'brew', 'pip', 'uv', 'adb', 'xcodebuild', 'node', 'python3', 'python', 'sh', 'bash', 'zsh', 'ruby', 'deno'])
// These run a file, so the file is named by itself
const RUNS_FILES = new Set(['node', 'python3', 'python', 'sh', 'bash', 'zsh', 'ruby', 'deno'])

// PowerShell's names for the same things
const POWERSHELL = {
  'get-content': 'cat', gc: 'cat', 'select-string': 'grep', sls: 'grep', findstr: 'grep', 'get-childitem': 'ls', gci: 'ls', dir: 'ls', 'get-item': 'ls', 'test-path': 'ls',
  'set-location': 'cd', sl: 'cd', 'push-location': 'pushd', 'pop-location': 'popd', 'write-host': 'echo', 'write-output': 'echo', 'start-sleep': 'sleep',
}
const programOf = word => {
  const name = baseName(word).replace(/\.exe$/i, '')
  return Object.hasOwn(POWERSHELL, name.toLowerCase()) ? POWERSHELL[name.toLowerCase()] : name === baseName(word) ? word : name
}
// `$name = value` and `$env:NAME="value"`. What's after it is dropped too, since it can be a secret
const isAssignment = words => /^\$[\w:{}]+\+?=/.test(words[0]) || (/^\$[\w:{}]+$/.test(words[0]) && /^\+?=/.test(words[1] ?? ''))

const isFlag = word => word.startsWith('-') || word.startsWith('+')
const isFile = word => /[\w-]\.\w+$|\//.test(word) && !/^\d*[<>]/.test(word)

// The text without what's typed into a command after <<
function withoutBodies(text) {
  const out = []
  const ends = []
  for (const line of text.split('\n')) {
    if (ends.length) {
      if (line.trim() === ends[0]) ends.shift()
      continue
    }
    out.push(line)
    for (const m of line.matchAll(/<<-?\s*(['"]?)([A-Za-z_]\w*)\1/g)) ends.push(m[2])
  }
  return out.join('\n')
}

// The commands in a line, each as its words. What's inside quotes is one word, along with whatever it's joined
// to: in NAME="value" the value is never a word of its own, since it can be a secret
function commandsIn(text) {
  const out = [[]]
  for (const m of withoutBodies(text).matchAll(/(&&|\|\|?|[;\n()])|(\d*[<>]&?\d*\s*[^\s;|&]*)|((?:"(?:[^"\\]|\\[^])*"|'[^']*'|\\[^]|[^\s"';|&()<>\\])+)|&/g)) {
    if (m[1]) out.push([])
    else if (m[3]) out.at(-1).push(m[3].replace(/"((?:[^"\\]|\\[^])*)"|'([^']*)'/g, (_, a, b) => a ?? b))
  }
  return out.map(words => {
    let i = 0
    while (i < words.length && (WRAPS.has(words[i]) || /^\w+=/.test(words[i]))) i++
    return words.slice(i)
  }).filter(words => words.length && !isAssignment(words) && !SHELL_WORDS.has(words[0])).map(([first, ...rest]) => [programOf(first), ...rest])
}

// sed and awk only read unless they're told to write in place
const isPrinting = words => (words[0] === 'sed' || words[0] === 'awk') && !words.some(w => /^(-[a-zA-Z]*i|--in-place|inplace)/.test(w))

const cut = text => (text.length <= WORDS_MAX ? text : `${text.slice(0, WORDS_MAX).replace(/\s+\S*$/, '')}…`)
const named = files => (files.length > 1 ? `${files[0]} and ${files.length - 1} more` : files[0])

// { act, isLook }, where a look only reads. The first command that does something is what the line is for
export function wordsForCommand(command) {
  const all = commandsIn(String(command ?? '').slice(0, READ_MAX).replace(/\\\n/g, ' ')).filter(words => !SETUP.has(words[0]))
  const isLooking = words => READS.has(words[0]) || isPrinting(words) || SEARCHES.has(words[0]) || LISTS.has(words[0])
  const does = all.find(words => !isLooking(words))
  if (!does) {
    const first = all[0]
    if (!first) return { act: 'Running a command', isLook: true }
    if (SEARCHES.has(first[0])) return { act: 'Searching the code', isLook: true }
    if (LISTS.has(first[0])) return { act: 'Looking through the files', isLook: true }
    const files = [...new Set(all.filter(words => READS.has(words[0]) || isPrinting(words)).flatMap(words => words.slice(1).filter(w => !isFlag(w) && isFile(w) && !w.includes('{print')).map(baseName)))]
    return { act: files.length ? cut(`Reading ${named(files)}`) : 'Reading files', isLook: true }
  }
  const program = baseName(does[0])
  // Whatever this is, it isn't a program's name, so it isn't repeated
  if (!/^[\w.@+-]+$/.test(program)) return { act: 'Running a command', isLook: false }
  // `-C folder` says where, and what comes after it says what
  const rest = does.slice(1).filter((w, i, all) => !isFlag(w) && !['-C', '--cwd', '--prefix'].includes(all[i - 1]))
  if (program === 'sed' || program === 'awk') return { act: 'Editing files', isLook: false }
  if (RUNS_FILES.has(program)) {
    const file = rest.find(isFile)
    return { act: cut(file ? `Running ${baseName(file)}` : 'Running a script'), isLook: false }
  }
  const verb = HAS_VERBS.has(does[0]) || HAS_VERBS.has(program) ? rest.slice(0, program === 'npm' && rest[0] === 'run' ? 2 : 1).filter(w => /^[\w:.-]+$/.test(w)) : []
  return { act: cut(`Running ${[program, ...verb].join(' ')}`), isLook: false }
}
