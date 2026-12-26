//! 100 % local OS-native OCR. What it reads is searched for secrets by
//! `secrets`, for 1-click masking.
//!
//! - **Windows:** native `Windows.Media.Ocr.OcrEngine` (built into Windows 10/11,
//!   zero cloud, zero external model files).
//! - **macOS:** native `Vision.VNRecognizeTextRequest` (Apple Silicon Vision).
//! - **Linux:** local `tesseract` TSV engine if installed.

use std::path::Path;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Webview};
use tauri_plugin_clipboard_manager::ClipboardExt;

use crate::closer_look;
use crate::ipc;
use crate::language;
use crate::tray::Tray;

/// One recognized OCR word with its pixel bounding box inside the image.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrWord {
    pub text: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// Complete OCR result returned to the frontend.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrResult {
    pub full_text: String,
    pub words: Vec<OcrWord>,
    pub engine: String,
    pub copied_to_clipboard: bool,
    /// Words left out because a mask not saved yet covers them.
    pub words_under_masks: usize,
}

/// A mask drawn in the editor and not saved yet. The file on disk still shows
/// what it covers, and that file is what the text is read from.
#[derive(Debug, Clone, Copy, Deserialize)]
pub struct HiddenArea {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl HiddenArea {
    /// One pixel shared is a border; more than that and the word is covered.
    /// Leaving out a readable word costs nothing, letting a hidden one through
    /// puts it on the clipboard.
    fn covers(&self, word: &OcrWord) -> bool {
        let shared = |a: f64, a_len: f64, b: f64, b_len: f64| (a + a_len).min(b + b_len) - a.max(b);
        shared(self.x, self.w, word.x, word.w) > 1.0 && shared(self.y, self.h, word.y, word.h) > 1.0
    }
}

/// The words no mask covers, and their text, one line of the image per line.
fn text_outside(words: Vec<OcrWord>, hidden: &[HiddenArea]) -> (String, Vec<OcrWord>) {
    let shown: Vec<OcrWord> = words
        .into_iter()
        .filter(|word| !hidden.iter().any(|area| area.covers(word)))
        .collect();

    let mut text = String::new();
    let mut previous: Option<&OcrWord> = None;
    for word in &shown {
        if let Some(before) = previous {
            let step = (word.y + word.h / 2.0) - (before.y + before.h / 2.0);
            let new_line = step.abs() > word.h.max(before.h) * 0.6 || word.x < before.x;
            text.push(if new_line { '\n' } else { ' ' });
        }
        text.push_str(&word.text);
        previous = Some(word);
    }
    (text, shown)
}

/// One detected secret region (ready to turn into a mask annotation).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecretBox {
    pub kind: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// Complete auto-redact scan result.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecretScanResult {
    pub boxes: Vec<SecretBox>,
    pub engine: String,
    pub words_scanned: usize,
}

// ---------------------------------------------------------------------------
// OS-native local OCR backends
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
struct RawOcrPayload {
    #[serde(default)]
    full_text: String,
    #[serde(default, deserialize_with = "deserialize_words_flexible")]
    words: Vec<OcrWord>,
    #[serde(default)]
    engine: String,
}

/// PowerShell 5.1's `ConvertTo-Json` serializes a 1-element array as a single
/// JSON object instead of `[obj]`. Accepting null, one object, or an array keeps
/// parsing rock-solid regardless of word count.
fn deserialize_words_flexible<'de, D>(deserializer: D) -> Result<Vec<OcrWord>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum OneOrMany {
        Many(Vec<OcrWord>),
        One(OcrWord),
        Null,
    }
    match Option::<OneOrMany>::deserialize(deserializer)? {
        Some(OneOrMany::Many(v)) => Ok(v),
        Some(OneOrMany::One(w)) => Ok(vec![w]),
        Some(OneOrMany::Null) | None => Ok(Vec::new()),
    }
}

#[cfg(windows)]
pub(crate) fn run_local_ocr(image_path: &Path) -> Result<(String, Vec<OcrWord>, String), String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let script = r#"
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRT($WinRtTask, $ResultType) {
  $netTask = $asTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($WinRtTask))
  try {
    $netTask.Wait(-1) | Out-Null
    return $netTask.Result
  } catch [System.AggregateException] {
    $inner = $_.Exception.InnerException
    if ($inner) { throw $inner.Message }
    throw
  }
}

