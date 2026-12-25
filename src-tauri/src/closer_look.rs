//! Searches a capture for secrets: as it is, enlarged, then only what the first two
//! did not read, whole and at last in short pieces.
//!
//! The readers miss small print, such as the title of a tab, and read it once it is
//! twice as large. They also lose words by enlarging, so each reading adds
//! to the others and never replaces one.

mod unread;
#[cfg(all(test, windows))]
mod windows_tests;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use image::{imageops, GrayImage};

use crate::ocr::{run_local_ocr, OcrWord, SecretBox, SecretScanResult};
use crate::secrets::{
    are_pieces_of_key, detect_secret_boxes, mask_beside_keys, mask_headless_keys, mask_unreadable,
};
use unread::{segments, unread_pieces, unreadable_words, Page};

/// The Windows reader refuses a side of 10 000 pixels, and time grows with it.
const LONGEST_SIDE: u32 = 8_000;
const ZOOM: f64 = 2.0;
/// Below this one the letters are hardly larger, not worth a second reading.
const SMALLEST_ZOOM: f64 = 1.25;
/// How much of a word has to be read in pieces to leave it in view.
const MOSTLY_READ: f64 = 0.75;

pub fn find_secrets(image: &Path, scratch: &Path) -> Result<SecretScanResult, String> {
    // Without the picture, only what the reader read can be masked.
    let picture = image::open(image).ok().map(|open| open.into_luma8());
    let (first, second) = std::thread::scope(|scope| {
        let closer = picture
            .as_ref()
            .map(|picture| scope.spawn(move || read_enlarged(picture, scratch)));
        let first = run_local_ocr(image);
        (first, closer.and_then(|reading| reading.join().ok()))
    });
    let (_, words, engine) = first?;
    let closer = match second {
        Some(Ok(closer)) => closer,
        Some(Err(error)) => {
            eprintln!("[cliche] secrets: no second reading: {error}");
            Vec::new()
        }
        None => Vec::new(),
    };
    let left_out = picture
        .as_ref()
        .map(|picture| read_left_out(picture, &words, &closer, scratch));
    let left_out = match left_out {
        Some(Ok(words)) => words,
        Some(Err(error)) => {
            eprintln!("[cliche] secrets: no third reading: {error}");
            Vec::new()
        }
        None => Vec::new(),
    };
    let readings = [words, closer, left_out];
    let in_pieces = picture
        .as_ref()
        .map(|picture| read_in_pieces(picture, &readings.concat(), scratch));
    let in_pieces = match in_pieces {
        Some(Ok(words)) => words,
        Some(Err(error)) => {
            eprintln!("[cliche] secrets: no reading in pieces: {error}");
            Vec::new()
        }
        None => Vec::new(),
    };
    Ok(SecretScanResult {
        words_scanned: readings[0].len(),
        boxes: boxes_of(&readings, &in_pieces, picture.as_ref()),
        engine,
    })
}

/// Everything to mask, from the three readings and what was read in pieces.
fn boxes_of(
    readings: &[Vec<OcrWord>; 3],
    in_pieces: &[OcrWord],
    picture: Option<&GrayImage>,
) -> Vec<SecretBox> {
    let mut boxes = Vec::new();
    for words in readings.iter().map(Vec::as_slice).chain([in_pieces]) {
        add_missing(&mut boxes, detect_secret_boxes(words, picture));
    }
    let whole = readings.concat();
    let all = [whole.as_slice(), in_pieces].concat();
    let mut headless = Vec::new();
    mask_headless_keys(&all, picture, &mut headless);
    add_missing(&mut boxes, headless);
    mask_beside_keys(&all, picture, &mut boxes);
    if let Some(picture) = picture {
        // Hidden whole: of a key read in pieces, some always stay unread.
        let words = unreadable_words(picture, &whole)
            .into_iter()
            .filter(|word| {
                let pieces: Vec<&str> = in_pieces
                    .iter()
                    .filter(|piece| word.holds(piece))
                    .map(|piece| piece.text.as_str())
                    .collect();
                word.share_read(in_pieces) < MOSTLY_READ || are_pieces_of_key(&pieces)
            })
            .map(|word| word.as_word());
        add_missing(&mut boxes, mask_unreadable(words));
    }
    boxes
}

