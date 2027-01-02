//! The part of a screen a GIF or a video films, and keeping Cliché out of it meanwhile.
//!
//! The zone is drawn on the same veil as a region capture. The last one filmed is
//! proposed again, drawn on that veil BEFORE anything is recorded: what will be filmed
//! is always looked at first.

use tauri::{AppHandle, Manager, WebviewWindow};

use crate::geometry::PhysicalRect;
use crate::{ipc, launch, lifecycle};

/// A screen as it was when a zone was drawn on it: position, then size in pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Screen {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// A zone, and the screen it belongs to.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FilmZone {
    screen: Screen,
    rect: PhysicalRect,
}

impl FilmZone {
    /// Refuses a zone that leaves its screen.
    pub fn new(screen: Screen, rect: PhysicalRect) -> Option<Self> {
        let right = rect.x().checked_add(rect.width())?;
        let bottom = rect.y().checked_add(rect.height())?;
        (right <= screen.width && bottom <= screen.height).then_some(Self { screen, rect })
    }

    /// The whole of a screen.
    pub fn whole(screen: Screen) -> Option<Self> {
        let rect = PhysicalRect::new(0, 0, screen.width, screen.height).ok()?;
        Self::new(screen, rect)
    }

    pub fn screen(&self) -> Screen {
        self.screen
    }

    pub fn rect(&self) -> PhysicalRect {
        self.rect
    }

    /// The zone to propose on `screen`, or nothing when it was drawn on another one or
    /// before a change of resolution: the same numbers would show something else.
    pub fn proposed_on(&self, screen: Screen) -> Option<PhysicalRect> {
        (self.screen == screen).then_some(self.rect)
    }

    /// Whether a window placed at `(x, y)` on the desktop covers part of the zone.
    fn is_covered_by(&self, x: i32, y: i32, width: u32, height: u32) -> bool {
        let left = i64::from(self.screen.x) + i64::from(self.rect.x());
        let top = i64::from(self.screen.y) + i64::from(self.rect.y());
        i64::from(x) < left + i64::from(self.rect.width())
            && i64::from(x) + i64::from(width) > left
            && i64::from(y) < top + i64::from(self.rect.height())
            && i64::from(y) + i64::from(height) > top
    }

    /// One line of the preferences file.
    pub fn to_pref(self) -> String {
        let (s, r) = (self.screen, self.rect);
        format!(
            "{},{},{},{},{},{},{},{}",
            s.x,
            s.y,
            s.width,
            s.height,
            r.x(),
            r.y(),
            r.width(),
            r.height()
        )
    }

    pub fn from_pref(text: &str) -> Option<Self> {
        let numbers: Vec<i64> = text
            .split(',')
            .map(|part| part.trim().parse())
            .collect::<Result<_, _>>()
            .ok()?;
        let &[x, y, width, height, left, top, across, down] = numbers.as_slice() else {
            return None;
        };
        let size = |value: i64| u32::try_from(value).ok();
        let screen = Screen {
            x: i32::try_from(x).ok()?,
            y: i32::try_from(y).ok()?,
            width: size(width)?,
            height: size(height)?,
        };
        let rect = PhysicalRect::new(size(left)?, size(top)?, size(across)?, size(down)?).ok()?;
        Self::new(screen, rect)
    }
}

/// Whether Cliché's window stands in front of the zone.
fn stands_in_front(app: &AppHandle, window: &WebviewWindow, zone: &FilmZone, monitor: u32) -> bool {
    // macOS gives the screen in points and the window in pixels: they do not compare.
    if cfg!(target_os = "macos") {
        return launch::main_window_overlaps_monitor(app, Some(monitor));
    }
    match (window.outer_position(), window.outer_size()) {
        (Ok(at), Ok(size)) => zone.is_covered_by(at.x, at.y, size.width, size.height),
        _ => true,
    }
}

