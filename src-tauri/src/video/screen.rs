//! The pixels of a zone of the screen, as fast as the screen changes them.
//!
//! Windows.Graphics.Capture, and not the capture the pictures use: it follows 60 changes a
//! second, and it draws the mouse pointer, without which a demonstration makes no sense.

use std::time::{Duration, Instant};

use windows::core::{factory, Interface};
use windows::Graphics::Capture::{
    Direct3D11CaptureFramePool, GraphicsCaptureItem, GraphicsCaptureSession,
};
use windows::Graphics::DirectX::Direct3D11::IDirect3DDevice;
use windows::Graphics::DirectX::DirectXPixelFormat;
use windows::Graphics::SizeInt32;
use windows::Win32::Foundation::{E_POINTER, HMODULE, POINT};
use windows::Win32::Graphics::Direct3D::{
    D3D_DRIVER_TYPE, D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_WARP,
};
use windows::Win32::Graphics::Direct3D11::{
    D3D11CreateDevice, ID3D11Device, ID3D11DeviceContext, ID3D11Texture2D, D3D11_BOX,
    D3D11_CPU_ACCESS_READ, D3D11_CREATE_DEVICE_BGRA_SUPPORT, D3D11_MAPPED_SUBRESOURCE,
    D3D11_MAP_READ, D3D11_SDK_VERSION, D3D11_TEXTURE2D_DESC, D3D11_USAGE_STAGING,
};
use windows::Win32::Graphics::Dxgi::Common::{DXGI_FORMAT_B8G8R8A8_UNORM, DXGI_SAMPLE_DESC};
use windows::Win32::Graphics::Dxgi::IDXGIDevice;
use windows::Win32::Graphics::Gdi::{MonitorFromPoint, MONITOR_DEFAULTTONULL};
use windows::Win32::System::WinRT::Direct3D11::{
    CreateDirect3D11DeviceFromDXGIDevice, IDirect3DDxgiInterfaceAccess,
};
use windows::Win32::System::WinRT::Graphics::Capture::IGraphicsCaptureItemInterop;

use crate::film_zone::FilmZone;

const FIRST_PICTURE: Duration = Duration::from_secs(3);

pub struct Grabber {
    context: ID3D11DeviceContext,
    pool: Direct3D11CaptureFramePool,
    session: GraphicsCaptureSession,
    /// The size of the whole screen. Another one means that it was changed meanwhile.
    screen: SizeInt32,
    /// The part of the screen to keep, and the memory it can be read from.
    part: D3D11_BOX,
    readable: ID3D11Texture2D,
    pixels: Vec<u8>,
}

/// What came since the last call.
#[derive(Debug, PartialEq, Eq)]
pub enum Change {
    Nothing,
    Picture,
    /// The screen has another size, or is gone: what follows would be something else.
    AnotherScreen,
}

fn failed(error: windows::core::Error) -> String {
    tr!(
        "Windows refuse de filmer cet écran : {error}",
        "Windows refuses to record this screen: {error}"
    )
}

