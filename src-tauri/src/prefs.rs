//! Studio preferences, custom save folder, multi-monitor selection, theme
//! preference, extra editable global shortcuts (full-screen capture & batch
//! CF_HDROP copy), and native Windows folder picker dialog.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Manager, Webview};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

use crate::disk;
use crate::film_zone::FilmZone;
use crate::ipc;
use crate::language;
use crate::launch;
use crate::notice;
use crate::packaged;
use crate::shortcut;
use crate::shortcuts::Combination;
use crate::systray;
use crate::tray::{self, Tray};
use crate::updater;
use crate::video::Quality;

pub(crate) const PREFS_FILE: &str = "studio-prefs.tsv";

pub const EXTRA_FULLSCREEN_ID: &str = "capture-fullscreen";
pub const EXTRA_BATCH_COPY_ID: &str = "copy-batch";
pub const EXTRA_VIDEO_ID: &str = "record-video";

/// The extra shortcuts this system has: videos are for Windows only.
const EXTRA_IDS: &[&str] = if cfg!(windows) {
    &[EXTRA_FULLSCREEN_ID, EXTRA_BATCH_COPY_ID, EXTRA_VIDEO_ID]
} else {
    &[EXTRA_FULLSCREEN_ID, EXTRA_BATCH_COPY_ID]
};

pub const DEFAULT_FULLSCREEN_ACCEL: &str = "Ctrl+Shift+Digit3";
pub const DEFAULT_BATCH_COPY_ACCEL: &str = "Ctrl+Shift+Digit4";
pub const DEFAULT_VIDEO_ACCEL: &str = "Ctrl+Shift+Digit5";

/// Status of one extra editable global shortcut.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtraShortcutState {
    pub id: String,
    pub label: String,
    pub accelerator: String,
    pub keys: Vec<String>,
    pub registered: bool,
    pub error: Option<String>,
}

/// Snapshot of all Studio preferences handed to the main window.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioPrefsSnapshot {
    pub theme: String,
    /// `system`, `fr` or `en`.
    pub language: String,
    /// What it comes to: `fr` or `en`.
    pub interface_language: String,
    pub custom_save_dir: Option<String>,
    pub effective_save_dir: String,
    /// The chosen folder, when it could not be opened at this start.
    pub missing_save_dir: Option<String>,
    /// Whether « Enregistrer » makes a video, and of which quality.
    pub film_video: bool,
    pub video_quality: Quality,
    /// A folder of their own for the GIFs, or `None` when they go with the captures.
    pub gif_save_dir: Option<String>,
    /// The same for the videos.
    pub video_save_dir: Option<String>,
    pub open_editor_after_capture: bool,
    pub auto_check_updates: bool,
    pub minimize_to_tray: bool,
    /// Whether Windows may keep fresh captures in its clipboard history (Win+V).
    pub keep_in_clipboard_history: bool,
    pub launch_at_startup: bool,
    pub export_format: String,
    pub export_quality: u8,
    pub selected_monitor_id: Option<u32>,
    pub extra_shortcuts: Vec<ExtraShortcutState>,
    pub editor_shortcuts: BTreeMap<String, String>,
    /// `true` in the Microsoft Store edition, where the Store delivers updates.
    pub managed_by_store: bool,
    /// Version whose news were dismissed. `None` after an update from a version
    /// that did not keep track (0.6.7 or older).
    pub last_seen_version: Option<String>,
}

#[derive(Debug, Clone)]
struct PersistedPrefs {
    theme: String,
    language: String,
    custom_save_dir: Option<String>,
    open_editor_after_capture: bool,
    auto_check_updates: bool,
    minimize_to_tray: bool,
    keep_in_clipboard_history: bool,
    launch_at_startup: bool,
    export_format: String,
    export_quality: u8,
    selected_monitor_id: Option<u32>,
    fullscreen_accel: String,
    batch_accel: String,
    video_accel: String,
    film_video: bool,
    video_quality: Quality,
    editor_shortcuts: BTreeMap<String, String>,
    last_seen_version: Option<String>,
    /// The last zone filmed, proposed again next time.
    film_zone: Option<FilmZone>,
    gif_save_dir: Option<String>,
    video_save_dir: Option<String>,
    /// Store edition: what was answered about the GitHub one (see `github_edition.rs`).
    github_edition_imported: bool,
    github_edition_dismissed: bool,
}

impl PersistedPrefs {
    /// The combination of an extra shortcut.
    fn accel(&self, id: &str) -> &String {
        match id {
            EXTRA_FULLSCREEN_ID => &self.fullscreen_accel,
            EXTRA_VIDEO_ID => &self.video_accel,
            _ => &self.batch_accel,
        }
    }

    fn set_accel(&mut self, id: &str, accelerator: String) {
        match id {
            EXTRA_FULLSCREEN_ID => self.fullscreen_accel = accelerator,
            EXTRA_VIDEO_ID => self.video_accel = accelerator,
            _ => self.batch_accel = accelerator,
        }
    }
}

impl Default for PersistedPrefs {
    fn default() -> Self {
        Self {
            theme: "system".to_owned(),
            // Cliche spoke French only: an installation that never chose stays in French.
            language: "fr".to_owned(),
            custom_save_dir: None,
            open_editor_after_capture: false,
            auto_check_updates: true,
            minimize_to_tray: true,
            keep_in_clipboard_history: false,
            launch_at_startup: false,
            export_format: "png".to_owned(),
            export_quality: 90,
            selected_monitor_id: None,
            fullscreen_accel: DEFAULT_FULLSCREEN_ACCEL.to_owned(),
            batch_accel: DEFAULT_BATCH_COPY_ACCEL.to_owned(),
            video_accel: DEFAULT_VIDEO_ACCEL.to_owned(),
            film_video: false,
            video_quality: Quality::default(),
            editor_shortcuts: default_editor_shortcuts(),
            last_seen_version: None,
            film_zone: None,
            gif_save_dir: None,
            video_save_dir: None,
            github_edition_imported: false,
            github_edition_dismissed: false,
        }
    }
}

pub const DEFAULT_EDITOR_SHORTCUTS: [(&str, &str); 16] = [
    ("select", "V"),
    ("arrow", "A"),
    ("line", "L"),
    ("rect", "R"),
    ("ellipse", "O"),
    ("pen", "P"),
    ("highlighter", "H"),
    ("text", "T"),
    ("step", "N"),
    ("blur", "B"),
    ("spotlight", "S"),
    ("magnifier", "M"),
    ("eyedropper", "I"),
    ("ruler", "D"),
    ("eraser", "E"),
    ("crop", "C"),
];

pub fn default_editor_shortcuts() -> BTreeMap<String, String> {
    DEFAULT_EDITOR_SHORTCUTS
        .iter()
        .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
        .collect()
}

/// The tool as the editor's buttons call it: a message must not show the identifier.
fn editor_tool_name(id: &str) -> String {
    match id {
        "select" => tr!("Déplacer", "Move"),
        "arrow" => tr!("Flèche", "Arrow"),
        "line" => tr!("Ligne", "Line"),
        "rect" => tr!("Rectangle", "Rectangle"),
        "ellipse" => tr!("Cercle", "Circle"),
        "pen" => tr!("Stylet", "Pen"),
        "highlighter" => tr!("Surligner", "Highlight"),
        "text" => tr!("Texte", "Text"),
        "step" => tr!("Étape", "Step"),
        "blur" => tr!("Masquer", "Mask"),
        "spotlight" => tr!("Projecteur", "Spotlight"),
        "magnifier" => tr!("Loupe", "Magnifier"),
        "eyedropper" => tr!("Pipette", "Color picker"),
        "ruler" => tr!("Règle", "Ruler"),
        "eraser" => tr!("Gomme", "Eraser"),
        "crop" => tr!("Recadrer", "Crop"),
        other => other.to_owned(),
    }
}

