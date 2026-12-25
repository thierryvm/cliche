//! What the picture itself shows around a key, for what the reader did not read.
//!
//! Windows drops whole lines of a long key, and pieces of the others. No rule over
//! words can hide them, but their ink is there: a run of characters without a single
//! space, right above or below a key, is the rest of that key.

use super::Area;
use image::GrayImage;

/// Rows and columns of the picture, seen from a line known to be a key.
pub(super) struct Ink<'a> {
    picture: &'a GrayImage,
    /// How far from its background a pixel counts as ink.
    contrast: u8,
    /// The widest hole between two characters of the same word, in pixels.
    hole: usize,
    tall: f64,
}

/// A line of the picture next to a key.
pub(super) struct InkLine {
    pub(super) area: Area,
    /// It starts where the key starts and holds no space.
    pub(super) whole: bool,
}

impl<'a> Ink<'a> {
    /// `sample` is one word of the key: whatever holes it has are not spaces.
    pub(super) fn around(picture: &'a GrayImage, sample: Area, tall: f64) -> Option<Self> {
        let mut ink = Self {
            picture,
            contrast: 0,
            hole: 0,
            tall: tall.max(4.0),
        };
        let strongest = ink
            .rows(sample.top, sample.bottom)
            .flat_map(|y| ink.distances(y, sample.left, sample.right))
            .max()?;
        ink.contrast = u8::max(strongest / 3, 16);
        let widest = ink
            .runs(sample, 0)
            .windows(2)
            .map(|pair| pair[1].0 - pair[0].1)
            .max()?;
        let limit = ink.tall * 0.7;
        ink.hole = ((widest as f64 * 1.5 + 1.0).min(limit)) as usize;
        Some(ink)
    }

    /// Lets holes of `heights` through. Two `1` in a row are nearly a space apart.
    pub(super) fn with_holes_of(mut self, heights: f64) -> Self {
        self.hole = self.hole.max((self.tall * heights) as usize);
        self
    }

    fn rows(&self, top: f64, bottom: f64) -> std::ops::Range<u32> {
        let limit = self.picture.height();
        (top.max(0.0) as u32).min(limit)..(bottom.max(0.0).ceil() as u32).min(limit)
    }

    fn columns(&self, left: f64, right: f64) -> std::ops::Range<u32> {
        let limit = self.picture.width();
        let from = (left.max(0.0) as u32).min(limit);
        from..(right.max(0.0).ceil() as u32).clamp(from, limit)
    }

    /// How far each pixel of a row is from the background of that row.
    fn distances(&self, y: u32, left: f64, right: f64) -> Vec<u8> {
        let columns = self.columns(left, right);
        let background = self.background(y, columns.clone());
        columns
            .map(|x| self.picture.get_pixel(x, y)[0].abs_diff(background))
            .collect()
    }

    /// The most common shade of a row, because a selected line has its own. Along
    /// the foot of the letters the ink can win: the rows around then decide.
    fn background(&self, y: u32, columns: std::ops::Range<u32>) -> u8 {
        let shades = |rows: std::ops::Range<u32>| {
            let mut shades = [0_u32; 256];
            for y in rows {
                for x in columns.clone() {
                    shades[usize::from(self.picture.get_pixel(x, y)[0])] += 1;
                }
            }
            shades
        };
        let most = |shades: &[u32; 256]| {
            (0..=u8::MAX)
                .max_by_key(|&shade| shades[usize::from(shade)])
                .unwrap_or(0)
        };
        let row = shades(y..y + 1);
        let usual = most(&row);
        let wide = columns.len() as u32;
        if row[usize::from(usual)] * 10 >= wide * 9 {
            return usual;
        }
        let around = shades(y.saturating_sub(4)..(y + 5).min(self.picture.height()));
        let around = most(&around);
        if row[usize::from(around)] * 5 >= wide {
            around
        } else {
            usual
        }
    }

    fn row_has_ink(&self, y: u32, area: Area) -> bool {
        self.distances(y, area.left, area.right)
            .into_iter()
            .any(|distance| distance >= self.contrast)
    }

    /// The runs of ink of an area, from left to right, holes up to `hole` included.
    fn runs(&self, area: Area, hole: usize) -> Vec<(usize, usize)> {
        let mut columns: Vec<bool> = Vec::new();
        for y in self.rows(area.top, area.bottom) {
            let distances = self.distances(y, area.left, area.right);
            columns.resize(distances.len(), false);
            for (column, distance) in columns.iter_mut().zip(distances) {
                *column |= distance >= self.contrast;
            }
        }
        let start = area.left.max(0.0) as usize;
        let mut runs: Vec<(usize, usize)> = Vec::new();
        for (at, _) in columns.iter().enumerate().filter(|(_, ink)| **ink) {
            match runs.last_mut() {
                Some(run) if start + at - run.1 <= hole => run.1 = start + at + 1,
                _ => runs.push((start + at, start + at + 1)),
            }
        }
        runs
    }

