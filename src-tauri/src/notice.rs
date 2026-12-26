//! What went wrong outside the window: a shortcut or the menu near the clock.
//!
//! Those failures were only printed in a terminal nobody has open, so a capture
//! that did not happen looked like one that did.

use tauri::{AppHandle, Emitter};

use crate::lifecycle;

/// Carries the sentence to show, as plain text.
const NOTICE_EVENT: &str = "cliche://notice";

/// Shows a failure in the main window, and brings that window forward: the person
/// was looking elsewhere.
pub fn failed(app: &AppHandle, text: &str) {
    eprintln!("[cliche] {text}");
    if let Err(error) = app.emit_to(lifecycle::MAIN_WINDOW_LABEL, NOTICE_EVENT, text) {
        eprintln!("[cliche] notice: could not be shown: {error}");
    }
    lifecycle::raise_main_window(app);
}