pub fn validate_editor_key(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().to_ascii_uppercase();
    let mut chars = trimmed.chars();
    let Some(ch) = chars.next() else {
        return Err(tr!("Touche vide.", "Empty key."));
    };
    if chars.next().is_some() {
        return Err(
            tr!("Utilisez une seule lettre (A–Z) ou un chiffre (1–9) sans modificateur pour éviter tout conflit système (Windows/macOS/Linux).", "Use a single letter (A–Z) or digit (1–9) without a modifier, to avoid any conflict with the system (Windows/macOS/Linux)."),
        );
    }
    if ch == '0' {
        return Err(tr!(
            "La touche « 0 » est réservée au zoom (Ajuster à la fenêtre).",
            "The “0” key is reserved for zoom (Fit to window)."
        ));
    }
    if !ch.is_ascii_uppercase() && !matches!(ch, '1'..='9') {
        return Err(tr!(
            "Seules les lettres A–Z et les chiffres 1–9 sont autorisés dans l'éditeur.",
            "Only the letters A–Z and the digits 1–9 can be used in the editor."
        ));
    }
    Ok(ch.to_string())
}

/// A combination as it is written in a message.
fn spoken_keys(keys: &[String]) -> String {
    let caps: Vec<&str> = keys.iter().map(|key| language::key_cap(key)).collect();
    caps.join(" + ")
}

/// Managed runtime state for Studio preferences and extra global shortcuts.
pub struct StudioPrefs {
    config_path: PathBuf,
    default_tray_dir: PathBuf,
    inner: Mutex<PrefsInner>,
}

