#!/usr/bin/env node
/**
 * Generates Microsoft winget ManifestVersion 1.9.0 YAML manifests for
 * `thierryvm.Cliche` (Windows x64 NSIS installer).
 *
 * Usage:
 *   node scripts/generate-winget-manifests.mjs \
 *     --version 0.6.5 \
 *     --sha256 <64-hex-sha256> \
 *     --out ./dist-packages/winget \
 *     [--date 2026-12-21]
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const PACKAGE_ID = 'thierryvm.Cliche';
export const REPO_SLUG = 'thierryvm/cliche';
export const ALLOWED_URL_PREFIX = `https://github.com/${REPO_SLUG}/releases/download/`;

export function validateSemver(version) {
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error(`Invalid semantic version: ${JSON.stringify(version)}`);
  }
  return version;
}

export function validateSha256(sha256) {
  if (typeof sha256 !== 'string' || !/^[0-9a-fA-F]{64}$/.test(sha256.trim())) {
    throw new Error(`Invalid SHA-256 hex digest (expected 64 hex chars): ${JSON.stringify(sha256)}`);
  }
  return sha256.trim().toUpperCase();
}

export function validateReleaseUrl(url) {
  if (typeof url !== 'string' || !url.startsWith(ALLOWED_URL_PREFIX)) {
    throw new Error(`Untrusted installer URL (must start with ${ALLOWED_URL_PREFIX}): ${url}`);
  }
  return url;
}

/**
 * Builds the 4 YAML manifest files required by `microsoft/winget-pkgs`.
 * Pure function — directly unit-tested in `scripts/packaging.test.mjs`.
 */
