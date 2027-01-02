/*
 * The window's own chrome, drawn by this application.
 *
 * `decorations` is `false` in tauri.conf.json since the night of 5-6 September
 * 2026, so what follows is not decoration: without it the window has no way to
 * be moved, minimised or closed.
 *
 * # THE ACL IS THE TRAP HERE
 *
 * None of the calls below is a command of this crate. They are commands of
 * Tauri's own `window` plugin, and the ACL gates every `plugin:`-prefixed
 * command whatever else is configured (`tauri-2.11.5/src/webview/mod.rs:1823`).
 * Missing a permission does not fail the build and does not fail `tsc`: the
 * button simply does nothing, in silence, in a release build. The four
 * permissions this file needs are named in `src-tauri/capabilities/default.json`
 * and are held against the shipped RuntimeAuthority by
 * `the_acl_grants_the_main_window_the_core_commands_its_title_bar_calls` in
 * `src-tauri/src/ipc.rs`.
 *
 * # THE DRAG REGION TAKES `deep`, AND THE MAQUETTE'S BARE ATTRIBUTE DOES NOT
 *
 * Read in `tauri-2.11.5/src/window/scripts/drag.js:51-70`. The script walks the
 * composed path of the mousedown and, for a BARE `data-tauri-drag-region`,
 * ends with `return el === composedPath[0]` - the drag starts only when the
 * pressed element IS the one carrying the attribute. `.c-titlebar__title` is
 * `flex: 1 1 auto`, so it covers most of the bar; with the bare attribute of
 * `Showcase.tsx` a press on the application's name would land on the `<p>` and
 * move nothing. `deep` (`:64`) makes the whole subtree a handle, and the
 * controls stay safe without a second attribute because the same walk returns
 * `false` as soon as it meets a `BUTTON` that carries none (`:57-58`) - which
 * is the markup below. That is the same rule `.c-titlebar__controls`'s
 * `app-region: no-drag` states on the CSS side, so the two halves agree.
 *
 * NOT ONE LINE OF THE PARAGRAPH ABOVE HAS BEEN OBSERVED IN A RUNNING WINDOW. It
 * was read in the vendored script. Whether WebView2 honours `-webkit-app-region`
 * at all - the other half, in components.css - is still unknown, and it does not
 * need to be: the attribute is Tauri's own answer and does not depend on it.
 */

import { useEffect, useState } from 'react';

import { getVersion } from '@tauri-apps/api/app';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { Window as TauriWindow } from '@tauri-apps/api/window';
import type { UnlistenFn } from '@tauri-apps/api/event';