/// The words of the enlarged picture, placed on the real one.
fn read_enlarged(picture: &GrayImage, scratch: &Path) -> Result<Vec<OcrWord>, String> {
    let (width, height) = picture.dimensions();
    let zoom = ZOOM.min(f64::from(LONGEST_SIDE) / f64::from(width.max(height).max(1)));
    if zoom < SMALLEST_ZOOM {
        return Ok(Vec::new());
    }
    let size = |side: u32| (f64::from(side) * zoom).round() as u32;
    let large = imageops::resize(
        picture,
        size(width),
        size(height),
        imageops::FilterType::CatmullRom,
    );
    Ok(read_picture(&large, scratch)?
        .into_iter()
        .map(|word| OcrWord {
            x: word.x / zoom,
            y: word.y / zoom,
            w: word.w / zoom,
            h: word.h / zoom,
            ..word
        })
        .collect())
}

/// The words of what is written and that one of the two readings, or both, left out:
/// what only one saw, it often read badly.
fn read_left_out(
    picture: &GrayImage,
    words: &[OcrWord],
    closer: &[OcrWord],
    scratch: &Path,
) -> Result<Vec<OcrWord>, String> {
    match Page::of(picture, &unread_pieces(picture, &[words, closer])) {
        Some(page) => Ok(page.on_the_capture(read_picture(&page.picture, scratch)?)),
        None => Ok(Vec::new()),
    }
}

/// The long words that none of the readings got, cut in pieces short enough.
fn read_in_pieces(
    picture: &GrayImage,
    words: &[OcrWord],
    scratch: &Path,
) -> Result<Vec<OcrWord>, String> {
    let pieces: Vec<_> = unreadable_words(picture, words)
        .into_iter()
        .flat_map(|word| segments(picture, word))
        .collect();
    match Page::of_segments(picture, &pieces) {
        Some(page) => Ok(page.on_the_capture(read_picture(&page.picture, scratch)?)),
        None => Ok(Vec::new()),
    }
}

fn read_picture(picture: &GrayImage, scratch: &Path) -> Result<Vec<OcrWord>, String> {
    let file = ScratchFile::new(scratch)?;
    picture
        .save_with_format(&file.0, image::ImageFormat::Png)
        .map_err(|error| error.to_string())?;
    let (_, words, _) = run_local_ocr(&file.0)?;
    Ok(words)
}

/// It shows the whole capture, secrets included: gone as soon as it was read.
struct ScratchFile(PathBuf);

impl ScratchFile {
    fn new(folder: &Path) -> Result<Self, String> {
        static NUMBER: AtomicU64 = AtomicU64::new(0);
        std::fs::create_dir_all(folder).map_err(|error| error.to_string())?;
        let number = NUMBER.fetch_add(1, Ordering::Relaxed);
        Ok(Self(folder.join(format!(
            "reading-{}-{number}.png",
            std::process::id()
        ))))
    }
}

impl Drop for ScratchFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

/// Adds what the first reading did not already cover.
fn add_missing(boxes: &mut Vec<SecretBox>, more: Vec<SecretBox>) {
    for found in more {
        let known = boxes
            .iter()
            .any(|other| shared(other, &found) >= 0.95 * area(&found));
        if !known {
            boxes.retain(|other| shared(other, &found) < 0.95 * area(other));
            boxes.push(found);
        }
    }
}

fn area(one: &SecretBox) -> f64 {
    one.w * one.h
}

