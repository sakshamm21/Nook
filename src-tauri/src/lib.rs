use std::fs;
use std::str::FromStr;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, PhysicalPosition, State, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_sql::{Migration, MigrationKind};

/// Logical width of the window in every mode (see `set_window_size` in the frontend).
const WINDOW_WIDTH: f64 = 380.0;
/// Gap between the window and the screen edge, in logical pixels.
const EDGE_MARGIN: f64 = 16.0;
/// Ignore a "show" request this soon after a blur-hide, so clicking the tray
/// icon while the window is open closes it instead of instantly reopening it.
const REOPEN_GUARD: Duration = Duration::from_millis(250);
/// Number of daily database backups to keep.
const BACKUPS_TO_KEEP: usize = 14;

#[derive(Clone, Copy, PartialEq)]
enum Side {
    Left,
    Right,
}

struct Config {
    side: Side,
    /// Pinned / mini mode: the window stays visible when it loses focus.
    sticky: bool,
    click_through: bool,
    hotkey: Option<Shortcut>,
    last_hidden: Option<Instant>,
    /// Window opacity, 0.3..=1.0.
    opacity: f64,
}

struct AppState {
    config: Mutex<Config>,
    /// Held while (re)registering the global hotkey.
    reg_lock: Mutex<()>,
}

fn place_on_edge(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else { return };
    let Ok(Some(monitor)) = win.primary_monitor() else { return };
    let side = app.state::<AppState>().config.lock().map(|c| c.side).unwrap_or(Side::Right);
    let scale = monitor.scale_factor();
    let margin = (EDGE_MARGIN * scale) as i32;
    // The width never changes, so use it rather than reading the window's size: right
    // after `show()` the window manager may not have mapped it yet and the size is stale.
    let width = (WINDOW_WIDTH * scale) as i32;
    let m_pos = monitor.position();
    let m_size = monitor.size();
    let x = match side {
        Side::Right => m_pos.x + m_size.width as i32 - width - margin,
        Side::Left => m_pos.x + margin,
    };
    let y = m_pos.y + margin * 2;
    let _ = win.set_position(PhysicalPosition::new(x, y));
}

fn show_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        place_on_edge(app);
        let _ = win.show();
        // the window only has its final size once shown: place again for exact margins
        place_on_edge(app);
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
        .state::<AppState>()
        .config
        .lock()
        .ok()
        .and_then(|c| c.last_hidden)
        .is_some_and(|t| t.elapsed() < REOPEN_GUARD);
    if !recently_hidden {
        show_window(app);
    }
}

fn register_hotkey(app: &AppHandle, shortcut: Shortcut) -> Result<(), String> {
    let gs = app.global_shortcut();
    let state = app.state::<AppState>();
    // Serialise registrations (startup and the settings screen can race), and drop every
    // shortcut we hold first so a stale one can never keep firing.
    let _guard = state.reg_lock.lock().map_err(|e| e.to_string())?;
    if let Err(e) = gs.unregister_all() {
        eprintln!("nook: could not clear old hotkeys: {e}");
    }
    gs.on_shortcut(shortcut, |app, _sc, ev| {
        if ev.state() == ShortcutState::Pressed {
            toggle_window(app);
        }
    })
    .map_err(|e| e.to_string())?;
    state.config.lock().map_err(|e| e.to_string())?.hotkey = Some(shortcut);
    Ok(())
}

// ---------------------------------------------------------------- commands

/// Re-register the global hotkey, e.g. "Ctrl+Alt+Space".
#[tauri::command]
fn set_hotkey(app: AppHandle, accelerator: String) -> Result<(), String> {
    let shortcut = Shortcut::from_str(&accelerator).map_err(|e| format!("invalid hotkey: {e}"))?;
    register_hotkey(&app, shortcut)
}

/// Pinned/mini modes keep the window open on blur and sit above other windows.
#[tauri::command]
fn set_sticky(app: AppHandle, state: State<AppState>, sticky: bool) {
    if let Ok(mut c) = state.config.lock() {
        c.sticky = sticky;
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_always_on_top(sticky);
    }
}

#[tauri::command]
fn set_side(app: AppHandle, state: State<AppState>, side: String) {
    if let Ok(mut c) = state.config.lock() {
        c.side = if side == "left" { Side::Left } else { Side::Right };
    }
    place_on_edge(&app);
}

#[tauri::command]
fn set_window_size(app: AppHandle, width: f64, height: f64) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_size(tauri::LogicalSize::new(width, height));
        place_on_edge(&app);
    }
}

#[tauri::command]
fn set_opacity(app: AppHandle, state: State<AppState>, value: f64) {
    let value = value.clamp(0.3, 1.0);
    if let Ok(mut c) = state.config.lock() {
        c.opacity = value;
    }
    apply_opacity(&app, value);
}

