//! Pure-Rust animated GIF screen recorder (zero FFmpeg or external binary
//! required across Windows, macOS, and Linux). Saves straight into the active
//! Cliché folder and puts the resulting `.gif` file into the OS file clipboard
//! for instant `Ctrl+V` / `Cmd+V` sharing in GitHub, Slack, or Discord.
//!
//! The videos go through here as well: one recording at a time, stopped, listed and
//! copied the same way. How they are filmed is in `video`.

use std::fs::File;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use image::codecs::gif::{GifEncoder, Repeat};
use image::imageops::FilterType;
use image::{Delay, Frame as GifFrame, RgbaImage};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Webview};

use crate::capture::{self, Frame};
use crate::film_badge::{Badge, Say};
use crate::film_zone::{self, FilmZone, Screen};
use crate::video::{self, Filmed, Quality};
use crate::{compositor, ipc, launch, prefs, tray};

/// What is made: a video of this quality, or a GIF.
pub type Film = Option<Quality>;

pub const RECORDING_TICK_EVENT: &str = "cliche://recording-tick";

const MAX_RECORD_WIDTH: u32 = 960;
const MIN_FPS: u8 = 4;
const MAX_FPS: u8 = 12;
const MAX_SECONDS_LIMIT: u8 = 30;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingStatus {
    pub active: bool,
    pub elapsed_ms: u64,
    pub frame_count: u32,
    pub max_seconds: u8,
    pub fps: u8,
    pub video: bool,
    /// A video held by « Pause »: nothing is kept, and its time stands still.
    pub paused: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingResult {
    pub path: String,
    pub filename: String,
    pub width: u32,
    pub height: u32,
    pub frames: usize,
    pub duration_ms: u64,
    pub bytes: usize,
    pub copied_to_clipboard: bool,
    /// The folder chosen for the films, when it could not be used: this one is with the
    /// captures.
    pub missing_folder: Option<String>,
    pub video: bool,
}

struct ActiveRecording {
    stop_flag: Arc<AtomicBool>,
    paused: Arc<AtomicBool>,
    elapsed_ms: Arc<AtomicU64>,
    frame_count: Arc<AtomicU32>,
    max_seconds: u8,
    fps: u8,
    video: bool,
    worker: JoinHandle<Result<RecordingResult, String>>,
}

/// Managed runtime state for the built-in animated GIF recorder.
pub struct Recorder {
    inner: Mutex<Option<ActiveRecording>>,
}

impl Recorder {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(None),
        }
    }
}

impl Default for Recorder {
    fn default() -> Self {
        Self::new()
    }
}

/// Downscales a captured frame to at most `max_width` preserving aspect ratio.
pub fn scale_frame_for_gif(frame: &Frame, max_width: u32) -> RgbaImage {
    let img = RgbaImage::from_raw(frame.width(), frame.height(), frame.pixels().to_vec())
        .unwrap_or_else(|| RgbaImage::new(1, 1));
    if frame.width() <= max_width {
        return img;
    }
    let ratio = max_width as f64 / frame.width() as f64;
    let target_h = ((frame.height() as f64 * ratio).round() as u32).max(1);
    image::imageops::resize(&img, max_width, target_h, FilterType::Triangle)
}

/// Encodes a slice of RGBA frames into a looping animated GIF file.
pub fn encode_animated_gif(
    frames: &[RgbaImage],
    frame_delay_ms: u32,
    dest: &Path,
) -> Result<usize, String> {
    if frames.is_empty() {
        return Err(tr!(
            "aucune image enregistrée pour créer le GIF",
            "no image was recorded to make the GIF"
        ));
    }
    let file = File::create(dest).map_err(|e| {
        tr!(
            "impossible de créer le fichier GIF : {e}",
            "could not create the GIF file: {e}"
        )
    })?;
    let mut encoder = GifEncoder::new_with_speed(file, 15);
    encoder.set_repeat(Repeat::Infinite).map_err(|e| {
        tr!(
            "configuration GIF échouée : {e}",
            "could not set up the GIF: {e}"
        )
    })?;

    let delay = Delay::from_numer_denom_ms(frame_delay_ms.max(40), 1);
    for img in frames {
        let gif_frame = GifFrame::from_parts(img.clone(), 0, 0, delay);
        encoder.encode_frame(gif_frame).map_err(|e| {
            tr!(
                "encodage d'une image GIF échoué : {e}",
                "could not encode a GIF frame: {e}"
            )
        })?;
    }
    drop(encoder);

    let meta = std::fs::metadata(dest).map_err(|e| {
        tr!(
            "impossible de lire la taille du GIF : {e}",
            "could not read the size of the GIF: {e}"
        )
    })?;
    Ok(meta.len() as usize)
}

