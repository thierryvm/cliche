//! Finds what must not be shown in the words read from a capture: keys,
//! passwords, addresses, and the numbers that identify someone.
//!
//! No network: these are rules over the words and their position. A secret the
//! reader could not read at all is never masked, unless it is the rest of one that
//! was found, and the editor says so next to the button.
//!
//! When in doubt they mask. A mask too many costs one Ctrl+Z, a secret left in
//! view cannot be taken back.
//!
//! - [`tokens`]: what one word gives away by itself.
//! - [`blocks`]: a key written over several lines.
//! - [`private_key`]: the same, under a header that names it.
//! - [`ink`]: what the picture shows and the reader did not read.
//! - [`neighbours`]: what stands on the line of a key.
//! - [`numbers`]: numbers written in groups.
//! - here: what the NEIGHBOURS give away (labels, options), and where the mask goes.

#[cfg(test)]
mod block_tests;
mod blocks;
mod ink;
mod neighbours;
mod numbers;
mod private_key;
#[cfg(test)]
mod tests;
mod tokens;

use crate::ocr::{OcrWord, SecretBox};
use image::GrayImage;
use ink::Ink;
pub use neighbours::{are_pieces_of_key, mask_beside_keys, mask_headless_keys, mask_unreadable};
use tokens::{
    assignment_value_start, broken_token_kind, find_token, is_email, is_harmless_value,
    is_ip_address, is_loose_fragment, is_sensitive_key, is_strong_password, is_token_fragment,
    is_url_with_password, looks_like_secret_value, starts_like_key, strip_punctuation,
};

/// Labels of several words, once glued and stripped of their accents.
const SPOKEN_LABELS: [(&str, Expected); 25] = [
    ("motdepasse", Expected::Password),
    ("mdp", Expected::Password),
    ("password", Expected::Password),
    ("passwd", Expected::Password),
    ("pwd", Expected::Password),
    ("passphrase", Expected::Password),
    ("passwort", Expected::Password),
    ("wachtwoord", Expected::Password),
    ("contrasena", Expected::Password),
    ("securitereseau", Expected::Password),
    ("codesecret", Expected::Code),
    ("codeconfidentiel", Expected::Code),
    ("codepin", Expected::Code),
    ("pincode", Expected::Code),
    ("cvv", Expected::Code),
    ("cvc", Expected::Code),
    ("cryptogramme", Expected::Code),
    ("apikey", Expected::Secret),
    ("cleapi", Expected::Secret),
    ("clesecrete", Expected::Secret),
    ("cleprivee", Expected::Secret),
    ("secretkey", Expected::Secret),
    ("privatekey", Expected::Secret),
    ("accesstoken", Expected::Secret),
    ("clientsecret", Expected::Secret),
];

/// The widest gap, in heights of text, between two pieces of one word. A space is
/// wider in a terminal and about as wide in a sentence.
const TIGHT: f64 = 0.5;
/// Windows cut `github_pat_11` in six: gith, u, b_pat_, I, I and the rest.
const MOST_PIECES: usize = 9;
/// The hole a colon leaves with its two spaces, in heights of text.
const COLON_HOLE: std::ops::RangeInclusive<f64> = 1.6..=3.3;
/// Below this one there is no space at all: the reader cut a word.
const GLUED: f64 = 0.35;

/// What the editor announces for a value found after its label.
const SECRET_KIND: &str = "Secret / Mot de passe";

/// What a label promises, which decides how little it takes to mask what follows.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Expected {
    /// Anything but the few words an interface puts there.
    Password,
    /// A few digits.
    Code,
    /// Something that does not read as prose.
    Secret,
}

/// Scans the words of a capture and returns one box per thing to mask. With the
/// picture, it also hides what the reader left out of a key.
pub fn detect_secret_boxes(words: &[OcrWord], picture: Option<&GrayImage>) -> Vec<SecretBox> {
    let mut scan = Scan::new(words, picture);
    scan.keys_over_several_lines();
    for index in 0..words.len() {
        scan.label(index);
        scan.command_option(index);
        scan.word(index);
        scan.grouped_number(index);
    }
    scan.boxes
}

