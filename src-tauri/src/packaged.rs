//! What changes when Cliché runs from its Microsoft Store (MSIX) package.
//!
//! One binary serves both editions. Windows itself says which one is running:
//! a process started from an MSIX package has a PACKAGE IDENTITY, a process
//! started by the NSIS installer has none. Nothing here is a build flag, so the
//! two editions cannot drift apart: what CI tests for one is the code of both.
//!
//! Four things have to differ inside a package:
//!
//! - **The application identifier.** Windows redirects the NEW files a packaged
//!   app creates under `AppData`, but lets it edit in place those that already
//!   exist. With the same identifier, the Store edition would rewrite the
//!   preferences of an installed GitHub edition, and the single-instance lock
//!   would open that edition instead of this one. Its own identifier separates
//!   the folders, the lock and the WebView2 data at once.
//! - **The captures folder.** Only the app itself sees a redirected file at the
//!   path it asked for. The batch copy hands FILE PATHS to other applications
//!   (`CF_HDROP`), so a redirected path would paste nothing. `LocalState` is read by
//!   everybody, but Windows deletes it with the package, captures included. So they go
//!   to a folder of the user's own, outside `Pictures`: OneDrive may send that one to
//!   the cloud.
//! - **Updates.** The Store delivers them. Running the GitHub installer from
//!   here would put a second Cliché next to the first.
//! - **Start with Windows.** The `Run` registry key is redirected as well, so
//!   Windows would never read it. A package declares a startup task instead.

use std::path::PathBuf;

/// Must match `TaskId` in `packaging/msix/AppxManifest.template.xml`; the
/// packaging tests hold the two together.
#[cfg(windows)]
const STARTUP_TASK_ID: &str = "ClicheStudioStartup";

/// The captures folder of the Store edition, in the personal folder of the user.
pub const CAPTURES_FOLDER: &str = "Cliché Studio";

/// `true` when this process runs from an MSIX package (Microsoft Store edition).
pub fn is_packaged() -> bool {
    imp::is_packaged()
}

/// Gives the Store edition its own identifier; returns any other edition's
/// context untouched. Must run before Tauri starts, which derives every folder
/// and the single-instance lock from it.
pub fn with_own_identifier(mut context: tauri::Context) -> tauri::Context {
    if is_packaged() {
        let identifier = &mut context.config_mut().identifier;
        *identifier = store_identifier(identifier);
    }
    context
}

fn store_identifier(identifier: &str) -> String {
    format!("{identifier}.store")
}

/// The package's `LocalState` folder, or `None` outside a package.
pub fn local_state_dir() -> Option<PathBuf> {
    if !is_packaged() {
        return None;
    }
    match imp::local_state_dir() {
        Ok(dir) => Some(dir),
        Err(error) => {
            eprintln!("[cliche] packaged: no LocalState folder: {error}");
            None
        }
    }
}

/// What Windows really does at sign-in, or `None` outside a package. The user
/// can switch the task off in the Task Manager, behind the back of our own
/// preference file.
pub fn startup_task_enabled() -> Option<bool> {
    if !is_packaged() {
        return None;
    }
    match imp::startup_task_state() {
        Ok(state) => Some(is_enabled(state)),
        Err(error) => {
            eprintln!("[cliche] packaged: startup task unreadable: {error}");
            None
        }
    }
}

/// Switches the package's startup task on or off.
pub fn set_startup_task(enabled: bool) -> Result<(), String> {
    let state = imp::switch_startup_task(enabled)?;
    outcome(enabled, state)
}

/// The values of `Windows.ApplicationModel.StartupTaskState`, restated so the
/// rule below is tested on every platform.
mod state {
    pub const DISABLED_BY_USER: i32 = 1;
    pub const ENABLED: i32 = 2;
    pub const DISABLED_BY_POLICY: i32 = 3;
    pub const ENABLED_BY_POLICY: i32 = 4;
}

fn is_enabled(state: i32) -> bool {
    matches!(state, state::ENABLED | state::ENABLED_BY_POLICY)
}

/// Compares what was asked with what Windows answered. A refusal is an answer,
/// not an error code: `RequestEnableAsync` succeeds and leaves the task off.
fn outcome(wanted: bool, state: i32) -> Result<(), String> {
    if is_enabled(state) == wanted {
        return Ok(());
    }
    Err(match state {
        state::DISABLED_BY_USER => tr!("Windows garde le démarrage automatique désactivé, car il a été coupé dans le Gestionnaire des tâches. Réactivez Cliché dans Paramètres Windows > Applications > Démarrage.", "Windows keeps automatic start off, because it was turned off in Task Manager. Turn Cliché back on in Windows Settings > Apps > Startup."),
        state::DISABLED_BY_POLICY | state::ENABLED_BY_POLICY => tr!("Le démarrage automatique est géré par l'administrateur de cet ordinateur.", "Automatic start is managed by the administrator of this computer."),
        _ => tr!("Windows n'a pas appliqué le changement du démarrage automatique.", "Windows did not apply the change to automatic start."),
    })
}

#[cfg(windows)]
mod imp {
    use std::path::PathBuf;
    use std::sync::OnceLock;

    use windows::core::HSTRING;
    use windows::ApplicationModel::StartupTask;
    use windows::Storage::ApplicationData;
    use windows::Win32::Foundation::ERROR_INSUFFICIENT_BUFFER;
    use windows::Win32::Storage::Packaging::Appx::GetCurrentPackageFullName;

