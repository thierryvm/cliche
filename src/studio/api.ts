/**
 * Typed IPC bindings for Cliché Studio: multi-capture session tray,
 * Windows CF_HDROP batch clipboard, contact-sheet stitching, multi-monitor
 * capture, window capture, preferences, extra global shortcuts, and pin windows.
 */

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { UnlistenFn } from '@tauri-apps/api/event';

export type ThemeMode = 'system' | 'dark' | 'light';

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

export interface StudioPrefsSnapshot {
  readonly theme: ThemeMode;
  readonly customSaveDir: string | null;
  readonly effectiveSaveDir: string;
  readonly openEditorAfterCapture: boolean;
  readonly autoCheckUpdates: boolean;
  readonly selectedMonitorId: number | null;
  readonly extraShortcuts: readonly ExtraShortcutState[];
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

/** Custom URI origin used by Tauri (`http://cliche.localhost` on Windows, `cliche://localhost` on macOS/Linux). */
export const CLICHE_ASSET_ORIGIN =
  typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent)
    ? 'http://cliche.localhost'
    : 'cliche://localhost';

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

export function clearTray(): Promise<number> {
  return invoke<number>('clear_tray');
}

export function exportTrayItem(id: string): Promise<ExportResult> {
  return invoke<ExportResult>('export_tray_item', { id });
}

export function openTrayFolder(): Promise<void> {
  return invoke<void>('open_tray_folder');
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

export function captureWindowById(windowId: number, delayMs: number): Promise<TrayItem> {
  return invoke<TrayItem>('capture_window', { windowId, delayMs });
}

export function getStudioPrefs(): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('get_studio_prefs');
}

export function setStudioTheme(theme: ThemeMode): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_studio_theme', { theme });
}

export function setOpenEditorAfterCapture(enabled: boolean): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_open_editor_after_capture', { enabled });
}

export function setAutoCheckUpdates(enabled: boolean): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_auto_check_updates', { enabled });
}

export function setSelectedMonitor(monitorId: number | null): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_selected_monitor', { monitorId });
}

export function setSaveDir(dir: string | null): Promise<StudioPrefsSnapshot> {
  return invoke<StudioPrefsSnapshot>('set_save_dir', { dir });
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
  readonly installerSize: number | null;
  readonly expectedSha256: string | null;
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

export function downloadAndInstallUpdate(
  downloadUrl: string,
  installerName: string,
  expectedSha256: string | null,
): Promise<void> {
  return invoke<void>('download_and_install_update', {
    downloadUrl,
    installerName,
    expectedSha256,
  });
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

/** Human-readable file size in French (octets / Ko / Mo). */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

/** Short French timestamp (HH:MM:SS) for a tray item. */
export function formatTime(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