[void][Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.SoftwareBitmap, Windows.Foundation, ContentType=WindowsRuntime]
[void][Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
[void][Windows.Media.Ocr.OcrResult, Windows.Foundation, ContentType=WindowsRuntime]

$imgPath = $env:CLICHE_OCR_IMAGE
if ([string]::IsNullOrWhiteSpace($imgPath) -or -not (Test-Path -LiteralPath $imgPath)) {
  throw $env:CLICHE_OCR_NO_IMAGE
}
# WinRT refuses a path with forward slashes, that everything else accepts.
$imgPath = [System.IO.Path]::GetFullPath($imgPath)

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $engine) {
  $langs = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages
  if ($langs.Count -gt 0) {
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($langs[0])
  }
}
if (-not $engine) {
  throw $env:CLICHE_OCR_NO_LANGUAGE
}

$stream = $null
$bitmap = $null
try {
  $file = Await-WinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync($imgPath)) ([Windows.Storage.StorageFile])
  $stream = Await-WinRT ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $decoder = Await-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $bitmap = Await-WinRT ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $result = Await-WinRT ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])

  $lines = @()
  $words = New-Object System.Collections.ArrayList
  foreach ($line in $result.Lines) {
    $lines += $line.Text
    foreach ($w in $line.Words) {
      $r = $w.BoundingRect
      [void]$words.Add(@{
        text = $w.Text
        x = [math]::Round($r.X, 1)
        y = [math]::Round($r.Y, 1)
        w = [math]::Round($r.Width, 1)
        h = [math]::Round($r.Height, 1)
      })
    }
  }

  $payload = @{
    full_text = ($lines -join "`n")
    words = @($words)
    engine = ('Windows OCR (' + $engine.RecognizerLanguage.LanguageTag + ')')
  }
  $payload | ConvertTo-Json -Depth 4 -Compress
} finally {
  if ($bitmap) { $bitmap.Dispose() }
  if ($stream) { $stream.Dispose() }
}
"#;

    let path_str = image_path.to_str().ok_or_else(|| {
        tr!(
            "chemin d'image non UTF-8",
            "the path of the image is not valid UTF-8"
        )
    })?;

    let output = Command::new("powershell.exe")
        .creation_flags(CREATE_NO_WINDOW)
        .env("CLICHE_OCR_IMAGE", path_str)
        .env(
            "CLICHE_OCR_NO_IMAGE",
            tr!("Fichier image introuvable pour analyse OCR.", "The image to read was not found."),
        )
        .env(
            "CLICHE_OCR_NO_LANGUAGE",
            tr!("Aucun pack de langue OCR Windows installé (Paramètres Windows -> Heure et langue -> Langue).", "No Windows OCR language pack is installed (Windows Settings -> Time & language -> Language & region)."),
        )
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            script,
        ])
        .output()
        .map_err(|e| {
            tr!(
                "impossible de lancer l'OCR natif Windows : {e}",
                "could not start the Windows OCR: {e}"
            )
        })?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(tr!(
            "OCR Windows échoué : {}",
            "Windows OCR failed: {}",
            stderr.trim()
        ));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let trimmed = stdout.trim();
    if trimmed.is_empty() {
        return Ok((String::new(), Vec::new(), "Windows OCR".to_owned()));
    }

    let parsed: RawOcrPayload = serde_json::from_str(trimmed).map_err(|e| {
        tr!(
            "réponse OCR Windows illisible : {e}",
            "unreadable response from Windows OCR: {e}"
        )
    })?;
    Ok((parsed.full_text, parsed.words, parsed.engine))
}

#[cfg(target_os = "macos")]
pub(crate) fn run_local_ocr(image_path: &Path) -> Result<(String, Vec<OcrWord>, String), String> {
    use std::process::Command;

    let script = r#"
import Foundation
import Vision
import AppKit

guard CommandLine.arguments.count > 2 else { exit(1) }
let path = CommandLine.arguments[1]
guard let nsImage = NSImage(contentsOfFile: path),
      let cgImage = nsImage.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    fputs(CommandLine.arguments[2] + "\n", stderr)
    exit(1)
}
let width = Double(cgImage.width)
let height = Double(cgImage.height)

