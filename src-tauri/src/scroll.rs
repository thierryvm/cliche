//! Scrolling capture engine: captures sequential vertical frames (either
//! step-by-step manually across all OSes, or automatically via native wheel
//! scrolling on Windows) and stitches them seamlessly by detecting exact
//! vertical pixel overlap while ignoring sticky headers/footers.

use std::ops::Range;
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager, Webview};

use crate::capture::{self, Frame};
use crate::{ipc, launch, prefs, tray};

const MAX_SCROLL_FRAMES: usize = 25;
const MAX_STITCHED_HEIGHT: u32 = 18_000;
/// The automatic mode may take more views, as long as they fit in this many bytes.
const MAX_AUTO_FRAMES: usize = 40;
const MAX_AUTO_BYTES: usize = 900 * 1024 * 1024;
/// Columns read across a frame, and how many of those that changed have a vote.
const COLUMN_SAMPLES: usize = 1280;
const VOTERS: usize = 160;
/// How many shifts the quick count hands over to the full one.
const FINALISTS: usize = 60;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScrollSessionStatus {
    pub active: bool,
    pub step_count: usize,
    pub max_steps: usize,
    pub monitor_name: String,
    pub duplicate_skipped: bool,
    /// The page moved, but nothing says by how much: the view was not kept.
    pub overlap_missing: bool,
}

/// A finished scrolling capture, and what the person must know about it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScrollResult {
    pub item: tray::TrayItem,
    /// Set when the picture stops before the end of the page.
    pub warning: Option<String>,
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

type Rgb = [u8; 3];

/// Whether two pixels are the same to the eye.
fn alike(a: Rgb, b: Rgb) -> bool {
    a.iter()
        .zip(b)
        .map(|(x, y)| u16::from(x.abs_diff(y)))
        .sum::<u16>()
        <= 30
}

/// One column of pixels that changed between two frames, inside the band.
struct Column {
    before: Vec<Rgb>,
    after: Vec<Rgb>,
    /// Rows where the two differ.
    changed: Vec<usize>,
}

impl Column {
    fn read(prev: &Frame, next: &Frame, x: usize, band: Range<usize>) -> Self {
        let w = prev.width() as usize;
        let pixels = |frame: &Frame| -> Vec<Rgb> {
            band.clone()
                .filter_map(|y| {
                    let p = (y * w + x) * 4;
                    frame.pixels().get(p..p + 3)?.try_into().ok()
                })
                .collect()
        };
        let (before, after) = (pixels(prev), pixels(next));
        let changed = (0..before.len().min(after.len()))
            .filter(|&y| !alike(before[y], after[y]))
            .collect();
        Self {
            before,
            after,
            changed,
        }
    }

    /// Share of the changed pixels that a shift of `dy` rows does not explain, or
    /// `None` when the shift leaves none of them to look at.
    fn unexplained(&self, dy: usize) -> Option<f64> {
        let last = self.before.len() - dy;
        let seen = self.changed.partition_point(|&y| y < last);
        let wrong = self.changed[..seen]
            .iter()
            .filter(|&&y| !alike(self.before[y + dy], self.after[y]))
            .count();
        (seen > 0).then_some(wrong as f64 / seen as f64)
    }
}

/// The columns that changed between two frames. Static sidebars (VS Code, Slack…)
/// are left out.
fn changed_columns(prev: &Frame, next: &Frame) -> Vec<Column> {
    let w = prev.width() as usize;
    let h = prev.height().min(next.height()) as usize;
    let band = edge_rows(h)..h - edge_rows(h);
    let samples = COLUMN_SAMPLES.min(w);
    (0..samples)
        .map(|i| Column::read(prev, next, i * w / samples, band.clone()))
        .filter(|column| column.changed.len() >= 4)
        .collect()
}

/// What happened between two frames of the same screen.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Shift {
    /// The page did not move.
    Still,
    /// The page went down by this many pixels.
    Down(usize),
    /// Something changed, and no single shift explains it: joining the two frames
    /// would repeat or lose lines.
    Unclear,
}

/// Rows left out at the top and at the bottom: window bars, taskbar.
fn edge_rows(height: usize) -> usize {
    (height / 10).min(120)
}

