//! Scrolling capture engine: captures sequential vertical frames (either
//! step-by-step manually across all OSes, or automatically via native wheel
//! scrolling on Windows) and stitches them seamlessly by detecting exact
//! vertical pixel overlap while ignoring sticky headers/footers.

use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager, Webview};

use crate::capture::{self, Frame};
use crate::{clipboard, ipc, launch, prefs, tray};

const MAX_SCROLL_FRAMES: usize = 25;
const MAX_STITCHED_HEIGHT: u32 = 18_000;
const ROW_SAMPLES: usize = 64;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScrollSessionStatus {
    pub active: bool,
    pub step_count: usize,
    pub max_steps: usize,
    pub monitor_name: String,
    pub duplicate_skipped: bool,
}

struct ActiveScroll {
    monitor_id: Option<u32>,
    monitor_name: String,
    frames: Vec<Frame>,
}

/// Managed runtime state for an in-progress manual scrolling capture session.
pub struct ScrollSession {
    inner: Mutex<Option<ActiveScroll>>,
}

impl ScrollSession {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(None),
        }
    }
}

impl Default for ScrollSession {
    fn default() -> Self {
        Self::new()
    }
}

// ---------------------------------------------------------------------------
// Pure-Rust vertical overlap matcher & seamless stitcher
// ---------------------------------------------------------------------------

fn compute_row_signatures_in_columns(frame: &Frame, cols: &[usize]) -> Vec<Vec<[u8; 3]>> {
    let w = frame.width() as usize;
    let h = frame.height() as usize;
    let rgba = frame.pixels();
    let mut sigs = Vec::with_capacity(h);

    for y in 0..h {
        let mut row = Vec::with_capacity(cols.len());
        let row_offset = y * w * 4;
        for &x in cols {
            let p = row_offset + x * 4;
            if p + 2 < rgba.len() {
                row.push([rgba[p], rgba[p + 1], rgba[p + 2]]);
            } else {
                row.push([0, 0, 0]);
            }
        }
        sigs.push(row);
    }
    sigs
}

fn row_diff_slice(a: &[[u8; 3]], b: &[[u8; 3]]) -> u32 {
    let mut total: u32 = 0;
    for (pa, pb) in a.iter().zip(b.iter()) {
        total += pa[0].abs_diff(pb[0]) as u32;
        total += pa[1].abs_diff(pb[1]) as u32;
        total += pa[2].abs_diff(pb[2]) as u32;
    }
    total
}

/// Identifies the X sample columns that actually changed between `prev` and
/// `next` inside the vertical interior band. Automatically excludes static
/// sidebars (e.g. VS Code / Slack / Antigravity side panels) so overlap
/// detection locks cleanly onto the scrolling column.
fn active_scrolling_columns(
    prev: &Frame,
    next: &Frame,
    band_top: usize,
    band_bottom: usize,
) -> Vec<usize> {
    let w = prev.width() as usize;
    let all_cols: Vec<usize> = (0..ROW_SAMPLES)
        .map(|i| ((i * w) / ROW_SAMPLES).min(w.saturating_sub(1)))
        .collect();
    let band_h = band_bottom.saturating_sub(band_top);
    let y_stride = (band_h / 32).max(1);
    let pa = prev.pixels();
    let pb = next.pixels();

    let mut active = Vec::new();
    for &x in &all_cols {
        let mut diff_sum: u64 = 0;
        let mut count: u64 = 0;
        for y in (band_top..band_bottom).step_by(y_stride) {
            let p = (y * w + x) * 4;
            if p + 2 < pa.len() && p + 2 < pb.len() {
                diff_sum += pa[p].abs_diff(pb[p]) as u64
                    + pa[p + 1].abs_diff(pb[p + 1]) as u64
                    + pa[p + 2].abs_diff(pb[p + 2]) as u64;
                count += 3;
            }
        }
        if count > 0 && (diff_sum as f64 / count as f64) >= 1.8 {
            active.push(x);
        }
    }

    if active.len() >= 4 {
        active
    } else {
        Vec::new()
    }
}