impl Grabber {
    /// Starts watching the zone, cut to `width` × `height`, and waits for its first picture.
    pub fn open(zone: &FilmZone, width: u32, height: u32) -> Result<Self, String> {
        let mut grabber = unsafe { Self::start(zone, width, height) }.map_err(failed)?;
        let started = Instant::now();
        while grabber.refresh()? != Change::Picture {
            if started.elapsed() > FIRST_PICTURE {
                return Err(tr!(
                    "Windows ne donne aucune image de cet écran",
                    "Windows gives no picture of this screen"
                ));
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        Ok(grabber)
    }

    unsafe fn start(zone: &FilmZone, width: u32, height: u32) -> windows::core::Result<Self> {
        unsafe {
            let (device, context) =
                device(D3D_DRIVER_TYPE_HARDWARE).or_else(|_| device(D3D_DRIVER_TYPE_WARP))?;
            let shared: IDirect3DDevice =
                CreateDirect3D11DeviceFromDXGIDevice(&device.cast::<IDXGIDevice>()?)?.cast()?;

            let at = zone.screen();
            let monitor = MonitorFromPoint(POINT { x: at.x, y: at.y }, MONITOR_DEFAULTTONULL);
            let item: GraphicsCaptureItem =
                factory::<GraphicsCaptureItem, IGraphicsCaptureItemInterop>()?
                    .CreateForMonitor(monitor)?;
            let screen = item.Size()?;
            let pool = Direct3D11CaptureFramePool::CreateFreeThreaded(
                &shared,
                DirectXPixelFormat::B8G8R8A8UIntNormalized,
                2,
                screen,
            )?;
            let session = pool.CreateCaptureSession(&item)?;
            // The yellow frame Windows draws around what is filmed: Windows 11 lets it go,
            // Windows 10 does not know the question.
            let _ = session.SetIsBorderRequired(false);

            let mut readable = None;
            device.CreateTexture2D(
                &D3D11_TEXTURE2D_DESC {
                    Width: width,
                    Height: height,
                    MipLevels: 1,
                    ArraySize: 1,
                    Format: DXGI_FORMAT_B8G8R8A8_UNORM,
                    SampleDesc: DXGI_SAMPLE_DESC {
                        Count: 1,
                        Quality: 0,
                    },
                    Usage: D3D11_USAGE_STAGING,
                    BindFlags: 0,
                    CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32,
                    MiscFlags: 0,
                },
                None,
                Some(&mut readable),
            )?;
            let readable = readable.ok_or_else(|| windows::core::Error::from_hresult(E_POINTER))?;
            session.StartCapture()?;
            let rect = zone.rect();
            Ok(Self {
                context,
                pool,
                session,
                screen,
                part: D3D11_BOX {
                    left: rect.x(),
                    top: rect.y(),
                    front: 0,
                    right: rect.x() + width,
                    bottom: rect.y() + height,
                    back: 1,
                },
                readable,
                pixels: vec![0; width as usize * height as usize * 4],
            })
        }
    }

    /// Takes the newest picture, if the screen changed since the last call.
    pub fn refresh(&mut self) -> Result<Change, String> {
        let mut newest = None;
        // `Err` is also how « nothing new » is said.
        while let Ok(frame) = self.pool.TryGetNextFrame() {
            newest = Some(frame);
        }
        let Some(frame) = newest else {
            return Ok(Change::Nothing);
        };
        unsafe {
            if frame.ContentSize().map_err(failed)? != self.screen {
                return Ok(Change::AnotherScreen);
            }
            let surface: IDirect3DDxgiInterfaceAccess = frame
                .Surface()
                .and_then(|surface| surface.cast())
                .map_err(failed)?;
            let texture: ID3D11Texture2D = surface.GetInterface().map_err(failed)?;
            self.context.CopySubresourceRegion(
                &self.readable,
                0,
                0,
                0,
                0,
                &texture,
                0,
                Some(&self.part),
            );
            let mut memory = D3D11_MAPPED_SUBRESOURCE::default();
            self.context
                .Map(&self.readable, 0, D3D11_MAP_READ, 0, Some(&mut memory))
                .map_err(failed)?;
            let line = (self.part.right - self.part.left) as usize * 4;
            for (row, kept) in self.pixels.chunks_exact_mut(line).enumerate() {
                // SAFETY: the texture has as many lines as `pixels`, each `RowPitch` apart
                // and at least `line` bytes long.
                let start = memory
                    .pData
                    .cast::<u8>()
                    .add(row * memory.RowPitch as usize);
                kept.copy_from_slice(std::slice::from_raw_parts(start, line));
            }
            self.context.Unmap(&self.readable, 0);
        }
        Ok(Change::Picture)
    }

    /// The last picture taken: BGRA, without any padding.
    pub fn pixels(&self) -> &[u8] {
        &self.pixels
    }
}

impl Drop for Grabber {
    fn drop(&mut self) {
        let _ = self.session.Close();
        let _ = self.pool.Close();
    }
}

unsafe fn device(
    kind: D3D_DRIVER_TYPE,
) -> windows::core::Result<(ID3D11Device, ID3D11DeviceContext)> {
    let (mut device, mut context) = (None, None);
    unsafe {
        D3D11CreateDevice(
            None,
            kind,
            HMODULE::default(),
            D3D11_CREATE_DEVICE_BGRA_SUPPORT,
            None,
            D3D11_SDK_VERSION,
            Some(&mut device),
            None,
            Some(&mut context),
        )?;
    }
    match (device, context) {
        (Some(device), Some(context)) => Ok((device, context)),
        _ => Err(windows::core::Error::from_hresult(E_POINTER)),
    }
}
