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

    let detected = detect_secret_boxes(&words, None);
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

    let detected = detect_secret_boxes(&words, None);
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

    let detected = detect_secret_boxes(&words, None);
    assert_eq!(detected.len(), 2, "expected 2 secrets, got: {detected:?}");
    assert!(detected.iter().any(|b| b.kind == "Secret / Mot de passe"));
    assert!(detected.iter().any(|b| b.kind == "Jeton Bearer"));
}

/// Lines of a terminal: every character as wide, words apart by one space.
fn screen(lines: &[&str]) -> Vec<OcrWord> {
    let mut words = Vec::new();
    for (row, line) in lines.iter().enumerate() {
        let mut column = 0;
        for text in line.split(' ') {
            let width = text.chars().count();
            if width > 0 {
                words.push(word(
                    text,
                    column as f64 * 10.0,
                    row as f64 * 20.0,
                    width as f64 * 10.0 - 1.0,
                    12.0,
                ));
            }
            column += width + 1;
        }
    }
    words
}

/// What stays readable: every character whose middle no mask covers.
fn left_in_view(lines: &[&str]) -> String {
    let boxes = detect_secret_boxes(&screen(lines), None);
    lines
        .iter()
        .enumerate()
        .map(|(row, line)| {
            line.chars()
                .enumerate()
                .filter(|(column, _)| {
                    let (x, y) = (*column as f64 * 10.0 + 5.0, row as f64 * 20.0 + 6.0);
                    !boxes
                        .iter()
                        .any(|b| x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h)
                })
                .map(|(_, letter)| letter)
                .collect::<String>()
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// Fake values, one per rule. The secret is between `{` and `}`.
#[test]
fn nothing_of_the_secret_stays_in_view() {
    let scenes = [
        "STRIPE_SECRET_KEY={sk_live_51HqT2fakefakefakefake}",
        "SMTP_PASS={mailer-9042-xk}",
        "whsec: {whsec_9aPfakefake2fakefake7Q}",
        "HF {hf_AbCd1234EfGh5678IjKl9012}",
        "\"access_token\":\"{RbBse4vQkb5cGYM48V7d2KV7LWGv}\"",
        "\"password\": \"{Bruxelles!77}\",",
        "password: '{hunter2-Ete2026}',",
        "Mot de passe : {Soleil2026!}",
        "Mot de passe : {tournesol}",
        "Password {Sunshine#2026}",
        "Clé de sécurité réseau : {citron-vert-4471}",
        "Clé privée = {9f8e7d6c5b4a}",
        "X-Api-Key: {0f1e2d3c4b5a69788796a5b4c3d2e1f0}",
        "url {postgres://admin:S3cr3tPwd99@db.example.com:5432/app}",
        "GET https://api.demo.be/v1?access_token={ab12cd34ef}",
        "User=sa;Password={P4ssw0rd!Sql};",
        "$ mysql -u root -p{R00tP4ss} app",
        "$ docker login --username ci --password {Harbour#5521}",
        "$ curl -u admin:{Lune!dOr88} https://api.demo.be",
        "Téléphone : {+32 470 12 34 56}",
        "Tél. {06 12 34 56 78}",
        "GSM {0470/12.34.56}",
        "IBAN {BE68 5390 0754 7034}",
        "IBAN {FR76 3000 6000 0112 3456 7890 189}",
        "Carte {4111 1111 1111 1111} valide",
        "Carte {5555-5555-5555-4444} cryptogramme : {737}",
        "Registre national {85.07.30-033.28}",
        "IP {2001:db8:85a3::8a2e:370:7334}",
        "IP {http://192.168.1.42:3000}",
        "Contact {<compta@atelier-demo.be>}",
        "hook {https://hooks.slack.com/services/T000/B000/fake}",
        "eyJ in one word {eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJkZW1vIn0.c2lnbmF0dXJl}",
    ];
    for scene in scenes {
        let shown = left_in_view(&[&scene.replace(['{', '}'], "")]);
        for secret in scene.split('{').skip(1).filter_map(|s| s.split('}').next()) {
            for piece in secret.split(' ') {
                assert!(!shown.contains(piece), "{scene}: still reads {shown:?}");
            }
            // Not even its first or its last letters, next to what stays.
            let whole: String = scene.replace(['{', '}'], "");
            let kept = whole.len() - secret.len();
            assert!(
                shown.len() <= kept,
                "{scene}: too much is left in {shown:?}"
            );
        }
    }
}

#[test]
fn a_key_block_is_masked_whole_and_its_frame_stays() {
    let shown = left_in_view(&[
        "-----BEGIN OPENSSH PRIVATE KEY-----",
        "b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtz",
        "QyNTUxOQAAACfake==",
        "-----END OPENSSH PRIVATE KEY-----",
        "$ ls",
    ]);
    assert!(shown.contains("BEGIN") && shown.contains("$ ls"));
    assert!(
        !shown.contains("b3Blb") && !shown.contains("fake"),
        "{shown}"
    );
}

#[test]
fn a_key_block_without_its_last_line_is_masked_even_in_pieces() {
    // As Tesseract returns it, with an end that is out of the capture.
    let words = vec![
        word("-----BEGIN", 14.0, 10.0, 80.0, 12.0),
        word("PRIVATE", 104.0, 10.0, 57.0, 12.0),
        word("KEY-----", 171.0, 10.0, 60.0, 12.0),
        word(
            "0K3Dsz6SzwZ97pfkZpmzSG2SLPh3sgLAbzG6HN",
            15.0,
            30.0,
            423.0,
            12.0,
        ),
        word("6fCewy9m89HyUB", 438.0, 30.0, 118.0, 12.0),
        word("9XRBwm7EbK", 15.0, 50.0, 83.0, 12.0),
        word("4624", 103.0, 50.0, 36.0, 12.0),
        word("81q/wEzgGV4qtbPR6oL", 143.0, 50.0, 171.0, 12.0),
        word("Qz81==", 15.0, 70.0, 60.0, 12.0),
        word("Terminé", 15.0, 90.0, 60.0, 12.0),
        word("sans", 85.0, 90.0, 30.0, 12.0),
        word("erreur", 125.0, 90.0, 50.0, 12.0),
    ];
    let boxes = detect_secret_boxes(&words, None);
    for (at, piece) in words.iter().enumerate() {
        let covered = boxes.iter().any(|b| {
            b.x <= piece.x && b.x + b.w >= piece.x + piece.w && b.y < piece.y && b.y + b.h > piece.y
        });
        assert_eq!(covered, (3..9).contains(&at), "`{}`: {boxes:?}", piece.text);
    }
}

#[test]
fn a_token_wrapped_by_the_terminal_is_masked_on_every_line() {
    let shown = left_in_view(&[
        "eyJhbGciOiJIUzI1NiJ9eyJzdWIiOiJkZW1vMTIzNDU2Nzg5MCJ9",
        "c2lnbmF0dXJl0f1E2d3C4b5A69788796a5B4c3D2e1F0",
        "Terminé en 3 secondes",
    ]);
    assert_eq!(shown.trim(), "Terminé en 3 secondes");
}

#[test]
fn a_key_the_reader_cut_in_pieces_is_masked_whole() {
    // As Windows and Tesseract return it: an underscore read as a space, and gaps
    // too narrow to be one.
    let words = vec![
        word("sk", 10.0, 10.0, 16.0, 12.0),
        word("live_51HqT2", 36.0, 10.0, 90.0, 12.0),
        word("proj", 130.0, 10.0, 30.0, 12.0),
        word("9aB8cD7eF6gH5", 164.0, 10.0, 110.0, 12.0),
        word("io", 277.0, 10.0, 14.0, 12.0),
        word("Copier", 330.0, 10.0, 50.0, 12.0),
    ];
    let boxes = detect_secret_boxes(&words, None);
    for piece in &words[..5] {
        let covered = boxes
            .iter()
            .any(|b| b.x <= piece.x && b.x + b.w >= piece.x + piece.w);
        assert!(covered, "`{}` stays in view: {boxes:?}", piece.text);
    }
    assert!(boxes.iter().all(|b| b.x + b.w < 330.0), "{boxes:?}");
}

#[test]
fn the_field_under_its_label_is_masked() {
    let shown = left_in_view(&["Mot de passe", "Tournesol#48", "Enregistrer"]);
    assert_eq!(shown, "Mot de passe\n\nEnregistrer");
}

/// One false alarm costs a Ctrl+Z, but twenty would make people switch it off.
#[test]
fn ordinary_screens_are_left_alone() {
    let lines = [
        "Mot de passe : modifié il y a 3 mois. Jeton d'accès : aucun.",
        "Mot de passe oublié ? Afficher le mot de passe",
        "Password must contain 8 characters. Token limit: 200 per day",
        "type Login = { password: string; token?: string | null };",
        "const tokenizer = new Tokenizer({ maxTokens: 4096 });",
        "commit 45cbca2f0d1e2b3a4c5d6e7f8091a2b3c4d5e6f7",
        "node_modules/.pnpm/vite@5.4.21_@types+node@20.19.0/node_modules/vite",
        "src/components/editor/__tests__/BlurTool2.test.tsx:42:11",
        "handleSaveAndCopyToClipboardWithToastV2(selectedCaptureIds.length)",
        "a_batch_is_twenty_runs_because_a_ten_run_p95_is_only_the_maximum",
        "C:\\Projects\\demo\\target\\release\\Cliche_0.6.7_x64-setup.exe",
        "Facture FACTURE-2026-12-000417 du 25/12/2026, total 1 234,56 EUR",
        "Référence interne 02 345 67 89, lot 2024 2025 2026 2027",
        "Version 10.0.19045 (build 26100.2605), 9:00-17:30, 14:03:22.118",
        "PWD=/home/demo API_KEY=${API_KEY} password=process.env.PASSWORD",
        "secrets::detect_secret_boxes(&words) icons/128x128@2x.png",
        "samples 3, 20, 11, 1, 16, 5, 19, 7, 12",
    ];
    for line in lines {
        let boxes = detect_secret_boxes(&screen(&[line]), None);
        assert!(boxes.is_empty(), "{line}: {boxes:?}");
    }
}

/// One line of text, 9 pixels a letter, cut in words where the spaces are.
fn line(text: &str, y: f64) -> Vec<OcrWord> {
    let mut at = 0;
    let mut words = Vec::new();
    for piece in text.split(' ') {
        let length = piece.chars().count();
        words.push(word(
            piece,
            10.0 + 9.0 * at as f64,
            y,
            9.0 * length as f64,
            16.0,
        ));
        at += length + 1;
    }
    words
}

/// Whether the last word of the line is under a mask.
fn hides_the_end_of(text: &str) -> bool {
    let words = line(text, 40.0);
    let Some(last) = words.last() else {
        return false;
    };
    let middle = last.x + last.w * 0.75;
    detect_secret_boxes(&words, None)
        .iter()
        .any(|found| found.x <= middle && found.x + found.w >= last.x + last.w)
}

#[test]
fn a_password_is_found_however_the_colon_was_read() {
    for text in [
        "Mot de passe : Faux-Soleil2026!",
        "Mot de passe :Faux-Soleil2026!",
        "Mot de passe: Faux-Soleil2026!",
        "Mot de passe:Faux-Soleil2026!",
        "Mot de passe . Faux-Soleil2026!",
        "Mot de passe • Faux-Soleil2026!",
        "22 Mot de passe - Faux-Soleil2026!",
        "Password:Lune-Verte99?",
        "mdp:hibou-violet",
    ] {
        assert!(hides_the_end_of(text), "left in view: {text}");
    }
}

#[test]
fn a_key_cut_by_the_width_of_a_tab_is_found() {
    for text in [
        "github_pat_11FA9",
        "github_pat_11FAUX0ab…",
        "github_pat_11FAUX0ab...",
        "github pat 11FAUX0ab",
        "github_pat_llFAUX0ab",
        "ghp_9aK2…",
        "ghp_9aK2...",
        "sk-proj-9aK2",
    ] {
        assert!(hides_the_end_of(text), "left in view: {text}");
    }
}

#[test]
fn names_of_keys_and_their_documentation_stay_readable() {
    for text in [
        "ghp_…",
        "github_pat_…",
        "sk-...",
        "github_path",
        "sk-learn",
        "mot de passe : obligatoire",
        "mot de passe - oublié",
        "Password:string",
    ] {
        assert!(
            detect_secret_boxes(&line(text, 40.0), None).is_empty(),
            "masked for nothing: {text}"
        );
    }
}

/// What the Windows reader really made of five editor windows full of invented keys.
#[test]
fn what_windows_reads_of_tabs_and_labels_is_masked() {
    #[derive(serde::Deserialize)]
    struct Reading {
        seed: u32,
        /// Name, then left, top, right, bottom.
        secrets: Vec<(String, [f64; 4])>,
        full: Vec<OcrWord>,
        crop: Vec<OcrWord>,
    }
    let readings: Vec<Reading> =
        serde_json::from_str(include_str!("../../tests/fixtures/windows-readings.json"))
            .expect("the readings parse");
    let mut left = Vec::new();
    for reading in &readings {
        // The picture, letters as bars: what was read, and the keys that were not.
        let mut picture = GrayImage::from_pixel(2_800, 1_000, image::Luma([48]));
        let mut write = |left: f64, right: f64, top: f64, bottom: f64| {
            for x in (left as u32..right as u32).filter(|x| x % 6 < 2) {
                for y in top as u32..bottom as u32 {
                    picture.put_pixel(x, y, image::Luma([216]));
                }
            }
        };
        for word in &reading.full {
            write(word.x, word.x + word.w, word.y, word.y + word.h);
        }
        for (_, [x0, y0, x1, y1]) in &reading.secrets {
            let (middle, half) = ((y0 + y1) / 2.0, (y1 - y0) / 4.0);
            write(*x0, *x1, middle - half, middle + half);
        }
        let picture = Some(&picture);
        let mut boxes = detect_secret_boxes(&reading.full, picture);
        boxes.extend(detect_secret_boxes(&reading.crop, picture));
        let words = [&reading.full[..], &reading.crop[..]].concat();
        mask_beside_keys(&words, picture, &mut boxes);
        for harmless in ["notes.txt", "package.json", "normale", "Preferences"] {
            for word in reading.full.iter().filter(|word| word.text == harmless) {
                let hidden = boxes.iter().any(|b| {
                    b.y <= word.y
                        && b.y + b.h >= word.y
                        && b.x < word.x + word.w
                        && b.x + b.w > word.x
                });
                assert!(!hidden, "{harmless} was masked in {}", reading.seed);
            }
        }
        for (name, [x0, y0, x1, y1]) in &reading.secrets {
            let y = (y0 + y1) / 2.0;
            let covered = (0..=10)
                .filter(|step| {
                    let x = x0 + (x1 - x0) * f64::from(*step) / 10.0;
                    boxes
                        .iter()
                        .any(|b| (b.x..=b.x + b.w).contains(&x) && (b.y..=b.y + b.h).contains(&y))
                })
                .count();
            // The names are drawn a little wider here than they were.
            if covered < 9 {
                left.push(format!("{} {name}: {covered}/11", reading.seed));
            }
        }
    }
    assert!(left.is_empty(), "left in view: {left:#?}");
}

/// Six pieces for one key, read by Windows on a tab that it drew itself.
#[test]
fn a_key_in_crumbs_is_masked() {
    let read = |text: &str, x: f64, y: f64, w: f64, h: f64| OcrWord {
        text: text.to_owned(),
        x,
        y,
        w,
        h,
    };
    let words = [
        read("courses.txt", 20.0, 65.0, 60.0, 9.0),
        read("gith", 270.0, 65.0, 20.0, 12.0),
        read("u", 292.0, 68.0, 5.0, 6.0),
        read("b_pat_", 299.0, 65.0, 33.0, 12.0),
        read("I", 333.0, 65.0, 4.0, 9.0),
        read("I", 340.0, 65.0, 4.0, 9.0),
        read("G48ML03HGOgu.", 346.0, 65.0, 96.0, 12.0),
        read("README.md", 520.0, 65.0, 60.0, 9.0),
    ];
    let boxes = detect_secret_boxes(&words, None);
    assert_eq!(boxes.len(), 1, "{boxes:?}");
    assert!(boxes[0].x <= 270.0 && boxes[0].x + boxes[0].w >= 442.0);
}

#[test]
fn a_github_key_with_blurred_letters_is_masked() {
    for text in [
        "github9at_11SHQ81X",
        "gitr,ubJat IIUJZDE_",
        "github_pat llR8Q6G",
    ] {
        assert!(
            !detect_secret_boxes(&line(text, 40.0), None).is_empty(),
            "{text}"
        );
    }
    for text in [
        "github actions 11 jobs",
        "gitchat link",
        "github_pat_… à créer",
    ] {
        assert!(
            detect_secret_boxes(&line(text, 40.0), None).is_empty(),
            "{text}"
        );
    }
}

#[test]
fn a_key_whose_beginning_was_read_is_masked_whatever_the_rest_became() {
    let (mut x, mut words) = (16.0, Vec::new());
    for (text, w) in [("ghp_j", 46.0), ("y", 10.0), ("11", 17.0), ("ypkr", 38.0)] {
        words.push(OcrWord {
            text: text.to_owned(),
            x,
            y: 316.0,
            w,
            h: 15.0,
        });
        x += w + 1.0;
    }
    let boxes = detect_secret_boxes(&words, None);
    assert!(
        boxes
            .iter()
            .any(|one| one.x <= 16.0 && one.x + one.w >= x - 1.0),
        "{boxes:?}"
    );
}

#[test]
fn an_address_cut_by_the_reader_is_masked_whole() {
    let line = |texts: &[&str]| -> Vec<OcrWord> {
        let mut x = 10.0;
        texts
            .iter()
            .map(|text| {
                let w = text.len() as f64 * 10.0;
                let placed = word(text, x, 20.0, w, 18.0);
                x += w + 10.0;
                placed
            })
            .collect()
    };
    for cut in [
        &["EMAIL=camille@lune.", "example"][..],
        &["camille@lune.", "example"],
        &["camille", "@lune.example"],
        &["camille@", "lune", ".example"],
    ] {
        let words = line(cut);
        let found = detect_secret_boxes(&words, None);
        assert_eq!(found.len(), cut.len(), "{cut:?}: {found:?}");
        assert!(found.iter().all(|mask| mask.kind == "E-mail"));
    }
    for prose in [
        &["voir", "bob@lune.", "Merci"][..],
        &["fin", "de", "phrase.", "ensuite"],
        &["@media", "print"],
    ] {
        let words = line(prose);
        assert!(detect_secret_boxes(&words, None).is_empty(), "{prose:?}");
    }
}
