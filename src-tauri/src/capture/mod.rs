//! Screen capture, encoding, monitor enumeration, and window capture.
//!
//! The separation between capture and PNG/BMP encoding is deliberate: every
//! step on the hot capture path is timed separately, and **nothing here may
//! panic on a real path** (this code runs inside the global shortcut handler).
//!
//! Submodules by responsibility:
//! - [`types`]: validated [`Frame`], [`Shot`], [`MonitorCandidate`], [`WindowCandidate`]
//! - [`encode`]: PNG/BMP encoding, PNG decoding, and physical-pixel [`crop`]
//! - [`gdi`]: Windows GDI `GetDC(None)` + `SRCCOPY | CAPTUREBLT` popup-safe grab
//! - [`monitors`]: display discovery, cursor-aware resolution, and monitor capture
//! - `popups`: menus that stick out of the captured window (Windows)
//! - [`windows`]: desktop window filtering, UIPI admin fallback, and window capture

mod encode;
mod gdi;
mod monitors;
#[cfg(any(windows, test))]
mod popups;
mod types;
mod windows;

#[cfg(test)]
mod tests;

pub use encode::{crop, decode_png, encode_bmp, encode_png};
pub use monitors::{
    capture_and_encode, capture_monitor, capture_primary, list_capturable_monitors,
    primary_monitor, resolve_monitor,
};
pub use types::{Frame, MonitorCandidate, Shot, WindowCandidate, MARK_CAPTURE, MARK_ENCODE_PNG};
pub use windows::{
    capture_desktop_rect, capture_window, capture_window_with_popups, clamp_window_rect_to_frame,
    is_cliche_self_window, is_self_window_id, list_capturable_windows, SELF_WINDOW_ID,
};
