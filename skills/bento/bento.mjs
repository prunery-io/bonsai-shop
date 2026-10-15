#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

const CONFIG = '.claude/bento.json';
const TAG_PREFIX = 'bento/';
const STEPS = ['deploy', 'release'];
const CHANGED_SHOWN = 12;
const CHECK_MS = 60_000;
const IMPORT = /(?:import|export)\s[^'"]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;

const HELP = `bento: what each step would ship from here, and where each target last shipped

usage
  node bento.mjs menu [--check]     every deploy and release target, relevant or not, and why
  node bento.mjs mark <target> [sha]  record that <target> shipped at sha (default HEAD) and push the tag
  node bento.mjs where              lane or not, branch, and whether HEAD is pushed
`;

const git = (args, root) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trimEnd();
const tryGit = (args, root) => {
  try {
    return git(args, root);
  } catch {
    return null;
  }
};

const lines = (text) => (text ? text.split('\n').filter(Boolean) : []);

const closure = (root, entries) => {
  const seen = new Set();
  const walk = (file) => {
    if (seen.has(file) || !existsSync(join(root, file))) return;
    seen.add(file);
    for (const match of readFileSync(join(root, file), 'utf8').matchAll(IMPORT)) {
      walk(normalize(join(dirname(file), match[1] || match[2])));
    }
  };
  entries.forEach(walk);
  return [...seen];
};

const where = (root) => {
  const branch = tryGit(['rev-parse', '--abbrev-ref', 'HEAD'], root);
  const upstream = tryGit(['rev-parse', '--abbrev-ref', '@{u}'], root);
  const ahead = upstream ? Number(tryGit(['rev-list', '--count', `${upstream}..HEAD`], root)) : null;
  return {
    lane: process.env.BENCH_LANE || null,
    branch,
    upstream,
    pushed: upstream ? ahead === 0 : false,
    dirty: lines(tryGit(['status', '--porcelain'], root)).length,
  };
};

const shippedAt = (root, name) => tryGit(['rev-parse', '--short', `refs/tags/${TAG_PREFIX}${name}^{commit}`], root) || null;

const changedSince = (root, base, files) => {
  if (!files.length) return [];
  const committed = base ? lines(tryGit(['diff', '--name-only', `${base}..HEAD`, '--', ...files], root)) : [];
  const pending = lines(tryGit(['status', '--porcelain', '--', ...files], root)).map((l) => l.slice(3));
  return [...new Set([...committed, ...pending])];
};

const runCheck = (root, command) => {
  if (!command) return null;
  const out = spawnSync(command, { cwd: root, shell: true, encoding: 'utf8', timeout: CHECK_MS });
  return out.status === 0;
};

const describe = (root, step, name, target, check) => {
  const files = [...(target.paths || []), ...closure(root, target.entries || [])];
  const base = shippedAt(root, name);
  const changed = base ? changedSince(root, base, files) : null;
  return {
    step,
    name,
    run: target.run,
    tracked: Boolean(base),
    since: base,
    relevant: base ? changed.length > 0 : null,
    changed: changed ? changed.slice(0, CHANGED_SHOWN) : null,
    more: changed ? Math.max(0, changed.length - CHANGED_SHOWN) : 0,
    confirm: Boolean(target.confirm),
    folds: target.folds || null,
    ready: check ? runCheck(root, target.check) : null,
  };
};

const loadConfig = (root) => {
  const file = join(root, CONFIG);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, 'utf8'));
};

const menu = (root, check) => {
  const config = loadConfig(root);
  const targets = config ? STEPS.flatMap((step) => Object.entries(config[step] || {}).map(([name, t]) => describe(root, step, name, t, check))) : [];
  return { where: where(root), config: config ? CONFIG : null, push: config?.push || null, beforeCommit: config?.beforeCommit || [], targets };
};

const mark = (root, name, sha = 'HEAD') => {
  const config = loadConfig(root);
  const known = config && STEPS.some((step) => config[step]?.[name]);
  if (!known) throw new Error(`${name} is not a deploy or release target in ${CONFIG}`);
  const commit = git(['rev-parse', '--verify', `${sha}^{commit}`], root);
  git(['tag', '-f', `${TAG_PREFIX}${name}`, commit], root);
  const pushed = tryGit(['push', '-f', 'origin', `refs/tags/${TAG_PREFIX}${name}`], root) !== null;
  return { name, at: commit.slice(0, 7), pushed };
};

const main = () => {
  const [command, ...args] = process.argv.slice(2);
  const root = tryGit(['rev-parse', '--show-toplevel'], process.cwd());
  if (!root) throw new Error('not inside a git repo');
  if (!command || command === 'help') return process.stdout.write(HELP);
  if (command === 'menu') return console.log(JSON.stringify(menu(root, args.includes('--check')), null, 2));
  if (command === 'mark') {
    if (!args[0]) throw new Error('mark needs a target name');
    return console.log(JSON.stringify(mark(root, args[0], args[1])));
  }
  if (command === 'where') return console.log(JSON.stringify(where(root), null, 2));
  throw new Error(`unknown command ${command}\n\n${HELP}`);
};

try {
  main();
} catch (error) {
  process.stderr.write(`bento: ${error.message}\n`);
  process.exit(1);
}
