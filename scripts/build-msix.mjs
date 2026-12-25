#!/usr/bin/env node
/**
 * Builds the Microsoft Store (MSIX) package from an already compiled
 * `cliche.exe`. Windows only: it needs `makeappx.exe` and `makepri.exe` from the
 * Windows SDK.
 *
 * Usage:
 *   pnpm tauri build --no-bundle
 *   node scripts/build-msix.mjs --out ./dist-packages/msix
 *
 * With no identity options it builds a TEST package that only installs with
 * `Add-AppxPackage -AllowUnsigned`. It signs nothing and uploads nothing.
 */

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { writeResourceIndex, writeUnplatedIcons } from './msix-icons.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'packaging', 'msix');
export const TEMPLATE_PATH = join(SOURCE, 'AppxManifest.template.xml');

/**
 * Windows accepts an unsigned package only when its publisher carries this
 * exact marker (learn.microsoft.com/windows/msix/package/unsigned-package). The
 * Store never does, so a test package cannot be submitted by mistake.
 */
export const UNSIGNED_MARKER =
  'OID.2.25.311729368913984317654407730594956997722=1';

export const TEST_IDENTITY = Object.freeze({
  displayName: 'Cliché Studio (test)',
  identityName: 'thierryvm.ClicheStudio.Test',
  publisher: `CN=ClicheStudioTest, ${UNSIGNED_MARKER}`,
  publisherDisplayName: 'thierryvm (test)',
});

/** The name reserved in Partner Center. The Store compares it to the package. */
const STORE_DISPLAY_NAME = 'Cliché Studio';

/** The Store identity needs its three values: a mix with the test one is a mistake. */
export function resolveIdentity(options) {
  const values = {
    identityName: options['identity-name'],
    publisher: options.publisher,
    publisherDisplayName: options['publisher-display-name'],
  };
  const given = Object.values(values).filter((value) => value !== undefined).length;
  if (given === 0) return TEST_IDENTITY;
  if (given === 3) return { displayName: STORE_DISPLAY_NAME, ...values };
  throw new Error(
    'Give --identity-name, --publisher and --publisher-display-name together, or none of them',
  );
}

/** A test package says so in its name, so that it is never taken for the real one. */
export function packageFileName(version, { publisher }) {
  const suffix = publisher.includes(UNSIGNED_MARKER) ? '_TEST' : '';
  return `ClicheStudio_${toPackageVersion(version)}_x64${suffix}.msix`;
}

/**
 * `0.6.7` becomes `1.6.7.0`. The Store refuses a first number of 0 and keeps
 * the fourth for itself. Adding one to the major, rather than replacing 0 by 1,
 * keeps every later version (1.0.0 -> 2.0.0.0) above the earlier ones.
 */
export function toPackageVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`Invalid release version: ${JSON.stringify(version)}`);
  const parts = match.slice(1).map(Number);
  if (parts.some((part) => part > 65534)) throw new Error(`Version number too large: ${version}`);
  return `${parts[0] + 1}.${parts[1]}.${parts[2]}.0`;
}

function escapeXml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Fills the manifest template. Pure function, tested in `build-msix.test.mjs`. */
export function renderManifest(
  template,
  { version, displayName, identityName, publisher, publisherDisplayName },
) {
  if (!/^[A-Za-z0-9.-]{3,50}$/.test(identityName)) {
    throw new Error(`Invalid package identity name: ${JSON.stringify(identityName)}`);
  }
  if (!/^CN=\S/.test(publisher)) {
    throw new Error(`Invalid publisher (expected CN=...): ${JSON.stringify(publisher)}`);
  }
  if (publisherDisplayName.trim() === '') throw new Error('Empty publisher display name');

  const values = {
    DISPLAY_NAME: displayName,
    IDENTITY_NAME: identityName,
    PUBLISHER: publisher,
    PUBLISHER_DISPLAY_NAME: publisherDisplayName,
    PACKAGE_VERSION: toPackageVersion(version),
  };
  // The first comment documents the placeholders and must not be filled in.
  return template.replace(/<!--[\s\S]*?-->\s*/g, '').replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`Unknown placeholder in the manifest: ${key}`);
    return escapeXml(values[key]);
  });
}

/** A tool of the newest installed Windows SDK. */
function findSdkTool(tool) {
  const kits = join(
    process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
    'Windows Kits',
    '10',
    'bin',
  );
  const candidates = existsSync(kits)
    ? readdirSync(kits)
        .filter((name) => /^10\.\d+\.\d+\.\d+$/.test(name))
        .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
        .map((name) => join(kits, name, 'x64', tool))
        .filter((path) => existsSync(path))
    : [];
  const newest = candidates.at(-1);
  if (!newest) throw new Error(`${tool} not found under ${kits}: install the Windows SDK`);
  return newest;
}

function readOptions(argv) {
  const names = ['exe', 'out', 'identity-name', 'publisher', 'publisher-display-name'];
  const options = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i].replace(/^--/, '');
    if (!argv[i].startsWith('--') || !names.includes(name) || argv[i + 1] === undefined) {
      throw new Error(`Unknown or incomplete option: ${argv[i]}`);
    }
    options[name] = argv[i + 1];
  }
  return options;
}

function main() {
  const options = readOptions(process.argv.slice(2));
  const exe = resolve(options.exe ?? join(ROOT, 'src-tauri', 'target', 'release', 'cliche.exe'));
  const out = resolve(options.out ?? join(ROOT, 'dist-packages', 'msix'));
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  if (!existsSync(exe)) throw new Error(`${exe} not found: run "pnpm tauri build --no-bundle" first`);

  const identity = resolveIdentity(options);
  const manifest = renderManifest(readFileSync(TEMPLATE_PATH, 'utf8'), { version, ...identity });

  const layout = join(out, 'layout');
  rmSync(layout, { recursive: true, force: true });
  mkdirSync(layout, { recursive: true });
  writeFileSync(join(layout, 'AppxManifest.xml'), manifest);
  const assets = join(layout, 'Assets');
  cpSync(join(SOURCE, 'Assets'), assets, { recursive: true });
  writeUnplatedIcons(join(ROOT, 'src-tauri', 'icons', 'icon.ico'), assets);
  writeResourceIndex({
    makepri: findSdkTool('makepri.exe'),
    layout,
    config: join(out, 'priconfig.xml'),
  });
  cpSync(exe, join(layout, 'cliche.exe'));
  cpSync(join(ROOT, 'LICENSE'), join(layout, 'LICENSE'));

  const target = join(out, packageFileName(version, identity));
  execFileSync(findSdkTool('makeappx.exe'), ['pack', '/o', '/d', layout, '/p', target], {
    stdio: 'inherit',
  });
  console.log(`\nOK: ${target}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
