//! Self-contained updater against public GitHub Releases.
//!
//! # Privacy & Security Contract
//!
//! - **Single external endpoint (toggleable):** the only outbound network call in
//!   Cliché Studio checks public GitHub Releases (`api.github.com`) for newer
//!   versions (on startup and every 30 minutes when enabled in Settings, or
//!   strictly on manual click when disabled). No screenshot, filename, account,
//!   or telemetry ever leaves the machine.
//! - **Native OS TLS:** uses Windows WinHTTP on Windows and HTTPS-only `curl`
//!   (`--proto =https --proto-redir =https`) on macOS/Linux.
//! - **Strict HTTPS host allow-list:** only `api.github.com`, `github.com`,
//!   `objects.githubusercontent.com`, and `release-assets.githubusercontent.com`
//!   over HTTPS are accepted.
//! - **Mandatory SHA-256 integrity verification (fail-closed):** every downloaded
//!   installer must carry a valid 64-character hex SHA-256 digest (from the
//!   GitHub asset `digest` field or release notes) verified in pure Rust before
//!   writing or launching. A missing or mismatched digest aborts immediately.

use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Webview};

use crate::ipc;

pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");
const GITHUB_API_HOST: &str = "api.github.com";
const GITHUB_LATEST_RELEASE_PATH: &str = "/repos/thierryvm/cliche/releases/latest";
const GITHUB_RELEASES_PAGE: &str = "https://github.com/thierryvm/cliche/releases";
const MAX_JSON_BYTES: usize = 512 * 1024;
const MAX_INSTALLER_BYTES: usize = 120 * 1024 * 1024;
pub const UPDATE_PROGRESS_EVENT: &str = "studio://update-progress";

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
    pub installer_size: Option<u64>,
    pub expected_sha256: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressEvent {
    pub downloaded: u64,
    pub total: Option<u64>,
    pub percent: Option<u8>,
    pub stage: String,
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    name: Option<String>,
    body: Option<String>,
    html_url: Option<String>,
    published_at: Option<String>,
    #[serde(default)]
    assets: Vec<GitHubAsset>,
}

#[derive(Debug, Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
    size: u64,
    digest: Option<String>,
}

// ---------------------------------------------------------------------------
// Semver, URL allow-list, and SHA-256 (pure Rust, zero external crates)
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
        || lower_path.ends_with(".dmg")
        || lower_path.ends_with(".deb")
        || lower_path.ends_with(".appimage")
}

fn is_safe_installer_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    !name.is_empty()
        && name.len() <= 128
        && !name.starts_with('.')
        && !name.contains("..")
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
        && (lower.ends_with(".exe")
            || lower.ends_with(".dmg")
            || lower.ends_with(".deb")
            || lower.ends_with(".appimage"))
}

/// Fail-closed SHA-256 check: rejects missing, malformed, or mismatched digests.
pub fn verify_installer_sha256(bytes: &[u8], expected_sha256: Option<&str>) -> Result<(), String> {
    let expected = expected_sha256
        .map(|s| s.trim().to_ascii_uppercase())
        .filter(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        .ok_or_else(|| {
            "empreinte SHA-256 absente ou invalide — installation refusée par sécurité".to_owned()
        })?;
    let actual = sha256_hex(bytes);
    if actual != expected {
        return Err(format!(
            "somme SHA-256 invalide (attendu {}, reçu {}) — installation annulée",
            &expected[..12],
            &actual[..12]
        ));
    }
    Ok(())
}

/// Removes leftover temporary installers from previous upgrades. Best-effort:
/// ignores missing directories or files still locked by an active installer.
pub fn cleanup_stale_update_dir() {
    let dir = std::env::temp_dir().join("cliche-update");
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let _ = fs::remove_file(entry.path());
        }
    }
}

pub fn extract_expected_sha256(asset_digest: Option<&str>, body: &str) -> Option<String> {
    if let Some(digest) = asset_digest {
        let hex = digest
            .trim()
            .strip_prefix("sha256:")
            .or_else(|| digest.trim().strip_prefix("SHA256:"))
            .unwrap_or(digest.trim());
        if hex.len() == 64 && hex.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Some(hex.to_ascii_uppercase());
        }
    }

    for token in body.split_whitespace() {
        let cleaned = token.trim_matches(|ch: char| !ch.is_ascii_alphanumeric());
        if cleaned.len() == 64 && cleaned.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Some(cleaned.to_ascii_uppercase());
        }
    }
    None
}

