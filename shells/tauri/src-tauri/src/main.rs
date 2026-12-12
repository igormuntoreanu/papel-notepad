// Windows release builds are GUI apps: no console window.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod folders;
mod paths;
mod window;

use std::path::{Path, PathBuf};

use folders::Folders;
use paths::{choose_data_root, is_system_bin};

/// Where the app keeps its state.
///
/// Portable by default: `data/` next to the executable, so moving or copying
/// the folder carries the notes, the IndexedDB autosave and the webview profile
/// with it. `PAPEL_DATA_DIR` overrides it (for example `%APPDATA%\Papel`).
///
/// A system install — the binary lives in `/usr/bin` or another system bin
/// directory, which is what the Arch package does — stores state under the
/// XDG data home instead of trying to write beside the executable.
fn data_root() -> PathBuf {
    let explicit = std::env::var_os("PAPEL_DATA_DIR").map(PathBuf::from);
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(PathBuf::from));
    // Probe only folders we might actually use. A system bin directory is never
    // a portable root, and writing a probe file into `/usr/bin` is not useful.
    let writable = exe_dir
        .as_deref()
        .is_some_and(|dir| !is_system_bin(dir) && dir_is_writable(dir));
    choose_data_root(
        explicit.as_deref(),
        exe_dir.as_deref(),
        writable,
        &xdg_data_home(),
    )
}

fn nonempty_env(key: &str) -> Option<PathBuf> {
    let dir = PathBuf::from(std::env::var_os(key)?);
    if dir.as_os_str().is_empty() {
        None
    } else {
        Some(dir)
    }
}

/// `$XDG_DATA_HOME`, otherwise `~/.local/share`. `USERPROFILE` covers a Windows
/// install whose folder is not writable. The relative `data` fallback matches
/// the previous behaviour when neither home nor an executable path exists.
fn xdg_data_home() -> PathBuf {
    if let Some(dir) = nonempty_env("XDG_DATA_HOME") {
        return dir;
    }
    if let Some(home) = nonempty_env("HOME") {
        return home.join(".local").join("share");
    }
    if let Some(profile) = nonempty_env("USERPROFILE") {
        return profile.join("AppData").join("Roaming");
    }
    PathBuf::from("data")
}

fn dir_is_writable(dir: &Path) -> bool {
    let probe = dir.join(".papel-write-probe");
    let ok = std::fs::OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(true)
        .open(&probe)
        .is_ok();
    if ok {
        std::fs::remove_file(probe).ok();
    }
    ok
}

fn main() {
    let root = data_root();
    // Windows portable installs already store the profile in `webview2`.
    // Keep that name so an existing folder still opens. Linux uses `webview`.
    let webview_data = root.join(if cfg!(windows) { "webview2" } else { "webview" });
    std::fs::create_dir_all(&webview_data).ok();
    // The folder allowlist lives beside the app so autosave survives a restart
    // without the user re-picking the folder.
    let folders = Folders::load(root.join("folders.json"));

    tauri::Builder::default()
        .manage(folders)
        .invoke_handler(tauri::generate_handler![
            folders::desktop_pick_directory,
            folders::desktop_resolve_directory,
            folders::desktop_read_file,
            folders::desktop_write_file,
            folders::desktop_remove_file,
            folders::desktop_list_files,
            folders::desktop_save_file,
            window::desktop_app_version,
            window::desktop_minimize,
            window::desktop_toggle_maximize,
            window::desktop_is_maximized,
            window::desktop_close,
            window::desktop_snap,
        ])
        .setup(move |app| {
            // PNG window icon. The hicolor theme supplies the same mark for the
            // desktop entry; this covers the portable binary, which has no theme.
            let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/icon-256.png"))?;
            let builder = tauri::WebviewWindowBuilder::new(
                app,
                "main",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .title("Papel")
            .inner_size(1280.0, 800.0)
            // Low enough that a quarter of a 1366×768 screen still fits.
            .min_inner_size(400.0, 280.0)
            .resizable(true)
            .decorations(false)
            .visible(true)
            // Defines `window.__PAPEL_DESKTOP__` before the bundle runs.
            .initialization_script(include_str!("bridge.js"))
            .icon(icon)?
            // Keep the profile inside the data root. Without this, WebView2
            // writes IndexedDB to %LOCALAPPDATA% and WebKitGTK uses its default
            // cache directory, so notes would not travel with a portable folder.
            .data_directory(webview_data);

            builder.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to run Papel");
}
