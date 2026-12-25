//! Numbers that identify someone: IBAN, bank card, telephone, national number.
//!
//! They are written in groups, so the reader returns several words. Whenever a
//! checksum exists it decides: a reference on an invoice has the same look.

/// Countries whose IBAN has a fixed length, for the ones a checksum would reject
/// because the reader took an `O` for a `0`.
const IBAN_LENGTHS: [(&str, usize); 26] = [
    ("AT", 20),
    ("BE", 16),
    ("BG", 22),
    ("CH", 21),
    ("CY", 28),
    ("CZ", 24),
    ("DE", 22),
    ("DK", 18),
    ("EE", 20),
    ("ES", 24),
    ("FI", 18),
    ("FR", 27),
    ("GB", 22),
    ("GR", 27),
    ("HR", 21),
    ("IE", 22),
    ("IT", 27),
    ("LU", 20),
    ("MC", 27),
    ("NL", 18),
    ("NO", 15),
    ("PL", 28),
    ("PT", 25),
    ("RO", 24),
    ("SE", 24),
    ("SK", 24),
];

/// What the groups say once read together. `groups` are the words as written.
pub(super) fn number_kind(groups: &[&str]) -> Option<&'static str> {
    if is_iban(groups) {
        return Some("IBAN");
    }
    if groups.iter().any(|group| {
        !group
            .chars()
            .all(|c| c.is_ascii_digit() || matches!(c, '+' | '(' | ')' | '.' | '/' | '-'))
    }) {
        return None;
    }
    if is_card(groups) {
        return Some("Carte bancaire");
    }
    if is_national_number(groups) {
        return Some("Numéro national");
    }
    is_phone(groups).then_some("Téléphone")
}

/// Whether a word can be part of such a number, to know where to stop reading.
pub(super) fn is_number_group(text: &str) -> bool {
    !text.is_empty()
        && text.len() <= 34
        && text.bytes().any(|b| b.is_ascii_digit())
        && text.bytes().all(|b| {
            b.is_ascii_digit()
                || b.is_ascii_uppercase()
                || matches!(b, b'+' | b'(' | b')' | b'.' | b'/' | b'-')
        })
}

fn digits(groups: &[&str]) -> String {
    groups
        .iter()
        .flat_map(|group| group.chars())
        .filter(char::is_ascii_digit)
        .collect()
}

fn is_iban(groups: &[&str]) -> bool {
    let joined = groups.concat();
    let bytes = joined.as_bytes();
    if !(15..=34).contains(&bytes.len())
        || !bytes[..2].iter().all(u8::is_ascii_uppercase)
        || !bytes[2..4].iter().all(u8::is_ascii_digit)
        || !bytes
            .iter()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit())
    {
        return false;
    }
    // One long word of that shape was always masked, whatever its checksum.
    if groups.len() == 1 && bytes.len() >= 16 {
        return true;
    }
    let mostly_digits = bytes.iter().filter(|b| b.is_ascii_digit()).count() * 10 >= bytes.len() * 6;
    let known_length = IBAN_LENGTHS
        .iter()
        .any(|(country, length)| joined.starts_with(country) && bytes.len() == *length);
    (known_length && mostly_digits) || iban_checksum_holds(bytes)
}

/// ISO 13616: the first four characters go last, letters count from ten, and the
/// whole number leaves one when divided by 97.
fn iban_checksum_holds(iban: &[u8]) -> bool {
    let remainder = iban[4..].iter().chain(&iban[..4]).fold(0_u32, |rest, b| {
        if b.is_ascii_digit() {
            (rest * 10 + u32::from(b - b'0')) % 97
        } else {
            (rest * 100 + u32::from(b - b'A') + 10) % 97
        }
    });
    remainder == 1
}

fn is_card(groups: &[&str]) -> bool {
    let number = digits(groups);
    let sizes: Vec<usize> = groups
        .iter()
        .flat_map(|group| group.split('-'))
        .map(str::len)
        .collect();
    let written_like_a_card = matches!(sizes[..], [16] | [15] | [4, 4, 4, 4] | [4, 6, 5]);
    if !written_like_a_card
        || groups
            .iter()
            .any(|group| group.contains(['+', '.', '/', '(']))
    {
        return false;
    }
    if groups.len() == 1 && number.len() == 16 {
        return true;
    }
    let years = groups
        .iter()
        .all(|group| group.starts_with("19") || group.starts_with("20"));
    !years && luhn_holds(&number)
}

fn luhn_holds(number: &str) -> bool {
    let sum: u32 = number
        .bytes()
        .rev()
        .enumerate()
        .map(|(position, byte)| {
            let digit = u32::from(byte - b'0');
            match (position % 2, digit * 2) {
                (0, _) => digit,
                (_, doubled) if doubled > 9 => doubled - 9,
                (_, doubled) => doubled,
            }
        })
        .sum();
    sum.is_multiple_of(10)
}

/// The Belgian national number, 85.07.30-033.28, and the French one, which starts
/// with 1 or 2. Both end with a key modulo 97.
fn is_national_number(groups: &[&str]) -> bool {
    let number = digits(groups);
    let Some((body, key)) = number
        .len()
        .checked_sub(2)
        .and_then(|cut| Some((number.get(..cut)?, number.get(cut..)?)))
    else {
        return false;
    };
    let (Ok(body_value), Ok(key)) = (body.parse::<u64>(), key.parse::<u64>()) else {
        return false;
    };
    let part = |from: usize| {
        number
            .get(from..from + 2)
            .and_then(|two| two.parse::<u32>().ok())
    };
    match number.len() {
        11 => {
            let month_and_day = part(2).is_some_and(|month| month % 20 <= 12)
                && part(4).is_some_and(|day| day <= 31);
            // Born since 2000: a 2 goes in front before dividing.
            month_and_day
                && [body_value, body_value + 2_000_000_000]
                    .iter()
                    .any(|value| 97 - value % 97 == key)
        }
        15 => {
            number.starts_with(['1', '2'])
                && part(3).is_some_and(|month| (1..=12).contains(&month))
                && 97 - body_value % 97 == key
        }
        _ => false,
    }
}

/// International numbers, Belgian mobiles, and French numbers in pairs. Nothing
/// shorter: `02 345 67 89` is a telephone and just as often a reference.
fn is_phone(groups: &[&str]) -> bool {
    let number = digits(groups);
    let written = groups.join(" ");
    let start = written.trim_start_matches('(');
    if start.starts_with('+') {
        return (9..=15).contains(&number.len()) && written.matches('+').count() == 1;
    }
    if number.starts_with("00") {
        return (11..=16).contains(&number.len()) && !number.starts_with("000");
    }
    if number.len() != 10 || !start.starts_with('0') {
        return false;
    }
    let pairs = written
        .split([' ', '.', '-', '/'])
        .filter(|part| !part.is_empty())
        .all(|part| part.len() == 2);
    pairs
        || ["04", "06", "07"]
            .iter()
            .any(|mobile| number.starts_with(mobile))
}
