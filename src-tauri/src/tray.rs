//! Local multi-capture session tray, contact-sheet stitching, and native
//! Windows `CF_HDROP` batch clipboard support.
//!
//! Local storage only: every PNG stays on disk inside the application's local data
//! directory. Clearing the tray removes the PNG files from disk immediately;
//! deleting one capture does it a few seconds later (see [`undo`]).

mod series;
mod transfer;
mod undo;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use image::{Rgba, RgbaImage};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Webview};

use crate::capture::{self, Frame};
use crate::clipboard;
use crate::disk;
use crate::ipc;
use crate::pin;
use crate::video;
use series::Series;
pub use transfer::{transfer, Originals};
pub use undo::purge_now;
use undo::Removed;

/// Event emitted to the main window whenever the tray contents change.
pub const TRAY_UPDATED_EVENT: &str = "cliche://tray-updated";

/// Sent when a batch copy left out the capture being masked in the editor.
const BATCH_LEFT_OUT_EVENT: &str = "cliche://batch-left-out";

/// Maximum number of screenshots shown in the active session tray.
///
/// Past it the oldest ones leave the TRAY, never the disk: a screenshot nobody
/// asked to delete is not ours to delete. « Tout vider » still removes them.
const MAX_TRAY_ITEMS: usize = 60;

/// What an annotated capture is called, in both languages: a name written in one is
/// not marked again in the other.
const ANNOTATED: [&str; 2] = [" (annotée)", " (annotated)"];

/// Metadata for a single capture stored in the local session tray.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayItem {
    pub id: String,
    pub filename: String,
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub bytes: usize,
    pub created_at_ms: u64,
    pub source: String,
    pub label: String,
    pub revision: u64,
}

impl TrayItem {
    pub fn is_gif(&self) -> bool {
        self.filename.ends_with(".gif")
    }

    pub fn is_video(&self) -> bool {
        self.filename.ends_with(".mp4")
    }

    /// What the recorder made: copied and exported as it is, never redrawn as a PNG.
    pub fn is_film(&self) -> bool {
        self.is_gif() || self.is_video()
    }
}

/// Snapshot returned to the main window when listing the session tray.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TraySnapshot {
    pub items: Vec<TrayItem>,
    /// What a batch copy takes when nothing is ticked, in the order it was taken.
    pub batch: Vec<String>,
    pub tray_dir: String,
}

/// Result of copying multiple tray captures to the Windows clipboard via `CF_HDROP`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchCopyResult {
    pub count: usize,
    pub paths: Vec<String>,
}

/// Result of exporting a capture to the user's Pictures/Cliche folder.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub path: String,
    pub filename: String,
}

/// Contact sheet layout when merging multiple captures into one numbered image.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StitchLayout {
    Vertical,
    Grid,
}

impl StitchLayout {
    pub fn parse(raw: &str) -> Self {
        if raw.eq_ignore_ascii_case("grid") {
            Self::Grid
        } else {
            Self::Vertical
        }
    }
}

/// Managed session tray state (supports switching the save folder at runtime).
pub struct Tray {
    dir: Mutex<PathBuf>,
    items: Mutex<Vec<TrayItem>>,
    sequence: AtomicU64,
    /// The captures ticked in the main window, in the order they were ticked.
    /// The batch shortcut is printed on the button that copies them, so it has to
    /// copy the same ones.
    selection: Mutex<Vec<String>>,
    /// The capture open in the editor with masks not saved yet. Its file still
    /// shows what they cover, so no batch may take it.
    unsaved: Mutex<Option<String>>,
    /// What a batch copy takes when nothing is ticked.
    series: Mutex<Series>,
    /// Deleted captures that can still be brought back.
    removed: Mutex<Vec<Removed>>,
    tickets: AtomicU64,
}

/// Which captures a batch copy takes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BatchScope {
    /// The ticked captures, or the ones of the current series when none is ticked.
    Selection,
    /// The whole tray, whatever is ticked.
    Everything,
}

impl Tray {
    /// Initialises the tray in `dir` and reloads surviving captures from the
    /// local TSV index (dropping any row whose PNG is no longer on disk).
    pub fn open_in(dir: PathBuf) -> Result<Self, String> {
        fs::create_dir_all(&dir)
            .map_err(|error| format!("could not create tray directory: {error}"))?;

        let items = load_index(&dir);
        let max_seq = last_sequence(&items);

        Ok(Self {
            dir: Mutex::new(dir),
            items: Mutex::new(items),
            sequence: AtomicU64::new(max_seq),
            selection: Mutex::new(Vec::new()),
            unsaved: Mutex::new(None),
            series: Mutex::default(),
            removed: Mutex::default(),
            tickets: AtomicU64::new(0),
        })
    }

    /// Resolves the default local tray directory under `app_local_data_dir`, or in the
    /// personal folder in the Microsoft Store edition (see `packaged.rs`).
    pub fn default_dir(app: &AppHandle) -> Result<PathBuf, String> {
        if crate::packaged::is_packaged() {
            return app
                .path()
                .home_dir()
                .map(|home| home.join(crate::packaged::CAPTURES_FOLDER))
                .map_err(|error| format!("could not resolve the personal folder: {error}"));
        }
        let base = app
            .path()
            .app_local_data_dir()
            .map_err(|error| format!("could not resolve local data directory: {error}"))?;
        Ok(base.join("tray"))
    }

    pub fn dir(&self) -> PathBuf {
        self.dir
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }

    /// Switches the active storage folder (creating it if needed) and reloads
    /// any existing captures already indexed there.
    pub fn switch_dir(&self, app: &AppHandle, new_dir: PathBuf) -> Result<(), String> {
        fs::create_dir_all(&new_dir).map_err(|error| {
            tr!(
                "impossible de créer le dossier choisi : {error}",
                "could not create the chosen folder: {error}"
            )
        })?;
        check_writable(&new_dir)?;
        if let Err(error) = self.purge(None) {
            eprintln!("[cliche] tray: {error}");
        }
        let reloaded = load_index(&new_dir);
        let max_seq = last_sequence(&reloaded);

        {
            let mut dir_guard = self
                .dir
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            *dir_guard = new_dir;
        }
        {
            let mut items_guard = self.lock_items();
            *items_guard = reloaded;
        }
        self.sequence.fetch_max(max_seq, Ordering::Relaxed);
        emit_updated(app);
        Ok(())
    }

    fn lock_items(&self) -> std::sync::MutexGuard<'_, Vec<TrayItem>> {
        self.items
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn series(&self) -> std::sync::MutexGuard<'_, Series> {
        self.series
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn snapshot(&self) -> TraySnapshot {
        let items = self.lock_items().clone();
        let batch = self
            .series()
            .ids()
            .iter()
            .filter(|id| items.iter().any(|item| &item.id == *id))
            .cloned()
            .collect();
        TraySnapshot {
            items,
            batch,
            tray_dir: self.dir().to_string_lossy().into_owned(),
        }
    }

    pub fn find(&self, id: &str) -> Option<TrayItem> {
        if !is_safe_id(id) {
            return None;
        }
        self.lock_items().iter().find(|item| item.id == id).cloned()
    }

    /// Saves a freshly captured `Frame` as PNG into the tray and emits an update event.
    pub fn push_frame(
        &self,
        app: &AppHandle,
        frame: &Frame,
        source: &str,
        label: &str,
    ) -> Result<TrayItem, String> {
        let png = capture::encode_png(frame)?;
        self.push_png_bytes(app, frame.width(), frame.height(), &png, source, label)
    }

    fn push_png_bytes(
        &self,
        app: &AppHandle,
        width: u32,
        height: u32,
        png: &[u8],
        source: &str,
        label: &str,
    ) -> Result<TrayItem, String> {
        let created_at_ms = now_ms();
        let seq = self.sequence.fetch_add(1, Ordering::Relaxed) + 1;
        let id = format!("cap-{created_at_ms}-{seq}");
        let filename = format!("{id}.png");
        let dir = self.dir();
        let path = dir.join(&filename);

        disk::replace_file(&path, png)
            .map_err(|error| format!("could not write capture PNG to tray: {error}"))?;

        let item = TrayItem {
            id,
            filename,
            path: path.to_string_lossy().into_owned(),
            width,
            height,
            bytes: png.len(),
            created_at_ms,
            source: sanitize_field(source),
            label: sanitize_field(label),
            revision: 1,
        };

        {
            let mut guard = self.lock_items();
            show_newest_first(&mut guard, item.clone());
            save_index(&dir, &guard);
        }
        // A sheet is already made of the captures next to it.
        if item.source != "sheet" {
            self.series().add(&item.id);
        }

        emit_updated(app);
        Ok(item)
    }

    /// Lists a GIF or a video the recorder has just written into the folder.
    pub fn push_film(
        &self,
        app: &AppHandle,
        path: &Path,
        width: u32,
        height: u32,
        bytes: usize,
        label: &str,
    ) -> Result<TrayItem, String> {
        let item = self.list_film(path, width, height, bytes, label)?;
        emit_updated(app);
        Ok(item)
    }

    fn list_film(
        &self,
        path: &Path,
        width: u32,
        height: u32,
        bytes: usize,
        label: &str,
    ) -> Result<TrayItem, String> {
        let name =
            |part: Option<&std::ffi::OsStr>| part.and_then(|p| p.to_str()).map(str::to_owned);
        let (Some(id), Some(filename)) = (name(path.file_stem()), name(path.file_name())) else {
            return Err(tr!("nom de fichier illisible", "unreadable file name"));
        };
        let source = if filename.ends_with(".mp4") {
            "video"
        } else {
            "gif"
        };
        let item = TrayItem {
            id,
            filename,
            path: path.to_string_lossy().into_owned(),
            width,
            height,
            bytes,
            created_at_ms: now_ms(),
            source: source.to_owned(),
            label: sanitize_field(label),
            revision: 1,
        };
        {
            let mut guard = self.lock_items();
            show_newest_first(&mut guard, item.clone());
            save_index(&self.dir(), &guard);
        }
        self.series().add(&item.id);
        Ok(item)
    }

