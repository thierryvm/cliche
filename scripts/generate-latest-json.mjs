#!/usr/bin/env node
/**
 * Builds a Tauri v2 static updater manifest (`latest.json`) from finalized
 * release artifacts and their companion `.sig` files.
 *
 * Usage:
 *   node scripts/generate-latest-json.mjs \
 *     --version 0.6.6 \
 *     --tag v0.6.6 \
 *     --dir ./release-artifacts \
 *     --out ./release-artifacts/latest.json \
 *     [--notes "Release notes..."] \
 *     [--repo thierryvm/cliche]
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function buildLatestManifest({
  version,
  tag,
  repo = 'thierryvm/cliche',
  notes = '',
  pubDate = new Date().toISOString(),
  artifactsDir,
}) {
  const cleanVersion = version.trim().replace(/^[vV]/, '');
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(cleanVersion)) {
    throw new Error(`Invalid semantic version: ${version}`);
  }

  const files = readdirSync(artifactsDir);
  const findAsset = (predicate) => files.find((name) => !name.endsWith('.sig') && predicate(name));

  const winExe = findAsset((n) => n.toLowerCase().endsWith('-setup.exe'));
  const macTarGz = findAsset((n) => n.toLowerCase().endsWith('.app.tar.gz'));
  const linuxAppImage = findAsset((n) => n.toLowerCase().endsWith('.appimage'));

  const linuxDeb = findAsset((n) => n.toLowerCase().endsWith('.deb'));

  const platforms = {};
  const addPlatform = (targetKey, fileName) => {
    if (!fileName) return;
    const sigPath = join(artifactsDir, `${fileName}.sig`);
    const signature = readFileSync(sigPath, 'utf8').trim();
    if (!signature) {
      throw new Error(`Empty signature file: ${sigPath}`);
    }
    platforms[targetKey] = {
      signature,
      url: `https://github.com/${repo}/releases/download/${tag}/${fileName}`,
    };
  };

  addPlatform('windows-x86_64', winExe);
  addPlatform('darwin-aarch64', macTarGz);
  addPlatform('linux-x86_64', linuxAppImage);
  // The updater looks for its own package first. Without this entry an installed
  // .deb was handed the AppImage and refused it, every time.
  addPlatform('linux-x86_64-deb', linuxDeb);

  if (Object.keys(platforms).length === 0) {
    throw new Error(`No signed updater artifacts found in ${artifactsDir}`);
  }

  return {
    version: cleanVersion,
    notes: notes.trim(),
    pub_date: pubDate,
    platforms,
  };
}

function runCli(argv) {
  const args = new Map();
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key.startsWith('--') && i + 1 < argv.length) {
      args.set(key.slice(2), argv[i + 1]);
      i += 1;
    }
  }

  const version = args.get('version');
  const tag = args.get('tag') ?? (version ? `v${version.replace(/^[vV]/, '')}` : undefined);
  const dir = args.get('dir');
  const out = args.get('out');
  if (!version || !tag || !dir || !out) {
    console.error(
      'Usage: node scripts/generate-latest-json.mjs --version <x.y.z> --tag <vX.Y.Z> --dir <dir> --out <latest.json>',
    );
    process.exit(2);
  }

  const manifest = buildLatestManifest({
    version,
    tag,
    repo: args.get('repo') ?? 'thierryvm/cliche',
    notes: args.get('notes') ?? '',
    artifactsDir: resolve(dir),
  });

  writeFileSync(resolve(out), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(
    `Generated ${out} for v${manifest.version} (${Object.keys(manifest.platforms).join(', ')})`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  try {
    runCli(process.argv.slice(2));
  } catch (error) {
    console.error(`FAIL: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
