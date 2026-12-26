//! Desktop window discovery, ghost-overlay filtering, self-capture, and
//! window capture with Windows UIPI admin-window fallback and popup support.

use xcap::{Monitor, Window as XcapWindow};

use crate::geometry::PhysicalRect;

use super::encode::crop;
#[cfg(windows)]
use super::gdi::capture_rect_gdi_with_popups;
#[cfg(windows)]
use super::popups::{capture_with_menus, ScreenRect};
use super::types::{Frame, WindowCandidate};

/// Synthetic window id reserved for Cliché's own main Studio window.
///
/// On Windows, `xcap::Window::all()` explicitly skips windows owned by
/// `GetCurrentProcessId()` (`xcap/src/windows/impl_window.rs`) to avoid Win32
/// `GetWindowTextW` message-loop deadlocks. Appending the main window directly
/// from Tauri under this sentinel guarantees Cliché is always selectable and
/// captured cleanly via monitor cropping across Windows, macOS, and Linux.
pub const SELF_WINDOW_ID: u32 = u32::MAX;

/// System/overlay ghost windows that are technically "visible" to Win32 but
/// render solid black or have no user content.
const IGNORED_WINDOW_TITLES: &[&str] = &[
    "NVIDIA GeForce Overlay",
    "NVIDIA Overlay",
    "Program Manager",
    "Windows Input Experience",
    "Microsoft Text Input Application",
    "Shell Handwriting Canvas",
    "Default IME",
    "MSCTFIME UI",
    "CiceroUIWndFrame",
    "Task Switching",
    "GDI+ Window",
];

/// Returns `true` when a desktop window belongs to Cliché itself (main Studio
/// window or an always-on-top floating pin) rather than an external app.
pub fn is_cliche_self_window(title: &str) -> bool {
    title == "Cliché" || title.starts_with("Cliché · ")
}

/// Returns `true` if `window_id` identifies Cliché's own window so
/// `capture_window` keeps Cliché visible instead of hiding itself first.
pub fn is_self_window_id(window_id: u32) -> bool {
    if window_id == SELF_WINDOW_ID {
        return true;
    }
    let Ok(windows) = XcapWindow::all() else {
        return false;
    };
    windows.into_iter().any(|w| {
        w.id().ok() == Some(window_id)
            && w.title()
                .ok()
                .map(|t| is_cliche_self_window(t.trim()))
                .unwrap_or(false)
    })
}

/// Converts a desktop window rectangle `(win_x, win_y, win_w, win_h)` into a
/// monitor-local [`PhysicalRect`] clamped inside a captured frame of
/// `(frame_w, frame_h)` whose monitor spans `(mon_x, mon_y, mon_w, mon_h)`.
#[allow(clippy::too_many_arguments)]
pub fn clamp_window_rect_to_frame(
    win_x: i32,
    win_y: i32,
    win_w: u32,
    win_h: u32,
    mon_x: i32,
    mon_y: i32,
    mon_w: u32,
    mon_h: u32,
    frame_w: u32,
    frame_h: u32,
) -> Result<PhysicalRect, String> {
    if win_w == 0 || win_h == 0 || frame_w == 0 || frame_h == 0 {
        return Err(tr!(
            "la fenêtre Cliché n'a pas de dimensions visibles à capturer",
            "the Cliché window has no visible size to capture"
        ));
    }

    let scale_x = if mon_w > 0 {
        f64::from(frame_w) / f64::from(mon_w)
    } else {
        1.0
    };
    let scale_y = if mon_h > 0 {
        f64::from(frame_h) / f64::from(mon_h)
    } else {
        1.0
    };

    let rel_left = (i64::from(win_x) - i64::from(mon_x)) as f64 * scale_x;
    let rel_top = (i64::from(win_y) - i64::from(mon_y)) as f64 * scale_y;
    let rel_right = (i64::from(win_x) + i64::from(win_w) - i64::from(mon_x)) as f64 * scale_x;
    let rel_bottom = (i64::from(win_y) + i64::from(win_h) - i64::from(mon_y)) as f64 * scale_y;

    let max_x = f64::from(frame_w);
    let max_y = f64::from(frame_h);

    let left = rel_left.round().clamp(0.0, max_x) as u32;
    let top = rel_top.round().clamp(0.0, max_y) as u32;
    let right = rel_right.round().clamp(0.0, max_x) as u32;
    let bottom = rel_bottom.round().clamp(0.0, max_y) as u32;

    if right <= left || bottom <= top {
        return Err(tr!(
            "la fenêtre Cliché est en dehors de la zone visible de l'écran actif",
            "the Cliché window is outside the visible area of the active screen"
        ));
    }

    PhysicalRect::new(left, top, right - left, bottom - top)
}

