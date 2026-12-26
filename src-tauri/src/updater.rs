//! Cryptographically authenticated updater backed by `tauri-plugin-updater`.
//!
//! # Privacy & Security Contract
//!
//! - **Single external endpoint (toggleable):** the only outbound network call in
//!   Cliché Studio checks public GitHub Releases (`latest.json`) via `reqwest`
//!   (Rust TLS, zero external `curl` subprocess, zero custom WinHTTP code). No
//!   screenshot, filename, account, or telemetry ever leaves the machine.
//! - **Strict HTTPS host allow-list:** only `github.com/thierryvm/cliche/releases/download/...`,
//!   `objects.githubusercontent.com`, and `release-assets.githubusercontent.com`
//!   over HTTPS are accepted for update artifacts.
//! - **Mandatory Ed25519 minisign verification (fail-closed):** every downloaded
//!   package is verified against the minisign public key embedded in
//!   `tauri.conf.json` (`plugins.updater.pubkey`). A missing, malformed, or
//!   invalid signature aborts before installation.
//! - **Zero webview plugin surface:** `tauri-plugin-updater` is driven strictly
//!   from Rust behind our own `main`-window-only IPC commands; no `updater:*`
//!   plugin capability is granted to any webview.

use std::fs;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;

use base64::Engine;
use minisign_verify::{PublicKey, Signature};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Webview};
use tauri_plugin_updater::{Update, Updater, UpdaterExt};

use crate::tray::Tray;
use crate::{ipc, packaged};

pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const GITHUB_RELEASES_PAGE: &str = "https://github.com/thierryvm/cliche/releases";
pub const UPDATER_ENDPOINT: &str =
    "https://github.com/thierryvm/cliche/releases/latest/download/latest.json";
/// Base64-encoded minisign public key matching `src-tauri/tauri.conf.json`
/// (`plugins.updater.pubkey`). Held in sync by unit tests.
pub const EMBEDDED_PUBKEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEZBOEI4OTUxRjM0Q0UwODAKUldTQTRFenpVWW1MK3FaekJKY3VlOEx1WHR1RVRLdWRjZjMrQWVRQUVQamROV003WWVEcVhudmwK";
pub const UPDATE_PROGRESS_EVENT: &str = "studio://update-progress";

/// Holds the latest validated [`Update`] returned by `check_for_update` so
/// `download_and_install_update` never trusts a URL or digest supplied by JS.
pub struct PendingUpdate(tauri::async_runtime::Mutex<Option<Update>>);

impl PendingUpdate {
    pub fn new() -> Self {
        Self(tauri::async_runtime::Mutex::new(None))
    }
}