import {
  Aperture,
  BookOpen,
  Camera,
  Check,
  Download,
  Heart,
  Monitor,
  Moon,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';

import { Glyph, ICON } from './design/Glyph';
import type { ScreenKey, ScreenTab } from './screen-tabs';
import { UI_STRINGS } from './strings';
import BrandLogo from './studio/BrandLogo';
import type { ThemeMode } from './studio/api';
import { maximiseControl } from './window-controls';

import './design/components.css';
import './studio/studio.css';
import { t } from './i18n/translate';

/**
 * Runs something on the window this document is drawn in.
 *
 * `getCurrentWindow()` reads `window.__TAURI_INTERNALS__` and THROWS when the
 * document is opened outside the Tauri webview - which is exactly `pnpm dev` in
 * a plain browser tab, and that tab is how these screens get looked at. Opening
 * the chain with an already-resolved promise turns that throw into a rejection,
 * so it is reported like any other failure instead of tearing the React tree
 * down. Nothing is swallowed: every caller passes a rejection handler.
 */
function onWindow<T>(action: (appWindow: TauriWindow) => Promise<T>): Promise<T> {
  return Promise.resolve().then(() => action(getCurrentWindow()));
}

/**
 * What a failed window call does.
 *
 * The console, and deliberately nothing on screen: these are the window's own
 * controls, and a message explaining that « Réduire » did not work would be a
 * worse interface than the button that did not work. This is also where a
 * missing `core:window:*` permission announces itself, which is the failure
 * this whole file is written around.
 */
function report(what: string): (error: unknown) => void {
  return (error: unknown) => {
    console.error(`[cliche] title bar: ${what} failed`, error);
  };
}

type TitleBarProps = {
  readonly title: string;
  readonly tabs: readonly ScreenTab[];
  readonly onGoTo: (hash: string) => void;
  readonly theme: ThemeMode;
  readonly onCycleTheme: () => void;
  readonly availableUpdateVersion?: string | null;
  readonly onOpenUpdate?: () => void;
  readonly onSupport?: (() => void) | undefined;
  readonly onCaptureSelf?: () => void;
  readonly selfCaptureState?: 'idle' | 'busy' | 'done';
};

function TabIcon({ screen }: { readonly screen: ScreenKey }) {
  switch (screen) {
    case 'capture':
      return <Camera size={15} strokeWidth={2} aria-hidden="true" />;
    case 'help':
      return <BookOpen size={15} strokeWidth={2} aria-hidden="true" />;
    case 'settings':
      return <SlidersHorizontal size={15} strokeWidth={2} aria-hidden="true" />;
  }
}

function ThemeIcon({ theme }: { readonly theme: ThemeMode }) {
  if (theme === 'dark') return <Moon size={15} strokeWidth={2} aria-hidden="true" />;
  if (theme === 'light') return <Sun size={15} strokeWidth={2} aria-hidden="true" />;
  return <Monitor size={15} strokeWidth={2} aria-hidden="true" />;
}

function themeLabel(theme: ThemeMode): string {
  if (theme === 'dark') return t('Thème sombre (cliquer pour basculer)');
  if (theme === 'light') return t('Thème clair (cliquer pour basculer)');
  return t('Thème système (cliquer pour basculer)');
}

/**
 * The window's chrome: its name, the three screens, and the three controls a
 * window has.
 *
 * # THREE TABS, AND THE REASON IS A SCREENSHOT
 *
 * Until 7 September 2026 this bar carried two icon-only toggles, ⓘ and ⚙. From
 * the help, the way back was to press the already-pressed ⓘ again. Nothing said
 * so, and Thierry did not find it - he double-clicked the bar. The criterion
 * that replaced that shape is literal: the way back to the capture has to be
 * understandable ON A SCREENSHOT of the help screen, by somebody who has never
 * used this application. A set of mute glyphs cannot do that, so the tabs carry
 * their words - « Capturer », « Aide », « Réglages », all three already in
 * `src/strings.ts` as the names of those screens.
 *
 * `aria-pressed` AND NOT `role="tab"`, deliberately. A `tablist` promises
 * arrow-key navigation and a `tabpanel` relationship; this bar gives neither,
 * and an ARIA role that lies is worse than a plain one that does not. Three
 * toggle buttons is what this is, and it is what a keyboard walks with Tab.
 * The state also lands on a mechanism the material layer already dresses -
 * `.c-btn[aria-pressed='true']`, the inset accent bar `Showcase.tsx` publishes
 * as « outil actif ».
 *
 * # WHERE THEY SIT, AND WHY IT IS NOT A DETAIL
 *
 * In `.c-titlebar__tabs`, which carries `app-region: no-drag` exactly like
 * `.c-titlebar__controls`: anywhere else in this bar, a press would MOVE the
 * window instead of changing screen. They carry no `data-tauri-drag-region`
 * either, which is what stops Tauri's own drag script from treating them as a
 * handle - the walk in `tauri-2.11.5/src/window/scripts/drag.js:57-58` returns
 * false as soon as it meets a BUTTON without the attribute.
 *
 * The tabs come first and the three window controls last, which is also the tab
 * order - what this window DOES before what is done TO this window - and it
 * leaves the close button at the end, where a hand looking for it already goes.
 */
export default function TitleBar({
  title,
  tabs,
  onGoTo,
  theme,
  onCycleTheme,
  availableUpdateVersion = null,
  onOpenUpdate,
  onSupport,
  onCaptureSelf,
  selfCaptureState = 'idle',
}: TitleBarProps) {
  // Starts at `false` and is corrected by the first probe below. The starting
  // value is a guess and is treated as one - it is why the effect probes on
  // mount rather than only on the first resize.
  const [maximised, setMaximised] = useState(false);

  useEffect(() => {
    let abandoned = false;
    let stopListening: UnlistenFn | undefined;

    const sync = () => {
      void onWindow((appWindow) => appWindow.isMaximized()).then((value) => {
        if (!abandoned) {
          setMaximised(value);
        }
      }, report('reading the maximised state'));
    };

    // ASKED, NEVER ASSUMED. A window can be maximised before this component
    // mounts - restored by the session, or snapped by the user during startup -
    // and a bar that only listened would draw « Agrandir » over a full screen.
    sync();

    void onWindow((appWindow) => appWindow.onResized(sync)).then((stop) => {
      // The listener may arrive after the effect was torn down: React's
      // StrictMode mounts twice in development, and this promise does not
      // cancel. Dropping it on the floor would leave a handler calling
      // setState on an unmounted tree, once per mount, for the life of the
      // window.
      if (abandoned) {
        stop();
      } else {
        stopListening = stop;
      }
    }, report('listening for window resizes'));

    return () => {
      abandoned = true;
      stopListening?.();
    };
  }, []);

  // The installed version, asked of the application itself: never a constant.
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    getVersion().then(
      (value) => {
        if (!cancelled) setVersion(value);
      },
      () => {
        /* Plain browser tab outside Tauri: no installed version, nothing shown. */
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const control = maximiseControl(maximised);

  return (
    <div className="c-titlebar s-titlebar" data-tauri-drag-region="deep">
      <div className="s-brand" data-tauri-drag-region="deep">
        <BrandLogo size={24} />
        <p className="c-titlebar__title s-brand__name">{title}</p>
        <span className="s-brand__tag">Studio</span>
        {version !== null && <span className="s-brand__version">v{version}</span>}
      </div>
      <div className="c-titlebar__tabs s-titlebar__tabs">
        {tabs.map((tab) => (
          <button
            key={tab.screen}
            type="button"
            className="c-btn c-titlebar__tab s-titlebar__tab"
            aria-pressed={tab.pressed}
            onClick={() => {
              onGoTo(tab.hash);
            }}
          >
            <TabIcon screen={tab.screen} />
            <span>{UI_STRINGS[tab.labelKey]}</span>
            {tab.screen === 'settings' && availableUpdateVersion && (
              <span className="s-titlebar__dot" aria-hidden="true" />
            )}
          </button>
        ))}
      </div>
      <div className="c-titlebar__controls">
        {availableUpdateVersion && onOpenUpdate && (
          <button
            type="button"
            className="s-titlebar__update-pill"
            title={t('Cliché Studio v{version} disponible — cliquer pour mettre à jour', {
              version: availableUpdateVersion,
            })}
            onClick={onOpenUpdate}
          >
            <Download size={13} strokeWidth={2.2} aria-hidden="true" />
            <span>v{availableUpdateVersion}</span>
          </button>
        )}
        {onSupport && (
          <button
            type="button"
            className="c-btn c-btn--ghost c-btn--icon c-winbtn s-titlebar__heart"
            aria-label={t('Soutenir Cliché')}
            title={t('Soutenir Cliché')}
            onClick={onSupport}
          >
            <Heart className="s-heart" size={15} strokeWidth={2} aria-hidden="true" />
          </button>
        )}
        {onCaptureSelf && (
          <button
            type="button"
            className={
              selfCaptureState === 'done'
                ? 'c-btn c-btn--ghost c-btn--icon c-winbtn s-winbtn--ok'
                : 'c-btn c-btn--ghost c-btn--icon c-winbtn'
            }
            disabled={selfCaptureState === 'busy'}
            aria-label={t('Photographier cette fenêtre Cliché')}
            title={
              selfCaptureState === 'done'
                ? t('Fenêtre Cliché copiée et ajoutée au bac')
                : t('Photographier cette fenêtre Cliché (presse-papiers + bac)')
            }
            onClick={onCaptureSelf}
          >
            {selfCaptureState === 'done' ? (
              <Check size={15} strokeWidth={2.4} aria-hidden="true" />
            ) : (
              <Aperture size={15} strokeWidth={2} aria-hidden="true" />
            )}
          </button>
        )}
        <button
          type="button"
          className="c-btn c-btn--ghost c-btn--icon c-winbtn"
          aria-label={themeLabel(theme)}
          title={themeLabel(theme)}
          onClick={onCycleTheme}
        >
          <ThemeIcon theme={theme} />
        </button>
        <button
          type="button"
          className="c-btn c-btn--ghost c-btn--icon c-winbtn"
          aria-label={UI_STRINGS.windowMinimize}
          onClick={() => {
            void onWindow((appWindow) => appWindow.minimize()).catch(report('minimising'));
          }}
        >
          <Glyph d={ICON.minimize} />
        </button>
        <button
          type="button"
          className="c-btn c-btn--ghost c-btn--icon c-winbtn"
          aria-label={UI_STRINGS[control.labelKey]}
          onClick={() => {
            // `toggleMaximize` and not `maximize()`/`unmaximize()` picked from
            // our own `maximised`: that flag is one IPC round trip old, and the
            // window is the only thing that knows which of the two it is now.
            void onWindow((appWindow) => appWindow.toggleMaximize()).catch(
              report('toggling maximised'),
            );
          }}
        >
          <Glyph d={ICON[control.icon]} />
        </button>
        <button
          type="button"
          className="c-btn c-btn--ghost c-btn--icon c-winbtn c-winbtn--close"
          aria-label={UI_STRINGS.windowClose}
          onClick={() => {
            void onWindow((appWindow) => appWindow.close()).catch(report('closing'));
          }}
        >
          <Glyph d={ICON.close} />
        </button>
      </div>
    </div>
  );
}
