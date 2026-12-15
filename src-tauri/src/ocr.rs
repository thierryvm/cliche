//! 100 % local OS-native OCR and automatic sensitive-secret bounding-box
//! detection for 1-click destructive redaction.
//!
//! - **Windows:** native `Windows.Media.Ocr.OcrEngine` (built into Windows 10/11,
//!   zero cloud, zero external model files).
//! - **macOS:** native `Vision.VNRecognizeTextRequest` (Apple Silicon Vision).
//! - **Linux:** local `tesseract` TSV engine if installed.

use std::path::Path;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Webview};
use tauri_plugin_clipboard_manager::ClipboardExt;

use crate::ipc;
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
}

/// One detected secret region (ready to turn into a destructive blur annotation).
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
fn run_local_ocr(image_path: &Path) -> Result<(String, Vec<OcrWord>, String), String> {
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
  throw 'Fichier image introuvable pour analyse OCR.'
}

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $engine) {
  $langs = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages
  if ($langs.Count -gt 0) {
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($langs[0])
  }
}
if (-not $engine) {
  throw 'Aucun pack de langue OCR Windows installé (Paramètres Windows -> Heure et langue -> Langue).'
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

    let path_str = image_path
        .to_str()
        .ok_or_else(|| "chemin d'image non UTF-8".to_owned())?;

    let output = Command::new("powershell.exe")
        .creation_flags(CREATE_NO_WINDOW)
        .env("CLICHE_OCR_IMAGE", path_str)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            script,
        ])
        .output()
        .map_err(|e| format!("impossible de lancer l'OCR natif Windows : {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("OCR Windows échoué : {}", stderr.trim()));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let trimmed = stdout.trim();
    if trimmed.is_empty() {
        return Ok((String::new(), Vec::new(), "Windows OCR".to_owned()));
    }

    let parsed: RawOcrPayload = serde_json::from_str(trimmed)
        .map_err(|e| format!("réponse OCR Windows illisible : {e}"))?;
    Ok((parsed.full_text, parsed.words, parsed.engine))
}

#[cfg(target_os = "macos")]
fn run_local_ocr(image_path: &Path) -> Result<(String, Vec<OcrWord>, String), String> {
    use std::process::Command;

    let script = r#"
import Foundation
import Vision
import AppKit

guard CommandLine.arguments.count > 1 else { exit(1) }
let path = CommandLine.arguments[1]
guard let nsImage = NSImage(contentsOfFile: path),
      let cgImage = nsImage.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    fputs("Image illisible\n", stderr)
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

    let path_str = image_path
        .to_str()
        .ok_or_else(|| "chemin d'image non UTF-8".to_owned())?;

    let output = Command::new("swift")
        .args(["-e", script, "--", path_str])
        .output()
        .map_err(|e| format!("impossible de lancer macOS Vision OCR : {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("macOS Vision OCR échoué : {}", stderr.trim()));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let parsed: RawOcrPayload = serde_json::from_str(stdout.trim())
        .map_err(|e| format!("réponse Vision OCR illisible : {e}"))?;
    Ok((parsed.full_text, parsed.words, parsed.engine))
}

#[cfg(all(unix, not(target_os = "macos")))]
fn run_local_ocr(image_path: &Path) -> Result<(String, Vec<OcrWord>, String), String> {
    use std::process::Command;

    let path_str = image_path
        .to_str()
        .ok_or_else(|| "chemin d'image non UTF-8".to_owned())?;

    let output = Command::new("tesseract")
        .args([path_str, "stdout", "tsv"])
        .output()
        .map_err(|_| {
            "Installez tesseract-ocr (ex. sudo apt install tesseract-ocr tesseract-ocr-fra) pour activer l'OCR local sous Linux.".to_owned()
        })?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("tesseract OCR échoué : {}", stderr.trim()));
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
        current_line_words.push(text.to_owned());
        words.push(OcrWord {
            text: text.to_owned(),
            x: left,
            y: top,
            w: width,
            h: height,
        });
    }
    if !current_line_words.is_empty() {
        lines_out.push(current_line_words.join(" "));
    }

    (lines_out.join("\n"), words)
}

// ---------------------------------------------------------------------------
// Pure-Rust sensitive-secret detector (zero external regex crate needed)
// ---------------------------------------------------------------------------

fn strip_punctuation(raw: &str) -> &str {
    raw.trim_matches(|c: char| {
        matches!(
            c,
            '"' | '\'' | '`' | ',' | ';' | '(' | ')' | '[' | ']' | '{' | '}' | '<' | '>'
        )
    })
}

fn is_likely_api_token(token: &str) -> Option<&'static str> {
    let clean = strip_punctuation(token);
    if clean.len() < 12 {
        return None;
    }

    let prefixes: [(&str, &str); 17] = [
        ("sk-", "Clé API"),
        ("sk_live_", "Clé Stripe"),
        ("sk_test_", "Clé Stripe"),
        ("pk_live_", "Clé Stripe"),
        ("ghp_", "Token GitHub"),
        ("gho_", "Token GitHub"),
        ("ghu_", "Token GitHub"),
        ("ghs_", "Token GitHub"),
        ("github_pat_", "Token GitHub"),
        ("glpat-", "Token GitLab"),
        ("xoxb-", "Token Slack"),
        ("xoxp-", "Token Slack"),
        ("AIza", "Clé Google API"),
        ("AKIA", "Clé AWS"),
        ("eyJ", "Token JWT"),
        ("sbp_", "Clé Supabase"),
        ("sb_secret_", "Clé Supabase"),
    ];

    for (prefix, label) in prefixes {
        if clean.starts_with(prefix) && clean.len() >= prefix.len() + 8 {
            return Some(label);
        }
    }

    // Long high-entropy hex/base64 secret (>= 32 chars, mixed digits & letters),
    // excluding URLs, file paths, and dotted filenames/module identifiers.
    if clean.len() >= 32
        && clean
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.' | b'+' | b'/'))
    {
        let has_digit = clean.bytes().any(|b| b.is_ascii_digit());
        let has_alpha = clean.bytes().any(|b| b.is_ascii_alphabetic());
        let dot_count = clean.bytes().filter(|&b| b == b'.').count();
        let slash_count = clean.bytes().filter(|&b| b == b'/').count();
        let lower = clean.to_ascii_lowercase();
        let looks_like_file_or_url = lower.contains("://")
            || lower.starts_with("www.")
            || slash_count >= 2
            || dot_count >= 2
            || [
                ".png",
                ".jpg",
                ".jpeg",
                ".webp",
                ".gif",
                ".svg",
                ".exe",
                ".dmg",
                ".deb",
                ".appimage",
                ".ts",
                ".tsx",
                ".js",
                ".jsx",
                ".rs",
                ".md",
                ".json",
                ".toml",
                ".css",
                ".html",
                ".pdf",
                ".zip",
            ]
            .iter()
            .any(|ext| lower.ends_with(ext));
        if has_digit && has_alpha && !looks_like_file_or_url {
            return Some("Jeton / Secret");
        }
    }

    None
}

