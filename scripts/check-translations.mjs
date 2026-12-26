#!/usr/bin/env node
// Two things the compiler cannot see about the English version:
//
//   1. A French sentence typed straight into a screen, without `t()`: it would stay in
//      French whatever the language chosen.
//   2. An English sentence nobody asks for any more: its French key was reworded, and
//      the dictionary is growing for nothing.
//
// A sentence that goes through `t()` without a translation does not compile, so it is
// not checked here. KNOWN BLIND SPOT: a French word without an accent, in a string that is
// not JSX text, is only recognised when the dictionary holds it (« Loupe »).

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'src');
const DICTIONARY = join(SRC, 'i18n', 'english');

/** Where French is at home. */
const EXEMPT = [
  // The design page: French, and never shown by the application.
  join(SRC, 'design'),
  // The dictionaries.
  join(SRC, 'i18n'),
  // Its English is `src/i18n/strings.en.ts`, held by its type.
  join(SRC, 'strings.ts'),
  // Holds its few words in both languages, to stay light.
  join(SRC, 'film', 'words.ts'),
];

/** Shown as they are in both languages. */
const NAMES = new Set(['Français']);

const FRENCH = /[àâçéèêëîïôùûœÀÂÇÉÈÊÎÔ«»]/;
const WORD = /\p{L}{2,}/u;
const SAME_IN_BOTH = /^(OK|px|HEX|PNG|WebP|JPEG|GIF|GitHub|thierryvm|minisign|v|Studio|s)$/i;

/** A lone guillemet is punctuation being typeset, not a sentence. */
function isFrench(text) {
  const rest = text.replaceAll('Cliché', '');
  return !NAMES.has(text) && WORD.test(rest) && FRENCH.test(rest);
}

function filesUnder(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((item) => {
    const path = join(directory, item.name);
    if (EXEMPT.includes(path)) return [];
    if (item.isDirectory()) return filesUnder(path);
    return /\.tsx?$/.test(item.name) && !/\.(test|d)\.tsx?$/.test(item.name) ? [path] : [];
  });
}

function parse(path, source = readFileSync(path, 'utf8')) {
  const kind = path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, kind);
}

function isText(node) {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
}

/** The sentences `t()` and `tn()` ask for, and what is written without them. */
function read(file) {
  const asked = new Set();
  const bare = [];
  const others = [];
  const lineOf = (node) => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
  const note = (node, text) => {
    bare.push({ line: lineOf(node), text: text.replace(/\s+/g, ' ').trim() });
  };

  const visit = (node, inside) => {
    if (ts.isImportDeclaration(node)) return;
    let where = inside;
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(file);
      if (callee === 't' || callee === 'tn') where = 'translated';
      else if (callee.startsWith('console.') || callee.endsWith('Error')) where = 'log';
    }
    if (ts.isNewExpression(node)) where = 'log';

    if (isText(node)) {
      if (where === 'translated') asked.add(node.text);
      else if (where !== 'log' && isFrench(node.text)) note(node, node.text);
      else if (where !== 'log') others.push({ line: lineOf(node), text: node.text });
    } else if (ts.isTemplateExpression(node) && where === undefined) {
      const words = [node.head, ...node.templateSpans.map((span) => span.literal)]
        .map((part) => part.text)
        .join('…');
      if (isFrench(words)) note(node, words);
    } else if (ts.isJsxText(node)) {
      const words = node.text.split(/[^\p{L}]+/u).filter((word) => WORD.test(word));
      if (words.some((word) => !SAME_IN_BOTH.test(word))) note(node, node.text);
    }
    ts.forEachChild(node, (child) => visit(child, where));
  };
  visit(file, undefined);
  return { asked, bare, others };
}

/** The French sentences of a dictionary file, with their English. */
function sentencesOf(file) {
  const found = new Map();
  const visit = (node) => {
    if (ts.isPropertyAssignment(node)) found.set(node.name.text, node.initializer.text);
    else ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** The instrument is tried on a sample first: one that sees nothing would say OK too. */
function selfCheck() {
  const sample = parse(
    'sample.tsx',
    "const a = <p title=\"Éteindre\">Bonjour {t('Merci')}</p>; console.log('raté'); const b = `Écran ${1}`;",
  );
  const { asked, bare } = read(sample);
  if (!asked.has('Merci') || bare.map(({ text }) => text).join('|') !== 'Éteindre|Bonjour|Écran …') {
    throw new Error(`the reader failed its own sample: ${JSON.stringify(bare)}`);
  }
}

selfCheck();

const failures = [];

const english = new Map();
for (const name of readdirSync(DICTIONARY)) {
  if (name === 'index.ts') continue;
  for (const [french, translation] of sentencesOf(parse(join(DICTIONARY, name)))) {
    if (english.has(french)) failures.push(`src/i18n/english/${name}: "${french}" is there twice.`);
    english.set(french, translation);
  }
}

const asked = new Set();
const files = filesUnder(SRC);
for (const path of files) {
  const found = read(parse(path));
  for (const sentence of found.asked) asked.add(sentence);
  const known = found.others.filter(({ text }) => english.has(text) && english.get(text) !== text);
  for (const { line, text } of [...found.bare, ...known]) {
    const name = relative(root, path).replaceAll('\\', '/');
    failures.push(`${name}:${line}: "${text}" stays in French in the English version. Use t().`);
  }
}

for (const french of english.keys()) {
  if (!asked.has(french)) failures.push(`src/i18n/english: "${french}" is not used any more.`);
}

if (failures.length > 0) {
  console.error(`FAIL: ${failures.length} problem(s) with the English version.\n`);
  for (const failure of failures) console.error(`  ${failure}`);
  process.exit(1);
}
console.log(
  `OK: ${english.size} sentences in both languages, none typed outside t() in ${files.length} files.`,
);
