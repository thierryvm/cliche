//! Writes and reads the MP4 files with Media Foundation, which Windows brings along: no
//! encoder is shipped, and nothing leaves the machine.
//!
//! Its libraries are loaded when a video is made, never linked. The « N » editions of
//! Windows come without them, and a linked library that is missing stops an application
//! from STARTING: a feature nobody used there would have taken Cliché away.

use std::path::Path;
use std::sync::OnceLock;

use windows::core::{s, w, Interface, GUID, HRESULT, HSTRING, PCSTR, PCWSTR};
use windows::Win32::Foundation::HMODULE;
use windows::Win32::Media::MediaFoundation::*;
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};
use windows::Win32::System::LibraryLoader::{
    GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32,
};

use super::colours;
use super::moments::Look;

/// Media Foundation counts in tenths of microseconds.
const SECOND: i64 = 10_000_000;

type Raw = *mut core::ffi::c_void;
type Startup = unsafe extern "system" fn(u32, u32) -> HRESULT;
type CreateAttributes = unsafe extern "system" fn(*mut Raw, u32) -> HRESULT;
type CreateMediaType = unsafe extern "system" fn(*mut Raw) -> HRESULT;
type CreateBuffer = unsafe extern "system" fn(u32, *mut Raw) -> HRESULT;
type CreateSample = unsafe extern "system" fn(*mut Raw) -> HRESULT;
type CreateWriter = unsafe extern "system" fn(PCWSTR, Raw, Raw, *mut Raw) -> HRESULT;
type CreateReader = unsafe extern "system" fn(PCWSTR, Raw, *mut Raw) -> HRESULT;

struct Library {
    attributes: CreateAttributes,
    media_type: CreateMediaType,
    buffer: CreateBuffer,
    sample: CreateSample,
    writer: CreateWriter,
    reader: CreateReader,
}

/// Loads the libraries once, for as long as Cliché runs.
fn library() -> Result<&'static Library, String> {
    static LOADED: OnceLock<Option<Library>> = OnceLock::new();
    LOADED
        .get_or_init(|| match unsafe { load() } {
            Ok(library) => Some(library),
            Err(error) => {
                eprintln!("[cliche] video: Media Foundation is not available: {error}");
                None
            }
        })
        .as_ref()
        .ok_or_else(|| {
            tr!(
                "ce Windows n'a pas de quoi créer des vidéos. Installez le « Pack de fonctionnalités multimédias » depuis Paramètres > Système > Fonctionnalités facultatives.",
                "this Windows cannot make videos. Install the “Media Feature Pack” from Settings > System > Optional features."
            )
        })
}

unsafe fn load() -> windows::core::Result<Library> {
    // From the system folder and nowhere else: a library of the same name left beside
    // the application must not be picked up.
    let open = |name| unsafe { LoadLibraryExW(name, None, LOAD_LIBRARY_SEARCH_SYSTEM32) };
    let platform = open(w!("mfplat.dll"))?;
    let files = open(w!("mfreadwrite.dll"))?;
    let startup: Startup = unsafe { std::mem::transmute(find(platform, s!("MFStartup"))?) };
    unsafe { startup(MF_VERSION, MFSTARTUP_LITE) }.ok()?;
    // SAFETY: each type is the documented signature of the function named beside it.
    unsafe {
        Ok(Library {
            attributes: std::mem::transmute::<Found, CreateAttributes>(find(
                platform,
                s!("MFCreateAttributes"),
            )?),
            media_type: std::mem::transmute::<Found, CreateMediaType>(find(
                platform,
                s!("MFCreateMediaType"),
            )?),
            buffer: std::mem::transmute::<Found, CreateBuffer>(find(
                platform,
                s!("MFCreateMemoryBuffer"),
            )?),
            sample: std::mem::transmute::<Found, CreateSample>(find(
                platform,
                s!("MFCreateSample"),
            )?),
            writer: std::mem::transmute::<Found, CreateWriter>(find(
                files,
                s!("MFCreateSinkWriterFromURL"),
            )?),
            reader: std::mem::transmute::<Found, CreateReader>(find(
                files,
                s!("MFCreateSourceReaderFromURL"),
            )?),
        })
    }
}