/// Pure-Rust FIPS 180-4 SHA-256 returning an uppercase 64-character hex string.
pub fn sha256_hex(data: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
        0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
        0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
        0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
        0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
        0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
        0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];

    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut padded = Vec::with_capacity(data.len() + 72);
    padded.extend_from_slice(data);
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in padded.chunks_exact(64) {
        let mut w = [0u32; 64];
        for (i, slot) in w.iter_mut().take(16).enumerate() {
            let b = &chunk[i * 4..i * 4 + 4];
            *slot = u32::from_be_bytes([b[0], b[1], b[2], b[3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = String::with_capacity(64);
    for word in h {
        use std::fmt::Write;
        let _ = write!(&mut out, "{word:08X}");
    }
    out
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

// ---------------------------------------------------------------------------
// Native Windows HTTPS client via WinHTTP (zero external network crates)
// ---------------------------------------------------------------------------

#[cfg(windows)]
fn winhttp_get<F>(
    host: &str,
    path: &str,
    accept: &str,
    max_bytes: usize,
    mut on_progress: F,
) -> Result<Vec<u8>, String>
where
    F: FnMut(u64, Option<u64>),
{
    use std::ffi::c_void;
    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::Networking::WinHttp::{
        WinHttpAddRequestHeaders, WinHttpCloseHandle, WinHttpConnect, WinHttpOpen,
        WinHttpOpenRequest, WinHttpQueryDataAvailable, WinHttpQueryHeaders, WinHttpReadData,
        WinHttpReceiveResponse, WinHttpSendRequest, WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
        WINHTTP_ADDREQ_FLAG_ADD, WINHTTP_FLAG_SECURE, WINHTTP_QUERY_CONTENT_LENGTH,
        WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_STATUS_CODE,
    };

    struct Handle(*mut c_void);
    impl Drop for Handle {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    let _ = WinHttpCloseHandle(self.0);
                }
            }
        }
    }

    unsafe {
        let ua = HSTRING::from(format!("Cliche-Studio/{CURRENT_VERSION}"));
        let session = Handle(WinHttpOpen(
            &ua,
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            PCWSTR::null(),
            PCWSTR::null(),
            0,
        ));
        if session.0.is_null() {
            return Err("impossible d'initialiser WinHTTP".to_owned());
        }

        let host_h = HSTRING::from(host);
        let connect = Handle(WinHttpConnect(session.0, &host_h, 443, 0));
        if connect.0.is_null() {
            return Err("impossible de joindre GitHub (vérifiez votre connexion)".to_owned());
        }

        let verb = HSTRING::from("GET");
        let path_h = HSTRING::from(path);
        let request = Handle(WinHttpOpenRequest(
            connect.0,
            &verb,
            &path_h,
            PCWSTR::null(),
            PCWSTR::null(),
            std::ptr::null(),
            WINHTTP_FLAG_SECURE,
        ));
        if request.0.is_null() {
            return Err("impossible de préparer la requête HTTPS".to_owned());
        }

        let headers_wide: Vec<u16> = format!("Accept: {accept}\r\n").encode_utf16().collect();
        let _ = WinHttpAddRequestHeaders(request.0, &headers_wide, WINHTTP_ADDREQ_FLAG_ADD);

        WinHttpSendRequest(request.0, None, None, 0, 0, 0)
            .map_err(|e| format!("impossible de contacter GitHub (hors ligne ?) : {e}"))?;
        WinHttpReceiveResponse(request.0, std::ptr::null_mut())
            .map_err(|e| format!("aucune réponse de GitHub : {e}"))?;

        let mut status: u32 = 0;
        let mut status_len = std::mem::size_of::<u32>() as u32;
        WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(),
            Some((&mut status as *mut u32).cast::<c_void>()),
            &mut status_len,
            std::ptr::null_mut(),
        )
        .map_err(|e| format!("statut HTTP illisible : {e}"))?;

        if status != 200 {
            return Err(format!("GitHub a répondu HTTP {status}"));
        }

        let mut total_len_val: u32 = 0;
        let mut total_len_size = std::mem::size_of::<u32>() as u32;
        let total_opt = if WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_CONTENT_LENGTH | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(),
            Some((&mut total_len_val as *mut u32).cast::<c_void>()),
            &mut total_len_size,
            std::ptr::null_mut(),
        )
        .is_ok()
            && total_len_val > 0
        {
            Some(u64::from(total_len_val))
        } else {
            None
        };

        let mut out =
            Vec::with_capacity(total_opt.unwrap_or(16_384).min(max_bytes as u64) as usize);
        let mut chunk = vec![0u8; 32_768];

        loop {
            let mut available: u32 = 0;
            WinHttpQueryDataAvailable(request.0, &mut available)
                .map_err(|e| format!("lecture réseau interrompue : {e}"))?;
            if available == 0 {
                break;
            }

            let want = (available as usize).min(chunk.len());
            let mut read_now: u32 = 0;
            WinHttpReadData(
                request.0,
                chunk.as_mut_ptr().cast::<c_void>(),
                want as u32,
                &mut read_now,
            )
            .map_err(|e| format!("téléchargement interrompu : {e}"))?;
            if read_now == 0 {
                break;
            }
            if out.len().saturating_add(read_now as usize) > max_bytes {
                return Err("fichier distant trop volumineux — téléchargement annulé".to_owned());
            }
            out.extend_from_slice(&chunk[..read_now as usize]);
            on_progress(out.len() as u64, total_opt);
        }

        Ok(out)
    }
}

