import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const MAX_SEARCH_LENGTH = 600;
const MAX_IMAGE_BYTES = 600_000;
const MAX_QUESTIONS = 3;

function readScreens(html) {
  const block = html.match(/<script type="application\/json" id="screens">([\s\S]*?)<\/script>/);
  if (!block) {
    throw new Error('no screens list in the page');
  }
  return JSON.parse(block[1]);
}

function listScreenFiles({ modes, ext, screens }) {
  return modes.flatMap((mode) => screens.map((screen) => `${screen.key}-${mode}.${ext}`));
}

function listFigureFiles(html) {
  return [...html.matchAll(/<img[^>]*src="img\/([^"]+)"/g)].map((match) => match[1]);
}

function visibleText(html) {
  return html
    .replace(/<(style|script)(?![^>]*id="screens")[\s\S]*?<\/\1>/g, '')
    .replace(/<svg[\s\S]*?<\/svg>/g, '');
}

function findTextProblems(html) {
  const text = visibleText(html);
  const problems = [];
  if (/\{\{/.test(html)) {
    problems.push(`${html.match(/\{\{/g).length} {{placeholders}} left`);
  }
  if (/[\u2013\u2014]/.test(text)) {
    problems.push('an em or en dash in the copy');
  }
  if (!text.includes('<h2>Where it stands</h2>')) {
    problems.push('no "Where it stands" at the end');
  }
  const search = html.match(/name="claude:search" content="([^"]*)"/)?.[1] ?? '';
  if (!search || search.length > MAX_SEARCH_LENGTH) {
    problems.push(`claude:search is ${search.length} characters, wants 1 to ${MAX_SEARCH_LENGTH}`);
  }
  return problems;
}

function findMarkupProblems(html, modes) {
  const problems = [];
  for (const [tag] of html.matchAll(/<img(?![^>]*id="big-img")[^>]*>/g)) {
    if (!/alt="[^"]+"/.test(tag)) {
      problems.push(`no alt text: ${tag.slice(0, 80)}`);
    }
    if (!/width="\d+" height="\d+"/.test(tag)) {
      problems.push(`no width and height: ${tag.slice(0, 80)}`);
    }
  }
  if (/<td(?![^>]*data-l=)/.test(html)) {
    problems.push('a table cell has no data-l, so it loses its label on a phone');
  }
  const rows = [...html.matchAll(/<ul class="row[^"]*" id="([^"]+)"/g)].map((match) => match[1]);
  if (rows.join() !== modes.join()) {
    problems.push(`rows are [${rows}] but modes are [${modes}]`);
  }
  return problems;
}

function findQuestionProblems(html) {
  const asks = html.match(/<ol class="asks">([\s\S]*?)<\/ol>/);
  if (!asks) {
    return [];
  }
  const count = [...asks[1].matchAll(/<h3>/g)].length;
  return count >= 1 && count <= MAX_QUESTIONS ? [] : [`${count} questions under What would help, wants 1 to ${MAX_QUESTIONS}`];
}

function findImageProblems(folder, used) {
  const present = existsSync(folder) ? readdirSync(folder) : [];
  const missing = used.filter((file) => !present.includes(file)).map((file) => `missing picture: img/${file}`);
  const unused = present.filter((file) => !used.includes(file)).map((file) => `picture nobody uses, delete it: img/${file}`);
  const heavy = present
    .filter((file) => statSync(join(folder, file)).size > MAX_IMAGE_BYTES)
    .map((file) => `over ${MAX_IMAGE_BYTES / 1000} KB: img/${file}`);
  return [...missing, ...unused, ...heavy];
}

const [page] = process.argv.slice(2);
if (!page) {
  console.error('usage: node check.mjs <folder>/index.html');
  process.exit(2);
}

const html = readFileSync(resolve(page), 'utf8');
const list = readScreens(html);
const used = [...new Set([...listScreenFiles(list), ...listFigureFiles(html)])];
const problems = [
  ...findTextProblems(html),
  ...findMarkupProblems(html, list.modes),
  ...findQuestionProblems(html),
  ...findImageProblems(join(resolve(page), '..', 'img'), used),
];

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`clean: ${used.length} pictures, ${list.screens.length} screens in ${list.modes.join(' and ')}`);
