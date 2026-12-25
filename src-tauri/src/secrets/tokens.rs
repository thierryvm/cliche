//! What gives a secret away inside ONE word: a known prefix, the shape of random
//! characters, an address, or a `key=value` pair glued together.

/// Known beginnings of keys and tokens, with the shortest whole length worth
/// masking. The length keeps `npm_config_cache` and `hf_hub` readable.
const PREFIXES: [(&str, usize, &str); 41] = [
    ("sk-", 11, "Clé API"),
    ("sk_live_", 16, "Clé Stripe"),
    ("sk_test_", 16, "Clé Stripe"),
    ("rk_live_", 16, "Clé Stripe"),
    ("rk_test_", 16, "Clé Stripe"),
    ("pk_live_", 16, "Clé Stripe"),
    ("whsec_", 16, "Clé Stripe"),
    ("ghp_", 12, "Token GitHub"),
    ("gho_", 12, "Token GitHub"),
    ("ghu_", 12, "Token GitHub"),
    ("ghs_", 12, "Token GitHub"),
    ("ghr_", 12, "Token GitHub"),
    ("github_pat_", 19, "Token GitHub"),
    ("glpat-", 14, "Token GitLab"),
    ("gldt-", 14, "Token GitLab"),
    ("xoxb-", 13, "Token Slack"),
    ("xoxp-", 13, "Token Slack"),
    ("xoxa-", 13, "Token Slack"),
    ("xoxe.", 13, "Token Slack"),
    ("xapp-", 13, "Token Slack"),
    ("AIza", 12, "Clé Google API"),
    ("ya29.", 20, "Token Google"),
    ("AKIA", 12, "Clé AWS"),
    ("ASIA", 20, "Clé AWS"),
    ("eyJ", 12, "Token JWT"),
    ("sbp_", 12, "Clé Supabase"),
    ("sb_secret_", 18, "Clé Supabase"),
    ("hf_", 20, "Token Hugging Face"),
    ("npm_", 24, "Token npm"),
    ("pypi-", 24, "Token PyPI"),
    ("dop_v1_", 24, "Token DigitalOcean"),
    ("shpat_", 20, "Token Shopify"),
    ("glsa_", 20, "Token Grafana"),
    ("SG.", 30, "Clé SendGrid"),
    ("PMAK-", 20, "Clé Postman"),
    ("lin_api_", 20, "Clé Linear"),
    ("ntn_", 24, "Token Notion"),
    ("secret_", 30, "Token Notion"),
    ("sntrys_", 24, "Token Sentry"),
    ("gsk_", 24, "Clé API"),
    ("xai-", 24, "Clé API"),
];

/// The same prefixes once the reader has cut the key in pieces or lost its
/// underscores: `sk live_51H…`. Compared without separators, lower-cased.
const LOOSE_PREFIXES: [(&str, &str); 19] = [
    ("eyj", "Token JWT"),
    ("aiza", "Clé Google API"),
    ("sklive", "Clé Stripe"),
    ("sktest", "Clé Stripe"),
    ("rklive", "Clé Stripe"),
    ("pklive", "Clé Stripe"),
    ("whsec", "Clé Stripe"),
    ("skproj", "Clé API"),
    ("skant", "Clé API"),
    ("ghp", "Token GitHub"),
    ("gho", "Token GitHub"),
    ("ghs", "Token GitHub"),
    ("githubpat", "Token GitHub"),
    ("glpat", "Token GitLab"),
    ("xoxb", "Token Slack"),
    ("xoxp", "Token Slack"),
    ("sbsecret", "Clé Supabase"),
    ("hf", "Token Hugging Face"),
    ("npm", "Token npm"),
];

/// Addresses that ARE the secret: whoever has the link can post.
const WEBHOOKS: [&str; 3] = [
    "hooks.slack.com/services/",
    "discord.com/api/webhooks/",
    "discordapp.com/api/webhooks/",
];

