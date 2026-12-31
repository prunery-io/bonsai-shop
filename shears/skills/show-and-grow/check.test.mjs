import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

function check(page) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(HERE, 'check.mjs'), page], { encoding: 'utf8' });
  return { status, said: `${stdout}${stderr}` };
}

function checkChanged(change) {
  const folder = mkdtempSync(join(tmpdir(), 'show-and-grow-'));
  try {
    cpSync(join(HERE, 'example'), folder, { recursive: true });
    const page = join(folder, 'index.html');
    const html = readFileSync(page, 'utf8');
    writeFileSync(page, change(html, folder) ?? html);
    return check(page);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const addToFooter = (markup) => (html) => html.replace('</footer>', () => `${markup}</footer>`);

test('the example is clean', () => {
  assert.deepEqual(check(join(HERE, 'example', 'index.html')), { status: 0, said: 'clean: 10 pictures, 3 screens in dark and light\n' });
});

test('an empty template lists what is left to fill in', () => {
  const { status, said } = check(join(HERE, 'template.html'));
  assert.equal(status, 1);
  assert.match(said, /placeholders}} left/);
});

const BROKEN = [
  ['a picture with its location in it', (html, folder) => appendFileSync(join(folder, 'img', 'monitor.webp'), 'EXIF\0\0\0\0'), /photo details.*img\/monitor\.webp/],
  ['a comment left in the page', addToFooter('<!-- ask about this -->'), /a comment in the page/],
  ['a font from another site', (html) => html.replace('</head>', '<link rel="stylesheet" href="https://fonts.example.com/a.css"></head>'), /loads a file from fonts\.example\.com/],
  ['a picture from another site', addToFooter('<img src="https://pics.example.com/a.webp" width="1" height="1" alt="A">'), /loads a file from pics\.example\.com/],
  ['a single quoted picture that is missing', addToFooter("<img src='img/gone.webp' width='1' height='1' alt='Gone'>"), /missing picture: img\/gone\.webp/],
  ['a picture nobody uses', (html, folder) => writeFileSync(join(folder, 'img', 'extra.webp'), ''), /picture nobody uses, delete it: img\/extra\.webp/],
  ['a screen with no size', (html) => html.replace(/"width": \d+, /, ''), /screen home needs width/],
  ['a fourth question', (html) => html.replace('</ol>', '<li><h3>Three?</h3></li><li><h3>Four?</h3></li></ol>'), /4 questions/],
  ['a list that is not JSON', (html) => html.replace('"modes": [', '"modes": [['), /^the screens list isn't valid JSON/],
  ['a list with no screens', (html) => html.replace(/"screens": \[[\s\S]*?\n {2}\]/, '"screens": []'), /^the screens list needs/],
];

for (const [what, change, expected] of BROKEN) {
  test(`${what} is caught`, () => {
    const { status, said } = checkChanged(change);
    assert.equal(status, 1);
    assert.match(said, expected);
  });
}

test('a > in the alt text is fine', () => {
  assert.equal(checkChanged((html) => html.replace('alt="The old monitor', 'alt="Over > 400, the old monitor')).status, 0);
});

test('a page that is not there says so', () => {
  assert.match(check(join(HERE, 'nowhere', 'index.html')).said, /^no page at /);
});
