//! Short videos of the screen, and what an AI needs to follow them.
//!
//! The assistants do not all play a video: Claude takes pictures only, and shows the first
//! image of an animated one. So a video can also become a few sheets of pictures, each
//! with its time: see [`moments`] for which ones, and [`sheets`] for how they are laid out.
//!
//! Recording is on Windows only for now. The rest of the module is plain arithmetic,
//! tested everywhere.

#[cfg_attr(not(windows), allow(dead_code))]
mod clock;
#[cfg_attr(not(windows), allow(dead_code))]
mod colours;
#[cfg_attr(not(windows), allow(dead_code))]
mod lettering;
#[cfg(windows)]
mod media;
#[cfg_attr(not(windows), allow(dead_code))]
mod moments;
#[cfg(windows)]
mod screen;
#[cfg_attr(not(windows), allow(dead_code))]
mod sheets;

pub mod commands;

#[cfg(windows)]
pub use clock::Step;

use std::path::Path;

use serde::{Deserialize, Serialize};

pub const MAX_SECONDS: u8 = 60;
/// Windows' H.264 encoder and decoder both stop there.
const LARGEST: (u32, u32) = (4096, 2304);
/// And do not go under this.
const SMALLEST_SIDE: u32 = 64;
const LIGHT_EDGE: u32 = 1280;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Quality {
    /// Smaller and lighter: to send somewhere that limits the size of files.
    Light,
    /// Every pixel of the screen, 30 images a second.
    #[default]
    Sharp,
    /// Every pixel, 60 images a second: for movement.
    Smooth,
}

impl Quality {
    pub fn fps(self) -> u32 {
        match self {
            Self::Light => 15,
            Self::Sharp => 30,
            Self::Smooth => 60,
        }
    }

    pub fn code(self) -> &'static str {
        match self {
            Self::Light => "light",
            Self::Sharp => "sharp",
            Self::Smooth => "smooth",
        }
    }

    pub fn from_code(code: &str) -> Option<Self> {
        [Self::Light, Self::Sharp, Self::Smooth]
            .into_iter()
            .find(|quality| quality.code() == code)
    }

    /// The size of the video of a zone. Always even: colours are kept for two pixels at
    /// a time.
    #[cfg_attr(not(windows), allow(dead_code))]
    fn size(self, width: u32, height: u32) -> (u32, u32) {
        let mut ratio = 1.0_f64;
        for (side, most) in [(width, LARGEST.0), (height, LARGEST.1)] {
            ratio = ratio.min(f64::from(most) / f64::from(side));
        }
        if self == Self::Light {
            ratio = ratio.min(f64::from(LIGHT_EDGE) / f64::from(width.max(height)));
        }
        let even = |side: u32| ((f64::from(side) * ratio / 2.0).floor() as u32 * 2).max(2);
        (even(width), even(height))
    }

    #[cfg_attr(not(windows), allow(dead_code))]
    fn bits_per_second(self, width: u32, height: u32) -> u32 {
        let per_pixel = match self {
            Self::Light => 0.10,
            Self::Sharp => 0.12,
            Self::Smooth => 0.08,
        };
        let rate = f64::from(width) * f64::from(height) * f64::from(self.fps()) * per_pixel;
        rate.clamp(1_000_000.0, 40_000_000.0) as u32
    }
}

