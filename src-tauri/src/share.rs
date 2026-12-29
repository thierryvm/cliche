//! « Partager »: hands captures to the share window of Windows.
//!
//! Cliché sends nothing here. It gives Windows the files the person chose, and Windows
//! asks which application takes them. Closing that window without choosing gives them to
//! nobody. The files are the saved ones, masks included; a capture whose masks are not
//! saved yet is refused, because its file still shows what they cover.

use tauri::{AppHandle, Manager, Webview};

use crate::ipc;
use crate::tray::Tray;

/// Opens the share window on these captures, in this order, and returns how many it got.
#[tauri::command]
pub async fn share_tray_items(
    app: AppHandle,
    webview: Webview,
    ids: Vec<String>,
) -> Result<usize, String> {
    ipc::ensure_from(webview.label(), ipc::MAIN_WINDOW_LABEL, "share_tray_items")?;
    let paths = app
        .try_state::<Tray>()
        .ok_or_else(|| {
            tr!(
                "le bac de session n'est pas initialisé",
                "the session tray is not ready"
            )
        })?
        .shareable_paths(&ids)?;
    let count = paths.len();
    imp::open(&app, paths).await?;
    Ok(count)
}

#[cfg(windows)]
mod imp {
    use std::cell::RefCell;
    use std::path::PathBuf;

    use tauri::{AppHandle, Manager};
    use windows::core::{factory, AgileReference, Interface, HSTRING};
    use windows::ApplicationModel::DataTransfer::{DataRequestedEventArgs, DataTransferManager};
    use windows::Foundation::TypedEventHandler;
    use windows::Storage::{IStorageItem, StorageFile};
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::Shell::IDataTransferManagerInterop;
    use windows_collections::IIterable;

    use crate::ipc;

    thread_local! {
        /// The last answer given to Windows, kept on the main thread: it is asked for
        /// after the call that opens the window has returned.
        static ANSWERING: RefCell<Option<(DataTransferManager, i64)>> = const { RefCell::new(None) };
    }

    pub async fn open(app: &AppHandle, paths: Vec<PathBuf>) -> Result<(), String> {
        // Off the main thread: Windows may have to fetch a file kept in a cloud folder.
        let files = tauri::async_runtime::spawn_blocking(move || {
            paths
                .iter()
                .map(|path| {
                    let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(path.as_path()))?;
                    AgileReference::new(&file.join()?)
                })
                .collect::<windows::core::Result<Vec<AgileReference<StorageFile>>>>()
        })
        .await
        .map_err(|error| refused(&error))?
        .map_err(|error| refused(&error))?;

        let (answer, opened) = std::sync::mpsc::channel();
        let handle = app.clone();
        app.run_on_main_thread(move || {
            let result = handle
                .get_webview_window(ipc::MAIN_WINDOW_LABEL)
                .ok_or_else(|| "no main window".to_owned())
                .and_then(|window| window.hwnd().map_err(|error| error.to_string()))
                .and_then(|hwnd| show(hwnd, files).map_err(|error| error.to_string()));
            let _ = answer.send(result);
        })
        .map_err(|error| refused(&error))?;

        tauri::async_runtime::spawn_blocking(move || opened.recv())
            .await
            .map_err(|error| refused(&error))?
            .map_err(|error| refused(&error))?
            .map_err(|error| refused(&error))
    }

    fn refused(error: &dyn std::fmt::Display) -> String {
        tr!(
            "Windows n'a pas ouvert sa fenêtre de partage : {error}. « Copier le lot » puis Ctrl+V fonctionne toujours.",
            "Windows did not open its share window: {error}. “Copy batch” then Ctrl+V still works."
        )
    }

    fn show(hwnd: HWND, files: Vec<AgileReference<StorageFile>>) -> windows::core::Result<()> {
        let interop = factory::<DataTransferManager, IDataTransferManagerInterop>()?;
        let manager: DataTransferManager = unsafe { interop.GetForWindow(hwnd) }?;

        ANSWERING.with_borrow_mut(|last| {
            if let Some((manager, token)) = last.take() {
                let _ = manager.RemoveDataRequested(token);
            }
        });

        let title = match files.as_slice() {
            [one] => one.resolve()?.Name()?,
            many => HSTRING::from(format!("Cliché ({})", many.len())),
        };
        let token = manager.DataRequested(&TypedEventHandler::<
            DataTransferManager,
            DataRequestedEventArgs,
        >::new(move |_, args| {
            // Windows drops an error returned here: said nowhere, it would look like silence.
            let given = give(args.ok()?, &title, &files);
            match &given {
                Ok(count) => {
                    println!("[cliche] share: Windows asked for the files and got {count}")
                }
                Err(error) => eprintln!("[cliche] share: the files were not handed over: {error}"),
            }
            given.map(|_| ())
        }))?;
        ANSWERING.with_borrow_mut(|last| *last = Some((manager, token)));

        unsafe { interop.ShowShareUIForWindow(hwnd) }
    }

    fn give(
        asked: &DataRequestedEventArgs,
        title: &HSTRING,
        files: &[AgileReference<StorageFile>],
    ) -> windows::core::Result<usize> {
        let data = asked.Request()?.Data()?;
        // Without a title Windows refuses to share.
        data.Properties()?.SetTitle(title)?;
        let items: Vec<Option<IStorageItem>> = files
            .iter()
            .map(|file| file.resolve()?.cast::<IStorageItem>().map(Some))
            .collect::<windows::core::Result<_>>()?;
        let count = items.len();
        data.SetStorageItemsReadOnly(&IIterable::<IStorageItem>::from(items))?;
        Ok(count)
    }
}

#[cfg(not(windows))]
mod imp {
    use std::path::PathBuf;

    use tauri::AppHandle;

    /// The button is not drawn on these systems.
    pub async fn open(_app: &AppHandle, _paths: Vec<PathBuf>) -> Result<(), String> {
        Err(tr!(
            "« Partager » existe seulement sous Windows pour le moment",
            "“Share” only exists on Windows for now"
        ))
    }
}