    fn replace_png_bytes(
        &self,
        app: &AppHandle,
        id: &str,
        width: u32,
        height: u32,
        png: &[u8],
    ) -> Result<TrayItem, String> {
        if !is_safe_id(id) {
            return Err("invalid capture identifier".to_owned());
        }

        let updated = {
            let mut guard = self.lock_items();
            let Some(item) = guard.iter_mut().find(|candidate| candidate.id == id) else {
                return Err(format!("capture `{id}` not found in tray"));
            };
            if item.is_film() {
                return Err(tr!(
                    "un GIF ou une vidéo ne s'annote pas : le mouvement serait perdu",
                    "a GIF or a video cannot be annotated: the movement would be lost"
                ));
            }

            disk::replace_file(Path::new(&item.path), png)
                .map_err(|error| format!("could not overwrite capture PNG: {error}"))?;

            item.width = width;
            item.height = height;
            item.bytes = png.len();
            item.revision = item.revision.saturating_add(1);
            if !ANNOTATED.iter().any(|mark| item.label.ends_with(mark)) {
                let mark = tr!(" (annotée)", " (annotated)");
                item.label = sanitize_field(&format!("{}{mark}", item.label));
            }
            let dir = self.dir();
            let cloned = item.clone();
            save_index(&dir, &guard);
            cloned
        };

        emit_updated(app);
        Ok(updated)
    }

    pub fn rename(&self, app: &AppHandle, id: &str, label: &str) -> Result<TrayItem, String> {
        if !is_safe_id(id) {
            return Err("invalid capture identifier".to_owned());
        }
        let cleaned = sanitize_field(label);
        if cleaned.is_empty() {
            return Err(tr!(
                "le titre ne peut pas être vide",
                "the title cannot be empty"
            ));
        }
        let updated = {
            let mut guard = self.lock_items();
            let Some(item) = guard.iter_mut().find(|candidate| candidate.id == id) else {
                return Err(tr!(
                    "capture `{id}` introuvable",
                    "capture `{id}` not found"
                ));
            };
            item.label = cleaned;
            let dir = self.dir();
            let cloned = item.clone();
            save_index(&dir, &guard);
            cloned
        };
        emit_updated(app);
        Ok(updated)
    }

    pub fn delete(&self, app: &AppHandle, id: &str) -> Result<bool, String> {
        if !is_safe_id(id) {
            return Err("invalid capture identifier".to_owned());
        }

        let Some(ticket) = self.take_out(id) else {
            return Ok(false);
        };
        emit_updated(app);
        undo::purge_later(app, ticket);
        Ok(true)
    }

    /// Undoes a deletion, while the file is still there.
    pub fn restore(&self, app: &AppHandle, id: &str) -> Result<TrayItem, String> {
        let item = self.put_back(id).ok_or_else(|| {
            tr!(
                "trop tard : la capture est déjà supprimée du disque",
                "too late: the capture is already deleted from the disk"
            )
        })?;
        emit_updated(app);
        Ok(item)
    }

    pub fn clear(&self, app: &AppHandle) -> Result<usize, String> {
        let (removed, kept) = self.clear_files();
        emit_updated(app);
        if kept > 0 {
            return Err(tr!("{kept} capture(s) n'ont pas pu être supprimées du disque. Un autre programme les utilise peut-être : fermez-le, puis réessayez.", "{kept} capture(s) could not be deleted from the disk. Another program may be using them: close it, then try again."
            ));
        }
        Ok(removed)
    }

    /// Deletes every capture Cliché made in the current folder, and nothing else.
    /// Returns how many files went, and how many refused to.
    ///
    /// The folder can be one the user chose - Images, the desktop - so what is
    /// swept is decided by [`is_capture_filename`] and never by the extension.
    /// Sweeping every `.png` deleted holiday photos. A GIF or a video only leaves the
    /// list: people keep them, in a folder of their own if they chose one.
    fn clear_files(&self) -> (usize, usize) {
        let dir = self.dir();
        if let Err(error) = self.purge(None) {
            eprintln!("[cliche] tray: {error}");
        }
        let mut removed = 0;
        let mut kept = 0;

        let mut guard = self.lock_items();
        guard.retain(|item| !item.is_film());
        guard.retain(|item| match remove_capture_file(Path::new(&item.path)) {
            Ok(()) => {
                removed += 1;
                false
            }
            Err(error) => {
                eprintln!("[cliche] tray: could not delete a capture: {error}");
                kept += 1;
                true
            }
        });
        save_index(&dir, &guard);

        // The captures that had left the tray: past the limit, or lost with a
        // damaged index. Those still listed above were already tried.
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let name = entry.file_name();
                let Some(name) = name.to_str() else { continue };
                if !is_capture_filename(name) || guard.iter().any(|item| item.filename == name) {
                    continue;
                }
                match remove_capture_file(&entry.path()) {
                    Ok(()) => removed += 1,
                    Err(error) => {
                        eprintln!("[cliche] tray: could not delete a capture: {error}");
                        kept += 1;
                    }
                }
            }
        }
        (removed, kept)
    }

    /// Remembers what is ticked in the main window.
    pub fn set_selection(&self, ids: Vec<String>) {
        *self
            .selection
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = ids;
    }

    /// Whether a drawing would be lost by closing the application now.
    pub fn has_unsaved_drawing(&self) -> bool {
        self.unsaved().is_some()
    }

    fn unsaved(&self) -> std::sync::MutexGuard<'_, Option<String>> {
        self.unsaved
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// The files a batch copy takes, in the order they are pasted, and whether the
    /// capture being masked was left out of them.
    fn batch_paths(&self, scope: BatchScope) -> (Vec<PathBuf>, bool) {
        let items = self.lock_items();
        let unsaved = self
            .unsaved()
            .as_ref()
            .and_then(|id| items.iter().find(|item| &item.id == id))
            .map(|item| PathBuf::from(&item.path));
        let paths_of = |ids: &[String]| -> Vec<PathBuf> {
            ids.iter()
                .filter_map(|id| items.iter().find(|item| &item.id == id))
                .map(|item| PathBuf::from(&item.path))
                .collect()
        };
        let chosen = match scope {
            // In the order they were taken: the tray shows the newest first.
            BatchScope::Everything => items
                .iter()
                .rev()
                .map(|item| PathBuf::from(&item.path))
                .collect(),
            BatchScope::Selection => {
                let ticked = paths_of(
                    &self
                        .selection
                        .lock()
                        .unwrap_or_else(|poisoned| poisoned.into_inner()),
                );
                if ticked.is_empty() {
                    paths_of(self.series().ids())
                } else {
                    ticked
                }
            }
        };
        let left_out = unsaved.as_ref().is_some_and(|path| chosen.contains(path));
        let taken = chosen
            .into_iter()
            .filter(|path| Some(path) != unsaved.as_ref() && path.is_file())
            .collect();
        (taken, left_out)
    }

    /// The saved files of these captures, in this order, for another application.
    /// Refused as a whole when one of them has masks not saved yet, or is gone: what
    /// leaves has to be exactly what was chosen.
    pub fn shareable_paths(&self, ids: &[String]) -> Result<Vec<PathBuf>, String> {
        let unsaved = self.unsaved().clone();
        if unsaved.is_some_and(|id| ids.contains(&id)) {
            return Err(tr!(
                "Rien n'est partagé : enregistrez d'abord la capture que vous annotez.",
                "Nothing was shared: save the capture you are annotating first."
            ));
        }
        let paths: Vec<PathBuf> = ids
            .iter()
            .filter_map(|id| self.find(id))
            .map(|item| PathBuf::from(item.path))
            .filter(|path| path.is_file())
            .collect();
        if paths.is_empty() || paths.len() != ids.len() {
            return Err(tr!(
                "Rien n'est partagé : une des captures n'est plus dans le bac.",
                "Nothing was shared: one of the captures is no longer in the tray."
            ));
        }
        Ok(paths)
    }

    /// Remembers what a batch took, so that the next series starts without it.
    pub fn batch_copied(&self, paths: &[PathBuf]) {
        let ids: Vec<String> = self
            .lock_items()
            .iter()
            .filter(|item| paths.iter().any(|path| path == Path::new(&item.path)))
            .map(|item| item.id.clone())
            .collect();
        self.series().mark_copied(&ids);
    }
}

/// The highest number given to a capture. A GIF or a video has none: its name ends with a date.
fn last_sequence(items: &[TrayItem]) -> u64 {
    items
        .iter()
        .filter(|item| !item.is_film())
        .filter_map(|item| item.id.rsplit('-').next()?.parse::<u64>().ok())
        .max()
        .unwrap_or(0)
}

/// Creates a folder if it has to, and makes sure that files can be written there.
pub fn usable_folder(dir: &Path) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|error| {
        tr!(
            "impossible d'utiliser ce dossier : {error}",
            "could not use this folder: {error}"
        )
    })?;
    check_writable(dir)
}

/// What the index says of where a picture is: its name, or for a GIF or a video kept in a folder of
/// its own, the whole path.
fn location(dir: &Path, item: &TrayItem) -> String {
    if item.is_film() && Path::new(&item.path) != dir.join(&item.filename) {
        item.path.clone()
    } else {
        item.filename.clone()
    }
}