#[tauri::command]
pub fn get_recording_status(app: AppHandle, webview: Webview) -> Result<RecordingStatus, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "get_recording_status",
    )?;
    let recorder = app
        .try_state::<Recorder>()
        .ok_or_else(|| tr!("enregistreur non initialisé", "the recorder is not ready"))?;
    let guard = recorder.inner.lock().unwrap_or_else(|p| p.into_inner());
    match guard.as_ref() {
        Some(active) => Ok(RecordingStatus {
            active: !active.stop_flag.load(Ordering::Relaxed),
            elapsed_ms: active.elapsed_ms.load(Ordering::Relaxed),
            frame_count: active.frame_count.load(Ordering::Relaxed),
            max_seconds: active.max_seconds,
            fps: active.fps,
            video: active.video,
            paused: active.paused.load(Ordering::Relaxed),
        }),
        None => Ok(RecordingStatus {
            active: false,
            elapsed_ms: 0,
            frame_count: 0,
            max_seconds: 15,
            fps: 8,
            video: false,
            paused: false,
        }),
    }
}

#[tauri::command]
pub fn start_recording(
    app: AppHandle,
    webview: Webview,
    monitor_id: Option<u32>,
    fps: Option<u8>,
    max_seconds: Option<u8>,
    video: Film,
) -> Result<RecordingStatus, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "start_recording")?;
    let monitor_id = monitor_id.or_else(|| {
        app.try_state::<prefs::StudioPrefs>()
            .and_then(|p| p.selected_monitor_id())
    });
    if video.is_some() {
        ensure_idle(&app)?;
        let (monitor, zone) = whole_screen(monitor_id)?;
        return start(&app, monitor, zone, video);
    }
    let target = Target {
        monitor_id,
        zone: None,
        stepped_aside: false,
        video,
    };
    begin(&app, target, fps.unwrap_or(8), max_seconds.unwrap_or(15))
}

/// What a recording films.
struct Target {
    monitor_id: Option<u32>,
    /// `None` films the whole screen.
    zone: Option<FilmZone>,
    /// Cliché went to the taskbar to leave the zone free: back on screen, it ends the
    /// recording.
    stepped_aside: bool,
    video: Film,
}

/// A whole screen, as a zone: a video keeps Cliché out of it like any other zone.
fn whole_screen(monitor_id: Option<u32>) -> Result<(u32, FilmZone), String> {
    let screens = capture::list_capturable_monitors()?;
    let found = screens
        .iter()
        .find(|screen| Some(screen.id) == monitor_id)
        .or_else(|| screens.first());
    found
        .and_then(|found| {
            let screen = Screen {
                x: found.x,
                y: found.y,
                width: found.width,
                height: found.height,
            };
            Some((found.id, FilmZone::whole(screen)?))
        })
        .ok_or_else(|| tr!("aucun écran à filmer", "no screen to record"))
}

/// Films one zone of a screen. Called when it has just been confirmed on the veil, which
/// must already be down.
pub fn start_zone(
    app: &AppHandle,
    monitor_id: u32,
    zone: FilmZone,
    video: Film,
) -> Result<(), String> {
    // The main window did not ask for this one: it learns here that it started.
    let status = start(app, monitor_id, zone, video)?;
    let _ = app.emit(RECORDING_TICK_EVENT, status);
    Ok(())
}

