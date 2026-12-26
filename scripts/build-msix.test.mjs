import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  TEMPLATE_PATH,
  TEST_IDENTITY,
  UNSIGNED_MARKER,
  packageFileName,
  renderManifest,
  resolveIdentity,
  toPackageVersion,
} from './build-msix.mjs';
import { ICON_SIZES, readIcoImages, unplatedIcons } from './msix-icons.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const template = readFileSync(TEMPLATE_PATH, 'utf8');
const render = (overrides = {}) =>
  renderManifest(template, { version: '0.6.7', ...TEST_IDENTITY, ...overrides });

describe('package version', () => {
  it('never starts with 0 and leaves the fourth number to the Store', () => {
    expect(toPackageVersion('0.6.7')).toBe('1.6.7.0');
    expect(toPackageVersion('1.0.0')).toBe('2.0.0.0');
  });

  it('refuses anything that is not a plain release', () => {
    for (const bad of ['0.6', 'v0.6.7', '0.6.7-beta.1', '0.6.70000', '']) {
      expect(() => toPackageVersion(bad)).toThrow();
    }
  });
});

describe('package identity', () => {
  const store = {
    'identity-name': 'Example.App',
    publisher: 'CN=00000000-0000-0000-0000-000000000000',
    'publisher-display-name': 'Example',
  };

  it('is the test one by default, and says so everywhere it can be seen', () => {
    const identity = resolveIdentity({});
    expect(identity).toBe(TEST_IDENTITY);
    expect(packageFileName('0.6.7', identity)).toBe('ClicheStudio_1.6.7.0_x64_TEST.msix');
    const names = [...render(identity).matchAll(/[^r/]DisplayName(?:="|>)([^"<]+)/g)];
    expect(names.map((match) => match[1])).toEqual(Array(3).fill('Cliché Studio (test)'));
  });

  it('is the Store one when the three values are given', () => {
    const identity = resolveIdentity(store);
    expect(packageFileName('0.6.7', identity)).toBe('ClicheStudio_1.6.7.0_x64.msix');
    expect(render(identity)).toContain('<DisplayName>Cliché Studio</DisplayName>');
    expect(render(identity)).not.toMatch(/\(test\)|\.Test/);
  });

  it('is never a mix of both', () => {
    for (const missing of Object.keys(store)) {
      const partial = Object.fromEntries(Object.entries(store).filter(([key]) => key !== missing));
      expect(() => resolveIdentity(partial)).toThrow(/together/);
    }
  });
});

describe('taskbar icons', () => {
  const ico = readFileSync(join(ROOT, 'src-tauri', 'icons', 'icon.ico'));

  it('exist in every size Microsoft asks for, for both themes', () => {
    const icons = new Map(unplatedIcons(ico));
    expect(icons.size).toBe(ICON_SIZES.length * 2);
    for (const size of ICON_SIZES) {
      const png = icons.get(`Square44x44Logo.targetsize-${size}_altform-unplated.png`);
      // The header of a PNG gives its real width and height.
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
      expect(icons.has(`Square44x44Logo.targetsize-${size}_altform-lightunplated.png`)).toBe(true);
    }
  });

  it('refuses a file that is not an icon', () => {
    expect(() => readIcoImages(Buffer.from('not an icon'))).toThrow(/ico/);
  });
});

describe('Store package manifest', () => {
  it('fills every placeholder', () => {
    const xml = render();
    expect(xml).not.toMatch(/\{\{|\}\}/);
    expect(xml).toContain('Version="1.6.7.0"');
    expect(xml).toContain('Name="thierryvm.ClicheStudio.Test"');
    expect(xml.startsWith('<?xml')).toBe(true);
  });

  it('escapes the values it is given', () => {
    expect(render({ publisherDisplayName: 'A & <B>' })).toContain('A &amp; &lt;B&gt;');
  });

  it('refuses an identity Partner Center could not have given', () => {
    expect(() => render({ identityName: 'a b' })).toThrow(/identity/);
    expect(() => render({ publisher: 'thierryvm' })).toThrow(/publisher/);
    expect(() => render({ publisherDisplayName: ' ' })).toThrow(/display name/);
  });

  it('marks the default package as a test that the Store would refuse', () => {
    expect(TEST_IDENTITY.publisher).toContain(UNSIGNED_MARKER);
  });

  it('asks for full trust and nothing else', () => {
    const capabilities = [...render().matchAll(/Capability Name="([^"]+)"/g)].map((m) => m[1]);
    expect(capabilities).toEqual(['runFullTrust']);
  });

  it('declares the startup task Rust switches, off by default', () => {
    const rust = readFileSync(join(ROOT, 'src-tauri', 'src', 'packaged.rs'), 'utf8');
    const id = /STARTUP_TASK_ID: &str = "([^"]+)"/.exec(rust)?.[1];
    expect(id).toBeTruthy();
    expect(render()).toMatch(new RegExp(`TaskId="${id}"\\s+Enabled="false"`));
  });
});
