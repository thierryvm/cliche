//! Lays the pictures chosen from a video out on a few sheets, each with its time.
//!
//! The numbers come from what the assistants accept, checked on 29 December 2026:
//! - Gemini takes 10 files per message, Claude 20;
//! - Claude shrinks a picture past 2 576 px on its long edge, or past 4 784 squares of
//!   28 px: anything larger would only be made smaller on arrival;
//! - none of them needs more than the time written on each picture to follow the order.

use image::imageops;
use image::{Rgba, RgbaImage};

use super::lettering;

const MAX_SHEETS: usize = 10;
const MAX_EDGE: u32 = 2576;
const PATCH: u32 = 28;
const MAX_PATCHES: u32 = 4784;
const MAX_TILES: u32 = 12;
/// No more pictures than this in all, however small the zone.
const MAX_PICTURES: usize = 60;
/// The long edge under which a picture is not shrunk any further: text would be lost.
const SMALLEST_EDGE: u32 = 1152;
const NARROWEST_SHEET: u32 = 640;

const GAP: u32 = 12;
const TEXT: u32 = 3;
/// The line above each picture, with its number and its times.
const CAPTION: u32 = 7 * TEXT + 13;

const PAPER: Rgba<u8> = Rgba([17, 24, 39, 255]);
const INK: Rgba<u8> = Rgba([255, 255, 255, 255]);
const TIME: Rgba<u8> = Rgba([125, 211, 252, 255]);

/// How the pictures are laid out: the same for every sheet.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Plan {
    tile: (u32, u32),
    columns: u32,
    rows: u32,
}

impl Plan {
    /// The size every picture is drawn at.
    pub fn tile(&self) -> (u32, u32) {
        self.tile
    }

    fn per_sheet(&self) -> usize {
        (self.columns * self.rows) as usize
    }
}

/// A picture of the video, and how long the screen looked like it.
pub struct Moment {
    pub picture: RgbaImage,
    pub from_ms: u64,
    pub to_ms: u64,
}

fn sheet_size(tile: (u32, u32), columns: u32, rows: u32) -> (u32, u32) {
    let width = (GAP + columns * (tile.0 + GAP)).max(NARROWEST_SHEET);
    // Two lines of explanation are allowed for: a wide sheet uses one.
    let header = GAP + lettering::height(2, TEXT);
    (width, header + rows * (CAPTION + tile.1 + GAP))
}

fn is_accepted((width, height): (u32, u32)) -> bool {
    width.max(height) <= MAX_EDGE && width.div_ceil(PATCH) * height.div_ceil(PATCH) <= MAX_PATCHES
}

/// The layout with the most pictures of this size on one sheet, if one fits at all.
fn fullest(tile: (u32, u32)) -> Option<Plan> {
    let mut best: Option<Plan> = None;
    for columns in 1..=MAX_TILES {
        for rows in 1..=MAX_TILES / columns {
            let plan = Plan {
                tile,
                columns,
                rows,
            };
            if is_accepted(sheet_size(tile, columns, rows))
                && best.is_none_or(|best| plan.per_sheet() > best.per_sheet())
            {
                best = Some(plan);
            }
        }
    }
    best
}

/// Every size a picture may take, the largest first.
fn sizes(width: u32, height: u32) -> impl Iterator<Item = (u32, u32)> {
    let edge = width.max(height).max(1);
    let smallest = edge.min(SMALLEST_EDGE);
    (0..=100).map(move |step| {
        let long = edge - (edge - smallest) * step / 100;
        let scaled = |side: u32| ((u64::from(side) * u64::from(long)) / u64::from(edge)) as u32;
        (scaled(width).max(1), scaled(height).max(1))
    })
}

/// How many pictures of a video of this size can be shown.
pub fn most_pictures(width: u32, height: u32) -> usize {
    sizes(width, height)
        .filter_map(fullest)
        .map(|plan| plan.per_sheet() * MAX_SHEETS)
        .max()
        .unwrap_or(MAX_SHEETS)
        .min(MAX_PICTURES)
}

/// The largest pictures with which `count` of them hold on the sheets.
pub fn plan(width: u32, height: u32, count: usize) -> Option<Plan> {
    sizes(width, height)
        .filter_map(fullest)
        .find(|plan| plan.per_sheet() * MAX_SHEETS >= count)
}

/// `0:07.4`
fn clock(ms: u64) -> String {
    let tenths = ms / 100;
    format!("{}:{:02}.{}", tenths / 600, tenths / 10 % 60, tenths % 10)
}

/// Only letters `lettering` knows: capitals, and no accent.
fn explanation(
    sheet: usize,
    sheets: usize,
    first: usize,
    last: usize,
    of: usize,
    ms: u64,
) -> String {
    let length = clock(ms);
    tr!(
        "VIDEO DE {length} - PLANCHE {sheet}/{sheets} - IMAGES {first} A {last} SUR {of} - LIRE DE GAUCHE A DROITE - CHAQUE IMAGE : DEBUT > FIN",
        "VIDEO OF {length} - SHEET {sheet}/{sheets} - PICTURES {first} TO {last} OF {of} - READ LEFT TO RIGHT - EACH PICTURE: START > END"
    )
}

