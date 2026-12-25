//! A private key that says so: the line above it, and often the one below.

use super::blocks::KeyLine;
use super::ink::Ink;
use super::{padded_block, Area, Scan};

impl Scan<'_> {
    /// `-----BEGIN … PRIVATE KEY-----`, or `Private-Lines: 1` in a PuTTY file. The
    /// reader melts the dashes, but it knows these words.
    pub(super) fn private_key_header(&self, index: usize) -> Option<Vec<usize>> {
        let text = self.text(index);
        if text.starts_with("Private-Lines") {
            return Some(self.run(index, 2));
        }
        let header = text.contains("BEGIN").then(|| self.run(index, 6))?;
        let says = |word: &str| header.iter().any(|&at| self.text(at).contains(word));
        (says("PRIVATE") && says("KEY")).then_some(header)
    }

    /// Everything under the header of a private key, down to the line that ends it,
    /// whether the reader read it or not. Without that line, as far as it looks like
    /// a key.
    pub(super) fn announced_key(&mut self, lines: &[KeyLine], header: &[usize]) {
        const KIND: &str = "Clé privée";
        let top = self.area_of(header);
        let tall = top.height();
        let below = |area: Area| area.middle() > top.bottom && area.left < top.right + tall * 2.0;
        let nearest = |marks: &[&str]| {
            (0..self.words.len())
                .filter(|&at| marks.iter().any(|mark| is_frame(self.text(at), mark)))
                .map(|at| self.area_of(&[at]))
                .filter(|&area| below(area))
                .min_by(|a, b| a.top.total_cmp(&b.top))
        };
        let end = nearest(&["END", "MAC"]);
        let other = nearest(&["BEGIN"]);
        let end = end.filter(|end| other.is_none_or(|other| end.top < other.top));
        let ink = self
            .picture
            .and_then(|picture| Ink::around(picture, self.area_of(&header[..1]), tall));

        let Some(end) = end else {
            let start = KeyLine::header(top);
            let body = self.follow(lines, ink.as_ref(), &start, top, 1.0);
            self.mask_block(&body, KIND);
            return;
        };

        let mut area = Area {
            left: top.left.min(end.left),
            right: top.right.max(end.right),
            top: top.bottom,
            bottom: end.top,
        };
        let mut inside: Vec<usize> = (0..self.words.len())
            .filter(|&at| {
                let word = self.area_of(&[at]);
                (area.top..area.bottom).contains(&word.middle())
                    && word.right > area.left - tall * 2.0
            })
            .collect();
        inside.sort_by(|&a, &b| self.words[a].x.total_cmp(&self.words[b].x));
        for at in inside {
            let word = self.area_of(&[at]);
            // Further right is another window.
            if word.left <= area.right + tall * 3.0 {
                area.left = area.left.min(word.left);
                area.right = area.right.max(word.right);
                self.masked[at] = true;
            }
        }
        if let Some(ink) = &ink {
            area.right = ink.text_end(area);
        }
        // The margin stays inside, so that the two lines of the frame can be read.
        let margin = (tall * 0.2).max(3.0).min(area.height() / 3.0);
        area.top += margin;
        area.bottom -= margin;
        self.boxes.push(padded_block(&area.as_word(), tall, KIND));
    }
}

/// `-----END`, `--END`, `END`: what the reader makes of the dashes varies, and a
/// piece of key may hold the same three letters.
fn is_frame(text: &str, mark: &str) -> bool {
    text.trim_matches(|c: char| !c.is_ascii_alphanumeric()) == mark
        || text.contains(&format!("-{mark}"))
}
