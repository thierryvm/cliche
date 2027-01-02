/**
 * Typed IPC bindings for Cliché Studio: multi-capture session tray,
 * Windows CF_HDROP batch clipboard, contact-sheet stitching, multi-monitor
 * capture, window capture, preferences, extra global shortcuts, and pin windows.
 */

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { UnlistenFn } from '@tauri-apps/api/event';

import { language } from '../i18n/language';
import type { LanguagePreference } from '../i18n/language';

export type ThemeMode = 'system' | 'dark' | 'light';
export type ExportFormat = 'png' | 'webp' | 'jpeg';

export interface TrayItem {
  readonly id: string;
  readonly filename: string;
  readonly path: string;
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
  readonly createdAtMs: number;
  readonly source: string;
  readonly label: string;
  readonly revision: number;
}

export interface TraySnapshot {
  readonly items: readonly TrayItem[];
  /** What a batch copy takes when nothing is ticked, in the order it was taken. */
  readonly batch: readonly string[];
  readonly trayDir: string;
}

export interface BatchCopyResult {
  readonly count: number;
  readonly paths: readonly string[];
}

export interface ExportResult {
  readonly path: string;
  readonly filename: string;
}

export interface WindowCandidate {
  readonly id: number;
  readonly title: string;
  readonly appName: string;
  readonly width: number;
  readonly height: number;
  readonly isSelf?: boolean;
}

export interface MonitorCandidate {
  readonly id: number;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly x: number;
  readonly y: number;
  readonly scaleFactor: number;
  readonly isPrimary: boolean;
}

export interface ExtraShortcutState {
  readonly id: string;
  readonly label: string;
  readonly accelerator: string;
  readonly keys: readonly string[];
  readonly registered: boolean;
  readonly error: string | null;
}

export type VideoQuality = 'light' | 'sharp' | 'smooth';

export interface StudioPrefsSnapshot {
  readonly theme: ThemeMode;
  readonly language: LanguagePreference;
  readonly customSaveDir: string | null;
  /** Whether « Enregistrer » makes a video, and of which quality. */
  readonly filmVideo: boolean;
  readonly videoQuality: VideoQuality;
  /** The GIFs' and the videos' own folder, or null when they go with the captures. */
  readonly gifSaveDir: string | null;
  /** The same for the videos. */
  readonly videoSaveDir: string | null;
  readonly effectiveSaveDir: string;
  /** The chosen folder, when it could not be opened at this start. */
  readonly missingSaveDir: string | null;
  readonly openEditorAfterCapture: boolean;
  readonly autoCheckUpdates: boolean;
  readonly minimizeToTray: boolean;
  /** Whether Windows may keep fresh captures in its clipboard history (Win+V). */
  readonly keepInClipboardHistory: boolean;
  readonly launchAtStartup: boolean;
  readonly exportFormat: ExportFormat;
  readonly exportQuality: number;
  readonly selectedMonitorId: number | null;
  readonly extraShortcuts: readonly ExtraShortcutState[];
  readonly editorShortcuts: Readonly<Record<string, string>>;
  /** `true` in the Microsoft Store edition, where the Store delivers updates. */
  readonly managedByStore: boolean;
  /** Version whose news were dismissed; `null` after an update from 0.6.7 or older. */
  readonly lastSeenVersion: string | null;
}

export type StitchLayout = 'vertical' | 'grid';

/** Applies `system` | `dark` | `light` cleanly to the document root. */
export function applyDocumentTheme(theme: ThemeMode): void {
  const root = document.documentElement;
  if (theme === 'system') {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', theme);
  }
}

export const ON_WINDOWS =
  typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);

/** Custom URI origin used by Tauri (`http://cliche.localhost` on Windows, `cliche://localhost` on macOS/Linux). */
export const CLICHE_ASSET_ORIGIN = ON_WINDOWS ? 'http://cliche.localhost' : 'cliche://localhost';

