//! Keys over several lines, with what Windows really does to them: whole lines not
//! read, pieces missing, letters swapped. Every key here is made up.

use super::*;
use image::Luma;

const CELL: f64 = 8.0;
const STEP: f64 = 19.0;

/// `untrusted comment: rsign encrypted secret key`, then random characters.
const UPDATE_KEY: [&str; 4] = [
    "dW50cnVzdGVkIGNvbW1lbnQ6IHJzaWduIGVuY3J5cHRlZCBzZWNyZXQga2V5CjhNMGZF",
    "pNTVdOcFNBMExrUE9EM0hBaTZTays4Sm13WThXRzlacldiVWdBOFhEMDVXK25ZbGVmRl",
    "T3ZFbEwvWXlkMkFvT21qbkRkUWZIdEtMSXpEZis3M0Z2bzJEd3Iyd0ZkNXp1bDg5VkFm",
    "dacTBXZGkzR0srY3VYcE5WZTJPZTBOb1gwenRWTg==",
];

/// A screen in a fixed-width font: an H for every letter, and the words a reader
/// returns for the lines it was able to read.
fn screen(lines: &[&str], unread: &[usize]) -> (GrayImage, Vec<OcrWord>) {
    let widest = lines.iter().map(|line| line.len()).max().unwrap_or(0);
    let mut picture = GrayImage::from_pixel(
        (widest as f64 * CELL) as u32 + 60,
        (lines.len() as f64 * STEP) as u32 + 30,
        Luma([30]),
    );
    let mut words = Vec::new();
    for (row, line) in lines.iter().enumerate() {
        let y = 12.0 + row as f64 * STEP;
        let mut start = 0;
        for (at, letter) in line.char_indices().chain([(line.len(), ' ')]) {
            if letter != ' ' {
                let dots = (0..6).flat_map(|dx| (0..11).map(move |dy| (dx, dy)));
                for (dx, dy) in dots.filter(|(dx, dy)| matches!(dx, 0 | 5) || *dy == 5) {
                    let x = 14.0 + at as f64 * CELL;
                    picture.put_pixel(x as u32 + dx, y as u32 + dy, Luma([210]));
                }
                continue;
            }
            if at > start && !unread.contains(&row) {
                words.push(OcrWord {
                    text: line[start..at].to_owned(),
                    x: 14.0 + start as f64 * CELL,
                    y,
                    w: (at - start) as f64 * CELL - 2.0,
                    h: 11.0,
                });
            }
            start = at + 1;
        }
    }
    (picture, words)
}

/// What can still be read of each line once the masks are on.
fn left_in_view(lines: &[&str], boxes: &[SecretBox]) -> Vec<String> {
    lines
        .iter()
        .enumerate()
        .map(|(row, line)| {
            let y = 12.0 + row as f64 * STEP + 5.0;
            line.char_indices()
                .filter(|(at, _)| {
                    let x = 14.0 + *at as f64 * CELL + 3.0;
                    !boxes
                        .iter()
                        .any(|b| b.x <= x && x <= b.x + b.w && b.y <= y && y <= b.y + b.h)
                })
                .map(|(_, letter)| letter)
                .collect()
        })
        .collect()
}

fn scan(lines: &[&str], unread: &[usize]) -> Vec<String> {
    let (picture, words) = screen(lines, unread);
    left_in_view(lines, &detect_secret_boxes(&words, Some(&picture)))
}

#[test]
fn the_lines_windows_did_not_read_are_masked_with_the_key() {
    let [first, second, third, last] = UPDATE_KEY;
    let lines = [
        "cle privee",
        "",
        first,
        second,
        third,
        last,
        "",
        "cle publique",
    ];
    for unread in [&[2, 5][..], &[3, 4], &[2, 3, 5], &[3, 4, 5], &[]] {
        let shown = scan(&lines, unread);
        assert_eq!(shown[2..6].concat(), "", "without {unread:?}");
        assert_eq!((&*shown[0], &*shown[7]), (lines[0], lines[7]));
    }
}

