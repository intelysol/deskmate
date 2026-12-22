//! DeskMate Phase 1 — Tauri v2 shell.
//!
//! Windows-specific behaviour implemented here:
//! - System tray icon + menu (Open, Next prayer label, Focus, Pause Azan, Quit)
//! - Close-to-tray (configurable from Settings; keeps Azan/reminder timers
//!   alive in the WebView while the window is hidden)
//! - Autostart / notification / dialog / fs plugins registered
//!
//! Phase 2 will move the alarm scheduler + folder watcher into Rust so
//! Azan and sync keep working even if the WebView is suspended, and will
//! add Google Drive OAuth + Microsoft Graph (OneDrive) upload workers.
//! Verify tray/notification behaviour on a real Windows machine — the
//! Linux CI that produced this prototype cannot exercise Win32 tray APIs.

use std::sync::Mutex;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, WindowEvent,
};

#[derive(Default)]
struct AppState {
    close_to_tray: Mutex<bool>,
    next_prayer_label: Mutex<String>,
}

impl AppState {
    fn new() -> Self {
        Self {
            close_to_tray: Mutex::new(true),
            next_prayer_label: Mutex::new("Next prayer: —".to_string()),
        }
    }
}

/// Frontend Settings toggle: close button hides to tray instead of quitting.
#[tauri::command]
fn set_close_to_tray(state: State<'_, AppState>, enabled: bool) {
    if let Ok(mut v) = state.close_to_tray.lock() {
        *v = enabled;
    }
}

/// Frontend prayer engine pushes e.g. "Next prayer: Maghrib 5:03 PM".
/// Shown as the tray tooltip (menu labels are static in this prototype;
/// rebuilding the menu on every minute tick is a Phase 2 polish item).
#[tauri::command]
fn update_tray_label(app: AppHandle, state: State<'_, AppState>, label: String) {
    if let Ok(mut v) = state.next_prayer_label.lock() {
        *v = label.clone();
    }
    if let Some(tray) = app.tray_by_id("deskmate-tray") {
        let _ = tray.set_tooltip(Some(&label));
    }
}

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Start-with-Windows. The --minimized arg lets a future build start
        // straight in the tray; Phase 1 simply registers the autostart entry.
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(AppState::new())
        .invoke_handler(tauri::generate_handler![
            set_close_to_tray,
            update_tray_label
        ])
        .setup(|app| {
            // ---- Tray menu ----
            let open = MenuItem::with_id(app, "open", "Open DeskMate", true, None::<&str>)?;
            let next_prayer =
                MenuItem::with_id(app, "next_prayer", "Next prayer: —", false, None::<&str>)?;
            let focus =
                MenuItem::with_id(app, "focus", "Start / Pause focus", true, None::<&str>)?;
            let pause_azan =
                MenuItem::with_id(app, "pause_azan", "Pause / Resume Azan", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit DeskMate", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[&open, &next_prayer, &focus, &pause_azan, &quit],
            )?;

            let icon = app
                .default_window_icon()
                .cloned()
                .expect("DeskMate window icon must be configured in tauri.conf.json");

            TrayIconBuilder::with_id("deskmate-tray")
                .icon(icon)
                .tooltip("DeskMate — Next prayer: —")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main(app),
                    "focus" => {
                        show_main(app);
                        let _ = app.emit("tray-focus-toggle", ());
                    }
                    "pause_azan" => {
                        let _ = app.emit("tray-pause-azan", ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                })
                .build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Close-to-tray: hide instead of quitting so Azan, reminders,
            // focus and break timers keep running in the background.
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                let enabled = state
                    .close_to_tray
                    .lock()
                    .map(|v| *v)
                    .unwrap_or(true);
                if enabled {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running DeskMate");
}
