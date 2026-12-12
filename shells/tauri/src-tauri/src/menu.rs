//! The macOS menu bar.
//!
//! WKWebView does not perform Copy, Paste, Undo, or Select All unless the
//! process has an Edit menu whose items send those selectors. The application
//! menu also owns Hide and Quit, which is where Cmd+H and Cmd+Q go, so the
//! page does not have to bind them.

use tauri::menu::{Menu, PredefinedMenuItem, Submenu, WINDOW_SUBMENU_ID};

pub fn install(app: &tauri::App) -> tauri::Result<()> {
    let about = PredefinedMenuItem::about(app, None, None)?;
    let hide = PredefinedMenuItem::hide(app, None)?;
    let hide_others = PredefinedMenuItem::hide_others(app, None)?;
    let show_all = PredefinedMenuItem::show_all(app, None)?;
    let quit = PredefinedMenuItem::quit(app, None)?;
    let app_sep_a = PredefinedMenuItem::separator(app)?;
    let app_sep_b = PredefinedMenuItem::separator(app)?;
    let app_menu = Submenu::with_items(
        app,
        "Papel",
        true,
        &[
            &about,
            &app_sep_a,
            &hide,
            &hide_others,
            &show_all,
            &app_sep_b,
            &quit,
        ],
    )?;

    let undo = PredefinedMenuItem::undo(app, None)?;
    let redo = PredefinedMenuItem::redo(app, None)?;
    let cut = PredefinedMenuItem::cut(app, None)?;
    let copy = PredefinedMenuItem::copy(app, None)?;
    let paste = PredefinedMenuItem::paste(app, None)?;
    let select_all = PredefinedMenuItem::select_all(app, None)?;
    let edit_sep_a = PredefinedMenuItem::separator(app)?;
    let edit_sep_b = PredefinedMenuItem::separator(app)?;
    let edit = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &undo,
            &redo,
            &edit_sep_a,
            &cut,
            &copy,
            &paste,
            &edit_sep_b,
            &select_all,
        ],
    )?;

    let minimize = PredefinedMenuItem::minimize(app, None)?;
    let zoom = PredefinedMenuItem::maximize(app, None)?;
    let close = PredefinedMenuItem::close_window(app, None)?;
    let window_sep = PredefinedMenuItem::separator(app)?;
    let window_menu = Submenu::with_id_and_items(
        app,
        WINDOW_SUBMENU_ID,
        "Window",
        true,
        &[&minimize, &zoom, &window_sep, &close],
    )?;

    let menu = Menu::with_items(app, &[&app_menu, &edit, &window_menu])?;
    app.set_menu(menu)?;
    Ok(())
}