impl Default for PendingUpdate {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_title: String,
    pub release_notes: String,
    pub release_url: String,
    pub published_at: Option<String>,
    pub installer_name: Option<String>,
    pub download_url: Option<String>,
    pub signed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressEvent {
    pub downloaded: u64,
    pub total: Option<u64>,
    pub percent: Option<u8>,
    pub stage: String,
}

// ---------------------------------------------------------------------------
// Semver, URL allow-list, and minisign helpers
// ---------------------------------------------------------------------------

pub fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    let core = trimmed.split(['-', '+']).next()?;
    let mut parts = core.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    let patch = parts.next().unwrap_or("0").parse().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

pub fn is_newer_version(current: &str, candidate: &str) -> bool {
    match (parse_semver(current), parse_semver(candidate)) {
        (Some(cur), Some(cand)) => cand > cur,
        _ => false,
    }
}

fn parse_https_url(url: &str) -> Option<(&str, &str)> {
    let rest = url.strip_prefix("https://")?;
    let slash = rest.find('/')?;
    let host = &rest[..slash];
    let path = &rest[slash..];
    if host.is_empty() || host.contains('@') || host.contains(':') || path.is_empty() {
        return None;
    }
    Some((host, path))
}

/// Enforces HTTPS-only downloads from GitHub Releases of `thierryvm/cliche`.
///
/// `tauri-plugin-updater` v2 logs a warning on non-HTTPS download URLs without
/// aborting; this guard makes HTTPS + repository allow-list fail-closed.
pub fn is_allowed_download_url(url: &str) -> bool {
    let Some((host, path)) = parse_https_url(url) else {
        return false;
    };
    let lower_host = host.to_ascii_lowercase();
    let host_ok = matches!(
        lower_host.as_str(),
        "github.com" | "objects.githubusercontent.com" | "release-assets.githubusercontent.com"
    );
    if !host_ok {
        return false;
    }
    if lower_host == "github.com" && !path.starts_with("/thierryvm/cliche/releases/download/") {
        return false;
    }
    let path_without_query = path.split('?').next().unwrap_or(path);
    let lower_path = path_without_query.to_ascii_lowercase();
    lower_path.ends_with(".exe")
        || lower_path.ends_with(".msi")
        || lower_path.ends_with(".app.tar.gz")
        || lower_path.ends_with(".dmg")
        || lower_path.ends_with(".deb")
        || lower_path.ends_with(".appimage")
        || lower_path.ends_with(".appimage.tar.gz")
}

/// Extracts the artifact filename from an allowed download URL.
pub fn artifact_name_from_url(url: &str) -> Option<String> {
    let (_, path) = parse_https_url(url)?;
    let without_query = path.split('?').next().unwrap_or(path);
    let file = without_query.rsplit('/').next()?;
    if file.is_empty() || file.contains("..") {
        return None;
    }
    Some(file.to_owned())
}

fn decode_base64_utf8(encoded: &str) -> Result<String, String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded.trim())
        .map_err(|e| {
            tr!(
                "encodage base64 invalide : {e}",
                "invalid base64 encoding: {e}"
            )
        })?;
    String::from_utf8(bytes).map_err(|e| format!("contenu UTF-8 invalide : {e}"))
}

/// Verifies a base64-encoded minisign signature against raw payload bytes using
/// a base64-encoded minisign public key (the exact Tauri updater format).
pub fn verify_minisign_bytes(
    data: &[u8],
    signature_b64: &str,
    pubkey_b64: &str,
) -> Result<(), String> {
    let pubkey_text = decode_base64_utf8(pubkey_b64).map_err(|e| {
        tr!(
            "clé publique minisign invalide : {e}",
            "invalid minisign public key: {e}"
        )
    })?;
    let public_key = PublicKey::decode(&pubkey_text).map_err(|e| {
        tr!(
            "clé publique minisign illisible : {e}",
            "unreadable minisign public key: {e}"
        )
    })?;

    let sig_text = decode_base64_utf8(signature_b64).map_err(|e| {
        tr!(
            "signature minisign absente ou mal formée : {e}",
            "missing or malformed minisign signature: {e}"
        )
    })?;
    let signature = Signature::decode(&sig_text).map_err(|e| {
        tr!(
            "signature minisign invalide : {e}",
            "invalid minisign signature: {e}"
        )
    })?;

    public_key.verify(data, &signature, true).map_err(|e| {
        tr!(
            "vérification de la signature minisign échouée : {e}",
            "the minisign signature check failed: {e}"
        )
    })
}

/// Refuses an older package announced as a newer one. Its signature is genuine, and
/// the name of the file it signs is the only thing that tells which one it is:
/// `trusted comment: timestamp:…\tfile:Cliche_0.6.7_x64-setup.exe`.
///
/// Only worth something once the signature was verified.
fn signs_version(signature_b64: &str, version: &str) -> Result<(), String> {
    let text = decode_base64_utf8(signature_b64)?;
    let signature = Signature::decode(&text).map_err(|e| e.to_string())?;
    let announced = format!("_{}_", version.trim().trim_start_matches(['v', 'V']));
    let signed = signature
        .trusted_comment()
        .split('\t')
        .find_map(|part| part.strip_prefix("file:"))
        .is_some_and(|file| file.contains(&announced));
    signed.then_some(()).ok_or_else(|| {
        tr!("Le fichier signé n'est pas celui de la version annoncée : mise à jour bloquée par sécurité.", "The signed file does not match the announced version: update blocked for security reasons.")
    })
}

