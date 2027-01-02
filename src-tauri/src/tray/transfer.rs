//! Bringing the captures of one folder into another, without losing one.
//!
//! Every file is read back before its original may go: these folders hold the
//! only copy of a capture.

use std::fs;
use std::io;
use std::path::Path;

use super::{is_capture_filename, load_index, render_index, INDEX_FILE, MAX_TRAY_ITEMS};
use crate::disk;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Originals {
    Keep,
    /// Deleted once their copy has been read back.
    Remove,
}

/// Copies the captures, GIFs and videos of `from` into `to`, then lists them there
/// with the ones already present. Returns how many `to` now holds that came from `from`.
///
/// A file that cannot be copied does not stop the others, and is an error in the end.
pub fn transfer(from: &Path, to: &Path, originals: Originals) -> Result<usize, String> {
    let entries = match fs::read_dir(from) {
        Ok(entries) => entries,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(0),
        Err(error) => return Err(unreadable(&error)),
    };
    let names: Vec<String> = entries
        .filter_map(|entry| entry.ok()?.file_name().into_string().ok())
        .filter(|name| is_capture_filename(name) || is_film_filename(name))
        .collect();
    // A list with no file beside it may still name films kept in a folder of their own.
    if names.is_empty() && load_index(from).is_empty() {
        return Ok(0);
    }
    super::usable_folder(to)?;

    let mut copied = Vec::new();
    let mut failure = None;
    for name in &names {
        match copy_checked(&from.join(name), &to.join(name)) {
            Ok(()) => copied.push(name),
            Err(error) => failure = Some(error),
        }
    }
    // Listed before anything is deleted: the list holds the names people gave.
    merge_index(from, to).map_err(|error| incomplete(&error))?;
    if originals == Originals::Remove {
        for name in &copied {
            if let Err(error) = fs::remove_file(from.join(name)) {
                eprintln!("[cliche] tray: an original could not be removed: {error}");
            }
        }
        // Its list goes last, or the next start would bring back what is deleted here.
        if failure.is_none() {
            let _ = fs::remove_file(from.join(INDEX_FILE));
        }
    }
    match failure {
        Some(error) => Err(incomplete(&error)),
        None => Ok(copied.len()),
    }
}

fn unreadable(error: &io::Error) -> String {
    tr!(
        "impossible de lire les anciennes captures : {error}",
        "could not read the earlier captures: {error}"
    )
}

fn incomplete(error: &io::Error) -> String {
    tr!(
        "toutes les captures n'ont pas pu être copiées, les originaux sont toujours là : {error}",
        "not every capture could be copied, the originals are still there: {error}"
    )
}

/// `cliche-rec-<date>.gif` or `.mp4`, as the recorder names its films.
fn is_film_filename(name: &str) -> bool {
    name.strip_prefix("cliche-rec-")
        .and_then(|rest| {
            rest.strip_suffix(".gif")
                .or_else(|| rest.strip_suffix(".mp4"))
        })
        .is_some_and(|stamp| !stamp.is_empty() && stamp.bytes().all(|byte| byte.is_ascii_digit()))
}

/// The same capture may be in both folders after a first import. The one saved last
/// is kept: it is the one that carries the latest masks.
fn copy_checked(from: &Path, to: &Path) -> io::Result<()> {
    let bytes = fs::read(from)?;
    if to.is_file() {
        let saved = |path: &Path| fs::metadata(path)?.modified();
        if fs::read(to)? == bytes || saved(to)? >= saved(from)? {
            return Ok(());
        }
    }
    disk::replace_file(to, &bytes)?;
    if fs::read(to)? != bytes {
        return Err(io::Error::other("the copy differs from the original"));
    }
    Ok(())
}

