//! From the pixels of the screen (BGRA) to those of a video (NV12: a full plane of greys,
//! then the colours of every square of four pixels), and back.
//!
//! Done here rather than left to Windows, whose converter guesses the standard from the
//! size of the picture: the colours came out right or slightly off depending on the zone.
//! BT.709, limited range, which is also what is written in the file.

use image::RgbaImage;

/// The rows given to one thread. Small zones stay on the calling one.
const ROWS_PER_THREAD: usize = 540;

/// Fills `nv12` from `bgra`. Both sides must be even and match the sizes given.
pub fn to_nv12(bgra: &[u8], width: usize, height: usize, nv12: &mut Vec<u8>) {
    nv12.resize(width * height * 3 / 2, 0);
    let (greys, tints) = nv12.split_at_mut(width * height);
    // Whole pairs of lines, so that a square of four pixels is never cut in two.
    let rows = height
        .div_ceil(height.div_ceil(ROWS_PER_THREAD))
        .div_ceil(2)
        * 2;
    let bands = bgra
        .chunks(rows * width * 4)
        .zip(greys.chunks_mut(rows * width))
        .zip(tints.chunks_mut(rows / 2 * width));
    if height <= ROWS_PER_THREAD {
        bands.for_each(|((pixels, greys), tints)| convert(pixels, width, greys, tints));
        return;
    }
    std::thread::scope(|scope| {
        for ((pixels, greys), tints) in bands {
            scope.spawn(move || convert(pixels, width, greys, tints));
        }
    });
}

fn convert(bgra: &[u8], width: usize, greys: &mut [u8], tints: &mut [u8]) {
    let line = width * 4;
    for (pixels, greys) in bgra.chunks_exact(line).zip(greys.chunks_exact_mut(width)) {
        for (pixel, grey) in pixels.as_chunks::<4>().0.iter().zip(greys) {
            let (b, g, r) = (
                u32::from(pixel[0]),
                u32::from(pixel[1]),
                u32::from(pixel[2]),
            );
            *grey = (((11966 * r + 40254 * g + 4064 * b + 32768) >> 16) + 16) as u8;
        }
    }
    for (pair, tints) in bgra
        .chunks_exact(line * 2)
        .zip(tints.chunks_exact_mut(width))
    {
        let (above, below) = pair.split_at(line);
        for ((above, below), tint) in above
            .as_chunks::<8>()
            .0
            .iter()
            .zip(below.as_chunks::<8>().0)
            .zip(tints.as_chunks_mut::<2>().0)
        {
            let sum = |at: usize| {
                i32::from(above[at])
                    + i32::from(above[at + 4])
                    + i32::from(below[at])
                    + i32::from(below[at + 4])
            };
            let (b, g, r) = (sum(0), sum(1), sum(2));
            // Four pixels are added up: two more bits to shift out.
            let round = (128 << 18) + (1 << 17);
            tint[0] = ((-6596 * r - 22189 * g + 28785 * b + round) >> 18).clamp(16, 240) as u8;
            tint[1] = ((28785 * r - 26145 * g - 2640 * b + round) >> 18).clamp(16, 240) as u8;
        }
    }
}

/// A decoded picture. The decoder pads its lines (`stride`) and its height (`lines`).
pub fn to_picture(
    nv12: &[u8],
    stride: usize,
    lines: usize,
    width: u32,
    height: u32,
) -> Option<RgbaImage> {
    let (greys, tints) = nv12.split_at_checked(stride * lines)?;
    let mut picture = RgbaImage::new(width, height);
    for (y, row) in picture.rows_mut().enumerate() {
        let greys = greys.get(y * stride..)?.get(..width as usize)?;
        let tints = tints.get(y / 2 * stride..)?;
        for (x, pixel) in row.enumerate() {
            let light = 76309 * (i32::from(greys[x]) - 16);
            let u = i32::from(*tints.get(x / 2 * 2)?) - 128;
            let v = i32::from(*tints.get(x / 2 * 2 + 1)?) - 128;
            let channel = |value: i32| ((value + 32768) >> 16).clamp(0, 255) as u8;
            pixel.0 = [
                channel(light + 117489 * v),
                channel(light - 13975 * u - 34925 * v),
                channel(light + 138438 * u),
                255,
            ];
        }
    }
    Some(picture)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn colours_survive_the_round_trip() {
        for colour in [
            [0, 0, 0],
            [255, 255, 255],
            [255, 0, 0],
            [0, 255, 0],
            [0, 0, 255],
            [30, 120, 220],
            [239, 68, 68],
        ] {
            let [r, g, b] = colour;
            let (width, height) = (32, 1100);
            let bgra = [b, g, r, 255].repeat(width * height);
            let mut nv12 = Vec::new();
            to_nv12(&bgra, width, height, &mut nv12);
            let back = to_picture(&nv12, width, height, 32, 1100).expect("a picture");
            for pixel in back.pixels() {
                for (seen, sent) in pixel.0.iter().zip(colour) {
                    assert!(seen.abs_diff(sent) <= 3, "{colour:?} became {pixel:?}");
                }
            }
        }
    }

    #[test]
    fn every_line_lands_in_its_place_across_the_threads() {
        let (width, height) = (4, 1602);
        let bgra: Vec<u8> = (0..height)
            .flat_map(|y| {
                [
                    (y / 2 % 256) as u8,
                    (y / 2 % 256) as u8,
                    (y / 2 % 256) as u8,
                    255,
                ]
                .repeat(width)
            })
            .collect();
        let mut nv12 = Vec::new();
        to_nv12(&bgra, width, height, &mut nv12);
        let back = to_picture(&nv12, width, height, 4, 1602).expect("a picture");
        for (_, y, pixel) in back.enumerate_pixels() {
            assert!(pixel.0[0].abs_diff((y / 2 % 256) as u8) <= 2, "line {y}");
        }
    }

    #[test]
    fn a_padded_picture_is_read_without_its_padding() {
        // 2 × 2 white pixels in lines of 4 and a height of 4.
        let mut nv12 = vec![16u8; 16];
        for at in [0, 1, 4, 5] {
            nv12[at] = 235;
        }
        nv12.extend([128u8; 8]);
        let picture = to_picture(&nv12, 4, 4, 2, 2).expect("a picture");
        assert!(picture.pixels().all(|pixel| pixel.0 == [255; 4]));
        assert!(to_picture(&nv12[..20], 4, 4, 4, 4).is_none());
    }
}