/// What each shift leaves unexplained, the best first. A shift that leaves most
/// columns nothing to look at is no answer.
fn count_votes(voters: &[&Column], shifts: impl Iterator<Item = usize>) -> Vec<(f64, usize)> {
    let mut scores: Vec<(f64, usize)> = shifts
        .filter_map(|dy| {
            let votes: Vec<f64> = voters.iter().filter_map(|c| c.unexplained(dy)).collect();
            (votes.len() * 2 >= voters.len())
                .then(|| (votes.iter().sum::<f64>() / votes.len() as f64, dy))
        })
        .collect();
    scores.sort_by(|x, y| x.0.total_cmp(&y.0));
    scores
}

/// How far `next` scrolled down relative to `prev`.
///
/// Only the pixels that CHANGED are asked for an explanation, so a fixed header is
/// not held against the right answer. Every column has one vote, so a scrollbar,
/// which never moves like the page, is outvoted. The answer must also stand clear
/// of every other: lines of code and table rows are alike and evenly spaced, and
/// taking the first shift that looked right lost whole rows.
pub fn detect_vertical_scroll(prev: &Frame, next: &Frame) -> Shift {
    let h = prev.height().min(next.height()) as usize;
    if h < 24 || prev.width() != next.width() {
        return Shift::Unclear;
    }
    let columns = changed_columns(prev, next);
    let rows = h - 2 * edge_rows(h);

    // A clock or a blinking cursor is not a page that moved: a page changes over most
    // of its height. In a log, where every line starts alike, a few digits are all
    // that changes, so the width says nothing.
    let mut moved = vec![false; rows];
    for &y in columns.iter().flat_map(|column| &column.changed) {
        moved[y] = true;
    }
    if moved.iter().filter(|moved| **moved).count() * 10 < rows {
        return Shift::Still;
    }

    let voters: Vec<&Column> = columns
        .iter()
        .step_by(columns.len().div_ceil(VOTERS))
        .collect();
    // A quick count with a few voters ranks every shift, all of them settle the best.
    let few: Vec<&Column> = voters.iter().copied().step_by(4).collect();
    let mut ranked = count_votes(&few, 1..=rows * 4 / 5);
    // Measured against an ordinary wrong shift: on a page that is mostly white, even
    // that one explains a lot.
    let usual = ranked
        .get(ranked.len() / 2)
        .map_or(0.0, |(score, _)| *score);
    ranked.truncate(FINALISTS);
    let scores = count_votes(&voters, ranked.into_iter().map(|(_, dy)| dy));

    let Some(&(best, dy)) = scores.first() else {
        return Shift::Unclear;
    };
    let rival = scores
        .iter()
        .find(|(_, other)| other.abs_diff(dy) > 2)
        .map_or(f64::MAX, |(score, _)| *score);
    // Ruled lines from one side to the other bring every rival close, in a table under a
    // header that stays. A shift that explains EVERYTHING needs less of a lead: a rival
    // that leaves something out is wrong, however little it is.
    let lead = if best <= usual * 0.01 { 0.05 } else { 0.15 };
    if best > usual * 0.3 || rival - best < usual * lead {
        return Shift::Unclear;
    }
    Shift::Down(dy)
}

/// How many rows the page moves in: from the first row that changed to the last.
fn moving_rows(prev: &Frame, next: &Frame) -> usize {
    let columns = changed_columns(prev, next);
    let first = columns.iter().filter_map(|c| c.changed.first()).min();
    let last = columns.iter().filter_map(|c| c.changed.last()).max();
    match (first, last) {
        (Some(first), Some(last)) => last - first + 1,
        _ => 0,
    }
}

/// How far to turn the wheel for the next view: half of what is seen of the page, so the
/// other half shows where the two views meet. At most twice the last turn, because one
/// measure can be off.
fn next_turn(last_turn: i32, rows_per_notch: usize, visible_rows: usize) -> i32 {
    let wanted = visible_rows / 2 / rows_per_notch.max(1);
    i32::try_from(wanted)
        .unwrap_or(i32::MAX)
        .clamp(1, last_turn.saturating_mul(2).clamp(1, 12))
}

/// Rows at the bottom that stayed put between two steps, a message bar for instance:
/// they must appear once, at the very end.
fn fixed_foot(prev: &Frame, next: &Frame) -> usize {
    let h = prev.height().min(next.height()) as usize;
    let edge = edge_rows(h);
    let columns = changed_columns(prev, next);
    let mut moved = vec![0usize; h - 2 * edge];
    for &y in columns.iter().flat_map(|column| &column.changed) {
        moved[y] += 1;
    }
    // A scrollbar alone does not make a row that scrolls.
    let enough = (columns.len() / 20).max(1);
    let still = moved.iter().rev().take_while(|&&n| n < enough).count();
    (edge + still).min(h / 3)
}