type Found = unsafe extern "system" fn() -> isize;

unsafe fn find(library: HMODULE, name: PCSTR) -> windows::core::Result<Found> {
    unsafe { GetProcAddress(library, name) }.ok_or_else(windows::core::Error::from_thread)
}

/// Calls a function that hands an object over through its last argument.
unsafe fn made<T: Interface>(make: impl FnOnce(*mut Raw) -> HRESULT) -> windows::core::Result<T> {
    let mut raw: Raw = std::ptr::null_mut();
    make(&mut raw).ok()?;
    // SAFETY: a success hands over one reference to an object of the kind asked for.
    unsafe { windows::core::Type::from_abi(raw) }
}

impl Library {
    unsafe fn attributes(&self) -> windows::core::Result<IMFAttributes> {
        unsafe { made(|out| (self.attributes)(out, 4)) }
    }

    unsafe fn video_type(
        &self,
        kind: &GUID,
        size: Option<(u32, u32, u32)>,
    ) -> windows::core::Result<IMFMediaType> {
        unsafe {
            let media: IMFMediaType = made(|out| (self.media_type)(out))?;
            media.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)?;
            media.SetGUID(&MF_MT_SUBTYPE, kind)?;
            if let Some((width, height, fps)) = size {
                media.SetUINT64(&MF_MT_FRAME_SIZE, pair(width, height))?;
                media.SetUINT64(&MF_MT_FRAME_RATE, pair(fps, 1))?;
                media.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pair(1, 1))?;
                media.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)?;
                media.SetUINT32(&MF_MT_YUV_MATRIX, MFVideoTransferMatrix_BT709.0 as u32)?;
                media.SetUINT32(&MF_MT_VIDEO_PRIMARIES, MFVideoPrimaries_BT709.0 as u32)?;
                media.SetUINT32(&MF_MT_TRANSFER_FUNCTION, MFVideoTransFunc_709.0 as u32)?;
                media.SetUINT32(&MF_MT_VIDEO_NOMINAL_RANGE, MFNominalRange_16_235.0 as u32)?;
            }
            Ok(media)
        }
    }
}

fn pair(high: u32, low: u32) -> u64 {
    (u64::from(high) << 32) | u64::from(low)
}

/// Media Foundation needs COM on every thread that uses it.
struct Com(bool);

impl Com {
    fn start() -> Self {
        Self(unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok())
    }
}

impl Drop for Com {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() };
        }
    }
}

fn failed(error: windows::core::Error) -> String {
    tr!(
        "Windows n'a pas pu créer la vidéo : {error}",
        "Windows could not make the video: {error}"
    )
}

fn unreadable(error: windows::core::Error) -> String {
    tr!(
        "vidéo illisible : {error}",
        "this video could not be read: {error}"
    )
}

/// A video being written, one picture at a time. It stays on the thread that opened it.
pub struct Writer {
    sink: IMFSinkWriter,
    stream: u32,
    library: &'static Library,
    fps: u32,
    // Last: everything above must be released before COM is.
    _com: Com,
}

impl Writer {
    pub fn create(
        path: &Path,
        width: u32,
        height: u32,
        fps: u32,
        bits_per_second: u32,
    ) -> Result<Self, String> {
        let com = Com::start();
        let library = library()?;
        let open = |graphics_card| unsafe {
            open_sink(
                library,
                path,
                (width, height, fps),
                bits_per_second,
                graphics_card,
            )
        };
        // The graphics card's encoder first. Several refuse small pictures, and a driver
        // can refuse anything: Windows' own encoder is always there behind it.
        let small = width.min(height) < 256;
        let (sink, stream) = match (!small).then(|| open(true)) {
            Some(Ok(opened)) => opened,
            Some(Err(error)) => {
                eprintln!("[cliche] video: no encoder on the graphics card: {error}");
                open(false).map_err(failed)?
            }
            None => open(false).map_err(failed)?,
        };
        Ok(Self {
            sink,
            stream,
            library,
            fps,
            _com: com,
        })
    }