fn apply_opacity(app: &AppHandle, value: f64) {
    let Some(win) = app.get_webview_window("main") else { return };
    #[cfg(target_os = "linux")]
    if let Ok(gtk_win) = win.gtk_window() {
        use gtk::prelude::WidgetExt;
        gtk_win.set_opacity(value);
    }
    #[cfg(windows)]
    if let Ok(hwnd) = win.hwnd() {
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GWL_EXSTYLE, GetWindowLongW, LWA_ALPHA, SetLayeredWindowAttributes, SetWindowLongW,
            WS_EX_LAYERED,
        };
        let hwnd = hwnd.0 as windows_sys::Win32::Foundation::HWND;
        // SAFETY: `hwnd` is the live handle of our own top-level window, used on the main thread.
        unsafe {
            let ex = GetWindowLongW(hwnd, GWL_EXSTYLE);
            SetWindowLongW(hwnd, GWL_EXSTYLE, ex | WS_EX_LAYERED as i32);
            SetLayeredWindowAttributes(hwnd, 0, (value * 255.0).round() as u8, LWA_ALPHA);
        }
    }
    #[cfg(not(any(target_os = "linux", windows)))]
    let _ = (win, value);
}

#[tauri::command]
fn set_click_through(app: AppHandle, state: State<AppState>, enabled: bool) {
    let opacity = match state.config.lock() {
        Ok(mut c) => {
            c.click_through = enabled;
            c.opacity
        }
        Err(_) => 1.0,
    };
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_ignore_cursor_events(enabled);
    }
    // On Windows toggling click-through rewrites the window's extended style, which
    // drops the layered-window alpha; put the chosen opacity back.
    apply_opacity(&app, opacity);
}

#[tauri::command]
fn show_main_window(app: AppHandle) {
    show_window(&app);
}

/// Returns a fresh path inside the backups folder; the frontend runs
/// `VACUUM INTO <path>` there. Old backups beyond the newest 14 are deleted.
#[tauri::command]
fn prepare_backup(app: AppHandle, label: String) -> Result<String, String> {
    if label.is_empty() || !label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("invalid backup label".into());
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("backups");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("nook-{label}.db"));
    if path.exists() {
        fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    let mut existing: Vec<_> = fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .filter(|e| {
            let n = e.file_name().to_string_lossy().into_owned();
            n.starts_with("nook-") && n.ends_with(".db")
        })
        .map(|e| e.path())
        .collect();
    existing.sort();
    while existing.len() >= BACKUPS_TO_KEEP {
        let _ = fs::remove_file(existing.remove(0));
    }
    Ok(path.to_string_lossy().into_owned())
}

/// Writes an export file into the app data `exports` folder and returns its path.
#[tauri::command]
fn write_export(app: AppHandle, name: String, content: String) -> Result<String, String> {
    if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.') {
        return Err("invalid export name".into());
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("exports");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(name);
    fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

// --------------------------------------------------------------------- app

pub fn run() {
    // Nook's UI is flat and simple, so WebKit's GPU compositing only costs memory
    // (measured: about 100 MB less while the window is shown). Respect an explicit user setting.
    #[cfg(target_os = "linux")]
    if std::env::var_os("WEBKIT_DISABLE_COMPOSITING_MODE").is_none() {
        // SAFETY: called first thing in `run`, before any other thread exists.
        unsafe { std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "1") };
    }

    let migrations = vec![Migration {
        version: 1,
        description: "initial schema",
        sql: include_str!("../migrations/001_init.sql"),
        kind: MigrationKind::Up,
    }];

    tauri::Builder::default()
        .manage(AppState {
            reg_lock: Mutex::new(()),
            config: Mutex::new(Config {
            side: Side::Right,
            sticky: false,
            click_through: false,
            hotkey: None,
            last_hidden: None,
            opacity: 1.0,
        }),
        })
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:nook.db", migrations)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            set_hotkey,
            set_sticky,
            set_side,
            set_window_size,
            set_opacity,
            set_click_through,
            show_main_window,
            prepare_backup,
            write_export,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            let default = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::Space);
            if let Err(e) = register_hotkey(&handle, default) {
                eprintln!("nook: could not register Ctrl+Alt+Space (already taken?): {e}");
            }

            let open = MenuItem::with_id(app, "open", "Open Nook", true, None::<&str>)?;
            let click = MenuItem::with_id(app, "click", "Toggle click-through", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &click, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("Nook")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, ev| match ev.id().as_ref() {
                    "open" => show_window(app),
                    "click" => {
                        let state = app.state::<AppState>();
                        let now = state.config.lock().map(|c| !c.click_through).unwrap_or(false);
                        set_click_through(app.clone(), state, now);
                    }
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
            // Pop-up behaviour: hide when focus is lost, unless pinned / mini.
            if let WindowEvent::Focused(false) = event {
                let state = window.app_handle().state::<AppState>();
                if let Ok(mut c) = state.config.lock() {
                    if c.sticky {
                        return;
                    }
                    c.last_hidden = Some(Instant::now());
                }
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Nook");
}
