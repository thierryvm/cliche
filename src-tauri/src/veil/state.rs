//! Shared veil state, transport configuration, and pure selection/show rules.

use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::capture::Frame;
use crate::film_zone::Screen;
use crate::video::Quality;

use super::TRANSPORT_ENV;

/// How the frozen frame reaches the page.
///
/// Both are compiled in, always. The choice is made at startup from an
/// environment variable so that twenty runs of one and twenty of the other need
/// a restart, not a rebuild.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Transport {
    /// **A** - Rust serves a BMP from memory on the `cliche:` scheme, the page
    /// loads it with an `<img>`. See `capture::encode_bmp` for why BMP.
    CustomProtocolBmp,
    /// **B** - PNG, base64, pushed into the page as a `data:` URL. Known to
    /// start 69.6 ms in the red (measured 3 September 2026); implemented so
    /// that the figure is CONSTATED rather than assumed.
    DataUrlPng,
}

impl Transport {
    /// Value accepted for [`Transport::CustomProtocolBmp`].
    pub const NAME_BMP: &'static str = "bmp";
    /// Value accepted for [`Transport::DataUrlPng`].
    pub const NAME_PNG: &'static str = "png";

    /// Reads the transport out of a raw environment value.
    ///
    /// Pure, so the parsing is under test without touching the process
    /// environment. Returns the transport AND, when the value was not
    /// understood, the line to print: silently falling back to the default
    /// would mean measuring transport A while believing you measured B, which
    /// is the one mistake that would invalidate the whole comparison.
    pub fn parse(raw: Option<&str>) -> (Self, Option<String>) {
        let Some(raw) = raw else {
            return (Self::CustomProtocolBmp, None);
        };

        let trimmed = raw.trim();
        if trimmed.eq_ignore_ascii_case(Self::NAME_BMP) {
            (Self::CustomProtocolBmp, None)
        } else if trimmed.eq_ignore_ascii_case(Self::NAME_PNG) {
            (Self::DataUrlPng, None)
        } else {
            (
                Self::CustomProtocolBmp,
                Some(format!(
                    "[cliche] veil: {TRANSPORT_ENV}=\"{raw}\" is not understood; expected \
                     \"{bmp}\" or \"{png}\". FALLING BACK to \"{bmp}\" - the figures below are \
                     transport A, whatever you meant to measure.",
                    bmp = Self::NAME_BMP,
                    png = Self::NAME_PNG,
                )),
            )
        }
    }

    /// How the transport names itself in the report header.
    pub fn describe(self) -> &'static str {
        match self {
            Self::CustomProtocolBmp => "A - custom protocol, BMP (header + memcpy)",
            Self::DataUrlPng => "B - data URL, PNG + base64",
        }
    }
}

/// Shared state of the veil. Managed by Tauri, borrowed as `State<Veil>`.
///
/// Deliberately NOT `Debug`, for the reason `capture::Frame` spells out: a
/// derived one would let a stray `{:?}` print 8.29 MB of screenshot into
/// whatever log it landed in.
pub struct Veil {
    transport: Transport,
    /// The payload the custom protocol will hand over, with the run number it
    /// belongs to. `None` once served: a frame is fetched exactly once, and
    /// taking it is what makes serving it a MOVE rather than an 8.29 MB copy.
    pending: Mutex<Option<(u64, Vec<u8>)>>,
    /// The frozen frame currently on screen, with the run it belongs to. Kept
    /// so that a selection can be cut out of it; the run number is what lets a
    /// selection drawn on a stale image be refused instead of cutting the wrong
    /// screenshot.
    ///
    /// Unlike `pending`, this is NOT taken when read: the user may draw a
    /// second rectangle.
    frame: Mutex<Option<(u64, Frame)>>,
    /// Run number, and the cache-buster in the URL. WebView2 would happily
    /// re-serve a previous response for an identical URL, and a `painted` that
    /// measured a cache hit would be a fabricated 2 ms.
    generation: AtomicU64,
    /// The highest run that has already been made VISIBLE, or zero.
    ///
    /// Two paths reach `show()` - the page's `veil_decoded` and
    /// `arm_show_fallback`'s timer - and they race by design. This is what
    /// makes the second arrival a no-op.
    shown: AtomicU64,
    /// Whether the page has answered since it was loaded. A page whose script
    /// died at load never does, and cannot be closed from the keyboard either.
    answers: AtomicBool,
    /// How many runs reached `painted`. The benchmark waits on this, and the
    /// report is printed every twenty.
    pub(super) painted: AtomicUsize,
    /// When this state was built, so that a phase reported by the page can say
    /// HOW LONG after the start it was reached. Read by `veil_ready` and by
    /// nothing else; no step of the pipeline consults it.
    ///
    /// **This is a startup clock, NOT a process clock.** `Veil::new` is called
    /// from `setup()` (`lib.rs`), after the monitors have been listed and a few
    /// lines before the veil window is built. `Instant` and not `SystemTime`,
    /// because a wall clock jumps.
    started: Instant,
    /// Target monitor bounds `(x, y, width, height)` in physical pixels for the
    /// active capture run so cross-monitor PerMonitorV2 DPI moves snap cleanly
    /// both before decode and right before `show()`.
    target_bounds: Mutex<Option<(i32, i32, u32, u32)>>,
    /// The run whose zone is to be FILMED instead of copied.
    film: Mutex<Option<(u64, FilmTarget)>>,
}

/// What the zone of a run is chosen for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct FilmTarget {
    pub monitor: u32,
    pub screen: Screen,
    /// `None` for a GIF.
    pub video: Option<Quality>,
}

