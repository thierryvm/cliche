use super::bench::{BENCH_RUN_TIMEOUT, BENCH_SETTLE};
use super::commands::{known_phase, refused_phase_line, READY_PHASES};
use super::pipeline::{
    film_argument, push_base64, DATA_URL_PREFIX, DECODE_P95_MEASURED, SHOW_FALLBACK,
};
use super::protocol::parse_frame_path;
use super::state::{may_show, FilmTarget};
use super::*;
use crate::capture::MARK_CAPTURE;
use std::fs;
use std::path::Path;
use std::time::Duration;

/// Whether a capability file declares a window, read literally.
fn declares_window(capability: &str, label: &str) -> bool {
    let Some((_, after_key)) = capability.split_once("\"windows\"") else {
        return false;
    };
    let Some(open) = after_key.find('[') else {
        return false;
    };
    let Some(close) = after_key[open..].find(']') else {
        return false;
    };

    let quoted = format!("\"{label}\"");
    after_key[open + 1..open + close]
        .split(',')
        .any(|entry| entry.trim() == quoted)
}

fn acl_would_lock_the_veil_out(has_permissions_dir: bool, veil_is_listed: bool) -> bool {
    has_permissions_dir && !veil_is_listed
}

#[test]
fn the_acl_rule_fires_on_exactly_one_of_its_four_combinations() {
    assert!(!acl_would_lock_the_veil_out(false, false));
    assert!(!acl_would_lock_the_veil_out(false, true));
    assert!(!acl_would_lock_the_veil_out(true, true));
    assert!(
        acl_would_lock_the_veil_out(true, false),
        "this is the one case the build must go red on"
    );
}

#[test]
fn the_capability_reader_recognises_a_window_and_refuses_a_near_miss() {
    let listing = r#"{ "windows": ["main", "veil"], "permissions": [] }"#;
    assert!(declares_window(listing, "main"));
    assert!(declares_window(listing, VEIL_WINDOW_LABEL));

    let only_main = r#"{ "windows": ["main"], "permissions": ["core:default"] }"#;
    assert!(declares_window(only_main, "main"));
    assert!(
        !declares_window(only_main, VEIL_WINDOW_LABEL),
        "this is the shape of default.json, which names `main` and only `main`; reading \
         `veil` into it would disarm the guard"
    );

    let prose = r#"{ "description": "not for the veil window", "windows": ["main"] }"#;
    assert!(!declares_window(prose, VEIL_WINDOW_LABEL));

    let impostors = r#"{ "windows": ["veil2", "veil-decoy", "Veil"] }"#;
    assert!(!declares_window(impostors, VEIL_WINDOW_LABEL));

    assert!(!declares_window("{}", VEIL_WINDOW_LABEL));
    assert!(!declares_window(
        r#"{ "windows": "veil" }"#,
        VEIL_WINDOW_LABEL
    ));
}

#[test]
fn the_veil_window_is_capable_the_day_this_application_gets_an_acl_manifest() {
    let crate_root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let capabilities = crate_root.join("capabilities");

    let mut files = 0;
    let mut listed_main = false;
    let mut listed_veil = false;

    for entry in fs::read_dir(&capabilities)
        .unwrap_or_else(|error| panic!("{} must be readable: {error}", capabilities.display()))
    {
        let path = entry.expect("a directory entry must be readable").path();
        if path.extension().and_then(|extension| extension.to_str()) != Some("json") {
            continue;
        }

        let text = fs::read_to_string(&path)
            .unwrap_or_else(|error| panic!("{} must be readable: {error}", path.display()));
        files += 1;
        listed_main |= declares_window(&text, crate::ipc::MAIN_WINDOW_LABEL);
        listed_veil |= declares_window(&text, VEIL_WINDOW_LABEL);
    }

    assert!(
        files > 0,
        "no capability file was found in {}; this test would then pass whatever the \
         application declares",
        capabilities.display()
    );
    assert!(
        listed_main,
        "`main` is declared in capabilities/default.json and the scan did not find it, so \
         the scan - not the application - is what is broken"
    );

    assert!(
        !acl_would_lock_the_veil_out(crate_root.join("permissions").is_dir(), listed_veil),
        "src-tauri/permissions/ now exists, so tauri-build generates an application ACL \
         manifest and the ACL check starts running on this crate's OWN commands (ipc.rs \
         quotes the condition). The `{VEIL_WINDOW_LABEL}` window is listed in no capability \
         file under {}, so veil_painted, veil_selected and veil_dismissed would all be \
         refused and captures would stop working. Add `{VEIL_WINDOW_LABEL}` to the \
         `windows` array of a capability granting what the veil needs.",
        capabilities.display()
    );
}

