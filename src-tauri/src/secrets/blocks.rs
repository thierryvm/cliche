//! A key written over several lines, masked as a whole.
//!
//! The reader garbles random characters, and a line it garbled too much no longer
//! looks like a key by itself. Its neighbours still do, and half a key left in view
//! is a key left in view: one line recognised takes the lines above and below it.

use super::ink::Ink;
use super::tokens::{average_run, find_token, is_key_text, starts_like_key};
use super::{padded_block, visible_share, Area, Scan, GLUED, TIGHT};

/// The widest hole, in heights of text, inside a line of a key: the reader dropped
/// a letter or two. A wider one is a margin or another column.
const HOLE: f64 = 1.6;
/// From here on, a line of random characters is a key whatever is around it.
const SURE: usize = 40;

/// The part of a line of text that belongs to a key.
#[derive(Clone)]
pub(super) struct KeyLine {
    words: Vec<usize>,
    area: Area,
    /// Where its line of text starts: a key that wraps goes on from there, and not
    /// from under `KEY =`.
    margin: f64,
    /// Nothing before it on its line, so the key may come from the line above.
    opens: bool,
    /// Nothing after it, so the key may go on below.
    closes: bool,
    glued: String,
    longest: usize,
    kind: Option<&'static str>,
}

impl KeyLine {
    /// The header of a key: the key starts on the next line.
    pub(super) fn header(area: Area) -> Self {
        Self {
            words: Vec::new(),
            area,
            margin: area.left,
            opens: false,
            closes: true,
            glued: String::new(),
            longest: 0,
            kind: None,
        }
    }

    /// Average length of the pieces. A sentence is made of short words.
    fn solid(&self) -> bool {
        self.glued.len() >= self.words.len() * 6
    }

    fn is_sure(&self) -> bool {
        let count = |test: fn(&u8) -> bool| self.glued.bytes().filter(test).count();
        let (upper, lower) = (count(u8::is_ascii_uppercase), count(u8::is_ascii_lowercase));
        let random = upper * 6 >= self.glued.len()
            && lower * 6 >= self.glued.len()
            && average_run(&self.glued) <= 2.8;
        random
            && self.solid()
            && (self.glued.len() >= SURE && self.longest >= 12
                || self.glued.len() >= 24 && self.kind.is_some())
    }

    /// Next to a line that is sure, less is enough.
    fn is_likely(&self) -> bool {
        self.solid()
            && (self.glued.len() >= 16 && average_run(&self.glued) <= 3.2
                || self.longest >= 24 && average_run(&self.glued) <= 4.0)
    }

    /// The shorter line that ends a key: `Qw3f==`.
    fn is_last_of(&self, block: Area) -> bool {
        (self.area.left - block.left).abs() <= self.area.height() * 2.0
            && self.area.width() < block.width()
            && (self.glued.ends_with('=')
                || self.glued.len() >= 2 && average_run(&self.glued) <= 3.0)
    }

    fn fits(&self, block: Area, side: f64) -> bool {
        if side < 0.0 {
            self.closes && self.reaches_end_of(block) && self.is_likely()
        } else {
            self.opens && (self.is_likely() || self.is_last_of(block))
        }
    }

    /// A line cut short is the last one of its key.
    fn reaches_end_of(&self, block: Area) -> bool {
        self.area.right >= block.right - block.width() * 0.3
    }
}