struct PrefsInner {
    persisted: PersistedPrefs,
    missing_save_dir: Option<String>,
    /// What the system answered for each extra shortcut it was asked for.
    extras: BTreeMap<&'static str, Held>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
struct Held {
    registered: bool,
    error: Option<String>,
}

fn extra_name(id: &str) -> String {
    match id {
        EXTRA_FULLSCREEN_ID => tr!("Capturer tout l'écran", "Capture the full screen"),
        EXTRA_VIDEO_ID => tr!(
            "Filmer une zone en vidéo, puis arrêter",
            "Record a region as a video, then stop"
        ),
        _ => tr!(
            "Copier le lot : vues cochées, sinon les nouvelles",
            "Copy batch: selected captures, or the new ones"
        ),
    }
}

const MODS_TABLE: [(Modifiers, &str, &str); 4] = [
    (Modifiers::CONTROL, "Ctrl", "Ctrl"),
    (Modifiers::SHIFT, "Shift", "Maj"),
    (Modifiers::ALT, "Alt", "Alt"),
    (Modifiers::SUPER, "Super", "Windows"),
];

fn key_cap_flexible(code: Code) -> Option<String> {
    let name = code.to_string();
    for prefix in ["Digit", "Key"] {
        if let Some(rest) = name.strip_prefix(prefix) {
            let mut chars = rest.chars();
            return match (chars.next(), chars.next()) {
                (Some(single), None) if single.is_ascii_alphanumeric() => Some(single.to_string()),
                _ => None,
            };
        }
    }

    let is_fn =
        name.starts_with('F') && name.len() > 1 && name[1..].chars().all(|ch| ch.is_ascii_digit());

    match name.as_str() {
        "PrintScreen" => Some("Imp. écran".to_owned()),
        "Insert" => Some("Inser".to_owned()),
        "Pause" => Some("Pause".to_owned()),
        "ScrollLock" => Some("Arrêt déf.".to_owned()),
        _ if is_fn => Some(name),
        _ => None,
    }
}

fn is_standalone_allowed(code: Code) -> bool {
    let name = code.to_string();
    name == "PrintScreen"
        || (name.starts_with('F')
            && name.len() > 1
            && name[1..].chars().all(|ch| ch.is_ascii_digit()))
}

/// Validates and canonicalises a shortcut string for Studio actions.
/// Unlike the strict single-key guard on letters/digits, dedicated keys
/// (`PrintScreen` and `F1`–`F24`) are also allowed standalone.
pub fn accept_flexible(input: &str) -> Result<Combination, String> {
    let shortcut = Shortcut::from_str(input).map_err(|error| {
        tr!(
            "`{input}` n'est pas une combinaison valide : {error}",
            "`{input}` is not a valid combination: {error}"
        )
    })?;

    if shortcut.mods.is_empty() && !is_standalone_allowed(shortcut.key) {
        return Err(tr!(
            "Ajoutez un modificateur (Ctrl, Maj, Alt, Windows), ou utilisez Imp. écran / F1–F12.",
            "Add a modifier (Ctrl, Shift, Alt, Windows), or use Print Screen / F1–F12."
        ));
    }

    let known = MODS_TABLE
        .iter()
        .fold(Modifiers::empty(), |all, (m, _, _)| all | *m);
    if !shortcut.mods.difference(known).is_empty() {
        return Err(tr!(
            "Modificateur non pris en charge.",
            "This modifier is not supported."
        ));
    }

    let Some(cap) = key_cap_flexible(shortcut.key) else {
        return Err(tr!(
            "La touche `{}` ne peut pas servir de raccourci.",
            "The `{}` key cannot be used as a shortcut.",
            shortcut.key
        ));
    };

    let mut accelerator = String::new();
    let mut keys = Vec::new();
    for (modifier, token, label) in MODS_TABLE {
        if shortcut.mods.contains(modifier) {
            accelerator.push_str(token);
            accelerator.push('+');
            keys.push(label.to_owned());
        }
    }
    accelerator.push_str(&shortcut.key.to_string());
    keys.push(cap);

    Ok(Combination { accelerator, keys })
}

fn parse_prefs(text: &str) -> PersistedPrefs {
    let mut prefs = PersistedPrefs::default();
    for line in text.lines() {
        let Some((key, value)) = line.split_once('\t') else {
            continue;
        };
        let value = value.trim();
        match key.trim() {
            "theme" if matches!(value, "system" | "dark" | "light") => {
                prefs.theme = value.to_owned();
            }
            "language" if matches!(value, "system" | "fr" | "en") => {
                prefs.language = value.to_owned();
            }
            "custom_save_dir" if !value.is_empty() => {
                prefs.custom_save_dir = Some(value.to_owned());
            }
            "open_editor_after_capture" => {
                prefs.open_editor_after_capture = value == "true";
            }
            "github_edition_imported" => {
                prefs.github_edition_imported = value == "true";
            }
            "github_edition_dismissed" => {
                prefs.github_edition_dismissed = value == "true";
            }
            "auto_check_updates" => {
                prefs.auto_check_updates = value != "false";
            }
            "minimize_to_tray" => {
                prefs.minimize_to_tray = value != "false";
            }
            "keep_in_clipboard_history" => {
                prefs.keep_in_clipboard_history = value == "true";
            }
            "launch_at_startup" => {
                prefs.launch_at_startup = value == "true";
            }
            "export_format" if matches!(value, "png" | "webp" | "jpeg") => {
                prefs.export_format = value.to_owned();
            }
            "export_quality" => {
                if let Ok(q) = value.parse::<u8>() {
                    prefs.export_quality = q.clamp(60, 100);
                }
            }
            "selected_monitor_id" => {
                prefs.selected_monitor_id = value.parse::<u32>().ok();
            }
            "fullscreen_accel" if accept_flexible(value).is_ok() => {
                prefs.fullscreen_accel = value.to_owned();
            }
            "batch_accel" if accept_flexible(value).is_ok() => {
                prefs.batch_accel = value.to_owned();
            }
            "video_accel" if accept_flexible(value).is_ok() => {
                prefs.video_accel = value.to_owned();
            }
            "film_video" => {
                prefs.film_video = value == "true";
            }
            "video_quality" => {
                prefs.video_quality = Quality::from_code(value).unwrap_or_default();
            }
            "last_seen_version" if updater::parse_semver(value).is_some() => {
                prefs.last_seen_version = Some(value.to_owned());
            }
            "gif_save_dir" if !value.is_empty() => {
                prefs.gif_save_dir = Some(value.to_owned());
            }
            "video_save_dir" if !value.is_empty() => {
                prefs.video_save_dir = Some(value.to_owned());
            }
            "film_zone" => {
                prefs.film_zone = FilmZone::from_pref(value);
            }
            other if other.starts_with("editor_key:") => {
                let tool = &other["editor_key:".len()..];
                if DEFAULT_EDITOR_SHORTCUTS.iter().any(|(t, _)| *t == tool) {
                    if let Ok(key) = validate_editor_key(value) {
                        prefs.editor_shortcuts.insert(tool.to_owned(), key);
                    }
                }
            }
            _ => {}
        }
    }
    prefs
}

fn render_prefs(prefs: &PersistedPrefs) -> String {
    let mut lines = vec![
        format!("theme\t{}", prefs.theme),
        format!("language\t{}", prefs.language),
        format!(
            "open_editor_after_capture\t{}",
            if prefs.open_editor_after_capture {
                "true"
            } else {
                "false"
            }
        ),
        format!(
            "auto_check_updates\t{}",
            if prefs.auto_check_updates {
                "true"
            } else {
                "false"
            }
        ),
        format!(
            "minimize_to_tray\t{}",
            if prefs.minimize_to_tray {
                "true"
            } else {
                "false"
            }
        ),
        format!(
            "keep_in_clipboard_history\t{}",
            prefs.keep_in_clipboard_history
        ),
        format!(
            "launch_at_startup\t{}",
            if prefs.launch_at_startup {
                "true"
            } else {
                "false"
            }
        ),
        format!("export_format\t{}", prefs.export_format),
        format!("export_quality\t{}", prefs.export_quality),
        format!("fullscreen_accel\t{}", prefs.fullscreen_accel),
        format!("batch_accel\t{}", prefs.batch_accel),
        format!("video_accel\t{}", prefs.video_accel),
        format!("film_video\t{}", prefs.film_video),
        format!("video_quality\t{}", prefs.video_quality.code()),
    ];
    if let Some(dir) = &prefs.custom_save_dir {
        lines.push(format!(
            "custom_save_dir\t{}",
            dir.replace(['\t', '\r', '\n'], "")
        ));
    }
    if let Some(id) = prefs.selected_monitor_id {
        lines.push(format!("selected_monitor_id\t{id}"));
    }
    if let Some(version) = &prefs.last_seen_version {
        lines.push(format!("last_seen_version\t{version}"));
    }
    for (key, dir) in [
        ("gif_save_dir", &prefs.gif_save_dir),
        ("video_save_dir", &prefs.video_save_dir),
    ] {
        if let Some(dir) = dir {
            lines.push(format!("{key}\t{}", dir.replace(['\t', '\n', '\r'], " ")));
        }
    }
    if let Some(zone) = prefs.film_zone {
        lines.push(format!("film_zone\t{}", zone.to_pref()));
    }
    // Nothing to say outside the Store edition, where these never change.
    if prefs.github_edition_imported {
        lines.push("github_edition_imported\ttrue".to_owned());
    }
    if prefs.github_edition_dismissed {
        lines.push("github_edition_dismissed\ttrue".to_owned());
    }
    for (tool, key) in &prefs.editor_shortcuts {
        lines.push(format!("editor_key:{tool}\t{key}"));
    }
    lines.join("\n") + "\n"
}

impl StudioPrefs {
    /// Reads the preferences. Must run BEFORE the session tray is opened: the
    /// tray folder is created on every start, so its absence is what tells a
    /// first start from an update.
    pub fn load(app: &AppHandle, default_tray_dir: PathBuf) -> Self {
        let config_path = app
            .path()
            .app_config_dir()
            .unwrap_or_else(|_| default_tray_dir.clone())
            .join(PREFS_FILE);

        // The captures folder of the Store edition outlives an uninstallation, its
        // preferences do not: there, the file alone tells.
        let first_start =
            !config_path.exists() && (packaged::is_packaged() || !default_tray_dir.exists());
        let mut persisted = fs::read_to_string(&config_path)
            .map(|text| parse_prefs(&text))
            .unwrap_or_default();
        if first_start {
            // Nothing is new to somebody who has just installed Cliche.
            persisted.last_seen_version = Some(updater::CURRENT_VERSION.to_owned());
            persisted.language = "system".to_owned();
        }
        language::apply(&persisted.language);

        let prefs = Self {
            config_path,
            default_tray_dir,
            inner: Mutex::new(PrefsInner {
                persisted,
                missing_save_dir: None,
                extras: BTreeMap::new(),
            }),
        };
        if first_start {
            // Written now, because the next start will find the tray folder and
            // would otherwise take this installation for an updated one.
            let saved = prefs.save_locked(&prefs.lock().persisted);
            if let Err(error) = saved {
                eprintln!("[cliche] prefs: could not record the first start: {error}");
            }
        }
        prefs
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, PrefsInner> {
        self.inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn save_locked(&self, persisted: &PersistedPrefs) -> Result<(), String> {
        if let Some(parent) = self.config_path.parent() {
            fs::create_dir_all(parent).map_err(|error| {
                tr!(
                    "impossible de créer le dossier de config : {error}",
                    "could not create the configuration folder: {error}"
                )
            })?;
        }
        disk::replace_file(&self.config_path, render_prefs(persisted).as_bytes()).map_err(|error| {
            tr!(
                "impossible d'enregistrer les préférences : {error}",
                "could not save the preferences: {error}"
            )
        })
    }

    /// Whether the GitHub edition was taken over, and whether its offer was closed.
    pub fn github_edition_answers(&self) -> (bool, bool) {
        let guard = self.lock();
        (
            guard.persisted.github_edition_imported,
            guard.persisted.github_edition_dismissed,
        )
    }

    pub fn dismiss_github_edition(&self) -> Result<(), String> {
        let mut guard = self.lock();
        guard.persisted.github_edition_dismissed = true;
        self.save_locked(&guard.persisted)
    }

    /// Takes the preferences and the captures of the GitHub edition over: `text` is its
    /// preference file, `its_tray` its default captures folder, `its_data` the folders its
    /// uninstaller can delete. Nothing changes here until every capture is copied.
    pub fn take_over(
        &self,
        app: &AppHandle,
        session: &Tray,
        text: &str,
        its_tray: &Path,
        its_data: &[&Path],
    ) -> Result<(), String> {
        let (mut taken, doomed) = taken_over(parse_prefs(text), its_data);
        let target = match &taken.custom_save_dir {
            Some(folder) => {
                let folder = PathBuf::from(folder);
                tray::usable_folder(&folder)?;
                folder
            }
            None => self.default_tray_dir.clone(),
        };
        // Its default folder is brought along even when it had chosen another one: what
        // was captured before that choice is still there. It comes last: its list names the
        // films of the others.
        for folder in doomed.into_iter().chain([its_tray.to_owned()]) {
            tray::transfer(&folder, &target, tray::Originals::Keep)?;
        }
        let current = session.dir();
        if !paths_same_folder(&current, &target) {
            tray::transfer(&current, &target, tray::Originals::Keep)?;
        }
        if taken.launch_at_startup {
            if let Err(error) = crate::systray::set_os_autostart(true) {
                eprintln!("[cliche] github edition: {error}");
                taken.launch_at_startup = false;
            }
        }

        // Written first: a failure here leaves the tray in the folder the settings name.
        {
            let _guard = self.lock();
            self.save_locked(&taken)?;
        }
        session.switch_dir(app, target)?;
        let old_accels = {
            let mut guard = self.lock();
            language::apply(&taken.language);
            guard.missing_save_dir = None;
            let old = std::mem::replace(&mut guard.persisted, taken);
            EXTRA_IDS
                .iter()
                .map(|id| old.accel(id).clone())
                .collect::<Vec<_>>()
        };
        for accelerator in old_accels {
            // Not held when another application had it first.
            let _ = app.global_shortcut().unregister(accelerator.as_str());
        }
        self.install_extra_shortcuts(app);
        systray::speak(app);
        language::tell_the_veil(app);
        Ok(())
    }

    /// Returns the active save directory (custom if set and valid, else default).
    pub fn effective_save_dir(&self) -> PathBuf {
        let guard = self.lock();
        guard
            .persisted
            .custom_save_dir
            .as_deref()
            .map(PathBuf::from)
            .unwrap_or_else(|| self.default_tray_dir.clone())
    }

    /// The chosen folder could not be opened, on an unplugged drive for instance:
    /// captures go to the default one until the next start, and the screens say so.
    pub fn note_missing_dir(&self, dir: &Path) {
        let mut guard = self.lock();
        if guard.persisted.custom_save_dir.is_some() {
            guard.missing_save_dir = Some(dir.to_string_lossy().into_owned());
        }
    }

    pub fn selected_monitor_id(&self) -> Option<u32> {
        self.lock().persisted.selected_monitor_id
    }

    pub fn video_quality(&self) -> Quality {
        self.lock().persisted.video_quality
    }

    /// The folder chosen for the videos, or for the GIFs, if they have their own.
    pub fn film_save_dir(&self, video: bool) -> Option<PathBuf> {
        let guard = self.lock();
        let dir = if video {
            &guard.persisted.video_save_dir
        } else {
            &guard.persisted.gif_save_dir
        };
        dir.as_ref().map(PathBuf::from)
    }

    pub fn film_zone(&self) -> Option<FilmZone> {
        self.lock().persisted.film_zone
    }

    /// Keeps the zone for next time. A file that cannot be written costs only that.
    pub fn remember_film_zone(&self, zone: FilmZone) {
        let mut guard = self.lock();
        guard.persisted.film_zone = Some(zone);
        if let Err(error) = self.save_locked(&guard.persisted) {
            eprintln!("[cliche] prefs: could not keep the filmed zone: {error}");
        }
    }

    pub fn keep_in_clipboard_history(&self) -> bool {
        self.lock().persisted.keep_in_clipboard_history
    }

    pub fn minimize_to_tray(&self) -> bool {
        self.lock().persisted.minimize_to_tray
    }

    pub fn export_format_and_quality(&self) -> (String, u8) {
        let guard = self.lock();
        (
            guard.persisted.export_format.clone(),
            guard.persisted.export_quality,
        )
    }

    /// Registers the extra global shortcuts after `shortcut::install` has loaded the plugin.
    pub fn install_extra_shortcuts(&self, app: &AppHandle) {
        for &id in EXTRA_IDS {
            let accelerator = self.lock().persisted.accel(id).clone();
            let error = register_extra_handler(app, id, &accelerator).err();
            let held = Held {
                registered: error.is_none(),
                error,
            };
            self.lock().extras.insert(id, held);
        }
    }

    /// Notes that another application holds the shortcut asked for `id`, and
    /// returns what the settings page has to show.
    ///
    /// The lock is given back BEFORE `snapshot`, which takes it again: holding it
    /// across that call used to freeze the application for good.
    fn refuse_extra_shortcut(
        &self,
        id: &'static str,
        still_registered: bool,
        refusal: String,
    ) -> StudioPrefsSnapshot {
        let held = Held {
            registered: still_registered,
            error: Some(refusal),
        };
        self.lock().extras.insert(id, held);
        self.snapshot()
    }

    pub fn snapshot(&self) -> StudioPrefsSnapshot {
        // Asked before the lock: in the Store edition Windows takes its time.
        let startup_task = packaged::startup_task_enabled();
        let guard = self.lock();
        let effective = guard
            .persisted
            .custom_save_dir
            .clone()
            .filter(|_| guard.missing_save_dir.is_none())
            .unwrap_or_else(|| self.default_tray_dir.to_string_lossy().into_owned());

        let extra_shortcuts = EXTRA_IDS
            .iter()
            .map(|&id| {
                let accelerator = guard.persisted.accel(id).clone();
                let held = guard.extras.get(id).cloned().unwrap_or_default();
                ExtraShortcutState {
                    id: id.to_owned(),
                    label: extra_name(id),
                    // Only what `accept_flexible` takes is ever kept.
                    keys: accept_flexible(&accelerator)
                        .map(|combination| combination.keys)
                        .unwrap_or_default(),
                    accelerator,
                    registered: held.registered,
                    error: held.error,
                }
            })
            .collect();

        StudioPrefsSnapshot {
            theme: guard.persisted.theme.clone(),
            language: guard.persisted.language.clone(),
            interface_language: language::current().code().to_owned(),
            custom_save_dir: guard.persisted.custom_save_dir.clone(),
            effective_save_dir: effective,
            missing_save_dir: guard.missing_save_dir.clone(),
            film_video: guard.persisted.film_video,
            video_quality: guard.persisted.video_quality,
            gif_save_dir: guard.persisted.gif_save_dir.clone(),
            video_save_dir: guard.persisted.video_save_dir.clone(),
            open_editor_after_capture: guard.persisted.open_editor_after_capture,
            auto_check_updates: guard.persisted.auto_check_updates,
            minimize_to_tray: guard.persisted.minimize_to_tray,
            keep_in_clipboard_history: guard.persisted.keep_in_clipboard_history,
            launch_at_startup: startup_task.unwrap_or(guard.persisted.launch_at_startup),
            export_format: guard.persisted.export_format.clone(),
            export_quality: guard.persisted.export_quality,
            selected_monitor_id: guard.persisted.selected_monitor_id,
            extra_shortcuts,
            editor_shortcuts: guard.persisted.editor_shortcuts.clone(),
            managed_by_store: packaged::is_packaged(),
            last_seen_version: guard.persisted.last_seen_version.clone(),
        }
    }
}

/// The preferences as the Store edition keeps them, and the folders whose captures have to
/// be copied because they sit in `its_data`, which can go away with the other edition.
fn taken_over(mut prefs: PersistedPrefs, its_data: &[&Path]) -> (PersistedPrefs, Vec<PathBuf>) {
    let mut doomed = Vec::new();
    for folder in [
        &mut prefs.custom_save_dir,
        &mut prefs.gif_save_dir,
        &mut prefs.video_save_dir,
    ] {
        if folder.as_deref().is_some_and(|chosen| {
            its_data
                .iter()
                .any(|data| is_inside(Path::new(chosen), data))
        }) {
            doomed.extend(folder.take().map(PathBuf::from));
        }
    }
    prefs.last_seen_version = Some(updater::CURRENT_VERSION.to_owned());
    prefs.github_edition_imported = true;
    prefs.github_edition_dismissed = false;
    (prefs, doomed)
}

fn is_inside(path: &Path, folder: &Path) -> bool {
    path.ancestors()
        .any(|ancestor| paths_same_folder(ancestor, folder))
}

fn register_extra_handler(app: &AppHandle, id: &str, accelerator: &str) -> Result<(), String> {
    let kind = id.to_owned();
    app.global_shortcut()
        .on_shortcut(accelerator, move |handle, _shortcut, event| {
            if event.state != ShortcutState::Pressed || shortcut::kept_for_the_recorder(handle) {
                return;
            }
            if kind == EXTRA_FULLSCREEN_ID {
                launch::capture_fullscreen_now(handle);
            } else if kind == EXTRA_VIDEO_ID {
                launch::video_shortcut(handle);
            } else if kind == EXTRA_BATCH_COPY_ID {
                if let Err(error) =
                    tray::copy_to_batch_clipboard(handle, tray::BatchScope::Selection)
                {
                    notice::failed(handle, &error);
                }
            }
        })
        .map_err(|error| error.to_string())
}

// ---------------------------------------------------------------------------
// Native Windows 11 Folder Picker (`IFileOpenDialog` + `FOS_PICKFOLDERS`)
// ---------------------------------------------------------------------------

#[cfg(windows)]
fn open_windows_folder_dialog(
    title: &str,
    initial: Option<&Path>,
) -> Result<Option<String>, String> {
    use windows::core::{HSTRING, PWSTR};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{
        FileOpenDialog, IFileOpenDialog, IShellItem, SHCreateItemFromParsingName,
        FOS_FORCEFILESYSTEM, FOS_PICKFOLDERS, SIGDN_FILESYSPATH,
    };

    unsafe {
        let hr_init = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let should_uninit = hr_init.is_ok();

        struct ComGuard(bool);
        impl Drop for ComGuard {
            fn drop(&mut self) {
                if self.0 {
                    unsafe { CoUninitialize() };
                }
            }
        }
        let _guard = ComGuard(should_uninit);

        let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)
            .map_err(|e| {
                tr!(
                    "impossible d'ouvrir le sélecteur de dossier : {e}",
                    "could not open the folder picker: {e}"
                )
            })?;

        let opts = dialog.GetOptions().map_err(|e| {
            tr!(
                "options dialogue illisibles : {e}",
                "could not read the options of the folder picker: {e}"
            )
        })?;
        dialog
            .SetOptions(opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM)
            .map_err(|e| {
                tr!(
                    "configuration dialogue échouée : {e}",
                    "could not set up the folder picker: {e}"
                )
            })?;

        let title = HSTRING::from(title);
        let _ = dialog.SetTitle(&title);

        if let Some(dir) = initial {
            if dir.is_dir() {
                let hpath = HSTRING::from(dir.as_os_str());
                if let Ok(item) = SHCreateItemFromParsingName::<_, _, IShellItem>(&hpath, None) {
                    let _ = dialog.SetFolder(&item);
                }
            }
        }

        match dialog.Show(None) {
            Ok(()) => {
                let item = dialog.GetResult().map_err(|e| {
                    tr!(
                        "lecture du dossier choisi échouée : {e}",
                        "could not read the chosen folder: {e}"
                    )
                })?;
                let raw: PWSTR = item.GetDisplayName(SIGDN_FILESYSPATH).map_err(|e| {
                    tr!(
                        "chemin du dossier illisible : {e}",
                        "unreadable folder path: {e}"
                    )
                })?;
                let chosen = raw.to_string().unwrap_or_default();
                CoTaskMemFree(Some(raw.0 as *const _));
                if chosen.is_empty() {
                    Ok(None)
                } else {
                    Ok(Some(chosen))
                }
            }
            Err(_) => Ok(None), // Cancelled by user
        }
    }
}

#[cfg(target_os = "macos")]
fn open_windows_folder_dialog(
    title: &str,
    initial: Option<&Path>,
) -> Result<Option<String>, String> {
    let script = if let Some(dir) = initial.filter(|p| p.is_dir()) {
        let escaped = dir
            .to_string_lossy()
            .replace('\\', "\\\\")
            .replace('"', "\\\"");
        format!(
            "POSIX path of (choose folder with prompt \"{title}\" default location POSIX file \"{escaped}\")"
        )
    } else {
        format!("POSIX path of (choose folder with prompt \"{title}\")")
    };

    let output = std::process::Command::new("osascript")
        .args(["-e", &script])
        .output()
        .map_err(|error| {
            tr!(
                "impossible d'ouvrir le sélecteur macOS : {error}",
                "could not open the macOS folder picker: {error}"
            )
        })?;

    if !output.status.success() {
        return Ok(None); // User cancelled
    }
    let chosen = String::from_utf8_lossy(&output.stdout).trim().to_owned();
    if chosen.is_empty() {
        Ok(None)
    } else {
        Ok(Some(chosen))
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
fn open_windows_folder_dialog(
    title: &str,
    initial: Option<&Path>,
) -> Result<Option<String>, String> {
    let mut zenity = std::process::Command::new("zenity");
    zenity.args(["--file-selection", "--directory"]);
    zenity.arg(format!("--title={title}"));
    if let Some(dir) = initial.filter(|p| p.is_dir()) {
        zenity.arg(format!("--filename={}/", dir.display()));
    }
    if let Ok(output) = zenity.output() {
        if output.status.success() {
            let chosen = String::from_utf8_lossy(&output.stdout).trim().to_owned();
            return Ok((!chosen.is_empty()).then_some(chosen));
        }
        return Ok(None);
    }

    let start = initial
        .filter(|p| p.is_dir())
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|| ".".to_owned());
    if let Ok(output) = std::process::Command::new("kdialog")
        .args(["--getexistingdirectory", &start])
        .output()
    {
        if output.status.success() {
            let chosen = String::from_utf8_lossy(&output.stdout).trim().to_owned();
            return Ok((!chosen.is_empty()).then_some(chosen));
        }
        return Ok(None);
    }

    Err(tr!(
        "installez `zenity` ou `kdialog`, ou collez le chemin directement dans le champ texte",
        "install `zenity` or `kdialog`, or paste the path directly into the text field"
    ))
}

// ---------------------------------------------------------------------------
// Tauri commands (strictly `main` window only)
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_studio_prefs(app: AppHandle, webview: Webview) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "get_studio_prefs")?;
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    Ok(prefs.snapshot())
}

#[tauri::command]
pub fn set_studio_theme(
    app: AppHandle,
    webview: Webview,
    theme: String,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "set_studio_theme")?;
    if !matches!(theme.as_str(), "system" | "dark" | "light") {
        return Err(tr!(
            "thème inconnu (attendu : system, dark ou light)",
            "unknown theme (expected: system, dark or light)"
        ));
    }
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    {
        let mut guard = prefs.lock();
        guard.persisted.theme = theme;
        prefs.save_locked(&guard.persisted)?;
    }
    Ok(prefs.snapshot())
}