/// Validates that a base64-encoded minisign signature is syntactically sound
/// before proposing an update in the UI.
fn validate_signature_format(signature_b64: &str) -> Result<(), String> {
    if signature_b64.trim().is_empty() {
        return Err(tr!(
            "signature minisign absente du manifeste de mise à jour",
            "no minisign signature in the update manifest"
        ));
    }
    let sig_text = decode_base64_utf8(signature_b64).map_err(|e| {
        tr!(
            "signature minisign mal formée : {e}",
            "malformed minisign signature: {e}"
        )
    })?;
    Signature::decode(&sig_text).map(|_| ()).map_err(|e| {
        tr!(
            "signature minisign illisible : {e}",
            "unreadable minisign signature: {e}"
        )
    })
}

fn summarize_release_notes(body: &str) -> String {
    let cleaned = body.trim();
    if cleaned.len() <= 900 {
        cleaned.to_owned()
    } else {
        let mut end = 900;
        while !cleaned.is_char_boundary(end) && end > 0 {
            end -= 1;
        }
        format!("{}…", cleaned[..end].trim_end())
    }
}

/// Removes leftover temporary installers from legacy pre-0.6.6 upgrades.
/// Best-effort: ignores missing directories or files locked by an installer.
pub fn cleanup_stale_update_dir() {
    let dir = std::env::temp_dir().join("cliche-update");
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let _ = fs::remove_file(entry.path());
        }
    }
}

fn release_tag_url(version: &str) -> String {
    let clean = version.trim().trim_start_matches(['v', 'V']);
    format!("https://github.com/thierryvm/cliche/releases/tag/v{clean}")
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum UpdaterErrorContext {
    Check,
    Download,
    Verify,
    Install,
}

impl UpdaterErrorContext {
    fn tag(self) -> &'static str {
        match self {
            Self::Check => "check",
            Self::Download => "download",
            Self::Verify => "verify",
            Self::Install => "install",
        }
    }
}

/// Returns `true` when an updater error originates from Ed25519 minisign
/// signature or key verification. These security failures must NEVER be masked
/// behind a generic retry message.
fn is_minisign_security_error(raw: &str) -> bool {
    let lower = raw.to_ascii_lowercase();
    lower.contains("signature")
        || lower.contains("minisign")
        || lower.contains("public key")
        || lower.contains("pubkey")
        || lower.contains("key id")
        || lower.contains("untrusted comment")
        || lower.contains("trusted comment")
        || lower.contains("verify")
        || lower.contains("verification")
}

/// Strips local user-profile path segments and URL query strings before writing
/// technical details to stderr logs so no personal data is ever logged.
fn sanitize_error_for_log(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut rest = raw;
    while !rest.is_empty() {
        // Redact URL query strings (`?foo=bar`) up to the next whitespace/delimiter.
        if let Some(after_q) = rest.strip_prefix('?') {
            let skip = after_q
                .find(|c: char| c.is_whitespace() || matches!(c, ')' | '"' | '\'' | ',' | ';'))
                .unwrap_or(after_q.len());
            out.push_str("?<redacted>");
            rest = &after_q[skip..];
            continue;
        }
        // Redact OS user home segments (`\Users\<name>`, `/Users/<name>`, `/home/<name>`).
        let home_prefix = ["\\Users\\", "/Users/", "/home/"]
            .into_iter()
            .find(|prefix| rest.starts_with(prefix));
        if let Some(prefix) = home_prefix {
            out.push_str(prefix);
            let after = &rest[prefix.len()..];
            let sep = after
                .find(|c: char| {
                    matches!(c, '\\' | '/' | ')' | '"' | '\'' | ',' | ';') || c.is_whitespace()
                })
                .unwrap_or(after.len());
            out.push_str("<user>");
            rest = &after[sep..];
            continue;
        }
        let ch = rest.chars().next().unwrap_or_default();
        out.push(ch);
        rest = &rest[ch.len_utf8()..];
    }
    out
}