fn start(
    app: &AppHandle,
    monitor_id: u32,
    zone: FilmZone,
    video: Film,
) -> Result<RecordingStatus, String> {
    let stepped_aside = film_zone::step_aside(app, &zone, monitor_id);
    let target = Target {
        monitor_id: Some(monitor_id),
        zone: Some(zone),
        stepped_aside,
        video,
    };
    let begun = begin(app, target, 8, 15);
    if begun.is_err() && stepped_aside {
        film_zone::come_back(app);
    }
    begun
}

/// Refuses while a recording is running.
pub fn ensure_idle(app: &AppHandle) -> Result<(), String> {
    if is_filming(app) {
        return Err(already_recording());
    }
    Ok(())
}

/// Whether a recording runs, or is still being written.
pub fn is_filming(app: &AppHandle) -> bool {
    app.try_state::<Recorder>().is_some_and(|recorder| {
        let guard = recorder.inner.lock().unwrap_or_else(|p| p.into_inner());
        guard
            .as_ref()
            .is_some_and(|active| !active.worker.is_finished())
    })
}

/// Ends the running recording, if there is one. The main window collects it as usual.
pub fn ask_to_stop(app: &AppHandle) {
    if let Some(recorder) = app.try_state::<Recorder>() {
        let guard = recorder.inner.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(active) = guard.as_ref() {
            active.stop_flag.store(true, Ordering::Relaxed);
        }
    }
}

/// Holds the running video, or lets it go on. A GIF has no pause.
pub fn ask_to_pause(app: &AppHandle, paused: bool) {
    if let Some(recorder) = app.try_state::<Recorder>() {
        let guard = recorder.inner.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(active) = guard.as_ref().filter(|active| active.video) {
            active.paused.store(paused, Ordering::Relaxed);
        }
    }
}

#[tauri::command]
pub fn pause_recording(app: AppHandle, webview: Webview, paused: bool) -> Result<(), String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "pause_recording")?;
    ask_to_pause(&app, paused);
    Ok(())
}

fn already_recording() -> String {
    tr!(
        "un enregistrement est déjà en cours",
        "a recording is already in progress"
    )
}

/// One picture of what is being filmed.
fn picture(target: &Target) -> Result<RgbaImage, String> {
    let (screen, _) = capture::capture_monitor(target.monitor_id)?;
    let frame = match target.zone {
        Some(zone) => capture::crop(&screen, zone.rect())?,
        None => screen,
    };
    Ok(scale_frame_for_gif(&frame, MAX_RECORD_WIDTH))
}

/// Says how a recording goes: to the main window, to the small one beside the zone, and
/// to whoever asks for its status.
struct Progress {
    app: AppHandle,
    stop: Arc<AtomicBool>,
    paused: Arc<AtomicBool>,
    elapsed_ms: Arc<AtomicU64>,
    frame_count: Arc<AtomicU32>,
    badge: Option<Badge>,
    max_seconds: u8,
    fps: u8,
    video: bool,
}

impl Progress {
    fn is_paused(&self) -> bool {
        self.paused.load(Ordering::Relaxed)
    }

    fn asked_to_stop(&self) -> bool {
        self.stop.load(Ordering::Relaxed)
    }

    fn filmed(&self, frames: u32, elapsed_ms: u64) {
        self.frame_count.store(frames, Ordering::Relaxed);
        self.elapsed_ms.store(elapsed_ms, Ordering::Relaxed);
        if let Some(badge) = &self.badge {
            let (seconds, max) = (elapsed_ms / 1000, self.max_seconds);
            badge.say(if self.is_paused() {
                Say::Paused { seconds, max }
            } else {
                Say::Filming { seconds, max }
            });
        }
        self.tell(true, frames, elapsed_ms);
    }

    /// Nothing is filmed any more: Cliché may come back on screen.
    fn over(&self, target: &Target, frames: u32, elapsed_ms: u64) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(badge) = &self.badge {
            badge.say(Say::Encoding);
        }
        if target.stepped_aside {
            film_zone::come_back(&self.app);
        }
        self.tell(false, frames, elapsed_ms);
    }

    fn tell(&self, active: bool, frame_count: u32, elapsed_ms: u64) {
        let _ = self.app.emit(
            RECORDING_TICK_EVENT,
            RecordingStatus {
                active,
                elapsed_ms,
                frame_count,
                max_seconds: self.max_seconds,
                fps: self.fps,
                video: self.video,
                paused: active && self.is_paused(),
            },
        );
    }
}

