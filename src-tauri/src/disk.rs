//! Writing a file so that it is either the old one or the new one, never half.

use std::ffi::OsString;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// Replaces `path` with `bytes`.
///
/// `fs::write` empties the file first: a full disk or a power cut in the middle
/// left a capture cut in half, with the original already gone. Here the bytes
/// are written NEXT TO the file, then put in its place in one step.
///
/// Another program can hold the file in a way that refuses that step (an image
/// viewer, on Windows). It is then written in place, as it always was.
pub fn replace_file(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let beside = beside(path);
    if let Err(error) = write_through(&beside, bytes) {
        let _ = fs::remove_file(&beside);
        return Err(error);
    }
    if fs::rename(&beside, path).is_ok() {
        return Ok(());
    }
    let written = fs::write(path, bytes);
    let _ = fs::remove_file(&beside);
    written
}

fn write_through(path: &Path, bytes: &[u8]) -> io::Result<()> {
    use std::io::Write;

    let mut file = fs::File::create(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

/// Same folder, so that the last step is a rename and not a copy.
fn beside(path: &Path) -> PathBuf {
    let mut name = OsString::from(".");
    name.push(path.file_name().unwrap_or_default());
    name.push(".part");
    path.with_file_name(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("cliche-disk-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("test folder");
        dir
    }

    #[test]
    fn replaces_a_file_and_leaves_nothing_beside_it() {
        let dir = folder("replace");
        let path = dir.join("cap-1-1.png");
        replace_file(&path, b"original").expect("first write");
        replace_file(&path, b"masked").expect("second write");

        assert_eq!(fs::read(&path).expect("readable"), b"masked");
        assert_eq!(fs::read_dir(&dir).expect("listable").count(), 1);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn a_write_that_fails_leaves_the_original_whole() {
        let dir = folder("keep");
        let path = dir.join("cap-1-1.png");
        fs::write(&path, b"original").expect("test file");
        // Something already sits where the new bytes would go.
        fs::create_dir(beside(&path)).expect("obstacle");

        assert!(replace_file(&path, b"masked").is_err());
        assert_eq!(fs::read(&path).expect("readable"), b"original");
        let _ = fs::remove_dir_all(dir);
    }
}