fn is_network_error(raw: &str) -> bool {
    let lower = raw.to_ascii_lowercase();
    [
        "error sending request",
        "error decoding response body",
        "timed out",
        "dns error",
    ]
    .iter()
    .any(|sign| lower.contains(sign))
}

fn classify_updater_error(raw: &str, context: UpdaterErrorContext) -> String {
    if context == UpdaterErrorContext::Verify || is_minisign_security_error(raw) {
        return tr!(
            "Signature minisign invalide — mise à jour bloquée par sécurité.",
            "Invalid minisign signature: update blocked for security reasons."
        );
    }
    match context {
        _ if is_network_error(raw) => {
            tr!(
                "GitHub ne répond pas. Vérifiez votre connexion à Internet, puis réessayez.",
                "GitHub is not responding. Check your Internet connection, then try again."
            )
        }
        UpdaterErrorContext::Check => {
            tr!(
                "Impossible de vérifier les mises à jour pour le moment. Réessayez plus tard.",
                "Could not check for updates right now. Try again later."
            )
        }
        UpdaterErrorContext::Download | UpdaterErrorContext::Install => {
            tr!("Impossible de télécharger ou d'installer la mise à jour pour le moment. Réessayez plus tard.", "Could not download or install the update right now. Try again later.")
        }
        UpdaterErrorContext::Verify => {
            tr!(
                "Signature minisign invalide — mise à jour bloquée par sécurité.",
                "Invalid minisign signature: update blocked for security reasons."
            )
        }
    }
}

fn format_updater_error(err: tauri_plugin_updater::Error, context: UpdaterErrorContext) -> String {
    let raw = err.to_string();
    let sanitized = sanitize_error_for_log(&raw);
    eprintln!("[cliche] updater ({}): {sanitized}", context.tag());
    classify_updater_error(&raw, context)
}

/// The Store delivers the updates of its own edition. Both commands ask here
/// first: no request leaves for GitHub, and the GitHub installer never adds a
/// second Cliché next to the Store's.
pub(crate) fn refuse_in_store_edition() -> Result<(), String> {
    if packaged::is_packaged() {
        return Err(tr!(
            "Les mises à jour de cette version passent par le Microsoft Store.",
            "Updates for this edition come through the Microsoft Store."
        ));
    }
    Ok(())
}

/// The answer when there is nothing to install.
fn up_to_date() -> UpdateCheckResult {
    UpdateCheckResult {
        current_version: CURRENT_VERSION.to_owned(),
        latest_version: CURRENT_VERSION.to_owned(),
        update_available: false,
        release_title: format!("Cliché Studio v{CURRENT_VERSION}"),
        release_notes: String::new(),
        release_url: GITHUB_RELEASES_PAGE.to_owned(),
        published_at: None,
        installer_name: None,
        download_url: None,
        signed: false,
    }
}

// ---------------------------------------------------------------------------
// Tauri commands (strictly `main` window only)
// ---------------------------------------------------------------------------

/// Gives up on a server that says nothing. A slow download goes on: the limit is on
/// silence, not on the whole of it.
fn build_updater(app: &AppHandle) -> Result<Updater, String> {
    app.updater_builder()
        .configure_client(|client| {
            client
                .connect_timeout(Duration::from_secs(15))
                .read_timeout(Duration::from_secs(30))
        })
        .build()
        .map_err(|e| format_updater_error(e, UpdaterErrorContext::Check))
}

/// Held while an update is on its way: leaving the settings hides the download, and
/// asking again started a second one.
struct Running;

static RUNNING: AtomicBool = AtomicBool::new(false);

impl Running {
    fn start() -> Result<Self, String> {
        if RUNNING.swap(true, Ordering::AcqRel) {
            return Err(tr!(
                "La mise à jour est déjà en cours de téléchargement.",
                "The update is already being downloaded."
            ));
        }
        Ok(Self)
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        RUNNING.store(false, Ordering::Release);
    }
}

