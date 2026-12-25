//! What is written on the picture and that a reading left out.
//!
//! On a large and nearly empty capture, the Windows reader leaves out short pieces
//! of small print, such as the title of a tab, however large the picture is made.
//! Cut out, set in black on white and piled up like the lines of a page, the same
//! pieces are read.

use crate::ocr::OcrWord;
use image::{imageops, GrayImage, Luma};

/// Two neighbouring pixels this far apart are the edge of a letter.
const EDGE: u8 = 24;
/// The widest hole inside one piece of writing: a space, never the gap of two tabs.
const HOLE: u32 = 12;
const FEWEST_EDGES: u32 = 6;
const HEIGHTS: std::ops::RangeInclusive<u32> = 5..=48;
const NARROWEST: u32 = 24;
const MARGIN: u32 = 6;
const ZOOM: u32 = 3;
/// A photograph is full of edges: past this many pieces the rest is not read.
const MOST_PIECES: usize = 120;
/// The Windows reader refuses a side of 10 000 pixels.
const LONGEST_SIDE: u32 = 8_000;

/// A piece of writing, edges included, in pixels of the capture.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Piece {
    left: u32,
    right: u32,
    top: u32,
    bottom: u32,
}

impl Piece {
    fn width(self) -> u32 {
        self.right - self.left
    }

    fn height(self) -> u32 {
        self.bottom - self.top
    }

    /// Whether words cover at least half of it.
    fn was_read(self, words: &[OcrWord]) -> bool {
        let middle = f64::from(self.top + self.bottom) / 2.0;
        let mut covered = vec![false; self.width() as usize];
        for word in words {
            if (word.y - 2.0..=word.y + word.h + 2.0).contains(&middle) {
                let from = (word.x - f64::from(self.left)).max(0.0) as usize;
                let to = (word.x + word.w - f64::from(self.left)).max(0.0) as usize;
                for column in covered.iter_mut().take(to).skip(from) {
                    *column = true;
                }
            }
        }
        covered.iter().filter(|column| **column).count() * 2 >= covered.len()
    }
}

/// The pieces of writing that at least one of the readings left out, those that all
/// of them did first.
pub fn unread_pieces(picture: &GrayImage, readings: &[&[OcrWord]]) -> Vec<Piece> {
    let mut pieces: Vec<(usize, Piece)> = written_pieces(picture)
        .into_iter()
        .map(|piece| {
            let times = readings.iter().filter(|words| piece.was_read(words));
            (times.count(), piece)
        })
        .filter(|(times, _)| *times < readings.len())
        .collect();
    pieces.sort_by_key(|(times, _)| *times);
    pieces.truncate(MOST_PIECES);
    pieces.into_iter().map(|(_, piece)| piece).collect()
}

/// Every piece of writing: rows of close edges, joined to those right below.
fn written_pieces(picture: &GrayImage) -> Vec<Piece> {
    let (width, height) = picture.dimensions();
    let mut open: Vec<Piece> = Vec::new();
    let mut done: Vec<Piece> = Vec::new();
    for y in 0..height {
        let mut next: Vec<Piece> = Vec::new();
        for (left, right) in close_edges(picture, y, width) {
            let mut piece = Piece {
                left,
                right,
                top: y,
                bottom: y + 1,
            };
            // A row that is missing, between a letter and its accent, is let through.
            open.retain(|above| {
                let touches = above.left <= piece.right && piece.left <= above.right;
                if touches {
                    piece.left = piece.left.min(above.left);
                    piece.right = piece.right.max(above.right);
                    piece.top = piece.top.min(above.top);
                }
                !touches
            });
            next.push(piece);
        }
        for above in open.drain(..) {
            if y > above.bottom {
                done.push(above);
            } else {
                next.push(above);
            }
        }
        open = next;
    }
    done.extend(open);
    done.retain(|piece| HEIGHTS.contains(&piece.height()) && piece.width() >= NARROWEST);
    done.sort_by_key(|piece| (piece.top, piece.left));
    done
}

/// The stretches of one row where the edges follow each other closely.
fn close_edges(picture: &GrayImage, y: u32, width: u32) -> Vec<(u32, u32)> {
    let mut found: Vec<(u32, u32, u32)> = Vec::new();
    for x in 1..width {
        let step = picture.get_pixel(x, y)[0].abs_diff(picture.get_pixel(x - 1, y)[0]);
        if step < EDGE {
            continue;
        }
        match found.last_mut() {
            Some((_, right, edges)) if x - *right <= HOLE => {
                *right = x + 1;
                *edges += 1;
            }
            _ => found.push((x.saturating_sub(1), x + 1, 1)),
        }
    }
    found.retain(|(_, _, edges)| *edges >= FEWEST_EDGES);
    found
        .into_iter()
        .map(|(left, right, _)| (left, right))
        .collect()
}