/// Reads [`location`] back. Out of the folder, only a file named as the recorder names its
/// films is accepted: the bin of a card deletes the file it lists.
fn locate(dir: &Path, id: &str, location: &str) -> Option<PathBuf> {
    let films = [format!("{id}.gif"), format!("{id}.mp4")];
    if location == format!("{id}.png") || films.iter().any(|film| film == location) {
        return Some(dir.join(location));
    }
    let path = Path::new(location);
    let stamp = id.strip_prefix("cliche-rec-")?;
    let recorded = !stamp.is_empty()
        && stamp.bytes().all(|byte| byte.is_ascii_digit())
        && path.is_absolute()
        && films
            .iter()
            .any(|film| path.file_name().is_some_and(|name| name == film.as_str()));
    recorded.then(|| path.to_owned())
}

/// Refuses a folder where no capture could be saved. It was accepted, and the
/// failure came later, with the capture lost.
fn check_writable(dir: &Path) -> Result<(), String> {
    let probe = dir.join(format!(".cliche-{}.tmp", std::process::id()));
    fs::write(&probe, b"").map_err(|_| {
        tr!(
            "Cliché n'a pas le droit d'écrire dans ce dossier : choisissez-en un autre.",
            "Cliché is not allowed to write to this folder: choose another one."
        )
    })?;
    let _ = fs::remove_file(&probe);
    Ok(())
}

/// Puts a capture on top. Past the limit the oldest ones leave the list, and their
/// files stay in the folder.
fn show_newest_first(items: &mut Vec<TrayItem>, item: TrayItem) {
    items.insert(0, item);
    items.truncate(MAX_TRAY_ITEMS);
}

/// Deletes one capture. A file that is already gone counts as deleted.
fn remove_capture_file(path: &Path) -> std::io::Result<()> {
    match fs::remove_file(path) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

/// Whether a file name is one Cliché gives its own captures:
/// `cap-<milliseconds>-<number>.png`, exactly as `push_png_bytes` writes it.
fn is_capture_filename(name: &str) -> bool {
    let digits = |part: &str| !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_digit());
    name.strip_prefix("cap-")
        .and_then(|rest| rest.strip_suffix(".png"))
        .and_then(|rest| rest.split_once('-'))
        .is_some_and(|(stamp, sequence)| digits(stamp) && digits(sequence))
}

/// Copies captures to the clipboard as files, for the batch shortcut and the
/// system tray menu.
pub fn copy_to_batch_clipboard(app: &AppHandle, scope: BatchScope) -> Result<usize, String> {
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    let (paths, left_out) = tray.batch_paths(scope);
    if left_out {
        if let Err(error) = app.emit(BATCH_LEFT_OUT_EVENT, ()) {
            eprintln!("[cliche] tray: could not say what the batch left out: {error}");
        }
    }
    if paths.is_empty() {
        return Err(if left_out {
            tr!(
                "Rien n'est copié : enregistrez d'abord la capture que vous annotez.",
                "Nothing was copied: save the capture you are annotating first."
            )
        } else {
            tr!(
                "Rien n'est copié : aucune nouvelle capture. Cochez celles que vous voulez dans le bac.",
                "Nothing was copied: there is no new capture. Select the ones you want in the tray."
            )
        });
    }
    write_hdrop_clipboard(&paths)?;
    tray.batch_copied(&paths);
    Ok(paths.len())
}

/// Records a freshly captured frame into the managed tray, printing any error
/// without failing the caller.
pub fn record_capture(
    app: &AppHandle,
    frame: &Frame,
    source: &str,
    label: &str,
) -> Option<TrayItem> {
    let Some(tray) = app.try_state::<Tray>() else {
        eprintln!("[cliche] tray: no tray state is managed; capture not recorded");
        return None;
    };

    match tray.push_frame(app, frame, source, label) {
        Ok(item) => Some(item),
        Err(error) => {
            eprintln!("[cliche] tray: could not record capture: {error}");
            None
        }
    }
}

/// Records a capture, THEN copies it.
///
/// In that order because another program can hold the clipboard: copying first
/// threw the capture away with the error, and a 25-step scrolling capture with
/// it. Here the picture is safe in the tray before anything can fail.
pub fn record_then_copy(
    app: &AppHandle,
    frame: &Frame,
    source: &str,
    label: &str,
) -> Result<TrayItem, String> {
    let item = app
        .try_state::<Tray>()
        .ok_or_else(|| {
            tr!(
                "le bac de session n'est pas initialisé",
                "the session tray is not ready"
            )
        })?
        .push_frame(app, frame, source, label)?;
    clipboard::copy_capture(app, frame).map_err(|error| {
        tr!(
            "capture ajoutée au bac, mais pas copiée dans le presse-papiers : {error}",
            "capture added to the tray, but not copied to the clipboard: {error}"
        )
    })?;
    Ok(item)
}

fn emit_updated(app: &AppHandle) {
    if let Err(error) = app.emit(TRAY_UPDATED_EVENT, ()) {
        eprintln!("[cliche] tray: could not emit update event: {error}");
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Strict identifier check so URI paths and disk lookups cannot traverse directories.
pub fn is_safe_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

fn sanitize_field(value: &str) -> String {
    let cleaned: String = value
        .chars()
        .map(|ch| match ch {
            '\t' | '\r' | '\n' => ' ',
            other => other,
        })
        .collect();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        "Capture".to_owned()
    } else if trimmed.chars().count() > 80 {
        trimmed.chars().take(80).collect()
    } else {
        trimmed.to_owned()
    }
}

const INDEX_FILE: &str = "tray.tsv";

fn render_index(dir: &Path, items: &[TrayItem]) -> String {
    let mut out = String::new();
    for item in items {
        out.push_str(&format!(
            "{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\n",
            item.id,
            location(dir, item),
            item.width,
            item.height,
            item.bytes,
            item.created_at_ms,
            item.source,
            item.revision,
            item.label
        ));
    }
    out
}

fn parse_index(dir: &Path, text: &str) -> Vec<TrayItem> {
    let mut items = Vec::new();
    for line in text.lines() {
        let mut parts = line.splitn(9, '\t');
        let (
            Some(id),
            Some(place),
            Some(width),
            Some(height),
            Some(bytes),
            Some(created_at_ms),
            Some(source),
            Some(revision),
            Some(label),
        ) = (
            parts.next(),
            parts.next(),
            parts.next(),
            parts.next(),
            parts.next(),
            parts.next(),
            parts.next(),
            parts.next(),
            parts.next(),
        )
        else {
            continue;
        };

        if !is_safe_id(id) {
            continue;
        }
        let Some(path) = locate(dir, id, place) else {
            continue;
        };
        let Some(filename) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        if !path.is_file() {
            continue;
        }
        let (Ok(width), Ok(height), Ok(bytes), Ok(created_at_ms), Ok(revision)) = (
            width.parse::<u32>(),
            height.parse::<u32>(),
            bytes.parse::<usize>(),
            created_at_ms.parse::<u64>(),
            revision.parse::<u64>(),
        ) else {
            continue;
        };

        items.push(TrayItem {
            id: id.to_owned(),
            filename: filename.to_owned(),
            path: path.to_string_lossy().into_owned(),
            width,
            height,
            bytes,
            created_at_ms,
            source: source.to_owned(),
            label: label.to_owned(),
            revision,
        });
    }
    items
}

fn load_index(dir: &Path) -> Vec<TrayItem> {
    let index_path = dir.join(INDEX_FILE);
    let Ok(text) = fs::read_to_string(&index_path) else {
        return Vec::new();
    };
    parse_index(dir, &text)
}

fn save_index(dir: &Path, items: &[TrayItem]) {
    let index_path = dir.join(INDEX_FILE);
    let content = render_index(dir, items);
    if let Err(error) = disk::replace_file(&index_path, content.as_bytes()) {
        eprintln!("[cliche] tray: could not persist tray index: {error}");
    }
}

// ---------------------------------------------------------------------------
// Custom URI scheme serving for `/tray/<id>.png` (main window) and
// `/pin/<id>.png` (pin-* windows).
// ---------------------------------------------------------------------------

/// Parses `/tray/<id>.png` or `/pin/<id>.png` (ignoring optional query string).
pub fn parse_asset_path(path: &str) -> Option<(&'static str, &str)> {
    let clean = path.split('?').next().unwrap_or(path);
    if let Some(rest) = clean.strip_prefix("/tray/") {
        let id = rest.strip_suffix(".png")?;
        if is_safe_id(id) {
            return Some(("tray", id));
        }
    }
    if let Some(rest) = clean.strip_prefix("/pin/") {
        let id = rest.strip_suffix(".png")?;
        if is_safe_id(id) {
            return Some(("pin", id));
        }
    }
    None
}

/// Serves a PNG stored in the tray over `cliche:` to authorized windows only.
pub fn serve_asset(
    app: &AppHandle,
    caller: &str,
    kind: &str,
    id: &str,
    answer: tauri::UriSchemeResponder,
) {
    let allowed = match kind {
        "tray" => ipc::is_from(caller, ipc::MAIN_WINDOW_LABEL),
        "pin" => caller.starts_with("pin-") || ipc::is_from(caller, ipc::MAIN_WINDOW_LABEL),
        _ => false,
    };

    if !allowed {
        return answer.respond(http_response(403, "text/plain", b"forbidden".to_vec()));
    }

    let Some(tray) = app.try_state::<Tray>() else {
        return answer.respond(http_response(503, "text/plain", b"tray not ready".to_vec()));
    };

    let Some(item) = tray.find(id) else {
        return answer.respond(http_response(
            404,
            "text/plain",
            b"capture not found".to_vec(),
        ));
    };

    if item.is_video() {
        // Its first picture, decoded away from the thread every window waits on.
        std::thread::spawn(move || {
            answer.respond(match video::commands::poster(Path::new(&item.path)) {
                Ok(png) => http_response(200, "image/png", png),
                Err(error) => {
                    eprintln!("[cliche] tray: no picture of a video: {error}");
                    http_response(404, "text/plain", b"video unreadable".to_vec())
                }
            });
        });
        return;
    }

    answer.respond(match fs::read(&item.path) {
        Ok(bytes) if item.is_gif() => http_response(200, "image/gif", bytes),
        Ok(bytes) => http_response(200, "image/png", bytes),
        Err(_) => http_response(404, "text/plain", b"capture file missing".to_vec()),
    });
}

fn http_response(status: u16, content_type: &str, body: Vec<u8>) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(status)
        .header("Content-Type", content_type)
        .header("Cache-Control", "no-store")
        .body(body)
        .unwrap_or_else(|_| {
            let mut fallback = tauri::http::Response::new(Vec::new());
            *fallback.status_mut() = tauri::http::StatusCode::INTERNAL_SERVER_ERROR;
            fallback
        })
}