/** URL serving a tray thumbnail straight from Rust over the local `cliche:` scheme. */
export function trayImageUrl(item: Pick<TrayItem, 'id' | 'revision'>): string {
  return `${CLICHE_ASSET_ORIGIN}/tray/${item.id}.png?v=${item.revision}`;
}

export function listTray(): Promise<TraySnapshot> {
  return invoke<TraySnapshot>('list_tray');
}

export async function readTrayPngBytes(id: string): Promise<Uint8Array> {
  const raw = await invoke<ArrayBuffer>('read_tray_png', { id });
  return new Uint8Array(raw);
}

export function copyTrayItem(id: string): Promise<void> {
  return invoke<void>('copy_tray_item', { id });
}

export function copyTrayBatch(ids: readonly string[]): Promise<BatchCopyResult> {
  return invoke<BatchCopyResult>('copy_tray_batch', { ids });
}

/** Opens the share window of Windows on the saved files. Nothing leaves before a choice there. */
export function shareTrayItems(ids: readonly string[]): Promise<number> {
  return invoke<number>('share_tray_items', { ids });
}

export function stitchTrayItems(
  ids: readonly string[],
  layout: StitchLayout,
): Promise<TrayItem> {
  return invoke<TrayItem>('stitch_tray_items', { ids, layout });
}

export function saveEditedItem(
  id: string,
  pngBytes: Uint8Array,
  asCopy: boolean,
  alsoCopy: boolean,
): Promise<TrayItem> {
  return invoke<TrayItem>('save_edited_item', {
    id,
    pngBytes: Array.from(pngBytes),
    asCopy,
    alsoCopy,
  });
}

export function importTrayPng(
  pngBytes: Uint8Array,
  label: string | null,
  alsoCopy = false,
): Promise<TrayItem> {
  return invoke<TrayItem>('import_tray_png', {
    pngBytes: Array.from(pngBytes),
    label,
    alsoCopy,
  });
}

export function importClipboardImage(): Promise<TrayItem> {
  return invoke<TrayItem>('import_clipboard_image');
}

export function renameTrayItem(id: string, label: string): Promise<TrayItem> {
  return invoke<TrayItem>('rename_tray_item', { id, label });
}

export function deleteTrayItem(id: string): Promise<boolean> {
  return invoke<boolean>('delete_tray_item', { id });
}

/** Undoes a deletion, for the few seconds the file is still there. */
export function restoreTrayItem(id: string): Promise<TrayItem> {
  return invoke<TrayItem>('restore_tray_item', { id });
}

/** Keeps the batch shortcut on the captures ticked in the tray. */
export function setBatchSelection(ids: readonly string[]): Promise<void> {
  return invoke<void>('set_batch_selection', { ids });
}

/** Keeps the capture being masked out of every batch copy. `null`: none. */
export function setUnsavedCapture(id: string | null): Promise<void> {
  return invoke<void>('set_unsaved_capture', { id });
}

export function clearTray(): Promise<number> {
  return invoke<number>('clear_tray');
}

export function exportTrayItem(
  id: string,
  format?: ExportFormat,
  quality?: number,
): Promise<ExportResult> {
  return invoke<ExportResult>('export_tray_item', {
    id,
    format: format ?? null,
    quality: quality ?? null,
  });
}

export function openTrayFolder(): Promise<void> {
  return invoke<void>('open_tray_folder');
}

/** Plays a GIF or a video of the tray in the system's own viewer, or shows its folder. */
export function openTrayFilm(id: string, folder = false): Promise<void> {
  return invoke<void>('open_tray_film', { id, folder });
}

export function openProjectRepo(): Promise<void> {
  return invoke<void>('open_project_repo');
}

export function pinTrayItem(id: string): Promise<string> {
  return invoke<string>('pin_tray_item', { id });
}

export function captureRegionDelayed(
  delayMs: number,
  monitorId: number | null,
): Promise<void> {
  return invoke<void>('capture_region_delayed', { delayMs, monitorId });
}

