// Windows release builds are GUI apps: no console window.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod folders;
#[cfg(target_os = "macos")]
mod menu;
mod opened;
mod paths;
mod window;

use std::path::{Path, PathBuf};

use folders::Folders;
use opened::OpenedFiles;
use paths::{choose_data_root, is_macos_app_bundle, is_system_bin};

/// Stable WKWebsiteDataStore identifier (`papel-notepad`, padded).
///
/// WKWebView cannot be pointed at an arbitrary directory. This identifier
/// keeps IndexedDB in Apple's WebKit store for this app across launches.
/// `folders.json` still lives under Application Support.
#[cfg(target_os = "macos")]
const MACOS_WEBVIEW_STORE: [u8; 16] = *b"papel-notepad\0\0\0";

/// Where the app keeps its state.
///
/// Portable by default: `data/` next to the executable, so moving or copying
/// the folder carries the notes, the IndexedDB autosave and the webview profile
/// with it. `PAPEL_DATA_DIR` overrides it (for example `%APPDATA%\Papel`).
///
/// A system install — the binary lives in `/usr/bin`, which is what the Arch
/// package and the Debian package do — stores state under the XDG data home.
/// A macOS `.app` uses `~/Library/Application Support/papel`. An AppImage uses
/// the XDG data home as well, because its mount is not a place to keep notes.
fn data_root() -> PathBuf {
    let explicit = std::env::var_os("PAPEL_DATA_DIR").map(PathBuf::from);
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(PathBuf::from));
    let appimage = appimage_launch();
    // Probe only folders we might actually use. A system bin, a `.app` bundle
    // and an AppImage mount are never portable roots.
    let writable = exe_dir.as_deref().is_some_and(|dir| {
        !is_system_bin(dir) && !is_macos_app_bundle(dir) && !appimage && dir_is_writable(dir)
    });
    choose_data_root(
        explicit.as_deref(),
        exe_dir.as_deref(),
        writable,
        &xdg_data_home(),
        &macos_app_support(),
        appimage,
    )
}

fn appimage_launch() -> bool {
    std::env::var_os("APPIMAGE").is_some_and(|value| !value.is_empty())
}

/// `~/Library/Application Support`. Only a `.app` bundle reads this.
fn macos_app_support() -> PathBuf {
    if let Some(home) = nonempty_env("HOME") {
        return home.join("Library").join("Application Support");
    }
    PathBuf::from("data")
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

/// `bridge.js`, plus host/display hints for traffic lights, Cmd+H, and Wayland.
fn desktop_init_script() -> String {
    let os = if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(windows) {
        "windows"
    } else {
        "linux"
    };
    let display = if cfg!(target_os = "linux") {
        if window::is_wayland_session() {
            "wayland"
        } else {
            "x11"
        }
    } else {
        "native"
    };
    format!(
        "{}\nwindow.__PAPEL_OS__={os:?};\nwindow.__PAPEL_DISPLAY__={display:?};\n",
        include_str!("bridge.js")
    )
}

fn main() {
    // WebKitGTK 2.48-2.54 hits a RELEASE_ASSERT (SIGABRT) inside
    // AccessibilityObjectTextAtspi::textSelectionChanged when AT-SPI is active
    // on Linux and a contenteditable editor updates or unmounts (e.g. creating
    // a checklist and clicking Board). Unless the user explicitly opts in via
    // PAPEL_ENABLE_A11Y=1 or sets WEBKIT_A11Y_BUS_ADDRESS, isolate WebKit's
    // WebProcess from the AT-SPI bus so it cannot abort and freeze the window.
    #[cfg(target_os = "linux")]
    {
        let allow_a11y = std::env::var("PAPEL_ENABLE_A11Y")
            .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
            .unwrap_or(false);
        if !allow_a11y && std::env::var_os("WEBKIT_A11Y_BUS_ADDRESS").is_none() {
            std::env::set_var(
                "WEBKIT_A11Y_BUS_ADDRESS",
                "unix:path=/nonexistent-papel-a11y-bus",
            );
            std::env::set_var(
                "AT_SPI_BUS_ADDRESS",
                "unix:path=/nonexistent-papel-a11y-bus",
            );
            if std::env::var_os("NO_AT_BRIDGE").is_none() {
                std::env::set_var("NO_AT_BRIDGE", "1");
            }
        }
    }

    let root = data_root();
    std::fs::create_dir_all(&root).ok();
    // The folder allowlist lives in the data root so autosave survives a restart
    // without the user re-picking the folder.
    let folders = Folders::load(root.join("folders.json"));
    let opened = OpenedFiles::default();
    opened.push(&opened::paths_from_args(std::env::args_os()));

    tauri::Builder::default()
        .manage(folders)
        .manage(opened)
        .invoke_handler(tauri::generate_handler![
            folders::desktop_pick_directory,
            folders::desktop_resolve_directory,
            folders::desktop_read_file,
            folders::desktop_write_file,
            folders::desktop_remove_file,
            folders::desktop_list_files,
            folders::desktop_file_mtime,
            folders::desktop_save_file,
            opened::desktop_take_opened_files,
            opened::desktop_read_opened_file,
            window::desktop_app_version,
            window::desktop_minimize,
            window::desktop_toggle_maximize,
            window::desktop_is_maximized,
            window::desktop_close,
            window::desktop_start_dragging,
            window::desktop_can_snap,
            window::desktop_set_always_on_top,
            window::desktop_is_always_on_top,
            window::desktop_open_new_window,
            window::desktop_open_url,
            window::desktop_snap,
        ])
        .setup(move |app| {
            #[cfg(target_os = "macos")]
            menu::install(app)?;

            // PNG window icon. The hicolor theme supplies the same mark for the
            // desktop entry; this covers the portable binary, which has no theme.
            let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/icon-256.png"))?;
            let mut builder = tauri::WebviewWindowBuilder::new(
                app,
                "main",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .title("Papel")
            .inner_size(1280.0, 800.0)
            // Low enough that a quarter of a 1366×768 screen still fits.
            .min_inner_size(400.0, 280.0)
            .resizable(true)
            .visible(true)
            // Defines `window.__PAPEL_DESKTOP__` before the bundle runs.
            .initialization_script(desktop_init_script())
            .icon(icon)?;

            #[cfg(target_os = "macos")]
            {
                // Overlay keeps the traffic lights and lets the page draw the
                // title bar underneath them. The first click both focuses the
                // window and lands on the control under the pointer.
                builder = builder
                    .decorations(true)
                    .title_bar_style(tauri::TitleBarStyle::Overlay)
                    .hidden_title(true)
                    .accept_first_mouse(true)
                    .data_store_identifier(MACOS_WEBVIEW_STORE);
            }
            #[cfg(not(target_os = "macos"))]
            {
                // Windows portable installs already store the profile in `webview2`.
                // Keep that name so an existing folder still opens. Linux uses `webview`.
                // Without this, WebView2 writes IndexedDB to %LOCALAPPDATA% and
                // WebKitGTK uses its default cache directory, so notes would not
                // travel with a portable folder. WKWebView has no equivalent path.
                let webview_data = root.join(if cfg!(windows) { "webview2" } else { "webview" });
                std::fs::create_dir_all(&webview_data).ok();
                builder = builder.decorations(false).data_directory(webview_data);
            }

            builder.build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("failed to build Papel")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = &event {
                let paths: Vec<PathBuf> = urls
                    .iter()
                    .filter_map(|url| url.to_file_path().ok())
                    .collect();
                opened::deliver(app, &paths);
            }
            #[cfg(not(target_os = "macos"))]
            {
                let _ = (app, event);
            }
        });
}