const FILE_ENDINGS: [&str; 26] = [
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".gif",
    ".svg",
    ".ico",
    ".exe",
    ".msi",
    ".dmg",
    ".deb",
    ".appimage",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".mjs",
    ".rs",
    ".md",
    ".json",
    ".toml",
    ".yml",
    ".css",
    ".html",
    ".pdf",
    ".zip",
];

pub(super) fn strip_punctuation(raw: &str) -> &str {
    raw.trim_matches(|c: char| {
        matches!(
            c,
            '"' | '\''
                | '`'
                | '«'
                | '»'
                | '“'
                | '”'
                | '‘'
                | '’'
                | ','
                | ';'
                | '('
                | ')'
                | '['
                | ']'
                | '{'
                | '}'
                | '<'
                | '>'
        )
    })
}

fn has_digit(text: &str) -> bool {
    text.bytes().any(|b| b.is_ascii_digit())
}

fn has_letter(text: &str) -> bool {
    text.bytes().any(|b| b.is_ascii_alphabetic())
}

/// Average length of a run of the same kind of character. A name in code reads as
/// words, `handleSaveV2`, so a capital followed by lower case is ONE run and the
/// average stays above three. Random characters change every two.
pub(super) fn average_run(text: &str) -> f64 {
    #[derive(PartialEq, Clone, Copy)]
    enum Kind {
        Lower,
        Upper,
        Digit,
        Other,
    }
    let mut runs = 0_u32;
    let mut counted = 0_u32;
    let mut previous = Kind::Other;
    let mut upper_run = 0;
    for byte in text.bytes() {
        let kind = match byte {
            b'a'..=b'z' => Kind::Lower,
            b'A'..=b'Z' => Kind::Upper,
            b'0'..=b'9' => Kind::Digit,
            _ => Kind::Other,
        };
        let capitalised_word = kind == Kind::Lower && previous == Kind::Upper && upper_run == 1;
        if kind != Kind::Other {
            counted += 1;
            if kind != previous && !capitalised_word {
                runs += 1;
            }
        }
        upper_run = if kind == Kind::Upper {
            upper_run + 1
        } else {
            0
        };
        previous = kind;
    }
    if runs == 0 {
        return f64::INFINITY;
    }
    f64::from(counted) / f64::from(runs)
}

/// The same average for letters alone, where capitals are the only sign.
const NO_DIGIT_RUN: f64 = 2.5;

fn looks_like_file_or_url(clean: &str) -> bool {
    let lower = clean.to_ascii_lowercase();
    lower.contains("://")
        || lower.starts_with("www.")
        || lower.contains("node_modules")
        || clean.bytes().filter(|&b| b == b'.').count() >= 2
        || FILE_ENDINGS.iter().any(|ending| lower.ends_with(ending))
}

/// A token recognised by its shape alone, with no prefix to help.
fn random_kind(clean: &str) -> Option<&'static str> {
    let segments: Vec<&str> = clean.split('.').collect();
    if let [head, body, ..] = segments[..] {
        if head.starts_with("ey") && head.len() >= 16 && body.len() >= 16 {
            return Some("Token JWT");
        }
    }

    let clean = clean.trim_end_matches('=');
    if clean.len() < 20
        || !clean
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.' | b'+' | b'/'))
        || !has_letter(clean)
        || looks_like_file_or_url(clean)
    {
        return None;
    }

    let mixed_case = clean.bytes().any(|b| b.is_ascii_lowercase())
        && clean.bytes().any(|b| b.is_ascii_uppercase());
    let limit = if has_digit(clean) { 2.6 } else { NO_DIGIT_RUN };
    let shuffled = mixed_case && average_run(clean) <= limit;
    let is_path = clean.bytes().filter(|&b| b == b'/').count() >= 2;
    // A long name made of words, `a_ten_run_p95_is_only_the_maximum`.
    let separators = clean.bytes().filter(|b| matches!(b, b'_' | b'-')).count();
    let digits = clean.bytes().filter(u8::is_ascii_digit).count();
    let is_name = !mixed_case && separators >= 4 && digits * 100 < clean.len() * 15;
    let long_code = clean.len() >= 32 && digits > 0 && !is_path && !is_name;
    (shuffled || long_code).then_some("Jeton / Secret")
}