fn begin(
    app: &AppHandle,
    target: Target,
    fps: u8,
    max_seconds: u8,
) -> Result<RecordingStatus, String> {
    let recorder = app
        .try_state::<Recorder>()
        .ok_or_else(|| tr!("enregistreur non initialisé", "the recorder is not ready"))?;

    let mut guard = recorder.inner.lock().unwrap_or_else(|p| p.into_inner());
    // A recording that reached its time limit ends by itself. If nobody collected
    // it, it must not stand in the way of the next one until a restart.
    if guard
        .as_ref()
        .is_some_and(|active| active.worker.is_finished())
    {
        *guard = None;
    }
    if guard.is_some() {
        return Err(already_recording());
    }

    let (fps_val, max_sec) = match target.video {
        Some(quality) => (quality.fps() as u8, video::MAX_SECONDS),
        None => (
            fps.clamp(MIN_FPS, MAX_FPS),
            max_seconds.clamp(3, MAX_SECONDS_LIMIT),
        ),
    };
    let is_video = target.video.is_some();
    let stop_flag = Arc::new(AtomicBool::new(false));
    let paused = Arc::new(AtomicBool::new(false));
    let elapsed_ms = Arc::new(AtomicU64::new(0));
    let frame_count = Arc::new(AtomicU32::new(0));

    let stop_c = Arc::clone(&stop_flag);
    let paused_c = Arc::clone(&paused);
    let elapsed_c = Arc::clone(&elapsed_ms);
    let frames_c = Arc::clone(&frame_count);
    let app_c = app.clone();

    let worker = std::thread::spawn(move || {
        if target.zone.is_some() {
            // The veil, and Cliché with it, must have left the screen.
            let _ = compositor::settle_after_hide(launch::RECOMPOSE_SETTLE);
        }
        if target.stepped_aside {
            film_zone::make_sure_it_left(&app_c);
            let _ = compositor::settle_after_hide(launch::RECOMPOSE_SETTLE);
        }
        let mut progress = Progress {
            badge: target.zone.map(|zone| Badge::open(&app_c, zone, is_video)),
            app: app_c,
            stop: stop_c,
            paused: paused_c,
            elapsed_ms: elapsed_c,
            frame_count: frames_c,
            max_seconds: max_sec,
            fps: fps_val,
            video: is_video,
        };
        // Said before anything can fail: the main window collects what it saw begin, and
        // that is how it learns of an error.
        progress.tell(true, 0, 0);
        let saved = match target.video {
            Some(quality) => film_video(&progress, &target, quality),
            None => film_gif(&progress, &target),
        };
        if saved.is_err() {
            progress.over(&target, 0, 0);
        }
        if let Some(badge) = progress.badge.take() {
            badge.finish(match &saved {
                Ok(result) => Say::Ready {
                    copied: result.copied_to_clipboard,
                },
                Err(_) => Say::Failed,
            });
        }
        saved
    });

    *guard = Some(ActiveRecording {
        stop_flag,
        paused,
        elapsed_ms,
        frame_count,
        max_seconds: max_sec,
        fps: fps_val,
        video: is_video,
        worker,
    });

    Ok(RecordingStatus {
        active: true,
        elapsed_ms: 0,
        frame_count: 0,
        max_seconds: max_sec,
        fps: fps_val,
        video: is_video,
        paused: false,
    })
}

