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
import GifFolder from './studio/GifFolder';
import './studio/studio.css';

interface SettingsProps {
  readonly theme: ThemeMode;
  readonly onThemeChange: (next: ThemeMode) => void;
  readonly initialUpdate?: UpdateCheckResult | null;
  readonly autoInstallRequested?: boolean;
  readonly onAutoInstallConsumed?: () => void;
  /** Bring the updates section into view, then report it done. */
  readonly updatesRequested?: boolean;
  readonly onUpdatesShown?: () => void;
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
};

const EDITOR_TOOL_META: readonly {
  readonly id: string;
  readonly label: string;
  readonly defaultKey: string;
}[] = [
  { id: 'select', label: 'Déplacer / Redimensionner', defaultKey: 'V' },
  { id: 'arrow', label: 'Flèche', defaultKey: 'A' },
  { id: 'line', label: 'Ligne droite', defaultKey: 'L' },
  { id: 'rect', label: 'Rectangle', defaultKey: 'R' },
  { id: 'ellipse', label: 'Cercle (ellipse)', defaultKey: 'O' },
  { id: 'pen', label: 'Stylet libre', defaultKey: 'P' },
  { id: 'highlighter', label: 'Surligneur', defaultKey: 'H' },
  { id: 'text', label: 'Texte', defaultKey: 'T' },
  { id: 'step', label: 'Pastille numérotée ①', defaultKey: 'N' },
  { id: 'blur', label: 'Masquer une zone', defaultKey: 'B' },
  { id: 'spotlight', label: 'Projecteur (Spotlight)', defaultKey: 'S' },
  { id: 'magnifier', label: 'Loupe ×2 / ×3', defaultKey: 'M' },
  { id: 'eyedropper', label: 'Pipette couleur #HEX', defaultKey: 'I' },
  { id: 'ruler', label: 'Règle pixels', defaultKey: 'D' },
  { id: 'eraser', label: 'Gomme précise', defaultKey: 'E' },
  { id: 'crop', label: 'Recadrer', defaultKey: 'C' },
];