/// A rectangle of the capture, by its edges.
#[derive(Clone, Copy, Debug)]
struct Area {
    left: f64,
    right: f64,
    top: f64,
    bottom: f64,
}

impl Area {
    fn of(word: &OcrWord) -> Self {
        Self {
            left: word.x,
            right: word.x + word.w,
            top: word.y,
            bottom: word.y + word.h,
        }
    }

    fn width(self) -> f64 {
        self.right - self.left
    }

    fn height(self) -> f64 {
        (self.bottom - self.top).max(1.0)
    }

    fn middle(self) -> f64 {
        (self.top + self.bottom) / 2.0
    }

    /// The smallest one that holds both.
    fn with(self, other: Self) -> Self {
        Self {
            left: self.left.min(other.left),
            right: self.right.max(other.right),
            top: self.top.min(other.top),
            bottom: self.bottom.max(other.bottom),
        }
    }

    fn shares_line_with(self, other: Self) -> bool {
        (self.middle() - other.middle()).abs() <= self.height().max(other.height()) * 0.6
    }

    fn holds_middle_of(self, word: &OcrWord) -> bool {
        let (x, y) = (word.x + word.w / 2.0, word.y + word.h / 2.0);
        (self.left..=self.right).contains(&x) && (self.top..=self.bottom).contains(&y)
    }

    fn as_word(self) -> OcrWord {
        OcrWord {
            text: String::new(),
            x: self.left,
            y: self.top,
            w: self.width(),
            h: self.height(),
        }
    }
}

struct Scan<'a> {
    words: &'a [OcrWord],
    picture: Option<&'a GrayImage>,
    /// The word to the right on the same line, when there is one close enough.
    next: Vec<Option<usize>>,
    /// The tallest a word may count for, see [`usual_height`].
    tallest: f64,
    masked: Vec<bool>,
    boxes: Vec<SecretBox>,
}

impl<'a> Scan<'a> {
    fn new(words: &'a [OcrWord], picture: Option<&'a GrayImage>) -> Self {
        let tallest = usual_height(words) * 1.5;
        Self {
            words,
            picture,
            next: (0..words.len())
                .map(|index| next_on_line(words, index, tallest))
                .collect(),
            tallest,
            masked: vec![false; words.len()],
            boxes: Vec::new(),
        }
    }