#[cfg(not(windows))]
fn winhttp_get<F>(
    host: &str,
    path: &str,
    accept: &str,
    max_bytes: usize,
    mut on_progress: F,
) -> Result<Vec<u8>, String>
where
    F: FnMut(u64, Option<u64>),
{
    use std::io::Read;
    use std::process::{Command, Stdio};

    let url = format!("https://{host}{path}");
    let mut child = Command::new("curl")
        .args([
            "-fsSL",
            "--proto",
            "=https",
            "--proto-redir",
            "=https",
            "--max-time",
            "120",
            "-A",
            &format!("Cliche-Studio/{CURRENT_VERSION}"),
            "-H",
            &format!("Accept: {accept}"),
            &url,
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("impossible de lancer curl pour vérifier GitHub : {e}"))?;

    let mut out = Vec::with_capacity(16_384);
    let mut chunk = vec![0u8; 32_768];
    if let Some(mut stdout) = child.stdout.take() {
        loop {
            let read_now = stdout
                .read(&mut chunk)
                .map_err(|e| format!("lecture réseau interrompue : {e}"))?;
            if read_now == 0 {
                break;
            }
            if out.len().saturating_add(read_now) > max_bytes {
                let _ = child.kill();
                return Err("fichier distant trop volumineux — téléchargement annulé".to_owned());
            }
            out.extend_from_slice(&chunk[..read_now]);
            on_progress(out.len() as u64, None);
        }
    }

    let output = child
        .wait_with_output()
        .map_err(|e| format!("téléchargement interrompu : {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "impossible de contacter GitHub (hors ligne ?) : {}",
            stderr.trim()
        ));
    }

    Ok(out)
}

fn select_platform_asset(assets: &[GitHubAsset]) -> Option<&GitHubAsset> {
    let allowed: Vec<&GitHubAsset> = assets
        .iter()
        .filter(|asset| is_allowed_download_url(&asset.browser_download_url))
        .collect();

    #[cfg(target_os = "windows")]
    {
        allowed.into_iter().find(|asset| {
            let lower = asset.name.to_ascii_lowercase();
            lower.ends_with(".exe") && (lower.contains("setup") || lower.contains("cliche"))
        })
    }

    #[cfg(target_os = "macos")]
    {
        let preferred_arch = if cfg!(target_arch = "aarch64") {
            "aarch64"
        } else {
            "x64"
        };
        allowed
            .iter()
            .copied()
            .find(|asset| {
                let lower = asset.name.to_ascii_lowercase();
                lower.ends_with(".dmg") && lower.contains(preferred_arch)
            })
            .or_else(|| {
                allowed
                    .into_iter()
                    .find(|asset| asset.name.to_ascii_lowercase().ends_with(".dmg"))
            })
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        allowed
            .iter()
            .copied()
            .find(|asset| asset.name.to_ascii_lowercase().ends_with(".appimage"))
            .or_else(|| {
                allowed
                    .into_iter()
                    .find(|asset| asset.name.to_ascii_lowercase().ends_with(".deb"))
            })
    }
}