// ---------------------------------------------------------------------------
// Native Windows CF_HDROP multi-file clipboard (paste N images in ONE Ctrl+V!)
// ---------------------------------------------------------------------------

/// Builds the exact Win32 `DROPFILES` + UTF-16LE double-NUL buffer for `CF_HDROP`.
///
/// Layout (Microsoft Win32 `DROPFILES` struct, 20 bytes):
///   - `pFiles: u32 = 20` (byte offset to first wide path)
///   - `pt.x: i32 = 0`, `pt.y: i32 = 0`
///   - `fNC: i32 = 0`
///   - `fWide: i32 = 1` (UTF-16LE paths)
///   - each path encoded as UTF-16LE + `0x0000`
///   - final terminating `0x0000`
pub fn build_hdrop_bytes(paths: &[PathBuf]) -> Result<Vec<u8>, String> {
    if paths.is_empty() {
        return Err(tr!(
            "aucune capture sélectionnée à copier",
            "no capture selected to copy"
        ));
    }

    let mut wide_units: Vec<u16> = Vec::new();
    for path in paths {
        let text = path.to_string_lossy();
        if text.is_empty() {
            return Err(tr!(
                "un chemin de capture est vide",
                "a capture path is empty"
            ));
        }
        wide_units.extend(text.encode_utf16());
        wide_units.push(0);
    }
    wide_units.push(0);

    let header_size: u32 = 20;
    let mut buffer = Vec::with_capacity(header_size as usize + wide_units.len() * 2);
    buffer.extend_from_slice(&header_size.to_le_bytes()); // pFiles
    buffer.extend_from_slice(&0i32.to_le_bytes()); // pt.x
    buffer.extend_from_slice(&0i32.to_le_bytes()); // pt.y
    buffer.extend_from_slice(&0i32.to_le_bytes()); // fNC
    buffer.extend_from_slice(&1i32.to_le_bytes()); // fWide = TRUE

    for unit in wide_units {
        buffer.extend_from_slice(&unit.to_le_bytes());
    }

    Ok(buffer)
}

#[cfg(windows)]
pub fn write_hdrop_clipboard(paths: &[PathBuf]) -> Result<(), String> {
    use std::ptr::copy_nonoverlapping;
    use std::thread::sleep;
    use std::time::Duration;

    use windows::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL};
    use windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
    };
    use windows::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE, GMEM_ZEROINIT,
    };

    const CF_HDROP: u32 = 15;

    let payload = build_hdrop_bytes(paths)?;

    // Retry opening the clipboard briefly in case another Windows app holds it.
    let mut opened = false;
    for _ in 0..5 {
        // SAFETY: passing None opens the clipboard associated with the current task.
        if unsafe { OpenClipboard(None) }.is_ok() {
            opened = true;
            break;
        }
        sleep(Duration::from_millis(20));
    }
    if !opened {
        return Err(tr!(
            "le presse-papiers Windows est occupé par une autre application",
            "the Windows clipboard is in use by another application"
        ));
    }

    struct ClipboardGuard;
    impl Drop for ClipboardGuard {
        fn drop(&mut self) {
            // SAFETY: only constructed after OpenClipboard succeeded.
            let _ = unsafe { CloseClipboard() };
        }
    }
    let _guard = ClipboardGuard;

    // SAFETY: clipboard is open and owned by this thread.
    unsafe { EmptyClipboard() }.map_err(|error| {
        tr!(
            "impossible de vider le presse-papiers : {error}",
            "could not empty the clipboard: {error}"
        )
    })?;

    // SAFETY: allocating movable global memory for SetClipboardData.
    let hglobal: HGLOBAL = unsafe { GlobalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, payload.len()) }
        .map_err(|error| {
            tr!(
                "allocation mémoire presse-papiers échouée : {error}",
                "could not reserve memory for the clipboard: {error}"
            )
        })?;

    // SAFETY: locking the freshly allocated HGLOBAL of length `payload.len()`.
    let ptr = unsafe { GlobalLock(hglobal) } as *mut u8;
    if ptr.is_null() {
        // SAFETY: transfer never happened, so we own hglobal and must free it.
        let _ = unsafe { GlobalFree(Some(hglobal)) };
        return Err(tr!(
            "verrouillage mémoire presse-papiers échoué",
            "could not lock the memory of the clipboard"
        ));
    }

    // SAFETY: `ptr` points to `payload.len()` writable bytes, non-overlapping with `payload`.
    unsafe {
        copy_nonoverlapping(payload.as_ptr(), ptr, payload.len());
        let _ = GlobalUnlock(hglobal);
    }

    // SAFETY: on success, Windows takes ownership of `hglobal`.
    let handle = HANDLE(hglobal.0);
    if let Err(error) = unsafe { SetClipboardData(CF_HDROP, Some(handle)) } {
        // SAFETY: SetClipboardData failed, so we still own `hglobal`.
        let _ = unsafe { GlobalFree(Some(hglobal)) };
        return Err(tr!(
            "écriture CF_HDROP échouée : {error}",
            "could not write CF_HDROP: {error}"
        ));
    }

    Ok(())
}

#[cfg(target_os = "macos")]
pub fn write_hdrop_clipboard(paths: &[PathBuf]) -> Result<(), String> {
    if paths.is_empty() {
        return Err(tr!(
            "aucune capture sélectionnée pour la copie en lot",
            "no capture selected for the batch copy"
        ));
    }
    // Use macOS JXA (`osascript -l JavaScript`) with AppKit NSPasteboard so
    // Finder, Claude, ChatGPT, Slack and Discord receive real file URLs on Cmd+V.
    let script = r#"
ObjC.import('AppKit');
function run(argv) {
  var pb = $.NSPasteboard.generalPasteboard;
  pb.clearContents;
  var urls = $.NSMutableArray.alloc.init;
  for (var i = 0; i < argv.length; i++) {
    urls.addObject($.NSURL.fileURLWithPath(argv[i]));
  }
  if (!pb.writeObjects(urls)) {
    throw new Error('NSPasteboard.writeObjects failed');
  }
}
"#;
    let mut cmd = std::process::Command::new("osascript");
    cmd.args(["-l", "JavaScript", "-e", script]);
    for path in paths {
        cmd.arg(path);
    }
    let output = cmd.output().map_err(|error| {
        tr!(
            "impossible de lancer osascript : {error}",
            "could not start osascript: {error}"
        )
    })?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(tr!(
            "copie multi-fichiers macOS échouée : {}",
            "copying several files on macOS failed: {}",
            stderr.trim()
        ));
    }
    Ok(())
}

#[cfg(all(unix, not(target_os = "macos")))]
pub fn write_hdrop_clipboard(paths: &[PathBuf]) -> Result<(), String> {
    use std::io::Write;
    use std::process::{Command, Stdio};

    if paths.is_empty() {
        return Err(tr!(
            "aucune capture sélectionnée pour la copie en lot",
            "no capture selected for the batch copy"
        ));
    }

    // Standard freedesktop `text/uri-list` payload accepted by GTK/Qt/Chromium apps.
    let mut uri_list = String::new();
    for path in paths {
        let raw = path.to_string_lossy();
        uri_list.push_str("file://");
        for byte in raw.as_bytes() {
            match *byte {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'/' | b'-' | b'_' | b'.' | b'~' => {
                    uri_list.push(char::from(*byte));
                }
                other => {
                    use std::fmt::Write as _;
                    let _ = write!(&mut uri_list, "%{other:02X}");
                }
            }
        }
        uri_list.push_str("\r\n");
    }

    let candidates: &[(&str, &[&str])] = &[
        ("wl-copy", &["--type", "text/uri-list"]),
        ("xclip", &["-selection", "clipboard", "-t", "text/uri-list"]),
    ];

    for (bin, args) in candidates {
        if let Ok(mut child) = Command::new(bin)
            .args(*args)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
        {
            if let Some(mut stdin) = child.stdin.take() {
                let _ = stdin.write_all(uri_list.as_bytes());
            }
            if let Ok(status) = child.wait() {
                if status.success() {
                    return Ok(());
                }
            }
        }
    }

    Err(tr!(
        "copie multi-fichiers Linux : installez `wl-copy` (Wayland) ou `xclip` (X11)",
        "copying several files on Linux: install `wl-copy` (Wayland) or `xclip` (X11)"
    ))
}

// ---------------------------------------------------------------------------
// Pure Rust Contact Sheet Stitcher (combines N screenshots with #1, #2, #3...)
// ---------------------------------------------------------------------------

