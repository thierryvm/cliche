//! The real reader of Windows in front of editor windows that Windows itself drew.
//!
//! A picture drawn elsewhere is not enough: the one of the other test was read while
//! a real window, larger and nearly empty, kept a key in view.

use super::*;
use std::process::Command;

const EDITORS: &str = include_str!("../../tests/fixtures/draw-editor.ps1");
const FILES: &str = include_str!("../../tests/fixtures/draw-files.ps1");

type Secrets = Vec<(String, [f64; 4])>;

fn hidden(boxes: &[SecretBox], [left, top, right, bottom]: [f64; 4]) -> bool {
    let middle = (top + bottom) / 2.0;
    (0..=10).all(|step| {
        let x = left + (right - left) * f64::from(step) / 10.0;
        boxes.iter().any(|one| {
            (one.x..=one.x + one.w).contains(&x) && (one.y..=one.y + one.h).contains(&middle)
        })
    })
}

fn near(words: &[OcrWord], [left, top, right, bottom]: [f64; 4]) -> Vec<String> {
    words
        .iter()
        .filter(|w| w.x < right && w.x + w.w > left && w.y < bottom && w.y + w.h > top)
        .map(|w| format!("{}|{:.0}|{:.0}|{:.0}|{:.0}", w.text, w.x, w.y, w.w, w.h))
        .collect()
}

#[test]
fn a_lonely_key_in_a_tab_of_a_large_window_is_masked() {
    every_scene_is_masked("tabs", EDITORS, 0..12);
}

#[test]
fn a_github_key_in_a_file_is_masked() {
    every_scene_is_masked("files", FILES, 0..16);
}

/// The capture where a key alone on its line stayed in view, and where the tab of a
/// file named in capitals was hidden.
#[test]
fn a_large_editor_hides_its_keys_and_keeps_its_tabs() {
    every_scene_is_masked("large", FILES, 16..22);
}

fn every_scene_is_masked(name: &str, draw: &str, scenes: std::ops::Range<u32>) {
    // Only the machine that checks every change has to have a reader.
    if std::env::var_os("CI").is_none() {
        return;
    }
    let folder = std::env::temp_dir().join(format!("cliche-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&folder).expect("a folder for the scenes");
    let drawn = Command::new("powershell.exe")
        .env("CLICHE_SCENES", &folder)
        .args(["-NoProfile", "-NonInteractive", "-Command", draw])
        .output()
        .expect("PowerShell starts");
    let complaint = String::from_utf8_lossy(&drawn.stderr).into_owned();
    assert!(drawn.status.success(), "nothing drawn: {complaint}");

    let mut report = Vec::new();
    let mut failed = false;
    for scene in scenes {
        let image = folder.join(format!("{scene}.png"));
        let secrets: Secrets = serde_json::from_str(
            &std::fs::read_to_string(folder.join(format!("{scene}.json"))).expect("the list"),
        )
        .expect("the list parses");
        let picture = image::open(&image).expect("a picture").into_luma8();
        let (_, words, engine) = run_local_ocr(&image).expect("a first reading");
        let closer = read_enlarged(&picture, &folder).expect("a second reading");
        let left_out = read_left_out(&picture, &words, &closer, &folder).expect("a third reading");
        let all = [words.clone(), closer.clone(), left_out.clone()].concat();
        let pieces = read_in_pieces(&picture, &all, &folder).expect("a reading in pieces");
        report.push(format!(
            "== {scene} {engine}, pieces left out: {:?}",
            unread_pieces(&picture, &[&words, &closer])
        ));
        let readings = [words.clone(), closer.clone(), left_out.clone()];
        let boxes = boxes_of(&readings, &pieces, Some(&picture));
        report.push(format!(
            "  masked: {:?}",
            boxes
                .iter()
                .map(|one| format!("{:.0}-{:.0} at {:.0}", one.x, one.x + one.w, one.y))
                .collect::<Vec<_>>()
        ));
        for (name, area) in &secrets {
            let masked = hidden(&boxes, *area);
            // A name to leave in view is announced as such.
            let plain = name.starts_with("plain ");
            let touched = boxes.iter().any(|one| {
                let [left, top, right, bottom] = *area;
                one.x < right && one.x + one.w > left && one.y < bottom && one.y + one.h > top
            });
            let wrong = if plain { touched } else { !masked };
            failed |= wrong;
            report.push(format!(
                "{name} {area:?} wrong: {wrong}\n  1: {:?}\n  2: {:?}\n  3: {:?}\n  4: {:?}",
                near(&words, *area),
                near(&closer, *area),
                near(&left_out, *area),
                near(&pieces, *area)
            ));
        }
        for plain in ["normale", "README.md", "package.json"] {
            for word in words.iter().filter(|word| word.text == plain) {
                let area = [word.x, word.y, word.x + word.w, word.y + word.h];
                if hidden(&boxes, area) {
                    failed = true;
                    report.push(format!("{plain} masked for nothing"));
                }
            }
        }
    }
    let _ = std::fs::remove_dir_all(&folder);
    assert!(!failed, "{}", report.join("\n"));
}