fn is_email(token: &str) -> bool {
    let clean = strip_punctuation(token);
    let Some((local, domain)) = clean.split_once('@') else {
        return false;
    };
    if local.is_empty() || domain.len() < 4 || !domain.contains('.') {
        return false;
    }
    let Some((host, tld)) = domain.rsplit_once('.') else {
        return false;
    };
    !host.is_empty()
        && tld.len() >= 2
        && tld.len() <= 10
        && tld.bytes().all(|b| b.is_ascii_alphabetic())
        && local
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b'+'))
}

fn is_ipv4(token: &str) -> bool {
    let clean = strip_punctuation(token).split(':').next().unwrap_or(token);
    let parts: Vec<&str> = clean.split('.').collect();
    if parts.len() != 4 {
        return false;
    }
    parts
        .iter()
        .all(|p| !p.is_empty() && p.len() <= 3 && p.parse::<u8>().is_ok())
}

fn is_iban_or_card(token: &str) -> Option<&'static str> {
    let digits_only: String = token.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits_only.len() == 16 && token.bytes().all(|b| b.is_ascii_digit() || b == b'-') {
        return Some("Carte bancaire");
    }
    let clean = strip_punctuation(token);
    if clean.len() >= 16
        && clean.len() <= 34
        && clean.as_bytes()[0].is_ascii_uppercase()
        && clean.as_bytes()[1].is_ascii_uppercase()
        && clean.as_bytes()[2].is_ascii_digit()
        && clean.as_bytes()[3].is_ascii_digit()
        && clean.bytes().all(|b| b.is_ascii_alphanumeric())
    {
        return Some("IBAN");
    }
    None
}

