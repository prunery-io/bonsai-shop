import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const MAX_SEARCH_LENGTH = 600;
const MAX_IMAGE_BYTES = 600_000;
const MAX_QUESTIONS = 3;
const VIEWER_IMAGE = 'big-img';
const IMAGE_TAG = /<img\b(?:"[^"]*"|'[^']*'|[^'">])*>/g;
const OUTSIDE_FILE = /<(?:link|script|img|source|video|audio|iframe)\b[^>]*\s(?:href|src|srcset)=["'](?:https?:)?\/\/([^/"']+)|(?:@import|url\()\s*["']?(?:https?:)?\/\/([^/"')]+)/g;
const PHOTO_DETAILS = /EXIF|XMP |Exif\0\0|eXIf|http:\/\/ns\.adobe\.com\/xap/;

function readPage(page) {
  if (!existsSync(page)) {
    throw new Error(`no page at ${page}`);
  }
  return readFileSync(page, 'utf8');
}

function parseScreens(html) {
  const block = html.match(/<script type="application\/json" id="screens">([\s\S]*?)<\/script>/);
  if (!block) {
    throw new Error('no screens list in the page');
  }
  try {
    return JSON.parse(block[1]);
  } catch (error) {
    throw new Error(`the screens list isn't valid JSON: ${error.message}`);
  }
}

function readScreens(html) {
  const list = parseScreens(html);
  if (!list.modes?.length || !list.screens?.length || !list.ext) {
    throw new Error('the screens list needs modes, ext and at least one screen');
  }
  return list;
}

function readAttribute(tag, name) {
  const match = tag.match(new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`));
  return match?.[1] ?? match?.[2] ?? '';
}

function listFigures(html) {
  return [...html.matchAll(IMAGE_TAG)].map(([tag]) => tag).filter((tag) => readAttribute(tag, 'id') !== VIEWER_IMAGE);
}

function listFigureFiles(figures) {
  return figures.map((tag) => readAttribute(tag, 'src')).filter((src) => src.startsWith('img/')).map((src) => src.slice('img/'.length));
}

function listScreenFiles({ modes, ext, screens }) {
  return modes.flatMap((mode) => screens.map((screen) => `${screen.key}-${mode}.${ext}`));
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
  if (text.includes('<!--')) {
    problems.push('a comment in the page, and anybody with the link can read it');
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

function findFigureProblems(figures) {
  return figures.flatMap((tag) => {
    const name = readAttribute(tag, 'src') || tag.slice(0, 80);
    const problems = [];
    if (!readAttribute(tag, 'alt')) {
      problems.push(`no alt text: ${name}`);
    }
    if (!Number(readAttribute(tag, 'width')) || !Number(readAttribute(tag, 'height'))) {
      problems.push(`no width and height: ${name}`);
    }
    return problems;
  });
}

function findScreenProblems(screens) {
  return screens.flatMap((screen) => {
    const missing = ['name', 'alt', 'width', 'height'].filter((field) => !screen[field]);
    return missing.length > 0 ? [`screen ${screen.key} needs ${missing.join(', ')}`] : [];
  });
}

function findMarkupProblems(html, modes) {
  const problems = [];
  if (/<td(?![^>]*data-l=)/.test(html)) {
    problems.push('a table cell has no data-l, so it loses its label on a phone');
  }
  const rows = [...html.matchAll(/<ul class="row[^"]*" id="([^"]+)"/g)].map((match) => match[1]);
  if (rows.join() !== modes.join()) {
    problems.push(`rows are [${rows}] but modes are [${modes}]`);
  }
  const hosts = new Set([...html.matchAll(OUTSIDE_FILE)].map((match) => match[1] ?? match[2]));
  return [...problems, ...[...hosts].map((host) => `loads a file from ${host}, which then sees everybody who opens the page`)];
}

function findQuestionProblems(html) {
  const asks = html.match(/<ol class="asks"[^>]*>([\s\S]*?)<\/ol>/);
  if (!asks) {
    return [];
  }
  const count = [...asks[1].matchAll(/<h3>/g)].length;
  return count >= 1 && count <= MAX_QUESTIONS ? [] : [`${count} questions under What would help, wants 1 to ${MAX_QUESTIONS}`];
}

function findFileProblems(folder, file) {
  const bytes = readFileSync(join(folder, file));
  const problems = [];
  if (bytes.length > MAX_IMAGE_BYTES) {
    problems.push(`over ${MAX_IMAGE_BYTES / 1000} KB: img/${file}`);
  }
  if (PHOTO_DETAILS.test(bytes.toString('latin1'))) {
    problems.push(`carries photo details, which can include where it was taken: img/${file}`);
  }
  return problems;
}

function findImageProblems(folder, used) {
  const present = existsSync(folder) ? readdirSync(folder) : [];
  const missing = used.filter((file) => !present.includes(file)).map((file) => `missing picture: img/${file}`);
  const unused = present.filter((file) => !used.includes(file)).map((file) => `picture nobody uses, delete it: img/${file}`);
  const shown = present.filter((file) => used.includes(file));
  return [...missing, ...unused, ...shown.flatMap((file) => findFileProblems(folder, file))];
}

function checkPage(page) {
  const html = readPage(page);
  const list = readScreens(html);
  const figures = listFigures(html);
  const used = [...new Set([...listScreenFiles(list), ...listFigureFiles(figures)])];
  const problems = [
    ...findTextProblems(html),
    ...findFigureProblems(figures),
    ...findScreenProblems(list.screens),
    ...findMarkupProblems(html, list.modes),
    ...findQuestionProblems(html),
    ...findImageProblems(join(page, '..', 'img'), used),
  ];
  if (problems.length > 0) {
    throw new Error(problems.join('\n'));
  }
  return `clean: ${used.length} pictures, ${list.screens.length} screens in ${list.modes.join(' and ')}`;
}

const [page] = process.argv.slice(2);
if (!page) {
  console.error('usage: node check.mjs <folder>/index.html');
  process.exit(2);
}

try {
  console.log(checkPage(resolve(page)));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
