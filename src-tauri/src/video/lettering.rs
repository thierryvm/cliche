//! Capital letters drawn straight into a picture: the times under the images taken from a
//! video. A 5×7 grid, so that no font has to be shipped or found on the machine.

use image::{Rgba, RgbaImage};

const COLUMNS: u32 = 5;
const ROWS: u32 = 7;
/// From one letter to the next, and from one line to the next, before scaling.
const ADVANCE: u32 = COLUMNS + 1;
const LINE: u32 = ROWS + 4;

/// One letter: seven rows, the five low bits of each from left to right.
fn glyph(letter: char) -> [u8; 7] {
    match letter {
        '0' => [14, 17, 19, 21, 25, 17, 14],
        '1' => [4, 12, 4, 4, 4, 4, 14],
        '2' => [14, 17, 1, 2, 4, 8, 31],
        '3' => [31, 2, 4, 2, 1, 17, 14],
        '4' => [2, 6, 10, 18, 31, 2, 2],
        '5' => [31, 16, 30, 1, 1, 17, 14],
        '6' => [6, 8, 16, 30, 17, 17, 14],
        '7' => [31, 1, 2, 4, 8, 8, 8],
        '8' => [14, 17, 17, 14, 17, 17, 14],
        '9' => [14, 17, 17, 15, 1, 2, 12],
        'A' => [14, 17, 17, 31, 17, 17, 17],
        'B' => [30, 17, 17, 30, 17, 17, 30],
        'C' => [14, 17, 16, 16, 16, 17, 14],
        'D' => [28, 18, 17, 17, 17, 18, 28],
        'E' => [31, 16, 16, 30, 16, 16, 31],
        'F' => [31, 16, 16, 30, 16, 16, 16],
        'G' => [14, 17, 16, 23, 17, 17, 15],
        'H' => [17, 17, 17, 31, 17, 17, 17],
        'I' => [14, 4, 4, 4, 4, 4, 14],
        'J' => [7, 2, 2, 2, 2, 18, 12],
        'K' => [17, 18, 20, 24, 20, 18, 17],
        'L' => [16, 16, 16, 16, 16, 16, 31],
        'M' => [17, 27, 21, 21, 17, 17, 17],
        'N' => [17, 17, 25, 21, 19, 17, 17],
        'O' => [14, 17, 17, 17, 17, 17, 14],
        'P' => [30, 17, 17, 30, 16, 16, 16],
        'Q' => [14, 17, 17, 17, 21, 18, 13],
        'R' => [30, 17, 17, 30, 20, 18, 17],
        'S' => [15, 16, 16, 14, 1, 1, 30],
        'T' => [31, 4, 4, 4, 4, 4, 4],
        'U' => [17, 17, 17, 17, 17, 17, 14],
        'V' => [17, 17, 17, 17, 17, 10, 4],
        'W' => [17, 17, 17, 21, 21, 21, 10],
        'X' => [17, 17, 10, 4, 10, 17, 17],
        'Y' => [17, 17, 17, 10, 4, 4, 4],
        'Z' => [31, 1, 2, 4, 8, 16, 31],
        '.' => [0, 0, 0, 0, 0, 12, 12],
        ',' => [0, 0, 0, 0, 12, 4, 8],
        ':' => [0, 12, 12, 0, 12, 12, 0],
        '-' => [0, 0, 0, 31, 0, 0, 0],
        '/' => [0, 1, 2, 4, 8, 16, 0],
        '>' => [8, 4, 2, 1, 2, 4, 8],
        _ => [0; 7],
    }
}

/// Whether every character can be drawn: a missing one would leave a hole nobody notices.
#[cfg(test)]
pub fn can_draw(text: &str) -> bool {
    text.chars()
        .all(|letter| letter == ' ' || glyph(letter) != [0; 7])
}

/// Cuts a sentence into the lines that hold in `width` pixels.
pub fn wrap(text: &str, width: u32, scale: u32) -> Vec<String> {
    let room = (width / (ADVANCE * scale)).max(1) as usize;
    let mut lines: Vec<String> = Vec::new();
    for word in text.split_whitespace() {
        match lines.last_mut() {
            Some(line) if line.len() + 1 + word.len() <= room => {
                line.push(' ');
                line.push_str(word);
            }
            _ => lines.push(word.to_owned()),
        }
    }
    lines
}

/// How high `lines` lines are, once drawn.
pub fn height(lines: usize, scale: u32) -> u32 {
    lines as u32 * LINE * scale
}

/// Draws one line, its top left corner at `(x, y)`. What goes past the picture is left out.
pub fn draw(picture: &mut RgbaImage, text: &str, x: u32, y: u32, scale: u32, ink: Rgba<u8>) {
    for (index, letter) in text.chars().enumerate() {
        let left = x + index as u32 * ADVANCE * scale;
        for (row, bits) in glyph(letter).into_iter().enumerate() {
            for column in 0..COLUMNS {
                if bits & (1 << (COLUMNS - 1 - column)) == 0 {
                    continue;
                }
                for dy in 0..scale {
                    for dx in 0..scale {
                        let at = (left + column * scale + dx, y + row as u32 * scale + dy);
                        if let Some(pixel) = picture.get_pixel_mut_checked(at.0, at.1) {
                            *pixel = ink;
                        }
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sentence_is_cut_between_words() {
        assert_eq!(wrap("AB CD EF", 6 * 5, 1), ["AB CD", "EF"]);
        assert_eq!(wrap("LONGWORD A", 6, 1), ["LONGWORD", "A"]);
    }

    #[test]
    fn letters_never_leave_the_picture() {
        let mut picture = RgbaImage::new(10, 10);
        draw(&mut picture, "88", 6, 6, 3, Rgba([255; 4]));
        assert!(picture.pixels().any(|pixel| pixel.0 == [255; 4]));
    }
}