/// Stitches a sequence of vertically-scrolled frames into one tall RGBA image, and
/// says whether every frame is in it.
pub fn stitch_scroll_frames(frames: &[Frame]) -> Result<(Frame, bool), String> {
    let first = frames.first().ok_or_else(|| {
        tr!(
            "aucune étape capturée pour l'assemblage défilant",
            "no steps were captured, so there is nothing to combine"
        )
    })?;
    if frames.len() == 1 {
        let only = Frame::new(first.width(), first.height(), first.pixels().to_vec())?;
        return Ok((only, true));
    }

    let width = first.width() as usize;
    let first_h = first.height() as usize;
    let row_bytes = width * 4;

    let mut footer = edge_rows(first_h);
    // `(frame_idx, dy)` for the frames that brought something new.
    let mut strips: Vec<(usize, usize)> = Vec::new();
    let mut prev_idx = 0usize;
    let mut total_height = first_h;
    let mut complete = true;

    for idx in 1..frames.len() {
        let dy = match detect_vertical_scroll(&frames[prev_idx], &frames[idx]) {
            Shift::Down(dy) => dy,
            Shift::Still => continue,
            Shift::Unclear => {
                complete = false;
                break;
            }
        };
        if (total_height + dy) as u32 > MAX_STITCHED_HEIGHT {
            complete = false;
            break;
        }
        footer = footer.max(fixed_foot(&frames[prev_idx], &frames[idx]));
        strips.push((idx, dy));
        total_height += dy;
        prev_idx = idx;
    }

    if strips.is_empty() {
        let only = Frame::new(first.width(), first.height(), first.pixels().to_vec())?;
        return Ok((only, complete));
    }

    let mut out = vec![0u8; total_height * row_bytes];

    // Copy the first frame up to the interior bottom (saving the footer for the very end).
    let initial_body_h = first_h - footer;
    out[..initial_body_h * row_bytes]
        .copy_from_slice(&first.pixels()[..initial_body_h * row_bytes]);
    let mut cursor_y = initial_body_h;

    for &(frame_idx, dy) in &strips {
        let frame = &frames[frame_idx];
        let fh = frame.height() as usize;
        let content_end = fh.saturating_sub(footer);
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
    if let Some(&(last_idx, _)) = strips.last() {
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

    Ok((
        Frame::new(first.width(), total_height as u32, out)?,
        complete,
    ))
}

// ---------------------------------------------------------------------------
// Native Windows wheel scroll helper for Auto-Scroll mode
// ---------------------------------------------------------------------------

/// Turns the wheel under the pointer: down, or back up when `notches` is negative.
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
fn send_wheel_down(_notches: i32) {}

// ---------------------------------------------------------------------------
// Tauri IPC commands
// ---------------------------------------------------------------------------

/// Photographs a screen without Cliché in it. The window was left in the picture,
/// and as it never scrolls, no two steps could be joined.
fn photograph(
    app: &AppHandle,
    monitor_id: Option<u32>,
) -> Result<(Frame, capture::MonitorCandidate), String> {
    launch::without_main_window(app, monitor_id, || capture::capture_monitor(monitor_id))
}

fn cut_short() -> String {
    tr!(
        "Il manque peut-être le bas de la page : vérifiez la fin de l'image.",
        "The bottom of the page may be missing: check the end of the image."
    )
}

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

    let handle = app.clone();
    let (frame, monitor) =
        tauri::async_runtime::spawn_blocking(move || photograph(&handle, effective_monitor))
            .await
            .map_err(|e| {
                tr!(
                    "capture défilante interrompue : {e}",
                    "the scrolling capture was interrupted: {e}"
                )
            })??;

    let session = app.try_state::<ScrollSession>().ok_or_else(|| {
        tr!(
            "session de capture défilante non initialisée",
            "the scrolling capture is not ready"
        )
    })?;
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
        overlap_missing: false,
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
        let session = app.try_state::<ScrollSession>().ok_or_else(|| {
            tr!(
                "session de capture défilante non initialisée",
                "the scrolling capture is not ready"
            )
        })?;
        let guard = session.inner.lock().unwrap_or_else(|p| p.into_inner());
        let active = guard.as_ref().ok_or_else(|| {
            tr!(
                "aucune capture défilante en cours",
                "no scrolling capture in progress"
            )
        })?;
        if active.frames.len() >= MAX_SCROLL_FRAMES {
            return Ok(ScrollSessionStatus {
                active: true,
                step_count: active.frames.len(),
                max_steps: MAX_SCROLL_FRAMES,
                monitor_name: active.monitor_name.clone(),
                duplicate_skipped: true,
                overlap_missing: false,
            });
        }
        active.monitor_id
    };

    let handle = app.clone();
    let (frame, _) = tauri::async_runtime::spawn_blocking(move || photograph(&handle, monitor_id))
        .await
        .map_err(|e| {
            tr!(
                "étape défilante interrompue : {e}",
                "the scrolling step was interrupted: {e}"
            )
        })??;

    let session = app.try_state::<ScrollSession>().ok_or_else(|| {
        tr!(
            "session de capture défilante non initialisée",
            "the scrolling capture is not ready"
        )
    })?;
    let mut guard = session.inner.lock().unwrap_or_else(|p| p.into_inner());
    let active = guard.as_mut().ok_or_else(|| {
        tr!(
            "aucune capture défilante en cours",
            "no scrolling capture in progress"
        )
    })?;

    let shift = active
        .frames
        .last()
        .map_or(Shift::Unclear, |prev| detect_vertical_scroll(prev, &frame));
    if matches!(shift, Shift::Down(_)) {
        active.frames.push(frame);
    }

    Ok(ScrollSessionStatus {
        active: true,
        step_count: active.frames.len(),
        max_steps: MAX_SCROLL_FRAMES,
        monitor_name: active.monitor_name.clone(),
        duplicate_skipped: shift == Shift::Still,
        overlap_missing: shift == Shift::Unclear,
    })
}