export function listCaptureMonitors(): Promise<readonly MonitorCandidate[]> {
  return invoke<readonly MonitorCandidate[]>('list_capture_monitors');
}

export function captureFullscreen(
  delayMs: number,
  monitorId: number | null,
): Promise<TrayItem> {
  return invoke<TrayItem>('capture_fullscreen', { delayMs, monitorId });
}

export function listCaptureWindows(): Promise<readonly WindowCandidate[]> {
  return invoke<readonly WindowCandidate[]>('list_capture_windows');
}

/** Sentinel window ID handled in Rust (`capture::SELF_WINDOW_ID`) to photograph Cliché's own window cleanly. */
export const SELF_WINDOW_ID = 0xffff_ffff;

export function captureWindowById(windowId: number, delayMs: number): Promise<TrayItem> {
  return invoke<TrayItem>('capture_window', { windowId, delayMs });
}

/** Photographs Cliché's own visible window in 1 click (copies to clipboard + adds to tray). */
export function captureSelfWindow(): Promise<TrayItem> {
  return captureWindowById(SELF_WINDOW_ID, 0);
}

export function getStudioPrefs(): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('get_studio_prefs');
}

export function setStudioTheme(theme: ThemeMode): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_studio_theme', { theme });
}

/** The interface has to be loaded again afterwards: see `src/main.tsx`. */
export function saveLanguage(next: LanguagePreference): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_language', { language: next });
}

export function setOpenEditorAfterCapture(enabled: boolean): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_open_editor_after_capture', { enabled });
}

export function setAutoCheckUpdates(enabled: boolean): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_auto_check_updates', { enabled });
}

/** Records that the news of the running version were read, so they are shown once. */
export function markReleaseSeen(): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('mark_release_seen');
}

export function setMinimizeToTray(enabled: boolean): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_minimize_to_tray', { enabled });
}

export function setKeepInClipboardHistory(enabled: boolean): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_keep_in_clipboard_history', { enabled });
}

export function setLaunchAtStartup(enabled: boolean): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_launch_at_startup', { enabled });
}

export function setExportFormat(
  format: ExportFormat,
  quality?: number,
): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_export_format', {
    format,
    quality: quality ?? null,
  });
}

