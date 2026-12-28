// Finds code that can't work on a platform it says it runs on. No dependencies, so it runs anywhere Node does.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';

export const PLATFORMS = ['mac', 'linux', 'windows'];
const NOT_WINDOWS = ['windows'];
const ONLY_MAC = ['linux', 'windows'];
const PYTHON = ['.py'];
const NODE = ['.mjs', '.js', '.ts', '.tsx'];
const CODE = [...PYTHON, ...NODE];
const TESTS = /(^|\/)(tests?|types|node_modules)\/|(^|\/)test_[^/]*$|\.test\.[a-z]+$/;

// A file that asks which platform it's on, or catches a missing module, has handled its own.
const HANDLES_PLATFORMS = /process\.platform|\bis_?windows\b|\bis_win\b|\bplatform\(\)|os\.name|sys\.platform|platform\.system\(|except (ImportError|ModuleNotFoundError)/i;

const PATTERNS = [
  { breaks: NOT_WINDOWS, in: PYTHON, find: /^\s*(import|from) (fcntl|grp|pty|pwd|resource|termios)\b/m, why: 'that module only exists on Mac and Linux' },
  { breaks: NOT_WINDOWS, in: PYTHON, find: /\bos\.(fork|getgid|getuid|killpg|mkfifo|setsid|uname)\b|\bsignal\.SIGKILL\b/, why: 'Windows has no such call' },
  { breaks: NOT_WINDOWS, in: CODE, find: /['"`](\/tmp\/|\/bin\/(ba|z)?sh\b)/, why: 'Windows has no such path. Use a temp folder, or no shell' },
  { breaks: NOT_WINDOWS, in: PYTHON, find: /['"]\/dev\/null['"]/, why: 'Windows has no such path. Use os.devnull' },
  { breaks: NOT_WINDOWS, in: NODE, find: /\b(spawn|spawnSync|execFile|execFileSync)\(\s*['"`](npm|npx|claude|codex)['"`]/, why: 'that is a .cmd file on Windows, which needs a shell' },
  { breaks: NOT_WINDOWS, in: NODE, find: /new URL\([^)]*import\.meta\.url\)\.pathname/, why: 'that gives /C:/ on Windows. Use fileURLToPath' },
  { breaks: NOT_WINDOWS, in: NODE, find: /process\.env\.HOME\b(?!.*USERPROFILE)/, why: 'Windows has no HOME. Use os.homedir()' },
  { breaks: ONLY_MAC, in: CODE, find: /\w\(\s*\[?\s*['"`](osascript|pbcopy|pbpaste|sips|xcrun|xcodebuild|codesign)['"`]/, why: 'only a Mac has that command' },
  { breaks: ONLY_MAC, in: CODE, find: /['"`]\/(opt\/homebrew|Applications|Library)\//, why: 'only a Mac has that path' },
  { breaks: ONLY_MAC, in: CODE, find: /['"`]cp['"`],\s*\[\s*['"`]-c/, why: 'only a Mac can clone files with cp -c' },
  { breaks: ['mac', 'windows'], in: CODE, find: /['"`]\/proc\b(?!.*\.catch\()/, why: 'only Linux has /proc' },
];

const SHEBANG = /^#!.*\b(python|node)/;
const EXTENSION = { python: '.py', node: '.mjs' };
const kindOf = (file, source) => extname(file) || EXTENSION[SHEBANG.exec(source)?.[1]] || '';

const lineAt = (source, index) => source.slice(0, index).split('\n').length;

const callAt = (source, open) => {
  let depth = 0;
  for (let at = open; at < source.length; at += 1) {
    if (source[at] === '(') depth += 1;
    if (source[at] === ')') depth -= 1;
    if (!depth) return source.slice(open, at + 1);
  }
  return source.slice(open);
};

// Python reads and writes text in the machine's own encoding, which on Windows isn't UTF-8.
const TEXT_CALLS = [
  { call: /\bsubprocess\.(run|Popen|check_output)\(/g, isText: (args) => /\b(text|universal_newlines)=True/.test(args) },
  { call: /(?<![\w.])open\(/g, isText: (args) => !/,\s*(mode=)?['"][^'"]*b[^'"]*['"]/.test(args) },
  { call: /\.(read_text|write_text)\(/g, isText: () => true },
];
const encodingTraps = (source) => TEXT_CALLS.flatMap(({ call, isText }) => [...source.matchAll(call)]
  .filter((found) => {
    const args = callAt(source, found.index + found[0].length - 1);
    return isText(args) && !/\bencoding\b|['"]utf-?8['"]/i.test(args);
  })
  .map((found) => ({ line: lineAt(source, found.index), breaks: NOT_WINDOWS, why: 'text with no encoding turns accents to junk on Windows. Say encoding="utf-8"' })));

const RELATIVE = /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g;
const hasExactName = (path) => {
  const folder = dirname(path);
  return !existsSync(path) || folder === path || readdirSync(folder).includes(basename(path));
};
const caseTraps = (source, file) => [...source.matchAll(RELATIVE)]
  .filter(([, path]) => !hasExactName(join(dirname(file), path)))
  .map((found) => ({ line: lineAt(source, found.index), breaks: ['linux'], why: `${found[1]} has different capitals on disk, and Linux cares` }));

export const trapsInCode = (source, file) => {
  const kind = kindOf(file, source);
  const found = HANDLES_PLATFORMS.test(source) ? [] : PATTERNS.filter((trap) => trap.in.includes(kind)).flatMap(({ find, breaks, why }) => {
    const hit = find.exec(source);
    return hit ? [{ line: lineAt(source, hit.index + hit[0].search(/\S/)), breaks, why }] : [];
  });
  if (PYTHON.includes(kind)) found.push(...encodingTraps(source));
  if (NODE.includes(kind)) found.push(...caseTraps(source, file));
  return found;
};

const BAD_NAME = /[<>:"|?*\\]|[. ]$/;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
export const trapsInNames = (files) => {
  const byLower = new Map();
  const found = [];
  for (const file of files) {
    if (file.split('/').some((part) => BAD_NAME.test(part) || RESERVED.test(part))) found.push({ file, breaks: NOT_WINDOWS, why: 'Windows refuses that file name' });
    const twin = byLower.get(file.toLowerCase());
    if (twin) found.push({ file, breaks: ['mac', 'windows'], why: `it and ${twin} are one file there` });
    byLower.set(file.toLowerCase(), file);
  }
  return found;
};

// files are paths from root. Tests are left out, since nobody installs those.
export const findTraps = ({ root, files, runs }) => {
  const shipped = files.filter((file) => !TESTS.test(file) && existsSync(join(root, file)));
  const inCode = shipped.filter((file) => CODE.includes(extname(file)) || !extname(file)).flatMap((file) => trapsInCode(readFileSync(join(root, file), 'utf8'), join(root, file)).map((trap) => ({ file, ...trap })));
  return [...trapsInNames(shipped), ...inCode]
    .map((trap) => ({ ...trap, breaks: trap.breaks.filter((platform) => runs.includes(platform)) }))
    .filter(({ breaks }) => breaks.length);
};
