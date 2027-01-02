//! Capture-to-veil pipeline: frame staging, show-fallback timer, and transport B base64.

use std::time::Duration;

use tauri::{AppHandle, Manager};

use crate::capture::{self, MARK_CAPTURE};
use crate::compositor;
use crate::film_zone::Screen;
use crate::geometry::PhysicalRect;
use crate::recorder::Film;
use crate::timing::Timings;

use super::state::{FilmTarget, Transport, Veil};
use super::window::{apply_monitor_bounds, hide_veil, take_down_stale_veil};
use super::{MARK_TRANSPORT, VEIL_ORIGIN, VEIL_WINDOW_LABEL};

/// How long after the page was handed the frame the veil is shown ANYWAY.
///
/// Keeps a missing acknowledgement from turning the shortcut into "nothing
/// happens". A run rescued this way is ABANDONED, never measured.
pub(super) const SHOW_FALLBACK: Duration = Duration::from_millis(250);

/// How long a veil shown by the fallback may stay up with nothing answering
/// behind it. A page that is only slow answers as soon as its window is visible.
const DEAD_PAGE_DELAY: Duration = Duration::from_secs(3);

/// The `painted` p95 [`SHOW_FALLBACK`] is chosen against (94.3 ms, 18 clean
/// runs on 868ba0d, 4 September 2026). Held against `SHOW_FALLBACK` by a test.
#[cfg(test)]
pub(super) const DECODE_P95_MEASURED: Duration = Duration::from_micros(94_300);

/// Prefix of a transport-B data URL. Its bytes, plus the base64 alphabet, are
/// the only characters that can appear in the URL - none of them needs escaping
/// inside a double-quoted JavaScript string.
pub(super) const DATA_URL_PREFIX: &str = "data:image/png;base64,";

/// The 64 characters of standard base64, plus `=` for padding. Fixed, so that
/// [`push_base64`] provably cannot emit a quote, a backslash or a newline.
const BASE64_ALPHABET: [u8; 64] =
    *b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// One capture, start to finish. THE function under measurement.
///
/// Called by the global shortcut handler and by the benchmark, so that the two
/// paths differ only in what precedes this call - see `spawn_bench`.
///
/// Takes no `Result`: every failure is printed and abandons the run, because a
/// failed run that was counted as a fast one would poison the median.
pub fn perform_capture(app: &AppHandle) {
    let monitor_id = app
        .try_state::<crate::prefs::StudioPrefs>()
        .and_then(|prefs| prefs.selected_monitor_id());
    perform_capture_on(app, monitor_id);
}

/// Captures a region on the target monitor (explicit id, or monitor under cursor
/// / primary monitor when `None`), repositioning the preheated veil cleanly to
/// that monitor's physical bounds.
pub fn perform_capture_on(app: &AppHandle, monitor_id: Option<u32>) {
    run_veil(app, monitor_id, None);
}

/// The same veil, to choose the zone a GIF will film. The last one is drawn on it when
/// the screen has not changed.
pub fn choose_film_zone_on(app: &AppHandle, monitor_id: Option<u32>, film: Film) {
    run_veil(app, monitor_id, Some(film));
}

