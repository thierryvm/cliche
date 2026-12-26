//! Windows GDI virtual-screen capture with `SRCCOPY | CAPTUREBLT`.
//!
//! Isolated in its own submodule so all Win32 GDI RAII guards stay confined to
//! `#[cfg(windows)]` without cluttering cross-platform monitor/window logic.

#[cfg(windows)]
use super::types::{Frame, BYTES_PER_PIXEL};

/// Captures a desktop rectangle via Windows GDI with `GetDC(None)` and
/// `SRCCOPY | CAPTUREBLT` so layered popup windows (HTML `<select>` dropdowns,
/// right-click context menus, tooltips, and translucent overlays) are preserved
/// across all monitors instead of erased.
#[cfg(windows)]
pub(super) fn capture_rect_gdi_with_popups(
    x: i32,
    y: i32,
    width: u32,
    height: u32,
) -> Result<Frame, String> {
    use std::mem::size_of;
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, CAPTUREBLT,
        DIB_RGB_COLORS, HBITMAP, HDC, HGDIOBJ, ROP_CODE, SRCCOPY,
    };

    if width == 0 || height == 0 {
        return Err(tr!(
            "dimensions de capture invalides",
            "invalid capture size"
        ));
    }
    let w_i32 = i32::try_from(width).map_err(|_| {
        tr!(
            "largeur de capture hors limites",
            "capture width out of range"
        )
    })?;
    let h_i32 = i32::try_from(height).map_err(|_| {
        tr!(
            "hauteur de capture hors limites",
            "capture height out of range"
        )
    })?;
    let byte_len = (width as usize)
        .checked_mul(height as usize)
        .and_then(|px| px.checked_mul(BYTES_PER_PIXEL))
        .ok_or_else(|| tr!("capture trop volumineuse", "capture too large"))?;

    struct ScreenDcGuard(HDC);
    impl Drop for ScreenDcGuard {
        fn drop(&mut self) {
            // SAFETY: Releases the virtual screen DC obtained from GetDC(None).
            unsafe {
                let _ = ReleaseDC(None, self.0);
            }
        }
    }
    struct MemDcGuard(HDC);
    impl Drop for MemDcGuard {
        fn drop(&mut self) {
            // SAFETY: Deletes the memory DC created by CreateCompatibleDC.
            unsafe {
                let _ = DeleteDC(self.0);
            }
        }
    }
    struct BitmapGuard(HBITMAP);
    impl Drop for BitmapGuard {
        fn drop(&mut self) {
            // SAFETY: Deletes the bitmap created by CreateCompatibleBitmap.
            unsafe {
                let _ = DeleteObject(HGDIOBJ(self.0 .0));
            }
        }
    }

    // SAFETY: Standard Win32 GDI virtual-screen grab with RAII cleanup guards.
    unsafe {
        let hdc_screen = GetDC(None);
        if hdc_screen.is_invalid() {
            return Err(tr!("GetDC(None) a échoué", "GetDC(None) failed"));
        }
        let _screen_guard = ScreenDcGuard(hdc_screen);

        let hdc_mem = CreateCompatibleDC(Some(hdc_screen));
        if hdc_mem.is_invalid() {
            return Err(tr!(
                "CreateCompatibleDC a échoué",
                "CreateCompatibleDC failed"
            ));
        }
        let _mem_guard = MemDcGuard(hdc_mem);

        let hbitmap = CreateCompatibleBitmap(hdc_screen, w_i32, h_i32);
        if hbitmap.is_invalid() {
            return Err(tr!(
                "CreateCompatibleBitmap a échoué",
                "CreateCompatibleBitmap failed"
            ));
        }
        let _bmp_guard = BitmapGuard(hbitmap);

        let prev = SelectObject(hdc_mem, HGDIOBJ(hbitmap.0));
        let blt = BitBlt(
            hdc_mem,
            0,
            0,
            w_i32,
            h_i32,
            Some(hdc_screen),
            x,
            y,
            ROP_CODE(SRCCOPY.0 | CAPTUREBLT.0),
        );

        let mut pixels = vec![0u8; byte_len];
        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w_i32,
                biHeight: -h_i32, // top-down row order
                biPlanes: 1,
                biBitCount: 32,
                biSizeImage: u32::try_from(byte_len).unwrap_or(0),
                biCompression: 0,
                ..Default::default()
            },
            ..Default::default()
        };

        let rows = if blt.is_ok() {
            GetDIBits(
                hdc_mem,
                hbitmap,
                0,
                height,
                Some(pixels.as_mut_ptr().cast()),
                &mut bmi,
                DIB_RGB_COLORS,
            )
        } else {
            0
        };

        let _ = SelectObject(hdc_mem, prev);

        if let Err(error) = blt {
            return Err(tr!(
                "BitBlt CAPTUREBLT a échoué : {error}",
                "BitBlt CAPTUREBLT failed: {error}"
            ));
        }
        if rows == 0 {
            return Err(tr!(
                "GetDIBits n'a retourné aucune ligne",
                "GetDIBits returned no lines"
            ));
        }

        // Convert BGRA (Win32 32bpp DIB) to opaque RGBA8 in place.
        for px in pixels.as_chunks_mut::<4>().0 {
            px.swap(0, 2);
            px[3] = 255;
        }

        Frame::new(width, height, pixels)
    }
}