export interface OcrWord {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface OcrResult {
  readonly fullText: string;
  readonly words: readonly OcrWord[];
  readonly engine: string;
  readonly copiedToClipboard: boolean;
  /** Words left out because a mask not saved yet covers them. */
  readonly wordsUnderMasks: number;
}

export interface SecretBox {
  readonly kind: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface SecretScanResult {
  readonly boxes: readonly SecretBox[];
  readonly engine: string;
  readonly wordsScanned: number;
}

export interface HiddenArea {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** `hidden`: the masks not saved yet, whose words must not be copied. */
export function ocrTrayItem(
  id: string,
  copyToClipboard = true,
  hidden: readonly HiddenArea[] = [],
): Promise<OcrResult> {
  return invoke<OcrResult>('ocr_tray_item', { id, copyToClipboard, hidden });
}

export function detectTraySecrets(id: string): Promise<SecretScanResult> {
  return invoke<SecretScanResult>('detect_tray_secrets', { id });
}

export interface ScrollSessionStatus {
  readonly active: boolean;
  readonly stepCount: number;
  readonly maxSteps: number;
  readonly monitorName: string;
  readonly duplicateSkipped: boolean;
  readonly overlapMissing: boolean;
}

export interface ScrollResult {
  readonly item: TrayItem;
  /** Set when the picture stops before the end of the page. */
  readonly warning: string | null;
}

export function startScrollCapture(monitorId: number | null): Promise<ScrollSessionStatus> {
  return invoke<ScrollSessionStatus>('start_scroll_capture', { monitorId });
}

export function captureScrollStep(): Promise<ScrollSessionStatus> {
  return invoke<ScrollSessionStatus>('capture_scroll_step');
}

export function finishScrollCapture(): Promise<ScrollResult> {
  return invoke<ScrollResult>('finish_scroll_capture');
}

export function cancelScrollCapture(): Promise<void> {
  return invoke<void>('cancel_scroll_capture');
}

export function runAutoScrollCapture(
  monitorId: number | null,
  maxSteps = 40,
): Promise<ScrollResult> {
  return invoke<ScrollResult>('run_auto_scroll_capture', { monitorId, maxSteps });
}

export interface RecordingStatus {
  readonly active: boolean;
  readonly elapsedMs: number;
  readonly frameCount: number;
  readonly maxSeconds: number;
  readonly fps: number;
  readonly video: boolean;
  /** A video held by « Pause ». */
  readonly paused: boolean;
}

export interface RecordingResult {
  readonly path: string;
  readonly filename: string;
  readonly width: number;
  readonly height: number;
  readonly frames: number;
  readonly durationMs: number;
  readonly bytes: number;
  readonly copiedToClipboard: boolean;
  /** The films' folder, when it could not be used. */
  readonly missingFolder: string | null;
  readonly video: boolean;
}

export interface VideoSheets {
  readonly sheets: number;
  readonly pictures: number;
  readonly copiedToClipboard: boolean;
}

/** Turns a video of the tray into sheets of pictures, added to the tray and copied. */
export function videoToSheets(id: string): Promise<VideoSheets> {
  return invoke<VideoSheets>('video_to_sheets', { id });
}

/** Remembers what « Enregistrer » makes, for next time and for the shortcut. */
export function setFilmChoice(video: boolean, quality: VideoQuality): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_film_choice', { video, quality });
}

/** Films a whole screen: a video of this quality, or a GIF. */
export function startRecording(
  monitorId: number | null,
  video: VideoQuality | null,
): Promise<RecordingStatus> {
  return invoke<RecordingStatus>('start_recording', { monitorId, fps: 8, maxSeconds: 15, video });
}

/** Opens the veil to choose a zone; confirming it there starts the recording. */
export function chooseRecordingZone(
  monitorId: number | null,
  video: VideoQuality | null,
): Promise<void> {
  return invoke<void>('choose_recording_zone', { monitorId, video });
}

/** Holds the running video, or lets it go on. */
export function pauseRecording(paused: boolean): Promise<void> {
  return invoke<void>('pause_recording', { paused });
}

export function stopRecording(): Promise<RecordingResult> {
  return invoke<RecordingResult>('stop_recording');
}

export function getRecordingStatus(): Promise<RecordingStatus> {
  return invoke<RecordingStatus>('get_recording_status');
}

export function onRecordingTick(
  callback: (status: RecordingStatus) => void,
): Promise<UnlistenFn> {
  return listen<RecordingStatus>('cliche://recording-tick', (event) => {
    callback(event.payload);
  });
}

export function setSelectedMonitor(monitorId: number | null): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_selected_monitor', { monitorId });
}

export function setSaveDir(dir: string | null): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_save_dir', { dir });
}

/** The folder of the videos, or of the GIFs. `null`: with the captures. */
export function setFilmDir(video: boolean, dir: string | null): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_film_dir', { video, dir });
}

export function pickFilmFolder(video: boolean): Promise<StudioPrefsSnapshot | null> {
  return invoke<StudioPrefsSnapshot | null>('pick_film_folder', { video });
}

export function pickSaveFolder(): Promise<StudioPrefsSnapshot | null> {
  return invoke<StudioPrefsSnapshot | null>('pick_save_folder');
}

export function setExtraShortcut(
  id: string,
  accelerator: string,
): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_extra_shortcut', { id, accelerator });
}

export function setEditorShortcut(tool: string, key: string): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_editor_shortcut', { tool, key });
}

export function resetEditorShortcuts(): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('reset_editor_shortcuts');
}

