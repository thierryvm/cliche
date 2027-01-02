//! The small window beside a zone while it is filmed: it says that the recording runs, how
//! to stop it, then that the GIF or the video is ready. Without it nothing on screen said any of it.
//!
//! It must never be in the film. It stands outside the zone whenever there is room, and
//! Windows is asked to leave it out of every capture. Where the zone leaves no room, it is
//! shown during the recording on Windows only, the one system where that promise holds.

use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use tauri::window::Color;
use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, Webview, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

use crate::film_zone::FilmZone;
use crate::{ipc, language, recorder};

pub const FILM_WINDOW_LABEL: &str = "film";

const WIDTH: f64 = 350.0;
/// A video has a second button: « Pause ».
const VIDEO_WIDTH: f64 = 460.0;
const HEIGHT: f64 = 52.0;
const GAP: f64 = 12.0;
/// How long the last message stays, and how often it is said again meanwhile: a page that
/// was still loading missed the first time.
const FAREWELL: Duration = Duration::from_secs(6);
const REPEAT: Duration = Duration::from_millis(500);

/// The recording the window speaks for. An earlier one must not hide it.
static TURN: AtomicU64 = AtomicU64::new(0);

/// A rectangle of the desktop, in pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Area {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

impl Area {
    fn right(&self) -> i32 {
        self.x.saturating_add(self.width)
    }

    fn bottom(&self) -> i32 {
        self.y.saturating_add(self.height)
    }
}

/// Where the window goes, and whether it leaves the zone free: below, above, right, left,
/// and in the zone's corner when it fits nowhere else.
fn place(zone: Area, screen: Area, width: i32, height: i32, gap: i32) -> (i32, i32, bool) {
    let across = |x: i32| x.clamp(screen.x, (screen.right() - width).max(screen.x));
    let down = |y: i32| y.clamp(screen.y, (screen.bottom() - height).max(screen.y));
    let centred = across(zone.x + (zone.width - width) / 2);
    let middle = down(zone.y + (zone.height - height) / 2);

    if zone.bottom() + gap + height <= screen.bottom() {
        (centred, down(zone.bottom() + gap), true)
    } else if zone.y - gap - height >= screen.y {
        (centred, down(zone.y - gap - height), true)
    } else if zone.right() + gap + width <= screen.right() {
        (across(zone.right() + gap), middle, true)
    } else if zone.x - gap - width >= screen.x {
        (across(zone.x - gap - width), middle, true)
    } else {
        (
            across(zone.right() - gap - width),
            down(zone.bottom() - gap - height),
            false,
        )
    }
}

/// What the window says.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Say {
    Filming { seconds: u64, max: u8 },
    Paused { seconds: u64, max: u8 },
    Encoding,
    Ready { copied: bool },
    Failed,
}

impl Say {
    /// Only words of this list and numbers go into the script.
    fn script(self, video: bool) -> String {
        let arguments = match self {
            Self::Filming { seconds, max } => format!("'filming',{seconds},{max}"),
            Self::Paused { seconds, max } => format!("'paused',{seconds},{max}"),
            Self::Encoding => "'encoding',0,0".to_owned(),
            Self::Ready { copied: true } => "'copied',0,0".to_owned(),
            Self::Ready { copied: false } => "'ready',0,0".to_owned(),
            Self::Failed => "'failed',0,0".to_owned(),
        };
        format!("window.__clicheFilm?.({arguments},{video})")
    }
}

pub struct Badge {
    app: AppHandle,
    turn: u64,
    video: bool,
}

impl Badge {
    /// Opens the window beside `zone`, without waiting for it.
    pub fn open(app: &AppHandle, zone: FilmZone, video: bool) -> Self {
        let turn = TURN.fetch_add(1, Ordering::SeqCst) + 1;
        let handle = app.clone();
        std::thread::spawn(move || {
            if let Err(error) = show(&handle, zone, turn, video) {
                eprintln!("[cliche] film badge: {error}");
            }
        });
        Self {
            app: app.clone(),
            turn,
            video,
        }
    }

