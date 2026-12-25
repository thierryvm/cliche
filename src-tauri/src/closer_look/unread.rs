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
/// Windows gives up on a whole line when it is one long key. In pieces of about ten
/// letters it reads it.
const SEGMENT: f64 = 7.0;
/// Narrower than this, in heights, a word is never given up on for its length.
const LONG: f64 = 10.0;
/// How far under the letters a « _ » is drawn, in heights of the letters.
const UNDERLINE: f64 = 0.4;
/// The widest hole inside one word, in heights.
const WORD_HOLE: f64 = 0.45;
/// More of them than this, and what is unread is a drawing or a photograph.
const MOST_UNREADABLE: usize = 12;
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
    /// The rectangle, as a word the reader would have returned.
    pub fn as_word(self) -> OcrWord {
        OcrWord {
            text: String::new(),
            x: f64::from(self.left),
            y: f64::from(self.top),
            w: f64::from(self.width()),
            h: f64::from(self.height()),
        }
    }

    fn width(self) -> u32 {
        self.right - self.left
    }

    fn height(self) -> u32 {
        self.bottom - self.top
    }

    /// Whether words cover at least half of it.
    fn was_read(self, words: &[OcrWord]) -> bool {
        self.share_read(words) >= 0.5
    }

    pub fn holds(self, word: &OcrWord) -> bool {
        let (x, y) = (word.x + word.w / 2.0, word.y + word.h / 2.0);
        (f64::from(self.left)..=f64::from(self.right)).contains(&x)
            && (f64::from(self.top) - 2.0..=f64::from(self.bottom) + 2.0).contains(&y)
    }

    /// How much of its width the words cover.
    pub fn share_read(self, words: &[OcrWord]) -> f64 {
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
        covered.iter().filter(|column| **column).count() as f64 / covered.len().max(1) as f64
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

/// The long words that no reading could read, spaces excluded. They are what a key
/// looks like to a reader that gives up on it.
pub fn unreadable_words(picture: &GrayImage, words: &[OcrWord]) -> Vec<Piece> {
    let found: Vec<Piece> = written_pieces(picture)
        .into_iter()
        .filter(|piece| !piece.was_read(words))
        .flat_map(|piece| words_of(picture, piece))
        .filter(|word| f64::from(word.width()) >= f64::from(word.height()) * LONG)
        .filter(|word| !word.was_read(words))
        .collect();
    if found.len() > MOST_UNREADABLE {
        return Vec::new();
    }
    found
}

fn words_of(picture: &GrayImage, piece: Piece) -> Vec<Piece> {
    let hole = (f64::from(piece.height()) * WORD_HOLE).max(3.0) as u32;
    let mut found: Vec<Piece> = Vec::new();
    // The « _ » that ties the parts of a key is under the letters.
    let under = (f64::from(piece.height()) * UNDERLINE).ceil() as u32;
    let deeper = Piece {
        bottom: (piece.bottom + under).min(picture.height()),
        ..piece
    };
    let columns = ink_columns(picture, deeper);
    for (x, _) in (piece.left..).zip(columns).filter(|(_, ink)| *ink) {
        match found.last_mut() {
            Some(word) if x - word.right <= hole => word.right = x + 1,
            _ => found.push(Piece {
                left: x,
                right: x + 1,
                ..piece
            }),
        }
    }
    found
}

/// Which columns of a piece hold ink. Not edges: a « _ » has none along its length.
fn ink_columns(picture: &GrayImage, piece: Piece) -> Vec<bool> {
    let mut shades = [0_u32; 256];
    for x in piece.left..piece.right {
        for y in piece.top..piece.bottom {
            shades[usize::from(picture.get_pixel(x, y)[0])] += 1;
        }
    }
    let background = (0..=u8::MAX)
        .max_by_key(|&shade| shades[usize::from(shade)])
        .unwrap_or(0);
    (piece.left..piece.right)
        .map(|x| {
            (piece.top..piece.bottom)
                .any(|y| picture.get_pixel(x, y)[0].abs_diff(background) >= EDGE)
        })
        .collect()
}

/// A long word cut between its letters, in pieces that the reader accepts.
pub fn segments(picture: &GrayImage, word: Piece) -> Vec<Piece> {
    let columns = ink_columns(picture, word);
    let step = (f64::from(word.height()) * SEGMENT) as usize;
    let slack = step / 4;
    let mut cuts = vec![0];
    let mut at = step;
    while step > 0 && at + step / 2 < columns.len() {
        // The middle of the widest hole around, or right there when there is none.
        let mut best = (0, at);
        let mut from = at - slack;
        for (x, ink) in columns.iter().enumerate().take(at + slack).skip(at - slack) {
            if *ink {
                from = x + 1;
            } else if x + 1 - from > best.0 {
                best = (x + 1 - from, from.midpoint(x + 1));
            }
        }
        cuts.push(best.1);
        at = best.1 + step;
    }
    cuts.push(columns.len());
    cuts.windows(2)
        .map(|pair| Piece {
            left: word.left + pair[0] as u32,
            right: word.left + pair[1] as u32,
            ..word
        })
        .collect()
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
        Self::with_margin(picture, pieces, MARGIN)
    }

    /// The same for pieces of one word: the letters beside them are not theirs.
    pub fn of_segments(picture: &GrayImage, pieces: &[Piece]) -> Option<Self> {
        Self::with_margin(picture, pieces, 0)
    }

    fn with_margin(picture: &GrayImage, pieces: &[Piece], beside: u32) -> Option<Self> {
        let gap = MARGIN * ZOOM;
        let mut lines = Vec::new();
        let (mut width, mut height) = (0, gap);
        for piece in pieces {
            let cut = Piece {
                left: piece.left.saturating_sub(beside),
                right: (piece.right + beside).min(picture.width()),
                top: piece.top.saturating_sub(MARGIN),
                bottom: (piece.bottom + MARGIN).min(picture.height()),
            };
            let below = height + cut.height() * ZOOM + gap;
            if below > LONGEST_SIDE || cut.width() * ZOOM + 2 * gap > LONGEST_SIDE {
                continue;
            }
            lines.push((cut, height));
            width = width.max(cut.width() * ZOOM + 2 * gap);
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
            imageops::replace(&mut page, &large, i64::from(gap), i64::from(*row));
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
                    x: f64::from(cut.left) + word.x / zoom - f64::from(MARGIN),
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
        let on_page = word(36.0, 36.0, 378.0, 36.0);
        let placed = page.on_the_capture(vec![on_page]);
        assert!((placed[0].x - f64::from(title.left)).abs() < 1.0);
        assert!((placed[0].y - f64::from(title.top)).abs() < 1.0);
    }

    /// Blocks that stand for letters: seven pixels wide, two apart, a space of ten.
    fn blocks(words: &[u32]) -> GrayImage {
        let mut picture = GrayImage::from_pixel(900, 40, Luma([30]));
        let mut x = 10;
        for letters in words {
            for _ in 0..*letters {
                for (dx, dy) in (0..7).flat_map(|dx| (0..12).map(move |dy| (dx, dy))) {
                    if dx % 6 < 2 || dy < 2 {
                        picture.put_pixel(x + dx, 12 + dy, Luma([220]));
                    }
                }
                x += 9;
            }
            x += 10;
        }
        picture
    }

    #[test]
    fn a_long_word_nobody_read_is_cut_in_pieces_that_cover_it() {
        let picture = blocks(&[4, 60, 6]);
        let words = unreadable_words(&picture, &[]);
        assert_eq!(words.len(), 1, "{words:?}");
        let pieces = segments(&picture, words[0]);
        assert!(pieces.len() >= 4, "{pieces:?}");
        assert_eq!(pieces[0].left, words[0].left);
        assert_eq!(pieces[pieces.len() - 1].right, words[0].right);
        for pair in pieces.windows(2) {
            assert_eq!(pair[0].right, pair[1].left);
            // Never through a letter.
            let column = pair[0].right;
            assert!((0..40).all(|y| picture.get_pixel(column, y)[0] == 30));
        }
    }

    #[test]
    fn a_line_under_the_letters_ties_the_parts_of_a_key() {
        let mut picture = blocks(&[3, 3, 40]);
        // From one part to the next, four rows below the last row of the letters.
        for (from, to) in [(35, 47), (72, 84)] {
            for x in from..to {
                picture.put_pixel(x, 27, Luma([220]));
            }
        }
        let words = unreadable_words(&picture, &[]);
        assert_eq!(words.len(), 1, "{words:?}");
        assert!(words[0].left <= 10, "{words:?}");
    }

    #[test]
    fn short_words_and_words_that_were_read_are_left_alone() {
        assert!(unreadable_words(&blocks(&[4, 9, 6, 12]), &[]).is_empty());
        let picture = blocks(&[60]);
        let read = unreadable_words(&picture, &[])[0].as_word();
        assert!(unreadable_words(&picture, &[read]).is_empty());
    }

    #[test]
    fn an_empty_picture_has_nothing_to_read() {
        let picture = GrayImage::from_pixel(300, 100, Luma([40]));
        assert!(unread_pieces(&picture, &[&[]]).is_empty());
        assert!(Page::of(&picture, &[]).is_none());
    }
}
