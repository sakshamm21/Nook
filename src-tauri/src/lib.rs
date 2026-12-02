use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, PhysicalPosition, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// Gap between the window and the screen edge, in logical pixels.
const EDGE_MARGIN: f64 = 16.0;
/// Ignore a "show" request this soon after a blur-hide, so clicking the tray
/// icon while the window is open closes it instead of instantly reopening it.
const REOPEN_GUARD: Duration = Duration::from_millis(250);

struct LastHidden(Mutex<Option<Instant>>);

fn place_on_right_edge(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else { return };
    let Ok(Some(monitor)) = win.primary_monitor() else { return };
    let Ok(size) = win.outer_size() else { return };
    let scale = monitor.scale_factor();
    let margin = (EDGE_MARGIN * scale) as i32;
    let m_pos = monitor.position();
    let m_size = monitor.size();
    let x = m_pos.x + m_size.width as i32 - size.width as i32 - margin;
    let y = m_pos.y + margin * 2;
    let _ = win.set_position(PhysicalPosition::new(x, y));
}

fn show_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        place_on_right_edge(app);
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn toggle_window(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else { return };
    if win.is_visible().unwrap_or(false) {
        let _ = win.hide();
        return;
    }
    let recently_hidden = app
        .state::<LastHidden>()
        .0
        .lock()
        .ok()
        .and_then(|g| *g)
        .is_some_and(|t| t.elapsed() < REOPEN_GUARD);
    if !recently_hidden {
        show_window(app);
    }
}

pub fn run() {
    tauri::Builder::default()
        .manage(LastHidden(Mutex::new(None)))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            // Global hotkey: Ctrl+Alt+Space
            let hotkey = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::Space);
            if let Err(e) = app.global_shortcut().on_shortcut(hotkey, |app, _sc, ev| {
                if ev.state() == ShortcutState::Pressed {
                    toggle_window(app);
                }
            }) {
                eprintln!("nook: could not register Ctrl+Alt+Space (already taken?): {e}");
            }

            // Tray icon + menu
            let open = MenuItem::with_id(app, "open", "Open Nook", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("Nook")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, ev| match ev.id().as_ref() {
                    "open" => show_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = ev
                    {
                        toggle_window(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Pop-up behaviour: hide as soon as the window loses focus.
            if let WindowEvent::Focused(false) = event {
                if let Ok(mut g) = window.app_handle().state::<LastHidden>().0.lock() {
                    *g = Some(Instant::now());
                }
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Nook");
}