fn run_veil(app: &AppHandle, monitor_id: Option<u32>, film: Option<Film>) {
    // `try_state`, never `state`: `state` panics when the type was never
    // managed, and a panic on the hotkey thread ends the application.
    let Some(timings) = app.try_state::<Timings>() else {
        eprintln!("[cliche] veil: no timing instrument is managed; this run was not measured");
        return;
    };
    let Some(veil) = app.try_state::<Veil>() else {
        eprintln!("[cliche] veil: no veil state is managed; this run was not measured");
        return;
    };
    let Some(window) = app.get_webview_window(VEIL_WINDOW_LABEL) else {
        eprintln!("[cliche] veil: the veil window does not exist; this run was not measured");
        return;
    };

    // Before t0: a veil still up from the previous capture is not part of this one.
    if take_down_stale_veil(&window) {
        let _ = compositor::settle_after_hide(crate::launch::RECOMPOSE_SETTLE);
    }

    // t0: everything after this line is inside the 150 ms budget.
    timings.begin_run();

    let (frame, monitor) = match capture::capture_monitor(monitor_id) {
        Ok(result) => result,
        Err(error) => {
            eprintln!("[cliche] veil: capture failed: {error}");
            timings.abandon_run();
            crate::launch::restore_main_window(app);
            return;
        }
    };
    // Position and size the preheated veil onto the exact target monitor so
    // multi-monitor setups (e.g. primary 1080p + secondary 1440p with mixed DPI)
    // snap cleanly without Windows WM_DPICHANGED drift.
    veil.set_target_bounds((monitor.x, monitor.y, monitor.width, monitor.height));
    apply_monitor_bounds(&window, monitor.x, monitor.y, monitor.width, monitor.height);
    timings.mark(MARK_CAPTURE);

    let run = veil.next_run();
    // Written on every run: an ordinary capture must never start a recording.
    let screen = Screen {
        x: monitor.x,
        y: monitor.y,
        width: frame.width(),
        height: frame.height(),
    };
    veil.set_film(film.map(|video| {
        let target = FilmTarget {
            monitor: monitor.id,
            screen,
            video,
        };
        (run, target)
    }));
    let film = if let Some(video) = film {
        film_argument(
            app.try_state::<crate::prefs::StudioPrefs>()
                .and_then(|prefs| prefs.film_zone())
                .and_then(|zone| zone.proposed_on(screen)),
            video.is_some(),
        )
    } else {
        "null".to_owned()
    };

    let source = match veil.transport() {
        Transport::CustomProtocolBmp => match capture::encode_bmp(&frame) {
            Ok(bmp) => {
                *veil.pending() = Some((run, bmp));
                // Built from a constant and an integer: safe by construction in
                // the JS string literal below.
                format!("{VEIL_ORIGIN}/frame/{run}.bmp")
            }
            Err(error) => {
                eprintln!("[cliche] veil: BMP failed: {error}");
                timings.abandon_run();
                crate::launch::restore_main_window(app);
                return;
            }
        },
        Transport::DataUrlPng => match capture::encode_png(&frame) {
            Ok(png) => {
                let mut url =
                    String::with_capacity(DATA_URL_PREFIX.len() + png.len().div_ceil(3) * 4);
                url.push_str(DATA_URL_PREFIX);
                push_base64(&png, &mut url);
                url
            }
            Err(error) => {
                eprintln!("[cliche] veil: PNG failed: {error}");
                timings.abandon_run();
                crate::launch::restore_main_window(app);
                return;
            }
        },
    };
    timings.mark(MARK_TRANSPORT);

    // ORDER: hand the image over while the veil is STILL HIDDEN; `veil_decoded`
    // shows it once `HTMLImageElement.decode()` resolves, preventing stale
    // previous-capture flashes. `arm_show_fallback` rescues the window after
    // `SHOW_FALLBACK` if a hidden WebView2 ever stalls decode.
    if let Err(error) = window.eval(format!("window.__clicheShow(\"{source}\",{run},{film})")) {
        eprintln!("[cliche] veil: could not hand the frame to the page: {error}");
        timings.abandon_run();
        hide_veil(&window, "a frame the page was never handed");
        veil.release(run);
        return;
    }

    // Armed AFTER `eval` so the countdown starts once the page has its work.
    arm_show_fallback(app, run);

    // Kept AFTER `eval` so moving/dropping any previous frame stays off the
    // stretch between the shortcut and the image reaching the page.
    *veil.frame() = Some((run, frame));
}

/// What tells the page that this run chooses a zone to film: numbers and nothing else,
/// so there is nothing to escape in the script it goes into.
pub(super) fn film_argument(zone: Option<PhysicalRect>, video: bool) -> String {
    match zone {
        Some(zone) => format!(
            "{{zone:[{},{},{},{}],video:{video}}}",
            zone.x(),
            zone.y(),
            zone.width(),
            zone.height()
        ),
        None => format!("{{zone:null,video:{video}}}"),
    }
}