#[test]
fn the_five_labels_are_the_ones_the_report_has_to_show_in_order() {
    let pipeline = [
        MARK_CAPTURE,
        MARK_TRANSPORT,
        MARK_DECODED,
        MARK_SHOWN,
        MARK_PAINTED,
    ];

    assert_eq!(
        pipeline,
        ["capture", "transport", "decoded", "shown", "painted"]
    );

    for (index, label) in pipeline.iter().enumerate() {
        assert!(
            !pipeline[index + 1..].contains(label),
            "`{label}` appears twice in the pipeline"
        );
    }
}

#[test]
fn the_fallback_outlasts_a_slow_decode_and_still_fires_before_the_bench_gives_up() {
    assert!(
        SHOW_FALLBACK > DECODE_P95_MEASURED * 2,
        "{SHOW_FALLBACK:?} is not more than twice the measured decode p95 \
         ({DECODE_P95_MEASURED:?}): healthy runs would be shown by the fallback and \
         then discarded, and the report would blame the pipeline"
    );

    assert!(
        SHOW_FALLBACK < BENCH_RUN_TIMEOUT,
        "a fallback the benchmark outlives is a fallback the benchmark hides"
    );
}

#[test]
fn the_show_rule_is_a_pure_decision_over_three_numbers() {
    assert!(may_show(4, 3, 4), "the current run, not yet shown");
    assert!(!may_show(4, 4, 4), "this run has already been shown");
    assert!(!may_show(4, 5, 4), "a newer run is already on screen");
    assert!(
        !may_show(4, 3, 3),
        "stale: run 3 acknowledged while run 4 is in flight"
    );
    assert!(!may_show(4, 3, 5), "a run that was never started");
    assert!(
        !may_show(0, 0, 0),
        "before the first capture there is nothing to show"
    );
}

#[test]
fn a_refusal_never_takes_the_pointer_away_from_the_window_showing_it() {
    assert!(
        AfterSelection::of(true).click_through(),
        "the copy worked, the capture is over, and a veil that still \
         answered the pointer would be a full-screen sheet of glass over \
         the desktop the user can once again see through it"
    );
    assert!(
        !AfterSelection::of(false).click_through(),
        "a refusal leaves the veil up SO THAT the user can act on it - \
         correct the selection, or dismiss the message. Letting the cursor \
         through takes both away"
    );

    assert_ne!(AfterSelection::of(true), AfterSelection::of(false));
}

#[test]
fn a_ready_phase_is_matched_against_a_closed_list_and_nothing_else_gets_in() {
    for phase in READY_PHASES {
        assert_eq!(known_phase(phase), Some(phase));
    }

    for impostor in [
        "",
        " ",
        "unknown",
        "Loaded",
        "loaded ",
        " loaded",
        "show entered",
        "loaded\nshow-entered",
        "loaded\r\n[cliche] veil: ready `show-entered` at 0.0 ms since startup",
        "\u{1b}[2Kloaded",
        "loaded\u{1b}[31m",
    ] {
        assert_eq!(
            known_phase(impostor),
            None,
            "`{}` is not one of {READY_PHASES:?} and must be refused",
            impostor.escape_debug()
        );
    }
}

