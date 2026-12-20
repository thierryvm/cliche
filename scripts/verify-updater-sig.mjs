#!/usr/bin/env node
/**
 * Cryptographically verifies Tauri updater minisign signatures (`.sig` files
 * and `latest.json` manifests) against the minisign public key embedded in
 * `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`).
 *
 * Uses Node.js built-in `node:crypto` (Ed25519 + BLAKE2b-512) — zero npm deps.
 *
 * CLI usage:
 *   node scripts/verify-updater-sig.mjs --file <artifact> --sig <artifact.sig> [--pubkey <b64>]
 *   node scripts/verify-updater-sig.mjs --manifest <latest.json> --dir <artifacts-dir> [--pubkey <b64>]
 */

import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/** Reads `plugins.updater.pubkey` directly from `src-tauri/tauri.conf.json`. */
export function readRepoPubkey(repoRoot) {
  const confPath = join(repoRoot, 'src-tauri', 'tauri.conf.json');
  const conf = JSON.parse(readFileSync(confPath, 'utf8'));
  const pubkey = conf?.plugins?.updater?.pubkey;
  if (typeof pubkey !== 'string' || pubkey.trim().length === 0) {
    throw new Error(`Missing plugins.updater.pubkey in ${confPath}`);
  }
  return pubkey.trim();
}

/** Parses a Tauri base64-wrapped minisign public key (or raw minisign pubkey text). */
export function parseMinisignPublicKey(pubkeyInput) {
  const trimmed = pubkeyInput.trim();
  const decodedText = trimmed.startsWith('untrusted comment:')
    ? trimmed
    : Buffer.from(trimmed, 'base64').toString('utf8');

  const lines = decodedText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2 || !lines[0].startsWith('untrusted comment:')) {
    throw new Error('Malformed minisign public key header');
  }

  const keyBytes = Buffer.from(lines[1], 'base64');
  if (keyBytes.length !== 42) {
    throw new Error(`Unexpected minisign public key length: ${keyBytes.length} (expected 42)`);
  }

  const alg = keyBytes.subarray(0, 2).toString('ascii');
  if (alg !== 'Ed') {
    throw new Error(`Unsupported minisign public key algorithm: ${alg}`);
  }

  const keyId = keyBytes.subarray(2, 10);
  const rawPubKey = keyBytes.subarray(10, 42);
  const spki = Buffer.concat([ED25519_SPKI_PREFIX, rawPubKey]);
  const keyObject = crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' });

  return { keyId, keyObject };
}

/** Parses a Tauri base64-wrapped minisign signature (or raw 4-line minisign text). */
export function parseMinisignSignature(signatureInput) {
  const trimmed = signatureInput.trim();
  if (!trimmed) {
    throw new Error('Empty minisign signature');
  }

  const decodedText = trimmed.startsWith('untrusted comment:')
    ? trimmed
    : Buffer.from(trimmed, 'base64').toString('utf8');

  const lines = decodedText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => l.length > 0);

  if (lines.length !== 4) {
    throw new Error(`Expected 4 lines in minisign signature, got ${lines.length}`);
  }
  if (!lines[0].startsWith('untrusted comment:')) {
    throw new Error('Missing untrusted comment line in minisign signature');
  }
  if (!lines[2].startsWith('trusted comment: ')) {
    throw new Error('Missing trusted comment line in minisign signature');
  }

  const sigBlock = Buffer.from(lines[1].trim(), 'base64');
  if (sigBlock.length !== 74) {
    throw new Error(`Unexpected minisign signature length: ${sigBlock.length} (expected 74)`);
  }

  const alg = sigBlock.subarray(0, 2).toString('ascii');
  if (alg !== 'Ed' && alg !== 'ED') {
    throw new Error(`Unsupported minisign signature algorithm: ${alg}`);
  }

  const keyId = sigBlock.subarray(2, 10);
  const sig = sigBlock.subarray(10, 74);
  const trustedComment = lines[2].slice('trusted comment: '.length);
  const globalSig = Buffer.from(lines[3].trim(), 'base64');
  if (globalSig.length !== 64) {
    throw new Error(`Unexpected minisign global signature length: ${globalSig.length}`);
  }

  return { alg, keyId, sig, trustedComment, globalSig };
}

/**
 * Verifies raw artifact bytes against a Tauri/minisign signature and public key.
 * Throws on any mismatch (fail-closed).
 */