/// Changes the language of the menu, the messages and the windows Rust keeps. The main
/// window reloads itself.
#[tauri::command]
pub fn set_language(
    app: AppHandle,
    webview: Webview,
    language: String,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "set_language")?;
    if !matches!(language.as_str(), "system" | "fr" | "en") {
        return Err(tr!(
            "langue inconnue (attendu : system, fr ou en)",
            "unknown language (expected: system, fr or en)"
        ));
    }
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    {
        let mut guard = prefs.lock();
        guard.persisted.language = language;
        prefs.save_locked(&guard.persisted)?;
        language::apply(&guard.persisted.language);
    }
    systray::speak(&app);
    language::tell_the_veil(&app);
    Ok(prefs.snapshot())
}

#[tauri::command]
pub fn set_open_editor_after_capture(
    app: AppHandle,
    webview: Webview,
    enabled: bool,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "set_open_editor_after_capture",
    )?;
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    {
        let mut guard = prefs.lock();
        guard.persisted.open_editor_after_capture = enabled;
        prefs.save_locked(&guard.persisted)?;
    }
    Ok(prefs.snapshot())
}

#[tauri::command]
pub fn set_auto_check_updates(
    app: AppHandle,
    webview: Webview,
    enabled: bool,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "set_auto_check_updates",
    )?;
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    {
        let mut guard = prefs.lock();
        guard.persisted.auto_check_updates = enabled;
        prefs.save_locked(&guard.persisted)?;
    }
    Ok(prefs.snapshot())
}

