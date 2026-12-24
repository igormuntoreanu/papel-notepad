//! Frameless window chrome helpers for the custom title bar.

use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, Position, ResizeDirection, Size,
    WebviewWindow,
};

/// True when the given Linux display environment selects Wayland.
///
/// Respects an explicit `GDK_BACKEND` list first (so `GDK_BACKEND=x11` runs on
/// XWayland where `set_position` works).
#[cfg_attr(not(any(target_os = "linux", test)), allow(dead_code))]
pub fn is_wayland_from_env(
    gdk_backend: Option<&str>,
    wayland_display: Option<&str>,
    xdg_session_type: Option<&str>,
) -> bool {
    if let Some(backend) = gdk_backend {
        let first = backend
            .split(',')
            .next()
            .unwrap_or("")
            .trim()
            .to_ascii_lowercase();
        if first == "x11" {
            return false;
        }
        if first == "wayland" {
            return true;
        }
    }
    wayland_display.is_some_and(|v| !v.is_empty())
        || xdg_session_type
            .map(|v| v.eq_ignore_ascii_case("wayland"))
            .unwrap_or(false)
}

/// True when this process is running on a Wayland display server.
///
/// Wayland's `xdg-shell` forbids clients from positioning themselves at global
/// screen coordinates, so programmatic snap placement cannot move the window.
pub fn is_wayland_session() -> bool {
    #[cfg(target_os = "linux")]
    {
        let gdk_backend = std::env::var("GDK_BACKEND").ok();
        let wayland_display = std::env::var("WAYLAND_DISPLAY").ok();
        let xdg_session_type = std::env::var("XDG_SESSION_TYPE").ok();
        is_wayland_from_env(
            gdk_backend.as_deref(),
            wayland_display.as_deref(),
            xdg_session_type.as_deref(),
        )
    }
    #[cfg(not(target_os = "linux"))]
    {
        false
    }
}

/// Work-area rectangle for one snap zone.
///
/// `x`/`y`/`w`/`h` are fractions of the monitor work area (0–1). Each edge is
/// rounded once, so a left half and a right half share a pixel boundary.
pub fn zone_pixels(
    origin_x: i32,
    origin_y: i32,
    width: u32,
    height: u32,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
) -> (i32, i32, u32, u32) {
    let clamp = |v: f64| v.clamp(0.0, 1.0);
    let x = clamp(x);
    let y = clamp(y);
    let w = clamp(w).min(1.0 - x);
    let h = clamp(h).min(1.0 - y);
    let width = width as f64;
    let height = height as f64;
    let left = origin_x + (width * x).round() as i32;
    let top = origin_y + (height * y).round() as i32;
    let right = origin_x + (width * (x + w)).round() as i32;
    let bottom = origin_y + (height * (y + h)).round() as i32;
    (
        left,
        top,
        (right - left).max(1) as u32,
        (bottom - top).max(1) as u32,
    )
}

/// Validate that `url` is an absolute http(s) URL without whitespace or control chars.
pub fn is_safe_http_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    if !(lower.starts_with("http://") || lower.starts_with("https://")) {
        return false;
    }
    if url.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return false;
    }
    let prefix_len = if lower.starts_with("https://") { 8 } else { 7 };
    url.len() > prefix_len
}

fn parse_resize_direction(direction: &str) -> Result<ResizeDirection, String> {
    match direction {
        "n" | "North" => Ok(ResizeDirection::North),
        "s" | "South" => Ok(ResizeDirection::South),
        "e" | "East" => Ok(ResizeDirection::East),
        "w" | "West" => Ok(ResizeDirection::West),
        "ne" | "NorthEast" => Ok(ResizeDirection::NorthEast),
        "nw" | "NorthWest" => Ok(ResizeDirection::NorthWest),
        "se" | "SouthEast" => Ok(ResizeDirection::SouthEast),
        "sw" | "SouthWest" => Ok(ResizeDirection::SouthWest),
        other => Err(format!("unknown resize direction: {other}")),
    }
}

fn main_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window("main")
        .ok_or_else(|| "main window missing".into())
}

