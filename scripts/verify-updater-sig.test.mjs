import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { buildLatestManifest } from './generate-latest-json.mjs';
import {
  parseMinisignPublicKey,
  readRepoPubkey,
  verifyManifestDirectory,
  verifyMinisignBytes,
} from './verify-updater-sig.mjs';

const REPO_ROOT = resolve(process.cwd());

// Official throwaway minisign test vector (payload = "test", algorithm "Ed").
const TEST_PUBKEY_TEXT =
  'untrusted comment: minisign public key: A49EF4746FA6E6D7\n' +
  'RWTX5qZvdPSepDGWg2bz8n6ArQnBMwgQK1geVosorcbLzcunD+KJ+cYe';
const TEST_SIG_TEXT =
  'untrusted comment: signature from tauri secret key\n' +
  'RUTX5qZvdPSepPF2zsjvP/L/TQtBLRnWRvaq+4omK1UEugtQp/USrGiI1v762sDy3id3aor7bRC9ETyeot6lMHHrWoZ5hjUM1Qc=\n' +
  'trusted comment: timestamp:1791649051\tfile:payload\tversion:2.0.0\n' +
  'DDq2CLOEl5cQmC2eJRHlnZPVViOZsu1CjpPKQoei4A/XBfkDqGO0B+QMrcrHgEQ5qV3mne75tdFWhJpqUXh9AA==';

// Official minisign-verify prehashed test vector (payload = "test", algorithm "ED").
const PREHASHED_PUBKEY_TEXT =
  'untrusted comment: minisign public key E7620F1842B4E81F\n' +
  'RWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3';
const PREHASHED_SIG_TEXT =
  'untrusted comment: signature from minisign secret key\n' +
  'RUQf6LRCGA9i559r3g7V1qNyJDApGip8MfqcadIgT9CuhV3EMhHoN1mGTkUidF/z7SrlQgXdy8ofjb7bNJJylDOocrCo8KLzZwo=\n' +
  'trusted comment: timestamp:1633700835\tfile:test\tprehashed\n' +
  'wLMDjy9FLAuxZ3q4NlEvkgtyhrr0gtTu6KC4KBJdITbbOeAi1zBIYo0v4iTgt8jJpIidRJnp94ABQkJAgAooBQ==';

const b64 = (text) => Buffer.from(text, 'utf8').toString('base64');

describe('minisign updater verification script', () => {
  it('reads and parses the embedded production pubkey from tauri.conf.json', () => {
    const repoPubkey = readRepoPubkey(REPO_ROOT);
    const parsed = parseMinisignPublicKey(repoPubkey);
    expect(parsed.keyId.toString('hex')).toHaveLength(16);
  });

  it('verifies valid Ed and prehashed ED minisign signatures', () => {
    const res1 = verifyMinisignBytes(
      Buffer.from('test', 'utf8'),
      b64(TEST_SIG_TEXT),
      b64(TEST_PUBKEY_TEXT),
    );
    expect(res1.alg).toBe('ED');
    expect(res1.trustedComment).toContain('version:2.0.0');

    const res2 = verifyMinisignBytes(
      Buffer.from('test', 'utf8'),
      b64(PREHASHED_SIG_TEXT),
      b64(PREHASHED_PUBKEY_TEXT),
    );
    expect(res2.alg).toBe('ED');
  });

  it('rejects tampered payloads, wrong keys, and malformed signatures (fail-closed)', () => {
    const pubkey = b64(TEST_PUBKEY_TEXT);
    const sig = b64(TEST_SIG_TEXT);
    const repoPubkey = readRepoPubkey(REPO_ROOT);

    expect(() => verifyMinisignBytes(Buffer.from('Test', 'utf8'), sig, pubkey)).toThrow(/FAILED/i);
    expect(() => verifyMinisignBytes(Buffer.from('test', 'utf8'), sig, repoPubkey)).toThrow(
      /key ID mismatch/i,
    );
    expect(() => verifyMinisignBytes(Buffer.from('test', 'utf8'), '', pubkey)).toThrow();
    expect(() => verifyMinisignBytes(Buffer.from('test', 'utf8'), 'invalid!!!', pubkey)).toThrow();
  });

  it('builds latest.json and verifies all platform artifacts end-to-end', () => {
    const workDir = mkdtempSync(join(tmpdir(), 'cliche-updater-test-'));
    try {
      const exeName = 'Cliche_0.6.6_x64-setup.exe';
      const macName = 'Cliche_0.6.6_aarch64.app.tar.gz';
      const debName = 'Cliche_0.6.6_amd64.deb';
      const sigB64 = b64(TEST_SIG_TEXT);

      writeFileSync(join(workDir, exeName), Buffer.from('test', 'utf8'));
      writeFileSync(join(workDir, `${exeName}.sig`), sigB64, 'utf8');
      writeFileSync(join(workDir, macName), Buffer.from('test', 'utf8'));
      writeFileSync(join(workDir, `${macName}.sig`), sigB64, 'utf8');
      writeFileSync(join(workDir, debName), Buffer.from('test', 'utf8'));
      writeFileSync(join(workDir, `${debName}.sig`), sigB64, 'utf8');

      const manifest = buildLatestManifest({
        version: '0.6.6',
        tag: 'v0.6.6',
        notes: 'Test release',
        artifactsDir: workDir,
      });

      const manifestPath = join(workDir, 'latest.json');
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

      const verified = verifyManifestDirectory(manifestPath, workDir, b64(TEST_PUBKEY_TEXT));
      expect(verified).toHaveLength(3);
      expect(verified.map((v) => v.target)).toEqual([
        'windows-x86_64',
        'darwin-aarch64',
        'linux-x86_64-deb',
      ]);

      // Flipping a single byte in the finalized artifact must fail CI verification.
      writeFileSync(join(workDir, exeName), Buffer.from('tampered', 'utf8'));
      expect(() =>
        verifyManifestDirectory(manifestPath, workDir, b64(TEST_PUBKEY_TEXT)),
      ).toThrow(/FAILED/i);
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  });

  it('guarantees updater.rs no longer shells out to curl or uses WinHTTP', () => {
    const updaterRs = readFileSync(join(REPO_ROOT, 'src-tauri', 'src', 'updater.rs'), 'utf8');
    expect(updaterRs).not.toMatch(/Command::new\("curl"\)/);
    expect(updaterRs).not.toMatch(/WinHttpOpen/);
  });
});