/// Either list may name a film of a third folder, copied here by an earlier call: a row
/// always follows the copy, since the folder it named may go away.
fn merge_index(from: &Path, to: &Path) -> io::Result<()> {
    let mut items = load_index(to);
    for item in load_index(from) {
        let stays_behind = Path::new(&item.path).parent() == Some(from);
        if stays_behind && !to.join(&item.filename).is_file() {
            continue;
        }
        if !items.iter().any(|known| known.id == item.id) {
            items.push(item);
        }
    }
    for item in &mut items {
        let here = to.join(&item.filename);
        if here.is_file() {
            item.path = here.to_string_lossy().into_owned();
        }
    }
    items.sort_by_key(|item| std::cmp::Reverse(item.created_at_ms));
    items.truncate(MAX_TRAY_ITEMS);
    disk::replace_file(&to.join(INDEX_FILE), render_index(to, &items).as_bytes())
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::*;

    struct Folders {
        root: PathBuf,
        from: PathBuf,
        to: PathBuf,
    }

    impl Folders {
        fn new(name: &str) -> Self {
            let root =
                std::env::temp_dir().join(format!("cliche-transfer-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&root);
            let (from, to) = (root.join("old"), root.join("Cliché Studio"));
            fs::create_dir_all(&from).expect("test folder");
            Self { root, from, to }
        }
    }

    impl Drop for Folders {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    fn row(id: &str, place: &str, stamp: u64, label: &str) -> String {
        format!("{id}\t{place}\t10\t20\t3\t{stamp}\tregion\t1\t{label}\n")
    }

    #[test]
    fn captures_keep_their_names_and_originals_stay() {
        let folders = Folders::new("keep");
        fs::write(folders.from.join("cap-5-1.png"), b"one").expect("capture");
        fs::write(folders.from.join("cliche-rec-7.mp4"), b"two").expect("video");
        fs::write(folders.from.join("holiday.png"), b"not ours").expect("other file");
        let index = row("cap-5-1", "cap-5-1.png", 5, "Facture")
            + &row("cliche-rec-7", "cliche-rec-7.mp4", 7, "Film");
        fs::write(folders.from.join(INDEX_FILE), index).expect("index");

        assert_eq!(transfer(&folders.from, &folders.to, Originals::Keep), Ok(2));
        let items = load_index(&folders.to);
        let labels: Vec<&str> = items.iter().map(|item| item.label.as_str()).collect();
        assert_eq!(labels, ["Film", "Facture"]);
        assert!(items
            .iter()
            .all(|item| Path::new(&item.path).starts_with(&folders.to)));
        assert!(folders.from.join("cap-5-1.png").is_file());
        assert!(!folders.to.join("holiday.png").exists());
    }

    #[test]
    fn captures_already_there_stay_listed() {
        let folders = Folders::new("merge");
        fs::create_dir_all(&folders.to).expect("target");
        fs::write(folders.from.join("cap-5-1.png"), b"old").expect("capture");
        fs::write(
            folders.from.join(INDEX_FILE),
            row("cap-5-1", "cap-5-1.png", 5, "A"),
        )
        .expect("index");
        fs::write(folders.to.join("cap-9-1.png"), b"new").expect("capture");
        fs::write(
            folders.to.join(INDEX_FILE),
            row("cap-9-1", "cap-9-1.png", 9, "B"),
        )
        .expect("index");

        for _ in 0..2 {
            transfer(&folders.from, &folders.to, Originals::Keep).expect("copied");
            let ids: Vec<String> = load_index(&folders.to)
                .into_iter()
                .map(|item| item.id)
                .collect();
            assert_eq!(ids, ["cap-9-1", "cap-5-1"]);
        }
    }

    #[test]
    fn a_capture_masked_after_the_first_import_is_not_undone() {
        let folders = Folders::new("masked");
        fs::write(folders.from.join("cap-5-1.png"), b"bare").expect("capture");
        transfer(&folders.from, &folders.to, Originals::Keep).expect("copied");
        fs::write(folders.to.join("cap-5-1.png"), b"masked").expect("masked");

        transfer(&folders.from, &folders.to, Originals::Keep).expect("copied again");
        assert_eq!(
            fs::read(folders.to.join("cap-5-1.png")).expect("readable"),
            b"masked"
        );
    }

    #[test]
    fn a_move_deletes_only_what_was_copied() {
        let folders = Folders::new("move");
        fs::create_dir_all(folders.to.join("cap-6-2.png")).expect("obstacle");
        fs::write(folders.from.join("cap-5-1.png"), b"one").expect("capture");
        fs::write(folders.from.join("cap-6-2.png"), b"two").expect("capture");

        assert!(transfer(&folders.from, &folders.to, Originals::Remove).is_err());
        assert!(!folders.from.join("cap-5-1.png").exists());
        assert_eq!(
            fs::read(folders.to.join("cap-5-1.png")).expect("copy"),
            b"one"
        );
        assert!(folders.from.join("cap-6-2.png").is_file());
    }

    #[test]
    fn a_film_of_a_folder_of_its_own_is_listed_where_its_copy_is() {
        let folders = Folders::new("films");
        let films = folders.root.join("gifs");
        fs::create_dir_all(&films).expect("films folder");
        let film = films.join("cliche-rec-7.gif");
        fs::write(&film, b"film").expect("film");
        let listed = row("cliche-rec-7", &film.to_string_lossy(), 7, "Film");
        fs::write(folders.from.join(INDEX_FILE), listed).expect("index");

        transfer(&films, &folders.to, Originals::Keep).expect("film copied");
        transfer(&folders.from, &folders.to, Originals::Keep).expect("list merged");
        fs::remove_dir_all(&films).expect("the other edition is gone");
        let items = load_index(&folders.to);
        assert_eq!(items.len(), 1);
        assert_eq!(
            Path::new(&items[0].path),
            folders.to.join("cliche-rec-7.gif")
        );
    }

    #[test]
    fn nothing_to_bring_creates_nothing() {
        let folders = Folders::new("empty");
        assert_eq!(
            transfer(&folders.from, &folders.to, Originals::Remove),
            Ok(0)
        );
        assert!(!folders.to.exists());
    }
}