impl Veil {
    pub fn new(transport: Transport) -> Self {
        Self {
            transport,
            pending: Mutex::new(None),
            frame: Mutex::new(None),
            generation: AtomicU64::new(0),
            shown: AtomicU64::new(0),
            answers: AtomicBool::new(false),
            painted: AtomicUsize::new(0),
            started: Instant::now(),
            target_bounds: Mutex::new(None),
            film: Mutex::new(None),
        }
    }

    pub(super) fn set_target_bounds(&self, bounds: (i32, i32, u32, u32)) {
        *self
            .target_bounds
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(bounds);
    }

    pub(super) fn get_target_bounds(&self) -> Option<(i32, i32, u32, u32)> {
        *self
            .target_bounds
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub(super) fn set_film(&self, film: Option<(u64, FilmTarget)>) {
        *self.film.lock().unwrap_or_else(|p| p.into_inner()) = film;
    }

    /// What to film when the zone of `run` is confirmed, or `None` for a run that
    /// is an ordinary capture.
    pub(super) fn films(&self, run: u64) -> Option<FilmTarget> {
        self.film
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .and_then(|(of, target)| (of == run).then_some(target))
    }

    pub fn transport(&self) -> Transport {
        self.transport
    }

    /// Opens the next run number.
    ///
    /// `saturating_add` for the reason everything on this path saturates - a
    /// debug overflow panic on the hotkey thread would end the application.
    pub(super) fn next_run(&self) -> u64 {
        self.generation
            .fetch_add(1, Ordering::Relaxed)
            .saturating_add(1)
    }

    /// Claims the right to make the veil visible for `run`.
    ///
    /// `true` for exactly ONE caller per run number, and never for a run the
    /// pipeline has moved past. This is the whole of property D.
    pub(super) fn claim_show(&self, run: u64) -> bool {
        if !may_show(
            self.generation.load(Ordering::Relaxed),
            self.shown.load(Ordering::Relaxed),
            run,
        ) {
            return false;
        }

        self.shown.fetch_max(run, Ordering::Relaxed) < run
    }

    /// Notes that the page took a capture in hand. See `give_up_on_a_dead_page`.
    pub(super) fn page_answered(&self) {
        self.answers.store(true, Ordering::Relaxed);
    }

    /// Whether `run` is still the one on screen and its page never answered.
    pub(super) fn is_unanswered(&self, run: u64) -> bool {
        !self.answers.load(Ordering::Relaxed) && self.current_run() == run
    }

    /// Takes the lock, recovering a poisoned one. Same reasoning as
    /// `Timings::state`: the guarded value is a byte buffer with no invariant,
    /// and a panic elsewhere must not turn every later capture into a crash.
    pub(super) fn pending(&self) -> std::sync::MutexGuard<'_, Option<(u64, Vec<u8>)>> {
        self.pending
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Same recovery, same reason, for the retained frame.
    pub(super) fn frame(&self) -> std::sync::MutexGuard<'_, Option<(u64, Frame)>> {
        self.frame
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Drops everything this run is holding: the frozen frame AND the payload
    /// staged for the custom protocol, and burns the show claim of `run`.
    ///
    /// **Both buffers, always.** Whatever ends a capture must come through here
    /// so 8.29 MB of screen does not linger on the heap in a long-lived process.
    /// The claim burnt is the one of `run`, NOT `generation`, so closing run 1
    /// can never burn the claim of a newer run 2.
    pub(super) fn release(&self, run: u64) {
        *self.pending() = None;
        *self.frame() = None;
        self.shown.fetch_max(run, Ordering::Relaxed);
    }

    /// The run the pipeline is on, for the one caller that has no run of its
    /// own (`veil_dismissed`). See [`Veil::release`].
    pub(super) fn current_run(&self) -> u64 {
        self.generation.load(Ordering::Relaxed)
    }

    /// How long since this state was built.
    pub(super) fn since_start(&self) -> Duration {
        self.started.elapsed()
    }
}

/// Whether a run may be made visible, given the run the pipeline is on and the
/// highest run already shown.
///
/// Pure, and deliberately apart from the atomics that apply it, so every row of
/// its decision table is unit-tested without an event loop.
pub(super) fn may_show(current_run: u64, already_shown: u64, run: u64) -> bool {
    run != 0 && run == current_run && run > already_shown
}

/// What the veil becomes once a selection has been judged.
///
/// - **The copy worked (`Confirming`).** The capture is over. The veil turns
///   transparent and click-through while the confirmation toast dwells before
///   `veil_confirmed` takes the window down.
/// - **The copy did not happen (`StayingUp`).** The veil stays up and KEEPS THE
///   POINTER so the refusal toast can be dismissed or the selection redrawn.
///
/// Written a second time in TypeScript by `planFor` in
/// `src/veil/confirmation.ts`, deliberately, so divergence is a signal.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AfterSelection {
    /// The bytes are on the clipboard; the veil is showing the confirmation.
    Confirming,
    /// Nothing was copied; the veil is showing the refusal and stays usable.
    StayingUp,
}

impl AfterSelection {
    /// The decision, from whether the clipboard took the image.
    pub fn of(copied: bool) -> Self {
        if copied {
            Self::Confirming
        } else {
            Self::StayingUp
        }
    }

    /// Whether the window stops answering the pointer.
    pub fn click_through(self) -> bool {
        matches!(self, Self::Confirming)
    }
}

/// What `veil_selected` hands back to the page when the copy worked.
///
/// PHYSICAL pixels, matching `clipboard::success_line`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
pub struct CopiedSize {
    pub width: u32,
    pub height: u32,
    /// The zone is being filmed: nothing was copied and the veil is already down.
    pub filming: bool,
}
