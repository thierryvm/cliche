//! Monitor enumeration, cursor-aware selection, and full-monitor capture.

use xcap::Monitor;

use crate::timing::Timings;

use super::encode::encode_png;
#[cfg(windows)]
use super::gdi::capture_rect_gdi_with_popups;
use super::types::{Frame, MonitorCandidate, Shot, MARK_CAPTURE, MARK_ENCODE_PNG};

/// Finds the monitor the OS calls primary.
///
/// Scans for the one that says so rather than taking the first entry:
/// `Monitor::all()` is in enumeration order, which is not guaranteed to be
/// primary-first.
pub fn primary_monitor() -> Result<Monitor, String> {
    let monitors =
        Monitor::all().map_err(|error| format!("could not enumerate monitors: {error}"))?;

    if monitors.is_empty() {
        return Err("no monitor at all was enumerated".to_owned());
    }

    let mut first_error: Option<String> = None;

    for monitor in monitors {
        match monitor.is_primary() {
            Ok(true) => return Ok(monitor),
            Ok(false) => {}
            Err(error) => {
                if first_error.is_none() {
                    first_error = Some(error.to_string());
                }
            }
        }
    }

    Err(match first_error {
        Some(reason) => format!("could not tell which monitor is primary: {reason}"),
        None => "no monitor reports itself as the primary one".to_owned(),
    })
}

/// Grabs the whole primary screen into a validated [`Frame`] with a single
/// heap allocation inside `xcap` (no extra buffer copies).
pub fn capture_primary() -> Result<Frame, String> {
    let monitor = primary_monitor()?;

    let image = monitor
        .capture_image()
        .map_err(|error| format!("could not capture the primary screen: {error}"))?;

    Frame::from_rgba_image(image)
}

/// Captures and PNG-encodes the primary screen, timestamping each step on an
/// already-open timing run.
pub fn capture_and_encode(timings: &Timings) -> Result<Shot, String> {
    let frame = capture_primary()?;
    timings.mark(MARK_CAPTURE);

    let png = encode_png(&frame)?;
    timings.mark(MARK_ENCODE_PNG);

    Ok(Shot::new(frame, png))
}

/// Lists all detected displays in a clean, deterministic order (primary first).
pub fn list_capturable_monitors() -> Result<Vec<MonitorCandidate>, String> {
    let monitors = Monitor::all().map_err(|error| {
        tr!(
            "impossible de lister les écrans : {error}",
            "could not list the screens: {error}"
        )
    })?;

    let mut out = Vec::new();
    for (index, monitor) in monitors.into_iter().enumerate() {
        let id = monitor.id().unwrap_or((index + 1) as u32);
        let raw_name = monitor.name().unwrap_or_default();
        let is_primary = monitor.is_primary().unwrap_or(false);
        let name = clean_monitor_name(&raw_name, index + 1);
        let width = monitor.width().unwrap_or(0);
        let height = monitor.height().unwrap_or(0);
        if width == 0 || height == 0 {
            continue;
        }
        out.push(MonitorCandidate {
            id,
            name,
            width,
            height,
            x: monitor.x().unwrap_or(0),
            y: monitor.y().unwrap_or(0),
            scale_factor: monitor.scale_factor().unwrap_or(1.0),
            is_primary,
        });
    }

    out.sort_by_key(|m| (!m.is_primary, m.x, m.y));
    Ok(out)
}

fn clean_monitor_name(raw: &str, ordinal: usize) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return tr!("Écran {ordinal}", "Screen {ordinal}");
    }
    if let Some(rest) = trimmed.strip_prefix("\\\\.\\DISPLAY") {
        if !rest.is_empty() {
            return tr!("Écran {rest}", "Screen {rest}");
        }
    }
    trimmed.to_owned()
}

#[cfg(windows)]
fn cursor_position() -> Option<(i32, i32)> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    let mut pt = POINT::default();
    // SAFETY: `pt` is a valid mutable POINT struct.
    if unsafe { GetCursorPos(&mut pt) }.is_ok() {
        Some((pt.x, pt.y))
    } else {
        None
    }
}

#[cfg(not(windows))]
fn cursor_position() -> Option<(i32, i32)> {
    None
}

/// Resolves a target monitor: explicit `monitor_id` first, else the monitor
/// currently under the cursor, else the primary monitor.
pub fn resolve_monitor(monitor_id: Option<u32>) -> Result<(Monitor, MonitorCandidate), String> {
    let monitors = Monitor::all().map_err(|error| {
        tr!(
            "impossible de lister les écrans : {error}",
            "could not list the screens: {error}"
        )
    })?;
    if monitors.is_empty() {
        return Err(tr!("aucun écran détecté", "no screen detected"));
    }

    let make_candidate = |m: &Monitor, idx: usize| MonitorCandidate {
        id: m.id().unwrap_or((idx + 1) as u32),
        name: clean_monitor_name(&m.name().unwrap_or_default(), idx + 1),
        width: m.width().unwrap_or(0),
        height: m.height().unwrap_or(0),
        x: m.x().unwrap_or(0),
        y: m.y().unwrap_or(0),
        scale_factor: m.scale_factor().unwrap_or(1.0),
        is_primary: m.is_primary().unwrap_or(false),
    };

    if let Some(wanted) = monitor_id {
        for (idx, m) in monitors.iter().enumerate() {
            if m.id().ok() == Some(wanted) {
                let info = make_candidate(m, idx);
                return Ok((m.clone(), info));
            }
        }
    }

    if let Some((cx, cy)) = cursor_position() {
        for (idx, m) in monitors.iter().enumerate() {
            let x = m.x().unwrap_or(0);
            let y = m.y().unwrap_or(0);
            let w = m.width().unwrap_or(0) as i32;
            let h = m.height().unwrap_or(0) as i32;
            if cx >= x && cx < x + w && cy >= y && cy < y + h {
                let info = make_candidate(m, idx);
                return Ok((m.clone(), info));
            }
        }
    }

    for (idx, m) in monitors.iter().enumerate() {
        if m.is_primary().unwrap_or(false) {
            let info = make_candidate(m, idx);
            return Ok((m.clone(), info));
        }
    }

    let first = monitors
        .into_iter()
        .next()
        .ok_or_else(|| tr!("aucun écran détecté", "no screen detected"))?;
    let info = make_candidate(&first, 0);
    Ok((first, info))
}

/// Captures a specific monitor (or cursor/primary monitor when `monitor_id` is `None`).
pub fn capture_monitor(monitor_id: Option<u32>) -> Result<(Frame, MonitorCandidate), String> {
    let (monitor, info) = resolve_monitor(monitor_id)?;

    // On Windows, prefer GDI `SRCCOPY | CAPTUREBLT` so layered popups (HTML
    // `<select>` dropdowns, context menus, tooltips) are captured faithfully.
    #[cfg(windows)]
    if let Ok(frame) = capture_rect_gdi_with_popups(info.x, info.y, info.width, info.height) {
        return Ok((frame, info));
    }

    let image = monitor.capture_image().map_err(|error| {
        tr!(
            "capture de l'écran {} impossible : {error}",
            "could not capture screen {}: {error}",
            info.name
        )
    })?;
    let frame = Frame::from_rgba_image(image)?;
    Ok((frame, info))
}
