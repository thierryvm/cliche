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

import { getVersion } from '@tauri-apps/api/app';
import { useCallback, useEffect, useState } from 'react';
import { Download, Sparkles, X } from 'lucide-react';

import Help from './Help';
import Launcher from './Launcher';
import { RELEASES_ROUTE, SETTINGS_ROUTE, screenFor, screenTabs } from './screen-tabs';
import Settings from './Settings';
import TitleBar from './TitleBar';
import WhatsNew from './WhatsNew';
import { RELEASES, releasesToAnnounce } from './changelog';
import type { Release } from './changelog';
import Showcase from './design/Showcase';
import {
  applyDocumentTheme,
  captureSelfWindow,
  checkForUpdate,
  getStudioPrefs,
  markReleaseSeen,
  onQuitRequested,
  quitApplication,
  setStudioTheme,
} from './studio/api';
import type { ThemeMode, UpdateCheckResult } from './studio/api';
import { leaveThrough } from './studio/leave-guard';
import Notice from './studio/Notice';

import './design/components.css';
import './studio/theme.css';
import { hasSupportPages } from './studio/support-pages';
import { t } from './i18n/translate';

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

/** Every way out of a screen goes through here: the editor may hold unsaved masks. */
function goTo(hash: string): void {
  leaveThrough(() => {
    window.location.hash = hash;
  });
}

/** Rust only asks when a drawing would be lost: the editor puts its question first. */
function quitWhenReady(): void {
  leaveThrough(() => void quitApplication());
}

