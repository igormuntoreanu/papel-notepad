//! Where a desktop build stores notes, the folder allowlist and the webview profile.
//!
//! A folder-portable copy keeps `data/` beside the binary, matching the Windows
//! zip. A system install (`/usr/bin/papel` from the Arch package) must not try
//! to write next to the executable, so it uses the XDG data home instead.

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

/// Pick the data directory.
///
/// `explicit` is `PAPEL_DATA_DIR`. An empty override is ignored so a blank
/// variable does not send state to the process's working directory.
/// `exe_dir_writable` is the result of a write probe on `exe_dir`; system bin
/// directories ignore it and always use `xdg_data_home/papel`.
pub fn choose_data_root(
    explicit: Option<&Path>,
    exe_dir: Option<&Path>,
    exe_dir_writable: bool,
    xdg_data_home: &Path,
) -> PathBuf {
    if let Some(dir) = explicit {
        if !dir.as_os_str().is_empty() {
            return dir.to_path_buf();
        }
    }
    if let Some(dir) = exe_dir {
        if exe_dir_writable && !is_system_bin(dir) {
            return dir.join("data");
        }
        return xdg_data_home.join("papel");
    }
    PathBuf::from("data")
}

#[cfg(test)]
mod tests {
    use super::{choose_data_root, is_system_bin};
    use std::path::Path;

    #[test]
    fn system_bins_are_exact() {
        assert!(is_system_bin(Path::new("/usr/bin")));
        assert!(is_system_bin(Path::new("/usr/local/bin")));
        assert!(!is_system_bin(Path::new("/usr/bin/papel")));
        assert!(!is_system_bin(Path::new("/tmp/papel")));
        assert!(!is_system_bin(Path::new("/home/user/papel")));
    }

    #[test]
    fn an_explicit_directory_wins() {
        let chosen = choose_data_root(
            Some(Path::new("/var/lib/papel")),
            Some(Path::new("/usr/bin")),
            true,
            Path::new("/home/user/.local/share"),
        );
        assert_eq!(chosen, Path::new("/var/lib/papel"));
    }

    #[test]
    fn a_blank_override_is_ignored() {
        let chosen = choose_data_root(
            Some(Path::new("")),
            Some(Path::new("/tmp/papel")),
            true,
            Path::new("/home/user/.local/share"),
        );
        assert_eq!(chosen, Path::new("/tmp/papel/data"));
    }

    #[test]
    fn a_system_install_uses_the_xdg_data_home() {
        let chosen = choose_data_root(
            None,
            Some(Path::new("/usr/bin")),
            true,
            Path::new("/home/user/.local/share"),
        );
        assert_eq!(chosen, Path::new("/home/user/.local/share/papel"));
    }

    #[test]
    fn a_writable_portable_folder_keeps_data_beside_the_binary() {
        let chosen = choose_data_root(
            None,
            Some(Path::new("/tmp/papel-0.6.4-linux-x64")),
            true,
            Path::new("/home/user/.local/share"),
        );
        assert_eq!(chosen, Path::new("/tmp/papel-0.6.4-linux-x64/data"));
    }

    #[test]
    fn an_unwritable_folder_falls_back_to_xdg() {
        let chosen = choose_data_root(
            None,
            Some(Path::new("/opt/papel")),
            false,
            Path::new("/home/user/.local/share"),
        );
        assert_eq!(chosen, Path::new("/home/user/.local/share/papel"));
    }

    #[test]
    fn a_missing_executable_path_keeps_the_old_relative_default() {
        let chosen = choose_data_root(None, None, false, Path::new("/home/user/.local/share"));
        assert_eq!(chosen, Path::new("data"));
    }
}