export function verifyMinisignBytes(dataBuffer, signatureInput, pubkeyInput) {
  const pub = parseMinisignPublicKey(pubkeyInput);
  const parsed = parseMinisignSignature(signatureInput);

  if (!pub.keyId.equals(parsed.keyId)) {
    throw new Error(
      `Minisign key ID mismatch: signature=${parsed.keyId.toString('hex')} pubkey=${pub.keyId.toString('hex')}`,
    );
  }

  const payload =
    parsed.alg === 'ED'
      ? crypto.createHash('blake2b512').update(dataBuffer).digest()
      : dataBuffer;

  const dataOk = crypto.verify(null, payload, pub.keyObject, parsed.sig);
  if (!dataOk) {
    throw new Error('Minisign artifact signature verification FAILED');
  }

  const globalInput = Buffer.concat([parsed.sig, Buffer.from(parsed.trustedComment, 'utf8')]);
  const globalOk = crypto.verify(null, globalInput, pub.keyObject, parsed.globalSig);
  if (!globalOk) {
    throw new Error('Minisign trusted-comment global signature verification FAILED');
  }

  return {
    alg: parsed.alg,
    keyId: parsed.keyId.toString('hex'),
    trustedComment: parsed.trustedComment,
  };
}

/**
 * Verifies every platform entry in a Tauri `latest.json` manifest against
 * local final release artifacts in `artifactsDir` (and optional companion `.sig`).
 */
export function verifyManifestDirectory(manifestPath, artifactsDir, pubkeyInput) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const platforms = manifest?.platforms;
  if (!platforms || typeof platforms !== 'object' || Object.keys(platforms).length === 0) {
    throw new Error(`Manifest ${manifestPath} declares no platforms`);
  }

  const results = [];
  for (const [target, entry] of Object.entries(platforms)) {
    if (typeof entry?.url !== 'string' || !entry.url.startsWith('https://')) {
      throw new Error(`Platform ${target}: download URL must be HTTPS (${entry?.url})`);
    }
    if (typeof entry?.signature !== 'string' || entry.signature.trim().length === 0) {
      throw new Error(`Platform ${target}: missing minisign signature`);
    }

    const fileName = entry.url.split('?')[0].split('/').pop();
    if (!fileName) {
      throw new Error(`Platform ${target}: cannot derive filename from ${entry.url}`);
    }

    const artifactPath = join(artifactsDir, fileName);
    const bytes = readFileSync(artifactPath);
    const info = verifyMinisignBytes(bytes, entry.signature, pubkeyInput);

    // Also confirm companion `.sig` file (when present) matches `latest.json` verbatim.
    const companionSigPath = `${artifactPath}.sig`;
    try {
      const companionSig = readFileSync(companionSigPath, 'utf8').trim();
      if (companionSig !== entry.signature.trim()) {
        throw new Error(
          `Platform ${target}: companion ${fileName}.sig differs from latest.json signature`,
        );
      }
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
        // Companion .sig file is optional if only latest.json is verified.
      } else {
        throw err;
      }
    }

    results.push({ target, fileName, bytes: bytes.length, ...info });
  }

  return results;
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

  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const pubkey = args.get('pubkey') ?? readRepoPubkey(repoRoot);

  if (args.has('manifest')) {
    const manifestPath = resolve(args.get('manifest'));
    const dirPath = resolve(args.get('dir') ?? dirname(manifestPath));
    const verified = verifyManifestDirectory(manifestPath, dirPath, pubkey);
    for (const item of verified) {
      console.log(
        `OK [${item.target}] ${item.fileName} (${item.bytes} bytes, alg=${item.alg}, key=${item.keyId})`,
      );
    }
    console.log(`PASS: verified ${verified.length} signed updater artifact(s).`);
    return;
  }

  if (args.has('file') && args.has('sig')) {
    const filePath = resolve(args.get('file'));
    const sigPath = resolve(args.get('sig'));
    const bytes = readFileSync(filePath);
    const sigText = readFileSync(sigPath, 'utf8');
    const info = verifyMinisignBytes(bytes, sigText, pubkey);
    console.log(
      `PASS: ${filePath} verified (${bytes.length} bytes, alg=${info.alg}, key=${info.keyId})`,
    );
    return;
  }

  console.error(
    'Usage:\n' +
      '  node scripts/verify-updater-sig.mjs --file <artifact> --sig <artifact.sig> [--pubkey <b64>]\n' +
      '  node scripts/verify-updater-sig.mjs --manifest <latest.json> --dir <artifacts-dir> [--pubkey <b64>]',
  );
  process.exit(2);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  try {
    runCli(process.argv.slice(2));
  } catch (error) {
    console.error(`FAIL: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
