import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('README.md and README.fr.md invariants', () => {
  for (const filename of ['README.md', 'README.fr.md']) {
    const content = readFileSync(join(root, filename), 'utf8');

    it(`${filename} preserves the exact SignPath Foundation Code signing policy and GPL-3.0-only`, () => {
      expect(content).toContain('## Code signing policy');
      expect(content).toContain(
        'Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org)',
      );
      expect(content).toContain('[thierryvm](https://github.com/thierryvm)');
      expect(content).toContain('[`PRIVACY.md`](PRIVACY.md)');
      expect(content).toContain('GPL-3.0-only');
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
});
