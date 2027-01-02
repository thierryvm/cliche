import { describe, expect, it } from 'vitest';

import { gitHubStep } from './github-edition';

const nothing = { hasData: false, imported: false, installed: false, dismissed: false };

describe('the step offered about the GitHub edition', () => {
  it('copies before it uninstalls', () => {
    expect(gitHubStep({ ...nothing, hasData: true, installed: true })).toBe('import');
    expect(gitHubStep({ ...nothing, hasData: true, installed: true, imported: true })).toBe('uninstall');
  });

  it('still copies what an uninstalled edition left behind', () => {
    expect(gitHubStep({ ...nothing, hasData: true })).toBe('import');
  });

  it('offers nothing when nothing is left to do', () => {
    expect(gitHubStep(nothing)).toBe('none');
    expect(gitHubStep({ ...nothing, hasData: true, imported: true })).toBe('none');
  });
});