/// Estimates how many pixels `next` scrolled downward relative to `prev`.
/// Returns `0` if the two frames are effectively identical (bottom of page) or
/// if no clean overlap exists (preventing duplicate repeated blocks).
/// Returns `(dy, header_rows, footer_rows)`.
pub fn detect_vertical_scroll(prev: &Frame, next: &Frame) -> (usize, usize, usize) {
    let h = prev.height().min(next.height()) as usize;
    if h < 24 || prev.width() != next.width() {
        return (0, 0, 0);
    }

    // Ignore sticky header/footer bands (and OS taskbar) when matching content.
    let margin = (h / 10).min(120);
    let band_top = margin;
    let band_bottom = h.saturating_sub(margin);
    let band_h = band_bottom.saturating_sub(band_top);
    if band_h < 16 {
        return (0, 0, 0);
    }

    // Lock strictly onto columns that actually moved (ignores static sidebars).
    let active_cols = active_scrolling_columns(prev, next, band_top, band_bottom);
    if active_cols.is_empty() {
        return (0, margin, margin);
    }

    let sig_a = compute_row_signatures_in_columns(prev, &active_cols);
    let sig_b = compute_row_signatures_in_columns(next, &active_cols);
    let channels_per_row = (active_cols.len() * 3) as u64;

    let min_dy = 8usize;
    let max_dy = (band_h * 4 / 5)
        .max(min_dy + 1)
        .min(band_h.saturating_sub(8));

    let mut best_dy = 0usize;
    let mut best_score = f64::MAX;

    // Coarse search (step 2) over the active scrolling columns only.
    for dy in (min_dy..=max_dy).step_by(2) {
        let overlap = band_h - dy;
        let stride = (overlap / 40).max(1);
        let mut err: u64 = 0;
        let mut samples: u64 = 0;
        for off in (0..overlap).step_by(stride) {
            let ya = band_top + dy + off;
            let yb = band_top + off;
            err += row_diff_slice(&sig_a[ya], &sig_b[yb]) as u64;
            samples += channels_per_row;
        }
        if samples > 0 {
            let score = err as f64 / samples as f64;
            if score < best_score {
                best_score = score;
                best_dy = dy;
            }
        }
    }

    let refine_lo = best_dy.saturating_sub(3).max(min_dy);
    let refine_hi = (best_dy + 3).min(max_dy);
    for dy in refine_lo..=refine_hi {
        let overlap = band_h - dy;
        let stride = (overlap / 64).max(1);
        let mut err: u64 = 0;
        let mut samples: u64 = 0;
        for off in (0..overlap).step_by(stride) {
            let ya = band_top + dy + off;
            let yb = band_top + off;
            err += row_diff_slice(&sig_a[ya], &sig_b[yb]) as u64;
            samples += channels_per_row;
        }
        if samples > 0 {
            let score = err as f64 / samples as f64;
            if score < best_score {
                best_score = score;
                best_dy = dy;
            }
        }
    }

    // Require a genuinely confident pixel-overlap match: never blindly append a
    // fallback chunk that would duplicate content vertically.
    if best_score > 16.0 {
        return (0, margin, margin);
    }

    (best_dy, margin, margin)
}