    /// The run of ink that `area` covers only in part, from its start to its end.
    pub(super) fn whole_word(&self, area: Area) -> Area {
        let wide = Area {
            left: 0.0,
            right: f64::from(self.picture.width()),
            ..area
        };
        self.runs(wide, self.hole)
            .into_iter()
            .map(|(from, to)| (from as f64, to as f64))
            .filter(|(from, to)| *from <= area.right + 1.0 && *to >= area.left - 1.0)
            .fold(area, |whole, (from, to)| Area {
                left: whole.left.min(from),
                right: whole.right.max(to),
                ..whole
            })
    }

    /// The word that starts a little after `area` on its line, when it is a long one.
    pub(super) fn word_after(&self, area: Area) -> Option<Area> {
        let after = Area {
            left: area.right + 1.0,
            right: area.right + self.tall * 60.0,
            ..area
        };
        let first = *self.runs(after, self.hole).first()?;
        let (left, right) = (first.0 as f64, first.1 as f64);
        let near = left - area.right <= self.tall * 6.0;
        (near && right - left >= self.tall * 5.0).then_some(Area {
            left,
            right,
            ..area
        })
    }

    /// Every word of at least `narrowest` heights on the line of `area`, over the whole
    /// width. A picture or a frame goes on above and below: it is not a word.
    pub(super) fn written_on(&self, area: Area, narrowest: f64) -> Vec<Area> {
        let wide = Area {
            left: 0.0,
            right: f64::from(self.picture.width()),
            ..area
        };
        self.runs(wide, self.hole)
            .into_iter()
            .map(|(from, to)| Area {
                left: from as f64,
                right: to as f64,
                ..area
            })
            .filter(|word| word.width() >= self.tall * narrowest)
            .filter(|&word| {
                let reach = self.tall * 0.9;
                let clear = |rows: std::ops::Range<u32>| {
                    rows.into_iter().any(|y| !self.row_has_ink(y, word))
                };
                clear(self.rows(area.top - reach, area.top + 1.0))
                    && clear(self.rows(area.bottom - 1.0, area.bottom + reach))
            })
            .collect()
    }

    /// The right edge of a block of text, whose lines may hold spaces.
    pub(super) fn text_end(&self, area: Area) -> f64 {
        let wide = Area {
            right: f64::from(self.picture.width()),
            ..area
        };
        self.runs(wide, (self.tall * 1.5) as usize)
            .into_iter()
            .take_while(|run| run.0 as f64 <= area.right)
            .last()
            .map_or(area.right, |run| (run.1 as f64).max(area.right))
    }

    /// The next line of ink above (`side` < 0) or below a line of a key.
    pub(super) fn next_line(&self, from: Area, block: Area, side: f64) -> Option<InkLine> {
        let down = side > 0.0;
        let height = i64::from(self.picture.height());
        let mut y = (if down { from.bottom } else { from.top - 1.0 }) as i64;
        let step = if down { 1 } else { -1 };
        let inside = |y: i64| (0..height).contains(&y);
        let has_ink = |y: i64| self.row_has_ink(y as u32, block);
        // The reader's boxes are a pixel or two off: leave the line itself first.
        let leave = (self.tall * 0.35) as i64;
        let mut left = 0;
        while inside(y) && left < leave && has_ink(y) {
            y += step;
            left += 1;
        }
        let far = (self.tall * 1.2) as i64;
        let mut blank = 0;
        while inside(y) && !has_ink(y) {
            y += step;
            blank += 1;
            if blank > far {
                return None;
            }
        }
        let start = y;
        // A wavy underline or a tight spacing can leave no empty row at all.
        let tallest = (self.tall * 1.6) as i64;
        while inside(y) && (y - start).abs() < tallest && has_ink(y) {
            y += step;
        }
        let (top, bottom) = if down { (start, y) } else { (y + 1, start + 1) };
        if ((bottom - top) as f64) < self.tall * 0.5 {
            return None;
        }
        let band = Area {
            left: block.left - self.tall * 2.0,
            right: block.right + self.tall * 2.0,
            top: top as f64,
            bottom: bottom as f64,
        };
        let runs: Vec<(f64, f64)> = self
            .runs(band, self.hole)
            .into_iter()
            .map(|(from, to)| (from as f64, to as f64))
            // Further left is the number of the line.
            .filter(|(_, to)| *to > block.left - self.tall * 1.1)
            .filter(|(from, _)| *from < block.right)
            .collect();
        let (&first, &last) = (runs.first()?, runs.last()?);
        let whole = runs.len() == 1 && (first.0 - block.left).abs() <= self.tall;
        let start_of_key =
            !down && last.1 >= block.right - self.tall * 1.5 && last.1 - last.0 >= self.tall * 8.0;
        (whole || start_of_key).then_some(InkLine {
            area: Area {
                left: last.0,
                right: last.1,
                ..band
            },
            whole,
        })
    }
}
