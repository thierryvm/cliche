//! Windows Authenticode (`WinVerifyTrust`) and publisher-subject verification
//! for downloaded update installers.
//!
//! # Complementary to Ed25519 minisign
//!
//! Cliché Studio uses **two independent signatures** on Windows:
//! 1. **Ed25519 minisign** (`tauri-plugin-updater`, fail-closed since PR 1a) —
//!    proves the update package was signed with Cliché's updater key.
//! 2. **Windows Authenticode** (this module, PR 1b) — verifies that Windows
//!    trusts the PE signature chain via `WinVerifyTrust` **and** that the leaf
//!    signing certificate's `Subject` matches Cliché's expected publisher
//!    (never merely "signed by any valid certificate").
//!
//! # Two-phase rollout
//!
//! While SignPath Foundation OSS onboarding is pending, [`REQUIRE_AUTHENTICODE`]
//! is `false`: every Windows update is checked and the exact verdict is logged
//! without blocking upgrades. Once the first SignPath-signed installer is cut,
//! we pin its exact leaf `CN` (never `O=SignPath Foundation` alone, which is
//! shared across unrelated OSS projects) in [`EXPECTED_PUBLISHER_CNS`] and flip
//! [`REQUIRE_AUTHENTICODE`] to `true` (fail-closed).

use std::path::Path;

/// Strict enforcement switch.
///
/// - `false` (phase 1, pre-SignPath): verify and log the exact outcome, never
///   blocking updates that already passed fail-closed Ed25519 minisign.
/// - `true` (phase 2, post-first SignPath release): reject any installer whose
///   Authenticode chain is invalid, missing, or issued to another publisher.
pub const REQUIRE_AUTHENTICODE: bool = false;

/// Exact leaf certificate Common Name (`CN`) values accepted as Cliché Studio's
/// Windows Authenticode publisher.
///
/// Deliberately empty until SignPath Foundation issues Cliché's certificate so
/// we never guess a subject or accept another project's SignPath certificate.
pub const EXPECTED_PUBLISHER_CNS: &[&str] = &[];

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AuthenticodeOutcome {
    /// Signature chain is trusted by Windows AND the leaf signer matches an
    /// expected Cliché Studio publisher `CN`.
    ValidExpectedPublisher {
        publisher: String,
        subject_rdn: String,
    },
    /// Signature chain is trusted by Windows, BUT the signer is NOT Cliché's
    /// expected publisher (e.g. a different vendor or another OSS project).
    ValidUnexpectedPublisher {
        publisher: String,
        subject_rdn: String,
    },
    /// File carries no Authenticode signature.
    Unsigned,
    /// File carries an Authenticode signature that failed Windows trust
    /// verification (tampered digest, expired/revoked cert, untrusted root…).
    InvalidSignature { code: i32 },
    /// Non-Windows platform: Authenticode does not apply.
    NotApplicable,
}

impl AuthenticodeOutcome {
    pub fn log_line(&self) -> String {
        match self {
            Self::ValidExpectedPublisher {
                publisher,
                subject_rdn,
            } => format!(
                "[cliche] authenticode: VALID expected publisher `{publisher}` ({subject_rdn})"
            ),
            Self::ValidUnexpectedPublisher {
                publisher,
                subject_rdn,
            } => {
                format!("[cliche] authenticode: UNEXPECTED publisher `{publisher}` ({subject_rdn})")
            }
            Self::Unsigned => "[cliche] authenticode: UNSIGNED installer".to_owned(),
            Self::InvalidSignature { code } => {
                format!(
                    "[cliche] authenticode: INVALID signature (HRESULT 0x{:08X})",
                    *code as u32
                )
            }
            Self::NotApplicable => "[cliche] authenticode: not applicable on this OS".to_owned(),
        }
    }
}

/// Checks whether a certificate's leaf Common Name (`simple_name`) or parsed
/// `CN=` RDN attribute matches one of `expected_cns` exactly (case-insensitive,
/// trimmed — never a substring match).
pub fn publisher_matches(simple_name: &str, subject_rdn: &str, expected_cns: &[&str]) -> bool {
    if expected_cns.is_empty() {
        return false;
    }

    let simple_norm = simple_name.trim();
    let rdn_cn = extract_rdn_attr(subject_rdn, "CN");

    expected_cns.iter().any(|expected| {
        let want = expected.trim();
        if want.is_empty() {
            return false;
        }
        (!simple_norm.is_empty() && simple_norm.eq_ignore_ascii_case(want))
            || rdn_cn
                .as_deref()
                .is_some_and(|cn| cn.eq_ignore_ascii_case(want))
    })
}