#[test]
fn a_known_phase_is_printed_from_this_crate_s_table_and_never_from_the_page() {
    let arrived = String::from("loaded");
    let matched = known_phase(&arrived).expect("`loaded` is a known phase");

    assert_eq!(matched, "loaded");
    assert!(
        !std::ptr::eq(matched.as_ptr(), arrived.as_ptr()),
        "the phase printed must be this crate's own string, never the caller's bytes"
    );
}

#[test]
fn a_refused_phase_is_reported_without_one_byte_of_what_arrived() {
    let hostile = "loaded\n[cliche] veil: ready `show-entered` at 0.0 ms since startup";
    let line = refused_phase_line(hostile.len());

    assert!(
        !line.contains(hostile),
        "the refusal must not echo what arrived: {line}"
    );
    assert!(
        !line.contains('\n') && !line.contains('\u{1b}'),
        "one refusal is one line, and it carries no escape sequence: {line}"
    );
    assert!(
        line.contains("REFUSED"),
        "the line must say the phase was not recorded, not merely that it was odd: {line}"
    );
    assert!(
        line.contains(&hostile.len().to_string()),
        "the length is what tells a typo from an attempt, and it is all that may be \
         reported: {line}"
    );
}

#[test]
fn exactly_one_of_the_two_paths_may_show_a_run_and_a_stale_one_may_not() {
    let veil = Veil::new(Transport::CustomProtocolBmp);
    let run = veil.next_run();

    assert!(veil.claim_show(run), "the first arrival shows the veil");
    assert!(
        !veil.claim_show(run),
        "the second arrival must do NOTHING: a second `show()` raises the window \
         again over whatever the user has moved on to"
    );

    assert!(
        !veil.claim_show(run + 1),
        "no such run has been started; an acknowledgement naming it is not one"
    );
    assert!(
        !veil.claim_show(0),
        "0 is what the page holds when nothing is on screen"
    );

    let next = veil.next_run();
    assert!(
        !veil.claim_show(run),
        "run {run} is over; its late acknowledgement must not wake the window"
    );
    assert!(veil.claim_show(next), "the run in flight is still showable");
}

#[test]
fn releasing_a_capture_stops_a_fallback_from_raising_the_veil_afterwards() {
    let veil = Veil::new(Transport::CustomProtocolBmp);
    let run = veil.next_run();

    veil.release(run);

    assert!(
        !veil.claim_show(run),
        "a released capture must be showable by neither path"
    );
}

#[test]
fn closing_one_run_never_burns_the_claim_of_the_run_that_replaced_it() {
    let veil = Veil::new(Transport::CustomProtocolBmp);

    let first = veil.next_run();
    assert!(veil.claim_show(first), "run 1 must be claimable");

    let second = veil.next_run();

    veil.release(first);

    assert!(
        veil.claim_show(second),
        "run {second} was never shown, and closing run {first} must not have taken its \
         claim: the shortcut would do nothing from here on"
    );
}

#[test]
fn a_fresh_veil_holds_no_frame_so_a_selection_before_a_capture_is_refused() {
    let veil = Veil::new(Transport::CustomProtocolBmp);

    assert!(veil.frame().is_none());
}

#[test]
fn ending_a_capture_releases_the_staged_payload_and_not_only_the_frame() {
    let veil = Veil::new(Transport::CustomProtocolBmp);
    *veil.pending() = Some((1, vec![0xAB; 32]));
    *veil.frame() = None;

    veil.release(1);

    assert!(
        veil.pending().is_none(),
        "the staged screen must not outlive the capture that staged it"
    );
    assert!(veil.frame().is_none());
}

#[test]
fn the_default_transport_is_the_one_that_does_not_encode() {
    assert_eq!(Transport::parse(None).0, Transport::CustomProtocolBmp);
    assert_eq!(Transport::parse(None).1, None, "a default is not a warning");
}

