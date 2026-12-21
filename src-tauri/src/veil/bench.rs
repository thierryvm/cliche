//! Automated latency benchmark harness driven by `CLICHE_BENCH`.

use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};

use crate::timing::Timings;

use super::pipeline::perform_capture;
use super::state::Veil;
use super::window::hide_veil;
use super::{BENCH_ENV, VEIL_WINDOW_LABEL};

/// How long a benchmark run waits for its acknowledgement before giving up.
pub(super) const BENCH_RUN_TIMEOUT: Duration = Duration::from_secs(3);

/// How long the veil stays hidden between benchmark runs.
///
/// Not cosmetic. Without it the window is already visible when the next run
/// starts, `show()` becomes a no-op, and `shown` measures nothing.
pub(super) const BENCH_SETTLE: Duration = Duration::from_millis(400);

/// How long the benchmark waits after startup before its first run, so the
/// veil's document has certainly finished loading.
const BENCH_WARMUP: Duration = Duration::from_secs(3);

/// Starts N automated runs when [`BENCH_ENV`] asks for them.
///
/// Calls [`perform_capture`] directly so the measured interval matches a real
/// hotkey press. Treat the benchmark as a floor and the keyboard as the
/// arbiter (calmer machine, warmer caches, dedicated thread).
pub fn spawn_bench(app: &AppHandle, runs: usize) {
    let app = app.clone();

    std::thread::spawn(move || {
        println!("[cliche] bench: {runs} run(s) requested; warming up for {BENCH_WARMUP:?}");
        std::thread::sleep(BENCH_WARMUP);

        for run in 1..=runs {
            if let Some(window) = app.get_webview_window(VEIL_WINDOW_LABEL) {
                hide_veil(&window, "a benchmark run");
            }
            std::thread::sleep(BENCH_SETTLE);

            let Some(veil) = app.try_state::<Veil>() else {
                eprintln!("[cliche] bench: no veil state; stopping");
                return;
            };
            let before = veil.painted.load(Ordering::Relaxed);

            perform_capture(&app);

            // `elapsed()` against a start, never `Instant::now() + timeout`
            // (which panics on overflow).
            let waiting_since = Instant::now();
            while veil.painted.load(Ordering::Relaxed) == before {
                if waiting_since.elapsed() >= BENCH_RUN_TIMEOUT {
                    eprintln!(
                        "[cliche] bench: run {run} of {runs} never acknowledged within \
                         {BENCH_RUN_TIMEOUT:?}; abandoning it"
                    );
                    if let Some(timings) = app.try_state::<Timings>() {
                        timings.abandon_run();
                    }
                    break;
                }
                std::thread::sleep(Duration::from_millis(2));
            }
        }

        if let Some(window) = app.get_webview_window(VEIL_WINDOW_LABEL) {
            hide_veil(&window, "the benchmark");
        }

        println!("[cliche] bench: finished");
        if let (Some(timings), Some(veil)) = (app.try_state::<Timings>(), app.try_state::<Veil>()) {
            println!("[cliche] bench: transport {}", veil.transport().describe());
            for line in timings.report().lines() {
                println!("[cliche] {line}");
            }
        }
    });
}

/// Reads [`BENCH_ENV`]. Pure, so the parsing is under test.
///
/// A value that is not a positive number is reported rather than ignored.
pub fn parse_bench(raw: Option<&str>) -> (Option<usize>, Option<String>) {
    let Some(raw) = raw else {
        return (None, None);
    };

    match raw.trim().parse::<usize>() {
        Ok(0) => (
            None,
            Some(format!(
                "[cliche] bench: {BENCH_ENV}=0 asks for no run; nothing scheduled"
            )),
        ),
        Ok(runs) => (Some(runs), None),
        Err(error) => (
            None,
            Some(format!(
                "[cliche] bench: {BENCH_ENV}=\"{raw}\" is not a run count ({error}); \
                 NO benchmark was scheduled"
            )),
        ),
    }
}