/// Parses an X.500 RDN string (e.g. `CN="Open Source Developer, Jane", O=SignPath Foundation`)
/// and returns the unquoted value of the first matching attribute key (`CN`, `O`, …).
pub fn extract_rdn_attr(subject_rdn: &str, key: &str) -> Option<String> {
    let mut parts: Vec<String> = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;
    let mut chars = subject_rdn.chars().peekable();

    while let Some(ch) = chars.next() {
        match ch {
            '"' => {
                if in_quotes && chars.peek() == Some(&'"') {
                    // Escaped double quote inside quoted RDN value.
                    current.push('"');
                    let _ = chars.next();
                } else {
                    in_quotes = !in_quotes;
                }
            }
            ',' if !in_quotes => {
                parts.push(std::mem::take(&mut current));
            }
            _ => current.push(ch),
        }
    }
    if !current.is_empty() {
        parts.push(current);
    }

    for part in parts {
        let Some((attr, raw_val)) = part.split_once('=') else {
            continue;
        };
        if attr.trim().eq_ignore_ascii_case(key) {
            let val = raw_val.trim();
            if !val.is_empty() {
                return Some(val.to_owned());
            }
        }
    }
    None
}

/// Applies the configured Authenticode policy (`require_strict`).
///
/// In phase 1 (`require_strict == false`), every outcome is accepted after
/// logging. In phase 2 (`require_strict == true`), only
/// [`AuthenticodeOutcome::ValidExpectedPublisher`] (and `NotApplicable` on
/// non-Windows) is allowed to proceed.
pub fn enforce_policy(outcome: &AuthenticodeOutcome, require_strict: bool) -> Result<(), String> {
    if !require_strict {
        return Ok(());
    }

    match outcome {
        AuthenticodeOutcome::ValidExpectedPublisher { .. } | AuthenticodeOutcome::NotApplicable => {
            Ok(())
        }
        AuthenticodeOutcome::ValidUnexpectedPublisher { publisher, .. } => Err(tr!(
            "Signature Authenticode refusée : éditeur inattendu (« {publisher} »).",
            "Authenticode signature refused: unexpected publisher (“{publisher}”)."
        )),
        AuthenticodeOutcome::Unsigned => Err(tr!(
            "Signature Authenticode absente — installation refusée par sécurité.",
            "No Authenticode signature: installation refused for security reasons."
        )),
        AuthenticodeOutcome::InvalidSignature { code } => Err(tr!(
            "Signature Authenticode invalide (0x{:08X}) — installation refusée par sécurité.",
            "Invalid Authenticode signature (0x{:08X}): installation refused for security reasons.",
            *code as u32
        )),
    }
}

/// Verifies Authenticode on raw installer bytes (already authenticated by
/// Ed25519 minisign), logs the exact verdict, and enforces [`REQUIRE_AUTHENTICODE`].
pub fn check_windows_installer_bytes(bytes: &[u8]) -> Result<AuthenticodeOutcome, String> {
    #[cfg(windows)]
    {
        let outcome = verify_bytes_via_temp_file(bytes, EXPECTED_PUBLISHER_CNS)?;
        eprintln!("{}", outcome.log_line());
        enforce_policy(&outcome, REQUIRE_AUTHENTICODE)?;
        Ok(outcome)
    }

    #[cfg(not(windows))]
    {
        let _ = bytes;
        let outcome = AuthenticodeOutcome::NotApplicable;
        enforce_policy(&outcome, REQUIRE_AUTHENTICODE)?;
        Ok(outcome)
    }
}

/// Verifies Authenticode on an existing file path using `expected_cns`.
#[cfg(windows)]
pub fn verify_file_with_publishers(
    path: &Path,
    expected_cns: &[&str],
) -> Result<AuthenticodeOutcome, String> {
    if !path.is_file() {
        return Err(tr!(
            "fichier introuvable pour la vérification Authenticode : {}",
            "file not found for the Authenticode check: {}",
            path.display()
        ));
    }
    winverify_file(path, expected_cns)
}

#[cfg(not(windows))]
pub fn verify_file_with_publishers(
    _path: &Path,
    _expected_cns: &[&str],
) -> Result<AuthenticodeOutcome, String> {
    Ok(AuthenticodeOutcome::NotApplicable)
}