fn shared(a: &SecretBox, b: &SecretBox) -> f64 {
    let overlap =
        |a: f64, a_len: f64, b: f64, b_len: f64| ((a + a_len).min(b + b_len) - a.max(b)).max(0.0);
    overlap(a.x, a.w, b.x, b.w) * overlap(a.y, a.h, b.y, b.h)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found(x: f64, w: f64) -> SecretBox {
        SecretBox {
            kind: "Jeton".to_owned(),
            x,
            y: 10.0,
            w,
            h: 20.0,
        }
    }

    #[test]
    fn a_second_reading_only_adds() {
        let mut boxes = vec![found(10.0, 100.0), found(300.0, 20.0)];
        let more = vec![found(11.0, 98.0), found(290.0, 90.0), found(600.0, 50.0)];
        add_missing(&mut boxes, more);
        let left: Vec<f64> = boxes.iter().map(|one| one.x).collect();
        assert_eq!(left, [10.0, 290.0, 600.0]);
    }

    /// The secrets drawn in the editor picture that no box covers from end to end.
    fn left_in_view(boxes: &[SecretBox]) -> Vec<String> {
        // Left, top, right, bottom of every secret, as drawn.
        let secrets: Vec<(String, [f64; 4])> =
            serde_json::from_str(include_str!("../tests/fixtures/editor-tabs.json"))
                .expect("the list of secrets reads");
        secrets
            .into_iter()
            .filter(|(_, [left, top, right, bottom])| {
                let middle = (top + bottom) / 2.0;
                !(0..=10).all(|step| {
                    let x = left + (right - left) * f64::from(step) / 10.0;
                    boxes.iter().any(|one| {
                        (one.x..=one.x + one.w).contains(&x)
                            && (one.y..=one.y + one.h).contains(&middle)
                    })
                })
            })
            .map(|(name, _)| name)
            .collect()
    }

    /// What an English Windows made of it: the second tab lost its « github_pat »
    /// and its digits, the enlarged reading skipped it.
    #[test]
    fn a_tab_that_repeats_a_key_is_masked() {
        #[derive(serde::Deserialize)]
        struct Reading {
            full: Vec<OcrWord>,
            crop: Vec<OcrWord>,
        }
        let reading: Reading =
            serde_json::from_str(include_str!("../tests/fixtures/editor-tabs-reading.json"))
                .expect("the reading parses");
        let image = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/editor-tabs.png");
        let picture = image::open(image).expect("the fixture opens").into_luma8();
        let ordinary: Vec<OcrWord> = reading
            .full
            .iter()
            .filter(|word| ["fausses-cles.txt", "package.json", "normale"].contains(&&*word.text))
            .cloned()
            .collect();
        assert_eq!(ordinary.len(), 3);
        let boxes = boxes_of(
            &[reading.full, reading.crop, Vec::new()],
            &[],
            Some(&picture),
        );
        assert_eq!(left_in_view(&boxes), Vec::<String>::new());
        for word in ordinary {
            let hidden = boxes.iter().any(|one| {
                shared(
                    one,
                    &SecretBox {
                        kind: String::new(),
                        x: word.x,
                        y: word.y,
                        w: word.w,
                        h: word.h,
                    },
                ) > 0.0
            });
            assert!(!hidden, "{} was masked for nothing", word.text);
        }
    }

    /// A lonely tab whose « github_pat_11 » no reading read, with the end that all of
    /// them read; then the same capitals where nothing is glued to them.
    #[test]
    fn a_key_without_its_name_is_masked() {
        let image = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/editor-tabs.png");
        let picture = image::open(image).expect("the fixture opens").into_luma8();
        let word = |text: &str, x: f64, y: f64, w: f64, h: f64| OcrWord {
            text: text.to_owned(),
            x,
            y,
            w,
            h,
        };
        let title = word("notes.txt", 14.0, 68.0, 46.0, 9.0);
        let end = word("UJZDE8GXD06", 285.0, 68.0, 83.0, 9.0);
        let found = boxes_of(
            &[vec![title.clone(), end], vec![], vec![]],
            &[],
            Some(&picture),
        );
        let whole = found
            .iter()
            .any(|one| one.x <= 209.0 && one.x + one.w >= 369.0);
        assert!(whole, "{found:?}");

        let alone = word("NOTES2026", 14.0, 68.0, 46.0, 9.0);
        let found = boxes_of(&[vec![alone], vec![], vec![]], &[], Some(&picture));
        assert!(
            found.iter().all(|one| one.kind == "Texte illisible"),
            "{found:?}"
        );
    }

    /// An editor drawn with made-up secrets: tabs in small print and a password.
    /// Read by the real reader of the system, so skipped where there is none.
    #[test]
    fn the_real_reader_leaves_no_secret_in_small_tabs() {
        let image = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/editor-tabs.png");
        let scratch = std::env::temp_dir().join("cliche-closer-look-test");
        let (_, words, engine) = match run_local_ocr(&image) {
            Ok(read) => read,
            Err(error) => {
                // The machine that checks every change has the Windows reader: a
                // silent skip there would pass for a success.
                let must_read = cfg!(windows) && std::env::var_os("CI").is_some();
                assert!(!must_read, "the Windows reader did not answer: {error}");
                eprintln!("skipped, no reader here: {error}");
                return;
            }
        };
        let picture = image::open(&image).expect("the fixture opens").into_luma8();
        let closer = read_enlarged(&picture, &scratch).expect("the enlarged picture is read");
        let scan = find_secrets(&image, &scratch).expect("the capture is searched");
        let left = std::fs::read_dir(&scratch).map_or(0, |files| files.count());
        assert_eq!(left, 0, "an enlarged capture stayed on the disk");

        let missed = left_in_view(&scan.boxes);
        let read = |words: &[OcrWord]| -> Vec<String> {
            words
                .iter()
                .map(|w| format!("{}|{:.0}|{:.0}|{:.0}|{:.0}", w.text, w.x, w.y, w.w, w.h))
                .collect()
        };
        assert!(
            missed.is_empty(),
            "{engine} left in view: {missed:?}\nas it is: {:?}\nenlarged: {:?}",
            read(&words),
            read(&closer)
        );
    }
}
