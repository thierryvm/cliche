//! What stands on the same line as a key: the tabs of an editor, the columns of a
//! list of tokens.
//!
//! Windows reads one tab and skips the next, or loses the beginning that names a
//! key. Next to a key that WAS found, one clue is enough: characters without a
//! meaning, characters of that key again, or something written that no reading
//! could read.

use super::ink::Ink;
use super::tokens::{find_token, is_token_fragment};
use super::{padded_box, usual_height, Area};
use crate::ocr::{OcrWord, SecretBox};
use image::GrayImage;

/// The kind announced for what is hidden by its neighbour.
const KIND: &str = "Jeton / Secret";
/// Eight characters read, or the width of about as many that were not.
const SHORTEST: usize = 8;
const NARROWEST: f64 = 5.0;
/// `github_pat_11` is about seven heights wide.
const SHORTEST_NAME: f64 = 4.0;
/// As many characters in a row of a key make the same key, or one of its family.
const REPEATED: usize = 6;

/// Adds to `boxes` the keys whose name no reading read: Windows often skips
/// `github_pat_11` and reads the capitals glued to it. Long, unread and without a
/// space before a jumble of capitals, there is little else it can be.
pub fn mask_headless_keys(
    words: &[OcrWord],
    picture: Option<&GrayImage>,
    boxes: &mut Vec<SecretBox>,
) {
    let Some(picture) = picture else { return };
    let tall = usual_height(words).max(1.0);
    for word in words.iter().filter(|word| has_lost_its_head(&word.text)) {
        let area = Area::of(word);
        let Some(ink) = Ink::around(picture, area, tall) else {
            continue;
        };
        let whole = ink.with_holes_of(0.5).whole_word(Area {
            bottom: area.bottom + tall * 0.35,
            ..area
        });
        let head = Area {
            right: area.left,
            ..whole
        };
        let read: f64 = words
            .iter()
            .map(Area::of)
            .filter(|other| other.shares_line_with(area))
            .map(|other| (other.right.min(head.right) - other.left.max(head.left)).max(0.0))
            .fold(0.0, f64::max);
        if head.width() >= tall * SHORTEST_NAME && read < head.width() * 0.5 {
            boxes.push(padded_box(&whole.as_word(), KIND));
        }
    }
}

/// The end of a key, of the kind that a reading returns without its beginning.
fn has_lost_its_head(text: &str) -> bool {
    is_jumble(text) || matches!(find_token(text), Some((0, "Jeton / Secret")))
}

/// The pieces, about ten characters each, of one long word. A single one that no name
/// of a file could hold is enough, or two that are only odd.
pub fn are_pieces_of_key(pieces: &[&str]) -> bool {
    pieces
        .iter()
        .any(|piece| is_token_fragment(piece, 5) || is_jumble(piece))
        || pieces.iter().filter(|piece| is_odd(piece)).count() >= 2
}

/// `bZeHEozme`, `kuTu7`: capitals that come back in the middle, or next to digits.
fn is_odd(text: &str) -> bool {
    let bytes = text.as_bytes();
    let has = |test: fn(&u8) -> bool| bytes.iter().any(test);
    let climbs = bytes
        .windows(2)
        .filter(|pair| pair[0].is_ascii_lowercase() && pair[1].is_ascii_uppercase())
        .count();
    bytes.len() >= 5
        && has(u8::is_ascii_lowercase)
        && has(u8::is_ascii_uppercase)
        && (climbs >= 2 || (climbs >= 1 && has(u8::is_ascii_digit)))
}

/// Long words that no reading could read. A reader gives up on keys, hardly ever on
/// a word: hidden, because nobody can tell what they say.
pub fn mask_unreadable(words: impl Iterator<Item = OcrWord>) -> Vec<SecretBox> {
    words
        .map(|word| padded_box(&word, "Texte illisible"))
        .collect()
}

/// Capitals and digits only, as many as no sign or title of a column holds glued.
fn is_jumble(text: &str) -> bool {
    let clean = text.trim_end_matches(['.', '…', '_', '-']);
    clean.len() >= 6
        && !reads_as_a_word(clean)
        && clean
            .bytes()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit())
        && clean.bytes().any(|b| b.is_ascii_uppercase())
}

