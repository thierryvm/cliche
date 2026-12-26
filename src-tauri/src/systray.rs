//! Native OS system tray icon, quick-action menu, and cross-platform
//! launch-at-startup registration (Windows Registry Run key, macOS LaunchAgent,
//! Linux XDG autostart `.desktop` entry).

#[cfg(not(windows))]
use std::path::PathBuf;

use tauri::menu::{Menu, MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};

use crate::{capture, clipboard, lifecycle, prefs, tray, veil};

const TRAY_ID: &str = "cliche-main-tray";
const MENU_OPEN: &str = "tray-open";
const MENU_REGION: &str = "tray-region";
const MENU_FULLSCREEN: &str = "tray-fullscreen";
const MENU_BATCH_COPY: &str = "tray-batch-copy";
const MENU_QUIT: &str = "tray-quit";

/// The quick actions, in the current language.
fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let item = |id: &str, text: String| MenuItemBuilder::with_id(id, text).build(app);

    MenuBuilder::new(app)
        .item(&item(
            MENU_OPEN,
            tr!("Ouvrir Cliché Studio", "Open Cliché Studio"),
        )?)
        .separator()
        .item(&item(
            MENU_REGION,
            tr!("Capturer une zone", "Capture a region"),
        )?)
        .item(&item(
            MENU_FULLSCREEN,
            tr!("Capturer tout l'écran", "Capture the full screen"),
        )?)
        .item(&item(
            MENU_BATCH_COPY,
            tr!(
                "Copier tout le bac (lot IA)",
                "Copy the whole tray (AI batch)"
            ),
        )?)
        .separator()
        .item(&item(MENU_QUIT, tr!("Quitter Cliché", "Quit Cliché"))?)
        .build()
}

fn tooltip() -> String {
    tr!(
        "Cliché Studio — Captures 100 % locales",
        "Cliché Studio: 100% local captures"
    )
}

/// Says the menu and the tooltip again, after a change of language.
pub fn speak(app: &AppHandle) {
    let Some(icon) = app.tray_by_id(TRAY_ID) else {
        return;
    };
    let changed = menu(app)
        .and_then(|menu| icon.set_menu(Some(menu)))
        .and_then(|()| icon.set_tooltip(Some(tooltip())));
    if let Err(error) = changed {
        eprintln!("[cliche] systray: could not change its language: {error}");
    }
}

/// Installs the persistent system tray icon with its quick actions.
pub fn install(app: &AppHandle) -> Result<(), String> {
    let menu = menu(app).map_err(|e| e.to_string())?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip(tooltip())
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            MENU_OPEN => {
                lifecycle::raise_main_window(app);
            }
            MENU_REGION => {
                let handle = app.clone();
                std::thread::spawn(move || {
                    let monitor_id = handle
                        .try_state::<prefs::StudioPrefs>()
                        .and_then(|p| p.selected_monitor_id());
                    veil::perform_capture_on(&handle, monitor_id);
                });
            }
            MENU_FULLSCREEN => {
                let handle = app.clone();
                std::thread::spawn(move || {
                    let monitor_id = handle
                        .try_state::<prefs::StudioPrefs>()
                        .and_then(|p| p.selected_monitor_id());
                    match capture::capture_monitor(monitor_id) {
                        Ok((frame, monitor)) => {
                            let _ = clipboard::copy_selection(&handle, &frame);
                            let label = tr!("Écran · {}", "Screen · {}", monitor.name);
                            let _ = tray::record_capture(&handle, &frame, "screen", &label);
                        }
                        Err(err) => eprintln!("[cliche] systray fullscreen failed: {err}"),
                    }
                });
            }
            MENU_BATCH_COPY => {
                if let Err(err) = tray::copy_to_batch_clipboard(app, tray::BatchScope::Everything) {
                    eprintln!("[cliche] systray batch copy failed: {err}");
                }
            }
            MENU_QUIT => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray_icon, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                lifecycle::raise_main_window(tray_icon.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app).map_err(|e| e.to_string())?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Cross-platform Launch-at-Startup (Autostart)
// ---------------------------------------------------------------------------

#[cfg(windows)]
const WIN_RUN_SUBKEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
#[cfg(windows)]
const WIN_RUN_VALUE: &str = "ClicheStudio";

/// Registers or unregisters Cliché Studio to start automatically with the user's OS session.
pub fn set_os_autostart(enabled: bool) -> Result<(), String> {
    if crate::packaged::is_packaged() {
        return crate::packaged::set_startup_task(enabled);
    }
    let exe = std::env::current_exe().map_err(|e| {
        tr!(
            "impossible de localiser l'exécutable : {e}",
            "could not find the program file: {e}"
        )
    })?;
    apply_os_autostart(&exe, enabled)
}

#[cfg(windows)]
fn apply_os_autostart(exe: &std::path::Path, enabled: bool) -> Result<(), String> {
    use windows::core::HSTRING;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER,
        KEY_SET_VALUE, REG_SZ,
    };

    let subkey = HSTRING::from(WIN_RUN_SUBKEY);
    let value_name = HSTRING::from(WIN_RUN_VALUE);
    let mut hkey = HKEY::default();

    let open_res = unsafe {
        RegOpenKeyExW(
            HKEY_CURRENT_USER,
            &subkey,
            Some(0),
            KEY_SET_VALUE,
            &mut hkey,
        )
    };
    if open_res.is_err() {
        return Err(tr!(
            "impossible d'ouvrir la clé de démarrage Windows : {:?}",
            "could not open the Windows startup key: {:?}",
            open_res
        ));
    }

    let result = if enabled {
        let quoted = format!("\"{}\"", exe.display());
        let wide: Vec<u16> = quoted.encode_utf16().chain(std::iter::once(0)).collect();
        let bytes =
            unsafe { std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2) };
        let set_res = unsafe { RegSetValueExW(hkey, &value_name, Some(0), REG_SZ, Some(bytes)) };
        if set_res.is_err() {
            Err(tr!(
                "impossible d'inscrire Cliché au démarrage Windows : {:?}",
                "could not add Cliché to the Windows startup: {:?}",
                set_res
            ))
        } else {
            Ok(())
        }
    } else {
        let _ = unsafe { RegDeleteValueW(hkey, &value_name) };
        Ok(())
    };

    let _ = unsafe { RegCloseKey(hkey) };
    result
}

