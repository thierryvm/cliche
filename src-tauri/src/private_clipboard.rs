//! An image on the Windows clipboard that Windows does not keep.
//!
//! A capture is copied as soon as it is taken, before anything could be masked in
//! it. Windows then put it in the history (Win+V), and on the Microsoft account when
//! the clipboard is synchronised. Two formats say no to both:
//! https://learn.microsoft.com/windows/win32/dataxchg/clipboard-formats
//!
//! Written here and not through the clipboard plugin: `arboard` 3.6.1, under it,
//! accepts those exclusions and forgets them for images. They go FIRST, so that the
//! picture is never on the clipboard without them.

use crate::capture::Frame;

const HEADER_BYTES: u32 = 124;

/// The picture as `CF_DIBV5`: a `BITMAPV5HEADER`, then BGRA rows from the bottom up.
/// Word does not paste an image whose rows go down.
#[cfg_attr(not(windows), allow(dead_code))]
fn dib_v5(frame: &Frame) -> Vec<u8> {
    let stride = frame.width() as usize * 4;
    let mut bytes = Vec::with_capacity(HEADER_BYTES as usize + frame.pixels().len());
    let mut put = |value: u32| bytes.extend_from_slice(&value.to_le_bytes());
    put(HEADER_BYTES);
    put(frame.width());
    put(frame.height());
    put(1 | (32 << 16)); // one plane, 32 bits a pixel
    put(3); // BI_BITFIELDS
    put(u32::try_from(frame.pixels().len()).unwrap_or(0));
    for _ in 0..4 {
        put(0); // resolution and palette: none
    }
    put(0x00ff_0000); // red
    put(0x0000_ff00); // green
    put(0x0000_00ff); // blue
    put(0xff00_0000); // alpha
    put(0x7352_4742); // sRGB
    for _ in 0..12 {
        put(0); // endpoints and gamma: not used with sRGB
    }
    put(4); // LCS_GM_IMAGES
    for _ in 0..3 {
        put(0); // no colour profile
    }
    for row in frame.pixels().chunks_exact(stride.max(4)).rev() {
        for pixel in row.as_chunks::<4>().0 {
            bytes.extend_from_slice(&[pixel[2], pixel[1], pixel[0], pixel[3]]);
        }
    }
    bytes
}

#[cfg(windows)]
pub fn write_image(frame: &Frame) -> Result<(), String> {
    use windows::core::w;
    use windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, RegisterClipboardFormatW,
    };

    const CF_DIBV5: u32 = 17;
    const NO: [u8; 4] = [0; 4];

    // Prepared before the clipboard is taken: other programs wait for it.
    let png = crate::capture::encode_png(frame)?;
    let dib = dib_v5(frame);
    // SAFETY: the names are static, null-terminated strings.
    let (history, cloud, png_format) = unsafe {
        (
            RegisterClipboardFormatW(w!("CanIncludeInClipboardHistory")),
            RegisterClipboardFormatW(w!("CanUploadToCloudClipboard")),
            RegisterClipboardFormatW(w!("PNG")),
        )
    };
    if history == 0 || cloud == 0 || png_format == 0 {
        return Err("Windows did not register the clipboard formats".to_owned());
    }

    struct Open;
    impl Drop for Open {
        fn drop(&mut self) {
            // SAFETY: only built once OpenClipboard succeeded.
            let _ = unsafe { CloseClipboard() };
        }
    }
    let mut tries = 0;
    // SAFETY: no window is needed to own the clipboard for the length of a write.
    while let Err(error) = unsafe { OpenClipboard(None) } {
        tries += 1;
        if tries == 5 {
            return Err(error.to_string());
        }
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
    let _open = Open;

    // SAFETY: the clipboard is open on this thread.
    unsafe { EmptyClipboard() }.map_err(|error| error.to_string())?;
    put(history, &NO)?;
    put(cloud, &NO)?;
    put(png_format, &png)?;
    put(CF_DIBV5, &dib)
}

/// Hands one format to the clipboard, which must be open.
#[cfg(windows)]
fn put(format: u32, bytes: &[u8]) -> Result<(), String> {
    use windows::Win32::Foundation::{GlobalFree, HANDLE};
    use windows::Win32::System::DataExchange::SetClipboardData;
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};

    // SAFETY: `memory` holds `bytes.len()` bytes and is locked while they are
    // copied. Windows owns it once SetClipboardData succeeded; otherwise it is freed.
    unsafe {
        let memory = GlobalAlloc(GMEM_MOVEABLE, bytes.len()).map_err(|error| error.to_string())?;
        let target = GlobalLock(memory).cast::<u8>();
        if target.is_null() {
            let _ = GlobalFree(Some(memory));
            return Err("the memory of the clipboard could not be locked".to_owned());
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), target, bytes.len());
        let _ = GlobalUnlock(memory);
        SetClipboardData(format, Some(HANDLE(memory.0))).map_err(|error| {
            let _ = GlobalFree(Some(memory));
            error.to_string()
        })?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn two_rows() -> Frame {
        Frame::new(1, 2, vec![1, 2, 3, 255, 4, 5, 6, 255]).expect("a frame")
    }

    #[test]
    fn the_picture_is_read_back_the_right_way_up_and_in_the_right_colours() {
        let dib = dib_v5(&two_rows());
        assert_eq!(dib.len(), HEADER_BYTES as usize + 8);

        // An independent reader: a BMP file is this block after a 14-byte header.
        let mut file = b"BM".to_vec();
        file.extend_from_slice(&(14 + dib.len() as u32).to_le_bytes());
        file.extend_from_slice(&[0; 4]);
        file.extend_from_slice(&(14 + HEADER_BYTES).to_le_bytes());
        file.extend_from_slice(&dib);
        let read = image::load_from_memory_with_format(&file, image::ImageFormat::Bmp)
            .expect("a valid bitmap")
            .to_rgba8();
        assert_eq!(read.into_raw(), two_rows().pixels());
    }

    /// The real clipboard, on the Windows machine of the CI.
    #[cfg(windows)]
    #[test]
    fn windows_is_told_to_keep_the_picture_out_of_the_history() {
        use windows::core::w;
        use windows::Win32::System::DataExchange::{
            IsClipboardFormatAvailable, RegisterClipboardFormatW,
        };

        write_image(&two_rows()).expect("the clipboard takes it");
        for name in [
            w!("CanIncludeInClipboardHistory"),
            w!("CanUploadToCloudClipboard"),
            w!("PNG"),
        ] {
            // SAFETY: static names; both calls only read.
            unsafe { IsClipboardFormatAvailable(RegisterClipboardFormatW(name)) }
                .expect("the format is on the clipboard");
        }
        // SAFETY: only reads. 8 is CF_DIB, which Windows derives from the V5 one.
        unsafe { IsClipboardFormatAvailable(8) }.expect("other programs can paste it");
    }
}
