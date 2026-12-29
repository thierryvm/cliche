//! Veil-only Tauri IPC commands (`veil_ready`, `veil_decoded`, `veil_painted`,
//! `veil_selected`, `veil_confirmed`, `veil_dismissed`).

use std::sync::atomic::Ordering;

use tauri::{AppHandle, Manager, Webview};

use crate::capture;
use crate::clipboard;
use crate::film_zone::FilmZone;
use crate::geometry::{self, CssRect};
use crate::ipc;
use crate::timing::Timings;
use crate::{prefs, recorder, video};

use super::state::{AfterSelection, CopiedSize, Veil};
use super::window::{apply_monitor_bounds, hide_veil};
use super::{MARK_DECODED, MARK_PAINTED, MARK_SHOWN, VEIL_WINDOW_LABEL};

/// The phases the veil page may report through [`veil_ready`], in the order it
/// reaches them - and the ONLY strings this application will ever print for one.
pub(super) const READY_PHASES: [&str; 2] = ["loaded", SHOW_ENTERED];

/// The page has taken a capture in hand: its script is alive to the end.
const SHOW_ENTERED: &str = "show-entered";

/// Matches a phase reported by the page against [`READY_PHASES`].
///
/// Returns the static table entry, NEVER the caller's bytes, preventing terminal
/// log/ANSI injection over IPC. The comparison is exact: no trim, no case
/// folding, no prefix.
pub(super) fn known_phase(reported: &str) -> Option<&'static str> {
    READY_PHASES.into_iter().find(|known| *known == reported)
}

/// The line an unknown phase produces, reporting only its byte length and never
/// echoing untrusted IPC bytes to the terminal.
pub(super) fn refused_phase_line(reported_len: usize) -> String {
    format!(
        "[cliche] veil: a `veil_ready` phase of {reported_len} byte(s) is not one of \
         {READY_PHASES:?}; REFUSED, and what arrived is NOT printed - the phase is a string the \
         page chooses and this is a terminal"
    )
}

/// The veil page reporting that its script reached a named phase.
///
/// Takes no mark, shows no window and claims no run. It only notes that the page
/// is alive, for `pipeline::give_up_on_a_dead_page`. **Veil window only**, by capability AND in Rust.
#[tauri::command]
pub fn veil_ready(app: AppHandle, webview: Webview, phase: String) {
    if let Err(refused) = ipc::ensure_from(webview.label(), VEIL_WINDOW_LABEL, "veil_ready") {
        eprintln!("[cliche] veil: {refused}");
        return;
    }

    let Some(known) = known_phase(&phase) else {
        eprintln!("{}", refused_phase_line(phase.len()));
        return;
    };

    match app.try_state::<Veil>() {
        Some(veil) => {
            // `loaded` is sent before anything that can fail: it proves nothing.
            if known == SHOW_ENTERED {
                veil.page_answered();
            }
            println!(
                "[cliche] veil: ready `{known}` {milliseconds:.1} ms after the veil state was built",
                milliseconds = veil.since_start().as_secs_f64() * 1_000.0
            );
        }
        None => println!(
            "[cliche] veil: ready `{known}` (no veil state is managed, so this line has no elapsed)"
        ),
    }
}

/// The page's acknowledgement that the frozen frame is DECODED - and the call
/// that makes the veil window visible.
///
/// **Veil window only**, by capability AND in Rust.
#[tauri::command]
pub fn veil_decoded(app: AppHandle, webview: Webview, run: u64) {
    if let Err(refused) = ipc::ensure_from(webview.label(), VEIL_WINDOW_LABEL, "veil_decoded") {
        eprintln!("[cliche] veil: {refused}");
        return;
    }

    let Some(veil) = app.try_state::<Veil>() else {
        eprintln!("[cliche] veil: no veil state is managed; run {run} cannot be shown");
        return;
    };

    // Claimed first so stale acknowledgements and losers of the fallback race
    // are dropped cleanly before any mark is recorded.
    if !veil.claim_show(run) {
        return;
    }

    let Some(window) = app.get_webview_window(VEIL_WINDOW_LABEL) else {
        eprintln!("[cliche] veil: the veil window does not exist; run {run} cannot be shown");
        if let Some(timings) = app.try_state::<Timings>() {
            timings.abandon_run();
        }
        veil.release(run);
        crate::launch::restore_main_window(&app);
        return;
    };

    let timings = app.try_state::<Timings>();

    if let Some(timings) = &timings {
        timings.mark(MARK_DECODED);
    }

    if let Some((x, y, w, h)) = veil.get_target_bounds() {
        apply_monitor_bounds(&window, x, y, w, h);
    }
    if let Err(error) = window.show() {
        eprintln!("[cliche] veil: could not show the veil: {error}");
        if let Some(timings) = &timings {
            timings.abandon_run();
        }
        veil.release(run);
        crate::launch::restore_main_window(&app);
        return;
    }
    // Without focus, Escape never reaches the veil's document.
    if let Err(error) = window.set_focus() {
        eprintln!("[cliche] veil: could not focus the veil: {error}");
    }

    if let Some(timings) = &timings {
        timings.mark(MARK_SHOWN);
    }
}

