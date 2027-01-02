/*
 * Cliché Studio v0.3 — Settings screen:
 * - Three editable global shortcuts (region, full monitor, batch CF_HDROP copy)
 *   with live recording, PrintScreen & F1–F12 support, and 1-click reset
 * - Custom local save directory with native Windows 11 folder picker
 * - Appearance theme switcher (System / Dark / Light)
 * - Auto-open editor toggle after capture
 */

import { getVersion } from '@tauri-apps/api/app';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  FolderOpen,
  Keyboard,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';

import Keys from './Keys';
import { Glyph, ICON } from './design/Glyph';
import { hintFor } from './shortcut-hint';
import type { ShortcutHint } from './shortcut-hint';
import { readRegistry, waiting } from './shortcut-probe';
import { drawn, outcomeOf, record, recordFlexible } from './shortcut-recorder';
import type { RecorderNote, RefusalKey } from './shortcut-recorder';
import { describeShortcutStatus, describeShortcuts, setCaptureShortcut } from './shortcuts';
import { UI_STRINGS } from './strings';
import {
  checkForUpdate,
  downloadAndInstallUpdate,
  formatBytes,
  getStudioPrefs,
  onShortcutAlreadyUsed,
  onUpdateProgress,
  openTrayFolder,
  pickSaveFolder,
  resetEditorShortcuts,
  setAutoCheckUpdates,
  setEditorShortcut,
  setExportFormat,
  setExtraShortcut,
  setLaunchAtStartup,
  ON_WINDOWS,
  setKeepInClipboardHistory,
  setMinimizeToTray,
  setOpenEditorAfterCapture,
  setSaveDir,
  setShortcutRecording,
} from './studio/api';
import type {
  ExportFormat,
  ExtraShortcutState,
  StudioPrefsSnapshot,
  ThemeMode,
  UpdateCheckResult,
  UpdateProgressEvent,
} from './studio/api';
import StoreUpdatesPanel from './studio/StoreUpdatesPanel';

import './design/components.css';
import FilmFolder from './studio/FilmFolder';
import LanguageChoice from './studio/LanguageChoice';
import SupportPanel from './studio/SupportPanel';
import { hasSupportPages } from './studio/support-pages';
import './studio/studio.css';
import { t } from './i18n/translate';

interface SettingsProps {
  readonly theme: ThemeMode;
  readonly onThemeChange: (next: ThemeMode) => void;
  readonly initialUpdate?: UpdateCheckResult | null;
  readonly autoInstallRequested?: boolean;
  readonly onAutoInstallConsumed?: () => void;
  /** Bring the updates section into view, then report it done. */
  readonly updatesRequested?: boolean;
  readonly onUpdatesShown?: () => void;
  /** The same, for the donations section. */
  readonly supportRequested?: boolean;
  readonly onSupportShown?: () => void;
  readonly onUpdateDetected?: (info: UpdateCheckResult | null) => void;
  readonly onAutoCheckChanged?: (enabled: boolean) => void;
}

type Note =
  | RecorderNote
  | { readonly state: 'none' }
  | { readonly state: 'rejected'; readonly reason: string | undefined };
type Active = readonly string[] | undefined;

type Field =
  | { readonly phase: 'reading' }
  | { readonly phase: 'unreadable'; readonly reason: string | undefined }
  | { readonly phase: 'idle'; readonly active: Active; readonly note: Note }
  | {
      readonly phase: 'listening';
      readonly active: Active;
      readonly refusal: RefusalKey | undefined;
    }
  | { readonly phase: 'offering'; readonly active: Active };

function fieldFrom(hint: ShortcutHint): Field {
  switch (hint.state) {
    case 'ready':
      return { phase: 'idle', active: hint.keys, note: { state: 'settled' } };
    case 'refused':
      return { phase: 'idle', active: undefined, note: { state: 'stranded', refused: hint.keys } };
    case 'unavailable':
      return { phase: 'idle', active: undefined, note: { state: 'none' } };
    case 'unreadable':
      return { phase: 'unreadable', reason: hint.quotation };
    case 'loading':
      return { phase: 'reading' };
  }
}