/// Records that the news of the running version were read. Takes no version from
/// the webview: the only one that can be read is the one that is running.
#[tauri::command]
pub fn mark_release_seen(app: AppHandle, webview: Webview) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "mark_release_seen")?;
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    {
        let mut guard = prefs.lock();
        guard.persisted.last_seen_version = Some(updater::CURRENT_VERSION.to_owned());
        prefs.save_locked(&guard.persisted)?;
    }
    Ok(prefs.snapshot())
}

#[tauri::command]
pub fn set_minimize_to_tray(
    app: AppHandle,
    webview: Webview,
    enabled: bool,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "set_minimize_to_tray",
    )?;
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    {
        let mut guard = prefs.lock();
        guard.persisted.minimize_to_tray = enabled;
        prefs.save_locked(&guard.persisted)?;
    }
    Ok(prefs.snapshot())
}

#[tauri::command]
pub fn set_keep_in_clipboard_history(
    app: AppHandle,
    webview: Webview,
    enabled: bool,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "set_keep_in_clipboard_history",
    )?;
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    {
        let mut guard = prefs.lock();
        guard.persisted.keep_in_clipboard_history = enabled;
        prefs.save_locked(&guard.persisted)?;
    }
    Ok(prefs.snapshot())
}

#[tauri::command]
pub fn set_launch_at_startup(
    app: AppHandle,
    webview: Webview,
    enabled: bool,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "set_launch_at_startup",
    )?;
    crate::systray::set_os_autostart(enabled)?;
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    {
        let mut guard = prefs.lock();
        guard.persisted.launch_at_startup = enabled;
        prefs.save_locked(&guard.persisted)?;
    }
    Ok(prefs.snapshot())
}