fn prefixed_kind(clean: &str) -> Option<&'static str> {
    PREFIXES
        .iter()
        .find(|(prefix, shortest, _)| {
            clean.starts_with(prefix)
                && clean.len() >= *shortest
                // Long minimums are the short prefixes that also start plain words.
                && (*shortest < 20 || has_digit(clean))
        })
        .map(|(_, _, kind)| *kind)
        .or_else(|| cut_short_kind(clean))
}

/// A key a tab or a table cut to its width: `ghp_9aK2…`, `github_pat_11AB`. Whole
/// prefix, and enough after it to tell it from its own documentation, `ghp_…`.
fn cut_short_kind(clean: &str) -> Option<&'static str> {
    let shown = clean.trim_end_matches(['.', '…']);
    PREFIXES
        .iter()
        .filter(|(prefix, shortest, _)| {
            // These two never stand for anything but a key, even without the dots.
            let always = matches!(*prefix, "github_pat_" | "sk-");
            prefix.len() >= 3 && *shortest < 24 && (always || shown.len() < clean.len())
        })
        .find(|(prefix, ..)| {
            shown.strip_prefix(prefix).is_some_and(|tail| {
                let tail = tail.trim_start_matches("proj-").trim_start_matches("ant-");
                tail.len() >= 3 && has_digit(tail) && has_letter(tail)
            })
        })
        .map(|(_, _, kind)| *kind)
}

/// A key or token anywhere in the word, with the byte where it starts.
///
/// Anywhere, because the reader glues what has no space: `"api_key":"sk-…"`,
/// `https://…?token=ghp_…`.
pub(super) fn find_token(text: &str) -> Option<(usize, &'static str)> {
    if WEBHOOKS.iter().any(|address| text.contains(address)) {
        return Some((0, "Webhook"));
    }
    let boundaries = std::iter::once(0).chain(
        text.char_indices()
            .filter(|(_, c)| !c.is_ascii_alphanumeric() && !matches!(c, '_' | '-' | '.' | '+'))
            .map(|(at, c)| at + c.len_utf8()),
    );
    for start in boundaries {
        let rest = strip_punctuation(text.get(start..)?);
        let end = rest
            .find(['"', '\'', '`', '&', ',', ';', ')', '}'])
            .unwrap_or(rest.len());
        let piece = rest.get(..end)?;
        if let Some(kind) = prefixed_kind(piece) {
            return Some((start, kind));
        }
        // Shapes only from a real beginning: the tail of a path is not a token.
        let opened_by_path = text
            .get(..start)
            .is_some_and(|before| before.ends_with(['/', '\\', '@', '#']));
        if !opened_by_path {
            if let Some(kind) = random_kind(piece) {
                return Some((start, kind));
            }
        }
    }
    None
}

/// A known key that the reader cut in `pieces` or stripped of its underscores.
pub(super) fn broken_token_kind(pieces: &[&str]) -> Option<&'static str> {
    // `ghp_j` `y` `11` `ypkr`: the beginning was read as it is written.
    let long = pieces.iter().map(|piece| piece.len()).sum::<usize>();
    let named = PREFIXES.iter().find(|(prefix, shortest, _)| {
        *shortest < 20
            && long >= *shortest
            && pieces
                .first()
                .and_then(|first| first.strip_prefix(prefix))
                .is_some_and(|rest| rest.starts_with(|c: char| c.is_ascii_alphanumeric()))
    });
    if let Some((_, _, kind)) = named.filter(|(prefix, ..)| prefix.contains('_')) {
        return Some(kind);
    }
    let glued: String = pieces
        .iter()
        .flat_map(|piece| piece.chars())
        .filter(char::is_ascii_alphanumeric)
        .collect();
    let lower = glued.to_ascii_lowercase();
    LOOSE_PREFIXES
        .iter()
        .find(|(prefix, _)| {
            lower.strip_prefix(prefix).is_some_and(|tail| {
                let run = average_run(glued.get(prefix.len()..).unwrap_or(""));
                // Every one of them goes on with `11`, which small letters blur.
                if *prefix == "githubpat" && tail.len() >= 4 {
                    let ones = tail
                        .chars()
                        .take(2)
                        .filter(|c| matches!(c, '1' | 'l' | 'i'));
                    if ones.count() == 2 || (tail.starts_with(['1', 'l', 'i']) && has_digit(tail)) {
                        return true;
                    }
                }
                let shortest = if *prefix == "githubpat" { 10 } else { 16 };
                tail.len() >= shortest && run <= if has_digit(tail) { 3.2 } else { NO_DIGIT_RUN }
            })
        })
        .map(|(_, kind)| *kind)
        .or_else(|| is_blurred_github_key(&glued).then_some("Token GitHub"))
}