function errorReason(error: unknown): string | undefined {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

const DEFAULT_EXTRA: Record<string, string> = {
  'capture-fullscreen': 'Ctrl+Shift+Digit3',
  'copy-batch': 'Ctrl+Shift+Digit4',
  'record-video': 'Ctrl+Shift+Digit5',
};

const EDITOR_TOOL_META: readonly {
  readonly id: string;
  readonly label: string;
  readonly defaultKey: string;
}[] = [
  { id: 'select', label: t('Déplacer / Redimensionner'), defaultKey: 'V' },
  { id: 'arrow', label: t('Flèche'), defaultKey: 'A' },
  { id: 'line', label: t('Ligne droite'), defaultKey: 'L' },
  { id: 'rect', label: t('Rectangle'), defaultKey: 'R' },
  { id: 'ellipse', label: t('Cercle (ellipse)'), defaultKey: 'O' },
  { id: 'pen', label: t('Stylet libre'), defaultKey: 'P' },
  { id: 'highlighter', label: t('Surligneur'), defaultKey: 'H' },
  { id: 'text', label: t('Texte'), defaultKey: 'T' },
  { id: 'step', label: t('Pastille numérotée ①'), defaultKey: 'N' },
  { id: 'blur', label: t('Masquer une zone'), defaultKey: 'B' },
  { id: 'spotlight', label: t('Projecteur (Spotlight)'), defaultKey: 'S' },
  { id: 'magnifier', label: t('Loupe ×2 / ×3'), defaultKey: 'M' },
  { id: 'eyedropper', label: t('Pipette couleur #HEX'), defaultKey: 'I' },
  { id: 'ruler', label: t('Règle pixels'), defaultKey: 'D' },
  { id: 'eraser', label: t('Gomme précise'), defaultKey: 'E' },
  { id: 'crop', label: t('Recadrer'), defaultKey: 'C' },
];

export default function Settings({
  theme,
  onThemeChange,
  initialUpdate = null,
  autoInstallRequested = false,
  onAutoInstallConsumed,
  updatesRequested = false,
  onUpdatesShown,
  supportRequested = false,
  onSupportShown,
  onUpdateDetected,
  onAutoCheckChanged,
}: SettingsProps) {
  const updatesSection = useRef<HTMLElement>(null);
  const supportSection = useRef<HTMLElement>(null);
  const [appVersion, setAppVersion] = useState('0.6.5');
  const [field, setField] = useState<Field>({ phase: 'reading' });
  const [prefs, setPrefs] = useState<StudioPrefsSnapshot | null>(null);
  const [startupRefusal, setStartupRefusal] = useState<string | undefined>(undefined);
  const [prefsAnswered, setPrefsAnswered] = useState(false);
  const [saveDirDraft, setSaveDirDraft] = useState('');
  const [savingDir, setSavingDir] = useState(false);
  const [listeningExtraId, setListeningExtraId] = useState<string | null>(null);
  const [extraRefusal, setExtraRefusal] = useState<string | null>(null);
  const [listeningEditorTool, setListeningEditorTool] = useState<string | null>(null);
  const [editorKeyError, setEditorKeyError] = useState<string | null>(null);
  const [updateState, setUpdateState] = useState<
    | { readonly kind: 'idle' }
    | { readonly kind: 'checking' }
    | { readonly kind: 'checked'; readonly info: UpdateCheckResult; readonly checkedAt: string }
    | {
        readonly kind: 'downloading';
        readonly info: UpdateCheckResult;
        readonly progress: UpdateProgressEvent | null;
      }
    | { readonly kind: 'error'; readonly message: string }
  >(() =>
    initialUpdate
      ? { kind: 'checked', info: initialUpdate, checkedAt: t('démarrage') }
      : { kind: 'idle' },
  );
  const [feedback, setFeedback] = useState<{
    readonly tone: 'success' | 'danger';
    readonly text: string;
  } | null>(null);

  const notify = (tone: 'success' | 'danger', text: string) => {
    setFeedback({ tone, text });
  };

  useEffect(() => {
    if (!feedback) return;
    const id = window.setTimeout(() => setFeedback(null), 3200);
    return () => window.clearTimeout(id);
  }, [feedback]);

  const loadShortcutRegistry = useCallback(() => {
    setField({ phase: 'reading' });
    const wait = waiting({
      set: (run, inMs) => window.setTimeout(run, inMs),
      clear: (handle) => window.clearTimeout(handle),
    });

    readRegistry(
      () => Promise.all([describeShortcuts(), describeShortcutStatus()]),
      wait.later,
    ).then((settled) => {
      if (wait.abandoned()) return;
      setField(fieldFrom(hintFor(settled)));
    });

    return () => wait.stop();
  }, []);

  useEffect(() => {
    getVersion().then(
      (ver) => setAppVersion(ver),
      () => {
        /* Fallback in plain browser preview */
      },
    );

    getStudioPrefs().then(
      (loaded) => {
        setPrefs(loaded);
        setSaveDirDraft(loaded.effectiveSaveDir);
        setPrefsAnswered(true);
      },
      (error: unknown) => {
        console.error('[cliche] settings: could not load studio prefs', error);
        setPrefsAnswered(true);
      },
    );

    return loadShortcutRegistry();
  }, [loadShortcutRegistry]);

  // Recorder listener for the primary region-capture shortcut
  const listeningPrimary = field.phase === 'listening';

  useEffect(() => {
    if (!listeningPrimary) return undefined;

    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      const press = record(event);

      if (press.kind === 'holding') return;

      if (press.kind === 'cancelled') {
        setField((current) =>
          current.phase === 'listening'
            ? { phase: 'idle', active: current.active, note: { state: 'settled' } }
            : current,
        );
        return;
      }

      if (press.kind === 'refused') {
        setField((current) =>
          current.phase === 'listening' ? { ...current, refusal: press.why } : current,
        );
        return;
      }

      setField((current) =>
        current.phase === 'listening' ? { phase: 'offering', active: current.active } : current,
      );

      setCaptureShortcut(press.accelerator).then(
        (change) => {
          const outcome = outcomeOf(change);
          setField((current) =>
            current.phase === 'offering'
              ? { phase: 'idle', active: outcome.active, note: outcome.note }
              : current,
          );
          if (outcome.note.state === 'settled') {
            notify('success', t('Raccourci de zone mis à jour'));
          }
        },
        (error: unknown) => {
          const reason = errorReason(error);
          console.error('[cliche] settings: set_capture_shortcut rejected', error);
          setField((current) =>
            current.phase === 'offering'
              ? {
                  phase: 'idle',
                  active: current.active,
                  note: { state: 'rejected', reason },
                }
              : current,
          );
        },
      );
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [listeningPrimary]);

  // The operating system gives Cliché's own combinations to Cliché, never to this
  // page: they are held while a field listens, and announced instead of running.
  const recording = listeningPrimary || listeningExtraId !== null;
  useEffect(() => {
    if (!recording) return undefined;
    const hold = (on: boolean) => {
      setShortcutRecording(on).catch((error: unknown) => {
        console.error('[cliche] settings: could not hold the shortcuts', error);
      });
    };
    let stop: (() => void) | undefined;
    let abandoned = false;
    hold(true);
    onShortcutAlreadyUsed(() => {
      if (!listeningPrimary) setExtraRefusal(UI_STRINGS.shortcutAlreadyUsed);
      setField((current) =>
        current.phase === 'listening' ? { ...current, refusal: 'shortcutAlreadyUsed' } : current,
      );
    }).then(
      (unlisten) => {
        if (abandoned) unlisten();
        else stop = unlisten;
      },
      () => {
        /* Plain browser tab outside Tauri */
      },
    );
    return () => {
      abandoned = true;
      stop?.();
      hold(false);
      setExtraRefusal(null);
    };
  }, [recording, listeningPrimary]);

  // Recorder listener for the extra Studio global shortcuts (fullscreen & batch copy)
  useEffect(() => {
    if (!listeningExtraId) return undefined;

    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      const press = recordFlexible(event);
      if (press.kind === 'holding') return;

      if (press.kind === 'cancelled') {
        setListeningExtraId(null);
        setExtraRefusal(null);
        return;
      }

      if (press.kind === 'refused') {
        setExtraRefusal(UI_STRINGS[press.why]);
        return;
      }

      const targetId = listeningExtraId;
      setListeningExtraId(null);
      setExtraRefusal(null);

      setExtraShortcut(targetId, press.accelerator).then(
        (updated) => {
          setPrefs(updated);
          const item = updated.extraShortcuts.find((s) => s.id === targetId);
          if (item?.error) {
            notify('danger', item.error);
          } else {
            notify('success', t('Raccourci global mis à jour'));
          }
        },
        (error: unknown) => {
          notify('danger', error instanceof Error ? error.message : String(error));
        },
      );
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [listeningExtraId]);

  // Recorder listener for customizable 1-key Annotation Editor tool shortcuts
  useEffect(() => {
    if (!listeningEditorTool) return undefined;

    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      if (event.key === 'Escape') {
        setListeningEditorTool(null);
        setEditorKeyError(null);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) {
        setEditorKeyError(
          t('Utilisez une lettre (A–Z) ou un chiffre (1–9) sans Ctrl/Alt/Cmd pour éviter tout conflit système (Windows, macOS, Linux).'),
        );
        return;
      }
      const key = event.key.toUpperCase();
      if (key === '0') {
        setEditorKeyError(t('La touche « 0 » est réservée au zoom (Ajuster à la fenêtre).'));
        return;
      }
      if (!/^[A-Z1-9]$/.test(key)) {
        setEditorKeyError(
          t('Seules les lettres A–Z et les chiffres 1–9 sont autorisés pour les outils de l’éditeur.'),
        );
        return;
      }

      const targetTool = listeningEditorTool;
      setListeningEditorTool(null);
      setEditorKeyError(null);

      setEditorShortcut(targetTool, key).then(
        (updated) => {
          setPrefs(updated);
          notify('success', t('Raccourci éditeur mis à jour ({key})', { key }));
        },
        (error: unknown) => {
          const msg = error instanceof Error ? error.message : String(error);
          setEditorKeyError(msg);
          notify('danger', msg);
        },
      );
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [listeningEditorTool]);

  const handleResetEditorShortcuts = async () => {
    try {
      const updated = await resetEditorShortcuts();
      setPrefs(updated);
      setListeningEditorTool(null);
      setEditorKeyError(null);
      notify('success', t('Tous les raccourcis de l’éditeur ont été rétablis par défaut'));
    } catch (error: unknown) {
      notify('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handleResetOneEditorShortcut = async (toolId: string, defaultKey: string) => {
    try {
      const updated = await setEditorShortcut(toolId, defaultKey);
      setPrefs(updated);
      setListeningEditorTool(null);
      setEditorKeyError(null);
      notify('success', t('Raccourci rétabli sur {key}', { key: defaultKey }));
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      setEditorKeyError(msg);
      notify('danger', msg);
    }
  };

  const handleResetAllGlobalShortcuts = async () => {
    setListeningExtraId(null);
    setExtraRefusal(null);
    handleResetPrimary();
    if (prefs) {
      for (const sc of prefs.extraShortcuts) {
        const fallback = DEFAULT_EXTRA[sc.id];
        if (fallback) {
          try {
            const updated = await setExtraShortcut(sc.id, fallback);
            setPrefs(updated);
          } catch (error: unknown) {
            notify('danger', error instanceof Error ? error.message : String(error));
          }
        }
      }
      notify('success', t('Tous les raccourcis globaux ont été rétablis par défaut'));
    }
  };

  const handleResetPrimary = () => {
    setCaptureShortcut('Ctrl+Shift+Digit2').then(
      (change) => {
        const outcome = outcomeOf(change);
        setField({ phase: 'idle', active: outcome.active, note: outcome.note });
        if (outcome.note.state === 'settled') {
          notify('success', t('Raccourci de zone réinitialisé (Ctrl + Maj + 2)'));
        }
      },
      (error: unknown) => {
        const reason = errorReason(error);
        console.error('[cliche] settings: reset primary shortcut rejected', error);
        setField((current) =>
          current.phase === 'idle' || current.phase === 'listening' || current.phase === 'offering'
            ? {
                phase: 'idle',
                active: current.active,
                note: { state: 'rejected', reason },
              }
            : current,
        );
      },
    );
  };

  const handleResetExtra = (shortcut: ExtraShortcutState) => {
    const fallback = DEFAULT_EXTRA[shortcut.id];
    if (!fallback) return;
    setExtraShortcut(shortcut.id, fallback).then(
      (updated) => {
        setPrefs(updated);
        notify('success', t('Raccourci réinitialisé par défaut'));
      },
      (error: unknown) => {
        notify('danger', error instanceof Error ? error.message : String(error));
      },
    );
  };

  const handlePickFolder = async () => {
    try {
      const updated = await pickSaveFolder();
      if (updated) {
        setPrefs(updated);
        setSaveDirDraft(updated.effectiveSaveDir);
        notify('success', t('Dossier de sauvegarde mis à jour'));
      }
    } catch (error: unknown) {
      notify('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handleApplyFolderDraft = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = saveDirDraft.trim();
    setSavingDir(true);
    try {
      const updated = await setSaveDir(cleaned.length > 0 ? cleaned : null);
      setPrefs(updated);
      setSaveDirDraft(updated.effectiveSaveDir);
      notify(
        'success',
        updated.customSaveDir
          ? t('Dossier de sauvegarde mis à jour')
          : t('Dossier par défaut rétabli'),
      );
    } catch (error: unknown) {
      notify('danger', error instanceof Error ? error.message : String(error));
    } finally {
      setSavingDir(false);
    }
  };

  const handleResetFolder = async () => {
    try {
      const updated = await setSaveDir(null);
      setPrefs(updated);
      setSaveDirDraft(updated.effectiveSaveDir);
      notify('success', t('Dossier par défaut rétabli'));
    } catch (error: unknown) {
      notify('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handleToggleAutoEditor = async () => {
    if (!prefs) return;
    try {
      const updated = await setOpenEditorAfterCapture(!prefs.openEditorAfterCapture);
      setPrefs(updated);
    } catch (error: unknown) {
      notify('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handleToggleMinimizeToTray = async () => {
    if (!prefs) return;
    try {
      const updated = await setMinimizeToTray(!prefs.minimizeToTray);
      setPrefs(updated);
      notify(
        'success',
        updated.minimizeToTray
          ? t('Cliché restera actif dans la barre système à la fermeture')
          : t('La croix de la fenêtre quittera complètement Cliché'),
      );
    } catch (error: unknown) {
      notify('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handleToggleClipboardHistory = async () => {
    if (!prefs) return;
    try {
      setPrefs(await setKeepInClipboardHistory(!prefs.keepInClipboardHistory));
    } catch (error: unknown) {
      notify('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handleToggleLaunchAtStartup = async () => {
    if (!prefs) return;
    setStartupRefusal(undefined);
    try {
      const updated = await setLaunchAtStartup(!prefs.launchAtStartup);
      setPrefs(updated);
      notify(
        'success',
        updated.launchAtStartup
          ? t('Cliché se lancera automatiquement au démarrage du système')
          : t('Lancement automatique au démarrage désactivé'),
      );
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      // Windows explains there how to switch it back on: too long for a toast.
      if (prefs.managedByStore) setStartupRefusal(reason);
      else notify('danger', reason);
    }
  };

  const handleSelectExportFormat = async (format: ExportFormat, quality?: number) => {
    try {
      const updated = await setExportFormat(format, quality);
      setPrefs(updated);
      notify(
        'success',
        t("Format d'export réglé sur {format}", {
          format:
            format === 'jpeg'
              ? `JPEG (${t('{n} %', { n: updated.exportQuality })})`
              : format.toUpperCase(),
        }),
      );
    } catch (error: unknown) {
      notify('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handleToggleAutoCheckUpdates = async () => {
    if (!prefs) return;
    try {
      const updated = await setAutoCheckUpdates(!prefs.autoCheckUpdates);
      setPrefs(updated);
      onAutoCheckChanged?.(updated.autoCheckUpdates);
      notify(
        'success',
        updated.autoCheckUpdates
          ? t('Notifications automatiques activées (au démarrage et toutes les 30 min)')
          : t('Vérification automatique désactivée (mode manuel uniquement)'),
      );
      if (updated.autoCheckUpdates) {
        void handleCheckUpdate();
      }
    } catch (error: unknown) {
      notify('danger', error instanceof Error ? error.message : String(error));
    }
  };

  useEffect(() => {
    let stop: (() => void) | undefined;
    let abandoned = false;
    onUpdateProgress((progress) => {
      setUpdateState((current) => {
        if (current.kind === 'downloading') return { ...current, progress };
        // Back in the settings while the download went on.
        return current.kind === 'checked' && current.info.updateAvailable
          ? { kind: 'downloading', info: current.info, progress }
          : current;
      });
    }).then(
      (unlisten) => {
        if (abandoned) unlisten();
        else stop = unlisten;
      },
      () => {
        /* Browser preview fallback */
      },
    );
    return () => {
      abandoned = true;
      stop?.();
    };
  }, []);

  const handleCheckUpdate = async () => {
    setUpdateState({ kind: 'checking' });
    try {
      const info = await checkForUpdate();
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const checkedAt = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
      setUpdateState({ kind: 'checked', info, checkedAt });
      onUpdateDetected?.(info);
    } catch (error: unknown) {
      setUpdateState({
        kind: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const handleInstallUpdate = async (info: UpdateCheckResult) => {
    if (!info.downloadUrl || !info.signed) {
      setUpdateState({
        kind: 'error',
        message: t('Aucun installeur signé minisign trouvé dans cette release.'),
      });
      return;
    }
    setUpdateState({ kind: 'downloading', info, progress: null });
    try {
      await downloadAndInstallUpdate();
    } catch (error: unknown) {
      setUpdateState({
        kind: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  useEffect(() => {
    if (initialUpdate && updateState.kind === 'idle') {
      setUpdateState({ kind: 'checked', info: initialUpdate, checkedAt: t('démarrage') });
    }
  }, [initialUpdate, updateState.kind]);

  useEffect(() => {
    if (autoInstallRequested && initialUpdate) {
      onAutoInstallConsumed?.();
      void handleInstallUpdate(initialUpdate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoInstallRequested, initialUpdate]);

  const pageSettled = prefsAnswered && field.phase !== 'reading';
  useEffect(() => {
    const section = updatesSection.current;
    if (!updatesRequested || !section) return;
    section.scrollIntoView({ block: 'start' });
    section.focus({ preventScroll: true });
    // The sections above grow as their values are read, which pushes this one
    // back off screen: the request stands until the page has its final height.
    if (pageSettled) onUpdatesShown?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updatesRequested, pageSettled]);

  useEffect(() => {
    const section = supportSection.current;
    if (!supportRequested || !section) return;
    section.scrollIntoView({ block: 'start' });
    section.focus({ preventScroll: true });
    if (pageSettled) onSupportShown?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supportRequested, pageSettled]);

  const active =
    field.phase === 'reading' || field.phase === 'unreadable' ? undefined : field.active;
  const note = field.phase === 'idle' ? field.note : undefined;
  const refusal = field.phase === 'listening' ? field.refusal : undefined;

  return (
    <div className="s-page">
      <header className="s-page__hero">
        <div className="s-page__hero-left">
          <SlidersHorizontal size={26} strokeWidth={1.8} aria-hidden="true" />
          <div>
            <h1 className="c-screen__name">{UI_STRINGS.settingsTitle}</h1>
            <p className="s-page__lede">
              {t('Personnalisez tous vos raccourcis clavier globaux, votre dossier de sauvegarde local et le thème visuel de Cliché Studio.')}
            </p>
          </div>
        </div>
      </header>

      {/* SECTION 1: ALL GLOBAL SHORTCUTS */}
      <section className="s-panel" aria-label={t('Raccourcis clavier globaux')}>
        <div className="s-panel__header">
          <div className="s-panel__title-row">
            <Keyboard size={18} strokeWidth={2} aria-hidden="true" />
            <h2 className="s-heading">{t('Raccourcis clavier globaux')}</h2>
          </div>
          <div className="s-setting-row__actions">
            <span className="s-badge">{t('PrintScreen et F1–F12 acceptés')}</span>
            <button
              type="button"
              className="s-btn-compact"
              title={t('Rétablir les 3 raccourcis globaux par défaut (Ctrl+Maj+2/3/4)')}
              onClick={() => {
                void handleResetAllGlobalShortcuts();
              }}
            >
              <RotateCcw size={14} strokeWidth={2} aria-hidden="true" />
              <span>{t('Rétablir par défaut')}</span>
            </button>
          </div>
        </div>
        <p className="s-panel__sub">
          {t('Cliquez sur un raccourci puis appuyez sur la combinaison voulue (Échap annule). Les modifications prennent effet immédiatement, même en arrière-plan.')}
        </p>

        {/* Primary shortcut: Region */}
        <div className="s-setting-row">
          <div className="s-setting-row__info">
            <span className="s-setting-row__label">{UI_STRINGS.captureRegion}</span>
            <span className="s-setting-row__desc">
              {t("Ouvre le voile gelé pour découper une zone précise et l'ajouter au bac.")}
            </span>
          </div>
          <div className="s-setting-row__actions">
            <button
              type="button"
              className="s-btn-compact"
              aria-pressed={listeningPrimary}
              disabled={field.phase === 'reading' || field.phase === 'unreadable'}
              onClick={() => {
                setListeningExtraId(null);
                setField((current) => {
                  if (current.phase === 'listening') {
                    return { phase: 'idle', active: current.active, note: { state: 'settled' } };
                  }
                  if (current.phase === 'idle') {
                    return { phase: 'listening', active: current.active, refusal: undefined };
                  }
                  return current;
                });
              }}
            >
              {field.phase === 'reading' ? (
                <span>{UI_STRINGS.shortcutLoading}</span>
              ) : listeningPrimary ? (
                <span>{UI_STRINGS.shortcutListening}</span>
              ) : active ? (
                <>
                  <Keys keys={active} />
                  <span>{UI_STRINGS.shortcutChange}</span>
                </>
              ) : (
                <span>{UI_STRINGS.shortcutUnavailable}</span>
              )}
            </button>
            {listeningPrimary ? (
              <button
                type="button"
                className="s-btn-compact s-btn-compact--danger"
                onClick={() =>
                  setField((current) =>
                    current.phase === 'listening'
                      ? { phase: 'idle', active: current.active, note: { state: 'settled' } }
                      : current,
                  )
                }
              >
                {t('Annuler')}
              </button>
            ) : (
              <button
                type="button"
                className="s-btn-compact s-btn-compact--icon"
                title={t('Réinitialiser (Ctrl + Maj + 2)')}
                aria-label={t('Réinitialiser le raccourci de zone')}
                disabled={field.phase === 'reading' || field.phase === 'unreadable'}
                onClick={handleResetPrimary}
              >
                <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {field.phase === 'unreadable' && (
          <div className="c-note c-note--danger s-note-with-action" role="alert">
            <div className="s-note-with-action__text">
              <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
              <span>
                <strong>{UI_STRINGS.failure}</strong> —{' '}
                {field.reason
                  ? `${UI_STRINGS.shortcutRegistryUnreadableWithReason} ${field.reason}`
                  : UI_STRINGS.shortcutRegistryUnreadable}
              </span>
            </div>
            <button
              type="button"
              className="s-btn-compact"
              onClick={() => {
                loadShortcutRegistry();
              }}
            >
              <RefreshCw size={14} strokeWidth={2} aria-hidden="true" />
              <span>{UI_STRINGS.shortcutRetry}</span>
            </button>
          </div>
        )}

        {refusal !== undefined && (
          <div className="c-note c-note--danger" role="alert">
            <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
            <span>{UI_STRINGS[refusal]}</span>
          </div>
        )}

        {note !== undefined && (note.state === 'kept' || note.state === 'stranded') && (
          <div className="c-note c-note--danger" role="alert">
            <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
            <span>
              {drawn(note.refused)} {UI_STRINGS.shortcutAlreadyTaken}{' '}
              {active === undefined
                ? UI_STRINGS.shortcutNoneActive
                : `${drawn(active)} ${UI_STRINGS.shortcutPreviousStillActive}`}
            </span>
          </div>
        )}

        {note !== undefined && note.state === 'unsaved' && (
          <div className="c-note c-note--danger" role="alert">
            <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
            <span>{UI_STRINGS.shortcutNotSaved}</span>
          </div>
        )}

        {note !== undefined && note.state === 'rejected' && (
          <div className="c-note c-note--danger" role="alert">
            <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
            <span>
              <strong>{UI_STRINGS.failure}</strong> —{' '}
              {note.reason
                ? `${UI_STRINGS.shortcutChangeRejected} ${note.reason}`
                : UI_STRINGS.shortcutChangeRejectedBare}
            </span>
          </div>
        )}

        {/* Extra global shortcuts: Fullscreen & Batch CF_HDROP Copy */}
        {prefs?.extraShortcuts.map((shortcut) => {
          const isListening = listeningExtraId === shortcut.id;
          return (
            <div key={shortcut.id} className="s-setting-row">
              <div className="s-setting-row__info">
                <span className="s-setting-row__label">{shortcut.label}</span>
                <span className="s-setting-row__desc">
                  {shortcut.error ? (
                    <span style={{ color: 'var(--danger)' }}>{shortcut.error}</span>
                  ) : shortcut.id === 'capture-fullscreen' ? (
                    t('Photographie instantanément le moniteur choisi et l’empile dans le bac.')
                  ) : shortcut.id === 'record-video' ? (
                    t('Une fois pour tracer la zone à filmer, une autre pour arrêter. La qualité est celle choisie à l’accueil.')
                  ) : (
                    t('Place ces vues dans le presse-papiers : elles se collent toutes en une seule fois.')
                  )}
                </span>
              </div>
              <div className="s-setting-row__actions">
                <button
                  type="button"
                  className="s-btn-compact"
                  aria-pressed={isListening}
                  onClick={() => {
                    setField((cur) =>
                      cur.phase === 'listening'
                        ? { phase: 'idle', active: cur.active, note: { state: 'settled' } }
                        : cur,
                    );
                    setExtraRefusal(null);
                    setListeningExtraId(isListening ? null : shortcut.id);
                  }}
                >
                  {isListening ? (
                    <span>{UI_STRINGS.shortcutListening}</span>
                  ) : (
                    <>
                      <Keys keys={shortcut.keys} />
                      <span>{UI_STRINGS.shortcutChange}</span>
                    </>
                  )}
                </button>
                {isListening ? (
                  <button
                    type="button"
                    className="s-btn-compact s-btn-compact--danger"
                    onClick={() => {
                      setListeningExtraId(null);
                      setExtraRefusal(null);
                    }}
                  >
                    {t('Annuler')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="s-btn-compact s-btn-compact--icon"
                    title={t('Réinitialiser par défaut')}
                    aria-label={t('Réinitialiser ce raccourci')}
                    onClick={() => handleResetExtra(shortcut)}
                  >
                    <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {extraRefusal && (
          <div className="c-note c-note--danger" role="alert">
            <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
            <span>{extraRefusal}</span>
          </div>
        )}
      </section>

      {/* SECTION 1B: CUSTOMIZABLE EDITOR SHORTCUTS (16 TOOLS · ANTI-CONFLICT) */}
      <section className="s-panel" aria-label={t("Raccourcis de l'éditeur d'annotations")}>
        <div className="s-panel__header">
          <div className="s-panel__title-row">
            <Keyboard size={18} strokeWidth={2} aria-hidden="true" />
            <h2 className="s-heading">{t("Raccourcis de l'éditeur (16 outils)")}</h2>
          </div>
          <button
            type="button"
            className="s-btn-compact"
            onClick={() => {
              void handleResetEditorShortcuts();
            }}
          >
            <RotateCcw size={14} strokeWidth={2} aria-hidden="true" />
            <span>{t('Rétablir par défaut')}</span>
          </button>
        </div>
        <p className="s-panel__sub">
          {t("Cliquez sur une touche puis appuyez sur une lettre (A–Z) ou un chiffre (1–9) pour l'adapter à votre clavier (cliquez Annuler ou appuyez sur Échap pour abandonner). Les doublons et touches réservées système sont automatiquement bloqués sur Windows, macOS et Linux.")}
        </p>

        <div className="s-shortcut-grid">
          {EDITOR_TOOL_META.map((tool) => {
            const isListening = listeningEditorTool === tool.id;
            const currentKey = prefs?.editorShortcuts?.[tool.id] ?? tool.defaultKey;
            const isCustom = currentKey !== tool.defaultKey;
            return (
              <div key={tool.id} className="s-shortcut-chip-row">
                <span className="s-shortcut-chip-label">{tool.label}</span>
                <span className="s-shortcut-chip-keys">
                  <button
                    type="button"
                    className="s-shortcut-edit-btn"
                    aria-pressed={isListening}
                    title={t('Cliquer pour modifier le raccourci de {tool}', { tool: tool.label })}
                    onClick={() => {
                      setListeningExtraId(null);
                      setEditorKeyError(null);
                      setListeningEditorTool(isListening ? null : tool.id);
                    }}
                  >
                    {isListening ? t('Touche…') : currentKey}
                  </button>
                  {isListening && (
                    <button
                      type="button"
                      className="s-btn-compact s-btn-compact--danger"
                      onClick={() => {
                        setListeningEditorTool(null);
                        setEditorKeyError(null);
                      }}
                    >
                      {t('Annuler')}
                    </button>
                  )}
                  {!isListening && isCustom && (
                    <button
                      type="button"
                      className="s-btn-compact s-btn-compact--icon"
                      title={t('Rétablir par défaut ({key})', { key: tool.defaultKey })}
                      aria-label={t('Rétablir {tool} sur {key}', { tool: tool.label, key: tool.defaultKey })}
                      onClick={() => {
                        void handleResetOneEditorShortcut(tool.id, tool.defaultKey);
                      }}
                    >
                      <RotateCcw size={13} strokeWidth={2} aria-hidden="true" />
                    </button>
                  )}
                </span>
              </div>
            );
          })}
        </div>

        {editorKeyError && (
          <div className="c-note c-note--danger" role="alert">
            <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
            <span>{editorKeyError}</span>
          </div>
        )}
      </section>

      {/* SECTION 2: CUSTOM SAVE DIRECTORY */}
      <section className="s-panel" aria-label={t("Dossier d'enregistrement")}>
        <div className="s-panel__header">
          <div className="s-panel__title-row">
            <FolderOpen size={18} strokeWidth={2} aria-hidden="true" />
            <h2 className="s-heading">{t("Dossier d'enregistrement")}</h2>
          </div>
          {prefs?.customSaveDir && <span className="s-badge s-badge--accent">{t('Personnalisé')}</span>}
        </div>
        <p className="s-panel__sub">
          {t('Toutes vos nouvelles images (zone, fenêtre, moniteur complet ou planche) sont stockées localement dans ce dossier. Collez un chemin directement ci-dessous puis validez avec Appliquer (ou Entrée), ou parcourez vos dossiers.')}
        </p>

        <form
          className="s-path-form"
          onSubmit={(event) => {
            void handleApplyFolderDraft(event);
          }}
        >
          <input
            type="text"
            className="s-path-input"
            value={saveDirDraft}
            onChange={(event) => setSaveDirDraft(event.target.value)}
            placeholder={t('Ex. C:\\Users\\...\\Images\\Cliche')}
            aria-label={t("Chemin du dossier d'enregistrement")}
            spellCheck={false}
          />
          <button
            type="submit"
            className="s-btn-compact s-btn-compact--primary"
            disabled={
              savingDir ||
              !prefs ||
              saveDirDraft.trim() === prefs.effectiveSaveDir.trim()
            }
          >
            <Check size={15} strokeWidth={2} aria-hidden="true" />
            <span>{t('Appliquer')}</span>
          </button>
        </form>

        {prefs?.missingSaveDir && (
          <div className="c-note c-note--danger" role="alert">
            <Glyph d={ICON.alert} />
            <span>
              {t('Le dossier « {missing} » est introuvable. En attendant, vos captures vont dans « {used} ».', {
                missing: prefs.missingSaveDir,
                used: prefs.effectiveSaveDir,
              })}
            </span>
          </div>
        )}

        <div className="s-setting-row__actions">
          <button
            type="button"
            className="s-btn-compact"
            onClick={() => {
              void handlePickFolder();
            }}
          >
            <FolderOpen size={15} strokeWidth={2} aria-hidden="true" />
            <span>{t('Choisir un dossier…')}</span>
          </button>

          <button
            type="button"
            className="s-btn-compact"
            onClick={() => {
              void openTrayFolder().catch((err: unknown) => {
                notify('danger', err instanceof Error ? err.message : String(err));
              });
            }}
          >
            <span>{t("Ouvrir dans l'Explorateur")}</span>
          </button>

          {prefs?.customSaveDir && (
            <button
              type="button"
              className="s-btn-compact"
              onClick={() => {
                void handleResetFolder();
              }}
            >
              <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />
              <span>{t('Dossier par défaut')}</span>
            </button>
          )}
        </div>

        <FilmFolder video={false} prefs={prefs} onChanged={setPrefs} notify={notify} />
        {ON_WINDOWS && (
          <FilmFolder video prefs={prefs} onChanged={setPrefs} notify={notify} />
        )}
      </section>

      {/* SECTION 3: APPEARANCE & WORKFLOW */}
      <section className="s-panel" aria-label={t('Apparence et flux de travail')}>
        <div className="s-panel__header">
          <div className="s-panel__title-row">
            <Palette size={18} strokeWidth={2} aria-hidden="true" />
            <h2 className="s-heading">{t('Apparence et flux de travail')}</h2>
          </div>
        </div>

        <div className="s-setting-row">
          <div className="s-setting-row__info">
            <span className="s-setting-row__label">{t("Thème de l'interface")}</span>
            <span className="s-setting-row__desc">
              {t('Basculez entre le mode sombre Obsidian Studio, le mode clair ou le réglage Windows.')}
            </span>
          </div>
          <div className="s-segmented" role="group" aria-label={t('Choix du thème')}>
            <button
              type="button"
              className="s-segmented__btn"
              aria-pressed={theme === 'system'}
              onClick={() => onThemeChange('system')}
            >
              <Monitor size={14} strokeWidth={2} aria-hidden="true" />
              <span>{t('Système')}</span>
            </button>
            <button
              type="button"
              className="s-segmented__btn"
              aria-pressed={theme === 'dark'}
              onClick={() => onThemeChange('dark')}
            >
              <Moon size={14} strokeWidth={2} aria-hidden="true" />
              <span>{t('Sombre')}</span>
            </button>
            <button
              type="button"
              className="s-segmented__btn"
              aria-pressed={theme === 'light'}
              onClick={() => onThemeChange('light')}
            >
              <Sun size={14} strokeWidth={2} aria-hidden="true" />
              <span>{t('Clair')}</span>
            </button>
          </div>
        </div>

        <LanguageChoice prefs={prefs} notify={notify} />

        <div className="s-setting-row">
          <div className="s-setting-row__info">
            <span className="s-setting-row__label">
              {t("Ouvrir l'éditeur automatiquement après une prise")}
            </span>
            <span className="s-setting-row__desc">
              {t("Pratique si vous annotez ou floutez systématiquement chaque image prise depuis l'application.")}
            </span>
          </div>
          <button
            type="button"
            className={
              prefs?.openEditorAfterCapture
                ? 's-btn-compact s-btn-compact--primary'
                : 's-btn-compact'
            }
            aria-pressed={prefs?.openEditorAfterCapture ?? false}
            onClick={() => {
              void handleToggleAutoEditor();
            }}
          >
            {prefs?.openEditorAfterCapture ? t('Activé') : t('Désactivé')}
          </button>
        </div>

        {ON_WINDOWS && (
          <div className="s-setting-row">
            <div className="s-setting-row__info">
              <span className="s-setting-row__label">
                {t("Garder les captures dans l'historique de Windows (Win+V)")}
              </span>
              <span className="s-setting-row__desc">
                {t("Désactivé, une capture à peine prise n'entre ni dans l'historique du presse-papiers, ni dans sa synchronisation avec votre compte Microsoft. Ctrl+V marche comme avant.")}
              </span>
            </div>
            <button
              type="button"
              className={
                prefs?.keepInClipboardHistory
                  ? 's-btn-compact s-btn-compact--primary'
                  : 's-btn-compact'
              }
              aria-pressed={prefs?.keepInClipboardHistory ?? false}
              onClick={() => {
                void handleToggleClipboardHistory();
              }}
            >
              {prefs?.keepInClipboardHistory ? t('Activé') : t('Désactivé')}
            </button>
          </div>
        )}

        <div className="s-setting-row">
          <div className="s-setting-row__info">
            <span className="s-setting-row__label">
              {t('Réduire dans la barre système à la fermeture')}
            </span>
            <span className="s-setting-row__desc">
              {t("Garde Cliché actif près de l'horloge (raccourcis globaux toujours prêts). Utilisez le clic droit sur l'icône pour quitter complètement.")}
            </span>
          </div>
          <button
            type="button"
            className={
              prefs?.minimizeToTray !== false
                ? 's-btn-compact s-btn-compact--primary'
                : 's-btn-compact'
            }
            aria-pressed={prefs?.minimizeToTray !== false}
            onClick={() => {
              void handleToggleMinimizeToTray();
            }}
          >
            {prefs?.minimizeToTray === false ? t('Désactivé') : t('Activé')}
          </button>
        </div>

        <div className="s-setting-row">
          <div className="s-setting-row__info">
            <span className="s-setting-row__label">
              {t('Lancer Cliché au démarrage du système')}
            </span>
            <span className="s-setting-row__desc">
              {prefs?.managedByStore
                ? t("Ouvre Cliché Studio avec votre session, pour être prêt dès l'ouverture. Windows peut aussi le couper dans ses propres paramètres.")
                : t("Inscrit Cliché Studio dans votre session (Registre Windows, LaunchAgent macOS ou Autostart Linux) pour être prêt dès l'ouverture.")}
            </span>
          </div>
          <button
            type="button"
            className={
              prefs?.launchAtStartup
                ? 's-btn-compact s-btn-compact--primary'
                : 's-btn-compact'
            }
            aria-pressed={prefs?.launchAtStartup ?? false}
            onClick={() => {
              void handleToggleLaunchAtStartup();
            }}
          >
            {prefs?.launchAtStartup ? t('Activé') : t('Désactivé')}
          </button>
        </div>
        {startupRefusal && (
          <div className="c-note c-note--danger" role="alert">
            <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
            <span>{startupRefusal}</span>
          </div>
        )}

        <div className="s-setting-row">
          <div className="s-setting-row__info">
            <span className="s-setting-row__label">{t("Format d'export par défaut")}</span>
            <span className="s-setting-row__desc">
              {t('Format utilisé par le bouton Exporter dans Images\\Cliche : PNG sans perte, WebP compact sans perte ou JPEG léger (qualité réglable).')}
            </span>
          </div>
          <div className="s-setting-row__actions">
            <div className="s-segmented" role="group" aria-label={t("Format d'export")}>
              {(['png', 'webp', 'jpeg'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  className="s-segmented__btn"
                  aria-pressed={(prefs?.exportFormat ?? 'png') === fmt}
                  onClick={() => {
                    void handleSelectExportFormat(fmt);
                  }}
                >
                  {fmt.toUpperCase()}
                </button>
              ))}
            </div>
            {prefs?.exportFormat === 'jpeg' && (
              <div className="s-segmented" role="group" aria-label={t('Qualité JPEG')}>
                {[80, 90, 95].map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="s-segmented__btn"
                    aria-pressed={prefs.exportQuality === q}
                    onClick={() => {
                      void handleSelectExportFormat('jpeg', q);
                    }}
                  >
                    {q} %
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 4: OPT-IN IN-APP UPDATES */}
      {prefs?.managedByStore ? (
        <StoreUpdatesPanel appVersion={appVersion} />
      ) : (
        <section
          ref={updatesSection}
          className="s-panel s-updates"
          tabIndex={-1}
          aria-label={t('Mises à jour de Cliché Studio')}
        >
          <div className="s-panel__header">
            <div className="s-panel__title-row">
              <Download size={18} strokeWidth={2} aria-hidden="true" />
              <h2 className="s-heading">{t('Mises à jour')}</h2>
            </div>
            <span className="s-badge">
              <ShieldCheck size={13} strokeWidth={2} aria-hidden="true" />
              <span>{t('À la demande · HTTPS + minisign')}</span>
            </span>
          </div>

          <p className="s-panel__sub">
            {t('Vérifiez sur GitHub Releases si une version plus récente est disponible et installez-la en un clic avec signature cryptographique Ed25519 (minisign).')}
          </p>

          <div className="s-setting-row">
            <div className="s-setting-row__info">
              <span className="s-setting-row__label">
                {t('Notifier les nouvelles versions au démarrage')}
              </span>
              <span className="s-setting-row__desc">
                {t("Affiche une alerte discrète dès qu'une mise à jour est publiée sur GitHub (sans bloquer le lancement ; désactivable pour un mode 100 % manuel).")}
              </span>
            </div>
            <button
              type="button"
              className={
                prefs?.autoCheckUpdates !== false
                  ? 's-btn-compact s-btn-compact--primary'
                  : 's-btn-compact'
              }
              aria-pressed={prefs?.autoCheckUpdates !== false}
              onClick={() => {
                void handleToggleAutoCheckUpdates();
              }}
            >
              {prefs?.autoCheckUpdates === false ? t('Désactivé') : t('Activé')}
            </button>
          </div>

          <div className="s-setting-row">
            <div className="s-setting-row__info">
              <span className="s-setting-row__label">{t('Version installée : v{version}', { version: appVersion })}</span>
              <span className="s-setting-row__desc">
                {updateState.kind === 'idle' &&
                  t('Prêt à vérifier les nouvelles versions sur thierryvm/cliche.')}
                {updateState.kind === 'checking' &&
                  t('Interrogation de GitHub Releases en cours…')}
                {updateState.kind === 'checked' &&
                  !updateState.info.updateAvailable &&
                  t('Cliché Studio v{version} est déjà à jour (vérifié : {time}).', {
                    version: updateState.info.currentVersion,
                    time: updateState.checkedAt,
                  })}
                {updateState.kind === 'checked' &&
                  updateState.info.updateAvailable &&
                  t('Nouvelle version v{version} prête à installer (signature minisign).', {
                    version: updateState.info.latestVersion,
                  })}
                {updateState.kind === 'downloading' &&
                  (updateState.progress?.stage === 'verifying'
                    ? t('Vérification de la signature cryptographique minisign…')
                    : updateState.progress?.stage === 'launching'
                      ? t('Lancement de l’installeur Cliché Studio…')
                      : updateState.info.installerName
                        ? t('Téléchargement de {file}…', { file: updateState.info.installerName })
                        : t('Téléchargement de la mise à jour…'))}
                {updateState.kind === 'error' && updateState.message}
              </span>
            </div>

            <div className="s-setting-row__actions">
              <button
                type="button"
                className="s-btn-compact"
                disabled={updateState.kind === 'checking' || updateState.kind === 'downloading'}
                onClick={() => {
                  void handleCheckUpdate();
                }}
              >
                <RefreshCw
                  size={15}
                  strokeWidth={2}
                  aria-hidden="true"
                  className={updateState.kind === 'checking' ? 's-spin' : undefined}
                />
                <span>
                  {updateState.kind === 'checking'
                    ? t('Vérification…')
                    : t('Vérifier les mises à jour')}
                </span>
              </button>

              {updateState.kind === 'checked' && updateState.info.updateAvailable && (
                <button
                  type="button"
                  className="s-btn-compact s-btn-compact--primary"
                  onClick={() => {
                    void handleInstallUpdate(updateState.info);
                  }}
                >
                  <Download size={15} strokeWidth={2} aria-hidden="true" />
                  <span>{t('Télécharger et installer v{version}', { version: updateState.info.latestVersion })}</span>
                </button>
              )}
            </div>
          </div>

          {updateState.kind === 'checked' && !updateState.info.updateAvailable && (
            <div className="s-update-banner s-update-banner--ok" role="status">
              <CheckCircle2 size={16} strokeWidth={2} aria-hidden="true" />
              <span>
                {t('Vous utilisez la dernière version publiée (v{version}).', {
                  version: updateState.info.latestVersion,
                })}
              </span>
            </div>
          )}

          {updateState.kind === 'checked' && updateState.info.updateAvailable && (
            <div className="s-update-card">
              <div className="s-update-card__head">
                <strong>{updateState.info.releaseTitle}</strong>
                {updateState.info.signed && (
                  <span className="s-badge s-badge--accent">{t('Minisign Ed25519')}</span>
                )}
              </div>
              {updateState.info.releaseNotes && (
                <pre className="s-update-card__notes">{updateState.info.releaseNotes}</pre>
              )}
            </div>
          )}

          {updateState.kind === 'downloading' && (
            <div className="s-update-progress" role="status">
              <div className="s-update-progress__track">
                <div
                  className="s-update-progress__fill"
                  style={{ width: `${updateState.progress?.percent ?? 15}%` }}
                />
              </div>
              <span className="s-update-progress__meta">
                {updateState.progress?.percent != null
                  ? t('{n} %', { n: updateState.progress.percent })
                  : t('En cours…')}
                {updateState.progress
                  ? ` · ${formatBytes(updateState.progress.downloaded)}${updateState.progress.total ? ` / ${formatBytes(updateState.progress.total)}` : ''}`
                  : ''}
              </span>
            </div>
          )}

          {updateState.kind === 'error' && (
            <div className="c-note c-note--danger" role="alert">
              <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
              <span>{updateState.message}</span>
            </div>
          )}
        </section>
      )}

      {hasSupportPages && <SupportPanel section={supportSection} />}

      {feedback && (
        <div
          className={`s-toast s-toast--${feedback.tone}`}
          role={feedback.tone === 'danger' ? 'alert' : 'status'}
        >
          {feedback.tone === 'danger' ? (
            <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
          ) : (
            <Check size={16} strokeWidth={2} aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}
    </div>
  );
}