/// Combines multiple frames into a single numbered contact sheet PNG frame.
pub fn stitch_frames(frames: &[Frame], layout: StitchLayout) -> Result<Frame, String> {
    if frames.is_empty() {
        return Err(tr!(
            "sélectionnez au moins une capture à assembler",
            "select at least one capture to combine"
        ));
    }

    const PAD: u32 = 24;
    const GAP: u32 = 20;
    const HEADER_H: u32 = 34;
    const BG: Rgba<u8> = Rgba([20, 23, 28, 255]);
    const CARD_BG: Rgba<u8> = Rgba([28, 32, 40, 255]);
    const BORDER: Rgba<u8> = Rgba([56, 65, 80, 255]);
    const BADGE_BG: Rgba<u8> = Rgba([14, 165, 233, 255]);
    const BADGE_FG: Rgba<u8> = Rgba([13, 15, 18, 255]);
    const TEXT_FG: Rgba<u8> = Rgba([226, 232, 240, 255]);

    // Determine cell positions.
    struct Placed {
        x: u32,
        y: u32,
        w: u32,
        h: u32,
        index: usize,
    }

    let mut placed = Vec::with_capacity(frames.len());
    let (total_w, total_h) = match layout {
        StitchLayout::Vertical => {
            let max_w = frames.iter().map(Frame::width).max().unwrap_or(1);
            let mut y = PAD;
            for (idx, frame) in frames.iter().enumerate() {
                placed.push(Placed {
                    x: PAD,
                    y,
                    w: frame.width(),
                    h: frame.height(),
                    index: idx,
                });
                y = y
                    .saturating_add(HEADER_H)
                    .saturating_add(frame.height())
                    .saturating_add(GAP);
            }
            let total_h = y.saturating_sub(GAP).saturating_add(PAD);
            let total_w = max_w.saturating_add(PAD * 2);
            (total_w, total_h)
        }
        StitchLayout::Grid => {
            let cols = if frames.len() <= 1 { 1 } else { 2 };
            let mut col_widths = vec![0u32; cols];
            for (idx, frame) in frames.iter().enumerate() {
                let col = idx % cols;
                col_widths[col] = col_widths[col].max(frame.width());
            }
            let rows = frames.len().div_ceil(cols);
            let mut row_heights = vec![0u32; rows];
            for (idx, frame) in frames.iter().enumerate() {
                let row = idx / cols;
                row_heights[row] = row_heights[row].max(frame.height());
            }

            let mut y = PAD;
            for (row, &row_height) in row_heights.iter().enumerate() {
                let mut x = PAD;
                for (col, &col_width) in col_widths.iter().enumerate() {
                    let idx = row * cols + col;
                    if let Some(frame) = frames.get(idx) {
                        placed.push(Placed {
                            x,
                            y,
                            w: frame.width(),
                            h: frame.height(),
                            index: idx,
                        });
                    }
                    x = x.saturating_add(col_width).saturating_add(GAP);
                }
                y = y
                    .saturating_add(HEADER_H)
                    .saturating_add(row_height)
                    .saturating_add(GAP);
            }

            let total_w = col_widths
                .iter()
                .copied()
                .sum::<u32>()
                .saturating_add(GAP * (cols as u32 - 1))
                .saturating_add(PAD * 2);
            let total_h = y.saturating_sub(GAP).saturating_add(PAD);
            (total_w, total_h)
        }
    };

    if total_w > 16_000 || total_h > 32_000 {
        return Err(tr!(
            "la planche assemblée ({total_w}×{total_h} px) dépasse la limite de sécurité mémoire",
            "the contact sheet ({total_w}×{total_h} px) is too large to create safely"
        ));
    }

    let mut canvas = RgbaImage::from_pixel(total_w, total_h, BG);

    for item in placed {
        let frame = &frames[item.index];
        let card_x = item.x;
        let card_y = item.y;
        let card_w = item.w;
        let card_h = item.h + HEADER_H;

        // Card header background + outer hairline border.
        fill_rect(&mut canvas, card_x, card_y, card_w, HEADER_H, CARD_BG);
        stroke_rect(
            &mut canvas,
            card_x.saturating_sub(1),
            card_y.saturating_sub(1),
            card_w + 2,
            card_h + 2,
            BORDER,
        );

        // Numbered badge `#1`, `#2`, ...
        let badge_text = format!("#{}", item.index + 1);
        let badge_w = (badge_text.len() as u32) * 12 + 16;
        fill_rect(&mut canvas, card_x + 8, card_y + 5, badge_w, 24, BADGE_BG);
        draw_text(
            &mut canvas,
            card_x + 16,
            card_y + 10,
            &badge_text,
            BADGE_FG,
            2,
        );

        // Dimension readout next to badge: e.g. `1280x720`
        let dim_text = format!("{}x{}", frame.width(), frame.height());
        let dim_x = card_x + 8 + badge_w + 12;
        if dim_x + (dim_text.len() as u32) * 12 < card_x + card_w {
            draw_text(&mut canvas, dim_x, card_y + 10, &dim_text, TEXT_FG, 2);
        }

        // Blit screenshot pixels cleanly below header.
        let dst_y0 = card_y + HEADER_H;
        let src = frame.pixels();
        let fw = frame.width() as usize;
        for row in 0..frame.height() as usize {
            let src_start = row * fw * 4;
            let dst_y = dst_y0 + row as u32;
            for col in 0..fw {
                let offset = src_start + col * 4;
                let px = Rgba([
                    src[offset],
                    src[offset + 1],
                    src[offset + 2],
                    src[offset + 3],
                ]);
                canvas.put_pixel(card_x + col as u32, dst_y, px);
            }
        }
    }

    Frame::new(total_w, total_h, canvas.into_raw())
}

fn fill_rect(img: &mut RgbaImage, x: u32, y: u32, w: u32, h: u32, color: Rgba<u8>) {
    let x1 = x.saturating_add(w).min(img.width());
    let y1 = y.saturating_add(h).min(img.height());
    for py in y..y1 {
        for px in x..x1 {
            img.put_pixel(px, py, color);
        }
    }
}

fn stroke_rect(img: &mut RgbaImage, x: u32, y: u32, w: u32, h: u32, color: Rgba<u8>) {
    if w == 0 || h == 0 {
        return;
    }
    let x1 = x.saturating_add(w - 1).min(img.width().saturating_sub(1));
    let y1 = y.saturating_add(h - 1).min(img.height().saturating_sub(1));
    for px in x..=x1 {
        img.put_pixel(px, y.min(y1), color);
        img.put_pixel(px, y1, color);
    }
    for py in y..=y1 {
        img.put_pixel(x.min(x1), py, color);
        img.put_pixel(x1, py, color);
    }
}

/// Minimal crisp 5x7 bitmap font for `#`, digits `0-9`, and `x`.
fn glyph_5x7(ch: char) -> [u8; 7] {
    match ch {
        '0' => [
            0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110,
        ],
        '1' => [
            0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110,
        ],
        '2' => [
            0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b10000, 0b11111,
        ],
        '3' => [
            0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110,
        ],
        '4' => [
            0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010,
        ],
        '5' => [
            0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110,
        ],
        '6' => [
            0b00110, 0b01000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110,
        ],
        '7' => [
            0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000,
        ],
        '8' => [
            0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110,
        ],
        '9' => [
            0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00010, 0b01100,
        ],
        '#' => [
            0b01010, 0b01010, 0b11111, 0b01010, 0b11111, 0b01010, 0b01010,
        ],
        'x' => [
            0b00000, 0b00000, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001,
        ],
        _ => [0; 7],
    }
}

fn draw_text(img: &mut RgbaImage, x: u32, y: u32, text: &str, color: Rgba<u8>, scale: u32) {
    let mut cursor_x = x;
    for ch in text.chars() {
        let rows = glyph_5x7(ch);
        for (ry, bits) in rows.iter().enumerate() {
            for rx in 0..5u32 {
                if (bits >> (4 - rx)) & 1 == 1 {
                    fill_rect(
                        img,
                        cursor_x + rx * scale,
                        y + (ry as u32) * scale,
                        scale,
                        scale,
                        color,
                    );
                }
            }
        }
        cursor_x = cursor_x.saturating_add(6 * scale);
    }
}

// ---------------------------------------------------------------------------
// Tauri commands — strictly `main` window only
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn list_tray(app: AppHandle, webview: Webview) -> Result<TraySnapshot, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "list_tray")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    Ok(tray.snapshot())
}

#[tauri::command]
pub fn read_tray_png(
    app: AppHandle,
    webview: Webview,
    id: String,
) -> Result<tauri::ipc::Response, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "read_tray_png")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    let item = tray
        .find(&id)
        .ok_or_else(|| tr!("capture `{id}` introuvable", "capture `{id}` not found"))?;
    let bytes = fs::read(&item.path).map_err(|error| {
        tr!(
            "impossible de lire la capture : {error}",
            "could not read the capture: {error}"
        )
    })?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
pub fn copy_tray_item(app: AppHandle, webview: Webview, id: String) -> Result<(), String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "copy_tray_item")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    let item = tray
        .find(&id)
        .ok_or_else(|| tr!("capture `{id}` introuvable", "capture `{id}` not found"))?;
    if item.is_film() {
        // As a file: copied as an image it would arrive frozen.
        return write_hdrop_clipboard(&[PathBuf::from(&item.path)]);
    }
    let bytes = fs::read(&item.path).map_err(|error| {
        tr!(
            "impossible de lire la capture : {error}",
            "could not read the capture: {error}"
        )
    })?;
    let frame = capture::decode_png(&bytes)?;
    clipboard::copy_selection(&app, &frame)?;
    Ok(())
}