/// `github_pat_11` in small print comes out as « github9at_11 » or « gitr,ubJat II ».
fn is_blurred_github_key(glued: &str) -> bool {
    let lower = glued.to_ascii_lowercase();
    lower.starts_with("git")
        && (5..=8).any(|at| {
            let tail = glued.get(at + 2..).unwrap_or("");
            let ones = tail.chars().take(2);
            lower.get(at..at + 2) == Some("at")
                && tail.len() >= 5
                && ones.filter(|c| matches!(c, '1' | 'l' | 'I')).count() == 2
                && tail
                    .chars()
                    .skip(2)
                    .filter(char::is_ascii_uppercase)
                    .count()
                    >= 2
        })
}

/// Whether a piece is the head of a known key, too short to be sure by itself.
pub(super) fn starts_like_key(text: &str) -> bool {
    let clean = strip_punctuation(text);
    PREFIXES
        .iter()
        .any(|(prefix, ..)| clean.starts_with(prefix))
}

/// Part of a token the reader or the end of the line cut off.
pub(super) fn is_token_fragment(text: &str, shortest: usize) -> bool {
    let clean = strip_punctuation(text).trim_end_matches(['=', '\\']);
    clean.len() >= shortest
        && clean
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.' | b'+' | b'/'))
        && has_digit(clean)
        && has_letter(clean)
        && average_run(clean) <= 3.0
        && !looks_like_file_or_url(clean)
}

/// Only what a key is written with, give or take what the reader got wrong.
pub(super) fn is_key_text(text: &str) -> bool {
    let known = text
        .bytes()
        .filter(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'=' | b'_' | b'-'))
        .count();
    known > 0
        && known * 100 >= text.chars().count() * 85
        && text.contains(|c: char| c.is_ascii_alphanumeric() || c == '=')
        && !text.starts_with("--")
        && !text.trim_end_matches('=').contains('=')
        && !looks_like_file_or_url(text)
}

/// The same, right after a secret that is already known: one clue is enough.
pub(super) fn is_loose_fragment(text: &str) -> bool {
    let clean = strip_punctuation(text);
    (has_digit(clean) && has_letter(clean))
        || clean.contains(['@', '#', '!', '%', '&', '_', '$', '*'])
        || is_token_fragment(text, 3)
}

pub(super) fn is_email(text: &str) -> bool {
    text.split([':', '=', '/', '<', '>', '"', '\'', ',', ';'])
        .map(strip_punctuation)
        .any(|piece| {
            let Some((local, domain)) = piece.split_once('@') else {
                return false;
            };
            let Some((host, tld)) = domain.trim_end_matches('.').rsplit_once('.') else {
                return false;
            };
            !local.is_empty()
                && !host.is_empty()
                && (2..=10).contains(&tld.len())
                && tld.bytes().all(|b| b.is_ascii_alphabetic())
                // `128x128@2x.png` is an icon.
                && !looks_like_file_or_url(piece.rsplit('@').next().unwrap_or(piece))
                && local
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b'+'))
        })
}