impl Scan<'_> {
    pub(super) fn keys_over_several_lines(&mut self) {
        let lines = self.key_lines();
        for index in 0..self.words.len() {
            if let Some(header) = self.private_key_header(index) {
                self.announced_key(&lines, &header);
            }
        }
        for sure in &lines {
            let taken = sure.words.iter().any(|&word| self.masked[word]);
            if taken || sure.words.is_empty() || !sure.is_sure() {
                continue;
            }
            let block = self.whole_key(&lines, sure);
            // One word on one line: the rules on words know better what it is.
            if block.len() > 1 || sure.words.len() > 1 {
                let kind = block.iter().find_map(|line| line.kind);
                self.mask_block(&block, kind.unwrap_or("Jeton / Secret"));
            }
        }
    }

    /// Every line of text, reduced to what could be a piece of key. The others are
    /// kept, empty, because they stand between two lines that are not neighbours.
    fn key_lines(&self) -> Vec<KeyLine> {
        let mut continued = vec![false; self.words.len()];
        for next in self.next.iter().flatten() {
            continued[*next] = true;
        }
        let is_long = |word: usize| {
            let text = self.text(word);
            text.len() >= 8 && is_key_text(text)
        };
        let mut lines = Vec::new();
        for start in (0..self.words.len()).filter(|&at| !continued[at]) {
            let run = self.run(start, 400);
            let ends_line = |at: usize| {
                run.get(at + 1).is_none_or(|&next| {
                    self.gap(run[at]) > HOLE && !(is_long(run[at]) && is_long(next))
                })
            };
            let mut from = 0;
            for at in (0..run.len()).filter(|&at| ends_line(at)) {
                lines.push(self.key_part(&run[from..=at]));
                from = at + 1;
            }
        }
        lines
    }

    fn key_part(&self, line: &[usize]) -> KeyLine {
        // Pieces that say it alone, then what touches them.
        let says_it = |&at: &usize| {
            let (start, piece) = value_part(self.text(at));
            piece.len() >= 8 && is_key_text(piece) && (average_run(piece) <= 3.0 || start > 0)
        };
        let is_piece = |&at: &usize| is_key_text(value_part(self.text(at)).1);
        let found = line
            .iter()
            .position(says_it)
            .zip(line.iter().rposition(says_it))
            // A short line in one piece may end a key.
            .or_else(|| (line.len() == 1).then_some((0, 0)))
            .filter(|&(first, last)| line[first..=last].iter().all(is_piece))
            // `RegOpenKeyExW, RegSetValueExW,` is a list of names.
            .filter(|&(first, last)| {
                !line[first..last]
                    .iter()
                    .any(|&at| self.text(at).ends_with([',', ';']) && self.gap(at) > GLUED)
            });
        let Some((mut first, mut last)) = found else {
            return self.line_of(line, &[]);
        };
        let joins = |at: usize, gap: f64| {
            let text = self.text(at);
            is_key_text(text)
                && !starts_like_key(text)
                && (gap <= TIGHT
                    || text.len() < 20
                        && average_run(text) <= 2.5
                        && text.contains(|c: char| c.is_ascii_alphabetic()))
        };
        while first > 0 && joins(line[first - 1], self.gap(line[first - 1])) {
            first -= 1;
        }
        while last + 1 < line.len() && joins(line[last + 1], self.gap(line[last])) {
            last += 1;
        }
        self.line_of(line, &line[first..=last])
    }

    fn line_of(&self, line: &[usize], key: &[usize]) -> KeyLine {
        let shown = if key.is_empty() { line } else { key };
        // The number of the line, in the margin of an editor, is not part of it.
        let numbered = |&&at: &&usize| {
            let text = self.text(at);
            text.len() <= 5 && text.bytes().all(|b| b.is_ascii_digit())
        };
        let numbers = line.iter().take_while(numbered).count();
        let line = if numbers < line.len() {
            &line[numbers..]
        } else {
            line
        };
        let (start, _) = value_part(self.text(shown[0]));
        let word = &self.words[shown[0]];
        let end = self.text(shown[shown.len() - 1]);
        let area = self.area_of(shown);
        KeyLine {
            words: key.to_vec(),
            area: Area {
                left: area.left + word.w * visible_share(&word.text, start),
                ..area
            },
            margin: self.area_of(line).left,
            opens: !key.is_empty() && key[0] == line[0] && start == 0,
            closes: key.last() == line.last() && !end.ends_with(['"', '\'', '`']),
            glued: key.iter().map(|&at| value_part(self.text(at)).1).collect(),
            longest: key.iter().map(|&at| self.text(at).len()).max().unwrap_or(0),
            kind: key
                .iter()
                .find_map(|&at| find_token(self.text(at)).map(|(_, kind)| kind)),
        }
    }

    /// The lines of the key that `sure` belongs to, from top to bottom.
    fn whole_key(&self, lines: &[KeyLine], sure: &KeyLine) -> Vec<KeyLine> {
        let ink = self.picture.and_then(|picture| {
            let sample = sure
                .words
                .iter()
                .max_by_key(|&&at| self.text(at).len())
                .map(|&at| self.area_of(&[at]))?;
            Ink::around(picture, sample, sure.area.height().min(self.tallest))
        });
        let start = self.completed(sure, ink.as_ref());
        let mut block = self.follow(lines, ink.as_ref(), &start, start.area, -1.0);
        block.reverse();
        // What was found above says how wide the key is.
        let whole = block
            .iter()
            .map(|line| line.area)
            .fold(start.area, Area::with);
        let below = self.follow(lines, ink.as_ref(), &start, whole, 1.0);
        block.push(start);
        block.extend(below);
        block
    }

    /// The lines that carry on a key, upwards or downwards, nearest first. `known`
    /// is what was already found of it.
    pub(super) fn follow(
        &self,
        lines: &[KeyLine],
        ink: Option<&Ink>,
        start: &KeyLine,
        known: Area,
        side: f64,
    ) -> Vec<KeyLine> {
        let mut found: Vec<KeyLine> = Vec::new();
        let mut whole = Area {
            left: known.left.min(start.margin),
            ..known
        };
        while found.len() < 400 {
            let at = found.last().unwrap_or(start);
            let next = if side < 0.0 {
                at.opens
                    .then(|| self.next_key_line(lines, ink, at, whole, side))
            } else if at.closes && at.reaches_end_of(whole) {
                Some(self.next_key_line(lines, ink, at, whole, side))
            } else if at.closes {
                // A line cut short is the last one of its key, unless the reader
                // lost its end: only what looks like a key by itself goes on.
                Some(
                    neighbour(lines, at, whole, side)
                        .filter(|line| line.fits(whole, side))
                        .filter(|line| line.is_likely() || line.glued.ends_with('='))
                        .map(|line| self.completed(line, ink)),
                )
            } else {
                None
            };
            let Some(next) = next.flatten() else { break };
            whole = whole.with(next.area);
            found.push(next);
        }
        found
    }

    /// A line with the start and the end that the reader did not read, or garbled too
    /// much: they touch the rest.
    fn completed(&self, line: &KeyLine, ink: Option<&Ink>) -> KeyLine {
        let mut line = line.clone();
        let Some(ink) = ink else { return line };
        let seen = ink.whole_word(line.area);
        line.area.right = seen.right;
        // `KEY=dW50…` has no space either, and its name can stay.
        let named = (0..self.words.len())
            .any(|at| seen.holds_middle_of(&self.words[at]) && is_named(self.text(at)));
        if line.opens || !named {
            line.area.left = seen.left;
            line.opens |= seen.left <= line.margin + line.area.height() * 0.5;
            line.margin = line.margin.min(seen.left);
        }
        line
    }

    /// The line above or below, when it carries on the key: by what the reader made
    /// of it, or by its ink when it read nothing there, or nonsense.
    fn next_key_line(
        &self,
        lines: &[KeyLine],
        ink: Option<&Ink>,
        from: &KeyLine,
        whole: Area,
        side: f64,
    ) -> Option<KeyLine> {
        let read = neighbour(lines, from, whole, side);
        let seen = ink.and_then(|ink| ink.next_line(from.area, whole, side));
        let Some(seen) = seen else {
            return read
                .filter(|line| line.fits(whole, side))
                .map(|line| self.completed(line, ink));
        };
        let words: Vec<usize> = (0..self.words.len())
            .filter(|&at| seen.area.holds_middle_of(&self.words[at]))
            .collect();
        if let Some(line) = read.filter(|line| line.area.shares_line_with(seen.area)) {
            if line.fits(whole, side) {
                return Some(self.completed(line, ink));
            }
            let long = seen.area.width() >= seen.area.height() * 10.0;
            if !long || words.iter().any(|&at| is_plain(self.text(at))) {
                return None;
            }
        }
        Some(KeyLine {
            words,
            area: seen.area,
            margin: seen.area.left,
            opens: seen.whole,
            closes: true,
            glued: String::new(),
            longest: 0,
            kind: None,
        })
    }

    /// From edge to edge, and down to the next line: what the reader dropped at the
    /// end of a line, or a whole line between two others, is hidden with the rest.
    pub(super) fn mask_block(&mut self, block: &[KeyLine], kind: &str) {
        let Some(whole) = block.iter().map(|line| line.area).reduce(Area::with) else {
            return;
        };
        let line = block[0].area.height().min(self.tallest);
        let mut areas: Vec<Area> = Vec::new();
        for (at, line) in block.iter().enumerate() {
            let below = block.get(at + 1);
            let full = below.is_some() || line.reaches_end_of(whole);
            let area = Area {
                left: if line.opens {
                    whole.left
                } else {
                    line.area.left
                },
                right: if line.closes && full {
                    whole.right
                } else {
                    line.area.right
                },
                top: line.area.top,
                bottom: below.map_or(line.area.bottom, |next| line.area.bottom.max(next.area.top)),
            };
            match areas.last_mut() {
                Some(above) if above.left == area.left && above.right == area.right => {
                    above.bottom = above.bottom.max(area.bottom);
                }
                _ => areas.push(area),
            }
            for &word in &line.words {
                self.masked[word] = true;
            }
        }
        for area in areas {
            self.boxes.push(padded_block(&area.as_word(), line, kind));
        }
    }
}