#[tauri::command]
pub fn set_export_format(
    app: AppHandle,
    webview: Webview,
    format: String,
    quality: Option<u8>,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "set_export_format")?;
    let norm = format.trim().to_ascii_lowercase();
    if !matches!(norm.as_str(), "png" | "webp" | "jpeg") {
        return Err(tr!(
            "format d'export `{format}` non pris en charge",
            "export format `{format}` is not supported"
        ));
    }
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    {
        let mut guard = prefs.lock();
        guard.persisted.export_format = norm;
        if let Some(q) = quality {
            guard.persisted.export_quality = q.clamp(60, 100);
        }
        prefs.save_locked(&guard.persisted)?;
    }
    Ok(prefs.snapshot())
}

#[tauri::command]
pub fn set_selected_monitor(
    app: AppHandle,
    webview: Webview,
    monitor_id: Option<u32>,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "set_selected_monitor",
    )?;
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    {
        let mut guard = prefs.lock();
        guard.persisted.selected_monitor_id = monitor_id;
        prefs.save_locked(&guard.persisted)?;
    }
    Ok(prefs.snapshot())
}

fn paths_same_folder(a: &Path, b: &Path) -> bool {
    let norm = |p: &Path| {
        let s = p
            .to_string_lossy()
            .replace('/', "\\")
            .trim_end_matches('\\')
            .to_owned();
        if cfg!(windows) {
            s.to_ascii_lowercase()
        } else {
            s
        }
    };
    norm(a) == norm(b)
}

/// The folder someone typed, pasted (Explorer's « Copier en tant que chemin » adds
/// quotes) or picked. `None` when the field was emptied.
fn typed_folder(raw: &str) -> Result<Option<PathBuf>, String> {
    let trimmed = raw.trim().trim_matches(|ch| ch == '"' || ch == '\'').trim();
    if trimmed.is_empty() {
        return Ok(None);
    }

    let pb = PathBuf::from(trimmed);
    if !pb.is_absolute() {
        return Err(tr!(
            "indiquez un chemin complet (ex. C:\\Users\\...\\Captures)",
            "give a full path (e.g. C:\\Users\\...\\Captures)"
        ));
    }
    Ok(Some(pb))
}

fn normalize_save_dir(raw: &str, default_dir: &Path) -> Result<Option<PathBuf>, String> {
    Ok(typed_folder(raw)?.filter(|folder| !paths_same_folder(folder, default_dir)))
}

#[tauri::command]
pub fn set_save_dir(
    app: AppHandle,
    webview: Webview,
    dir: Option<String>,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "set_save_dir")?;
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;

    let normalized = match dir {
        Some(raw) => normalize_save_dir(&raw, &prefs.default_tray_dir)?,
        None => None,
    };

    let (target_dir, stored) = match normalized {
        Some(pb) => {
            fs::create_dir_all(&pb).map_err(|error| {
                tr!(
                    "impossible d'utiliser ce dossier : {error}",
                    "could not use this folder: {error}"
                )
            })?;
            let display = pb.to_string_lossy().into_owned();
            (pb, Some(display))
        }
        None => (prefs.default_tray_dir.clone(), None),
    };

    if let Some(tray_state) = app.try_state::<Tray>() {
        tray_state.switch_dir(&app, target_dir)?;
    }

    {
        let mut guard = prefs.lock();
        guard.persisted.custom_save_dir = stored;
        guard.missing_save_dir = None;
        prefs.save_locked(&guard.persisted)?;
    }

    Ok(prefs.snapshot())
}

/// Remembers what « Enregistrer » makes, for next time and for the shortcut.
#[tauri::command]
pub fn set_film_choice(
    app: AppHandle,
    webview: Webview,
    video: bool,
    quality: Quality,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "set_film_choice")?;
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    {
        let mut guard = prefs.lock();
        guard.persisted.film_video = video;
        guard.persisted.video_quality = quality;
        prefs.save_locked(&guard.persisted)?;
    }
    Ok(prefs.snapshot())
}

/// Gives the videos, or the GIFs, a folder of their own, or puts them back with the captures.
fn change_film_dir(
    app: &AppHandle,
    video: bool,
    dir: Option<&str>,
) -> Result<StudioPrefsSnapshot, String> {
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    // Kept even when it is the folder of the captures: a path that vanishes from the
    // field once applied looks refused.
    let chosen = match dir {
        Some(raw) => typed_folder(raw)?,
        None => None,
    };
    if let Some(folder) = &chosen {
        crate::tray::usable_folder(folder)?;
    }
    {
        let mut guard = prefs.lock();
        let chosen = chosen.map(|pb| pb.to_string_lossy().into_owned());
        if video {
            guard.persisted.video_save_dir = chosen;
        } else {
            guard.persisted.gif_save_dir = chosen;
        }
        prefs.save_locked(&guard.persisted)?;
    }
    Ok(prefs.snapshot())
}

