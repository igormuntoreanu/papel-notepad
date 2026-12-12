//! Files the operating system asked Papel to open.
//!
//! A double-clicked `.papel` or `.quire` arrives as a command-line argument
//! (the Debian desktop entry's `%F`, an AppImage, or `open file.papel`) or, on
//! macOS, as an `Opened` event. The web view may only read paths that arrived
//! that way. Anything else is refused, so a page script cannot turn the
//! command into a general file reader.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use base64::Engine;
use tauri::Manager;

/// Paths handed to this process, and which of them the page has not collected yet.
pub struct OpenedFiles {
    pending: Mutex<Vec<PathBuf>>,
    allowed: Mutex<Vec<PathBuf>>,
}

impl Default for OpenedFiles {
    fn default() -> Self {
        Self {
            pending: Mutex::new(Vec::new()),
            allowed: Mutex::new(Vec::new()),
        }
    }
}

impl OpenedFiles {
    /// Remember `paths`. A path already accepted in this process is not queued
    /// again, so a macOS launch that delivers the same file as an argument and
    /// as an `Opened` event imports it once.
    ///
    /// Returns how many new paths were queued.
    pub fn push(&self, paths: &[PathBuf]) -> usize {
        let mut pending = self.pending.lock().expect("opened files");
        let mut allowed = self.allowed.lock().expect("opened files");
        let mut added = 0;
        for path in paths {
            let canonical = std::fs::canonicalize(path).unwrap_or_else(|_| path.clone());
            if !canonical.is_file() || !is_note_path(&canonical) {
                continue;
            }
            if allowed.iter().any(|known| known == &canonical) {
                continue;
            }
            allowed.push(canonical.clone());
            pending.push(canonical);
            added += 1;
        }
        added
    }

    /// Paths waiting for the page, in arrival order. Clears the queue.
    pub fn take(&self) -> Vec<String> {
        let mut pending = self.pending.lock().expect("opened files");
        pending
            .drain(..)
            .map(|path| path.to_string_lossy().into_owned())
            .collect()
    }

    /// Base64 contents of an allowed note, or an error when `path` was never opened.
    pub fn read(&self, path: &str) -> Result<Option<String>, String> {
        let canonical = std::fs::canonicalize(path).map_err(|_| "file not found".to_string())?;
        let allowed = self
            .allowed
            .lock()
            .map_err(|_| "opened files unavailable")?;
        if !allowed.iter().any(|known| known == &canonical) {
            return Err("file was not opened by the user".into());
        }
        match std::fs::read(&canonical) {
            Ok(bytes) => Ok(Some(
                base64::engine::general_purpose::STANDARD.encode(bytes),
            )),
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(err) => Err(err.to_string()),
        }
    }
}

/// `.papel` and `.quire` are the types the desktop file and the macOS bundle claim.
pub fn is_note_path(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| ext.to_ascii_lowercase())
            .as_deref(),
        Some("papel" | "quire")
    )
}

/// Note files among `args`, skipping the program name. Missing paths are dropped.
pub fn paths_from_args<I, S>(args: I) -> Vec<PathBuf>
where
    I: IntoIterator<Item = S>,
    S: AsRef<std::ffi::OsStr>,
{
    args.into_iter()
        .skip(1)
        .map(|arg| PathBuf::from(arg.as_ref()))
        .filter(|path| path.is_file() && is_note_path(path))
        .collect()
}

#[tauri::command]
pub fn desktop_take_opened_files(opened: tauri::State<'_, OpenedFiles>) -> Vec<String> {
    opened.take()
}

#[tauri::command]
pub fn desktop_read_opened_file(
    opened: tauri::State<'_, OpenedFiles>,
    path: String,
) -> Result<Option<String>, String> {
    opened.read(&path)
}

/// Queue `paths` and tell the page to collect them.
///
/// Only the macOS `Opened` event calls this. Linux and Windows deliver files
/// through `paths_from_args` before the window exists, so the function is
/// unused in those builds.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn deliver(app: &tauri::AppHandle, paths: &[PathBuf]) {
    let opened = app.state::<OpenedFiles>();
    if opened.push(paths) == 0 {
        return;
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval("window.dispatchEvent(new Event('papel-opened-files'))");
    }
}

#[cfg(test)]
mod tests {
    use super::{is_note_path, OpenedFiles};
    use base64::Engine;
    use std::path::Path;

    #[test]
    fn only_papel_and_quire_count_as_notes() {
        assert!(is_note_path(Path::new("/tmp/Plan.papel")));
        assert!(is_note_path(Path::new("/tmp/Old.QUIRE")));
        assert!(!is_note_path(Path::new("/tmp/notes.txt")));
        assert!(!is_note_path(Path::new("/tmp/papel")));
    }

    #[test]
    fn a_pushed_file_can_be_read_once_and_a_stranger_cannot() {
        let dir = std::env::temp_dir().join(format!(
            "papel-opened-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .expect("clock")
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).expect("temp dir");
        let note = dir.join("plan.papel");
        let other = dir.join("other.papel");
        std::fs::write(&note, b"{\"v\":1}").expect("note");
        std::fs::write(&other, b"nope").expect("other");

        let opened = OpenedFiles::default();
        assert_eq!(opened.push(&[note.clone()]), 1);
        assert_eq!(
            opened.push(&[note.clone()]),
            0,
            "the same path is imported once"
        );

        let pending = opened.take();
        assert_eq!(pending.len(), 1);
        assert!(opened.take().is_empty());

        let encoded = opened.read(&pending[0]).expect("allowed").expect("bytes");
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(encoded)
            .expect("base64");
        assert_eq!(bytes, b"{\"v\":1}");

        let err = opened
            .read(other.to_str().expect("utf8"))
            .expect_err("refused");
        assert!(err.contains("not opened"));

        std::fs::remove_dir_all(&dir).ok();
    }
}
