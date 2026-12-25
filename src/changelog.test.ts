import { describe, expect, it } from 'vitest';

import { compareVersions, formatReleaseDate, releasesToAnnounce } from './changelog';
import type { Release } from './changelog';

function release(version: string): Release {
  return { version, date: '2026-12-25', title: version, changes: [] };
}

const HISTORY = ['0.10.0', '0.9.0', '0.8.1', '0.8.0'].map(release);

function announced(current: string, lastSeen: string | null): readonly string[] {
  return releasesToAnnounce(HISTORY, current, lastSeen).map(({ version }) => version);
}

describe('compareVersions', () => {
  it('compares numbers, not text', () => {
    expect(compareVersions('0.10.0', '0.9.0')).toBeGreaterThan(0);
    expect(compareVersions('0.9.0', '0.10.0')).toBeLessThan(0);
    expect(compareVersions('1.2.3', '1.2.3')).toBe(0);
  });

  it('refuses what is not a version instead of ordering it', () => {
    for (const wrong of ['', '1.2', 'v1.2.3', '1.2.3-beta', 'unreleased']) {
      expect(compareVersions(wrong, '1.2.3'), wrong).toBeNull();
      expect(compareVersions('1.2.3', wrong), wrong).toBeNull();
    }
  });
});

describe('releasesToAnnounce', () => {
  it('announces the version just installed', () => {
    expect(announced('0.10.0', '0.9.0')).toEqual(['0.10.0']);
  });

  it('includes the versions that were skipped, newest first', () => {
    expect(announced('0.10.0', '0.8.0')).toEqual(['0.10.0', '0.9.0', '0.8.1']);
  });

  it('stays silent once the news were read', () => {
    expect(announced('0.10.0', '0.10.0')).toEqual([]);
  });

  it('stays silent when an older version is put back', () => {
    expect(announced('0.8.1', '0.10.0')).toEqual([]);
  });

  it('never announces a version newer than the installed one', () => {
    expect(announced('0.9.0', '0.8.1')).toEqual(['0.9.0']);
  });

  it('announces only the installed version when the previous one is unknown', () => {
    expect(announced('0.10.0', null)).toEqual(['0.10.0']);
    expect(announced('0.10.0', 'garbage')).toEqual(['0.10.0']);
  });

  it('stays silent for a build that has no entry', () => {
    expect(announced('0.11.0', '0.10.0')).toEqual([]);
    expect(announced('0.11.0', null)).toEqual([]);
  });
});

describe('formatReleaseDate', () => {
  it('writes the day in French', () => {
    expect(formatReleaseDate('2026-12-25')).toBe('25 décembre 2026');
    expect(formatReleaseDate('2026-01-05')).toBe('5 janvier 2026');
  });
});