/// The pieces, enlarged in black on white, one below the other.
pub struct Page {
    pub picture: GrayImage,
    /// Each piece as cut, with the row of the page where it starts.
    lines: Vec<(Piece, u32)>,
}

impl Page {
    pub fn of(picture: &GrayImage, pieces: &[Piece]) -> Option<Self> {
        let gap = MARGIN * ZOOM;
        let mut lines = Vec::new();
        let (mut width, mut height) = (0, gap);
        for piece in pieces {
            let cut = Piece {
                left: piece.left.saturating_sub(MARGIN),
                right: (piece.right + MARGIN).min(picture.width()),
                top: piece.top.saturating_sub(MARGIN),
                bottom: (piece.bottom + MARGIN).min(picture.height()),
            };
            let below = height + cut.height() * ZOOM + gap;
            if below > LONGEST_SIDE || cut.width() * ZOOM > LONGEST_SIDE {
                continue;
            }
            lines.push((cut, height));
            width = width.max(cut.width() * ZOOM);
            height = below;
        }
        if lines.is_empty() {
            return None;
        }
        let mut page = GrayImage::from_pixel(width, height, Luma([255]));
        for (cut, row) in &lines {
            let mut line =
                imageops::crop_imm(picture, cut.left, cut.top, cut.width(), cut.height())
                    .to_image();
            black_on_white(&mut line);
            let large = imageops::resize(
                &line,
                cut.width() * ZOOM,
                cut.height() * ZOOM,
                imageops::FilterType::CatmullRom,
            );
            imageops::replace(&mut page, &large, 0, i64::from(*row));
        }
        Some(Self {
            picture: page,
            lines,
        })
    }

    /// Words read on the page, placed on the capture.
    pub fn on_the_capture(&self, words: Vec<OcrWord>) -> Vec<OcrWord> {
        let zoom = f64::from(ZOOM);
        words
            .into_iter()
            .filter_map(|word| {
                let middle = word.y + word.h / 2.0;
                let (cut, row) = self
                    .lines
                    .iter()
                    .rev()
                    .find(|(_, row)| f64::from(*row) <= middle)?;
                Some(OcrWord {
                    x: f64::from(cut.left) + word.x / zoom,
                    y: f64::from(cut.top) + (word.y - f64::from(*row)) / zoom,
                    w: word.w / zoom,
                    h: word.h / zoom,
                    ..word
                })
            })
            .collect()
    }
}

/// The most common shade becomes white, the furthest from it black.
fn black_on_white(line: &mut GrayImage) {
    let mut shades = [0_u32; 256];
    for pixel in line.pixels() {
        shades[usize::from(pixel[0])] += 1;
    }
    let background = (0..=u8::MAX)
        .max_by_key(|&shade| shades[usize::from(shade)])
        .unwrap_or(0);
    let furthest = line
        .pixels()
        .map(|pixel| pixel[0].abs_diff(background))
        .max()
        .unwrap_or(0)
        .max(1);
    for pixel in line.pixels_mut() {
        let ink = u32::from(pixel[0].abs_diff(background)) * 255 / u32::from(furthest);
        pixel[0] = 255 - ink as u8;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn a_title_no_word_covers_is_cut_out_and_placed_back() {
        let image = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/editor-tabs.png");
        let picture = image::open(image).expect("the fixture opens").into_luma8();
        let word = |x: f64, y: f64, w: f64, h: f64| OcrWord {
            text: "lu".to_owned(),
            x,
            y,
            w,
            h,
        };
        // Everything was read, but the second tab.
        let read = [
            word(0.0, 0.0, 1400.0, 55.0),
            word(0.0, 66.0, 390.0, 14.0),
            word(560.0, 66.0, 800.0, 14.0),
            word(0.0, 95.0, 1400.0, 200.0),
        ];
        let pieces = unread_pieces(&picture, &[&read]);
        assert_eq!(pieces.len(), 1, "{pieces:?}");
        let title = pieces[0];
        assert!((400..=408).contains(&title.left) && (526..=534).contains(&title.right));

        let page = Page::of(&picture, &pieces).expect("a page");
        let on_page = word(18.0, 36.0, 378.0, 36.0);
        let placed = page.on_the_capture(vec![on_page]);
        assert!((placed[0].x - f64::from(title.left)).abs() < 1.0);
        assert!((placed[0].y - f64::from(title.top)).abs() < 1.0);
    }

    #[test]
    fn an_empty_picture_has_nothing_to_read() {
        let picture = GrayImage::from_pixel(300, 100, Luma([40]));
        assert!(unread_pieces(&picture, &[&[]]).is_empty());
        assert!(Page::of(&picture, &[]).is_none());
    }
}