pub(super) fn is_ip_address(text: &str) -> bool {
    let address = text
        .split_once("://")
        .map_or(text, |(_, after_scheme)| after_scheme);
    address
        .split(|c: char| {
            matches!(
                c,
                '/' | '[' | ']' | '%' | '=' | ',' | ';' | '(' | ')' | '"' | '\''
            )
        })
        .any(|piece| is_ipv4(piece) || is_ipv6(piece))
}

fn is_ipv4(piece: &str) -> bool {
    let parts: Vec<&str> = piece
        .split(':')
        .next()
        .unwrap_or(piece)
        .split('.')
        .collect();
    parts.len() == 4
        && parts
            .iter()
            .all(|p| !p.is_empty() && p.len() <= 3 && p.parse::<u8>().is_ok())
}

/// At least three groups and a digit, because `fe::add` in Rust parses as an
/// address too. The start of one is enough: the reader often cuts the rest, and
/// letters in a group of three or four tell it from a time of day.
fn is_ipv6(piece: &str) -> bool {
    let piece = piece.trim_end_matches(':');
    let groups: Vec<&str> = piece.split(':').filter(|group| !group.is_empty()).collect();
    piece.len() >= 8
        && groups.len() >= 3
        && has_digit(piece)
        && groups
            .iter()
            .all(|group| group.len() <= 4 && group.bytes().all(|b| b.is_ascii_hexdigit()))
        && (piece.parse::<std::net::Ipv6Addr>().is_ok()
            || groups
                .iter()
                .any(|group| group.len() >= 3 && has_letter(group)))
}

/// `scheme://user:password@host`. The reader may have left the scheme in the word
/// before.
pub(super) fn is_url_with_password(text: &str) -> bool {
    text.split_once("//")
        .and_then(|(_, rest)| rest.split_once('@'))
        .and_then(|(identity, _)| identity.split_once(':'))
        .is_some_and(|(user, password)| {
            !password.is_empty() && !user.contains('/') && !password.contains('/')
        })
}

/// Where the value starts in a word like `DB_PASSWORD=…`, `"password":"…"` or
/// `…?access_token=…`.
pub(super) fn assignment_value_start(text: &str) -> Option<usize> {
    for (at, separator) in text.char_indices() {
        if !matches!(separator, '=' | ':') {
            continue;
        }
        let (Some(before), Some(value)) = (text.get(..at), text.get(at + 1..)) else {
            continue;
        };
        // Neither an address nor a path in code: `https://`, `secrets::detect`.
        if value.starts_with("//") || value.starts_with(':') || before.ends_with(':') {
            continue;
        }
        let key = before
            .rsplit(['?', '&', ';', ',', '{', '(', '|', '='])
            .next()
            .unwrap_or(before);
        if is_sensitive_key(key) && !is_harmless_value(value) {
            return Some(at + 1);
        }
    }
    None
}

/// A value that shows nothing: empty, a type, a variable, a placeholder.
pub(super) fn is_harmless_value(value: &str) -> bool {
    let clean = strip_punctuation(value).trim_end_matches(['.', '?', '!']);
    let clean = strip_punctuation(clean);
    let lower = clean.to_ascii_lowercase();
    clean.trim_matches(['=', ':', '*', '•', '.', '-', '_', '|']).is_empty()
        || lower.contains("process.env")
        || lower.contains("import.meta")
        || clean.starts_with("${")
        || clean.contains("()")
        // The scheme of an address, `postgres:`, cut from what follows it.
        || lower.strip_suffix(':').is_some_and(|scheme| scheme.bytes().all(|b| b.is_ascii_lowercase()))
        // `PWD=/home/…` is where you are, not a password.
        || ["~/", "/home/", "/Users/", "/root", "/usr/", "/var/", "/etc/", "/opt/", "/tmp"]
            .iter()
            .any(|folder| clean.starts_with(folder))
        || clean.get(1..3).is_some_and(|start| matches!(start, ":\\" | ":/"))
        || matches!(
            lower.as_str(),
            "string" | "str" | "number" | "boolean" | "bool" | "null" | "none" | "undefined"
                | "true" | "false" | "required" | "optional" | "invalid" | "incorrect" | "wrong"
                | "missing" | "expired" | "hidden" | "show" | "hide" | "change" | "reset"
                | "forgot" | "must" | "minimum" | "your" | "the" | "requis" | "obligatoire"
                | "invalide" | "oublié" | "oublie" | "expiré" | "manquant" | "masqué" | "votre"
                | "afficher" | "masquer" | "modifier" | "changer" | "créer" | "copier" | "doit"
                | "aucun" | "modifié" | "défini" | "activé" | "désactivé" | "inconnu"
                | "enregistré" | "généré" | "fort" | "faible" | "moyen" | "strong" | "weak"
                | "changed" | "updated" | "saved" | "unknown" | "empty" | "vide" | "au" | "un" | "le" | "la" | "les" | "ce" | "il"
        )
}