/// Stitches a sequence of vertically-scrolled frames into one tall RGBA image.
pub fn stitch_scroll_frames(frames: &[Frame]) -> Result<Frame, String> {
    let first = frames
        .first()
        .ok_or_else(|| "aucune étape capturée pour l'assemblage défilant".to_owned())?;
    if frames.len() == 1 {
        return Frame::new(first.width(), first.height(), first.pixels().to_vec());
    }

    let width = first.width() as usize;
    let first_h = first.height() as usize;
    let row_bytes = width * 4;

    // Collect `(frame_idx, dy, header_rows, footer_rows)` for non-duplicate steps.
    let mut strips: Vec<(usize, usize, usize, usize)> = Vec::new();
    let mut prev_idx = 0usize;
    let mut total_height = first_h;

    for idx in 1..frames.len() {
        let (dy, header_rows, footer_rows) =
            detect_vertical_scroll(&frames[prev_idx], &frames[idx]);
        if dy == 0 {
            continue;
        }
        if (total_height + dy) as u32 > MAX_STITCHED_HEIGHT {
            break;
        }
        strips.push((idx, dy, header_rows, footer_rows));
        total_height += dy;
        prev_idx = idx;
    }

    if strips.is_empty() {
        return Frame::new(first.width(), first.height(), first.pixels().to_vec());
    }

    let mut out = vec![0u8; total_height * row_bytes];

    // Copy the first frame up to the interior bottom (saving the footer for the very end).
    let last_footer = strips.last().map(|s| s.3).unwrap_or(0).min(first_h / 4);
    let initial_body_h = first_h.saturating_sub(last_footer);
    out[..initial_body_h * row_bytes]
        .copy_from_slice(&first.pixels()[..initial_body_h * row_bytes]);
    let mut cursor_y = initial_body_h;

    for &(frame_idx, dy, _header_rows, footer_rows) in &strips {
        let frame = &frames[frame_idx];
        let fh = frame.height() as usize;
        let effective_footer = footer_rows.min(fh / 4);
        let content_end = fh.saturating_sub(effective_footer);
        let src_start = content_end.saturating_sub(dy);
        let copy_rows = content_end
            .saturating_sub(src_start)
            .min(total_height - cursor_y);

        let src_off = src_start * row_bytes;
        let dst_off = cursor_y * row_bytes;
        let len = copy_rows * row_bytes;
        if src_off + len <= frame.pixels().len() && dst_off + len <= out.len() {
            out[dst_off..dst_off + len].copy_from_slice(&frame.pixels()[src_off..src_off + len]);
        }
        cursor_y += copy_rows;
    }

    // Append the final frame's bottom footer cleanly.
    if let Some(&(last_idx, _, _, _)) = strips.last() {
        let last_frame = &frames[last_idx];
        let lh = last_frame.height() as usize;
        let remain = total_height.saturating_sub(cursor_y).min(lh);
        let src_start = lh.saturating_sub(remain);
        let len = remain * row_bytes;
        let src_off = src_start * row_bytes;
        let dst_off = cursor_y * row_bytes;
        if src_off + len <= last_frame.pixels().len() && dst_off + len <= out.len() {
            out[dst_off..dst_off + len]
                .copy_from_slice(&last_frame.pixels()[src_off..src_off + len]);
        }
    }

    Frame::new(first.width(), total_height as u32, out)
}

// ---------------------------------------------------------------------------
// Native Windows wheel scroll helper for Auto-Scroll mode
// ---------------------------------------------------------------------------

#[cfg(windows)]
fn send_wheel_down(notches: i32) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_MOUSE, MOUSEEVENTF_WHEEL, MOUSEINPUT,
    };

    // Negative delta scrolls downward (`WHEEL_DELTA` = 120 per notch).
    let input = INPUT {
        r#type: INPUT_MOUSE,
        Anonymous: INPUT_0 {
            mi: MOUSEINPUT {
                dx: 0,
                dy: 0,
                mouseData: (-120i32 * notches) as u32,
                dwFlags: MOUSEEVENTF_WHEEL,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };
    unsafe {
        let _ = SendInput(&[input], std::mem::size_of::<INPUT>() as i32);
    }
}

#[cfg(not(windows))]
fn send_wheel_down(_notches: i32) {
    // Non-Windows platforms use the manual step-by-step scroll capture flow.
}

// ---------------------------------------------------------------------------
// Tauri IPC commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn start_scroll_capture(
    app: AppHandle,
    webview: Webview,
    monitor_id: Option<u32>,
) -> Result<ScrollSessionStatus, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "start_scroll_capture",
    )?;

    let effective_monitor = monitor_id.or_else(|| {
        app.try_state::<prefs::StudioPrefs>()
            .and_then(|p| p.selected_monitor_id())
    });

    let (frame, monitor) =
        tauri::async_runtime::spawn_blocking(move || capture::capture_monitor(effective_monitor))
            .await
            .map_err(|e| format!("capture défilante interrompue : {e}"))??;

    let session = app
        .try_state::<ScrollSession>()
        .ok_or_else(|| "session de capture défilante non initialisée".to_owned())?;
    let mut guard = session.inner.lock().unwrap_or_else(|p| p.into_inner());
    let monitor_name = monitor.name.clone();
    *guard = Some(ActiveScroll {
        monitor_id: Some(monitor.id),
        monitor_name: monitor_name.clone(),
        frames: vec![frame],
    });

    Ok(ScrollSessionStatus {
        active: true,
        step_count: 1,
        max_steps: MAX_SCROLL_FRAMES,
        monitor_name,
        duplicate_skipped: false,
    })
}