var lines: [String] = []
var words: [[String: Any]] = []

let request = VNRecognizeTextRequest { req, _ in
    guard let obs = req.results as? [VNRecognizedTextObservation] else { return }
    for item in obs {
        guard let cand = item.topCandidates(1).first else { continue }
        let full = cand.string
        lines.append(full)
        let tokens = full.split(whereSeparator: { $0.isWhitespace })
        var searchStart = full.startIndex
        for tok in tokens {
            let tokenStr = String(tok)
            if let range = full.range(of: tokenStr, range: searchStart..<full.endIndex) {
                searchStart = range.upperBound
                if let box = try? cand.boundingBox(for: range) {
                    let rect = box.boundingBox
                    words.append([
                        "text": tokenStr,
                        "x": (rect.origin.x * width * 10).rounded() / 10,
                        "y": ((1.0 - rect.origin.y - rect.size.height) * height * 10).rounded() / 10,
                        "w": (rect.size.width * width * 10).rounded() / 10,
                        "h": (rect.size.height * height * 10).rounded() / 10
                    ])
                }
            }
        }
    }
}
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false

let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
try? handler.perform([request])

let payload: [String: Any] = [
    "full_text": lines.joined(separator: "\n"),
    "words": words,
    "engine": "macOS Vision OCR"
]
if let data = try? JSONSerialization.data(withJSONObject: payload, options: []),
   let json = String(data: data, encoding: .utf8) {
    print(json)
}
"#;

    let path_str = image_path.to_str().ok_or_else(|| {
        tr!(
            "chemin d'image non UTF-8",
            "the path of the image is not valid UTF-8"
        )
    })?;

    let output = Command::new("swift")
        .args(["-e", script, "--", path_str])
        .arg(tr!("Image illisible", "Unreadable image"))
        .output()
        .map_err(|e| {
            tr!(
                "impossible de lancer macOS Vision OCR : {e}",
                "could not start the macOS Vision OCR: {e}"
            )
        })?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(tr!(
            "macOS Vision OCR échoué : {}",
            "macOS Vision OCR failed: {}",
            stderr.trim()
        ));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let parsed: RawOcrPayload = serde_json::from_str(stdout.trim()).map_err(|e| {
        tr!(
            "réponse Vision OCR illisible : {e}",
            "unreadable response from Vision OCR: {e}"
        )
    })?;
    Ok((parsed.full_text, parsed.words, parsed.engine))
}

#[cfg(all(unix, not(target_os = "macos")))]
pub(crate) fn run_local_ocr(image_path: &Path) -> Result<(String, Vec<OcrWord>, String), String> {
    use std::process::Command;

    let path_str = image_path.to_str().ok_or_else(|| {
        tr!(
            "chemin d'image non UTF-8",
            "the path of the image is not valid UTF-8"
        )
    })?;

    let output = Command::new("tesseract")
        // Two readings at once fight over the cores and take a hundred times longer.
        .env("OMP_THREAD_LIMIT", "1")
        .args([path_str, "stdout", "tsv"])
        .output()
        .map_err(|_| {
            tr!("Installez tesseract-ocr (ex. sudo apt install tesseract-ocr tesseract-ocr-fra) pour activer l'OCR local sous Linux.", "Install tesseract-ocr (e.g. sudo apt install tesseract-ocr) to read text locally on Linux.")
        })?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(tr!(
            "tesseract OCR échoué : {}",
            "tesseract OCR failed: {}",
            stderr.trim()
        ));
    }

    let tsv = String::from_utf8_lossy(&output.stdout);
    let (full_text, words) = parse_tesseract_tsv(&tsv);
    Ok((full_text, words, "Tesseract OCR (local)".to_owned()))
}

