//! Leaving Cliché without losing what is being drawn.
//!
//! A mask that is not saved exists only in the editor: closing the application
//! dropped it without a word, and the capture stayed in the tray unmasked.

use tauri::{AppHandle, Emitter, Manager, Webview};

use crate::tray::Tray;
use crate::{ipc, lifecycle};

/// Asks the main window to put its usual question before the application stops.
const QUIT_REQUESTED_EVENT: &str = "cliche://quit-requested";

/// Stops now, or lets the editor ask first when a drawing would be lost.
pub fn request(app: &AppHandle) {
    let unsaved = app
        .try_state::<Tray>()
        .is_some_and(|tray| tray.has_unsaved_drawing());
    if !unsaved {
        app.exit(0);
        return;
    }
    if let Err(error) = app.emit_to(lifecycle::MAIN_WINDOW_LABEL, QUIT_REQUESTED_EVENT, ()) {
        eprintln!("[cliche] quit: nobody left to ask about the drawing: {error}");
        app.exit(0);
        return;
    }
    lifecycle::raise_main_window(app);
}

/// The person has answered: saved, or given up on purpose.
#[tauri::command]
pub fn quit_application(app: AppHandle, webview: Webview) -> Result<(), String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "quit_application")?;
    app.exit(0);
    Ok(())
}