    fn text(&self, index: usize) -> &'a str {
        self.words[index].text.trim()
    }

    fn area_of(&self, indexes: &[usize]) -> Area {
        indexes
            .iter()
            .map(|&index| Area::of(&self.words[index]))
            .reduce(Area::with)
            .unwrap_or(Area {
                left: 0.0,
                right: 0.0,
                top: 0.0,
                bottom: 0.0,
            })
    }

    /// Up to `count` words from `index` rightwards, `index` first.
    fn run(&self, index: usize, count: usize) -> Vec<usize> {
        std::iter::successors(Some(index), |&at| self.next[at])
            .take(count)
            .collect()
    }

    /// Up to `count` words that end at `index`, in reading order.
    fn before(&self, index: usize, count: usize) -> Vec<usize> {
        let mut found: Vec<usize> = std::iter::successors(Some(index), |&at| {
            at.checked_sub(1)
                .filter(|&previous| self.next[previous] == Some(at))
        })
        .take(count)
        .collect();
        found.reverse();
        found
    }

    /// The empty space between a word and the next one, in heights of text.
    fn gap(&self, index: usize) -> f64 {
        let Some(next) = self.next[index] else {
            return f64::INFINITY;
        };
        let (left, right) = (&self.words[index], &self.words[next]);
        (right.x - left.x - left.w) / left.h.max(right.h).min(self.tallest).max(1.0)
    }

    fn mask(&mut self, index: usize, kind: &str) {
        if !std::mem::replace(&mut self.masked[index], true) {
            let whole = self.with_unread_end(self.words[index].clone());
            self.boxes.push(padded_box(&whole, kind));
        }
    }

    /// The reader also drops the end of a long value: up to the next space.
    fn with_unread_end(&self, word: OcrWord) -> OcrWord {
        let area = Area::of(&word);
        let ink = self
            .picture
            .filter(|_| word.text.len() >= 8)
            .and_then(|picture| Ink::around(picture, area, word.h.min(self.tallest)));
        let right = ink.map_or(area.right, |ink| ink.whole_word(area).right);
        OcrWord {
            w: right - word.x,
            ..word
        }
    }

    /// `KEY =` with nothing read after it, but something there.
    fn unread_value(&mut self, label: usize) {
        let area = self.area_of(&[label]);
        let value = self
            .picture
            .and_then(|picture| Ink::around(picture, area, area.height().min(self.tallest)))
            .and_then(|ink| ink.word_after(area));
        if let Some(value) = value {
            self.boxes.push(padded_box(&value.as_word(), SECRET_KIND));
        }
    }

    /// Masks the end of a word, from the byte `start`. Leaves the name of the key.
    fn mask_from(&mut self, index: usize, start: usize, kind: &str) {
        if std::mem::replace(&mut self.masked[index], true) {
            return;
        }
        let word = self.with_unread_end(self.words[index].clone());
        let read = self.words[index].w;
        let hidden = read * visible_share(&word.text, start);
        let tail = OcrWord {
            text: String::new(),
            x: word.x + hidden,
            w: word.w - hidden,
            ..word
        };
        self.boxes.push(padded_box(&tail, kind));
    }

    /// One box over several words, spaces included.
    fn mask_together(&mut self, indexes: &[usize], kind: &str) {
        let (Some(&first), Some(&last)) = (indexes.first(), indexes.last()) else {
            return;
        };
        let mut whole = self.words[first].clone();
        for &index in indexes {
            let word = &self.words[index];
            let bottom = (whole.y + whole.h).max(word.y + word.h);
            whole.y = whole.y.min(word.y);
            whole.h = bottom - whole.y;
            self.masked[index] = true;
        }
        whole.w = self.words[last].x + self.words[last].w - whole.x;
        self.boxes.push(padded_box(&whole, kind));
    }

    /// Follows a value the reader cut: inside quotes, on the same line, or at the
    /// right edge of a terminal that wrapped it.
    fn mask_rest_of_value(&mut self, index: usize, value: &str, kind: &str) {
        let mut at = index;
        let quote = value
            .chars()
            .next()
            .filter(|c| matches!(c, '"' | '\'' | '`'));
        if let Some(quote) = quote {
            let closed = value.get(1..).is_some_and(|rest| rest.contains(quote));
            let closing = self
                .run(index, 7)
                .into_iter()
                .skip(1)
                .position(|word| self.text(word).contains(quote));
            if let (false, Some(count)) = (closed, closing) {
                for word in self.run(index, count + 2).into_iter().skip(1) {
                    self.mask(word, kind);
                }
                return;
            }
        }
        // Pieces closer than a space belong together. Around the width of a space,
        // one that reads as a word is only taken when a piece of key follows it:
        // `sk-` `proj` `-kg4ruq…`.
        let mut waiting = None;
        while let Some(next) = self.next[at].filter(|_| self.gap(at) <= TIGHT) {
            if self.gap(at) <= GLUED || is_loose_fragment(self.text(next)) {
                for piece in waiting.take().into_iter().chain([next]) {
                    self.mask(piece, kind);
                }
            } else if waiting.replace(next).is_some() {
                return;
            }
            at = next;
        }
        if waiting.is_some() || self.next[at].is_some() {
            return;
        }
        // Last word of its line, and long: the next line may carry the rest.
        let mut long_enough = strip_punctuation(value).len() >= 24;
        for _ in 0..12 {
            let Some(below) = self.line_below(at).filter(|_| long_enough) else {
                return;
            };
            if !is_token_fragment(self.text(below), 8) {
                return;
            }
            self.mask(below, kind);
            long_enough = self.next[below].is_none();
            at = below;
        }
    }

    /// The head of a key cut in pieces, when its middle gave it away.
    fn mask_pieces_before(&mut self, index: usize, kind: &str) {
        let pieces = self.before(index, 7);
        let before = &pieces[..pieces.len() - 1];
        let head = before
            .iter()
            .rposition(|&at| starts_like_key(self.text(at)));
        let close = before
            .iter()
            .rev()
            .take_while(|&&at| self.gap(at) <= TIGHT && is_token_fragment(self.text(at), 3))
            .count();
        for &at in &before[head.unwrap_or(before.len()).min(before.len() - close)..] {
            self.mask(at, kind);
        }
    }

    fn line_below(&self, index: usize) -> Option<usize> {
        let word = &self.words[index];
        let below = self.words.get(index + 1)?;
        let step = below.y - word.y;
        let tall = word.h.max(below.h);
        (below.x <= word.x + tall && step > tall * 0.6 && step < tall * 2.4).then_some(index + 1)
    }

    /// `Mot de passe : …`, `"password": "…"`, `API_KEY = …`.
    fn label(&mut self, index: usize) {
        let text = self.text(index);
        let separated = text.ends_with([':', '=']);
        let spoken = |scan: &Self, end: usize| scan.spoken_label(end, scan.text(end));
        if self.glued_label(index) {
            return;
        }

        if separated {
            let named = if text.trim_end_matches([':', '=']).is_empty() {
                index
                    .checked_sub(1)
                    .filter(|&before| self.next[before] == Some(index))
            } else {
                Some(index)
            };
            let Some(named) = named else { return };
            let expected = spoken(self, named)
                .or_else(|| is_sensitive_key(self.text(named)).then_some(Expected::Secret));
            match (expected, self.next[index]) {
                (Some(expected), Some(value)) => self.labelled_value(index, value, expected),
                (Some(Expected::Secret | Expected::Password), None) => self.unread_value(index),
                _ => {}
            }
            return;
        }

        if strip_punctuation(text).eq_ignore_ascii_case("bearer") {
            if let Some(value) = self.next[index] {
                if looks_like_secret_value(self.text(value), true) {
                    self.mask(value, "Jeton Bearer");
                    self.mask_rest_of_value(value, self.text(value), "Jeton Bearer");
                }
            }
            return;
        }

        // A form or a table: no colon, the password beside its label or under it.
        if spoken(self, index) == Some(Expected::Password) {
            // The reader turns the colon into a dot, or leaves the hole it stood in,
            // wider than a space. What follows is then the password, whatever it is.
            if let Some(next) = self.next[index] {
                let sign = matches!(self.text(next), "." | "," | ";" | "·" | "•");
                let value = if sign { self.next[next] } else { Some(next) };
                if let Some(value) = value.filter(|_| sign || COLON_HOLE.contains(&self.gap(index)))
                {
                    self.labelled_value(index, value, Expected::Password);
                    return;
                }
            }
            // Or into a dash.
            let beside = self.next[index].and_then(|next| {
                let sign = self.text(next);
                let lost_colon = sign.chars().count() <= 2 && !sign.contains(char::is_alphanumeric);
                if lost_colon {
                    self.next[next]
                } else {
                    Some(next)
                }
            });
            if let Some(value) = beside.or_else(|| self.under_label(index)) {
                if is_strong_password(self.text(value)) {
                    self.mask(value, "Mot de passe");
                }
            }
        }
    }

    /// What the words up to `end` announce, `last` standing for the one at `end`.
    fn spoken_label(&self, end: usize, last: &str) -> Option<Expected> {
        let words = self.before(end, 3);
        let phrase: String = words[..words.len() - 1]
            .iter()
            .map(|&at| self.text(at))
            .chain([last])
            .flat_map(str::chars)
            .filter_map(plain_letter)
            .collect();
        SPOKEN_LABELS
            .iter()
            .find(|(label, _)| phrase.ends_with(label))
            .map(|(_, expected)| *expected)
    }

    /// « passe :Soleil » or « passe:Soleil » : the reader lost the space after the
    /// colon, so the value sits in the same word.
    fn glued_label(&mut self, index: usize) -> bool {
        let text = self.text(index);
        let Some((name, value)) = text.split_once([':', '=']) else {
            return false;
        };
        let end = if name.is_empty() {
            index
                .checked_sub(1)
                .filter(|&before| self.next[before] == Some(index))
        } else {
            Some(index)
        };
        let expected = end.and_then(|end| {
            self.spoken_label(
                end,
                if name.is_empty() {
                    self.text(end)
                } else {
                    name
                },
            )
        });
        let clean = strip_punctuation(value);
        let password = expected == Some(Expected::Password)
            && clean.chars().count() >= 4
            && !value.starts_with([':', '/'])
            && !is_harmless_value(clean);
        if password && !self.masked[index] {
            let start = text.len() - value.len();
            self.mask_from(index, start, SECRET_KIND);
            self.mask_rest_of_value(index, value, SECRET_KIND);
        }
        password
    }

    /// The word of a form field, right under the first word of its label.
    fn under_label(&self, index: usize) -> Option<usize> {
        let label = self.before(index, 5);
        let first = &self.words[*label.first()?];
        let tall = first.h.max(1.0);
        self.words.iter().position(|word| {
            let step = word.y - first.y;
            (word.x - first.x).abs() <= tall * 2.0 && step > tall && step <= tall * 4.0
        })
    }

    fn labelled_value(&mut self, label: usize, value: usize, expected: Expected) {
        let text = self.text(value);
        let clean = strip_punctuation(text);
        let (kind, accepted) = match expected {
            Expected::Password => (
                SECRET_KIND,
                clean.chars().count() >= 4 && !is_harmless_value(clean),
            ),
            Expected::Code => (
                "Code",
                (3..=8).contains(&clean.len()) && clean.bytes().all(|b| b.is_ascii_digit()),
            ),
            Expected::Secret => (SECRET_KIND, looks_like_secret_value(text, false)),
        };
        if !accepted || self.masked[value] {
            return;
        }
        // From the label on: the reader also loses the first letter of a value.
        let end_of_label = self.words[label].x + self.words[label].w;
        let word = self.with_unread_end(self.words[value].clone());
        let space = word.x - end_of_label;
        let reach = if space > 0.0 && space <= word.h * 2.5 {
            space
        } else {
            0.0
        };
        let wider = OcrWord {
            x: word.x - reach,
            w: word.w + reach,
            ..word
        };
        self.boxes.push(padded_box(&wider, kind));
        self.masked[value] = true;
        self.mask_rest_of_value(value, text, kind);
    }

    /// `--password …`, `mysql -p…`, `curl -u user:…`.
    fn command_option(&mut self, index: usize) {
        let text = self.text(index);
        if !text.starts_with('-') {
            return;
        }
        let used_by = |scan: &Self, programs: &[&str]| {
            scan.before(index, 12)
                .into_iter()
                .any(|at| programs.iter().any(|name| scan.text(at).starts_with(name)))
        };
        if !text.contains('=') && is_sensitive_key(text.trim_start_matches('-')) {
            if let Some(value) = self.next[index] {
                let given = self.text(value);
                if given.len() >= 4 && !given.starts_with('-') && !is_harmless_value(given) {
                    self.mask(value, "Mot de passe");
                    self.mask_rest_of_value(value, given, "Mot de passe");
                }
            }
        } else if text.starts_with("-p")
            && text.len() >= 6
            && used_by(self, &["mysql", "mariadb", "sshpass"])
        {
            self.mask_from(index, 2, "Mot de passe");
        } else if text == "-u" && used_by(self, &["curl"]) {
            if let Some(value) = self.next[index] {
                if let Some(colon) = self.text(value).find(':') {
                    self.mask_from(value, colon + 1, "Mot de passe");
                }
            }
        }
    }

    /// What the word says by itself.
    fn word(&mut self, index: usize) {
        let text = self.text(index);
        if text.is_empty() || self.masked[index] {
            return;
        }
        // `commit 45cbca2…` names a version of the code, not a key.
        let is_commit = text.len() == 40
            && text.bytes().all(|b| b.is_ascii_hexdigit())
            && self
                .before(index, 2)
                .first()
                .is_some_and(|&at| at != index && self.text(at) == "commit");
        if is_commit {
            return;
        }

        let cut_url = self.next[index].filter(|&next| {
            self.gap(index) <= TIGHT
                && text.contains("//")
                && is_url_with_password(&format!("{text}{}", self.text(next)))
        });
        if is_url_with_password(text) {
            self.mask(index, "Mot de passe");
        } else if let Some(next) = cut_url {
            self.mask_together(&[index, next], "Mot de passe");
        } else if let Some(pieces) = self.broken_email(index) {
            // The name before `=` stays, as it does for an address in one piece.
            let start = text.find('=').map_or(0, |equals| equals + 1);
            self.mask_from(index, start, "E-mail");
            for &piece in &pieces[1..] {
                self.mask(piece, "E-mail");
            }
        } else if let Some(start) = assignment_value_start(text) {
            let kind = "Variable .env";
            self.mask_from(index, start, kind);
            self.mask_rest_of_value(index, text.get(start..).unwrap_or(text), kind);
        } else if let Some((start, kind)) = find_token(text) {
            self.mask_from(index, start, kind);
            if start == 0 {
                self.mask_pieces_before(index, kind);
            }
            self.mask_rest_of_value(index, text.get(start..).unwrap_or(text), kind);
        } else if is_email(text) {
            self.mask(index, "E-mail");
        } else if is_ip_address(text) {
            self.mask(index, "Adresse IP");
        } else {
            self.broken_token(index);
        }
    }

    /// An address the reader cut beside its `@` or one of its dots:
    /// `camille@lune.` `example`.
    fn broken_email(&self, index: usize) -> Option<Vec<usize>> {
        const JOINTS: [char; 2] = ['@', '.'];
        let mut pieces = vec![index];
        let mut address = self.text(index).to_owned();
        // An address in one piece needs no neighbour.
        while !is_email(&address) && pieces.len() < 4 {
            let last = pieces[pieces.len() - 1];
            let next = self.next[last].filter(|_| self.gap(last) <= 1.0)?;
            let more = self.text(next);
            let cut_here = address.ends_with(JOINTS) || more.starts_with(JOINTS);
            // « … à bob@lune. Merci »: a capital starts a sentence, not a domain.
            if !cut_here || more.starts_with(char::is_uppercase) {
                return None;
            }
            address.push_str(more);
            pieces.push(next);
        }
        (pieces.len() > 1 && is_email(&address)).then_some(pieces)
    }

    /// A known key in several pieces. The first two spaces may be wide ones, where the
    /// reader dropped an underscore.
    fn broken_token(&mut self, index: usize) {
        let mut pieces = vec![index];
        for step in 0..MOST_PIECES {
            let widest = if step < 2 { 1.2 } else { TIGHT };
            let texts: Vec<&str> = pieces.iter().map(|&at| self.text(at)).collect();
            if let Some(kind) = broken_token_kind(&texts) {
                self.mask_together(&pieces, kind);
                if let Some(&last) = pieces.last() {
                    self.mask_rest_of_value(last, &texts.concat(), kind);
                }
                return;
            }
            let last = pieces[pieces.len() - 1];
            match self.next[last] {
                Some(next) if self.gap(last) <= widest => pieces.push(next),
                _ => return,
            }
        }
    }

    fn grouped_number(&mut self, index: usize) {
        if self.masked[index] {
            return;
        }
        // « IBAN:BE68 5390 … »: the label glued to the first group.
        let first = self.text(index);
        let first = first.rsplit(':').next().unwrap_or(first);
        let mut run = vec![index];
        let mut groups = vec![strip_punctuation_but_parenthesis(first)];
        while let (Some(&last), Some(next)) = (run.last(), run.last().and_then(|&at| self.next[at]))
        {
            let group = strip_punctuation_but_parenthesis(self.text(next));
            let listed = self.text(last).ends_with([',', ';']);
            if listed || run.len() == 9 || self.gap(last) > 1.6 || !numbers::is_number_group(group)
            {
                break;
            }
            run.push(next);
            groups.push(group);
        }
        if !numbers::is_number_group(groups[0]) {
            return;
        }
        // The longest reading first: an IBAN also holds shorter numbers.
        for length in (1..=run.len()).rev() {
            if let Some(kind) = numbers::number_kind(&groups[..length]) {
                self.mask_together(&run[..length], kind);
                return;
            }
        }
    }
}

