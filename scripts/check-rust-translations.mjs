#!/usr/bin/env node
// French left alone in a Rust message, where it would stay in French whatever the
// language chosen: « Écran 1 » was there after everything else had been translated.
// Every sentence somebody can read goes through `tr!("français", "English")`.
//
// KNOWN BLIND SPOT: a sentence with no accent and none of the words below.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'src-tauri', 'src');

/** Where French is read or compared, and translated on its way out by `language.rs`. */
const EXEMPT = ['secrets', 'secrets.rs', 'language.rs'].map((name) => join(SRC, name));

/** The keys, as the interface receives them: `src/i18n/keycaps.ts` translates them. */
const KEY_CAPS = new Set(['Échap', 'Imp. écran', 'Arrêt déf.']);

const FRENCH =
  /[àâçéèêëîïôùûœÀÂÇÉÈÊÎÔ«»]|\b(le|la|les|une|des|du|de|dans|pour|avec|aucune?|introuvable|illisible|dossier|fichier|copie)\b/;
const LITERAL = '"(?:[^"\\\\]|\\\\.)*"';
const BOTH = new RegExp(`\\btr!\\(\\s*${LITERAL}\\s*,\\s*${LITERAL}`, 'g');
const ANNOTATED = /const ANNOTATED.*;/;

function filesUnder(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((item) => {
    const path = join(directory, item.name);
    if (EXEMPT.includes(path)) return [];
    if (item.isDirectory()) return filesUnder(path);
    return item.name.endsWith('.rs') && !/tests\.rs$/.test(item.name) ? [path] : [];
  });
}

const blank = (text) => text.replace(/[^\n]/g, ' ');

function frenchIn(source) {
  const tests = source.search(/#\[cfg\(test\)\]\s*mod \w+ \{/);
  const code = (tests === -1 ? source : source.slice(0, tests))
    .replace(/^\s*\/\/.*$/gm, blank)
    .replace(ANNOTATED, blank)
    .replace(BOTH, blank);
  return [...code.matchAll(new RegExp(LITERAL, 'g'))]
    .filter(([literal]) => {
      const text = literal.slice(1, -1);
      return !KEY_CAPS.has(text) && FRENCH.test(text.replaceAll('Cliché', ''));
    })
    .map((match) => ({ line: code.slice(0, match.index).split('\n').length, text: match[0] }));
}

const sample = 'a(tr!("Écran", "Screen"));\n// "raté"\nformat!("Écran {n}"); "Cliché"; "fichier perdu"';
if (frenchIn(sample).map(({ line, text }) => line + text).join() !== '3"Écran {n}",3"fichier perdu"') {
  throw new Error(`the reader failed its own sample: ${JSON.stringify(frenchIn(sample))}`);
}

const files = filesUnder(SRC);
const failures = files.flatMap((path) =>
  frenchIn(readFileSync(path, 'utf8')).map(
    ({ line, text }) => `${relative(root, path).replaceAll('\\', '/')}:${line}: ${text}`,
  ),
);
if (failures.length > 0) {
  console.error('FAIL: French outside tr!, so French in the English version too.\n');
  for (const failure of failures) console.error(`  ${failure}`);
  process.exit(1);
}
console.log(`OK: no French left alone in ${files.length} Rust files.`);