#[tauri::command]
pub fn set_film_dir(
    app: AppHandle,
    webview: Webview,
    video: bool,
    dir: Option<String>,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "set_film_dir")?;
    change_film_dir(&app, video, dir.as_deref())
}

#[tauri::command]
pub async fn pick_film_folder(
    app: AppHandle,
    webview: Webview,
    video: bool,
) -> Result<Option<StudioPrefsSnapshot>, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "pick_film_folder")?;
    let initial = app.try_state::<StudioPrefs>().map(|prefs| {
        prefs
            .film_save_dir(video)
            .unwrap_or_else(|| prefs.effective_save_dir())
    });
    let title = if video {
        tr!("Choisir le dossier des vidéos", "Choose the video folder")
    } else {
        tr!("Choisir le dossier des GIF", "Choose the GIF folder")
    };
    let chosen = tauri::async_runtime::spawn_blocking(move || {
        open_windows_folder_dialog(&title, initial.as_deref())
    })
    .await
    .map_err(|error| {
        tr!(
            "dialogue interrompu : {error}",
            "the folder picker was interrupted: {error}"
        )
    })??;
    chosen
        .map(|folder| change_film_dir(&app, video, Some(&folder)))
        .transpose()
}

#[tauri::command]
pub async fn pick_save_folder(
    app: AppHandle,
    webview: Webview,
) -> Result<Option<StudioPrefsSnapshot>, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "pick_save_folder")?;
    let initial = app
        .try_state::<StudioPrefs>()
        .map(|prefs| prefs.effective_save_dir());

    let title = tr!(
        "Choisir le dossier des captures Cliché",
        "Choose the folder for Cliché’s captures"
    );
    let chosen = tauri::async_runtime::spawn_blocking(move || {
        open_windows_folder_dialog(&title, initial.as_deref())
    })
    .await
    .map_err(|error| {
        tr!(
            "dialogue interrompu : {error}",
            "the folder picker was interrupted: {error}"
        )
    })??;

    let Some(folder) = chosen else {
        return Ok(None);
    };

    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    let normalized = normalize_save_dir(&folder, &prefs.default_tray_dir)?;
    let (target_dir, stored) = match normalized {
        Some(pb) => {
            fs::create_dir_all(&pb).map_err(|error| {
                tr!(
                    "impossible d'accéder au dossier choisi : {error}",
                    "could not open the chosen folder: {error}"
                )
            })?;
            let display = pb.to_string_lossy().into_owned();
            (pb, Some(display))
        }
        None => (prefs.default_tray_dir.clone(), None),
    };

    if let Some(tray_state) = app.try_state::<Tray>() {
        tray_state.switch_dir(&app, target_dir)?;
    }

    {
        let mut guard = prefs.lock();
        guard.persisted.custom_save_dir = stored;
        guard.missing_save_dir = None;
        prefs.save_locked(&guard.persisted)?;
    }

    Ok(Some(prefs.snapshot()))
}

#[tauri::command]
pub fn set_extra_shortcut(
    app: AppHandle,
    webview: Webview,
    id: String,
    accelerator: String,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "set_extra_shortcut",
    )?;
    let Some(&id) = EXTRA_IDS.iter().find(|known| **known == id) else {
        return Err(tr!("raccourci `{id}` inconnu", "unknown shortcut `{id}`"));
    };

    let wanted = accept_flexible(&accelerator)?;
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;

    let (previous, active) = {
        let guard = prefs.lock();
        (
            guard.persisted.accel(id).clone(),
            guard.extras.get(id).is_some_and(|held| held.registered),
        )
    };

    // The same keys are asked for again when they were refused at launch: saying
    // « rétabli » without registering them left the shortcut dead.
    if previous != wanted.accelerator || !active {
        let _ = app.global_shortcut().unregister(previous.as_str());
        if let Err(_err) = register_extra_handler(&app, id, &wanted.accelerator) {
            // Rollback to previous shortcut cleanly!
            let rollback_ok = register_extra_handler(&app, id, &previous).is_ok();
            let refusal = tr!(
                "{} est déjà utilisé par une autre application.",
                "{} is already used by another application.",
                spoken_keys(&wanted.keys)
            );
            return Ok(prefs.refuse_extra_shortcut(id, rollback_ok, refusal));
        }
    }

    {
        let mut guard = prefs.lock();
        guard.persisted.set_accel(id, wanted.accelerator);
        let held = Held {
            registered: true,
            error: None,
        };
        guard.extras.insert(id, held);
        prefs.save_locked(&guard.persisted)?;
    }

    Ok(prefs.snapshot())
}

#[tauri::command]
pub fn set_editor_shortcut(
    app: AppHandle,
    webview: Webview,
    tool: String,
    key: String,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "set_editor_shortcut",
    )?;
    if !DEFAULT_EDITOR_SHORTCUTS.iter().any(|(t, _)| *t == tool) {
        return Err(tr!(
            "outil éditeur `{tool}` inconnu",
            "unknown editor tool `{tool}`"
        ));
    }
    let validated = validate_editor_key(&key)?;
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    {
        let mut guard = prefs.lock();
        if let Some((conflict_tool, _)) = guard
            .persisted
            .editor_shortcuts
            .iter()
            .find(|(t, k)| t.as_str() != tool.as_str() && k.as_str() == validated.as_str())
        {
            let conflict_tool = editor_tool_name(conflict_tool);
            return Err(tr!("La touche « {validated} » est déjà attribuée à l'outil « {conflict_tool} ». Choisissez une autre touche pour éviter tout conflit.", "The “{validated}” key is already used by the “{conflict_tool}” tool. Choose another key to avoid a conflict."));
        }
        guard.persisted.editor_shortcuts.insert(tool, validated);
        prefs.save_locked(&guard.persisted)?;
    }
    Ok(prefs.snapshot())
}

