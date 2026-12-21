#!/usr/bin/env node
/**
 * Generates the Homebrew Cask formula (`Casks/cliche.rb`) for
 * `thierryvm/homebrew-tap` (`brew install --cask thierryvm/tap/cliche`).
 *
 * Includes an explicit, honest Gatekeeper caveat because macOS builds are not
 * Apple-notarized (free GPL-3.0 project without a paid Apple Developer account).
 *
 * Usage:
 *   node scripts/generate-homebrew-cask.mjs \
 *     --version 0.6.5 \
 *     --sha256 <64-hex-sha256> \
 *     --out ./dist-packages/homebrew/Casks/cliche.rb
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { ALLOWED_URL_PREFIX, REPO_SLUG, validateSemver } from './generate-winget-manifests.mjs';

export function validateLowerSha256(sha256) {
  if (typeof sha256 !== 'string' || !/^[0-9a-fA-F]{64}$/.test(sha256.trim())) {
    throw new Error(`Invalid SHA-256 hex digest (expected 64 hex chars): ${JSON.stringify(sha256)}`);
  }
  return sha256.trim().toLowerCase();
}

/**
 * Builds the `Casks/cliche.rb` Ruby Cask definition.
 * Pure function — directly unit-tested in `scripts/packaging.test.mjs`.
 */
export function buildHomebrewCask({ version, sha256, url }) {
  const cleanVersion = validateSemver(version);
  const lowerSha = validateLowerSha256(sha256);
  const dmgUrl =
    url ??
    `https://github.com/${REPO_SLUG}/releases/download/v#{version}/Cliche_#{version}_aarch64.dmg`;

  if (!dmgUrl.startsWith(ALLOWED_URL_PREFIX)) {
    throw new Error(`Untrusted Cask URL (must start with ${ALLOWED_URL_PREFIX}): ${dmgUrl}`);
  }

  return [
    'cask "cliche" do',
    '  arch arm: "aarch64"',
    '',
    `  version "${cleanVersion}"`,
    `  sha256 "${lowerSha}"`,
    '',
    `  url "${dmgUrl}"`,
    '  name "Cliché Studio"',
    '  desc "100% local screenshot studio with multi-capture tray, AI batch paste, and local OCR"',
    `  homepage "https://github.com/${REPO_SLUG}"`,
    '',
    '  livecheck do',
    '    url :url',
    '    strategy :github_latest',
    '  end',
    '',
    '  depends_on arch: :arm64',
    '',
    '  app "Cliche.app"',
    '',
    '  caveats <<~EOS',
    '    Cliché Studio is free GPL-3.0 open-source software and is NOT Apple-notarized.',
    '    macOS Gatekeeper will warn on first launch. To open it:',
    '      1. Right-click /Applications/Cliche.app -> Open (or allow it in',
    '         System Settings -> Privacy & Security), OR',
    '      2. Run: xattr -cr /Applications/Cliche.app',
    '    Then grant Screen Recording permission in System Settings so Cliché can capture displays.',
    '  EOS',
    '',
    '  zap trash: [',
    '    "~/Library/Application Support/com.thierryvm.cliche",',
    '    "~/Library/Caches/com.thierryvm.cliche",',
    '    "~/Library/Preferences/com.thierryvm.cliche.plist",',
    '  ]',
    'end',
    '',
  ].join('\n');
}

export function writeHomebrewCask({ outPath, ...options }) {
  const ruby = buildHomebrewCask(options);
  const targetPath = resolve(outPath);
  mkdirSync(dirname(targetPath), { recursive: true });
  writeFileSync(targetPath, ruby, 'utf8');
  return targetPath;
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
      'Usage: node scripts/generate-homebrew-cask.mjs --version <X.Y.Z> --sha256 <64-hex> --out <path/to/cliche.rb> [--url <https://...>]',
    );
    process.exit(1);
  }
  const written = writeHomebrewCask({
    version: args.version,
    sha256: args.sha256,
    outPath: args.out,
    ...(args.url ? { url: args.url } : {}),
  });
  console.log(`Generated Homebrew Cask: ${written}`);
}
