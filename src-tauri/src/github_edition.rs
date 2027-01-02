//! Leaving the GitHub edition for the Microsoft Store one.
//!
//! Windows installs the two side by side and neither knows of the other, so the
//! Store edition looks for the other one, offers to take its preferences and its
//! captures over, then to open its uninstaller. Nothing of it is changed here: its
//! files are only read, and its own uninstaller asks before it removes anything.

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Manager, Webview};

use crate::ipc;
use crate::packaged;
use crate::prefs::{StudioPrefs, PREFS_FILE};
use crate::settings;
use crate::shortcut;
use crate::shortcuts;
use crate::tray::{self, Tray};

/// `identifier` of `tauri.conf.json`, which names the folders of that edition.
const IDENTIFIER: &str = "dev.thierryvm.cliche";

/// What the screens offer.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubEdition {
    /// Its preferences or captures are on this computer.
    pub has_data: bool,
    /// They were taken over already.
    pub imported: bool,
    /// Its uninstaller is there.
    pub installed: bool,
    /// The offer at the top of the window was closed.
    pub dismissed: bool,
}

/// Where that edition keeps what it has.
struct Folders {
    config: PathBuf,
    local: PathBuf,
}

impl Folders {
    fn of(app: &AppHandle) -> Result<Self, String> {
        let missing = |error: tauri::Error| {
            tr!(
                "dossier de l'ancienne version introuvable : {error}",
                "could not find the folder of the earlier version: {error}"
            )
        };
        Ok(Self {
            config: app.path().config_dir().map_err(missing)?.join(IDENTIFIER),
            local: app
                .path()
                .local_data_dir()
                .map_err(missing)?
                .join(IDENTIFIER),
        })
    }

    fn tray(&self) -> PathBuf {
        self.local.join("tray")
    }

    fn has_data(&self) -> bool {
        self.config.join(PREFS_FILE).is_file()
            || fs::read_dir(self.tray()).is_ok_and(|mut entries| entries.next().is_some())
    }
}

fn managed(app: &AppHandle) -> Result<tauri::State<'_, StudioPrefs>, String> {
    app.try_state::<StudioPrefs>().ok_or_else(|| {
        tr!(
            "préférences Studio non initialisées",
            "the preferences are not ready"
        )
    })
}

fn look(app: &AppHandle) -> Result<GitHubEdition, String> {
    if !packaged::is_packaged() {
        return Ok(GitHubEdition::default());
    }
    let (imported, dismissed) = managed(app)?.github_edition_answers();
    Ok(GitHubEdition {
        has_data: Folders::of(app)?.has_data(),
        imported,
        installed: uninstaller().is_some(),
        dismissed,
    })
}

#[tauri::command]
pub fn find_github_edition(app: AppHandle, webview: Webview) -> Result<GitHubEdition, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "find_github_edition",
    )?;
    look(&app)
}

/// Copies the preferences and the captures. The main window reloads itself after it.
#[tauri::command]
pub async fn import_github_edition(
    app: AppHandle,
    webview: Webview,
) -> Result<GitHubEdition, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "import_github_edition",
    )?;
    if !look(&app)?.has_data {
        return Err(tr!(
            "l'ancienne version n'a rien laissé à reprendre",
            "the earlier version left nothing to take over"
        ));
    }
    tauri::async_runtime::spawn_blocking(move || {
        import(&app)?;
        look(&app)
    })
    .await
    .map_err(|error| {
        tr!(
            "reprise interrompue : {error}",
            "the import was interrupted: {error}"
        )
    })?
}

fn import(app: &AppHandle) -> Result<(), String> {
    let folders = Folders::of(app)?;
    let session = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    if session.has_unsaved_drawing() {
        return Err(tr!(
            "Enregistrez d'abord la capture ouverte dans l'éditeur.",
            "Save the capture open in the editor first."
        ));
    }

    let prefs_file = folders.config.join(PREFS_FILE);
    let text = if prefs_file.is_file() {
        fs::read_to_string(&prefs_file).map_err(|error| {
            tr!(
                "impossible de lire les anciens réglages : {error}",
                "could not read the earlier settings: {error}"
            )
        })?
    } else {
        String::new()
    };
    managed(app)?.take_over(
        app,
        &session,
        &text,
        &folders.tray(),
        &[&folders.local, &folders.config],
    )?;
    take_capture_shortcut(app, &folders.config);
    Ok(())
}