#[tauri::command]
pub async fn check_for_update(
    app: AppHandle,
    webview: Webview,
) -> Result<UpdateCheckResult, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "check_for_update")?;

    if refuse_in_store_edition().is_err() {
        return Ok(up_to_date());
    }

    let updater = build_updater(&app)?;

    let maybe_update = updater
        .check()
        .await
        .map_err(|e| format_updater_error(e, UpdaterErrorContext::Check))?;

    let pending_state = app.state::<PendingUpdate>();
    let mut guard = pending_state.0.lock().await;

    let Some(update) = maybe_update else {
        *guard = None;
        return Ok(up_to_date());
    };

    let download_url = update.download_url.to_string();
    if !is_allowed_download_url(&download_url) {
        *guard = None;
        return Err(tr!(
            "URL de téléchargement refusée (domaine GitHub HTTPS de thierryvm/cliche requis)",
            "Download address refused (it must be the HTTPS GitHub address of thierryvm/cliche)"
        ));
    }

    validate_signature_format(&update.signature)?;

    let latest_version = update
        .version
        .trim()
        .trim_start_matches(['v', 'V'])
        .to_owned();
    let installer_name = artifact_name_from_url(&download_url);
    let release_notes = summarize_release_notes(update.body.as_deref().unwrap_or(""));
    let published_at = update.date.map(|d| d.to_string());
    let release_url = release_tag_url(&latest_version);

    *guard = Some(update);

    Ok(UpdateCheckResult {
        current_version: CURRENT_VERSION.to_owned(),
        latest_version: latest_version.clone(),
        update_available: true,
        release_title: format!("Cliché Studio v{latest_version}"),
        release_notes,
        release_url,
        published_at,
        installer_name,
        download_url: Some(download_url),
        signed: true,
    })
}