/// The page's acknowledgement that the frozen image is on screen.
///
/// **Veil window only**, by capability AND in Rust.
#[tauri::command]
pub fn veil_painted(app: AppHandle, webview: Webview, run: u64) {
    if let Err(refused) = ipc::ensure_from(webview.label(), VEIL_WINDOW_LABEL, "veil_painted") {
        eprintln!("[cliche] veil: {refused}");
        return;
    }

    let Some(timings) = app.try_state::<Timings>() else {
        return;
    };
    timings.mark(MARK_PAINTED);
    timings.finish_run();

    let Some(veil) = app.try_state::<Veil>() else {
        return;
    };
    let painted = veil
        .painted
        .fetch_add(1, Ordering::Relaxed)
        .saturating_add(1);
    println!("[cliche] veil: run {run} painted ({painted} measured)");

    if crate::shortcut::report_due(painted) {
        println!("[cliche] veil: transport {}", veil.transport().describe());
        for line in timings.report().lines() {
            println!("[cliche] {line}");
        }
    }
}

/// Cuts the user's selection out of the frozen frame and puts it on the
/// clipboard and in the local session tray.
///
/// **Veil window only**, by capability AND in Rust.
#[tauri::command]
pub fn veil_selected(
    app: AppHandle,
    webview: Webview,
    run: u64,
    x0: f64,
    y0: f64,
    x1: f64,
    y1: f64,
) -> Result<CopiedSize, String> {
    // FIRST, before the frame is read, before anything is cut, before the
    // clipboard is touched.
    ipc::ensure_from(webview.label(), VEIL_WINDOW_LABEL, "veil_selected")?;

    let veil = app
        .try_state::<Veil>()
        .ok_or_else(|| "no veil state is managed; the selection cannot be cut".to_owned())?;
    let window = app
        .get_webview_window(VEIL_WINDOW_LABEL)
        .ok_or_else(|| "the veil window does not exist".to_owned())?;

    let scale = window
        .scale_factor()
        .map_err(|error| format!("could not read the veil window's scale factor: {error}"))?;

    let rectangle = geometry::to_physical(CssRect::from_corners(x0, y0, x1, y1)?, scale)?;

    // A click is not a drag: refused before cropping or releasing the frame.
    if !clipboard::is_worth_copying(rectangle.width(), rectangle.height()) {
        return Err(clipboard::too_small_line(
            rectangle.width(),
            rectangle.height(),
        ));
    }

    // Scoped so the lock is released before any Tauri window/clipboard call.
    let cut = {
        let held = veil.frame();
        let (staged, frame) = held
            .as_ref()
            .ok_or_else(|| "no frozen frame is being shown; there is nothing to cut".to_owned())?;

        if *staged != run {
            return Err(format!(
                "the selection belongs to run {run}, but run {staged} is the frame on \
                 screen; it was not cut"
            ));
        }

        capture::crop(frame, rectangle)?
    };

    if let Some(target) = veil.films(run) {
        let zone = FilmZone::new(target.screen, rectangle).ok_or_else(|| {
            tr!(
                "la zone dépasse de l'écran",
                "the region goes past the edge of the screen"
            )
        })?;
        // While the veil is still there: the zone can be made larger at once.
        if target.video.is_some() {
            video::ensure_large_enough(rectangle.width(), rectangle.height())?;
        }
        recorder::ensure_idle(&app)?;
        veil.release(run);
        // The veil goes first, and with no confirmation: it would be in the film.
        hide_veil(&window, "a zone to film");
        recorder::start_zone(&app, target.monitor, zone, target.video)?;
        if let Some(prefs) = app.try_state::<prefs::StudioPrefs>() {
            prefs.remember_film_zone(zone);
        }
        println!("[cliche] veil: run {run} films its zone");
        return Ok(CopiedSize {
            width: cut.width(),
            height: cut.height(),
            filming: true,
        });
    }

    println!(
        "[cliche] veil: run {run} selection {width}x{height} physical px at ({x}, {y}) - \
         {bytes} byte(s), from a CSS rectangle at scale {scale:.2}",
        width = cut.width(),
        height = cut.height(),
        x = rectangle.x(),
        y = rectangle.y(),
        bytes = cut.pixels().len(),
    );

    let outcome = clipboard::copy_capture(&app, &cut);

    // Applied for BOTH outcomes before `?` so refusal keeps pointer events.
    let after = AfterSelection::of(outcome.is_ok());
    if let Err(error) = window.set_ignore_cursor_events(after.click_through()) {
        eprintln!(
            "[cliche] veil: could not set the pointer pass-through to {}: {error}",
            after.click_through()
        );
    }

    let copied = outcome?;

    // Release the frozen frame once the copy has succeeded.
    *veil.frame() = None;

    println!(
        "{}",
        clipboard::success_line(
            run,
            cut.width(),
            cut.height(),
            cut.pixels().len(),
            copied.elapsed,
        )
    );

    if crate::shortcut::report_due(copied.copies) {
        if let Some(meter) = app.try_state::<clipboard::Meter>() {
            for line in meter.report_lines() {
                println!("[cliche] {line}");
            }
        }
    }

    // Record this region capture in the local session tray so multi-capture
    // batch pasting (CF_HDROP) and annotation editing work immediately.
    let _ = crate::tray::record_capture(&app, &cut, "region", &tr!("Zone", "Region"));

    Ok(CopiedSize {
        width: cut.width(),
        height: cut.height(),
        filming: false,
    })
}