/// Draws the sheets. The pictures already have the size of `plan`.
pub fn draw(moments: Vec<Moment>, plan: Plan, total_ms: u64) -> Vec<RgbaImage> {
    let of = moments.len();
    let sheets = of.div_ceil(plan.per_sheet());
    let mut moments = moments.into_iter().enumerate();
    let mut drawn = Vec::with_capacity(sheets);
    for sheet in 0..sheets {
        let first = sheet * plan.per_sheet() + 1;
        let last = (first + plan.per_sheet() - 1).min(of);
        // The last sheet is cut to what is on it.
        let on_it = (last + 1 - first) as u32;
        let columns = plan.columns.min(on_it);
        let rows = on_it.div_ceil(plan.columns);
        let (width, height) = sheet_size(plan.tile, columns, rows);
        let mut paper = RgbaImage::from_pixel(width, height, PAPER);

        let words = explanation(sheet + 1, sheets, first, last, of, total_ms);
        let room = width - 2 * GAP;
        let scale = (1..=TEXT)
            .rev()
            .find(|&scale| {
                lettering::height(lettering::wrap(&words, room, scale).len(), scale)
                    <= lettering::height(2, TEXT)
            })
            .unwrap_or(1);
        for (line, text) in lettering::wrap(&words, room, scale).iter().enumerate() {
            let y = GAP + lettering::height(line, scale);
            lettering::draw(&mut paper, text, GAP, y, scale, INK);
        }

        let top = GAP + lettering::height(2, TEXT);
        for (index, moment) in moments.by_ref().take(plan.per_sheet()) {
            let place = (index % plan.per_sheet()) as u32;
            let x = GAP + place % plan.columns * (plan.tile.0 + GAP);
            let y = top + place / plan.columns * (CAPTION + plan.tile.1 + GAP);
            let caption = format!(
                "{}/{of}  {} > {}",
                index + 1,
                clock(moment.from_ms),
                clock(moment.to_ms)
            );
            lettering::draw(&mut paper, &caption, x, y + 4, TEXT, TIME);
            imageops::replace(
                &mut paper,
                &moment.picture,
                i64::from(x),
                i64::from(y + CAPTION),
            );
        }
        drawn.push(paper);
    }
    drawn
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREENS: [(u32, u32); 8] = [
        (1920, 1080),
        (2560, 1440),
        (3840, 2160),
        (3440, 1440),
        (1080, 1920),
        (640, 360),
        (300, 1000),
        (16, 16),
    ];

    #[test]
    fn every_number_of_pictures_fits_in_what_the_assistants_take() {
        for (width, height) in SCREENS {
            let most = most_pictures(width, height);
            assert!(most >= MAX_SHEETS, "{width}x{height}: {most}");
            for count in 1..=most {
                let plan = plan(width, height, count).expect("a layout");
                assert!(count.div_ceil(plan.per_sheet()) <= MAX_SHEETS);
                assert!(is_accepted(sheet_size(plan.tile, plan.columns, plan.rows)));
            }
        }
    }

    #[test]
    fn few_pictures_of_a_full_hd_screen_are_not_shrunk() {
        assert_eq!(plan(1920, 1080, 10).unwrap().tile, (1920, 1080));
        assert_eq!(most_pictures(1920, 1080), 40);
        let crowded = plan(1920, 1080, 40).unwrap();
        assert!(crowded.tile.0 >= SMALLEST_EDGE, "{crowded:?}");
    }

    #[test]
    fn the_sheets_hold_every_picture_once_in_order() {
        let moments: Vec<Moment> = (0..30)
            .map(|i| Moment {
                picture: RgbaImage::from_pixel(640, 360, Rgba([i * 8, 0, 200, 255])),
                from_ms: u64::from(i) * 1000,
                to_ms: u64::from(i) * 1000 + 1000,
            })
            .collect();
        let plan = plan(640, 360, 30).unwrap();
        let sheets = draw(moments, plan, 30_000);
        assert_eq!(sheets.len(), 30usize.div_ceil(plan.per_sheet()));
        let mut seen = Vec::new();
        for sheet in &sheets {
            assert!(is_accepted(sheet.dimensions()));
            for row in 0..plan.rows {
                for column in 0..plan.columns {
                    let x = GAP + column * (640 + GAP) + 320;
                    let y = GAP
                        + lettering::height(2, TEXT)
                        + row * (CAPTION + 360 + GAP)
                        + CAPTION
                        + 180;
                    if let Some(pixel) = sheet.get_pixel_checked(x, y) {
                        if pixel.0[2] == 200 {
                            seen.push(pixel.0[0] / 8);
                        }
                    }
                }
            }
        }
        assert_eq!(seen, (0..30).collect::<Vec<u8>>());
    }

    #[test]
    fn times_and_sentences_can_be_drawn() {
        assert_eq!(clock(7_449), "0:07.4");
        assert_eq!(clock(60_000), "1:00.0");
        assert!(lettering::can_draw(&explanation(1, 3, 1, 4, 12, 65_400)));
        assert!(lettering::can_draw("12/40  0:07.4 > 1:00.0"));
    }
}