#[tauri::command]
pub fn copy_tray_batch(
    app: AppHandle,
    webview: Webview,
    ids: Vec<String>,
) -> Result<BatchCopyResult, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "copy_tray_batch")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;

    let mut paths = Vec::new();
    let mut path_strings = Vec::new();
    for id in &ids {
        let Some(item) = tray.find(id) else {
            continue;
        };
        let pb = PathBuf::from(&item.path);
        if pb.is_file() {
            path_strings.push(item.path);
            paths.push(pb);
        }
    }

    if paths.is_empty() {
        return Err(tr!(
            "aucun fichier de capture valide sélectionné",
            "no valid capture file selected"
        ));
    }

    write_hdrop_clipboard(&paths)?;
    tray.batch_copied(&paths);
    Ok(BatchCopyResult {
        count: paths.len(),
        paths: path_strings,
    })
}

#[tauri::command]
pub fn stitch_tray_items(
    app: AppHandle,
    webview: Webview,
    ids: Vec<String>,
    layout: String,
) -> Result<TrayItem, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "stitch_tray_items")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;

    let mut frames = Vec::new();
    for id in &ids {
        let Some(item) = tray.find(id) else {
            continue;
        };
        if item.is_video() {
            let first = video::commands::first_frame(Path::new(&item.path))?;
            frames.push(first);
            continue;
        }
        let bytes = fs::read(&item.path).map_err(|error| {
            tr!(
                "impossible de lire une capture à assembler : {error}",
                "could not read one of the captures to combine: {error}"
            )
        })?;
        frames.push(if item.is_gif() {
            first_picture(&bytes)?
        } else {
            capture::decode_png(&bytes)?
        });
    }

    if frames.is_empty() {
        return Err(tr!(
            "sélectionnez au moins une capture à assembler",
            "select at least one capture to combine"
        ));
    }

    let stitched = stitch_frames(&frames, StitchLayout::parse(&layout))?;
    let label = tr!("Planche ({})", "Sheet ({})", frames.len());
    let item = tray.push_frame(&app, &stitched, "sheet", &label)?;
    tray.series().mark_copied(&ids);
    clipboard::copy_selection(&app, &stitched)?;
    Ok(item)
}

/// A contact sheet does not move: a GIF or a video is on it as its first picture.
fn first_picture(gif: &[u8]) -> Result<Frame, String> {
    let picture = image::load_from_memory_with_format(gif, image::ImageFormat::Gif)
        .map_err(|error| tr!("GIF illisible : {error}", "unreadable GIF: {error}"))?
        .to_rgba8();
    Frame::new(picture.width(), picture.height(), picture.into_raw())
}

const MAX_IMPORT_PNG_BYTES: usize = 32 * 1024 * 1024;

pub(crate) fn validate_import_png(png_bytes: &[u8]) -> Result<Frame, String> {
    if png_bytes.is_empty() {
        return Err(tr!("image vide", "empty image"));
    }
    if png_bytes.len() > MAX_IMPORT_PNG_BYTES {
        return Err(tr!(
            "image trop volumineuse (limite 32 Mo)",
            "image too large (32 MB at most)"
        ));
    }
    capture::decode_png(png_bytes)
}

#[tauri::command]
pub fn import_tray_png(
    app: AppHandle,
    webview: Webview,
    png_bytes: Vec<u8>,
    label: Option<String>,
    also_copy: bool,
) -> Result<TrayItem, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "import_tray_png")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;

    let frame = validate_import_png(&png_bytes)?;
    let unnamed = tr!("Image importée", "Imported image");
    let clean_label = label
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&unnamed);

    let item = tray.push_png_bytes(
        &app,
        frame.width(),
        frame.height(),
        &png_bytes,
        "import",
        clean_label,
    )?;

    if also_copy {
        clipboard::copy_selection(&app, &frame)?;
    }

    Ok(item)
}

#[tauri::command]
pub async fn import_clipboard_image(app: AppHandle, webview: Webview) -> Result<TrayItem, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "import_clipboard_image",
    )?;

    tauri::async_runtime::spawn_blocking(move || {
        let frame = clipboard::read_image(&app)?;
        let tray = app.try_state::<Tray>().ok_or_else(|| {
            tr!(
                "le bac de session n'est pas initialisé",
                "the session tray is not ready"
            )
        })?;
        tray.push_frame(&app, &frame, "import", &tr!("Presse-papiers", "Clipboard"))
    })
    .await
    .map_err(|error| {
        tr!(
            "lecture du presse-papiers interrompue : {error}",
            "reading the clipboard was interrupted: {error}"
        )
    })?
}

#[tauri::command]
pub fn save_edited_item(
    app: AppHandle,
    webview: Webview,
    id: String,
    png_bytes: Vec<u8>,
    as_copy: bool,
    also_copy: bool,
) -> Result<TrayItem, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "save_edited_item")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;

    // Validate the PNG and decode RGBA so we know exact dimensions and can copy to clipboard.
    let frame = capture::decode_png(&png_bytes)?;

    let item = if as_copy {
        let base_label = tray
            .find(&id)
            .map(|existing| existing.label)
            .unwrap_or_else(|| "Capture".to_owned());
        tray.push_png_bytes(
            &app,
            frame.width(),
            frame.height(),
            &png_bytes,
            "edited",
            &tr!("{base_label} (copie)", "{base_label} (copy)"),
        )?
    } else {
        let saved = tray.replace_png_bytes(&app, &id, frame.width(), frame.height(), &png_bytes)?;
        pin::show_saved_image(&app, &saved.id, saved.revision);
        saved
    };

    if also_copy {
        clipboard::copy_selection(&app, &frame)?;
    }

    Ok(item)
}

#[tauri::command]
pub fn rename_tray_item(
    app: AppHandle,
    webview: Webview,
    id: String,
    label: String,
) -> Result<TrayItem, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "rename_tray_item")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    tray.rename(&app, &id, &label)
}

#[tauri::command]
pub fn delete_tray_item(app: AppHandle, webview: Webview, id: String) -> Result<bool, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "delete_tray_item")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    tray.delete(&app, &id)
}

/// Undoes the last seconds' deletion of a capture.
#[tauri::command]
pub fn restore_tray_item(app: AppHandle, webview: Webview, id: String) -> Result<TrayItem, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "restore_tray_item")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    tray.restore(&app, &id)
}

/// Tells the tray what is ticked, so that the batch shortcut copies the same
/// captures as the button it is printed on.
#[tauri::command]
pub fn set_batch_selection(
    app: AppHandle,
    webview: Webview,
    ids: Vec<String>,
) -> Result<(), String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "set_batch_selection",
    )?;
    app.try_state::<Tray>()
        .ok_or_else(|| {
            tr!(
                "le bac de session n'est pas initialisé",
                "the session tray is not ready"
            )
        })?
        .set_selection(ids.into_iter().filter(|id| is_safe_id(id)).collect());
    Ok(())
}

/// Tells the tray which capture is open in the editor with masks not saved yet.
#[tauri::command]
pub fn set_unsaved_capture(
    app: AppHandle,
    webview: Webview,
    id: Option<String>,
) -> Result<(), String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "set_unsaved_capture",
    )?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    *tray.unsaved() = id.filter(|id| is_safe_id(id));
    Ok(())
}

#[tauri::command]
pub fn clear_tray(app: AppHandle, webview: Webview) -> Result<usize, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "clear_tray")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    tray.clear(&app)
}

/// Encodes raw PNG bytes into the requested export format (`png`, `jpeg`, or `webp`).
pub fn encode_export_bytes(
    png_bytes: &[u8],
    format: &str,
    quality: u8,
) -> Result<(Vec<u8>, &'static str), String> {
    match format.trim().to_ascii_lowercase().as_str() {
        "jpeg" | "jpg" => {
            let decoded =
                image::load_from_memory_with_format(png_bytes, image::ImageFormat::Png)
                    .map_err(|e| tr!("PNG source illisible : {e}", "unreadable source PNG: {e}"))?;
            let rgb = decoded.to_rgb8();
            let mut buf = Vec::new();
            let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(
                &mut buf,
                quality.clamp(60, 100),
            );
            encoder.encode_image(&rgb).map_err(|e| {
                tr!(
                    "encodage JPEG échoué : {e}",
                    "could not encode the JPEG: {e}"
                )
            })?;
            Ok((buf, "jpg"))
        }
        "webp" => {
            let decoded =
                image::load_from_memory_with_format(png_bytes, image::ImageFormat::Png)
                    .map_err(|e| tr!("PNG source illisible : {e}", "unreadable source PNG: {e}"))?;
            let rgba = decoded.to_rgba8();
            let mut buf = Vec::new();
            let encoder = image::codecs::webp::WebPEncoder::new_lossless(&mut buf);
            encoder
                .encode(
                    rgba.as_raw(),
                    rgba.width(),
                    rgba.height(),
                    image::ExtendedColorType::Rgba8,
                )
                .map_err(|e| {
                    tr!(
                        "encodage WebP échoué : {e}",
                        "could not encode the WebP: {e}"
                    )
                })?;
            Ok((buf, "webp"))
        }
        _ => Ok((png_bytes.to_vec(), "png")),
    }
}

