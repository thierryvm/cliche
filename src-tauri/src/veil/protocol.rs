//! Custom `cliche:` URI scheme handler serving staged frozen frames to the veil.

use tauri::{AppHandle, Manager};

use crate::ipc;

use super::state::Veil;
use super::{VEIL_SCHEME, VEIL_WINDOW_LABEL};

/// Serves the staged frame on the `cliche:` scheme.
///
/// The bytes are TAKEN, not cloned: an 8.29 MB copy here would land inside the
/// 150 ms budget. A second request for the same URL gets 404.
///
/// **`caller` is the webview label, and it is checked first.** A scheme
/// registered with `register_uri_scheme_protocol` is served to every webview of
/// the process, `main` included; no Tauri ACL covers custom URI schemes. Tauri
/// fills `caller` in from the webview that made the request.
pub fn serve(app: &AppHandle, caller: &str, path: &str) -> tauri::http::Response<Vec<u8>> {
    if let Err(refused) = ipc::ensure_from(caller, VEIL_WINDOW_LABEL, VEIL_SCHEME) {
        eprintln!("[cliche] veil: {refused}");
        return response(
            403,
            "text/plain",
            b"this scheme is not served here".to_vec(),
        );
    }

    let requested = parse_frame_path(path);

    let body = app.try_state::<Veil>().and_then(|veil| {
        let mut pending = veil.pending();
        match (requested, pending.as_ref()) {
            (Some(wanted), Some((staged, _))) if wanted == *staged => {
                pending.take().map(|(_, bytes)| bytes)
            }
            _ => None,
        }
    });

    match body {
        Some(bytes) => response(200, "image/bmp", bytes),
        None => {
            eprintln!("[cliche] veil: nothing staged for `{path}`; serving 404");
            response(404, "text/plain", b"no frame staged for this URL".to_vec())
        }
    }
}

/// Reads the run number out of `/frame/<n>.bmp`. `None` for anything else, so
/// an unexpected path is refused rather than answered with whatever is staged.
pub(super) fn parse_frame_path(path: &str) -> Option<u64> {
    path.strip_prefix("/frame/")?
        .strip_suffix(".bmp")?
        .parse()
        .ok()
}

/// Builds a response without ever unwrapping the builder.
///
/// # The ABSENCE of `Access-Control-Allow-Origin` is a security decision
///
/// `<img src>` is not subject to CORS, so the veil displays the frame without
/// one - but `fetch()` and `XMLHttpRequest` ARE, and without that header a
/// script cannot read these bytes back into a `Blob` or canvas. Never add
/// `Access-Control-Allow-Origin` here.
fn response(status: u16, content_type: &str, body: Vec<u8>) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(status)
        .header("Content-Type", content_type)
        // The veil must never be served from cache: a cached response would
        // make `painted` measure a memory read instead of a decode.
        .header("Cache-Control", "no-store")
        .body(body)
        .unwrap_or_else(|_| {
            let mut fallback = tauri::http::Response::new(Vec::new());
            *fallback.status_mut() = tauri::http::StatusCode::INTERNAL_SERVER_ERROR;
            fallback
        })
}