/// Puts Cliché in the taskbar when it stands in front of the zone, and says whether it
/// did. In the taskbar and not hidden: clicking it there is how the recording is stopped.
pub fn step_aside(app: &AppHandle, zone: &FilmZone, monitor: u32) -> bool {
    let Some(window) = app.get_webview_window(ipc::MAIN_WINDOW_LABEL) else {
        return false;
    };
    if !stands_in_front(app, &window, zone, monitor) {
        return false;
    }
    if let Err(error) = window.minimize() {
        eprintln!("[cliche] recorder: could not minimise the window: {error}");
    }
    true
}

/// Hides the window where minimising did nothing, on a desktop without a taskbar.
pub fn make_sure_it_left(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(ipc::MAIN_WINDOW_LABEL) {
        if is_back(app) {
            if let Err(error) = window.hide() {
                eprintln!("[cliche] recorder: could not hide the window: {error}");
            }
        }
    }
}

/// Whether the person brought Cliché back on screen.
pub fn is_back(app: &AppHandle) -> bool {
    app.get_webview_window(ipc::MAIN_WINDOW_LABEL)
        .is_some_and(|window| {
            window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(true)
        })
}

/// [`is_back`], asked 60 times a second: straight to Windows, without a word to the thread
/// that draws the windows.
#[cfg(windows)]
pub fn watch_return(app: &AppHandle) -> impl Fn() -> bool {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{IsIconic, IsWindowVisible};

    let window = app
        .get_webview_window(ipc::MAIN_WINDOW_LABEL)
        .and_then(|window| window.hwnd().ok())
        .map(|handle| handle.0 as isize);
    move || {
        window.is_some_and(|handle| {
            let handle = HWND(handle as *mut _);
            // SAFETY: both only read the state of a window, and answer « no » for one that
            // is gone.
            unsafe { IsWindowVisible(handle).as_bool() && !IsIconic(handle).as_bool() }
        })
    }
}

/// Brings Cliché back at the end of a recording it had stepped aside for.
pub fn come_back(app: &AppHandle) {
    if !is_back(app) {
        lifecycle::raise_main_window(app);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Screen = Screen {
        x: -1920,
        y: 0,
        width: 1920,
        height: 1080,
    };

    fn zone(x: u32, y: u32, width: u32, height: u32) -> Option<FilmZone> {
        FilmZone::new(SCREEN, PhysicalRect::new(x, y, width, height).unwrap())
    }

    #[test]
    fn a_zone_survives_the_preferences_file() {
        let drawn = zone(10, 20, 640, 360).unwrap();
        assert_eq!(FilmZone::from_pref(&drawn.to_pref()), Some(drawn));
    }

    #[test]
    fn a_zone_outside_its_screen_is_refused() {
        assert!(zone(1300, 0, 620, 1080).is_some());
        assert!(zone(1301, 0, 620, 1080).is_none());
        for text in [
            "",
            "1,2,3",
            "0,0,800,600,700,0,200,100",
            "0,0,800,600,0,0,0,100",
            "0,0,800,600,-5,0,200,100",
            "0,0,800,600,4294967295,0,200,100",
            "a,0,800,600,0,0,200,100",
        ] {
            assert_eq!(FilmZone::from_pref(text), None, "{text}");
        }
    }

    #[test]
    fn a_zone_is_proposed_only_on_the_screen_it_was_drawn_on() {
        let drawn = zone(10, 20, 640, 360).unwrap();
        assert_eq!(drawn.proposed_on(SCREEN), Some(drawn.rect()));
        assert_eq!(drawn.proposed_on(Screen { x: 0, ..SCREEN }), None);
        let smaller = Screen {
            width: 1280,
            height: 720,
            ..SCREEN
        };
        assert_eq!(drawn.proposed_on(smaller), None);
    }

    #[test]
    fn a_window_beside_the_zone_may_stay() {
        // On the desktop, the zone goes from (-1820, 100) to (-1420, 400).
        let drawn = zone(100, 100, 400, 300).unwrap();
        assert!(drawn.is_covered_by(-1500, 200, 1120, 740));
        assert!(!drawn.is_covered_by(-1420, 100, 1120, 740));
        assert!(!drawn.is_covered_by(-1820, 400, 1120, 740));
        assert!(!drawn.is_covered_by(0, 0, 1120, 740));
    }
}
