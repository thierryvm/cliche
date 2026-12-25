import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  TEMPLATE_PATH,
  TEST_IDENTITY,
  UNSIGNED_MARKER,
  renderManifest,
  toPackageVersion,
} from './build-msix.mjs';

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
