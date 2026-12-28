#!/usr/bin/env node
// Checks each plugin on every platform it says it runs on.
//
//   node scripts/gate.mjs                 all of them
//   node scripts/gate.mjs shears trellis  just these
//   node scripts/gate.mjs --list          what it would run
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLATFORMS, findTraps } from './platform-traps.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LIST = 'platforms.json';
const MARKET = '.claude-plugin/marketplace.json';
const LABELS = { mac: 'Mac', windows: 'Windows', linux: 'Linux' };
const HERE = { darwin: 'mac', win32: 'windows', linux: 'linux' }[process.platform];
const PYTHON = HERE === 'windows' ? 'python' : 'python3';
const ARCH = { arm64: 'linux/arm64', x64: 'linux/amd64' }[process.arch];

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const say = (line) => process.stdout.write(`${line}\n`);
const placesOf = (runs) => runs.map((platform) => LABELS[platform]).join(', ');

const problemsWith = (name, entry, readme) => {
  if (!entry) return [`${LIST} doesn't say where ${name} runs`];
  const strange = entry.runs.filter((platform) => !PLATFORMS.includes(platform));
  if (strange.length || !entry.runs.length) return [`${LIST}: ${name} runs on ${strange.join(', ') || 'nothing'}, pick from ${PLATFORMS.join(', ')}`];
  const row = readme.split('\n').find((line) => line.startsWith(`| [\`${name}\`]`));
  return row?.includes(`| ${placesOf(entry.runs)} |`) ? [] : [`README.md doesn't say ${name} runs on ${placesOf(entry.runs)}`];
};

const trapsIn = (name, runs) => {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', name], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  return findTraps({ root: ROOT, files, runs }).map(({ file, line, breaks, why }) => `${file}${line ? `:${line}` : ''} breaks on ${placesOf(breaks)}: ${why}`);
};

const hasDocker = () => spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;
const inContainer = ({ image, checks }) => checks.map((check) => `docker run --rm --platform ${ARCH} --network none -v "${ROOT}:/shop:ro" -w /shop ${image} ${check}`);
const commandsFor = ({ runs, checks, container }, docker) => [
  ...(runs.includes(HERE) ? checks.map((check) => check.replace('{python}', PYTHON)) : []),
  ...(container && docker && HERE !== 'linux' && runs.includes('linux') ? inContainer(container) : []),
];

const run = (command) => new Promise((done) => {
  const child = spawn(command, { cwd: ROOT, shell: true });
  let said = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { said += chunk; });
  child.on('close', (code) => done(code ? [`${command}\n${said.trim()}`] : []));
});

// One at a time, since tests with a time limit fail on a busy machine.
const problemsIn = async (name, entry, readme, docker) => {
  const wrong = problemsWith(name, entry, readme);
  if (wrong.length) return wrong;
  wrong.push(...trapsIn(name, entry.runs));
  for (const command of commandsFor(entry, docker)) wrong.push(...await run(command));
  return wrong;
};

const main = async () => {
  const args = process.argv.slice(2);
  const list = JSON.parse(read(LIST));
  const plugins = JSON.parse(read(MARKET)).plugins.map(({ name }) => name);
  const named = args.filter((arg) => !arg.startsWith('--'));
  const unknown = named.filter((name) => !plugins.includes(name));
  if (unknown.length) throw new Error(`no plugin called ${unknown.join(' or ')}`);
  const docker = hasDocker();
  const picked = named.length ? named : plugins;

  if (args.includes('--list')) return picked.forEach((name) => say([name, ...commandsFor(list[name], docker).map((command) => `  ${command}`)].join('\n')));

  const readme = read('README.md');
  for (const name of picked) {
    const wrong = await problemsIn(name, list[name], readme, docker);
    if (wrong.length) process.exitCode = 1;
    say(wrong.length ? `${name} failed\n${wrong.join('\n')}\n` : `${name} passed on ${placesOf(list[name].runs)}`);
  }
};

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
