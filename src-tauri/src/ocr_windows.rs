//! The text reader built into Windows (`Windows.Media.Ocr`), called directly.
//!
//! It used to go through a hidden `powershell.exe`. Microsoft advises packaged
//! apps against that, Windows in S mode blocks it, and starting it took longer
//! than reading the image.

use std::path::Path;

use windows::core::{Result as WinResult, HSTRING};
use windows::Graphics::Imaging::{BitmapDecoder, SoftwareBitmap};
use windows::Media::Ocr::OcrEngine;
use windows::Storage::{FileAccessMode, StorageFile};

use crate::ocr::OcrWord;

/// The whole text, its words with their place in the image, and the engine name.
/// Waits for Windows: call it from a worker thread, never from the main one.
pub fn read(image: &Path) -> Result<(String, Vec<OcrWord>, String), String> {
    // Windows refuses a relative path and one with forward slashes.
    let path = std::path::absolute(image).map_err(|error| {
        tr!(
            "chemin d'image illisible : {error}",
            "unreadable image path: {error}"
        )
    })?;
    let engine = engine().ok_or_else(|| tr!("Aucun pack de langue OCR Windows installé (Paramètres Windows -> Heure et langue -> Langue).", "No Windows OCR language pack is installed (Windows Settings -> Time & language -> Language & region)."))?;
    let bitmap = decode(&HSTRING::from(path.as_os_str())).map_err(|error| {
        tr!(
            "OCR Windows : image illisible : {error}",
            "Windows OCR: unreadable image: {error}"
        )
    })?;
    let result = recognize(&engine, &bitmap);
    // Tens of megabytes: given back now rather than whenever Windows sees fit.
    let _ = bitmap.Close();
    result.map_err(|error| {
        tr!(
            "OCR Windows échoué : {error}",
            "Windows OCR failed: {error}"
        )
    })
}

/// The languages of the user first, then whichever one is installed.
fn engine() -> Option<OcrEngine> {
    OcrEngine::TryCreateFromUserProfileLanguages()
        .or_else(|_| {
            let first = OcrEngine::AvailableRecognizerLanguages()?.GetAt(0)?;
            OcrEngine::TryCreateFromLanguage(&first)
        })
        .ok()
}

fn decode(path: &HSTRING) -> WinResult<SoftwareBitmap> {
    let file = StorageFile::GetFileFromPathAsync(path)?.join()?;
    let stream = file.OpenAsync(FileAccessMode::Read)?.join()?;
    let bitmap = BitmapDecoder::CreateAsync(&stream)
        .and_then(|decoder| decoder.join())
        .and_then(|decoder| decoder.GetSoftwareBitmapAsync()?.join());
    // The scratch images are deleted right after: nothing may keep them open.
    let _ = stream.Close();
    bitmap
}

fn recognize(
    engine: &OcrEngine,
    bitmap: &SoftwareBitmap,
) -> WinResult<(String, Vec<OcrWord>, String)> {
    let result = engine.RecognizeAsync(bitmap)?.join()?;
    let mut lines = Vec::new();
    let mut words = Vec::new();
    for line in result.Lines()? {
        lines.push(line.Text()?.to_string());
        for word in line.Words()? {
            let area = word.BoundingRect()?;
            words.push(OcrWord {
                text: word.Text()?.to_string(),
                x: tenth(area.X),
                y: tenth(area.Y),
                w: tenth(area.Width),
                h: tenth(area.Height),
            });
        }
    }
    let language = engine.RecognizerLanguage()?.LanguageTag()?;
    Ok((lines.join("\n"), words, format!("Windows OCR ({language})")))
}

fn tenth(value: f32) -> f64 {
    (f64::from(value) * 10.0).round() / 10.0
}