/// Captures a specific desktop rectangle by grabbing the monitor that contains
/// its center and cropping the exact window bounds out of that frame.
///
/// When `tauri_mon` `(mon_x, mon_y, mon_w, mon_h)` is supplied from Tauri's
/// `window.current_monitor()`, both window and monitor coordinates come from
/// the exact same coordinate space, avoiding any mixed-DPI drift.
pub fn capture_desktop_rect(
    win_x: i32,
    win_y: i32,
    win_w: u32,
    win_h: u32,
    tauri_mon: Option<(i32, i32, u32, u32)>,
) -> Result<Frame, String> {
    let monitors = Monitor::all().map_err(|error| {
        tr!(
            "impossible de lister les écrans : {error}",
            "could not list the screens: {error}"
        )
    })?;
    if monitors.is_empty() {
        return Err(tr!("aucun écran détecté", "no screen detected"));
    }

    let cx = i64::from(win_x) + i64::from(win_w / 2);
    let cy = i64::from(win_y) + i64::from(win_h / 2);

    let chosen = monitors
        .iter()
        .find(|m| {
            let mx = i64::from(m.x().unwrap_or(0));
            let my = i64::from(m.y().unwrap_or(0));
            let mw = i64::from(m.width().unwrap_or(0));
            let mh = i64::from(m.height().unwrap_or(0));
            cx >= mx && cx < mx + mw && cy >= my && cy < my + mh
        })
        .or_else(|| {
            let (tx, ty, _, _) = tauri_mon?;
            monitors
                .iter()
                .find(|m| m.x().ok() == Some(tx) && m.y().ok() == Some(ty))
        })
        .or_else(|| monitors.iter().find(|m| m.is_primary().unwrap_or(false)))
        .or_else(|| monitors.first())
        .ok_or_else(|| tr!("aucun écran détecté", "no screen detected"))?;

    let chosen_x = chosen.x().unwrap_or(0);
    let chosen_y = chosen.y().unwrap_or(0);
    let chosen_w = chosen.width().unwrap_or(0);
    let chosen_h = chosen.height().unwrap_or(0);

    #[cfg(windows)]
    let frame = if let Ok(gdi_frame) =
        capture_rect_gdi_with_popups(chosen_x, chosen_y, chosen_w, chosen_h)
    {
        gdi_frame
    } else {
        let image = chosen.capture_image().map_err(|error| {
            tr!(
                "capture de l'écran cible impossible : {error}",
                "could not capture the target screen: {error}"
            )
        })?;
        Frame::from_rgba_image(image)?
    };

    #[cfg(not(windows))]
    let frame = {
        let image = chosen.capture_image().map_err(|error| {
            tr!(
                "capture de l'écran cible impossible : {error}",
                "could not capture the target screen: {error}"
            )
        })?;
        Frame::from_rgba_image(image)?
    };

    let (mon_x, mon_y, mon_w, mon_h) = tauri_mon.unwrap_or_else(|| {
        (
            chosen_x,
            chosen_y,
            if chosen_w > 0 {
                chosen_w
            } else {
                frame.width()
            },
            if chosen_h > 0 {
                chosen_h
            } else {
                frame.height()
            },
        )
    });

    let rect = clamp_window_rect_to_frame(
        win_x,
        win_y,
        win_w,
        win_h,
        mon_x,
        mon_y,
        mon_w,
        mon_h,
        frame.width(),
        frame.height(),
    )?;

    crop(&frame, rect)
}

pub(super) fn is_ghost_window(title: &str, app_name: &str) -> bool {
    let lower_title = title.to_ascii_lowercase();
    let lower_app = app_name.to_ascii_lowercase();

    if IGNORED_WINDOW_TITLES
        .iter()
        .any(|ignored| lower_title == ignored.to_ascii_lowercase())
    {
        return true;
    }
    if lower_title.contains("geforce overlay")
        || lower_title.contains("nvidia overlay")
        || lower_title.contains("handwriting canvas")
        || lower_app.contains("nvidia overlay")
        || lower_app.contains("clavier tactile")
        || lower_app.contains("touch keyboard")
        || lower_app == "textinputhost"
    {
        return true;
    }
    false
}

/// Decodes common HTML entities that some Windows shell/UWP window descriptions
/// return literally (e.g. `d&apos;écriture`).
pub(super) fn decode_html_entities(raw: &str) -> String {
    raw.replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&quot;", "\"")
        .replace("&amp;", "&")
}

/// Turns a raw executable path like `C:\...\SnippingTool.exe` into `SnippingTool`.
fn clean_app_name(raw: &str) -> String {
    let decoded = decode_html_entities(raw);
    let trimmed = decoded.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let candidate = trimmed.rsplit(['\\', '/']).next().unwrap_or(trimmed);
    candidate
        .strip_suffix(".exe")
        .or_else(|| candidate.strip_suffix(".EXE"))
        .unwrap_or(candidate)
        .to_owned()
}

