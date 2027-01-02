/** The English of `src/strings.ts`, one line per key. A missing one does not compile. */

import type { StringKey } from '../strings';

export const ENGLISH_STRINGS: Readonly<Record<StringKey, string>> = {
  capture: 'Capture',
  captureActions: 'Capture actions',
  captureRegion: 'Capture a region',
  captureWindow: 'Capture a window',
  captureFullScreen: 'Capture the full screen',
  comingSoon: 'coming soon',

  shortcutHint: 'captures a region, even when Cliché is in the background.',
  shortcutLoading: 'reading the shortcuts…',
  shortcutRefused: 'Shortcut refused',
  shortcutHeldByAnother: 'is in use by another application.',
  shortcutMouseStillWorks:
    'Cliché is running without its shortcut; the three actions above still work with the mouse.',

  windowMinimize: 'Minimize',
  windowMaximize: 'Maximize',
  windowRestore: 'Restore',
  windowClose: 'Close',

  veilHint: 'Enter or double-click to copy · Esc to cancel',
  veilHintFilm: 'Enter to record (15 s max) · Reopen Cliché to stop · Esc to cancel',
  veilHintVideo: 'Enter to record (60 s max) · Reopen Cliché to stop · Esc to cancel',

  copied: 'copied',
  dismissMessage: 'Dismiss message',
  failure: 'Failed',

  settingsTitle: 'Settings',
  settingsLede:
    'Only one setting today: the combination that starts a capture. Saving captures automatically and how long they are kept will come here.',
  shortcutFieldLabel: 'Capture shortcut',
  shortcutChange: 'Change',
  shortcutListening: 'Press a combination…',
  shortcutEscapeCancels: 'Esc cancels.',
  shortcutUnavailable: 'Unavailable',
  shortcutRegistryUnreadable: 'The shortcuts could not be read.',
  shortcutRegistryUnreadableWithReason: 'The shortcuts could not be read:',

  shortcutAlreadyTaken: 'is already taken by another application.',
  shortcutPreviousStillActive: 'is still active.',
  shortcutNoneActive: 'No shortcut is active. Choose another one.',
  shortcutNotSaved:
    'The shortcut works, but the setting could not be saved: it will be lost at the next restart.',
  shortcutNeedsModifier:
    'A single key would stop working in every other application. Add a modifier.',
  shortcutKeyUnsupported:
    'This key cannot be used as a shortcut. Try a letter, a digit or a function key.',
  shortcutAlreadyUsed:
    'Cliché already uses this combination. Choose another one, or press Esc to keep the current one.',
  shortcutChangeRejected: 'The shortcut could not be changed:',
  shortcutChangeRejectedBare: 'The shortcut could not be changed.',
  shortcutRetry: 'Try again',

  helpTitle: 'Help',
  helpLede:
    'For now, this page says two things: the registered shortcuts, and the screens this computer has. The annotation editor, the library and scrolling capture will add their lines here.',
  helpCategoryCapture: 'Capture',
  helpShortcutRefused: 'Refused by Windows: another application is using this combination.',
  helpChangeInSettings: 'Set another one in',
  dismissVeil: 'Close the overlay without capturing',
  captureWindowUnderPointer: 'Capture the window under the pointer',

  whatsNewTitle: 'What’s new',
  whatsNewEarlier: 'Also since your last update',
  whatsNewHistory: 'See the full history',
  whatsNewDismiss: 'Got it',
  releaseHistoryTab: 'What’s new',
  releaseHistoryHeading: 'All versions',
  releaseInstalled: 'Installed',
  changeNew: 'New',
  changeImproved: 'Improved',
  changeFixed: 'Fixed',
  changeSecurity: 'Security',

  displaysHeading: 'Screens detected at startup',
  displaysReading: 'Reading the list of screens…',
  displaysUnreadable: 'the list of screens could not be read:',
  displayOne: 'screen',
  displayMany: 'screens',
  displayUnnamed: '(no name)',
  displayPhysicalPixels: 'physical px',
  displayOrigin: 'origin',
  displayScale: 'scale',
};