fn film_gif(progress: &Progress, target: &Target) -> Result<RecordingResult, String> {
    let interval = Duration::from_millis((1000 / u64::from(progress.fps)).max(80));
    let max_duration = Duration::from_secs(u64::from(progress.max_seconds));
    let started = Instant::now();
    let mut captured: Vec<RgbaImage> = Vec::new();

    while !progress.asked_to_stop() && started.elapsed() < max_duration {
        let tick_start = Instant::now();
        let taken = picture(target);
        // Asked AFTER the picture, so that none with Cliché in it is kept.
        if target.stepped_aside && film_zone::is_back(&progress.app) {
            break;
        }
        if let Ok(image) = taken {
            captured.push(image);
            progress.filmed(captured.len() as u32, started.elapsed().as_millis() as u64);
        }
        let spent = tick_start.elapsed();
        if spent < interval && !progress.asked_to_stop() {
            std::thread::sleep(interval - spent);
        }
    }

    let total_ms = started.elapsed().as_millis() as u64;
    progress.over(target, captured.len() as u32, total_ms);
    save_gif(&progress.app, &captured, total_ms)
}

#[cfg(not(windows))]
fn film_video(_: &Progress, _: &Target, _: Quality) -> Result<RecordingResult, String> {
    Err(video::windows_only())
}

#[cfg(windows)]
fn film_video(
    progress: &Progress,
    target: &Target,
    quality: Quality,
) -> Result<RecordingResult, String> {
    use crate::video::Step;

    const TELL_EVERY: Duration = Duration::from_millis(250);

    let zone = target
        .zone
        .ok_or_else(|| tr!("aucun écran à filmer", "no screen to record"))?;
    let app = &progress.app;
    let is_back = film_zone::watch_return(app);
    let mut told: Option<(Instant, bool)> = None;
    let mut last = (0, 0);

    let place = Destination::choose(app, "mp4")?;
    let filmed = video::record(&zone, quality, &place.path, |frames, elapsed_ms| {
        last = (frames, elapsed_ms);
        let paused = progress.is_paused();
        if told.is_none_or(|(at, was)| was != paused || at.elapsed() >= TELL_EVERY) {
            told = Some((Instant::now(), paused));
            progress.filmed(frames, elapsed_ms);
        }
        // Asked AFTER the picture, so that none with Cliché in it is kept.
        if progress.asked_to_stop() || (target.stepped_aside && is_back()) {
            Step::Stop
        } else if paused {
            Step::Hold
        } else {
            Step::Film
        }
    });
    progress.over(target, last.0, last.1);
    let filmed = filmed?;
    let label = tr!(
        "Vidéo ({} s)",
        "Video ({} s)",
        (filmed.duration_ms + 500) / 1000
    );
    place.list(app, &filmed, &label, true)
}

/// Where a film is written.
struct Destination {
    path: PathBuf,
    filename: String,
    missing_folder: Option<String>,
}

impl Destination {
    fn choose(app: &AppHandle, extension: &str) -> Result<Self, String> {
        let with_captures: PathBuf = app
            .try_state::<tray::Tray>()
            .map(|tray| tray.dir())
            .unwrap_or_else(|| std::env::temp_dir().join("cliche-recordings"));
        // A folder that is gone, on an unplugged drive for instance, must not cost the film.
        let (apart, missing_folder) = match app
            .try_state::<prefs::StudioPrefs>()
            .and_then(|prefs| prefs.film_save_dir(extension == "mp4"))
        {
            Some(dir) if tray::usable_folder(&dir).is_ok() => (Some(dir), None),
            Some(dir) => (None, Some(dir.to_string_lossy().into_owned())),
            None => (None, None),
        };
        let save_dir = apart.unwrap_or(with_captures);
        std::fs::create_dir_all(&save_dir).map_err(|e| {
            tr!(
                "impossible de créer le dossier d'enregistrement : {e}",
                "could not create the save folder: {e}"
            )
        })?;
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let filename = format!("cliche-rec-{stamp}.{extension}");
        Ok(Self {
            path: save_dir.join(&filename),
            filename,
            missing_folder,
        })
    }

