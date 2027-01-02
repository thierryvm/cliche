//! Floating always-on-top reference pin windows (Snipaste / Shottr style).
//!
//! Each pinned capture lives in its own lightweight frameless WebView window
//! (`pin-<id>`) showing only the screenshot, draggable anywhere, with wheel
//! opacity control and double-click / Escape dismissal.

use tauri::{AppHandle, Manager, Webview, WebviewUrl, WebviewWindowBuilder};

use crate::ipc;
use crate::language;
use crate::tray::{self, Tray};

const MAX_PIN_WIDTH: f64 = 720.0;
const MAX_PIN_HEIGHT: f64 = 520.0;
const MIN_PIN_WIDTH: f64 = 200.0;
const MIN_PIN_HEIGHT: f64 = 130.0;

/// Computes an initial logical window size preserving aspect ratio within bounds.
pub fn initial_pin_size(width: u32, height: u32) -> (f64, f64) {
    let w = f64::from(width.max(1));
    let h = f64::from(height.max(1));
    let scale = (MAX_PIN_WIDTH / w).min(MAX_PIN_HEIGHT / h).min(1.0);
    let scaled_w = (w * scale).max(MIN_PIN_WIDTH);
    let scaled_h = (h * scale).max(MIN_PIN_HEIGHT);
    (scaled_w.round(), scaled_h.round())
}

/// `async` on purpose: Tauri runs a synchronous command on the main thread, and on
/// Windows building a window there waits for that same thread, forever.
#[tauri::command]
pub async fn pin_tray_item(app: AppHandle, webview: Webview, id: String) -> Result<String, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "pin_tray_item")?;

    if !tray::is_safe_id(&id) {
        return Err(tr!(
            "identifiant de capture invalide",
            "invalid capture identifier"
        ));
    }

    let tray_state = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    let item = tray_state
        .find(&id)
        .ok_or_else(|| tr!("capture `{id}` introuvable", "capture `{id}` not found"))?;

    if item.is_video() {
        return Err(tr!(
            "une vidéo ne peut pas être épinglée",
            "a video cannot be pinned"
        ));
    }

    let label = format!("pin-{id}");
    if let Some(existing) = app.get_webview_window(&label) {
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(label);
    }

    let (win_w, win_h) = initial_pin_size(item.width, item.height);
    let url = format!(
        "pin.html?id={}&v={}&lang={}",
        item.id,
        item.revision,
        language::current().code()
    );

    WebviewWindowBuilder::new(&app, &label, WebviewUrl::App(url.into()))
        .title(format!("Cliché · {}", item.label))
        .inner_size(win_w, win_h)
        .min_inner_size(MIN_PIN_WIDTH, MIN_PIN_HEIGHT)
        .decorations(false)
        .always_on_top(true)
        .resizable(true)
        .shadow(true)
        .build()
        .map_err(|error| {
            tr!(
                "impossible d'ouvrir la fenêtre épinglée : {error}",
                "could not open the pinned window: {error}"
            )
        })?;

    Ok(label)
}

/// Shows the saved image in the window pinned for this capture, if there is one.
/// It used to keep showing the picture from before the masks were saved.
pub fn show_saved_image(app: &AppHandle, id: &str, revision: u64) {
    let Some(window) = app.get_webview_window(&format!("pin-{id}")) else {
        return;
    };
    // An integer is all that goes into the script.
    if let Err(error) = window.eval(format!("window.__clicheShowRevision?.({revision})")) {
        eprintln!("[cliche] pin: could not refresh the pinned window: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn initial_pin_size_scales_down_large_captures_and_floors_tiny_ones() {
        let (w, h) = initial_pin_size(1920, 1080);
        assert!(w <= MAX_PIN_WIDTH && h <= MAX_PIN_HEIGHT);
        assert_eq!((w, h), (720.0, 405.0));

        let (sw, sh) = initial_pin_size(50, 40);
        assert!(sw >= MIN_PIN_WIDTH && sh >= MIN_PIN_HEIGHT);
    }
}
