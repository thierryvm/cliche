/**
 * Which donation pages exist. Everything about donations stays hidden while both are off:
 * the addresses must come from Thierry, never from a guess.
 */
export const SUPPORT_PAGES: { readonly koFi: boolean; readonly gitHub: boolean } = {
  koFi: false,
  gitHub: false,
};

export const hasSupportPages = SUPPORT_PAGES.koFi || SUPPORT_PAGES.gitHub;