    pub fn say(&self, what: Say) {
        if TURN.load(Ordering::SeqCst) != self.turn {
            return;
        }
        if let Some(window) = self.app.get_webview_window(FILM_WINDOW_LABEL) {
            if let Err(error) = window.eval(what.script(self.video)) {
                eprintln!("[cliche] film badge: could not update it: {error}");
            }
        }
    }

    /// Says how it ended, then leaves by itself.
    pub fn finish(self, what: Say) {
        std::thread::spawn(move || {
            for _ in 0..(FAREWELL.as_millis() / REPEAT.as_millis()) {
                if TURN.load(Ordering::SeqCst) != self.turn {
                    return;
                }
                self.say(what);
                // Nothing is filmed any more: it can be shown even over the zone.
                if let Some(window) = self.app.get_webview_window(FILM_WINDOW_LABEL) {
                    let _ = window.show();
                }
                std::thread::sleep(REPEAT);
            }
            if TURN.load(Ordering::SeqCst) == self.turn {
                hide(&self.app);
            }
        });
    }
}

/// Takes the window down, whatever it was saying.
pub fn hide(app: &AppHandle) {
    TURN.fetch_add(1, Ordering::SeqCst);
    if let Some(window) = app.get_webview_window(FILM_WINDOW_LABEL) {
        // Closed for good, not kept hidden: shown a second time, GTK loses presses on its
        // button. It also gives its memory back between two recordings.
        if let Err(error) = window.destroy() {
            eprintln!("[cliche] film badge: could not close it: {error}");
        }
    }
}

fn width_of(video: bool) -> f64 {
    if video {
        VIDEO_WIDTH
    } else {
        WIDTH
    }
}

/// The window, hidden.
fn window(app: &AppHandle, video: bool) -> Result<WebviewWindow, String> {
    if let Some(existing) = app.get_webview_window(FILM_WINDOW_LABEL) {
        return Ok(existing);
    }
    let page = format!("film.html?lang={}", language::current().code());
    WebviewWindowBuilder::new(app, FILM_WINDOW_LABEL, WebviewUrl::App(page.into()))
        .title(if video {
            tr!("Cliché · Vidéo", "Cliché · Video")
        } else {
            "Cliché · GIF".to_owned()
        })
        .inner_size(width_of(video), HEIGHT)
        .decorations(false)
        // GTK gives a window that cannot be resized the size its page asks for: 200 px high.
        .resizable(cfg!(target_os = "linux"))
        .skip_taskbar(true)
        // Windows 11 rounds the corners of a window that has its shadow.
        .shadow(cfg!(windows))
        // The colour of the page, `--surface` in the dark theme: no white flash.
        .background_color(Color(0x13, 0x18, 0x20, 0xff))
        .always_on_top(true)
        // It must not take the keyboard from the application being filmed.
        .focusable(false)
        .focused(false)
        .content_protected(true)
        .visible(false)
        .build()
        .map_err(|error| format!("could not open it: {error}"))
}