#[tauri::command]
pub fn reset_editor_shortcuts(
    app: AppHandle,
    webview: Webview,
) -> Result<StudioPrefsSnapshot, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "reset_editor_shortcuts",
    )?;
    let prefs = app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })?;
    {
        let mut guard = prefs.lock();
        guard.persisted.editor_shortcuts = default_editor_shortcuts();
        prefs.save_locked(&guard.persisted)?;
    }
    Ok(prefs.snapshot())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn taking_over_keeps_the_choices_and_brings_home_what_would_be_deleted() {
        let data = std::env::temp_dir().join("dev.thierryvm.cliche");
        let inside = data
            .join("tray")
            .join("gifs")
            .to_string_lossy()
            .into_owned();
        let outside = std::env::temp_dir()
            .join("Screenshots")
            .to_string_lossy()
            .into_owned();
        let config = std::env::temp_dir().join("Roaming");
        let beside_the_settings = config.join("videos").to_string_lossy().into_owned();
        let text = format!(
            "theme\tdark\nlast_seen_version\t0.1.0\ncustom_save_dir\t{outside}\n\
             gif_save_dir\t{inside}\nvideo_save_dir\t{beside_the_settings}\n\
             editor_key:arrow\tZ\n"
        );

        let (prefs, doomed) = taken_over(parse_prefs(&text), &[&data, &config]);
        assert_eq!(prefs.theme, "dark");
        assert_eq!(prefs.editor_shortcuts["arrow"], "Z");
        assert_eq!(prefs.custom_save_dir, Some(outside));
        assert_eq!(prefs.gif_save_dir, None);
        assert_eq!(prefs.video_save_dir, None);
        assert_eq!(
            doomed,
            [PathBuf::from(inside), PathBuf::from(beside_the_settings)]
        );
        assert!(prefs.github_edition_imported);
        assert_eq!(
            prefs.last_seen_version.as_deref(),
            Some(updater::CURRENT_VERSION)
        );
    }

    #[test]
    fn accept_flexible_supports_printscreen_and_bare_function_keys() {
        let prt = accept_flexible("PrintScreen").expect("PrintScreen standalone must work");
        assert_eq!(prt.keys, vec!["Imp. écran"]);

        let f9 = accept_flexible("F9").expect("bare F9 must work");
        assert_eq!(f9.keys, vec!["F9"]);

        let combo = accept_flexible("Shift+Ctrl+PrintScreen").expect("combo with PrintScreen");
        assert_eq!(combo.accelerator, "Ctrl+Shift+PrintScreen");
        assert_eq!(combo.keys, vec!["Ctrl", "Maj", "Imp. écran"]);

        assert!(accept_flexible("KeyA").is_err());
        assert!(accept_flexible("Digit2").is_err());
    }

    #[test]
    fn a_shortcut_taken_by_another_application_does_not_freeze_cliche() {
        // On another thread: the defect this guards against never returned.
        let (done, answer) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let prefs = StudioPrefs {
                config_path: PathBuf::from("unused"),
                default_tray_dir: PathBuf::from("unused"),
                inner: Mutex::new(PrefsInner {
                    persisted: PersistedPrefs::default(),
                    missing_save_dir: None,
                    extras: BTreeMap::new(),
                }),
            };
            for &id in EXTRA_IDS {
                prefs.refuse_extra_shortcut(id, true, "pris".to_owned());
            }
            let guard = prefs.lock();
            let _ = done.send(guard.extras.clone());
        });
        let errors = answer
            .recv_timeout(std::time::Duration::from_secs(5))
            .expect("the settings must answer");
        assert_eq!(errors.len(), EXTRA_IDS.len());
        assert!(errors
            .values()
            .all(|held| held.registered && held.error.as_deref() == Some("pris")));
    }

    #[test]
    fn every_editor_tool_has_a_name_to_show() {
        for (id, _) in DEFAULT_EDITOR_SHORTCUTS {
            assert_ne!(editor_tool_name(id), *id);
        }
    }

    #[test]
    fn prefs_tsv_round_trip() {
        let initial = PersistedPrefs {
            theme: "dark".to_owned(),
            language: "en".to_owned(),
            custom_save_dir: Some("D:\\Captures\\Dev".to_owned()),
            open_editor_after_capture: true,
            auto_check_updates: false,
            minimize_to_tray: false,
            keep_in_clipboard_history: true,
            launch_at_startup: true,
            export_format: "webp".to_owned(),
            export_quality: 85,
            selected_monitor_id: Some(2),
            fullscreen_accel: "PrintScreen".to_owned(),
            batch_accel: "Ctrl+Shift+KeyC".to_owned(),
            video_accel: "Ctrl+Alt+KeyV".to_owned(),
            film_video: true,
            video_quality: Quality::Smooth,
            editor_shortcuts: default_editor_shortcuts(),
            gif_save_dir: Some("E:\\GIF".to_owned()),
            video_save_dir: Some("E:\\Vidéos".to_owned()),
            film_zone: FilmZone::from_pref("0,0,1920,1080,10,20,640,360"),
            last_seen_version: Some("0.6.7".to_owned()),
            github_edition_imported: true,
            github_edition_dismissed: true,
        };
        let rendered = render_prefs(&initial);
        let parsed = parse_prefs(&rendered);
        assert_eq!(parsed.theme, "dark");
        assert_eq!(parsed.language, "en");
        assert!(parsed.github_edition_imported);
        assert!(parsed.github_edition_dismissed);
        assert_eq!(parsed.custom_save_dir.as_deref(), Some("D:\\Captures\\Dev"));
        assert!(parsed.open_editor_after_capture);
        assert!(!parsed.auto_check_updates);
        assert!(!parsed.minimize_to_tray);
        assert!(parsed.keep_in_clipboard_history);
        assert!(parsed.launch_at_startup);
        assert_eq!(parsed.export_format, "webp");
        assert_eq!(parsed.export_quality, 85);
        assert_eq!(parsed.selected_monitor_id, Some(2));
        assert_eq!(parsed.fullscreen_accel, "PrintScreen");
        assert_eq!(parsed.batch_accel, "Ctrl+Shift+KeyC");
        assert_eq!(parsed.video_accel, "Ctrl+Alt+KeyV");
        assert!(parsed.film_video);
        assert_eq!(parsed.video_quality, Quality::Smooth);
        assert_eq!(parsed.last_seen_version.as_deref(), Some("0.6.7"));
        assert_eq!(parsed.gif_save_dir.as_deref(), Some("E:\\GIF"));
        assert_eq!(parsed.video_save_dir.as_deref(), Some("E:\\Vidéos"));
        assert!(parsed.film_zone.is_some());
        assert_eq!(parsed.film_zone, initial.film_zone);
    }

    #[test]
    fn preferences_older_than_the_english_version_stay_in_french() {
        // An update must not change the language under somebody's hands.
        assert_eq!(parse_prefs("theme\tdark\n").language, "fr");
        assert_eq!(parse_prefs("language\tde\n").language, "fr");
        assert_eq!(parse_prefs("language\tsystem\n").language, "system");
    }

    #[test]
    fn a_file_written_before_0_6_8_has_no_last_seen_version() {
        // THE case the « Quoi de neuf » window exists for: preferences left by
        // a version that did not keep track must read as "unknown", never as
        // "already seen".
        assert_eq!(parse_prefs("theme\tdark\n").last_seen_version, None);
        assert_eq!(parse_prefs("last_seen_version\t\n").last_seen_version, None);
        assert_eq!(
            parse_prefs("last_seen_version\tnot-a-version\n").last_seen_version,
            None
        );
    }

    #[test]
    fn normalize_save_dir_strips_quotes_detects_default_and_rejects_relative() {
        let default = if cfg!(windows) {
            PathBuf::from(r"C:\Users\demo\AppData\Local\dev.thierryvm.cliche\tray")
        } else {
            PathBuf::from("/tmp/cliche/tray")
        };

        assert_eq!(normalize_save_dir("   ", &default).unwrap(), None);
        assert!(normalize_save_dir("relative/folder", &default).is_err());

        let same = format!("\"{}\\\\\"", default.display());
        assert_eq!(normalize_save_dir(&same, &default).unwrap(), None);
        assert!(typed_folder(&same).unwrap().is_some());
        assert_eq!(typed_folder(" \"\" ").unwrap(), None);

        let custom = if cfg!(windows) {
            r#"  "D:\Captures\Cliche"  "#
        } else {
            r#"  "/tmp/captures/cliche"  "#
        };
        let expected = if cfg!(windows) {
            PathBuf::from(r"D:\Captures\Cliche")
        } else {
            PathBuf::from("/tmp/captures/cliche")
        };
        assert_eq!(
            normalize_save_dir(custom, &default).unwrap(),
            Some(expected)
        );
    }

    #[test]
    fn validate_editor_key_blocks_reserved_and_modifiers() {
        assert_eq!(validate_editor_key("a").unwrap(), "A");
        assert_eq!(validate_editor_key("7").unwrap(), "7");
        assert!(validate_editor_key("0").is_err());
        assert!(validate_editor_key("+").is_err());
        assert!(validate_editor_key("Ctrl+S").is_err());
        assert!(validate_editor_key("").is_err());
    }
}