#[cfg(windows)]
fn verify_bytes_via_temp_file(
    bytes: &[u8],
    expected_cns: &[&str],
) -> Result<AuthenticodeOutcome, String> {
    use std::fs;
    use std::sync::atomic::{AtomicU64, Ordering};

    static COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempFileGuard(std::path::PathBuf);
    impl Drop for TempFileGuard {
        fn drop(&mut self) {
            let _ = fs::remove_file(&self.0);
        }
    }

    let id = COUNTER.fetch_add(1, Ordering::Relaxed);
    let pid = std::process::id();
    let temp_path = std::env::temp_dir().join(format!("cliche-authenticode-{pid}-{id}.exe"));
    fs::write(&temp_path, bytes).map_err(|e| {
        tr!(
            "impossible d'écrire le fichier temporaire de vérification Authenticode : {e}",
            "could not write the temporary file of the Authenticode check: {e}"
        )
    })?;
    let guard = TempFileGuard(temp_path);

    verify_file_with_publishers(&guard.0, expected_cns)
}

#[cfg(windows)]
fn winverify_file(path: &Path, expected_cns: &[&str]) -> Result<AuthenticodeOutcome, String> {
    use std::ffi::c_void;
    use std::mem::size_of;
    use std::os::windows::ffi::OsStrExt;

    use windows::core::{GUID, PCWSTR};
    use windows::Win32::Foundation::{HANDLE, HWND};
    use windows::Win32::Security::Cryptography::{
        CERT_CONTEXT, CERT_NAME_RDN_TYPE, CERT_NAME_SIMPLE_DISPLAY_TYPE, CERT_X500_NAME_STR,
    };
    use windows::Win32::Security::WinTrust::{
        WTHelperGetProvCertFromChain, WTHelperGetProvSignerFromChain,
        WTHelperProvDataFromStateData, WinVerifyTrust, WINTRUST_ACTION_GENERIC_VERIFY_V2,
        WINTRUST_DATA, WINTRUST_DATA_0, WINTRUST_FILE_INFO, WTD_CHOICE_FILE, WTD_REVOKE_WHOLECHAIN,
        WTD_STATEACTION_CLOSE, WTD_STATEACTION_VERIFY, WTD_UI_NONE,
    };

    const TRUST_E_NOSIGNATURE: i32 = 0x800B_0100_u32 as i32;
    const TRUST_E_SUBJECT_FORM_UNKNOWN: i32 = 0x800B_0003_u32 as i32;
    const TRUST_E_PROVIDER_UNKNOWN: i32 = 0x800B_0001_u32 as i32;

    let mut wide_path: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();

    let mut file_info = WINTRUST_FILE_INFO {
        cbStruct: size_of::<WINTRUST_FILE_INFO>() as u32,
        pcwszFilePath: PCWSTR(wide_path.as_mut_ptr()),
        hFile: HANDLE::default(),
        pgKnownSubject: std::ptr::null_mut(),
    };

    let mut action: GUID = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    let mut data = WINTRUST_DATA {
        cbStruct: size_of::<WINTRUST_DATA>() as u32,
        dwUIChoice: WTD_UI_NONE,
        fdwRevocationChecks: WTD_REVOKE_WHOLECHAIN,
        dwUnionChoice: WTD_CHOICE_FILE,
        Anonymous: WINTRUST_DATA_0 {
            pFile: &mut file_info,
        },
        dwStateAction: WTD_STATEACTION_VERIFY,
        ..WINTRUST_DATA::default()
    };

    struct StateCloseGuard<'a> {
        action: &'a mut GUID,
        data: &'a mut WINTRUST_DATA,
    }
    impl Drop for StateCloseGuard<'_> {
        fn drop(&mut self) {
            self.data.dwStateAction = WTD_STATEACTION_CLOSE;
            unsafe {
                let _ = WinVerifyTrust(
                    HWND::default(),
                    self.action,
                    (self.data as *mut WINTRUST_DATA).cast::<c_void>(),
                );
            }
        }
    }

    let status = unsafe {
        WinVerifyTrust(
            HWND::default(),
            &mut action,
            (&mut data as *mut WINTRUST_DATA).cast::<c_void>(),
        )
    };
    let guard = StateCloseGuard {
        action: &mut action,
        data: &mut data,
    };

    if status == TRUST_E_NOSIGNATURE
        || status == TRUST_E_SUBJECT_FORM_UNKNOWN
        || status == TRUST_E_PROVIDER_UNKNOWN
    {
        return Ok(AuthenticodeOutcome::Unsigned);
    }

    if status != 0 {
        return Ok(AuthenticodeOutcome::InvalidSignature { code: status });
    }

    let (publisher, subject_rdn) = unsafe {
        let prov_data = WTHelperProvDataFromStateData(guard.data.hWVTStateData);
        if prov_data.is_null() {
            return Ok(AuthenticodeOutcome::InvalidSignature { code: -1 });
        }
        let signer = WTHelperGetProvSignerFromChain(prov_data, 0, false, 0);
        if signer.is_null() {
            return Ok(AuthenticodeOutcome::InvalidSignature { code: -1 });
        }
        let prov_cert = WTHelperGetProvCertFromChain(signer, 0);
        if prov_cert.is_null() || (*prov_cert).pCert.is_null() {
            return Ok(AuthenticodeOutcome::InvalidSignature { code: -1 });
        }
        let cert_ctx: *const CERT_CONTEXT = (*prov_cert).pCert;
        let simple = read_cert_name(cert_ctx, CERT_NAME_SIMPLE_DISPLAY_TYPE, None);
        let rdn_flag: u32 = CERT_X500_NAME_STR.0;
        let rdn = read_cert_name(
            cert_ctx,
            CERT_NAME_RDN_TYPE,
            Some((&rdn_flag as *const u32).cast::<c_void>()),
        );
        (simple, rdn)
    };

    if publisher_matches(&publisher, &subject_rdn, expected_cns) {
        Ok(AuthenticodeOutcome::ValidExpectedPublisher {
            publisher,
            subject_rdn,
        })
    } else {
        Ok(AuthenticodeOutcome::ValidUnexpectedPublisher {
            publisher,
            subject_rdn,
        })
    }
}