/// Shows the veil [`SHOW_FALLBACK`] from now, unless the page got there first.
///
/// A run rescued this way is ABANDONED (`abandon_run`, never `finish_run`), so
/// unknown timings never flatter the median.
fn arm_show_fallback(app: &AppHandle, run: u64) {
    let app = app.clone();

    std::thread::spawn(move || {
        std::thread::sleep(SHOW_FALLBACK);

        let Some(veil) = app.try_state::<Veil>() else {
            return;
        };

        // The claim IS the race: if `veil_decoded` or `Veil::release` arrived
        // first, this returns false and the timer was not needed.
        if !veil.claim_show(run) {
            return;
        }

        let Some(window) = app.get_webview_window(VEIL_WINDOW_LABEL) else {
            eprintln!(
                "[cliche] veil: run {run} was not acknowledged and the veil window does not \
                 exist; nothing can be shown"
            );
            if let Some(timings) = app.try_state::<Timings>() {
                timings.abandon_run();
            }
            veil.release(run);
            crate::launch::restore_main_window(&app);
            return;
        };

        if let Some((x, y, w, h)) = veil.get_target_bounds() {
            apply_monitor_bounds(&window, x, y, w, h);
        }
        if let Err(error) = window.show() {
            eprintln!("[cliche] veil: fallback could not show the veil: {error}");
            if let Some(timings) = app.try_state::<Timings>() {
                timings.abandon_run();
            }
            veil.release(run);
            crate::launch::restore_main_window(&app);
            return;
        }
        if let Err(error) = window.set_focus() {
            eprintln!("[cliche] veil: fallback could not focus the veil: {error}");
        }

        if let Some(timings) = app.try_state::<Timings>() {
            timings.abandon_run();
        }

        eprintln!(
            "[cliche] veil: run {run} did NOT acknowledge its decode within {SHOW_FALLBACK:?}; \
             the veil was shown by the FALLBACK and this run is NOT measured"
        );
        give_up_on_a_dead_page(&veil, &window, run);
    });
}

/// Takes the veil down when nothing answers behind it, and loads its page again.
///
/// The veil covers the whole screen, above everything, and its page is what
/// closes it. With a page whose script had died, it stayed there, black, until
/// the application was killed.
fn give_up_on_a_dead_page(veil: &Veil, window: &tauri::WebviewWindow, run: u64) {
    if !veil.is_unanswered(run) {
        return;
    }
    std::thread::sleep(DEAD_PAGE_DELAY);
    if !veil.is_unanswered(run) {
        return;
    }
    eprintln!("[cliche] veil: nothing answers behind the veil; taking it down and reloading it");
    veil.release(run);
    hide_veil(window, "a page that never answered");
    if let Err(error) = window.reload() {
        eprintln!("[cliche] veil: could not reload the page: {error}");
    }
}

/// Appends `bytes` to `out` as standard, padded base64.
///
/// Every index into [`BASE64_ALPHABET`] is masked to six bits, so it is in
/// `0..=63` by construction and cannot be out of bounds.
pub(super) fn push_base64(bytes: &[u8], out: &mut String) {
    let (chunks, remainder) = bytes.as_chunks::<3>();

    for &[first, second, third] in chunks {
        let group = (u32::from(first) << 16) | (u32::from(second) << 8) | u32::from(third);
        out.push(char::from(BASE64_ALPHABET[(group >> 18) as usize & 0x3F]));
        out.push(char::from(BASE64_ALPHABET[(group >> 12) as usize & 0x3F]));
        out.push(char::from(BASE64_ALPHABET[(group >> 6) as usize & 0x3F]));
        out.push(char::from(BASE64_ALPHABET[group as usize & 0x3F]));
    }

    match *remainder {
        [first] => {
            let group = u32::from(first) << 16;
            out.push(char::from(BASE64_ALPHABET[(group >> 18) as usize & 0x3F]));
            out.push(char::from(BASE64_ALPHABET[(group >> 12) as usize & 0x3F]));
            out.push_str("==");
        }
        [first, second] => {
            let group = (u32::from(first) << 16) | (u32::from(second) << 8);
            out.push(char::from(BASE64_ALPHABET[(group >> 18) as usize & 0x3F]));
            out.push(char::from(BASE64_ALPHABET[(group >> 12) as usize & 0x3F]));
            out.push(char::from(BASE64_ALPHABET[(group >> 6) as usize & 0x3F]));
            out.push('=');
        }
        _ => {}
    }
}