/// Refuses a zone Windows' encoder would not take.
pub fn ensure_large_enough(width: u32, height: u32) -> Result<(), String> {
    if width.min(height) < SMALLEST_SIDE {
        return Err(tr!(
            "zone trop petite pour une vidéo : {SMALLEST_SIDE} pixels de côté au minimum",
            "this region is too small for a video: at least {SMALLEST_SIDE} pixels each way"
        ));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn windows_only() -> String {
    tr!(
        "la vidéo n'existe que sous Windows pour le moment",
        "video is only available on Windows for now"
    )
}

/// The end of the name of a video that is still being written.
const UNFINISHED: &str = ".part.mp4";

/// Films into `path`, where nothing appears before the video is complete.
#[cfg(windows)]
pub fn record(
    zone: &crate::film_zone::FilmZone,
    quality: Quality,
    path: &Path,
    step: impl FnMut(u32, u64) -> Step,
) -> Result<Filmed, String> {
    if let Some(folder) = path.parent() {
        sweep(folder);
    }
    let unfinished = path.with_extension(&UNFINISHED[1..]);
    let filmed = film(zone, quality, &unfinished, step).and_then(|filmed| {
        std::fs::rename(&unfinished, path).map_err(|error| {
            tr!(
                "impossible d'enregistrer la vidéo : {error}",
                "could not save the video: {error}"
            )
        })?;
        Ok(filmed)
    });
    if filmed.is_err() {
        let _ = std::fs::remove_file(&unfinished);
    }
    filmed
}

/// Deletes what a recording cut short left behind, when the computer was turned off for
/// instance: it cannot be played, and it holds pictures of the screen.
pub fn sweep(folder: &Path) {
    let Ok(entries) = std::fs::read_dir(folder) else {
        return;
    };
    for entry in entries.flatten() {
        if entry.file_name().to_str().is_some_and(is_unfinished) {
            if let Err(error) = std::fs::remove_file(entry.path()) {
                eprintln!("[cliche] video: could not delete an unfinished one: {error}");
            }
        }
    }
}

fn is_unfinished(name: &str) -> bool {
    name.strip_prefix("cliche-rec-")
        .and_then(|rest| rest.strip_suffix(UNFINISHED))
        .is_some_and(|stamp| !stamp.is_empty() && stamp.bytes().all(|b| b.is_ascii_digit()))
}

pub struct Filmed {
    pub width: u32,
    pub height: u32,
    pub frames: u32,
    pub duration_ms: u64,
}

#[cfg(windows)]
use on_windows::{film, first_picture, sheets_of};

#[cfg(windows)]
mod on_windows {
    use std::path::Path;
    use std::time::{Duration, Instant};

    use image::imageops::{self, FilterType};
    use image::{ImageBuffer, Rgba, RgbaImage};

    use super::clock::{Clock, Step};
    use super::media::{Reader, Writer};
    use super::moments::{self, Look};
    use super::screen::{Change, Grabber};
    use super::sheets::{self, Moment};
    use super::{colours, Filmed, Quality, MAX_SECONDS};
    use crate::film_zone::FilmZone;

    /// How often a picture is looked at when choosing the ones to show.
    const LOOK_EVERY_MS: u64 = 100;
    const WHILE_PAUSED: Duration = Duration::from_millis(20);

    /// Films `zone` into `path` until `step` says to stop, the time is up, or the screen
    /// changes size. `step` is asked between taking a picture and keeping it.
    pub fn film(
        zone: &FilmZone,
        quality: Quality,
        path: &Path,
        mut step: impl FnMut(u32, u64) -> Step,
    ) -> Result<Filmed, String> {
        let rect = zone.rect();
        super::ensure_large_enough(rect.width(), rect.height())?;
        let (width, height) = quality.size(rect.width(), rect.height());
        let shrunk = width < rect.width() & !1 || height < rect.height() & !1;
        // Not shrunk, an odd line is simply left out.
        let (across, down) = if shrunk {
            (rect.width(), rect.height())
        } else {
            (width, height)
        };
        let fps = quality.fps();
        let mut grabber = Grabber::open(zone, across, down)?;
        let writer = Writer::create(
            path,
            width,
            height,
            fps,
            quality.bits_per_second(width, height),
        )?;

        let convert = |pixels: &[u8], picture: &mut Vec<u8>| {
            let (wide, high) = (width as usize, height as usize);
            let whole = ImageBuffer::<Rgba<u8>, &[u8]>::from_raw(across, down, pixels);
            match whole.filter(|_| shrunk) {
                Some(whole) => {
                    let small = imageops::thumbnail(&whole, width, height);
                    colours::to_nv12(&small, wide, high, picture);
                }
                None => colours::to_nv12(pixels, wide, high, picture),
            }
        };

        let limit = Duration::from_secs(u64::from(MAX_SECONDS));
        let mut clock = Clock::start(Instant::now());
        let place = |elapsed: Duration| (elapsed.as_secs_f64() * f64::from(fps)) as u64;
        let mut picture = Vec::new();
        convert(grabber.pixels(), &mut picture);
        let (mut next, mut frames, mut changed) = (0u64, 0u32, false);
        loop {
            let elapsed = clock.elapsed(Instant::now());
            if elapsed >= limit {
                break;
            }
            let change = grabber.refresh()?;
            if change == Change::AnotherScreen {
                break;
            }
            changed |= change == Change::Picture;
            match step(frames, elapsed.as_millis() as u64) {
                Step::Stop => break,
                Step::Hold => {
                    // The screen is still followed: the first picture after the pause must
                    // be the one of that moment, never one hidden by the pause.
                    clock.hold(Instant::now());
                    std::thread::sleep(WHILE_PAUSED);
                    continue;
                }
                Step::Film => clock.resume(Instant::now()),
            }
            if std::mem::take(&mut changed) {
                convert(grabber.pixels(), &mut picture);
            }
            let index = place(elapsed);
            if index >= next {
                writer.write(&picture, index)?;
                frames += 1;
                next = index + 1;
            }
            let due = Duration::from_secs_f64(next as f64 / f64::from(fps));
            std::thread::sleep(due.saturating_sub(clock.elapsed(Instant::now())));
        }
        // The last picture lasts until the end, even when the machine was late.
        let elapsed = clock.elapsed(Instant::now()).min(limit);
        if place(elapsed) > next || frames == 0 {
            writer.write(&picture, place(elapsed).max(next))?;
            frames += 1;
        }
        writer.finish()?;
        Ok(Filmed {
            width,
            height,
            frames,
            duration_ms: elapsed.as_millis() as u64,
        })
    }

    /// The first picture, for the card of the video.
    pub fn first_picture(path: &Path) -> Result<RgbaImage, String> {
        let mut reader = Reader::open(path)?;
        reader
            .next(|reader, _, bytes| reader.picture(bytes))?
            .flatten()
            .ok_or_else(|| tr!("vidéo illisible", "this video could not be read"))
    }

    pub struct Sheets {
        pub sheets: Vec<RgbaImage>,
        pub pictures: usize,
        pub duration_ms: u64,
    }

    /// The pictures of the video worth showing, laid out on sheets.
    pub fn sheets_of(path: &Path) -> Result<Sheets, String> {
        let (looks, width, height, duration_ms) = look_through(path)?;
        let chosen = moments::choose(&looks, sheets::most_pictures(width, height));
        let plan = sheets::plan(width, height, chosen.len())
            .ok_or_else(|| tr!("vidéo illisible", "this video could not be read"))?;
        let (across, down) = plan.tile();

        let times: Vec<u64> = chosen.iter().map(|&index| looks[index].at_ms).collect();
        let mut taken: Vec<Moment> = Vec::with_capacity(times.len());
        let mut reader = Reader::open(path)?;
        while taken.len() < times.len() {
            let from_ms = times[taken.len()];
            let to_ms = times.get(taken.len() + 1).copied().unwrap_or(duration_ms);
            // Read a second time rather than kept the first: a minute of pictures at
            // full size would take gigabytes.
            let seen = reader
                .next(|reader, at_ms, bytes| (at_ms >= from_ms).then(|| reader.picture(bytes)))?;
            match seen {
                Some(Some(Some(picture))) => {
                    let picture = if picture.dimensions() == (across, down) {
                        picture
                    } else {
                        imageops::resize(&picture, across, down, FilterType::CatmullRom)
                    };
                    taken.push(Moment {
                        picture,
                        from_ms,
                        to_ms,
                    });
                }
                Some(None) => {}
                Some(Some(None)) | None => {
                    return Err(tr!("vidéo illisible", "this video could not be read"))
                }
            }
        }
        let pictures = taken.len();
        Ok(Sheets {
            sheets: sheets::draw(taken, plan, duration_ms),
            pictures,
            duration_ms,
        })
    }

    /// Ten looks a second, the last picture always among them.
    fn look_through(path: &Path) -> Result<(Vec<Look>, u32, u32, u64), String> {
        let mut reader = Reader::open(path)?;
        let mut looks: Vec<Look> = Vec::new();
        let mut skipped: Option<(u64, Vec<u8>)> = None;
        let (mut last_ms, mut step_ms) = (0, 0);
        loop {
            let mut spare = skipped.take().map(|(_, bytes)| bytes).unwrap_or_default();
            let due = looks.last().map(|look| look.at_ms + LOOK_EVERY_MS);
            let seen = reader.next(|reader, at_ms, bytes| {
                if due.is_none_or(|due| at_ms >= due) {
                    return (at_ms, Some(reader.look_at(at_ms, bytes)), None);
                }
                spare.clear();
                spare.extend_from_slice(bytes);
                (at_ms, None, Some(()))
            })?;
            let Some((at_ms, look, kept)) = seen else {
                if !spare.is_empty() && looks.last().is_some_and(|look| look.at_ms < last_ms) {
                    looks.push(reader.look_at(last_ms, &spare));
                }
                break;
            };
            step_ms = at_ms - last_ms.min(at_ms);
            last_ms = at_ms;
            if kept.is_some() {
                skipped = Some((at_ms, spare));
            }
            looks.extend(look);
        }
        if looks.is_empty() {
            return Err(tr!("vidéo illisible", "this video could not be read"));
        }
        Ok((looks, reader.width, reader.height, last_ms + step_ms))
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        /// A white square that jumps every second over a coloured screen.
        fn frame(second: usize, width: usize, height: usize) -> Vec<u8> {
            let mut bgra = [40u8, 120, 200, 255].repeat(width * height);
            for y in 40..140 {
                for x in 0..100 {
                    let at = (y * width + x + 20 + second * 120) * 4;
                    bgra[at..at + 3].fill(255);
                }
            }
            bgra
        }

        fn written(name: &str, width: usize, height: usize) -> std::path::PathBuf {
            let path =
                std::env::temp_dir().join(format!("cliche-{}-{name}.mp4", std::process::id()));
            let writer = Writer::create(&path, width as u32, height as u32, 30, 6_000_000)
                .expect("an encoder");
            let mut nv12 = Vec::new();
            for index in 0..120 {
                let bgra = frame(index / 30, width, height);
                colours::to_nv12(&bgra, width, height, &mut nv12);
                writer.write(&nv12, index as u64).expect("a picture");
            }
            writer.finish().expect("a file");
            path
        }

        #[test]
        fn a_video_is_read_back_with_its_colours_size_and_times() {
            // 1080 is not a multiple of 16: the decoder pads it.
            for (width, height) in [(1920, 1080), (640, 360)] {
                let path = written(&format!("{width}"), width, height);
                let first = first_picture(&path).expect("a first picture");
                assert_eq!(first.dimensions(), (width as u32, height as u32));
                for (x, y, colour) in [(5, 5, [200, 120, 40]), (70, 90, [255; 3])] {
                    let seen = first.get_pixel(x, y).0;
                    for (a, b) in seen.iter().zip(colour) {
                        assert!(a.abs_diff(b) <= 8, "{width}: {seen:?}, not {colour:?}");
                    }
                }
                let sheets = sheets_of(&path).expect("sheets");
                assert_eq!(sheets.pictures, 4, "one picture per place of the square");
                assert!(
                    (3900..=4100).contains(&sheets.duration_ms),
                    "{}",
                    sheets.duration_ms
                );
                let _ = std::fs::remove_file(path);
            }
        }

        #[test]
        fn what_is_not_a_video_is_refused() {
            let path = std::env::temp_dir().join(format!("cliche-{}-no.mp4", std::process::id()));
            std::fs::write(&path, b"not a video").expect("a file");
            assert!(first_picture(&path).is_err() && sheets_of(&path).is_err());
            let _ = std::fs::remove_file(path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_zone_smaller_than_the_encoder_takes_is_refused() {
        assert!(super::ensure_large_enough(64, 64).is_ok());
        assert!(super::ensure_large_enough(1920, 63).is_err());
        assert!(super::ensure_large_enough(40, 40).is_err());
    }

    #[test]
    fn a_video_keeps_the_pixels_of_the_screen_except_when_it_must_not() {
        assert_eq!(Quality::Sharp.size(1920, 1080), (1920, 1080));
        assert_eq!(Quality::Smooth.size(641, 361), (640, 360));
        assert_eq!(Quality::Light.size(1920, 1080), (1280, 720));
        assert_eq!(Quality::Light.size(640, 360), (640, 360));
        assert_eq!(Quality::Sharp.size(5120, 1440), (4096, 1152));
        assert_eq!(Quality::Sharp.size(1440, 2560), (1296, 2304));
    }

    #[test]
    fn only_an_unfinished_video_of_cliche_is_swept() {
        assert!(is_unfinished("cliche-rec-1766600000000.part.mp4"));
        for kept in [
            "cliche-rec-1766600000000.mp4",
            "cliche-rec-.part.mp4",
            "cliche-rec-vacances.part.mp4",
            "vacances.part.mp4",
        ] {
            assert!(!is_unfinished(kept), "{kept}");
        }
    }

    #[test]
    fn every_quality_is_remembered_under_its_own_name() {
        for quality in [Quality::Light, Quality::Sharp, Quality::Smooth] {
            assert_eq!(Quality::from_code(quality.code()), Some(quality));
        }
        assert_eq!(Quality::from_code("ultra"), None);
    }
}