#[allow(dead_code)]
pub fn parse_tesseract_tsv(tsv: &str) -> (String, Vec<OcrWord>) {
    let mut words = Vec::new();
    let mut lines_out: Vec<String> = Vec::new();
    let mut current_line_key: Option<(i32, i32, i32)> = None;
    let mut current_line_words: Vec<String> = Vec::new();

    for (idx, row) in tsv.lines().enumerate() {
        if idx == 0 {
            continue;
        }
        let cols: Vec<&str> = row.split('\t').collect();
        if cols.len() < 12 {
            continue;
        }
        let text = cols[11].trim();
        if text.is_empty() {
            continue;
        }
        let block = cols[2].parse::<i32>().unwrap_or(0);
        let par = cols[3].parse::<i32>().unwrap_or(0);
        let line = cols[4].parse::<i32>().unwrap_or(0);
        let left = cols[6].parse::<f64>().unwrap_or(0.0);
        let top = cols[7].parse::<f64>().unwrap_or(0.0);
        let width = cols[8].parse::<f64>().unwrap_or(0.0);
        let height = cols[9].parse::<f64>().unwrap_or(0.0);
        if width <= 0.0 || height <= 0.0 {
            continue;
        }

        let key = (block, par, line);
        if current_line_key != Some(key) {
            if !current_line_words.is_empty() {
                lines_out.push(current_line_words.join(" "));
                current_line_words.clear();
            }
            current_line_key = Some(key);
        }
        let mut word = OcrWord {
            text: text.to_owned(),
            x: left,
            y: top,
            w: width,
            h: height,
        };
        if let Some(previous) = words.last_mut().filter(|_| !current_line_words.is_empty()) {
            separate(previous, &mut word);
        }
        current_line_words.push(text.to_owned());
        words.push(word);
    }
    if !current_line_words.is_empty() {
        lines_out.push(current_line_words.join(" "));
    }

    (lines_out.join("\n"), words)
}

/// Tesseract cuts a long key in several words, but one of them keeps the box of the
/// whole key. A mask placed inside that box lands on the wrong letters.
fn separate(left: &mut OcrWord, right: &mut OcrWord) {
    let end = left.x + left.w;
    if right.x >= end {
        return;
    }
    if right.x > left.x {
        // What the wide box covered stays covered: the reader may have lost a piece.
        right.w = right.w.max(end - right.x);
        left.w = right.x - left.x;
    } else if right.x + right.w > end {
        right.w = right.x + right.w - end;
        right.x = end;
    }
}

// ---------------------------------------------------------------------------
// Tauri IPC commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn ocr_tray_item(
    app: AppHandle,
    webview: Webview,
    id: String,
    copy_to_clipboard: bool,
    hidden: Vec<HiddenArea>,
) -> Result<OcrResult, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "ocr_tray_item")?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    let item = tray
        .find(&id)
        .ok_or_else(|| tr!("capture `{id}` introuvable", "capture `{id}` not found"))?;
    let path = std::path::PathBuf::from(item.path);

    let (full_text, words, engine) =
        tauri::async_runtime::spawn_blocking(move || run_local_ocr(&path))
            .await
            .map_err(|e| {
                tr!(
                    "tâche OCR interrompue : {e}",
                    "the text reading was interrupted: {e}"
                )
            })??;

    let read = words.len();
    let (full_text, words) = if hidden.is_empty() {
        (full_text, words)
    } else {
        text_outside(words, &hidden)
    };
    let words_under_masks = read - words.len();

    let mut copied = false;
    if copy_to_clipboard && !full_text.trim().is_empty() {
        copied = app.clipboard().write_text(full_text.clone()).is_ok();
    }

    Ok(OcrResult {
        full_text,
        words,
        engine,
        copied_to_clipboard: copied,
        words_under_masks,
    })
}