#[tauri::command]
pub async fn capture_scroll_step(
    app: AppHandle,
    webview: Webview,
) -> Result<ScrollSessionStatus, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "capture_scroll_step",
    )?;

    let monitor_id = {
        let session = app
            .try_state::<ScrollSession>()
            .ok_or_else(|| "session de capture défilante non initialisée".to_owned())?;
        let guard = session.inner.lock().unwrap_or_else(|p| p.into_inner());
        let active = guard
            .as_ref()
            .ok_or_else(|| "aucune capture défilante en cours".to_owned())?;
        if active.frames.len() >= MAX_SCROLL_FRAMES {
            return Ok(ScrollSessionStatus {
                active: true,
                step_count: active.frames.len(),
                max_steps: MAX_SCROLL_FRAMES,
                monitor_name: active.monitor_name.clone(),
                duplicate_skipped: true,
            });
        }
        active.monitor_id
    };

    let (frame, _) =
        tauri::async_runtime::spawn_blocking(move || capture::capture_monitor(monitor_id))
            .await
            .map_err(|e| format!("étape défilante interrompue : {e}"))??;

    let session = app
        .try_state::<ScrollSession>()
        .ok_or_else(|| "session de capture défilante non initialisée".to_owned())?;
    let mut guard = session.inner.lock().unwrap_or_else(|p| p.into_inner());
    let active = guard
        .as_mut()
        .ok_or_else(|| "aucune capture défilante en cours".to_owned())?;

    let duplicate = active
        .frames
        .last()
        .map(|prev| detect_vertical_scroll(prev, &frame).0 == 0)
        .unwrap_or(false);

    if !duplicate {
        active.frames.push(frame);
    }

    Ok(ScrollSessionStatus {
        active: true,
        step_count: active.frames.len(),
        max_steps: MAX_SCROLL_FRAMES,
        monitor_name: active.monitor_name.clone(),
        duplicate_skipped: duplicate,
    })
}

#[tauri::command]
pub async fn finish_scroll_capture(
    app: AppHandle,
    webview: Webview,
) -> Result<tray::TrayItem, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "finish_scroll_capture",
    )?;

    let taken = {
        let session = app
            .try_state::<ScrollSession>()
            .ok_or_else(|| "session de capture défilante non initialisée".to_owned())?;
        let mut guard = session.inner.lock().unwrap_or_else(|p| p.into_inner());
        guard
            .take()
            .ok_or_else(|| "aucune capture défilante en cours".to_owned())?
    };

    let step_count = taken.frames.len();
    let monitor_name = taken.monitor_name;
    let stitched =
        tauri::async_runtime::spawn_blocking(move || stitch_scroll_frames(&taken.frames))
            .await
            .map_err(|e| format!("assemblage interrompu : {e}"))??;

    clipboard::copy_selection(&app, &stitched)?;
    let label = format!("Défilante ({step_count} vues) · {monitor_name}");
    tray::record_capture(&app, &stitched, "scroll", &label)
        .ok_or_else(|| "impossible d'enregistrer la capture défilante dans le bac".to_owned())
}

#[tauri::command]
pub fn cancel_scroll_capture(app: AppHandle, webview: Webview) -> Result<(), String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "cancel_scroll_capture",
    )?;
    if let Some(session) = app.try_state::<ScrollSession>() {
        let mut guard = session.inner.lock().unwrap_or_else(|p| p.into_inner());
        *guard = None;
    }
    Ok(())
}

