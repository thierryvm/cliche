//! Which pictures of a video are worth showing to an AI that cannot play it.
//!
//! A screen recording stands still most of the time. One picture every so many seconds
//! would repeat the still parts and miss what happens between two of them, so a picture is
//! kept when the screen has CHANGED since the last one kept. A lasting change is therefore
//! never lost: it is in the next picture kept, and the last picture always is.

/// The side of the squares the screen is compared by, in pixels: about one letter.
const CELL: usize = 16;
/// How far the average grey of a square must move. A typed letter moves it by twenty or so,
/// video compression by one or two.
const STIR: u8 = 6;
/// Squares that must have changed for a picture to be kept. A mouse pointer that moves
/// changes fewer.
const CHANGED: usize = 12;
/// Beyond this many, a change does not count for more.
const LARGE: usize = 5 * CHANGED;
/// After this long without a picture, a small change is enough.
const QUIET_MS: u64 = 2000;
const CHANGED_AFTER_QUIET: usize = 3;

/// What a picture of the video looks like, small enough to compare all of them.
pub struct Look {
    pub at_ms: u64,
    cells: Vec<u8>,
}

impl Look {
    /// `grey` is one byte per pixel, `stride` bytes per line.
    pub fn new(at_ms: u64, grey: &[u8], stride: usize, width: usize, height: usize) -> Self {
        let across = width.div_ceil(CELL);
        let mut cells = Vec::with_capacity(across * height.div_ceil(CELL));
        let lines: Vec<&[u8]> = grey
            .chunks(stride.max(1))
            .take(height)
            .map(|line| &line[..width.min(line.len())])
            .collect();
        for band in lines.chunks(CELL) {
            let mut sums = vec![(0u32, 0u32); across];
            for line in band {
                for (sum, part) in sums.iter_mut().zip(line.chunks(CELL)) {
                    sum.0 += part.iter().map(|&value| u32::from(value)).sum::<u32>();
                    sum.1 += part.len() as u32;
                }
            }
            cells.extend(sums.iter().map(|&(sum, count)| (sum / count.max(1)) as u8));
        }
        Self { at_ms, cells }
    }

    /// How many squares differ.
    fn changed_from(&self, other: &Self) -> usize {
        self.cells
            .iter()
            .zip(&other.cells)
            .filter(|(a, b)| a.abs_diff(**b) >= STIR)
            .count()
    }
}

/// The pictures to keep, at most `most`, in order.
///
/// When too much happens, what goes first is what leaves the shortest time unseen and
/// changed the least. A screen that never stops moving ends up shown at regular intervals.
pub fn choose(looks: &[Look], most: usize) -> Vec<usize> {
    let mut kept = keep(looks);
    // How long the screen really looked like each picture, before any is dropped.
    let mut own: Vec<u64> = (0..kept.len())
        .map(|at| match kept.get(at + 1) {
            Some(&next) => looks[next].at_ms - looks[kept[at]].at_ms,
            None => 0,
        })
        .collect();
    while kept.len() > most.max(2) {
        // The first and the last are never dropped.
        let least = (1..kept.len() - 1).min_by_key(|&at| {
            let unseen = looks[kept[at + 1]].at_ms - looks[kept[at - 1]].at_ms - own[at - 1];
            let changed = looks[kept[at]].changed_from(&looks[kept[at - 1]]);
            unseen * (CHANGED + changed.min(LARGE)) as u64
        });
        let Some(least) = least else { break };
        kept.remove(least);
        own.remove(least);
    }
    kept
}

fn keep(looks: &[Look]) -> Vec<usize> {
    let mut kept: Vec<usize> = Vec::new();
    for (index, look) in looks.iter().enumerate() {
        let Some(&last) = kept.last() else {
            kept.push(index);
            continue;
        };
        let changed = look.changed_from(&looks[last]);
        let waited = look.at_ms.saturating_sub(looks[last].at_ms) >= QUIET_MS;
        let ends = index + 1 == looks.len() && changed > 0;
        if changed >= CHANGED || (waited && changed >= CHANGED_AFTER_QUIET) || ends {
            kept.push(index);
        }
    }
    kept
}

#[cfg(test)]
mod tests {
    use super::*;

    const WIDTH: usize = 640;
    const HEIGHT: usize = 360;

    /// A screen with `blocks` squares lit, from the left.
    fn look(at_ms: u64, blocks: usize) -> Look {
        let mut grey = vec![20u8; WIDTH * HEIGHT];
        for block in 0..blocks {
            let (left, top) = (block % 40 * CELL, block / 40 * CELL);
            for y in top..(top + CELL).min(HEIGHT) {
                grey[y * WIDTH + left..y * WIDTH + left + CELL].fill(220);
            }
        }
        Look::new(at_ms, &grey, WIDTH, WIDTH, HEIGHT)
    }

    #[test]
    fn a_still_screen_is_one_picture() {
        let looks: Vec<Look> = (0..600).map(|i| look(i * 100, 5)).collect();
        assert_eq!(choose(&looks, 40), [0]);
    }

    #[test]
    fn a_message_shown_for_a_moment_is_kept_and_so_is_what_follows() {
        let looks: Vec<Look> = (0..50)
            .map(|i| look(i * 100, if (20..23).contains(&i) { 60 } else { 0 }))
            .collect();
        assert_eq!(choose(&looks, 40), [0, 20, 23]);
    }

    #[test]
    fn a_small_change_that_stays_is_shown_after_a_while_and_at_the_end() {
        let looks: Vec<Look> = (0..60)
            .map(|i| {
                look(
                    i * 100,
                    match i {
                        0..=4 => 0,
                        5..=58 => 4,
                        _ => 5,
                    },
                )
            })
            .collect();
        assert_eq!(choose(&looks, 40), [0, 20, 59]);
    }

    #[test]
    fn a_screen_that_never_stops_moving_stays_within_the_limit_from_start_to_end() {
        let looks: Vec<Look> = (0..600)
            .map(|i| look(i * 100, (i as usize * 37) % 800))
            .collect();
        let kept = choose(&looks, 40);
        assert_eq!((kept.len(), kept[0], kept[39]), (40, 0, 599));
        let longest = kept.windows(2).map(|pair| pair[1] - pair[0]).max();
        assert!(
            longest <= Some(45),
            "a hole of {longest:?} tenths: {kept:?}"
        );
    }

    #[test]
    fn lines_longer_than_the_picture_are_read_right() {
        let padded = vec![7u8; 48 * 20];
        assert_eq!(Look::new(0, &padded, 48, 33, 20).cells, vec![7; 6]);
    }
}