/// Lists visible, non-minimized desktop windows while excluding the internal
/// capture veil, Cliché's own windows (appended under [`SELF_WINDOW_ID`] by
/// `launch::list_capture_windows`), tiny helper windows, and GPU/OS overlays.
pub fn list_capturable_windows() -> Result<Vec<WindowCandidate>, String> {
    let windows = XcapWindow::all().map_err(|error| {
        tr!(
            "impossible de lister les fenêtres ouvertes : {error}",
            "could not list the open windows: {error}"
        )
    })?;

    let mut out = Vec::new();
    for window in windows {
        if window.is_minimized().unwrap_or(true) {
            continue;
        }
        let width = window.width().unwrap_or(0);
        let height = window.height().unwrap_or(0);
        if width < 80 || height < 80 {
            continue;
        }
        let title = decode_html_entities(window.title().unwrap_or_default().trim());
        if title.is_empty() || title == "Cliche veil" || is_cliche_self_window(&title) {
            continue;
        }
        let app_name = clean_app_name(&window.app_name().unwrap_or_default());
        if is_ghost_window(&title, &app_name) {
            continue;
        }
        let Ok(id) = window.id() else {
            continue;
        };
        out.push(WindowCandidate {
            id,
            title,
            app_name,
            width,
            height,
            is_self: false,
        });
    }

    Ok(out)
}

/// Returns `true` when every byte of an RGBA frame is zero (`(0, 0, 0, 0)`).
///
/// On Windows, UIPI (User Interface Privilege Isolation) silently blocks
/// `PrintWindow` from a standard-user process targeting an elevated
/// Administrator window (such as Admin Windows Terminal or PowerShell) and
/// leaves the output bitmap completely zeroed. Detecting that signature lets
/// [`capture_window`] fall back automatically to the DWM screen compositor
/// without requiring admin elevation.
pub(crate) fn is_blank_frame(frame: &Frame) -> bool {
    frame.pixels().iter().all(|&byte| byte == 0)
}

/// Captures a specific desktop window by its `xcap` window id.
///
/// Falls back automatically to cropping the window's desktop rectangle from the
/// screen compositor if isolated `PrintWindow` fails or returns an all-zero
/// frame (elevated Administrator windows under Windows UIPI or GPU surfaces).
pub fn capture_window(window_id: u32) -> Result<(Frame, String), String> {
    let windows = XcapWindow::all().map_err(|error| {
        tr!(
            "impossible de lister les fenêtres : {error}",
            "could not list the windows: {error}"
        )
    })?;

    for window in windows {
        if window.id().ok() == Some(window_id) {
            let title = window
                .title()
                .ok()
                .map(|t| decode_html_entities(t.trim()))
                .filter(|t| !t.is_empty())
                .unwrap_or_else(|| tr!("Fenêtre", "Window"));

            let isolated = window
                .capture_image()
                .map_err(|error| {
                    tr!(
                        "capture de la fenêtre impossible : {error}",
                        "could not capture the window: {error}"
                    )
                })
                .and_then(Frame::from_rgba_image);

            match isolated {
                Ok(frame) if !is_blank_frame(&frame) => return Ok((frame, title)),
                isolated_result => {
                    if let (Ok(wx), Ok(wy), Ok(ww), Ok(wh)) =
                        (window.x(), window.y(), window.width(), window.height())
                    {
                        if ww >= 80 && wh >= 80 {
                            if let Ok(fallback) = capture_desktop_rect(wx, wy, ww, wh, None) {
                                return Ok((fallback, title));
                            }
                        }
                    }
                    return Ok((isolated_result?, title));
                }
            }
        }
    }

    Err(tr!(
        "la fenêtre choisie n'est plus disponible",
        "the chosen window is no longer available"
    ))
}

#[cfg(windows)]
fn screen_rect(x: i32, y: i32, width: u32, height: u32) -> ScreenRect {
    ScreenRect {
        left: x,
        top: y,
        right: x.saturating_add_unsigned(width),
        bottom: y.saturating_add_unsigned(height),
    }
}

/// Captures a specific desktop window together with any floating popup menus
/// (`<select>` dropdowns, context menus, hover tooltips) currently open over it,
/// whole even when they stick out of the window.
/// Falls back to isolated `PrintWindow` capture if desktop cropping fails.
pub fn capture_window_with_popups(window_id: u32) -> Result<(Frame, String), String> {
    let windows = XcapWindow::all().map_err(|error| {
        tr!(
            "impossible de lister les fenêtres : {error}",
            "could not list the windows: {error}"
        )
    })?;

    for window in windows {
        if window.id().ok() == Some(window_id) {
            let title = window
                .title()
                .ok()
                .map(|t| decode_html_entities(t.trim()))
                .filter(|t| !t.is_empty())
                .unwrap_or_else(|| tr!("Fenêtre", "Window"));

            if let (Ok(wx), Ok(wy), Ok(ww), Ok(wh)) =
                (window.x(), window.y(), window.width(), window.height())
            {
                if ww >= 80 && wh >= 80 {
                    #[cfg(windows)]
                    if let Some(frame) = capture_with_menus(window_id, screen_rect(wx, wy, ww, wh))
                    {
                        return Ok((frame, title));
                    }
                    if let Ok(frame) = capture_desktop_rect(wx, wy, ww, wh, None) {
                        return Ok((frame, title));
                    }
                }
            }

            let image = window.capture_image().map_err(|error| {
                tr!(
                    "capture de la fenêtre impossible : {error}",
                    "could not capture the window: {error}"
                )
            })?;
            let frame = Frame::from_rgba_image(image)?;
            return Ok((frame, title));
        }
    }

    Err(tr!(
        "la fenêtre choisie n'est plus disponible",
        "the chosen window is no longer available"
    ))
}