    /// Shows the finished film in the session tray, and copies it.
    fn list(
        self,
        app: &AppHandle,
        filmed: &Filmed,
        label: &str,
        video: bool,
    ) -> Result<RecordingResult, String> {
        let bytes = std::fs::metadata(&self.path)
            .map(|meta| meta.len() as usize)
            .map_err(|e| {
                tr!(
                    "impossible de lire la taille du fichier : {e}",
                    "could not read the size of the file: {e}"
                )
            })?;
        if let Some(tray) = app.try_state::<tray::Tray>() {
            tray.push_film(app, &self.path, filmed.width, filmed.height, bytes, label)?;
        }
        let copied = tray::write_hdrop_clipboard(std::slice::from_ref(&self.path)).is_ok();
        Ok(RecordingResult {
            path: self.path.to_string_lossy().into_owned(),
            filename: self.filename,
            width: filmed.width,
            height: filmed.height,
            frames: filmed.frames as usize,
            duration_ms: filmed.duration_ms,
            bytes,
            copied_to_clipboard: copied,
            missing_folder: self.missing_folder,
            video,
        })
    }
}

/// Writes the GIF, shows it in the session tray, and copies it.
fn save_gif(
    app: &AppHandle,
    frames: &[RgbaImage],
    total_ms: u64,
) -> Result<RecordingResult, String> {
    let place = Destination::choose(app, "gif")?;
    let actual_delay = if frames.is_empty() {
        125
    } else {
        ((total_ms / frames.len() as u64) as u32).clamp(80, 400)
    };
    encode_animated_gif(frames, actual_delay, &place.path)?;
    let (width, height) = frames
        .first()
        .map(|img| (img.width(), img.height()))
        .unwrap_or((0, 0));
    let filmed = Filmed {
        width,
        height,
        frames: frames.len() as u32,
        duration_ms: total_ms,
    };
    let label = tr!(
        "GIF animé ({} s)",
        "Animated GIF ({} s)",
        (total_ms + 500) / 1000
    );
    place.list(app, &filmed, &label, false)
}

#[tauri::command]
pub async fn stop_recording(app: AppHandle, webview: Webview) -> Result<RecordingResult, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "stop_recording")?;

    let active = {
        let recorder = app
            .try_state::<Recorder>()
            .ok_or_else(|| tr!("enregistreur non initialisé", "the recorder is not ready"))?;
        let mut guard = recorder.inner.lock().unwrap_or_else(|p| p.into_inner());
        guard
            .take()
            .ok_or_else(|| tr!("aucun enregistrement en cours", "no recording in progress"))?
    };

    active.stop_flag.store(true, Ordering::Relaxed);

    tauri::async_runtime::spawn_blocking(move || {
        active.worker.join().map_err(|_| {
            tr!(
                "le thread d'enregistrement s'est interrompu",
                "the recording stopped unexpectedly"
            )
        })?
    })
    .await
    .map_err(|e| {
        tr!(
            "arrêt de l'enregistrement interrompu : {e}",
            "could not stop the recording properly: {e}"
        )
    })?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_valid_animated_gif_with_gif89a_header() {
        let mut f1 = RgbaImage::new(32, 24);
        let mut f2 = RgbaImage::new(32, 24);
        for p in f1.pixels_mut() {
            *p = image::Rgba([20, 120, 220, 255]);
        }
        for p in f2.pixels_mut() {
            *p = image::Rgba([240, 90, 40, 255]);
        }

        let dir = std::env::temp_dir().join("cliche-test-gif");
        let _ = std::fs::create_dir_all(&dir);
        let out = dir.join("test-anim.gif");
        let size = encode_animated_gif(&[f1, f2], 120, &out).expect("gif encoding succeeds");
        assert!(size > 40);
        let raw = std::fs::read(&out).expect("gif readable");
        assert!(raw.starts_with(b"GIF89a"), "expected GIF89a header");
        let _ = std::fs::remove_file(&out);
    }

    #[test]
    fn scale_frame_downscales_wide_frames_and_preserves_small_ones() {
        let small = Frame::new(400, 300, vec![255; 400 * 300 * 4]).unwrap();
        let s = scale_frame_for_gif(&small, 960);
        assert_eq!((s.width(), s.height()), (400, 300));

        let wide = Frame::new(1920, 1080, vec![255; 1920 * 1080 * 4]).unwrap();
        let w = scale_frame_for_gif(&wide, 960);
        assert_eq!((w.width(), w.height()), (960, 540));
    }
}