export function buildWingetManifests({
  version,
  sha256,
  releaseDate = new Date().toISOString().slice(0, 10),
  installerUrl,
}) {
  const cleanVersion = validateSemver(version);
  const upperSha = validateSha256(sha256);
  const url = validateReleaseUrl(
    installerUrl ?? `${ALLOWED_URL_PREFIX}v${cleanVersion}/Cliche_${cleanVersion}_x64-setup.exe`,
  );

  if (!/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) {
    throw new Error(`Invalid ISO release date (expected YYYY-MM-DD): ${releaseDate}`);
  }

  const versionYaml = [
    '# yaml-language-server: $schema=https://aka.ms/winget-manifest.version.1.9.0.schema.json',
    '',
    `PackageIdentifier: ${PACKAGE_ID}`,
    `PackageVersion: ${cleanVersion}`,
    'DefaultLocale: en-US',
    'ManifestType: version',
    'ManifestVersion: 1.9.0',
    '',
  ].join('\n');

  const installerYaml = [
    '# yaml-language-server: $schema=https://aka.ms/winget-manifest.installer.1.9.0.schema.json',
    '',
    `PackageIdentifier: ${PACKAGE_ID}`,
    `PackageVersion: ${cleanVersion}`,
    'InstallerLocale: fr-FR',
    'InstallerType: nullsoft',
    'Scope: user',
    'UpgradeBehavior: install',
    `ReleaseDate: ${releaseDate}`,
    'Installers:',
    '  - Architecture: x64',
    `    InstallerUrl: ${url}`,
    `    InstallerSha256: ${upperSha}`,
    'ManifestType: installer',
    'ManifestVersion: 1.9.0',
    '',
  ].join('\n');

  const localeEnYaml = [
    '# yaml-language-server: $schema=https://aka.ms/winget-manifest.defaultLocale.1.9.0.schema.json',
    '',
    `PackageIdentifier: ${PACKAGE_ID}`,
    `PackageVersion: ${cleanVersion}`,
    'PackageLocale: en-US',
    'Publisher: thierryvm',
    `PublisherUrl: https://github.com/thierryvm`,
    `PublisherSupportUrl: https://github.com/${REPO_SLUG}/issues`,
    `PrivacyUrl: https://github.com/${REPO_SLUG}/blob/main/PRIVACY.md`,
    'Author: thierryvm',
    'PackageName: Cliché Studio',
    `PackageUrl: https://github.com/${REPO_SLUG}`,
    'License: GPL-3.0-only',
    `LicenseUrl: https://github.com/${REPO_SLUG}/blob/main/LICENSE`,
    'Copyright: Copyright (c) 2026 thierryvm',
    'ShortDescription: 100% local screenshot studio with multi-capture session tray, 1-click AI batch paste, 16-tool editor, and local OCR.',
    'Description: >- ',
    '  Cliché Studio is a fast, 100% local screenshot studio built with Rust and Tauri v2.',
    '  Stack multiple captures in a session tray, redact secrets destructively, annotate with 16 tools,',
    '  and paste the entire batch into AI assistants, PRs, or chat apps in a single Ctrl+V.',
    'Moniker: cliche',
    'Tags:',
    '  - screenshot',
    '  - screen-capture',
    '  - annotation',
    '  - ocr',
    '  - gif-recorder',
    '  - local-first',
    `ReleaseNotesUrl: https://github.com/${REPO_SLUG}/releases/tag/v${cleanVersion}`,
    'ManifestType: defaultLocale',
    'ManifestVersion: 1.9.0',
    '',
  ].join('\n');

  const localeFrYaml = [
    '# yaml-language-server: $schema=https://aka.ms/winget-manifest.locale.1.9.0.schema.json',
    '',
    `PackageIdentifier: ${PACKAGE_ID}`,
    `PackageVersion: ${cleanVersion}`,
    'PackageLocale: fr-FR',
    'Publisher: thierryvm',
    'PublisherUrl: https://github.com/thierryvm',
    `PublisherSupportUrl: https://github.com/${REPO_SLUG}/issues`,
    `PrivacyUrl: https://github.com/${REPO_SLUG}/blob/main/PRIVACY.md`,
    'Author: thierryvm',
    'PackageName: Cliché Studio',
    `PackageUrl: https://github.com/${REPO_SLUG}`,
    'License: GPL-3.0-only',
    `LicenseUrl: https://github.com/${REPO_SLUG}/blob/main/LICENSE`,
    'Copyright: Copyright (c) 2026 thierryvm',
    'ShortDescription: Studio de capture d’écran 100 % local avec bac multi-captures, collage en lot IA en 1 clic, éditeur 16 outils et OCR local.',
    `ReleaseNotesUrl: https://github.com/${REPO_SLUG}/releases/tag/v${cleanVersion}`,
    'ManifestType: locale',
    'ManifestVersion: 1.9.0',
    '',
  ].join('\n');

  return {
    [`${PACKAGE_ID}.yaml`]: versionYaml,
    [`${PACKAGE_ID}.installer.yaml`]: installerYaml,
    [`${PACKAGE_ID}.locale.en-US.yaml`]: localeEnYaml,
    [`${PACKAGE_ID}.locale.fr-FR.yaml`]: localeFrYaml,
  };
}

export function writeWingetManifests({ outDir, ...options }) {
  const manifests = buildWingetManifests(options);
  const targetDir = resolve(outDir);
  mkdirSync(targetDir, { recursive: true });
  const written = [];
  for (const [filename, content] of Object.entries(manifests)) {
    const filePath = join(targetDir, filename);
    writeFileSync(filePath, content, 'utf8');
    written.push(filePath);
  }
  return written;
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key?.startsWith('--') && value !== undefined) {
      args[key.slice(2)] = value;
      i += 1;
    }
  }
  return args;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseCliArgs(process.argv.slice(2));
  if (!args.version || !args.sha256 || !args.out) {
    console.error(
      'Usage: node scripts/generate-winget-manifests.mjs --version <X.Y.Z> --sha256 <64-hex> --out <dir> [--date YYYY-MM-DD] [--url <https://...>]',
    );
    process.exit(1);
  }
  const files = writeWingetManifests({
    version: args.version,
    sha256: args.sha256,
    outDir: args.out,
    ...(args.date ? { releaseDate: args.date } : {}),
    ...(args.url ? { installerUrl: args.url } : {}),
  });
  for (const file of files) {
    console.log(`Generated winget manifest: ${file}`);
  }
}
