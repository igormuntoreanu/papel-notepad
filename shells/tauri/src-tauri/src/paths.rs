//! Where a desktop build stores notes, the folder allowlist and the webview profile.
//!
//! A folder-portable copy keeps `data/` beside the binary, matching the Windows
//! zip and the Linux tarball. A system install (`/usr/bin/papel` from the Arch
//! package or the Debian package) must not try to write next to the executable,
//! so it uses the XDG data home instead. A macOS `.app` uses
//! `~/Library/Application Support/papel`. An AppImage is read-only (or an
//! extracted copy that disappears), so it uses the XDG data home too.

use std::path::{Path, PathBuf};

/// Bin directories that mean "this is an installed copy", not a portable folder.
const SYSTEM_BIN_DIRS: &[&str] = &[
    "/usr/bin",
    "/usr/local/bin",
    "/bin",
    "/usr/sbin",
    "/usr/local/sbin",
    "/sbin",
];

/// `true` when `dir` is a system bin directory.
///
/// Compared as a path, not a string prefix, so `/usr/bin-extra` is left alone
/// and a portable folder named `bin` somewhere else is not treated as one.
pub fn is_system_bin(dir: &Path) -> bool {
    SYSTEM_BIN_DIRS.iter().any(|bin| Path::new(bin) == dir)
}

/// `true` when `exe_dir` is `Something.app/Contents/MacOS`.
///
/// The executable's parent is the directory this checks. A portable folder that
/// merely ends in `.app` is not a bundle, and neither is `Contents` without
/// `MacOS` under it.
pub fn is_macos_app_bundle(exe_dir: &Path) -> bool {
    if exe_dir.file_name().and_then(|name| name.to_str()) != Some("MacOS") {
        return false;
    }
    let Some(contents) = exe_dir.parent() else {
        return false;
    };
    if contents.file_name().and_then(|name| name.to_str()) != Some("Contents") {
        return false;
    }
    contents
        .parent()
        .and_then(|app| app.extension())
        .and_then(|ext| ext.to_str())
        == Some("app")
}

/// Pick the data directory.
///
/// `explicit` is `PAPEL_DATA_DIR`. An empty override is ignored so a blank
/// variable does not send state to the process's working directory.
/// `exe_dir_writable` is the result of a write probe on `exe_dir`; system bin
/// directories ignore it and always use `xdg_data_home/papel`.
/// `app_support` is `~/Library/Application Support` and is used only for a
/// `.app` bundle. `appimage` forces the XDG data home even when the mount
/// point looks writable.
pub fn choose_data_root(
    explicit: Option<&Path>,
    exe_dir: Option<&Path>,
    exe_dir_writable: bool,
    xdg_data_home: &Path,
    app_support: &Path,
    appimage: bool,
) -> PathBuf {
    if let Some(dir) = explicit {
        if !dir.as_os_str().is_empty() {
            return dir.to_path_buf();
        }
    }
    if let Some(dir) = exe_dir {
        if is_macos_app_bundle(dir) {
            return app_support.join("papel");
        }
        if appimage || is_system_bin(dir) || !exe_dir_writable {
            return xdg_data_home.join("papel");
        }
        return dir.join("data");
    }
    PathBuf::from("data")
}

#[cfg(test)]
mod tests {
    use super::{choose_data_root, is_macos_app_bundle, is_system_bin};
    use std::path::Path;

    const XDG: &str = "/home/user/.local/share";
    const SUPPORT: &str = "/Users/user/Library/Application Support";

    fn chosen(
        explicit: Option<&Path>,
        exe_dir: Option<&Path>,
        writable: bool,
        appimage: bool,
    ) -> std::path::PathBuf {
        choose_data_root(
            explicit,
            exe_dir,
            writable,
            Path::new(XDG),
            Path::new(SUPPORT),
            appimage,
        )
    }

    #[test]
    fn system_bins_are_exact() {
        assert!(is_system_bin(Path::new("/usr/bin")));
        assert!(is_system_bin(Path::new("/usr/local/bin")));
        assert!(!is_system_bin(Path::new("/usr/bin/papel")));
        assert!(!is_system_bin(Path::new("/tmp/papel")));
        assert!(!is_system_bin(Path::new("/home/user/papel")));
    }

    #[test]
    fn a_macos_bundle_is_contents_macos() {
        assert!(is_macos_app_bundle(Path::new(
            "/Applications/Papel.app/Contents/MacOS"
        )));
        assert!(!is_macos_app_bundle(Path::new("/Applications/Papel.app")));
        assert!(!is_macos_app_bundle(Path::new(
            "/Applications/Papel.app/Contents"
        )));
        assert!(!is_macos_app_bundle(Path::new("/usr/bin")));
        assert!(!is_macos_app_bundle(Path::new("/tmp/not-an-app/MacOS")));
    }

    #[test]
    fn an_explicit_directory_wins() {
        let chosen = chosen(
            Some(Path::new("/var/lib/papel")),
            Some(Path::new("/usr/bin")),
            true,
            false,
        );
        assert_eq!(chosen, Path::new("/var/lib/papel"));
    }

    #[test]
    fn an_explicit_directory_wins_over_a_macos_bundle() {
        let chosen = chosen(
            Some(Path::new("/tmp/papel-data")),
            Some(Path::new("/Applications/Papel.app/Contents/MacOS")),
            false,
            false,
        );
        assert_eq!(chosen, Path::new("/tmp/papel-data"));
    }

    #[test]
    fn a_blank_override_is_ignored() {
        let chosen = chosen(
            Some(Path::new("")),
            Some(Path::new("/tmp/papel")),
            true,
            false,
        );
        assert_eq!(chosen, Path::new("/tmp/papel/data"));
    }

    #[test]
    fn a_system_install_uses_the_xdg_data_home() {
        let chosen = chosen(None, Some(Path::new("/usr/bin")), true, false);
        assert_eq!(chosen, Path::new("/home/user/.local/share/papel"));
    }

    #[test]
    fn a_writable_portable_folder_keeps_data_beside_the_binary() {
        let chosen = chosen(
            None,
            Some(Path::new("/tmp/papel-0.6.4-linux-x64")),
            true,
            false,
        );
        assert_eq!(chosen, Path::new("/tmp/papel-0.6.4-linux-x64/data"));
    }

    #[test]
    fn an_unwritable_folder_falls_back_to_xdg() {
        let chosen = chosen(None, Some(Path::new("/opt/papel")), false, false);
        assert_eq!(chosen, Path::new("/home/user/.local/share/papel"));
    }

    #[test]
    fn a_macos_app_uses_application_support() {
        let chosen = chosen(
            None,
            Some(Path::new("/Applications/Papel.app/Contents/MacOS")),
            false,
            false,
        );
        assert_eq!(
            chosen,
            Path::new("/Users/user/Library/Application Support/papel")
        );
    }

    #[test]
    fn an_appimage_uses_the_xdg_data_home_even_when_the_mount_is_writable() {
        let chosen = chosen(
            None,
            Some(Path::new("/tmp/.mount_Papelxxx/usr/bin")),
            true,
            true,
        );
        assert_eq!(chosen, Path::new("/home/user/.local/share/papel"));
    }

    #[test]
    fn a_missing_executable_path_keeps_the_old_relative_default() {
        let chosen = chosen(None, None, false, false);
        assert_eq!(chosen, Path::new("data"));
    }
}
