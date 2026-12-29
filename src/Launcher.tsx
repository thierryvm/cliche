/*
 * Cliché Studio v0.3 — main workspace:
 * - Instant capture strip (region, full screen, window picker, multi-monitor
 *   selector, 0s / 3s / 5s countdown)
 * - Multi-capture session tray with visible individual delete, crisp 2-line
 *   metadata, native Windows CF_HDROP batch paste, numbered contact-sheet
 *   stitching, floating pin windows, and built-in annotation editor.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  AppWindow,
  Check,
  CheckSquare,
  ClipboardPaste,
  Columns2,
  Copy,
  Crop,
  Download,
  FolderOpen,
  Grid2x2,
  ImagePlus,
  Layers,
  Monitor,
  Pencil,
  Pin,
  Plus,
  Printer,
  RefreshCw,
  ScanText,
  ScrollText,
  Share2,
  Square,
  Timer,
  Trash2,
  Video,
  X,
} from 'lucide-react';

import { hintFor } from './shortcut-hint';
import type { RegistryRead } from './shortcut-hint';
import { readRegistry, waiting } from './shortcut-probe';
import { describeShortcuts, describeShortcutStatus } from './shortcuts';
import { UI_STRINGS } from './strings';
import AnnotationEditor from './studio/AnnotationEditor';
import { describeAiRisk, isTooBigForAi } from './studio/ai-limits';
import {
  describeBatchCta,
  describeTrayCardState,
  markCopiedIds,
  pruneIds,
} from './studio/batch-cta';
import MonitorPicker from './studio/MonitorPicker';
import WindowPicker from './studio/WindowPicker';
import {
  cancelScrollCapture,
  captureFullscreen,
  captureRegionDelayed,
  captureScrollStep,
  chooseRecordingZone,
  captureWindowById,
  clearTray,
  setBatchSelection,
  setUnsavedCapture,
  copyTrayBatch,
  copyTrayItem,
  deleteTrayItem,
  restoreTrayItem,
  exportTrayItem,
  finishScrollCapture,
  formatBytes,
  formatTime,
  getStudioPrefs,
  importClipboardImage,
  importTrayPng,
  listCaptureMonitors,
  listTray,
  ON_WINDOWS,
  ocrTrayItem,
  onRecordingTick,
  onTrayUpdated,
  openTrayFolder,
  openTrayGif,
  pinTrayItem,
  readTrayPngBytes,
  runAutoScrollCapture,
  setSelectedMonitor,
  startRecording,
  startScrollCapture,
  stitchTrayItems,
  stopRecording,
  trayImageUrl,
} from './studio/api';
import type {
  MonitorCandidate,
  RecordingStatus,
  ScrollSessionStatus,
  StitchLayout,
  TrayItem,
} from './studio/api';

import './design/components.css';
import './studio/studio.css';
import { toastDuration } from './studio/toast';
import { isPrintKey } from './studio/print/key';
import { printPngs } from './studio/print/print';
import ShareWarning from './studio/share/ShareWarning';
import { useShare } from './studio/share/useShare';
import type { Toast } from './studio/toast';
import { drawn } from './shortcut-recorder';
import { t, tn } from './i18n/translate';

/** « Ctrl+Maj+2 », as printed on the buttons. */
function compactKeys(keys: readonly string[]): string {
  return drawn(keys).replaceAll(' + ', '+');
}

const DELAY_OPTIONS = [0, 3000, 5000] as const;

function sourceBadgeLabel(source: string): string {
  switch (source) {
    case 'region':
      return t('Zone');
    case 'screen':
      return t('Plein');
    case 'window':
      return t('Fenêtre');
    case 'sheet':
      return t('Planche');
    case 'edited':
      return t('Annotée');
    case 'import':
      return t('Importée');
    case 'scroll':
      return t('Défilante');
    case 'gif':
      return 'GIF';
    default:
      return 'PNG';
  }
}

async function fileToPngBytes(file: Blob): Promise<Uint8Array> {
  if (file.type === 'image/png') {
    return new Uint8Array(await file.arrayBuffer());
  }
  const bmp = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Contexte 2D indisponible');
    ctx.drawImage(bmp, 0, 0);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((res) => {
        if (res) resolve(res);
        else reject(new Error(t('Conversion PNG impossible')));
      }, 'image/png');
    });
    return new Uint8Array(await pngBlob.arrayBuffer());
  } finally {
    bmp.close();
  }
}

/** What is ticked, kept while another tab is shown: this screen unmounts then. */
let keptSelection: readonly string[] = [];
/** The scrolling capture in progress, kept for the same reason. */
let keptScroll: ScrollSessionStatus | null = null;
let missingDirTold = false;

/** An animated GIF: annotating it, or reading its text, would lose the animation. */
function isGif(item: TrayItem): boolean {
  return item.source === 'gif';
}

/** A GIF's tray id is its file name without the extension. */
function gifTrayId(filename: string): string {
  return filename.replace(/\.gif$/, '');
}

/** Every capture in the order it was taken: the tray lists the newest first. */
function idsAsTaken(items: readonly TrayItem[]): readonly string[] {
  return items.map((item) => item.id).reverse();
}

