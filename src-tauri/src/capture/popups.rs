//! Menus that stick out of the window they belong to.
//!
//! An open `<select>`, a context menu or a submenu is a small window of its own, and
//! Windows lets it run past the edge of the window it was opened from. A capture cropped
//! to that window cut it off. The picture is therefore widened to hold the menu whole,
//! and what lies around both is painted over: it belongs to other windows, which the
//! user did not choose to photograph.

/// A rectangle of the desktop, in physical pixels. `right` and `bottom` are excluded.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct ScreenRect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl ScreenRect {
    pub fn is_empty(&self) -> bool {
        self.right <= self.left || self.bottom <= self.top
    }

    fn contains(&self, other: &Self) -> bool {
        other.left >= self.left
            && other.top >= self.top
            && other.right <= self.right
            && other.bottom <= self.bottom
    }

    pub fn union(&self, other: &Self) -> Self {
        Self {
            left: self.left.min(other.left),
            top: self.top.min(other.top),
            right: self.right.max(other.right),
            bottom: self.bottom.max(other.bottom),
        }
    }

    pub fn intersection(&self, other: &Self) -> Self {
        Self {
            left: self.left.max(other.left),
            top: self.top.max(other.top),
            right: self.right.min(other.right),
            bottom: self.bottom.min(other.bottom),
        }
    }

    /// Whether the two touch, give or take the few pixels some menus leave
    /// between themselves and what opened them.
    fn is_next_to(&self, other: &Self) -> bool {
        const GAP: i32 = 8;
        self.left <= other.right.saturating_add(GAP)
            && other.left <= self.right.saturating_add(GAP)
            && self.top <= other.bottom.saturating_add(GAP)
            && other.top <= self.bottom.saturating_add(GAP)
    }
}

/// Keeps the menus attached to `window`: those next to it, then those next to a menu
/// already kept, which is how a submenu is reached. `None` when none sticks out, and the
/// ordinary crop is then the right one.
pub(super) fn sticking_out(
    window: ScreenRect,
    mut candidates: Vec<ScreenRect>,
) -> Option<Vec<ScreenRect>> {
    let mut kept = vec![window];
    loop {
        let (attached, rest): (Vec<_>, Vec<_>) = candidates
            .into_iter()
            .partition(|candidate| kept.iter().any(|known| known.is_next_to(candidate)));
        if attached.is_empty() {
            break;
        }
        kept.extend(attached);
        candidates = rest;
    }
    kept.iter()
        .any(|rect| !window.contains(rect))
        .then_some(kept)
}

/// Paints white every pixel of an RGBA picture of `area` that lies in none of `kept`.
pub(super) fn paint_around(pixels: &mut [u8], area: ScreenRect, kept: &[ScreenRect]) {
    let width = usize::try_from(area.right - area.left).unwrap_or(0);
    if width == 0 {
        return;
    }
    for (y, row) in (area.top..area.bottom).zip(pixels.chunks_exact_mut(width * 4)) {
        for (x, pixel) in (area.left..area.right).zip(row.as_chunks_mut::<4>().0) {
            let inside = kept
                .iter()
                .any(|r| x >= r.left && x < r.right && y >= r.top && y < r.bottom);
            if !inside {
                *pixel = [255; 4];
            }
        }
    }
}

/// Photographs a window with the menus that stick out of it. `None` when there are none,
/// or when anything goes wrong: the ordinary crop then does its work.
#[cfg(windows)]
pub(super) fn capture_with_menus(window_id: u32, window: ScreenRect) -> Option<super::Frame> {
    let screen = win32::virtual_screen();
    let kept = sticking_out(window, win32::menus_above(window_id))?;
    let area = kept
        .iter()
        .fold(window, |whole, rect| whole.union(rect))
        .intersection(&screen);
    if area.is_empty() {
        return None;
    }
    let width = u32::try_from(area.right - area.left).ok()?;
    let height = u32::try_from(area.bottom - area.top).ok()?;
    let frame =
        super::gdi::capture_rect_gdi_with_popups(area.left, area.top, width, height).ok()?;
    let mut pixels = frame.pixels().to_vec();
    paint_around(&mut pixels, area, &kept);
    super::Frame::new(width, height, pixels).ok()
}