#[cfg(target_os = "macos")]
fn apply_os_autostart(exe: &std::path::Path, enabled: bool) -> Result<(), String> {
    let home = std::env::var_os("HOME")
        .ok_or_else(|| tr!("dossier HOME introuvable", "HOME folder not found"))?;
    let agents_dir = PathBuf::from(home).join("Library/LaunchAgents");
    let plist_path = agents_dir.join("dev.thierryvm.cliche.plist");

    if enabled {
        std::fs::create_dir_all(&agents_dir).map_err(|e| {
            tr!(
                "impossible de créer LaunchAgents : {e}",
                "could not create LaunchAgents: {e}"
            )
        })?;
        let escaped = xml_escape(&exe.to_string_lossy());
        let content = format!(
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
             <!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n\
             <plist version=\"1.0\"><dict>\n\
             <key>Label</key><string>dev.thierryvm.cliche</string>\n\
             <key>ProgramArguments</key><array><string>{escaped}</string></array>\n\
             <key>RunAtLoad</key><true/>\n\
             </dict></plist>\n"
        );
        std::fs::write(&plist_path, content).map_err(|e| {
            tr!(
                "impossible d'écrire LaunchAgent : {e}",
                "could not write the LaunchAgent: {e}"
            )
        })?;
    } else if plist_path.exists() {
        let _ = std::fs::remove_file(&plist_path);
    }
    Ok(())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn apply_os_autostart(exe: &std::path::Path, enabled: bool) -> Result<(), String> {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))
        .ok_or_else(|| {
            tr!(
                "dossier de configuration XDG introuvable",
                "XDG configuration folder not found"
            )
        })?;
    let autostart_dir = base.join("autostart");
    let desktop_path = autostart_dir.join("cliche-studio.desktop");

    if enabled {
        std::fs::create_dir_all(&autostart_dir).map_err(|e| {
            tr!(
                "impossible de créer autostart : {e}",
                "could not create autostart: {e}"
            )
        })?;
        let content = render_linux_autostart_desktop(&exe.to_string_lossy());
        std::fs::write(&desktop_path, content).map_err(|e| {
            tr!(
                "impossible d'écrire cliche-studio.desktop : {e}",
                "could not write cliche-studio.desktop: {e}"
            )
        })?;
    } else if desktop_path.exists() {
        let _ = std::fs::remove_file(&desktop_path);
    }
    Ok(())
}

#[allow(dead_code)]
pub fn xml_escape(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

#[allow(dead_code)]
pub fn render_linux_autostart_desktop(exe_path: &str) -> String {
    let escaped = exe_path.replace('"', "\\\"");
    let comment = tr!(
        "Studio de capture d'écran 100 % local",
        "100% local screenshot studio"
    );
    format!(
        "[Desktop Entry]\n\
         Type=Application\n\
         Name=Cliché Studio\n\
         Comment={comment}\n\
         Exec=\"{escaped}\"\n\
         Terminal=false\n\
         X-GNOME-Autostart-enabled=true\n"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn xml_escape_escapes_special_characters() {
        assert_eq!(xml_escape("A & B <C>"), "A &amp; B &lt;C&gt;");
    }

    #[test]
    fn linux_desktop_entry_contains_exec_and_name() {
        let entry = render_linux_autostart_desktop("/usr/bin/cliche");
        assert!(entry.contains("Name=Cliché Studio"));
        assert!(entry.contains("Exec=\"/usr/bin/cliche\""));
        assert!(entry.contains("X-GNOME-Autostart-enabled=true"));
    }
}