#[test]
fn both_transports_can_be_selected_by_name_whatever_the_case() {
    assert_eq!(
        Transport::parse(Some("bmp")).0,
        Transport::CustomProtocolBmp
    );
    assert_eq!(Transport::parse(Some("png")).0, Transport::DataUrlPng);
    assert_eq!(Transport::parse(Some("  PNG  ")).0, Transport::DataUrlPng);
    assert_eq!(
        Transport::parse(Some("Bmp")).0,
        Transport::CustomProtocolBmp
    );
}

#[test]
fn an_unknown_transport_falls_back_but_says_so_loudly() {
    let (transport, warning) = Transport::parse(Some("data-url"));

    assert_eq!(transport, Transport::CustomProtocolBmp);
    let warning = warning.expect("an unknown value must produce a warning");
    assert!(
        warning.contains("data-url"),
        "the bad value must be quoted: {warning}"
    );
    assert!(
        warning.contains("bmp") && warning.contains("png"),
        "{warning}"
    );
    assert!(
        warning.contains("FALLING BACK"),
        "the message must say the measurement is not the one asked for: {warning}"
    );
}

#[test]
fn a_frame_path_yields_its_run_number_and_nothing_else_does() {
    assert_eq!(parse_frame_path("/frame/1.bmp"), Some(1));
    assert_eq!(parse_frame_path("/frame/4096.bmp"), Some(4096));

    assert_eq!(parse_frame_path("/frame/1.png"), None);
    assert_eq!(parse_frame_path("/frame/.bmp"), None);
    assert_eq!(parse_frame_path("/frame/-1.bmp"), None);
    assert_eq!(parse_frame_path("/"), None);
    assert_eq!(parse_frame_path("/../frame/1.bmp"), None);
}

#[test]
fn the_windows_origin_matches_what_the_csp_has_to_allow() {
    #[cfg(windows)]
    {
        assert_eq!(VEIL_ORIGIN, "http://cliche.localhost");
        assert!(
            VEIL_ORIGIN.ends_with(&format!("{VEIL_SCHEME}.localhost")),
            "Tauri serves a custom scheme at http://<scheme>.localhost on Windows"
        );
    }
    #[cfg(not(windows))]
    {
        assert_eq!(VEIL_ORIGIN, "cliche://localhost");
        assert!(
            VEIL_ORIGIN.starts_with(&format!("{VEIL_SCHEME}://")),
            "Tauri serves a custom scheme at <scheme>://localhost on macOS and Linux"
        );
    }
}

#[test]
fn the_csp_allows_the_veil_origin_and_no_protocol_this_build_does_not_serve() {
    const CONFIG: &str = include_str!("../../tauri.conf.json");

    assert!(
        CONFIG.matches("http://cliche.localhost").count() == 2,
        "both `csp` and `devCsp` have to allow http://cliche.localhost for Windows"
    );
    assert!(
        CONFIG.matches("cliche:").count() == 2,
        "both `csp` and `devCsp` have to allow cliche: for macOS and Linux"
    );
    assert!(
        !CONFIG.contains("asset"),
        "`asset:` / `http://asset.localhost` allow a source for a protocol \
         this build does not serve: no `assetProtocol` in the config, \
         `tauri` built with `features = []`, no `convertFileSrc` in the \
         repository. Removed 4 September 2026 - if the asset protocol is \
         ever genuinely enabled, this assertion is the place to say so."
    );
}

#[test]
fn base64_matches_the_worked_examples_from_rfc_4648() {
    let cases = [
        (&b""[..], ""),
        (&b"f"[..], "Zg=="),
        (&b"fo"[..], "Zm8="),
        (&b"foo"[..], "Zm9v"),
        (&b"foob"[..], "Zm9vYg=="),
        (&b"fooba"[..], "Zm9vYmE="),
        (&b"foobar"[..], "Zm9vYmFy"),
    ];

    for (input, expected) in cases {
        let mut encoded = String::new();
        push_base64(input, &mut encoded);
        assert_eq!(encoded, expected, "encoding {input:?}");
    }
}