#[tauri::command]
pub async fn finish_scroll_capture(
    app: AppHandle,
    webview: Webview,
) -> Result<ScrollResult, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "finish_scroll_capture",
    )?;

    let taken = {
        let session = app.try_state::<ScrollSession>().ok_or_else(|| {
            tr!(
                "session de capture défilante non initialisée",
                "the scrolling capture is not ready"
            )
        })?;
        let mut guard = session.inner.lock().unwrap_or_else(|p| p.into_inner());
        guard.take().ok_or_else(|| {
            tr!(
                "aucune capture défilante en cours",
                "no scrolling capture in progress"
            )
        })?
    };

    let step_count = taken.frames.len();
    let monitor_name = taken.monitor_name;
    let (stitched, complete) =
        tauri::async_runtime::spawn_blocking(move || stitch_scroll_frames(&taken.frames))
            .await
            .map_err(|e| {
                tr!(
                    "assemblage interrompu : {e}",
                    "combining the views was interrupted: {e}"
                )
            })??;

    let label = tr!(
        "Défilante ({step_count} vues) · {monitor_name}",
        "Scrolling ({step_count} views) · {monitor_name}"
    );
    Ok(ScrollResult {
        item: tray::record_then_copy(&app, &stitched, "scroll", &label)?,
        warning: (!complete).then(cut_short),
    })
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
) -> Result<ScrollResult, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "run_auto_scroll_capture",
    )?;

    // Only Windows lets Cliché turn the wheel. Elsewhere it photographed the same
    // screen three times and announced a success.
    if !cfg!(windows) {
        return Err(
            tr!("Le défilement automatique ne marche que sous Windows. Utilisez « Défilante manuelle » : vous faites défiler, Cliché assemble.", "Automatic scrolling only works on Windows. Use “Manual scrolling”: you scroll, Cliché combines the views."),
        );
    }

    let effective_monitor = monitor_id.or_else(|| {
        app.try_state::<prefs::StudioPrefs>()
            .and_then(|p| p.selected_monitor_id())
    });
    let limit = max_steps
        .unwrap_or(MAX_AUTO_FRAMES as u32)
        .clamp(2, MAX_AUTO_FRAMES as u32) as usize;

    let handle = app.clone();
    let (frames, monitor_name, reached_end) = tauri::async_runtime::spawn_blocking(move || {
        launch::without_main_window(&handle, effective_monitor, || {
            scroll_to_the_end(effective_monitor, limit)
        })
    })
    .await
    .map_err(|e| {
        tr!(
            "capture défilante auto interrompue : {e}",
            "the automatic scrolling capture was interrupted: {e}"
        )
    })??;

    let count = frames.len();
    if count == 1 {
        return Err(
            tr!("La page n'a pas défilé. Recommencez en laissant la souris posée au milieu de la page, ou utilisez « Défilante manuelle ».", "The page did not scroll. Try again with the mouse resting in the middle of the page, or use “Manual scrolling”."),
        );
    }
    let (stitched, complete) =
        tauri::async_runtime::spawn_blocking(move || stitch_scroll_frames(&frames))
            .await
            .map_err(|e| {
                tr!(
                    "assemblage interrompu : {e}",
                    "combining the views was interrupted: {e}"
                )
            })??;

    let label = tr!(
        "Défilante auto ({count} vues) · {monitor_name}",
        "Auto scrolling ({count} views) · {monitor_name}"
    );
    Ok(ScrollResult {
        item: tray::record_then_copy(&app, &stitched, "scroll", &label)?,
        warning: (!complete || !reached_end).then(cut_short),
    })
}