#[tauri::command]
pub fn export_tray_item(
    app: AppHandle,
    webview: Webview,
    id: String,
    format: Option<String>,
    quality: Option<u8>,
) -> Result<ExportResult, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "export_tray_item")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    let item = tray
        .find(&id)
        .ok_or_else(|| tr!("capture `{id}` introuvable", "capture `{id}` not found"))?;

    let (pref_format, pref_quality) = app
        .try_state::<crate::prefs::StudioPrefs>()
        .map(|p| p.export_format_and_quality())
        .unwrap_or_else(|| ("png".to_owned(), 90));

    let chosen_format = format.unwrap_or(pref_format);
    let chosen_quality = quality.unwrap_or(pref_quality);

    let export_dir = app
        .path()
        .picture_dir()
        .or_else(|_| app.path().desktop_dir())
        .map_err(|error| {
            tr!(
                "dossier Images introuvable : {error}",
                "Pictures folder not found: {error}"
            )
        })?
        .join("Cliche");

    fs::create_dir_all(&export_dir).map_err(|error| {
        tr!(
            "impossible de créer le dossier d'export : {error}",
            "could not create the export folder: {error}"
        )
    })?;

    let raw_png = fs::read(&item.path).map_err(|error| {
        tr!(
            "impossible de lire la capture source : {error}",
            "could not read the source capture: {error}"
        )
    })?;
    let (encoded, ext) = if item.is_film() {
        (raw_png, if item.is_video() { "mp4" } else { "gif" })
    } else {
        encode_export_bytes(&raw_png, &chosen_format, chosen_quality)?
    };
    let filename = format!("cliche-{}.{ext}", item.created_at_ms);
    let dest = export_dir.join(&filename);
    disk::replace_file(&dest, &encoded).map_err(|error| {
        tr!(
            "export {ext} échoué : {error}",
            "the {ext} export failed: {error}"
        )
    })?;

    Ok(ExportResult {
        path: dest.to_string_lossy().into_owned(),
        filename,
    })
}

#[tauri::command]
pub fn open_tray_folder(app: AppHandle, webview: Webview) -> Result<(), String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "open_tray_folder")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;

    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg(tray.dir())
            .spawn()
            .map_err(|error| {
                tr!(
                    "impossible d'ouvrir l'Explorateur Windows : {error}",
                    "could not open File Explorer: {error}"
                )
            })?;
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(tray.dir())
            .spawn()
            .map_err(|error| {
                tr!(
                    "impossible d'ouvrir le Finder : {error}",
                    "could not open Finder: {error}"
                )
            })?;
        Ok(())
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(tray.dir())
            .spawn()
            .map_err(|error| {
                tr!(
                    "impossible d'ouvrir le gestionnaire de fichiers : {error}",
                    "could not open the file manager: {error}"
                )
            })?;
        Ok(())
    }
}

/// Opens a GIF or a video of the tray in the application this computer plays it with, or the
/// folder it is in. Never another kind of file: the system runs what it is handed.
#[tauri::command]
pub fn open_tray_film(
    app: AppHandle,
    webview: Webview,
    id: String,
    folder: bool,
) -> Result<(), String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "open_tray_film")?;
    let film = app
        .try_state::<Tray>()
        .ok_or_else(|| {
            tr!(
                "le bac de session n'est pas initialisé",
                "the session tray is not ready"
            )
        })?
        .find(&id)
        .filter(TrayItem::is_film)
        .map(|item| PathBuf::from(item.path))
        .ok_or_else(|| {
            tr!(
                "ce fichier n'est plus dans le bac",
                "this file is no longer in the tray"
            )
        })?;
    if !film.is_file() {
        return Err(tr!(
            "ce fichier n'est plus sur le disque",
            "this file is no longer on the disk"
        ));
    }
    let target = match film.parent() {
        Some(parent) if folder => parent,
        _ => film.as_path(),
    };

    #[cfg(windows)]
    let spawned = {
        use std::os::windows::process::CommandExt;
        // Quoted by hand: Explorer cuts an unquoted path at its first comma, and a
        // Windows path cannot hold a quote.
        std::process::Command::new("explorer.exe")
            .raw_arg(format!("\"{}\"", target.display()))
            .spawn()
    };
    #[cfg(target_os = "macos")]
    let spawned = std::process::Command::new("open").arg(target).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let spawned = std::process::Command::new("xdg-open").arg(target).spawn();

    spawned.map(|_| ()).map_err(|error| {
        tr!(
            "impossible d'ouvrir ce fichier : {error}",
            "could not open this file: {error}"
        )
    })
}