#[tauri::command]
pub fn desktop_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
pub fn desktop_minimize(app: AppHandle) -> Result<(), String> {
    main_window(&app)?.minimize().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn desktop_toggle_maximize(app: AppHandle) -> Result<(), String> {
    let win = main_window(&app)?;
    if win.is_maximized().map_err(|e| e.to_string())? {
        win.unmaximize().map_err(|e| e.to_string())
    } else {
        win.maximize().map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn desktop_is_maximized(app: AppHandle) -> Result<bool, String> {
    main_window(&app)?.is_maximized().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn desktop_close(app: AppHandle) -> Result<(), String> {
    main_window(&app)?.close().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn desktop_start_dragging(app: AppHandle) -> Result<(), String> {
    main_window(&app)?
        .start_dragging()
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn desktop_start_resize_dragging(app: AppHandle, direction: String) -> Result<(), String> {
    let dir = parse_resize_direction(&direction)?;
    main_window(&app)?
        .start_resize_dragging(dir)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn desktop_can_snap() -> bool {
    !is_wayland_session()
}

#[tauri::command]
pub fn desktop_open_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !is_safe_http_url(trimmed) {
        return Err("only http(s) URLs may be opened".into());
    }
    #[cfg(target_os = "linux")]
    let mut cmd = {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(trimmed);
        c
    };
    #[cfg(target_os = "macos")]
    let mut cmd = {
        let mut c = std::process::Command::new("open");
        c.arg(trimmed);
        c
    };
    #[cfg(target_os = "windows")]
    let mut cmd = {
        let mut c = std::process::Command::new("rundll32.exe");
        c.arg("url.dll,FileProtocolHandler").arg(trimmed);
        c
    };
    #[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
    {
        let mut child = cmd.spawn().map_err(|e| e.to_string())?;
        // Reap the launcher process off-thread so Unix does not keep a zombie.
        std::thread::spawn(move || {
            let _ = child.wait();
        });
        Ok(())
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
    {
        let _ = trimmed;
        Err("opening external URLs is not supported on this platform".into())
    }
}

/// Place the window in one snap zone of the current monitor's work area.
///
/// Fractions match `src/lib/desktop/snap-layouts.ts`. Un-maximizes first so a
/// maximized window can leave the full screen for a half or a quarter. Runs the
/// wait/retry loop off the UI thread so the OS can process restore events.
#[tauri::command]
pub async fn desktop_snap(app: AppHandle, x: f64, y: f64, w: f64, h: f64) -> Result<(), String> {
    if is_wayland_session() {
        return Err("snap placement is not supported on Wayland".into());
    }
    let win = main_window(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        if win.is_fullscreen().map_err(|e| e.to_string())? {
            win.set_fullscreen(false).map_err(|e| e.to_string())?;
        }
        let was_maximized = win.is_maximized().map_err(|e| e.to_string())?;
        if was_maximized {
            win.unmaximize().map_err(|e| e.to_string())?;
            // Windows and X11 apply restore on a later tick. Sleeping off the
            // main thread lets the event loop process the unmaximize first.
            std::thread::sleep(std::time::Duration::from_millis(80));
        }
        let monitor = win
            .current_monitor()
            .map_err(|e| e.to_string())?
            .or(win.primary_monitor().map_err(|e| e.to_string())?)
            .ok_or_else(|| "no monitor".to_string())?;
        let area = monitor.work_area();
        let (left, top, width, height) = zone_pixels(
            area.position.x,
            area.position.y,
            area.size.width,
            area.size.height,
            x,
            y,
            w,
            h,
        );
        // Some shells apply the restore rectangle after the first size call.
        // Retry until the inner size matches the zone, or the attempts run out.
        let mut last_error = None;
        for attempt in 0..4 {
            if attempt > 0 {
                std::thread::sleep(std::time::Duration::from_millis(40));
            }
            if let Err(error) = win.set_size(Size::Physical(PhysicalSize::new(width, height))) {
                last_error = Some(error.to_string());
                continue;
            }
            if let Err(error) =
                win.set_position(Position::Physical(PhysicalPosition::new(left, top)))
            {
                last_error = Some(error.to_string());
                continue;
            }
            if let Ok(size) = win.inner_size() {
                let width_ok = size.width.abs_diff(width) <= 2;
                let height_ok = size.height.abs_diff(height) <= 2;
                if width_ok && height_ok {
                    return Ok(());
                }
            }
        }
        match last_error {
            Some(error) => Err(error),
            None => Ok(()),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::{is_safe_http_url, is_wayland_from_env, zone_pixels};

    #[test]
    fn halves_share_an_edge_and_cover_the_work_area() {
        let (lx, ly, lw, lh) = zone_pixels(10, 20, 1920, 1040, 0.0, 0.0, 0.5, 1.0);
        let (rx, ry, rw, rh) = zone_pixels(10, 20, 1920, 1040, 0.5, 0.0, 0.5, 1.0);
        assert_eq!((lx, ly, lh), (10, 20, 1040));
        assert_eq!(ly, ry);
        assert_eq!(lh, rh);
        assert_eq!(lx + lw as i32, rx, "halves must meet");
        assert_eq!(lw + rw, 1920, "halves must cover the width");
    }

    #[test]
    fn a_quarter_is_half_the_work_area_each_way() {
        let (_, _, w, h) = zone_pixels(0, 0, 1600, 900, 0.5, 0.5, 0.5, 0.5);
        assert_eq!((w, h), (800, 450));
    }

    #[test]
    fn detects_wayland_and_respects_gdk_backend_override() {
        assert!(is_wayland_from_env(None, Some("wayland-1"), Some("wayland")));
        assert!(is_wayland_from_env(None, None, Some("wayland")));
        assert!(!is_wayland_from_env(None, None, Some("x11")));
        assert!(!is_wayland_from_env(None, Some(""), Some("x11")));
        assert!(!is_wayland_from_env(
            Some("x11,wayland"),
            Some("wayland-1"),
            Some("wayland")
        ));
        assert!(is_wayland_from_env(Some("wayland,x11"), None, Some("x11")));
    }

    #[test]
    fn only_clean_http_urls_are_allowed() {
        assert!(is_safe_http_url("https://example.com/a?b=1&c=2"));
        assert!(is_safe_http_url("http://localhost:8080"));
        assert!(!is_safe_http_url("https://"));
        assert!(!is_safe_http_url("file:///etc/passwd"));
        assert!(!is_safe_http_url("javascript:alert(1)"));
        assert!(!is_safe_http_url("https://example.com/a b"));
    }
}
