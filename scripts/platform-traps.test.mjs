import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trapsInCode, trapsInNames } from './platform-traps.mjs';

const breaks = (source, file) => trapsInCode(source, file).flatMap((trap) => trap.breaks);

test('code that can only work somewhere else is caught', () => {
  assert.deepEqual(breaks('import fcntl\n', 'a.py'), ['windows']);
  assert.deepEqual(breaks('open(path, "w")\n', 'a.py'), ['windows']);
  assert.deepEqual(breaks('subprocess.run(["x"], text=True)\n', 'a.py'), ['windows']);
  assert.deepEqual(breaks('spawn("npm", ["test"])\n', 'a.mjs'), ['windows']);
  assert.deepEqual(breaks('new URL("a", import.meta.url).pathname\n', 'a.mjs'), ['windows']);
  assert.deepEqual(breaks("execFile('osascript', ['-e'])\n", 'a.mjs'), ['linux', 'windows']);
  assert.deepEqual(breaks("readFile('/proc/meminfo')\n", 'a.mjs'), ['mac', 'windows']);
  assert.deepEqual(breaks('#!/usr/bin/env python3\nimport pwd\n', 'cart'), ['windows']);
});

test('code that already handles it is left alone', () => {
  assert.deepEqual(breaks('try:\n    import fcntl\nexcept ImportError:\n    fcntl = None\n', 'a.py'), []);
  assert.deepEqual(breaks('open(path, "rb")\nopen(path, encoding="utf-8")\n', 'a.py'), []);
  assert.deepEqual(breaks("if (process.platform === 'darwin') execFile('osascript')\n", 'a.mjs'), []);
  assert.deepEqual(breaks("readFile('/proc/meminfo').catch(() => null)\n", 'a.mjs'), []);
  assert.deepEqual(breaks("const WORDS = new Set(['make', 'xcodebuild'])\n", 'a.mjs'), []);
});

test('file names have to work everywhere', () => {
  assert.deepEqual(trapsInNames(['a/what?.md', 'a/con.txt', 'a/B.md', 'a/b.md', 'a/fine.md']).map(({ file }) => file), ['a/what?.md', 'a/con.txt', 'a/b.md']);
});