fn is_sensitive_env_key(raw: &str) -> bool {
    let upper = strip_punctuation(raw).to_ascii_uppercase();
    let trimmed = upper.trim_end_matches(['=', ':']);
    if trimmed.is_empty() {
        return false;
    }
    let keywords = [
        "PASSWORD",
        "PASSWD",
        "SECRET",
        "API_KEY",
        "APIKEY",
        "ACCESS_TOKEN",
        "AUTH_TOKEN",
        "PRIVATE_KEY",
        "CLIENT_SECRET",
        "DATABASE_URL",
        "DB_PASSWORD",
        "SUPABASE_SERVICE_ROLE",
        "TOKEN",
    ];
    keywords.iter().any(|kw| trimmed.contains(kw)) || trimmed.ends_with("_KEY")
}

/// True only when a token explicitly introduces a secret value on the right
/// (`PASSWORD:`, `API_KEY:`, `SECRET=`, `TOKEN:`) rather than appearing as an
/// ordinary word in UI prose (e.g. `"Masquer secrets"`, `"Token GitHub"`).
fn is_explicit_secret_label(raw: &str) -> bool {
    let clean = strip_punctuation(raw);
    let Some(key) = clean.strip_suffix(':').or_else(|| clean.strip_suffix('=')) else {
        return false;
    };
    !key.is_empty() && is_sensitive_env_key(key)
}

/// True for ALL_CAPS technical identifiers like `API_KEY` or `DB_PASSWORD`
/// (used when OCR splits `API_KEY = <value>` into 3 separate words).
fn is_upper_env_identifier(raw: &str) -> bool {
    let clean = strip_punctuation(raw);
    clean.len() >= 4
        && clean
            .bytes()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
        && clean.contains('_')
        && is_sensitive_env_key(clean)
}

/// Rejects ordinary short lowercase prose words (such as French/English UI
/// verbs `"créer"`, `"copier"`, `"pour"`) so adjacent-word heuristics only
/// redact actual secret-looking values.
fn looks_like_secret_value(token: &str, strict_bearer: bool) -> bool {
    let clean = strip_punctuation(token);
    if matches!(clean, "" | "=" | ":") {
        return false;
    }
    if !clean.is_ascii() {
        return false;
    }
    let min_len = if strict_bearer { 12 } else { 4 };
    if clean.len() < min_len {
        return false;
    }
    let has_digit = clean.bytes().any(|b| b.is_ascii_digit());
    let has_upper = clean.bytes().any(|b| b.is_ascii_uppercase());
    let has_lower = clean.bytes().any(|b| b.is_ascii_lowercase());
    let has_symbol = clean.bytes().any(|b| !b.is_ascii_alphanumeric());

    if strict_bearer {
        has_digit || has_symbol || (has_upper && has_lower)
    } else {
        has_digit || has_upper || has_symbol || clean.len() >= 12
    }
}

fn same_line_right(anchor: &OcrWord, candidate: &OcrWord) -> bool {
    let same_line = (candidate.y - anchor.y).abs() <= anchor.h.max(candidate.h) * 0.75;
    let close_right =
        candidate.x >= anchor.x && (candidate.x - (anchor.x + anchor.w)) <= anchor.h * 6.0;
    same_line && close_right
}

fn padded_box(word: &OcrWord, kind: &str) -> SecretBox {
    let pad_x = (word.h * 0.25).clamp(4.0, 12.0);
    let pad_y = (word.h * 0.20).clamp(3.0, 10.0);
    SecretBox {
        kind: kind.to_owned(),
        x: (word.x - pad_x).max(0.0),
        y: (word.y - pad_y).max(0.0),
        w: word.w + pad_x * 2.0,
        h: word.h + pad_y * 2.0,
    }
}