#[tauri::command]
pub async fn download_and_install_update(app: AppHandle, webview: Webview) -> Result<(), String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "download_and_install_update",
    )?;
    let _running = Running::start()?;

    refuse_in_store_edition()?;

    let update = {
        let pending_state = app.state::<PendingUpdate>();
        let mut guard = pending_state.0.lock().await;
        guard.take()
    };

    let update = match update {
        Some(existing) => existing,
        None => {
            let updater = build_updater(&app)?;
            updater
                .check()
                .await
                .map_err(|e| format_updater_error(e, UpdaterErrorContext::Check))?
                .ok_or_else(|| {
                    tr!(
                        "Aucune mise à jour disponible à installer.",
                        "No update to install."
                    )
                })?
        }
    };

    let download_url = update.download_url.to_string();
    if !is_allowed_download_url(&download_url) {
        return Err(tr!(
            "URL de téléchargement refusée (domaine GitHub HTTPS de thierryvm/cliche requis)",
            "Download address refused (it must be the HTTPS GitHub address of thierryvm/cliche)"
        ));
    }

    validate_signature_format(&update.signature)?;

    let downloaded = Arc::new(AtomicU64::new(0));
    let downloaded_for_chunk = Arc::clone(&downloaded);
    let downloaded_for_finish = Arc::clone(&downloaded);
    let app_for_chunk = app.clone();
    let app_for_finish = app.clone();

    // `Update::download` streams over HTTPS via `reqwest` and runs fail-closed
    // Ed25519 minisign verification against `plugins.updater.pubkey`.
    let bytes = update
        .download(
            move |chunk_len, total| {
                let total_so_far = downloaded_for_chunk
                    .fetch_add(chunk_len as u64, Ordering::Relaxed)
                    .saturating_add(chunk_len as u64);
                let percent = total.map(|t| {
                    total_so_far
                        .saturating_mul(100)
                        .checked_div(t)
                        .unwrap_or(0)
                        .min(100) as u8
                });
                let _ = app_for_chunk.emit(
                    UPDATE_PROGRESS_EVENT,
                    UpdateProgressEvent {
                        downloaded: total_so_far,
                        total,
                        percent,
                        stage: "downloading".to_owned(),
                    },
                );
            },
            move || {
                let final_len = downloaded_for_finish.load(Ordering::Relaxed);
                let _ = app_for_finish.emit(
                    UPDATE_PROGRESS_EVENT,
                    UpdateProgressEvent {
                        downloaded: final_len,
                        total: Some(final_len),
                        percent: Some(100),
                        stage: "verifying".to_owned(),
                    },
                );
            },
        )
        .await
        .map_err(|e| format_updater_error(e, UpdaterErrorContext::Download))?;

    // Explicit defense-in-depth re-check before launching the installer.
    update
        .verify(&bytes)
        .map_err(|e| format_updater_error(e, UpdaterErrorContext::Verify))?;
    signs_version(&update.signature, &update.version)?;

    // Windows Authenticode (`WinVerifyTrust` + expected publisher subject).
    // Currently runs in verify-and-log mode (`REQUIRE_AUTHENTICODE = false`)
    // until the first SignPath-signed release, then flips to fail-closed.
    crate::authenticode::check_windows_installer_bytes(&bytes)?;

    // Installing closes the application, and a drawing may have been started since.
    if app
        .try_state::<Tray>()
        .is_some_and(|tray| tray.has_unsaved_drawing())
    {
        return Err(tr!(
            "Une annotation n'est pas enregistrée. Enregistrez-la, puis relancez la mise à jour.",
            "An annotation is not saved. Save it, then start the update again."
        ));
    }

    let _ = app.emit(
        UPDATE_PROGRESS_EVENT,
        UpdateProgressEvent {
            downloaded: bytes.len() as u64,
            total: Some(bytes.len() as u64),
            percent: Some(100),
            stage: "launching".to_owned(),
        },
    );

    // The installer stops this process without going through its usual end.
    crate::tray::purge_now(&app);

    update
        .install(&bytes)
        .map_err(|e| format_updater_error(e, UpdaterErrorContext::Install))?;

    // On Windows, `tauri-plugin-updater` spawns the NSIS installer and exits.
    // On macOS/Linux, restart cleanly into the replaced bundle/AppImage
    // (`app.restart()` diverges and returns `!`).
    #[cfg(not(windows))]
    {
        app.restart()
    }

    #[cfg(windows)]
    {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Official throwaway minisign test vector (payload = b"test", non-prehashed).
    const TEST_PUBKEY_TEXT: &str = "untrusted comment: minisign public key: A49EF4746FA6E6D7\nRWTX5qZvdPSepDGWg2bz8n6ArQnBMwgQK1geVosorcbLzcunD+KJ+cYe";
    const TEST_SIG_TEXT: &str = "untrusted comment: signature from tauri secret key\nRUTX5qZvdPSepPF2zsjvP/L/TQtBLRnWRvaq+4omK1UEugtQp/USrGiI1v762sDy3id3aor7bRC9ETyeot6lMHHrWoZ5hjUM1Qc=\ntrusted comment: timestamp:1791649051\tfile:payload\tversion:2.0.0\nDDq2CLOEl5cQmC2eJRHlnZPVViOZsu1CjpPKQoei4A/XBfkDqGO0B+QMrcrHgEQ5qV3mne75tdFWhJpqUXh9AA==";

    // Official minisign-verify prehashed test vector (payload = b"test").
    const PREHASHED_PUBKEY_TEXT: &str = "untrusted comment: minisign public key E7620F1842B4E81F\nRWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3";
    const PREHASHED_SIG_TEXT: &str = "untrusted comment: signature from minisign secret key\nRUQf6LRCGA9i559r3g7V1qNyJDApGip8MfqcadIgT9CuhV3EMhHoN1mGTkUidF/z7SrlQgXdy8ofjb7bNJJylDOocrCo8KLzZwo=\ntrusted comment: timestamp:1633700835\tfile:test\tprehashed\nwLMDjy9FLAuxZ3q4NlEvkgtyhrr0gtTu6KC4KBJdITbbOeAi1zBIYo0v4iTgt8jJpIidRJnp94ABQkJAgAooBQ==";

    fn b64(text: &str) -> String {
        base64::engine::general_purpose::STANDARD.encode(text)
    }

    #[test]
    fn an_older_package_announced_as_a_newer_one_is_refused() {
        let real = "untrusted comment: signature from tauri secret key\nRUTX5qZvdPSepPF2zsjvP/L/TQtBLRnWRvaq+4omK1UEugtQp/USrGiI1v762sDy3id3aor7bRC9ETyeot6lMHHrWoZ5hjUM1Qc=\ntrusted comment: timestamp:1791649051\tfile:Cliche_0.6.6_x64-setup.exe\nDDq2CLOEl5cQmC2eJRHlnZPVViOZsu1CjpPKQoei4A/XBfkDqGO0B+QMrcrHgEQ5qV3mne75tdFWhJpqUXh9AA==";
        assert!(signs_version(&b64(real), "0.6.6").is_ok());
        assert!(signs_version(&b64(real), "v0.6.6").is_ok());
        assert!(signs_version(&b64(real), "0.6.9").is_err());
        assert!(signs_version(&b64(real), "0.6").is_err());
        assert!(signs_version(&b64(TEST_SIG_TEXT), "2.0.0").is_err());
    }

    #[test]
    fn a_second_update_waits_for_the_first() {
        let first = Running::start().expect("nothing is running yet");
        assert!(Running::start().is_err());
        drop(first);
        assert!(Running::start().is_ok());
    }

    #[test]
    fn semver_comparison_handles_v_prefix_and_ordering() {
        assert!(is_newer_version("0.3.0", "v0.3.1"));
        assert!(is_newer_version("0.3.0", "0.4.0"));
        assert!(is_newer_version("0.3.0", "1.0.0"));
        assert!(!is_newer_version("0.3.0", "v0.3.0"));
        assert!(!is_newer_version("0.3.0", "0.2.9"));
    }

    #[test]
    fn allowed_download_url_enforces_https_github_installers_only() {
        assert!(is_allowed_download_url(
            "https://github.com/thierryvm/cliche/releases/download/v0.6.6/Cliche_0.6.6_x64-setup.exe"
        ));
        assert!(is_allowed_download_url(
            "https://github.com/thierryvm/cliche/releases/download/v0.6.6/Cliche_0.6.6_aarch64.app.tar.gz"
        ));
        assert!(is_allowed_download_url(
            "https://github.com/thierryvm/cliche/releases/download/v0.6.6/Cliche_0.6.6_amd64.AppImage"
        ));
        assert!(is_allowed_download_url(
            "https://objects.githubusercontent.com/github-production-release-asset/foo/Cliche_0.6.6_x64-setup.exe?X-Amz=1"
        ));
        assert!(!is_allowed_download_url(
            "http://github.com/thierryvm/cliche/releases/download/v0.6.6/Cliche_0.6.6_x64-setup.exe"
        ));
        assert!(!is_allowed_download_url(
            "https://github.com/other/repo/releases/download/v0.6.6/Cliche_0.6.6_x64-setup.exe"
        ));
        assert!(!is_allowed_download_url(
            "https://evil.example.com/Cliche_0.6.6_x64-setup.exe"
        ));
        assert!(!is_allowed_download_url(
            "https://github.com/thierryvm/cliche/releases/download/v0.6.6/script.ps1"
        ));
    }

    #[test]
    fn minisign_verification_accepts_valid_and_rejects_tampering_or_wrong_key() {
        let pubkey = b64(TEST_PUBKEY_TEXT);
        let sig = b64(TEST_SIG_TEXT);
        assert!(verify_minisign_bytes(b"test", &sig, &pubkey).is_ok());

        // Prehashed signature vector also succeeds.
        assert!(verify_minisign_bytes(
            b"test",
            &b64(PREHASHED_SIG_TEXT),
            &b64(PREHASHED_PUBKEY_TEXT)
        )
        .is_ok());

        // Single-byte payload tampering is rejected (fail-closed).
        assert!(verify_minisign_bytes(b"Test", &sig, &pubkey).is_err());
        assert!(verify_minisign_bytes(b"test!", &sig, &pubkey).is_err());

        // Wrong public key (including Cliché's production key) is rejected.
        assert!(verify_minisign_bytes(b"test", &sig, EMBEDDED_PUBKEY).is_err());

        // Missing or malformed signature is rejected.
        assert!(verify_minisign_bytes(b"test", "", &pubkey).is_err());
        assert!(verify_minisign_bytes(b"test", "not-valid-base64!!!", &pubkey).is_err());
    }

    #[test]
    fn embedded_pubkey_decodes_cleanly_and_matches_tauri_conf() {
        let decoded = decode_base64_utf8(EMBEDDED_PUBKEY)
            .expect("EMBEDDED_PUBKEY must be valid base64 UTF-8");
        PublicKey::decode(&decoded).expect("EMBEDDED_PUBKEY must decode as a valid minisign key");

        let conf_raw = include_str!("../tauri.conf.json");
        let conf: serde_json::Value =
            serde_json::from_str(conf_raw).expect("tauri.conf.json must parse");

        let conf_pubkey = conf["plugins"]["updater"]["pubkey"]
            .as_str()
            .expect("plugins.updater.pubkey must be set in tauri.conf.json");
        assert_eq!(conf_pubkey, EMBEDDED_PUBKEY);

        let endpoints = conf["plugins"]["updater"]["endpoints"]
            .as_array()
            .expect("plugins.updater.endpoints must be an array");
        assert_eq!(endpoints.len(), 1);
        assert_eq!(endpoints[0].as_str(), Some(UPDATER_ENDPOINT));
    }

    #[test]
    fn artifact_name_is_extracted_without_query_string() {
        assert_eq!(
            artifact_name_from_url(
                "https://github.com/thierryvm/cliche/releases/download/v0.6.6/Cliche_0.6.6_x64-setup.exe?token=1"
            )
            .as_deref(),
            Some("Cliche_0.6.6_x64-setup.exe")
        );
        assert!(artifact_name_from_url("http://insecure/foo.exe").is_none());
    }

    #[test]
    fn updater_errors_use_friendly_french_without_masking_minisign_failures() {
        let check_msg = classify_updater_error(
            "Could not fetch a valid release JSON from the remote",
            UpdaterErrorContext::Check,
        );
        assert_eq!(
            check_msg,
            "Impossible de vérifier les mises à jour pour le moment. Réessayez plus tard."
        );
        assert!(!check_msg.contains("JSON"));
        assert!(!check_msg.contains("remote"));

        let net_msg = classify_updater_error(
            "error sending request for url (https://github.com/thierryvm/cliche/releases/latest/download/latest.json)",
            UpdaterErrorContext::Download,
        );
        assert_eq!(
            net_msg,
            "GitHub ne répond pas. Vérifiez votre connexion à Internet, puis réessayez."
        );

        // Minisign signature errors MUST NEVER be masked, regardless of context.
        for raw in [
            "Invalid signature",
            "minisign verification failed",
            "invalid public key in updater config",
            "Signature mismatch on downloaded payload",
        ] {
            for ctx in [
                UpdaterErrorContext::Check,
                UpdaterErrorContext::Download,
                UpdaterErrorContext::Verify,
                UpdaterErrorContext::Install,
            ] {
                let msg = classify_updater_error(raw, ctx);
                assert_eq!(
                    msg, "Signature minisign invalide — mise à jour bloquée par sécurité.",
                    "minisign error `{raw}` in {ctx:?} must stay blocking and explicit"
                );
            }
        }

        // Any error during explicit verify() stays blocking even with an unexpected message.
        assert_eq!(
            classify_updater_error("unexpected crypto failure", UpdaterErrorContext::Verify),
            "Signature minisign invalide — mise à jour bloquée par sécurité."
        );
    }

    #[test]
    fn sanitize_error_for_log_redacts_user_paths_and_query_strings() {
        let win = sanitize_error_for_log(
            r"io error at C:\Users\alice\AppData\Local\cliche\tmp.exe?token=secret123",
        );
        assert!(!win.contains("alice"));
        assert!(!win.contains("secret123"));
        assert!(win.contains(r"\Users\<user>"));
        assert!(win.contains("?<redacted>"));

        let unix = sanitize_error_for_log("failed to open /home/bob/.cache/cliche");
        assert!(!unix.contains("bob"));
        assert!(unix.contains("/home/<user>"));
    }
}