/// Turns the wheel and photographs until the page stops moving. The last value says
/// whether it did, or whether the capture had to stop before.
fn scroll_to_the_end(
    monitor_id: Option<u32>,
    limit: usize,
) -> Result<(Vec<Frame>, String, bool), String> {
    // Give the user 1.5 s to position the mouse cursor on the scrollable area.
    std::thread::sleep(Duration::from_millis(1500));

    let (first, monitor) = capture::capture_monitor(monitor_id)?;
    let limit = limit.min(MAX_AUTO_BYTES / first.pixels().len());
    let mut height = first.height() as usize;
    let mut last = first;
    let mut frames = Vec::new();
    let mut still = 0u8;
    let mut reached_end = false;
    let mut turn = 3;
    let mut rows_per_notch = 0usize;

    while frames.len() + 1 < limit {
        send_wheel_down(turn);
        // The first step sets the pace of the others: the page must have stopped sliding.
        std::thread::sleep(Duration::from_millis(if frames.is_empty() {
            900
        } else {
            450
        }));
        let look = |last: &Frame| -> Result<(Frame, Shift), String> {
            let (next, _) = capture::capture_monitor(Some(monitor.id))?;
            let shift = detect_vertical_scroll(last, &next);
            Ok((next, shift))
        };
        let (mut next, mut shift) = look(&last)?;
        if shift == Shift::Unclear {
            // Often a page still sliding or an image still loading.
            std::thread::sleep(Duration::from_millis(600));
            (next, shift) = look(&last)?;
        }
        if shift == Shift::Unclear && turn > 1 {
            // Perhaps too far: come back half-way, where more of the last view is left.
            let back = turn / 2;
            send_wheel_down(-back);
            turn -= back;
            std::thread::sleep(Duration::from_millis(600));
            (next, shift) = look(&last)?;
        }
        match shift {
            Shift::Down(dy) => {
                still = 0;
                height += dy;
                if height > MAX_STITCHED_HEIGHT as usize {
                    break;
                }
                rows_per_notch = rows_per_notch.max(dy / turn as usize);
                turn = next_turn(turn, rows_per_notch, moving_rows(&last, &next));
                frames.push(std::mem::replace(&mut last, next));
            }
            Shift::Still => {
                still += 1;
                if still >= 2 {
                    reached_end = true;
                    break;
                }
            }
            Shift::Unclear => break,
        }
    }
    frames.push(last);
    Ok((frames, monitor.name, reached_end))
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

        assert_eq!(detect_vertical_scroll(&f1, &f2), Shift::Down(80));
        assert_eq!(detect_vertical_scroll(&f3, &f3), Shift::Still);

        let (stitched, _) = stitch_scroll_frames(&[f1, f2, f3]).expect("stitch succeeds");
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
        assert_eq!(detect_vertical_scroll(&a, &b), Shift::Down(64));
        let (stitched, _) = stitch_scroll_frames(&[a, b, c]).expect("sidebar stitch succeeds");
        assert_eq!(stitched.height(), 240 + 64 + 64);
    }
    /// A page of evenly spaced lines, as code or a table: same height, same indent,
    /// only the words change. `same` makes every line identical.
    fn lines_page(rows: usize, same: bool) -> Vec<u8> {
        let (w, line) = (400usize, 20usize);
        let mut page = vec![255u8; w * rows * line * 4];
        for row in 0..rows {
            for glyph in 0..40usize {
                let cell = if same { glyph } else { row * 40 + glyph };
                // Scrambled twice, so that no two lines look alike.
                let mut seed = (cell + 1).wrapping_mul(0x9E37_79B9_7F4A_7C15);
                seed = (seed ^ (seed >> 29)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
                let seed = (seed >> 40) & 0xffff;
                if seed % 5 < 2 {
                    continue;
                }
                for y in 5..14 {
                    let x = 20 + glyph * 8 + (seed * 7 + y * 3) % 5;
                    let at = ((row * line + y) * w + x) * 4;
                    page[at..at + 3].fill(40);
                }
            }
        }
        page
    }

    fn view(page: &[u8], from: usize, height: usize) -> Frame {
        let row = 400 * 4;
        Frame::new(
            400,
            height as u32,
            page[from * row..(from + height) * row].to_vec(),
        )
        .expect("valid view")
    }

    #[test]
    fn joins_lines_of_code_without_losing_or_repeating_one() {
        let page = lines_page(120, false);
        let stops = [0usize, 207, 300, 521, 844, 853, 1100];
        let frames: Vec<Frame> = stops.iter().map(|&y| view(&page, y, 600)).collect();

        let (stitched, complete) = stitch_scroll_frames(&frames).expect("stitches");

        assert!(complete);
        assert_eq!(stitched.height(), 1700);
        assert_eq!(stitched.pixels(), &page[..1700 * 400 * 4]);
    }

    #[test]
    fn a_clock_in_a_corner_is_not_a_scroll() {
        let page = lines_page(40, false);
        let before = view(&page, 0, 600);
        let mut after = page.clone();
        for y in 300..320 {
            after[(y * 400 + 300) * 4..(y * 400 + 380) * 4].fill(0);
        }
        assert_eq!(
            detect_vertical_scroll(&before, &view(&after, 0, 600)),
            Shift::Still
        );
    }

    #[test]
    fn says_so_when_nothing_tells_the_lines_apart() {
        let page = lines_page(120, true);
        let (a, b) = (view(&page, 0, 600), view(&page, 47, 600));
        assert_eq!(detect_vertical_scroll(&a, &b), Shift::Unclear);
        assert!(!stitch_scroll_frames(&[a, b]).expect("stitches").1);
    }

    #[test]
    fn says_so_when_the_page_went_too_far() {
        let page = lines_page(120, false);
        let shift = detect_vertical_scroll(&view(&page, 0, 600), &view(&page, 900, 600));
        assert_eq!(shift, Shift::Unclear);
    }

    /// A table: rules from one side to the other every 41 rows, a few words at the left,
    /// a header and a footer that stay.
    fn table_view(scroll_y: usize) -> Frame {
        let (w, h, bar, line) = (1000usize, 800usize, 60usize, 41usize);
        let mut rgba = vec![255u8; w * h * 4];
        for y in 0..h {
            let stays = y < bar || y >= h - bar;
            let page_y = y + scroll_y;
            let (row, inside) = (page_y / line, page_y % line);
            for x in 0..w {
                let mut seed = ((row * 1000 + x / 6) + 1).wrapping_mul(0x9E37_79B9_7F4A_7C15);
                seed = (seed ^ (seed >> 29)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
                let word = x < 120 && (12..28).contains(&inside) && (seed >> 40) % 5 < 2;
                let ink = if stays {
                    30
                } else if inside == line - 1 {
                    200
                } else if word {
                    40
                } else {
                    continue;
                };
                rgba[(y * w + x) * 4..(y * w + x) * 4 + 3].fill(ink);
            }
        }
        Frame::new(w as u32, h as u32, rgba).expect("valid table")
    }

    #[test]
    fn a_table_with_full_width_rules_is_followed() {
        for (from, to) in [(0, 300), (300, 600), (600, 900), (900, 1310)] {
            assert_eq!(
                detect_vertical_scroll(&table_view(from), &table_view(to)),
                Shift::Down(to - from),
                "from {from} to {to}"
            );
        }
    }

    #[test]
    fn the_wheel_keeps_half_of_the_view_in_common() {
        // 100 rows a notch, 950 rows of page: 475 rows, so four notches.
        assert_eq!(next_turn(3, 100, 950), 4);
        // A small panel gets small steps, never none.
        assert_eq!(next_turn(3, 100, 260), 1);
        assert_eq!(next_turn(3, 100, 90), 1);
        // A first step cut short must not throw the page far away.
        assert_eq!(next_turn(3, 10, 950), 6);
        assert_eq!(next_turn(3, 0, 950), 6);
    }
}
