//! What a batch copy takes when nothing is ticked: the captures of this session,
//! until they have been copied and a new one starts the next series.
//!
//! It used to take the whole tray, which outlives a restart: a capture forgotten
//! three days ago left with the ones just taken.

#[derive(Debug, Default)]
pub(super) struct Series {
    /// In the order they were taken.
    ids: Vec<String>,
    copied: Vec<String>,
}

impl Series {
    /// A new capture. The ones already copied make room for it, and not before:
    /// copying twice in a row gives the same thing twice.
    pub(super) fn add(&mut self, id: &str) {
        let copied = std::mem::take(&mut self.copied);
        self.ids.retain(|known| !copied.contains(known));
        self.ids.push(id.to_owned());
    }

    pub(super) fn mark_copied(&mut self, ids: &[String]) {
        self.copied.extend_from_slice(ids);
    }

    pub(super) fn ids(&self) -> &[String] {
        &self.ids
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copying_twice_gives_the_same_captures_and_a_new_one_starts_over() {
        let mut series = Series::default();
        series.add("a");
        series.add("b");
        series.mark_copied(&["a".to_owned(), "b".to_owned()]);
        assert_eq!(series.ids(), ["a", "b"]);

        series.add("c");
        assert_eq!(series.ids(), ["c"]);
        series.add("d");
        assert_eq!(series.ids(), ["c", "d"]);
    }

    #[test]
    fn a_capture_that_was_not_copied_stays_for_the_next_batch() {
        let mut series = Series::default();
        series.add("a");
        series.add("b");
        series.mark_copied(&["b".to_owned()]);
        series.add("c");
        assert_eq!(series.ids(), ["a", "c"]);
    }
}