export default function Settings({
  theme,
  onThemeChange,
  initialUpdate = null,
  autoInstallRequested = false,
  onAutoInstallConsumed,
  updatesRequested = false,
  onUpdatesShown,
  onUpdateDetected,
  onAutoCheckChanged,
}: SettingsProps) {
  const updatesSection = useRef<HTMLElement>(null);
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
      ? { kind: 'checked', info: initialUpdate, checkedAt: 'démarrage' }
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
            notify('success', 'Raccourci de zone mis à jour');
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
            notify('success', 'Raccourci global mis à jour');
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
          'Utilisez une lettre (A–Z) ou un chiffre (1–9) sans Ctrl/Alt/Cmd pour éviter tout conflit système (Windows, macOS, Linux).',
        );
        return;
      }
      const key = event.key.toUpperCase();
      if (key === '0') {
        setEditorKeyError('La touche « 0 » est réservée au zoom (Ajuster à la fenêtre).');
        return;
      }
      if (!/^[A-Z1-9]$/.test(key)) {
        setEditorKeyError(
          'Seules les lettres A–Z et les chiffres 1–9 sont autorisés pour les outils de l’éditeur.',
        );
        return;
      }

      const targetTool = listeningEditorTool;
      setListeningEditorTool(null);
      setEditorKeyError(null);

      setEditorShortcut(targetTool, key).then(
        (updated) => {
          setPrefs(updated);
          notify('success', `Raccourci éditeur mis à jour (${key})`);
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
      notify('success', 'Tous les raccourcis de l’éditeur ont été rétablis par défaut');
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
      notify('success', `Raccourci rétabli sur ${defaultKey}`);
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
      notify('success', 'Tous les raccourcis globaux ont été rétablis par défaut');
    }
  };

  const handleResetPrimary = () => {
    setCaptureShortcut('Ctrl+Shift+Digit2').then(
      (change) => {
        const outcome = outcomeOf(change);
        setField({ phase: 'idle', active: outcome.active, note: outcome.note });
        if (outcome.note.state === 'settled') {
          notify('success', 'Raccourci de zone réinitialisé (Ctrl + Maj + 2)');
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
        notify('success', 'Raccourci réinitialisé par défaut');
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
        notify('success', 'Dossier de sauvegarde mis à jour');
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
          ? 'Dossier de sauvegarde mis à jour'
          : 'Dossier par défaut rétabli',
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
      notify('success', 'Dossier par défaut rétabli');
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
          ? 'Cliché restera actif dans la barre système à la fermeture'
          : 'La croix de la fenêtre quittera complètement Cliché',
      );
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
          ? 'Cliché se lancera automatiquement au démarrage du système'
          : 'Lancement automatique au démarrage désactivé',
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
        `Format d'export réglé sur ${format.toUpperCase()}${format === 'jpeg' ? ` (${updated.exportQuality} %)` : ''}`,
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
          ? 'Notifications automatiques activées (au démarrage et toutes les 30 min)'
          : 'Vérification automatique désactivée (mode manuel uniquement)',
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
        message: 'Aucun installeur signé minisign trouvé dans cette release.',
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
      setUpdateState({ kind: 'checked', info: initialUpdate, checkedAt: 'démarrage' });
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
              Personnalisez tous vos raccourcis clavier globaux, votre dossier de sauvegarde local
              et le thème visuel de Cliché Studio.
            </p>
          </div>
        </div>
      </header>

      {/* SECTION 1: ALL GLOBAL SHORTCUTS */}
      <section className="s-panel" aria-label="Raccourcis clavier globaux">
        <div className="s-panel__header">
          <div className="s-panel__title-row">
            <Keyboard size={18} strokeWidth={2} aria-hidden="true" />
            <h2 className="s-heading">Raccourcis clavier globaux</h2>
          </div>
          <div className="s-setting-row__actions">
            <span className="s-badge">PrintScreen et F1–F12 acceptés</span>
            <button
              type="button"
              className="s-btn-compact"
              title="Rétablir les 3 raccourcis globaux par défaut (Ctrl+Maj+2/3/4)"
              onClick={() => {
                void handleResetAllGlobalShortcuts();
              }}
            >
              <RotateCcw size={14} strokeWidth={2} aria-hidden="true" />
              <span>Rétablir par défaut</span>
            </button>
          </div>
        </div>
        <p className="s-panel__sub">
          Cliquez sur un raccourci puis appuyez sur la combinaison voulue (Échap annule). Les
          modifications prennent effet immédiatement, même en arrière-plan.
        </p>

        {/* Primary shortcut: Region */}
        <div className="s-setting-row">
          <div className="s-setting-row__info">
            <span className="s-setting-row__label">{UI_STRINGS.captureRegion}</span>
            <span className="s-setting-row__desc">
              Ouvre le voile gelé pour découper une zone précise et l&apos;ajouter au bac.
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
                Annuler
              </button>
            ) : (
              <button
                type="button"
                className="s-btn-compact s-btn-compact--icon"
                title="Réinitialiser (Ctrl + Maj + 2)"
                aria-label="Réinitialiser le raccourci de zone"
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
                    'Photographie instantanément le moniteur choisi et l’empile dans le bac.'
                  ) : (
                    'Place toutes les vues du bac dans le presse-papiers Windows (CF_HDROP).'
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
                    Annuler
                  </button>
                ) : (
                  <button
                    type="button"
                    className="s-btn-compact s-btn-compact--icon"
                    title="Réinitialiser par défaut"
                    aria-label="Réinitialiser ce raccourci"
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
      <section className="s-panel" aria-label="Raccourcis de l'éditeur d'annotations">
        <div className="s-panel__header">
          <div className="s-panel__title-row">
            <Keyboard size={18} strokeWidth={2} aria-hidden="true" />
            <h2 className="s-heading">Raccourcis de l&apos;éditeur (16 outils)</h2>
          </div>
          <button
            type="button"
            className="s-btn-compact"
            onClick={() => {
              void handleResetEditorShortcuts();
            }}
          >
            <RotateCcw size={14} strokeWidth={2} aria-hidden="true" />
            <span>Rétablir par défaut</span>
          </button>
        </div>
        <p className="s-panel__sub">
          Cliquez sur une touche puis appuyez sur une lettre (A–Z) ou un chiffre (1–9) pour
          l&apos;adapter à votre clavier (cliquez Annuler ou appuyez sur Échap pour abandonner).
          Les doublons et touches réservées système sont automatiquement bloqués sur Windows,
          macOS et Linux.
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
                    title={`Cliquer pour modifier le raccourci de ${tool.label}`}
                    onClick={() => {
                      setListeningExtraId(null);
                      setEditorKeyError(null);
                      setListeningEditorTool(isListening ? null : tool.id);
                    }}
                  >
                    {isListening ? 'Touche…' : currentKey}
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
                      Annuler
                    </button>
                  )}
                  {!isListening && isCustom && (
                    <button
                      type="button"
                      className="s-btn-compact s-btn-compact--icon"
                      title={`Rétablir par défaut (${tool.defaultKey})`}
                      aria-label={`Rétablir ${tool.label} sur ${tool.defaultKey}`}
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
      <section className="s-panel" aria-label="Dossier d'enregistrement">
        <div className="s-panel__header">
          <div className="s-panel__title-row">
            <FolderOpen size={18} strokeWidth={2} aria-hidden="true" />
            <h2 className="s-heading">Dossier d&apos;enregistrement</h2>
          </div>
          {prefs?.customSaveDir && <span className="s-badge s-badge--accent">Personnalisé</span>}
        </div>
        <p className="s-panel__sub">
          Toutes vos nouvelles images (zone, fenêtre, moniteur complet, planche ou GIF) sont stockées
          localement dans ce dossier. Collez un chemin directement ci-dessous puis validez avec
          Appliquer (ou Entrée), ou parcourez vos dossiers.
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
            placeholder="Ex. C:\Users\...\Images\Cliche"
            aria-label="Chemin du dossier d'enregistrement"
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
            <span>Appliquer</span>
          </button>
        </form>

        {prefs?.missingSaveDir && (
          <div className="c-note c-note--danger" role="alert">
            <Glyph d={ICON.alert} />
            <span>
              Le dossier « {prefs.missingSaveDir} » est introuvable. En attendant, vos captures
              vont dans « {prefs.effectiveSaveDir} ».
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
            <span>Choisir un dossier…</span>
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
            <span>Ouvrir dans l&apos;Explorateur</span>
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
              <span>Dossier par défaut</span>
            </button>
          )}
        </div>

        <GifFolder prefs={prefs} onChanged={setPrefs} notify={notify} />
      </section>

      {/* SECTION 3: APPEARANCE & WORKFLOW */}
      <section className="s-panel" aria-label="Apparence et flux de travail">
        <div className="s-panel__header">
          <div className="s-panel__title-row">
            <Palette size={18} strokeWidth={2} aria-hidden="true" />
            <h2 className="s-heading">Apparence et flux de travail</h2>
          </div>
        </div>

        <div className="s-setting-row">
          <div className="s-setting-row__info">
            <span className="s-setting-row__label">Thème de l&apos;interface</span>
            <span className="s-setting-row__desc">
              Basculez entre le mode sombre Obsidian Studio, le mode clair ou le réglage Windows.
            </span>
          </div>
          <div className="s-segmented" role="group" aria-label="Choix du thème">
            <button
              type="button"
              className="s-segmented__btn"
              aria-pressed={theme === 'system'}
              onClick={() => onThemeChange('system')}
            >
              <Monitor size={14} strokeWidth={2} aria-hidden="true" />
              <span>Système</span>
            </button>
            <button
              type="button"
              className="s-segmented__btn"
              aria-pressed={theme === 'dark'}
              onClick={() => onThemeChange('dark')}
            >
              <Moon size={14} strokeWidth={2} aria-hidden="true" />
              <span>Sombre</span>
            </button>
            <button
              type="button"
              className="s-segmented__btn"
              aria-pressed={theme === 'light'}
              onClick={() => onThemeChange('light')}
            >
              <Sun size={14} strokeWidth={2} aria-hidden="true" />
              <span>Clair</span>
            </button>
          </div>
        </div>

        <div className="s-setting-row">
          <div className="s-setting-row__info">
            <span className="s-setting-row__label">
              Ouvrir l&apos;éditeur automatiquement après une prise
            </span>
            <span className="s-setting-row__desc">
              Pratique si vous annotez ou floutez systématiquement chaque image prise depuis
              l&apos;application.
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
            {prefs?.openEditorAfterCapture ? 'Activé' : 'Désactivé'}
          </button>
        </div>

        <div className="s-setting-row">
          <div className="s-setting-row__info">
            <span className="s-setting-row__label">
              {UI_STRINGS.windowMinimize} dans la barre système à la fermeture
            </span>
            <span className="s-setting-row__desc">
              Garde Cliché actif près de l&apos;horloge (raccourcis globaux toujours prêts). Utilisez
              le clic droit sur l&apos;icône pour quitter complètement.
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
            {prefs?.minimizeToTray === false ? 'Désactivé' : 'Activé'}
          </button>
        </div>

        <div className="s-setting-row">
          <div className="s-setting-row__info">
            <span className="s-setting-row__label">
              Lancer Cliché au démarrage du système
            </span>
            <span className="s-setting-row__desc">
              {prefs?.managedByStore
                ? "Ouvre Cliché Studio avec votre session, pour être prêt dès l'ouverture. Windows peut aussi le couper dans ses propres paramètres."
                : "Inscrit Cliché Studio dans votre session (Registre Windows, LaunchAgent macOS ou Autostart Linux) pour être prêt dès l'ouverture."}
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
            {prefs?.launchAtStartup ? 'Activé' : 'Désactivé'}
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
            <span className="s-setting-row__label">Format d&apos;export par défaut</span>
            <span className="s-setting-row__desc">
              Format utilisé par le bouton Exporter dans Images\Cliche : PNG sans perte, WebP
              compact sans perte ou JPEG léger (qualité réglable).
            </span>
          </div>
          <div className="s-setting-row__actions">
            <div className="s-segmented" role="group" aria-label="Format d'export">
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
              <div className="s-segmented" role="group" aria-label="Qualité JPEG">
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
          aria-label="Mises à jour de Cliché Studio"
        >
          <div className="s-panel__header">
            <div className="s-panel__title-row">
              <Download size={18} strokeWidth={2} aria-hidden="true" />
              <h2 className="s-heading">Mises à jour</h2>
            </div>
            <span className="s-badge">
              <ShieldCheck size={13} strokeWidth={2} aria-hidden="true" />
              <span>À la demande · HTTPS + minisign</span>
            </span>
          </div>

          <p className="s-panel__sub">
            Vérifiez sur GitHub Releases si une version plus récente est disponible et
            installez-la en un clic avec signature cryptographique Ed25519 (minisign).
          </p>

          <div className="s-setting-row">
            <div className="s-setting-row__info">
              <span className="s-setting-row__label">
                Notifier les nouvelles versions au démarrage
              </span>
              <span className="s-setting-row__desc">
                Affiche une alerte discrète dès qu&apos;une mise à jour est publiée sur GitHub
                (sans bloquer le lancement ; désactivable pour un mode 100 % manuel).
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
              {prefs?.autoCheckUpdates === false ? 'Désactivé' : 'Activé'}
            </button>
          </div>

          <div className="s-setting-row">
            <div className="s-setting-row__info">
              <span className="s-setting-row__label">Version installée : v{appVersion}</span>
              <span className="s-setting-row__desc">
                {updateState.kind === 'idle' &&
                  'Prêt à vérifier les nouvelles versions sur thierryvm/cliche.'}
                {updateState.kind === 'checking' &&
                  'Interrogation de GitHub Releases en cours…'}
                {updateState.kind === 'checked' &&
                  !updateState.info.updateAvailable &&
                  `Cliché Studio v${updateState.info.currentVersion} est déjà à jour (vérifié à ${updateState.checkedAt}).`}
                {updateState.kind === 'checked' &&
                  updateState.info.updateAvailable &&
                  `Nouvelle version v${updateState.info.latestVersion} prête à installer (signature minisign).`}
                {updateState.kind === 'downloading' &&
                  (updateState.progress?.stage === 'verifying'
                    ? 'Vérification de la signature cryptographique minisign…'
                    : updateState.progress?.stage === 'launching'
                      ? 'Lancement de l’installeur Cliché Studio…'
                      : `Téléchargement de ${updateState.info.installerName ?? 'la mise à jour'}…`)}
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
                    ? 'Vérification…'
                    : 'Vérifier les mises à jour'}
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
                  <span>Télécharger et installer v{updateState.info.latestVersion}</span>
                </button>
              )}
            </div>
          </div>

          {updateState.kind === 'checked' && !updateState.info.updateAvailable && (
            <div className="s-update-banner s-update-banner--ok" role="status">
              <CheckCircle2 size={16} strokeWidth={2} aria-hidden="true" />
              <span>
                Vous utilisez la dernière version publiée (v{updateState.info.latestVersion}).
              </span>
            </div>
          )}

          {updateState.kind === 'checked' && updateState.info.updateAvailable && (
            <div className="s-update-card">
              <div className="s-update-card__head">
                <strong>{updateState.info.releaseTitle}</strong>
                {updateState.info.signed && (
                  <span className="s-badge s-badge--accent">Minisign Ed25519</span>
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
                  ? `${updateState.progress.percent} %`
                  : 'En cours…'}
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