export default function Launcher() {
  const [read, setRead] = useState<RegistryRead>({ status: 'reading' });
  const [items, setItems] = useState<readonly TrayItem[]>([]);
  const [monitors, setMonitors] = useState<readonly MonitorCandidate[]>([]);
  const [selectedMonitorId, setSelectedMonitorId] = useState<number | null>(null);
  const [openEditorAfter, setOpenEditorAfter] = useState(false);

  const [selectedIds, setSelectedIds] = useState<readonly string[]>(keptSelection);
  const [batchIds, setBatchIds] = useState<readonly string[]>([]);
  /** The keys of the batch shortcut, or null when the system refused them. */
  const [batchKeys, setBatchKeys] = useState<string | null>(null);
  const [copiedIds, setCopiedIds] = useState<readonly string[]>([]);
  const [delayMs, setDelayMs] = useState<number>(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [windowPickerOpen, setWindowPickerOpen] = useState(false);
  const [monitorPickerMode, setMonitorPickerMode] = useState<'region' | 'screen' | 'gif' | null>(null);
  const [editingItem, setEditingItem] = useState<TrayItem | null>(null);
  const [scrollSession, setScrollSession] = useState<ScrollSessionStatus | null>(keptScroll);
  const [recording, setRecording] = useState<RecordingStatus | null>(null);
  const [lastGifResult, setLastGifResult] = useState<{
    readonly filename: string;
    readonly frames: number;
    readonly bytes: number;
    readonly copiedToClipboard: boolean;
  } | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selfCaptureInFlightRef = useRef(false);
  /** A recording whose GIF has not been collected yet. */
  const uncollectedRef = useRef(false);
  const collectRecordingRef = useRef<() => Promise<void>>(async () => {});
  const [toast, setToast] = useState<Toast | null>(null);

  /**
   * Opens a capture that has just been made, unless one is already being
   * annotated: a delayed capture used to swap the image under the drawing.
   */
  const openIfFree = useCallback((created: TrayItem) => {
    setEditingItem((current) => current ?? created);
  }, []);

  /** When a zone was asked for here, to open its capture in the editor. */
  const zoneAskedRef = useRef<number | null>(null);

  const showToast = useCallback((tone: 'success' | 'danger', text: string) => {
    setToast({ tone, text });
  }, []);

  const handleImportFiles = useCallback(
    async (files: readonly File[], openFirstInEditor: boolean) => {
      let imageFiles = files.filter((f) => f.type.startsWith('image/'));
      if (imageFiles.some((f) => f.type === 'image/gif')) {
        // The recorder's own GIF, pasted back: the tray already has it, and importing it
        // would add a frozen picture of it.
        const { items: listed } = await listTray();
        const known = new Set(listed.map((item) => item.filename));
        const others = imageFiles.filter((f) => !known.has(f.name));
        if (others.length < imageFiles.length) {
          showToast('success', t('Ce GIF est déjà dans le bac de session'));
        }
        imageFiles = others;
      }
      if (imageFiles.length === 0) return;
      let firstCreated: TrayItem | null = null;
      let importedCount = 0;
      for (const file of imageFiles) {
        try {
          const bytes = await fileToPngBytes(file);
          const cleanName = file.name ? file.name.replace(/\.[^.]+$/, '') : t('Image collée');
          const created = await importTrayPng(bytes, cleanName, false);
          if (!firstCreated) firstCreated = created;
          importedCount += 1;
        } catch (error: unknown) {
          showToast('danger', error instanceof Error ? error.message : String(error));
        }
      }
      if (importedCount > 0 && firstCreated) {
        showToast(
          'success',
          importedCount === 1
            ? t('Image importée ({size})', { size: `${firstCreated.width}×${firstCreated.height}` })
            : t('{n} images importées dans le bac', { n: importedCount }),
        );
        if (openFirstInEditor || openEditorAfter) {
          openIfFree(firstCreated);
        }
      }
    },
    [openEditorAfter, openIfFree, showToast],
  );

  const handleImportClipboard = useCallback(async () => {
    try {
      const created = await importClipboardImage();
      showToast(
        'success',
        t('Presse-papiers importé ({size})', { size: `${created.width}×${created.height}` }),
      );
      if (openEditorAfter) {
        openIfFree(created);
      }
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    }
  }, [openEditorAfter, openIfFree, showToast]);

  // Global Ctrl+V paste of external images into the tray (when not inside editor or text inputs).
  // Falls back to native OS clipboard read so Windows PrintScreen / CF_DIB captures always import.
  useEffect(() => {
    if (editingItem !== null) return;
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const dt = event.clipboardData;
      const pastedImages: File[] = [];
      if (dt) {
        for (const item of Array.from(dt.items)) {
          if (item.kind === 'file' && item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) pastedImages.push(file);
          }
        }
      }
      if (pastedImages.length > 0) {
        event.preventDefault();
        void handleImportFiles(pastedImages, false);
        return;
      }
      const hasPlainText = dt ? dt.getData('text/plain').trim().length > 0 : false;
      if (!hasPlainText) {
        event.preventDefault();
        void handleImportClipboard();
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [editingItem, handleImportClipboard, handleImportFiles]);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    onRecordingTick((status) => {
      if (!active) return;
      // A zone confirmed on the veil starts a recording nobody clicked here for.
      if (status.active && status.frameCount === 0) uncollectedRef.current = true;
      setRecording(status.active ? status : null);
      // The 15 s limit ends a recording nobody clicked « Arrêter » on: it still
      // has to be collected, or its GIF is never shown.
      if (!status.active) void collectRecordingRef.current();
    }).then(
      (fn) => {
        if (active) unlisten = fn;
        else fn();
      },
      () => {},
    );
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), toastDuration(toast));
    return () => window.clearTimeout(id);
  }, [toast]);

  const refreshTray = useCallback(() => {
    listTray().then(
      (snapshot) => {
        setItems(snapshot.items);
        setBatchIds(snapshot.batch);
        // A zone is drawn in another window: its capture comes back through the tray.
        const newest = snapshot.items[0];
        if (newest && zoneAskedRef.current !== null && newest.createdAtMs > zoneAskedRef.current) {
          zoneAskedRef.current = null;
          if (newest.source === 'region') openIfFree(newest);
        }
        const valid = new Set(snapshot.items.map((item) => item.id));
        setSelectedIds((prev) => pruneIds(prev, valid));
        setCopiedIds((prev) => pruneIds(prev, valid));
      },
      (error: unknown) => {
        console.error('[cliche] studio: could not load session tray', error);
      },
    );
  }, [openIfFree]);

  useEffect(() => {
    refreshTray();

    listCaptureMonitors().then(
      (found) => setMonitors(found),
      () => {
        /* Plain browser tab fallback */
      },
    );

    getStudioPrefs().then(
      (prefs) => {
        setSelectedMonitorId(prefs.selectedMonitorId);
        setOpenEditorAfter(prefs.openEditorAfterCapture);
        const batchShortcut = prefs.extraShortcuts.find((extra) => extra.id === 'copy-batch');
        setBatchKeys(batchShortcut?.registered ? compactKeys(batchShortcut.keys) : null);
        if (prefs.missingSaveDir && !missingDirTold) {
          missingDirTold = true;
          showToast(
            'danger',
            t('Dossier introuvable : {dir}. Vos captures vont ailleurs, voyez Réglages.', {
            dir: prefs.missingSaveDir,
          }),
          );
        }
      },
      () => {
        /* Plain browser tab fallback */
      },
    );

    let unlisten: (() => void) | undefined;
    let abandoned = false;

    onTrayUpdated(() => {
      refreshTray();
    }).then(
      (stop) => {
        if (abandoned) stop();
        else unlisten = stop;
      },
      (error: unknown) => {
        console.error('[cliche] studio: tray event listener failed', error);
      },
    );

    return () => {
      abandoned = true;
      unlisten?.();
    };
  }, [refreshTray, showToast]);

  useEffect(() => {
    const wait = waiting({
      set: (run, inMs) => window.setTimeout(run, inMs),
      clear: (handle) => window.clearTimeout(handle),
    });

    readRegistry(
      () => Promise.all([describeShortcuts(), describeShortcutStatus()]),
      wait.later,
    ).then((settled) => {
      if (wait.abandoned()) return;
      setRead(settled);
    });

    return () => wait.stop();
  }, []);

  // A page loaded again has no editor open, whatever was being masked before.
  useEffect(() => {
    setUnsavedCapture(null).catch(() => {
      /* Plain browser tab fallback */
    });
  }, []);

  // The batch shortcut is printed on « Copier le lot »: it copies what is ticked.
  useEffect(() => {
    keptSelection = selectedIds;
    setBatchSelection(selectedIds).catch(() => {
      /* Plain browser tab fallback */
    });
  }, [selectedIds]);

  const hint = hintFor(read);

  const activeBatchIds = selectedIds.length > 0 ? selectedIds : batchIds;
  const batchCta = describeBatchCta(items.length, selectedIds.length, batchIds.length);
  // A GIF does not print. The rest of the batch does, in the order of the batch.
  const printable = activeBatchIds.flatMap(
    (id) => items.find((item) => item.id === id && !isGif(item)) ?? [],
  );

  const handlePrintBatch = async () => {
    if (busy !== null) return;
    if (printable.length === 0) {
      showToast('danger', t('Rien à imprimer : cliquez sur les captures à choisir.'));
      return;
    }
    setBusy('print');
    try {
      await printPngs(printable.map((item) => () => readTrayPngBytes(item.id)));
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };
  const printBatchRef = useRef(handlePrintBatch);
  printBatchRef.current = handlePrintBatch;

  // The editor has its own Ctrl+P, which prints the masks not saved yet.
  useEffect(() => {
    if (editingItem !== null || windowPickerOpen || monitorPickerMode !== null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isPrintKey(event) && !event.repeat) void printBatchRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingItem, windowPickerOpen, monitorPickerMode]);

  const sharing = useShare({
    items: activeBatchIds.flatMap((id) => items.find((item) => item.id === id) ?? []),
    listening:
      ON_WINDOWS && editingItem === null && !windowPickerOpen && monitorPickerMode === null,
    busy: busy !== null,
    setBusy: (sharingNow) => setBusy(sharingNow ? 'share' : null),
    onError: (message) => showToast('danger', message),
  });

  const aiRisk = describeAiRisk(items.filter((item) => activeBatchIds.includes(item.id)));

  const refreshMonitors = useCallback(async () => {
    try {
      const found = await listCaptureMonitors();
      setMonitors(found);
      return found;
    } catch {
      return monitors;
    }
  }, [monitors]);

  const handleSelectMonitor = (monitorId: number | null) => {
    setSelectedMonitorId(monitorId);
    void setSelectedMonitor(monitorId).catch((error: unknown) => {
      console.error('[cliche] studio: could not persist monitor selection', error);
    });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((existing) => existing !== id) : [...prev, id],
    );
  };

  const selectAllItems = () => {
    setSelectedIds(idsAsTaken(items));
  };

  const clearSelection = () => {
    setSelectedIds([]);
  };

  const runRegionOnMonitor = (monitorId: number | null) => {
    if (delayMs > 0) {
      showToast(
        'success',
        t('Déclenchement dans {seconds} s — ouvrez votre menu déroulant…', {
          seconds: Math.round(delayMs / 1000),
        }),
      );
    }
    zoneAskedRef.current = openEditorAfter ? Date.now() : null;
    captureRegionDelayed(delayMs, monitorId).catch((error: unknown) => {
      zoneAskedRef.current = null;
      showToast('danger', error instanceof Error ? error.message : String(error));
    });
  };

  const runFullscreenOnMonitor = async (monitorId: number | null) => {
    if (busy !== null) return;
    setBusy('screen');
    try {
      const created = await captureFullscreen(delayMs, monitorId);
      showToast(
        'success',
        `${created.label} (${created.width}×${created.height}) ${UI_STRINGS.copied}`,
      );
      if (openEditorAfter) {
        openIfFree(created);
      }
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const handleCaptureRegion = async () => {
    const currentMonitors = await refreshMonitors();
    if (currentMonitors.length > 1 && selectedMonitorId === null) {
      setMonitorPickerMode('region');
      return;
    }
    runRegionOnMonitor(selectedMonitorId);
  };

  const runZoneRecordingOnMonitor = (monitorId: number | null) => {
    setLastGifResult(null);
    chooseRecordingZone(monitorId).catch((error: unknown) => {
      showToast('danger', error instanceof Error ? error.message : String(error));
    });
  };

  const handleRecordZone = async () => {
    const currentMonitors = await refreshMonitors();
    if (currentMonitors.length > 1 && selectedMonitorId === null) {
      setMonitorPickerMode('gif');
      return;
    }
    runZoneRecordingOnMonitor(selectedMonitorId);
  };

  const handleCaptureFullscreen = async () => {
    const currentMonitors = await refreshMonitors();
    if (currentMonitors.length > 1 && selectedMonitorId === null) {
      setMonitorPickerMode('screen');
      return;
    }
    await runFullscreenOnMonitor(selectedMonitorId);
  };

  const handleMonitorPicked = (monitorId: number, rememberAsDefault: boolean) => {
    const mode = monitorPickerMode;
    setMonitorPickerMode(null);
    if (rememberAsDefault) {
      handleSelectMonitor(monitorId);
    }
    if (mode === 'screen') {
      void runFullscreenOnMonitor(monitorId);
    } else if (mode === 'region') {
      runRegionOnMonitor(monitorId);
    } else if (mode === 'gif') {
      runZoneRecordingOnMonitor(monitorId);
    }
  };

  const handleCaptureWindow = async (windowId: number, isSelf: boolean) => {
    setWindowPickerOpen(false);
    if (busy !== null || selfCaptureInFlightRef.current) return;
    if (isSelf) {
      // Keep the resting button labels and full card opacity while Cliché
      // photographs itself so the resulting capture looks completely clean.
      selfCaptureInFlightRef.current = true;
    } else {
      setBusy('window');
    }
    try {
      const created = await captureWindowById(windowId, delayMs);
      showToast('success', t('Fenêtre {size} ajoutée au bac', { size: `${created.width}×${created.height}` }));
      if (openEditorAfter) {
        openIfFree(created);
      }
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    } finally {
      if (isSelf) {
        selfCaptureInFlightRef.current = false;
      } else {
        setBusy(null);
      }
    }
  };

  const handleBatchCopy = async () => {
    if (activeBatchIds.length === 0) return;
    try {
      const result = await copyTrayBatch(activeBatchIds);
      setCopiedIds((prev) => markCopiedIds(prev, activeBatchIds));
      showToast(
        'success',
        tn(
          result.count,
          '{n} fichier prêt — faites Ctrl+V dans votre IA',
          '{n} fichiers prêts — faites Ctrl+V dans votre IA',
        ),
      );
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handleStitch = async (layout: StitchLayout) => {
    if (activeBatchIds.length < 2) {
      showToast('danger', t('Prenez ou cochez au moins 2 vues pour créer une planche.'));
      return;
    }
    setBusy('stitch');
    try {
      const sheet = await stitchTrayItems(activeBatchIds, layout);
      showToast(
        'success',
        t('{label} créée ({size}) et copiée', { label: sheet.label, size: `${sheet.width}×${sheet.height}` }),
      );
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const handleCopyOne = async (item: TrayItem) => {
    try {
      await copyTrayItem(item.id);
      setCopiedIds((prev) => markCopiedIds(prev, [item.id]));
      showToast(
        'success',
        isGif(item)
          ? t('GIF copié — faites Ctrl+V où vous voulez')
          : `${item.width}×${item.height} ${UI_STRINGS.copied}`,
      );
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handlePinOne = async (item: TrayItem) => {
    try {
      await pinTrayItem(item.id);
      showToast('success', t('Image épinglée au-dessus du bureau'));
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handleOpenGif = async (id: string, folder = false) => {
    try {
      await openTrayGif(id, folder);
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handleExportOne = async (item: TrayItem) => {
    try {
      const res = await exportTrayItem(item.id);
      showToast('success', t('Exporté : Images\\Cliche\\{file}', { file: res.filename }));
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handleOcrOne = async (item: TrayItem) => {
    setBusy('ocr');
    try {
      const res = await ocrTrayItem(item.id, true);
      if (res.fullText.trim().length === 0) {
        showToast('danger', t('Aucun texte reconnu ({engine})', { engine: res.engine }));
      } else {
        showToast(
          'success',
          tn(
            res.words.length,
            'Texte OCR copié ({n} mot · {engine})',
            'Texte OCR copié ({n} mots · {engine})',
            { engine: res.engine },
          ),
        );
      }
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const followScroll = (status: ScrollSessionStatus | null) => {
    keptScroll = status;
    setScrollSession(status);
  };

  const handleAutoScroll = async () => {
    setBusy('scroll-auto');
    showToast('success', t('Défilement auto dans 1,5 s — placez le curseur sur la page à défiler…'));
    try {
      const { item: created, warning } = await runAutoScrollCapture(selectedMonitorId);
      showToast(
        warning ? 'danger' : 'success',
        warning ?? t('{label} ({size}) ajoutée au bac', { label: created.label, size: `${created.width}×${created.height}` }),
      );
      if (openEditorAfter) openIfFree(created);
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const handleStartManualScroll = async () => {
    setBusy('scroll-step');
    try {
      const status = await startScrollCapture(selectedMonitorId);
      followScroll(status);
      showToast('success', t('Défilement démarré (1/{max}) — faites défiler puis cliquez + Étape', { max: status.maxSteps }));
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const handleScrollStep = async () => {
    setBusy('scroll-step');
    try {
      const status = await captureScrollStep();
      followScroll(status);
      if (status.overlapMissing) {
        showToast(
          'danger',
          t('Vue refusée : je ne retrouve pas la suite de la page. Remontez un peu, puis refaites + Étape'),
        );
        return;
      }
      showToast(
        'success',
        status.duplicateSkipped
          ? tn(
              status.stepCount,
              'Vue identique ignorée ({n} étape) — faites défiler davantage',
              'Vue identique ignorée ({n} étapes) — faites défiler davantage',
            )
          : t('Étape {step}/{max} ajoutée', { step: status.stepCount, max: status.maxSteps }),
      );
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const handleFinishScroll = async () => {
    setBusy('scroll-finish');
    try {
      const { item: created, warning } = await finishScrollCapture();
      followScroll(null);
      showToast(
        warning ? 'danger' : 'success',
        warning ?? t('{label} ({size}) assemblée et copiée', { label: created.label, size: `${created.width}×${created.height}` }),
      );
      if (openEditorAfter) openIfFree(created);
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const handleCancelScroll = async () => {
    await cancelScrollCapture().catch(() => {});
    followScroll(null);
  };

  /** Collects a finished or running recording, once: a click and the 15 s limit can meet. */
  const collectRecording = async () => {
    if (!uncollectedRef.current) return;
    uncollectedRef.current = false;
    setBusy('rec-stop');
    try {
      const res = await stopRecording();
      setLastGifResult({
        filename: res.filename,
        frames: res.frames,
        bytes: res.bytes,
        copiedToClipboard: res.copiedToClipboard,
      });
      if (res.missingFolder) {
        showToast(
          'danger',
          t('Dossier des GIF introuvable : {dir}. Ce GIF est avec vos captures.', { dir: res.missingFolder }),
        );
        return;
      }
      showToast(
        'success',
        t(
          res.copiedToClipboard
            ? 'GIF animé enregistré ({file}) — faites Ctrl+V dans GitHub, Slack ou Discord'
            : 'GIF animé enregistré ({file}) — il est dans le bac, pas dans le presse-papiers',
          {
            file: `${res.filename} · ${t('{n} img', { n: res.frames })} · ${formatBytes(res.bytes)}`,
          },
        ),
      );
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    } finally {
      setRecording(null);
      setBusy(null);
    }
  };
  collectRecordingRef.current = collectRecording;

  const handleToggleRecording = async () => {
    if (recording?.active) {
      await collectRecording();
      return;
    }

    setLastGifResult(null);
    try {
      const status = await startRecording(selectedMonitorId, 8, 15);
      uncollectedRef.current = true;
      setRecording(status);
      showToast('success', t('Enregistrement GIF en cours (8 img/s · max 15 s)'));
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handleDeleteOne = async (item: TrayItem) => {
    try {
      await deleteTrayItem(item.id);
      setSelectedIds((prev) => prev.filter((id) => id !== item.id));
      setCopiedIds((prev) => prev.filter((id) => id !== item.id));
      setToast({
        tone: 'success',
        text: t('Vue supprimée'),
        undo: () => {
          setToast(null);
          restoreTrayItem(item.id).catch((error: unknown) => {
            showToast('danger', error instanceof Error ? error.message : String(error));
          });
        },
      });
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    }
  };

  const handleClearTray = async () => {
    setConfirmingClear(false);
    if (items.length === 0) return;
    try {
      const count = await clearTray();
      setSelectedIds([]);
      setCopiedIds([]);
      showToast(
        'success',
        // Only GIFs were listed: they left the tray, not the disk.
        count === 0
          ? t('Bac vidé')
          : tn(count, '{n} fichier supprimé du disque', '{n} fichiers supprimés du disque'),
      );
    } catch (error: unknown) {
      showToast('danger', error instanceof Error ? error.message : String(error));
    }
  };

  // The « GIF ready » box speaks of the tray: once the GIF has left it, the box goes too.
  const lastGifInTray =
    lastGifResult !== null &&
    items.some((item) => item.id === gifTrayId(lastGifResult.filename));

  const activeMonitor = monitors.find((m) => m.id === selectedMonitorId);

  if (editingItem) {
    return (
      <AnnotationEditor
        item={editingItem}
        onSaved={(updated, msg) => {
          setEditingItem(null);
          setCopiedIds((prev) => markCopiedIds(prev, [updated.id]));
          refreshTray();
          showToast('success', msg);
        }}
        onClose={() => setEditingItem(null)}
      />
    );
  }

  return (
    <div
      className="s-workspace"
      onDragOver={(event) => {
        if (Array.from(event.dataTransfer.types).includes('Files')) {
          event.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setDragOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragOver(false);
        const dropped = Array.from(event.dataTransfer.files);
        if (dropped.length > 0) {
          void handleImportFiles(dropped, dropped.length === 1);
        }
      }}
    >
      {/* HERO CAPTURE BAR */}
      <section className="s-hero" aria-label={UI_STRINGS.captureActions}>
        <div className="s-hero__top">
          <div className="s-hero__title-row">
            <h1 className="c-screen__name">{UI_STRINGS.capture}</h1>
            <span className="s-badge">
              <span className="s-badge__dot" aria-hidden="true" />
              {t('100 % local · zéro envoi')}
            </span>
          </div>

          <div className="s-hero__controls">
            {/* Multi-monitor selector (shown whenever 2+ monitors are connected) */}
            {monitors.length > 1 && (
              <div className="s-segmented" role="group" aria-label={t('Écran cible')}>
                <span className="s-segmented__label">
                  <Monitor size={14} strokeWidth={2} aria-hidden="true" />
                  <span>{t('Écran cible')}</span>
                </span>
                <button
                  type="button"
                  className="s-segmented__btn"
                  aria-pressed={selectedMonitorId === null}
                  title={t('Demande quel moniteur utiliser au clic, ou suit le curseur au raccourci clavier')}
                  onClick={() => handleSelectMonitor(null)}
                >
                  {t('Auto')}
                </button>
                {monitors.map((mon) => (
                  <button
                    key={mon.id}
                    type="button"
                    className="s-segmented__btn"
                    aria-pressed={selectedMonitorId === mon.id}
                    title={`${mon.name}${mon.isPrimary ? ` (${t('Principal')})` : ''} · ${mon.width}×${mon.height}`}
                    onClick={() => handleSelectMonitor(mon.id)}
                  >
                    {mon.name} ({mon.width}×{mon.height})
                  </button>
                ))}
                <button
                  type="button"
                  className="s-segmented__btn"
                  title={t('Re-détecter les moniteurs branchés')}
                  aria-label={t('Actualiser les moniteurs')}
                  onClick={() => {
                    void refreshMonitors().then((found) => {
                      showToast('success', tn(found.length, '{n} moniteur détecté', '{n} moniteurs détectés'));
                    });
                  }}
                >
                  <RefreshCw size={12} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            )}

            <div className="s-segmented" role="group" aria-label={t('Retardateur')}>
              <span className="s-segmented__label">
                <Timer size={14} strokeWidth={2} aria-hidden="true" />
                <span>{t('Délai')}</span>
              </span>
              {DELAY_OPTIONS.map((ms) => (
                <button
                  key={ms}
                  type="button"
                  className="s-segmented__btn"
                  aria-pressed={delayMs === ms}
                  onClick={() => setDelayMs(ms)}
                >
                  {ms === 0 ? '0 s' : `${ms / 1000} s`}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="s-capture-grid">
          <button
            type="button"
            className="s-capture-card s-capture-card--primary"
            title={
              hint.state === 'ready' ? `${compactKeys(hint.keys)} ${UI_STRINGS.shortcutHint}` : undefined
            }
            disabled={busy !== null}
            onClick={() => {
              void handleCaptureRegion();
            }}
          >
            <span className="s-capture-card__icon">
              <Crop size={20} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="s-capture-card__body">
              <span className="s-capture-card__title s-capture-card__title--keys">
                <span>{UI_STRINGS.captureRegion}</span>
                {hint.state === 'ready' && (
                  <span className="s-capture-card__kbd" aria-hidden="true">
                    {compactKeys(hint.keys)}
                  </span>
                )}
              </span>
              <span className="s-capture-card__sub">
                {activeMonitor
                  ? t('Zone sur {name} ({size})', { name: activeMonitor.name, size: `${activeMonitor.width}×${activeMonitor.height}` })
                  : monitors.length > 1
                    ? t('Choisir le moniteur puis découper')
                    : t('Zone ajustable + ajout au bac')}
              </span>
            </span>
          </button>

          <button
            type="button"
            className="s-capture-card"
            disabled={busy !== null}
            onClick={() => {
              void handleCaptureFullscreen();
            }}
          >
            <span className="s-capture-card__icon">
              <Monitor size={20} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="s-capture-card__body">
              <span className="s-capture-card__title">
                {busy === 'screen' ? t('Prise en cours…') : UI_STRINGS.captureFullScreen}
              </span>
              <span className="s-capture-card__sub">
                {activeMonitor
                  ? `${activeMonitor.name} · ${activeMonitor.width}×${activeMonitor.height}`
                  : monitors.length > 1
                    ? t('Choisir parmi vos moniteurs')
                    : t('Moniteur actif')}
              </span>
            </span>
          </button>

          <button
            type="button"
            className="s-capture-card"
            disabled={busy !== null}
            onClick={() => setWindowPickerOpen(true)}
          >
            <span className="s-capture-card__icon">
              <AppWindow size={20} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="s-capture-card__body">
              <span className="s-capture-card__title">
                {busy === 'window' ? t('Prise en cours…') : UI_STRINGS.captureWindow}
              </span>
              <span className="s-capture-card__sub">{t('Choisir une fenêtre ouverte')}</span>
            </span>
          </button>
        </div>

        <div className="s-batch-bar" role="toolbar" aria-label={t('Outils avancés de prise de vue')}>
          <div className="s-batch-bar__group">
            {scrollSession?.active ? (
              <>
                <span className="s-badge s-badge--accent">
                  {t('Défilante · {step}/{max} vues', {
                    step: scrollSession.stepCount,
                    max: scrollSession.maxSteps,
                  })}
                </span>
                <button
                  type="button"
                  className="s-btn-compact s-btn-compact--primary"
                  disabled={busy !== null}
                  onClick={() => {
                    void handleScrollStep();
                  }}
                >
                  <Plus size={14} strokeWidth={2} aria-hidden="true" />
                  <span>{t('+ Étape')}</span>
                </button>
                <button
                  type="button"
                  className="s-btn-compact"
                  disabled={busy !== null}
                  onClick={() => {
                    void handleFinishScroll();
                  }}
                >
                  <Check size={14} strokeWidth={2} aria-hidden="true" />
                  <span>{t('Assembler')}</span>
                </button>
                <button
                  type="button"
                  className="s-btn-compact s-btn-compact--danger"
                  onClick={() => {
                    void handleCancelScroll();
                  }}
                >
                  <X size={14} strokeWidth={2} aria-hidden="true" />
                  <span>{t('Annuler')}</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="s-btn-compact"
                  disabled={busy !== null || recording?.active === true}
                  title={t('Fait défiler automatiquement la page sous le curseur (délai 1,5 s) et assemble une longue image sans couture')}
                  onClick={() => {
                    void handleAutoScroll();
                  }}
                >
                  <ScrollText size={15} strokeWidth={2} aria-hidden="true" />
                  <span>{busy === 'scroll-auto' ? t('Défilement…') : t('Page défilante (Auto)')}</span>
                </button>
                <button
                  type="button"
                  className="s-btn-compact"
                  disabled={busy !== null || recording?.active === true}
                  title={t('Mode pas à pas compatible Windows, macOS et Linux : faites défiler manuellement entre chaque étape')}
                  onClick={() => {
                    void handleStartManualScroll();
                  }}
                >
                  <Plus size={14} strokeWidth={2} aria-hidden="true" />
                  <span>{t('Défilante manuelle')}</span>
                </button>
              </>
            )}
          </div>

          <span className="s-batch-bar__spacer" />

          <div className="s-batch-bar__group">
            {recording?.active ? (
              <button
                type="button"
                className="s-btn-compact s-btn-compact--danger"
                disabled={busy === 'rec-stop'}
                onClick={() => {
                  void handleToggleRecording();
                }}
              >
                <Square size={13} strokeWidth={2.2} aria-hidden="true" />
                <span>
                  {busy === 'rec-stop'
                    ? t('Encodage GIF…')
                    : t('Arrêter GIF ({seconds} s · {frames} img)', {
                        seconds: (recording.elapsedMs / 1000).toFixed(1),
                        frames: recording.frameCount,
                      })}
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="s-btn-compact"
                disabled={busy !== null || scrollSession?.active === true}
                title={t('Enregistre le moniteur cible en GIF animé 100 % local (8 img/s, max 15 s) prêt à coller en Ctrl+V')}
                onClick={() => {
                  void handleToggleRecording();
                }}
              >
                <Video size={15} strokeWidth={2} aria-hidden="true" />
                <span>{t('Enregistrer GIF')}</span>
              </button>
            )}
            {!recording?.active && (
              <button
                type="button"
                className="s-btn-compact"
                disabled={busy !== null || scrollSession?.active === true}
                title={t('Tracez la zone à filmer, ou reprenez la dernière, puis Entrée. Si Cliché est devant la zone, il se range dans la barre des tâches : rouvrez-le pour arrêter')}
                onClick={() => {
                  void handleRecordZone();
                }}
              >
                <Crop size={14} strokeWidth={2} aria-hidden="true" />
                <span>{t('GIF d’une zone')}</span>
              </button>
            )}
          </div>
        </div>

        {recording?.active && (
          <div className="s-rec-banner" role="status" aria-live="polite">
            <div className="s-rec-banner__left">
              <span className="s-rec-dot" aria-hidden="true" />
              <div className="s-rec-banner__text">
                <span className="s-rec-banner__title">
                  {t('ENREGISTREMENT GIF EN COURS · {seconds} s / {max} s · {frames} images', {
                    seconds: (recording.elapsedMs / 1000).toFixed(1),
                    max: recording.maxSeconds,
                    frames: recording.frameCount,
                  })}
                </span>
                <span className="s-rec-banner__sub">
                  {t('Effectuez vos actions sur le moniteur cible, puis cliquez sur « Arrêter & Copier GIF » (arrêt auto à {max} s).', {
                    max: recording.maxSeconds,
                  })}
                </span>
              </div>
            </div>
            <button
              type="button"
              className="s-btn-compact s-btn-compact--danger"
              disabled={busy === 'rec-stop'}
              onClick={() => {
                void handleToggleRecording();
              }}
            >
              <Square size={13} strokeWidth={2.2} aria-hidden="true" />
              <span>{busy === 'rec-stop' ? t('Encodage du GIF…') : t('Arrêter & Copier GIF')}</span>
            </button>
            <div className="s-rec-progress" aria-hidden="true">
              <div
                className="s-rec-progress__fill"
                style={{
                  width: `${Math.min(100, (recording.elapsedMs / (recording.maxSeconds * 1000)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {lastGifResult && lastGifInTray && !recording?.active && (
          <div className="s-batch-bar" role="status">
            <div className="s-batch-bar__group s-batch-bar__group--message">
              <span className="s-badge s-badge--accent">{t('GIF prêt')}</span>
              <span className="s-batch-bar__message">
                {lastGifResult.filename} (
                {tn(lastGifResult.frames, '{n} image', '{n} images')} ·{' '}
                {formatBytes(lastGifResult.bytes)}) —{' '}
                {lastGifResult.copiedToClipboard
                  ? t('dans le bac et dans le presse-papiers : faites Ctrl+V dans GitHub, Slack, Discord ou l’Explorateur')
                  : t('il est dans le bac de session')}
              </span>
            </div>
            <div className="s-batch-bar__group">
              <button
                type="button"
                className="s-btn-compact"
                onClick={() => {
                  // The GIF's own folder: it can be another one than the captures'.
                  void handleOpenGif(gifTrayId(lastGifResult.filename), true);
                }}
              >
                <FolderOpen size={14} strokeWidth={2} aria-hidden="true" />
                <span>{t('Ouvrir le dossier')}</span>
              </button>
              <button
                type="button"
                className="s-btn-compact s-btn-compact--icon"
                aria-label={UI_STRINGS.dismissMessage}
                onClick={() => setLastGifResult(null)}
              >
                <X size={13} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {hint.state !== 'loading' && hint.state !== 'ready' && (
          <div className="s-hero__footer">
            {hint.state === 'refused' && (
              <div className="c-note c-note--danger" role="alert">
                <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
                <span>
                  <strong>{UI_STRINGS.shortcutRefused}</strong> —{' '}
                  <span className="c-num">{drawn(hint.keys)}</span>{' '}
                  {UI_STRINGS.shortcutHeldByAnother} {UI_STRINGS.shortcutMouseStillWorks}
                </span>
              </div>
            )}

            {hint.state === 'unavailable' && (
              <div className="c-note c-note--danger" role="alert">
                <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
                <span>
                  <strong>{UI_STRINGS.shortcutRefused}</strong> —{' '}
                  {UI_STRINGS.shortcutMouseStillWorks}
                </span>
              </div>
            )}

            {hint.state === 'unreadable' && (
              <div className="c-note c-note--danger" role="alert">
                <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
                <span>
                  <strong>{UI_STRINGS.failure}</strong> — {UI_STRINGS[hint.sentenceKey]}
                  {hint.quotation !== '' && (
                    <>
                      {' '}
                      <span className="c-num">{hint.quotation}</span>
                    </>
                  )}
                </span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* SESSION STAGING TRAY */}
      <section className="s-tray" aria-label={t('Bac de session')}>
        <div className="s-tray__header">
          <div className="s-tray__heading">
            <h2 className="s-heading">{t('Bac de session')}</h2>
            <span className="s-badge s-badge--accent">
              {tn(items.length, '{n} vue', '{n} vues')}
            </span>
            {selectedIds.length > 0 && (
              <span className="s-badge">
                {tn(selectedIds.length, '{n} cochée', '{n} cochées')}
              </span>
            )}
          </div>

          <div className="s-batch-bar__group">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              hidden
              onChange={(event) => {
                const picked = event.target.files ? Array.from(event.target.files) : [];
                event.target.value = '';
                if (picked.length > 0) {
                  void handleImportFiles(picked, picked.length === 1);
                }
              }}
            />
            <button
              type="button"
              className="s-btn-compact"
              title={t("Coller l'image du presse-papiers (PrintScreen ou Ctrl+C)")}
              onClick={() => {
                void handleImportClipboard();
              }}
            >
              <ClipboardPaste size={15} strokeWidth={2} aria-hidden="true" />
              <span>{t('Presse-papiers')}</span>
            </button>
            <button
              type="button"
              className="s-btn-compact"
              title={t('Importer une image PNG/JPG (ou Ctrl+V / glisser-déposer)')}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus size={15} strokeWidth={2} aria-hidden="true" />
              <span>{t('Importer')}</span>
            </button>
            {items.length > 0 && (
              <>
                {selectedIds.length < items.length && (
                  <button type="button" className="s-btn-compact" onClick={selectAllItems}>
                    <CheckSquare size={15} strokeWidth={2} aria-hidden="true" />
                    <span>{t('Tout cocher')}</span>
                  </button>
                )}
                {selectedIds.length > 0 && (
                  <button type="button" className="s-btn-compact" onClick={clearSelection}>
                    <Square size={15} strokeWidth={2} aria-hidden="true" />
                    <span>{t('Tout décocher')}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="s-btn-compact"
                  title={t('Ouvrir le dossier local de captures')}
                  onClick={() => {
                    void openTrayFolder().catch((error: unknown) => {
                      showToast('danger', error instanceof Error ? error.message : String(error));
                    });
                  }}
                >
                  <FolderOpen size={15} strokeWidth={2} aria-hidden="true" />
                  <span>{t('Dossier')}</span>
                </button>
                <button
                  type="button"
                  className="s-btn-compact s-btn-compact--danger"
                  title={t('Supprimer toutes les vues du bac')}
                  aria-expanded={confirmingClear}
                  onClick={() => setConfirmingClear((shown) => !shown)}
                >
                  <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                  <span>{t('Tout vider')}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {confirmingClear && items.length > 0 && (
          <div
            className="c-note c-note--danger s-note-with-action"
            role="alertdialog"
            aria-label={t('Confirmer la suppression')}
          >
            <div className="s-note-with-action__text">
              <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
              <span>
                <strong>{t('Supprimer toutes les captures de Cliché de ce dossier ?')}</strong> {t("C'est définitif : elles ne passent pas par la corbeille. Vos autres images et vos GIF restent en place.")}
              </span>
            </div>
            <div className="s-batch-bar__group">
              <button
                type="button"
                className="s-btn-compact s-btn-compact--danger"
                onClick={() => {
                  void handleClearTray();
                }}
              >
                {t('Tout supprimer')}
              </button>
              <button
                type="button"
                className="s-btn-compact"
                autoFocus
                onClick={() => setConfirmingClear(false)}
              >
                {t('Annuler')}
              </button>
            </div>
          </div>
        )}

        <div className="s-batch-hero" role="toolbar" aria-label={t('Actions groupées')}>
          <div className="s-batch-hero__primary">
            <button
              type="button"
              className="s-batch-cta"
              disabled={batchCta.disabled}
              title={t('Charge toutes vos captures du lot dans le presse-papiers fichiers pour un seul Ctrl+V')}
              onClick={() => {
                void handleBatchCopy();
              }}
            >
              <Layers size={18} strokeWidth={2.2} aria-hidden="true" />
              <span className="s-batch-cta__label">{batchCta.label}</span>
              {batchKeys !== null && (
                <span className="s-batch-cta__kbd" aria-hidden="true">
                  {batchKeys}
                </span>
              )}
            </button>
            <span className="s-batch-hero__sub">{batchCta.sublabel}</span>
          </div>

          <div className="s-batch-bar__group">
            <button
              type="button"
              className="s-btn-compact"
              disabled={activeBatchIds.length < 2 || busy !== null}
              title={t('Fusionner en une image verticale numérotée #1, #2… (scénario étape par étape)')}
              onClick={() => {
                void handleStitch('vertical');
              }}
            >
              <Columns2 size={15} strokeWidth={2} aria-hidden="true" />
              <span>{t('Planche verticale')}</span>
            </button>

            <button
              type="button"
              className="s-btn-compact"
              disabled={activeBatchIds.length < 2 || busy !== null}
              title={t('Fusionner en grille 2 colonnes numérotée #1, #2… (comparaison Avant/Après)')}
              onClick={() => {
                void handleStitch('grid');
              }}
            >
              <Grid2x2 size={15} strokeWidth={2} aria-hidden="true" />
              <span>{t('Planche grille')}</span>
            </button>
            <button
              type="button"
              className="s-btn-compact"
              title={t('Imprimer les captures du lot, telles qu’elles sont enregistrées (Ctrl+P)')}
              disabled={printable.length === 0 || busy !== null}
              onClick={() => {
                void handlePrintBatch();
              }}
            >
              <Printer size={15} strokeWidth={2} aria-hidden="true" />
              <span>{busy === 'print' ? t('Préparation…') : t('Imprimer')}</span>
            </button>
            {ON_WINDOWS && (
              <button
                type="button"
                className="s-btn-compact"
                title={t('Relit les captures du lot, puis ouvre la fenêtre de partage de Windows (Ctrl+E). Pour Discord : « Copier le lot », puis Ctrl+V')}
                disabled={activeBatchIds.length === 0 || busy !== null}
                onClick={() => {
                  void sharing.share();
                }}
              >
                <Share2 size={15} strokeWidth={2} aria-hidden="true" />
                <span>{busy === 'share' ? t('Relecture…') : t('Partager')}</span>
              </button>
            )}
          </div>
        </div>

        {sharing.warning && (
          <ShareWarning
            check={sharing.warning}
            onReview={(item) => {
              sharing.cancel();
              setEditingItem(item);
            }}
            onShareAnyway={() => {
              void sharing.shareAnyway();
            }}
            onCancel={sharing.cancel}
          />
        )}

        {aiRisk !== null && (
          <div className="c-note c-note--warning s-batch-risk" role="status">
            <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
            <span>{aiRisk}</span>
          </div>
        )}

        {items.length === 0 ? (
          <div className="s-empty">
            <span className="s-empty__icon">
              <Layers size={28} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h3 className="s-empty__title">{t('Votre bac de session est prêt')}</h3>
            <p className="s-empty__copy">
              {t("Enchaînez plusieurs vues (zone, fenêtre ou moniteur complet) : elles s'empilent ici automatiquement. Annotez-les en un clic, puis utilisez « Copier le lot » pour tout coller d'un seul Ctrl+V dans votre IA.")}
            </p>
          </div>
        ) : (
          <div className="s-grid">
            {items.map((item) => {
              const selIndex = selectedIds.indexOf(item.id);
              const isSelected = selIndex !== -1;
              const cardState = describeTrayCardState({
                isSelected,
                selectionOrder: selIndex + 1,
                isLeftOut: activeBatchIds.length > 0 && !activeBatchIds.includes(item.id),
                isCopied: copiedIds.includes(item.id),
              });
              const cardClass = isSelected
                ? 's-card s-card--selected'
                : cardState.isDimmed
                  ? 's-card s-card--dimmed'
                  : 's-card';
              return (
                <article key={item.id} className={cardClass}>
                  <div className="s-card__overlay-top">
                    <button
                      type="button"
                      className="s-card__select"
                      aria-pressed={isSelected}
                      aria-label={
                        isSelected
                          ? t('Retirer la vue #{rank} du lot', { rank: selIndex + 1 })
                          : t('Sélectionner cette vue pour le lot')
                      }
                      title={
                        isSelected
                          ? t('Retirer cette capture du lot')
                          : t('Sélectionner cette capture pour le lot')
                      }
                      onClick={() => toggleSelect(item.id)}
                    >
                      {isSelected ? (
                        <CheckSquare size={13} strokeWidth={2.4} aria-hidden="true" />
                      ) : (
                        <Square size={13} strokeWidth={2.1} aria-hidden="true" />
                      )}
                      <span>{cardState.pillLabel}</span>
                    </button>

                    <div className="s-card__overlay-right">
                      <span className="s-card__source">{sourceBadgeLabel(item.source)}</span>
                      <button
                        type="button"
                        className="s-card__quick-del"
                        title={t('Supprimer cette vue')}
                        aria-label={t('Supprimer cette vue')}
                        onClick={() => {
                          void handleDeleteOne(item);
                        }}
                      >
                        <X size={13} strokeWidth={2.5} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="s-card__media"
                    aria-pressed={isSelected}
                    title={
                      (isSelected
                        ? t('Sélectionnée (#{rank}) — cliquer pour retirer du lot', { rank: selIndex + 1 })
                        : t('Cliquer pour sélectionner dans le lot')) +
                      (isGif(item)
                        ? t(' · Double-cliquer pour ouvrir le GIF')
                        : t(' · Double-cliquer pour annoter'))
                    }
                    onClick={() => toggleSelect(item.id)}
                    onDoubleClick={() => {
                      if (isGif(item)) void handleOpenGif(item.id);
                      else setEditingItem(item);
                    }}
                  >
                    <img
                      className="s-card__img"
                      src={trayImageUrl(item)}
                      alt={item.label}
                      loading="lazy"
                    />
                    {cardState.isCopied && (
                      <span className="s-card__copied-badge">
                        <Check size={12} strokeWidth={2.6} aria-hidden="true" />
                        <span>{t('Copiée')}</span>
                      </span>
                    )}
                    {isTooBigForAi(item) && (
                      <span
                        className="s-card__source s-card__source--warning"
                        title={t('Une IA peut refuser cette image : Claude s’arrête à 8 000 pixels de côté et 10 Mo')}
                      >
                        {t('Trop grande')}
                      </span>
                    )}
                  </button>

                  <div className="s-card__body">
                    <div className="s-card__meta">
                      <span className="s-card__label" title={item.label}>
                        {item.label}
                      </span>
                      <span className="s-card__dims">
                        {item.width}×{item.height} · {formatBytes(item.bytes)} ·{' '}
                        {formatTime(item.createdAtMs)}
                      </span>
                    </div>

                    <div className="s-card__actions">
                      {isGif(item) ? (
                        <button
                          type="button"
                          className="s-card__action s-card__action--grow"
                          title={t('Copier le GIF animé, prêt pour un Ctrl+V')}
                          onClick={() => {
                            void handleCopyOne(item);
                          }}
                        >
                          <Copy size={14} strokeWidth={2} aria-hidden="true" />
                          <span>{t('Copier le GIF')}</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="s-card__action s-card__action--grow"
                            onClick={() => setEditingItem(item)}
                          >
                            <Pencil size={14} strokeWidth={2} aria-hidden="true" />
                            <span>{t('Annoter')}</span>
                          </button>

                          <button
                            type="button"
                            className="s-card__action"
                            title={t('Copier le texte de cette image (OCR 100 % local)')}
                            aria-label={t('OCR Texte')}
                            disabled={busy === 'ocr'}
                            onClick={() => {
                              void handleOcrOne(item);
                            }}
                          >
                            <ScanText size={14} strokeWidth={2} aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            className="s-card__action"
                            title={t("Copier l'image seule")}
                            aria-label={t("Copier l'image")}
                            onClick={() => {
                              void handleCopyOne(item);
                            }}
                          >
                            <Copy size={14} strokeWidth={2} aria-hidden="true" />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        className="s-card__action"
                        title={t('Épingler au-dessus du bureau')}
                        aria-label={t('Épingler')}
                        onClick={() => {
                          void handlePinOne(item);
                        }}
                      >
                        <Pin size={14} strokeWidth={2} aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        className="s-card__action"
                        title={t('Exporter dans Images\\Cliche')}
                        aria-label={t('Exporter')}
                        onClick={() => {
                          void handleExportOne(item);
                        }}
                      >
                        <Download size={14} strokeWidth={2} aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        className="s-card__action s-card__action--danger"
                        title={t('Supprimer cette vue')}
                        aria-label={t('Supprimer')}
                        onClick={() => {
                          void handleDeleteOne(item);
                        }}
                      >
                        <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {monitorPickerMode !== null && (
        <MonitorPicker
          mode={monitorPickerMode}
          initialMonitors={monitors}
          onSelect={handleMonitorPicked}
          onMonitorsUpdated={setMonitors}
          onClose={() => setMonitorPickerMode(null)}
        />
      )}

      {windowPickerOpen && (
        <WindowPicker
          onSelect={(windowId, isSelf) => {
            void handleCaptureWindow(windowId, isSelf);
          }}
          onClose={() => setWindowPickerOpen(false)}
        />
      )}

      {dragOver && (
        <div className="s-drop-overlay" aria-hidden="true">
          <div className="s-drop-overlay__card">
            <ImagePlus size={32} strokeWidth={1.8} />
            <span>{t('Déposez vos images pour les ajouter au bac et les annoter')}</span>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`s-toast s-toast--${toast.tone}`}
          role={toast.tone === 'danger' ? 'alert' : 'status'}
        >
          {toast.tone === 'danger' ? (
            <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
          ) : (
            <Check size={16} strokeWidth={2} aria-hidden="true" />
          )}
          <span>{toast.text}</span>
          {toast.undo && (
            <button type="button" className="s-btn-compact" onClick={toast.undo}>
              {t('Annuler|undo')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