/// The nearest line above or below, whatever it holds, when it is close enough.
fn neighbour<'l>(
    lines: &'l [KeyLine],
    from: &KeyLine,
    block: Area,
    side: f64,
) -> Option<&'l KeyLine> {
    let tall = from.area.height();
    let (step, line) = lines
        .iter()
        .filter(|line| {
            let shared = line.area.right.min(block.right) - line.area.left.max(block.left);
            shared > line.area.width().min(block.width()) * 0.5
        })
        .map(|line| ((line.area.middle() - from.area.middle()) * side, line))
        .filter(|(step, _)| *step > tall * 0.6)
        .min_by(|a, b| a.0.total_cmp(&b.0))?;
    // Twice as far when a line the reader missed stands between two that are sure.
    let reach = if line.is_likely() && line.longest >= 16 {
        5.0
    } else {
        2.6
    };
    (step <= tall.max(line.area.height()) * reach).then_some(line)
}

/// `NAME=value`, an address, the frame of a key: not random characters alone.
fn is_named(text: &str) -> bool {
    text.contains("--") || text.trim_end_matches(['=', ':']).contains(['=', ':'])
}

/// What the reader read well enough to tell that it is no piece of a key.
fn is_plain(text: &str) -> bool {
    is_named(text) || text.len() >= 6 && average_run(text) > 4.5
}

/// Where the value starts in a word like `KEY=dW50…` or `"dW50…`, and the value.
fn value_part(text: &str) -> (usize, &str) {
    let start = text
        .char_indices()
        .filter(|(_, c)| matches!(c, '=' | ':' | '"' | '\'' | '`'))
        .map(|(at, c)| at + c.len_utf8())
        .rfind(|&at| text.len() - at >= 12)
        .unwrap_or(0);
    let value = text.get(start..).unwrap_or(text);
    (start, value.trim_end_matches(['"', '\'', '`', ',', ';']))
}
