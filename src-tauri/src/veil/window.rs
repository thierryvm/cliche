//! Veil window creation, physical-bounds positioning, and hide/restore lifecycle.

use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

use super::VEIL_WINDOW_LABEL;
use crate::language;

/// Takes the veil down, handing the pointer back on the way.
///
/// # Every hide in this module goes through here, and that is the point
///
/// `set_ignore_cursor_events(true)` is set in exactly ONE place - a successful
/// copy, see `AfterSelection` - and cleared here, or by [`take_down_stale_veil`]
/// when the next capture arrives before this function had its turn. The pairing
/// is what keeps the NEXT capture usable. It is cleared BEFORE the window is
/// hidden rather than after, so that a `hide()` that fails still leaves a window
/// the user can act on.
///
/// **It is also where the MAIN window comes back.** Every caller here is a
/// capture ending, and a capture started from the launcher tile hid the main
/// window before it began (`launch::capture_region`). On the shortcut path
/// nothing was ever hidden, so `restore_main_window` reads one atomic and
/// returns.
pub(super) fn hide_veil(window: &WebviewWindow, why: &str) {
    if let Err(error) = window.set_ignore_cursor_events(false) {
        eprintln!(
            "[cliche] veil: could not take the pointer back before hiding after {why}: {error}. \
             The NEXT capture may refuse every drag on it"
        );
    }
    if let Err(error) = window.hide() {
        eprintln!("[cliche] veil: could not hide the veil after {why}: {error}");
    }

    crate::launch::restore_main_window(window.app_handle());
}

/// Takes down a veil the previous capture left on screen. Returns whether there
/// was one, because the caller then has to let the screen recompose.
///
/// For about 2.5 s after a copy the veil still shows « copié » and lets every
/// click through. A capture started in that window used to reuse it as it was: the
/// frozen image came up, the drag meant for it reached the application BEHIND,
/// and that application took the keyboard, Escape included. The confirmation was
/// photographed too.
///
/// Not [`hide_veil`]: that one ends a capture and brings the main window back,
/// which here would put it in the picture. The capture that follows ends through
/// `hide_veil` and brings it back then.
pub(super) fn take_down_stale_veil(window: &WebviewWindow) -> bool {
    if !window.is_visible().unwrap_or(false) {
        return false;
    }
    if let Err(error) = window.set_ignore_cursor_events(false) {
        eprintln!("[cliche] veil: could not take the pointer back from a stale veil: {error}");
    }
    if let Err(error) = window.hide() {
        eprintln!("[cliche] veil: could not hide a stale veil: {error}");
    }
    true
}

/// Snaps the veil window onto a monitor's exact physical bounds.
///
/// Called twice (move -> size -> move -> size) so Windows PerMonitorV2 DPI
/// transitions between displays with different scale factors settle onto the
/// destination monitor's DPI before the final size is applied.
pub(super) fn apply_monitor_bounds(
    window: &WebviewWindow,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
) {
    let pos = PhysicalPosition::new(x, y);
    let size = PhysicalSize::new(width, height);
    let _ = window.set_position(pos);
    let _ = window.set_size(size);
    let _ = window.set_position(pos);
    let _ = window.set_size(size);
}

/// Builds the veil window, HIDDEN, sized to the primary monitor.
///
/// Called from `setup()`. Returns the line to print on failure rather than
/// printing it: the caller decides whether a veil-less application keeps going.
pub fn create(app: &AppHandle) -> Result<(), String> {
    let page = format!("veil.html?lang={}", language::current().code());
    let window = WebviewWindowBuilder::new(app, VEIL_WINDOW_LABEL, WebviewUrl::App(page.into()))
        .title("Cliche veil")
        // Not a window in the usual sense: no chrome, no taskbar entry, no
        // shadow, nothing the user can grab. It is a sheet of glass over the
        // screen.
        .decorations(false)
        .resizable(false)
        .skip_taskbar(true)
        .shadow(false)
        .always_on_top(true)
        // Transparent so after a successful copy the veil stops showing the
        // frozen screen and reveals the live desktop behind the toast.
        .transparent(true)
        // Constructed at startup and stays invisible until a capture shows it.
        .visible(false)
        .build()
        .map_err(|error| format!("[cliche] veil: could not create the veil window: {error}"))?;

    // Sized here, once, in physical pixels so scaling stays exact above 100 %.
    match app.primary_monitor() {
        Ok(Some(monitor)) => {
            let position = *monitor.position();
            let size = *monitor.size();
            if let Err(error) = window.set_position(PhysicalPosition::new(position.x, position.y)) {
                eprintln!("[cliche] veil: could not place the veil window: {error}");
            }
            if let Err(error) = window.set_size(PhysicalSize::new(size.width, size.height)) {
                eprintln!("[cliche] veil: could not size the veil window: {error}");
            }
            println!(
                "[cliche] veil: preheated, hidden, {}x{} physical px at ({}, {})",
                size.width, size.height, position.x, position.y
            );
        }
        Ok(None) => {
            eprintln!("[cliche] veil: no primary monitor reported; the veil keeps its default size")
        }
        Err(error) => eprintln!("[cliche] veil: could not read the primary monitor: {error}"),
    }

    Ok(())
}
