//! The veil: a preheated, hidden, full-screen window that paints the frozen
//! screen, and the two transports that carry the pixels to it.
//!
//! This module exists to answer ONE question, honestly: from the moment the
//! shortcut handler is entered, to the moment a full-screen overlay showing the
//! frozen screen is painted - is the median under 150 ms?
//!
//! # The window is built at startup, never at shortcut time
//!
//! [`create`] is called from `setup()`. Creating a window means creating a
//! WebView2 instance, loading a document and running its script: hundreds of
//! milliseconds, once. Doing that inside the shortcut handler would put it
//! inside the budget, and hiding it outside the budget would be worse - it
//! would be a measurement of something the user never experiences. So the
//! window exists, hidden, from the first second of the process, and a capture
//! only fills it and shows it.
//!
//! Since 4 September 2026 the shortcut handler does not show it either: it hands
//! the frame to the page and returns, and the window is shown by
//! [`veil_decoded`] once the page says the image is ready to draw. The ORDER
//! comment in [`perform_capture_on`] has the reasoning and the objection it
//! routes around.
//!
//! # The five steps, and what each one really covers
//!
//! | label | from | to | window |
//! | --- | --- | --- | --- |
//! | `capture` | handler entry | the RGBA frame is in hand | hidden |
//! | `transport` | there | the payload is built and staged | hidden |
//! | `decoded` | there | `eval` -> fetch -> `decode()` -> acknowledgement | HIDDEN |
//! | `shown` | there | `show()` and `set_focus()` have returned | becomes visible |
//! | `painted` | there | one animation frame, acknowledged | visible |
//!
//! # Nothing here may panic
//!
//! Everything below runs either on the global-shortcut thread, on a webview IPC
//! thread, on the benchmark thread, or on one of the short-lived fallback
//! threads `arm_show_fallback` spawns. A panic on any of them takes the
//! application down, and losing the app to a diagnostic is a bad trade.

mod bench;
mod commands;
mod pipeline;
mod protocol;
mod state;
mod window;

#[cfg(test)]
mod tests;

pub use bench::{parse_bench, spawn_bench};
pub use commands::*;
pub use pipeline::{choose_film_zone_on, perform_capture, perform_capture_on};
pub use protocol::serve;
pub use state::{AfterSelection, CopiedSize, Transport, Veil};
pub use window::create;

/// Label of the veil window. Used by `create`, by the pipeline, and by the
/// commands; one constant so the three cannot drift apart.
pub const VEIL_WINDOW_LABEL: &str = "veil";

/// Name of the custom URI scheme Rust serves the frozen frame on.
pub const VEIL_SCHEME: &str = "cliche";

/// The origin WebView2 turns [`VEIL_SCHEME`] into ON WINDOWS.
///
/// Tauri serves custom schemes over `http://<scheme>.localhost/...` on Windows
/// and Android; on macOS and Linux the same scheme appears as
/// `cliche://localhost/...`.
///
/// This exact string is what has to appear in `img-src` in `tauri.conf.json`,
/// and it is the ONLY custom-scheme origin that directive allows.
#[cfg(windows)]
pub const VEIL_ORIGIN: &str = "http://cliche.localhost";
#[cfg(not(windows))]
pub const VEIL_ORIGIN: &str = "cliche://localhost";

/// Timing label for building and staging the payload.
pub const MARK_TRANSPORT: &str = "transport";

/// Timing label for the page reporting the frame DECODED, window still hidden.
pub const MARK_DECODED: &str = "decoded";

/// Timing label for the window becoming visible.
pub const MARK_SHOWN: &str = "shown";

/// Timing label for the webview's paint acknowledgement.
pub const MARK_PAINTED: &str = "painted";

/// Environment variable choosing the transport, read once at startup.
pub const TRANSPORT_ENV: &str = "CLICHE_TRANSPORT";

/// Environment variable asking for N automated runs, read once at startup.
pub const BENCH_ENV: &str = "CLICHE_BENCH";
