//! Core capture data structures and invariants.

use image::RgbaImage;
use serde::Serialize;

/// Timing label for the grab itself.
///
/// A named constant rather than a literal at the call site: downstream timing
/// tests assert on these, and a report line whose label drifted would silently
/// change meaning.
pub const MARK_CAPTURE: &str = "capture";

/// Timing label for the PNG encode.
pub const MARK_ENCODE_PNG: &str = "encode_png";

/// Bytes per pixel in RGBA8. Named because it appears in a length invariant
/// that a panic depends on.
pub(super) const BYTES_PER_PIXEL: usize = 4;

/// One captured frame: RGBA8 bytes plus the dimensions they belong to.
///
/// **The fields are private on purpose.** `ImageEncoder::write_image` is
/// documented to PANIC when `width * height * bytes_per_pixel != buf.len()`.
/// Making the three values inseparable, and checking them once in
/// [`Frame::new`], is what turns that panic into a `Result` at the only place
/// a mismatch can be introduced.
///
/// Layout: row-major, top-left origin, no padding between rows — that is what
/// `RgbaImage` guarantees and what `write_image` expects.
///
/// Not `Clone`, deliberately: 1920x1080x4 is 8.29 MB and an accidental
/// `.clone()` on this path is an avoidable full-screen copy.
#[derive(PartialEq, Eq)]
pub struct Frame {
    width: u32,
    height: u32,
    pixels: Vec<u8>,
}

/// Prints the shape, never the 8 MB of bytes. A `{:?}` in a log line must not
/// dump a whole screenshot into the terminal.
impl std::fmt::Debug for Frame {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("Frame")
            .field("width", &self.width)
            .field("height", &self.height)
            .field("bytes", &self.pixels.len())
            .finish()
    }
}

impl Frame {
    /// Builds a frame, refusing anything whose length contradicts its
    /// dimensions.
    ///
    /// Zero is refused too: PNG forbids a zero dimension, and a zero-sized
    /// capture means the grab failed without saying so.
    pub fn new(width: u32, height: u32, pixels: Vec<u8>) -> Result<Self, String> {
        if width == 0 || height == 0 {
            return Err(format!(
                "a capture of {width}x{height} has no pixels; the grab failed without reporting it"
            ));
        }

        // Checked, not `as usize` arithmetic: on a 32-bit target a large
        // enough frame would wrap and pass on a buffer that is far too short.
        let expected = (width as usize)
            .checked_mul(height as usize)
            .and_then(|pixel_count| pixel_count.checked_mul(BYTES_PER_PIXEL))
            .ok_or_else(|| format!("a capture of {width}x{height} does not fit in memory"))?;

        if pixels.len() != expected {
            return Err(format!(
                "capture buffer is {} byte(s) but {width}x{height} RGBA needs {expected}",
                pixels.len()
            ));
        }

        Ok(Self {
            width,
            height,
            pixels,
        })
    }

    /// Takes ownership of an `xcap`/`image` buffer without copying it.
    pub(super) fn from_rgba_image(image: RgbaImage) -> Result<Self, String> {
        let (width, height) = image.dimensions();
        Self::new(width, height, image.into_raw())
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn height(&self) -> u32 {
        self.height
    }

    /// Borrows the RGBA bytes without copying.
    pub fn pixels(&self) -> &[u8] {
        &self.pixels
    }

    /// Hands the buffer over without copying it.
    pub fn into_pixels(self) -> Vec<u8> {
        self.pixels
    }
}

/// A capture and its PNG, kept together for timing and size measurement.
pub struct Shot {
    frame: Frame,
    png: Vec<u8>,
}

/// Same reason as [`Frame`]'s: a derived `Debug` would print the entire PNG
/// into whatever log the `{:?}` landed in.
impl std::fmt::Debug for Shot {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("Shot")
            .field("frame", &self.frame)
            .field("png_bytes", &self.png.len())
            .finish()
    }
}

impl Shot {
    pub(super) fn new(frame: Frame, png: Vec<u8>) -> Self {
        Self { frame, png }
    }

    pub fn frame(&self) -> &Frame {
        &self.frame
    }

    pub fn png(&self) -> &[u8] {
        &self.png
    }

    pub fn into_parts(self) -> (Frame, Vec<u8>) {
        (self.frame, self.png)
    }
}

/// A connected display eligible for full-screen or region capture.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorCandidate {
    pub id: u32,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    pub scale_factor: f32,
    pub is_primary: bool,
}

/// A visible desktop window eligible for direct window capture.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowCandidate {
    pub id: u32,
    pub title: String,
    pub app_name: String,
    pub width: u32,
    pub height: u32,
    pub is_self: bool,
}