export default function App() {
  const route = useHashRoute();
  const [theme, setTheme] = useState<ThemeMode>('system');
  const [availableUpdate, setAvailableUpdate] = useState<UpdateCheckResult | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [autoInstallRequested, setAutoInstallRequested] = useState(false);
  const [updatesRequested, setUpdatesRequested] = useState(false);

  const [supportRequested, setSupportRequested] = useState(false);

  const [autoCheckUpdates, setAutoCheckUpdatesState] = useState(true);
  const [selfCaptureState, setSelfCaptureState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [news, setNews] = useState<readonly Release[]>([]);

  useEffect(() => {
    let cancelled = false;
    getStudioPrefs().then(
      (prefs) => {
        if (cancelled) return;
        setTheme(prefs.theme);
        applyDocumentTheme(prefs.theme);
        setAutoCheckUpdatesState(prefs.autoCheckUpdates && !prefs.managedByStore);
      },
      () => {
        /* Plain browser tab outside Tauri keeps system theme. */
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const listening = onQuitRequested(quitWhenReady);
    return () => {
      listening.then(
        (stop) => stop(),
        () => {
          /* Plain browser tab outside Tauri. */
        },
      );
    };
  }, []);

  // What changed, once, after an update. Nothing is recorded here: an unread
  // window comes back at the next start, and only closing it marks it as read.
  useEffect(() => {
    let cancelled = false;
    Promise.all([getVersion(), getStudioPrefs()]).then(
      ([version, prefs]) => {
        if (!cancelled) setNews(releasesToAnnounce(RELEASES, version, prefs.lastSeenVersion));
      },
      () => {
        /* Plain browser tab outside Tauri has no installed version to announce. */
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const closeNews = useCallback(() => {
    setNews([]);
    markReleaseSeen().catch((error: unknown) => {
      console.error('[cliche] release notes: could not record them as read', error);
    });
  }, []);

  // Proactive non-blocking update checks (1.2s after startup, every 30 min, and on refocus after as long).
  useEffect(() => {
    if (!autoCheckUpdates) return;
    let cancelled = false;
    let lastCheckedAt = 0;
    const PERIODIC_INTERVAL_MS = 30 * 60 * 1000;
    const REFOCUS_COOLDOWN_MS = PERIODIC_INTERVAL_MS;
    // The first tick comes 1.2 s short of the interval after the startup check. Held
    // to the full interval it was skipped, and the next look came after an hour.
    const PERIODIC_COOLDOWN_MS = PERIODIC_INTERVAL_MS / 2;

    const runQuietCheck = (minCooldownMs: number) => {
      if (cancelled) return;
      const now = Date.now();
      if (minCooldownMs > 0 && lastCheckedAt > 0 && now - lastCheckedAt < minCooldownMs) return;
      lastCheckedAt = now;
      checkForUpdate().then(
        (info) => {
          if (!cancelled && info.updateAvailable) {
            setAvailableUpdate((prev) => {
              if (prev && prev.latestVersion !== info.latestVersion) {
                setUpdateBannerDismissed(false);
              }
              return info;
            });
          }
        },
        () => {
          /* Silent when offline or GitHub unreachable. */
        },
      );
    };

    const startupTimer = window.setTimeout(() => runQuietCheck(0), 1200);
    const intervalId = window.setInterval(
      () => runQuietCheck(PERIODIC_COOLDOWN_MS),
      PERIODIC_INTERVAL_MS,
    );
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runQuietCheck(REFOCUS_COOLDOWN_MS);
      }
    };
    const onFocus = () => runQuietCheck(REFOCUS_COOLDOWN_MS);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    return () => {
      cancelled = true;
      window.clearTimeout(startupTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, [autoCheckUpdates]);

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

  const handleCaptureSelf = () => {
    if (selfCaptureState === 'busy') return;
    setSelfCaptureState('busy');
    void captureSelfWindow().then(
      () => {
        setSelfCaptureState('done');
        window.setTimeout(() => setSelfCaptureState('idle'), 1800);
      },
      (error: unknown) => {
        console.error('[cliche] self-capture failed', error);
        setSelfCaptureState('idle');
      },
    );
  };

  if (route === SHOWCASE_ROUTE) {
    return <Showcase />;
  }

  // The updates are the last section of a long screen: opening the settings at
  // the top, or already being there, looked like a button that does nothing.
  const openSettingsAt = (request: () => void) => {
    leaveThrough(() => {
      request();
      window.location.hash = SETTINGS_ROUTE;
    });
  };
  const openUpdates = (install: boolean) =>
    openSettingsAt(() => {
      setUpdatesRequested(true);
      if (install) setAutoInstallRequested(true);
    });
  const openSupport = () => openSettingsAt(() => setSupportRequested(true));

  const screen = screenFor(route);
  const [latestNews, ...earlierNews] = news;

  return (
    <div className="c-shell">
      <TitleBar
        title={WINDOW_TITLE}
        tabs={screenTabs(route)}
        theme={theme}
        availableUpdateVersion={availableUpdate?.latestVersion ?? null}
        onOpenUpdate={() => openUpdates(false)}
        onSupport={hasSupportPages ? openSupport : undefined}
        onCycleTheme={cycleTheme}
        onCaptureSelf={handleCaptureSelf}
        selfCaptureState={selfCaptureState}
        onGoTo={goTo}
      />
      {availableUpdate && !updateBannerDismissed && screen !== 'settings' && (
        <div className="s-update-notice" role="status" aria-live="polite">
          <div className="s-update-notice__left">
            <Sparkles size={16} strokeWidth={2} aria-hidden="true" />
            <span>
              <strong>{t('Nouvelle version Cliché Studio v{version} disponible', { version: availableUpdate.latestVersion })}</strong>
              {availableUpdate.signed ? t(' (signée minisign)') : ''}.
            </span>
          </div>
          <div className="s-update-notice__actions">
            <button
              type="button"
              className="s-btn-compact s-btn-compact--primary"
              onClick={() => openUpdates(true)}
            >
              <Download size={14} strokeWidth={2} aria-hidden="true" />
              <span>{t('Installer maintenant')}</span>
            </button>
            <button
              type="button"
              className="s-btn-compact"
              onClick={() => openUpdates(false)}
            >
              <span>{t('Voir les détails')}</span>
            </button>
            <button
              type="button"
              className="s-btn-compact s-btn-compact--icon"
              aria-label={t('Plus tard')}
              title={t('Plus tard')}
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
            updatesRequested={updatesRequested}
            onUpdatesShown={() => setUpdatesRequested(false)}
            supportRequested={supportRequested}
            onSupportShown={() => setSupportRequested(false)}
            onUpdateDetected={(info) => {
              setAvailableUpdate(info && info.updateAvailable ? info : null);
            }}
            onAutoCheckChanged={(enabled) => {
              setAutoCheckUpdatesState(enabled);
            }}
          />
        ) : screen === 'help' ? (
          <Help key={route} initialTab={route === RELEASES_ROUTE ? 'releases' : 'guide'} />
        ) : (
          <Launcher />
        )}
      </div>
      <Notice />
      {latestNews && (
        <WhatsNew
          releases={[latestNews, ...earlierNews]}
          onClose={closeNews}
          onSupport={
            hasSupportPages
              ? () => {
                  closeNews();
                  openSupport();
                }
              : undefined
          }
          onOpenHistory={() => {
            closeNews();
            goTo(RELEASES_ROUTE);
          }}
        />
      )}
    </div>
  );
}