/// The page saying the confirmation has had its time: take the veil down.
///
/// **Veil window only**, by capability AND in Rust.
#[tauri::command]
pub fn veil_confirmed(app: AppHandle, webview: Webview, run: u64) {
    if let Err(refused) = ipc::ensure_from(webview.label(), VEIL_WINDOW_LABEL, "veil_confirmed") {
        eprintln!("[cliche] veil: {refused}");
        return;
    }

    let Some(veil) = app.try_state::<Veil>() else {
        eprintln!("[cliche] veil: no veil state is managed; run {run} cannot close its veil");
        return;
    };

    let current = veil.current_run();
    if run != current {
        eprintln!(
            "[cliche] veil: run {run} asked to close its confirmation while run {current} is the \
             capture on screen; the veil was left up"
        );
        return;
    }

    let Some(window) = app.get_webview_window(VEIL_WINDOW_LABEL) else {
        eprintln!("[cliche] veil: the veil window does not exist; run {run} has nothing to close");
        return;
    };

    hide_veil(&window, "the confirmation");
    println!("[cliche] veil: run {run} confirmed; the veil is down");
}

/// Escape: close the veil and throw the run away (`abandon_run`).
///
/// **Veil window only**, by capability AND in Rust.
#[tauri::command]
pub fn veil_dismissed(app: AppHandle, webview: Webview) {
    if let Err(refused) = ipc::ensure_from(webview.label(), VEIL_WINDOW_LABEL, "veil_dismissed") {
        eprintln!("[cliche] veil: {refused}");
        return;
    }

    if let Some(timings) = app.try_state::<Timings>() {
        timings.abandon_run();
    }
    if let Some(veil) = app.try_state::<Veil>() {
        veil.release(veil.current_run());
    }
    if let Some(window) = app.get_webview_window(VEIL_WINDOW_LABEL) {
        hide_veil(&window, "Escape");
    }
    println!("[cliche] veil: dismissed");
}