    use super::STARTUP_TASK_ID;

    pub fn is_packaged() -> bool {
        static PACKAGED: OnceLock<bool> = OnceLock::new();
        *PACKAGED.get_or_init(|| {
            let mut length = 0u32;
            // Asked with no buffer on purpose: a packaged process answers "your
            // buffer is too small", any other one APPMODEL_ERROR_NO_PACKAGE.
            let answer = unsafe { GetCurrentPackageFullName(&mut length, None) };
            answer == ERROR_INSUFFICIENT_BUFFER
        })
    }

    pub fn local_state_dir() -> Result<PathBuf, String> {
        let path = || -> windows::core::Result<HSTRING> {
            ApplicationData::Current()?.LocalFolder()?.Path()
        };
        path()
            .map(|path| PathBuf::from(path.to_os_string()))
            .map_err(|error| error.to_string())
    }

    pub fn startup_task_state() -> Result<i32, String> {
        on_worker_thread(|| {
            let id = HSTRING::from(STARTUP_TASK_ID);
            Ok(StartupTask::GetAsync(&id)?.join()?.State()?.0)
        })
    }

    pub fn switch_startup_task(enabled: bool) -> Result<i32, String> {
        on_worker_thread(move || {
            let id = HSTRING::from(STARTUP_TASK_ID);
            let task = StartupTask::GetAsync(&id)?.join()?;
            if enabled {
                return Ok(task.RequestEnableAsync()?.join()?.0);
            }
            task.Disable()?;
            Ok(task.State()?.0)
        })
    }

    /// Tauri runs synchronous commands on the main thread, which pumps the
    /// window messages. Waiting there for a WinRT answer could wait for itself.
    fn on_worker_thread(
        work: impl FnOnce() -> windows::core::Result<i32> + Send + 'static,
    ) -> Result<i32, String> {
        std::thread::spawn(work)
            .join()
            .map_err(|_| {
                tr!(
                    "appel Windows interrompu",
                    "the call to Windows was interrupted"
                )
            })?
            .map_err(|error| {
                tr!(
                    "démarrage automatique indisponible : {error}",
                    "automatic start is unavailable: {error}"
                )
            })
    }
}

#[cfg(not(windows))]
mod imp {
    use std::path::PathBuf;

    fn only_in_the_store() -> String {
        tr!(
            "réservé à la version Microsoft Store",
            "only in the Microsoft Store edition"
        )
    }

    pub fn is_packaged() -> bool {
        false
    }

    pub fn local_state_dir() -> Result<PathBuf, String> {
        Err(only_in_the_store())
    }

    pub fn startup_task_state() -> Result<i32, String> {
        Err(only_in_the_store())
    }

    pub fn switch_startup_task(_enabled: bool) -> Result<i32, String> {
        Err(only_in_the_store())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `cargo test` runs without a package identity on every platform, which is
    /// the situation of everybody who installed Cliché from GitHub.
    #[test]
    fn outside_a_package_nothing_changes() {
        assert!(!is_packaged());
        assert_eq!(local_state_dir(), None);
        assert_eq!(startup_task_enabled(), None);
        assert_eq!(crate::updater::refuse_in_store_edition(), Ok(()));

        let context = with_own_identifier(crate::app_context());
        assert_eq!(context.config().identifier, "dev.thierryvm.cliche");
    }

    #[test]
    fn the_store_edition_does_not_share_the_identifier_of_the_other_one() {
        assert_eq!(
            store_identifier("dev.thierryvm.cliche"),
            "dev.thierryvm.cliche.store"
        );
    }

    #[test]
    fn a_state_that_matches_the_request_is_a_success() {
        assert_eq!(outcome(true, state::ENABLED), Ok(()));
        assert_eq!(outcome(true, state::ENABLED_BY_POLICY), Ok(()));
        assert_eq!(outcome(false, 0), Ok(()));
        assert_eq!(outcome(false, state::DISABLED_BY_USER), Ok(()));
        assert_eq!(outcome(false, state::DISABLED_BY_POLICY), Ok(()));
    }

    #[test]
    fn a_refusal_tells_the_user_where_to_go() {
        let by_user = outcome(true, state::DISABLED_BY_USER).unwrap_err();
        assert!(by_user.contains("Paramètres Windows"), "{by_user}");
        for (wanted, state) in [
            (true, state::DISABLED_BY_POLICY),
            (false, state::ENABLED_BY_POLICY),
        ] {
            let by_policy = outcome(wanted, state).unwrap_err();
            assert!(by_policy.contains("administrateur"), "{by_policy}");
        }
    }

    /// Run by `packaging/msix/smoke-test.ps1` INSIDE the installed package, the
    /// only place where these calls can answer. Ignored everywhere else.
    #[cfg(windows)]
    #[test]
    #[ignore = "needs the identity of the installed MSIX package"]
    fn inside_the_package_windows_answers() {
        assert!(is_packaged());
        assert!(crate::updater::refuse_in_store_edition().is_err());

        let dir = local_state_dir().expect("a LocalState folder");
        assert!(dir.ends_with("LocalState"), "{}", dir.display());

        set_startup_task(true).expect("startup task on");
        assert_eq!(startup_task_enabled(), Some(true));
        set_startup_task(false).expect("startup task off");
        assert_eq!(startup_task_enabled(), Some(false));
    }
}