/// Opens the official Cliché Studio GitHub repository (`https://github.com/thierryvm/cliche`)
/// in the system's default web browser. URL is hardcoded on purpose (zero arbitrary-URL surface).
#[tauri::command]
pub fn open_project_repo(webview: Webview) -> Result<(), String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "open_project_repo")?;
    const REPO_URL: &str = "https://github.com/thierryvm/cliche";

    #[cfg(windows)]
    {
        // Explorer hands a web address to the default browser.
        std::process::Command::new("explorer.exe")
            .arg(REPO_URL)
            .spawn()
            .map_err(|error| {
                tr!(
                    "impossible d'ouvrir le navigateur : {error}",
                    "could not open the browser: {error}"
                )
            })?;
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(REPO_URL)
            .spawn()
            .map_err(|error| {
                tr!(
                    "impossible d'ouvrir le navigateur : {error}",
                    "could not open the browser: {error}"
                )
            })?;
        Ok(())
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(REPO_URL)
            .spawn()
            .map_err(|error| {
                tr!(
                    "impossible d'ouvrir le navigateur : {error}",
                    "could not open the browser: {error}"
                )
            })?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_id_rejects_traversal_and_empty() {
        assert!(is_safe_id("cap-1733587200-1"));
        assert!(is_safe_id("abc_123"));
        assert!(!is_safe_id(""));
        assert!(!is_safe_id("../secret"));
        assert!(!is_safe_id("a/b"));
        assert!(!is_safe_id("a\\b"));
        assert!(!is_safe_id("cap.png"));
    }

    /// A tray in a folder of its own, removed when the test ends.
    pub(super) struct Folder(pub(super) PathBuf);

    impl Folder {
        pub(super) fn new(name: &str) -> Self {
            let dir =
                std::env::temp_dir().join(format!("cliche-tray-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).expect("test folder");
            Self(dir)
        }

        fn put(&self, name: &str) -> PathBuf {
            let path = self.0.join(name);
            fs::write(&path, b"picture").expect("test file");
            path
        }

        /// A tray listing these captures, newest first.
        pub(super) fn tray(&self, ids: &[&str]) -> Tray {
            let items: Vec<TrayItem> = ids
                .iter()
                .map(|id| listed(id, &self.put(&format!("{id}.png"))))
                .collect();
            save_index(&self.0, &items);
            Tray::open_in(self.0.clone()).expect("tray opens")
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn listed(id: &str, path: &Path) -> TrayItem {
        TrayItem {
            id: id.to_owned(),
            filename: format!("{id}.png"),
            path: path.to_string_lossy().into_owned(),
            width: 1,
            height: 1,
            bytes: 7,
            created_at_ms: 1,
            source: "region".to_owned(),
            label: "Zone".to_owned(),
            revision: 1,
        }
    }

    #[test]
    fn clearing_the_tray_never_touches_a_file_cliche_did_not_make() {
        let folder = Folder::new("foreign");
        let mine = [
            folder.put("photo-mariage.png"),
            folder.put("cap-vacances.png"),
            folder.put("cap-2026-plage.png"),
            folder.put("cliche-rec-1766600000000.gif"),
        ];
        let forgotten = folder.put("cap-1700000000000-9.png");
        let tray = folder.tray(&["cap-1766600000000-2", "cap-1766600000000-1"]);

        assert_eq!(tray.clear_files(), (3, 0));
        for path in &mine {
            assert!(path.is_file(), "{} was deleted", path.display());
        }
        assert!(
            !forgotten.exists(),
            "a capture outside the tray must go too"
        );
        assert!(tray.snapshot().items.is_empty());
    }

    #[test]
    fn a_gif_is_listed_like_a_capture_and_stays_on_the_disk() {
        let folder = Folder::new("gif");
        let older = folder.put("cliche-rec-1766600000000.gif");
        let path = folder.0.join("cliche-rec-1766600000001.gif");
        let pictures = [RgbaImage::from_pixel(4, 3, Rgba([200, 0, 0, 255]))];
        crate::recorder::encode_animated_gif(&pictures, 100, &path).expect("a GIF");
        let tray = folder.tray(&["cap-1766600000000-7"]);
        tray.list_film(&path, 4, 3, 7, "GIF animé (1 s)")
            .expect("listed");

        // Read again from the disk, as at the next start.
        let tray = Tray::open_in(folder.0.clone()).expect("tray opens");
        let newest = tray.snapshot().items[0].clone();
        assert!(newest.is_gif());
        assert_eq!(tray.sequence.load(Ordering::Relaxed), 7);
        assert_eq!(tray.batch_paths(BatchScope::Everything).0.len(), 2);
        let still = first_picture(&fs::read(&path).expect("reads")).expect("decodes");
        assert_eq!((still.width(), still.height()), (4, 3));

        assert_eq!(tray.clear_files(), (1, 0));
        assert!(tray.snapshot().items.is_empty());
        assert!(path.is_file() && older.is_file(), "no GIF leaves the disk");
    }

    #[test]
    fn a_gif_kept_in_its_own_folder_is_found_again_and_nothing_else_is() {
        let folder = Folder::new("gif-captures");
        let apart = Folder::new("gif-apart");
        let path = apart.put("cliche-rec-1766600000001.gif");
        let tray = folder.tray(&["cap-1766600000000-1"]);
        tray.list_film(&path, 4, 3, 7, "GIF").expect("listed");

        let tray = Tray::open_in(folder.0.clone()).expect("tray opens");
        let newest = tray.snapshot().items[0].clone();
        assert_eq!(newest.filename, "cliche-rec-1766600000001.gif");
        assert_eq!(Path::new(&newest.path), path);

        // An index edited by hand must not put other files under the bin of a card.
        let photo = apart.put("photo.gif").to_string_lossy().into_owned();
        for id in ["photo", "cliche-rec-", "cliche-rec-1766600000001"] {
            assert_eq!(locate(&folder.0, id, &photo), None);
        }
        assert_eq!(locate(&folder.0, "cap-1-1", "../cap-1-1.png"), None);

        assert_eq!(tray.clear_files(), (1, 0));
        assert!(path.is_file() && Path::new(&photo).is_file());
    }

    #[test]
    fn the_whole_tray_is_pasted_in_the_order_it_was_taken() {
        let folder = Folder::new("order");
        // The tray lists the newest first.
        let tray = folder.tray(&["cap-1766600000000-2", "cap-1766600000000-1"]);
        let names: Vec<_> = tray
            .batch_paths(BatchScope::Everything)
            .0
            .iter()
            .filter_map(|path| path.file_name().map(|name| name.to_owned()))
            .collect();
        assert_eq!(
            names,
            ["cap-1766600000000-1.png", "cap-1766600000000-2.png"]
        );
    }

    #[test]
    fn a_folder_where_nothing_can_be_written_is_refused() {
        let folder = Folder::new("writable");
        assert!(check_writable(&folder.0).is_ok());
        assert_eq!(fs::read_dir(&folder.0).expect("lists").count(), 0);
        assert!(check_writable(&folder.0.join("absent")).is_err());
    }

    #[test]
    fn a_capture_that_refuses_to_go_is_reported() {
        let folder = Folder::new("refused");
        let tray = folder.tray(&["cap-1766600000000-1"]);
        // A folder where the file was: `remove_file` refuses it on every system.
        fs::remove_file(folder.0.join("cap-1766600000000-1.png")).expect("test file");
        fs::create_dir(folder.0.join("cap-1766600000000-1.png")).expect("test folder");

        assert_eq!(tray.clear_files(), (0, 1));
        assert_eq!(tray.snapshot().items.len(), 1, "it must stay listed");
    }

    #[test]
    fn the_capture_past_the_limit_leaves_the_tray_but_not_the_disk() {
        let folder = Folder::new("limit");
        let mut items = Vec::new();
        for number in 0..=MAX_TRAY_ITEMS {
            let id = format!("cap-1766600000000-{number}");
            let path = folder.put(&format!("{id}.png"));
            show_newest_first(&mut items, listed(&id, &path));
        }

        assert_eq!(items.len(), MAX_TRAY_ITEMS);
        assert!(items.iter().all(|item| item.id != "cap-1766600000000-0"));
        assert!(folder.0.join("cap-1766600000000-0.png").is_file());
    }

    #[test]
    fn the_batch_shortcut_copies_what_is_ticked() {
        let folder = Folder::new("batch");
        let tray = folder.tray(&["cap-3-3", "cap-2-2", "cap-1-1"]);
        let names = |scope| -> Vec<String> {
            tray.batch_paths(scope)
                .0
                .iter()
                .filter_map(|path| Some(path.file_name()?.to_str()?.to_owned()))
                .collect()
        };

        // Nothing ticked: what a former session left stays where it is.
        assert!(names(BatchScope::Selection).is_empty());
        tray.series().add("cap-2-2");
        assert_eq!(names(BatchScope::Selection), ["cap-2-2.png"]);
        assert_eq!(tray.snapshot().batch, ["cap-2-2"]);

        tray.set_selection(vec!["cap-1-1".to_owned(), "cap-3-3".to_owned()]);
        assert_eq!(names(BatchScope::Selection), ["cap-1-1.png", "cap-3-3.png"]);
        assert_eq!(names(BatchScope::Everything).len(), 3);

        // Every ticked capture is gone: the series, not an empty clipboard.
        tray.set_selection(vec!["cap-9-9".to_owned()]);
        assert_eq!(names(BatchScope::Selection), ["cap-2-2.png"]);
    }

    #[test]
    fn a_capture_being_masked_never_leaves_with_the_batch() {
        let folder = Folder::new("unsaved");
        let tray = folder.tray(&["cap-3-3", "cap-2-2", "cap-1-1"]);
        *tray.unsaved() = Some("cap-2-2".to_owned());
        for id in ["cap-1-1", "cap-2-2", "cap-3-3"] {
            tray.series().add(id);
        }

        for scope in [BatchScope::Selection, BatchScope::Everything] {
            let (paths, left_out) = tray.batch_paths(scope);
            assert!(left_out);
            assert_eq!(paths.len(), 2);
            assert!(paths.iter().all(|path| !path.ends_with("cap-2-2.png")));
        }

        // Ticked alone, it must not turn into the series.
        tray.set_selection(vec!["cap-2-2".to_owned()]);
        assert_eq!(tray.batch_paths(BatchScope::Selection), (Vec::new(), true));

        *tray.unsaved() = None;
        assert_eq!(tray.batch_paths(BatchScope::Selection).0.len(), 1);
    }

    #[test]
    fn sharing_takes_exactly_what_was_chosen_or_nothing() {
        let folder = Folder::new("share");
        let tray = folder.tray(&["cap-3-3", "cap-2-2", "cap-1-1"]);
        let ids =
            |wanted: &[&str]| -> Vec<String> { wanted.iter().map(|id| (*id).to_owned()).collect() };

        let paths = tray
            .shareable_paths(&ids(&["cap-1-1", "cap-3-3"]))
            .expect("both are there");
        assert!(paths[0].ends_with("cap-1-1.png") && paths[1].ends_with("cap-3-3.png"));

        // Its file still shows what the masks cover.
        *tray.unsaved() = Some("cap-2-2".to_owned());
        assert!(tray.shareable_paths(&ids(&["cap-1-1", "cap-2-2"])).is_err());
        assert!(tray.shareable_paths(&ids(&["cap-1-1"])).is_ok());

        assert!(tray.shareable_paths(&[]).is_err());
        assert!(tray.shareable_paths(&ids(&["cap-1-1", "cap-9-9"])).is_err());
        assert!(tray.shareable_paths(&ids(&["../cap-1-1"])).is_err());
    }

    #[test]
    fn parse_asset_path_handles_query_strings_and_rejects_traversal() {
        assert_eq!(
            parse_asset_path("/tray/cap-1-2.png?v=3"),
            Some(("tray", "cap-1-2"))
        );
        assert_eq!(
            parse_asset_path("/pin/cap-1-2.png"),
            Some(("pin", "cap-1-2"))
        );
        assert_eq!(parse_asset_path("/tray/../etc.png"), None);
        assert_eq!(parse_asset_path("/frame/1.bmp"), None);
    }

    #[test]
    fn build_hdrop_bytes_produces_valid_utf16_dropfiles_structure() {
        let paths = vec![
            PathBuf::from("C:\\tmp\\a.png"),
            PathBuf::from("C:\\tmp\\b.png"),
        ];
        let bytes = build_hdrop_bytes(&paths).expect("valid hdrop payload");
        // Header: pFiles=20, pt=(0,0), fNC=0, fWide=1
        assert_eq!(u32::from_le_bytes(bytes[0..4].try_into().unwrap()), 20);
        assert_eq!(i32::from_le_bytes(bytes[16..20].try_into().unwrap()), 1);

        let units: Vec<u16> = bytes[20..]
            .as_chunks::<2>()
            .0
            .iter()
            .map(|&pair| u16::from_le_bytes(pair))
            .collect();
        let mut expected: Vec<u16> = "C:\\tmp\\a.png".encode_utf16().collect();
        expected.push(0);
        expected.extend("C:\\tmp\\b.png".encode_utf16());
        expected.push(0);
        expected.push(0);
        assert_eq!(units, expected);
    }

    #[test]
    fn build_hdrop_bytes_refuses_empty_list() {
        assert!(build_hdrop_bytes(&[]).is_err());
    }

    #[test]
    fn stitch_frames_combines_vertical_and_grid_cleanly() {
        let a = Frame::new(100, 60, vec![255; 100 * 60 * 4]).unwrap();
        let b = Frame::new(120, 80, vec![128; 120 * 80 * 4]).unwrap();

        let vertical = stitch_frames(&[a, b], StitchLayout::Vertical).unwrap();
        assert_eq!(vertical.width(), 120 + 48);
        assert_eq!(vertical.height(), 24 + 34 + 60 + 20 + 34 + 80 + 24);

        let a2 = Frame::new(100, 60, vec![255; 100 * 60 * 4]).unwrap();
        let b2 = Frame::new(120, 80, vec![128; 120 * 80 * 4]).unwrap();
        let grid = stitch_frames(&[a2, b2], StitchLayout::Grid).unwrap();
        assert_eq!(grid.width(), 24 + 100 + 20 + 120 + 24);
        assert_eq!(grid.height(), 24 + 34 + 80 + 24);
    }

    #[test]
    fn validate_import_png_accepts_valid_png_and_rejects_invalid_payloads() {
        assert!(validate_import_png(&[]).is_err());
        assert!(validate_import_png(b"not a png").is_err());
        let frame = Frame::new(8, 6, vec![200; 8 * 6 * 4]).unwrap();
        let png = capture::encode_png(&frame).unwrap();
        let decoded = validate_import_png(&png).expect("valid PNG should pass");
        assert_eq!((decoded.width(), decoded.height()), (8, 6));
    }

    #[test]
    fn encode_export_bytes_produces_png_jpeg_and_webp() {
        let frame = Frame::new(16, 12, vec![180; 16 * 12 * 4]).unwrap();
        let png = capture::encode_png(&frame).unwrap();

        let (p_bytes, p_ext) = encode_export_bytes(&png, "png", 90).unwrap();
        assert_eq!(p_ext, "png");
        assert!(p_bytes.starts_with(b"\x89PNG"));

        let (j_bytes, j_ext) = encode_export_bytes(&png, "jpeg", 85).unwrap();
        assert_eq!(j_ext, "jpg");
        assert!(j_bytes.starts_with(&[0xFF, 0xD8]));

        let (w_bytes, w_ext) = encode_export_bytes(&png, "webp", 90).unwrap();
        assert_eq!(w_ext, "webp");
        assert!(w_bytes.starts_with(b"RIFF") && &w_bytes[8..12] == b"WEBP");
    }
}
