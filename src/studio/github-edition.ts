import type { GitHubEdition } from './api';

export type GitHubStep = 'import' | 'uninstall' | 'none';

/** What to offer: never to uninstall before everything is copied. */
export function gitHubStep(found: GitHubEdition): GitHubStep {
  if (found.hasData && !found.imported) return 'import';
  return found.installed ? 'uninstall' : 'none';
}
