//! The language Cliché speaks: French or English.
//!
//! The preference lives in `prefs.rs`. This module holds what it comes to, for the
//! messages, the menu near the clock and the names of the captures.

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Manager};

use crate::veil::VEIL_WINDOW_LABEL;

/// French until the preferences are read.
static ENGLISH: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Language {
    French,
    English,
}

impl Language {
    pub fn code(self) -> &'static str {
        match self {
            Self::French => "fr",
            Self::English => "en",
        }
    }
}

pub fn current() -> Language {
    if ENGLISH.load(Ordering::Relaxed) {
        Language::English
    } else {
        Language::French
    }
}

/// Speaks the language of this preference from now on.
pub fn apply(preference: &str) {
    let language = resolve(preference, sys_locale::get_locales());
    ENGLISH.store(language == Language::English, Ordering::Relaxed);
}

/// `system` follows the first language of the system that Cliché speaks, and is English
/// when there is none.
fn resolve(preference: &str, locales: impl Iterator<Item = String>) -> Language {
    let spoken = |tag: &str| match tag.split(['-', '_']).next() {
        Some(tongue) if tongue.eq_ignore_ascii_case("fr") => Some(Language::French),
        Some(tongue) if tongue.eq_ignore_ascii_case("en") => Some(Language::English),
        _ => None,
    };
    match preference {
        "fr" => Language::French,
        "en" => Language::English,
        _ => locales
            .into_iter()
            .find_map(|tag| spoken(&tag))
            .unwrap_or(Language::English),
    }
}

/// The veil is built once and kept: it has to be told.
pub fn tell_the_veil(app: &AppHandle) {
    let Some(veil) = app.get_webview_window(VEIL_WINDOW_LABEL) else {
        return;
    };
    // One of two constants is all that goes into the script.
    let script = format!("window.__clicheLanguage?.('{}')", current().code());
    if let Err(error) = veil.eval(script) {
        eprintln!("[cliche] language: could not tell the veil: {error}");
    }
}

/// Builds a sentence in the current language. The two are compiled as one `format!`
/// each, so a value forgotten in one of them does not build.
#[macro_export]
macro_rules! tr {
    ($french:literal, $english:literal $(, $value:expr)* $(,)?) => {
        match $crate::language::current() {
            $crate::language::Language::French => format!($french $(, $value)*),
            $crate::language::Language::English => format!($english $(, $value)*),
        }
    };
}

/// A key as it is written on the keyboard, for the messages that name one. The screens
/// do the same in `src/i18n/keycaps.ts`.
pub fn key_cap(french: &str) -> &str {
    match (current(), french) {
        (Language::English, "Maj") => "Shift",
        (Language::English, "Imp. écran") => "Print Screen",
        (Language::English, "Inser") => "Insert",
        (Language::English, "Arrêt déf.") => "Scroll Lock",
        _ => french,
    }
}

/// The name of a kind of secret, as shown. The detection reads the French ones to
/// decide, so they are translated on their way out only.
pub fn secret_kind(french: &str) -> String {
    match current() {
        Language::French => french.to_owned(),
        Language::English => secret_kind_in_english(french),
    }
}

fn secret_kind_in_english(french: &str) -> String {
    let known = match french {
        "Adresse IP" => "IP address",
        "Carte bancaire" => "Bank card",
        "Clé privée" => "Private key",
        "E-mail" => "Email",
        "Jeton" => "Token",
        "Jeton Bearer" => "Bearer token",
        "Jeton / Secret" => "Token / Secret",
        "Mot de passe" => "Password",
        "Numéro national" => "National ID number",
        "Secret / Mot de passe" => "Secret / Password",
        "Texte illisible" => "Unreadable text",
        "Téléphone" => "Phone number",
        "Variable .env" => ".env variable",
        other => {
            return match (other.strip_prefix("Clé "), other.strip_prefix("Token ")) {
                (Some(service), _) => format!("{service} key"),
                (_, Some(service)) => format!("{service} token"),
                _ => other.to_owned(),
            }
        }
    };
    known.to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn system(tags: &[&str]) -> Language {
        resolve("system", tags.iter().map(|tag| (*tag).to_owned()))
    }

    #[test]
    fn a_chosen_language_wins_over_the_system() {
        let french = || ["fr-BE".to_owned()].into_iter();
        assert_eq!(resolve("en", french()), Language::English);
        assert_eq!(resolve("fr", std::iter::empty()), Language::French);
    }

    #[test]
    fn the_system_decides_with_the_first_language_cliche_speaks() {
        assert_eq!(system(&["fr-BE", "en-US"]), Language::French);
        assert_eq!(system(&["fr"]), Language::French);
        assert_eq!(system(&["nl-BE", "fr_BE"]), Language::French);
        assert_eq!(system(&["en-GB", "fr-FR"]), Language::English);
        // Frisian and Filipino start with the same letters.
        assert_eq!(system(&["fy-NL"]), Language::English);
        assert_eq!(system(&["fil-PH"]), Language::English);
        assert_eq!(system(&[]), Language::English);
    }

    #[test]
    fn the_kinds_of_secret_have_an_english_name() {
        assert_eq!(secret_kind_in_english("Clé Stripe"), "Stripe key");
        assert_eq!(secret_kind_in_english("Token GitHub"), "GitHub token");
        assert_eq!(secret_kind_in_english("IBAN"), "IBAN");
        assert_eq!(secret_kind_in_english("Texte illisible"), "Unreadable text");
    }
}