fn show(app: &AppHandle, zone: FilmZone, turn: u64, video: bool) -> Result<(), String> {
    let screen = zone.screen();
    let monitor = app
        .available_monitors()
        .map_err(|error| format!("could not list the screens: {error}"))?
        .into_iter()
        .find(|monitor| {
            let at = monitor.position();
            if cfg!(target_os = "macos") {
                // The zone's screen is placed in points there, and Tauri's in pixels.
                let points = at.to_logical::<i32>(monitor.scale_factor());
                (points.x, points.y) == (screen.x, screen.y)
            } else {
                (at.x, at.y) == (screen.x, screen.y)
            }
        })
        .ok_or_else(|| "the screen of the zone is gone".to_owned())?;

    let pixels = |value: u32| i32::try_from(value).unwrap_or(i32::MAX);
    let scaled = |value: f64| (value * monitor.scale_factor()).round() as i32;
    let rect = zone.rect();
    let filmed = Area {
        x: monitor.position().x.saturating_add(pixels(rect.x())),
        y: monitor.position().y.saturating_add(pixels(rect.y())),
        width: pixels(rect.width()),
        height: pixels(rect.height()),
    };
    let free = monitor.work_area();
    let around = Area {
        x: free.position.x,
        y: free.position.y,
        width: pixels(free.size.width),
        height: pixels(free.size.height),
    };
    let (width, height) = (scaled(width_of(video)), scaled(HEIGHT));
    let (x, y, outside) = place(filmed, around, width, height, scaled(GAP));

    let window = window(app, video)?;
    let size = PhysicalSize::new(width.unsigned_abs(), height.unsigned_abs());
    // Twice, as the veil does: the first move can change the scale of the window.
    for _ in 0..2 {
        window
            .set_position(PhysicalPosition::new(x, y))
            .and_then(|()| window.set_size(size))
            .map_err(|error| format!("could not place it: {error}"))?;
    }
    if (outside || cfg!(windows)) && TURN.load(Ordering::SeqCst) == turn {
        window
            .show()
            .map_err(|error| format!("could not show it: {error}"))?;
    }
    Ok(())
}

/// The window's « Arrêter » button.
#[tauri::command]
pub fn stop_film(app: AppHandle, webview: Webview) -> Result<(), String> {
    ipc::ensure_from(webview.label(), FILM_WINDOW_LABEL, "stop_film")?;
    recorder::ask_to_stop(&app);
    Ok(())
}

/// The window's « Pause » button, and « Reprendre ».
#[tauri::command]
pub fn pause_film(app: AppHandle, webview: Webview, paused: bool) -> Result<(), String> {
    ipc::ensure_from(webview.label(), FILM_WINDOW_LABEL, "pause_film")?;
    recorder::ask_to_pause(&app, paused);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Area = Area {
        x: -1920,
        y: 0,
        width: 1920,
        height: 1040,
    };

    fn beside(x: i32, y: i32, width: i32, height: i32) -> (i32, i32, bool) {
        let zone = Area {
            x,
            y,
            width,
            height,
        };
        let (left, top, outside) = place(zone, SCREEN, 340, 44, 12);
        assert!(left >= SCREEN.x && left + 340 <= SCREEN.right());
        assert!(top >= SCREEN.y && top + 44 <= SCREEN.bottom());
        let apart = left + 340 <= zone.x
            || left >= zone.right()
            || top + 44 <= zone.y
            || top >= zone.bottom();
        assert_eq!(apart, outside, "it says it is outside only when it is");
        (left, top, outside)
    }

    #[test]
    fn it_stays_out_of_the_zone_while_there_is_room() {
        assert_eq!(beside(-1500, 200, 640, 400), (-1350, 612, true), "below");
        assert_eq!(beside(-1500, 700, 640, 340), (-1350, 644, true), "above");
        assert_eq!(beside(-1920, 0, 900, 1040), (-1008, 498, true), "right");
        assert_eq!(beside(-900, 0, 900, 1040), (-1252, 498, true), "left");
        // A small zone in a corner: the window is wider than it is.
        assert!(beside(-1920, 0, 50, 50).2);
        assert!(beside(-50, 990, 50, 50).2);
    }

    #[test]
    fn a_zone_as_large_as_the_screen_leaves_no_room() {
        assert!(!beside(-1920, 0, 1920, 1040).2);
    }

    #[test]
    fn only_known_words_reach_the_page() {
        assert_eq!(
            Say::Filming {
                seconds: 3,
                max: 15
            }
            .script(false),
            "window.__clicheFilm?.('filming',3,15,false)"
        );
        assert_eq!(
            Say::Ready { copied: true }.script(true),
            "window.__clicheFilm?.('copied',0,0,true)"
        );
    }
}