// ---------------------------------------------------------------------------
// Tauri commands (strictly `main` window only)
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn check_for_update(webview: Webview) -> Result<UpdateCheckResult, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "check_for_update")?;

    tauri::async_runtime::spawn_blocking(move || {
        let raw = winhttp_get(
            GITHUB_API_HOST,
            GITHUB_LATEST_RELEASE_PATH,
            "application/vnd.github+json",
            MAX_JSON_BYTES,
            |_, _| {},
        )?;

        let release: GitHubRelease = serde_json::from_slice(&raw)
            .map_err(|e| format!("réponse GitHub Releases illisible : {e}"))?;

        let latest_version = release
            .tag_name
            .trim()
            .trim_start_matches(['v', 'V'])
            .to_owned();
        let update_available = is_newer_version(CURRENT_VERSION, &latest_version);

        let installer = select_platform_asset(&release.assets);

        let body = release.body.as_deref().unwrap_or("");
        let expected_sha256 =
            installer.and_then(|asset| extract_expected_sha256(asset.digest.as_deref(), body));

        Ok(UpdateCheckResult {
            current_version: CURRENT_VERSION.to_owned(),
            latest_version: latest_version.clone(),
            update_available,
            release_title: release
                .name
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| format!("Cliché Studio v{latest_version}")),
            release_notes: summarize_release_notes(body),
            release_url: release
                .html_url
                .unwrap_or_else(|| GITHUB_RELEASES_PAGE.to_owned()),
            published_at: release.published_at,
            installer_name: installer.map(|a| a.name.clone()),
            download_url: installer.map(|a| a.browser_download_url.clone()),
            installer_size: installer.map(|a| a.size),
            expected_sha256,
        })
    })
    .await
    .map_err(|e| format!("vérification interrompue : {e}"))?
}