#[cfg(windows)]
mod win32 {
    use std::ffi::c_void;
    use std::mem::size_of;

    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM, RECT};
    use windows::Win32::Graphics::Dwm::{
        DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetAncestor, GetSystemMetrics, GetWindowLongW, GetWindowRect,
        GetWindowThreadProcessId, IsWindowVisible, GA_ROOTOWNER, GWL_EXSTYLE, GWL_STYLE,
        SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, WS_CAPTION,
        WS_EX_TRANSPARENT, WS_POPUP,
    };

    use super::ScreenRect;

    struct Search {
        target: HWND,
        process: u32,
        found: Vec<ScreenRect>,
    }

    pub(super) fn virtual_screen() -> ScreenRect {
        // SAFETY: GetSystemMetrics takes a plain constant and touches no memory.
        let (left, top, width, height) = unsafe {
            (
                GetSystemMetrics(SM_XVIRTUALSCREEN),
                GetSystemMetrics(SM_YVIRTUALSCREEN),
                GetSystemMetrics(SM_CXVIRTUALSCREEN),
                GetSystemMetrics(SM_CYVIRTUALSCREEN),
            )
        };
        ScreenRect {
            left,
            top,
            right: left.saturating_add(width),
            bottom: top.saturating_add(height),
        }
    }

    /// The menus of `window_id` that are drawn above it.
    pub(super) fn menus_above(window_id: u32) -> Vec<ScreenRect> {
        let target = HWND(window_id as usize as *mut c_void);
        let mut search = Search {
            target,
            process: process_of(target),
            found: Vec::new(),
        };
        // SAFETY: EnumWindows is synchronous, so `search` outlives every call of `visit`.
        // Its error only says that `visit` stopped the walk, which it does on purpose.
        unsafe {
            let _ = EnumWindows(
                Some(visit),
                LPARAM(std::ptr::from_mut(&mut search) as isize),
            );
        }
        search.found
    }

    /// Called from the top window down, so the walk ends at the target.
    unsafe extern "system" fn visit(hwnd: HWND, search: LPARAM) -> BOOL {
        // SAFETY: `menus_above` passes a live, exclusive `Search`.
        let search = unsafe { &mut *(search.0 as *mut Search) };
        if hwnd == search.target {
            return BOOL(0);
        }
        if is_menu_of(hwnd, search) {
            if let Some(rect) = bounds(hwnd).filter(|rect| !rect.is_empty()) {
                search.found.push(rect);
            }
        }
        BOOL(1)
    }

    /// A visible window without a title bar, that takes clicks, and that comes from the
    /// target's own program or was opened by the target.
    fn is_menu_of(hwnd: HWND, search: &Search) -> bool {
        // SAFETY: plain queries on a handle Windows has just listed; a window closed in
        // the meantime makes them answer zero.
        unsafe {
            let style = GetWindowLongW(hwnd, GWL_STYLE) as u32;
            let extended = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
            IsWindowVisible(hwnd).as_bool()
                && style & WS_POPUP.0 != 0
                && style & WS_CAPTION.0 != WS_CAPTION.0
                && extended & WS_EX_TRANSPARENT.0 == 0
                && !is_cloaked(hwnd)
                && ((search.process != 0 && process_of(hwnd) == search.process)
                    || GetAncestor(hwnd, GA_ROOTOWNER) == search.target)
        }
    }

    fn process_of(hwnd: HWND) -> u32 {
        let mut process = 0;
        // SAFETY: `process` is a valid place to write one u32.
        unsafe { GetWindowThreadProcessId(hwnd, Some(&mut process)) };
        process
    }

    /// Windows keeps some windows "visible" while drawing nothing of them.
    fn is_cloaked(hwnd: HWND) -> bool {
        let mut cloaked = 0u32;
        // SAFETY: the pointer and the size describe the same u32.
        let answer = unsafe {
            DwmGetWindowAttribute(
                hwnd,
                DWMWA_CLOAKED,
                std::ptr::from_mut(&mut cloaked).cast(),
                size_of::<u32>() as u32,
            )
        };
        answer.is_ok() && cloaked != 0
    }

    /// What is drawn, without the invisible borders `GetWindowRect` counts.
    fn bounds(hwnd: HWND) -> Option<ScreenRect> {
        let mut rect = RECT::default();
        // SAFETY: the pointers and the size describe the same RECT.
        unsafe {
            if DwmGetWindowAttribute(
                hwnd,
                DWMWA_EXTENDED_FRAME_BOUNDS,
                std::ptr::from_mut(&mut rect).cast(),
                size_of::<RECT>() as u32,
            )
            .is_err()
            {
                GetWindowRect(hwnd, &mut rect).ok()?;
            }
        }
        Some(ScreenRect {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const fn rect(left: i32, top: i32, right: i32, bottom: i32) -> ScreenRect {
        ScreenRect {
            left,
            top,
            right,
            bottom,
        }
    }

    const WINDOW: ScreenRect = rect(100, 100, 500, 300);

    #[test]
    fn a_menu_inside_the_window_changes_nothing() {
        assert_eq!(sticking_out(WINDOW, vec![rect(120, 130, 300, 280)]), None);
        assert_eq!(sticking_out(WINDOW, Vec::new()), None);
    }

    #[test]
    fn a_submenu_is_reached_through_its_menu_whatever_the_order() {
        let menu = rect(400, 200, 600, 500);
        let submenu = rect(603, 300, 800, 600);
        let kept = sticking_out(WINDOW, vec![submenu, menu]).expect("both stick out");
        assert!(kept.contains(&menu) && kept.contains(&submenu));
    }

    #[test]
    fn a_popup_elsewhere_on_the_screen_is_left_out() {
        assert_eq!(
            sticking_out(WINDOW, vec![rect(1500, 900, 1900, 1040)]),
            None
        );
    }

    #[test]
    fn what_surrounds_the_window_and_its_menu_is_not_shown() {
        let window = rect(-2, 0, 0, 1);
        let menu = rect(0, 1, 1, 2);
        let area = window.union(&menu);
        assert_eq!(area, rect(-2, 0, 1, 2));

        let mut pixels = vec![7u8; 3 * 2 * 4];
        paint_around(&mut pixels, area, &[window, menu]);
        let shown: Vec<bool> = pixels
            .as_chunks::<4>()
            .0
            .iter()
            .map(|pixel| *pixel == [7; 4])
            .collect();
        assert_eq!(shown, [true, true, false, false, false, true]);
    }

    #[test]
    fn a_menu_past_the_edge_of_the_desktop_is_cut_there() {
        let desktop = rect(0, 0, 1920, 1080);
        let menu = rect(1800, 1000, 2000, 1200);
        assert_eq!(menu.intersection(&desktop), rect(1800, 1000, 1920, 1080));
        assert!(rect(2000, 0, 2100, 50).intersection(&desktop).is_empty());
    }
}