fn strip_punctuation_but_parenthesis(text: &str) -> &str {
    text.trim_matches(|c: char| matches!(c, '"' | '\'' | '`' | ',' | ';' | '.' | '[' | ']'))
}

/// Lower case without accents, and nothing but letters: « Clé privée » and
/// « Cle privee » read the same, and so do the reader's mistakes on accents.
fn plain_letter(letter: char) -> Option<char> {
    let plain = match letter.to_lowercase().next()? {
        'à' | 'â' | 'ä' => 'a',
        'é' | 'è' | 'ê' | 'ë' => 'e',
        'î' | 'ï' => 'i',
        'ô' | 'ö' => 'o',
        'ù' | 'û' | 'ü' => 'u',
        'ç' => 'c',
        'ñ' => 'n',
        other => other,
    };
    plain.is_ascii_alphabetic().then_some(plain)
}

/// The nearest word to the right on the same line. By position and not by order:
/// the reader returns a table column by column.
fn next_on_line(words: &[OcrWord], index: usize, tallest: f64) -> Option<usize> {
    let anchor = &words[index];
    let middle = anchor.y + anchor.h / 2.0;
    words
        .iter()
        .enumerate()
        .filter(|(at, candidate)| {
            let tall = anchor.h.max(candidate.h).min(tallest);
            *at != index
                && (candidate.y + candidate.h / 2.0 - middle).abs() <= tall * 0.6
                && candidate.x > anchor.x + anchor.w * 0.5
                && candidate.x - (anchor.x + anchor.w) <= tall * 6.0
        })
        .min_by(|(_, a), (_, b)| a.x.total_cmp(&b.x))
        .map(|(at, _)| at)
}

