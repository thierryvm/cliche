//! What stands on the same line as a key: the tabs of an editor, the columns of a
//! list of tokens.
//!
//! Windows reads one tab and skips the next, or loses the beginning that names a
//! key. Next to a key that WAS found, one clue is enough: characters without a
//! meaning, or something written that no reading could read.

use super::ink::Ink;
use super::tokens::is_token_fragment;
use super::{padded_box, usual_height, Area};
use crate::ocr::{OcrWord, SecretBox};
use image::GrayImage;

/// The kind announced for what is hidden by its neighbour.
const KIND: &str = "Jeton / Secret";
/// Eight characters read, or the width of about as many that were not.
const SHORTEST: usize = 8;
const NARROWEST: f64 = 5.0;

/// Adds to `boxes` what stands beside a key and may be another one. `words` are the
/// words of every reading of the capture.
pub fn mask_beside_keys(
    words: &[OcrWord],
    picture: Option<&GrayImage>,
    boxes: &mut Vec<SecretBox>,
) {
    let tall = usual_height(words).max(1.0);
    let keys: Vec<Area> = boxes
        .iter()
        .filter(|found| names_a_key(&found.kind) && found.h <= tall * 3.0)
        .map(area_of)
        .collect();
    let mut lines: Vec<Area> = Vec::new();
    for key in keys {
        if !lines.iter().any(|line| line.shares_line_with(key)) {
            lines.push(key);
        }
    }
    for line in lines {
        let beside: Vec<Area> = words
            .iter()
            .map(Area::of)
            .filter(|word| word.shares_line_with(line))
            .collect();
        let hidden = |boxes: &[SecretBox], area: Area| {
            boxes.iter().any(|found| {
                let found = area_of(found);
                let shared = found.right.min(area.right) - found.left.max(area.left);
                found.shares_line_with(area) && shared >= area.width() * 0.8
            })
        };
        let ink = picture.and_then(|picture| Ink::around(picture, line, tall));
        for word in words {
            let area = Area::of(word);
            if area.shares_line_with(line)
                && is_token_fragment(&word.text, SHORTEST)
                && !hidden(boxes, area)
            {
                // The beginning of the key is often what was not read.
                let whole = ink.as_ref().map_or(area, |ink| ink.whole_word(area));
                boxes.push(padded_box(&whole.as_word(), KIND));
            }
        }
        let Some(ink) = ink else { continue };
        for unread in ink.written_on(line, NARROWEST) {
            let read: f64 = beside
                .iter()
                .map(|word| (word.right.min(unread.right) - word.left.max(unread.left)).max(0.0))
                .sum();
            if read < unread.width() * 0.3 && !hidden(boxes, unread) {
                boxes.push(padded_box(&unread.as_word(), KIND));
            }
        }
    }
}

fn names_a_key(kind: &str) -> bool {
    kind.starts_with("Token") || kind.starts_with("Clé") || kind.starts_with("Jeton")
}

fn area_of(found: &SecretBox) -> Area {
    Area {
        left: found.x,
        right: found.x + found.w,
        top: found.y,
        bottom: found.y + found.h,
    }
}