/// A shortcut the other edition still holds is refused until it is closed: it is
/// written down all the same, for the next start.
fn take_capture_shortcut(app: &AppHandle, config: &Path) {
    let Ok(text) = fs::read_to_string(config.join(settings::SETTINGS_FILE)) else {
        return;
    };
    let wanted = match settings::parse(&text).and_then(|value| shortcuts::accept(&value)) {
        Ok(wanted) => wanted,
        Err(error) => {
            eprintln!("[cliche] github edition: capture shortcut left out: {error}");
            return;
        }
    };
    if let Err(error) = shortcut::change_capture_shortcut(app, &wanted) {
        eprintln!("[cliche] github edition: capture shortcut: {error}");
    }
    if let Err(error) = settings::write(app, &wanted.accelerator) {
        eprintln!("[cliche] github edition: capture shortcut not kept: {error}");
    }
}

#[tauri::command]
pub fn dismiss_github_edition(app: AppHandle, webview: Webview) -> Result<(), String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "dismiss_github_edition",
    )?;
    managed(&app)?.dismiss_github_edition()
}

/// Opens the uninstaller of the GitHub edition, which asks before it removes
/// anything. Refused while something would be lost with it.
#[tauri::command]
pub fn uninstall_github_edition(app: AppHandle, webview: Webview) -> Result<(), String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "uninstall_github_edition",
    )?;
    let found = look(&app)?;
    if found.has_data && !found.imported {
        return Err(tr!(
            "Reprenez d'abord vos réglages et vos captures.",
            "Take your settings and captures over first."
        ));
    }
    let Some(program) = uninstaller() else {
        return Err(tr!(
            "L'ancienne version n'est plus installée.",
            "The earlier version is no longer installed."
        ));
    };
    if let Err(error) = std::process::Command::new(&program).spawn() {
        eprintln!("[cliche] github edition: uninstaller refused: {error}");
        return open_installed_apps();
    }
    Ok(())
}

/// The « Applications installées » page of Windows, when the uninstaller cannot start.
fn open_installed_apps() -> Result<(), String> {
    std::process::Command::new("explorer.exe")
        .arg("ms-settings:appsfeatures")
        .spawn()
        .map(drop)
        .map_err(|error| {
            tr!(
                "ouvrez Paramètres Windows > Applications pour la désinstaller : {error}",
                "open Windows Settings > Apps to uninstall it: {error}"
            )
        })
}

/// The program our own installer registers, and nothing else: this is run.
fn uninstaller() -> Option<PathBuf> {
    uninstaller_in(&registered_uninstaller()?).filter(|program| program.is_file())
}

fn uninstaller_in(command: &str) -> Option<PathBuf> {
    let program = PathBuf::from(command.trim().trim_matches('"'));
    let name = program.file_name()?.to_str()?;
    (program.is_absolute() && name.eq_ignore_ascii_case("uninstall.exe")).then_some(program)
}

#[cfg(windows)]
fn registered_uninstaller() -> Option<String> {
    use windows::core::w;
    use windows::Win32::Foundation::ERROR_SUCCESS;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_SZ};

    let mut buffer = [0u16; 1024];
    let mut size = std::mem::size_of_val(&buffer) as u32;
    // SAFETY: `size` is the size in bytes of `buffer`, and both outlive the call.
    let answer = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            w!("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Cliche"),
            w!("UninstallString"),
            RRF_RT_REG_SZ,
            None,
            Some(buffer.as_mut_ptr().cast()),
            Some(&mut size),
        )
    };
    if answer != ERROR_SUCCESS {
        return None;
    }
    let end = buffer.iter().position(|unit| *unit == 0)?;
    String::from_utf16(&buffer[..end]).ok()
}

#[cfg(not(windows))]
fn registered_uninstaller() -> Option<String> {
    None
}

/// Moves the captures the first Store versions kept in the package's own folder, which
/// Windows deletes with the package. Runs before the tray opens.
pub fn rescue_packaged_captures(to: &Path) {
    let Some(from) = packaged::local_state_dir().map(|dir| dir.join("tray")) else {
        return;
    };
    if from == to {
        return;
    }
    match tray::transfer(&from, to, tray::Originals::Remove) {
        Ok(0) => {}
        Ok(count) => println!("[cliche] tray: {count} captures left the package folder"),
        Err(error) => eprintln!("[cliche] tray: {error}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_folders_are_those_of_the_released_edition() {
        assert_eq!(crate::app_context().config().identifier, IDENTIFIER);
    }

    #[test]
    fn only_an_uninstaller_with_a_full_path_is_run() {
        let folder = std::env::temp_dir();
        let program = folder.join("uninstall.exe");
        let quoted = format!("\"{}\"", program.display());
        assert_eq!(uninstaller_in(&quoted), Some(program));
        for refused in [
            "uninstall.exe".to_owned(),
            String::new(),
            format!("\"{}\"", folder.join("other.exe").display()),
            format!("\"{}\" /S", folder.join("uninstall.exe").display()),
        ] {
            assert_eq!(uninstaller_in(&refused), None, "{refused}");
        }
    }
}
