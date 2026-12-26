//! PNG/BMP encoding, PNG decoding, and physical-pixel frame cropping.

use image::codecs::png::{CompressionType, FilterType, PngEncoder};
use image::{ExtendedColorType, ImageEncoder, ImageFormat};

use crate::geometry::PhysicalRect;

use super::types::{Frame, BYTES_PER_PIXEL};

/// Size of the BMP header this module writes: `BITMAPFILEHEADER` (14) +
/// `BITMAPINFOHEADER` (40) + three 32-bit channel masks (12).
///
/// The masks live in the colour-table area, right after the info header, which
/// is why `bfOffBits` is 66 and not 54.
pub(super) const BMP_HEADER_BYTES: usize = 14 + 40 + 12;

/// Encodes a frame as PNG, in memory.
///
/// Compression and filter are pinned explicitly (`Fast` + `Adaptive`) because
/// `image` does not cover `PngEncoder::new`'s defaults under SemVer, and this
/// PNG sits on a latency budget.
pub fn encode_png(frame: &Frame) -> Result<Vec<u8>, String> {
    let mut png = Vec::new();

    PngEncoder::new_with_quality(&mut png, CompressionType::Fast, FilterType::Adaptive)
        .write_image(
            frame.pixels(),
            frame.width(),
            frame.height(),
            ExtendedColorType::Rgba8,
        )
        .map_err(|error| format!("could not encode the capture as PNG: {error}"))?;

    Ok(png)
}

/// Wraps a frame in a top-down `BI_BITFIELDS` RGBA BMP header without touching
/// the pixels (single `memcpy`, zero per-pixel channel swap, opaque alpha).
pub fn encode_bmp(frame: &Frame) -> Result<Vec<u8>, String> {
    let pixels = frame.pixels();

    let width = i32::try_from(frame.width())
        .map_err(|_| format!("a width of {} does not fit a BMP header", frame.width()))?;
    let height = i32::try_from(frame.height())
        .map_err(|_| format!("a height of {} does not fit a BMP header", frame.height()))?;
    let payload_bytes = u32::try_from(pixels.len()).map_err(|_| {
        format!(
            "a payload of {} byte(s) does not fit a BMP header",
            pixels.len()
        )
    })?;
    let file_bytes = u32::try_from(BMP_HEADER_BYTES)
        .ok()
        .and_then(|header| header.checked_add(payload_bytes))
        .ok_or_else(|| "the BMP file size does not fit in 32 bits".to_owned())?;

    let mut bmp = Vec::with_capacity(BMP_HEADER_BYTES + pixels.len());

    // --- BITMAPFILEHEADER (14 bytes) ---
    bmp.extend_from_slice(b"BM");
    bmp.extend_from_slice(&file_bytes.to_le_bytes());
    bmp.extend_from_slice(&0u16.to_le_bytes()); // bfReserved1
    bmp.extend_from_slice(&0u16.to_le_bytes()); // bfReserved2
    bmp.extend_from_slice(&(BMP_HEADER_BYTES as u32).to_le_bytes()); // bfOffBits

    // --- BITMAPINFOHEADER (40 bytes) ---
    bmp.extend_from_slice(&40u32.to_le_bytes()); // biSize
    bmp.extend_from_slice(&width.to_le_bytes()); // biWidth
                                                 // Negative height: top-down rows (first row in file is top of screen).
    bmp.extend_from_slice(&height.wrapping_neg().to_le_bytes()); // biHeight
    bmp.extend_from_slice(&1u16.to_le_bytes()); // biPlanes
    bmp.extend_from_slice(&32u16.to_le_bytes()); // biBitCount
    bmp.extend_from_slice(&3u32.to_le_bytes()); // biCompression = BI_BITFIELDS
    bmp.extend_from_slice(&payload_bytes.to_le_bytes()); // biSizeImage
    bmp.extend_from_slice(&0i32.to_le_bytes()); // biXPelsPerMeter
    bmp.extend_from_slice(&0i32.to_le_bytes()); // biYPelsPerMeter
    bmp.extend_from_slice(&0u32.to_le_bytes()); // biClrUsed
    bmp.extend_from_slice(&0u32.to_le_bytes()); // biClrImportant

    // --- Channel masks (12 bytes): R, G, B in RGBA byte order, no alpha mask ---
    bmp.extend_from_slice(&0x0000_00FFu32.to_le_bytes()); // red
    bmp.extend_from_slice(&0x0000_FF00u32.to_le_bytes()); // green
    bmp.extend_from_slice(&0x00FF_0000u32.to_le_bytes()); // blue

    bmp.extend_from_slice(pixels);

    Ok(bmp)
}

/// Cuts a physical-pixel rectangle out of a frame.
///
/// Refuses out-of-bounds rectangles with an error (never clamps) so coordinate
/// or DPI-scale bugs surface loudly instead of producing a plausible wrong cut.
pub fn crop(frame: &Frame, rect: PhysicalRect) -> Result<Frame, String> {
    let right = u64::from(rect.x()) + u64::from(rect.width());
    let bottom = u64::from(rect.y()) + u64::from(rect.height());

    if right > u64::from(frame.width()) || bottom > u64::from(frame.height()) {
        return Err(format!(
            "a selection of {width}x{height} at ({x}, {y}) reaches ({right}, {bottom}), which is \
             outside a {frame_width}x{frame_height} capture",
            width = rect.width(),
            height = rect.height(),
            x = rect.x(),
            y = rect.y(),
            frame_width = frame.width(),
            frame_height = frame.height(),
        ));
    }

    let source_stride = frame.width() as usize * BYTES_PER_PIXEL;
    if source_stride == 0 {
        return Err("a capture with no width cannot be cropped".to_owned());
    }

    let row_bytes = rect.width() as usize * BYTES_PER_PIXEL;
    let row_start = rect.x() as usize * BYTES_PER_PIXEL;
    let row_end = row_start + row_bytes;

    let mut pixels = Vec::with_capacity(row_bytes * rect.height() as usize);

    for row in frame
        .pixels()
        .chunks_exact(source_stride)
        .skip(rect.y() as usize)
        .take(rect.height() as usize)
    {
        let slice = row.get(row_start..row_end).ok_or_else(|| {
            format!(
                "a row of {} byte(s) has no bytes {row_start}..{row_end}",
                row.len()
            )
        })?;
        pixels.extend_from_slice(slice);
    }

    Frame::new(rect.width(), rect.height(), pixels)
}

/// Decodes PNG bytes in memory into a validated RGBA8 [`Frame`].
pub fn decode_png(bytes: &[u8]) -> Result<Frame, String> {
    let dynamic =
        image::load_from_memory_with_format(bytes, ImageFormat::Png).map_err(|error| {
            tr!(
                "impossible de décoder le PNG : {error}",
                "could not decode the PNG: {error}"
            )
        })?;
    Frame::from_rgba_image(dynamic.to_rgba8())
}