#[tauri::command]
pub async fn detect_tray_secrets(
    app: AppHandle,
    webview: Webview,
    id: String,
) -> Result<SecretScanResult, String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "detect_tray_secrets",
    )?;
    let tray = app.try_state::<Tray>().ok_or_else(|| {
        tr!(
            "le bac de session n'est pas initialisé",
            "the session tray is not ready"
        )
    })?;
    let item = tray
        .find(&id)
        .ok_or_else(|| tr!("capture `{id}` introuvable", "capture `{id}` not found"))?;
    let path = std::path::PathBuf::from(item.path);
    let scratch = app.path().app_cache_dir().map_err(|e| {
        tr!(
            "dossier de travail introuvable : {e}",
            "working folder not found: {e}"
        )
    })?;

    let found =
        tauri::async_runtime::spawn_blocking(move || closer_look::find_secrets(&path, &scratch))
            .await
            .map_err(|e| {
                tr!(
                    "analyse de secrets interrompue : {e}",
                    "the search for secrets was interrupted: {e}"
                )
            })??;
    Ok(SecretScanResult {
        boxes: found
            .boxes
            .into_iter()
            .map(|one| SecretBox {
                kind: language::secret_kind(&one.kind),
                ..one
            })
            .collect(),
        ..found
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_tesseract_tsv_into_lines_and_word_boxes() {
        let sample = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n\
                      5\t1\t1\t1\t1\t1\t12\t34\t50\t16\t95\tBonjour\n\
                      5\t1\t1\t1\t1\t2\t70\t34\t60\t16\t94\tCliché\n\
                      5\t1\t1\t1\t2\t1\t12\t60\t80\t16\t92\tv0.6.0\n";
        let (text, words) = parse_tesseract_tsv(sample);
        assert_eq!(text, "Bonjour Cliché\nv0.6.0");
        assert_eq!(words.len(), 3);
        assert_eq!(words[0].x, 12.0);
        assert_eq!(words[2].text, "v0.6.0");
    }

    #[test]
    fn a_key_tesseract_cut_in_pieces_is_masked_whole() {
        // As returned for a real capture: the first piece has the box of all four.
        let sample = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n\
                      5\t1\t1\t1\t2\t1\t41\t78\t600\t20\t88\tOPENAI_API_KEY=sk-\n\
                      5\t1\t1\t1\t2\t2\t258\t74\t43\t28\t92\tproj\n\
                      5\t1\t1\t1\t2\t3\t307\t74\t10\t28\t78\t-\n\
                      5\t1\t1\t1\t2\t4\t326\t78\t315\t20\t78\tFAKEfake1234567890abcdefXYZ\n";
        let (_, words) = parse_tesseract_tsv(sample);
        assert_eq!((words[0].x, words[0].w), (41.0, 217.0));

        let boxes = crate::secrets::detect_secret_boxes(&words, None);
        let covered = |x: f64| boxes.iter().any(|b| b.x <= x && x <= b.x + b.w);
        // `sk-` starts at 220 in that capture: from there to the end, every pixel.
        assert!((220..=641).all(|x| covered(f64::from(x))), "{boxes:?}");
        assert!(!covered(150.0), "the name of the key stays: {boxes:?}");
    }

    #[test]
    fn a_word_under_a_mask_never_reaches_the_text() {
        let word = |text: &str, x: f64, y: f64| OcrWord {
            text: text.to_owned(),
            x,
            y,
            w: 60.0,
            h: 16.0,
        };
        let words = vec![
            word("Mot", 10.0, 10.0),
            word("de", 80.0, 10.0),
            word("passe", 150.0, 10.0),
            word("Tr0ub4dor", 10.0, 40.0),
            word("Fin", 10.0, 70.0),
        ];
        // Over a corner of the secret only, and touching the line above.
        let mask = HiddenArea {
            x: 40.0,
            y: 26.0,
            w: 200.0,
            h: 24.0,
        };
        let (text, shown) = text_outside(words, &[mask]);
        assert_eq!(text, "Mot de passe\nFin");
        assert_eq!(shown.len(), 4);
    }

    #[test]
    fn raw_ocr_payload_accepts_single_object_empty_and_array_words() {
        let single = r#"{"full_text":"Hi","words":{"text":"Hi","x":1,"y":2,"w":10,"h":12},"engine":"Windows OCR"}"#;
        let p1: RawOcrPayload = serde_json::from_str(single).expect("single object must parse");
        assert_eq!(p1.words.len(), 1);
        assert_eq!(p1.words[0].text, "Hi");

        let empty = r#"{"full_text":"","words":null,"engine":"Windows OCR"}"#;
        let p2: RawOcrPayload = serde_json::from_str(empty).expect("null words must parse");
        assert!(p2.words.is_empty());

        let many = r#"{"full_text":"A B","words":[{"text":"A","x":0,"y":0,"w":5,"h":5},{"text":"B","x":8,"y":0,"w":5,"h":5}],"engine":"Windows OCR"}"#;
        let p3: RawOcrPayload = serde_json::from_str(many).expect("array words must parse");
        assert_eq!(p3.words.len(), 2);
    }
}
