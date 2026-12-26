//! A deleted capture leaves the tray at once and the disk a few seconds later, so
//! that one wrong click costs nothing.
//!
//! Not the recycle bin: a capture deleted because it shows a secret would stay in
//! there for weeks.

use std::path::Path;
use std::sync::atomic::Ordering;
use std::sync::MutexGuard;
use std::time::Duration;

use tauri::{AppHandle, Manager};

use super::{emit_updated, remove_capture_file, save_index, Tray, TrayItem};
use crate::notice;

/// Longer than the message that offers to undo stays on screen.
const GRACE: Duration = Duration::from_secs(10);

#[derive(Debug)]
pub(super) struct Removed {
    item: TrayItem,
    /// Tells a capture deleted, brought back and deleted again from the first time.
    ticket: u64,
}

impl Tray {
    fn removed(&self) -> MutexGuard<'_, Vec<Removed>> {
        self.removed
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Takes a capture out of the tray, its file left alone for now.
    pub(super) fn take_out(&self, id: &str) -> Option<u64> {
        let mut items = self.lock_items();
        let index = items.iter().position(|item| item.id == id)?;
        let item = items.remove(index);
        save_index(&self.dir(), &items);

        let ticket = self.tickets.fetch_add(1, Ordering::Relaxed);
        self.removed().push(Removed { item, ticket });
        Some(ticket)
    }

    /// Brings a deleted capture back where it was. `None` once its file is gone.
    pub(super) fn put_back(&self, id: &str) -> Option<TrayItem> {
        let item = {
            let mut removed = self.removed();
            let index = removed.iter().position(|gone| gone.item.id == id)?;
            removed.remove(index).item
        };
        self.list_again(item.clone());
        Some(item)
    }

    fn list_again(&self, item: TrayItem) {
        let mut items = self.lock_items();
        let place = items
            .iter()
            .position(|other| other.created_at_ms < item.created_at_ms)
            .unwrap_or(items.len());
        items.insert(place, item);
        save_index(&self.dir(), &items);
    }

    /// Deletes the files for good: the one of a `ticket`, or all of them. A file
    /// that refuses to go is listed again, or it would sit on the disk unseen.
    pub(super) fn purge(&self, ticket: Option<u64>) -> Result<(), String> {
        let due: Vec<Removed> = {
            let mut removed = self.removed();
            let (due, kept) = std::mem::take(&mut *removed)
                .into_iter()
                .partition(|gone| ticket.is_none_or(|ticket| ticket == gone.ticket));
            *removed = kept;
            due
        };
        let mut refused = Ok(());
        for Removed { item, .. } in due {
            if let Err(error) = remove_capture_file(Path::new(&item.path)) {
                self.list_again(item);
                refused = Err(tr!(
                    "la capture n'a pas pu être supprimée du disque : {error}",
                    "the capture could not be deleted from the disk: {error}"
                ));
            }
        }
        refused
    }
}

/// Deletes for good once there is no more undoing.
pub(super) fn purge_later(app: &AppHandle, ticket: u64) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(GRACE);
        let Some(tray) = app.try_state::<Tray>() else {
            return;
        };
        if let Err(error) = tray.purge(Some(ticket)) {
            emit_updated(&app);
            notice::failed(&app, &error);
        }
    });
}

/// The application is about to stop: nothing deleted may outlive it.
pub fn purge_now(app: &AppHandle) {
    if let Some(Err(error)) = app.try_state::<Tray>().map(|tray| tray.purge(None)) {
        eprintln!("[cliche] tray: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::super::tests::Folder;

    const OLD: &str = "cap-1766600000000-1";
    const NEW: &str = "cap-1766600000000-2";

    #[test]
    fn a_deleted_capture_comes_back_until_its_file_is_gone() {
        let folder = Folder::new("undo");
        let tray = folder.tray(&[NEW, OLD]);
        let file = folder.0.join(format!("{NEW}.png"));

        tray.take_out(NEW).expect("was listed");
        assert_eq!(tray.snapshot().items.len(), 1);
        assert!(file.is_file());
        assert!(tray.put_back(NEW).is_some());
        assert_eq!(tray.snapshot().items.len(), 2);

        let ticket = tray.take_out(NEW);
        tray.purge(ticket).expect("deleted");
        assert!(!file.exists());
        assert!(tray.put_back(NEW).is_none());
    }

    #[test]
    fn the_end_of_a_first_deletion_does_not_cut_the_second_one_short() {
        let folder = Folder::new("undo-twice");
        let tray = folder.tray(&[NEW, OLD]);
        let first = tray.take_out(NEW);
        tray.put_back(NEW);
        tray.take_out(NEW);
        tray.purge(first).expect("nothing refuses");
        assert!(tray.put_back(NEW).is_some());
    }

    #[test]
    fn a_file_that_refuses_to_go_is_listed_again() {
        let folder = Folder::new("undo-refused");
        let tray = folder.tray(&[OLD]);
        let file = folder.0.join(format!("{OLD}.png"));
        std::fs::remove_file(&file).expect("test file");
        std::fs::create_dir(&file).expect("test folder");

        tray.take_out(OLD);
        assert!(tray.purge(None).is_err());
        assert_eq!(tray.snapshot().items.len(), 1);
    }
}