/// Scans OCR words and returns bounding boxes for every detected sensitive
/// token (API keys, JWTs, `.env` values, emails, IPv4 addresses, IBANs, cards).
pub fn detect_secret_boxes(words: &[OcrWord]) -> Vec<SecretBox> {
    let mut found: Vec<SecretBox> = Vec::new();
    let mut flagged = vec![false; words.len()];

    for (idx, word) in words.iter().enumerate() {
        let text = word.text.trim();
        if text.is_empty() {
            continue;
        }

        // Case 1: `KEY=VALUE` inside a single OCR token
        if let Some((lhs, rhs)) = text.split_once('=') {
            let rhs_clean = strip_punctuation(rhs);
            let value_secret_kind = if is_sensitive_env_key(lhs) && !rhs_clean.is_empty() {
                Some("Variable .env")
            } else {
                is_likely_api_token(rhs_clean)
            };
            if let Some(kind) = value_secret_kind {
                // Mask just the value portion on the right side of `=`.
                let ratio = (lhs.len() + 1) as f64 / text.len().max(1) as f64;
                let value_x = word.x + word.w * ratio;
                let value_w = (word.w * (1.0 - ratio)).max(16.0);
                let sub = OcrWord {
                    text: rhs.to_owned(),
                    x: value_x,
                    y: word.y,
                    w: value_w,
                    h: word.h,
                };
                found.push(padded_box(&sub, kind));
                flagged[idx] = true;
                continue;
            }
        }

        // Case 2a: Explicit label (`PASSWORD: <value>`, `API_KEY: <value>`, `TOKEN= <value>`)
        if is_explicit_secret_label(text) {
            if let Some(next) = words.get(idx + 1) {
                if same_line_right(word, next)
                    && looks_like_secret_value(&next.text, false)
                    && !flagged[idx + 1]
                {
                    found.push(padded_box(next, "Secret / Mot de passe"));
                    flagged[idx + 1] = true;
                }
            }
        }

        // Case 2b: `Authorization: Bearer <token>`
        if strip_punctuation(text).eq_ignore_ascii_case("bearer") {
            if let Some(next) = words.get(idx + 1) {
                if same_line_right(word, next)
                    && looks_like_secret_value(&next.text, true)
                    && !flagged[idx + 1]
                {
                    found.push(padded_box(next, "Jeton Bearer"));
                    flagged[idx + 1] = true;
                }
            }
        }

        // Case 2c: `API_KEY = <value>` or `DB_PASSWORD : <value>` split across 3 OCR tokens
        if is_upper_env_identifier(text) {
            if let (Some(sep), Some(val)) = (words.get(idx + 1), words.get(idx + 2)) {
                if matches!(sep.text.trim(), "=" | ":")
                    && same_line_right(word, sep)
                    && same_line_right(sep, val)
                    && looks_like_secret_value(&val.text, false)
                    && !flagged[idx + 2]
                {
                    found.push(padded_box(val, "Variable .env"));
                    flagged[idx + 2] = true;
                }
            }
        }

        if flagged[idx] {
            continue;
        }

        if let Some(kind) = is_likely_api_token(text) {
            found.push(padded_box(word, kind));
            flagged[idx] = true;
        } else if is_email(text) {
            found.push(padded_box(word, "E-mail"));
            flagged[idx] = true;
        } else if is_ipv4(text) {
            found.push(padded_box(word, "Adresse IP"));
            flagged[idx] = true;
        } else if let Some(kind) = is_iban_or_card(text) {
            found.push(padded_box(word, kind));
            flagged[idx] = true;
        }
    }

    found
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
) -> Result<OcrResult, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "ocr_tray_item")?;
    let tray = app
        .try_state::<Tray>()
        .ok_or_else(|| "le bac de session n'est pas initialisé".to_owned())?;
    let item = tray
        .find(&id)
        .ok_or_else(|| format!("capture `{id}` introuvable"))?;
    let path = std::path::PathBuf::from(item.path);

    let (full_text, words, engine) =
        tauri::async_runtime::spawn_blocking(move || run_local_ocr(&path))
            .await
            .map_err(|e| format!("tâche OCR interrompue : {e}"))??;

    let mut copied = false;
    if copy_to_clipboard && !full_text.trim().is_empty() {
        copied = app.clipboard().write_text(full_text.clone()).is_ok();
    }

    Ok(OcrResult {
        full_text,
        words,
        engine,
        copied_to_clipboard: copied,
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
    let tray = app
        .try_state::<Tray>()
        .ok_or_else(|| "le bac de session n'est pas initialisé".to_owned())?;
    let item = tray
        .find(&id)
        .ok_or_else(|| format!("capture `{id}` introuvable"))?;
    let path = std::path::PathBuf::from(item.path);

    let (_full_text, words, engine) =
        tauri::async_runtime::spawn_blocking(move || run_local_ocr(&path))
            .await
            .map_err(|e| format!("analyse de secrets interrompue : {e}"))??;

    let words_scanned = words.len();
    let boxes = detect_secret_boxes(&words);

    Ok(SecretScanResult {
        boxes,
        engine,
        words_scanned,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn word(text: &str, x: f64, y: f64, w: f64, h: f64) -> OcrWord {
        OcrWord {
            text: text.to_owned(),
            x,
            y,
            w,
            h,
        }
    }

    #[test]
    fn detects_api_keys_emails_ips_env_secrets_and_ibans() {
        let words = vec![
            word(
                "OPENAI_KEY=sk-proj-1234567890abcdef",
                10.0,
                20.0,
                220.0,
                18.0,
            ),
            word("ghp_1234567890abcdef123456", 10.0, 50.0, 180.0, 18.0),
            word("alice@example.com", 10.0, 80.0, 140.0, 18.0),
            word("192.168.1.42", 10.0, 110.0, 100.0, 18.0),
            word("FR7630006000011234567890189", 10.0, 140.0, 200.0, 18.0),
            word("DATABASE_PASSWORD:", 10.0, 170.0, 140.0, 18.0),
            word("Sup3rS3cret!", 160.0, 170.0, 110.0, 18.0),
            word("hello", 10.0, 200.0, 40.0, 18.0),
            word("world", 60.0, 200.0, 45.0, 18.0),
        ];

        let detected = detect_secret_boxes(&words);
        assert_eq!(detected.len(), 6, "expected 6 secrets, got: {detected:?}");
        assert!(detected.iter().any(|b| b.kind == "Token GitHub"));
        assert!(detected.iter().any(|b| b.kind == "E-mail"));
        assert!(detected.iter().any(|b| b.kind == "Adresse IP"));
        assert!(detected.iter().any(|b| b.kind == "IBAN"));
        assert!(detected.iter().any(|b| b.kind == "Secret / Mot de passe"));
    }

    #[test]
    fn ignores_ordinary_prose_ui_words_and_file_paths() {
        let words = vec![
            // Regression: UI prose containing "secrets" / "token" / "password" next to ordinary verbs
            word("Masquer", 10.0, 20.0, 60.0, 16.0),
            word("secrets", 76.0, 20.0, 50.0, 16.0),
            word("créer", 132.0, 20.0, 42.0, 16.0),
            word("copier", 180.0, 20.0, 48.0, 16.0),
            word("flouter", 10.0, 48.0, 55.0, 16.0),
            word("vos", 70.0, 48.0, 28.0, 16.0),
            word("secrets", 102.0, 48.0, 52.0, 16.0),
            word("copier", 160.0, 48.0, 48.0, 16.0),
            word("Token", 10.0, 76.0, 45.0, 16.0),
            word("GitHub", 60.0, 76.0, 52.0, 16.0),
            word("Password", 10.0, 104.0, 65.0, 16.0),
            word("manager", 80.0, 104.0, 65.0, 16.0),
            // Explicit label followed by French UI verb must still be ignored
            word("Secret:", 10.0, 132.0, 55.0, 16.0),
            word("créer", 72.0, 132.0, 42.0, 16.0),
            // Long filenames / paths must not trigger the 32-char high-entropy heuristic
            word("Cliche_0.6.3_x64-setup.exe", 10.0, 160.0, 210.0, 16.0),
            word(
                "src/studio/AnnotationEditor.v2.test.tsx",
                10.0,
                188.0,
                260.0,
                16.0,
            ),
        ];

        let detected = detect_secret_boxes(&words);
        assert!(
            detected.is_empty(),
            "expected 0 false positives on prose/UI/paths, got: {detected:?}"
        );
    }

    #[test]
    fn detects_spaced_env_assignments_and_bearer_tokens() {
        let words = vec![
            word("API_KEY", 10.0, 20.0, 60.0, 16.0),
            word("=", 76.0, 20.0, 10.0, 16.0),
            word("my_prod_secret_9876", 92.0, 20.0, 140.0, 16.0),
            word("Authorization:", 10.0, 50.0, 95.0, 16.0),
            word("Bearer", 112.0, 50.0, 50.0, 16.0),
            word("tok_9f8e7d6c5b4a3210", 168.0, 50.0, 160.0, 16.0),
        ];

        let detected = detect_secret_boxes(&words);
        assert_eq!(detected.len(), 2, "expected 2 secrets, got: {detected:?}");
        assert!(detected.iter().any(|b| b.kind == "Variable .env"));
        assert!(detected.iter().any(|b| b.kind == "Jeton Bearer"));
    }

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
