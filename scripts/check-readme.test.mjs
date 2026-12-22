import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('README.md and README.fr.md invariants', () => {
  for (const filename of ['README.md', 'README.fr.md']) {
    const content = readFileSync(join(root, filename), 'utf8');

    it(`${filename} documents an accurate Code signing policy without stale SignPath claims and preserves GPL-3.0-only`, () => {
      expect(content).toContain('## Code signing policy');
      expect(content).toContain('SmartScreen');
      expect(content).toContain('SHA-256');
      expect(content).toContain('minisign');
      expect(content).toContain('[thierryvm](https://github.com/thierryvm)');
      expect(content).toContain('[`PRIVACY.md`](PRIVACY.md)');
      expect(content).toContain('GPL-3.0-only');
      expect(content).not.toContain('Free code signing provided by');
      expect(content).not.toContain('pending review');
      expect(content).not.toContain("en cours d'examen");
      expect(content.toLowerCase()).not.toContain('zéro réseau');
      expect(content.toLowerCase()).not.toContain('zero network');
    });

    it(`${filename} leads with the real batch-paste demo GIF and avoids unsourced competitor comparisons`, () => {
      const demoIdx = content.indexOf('docs/assets/demo-capture.gif');
      const featuresIdx =
        filename === 'README.md'
          ? content.indexOf('## ✨ Key Features')
          : content.indexOf('## ✨ Fonctionnalités clés');
      expect(demoIdx).toBeGreaterThan(0);
      expect(demoIdx).toBeLessThan(featuresIdx);

      for (const competitor of ['CleanShot X', 'Flameshot', 'ShareX', 'Snagit']) {
        expect(content).not.toContain(competitor);
      }
    });

    it(`${filename} only references local docs/assets files that exist on disk`, () => {
      const matches = [...content.matchAll(/src="(docs\/assets\/[^"]+)"/g)];
      expect(matches.length).toBeGreaterThanOrEqual(4);
      for (const match of matches) {
        const relPath = match[1];
        expect(existsSync(join(root, relPath)), `${relPath} missing on disk`).toBe(true);
      }
    });
  }

  it('UI screens never claim zero-network while update checks exist', () => {
    const launcher = readFileSync(join(root, 'src/Launcher.tsx'), 'utf8');
    const help = readFileSync(join(root, 'src/Help.tsx'), 'utf8');
    const settings = readFileSync(join(root, 'src/Settings.tsx'), 'utf8');

    expect(launcher).toContain('100 % local · zéro envoi');
    expect(settings).toContain('HTTPS + minisign');
    for (const [name, text] of [
      ['src/Launcher.tsx', launcher],
      ['src/Help.tsx', help],
      ['src/Settings.tsx', settings],
    ]) {
      const lower = text.toLowerCase();
      expect(lower, `${name} must not say zéro réseau`).not.toContain('zéro réseau');
      expect(lower, `${name} must not say zero network`).not.toContain('zero network');
    }
  });
});