#[cfg(windows)]
unsafe fn read_cert_name(
    cert: *const windows::Win32::Security::Cryptography::CERT_CONTEXT,
    name_type: u32,
    type_para: Option<*const std::ffi::c_void>,
) -> String {
    use windows::Win32::Security::Cryptography::CertGetNameStringW;

    let needed = CertGetNameStringW(cert, name_type, 0, type_para, None);
    if needed <= 1 {
        return String::new();
    }
    let mut buf = vec![0u16; needed as usize];
    let written = CertGetNameStringW(cert, name_type, 0, type_para, Some(&mut buf));
    if written <= 1 {
        return String::new();
    }
    let end = buf
        .iter()
        .position(|&ch| ch == 0)
        .unwrap_or((written as usize).saturating_sub(1));
    String::from_utf16_lossy(&buf[..end]).trim().to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extract_rdn_attr_handles_quoted_commas_and_multiple_fields() {
        let subject =
            r#"CN="Open Source Developer, thierryvm", O=SignPath Foundation, L=Vienna, C=AT"#;
        assert_eq!(
            extract_rdn_attr(subject, "CN").as_deref(),
            Some("Open Source Developer, thierryvm")
        );
        assert_eq!(
            extract_rdn_attr(subject, "O").as_deref(),
            Some("SignPath Foundation")
        );
        assert_eq!(extract_rdn_attr(subject, "OU"), None);
    }

    #[test]
    fn publisher_matches_enforces_exact_cn_and_rejects_substrings_or_impostors() {
        let expected = &["Open Source Developer, thierryvm"];

        // Exact match via simple display name or RDN CN passes.
        assert!(publisher_matches(
            "Open Source Developer, thierryvm",
            r#"CN="Open Source Developer, thierryvm", O=SignPath Foundation"#,
            expected
        ));
        assert!(publisher_matches(
            "open source developer, thierryvm",
            "",
            expected
        ));

        // Unrelated SignPath project MUST be rejected (O=SignPath Foundation alone never matches).
        assert!(!publisher_matches(
            "Open Source Developer, Another Project",
            r#"CN="Open Source Developer, Another Project", O=SignPath Foundation"#,
            expected
        ));

        // Substring / prefix impostor MUST be rejected.
        assert!(!publisher_matches(
            "Open Source Developer, thierryvm Evil",
            r#"CN="Open Source Developer, thierryvm Evil""#,
            expected
        ));
        assert!(!publisher_matches(
            "Microsoft Corporation",
            "CN=Microsoft Corporation",
            expected
        ));

        // Empty allow-list matches nobody (fail-closed).
        assert!(!publisher_matches(
            "Open Source Developer, thierryvm",
            "",
            &[]
        ));
    }

    #[test]
    fn enforce_policy_logs_in_phase_1_and_blocks_in_strict_phase_2() {
        let valid_expected = AuthenticodeOutcome::ValidExpectedPublisher {
            publisher: "Open Source Developer, thierryvm".to_owned(),
            subject_rdn: r#"CN="Open Source Developer, thierryvm""#.to_owned(),
        };
        let valid_other = AuthenticodeOutcome::ValidUnexpectedPublisher {
            publisher: "Microsoft Corporation".to_owned(),
            subject_rdn: "CN=Microsoft Corporation".to_owned(),
        };
        let unsigned = AuthenticodeOutcome::Unsigned;
        let invalid = AuthenticodeOutcome::InvalidSignature {
            code: 0x8009_6010_u32 as i32,
        };

        // Phase 1 (log-only): never blocks updates.
        assert!(enforce_policy(&valid_expected, false).is_ok());
        assert!(enforce_policy(&valid_other, false).is_ok());
        assert!(enforce_policy(&unsigned, false).is_ok());
        assert!(enforce_policy(&invalid, false).is_ok());
        assert!(enforce_policy(&AuthenticodeOutcome::NotApplicable, false).is_ok());

        // Phase 2 (strict fail-closed): ONLY ValidExpectedPublisher (or NotApplicable) passes.
        assert!(enforce_policy(&valid_expected, true).is_ok());
        assert!(enforce_policy(&AuthenticodeOutcome::NotApplicable, true).is_ok());
        assert!(enforce_policy(&valid_other, true).is_err());
        assert!(enforce_policy(&unsigned, true).is_err());
        assert!(enforce_policy(&invalid, true).is_err());
    }

    #[cfg(windows)]
    #[test]
    fn winverify_rejects_missing_file_and_detects_unsigned_binary() {
        let missing = std::env::temp_dir().join("cliche-definitely-missing-99999.exe");
        assert!(verify_file_with_publishers(&missing, EXPECTED_PUBLISHER_CNS).is_err());

        let outcome =
            verify_bytes_via_temp_file(b"MZ_not_a_signed_pe_payload", EXPECTED_PUBLISHER_CNS)
                .expect("unsigned probe must return a structured outcome");
        assert_eq!(outcome, AuthenticodeOutcome::Unsigned);
        assert!(enforce_policy(&outcome, true).is_err());
    }

    #[cfg(windows)]
    #[test]
    fn winverify_validates_real_signed_windows_binary_and_rejects_unexpected_publisher() {
        let system_root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".to_owned());
        // Prefer embedded-Authenticode-signed Windows binaries so we exercise
        // both WinVerifyTrust chain validation and leaf Subject CN extraction.
        let candidates = [
            Path::new(&system_root).join("explorer.exe"),
            Path::new(&system_root)
                .join("System32")
                .join("WindowsPowerShell")
                .join("v1.0")
                .join("powershell.exe"),
            Path::new(&system_root).join("System32").join("cmd.exe"),
        ];

        let mut verified_signed = false;
        for target in candidates.into_iter().filter(|p| p.is_file()) {
            let outcome =
                verify_file_with_publishers(&target, &["Open Source Developer, thierryvm"])
                    .expect("WinVerifyTrust on system binary must succeed");

            assert!(
                !matches!(outcome, AuthenticodeOutcome::ValidExpectedPublisher { .. }),
                "Microsoft binary must never match Cliché's expected publisher: {outcome:?}"
            );

            if let AuthenticodeOutcome::ValidUnexpectedPublisher {
                ref publisher,
                ref subject_rdn,
            } = outcome
            {
                assert!(
                    publisher.to_ascii_lowercase().contains("microsoft")
                        || subject_rdn.to_ascii_lowercase().contains("microsoft"),
                    "expected Microsoft subject, got publisher={publisher:?} rdn={subject_rdn:?}"
                );
                assert!(enforce_policy(&outcome, true).is_err());
                assert!(publisher_matches(
                    publisher,
                    subject_rdn,
                    &[publisher.as_str()]
                ));
                verified_signed = true;
                break;
            }
        }
        assert!(
            verified_signed,
            "expected at least one embedded-signed Windows system binary to verify via WinVerifyTrust"
        );
    }
}