/// `SECRETS`, in the title of a tab named `SECRETS_EN_CLAIR.md`: letters alone, that
/// can be said out loud. Capitals drawn at random hardly ever can.
fn reads_as_a_word(text: &str) -> bool {
    let is_vowel = |b: &u8| matches!(b, b'A' | b'E' | b'I' | b'O' | b'U' | b'Y');
    let letters = text.as_bytes();
    let vowels = letters.iter().filter(|b| is_vowel(b)).count();
    letters.iter().all(u8::is_ascii_uppercase)
        && vowels * 4 >= letters.len()
        && vowels * 3 <= letters.len() * 2
        && letters
            .split(is_vowel)
            .all(|consonants| consonants.len() <= 3)
        && !letters
            .iter()
            .any(|b| matches!(b, b'Q' | b'X' | b'Z' | b'K' | b'J'))
}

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
    if let Some(picture) = picture {
        cover_the_end(picture, tall, boxes);
    }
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
        let known: Vec<String> = words
            .iter()
            .filter(|word| {
                let area = Area::of(word);
                area.shares_line_with(line) && hidden(boxes, area)
            })
            .map(|word| look(&word.text))
            .collect();
        for word in words {
            let area = Area::of(word);
            if area.shares_line_with(line)
                && (is_token_fragment(&word.text, SHORTEST) || repeats(&word.text, &known))
                && !hidden(boxes, area)
            {
                // The beginning of the key is often what was not read. The « _ » that
                // ties it to the rest is under the letters.
                let deeper = Area {
                    bottom: area.bottom + tall * 0.35,
                    ..area
                };
                let whole = ink.as_ref().map_or(area, |ink| ink.whole_word(deeper));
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

/// The text as the eye sees it: the readers take these characters for one another.
fn look(text: &str) -> String {
    text.chars()
        .map(|c| match c {
            'I' | 'l' | '|' => '1',
            'O' => '0',
            _ => c,
        })
        .collect()
}

/// Whether a word holds a piece of a known key. Plain lower case letters are left
/// out: « github » stands in the key and in many other places.
fn repeats(text: &str, known: &[String]) -> bool {
    let seen: Vec<char> = look(text).chars().collect();
    seen.windows(REPEATED).any(|piece| {
        piece.iter().filter(|c| c.is_ascii_uppercase()).count() >= 3
            && known
                .iter()
                .any(|key| key.contains(&piece.iter().collect::<String>()))
    })
}

/// Stretches the mask of a key to the end of its ink: the last characters, or the
/// « … » of a tab, are often left out. Never to the left, where its name may be.
fn cover_the_end(picture: &GrayImage, tall: f64, boxes: &mut [SecretBox]) {
    for found in boxes
        .iter_mut()
        .filter(|found| names_a_key(&found.kind) && found.h <= tall * 3.0)
    {
        let area = area_of(found);
        // The margin of the mask, as `padded_box` puts it.
        let line = found.h / 1.4;
        let (beside, above) = (
            (line * 0.25).clamp(4.0, 12.0),
            (line * 0.2).clamp(3.0, 10.0),
        );
        let bare = Area {
            left: area.left + beside,
            right: area.right - beside,
            top: area.top + above,
            bottom: area.bottom - above,
        };
        if let Some(ink) = Ink::around(picture, bare, tall) {
            let end = ink.whole_word(bare).right + beside;
            found.w = found.w.max(end - found.x);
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_word_in_capitals_is_not_the_rest_of_a_key() {
        for word in ["SECRETS", "CLAIR", "DEPLACER", "PASSWORD", "MASTER"] {
            assert!(!is_jumble(word), "{word}");
        }
        for key in ["UJZDE8GXD06", "QZKXWV", "BCDFGHA", "A0B1C2D3", "TRLMNPS"] {
            assert!(is_jumble(key), "{key}");
        }
    }

    #[test]
    fn two_odd_pieces_make_a_key_and_one_does_not() {
        assert!(are_pieces_of_key(&["bZeHEozme", "Pqcwestwos", "kuTu7qA"]));
        assert!(!are_pieces_of_key(&["bZeHEozme", "westwos"]));
        assert!(!are_pieces_of_key(&["MonFichier", "PowerShell", "GitHub"]));
        assert!(!are_pieces_of_key(&["Capture", "2026-12", "OneDrive"]));
    }
}
