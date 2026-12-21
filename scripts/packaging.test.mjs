import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  buildHomebrewCask,
  writeHomebrewCask,
} from './generate-homebrew-cask.mjs';
import {
  PACKAGE_ID,
  buildWingetManifests,
  writeWingetManifests,
} from './generate-winget-manifests.mjs';

const SAMPLE_SHA = 'a'.repeat(64);
const SAMPLE_SHA_MIXED = '0123456789abcdef'.repeat(4);

describe('winget manifest generator (thierryvm.Cliche)', () => {
  it('generates all 4 ManifestVersion 1.9.0 YAML files with valid metadata and uppercase SHA-256', () => {
    const manifests = buildWingetManifests({
      version: '0.6.5',
      sha256: SAMPLE_SHA_MIXED,
      releaseDate: '2026-12-21',
    });

    expect(Object.keys(manifests).sort()).toEqual([
      `${PACKAGE_ID}.installer.yaml`,
      `${PACKAGE_ID}.locale.en-US.yaml`,
      `${PACKAGE_ID}.locale.fr-FR.yaml`,
      `${PACKAGE_ID}.yaml`,
    ]);

    const versionYaml = manifests[`${PACKAGE_ID}.yaml`];
    expect(versionYaml).toContain('PackageIdentifier: thierryvm.Cliche');
    expect(versionYaml).toContain('PackageVersion: 0.6.5');
    expect(versionYaml).toContain('ManifestVersion: 1.9.0');

    const installerYaml = manifests[`${PACKAGE_ID}.installer.yaml`];
    expect(installerYaml).toContain('InstallerType: nullsoft');
    expect(installerYaml).toContain('Architecture: x64');
    expect(installerYaml).toContain(
      'InstallerUrl: https://github.com/thierryvm/cliche/releases/download/v0.6.5/Cliche_0.6.5_x64-setup.exe',
    );
    expect(installerYaml).toContain(`InstallerSha256: ${SAMPLE_SHA_MIXED.toUpperCase()}`);
    expect(installerYaml).toContain('ReleaseDate: 2026-12-21');

    const enLocale = manifests[`${PACKAGE_ID}.locale.en-US.yaml`];
    expect(enLocale).toContain('License: GPL-3.0-only');
    expect(enLocale).toContain('Publisher: thierryvm');
    expect(enLocale).toContain('PrivacyUrl: https://github.com/thierryvm/cliche/blob/main/PRIVACY.md');

    const frLocale = manifests[`${PACKAGE_ID}.locale.fr-FR.yaml`];
    expect(frLocale).toContain('PackageLocale: fr-FR');
    expect(frLocale).toContain('License: GPL-3.0-only');
  });

  it('rejects invalid semver, bad SHA-256, or untrusted download URLs', () => {
    expect(() =>
      buildWingetManifests({ version: 'not-semver', sha256: SAMPLE_SHA }),
    ).toThrow(/Invalid semantic version/);

    expect(() =>
      buildWingetManifests({ version: '0.6.5', sha256: 'deadbeef' }),
    ).toThrow(/Invalid SHA-256/);

    expect(() =>
      buildWingetManifests({
        version: '0.6.5',
        sha256: SAMPLE_SHA,
        installerUrl: 'https://evil.example.com/Cliche_0.6.5_x64-setup.exe',
      }),
    ).toThrow(/Untrusted installer URL/);
  });

  it('writes all 4 winget manifests cleanly to disk', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cliche-winget-'));
    try {
      const files = writeWingetManifests({
        version: '0.6.5',
        sha256: SAMPLE_SHA,
        releaseDate: '2026-12-21',
        outDir: tmp,
      });
      expect(files).toHaveLength(4);
      const installer = readFileSync(join(tmp, `${PACKAGE_ID}.installer.yaml`), 'utf8');
      expect(installer).toContain(`InstallerSha256: ${SAMPLE_SHA.toUpperCase()}`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('Homebrew Cask generator (Casks/cliche.rb)', () => {
  it('generates a valid Cask with lowercase SHA-256, GitHub DMG URL, and honest Gatekeeper caveats', () => {
    const cask = buildHomebrewCask({
      version: '0.6.5',
      sha256: SAMPLE_SHA_MIXED.toUpperCase(),
    });

    expect(cask).toContain('cask "cliche" do');
    expect(cask).toContain('version "0.6.5"');
    expect(cask).toContain(`sha256 "${SAMPLE_SHA_MIXED.toLowerCase()}"`);
    expect(cask).toContain(
      'url "https://github.com/thierryvm/cliche/releases/download/v#{version}/Cliche_#{version}_aarch64.dmg"',
    );
    expect(cask).toContain('app "Cliche.app"');
    expect(cask).toContain('caveats <<~EOS');
    expect(cask).toContain('NOT Apple-notarized');
    expect(cask).toContain('xattr -cr /Applications/Cliche.app');
  });

  it('rejects bad hashes and untrusted URLs and writes Casks/cliche.rb to disk', () => {
    expect(() =>
      buildHomebrewCask({ version: '0.6.5', sha256: 'short' }),
    ).toThrow(/Invalid SHA-256/);

    expect(() =>
      buildHomebrewCask({
        version: '0.6.5',
        sha256: SAMPLE_SHA,
        url: 'http://insecure.example.com/cliche.dmg',
      }),
    ).toThrow(/Untrusted Cask URL/);

    const tmp = mkdtempSync(join(tmpdir(), 'cliche-cask-'));
    try {
      const target = join(tmp, 'Casks', 'cliche.rb');
      writeHomebrewCask({ version: '0.6.5', sha256: SAMPLE_SHA, outPath: target });
      const written = readFileSync(target, 'utf8');
      expect(written).toContain('cask "cliche" do');
      expect(written).toContain('xattr -cr /Applications/Cliche.app');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