    /// Adds a picture, at its place in the video counted in pictures.
    pub fn write(&self, nv12: &[u8], index: u64) -> Result<(), String> {
        unsafe { self.add(nv12, index) }.map_err(failed)
    }

    unsafe fn add(&self, nv12: &[u8], index: u64) -> windows::core::Result<()> {
        let at = |index: u64| index as i64 * SECOND / i64::from(self.fps);
        unsafe {
            let length = nv12.len() as u32;
            let buffer: IMFMediaBuffer = made(|out| (self.library.buffer)(length, out))?;
            let mut start = std::ptr::null_mut();
            buffer.Lock(&mut start, None, None)?;
            // SAFETY: the buffer was asked for with this very length.
            std::ptr::copy_nonoverlapping(nv12.as_ptr(), start, nv12.len());
            buffer.Unlock()?;
            buffer.SetCurrentLength(length)?;
            let sample: IMFSample = made(|out| (self.library.sample)(out))?;
            sample.AddBuffer(&buffer)?;
            sample.SetSampleTime(at(index))?;
            sample.SetSampleDuration(at(index + 1) - at(index))?;
            self.sink.WriteSample(self.stream, &sample)
        }
    }

    /// Completes the file. Without this it cannot be played.
    pub fn finish(self) -> Result<(), String> {
        unsafe { self.sink.Finalize() }.map_err(failed)
    }
}

unsafe fn open_sink(
    library: &Library,
    path: &Path,
    size: (u32, u32, u32),
    bits_per_second: u32,
    graphics_card: bool,
) -> windows::core::Result<(IMFSinkWriter, u32)> {
    unsafe {
        let options = library.attributes()?;
        options.SetUINT32(
            &MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS,
            graphics_card.into(),
        )?;
        let name = HSTRING::from(path);
        let sink: IMFSinkWriter = made(|out| {
            (library.writer)(
                PCWSTR(name.as_ptr()),
                std::ptr::null_mut(),
                options.as_raw(),
                out,
            )
        })?;
        let output = library.video_type(&MFVideoFormat_H264, Some(size))?;
        output.SetUINT32(&MF_MT_AVG_BITRATE, bits_per_second)?;
        output.SetUINT32(&MF_MT_MPEG2_PROFILE, eAVEncH264VProfile_High.0 as u32)?;
        let stream = sink.AddStream(&output)?;

        let input = library.video_type(&MFVideoFormat_NV12, Some(size))?;
        // A still screen should weigh next to nothing: the rate is an average to aim at,
        // not one to fill.
        let encoding = library.attributes()?;
        encoding.SetUINT32(
            &CODECAPI_AVEncCommonRateControlMode,
            eAVEncCommonRateControlMode_UnconstrainedVBR.0 as u32,
        )?;
        encoding.SetUINT32(&CODECAPI_AVEncCommonMeanBitRate, bits_per_second)?;
        if sink.SetInputMediaType(stream, &input, &encoding).is_err() {
            sink.SetInputMediaType(stream, &input, None)?;
        }
        sink.BeginWriting()?;
        Ok((sink, stream))
    }
}

/// A video read from its start, one picture at a time.
pub struct Reader {
    source: IMFSourceReader,
    pub width: u32,
    pub height: u32,
    /// The decoder's own lines: longer than the picture, and more of them.
    stride: usize,
    lines: usize,
    _com: Com,
}

const VIDEO: u32 = MF_SOURCE_READER_FIRST_VIDEO_STREAM.0 as u32;

impl Reader {
    pub fn open(path: &Path) -> Result<Self, String> {
        let com = Com::start();
        let library = library()?;
        let source = unsafe { open_source(library, path) }.map_err(unreadable)?;
        let mut reader = Self {
            source,
            width: 0,
            height: 0,
            stride: 0,
            lines: 0,
            _com: com,
        };
        unsafe { reader.measure() }.map_err(unreadable)?;
        if reader.width == 0
            || reader.height == 0
            || reader.width as usize > reader.stride
            || reader.height as usize > reader.lines
        {
            return Err(tr!("vidéo illisible", "this video could not be read"));
        }
        Ok(reader)
    }