#[test]
fn base64_output_can_never_break_out_of_a_javascript_string_literal() {
    let every_byte: Vec<u8> = (0..=255u8).collect();
    let mut encoded = String::new();
    push_base64(&every_byte, &mut encoded);

    assert!(
        encoded.bytes().all(|byte| byte.is_ascii_alphanumeric()
            || byte == b'+'
            || byte == b'/'
            || byte == b'='),
        "base64 emitted a character outside its alphabet"
    );
    assert!(!encoded.contains('"') && !encoded.contains('\\') && !encoded.contains('\n'));
    assert!(!DATA_URL_PREFIX.contains('"') && !DATA_URL_PREFIX.contains('\\'));
}

#[test]
fn base64_grows_the_payload_by_a_third_which_is_transport_b_s_extra_cost() {
    let mut encoded = String::new();
    push_base64(&vec![0u8; 3_000], &mut encoded);

    assert_eq!(encoded.len(), 4_000);
}

#[test]
fn no_bench_is_scheduled_unless_a_positive_count_is_asked_for() {
    assert_eq!(parse_bench(None), (None, None));
    assert_eq!(parse_bench(Some("20")).0, Some(20));
    assert_eq!(parse_bench(Some(" 20 ")).0, Some(20));
}

#[test]
fn a_bench_count_that_is_not_a_count_is_reported_not_ignored() {
    let (runs, warning) = parse_bench(Some("twenty"));

    assert_eq!(runs, None);
    let warning = warning.expect("a bad count must be reported");
    assert!(warning.contains("twenty"), "{warning}");
    assert!(
        warning.contains("NO benchmark"),
        "silence here looks exactly like a benchmark that was never asked for: {warning}"
    );

    assert_eq!(parse_bench(Some("0")).0, None);
    assert!(
        parse_bench(Some("0")).1.is_some(),
        "zero runs must be explained"
    );
    assert_eq!(parse_bench(Some("-3")).0, None);
}

#[test]
fn the_benchmark_hides_the_veil_between_runs_for_long_enough_to_mean_something() {
    assert!(
        BENCH_SETTLE >= Duration::from_millis(100),
        "too short a settle makes `shown` measure nothing"
    );
    assert!(
        BENCH_RUN_TIMEOUT > BENCH_SETTLE,
        "a run must be allowed more time than the pause before it"
    );
}

#[test]
fn a_veil_is_given_up_only_when_its_page_never_answered() {
    let veil = Veil::new(Transport::CustomProtocolBmp);
    let run = veil.next_run();
    assert!(veil.is_unanswered(run));
    // A newer capture has its own countdown.
    assert!(!veil.is_unanswered(run + 1));

    veil.page_answered();
    assert!(!veil.is_unanswered(run));
    // The page answers once and stays alive for the captures that follow.
    let next = veil.next_run();
    assert!(!veil.is_unanswered(next));
}

#[test]
fn an_ordinary_capture_never_starts_a_recording() {
    let screen = crate::film_zone::Screen {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
    };
    let veil = Veil::new(Transport::CustomProtocolBmp);
    let filmed = veil.next_run();
    let target = FilmTarget {
        monitor: 7,
        screen,
        video: Some(crate::video::Quality::Sharp),
    };
    veil.set_film(Some((filmed, target)));
    assert_eq!(veil.films(filmed), Some(target));

    let copied = veil.next_run();
    assert_eq!(veil.films(copied), None);
    veil.set_film(None);
    assert_eq!(veil.films(filmed), None);
}

#[test]
fn the_page_receives_the_proposed_zone_as_bare_numbers() {
    let zone = crate::geometry::PhysicalRect::new(10, 20, 640, 360).expect("a real zone");
    assert_eq!(
        film_argument(Some(zone), true),
        "{zone:[10,20,640,360],video:true}"
    );
    assert_eq!(film_argument(None, false), "{zone:null,video:false}");
}