/// Whether a name announces a secret: `DB_PASSWORD`, `x-api-key`, `accessToken`.
pub(super) fn is_sensitive_key(raw: &str) -> bool {
    let upper = strip_punctuation(raw)
        .trim_end_matches(['=', ':', '"', '\''])
        .to_uppercase()
        .replace('-', "_");
    if upper.is_empty() || upper.len() > 48 {
        return false;
    }
    const ANYWHERE: [&str; 17] = [
        "ACCESS_KEY",
        "PASSWORD",
        "PASSWD",
        "PASSPHRASE",
        "PASSCODE",
        "SECRET",
        "API_KEY",
        "APIKEY",
        "ACCESSKEY",
        "PRIVATEKEY",
        "PRIVATE_KEY",
        "CREDENTIAL",
        "DATABASE_URL",
        "DATABASEURL",
        "CONNECTIONSTRING",
        "CONNECTION_STRING",
        "SERVICE_ROLE",
    ];
    // Too short to look for inside a word: `compass`, `keypad`.
    const WHOLE_PART: [&str; 7] = ["PASS", "PWD", "MDP", "PSK", "DSN", "CVV", "CVC"];
    // `max_tokens: 4096` and `tokenizer:` are about text, not about access.
    let names_a_token = upper
        .match_indices("TOKEN")
        .any(|(at, found)| !upper[at + found.len()..].starts_with(['S', 'I']));
    names_a_token
        || ANYWHERE.iter().any(|keyword| upper.contains(keyword))
        || upper.ends_with("_KEY")
        || upper
            .split(|c: char| !c.is_alphanumeric())
            .any(|part| WHOLE_PART.contains(&part))
}

/// Rejects ordinary short prose words, such as the interface verbs « créer »,
/// « copier », « pour », next to a label that also reads as prose.
pub(super) fn looks_like_secret_value(token: &str, strict_bearer: bool) -> bool {
    let clean = strip_punctuation(token);
    if !clean.is_ascii() || is_harmless_value(clean) {
        return false;
    }
    if clean.len() < if strict_bearer { 12 } else { 4 } {
        return false;
    }
    let has_upper = clean.bytes().any(|b| b.is_ascii_uppercase());
    let has_lower = clean.bytes().any(|b| b.is_ascii_lowercase());
    let has_symbol = clean.bytes().any(|b| !b.is_ascii_alphanumeric());
    if strict_bearer {
        has_digit(clean) || has_symbol || (has_upper && has_lower)
    } else {
        has_digit(clean) || has_upper || has_symbol || clean.len() >= 12
    }
}

/// What could only be a password, for a label with nothing after it: a form shows
/// « Mot de passe » and `Soleil2026!` side by side, without a colon.
pub(super) fn is_strong_password(text: &str) -> bool {
    let clean = strip_punctuation(text);
    let has_symbol = clean.chars().any(|c| !c.is_alphanumeric() && c != '.');
    clean.chars().count() >= 8
        && has_digit(clean)
        && has_letter(clean)
        && (has_symbol || clean.bytes().any(|b| b.is_ascii_uppercase()))
        && !looks_like_file_or_url(clean)
}