#[test]
fn the_head_and_the_tail_of_a_line_are_masked_when_only_its_middle_was_read() {
    let lines = UPDATE_KEY;
    let (picture, mut words) = screen(&lines, &[]);
    let cut = |word: &OcrWord, from: usize, to: usize| OcrWord {
        text: word.text[from..to].to_owned(),
        x: word.x + from as f64 * CELL,
        w: (to - from) as f64 * CELL - 2.0,
        ..word.clone()
    };
    let (third, last) = (words.remove(2), words.remove(2));
    words.extend([cut(&third, 0, 6), cut(&third, 14, 60), cut(&last, 5, 30)]);
    words[2].text = "PNTVD".to_owned();
    let shown = left_in_view(&lines, &detect_secret_boxes(&words, Some(&picture)));
    assert_eq!(shown.concat(), "");
}

#[test]
fn a_garbled_line_goes_with_its_neighbours_even_without_the_picture() {
    let [first, second, ..] = UPDATE_KEY;
    // Swapped letters, and an average that reads almost like words.
    let garbled = "dacTBWfghKoprsYvYceWVeeTJPeeBObbgweenRWTjjKSSGlpPcddz";
    let lines = [first, second, garbled, "Zz8==", "Termine sans erreur"];
    let (_, words) = screen(&lines, &[]);
    let shown = left_in_view(&lines, &detect_secret_boxes(&words, None));
    assert_eq!(shown[..4].concat(), "");
    assert_eq!(shown[4], lines[4]);
}

#[test]
fn what_stands_next_to_a_key_stays_readable() {
    let [first, second, third, last] = UPDATE_KEY;
    let wrapped = format!("TAURI_SIGNING_PRIVATE_KEY={}", &first[..42]);
    let lines = [
        "NODE_ENV=production",
        &wrapped,
        second,
        third,
        last,
        "PORT=3000",
        "return items.map((item) => item.id);",
    ];
    let shown = scan(&lines, &[]);
    assert_eq!(shown[2..5].concat(), "");
    assert!(!shown[1].contains("dW50"), "{}", shown[1]);
    for at in [0, 5, 6] {
        assert_eq!(shown[at], lines[at]);
    }

    let wireguard = [
        "PrivateKey = o3rIe4sdEH4Cw52Qv9wC+sL6eoMfS5xTSVQUHeyNNzi=",
        "Endpoint   = vpn.exemple.be:51820",
    ];
    let shown = scan(&wireguard, &[]);
    assert!(!shown[0].contains("o3r"), "{}", shown[0]);
    assert_eq!(shown[1], wireguard[1]);
}

#[test]
fn the_line_numbers_of_an_editor_do_not_hide_the_key() {
    let numbered: Vec<String> = ["notes", ""]
        .iter()
        .chain(&UPDATE_KEY)
        .enumerate()
        .map(|(at, line)| format!("{}   {line}", at + 1))
        .collect();
    let lines: Vec<&str> = numbered.iter().map(String::as_str).collect();
    let shown = scan(&lines, &[2, 4]);
    assert_eq!(shown[0], lines[0]);
    for line in &shown[2..] {
        assert!(line.trim_end().len() <= 1, "`{line}`");
    }
}

#[test]
fn a_private_key_is_masked_under_its_header_even_when_nothing_was_read() {
    let putty = [
        "Public-Lines: 1",
        "AAAAC3NzaC1lZDI1NTE5",
        "Private-Lines: 1",
        "dKH1wynuNlCn76JcSDL/WX+LgjIh4vQK053yNbG7sg96",
        "Private-MAC: b00f",
    ];
    let shown = scan(&putty, &[3]);
    assert_eq!(shown[3], "");
    assert_eq!((&*shown[2], &*shown[4]), (putty[2], putty[4]));

    let [first, second, third, last] = UPDATE_KEY;
    // Windows melts the dashes of the frame.
    let pem = [
        "-BEGIN PRIVATE KEY-",
        first,
        second,
        third,
        last,
        "-END PRIVATE KEY-",
        "$ exit",
    ];
    let shown = scan(&pem, &[1, 2, 3, 4]);
    assert_eq!(shown[1..5].concat(), "");
    for at in [0, 5, 6] {
        assert_eq!(shown[at], pem[at]);
    }
}

#[test]
fn a_value_that_was_not_read_is_masked_after_its_label() {
    let lines = ["API_KEY= dKH1wynuNlCn76JcSDLWXLgjIh4vQK05", "PORT= 3000"];
    let (picture, mut words) = screen(&lines, &[]);
    words.remove(1);
    let shown = left_in_view(&lines, &detect_secret_boxes(&words, Some(&picture)));
    assert_eq!(shown[0].trim_end_matches([' ', '=']), "API_KEY");
    assert_eq!(shown[1], lines[1]);
}