#[tauri::command]
pub async fn download_and_install_update(
    app: AppHandle,
    webview: Webview,
    download_url: String,
    installer_name: String,
    expected_sha256: Option<String>,
) -> Result<(), String> {
    ipc::ensure_from(
        webview.label(),
        ipc::MAIN_WINDOW_LABEL,
        "download_and_install_update",
    )?;

    if !is_allowed_download_url(&download_url) {
        return Err("URL de téléchargement refusée (domaine GitHub HTTPS requis)".to_owned());
    }
    if !is_safe_installer_name(&installer_name) {
        return Err("nom d'installeur invalide".to_owned());
    }

    let app_clone = app.clone();
    let installer_path: PathBuf = tauri::async_runtime::spawn_blocking(move || {
        let (host, path) =
            parse_https_url(&download_url).ok_or_else(|| "URL HTTPS invalide".to_owned())?;

        let mut last_percent: Option<u8> = None;
        let bytes = winhttp_get(
            host,
            path,
            "application/octet-stream",
            MAX_INSTALLER_BYTES,
            |downloaded, total| {
                let percent = total.map(|t| {
                    downloaded
                        .saturating_mul(100)
                        .checked_div(t)
                        .unwrap_or(0)
                        .min(100) as u8
                });
                if percent != last_percent || percent.is_none() {
                    last_percent = percent;
                    let _ = app_clone.emit(
                        UPDATE_PROGRESS_EVENT,
                        UpdateProgressEvent {
                            downloaded,
                            total,
                            percent,
                            stage: "downloading".to_owned(),
                        },
                    );
                }
            },
        )?;

        let _ = app_clone.emit(
            UPDATE_PROGRESS_EVENT,
            UpdateProgressEvent {
                downloaded: bytes.len() as u64,
                total: Some(bytes.len() as u64),
                percent: Some(100),
                stage: "verifying".to_owned(),
            },
        );

        verify_installer_sha256(&bytes, expected_sha256.as_deref())?;

        let dir = std::env::temp_dir().join("cliche-update");
        fs::create_dir_all(&dir)
            .map_err(|e| format!("impossible de créer le dossier temporaire : {e}"))?;
        let dest = dir.join(&installer_name);
        fs::write(&dest, &bytes).map_err(|e| format!("impossible d'écrire l'installeur : {e}"))?;

        let _ = app_clone.emit(
            UPDATE_PROGRESS_EVENT,
            UpdateProgressEvent {
                downloaded: bytes.len() as u64,
                total: Some(bytes.len() as u64),
                percent: Some(100),
                stage: "launching".to_owned(),
            },
        );

        Ok::<PathBuf, String>(dest)
    })
    .await
    .map_err(|e| format!("téléchargement interrompu : {e}"))??;

    #[cfg(windows)]
    {
        std::process::Command::new(&installer_path)
            .spawn()
            .map_err(|e| format!("impossible de lancer l'installeur : {e}"))?;

        // Give the installer process a moment to start, then exit cleanly so
        // NSIS can replace cliche.exe without any file lock conflict.
        let app_exit = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(350));
            app_exit.exit(0);
        });
    }

    #[cfg(target_os = "macos")]
    {
        let _ = app;
        std::process::Command::new("open")
            .arg(&installer_path)
            .spawn()
            .map_err(|e| format!("impossible d'ouvrir l'image disque macOS : {e}"))?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = app;
        if installer_path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("appimage"))
        {
            if let Ok(meta) = fs::metadata(&installer_path) {
                let mut perms = meta.permissions();
                perms.set_mode(0o755);
                let _ = fs::set_permissions(&installer_path, perms);
            }
        }
        let target = installer_path.parent().unwrap_or(installer_path.as_path());
        std::process::Command::new("xdg-open")
            .arg(target)
            .spawn()
            .map_err(|e| format!("impossible d'ouvrir le dossier de mise à jour : {e}"))?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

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
            "https://github.com/thierryvm/cliche/releases/download/v0.4.0/Cliche_0.4.0_x64-setup.exe"
        ));
        assert!(is_allowed_download_url(
            "https://github.com/thierryvm/cliche/releases/download/v0.4.0/Cliche_0.4.0_aarch64.dmg"
        ));
        assert!(is_allowed_download_url(
            "https://github.com/thierryvm/cliche/releases/download/v0.4.0/Cliche_0.4.0_amd64.AppImage"
        ));
        assert!(is_allowed_download_url(
            "https://github.com/thierryvm/cliche/releases/download/v0.4.0/Cliche_0.4.0_amd64.deb"
        ));
        assert!(is_allowed_download_url(
            "https://objects.githubusercontent.com/github-production-release-asset/foo/Cliche_0.4.0_x64-setup.exe?X-Amz=1"
        ));
        assert!(!is_allowed_download_url(
            "http://github.com/thierryvm/cliche/releases/download/v0.4.0/Cliche_0.4.0_x64-setup.exe"
        ));
        assert!(!is_allowed_download_url(
            "https://github.com/other/repo/releases/download/v0.4.0/Cliche_0.4.0_x64-setup.exe"
        ));
        assert!(!is_allowed_download_url(
            "https://evil.example.com/Cliche_0.4.0_x64-setup.exe"
        ));
        assert!(!is_allowed_download_url(
            "https://github.com/thierryvm/cliche/releases/download/v0.4.0/script.ps1"
        ));
    }

    #[test]
    fn sha256_matches_nist_test_vectors() {
        assert_eq!(
            sha256_hex(b""),
            "E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855"
        );
        assert_eq!(
            sha256_hex(b"abc"),
            "BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD"
        );
    }

    #[test]
    fn extract_expected_sha256_reads_digest_field_or_release_body() {
        let digest = "sha256:aef61f5085b505da2496f90de5539f68e01d7857ade971fe26f6a8a0caee346d";
        assert_eq!(
            extract_expected_sha256(Some(digest), "").as_deref(),
            Some("AEF61F5085B505DA2496F90DE5539F68E01D7857ADE971FE26F6A8A0CAEE346D")
        );

        let body =
            "Somme:\nSHA-256  F993C3F61AEAC34CC7079ADE77EECE35B357C003EDA14E4EF447303EEB39DB72\n";
        assert_eq!(
            extract_expected_sha256(None, body).as_deref(),
            Some("F993C3F61AEAC34CC7079ADE77EECE35B357C003EDA14E4EF447303EEB39DB72")
        );
    }

    #[test]
    fn verify_installer_sha256_is_fail_closed() {
        let valid = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        assert!(verify_installer_sha256(b"abc", Some(valid)).is_ok());
        assert!(verify_installer_sha256(b"abc", None).is_err());
        assert!(verify_installer_sha256(b"abc", Some("short")).is_err());
        assert!(verify_installer_sha256(b"tampered", Some(valid)).is_err());
    }

    #[test]
    fn safe_installer_name_rejects_traversal_and_invalid_extensions() {
        assert!(is_safe_installer_name("Cliche_0.5.7_x64-setup.exe"));
        assert!(is_safe_installer_name("Cliche_0.5.7_aarch64.dmg"));
        assert!(is_safe_installer_name("Cliche_0.5.7_amd64.deb"));
        assert!(is_safe_installer_name("Cliche_0.5.7_amd64.AppImage"));
        assert!(!is_safe_installer_name("../evil.exe"));
        assert!(!is_safe_installer_name(".hidden.exe"));
        assert!(!is_safe_installer_name("sub/Cliche.exe"));
        assert!(!is_safe_installer_name("sub\\Cliche.exe"));
        assert!(!is_safe_installer_name("script.ps1"));
        assert!(!is_safe_installer_name(""));
    }
}
