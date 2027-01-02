//! What the main window may ask about a video of the tray.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Manager, Webview};

use crate::capture::{self, Frame};
use crate::ipc;
use crate::tray::Tray;

const POSTER_WIDTH: u32 = 640;

/// The sheets made from a video, already in the tray and on the clipboard.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoSheets {
    pub sheets: usize,
    pub pictures: usize,
    pub copied_to_clipboard: bool,
}

/// The file of a video of the tray, and of nothing else.
fn video_path(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    app.try_state::<Tray>()
        .and_then(|tray| tray.find(id))
        .filter(|item| item.is_video())
        .map(|item| PathBuf::from(item.path))
        .ok_or_else(|| {
            tr!(
                "cette vidéo n'est plus dans le bac",
                "this video is no longer in the tray"
            )
        })
}

/// The first picture of a video, on a thread of its own: the caller's may belong to a
/// window, where Windows would not open the file.
pub fn first_frame(path: &Path) -> Result<Frame, String> {
    let path = path.to_owned();
    std::thread::spawn(move || read_first(&path))
        .join()
        .map_err(|_| tr!("vidéo illisible", "this video could not be read"))?
}

#[cfg(not(windows))]
fn read_first(_: &Path) -> Result<Frame, String> {
    Err(super::windows_only())
}

#[cfg(windows)]
fn read_first(path: &Path) -> Result<Frame, String> {
    let first = super::first_picture(path)?;
    Frame::new(first.width(), first.height(), first.into_raw())
}

/// The first picture as a small PNG, for the card of the video.
pub fn poster(path: &Path) -> Result<Vec<u8>, String> {
    let first = first_frame(path)?;
    if first.width() <= POSTER_WIDTH {
        return capture::encode_png(&first);
    }
    let down = u64::from(first.height()) * u64::from(POSTER_WIDTH) / u64::from(first.width());
    let whole = image::RgbaImage::from_raw(first.width(), first.height(), first.pixels().to_vec())
        .ok_or_else(|| tr!("vidéo illisible", "this video could not be read"))?;
    let small = image::imageops::thumbnail(&whole, POSTER_WIDTH, (down as u32).max(1));
    capture::encode_png(&Frame::new(
        small.width(),
        small.height(),
        small.into_raw(),
    )?)
}

/// Turns a video into sheets of pictures an AI can follow, adds them to the tray and
/// copies them, in order.
#[tauri::command]
pub async fn video_to_sheets(
    app: AppHandle,
    webview: Webview,
    id: String,
) -> Result<VideoSheets, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "video_to_sheets")?;
    let path = video_path(&app, &id)?;
    run(move || to_sheets(&app, &path)).await
}

#[cfg(not(windows))]
fn to_sheets(_: &AppHandle, _: &Path) -> Result<VideoSheets, String> {
    Err(super::windows_only())
}

#[cfg(windows)]
fn to_sheets(app: &AppHandle, path: &Path) -> Result<VideoSheets, String> {
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    let made = super::sheets_of(path)?;
    let seconds = (made.duration_ms + 500) / 1000;
    let of = made.sheets.len();
    let mut items = Vec::with_capacity(of);
    for (index, sheet) in made.sheets.into_iter().enumerate() {
        let (width, height) = sheet.dimensions();
        let frame = Frame::new(width, height, sheet.into_raw())?;
        let number = index + 1;
        let label = tr!(
            "Vidéo de {seconds} s pour IA ({number}/{of})",
            "Video of {seconds} s for AI ({number}/{of})"
        );
        items.push(tray.push_frame(app, &frame, "sheet", &label)?);
    }
    let paths: Vec<PathBuf> = items.iter().map(|item| PathBuf::from(&item.path)).collect();
    let copied = crate::tray::write_hdrop_clipboard(&paths);
    match &copied {
        Ok(()) => tray.batch_copied(&paths),
        Err(error) => eprintln!("[cliche] video: could not copy the sheets: {error}"),
    }
    Ok(VideoSheets {
        sheets: of,
        pictures: made.pictures,
        copied_to_clipboard: copied.is_ok(),
    })
}

/// Off the main thread: a minute of video takes seconds to go through.
async fn run<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| {
            tr!(
                "lecture de la vidéo interrompue : {error}",
                "reading the video was interrupted: {error}"
            )
        })?
}