/// The median height of a word. Some readers return a box twice too tall, which
/// would reach the lines above and below.
fn usual_height(words: &[OcrWord]) -> f64 {
    let mut heights: Vec<f64> = words.iter().map(|word| word.h).collect();
    heights.sort_by(f64::total_cmp);
    heights.get(heights.len() / 2).copied().unwrap_or(1.0)
}

/// How much of a word can stay in view when the secret starts at byte `start`.
///
/// The width of each letter is unknown, so this takes the smaller of two guesses,
/// every letter alike (a terminal) and by the usual widths (everything else), and
/// steps back one letter. Showing the start of a password is the only wrong answer.
fn visible_share(text: &str, start: usize) -> f64 {
    let width = |c: char| match c {
        'i' | 'j' | 'l' | 'I' | '.' | ',' | ':' | ';' | '\'' | '|' | '!' => 0.5,
        'f' | 'r' | 't' | '-' | '/' | '(' | ')' | '"' => 0.7,
        'm' | 'w' | 'M' | 'W' | '@' => 1.5,
        'A'..='Z' => 1.25,
        _ => 1.0,
    };
    let (mut kept, mut kept_width, mut all, mut all_width) = (0.0, 0.0, 0.0, 0.0);
    for (at, letter) in text.char_indices() {
        if at < start {
            kept += 1.0;
            kept_width += width(letter);
        }
        all += 1.0;
        all_width += width(letter);
    }
    if start == 0 || all < 1.0 {
        return 0.0;
    }
    let share: f64 = f64::min(kept / all, kept_width / all_width);
    (share - 1.0 / all).max(0.0)
}

fn padded_box(word: &OcrWord, kind: &str) -> SecretBox {
    padded_block(word, word.h, kind)
}

/// The margin follows the height of a line, not the height of the whole block.
fn padded_block(word: &OcrWord, line: f64, kind: &str) -> SecretBox {
    let pad_x = (line * 0.25).clamp(4.0, 12.0);
    let pad_y = (line * 0.20).clamp(3.0, 10.0);
    SecretBox {
        kind: kind.to_owned(),
        x: (word.x - pad_x).max(0.0),
        y: (word.y - pad_y).max(0.0),
        w: word.w + pad_x * 2.0,
        h: word.h + pad_y * 2.0,
    }
}