export interface UpdateCheckResult {
  readonly currentVersion: string;
  readonly latestVersion: string;
  readonly updateAvailable: boolean;
  readonly releaseTitle: string;
  readonly releaseNotes: string;
  readonly releaseUrl: string;
  readonly publishedAt: string | null;
  readonly installerName: string | null;
  readonly downloadUrl: string | null;
  readonly signed: boolean;
}

export interface UpdateProgressEvent {
  readonly downloaded: number;
  readonly total: number | null;
  readonly percent: number | null;
  readonly stage: 'downloading' | 'verifying' | 'launching';
}

export function checkForUpdate(): Promise<UpdateCheckResult> {
  return invoke<UpdateCheckResult>('check_for_update');
}

export function downloadAndInstallUpdate(): Promise<void> {
  return invoke<void>('download_and_install_update');
}

export function onUpdateProgress(
  callback: (progress: UpdateProgressEvent) => void,
): Promise<UnlistenFn> {
  return listen<UpdateProgressEvent>('studio://update-progress', (event) => {
    callback(event.payload);
  });
}

export function onTrayUpdated(callback: () => void): Promise<UnlistenFn> {
  return listen('cliche://tray-updated', () => {
    callback();
  });
}

/** While true, Cliché's own shortcuts do nothing but answer the settings field. */
export function setShortcutRecording(recording: boolean): Promise<void> {
  return invoke<void>('set_shortcut_recording', { recording });
}

/** The combination pressed in a settings field already belongs to Cliché. */
export function onShortcutAlreadyUsed(callback: () => void): Promise<UnlistenFn> {
  return listen('cliche://shortcut-already-used', () => {
    callback();
  });
}

/** Closing or « Quitter » was asked while a drawing is not saved. */
export function onQuitRequested(callback: () => void): Promise<UnlistenFn> {
  return listen('cliche://quit-requested', () => {
    callback();
  });
}

export function quitApplication(): Promise<void> {
  return invoke<void>('quit_application');
}

/** Something failed outside the window, and says so in one sentence. */
export function onNotice(callback: (text: string) => void): Promise<UnlistenFn> {
  return listen<string>('cliche://notice', (event) => {
    callback(event.payload);
  });
}

/** A batch copy left out the capture being masked in the editor. */
export function onBatchLeftOut(callback: () => void): Promise<UnlistenFn> {
  return listen('cliche://batch-left-out', () => {
    callback();
  });
}

/** Human-readable file size in French (octets / Ko / Mo). */
export function formatBytes(bytes: number): string {
  const english = language() === 'en';
  if (bytes < 1024) return english ? `${bytes} B` : `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} ${english ? 'KB' : 'Ko'}`;
  const megabytes = (bytes / (1024 * 1024)).toFixed(1);
  return english ? `${megabytes} MB` : `${megabytes.replace('.', ',')} Mo`;
}

/** Short timestamp (HH:MM:SS) for a tray item. */
export function formatTime(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** What is left of the GitHub edition, seen from the Microsoft Store one. */
export interface GitHubEdition {
  /** Its settings or captures are on this computer. */
  readonly hasData: boolean;
  /** They were taken over already. */
  readonly imported: boolean;
  readonly installed: boolean;
  /** The offer at the top of the window was closed. */
  readonly dismissed: boolean;
}

export function findGitHubEdition(): Promise<GitHubEdition> {
  return invoke<GitHubEdition>('find_github_edition');
}

/** Copies its settings and captures. The language may change: reload the page after it. */
export function importGitHubEdition(): Promise<GitHubEdition> {
  return invoke<GitHubEdition>('import_github_edition');
}

export function dismissGitHubEdition(): Promise<void> {
  return invoke<void>('dismiss_github_edition');
}

/** Opens its own uninstaller, which asks before it removes anything. */
export function uninstallGitHubEdition(): Promise<void> {
  return invoke<void>('uninstall_github_edition');
}
