/*
 * The window: its chrome, and whichever screen the hash asks for.
 *
 * No router, and still none: four hashes, four screens. A router is a
 * dependency, and this application has four destinations.
 *
 * `#/diagnostic` WENT on 6 September 2026. The monitor read-out is a section of
 * the help screen now, and a second door into it - one reachable only by typing
 * a URL into a window that has no address bar - was a way for the two to drift
 * apart.
 */

import { useEffect, useState } from 'react';
import { Download, Sparkles, X } from 'lucide-react';

import Help from './Help';
import Launcher from './Launcher';
import { screenFor, screenTabs } from './screen-tabs';
import Settings from './Settings';
import TitleBar from './TitleBar';
import Showcase from './design/Showcase';
import {
  applyDocumentTheme,
  checkForUpdate,
  formatBytes,
  getStudioPrefs,
  setStudioTheme,
} from './studio/api';
import type { ThemeMode, UpdateCheckResult } from './studio/api';

import './design/components.css';
import './studio/theme.css';

/** The design system page. Draws every state; calls nothing. */
const SHOWCASE_ROUTE = '#/systeme';

/* THE OTHER THREE ROUTES ARE NOT DECLARED HERE any more, since 7 September
   2026. They live in `src/screen-tabs.ts`, with the tabs that lead to them: the
   control that SENDS you to a screen and the switch that decides what is drawn
   there must not be able to disagree, and they were two lists in two halves of
   this file. The showcase route stays because it is the one destination with no
   tab - it renders no chrome at all. */

/** The name in the title bar. The product's NAME, so not in the catalogue. */
const WINDOW_TITLE = 'Cliché';

function useHashRoute(): string {
  const [hash, setHash] = useState(() => window.location.hash);

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return hash;
}

export default function App() {
  const route = useHashRoute();
  const [theme, setTheme] = useState<ThemeMode>('system');
  const [availableUpdate, setAvailableUpdate] = useState<UpdateCheckResult | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [autoInstallRequested, setAutoInstallRequested] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timerId: number | undefined;
    let lastCheckedAt = 0;
    let autoCheckEnabled = false;
    const RECHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

    const runQuietCheck = () => {
      if (cancelled || !autoCheckEnabled) return;
      const now = Date.now();
      if (lastCheckedAt > 0 && now - lastCheckedAt < RECHECK_INTERVAL_MS) return;
      lastCheckedAt = now;
      checkForUpdate().then(
        (info) => {
          if (!cancelled && info.updateAvailable) {
            setAvailableUpdate(info);
          }
        },
        () => {
          /* Silent when offline or GitHub unreachable. */
        },
      );
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runQuietCheck();
      }
    };

    getStudioPrefs().then(
      (prefs) => {
        if (cancelled) return;
        setTheme(prefs.theme);
        applyDocumentTheme(prefs.theme);
        autoCheckEnabled = prefs.autoCheckUpdates;

        // Non-blocking startup update check (2s after UI mount, silent when offline).
        if (prefs.autoCheckUpdates) {
          timerId = window.setTimeout(runQuietCheck, 2000);
          document.addEventListener('visibilitychange', onVisibility);
        }
      },
      () => {
        /* Plain browser tab outside Tauri keeps system theme. */
      },
    );

    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const handleThemeChange = (next: ThemeMode) => {
    setTheme(next);
    applyDocumentTheme(next);
    void setStudioTheme(next).catch((error: unknown) => {
      console.error('[cliche] theme: could not persist theme', error);
    });
  };

  const cycleTheme = () => {
    const order: readonly ThemeMode[] = ['system', 'dark', 'light'];
    const idx = order.indexOf(theme);
    const next = order[(idx + 1) % order.length] ?? 'system';
    handleThemeChange(next);
  };

  if (route === SHOWCASE_ROUTE) {
    return <Showcase />;
  }

  const screen = screenFor(route);

  return (
    <div className="c-shell">
      <TitleBar
        title={WINDOW_TITLE}
        tabs={screenTabs(route)}
        theme={theme}
        availableUpdateVersion={availableUpdate?.latestVersion ?? null}
        onOpenUpdate={() => {
          window.location.hash = '#/reglages';
        }}
        onCycleTheme={cycleTheme}
        onGoTo={(hash) => {
          window.location.hash = hash;
        }}
      />
      {availableUpdate && !updateBannerDismissed && screen !== 'settings' && (
        <div className="s-update-notice" role="status" aria-live="polite">
          <div className="s-update-notice__left">
            <Sparkles size={16} strokeWidth={2} aria-hidden="true" />
            <span>
              <strong>Nouvelle version Cliché Studio v{availableUpdate.latestVersion}</strong>{' '}
              disponible
              {availableUpdate.installerSize
                ? ` (${formatBytes(availableUpdate.installerSize)})`
                : ''}
              .
            </span>
          </div>
          <div className="s-update-notice__actions">
            <button
              type="button"
              className="s-btn-compact s-btn-compact--primary"
              onClick={() => {
                setAutoInstallRequested(true);
                window.location.hash = '#/reglages';
              }}
            >
              <Download size={14} strokeWidth={2} aria-hidden="true" />
              <span>Installer maintenant</span>
            </button>
            <button
              type="button"
              className="s-btn-compact"
              onClick={() => {
                window.location.hash = '#/reglages';
              }}
            >
              <span>Voir les détails</span>
            </button>
            <button
              type="button"
              className="s-btn-compact s-btn-compact--icon"
              aria-label="Plus tard"
              title="Plus tard"
              onClick={() => setUpdateBannerDismissed(true)}
            >
              <X size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      <div className="c-shell__body">
        {screen === 'settings' ? (
          <Settings
            theme={theme}
            onThemeChange={handleThemeChange}
            initialUpdate={availableUpdate}
            autoInstallRequested={autoInstallRequested}
            onAutoInstallConsumed={() => setAutoInstallRequested(false)}
            onUpdateDetected={(info) => {
              setAvailableUpdate(info && info.updateAvailable ? info : null);
            }}
          />
        ) : screen === 'help' ? (
          <Help />
        ) : (
          <Launcher />
        )}
      </div>
    </div>
  );
}