/// Automated scrolling capture: hides Cliché if overlapping, waits 1.5 s so the
/// user can place the cursor on the target page, scrolls down automatically on
/// Windows until the bottom is reached (or `max_steps`), and stitches cleanly.
#[tauri::command]
pub async fn run_auto_scroll_capture(
    app: AppHandle,
    webview: Webview,
    monitor_id: Option<u32>,
    max_steps: Option<u32>,
) -> Result<tray::TrayItem, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "run_auto_scroll_capture",
    )?;

    let effective_monitor = monitor_id.or_else(|| {
        app.try_state::<prefs::StudioPrefs>()
            .and_then(|p| p.selected_monitor_id())
    });
    let limit = max_steps.unwrap_or(10).clamp(2, MAX_SCROLL_FRAMES as u32) as usize;

    let should_hide = launch::main_window_overlaps_monitor(&app, effective_monitor);
    let hid = if should_hide {
        launch::hide_main_window(&app)
    } else {
        false
    };

    let result = tauri::async_runtime::spawn_blocking(move || {
        // Give the user 1.5 s to position the mouse cursor on the scrollable area.
        std::thread::sleep(Duration::from_millis(1500));

        let (first, monitor) = capture::capture_monitor(effective_monitor)?;
        let mut frames = vec![first];
        let mut consecutive_same = 0u8;

        for _ in 1..limit {
            send_wheel_down(3);
            std::thread::sleep(Duration::from_millis(450));
            let (next, _) = capture::capture_monitor(Some(monitor.id))?;
            let dy = frames
                .last()
                .map(|prev| detect_vertical_scroll(prev, &next).0)
                .unwrap_or(0);
            if dy == 0 {
                consecutive_same += 1;
                if consecutive_same >= 2 {
                    break;
                }
            } else {
                consecutive_same = 0;
                frames.push(next);
            }
        }

        let count = frames.len();
        let stitched = stitch_scroll_frames(&frames)?;
        Ok::<(Frame, String, usize), String>((stitched, monitor.name, count))
    })
    .await
    .map_err(|e| format!("capture défilante auto interrompue : {e}"));

    if hid {
        launch::restore_main_window(&app);
    }

    let (stitched, monitor_name, count) = result??;
    clipboard::copy_selection(&app, &stitched)?;
    let label = format!("Défilante auto ({count} vues) · {monitor_name}");
    tray::record_capture(&app, &stitched, "scroll", &label)
        .ok_or_else(|| "impossible d'enregistrer la capture défilante dans le bac".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn synthetic_page_frame(width: u32, height: u32, scroll_y: u32) -> Frame {
        let mut rgba = vec![0u8; (width * height * 4) as usize];
        for y in 0..height {
            let page_y = if y < 20 || y >= height - 20 {
                // Static sticky header & footer
                y
            } else {
                y + scroll_y
            };
            for x in 0..width {
                let idx = ((y * width + x) * 4) as usize;
                let r = ((page_y * 7 + x * 3) % 251) as u8;
                let g = ((page_y * 13 + x * 5) % 241) as u8;
                let b = ((page_y * 17 + x * 11) % 233) as u8;
                rgba[idx] = r;
                rgba[idx + 1] = g;
                rgba[idx + 2] = b;
                rgba[idx + 3] = 255;
            }
        }
        Frame::new(width, height, rgba).expect("valid synthetic frame")
    }

    #[test]
    fn detects_exact_scroll_offset_and_stitches_seamless_tall_image() {
        let f1 = synthetic_page_frame(200, 200, 0);
        let f2 = synthetic_page_frame(200, 200, 80);
        let f3 = synthetic_page_frame(200, 200, 160);

        let (dy1, _, _) = detect_vertical_scroll(&f1, &f2);
        assert_eq!(dy1, 80, "expected exact 80px scroll offset");

        let (dy_dup, _, _) = detect_vertical_scroll(&f3, &f3);
        assert_eq!(dy_dup, 0, "identical frame must report 0px scroll");

        let stitched = stitch_scroll_frames(&[f1, f2, f3]).expect("stitch succeeds");
        assert_eq!(stitched.width(), 200);
        assert_eq!(stitched.height(), 360);
    }

    #[test]
    fn ignores_wide_static_sidebars_and_locks_onto_center_scrolling_column() {
        let make = |scroll_y: u32| -> Frame {
            let (w, h) = (320u32, 240u32);
            let mut rgba = vec![0u8; (w * h * 4) as usize];
            for y in 0..h {
                for x in 0..w {
                    let idx = ((y * w + x) * 4) as usize;
                    // Left & right 30% sidebars stay completely static (like IDE/chat apps)
                    let in_center = (96..224).contains(&x) && (24..(h - 24)).contains(&y);
                    let py = if in_center { y + scroll_y } else { y };
                    rgba[idx] = if in_center {
                        ((py * 11 + x * 5) % 251) as u8
                    } else {
                        24
                    };
                    rgba[idx + 1] = if in_center {
                        ((py * 17 + x * 3) % 241) as u8
                    } else {
                        26
                    };
                    rgba[idx + 2] = if in_center {
                        ((py * 23 + x * 7) % 233) as u8
                    } else {
                        32
                    };
                    rgba[idx + 3] = 255;
                }
            }
            Frame::new(w, h, rgba).expect("valid sidebar frame")
        };

        let a = make(0);
        let b = make(64);
        let c = make(128);
        assert_eq!(detect_vertical_scroll(&a, &b).0, 64);
        let stitched = stitch_scroll_frames(&[a, b, c]).expect("sidebar stitch succeeds");
        assert_eq!(stitched.height(), 240 + 64 + 64);
    }
}