    /// The size of the picture, and of the memory it comes in.
    unsafe fn measure(&mut self) -> windows::core::Result<()> {
        unsafe {
            let media = self.source.GetCurrentMediaType(VIDEO)?;
            let coded = media.GetUINT64(&MF_MT_FRAME_SIZE)?;
            let (width, height) = ((coded >> 32) as u32, coded as u32);
            self.stride = media
                .GetUINT32(&MF_MT_DEFAULT_STRIDE)
                .map_or(width, |stride| (stride as i32).unsigned_abs())
                as usize;
            self.lines = height as usize;
            (self.width, self.height) = (width, height);
            // H.264 codes whole blocks of 16 pixels: the real size is said apart.
            let mut area = MFVideoArea::default();
            // SAFETY: a plain structure of numbers, filled up to its own size.
            let bytes = std::slice::from_raw_parts_mut(
                std::ptr::from_mut(&mut area).cast::<u8>(),
                std::mem::size_of::<MFVideoArea>(),
            );
            if media
                .GetBlob(&MF_MT_MINIMUM_DISPLAY_APERTURE, bytes, None)
                .is_ok()
                && area.Area.cx > 0
                && area.Area.cy > 0
            {
                self.width = (area.Area.cx as u32).min(width);
                self.height = (area.Area.cy as u32).min(height);
            }
            Ok(())
        }
    }

    /// The next picture's time, and its bytes handed to `look`. `None` at the end.
    pub fn next<T>(
        &mut self,
        look: impl FnOnce(&Self, u64, &[u8]) -> T,
    ) -> Result<Option<T>, String> {
        unsafe { self.advance(look) }.map_err(unreadable)
    }

    unsafe fn advance<T>(
        &mut self,
        look: impl FnOnce(&Self, u64, &[u8]) -> T,
    ) -> windows::core::Result<Option<T>> {
        loop {
            let (mut flags, mut time, mut sample) = (0u32, 0i64, None);
            unsafe {
                self.source.ReadSample(
                    VIDEO,
                    0,
                    None,
                    Some(&mut flags),
                    Some(&mut time),
                    Some(&mut sample),
                )?;
            }
            if flags & MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED.0 as u32 != 0 {
                unsafe { self.measure()? };
            }
            if let Some(sample) = sample {
                let at_ms = (time.max(0) / (SECOND / 1000)) as u64;
                unsafe {
                    let buffer = sample.ConvertToContiguousBuffer()?;
                    let (mut start, mut length) = (std::ptr::null_mut(), 0u32);
                    buffer.Lock(&mut start, None, Some(&mut length))?;
                    // SAFETY: locked, and of the length just given, until Unlock.
                    let bytes = std::slice::from_raw_parts(start, length as usize);
                    let seen = look(self, at_ms, bytes);
                    buffer.Unlock()?;
                    return Ok(Some(seen));
                }
            }
            if flags & MF_SOURCE_READERF_ENDOFSTREAM.0 as u32 != 0 {
                return Ok(None);
            }
        }
    }

    /// The current picture, reduced to what is needed to compare it with the others.
    pub fn look_at(&self, at_ms: u64, nv12: &[u8]) -> Look {
        Look::new(
            at_ms,
            nv12,
            self.stride,
            self.width as usize,
            self.height as usize,
        )
    }

    pub fn picture(&self, nv12: &[u8]) -> Option<image::RgbaImage> {
        colours::to_picture(nv12, self.stride, self.lines, self.width, self.height)
    }
}

unsafe fn open_source(library: &Library, path: &Path) -> windows::core::Result<IMFSourceReader> {
    unsafe {
        let name = HSTRING::from(path);
        let source: IMFSourceReader =
            made(|out| (library.reader)(PCWSTR(name.as_ptr()), std::ptr::null_mut(), out))?;
        let wanted = library.video_type(&MFVideoFormat_NV12, None)?;
        source.SetCurrentMediaType(VIDEO, None, &wanted)?;
        Ok(source)
    }
}
