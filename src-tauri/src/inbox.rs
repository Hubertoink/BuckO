use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, WebviewWindow, WindowEvent,
};

#[derive(Default)]
pub struct Inbox {
    keep_open: AtomicBool,
}

// Draw the small taskbar overlay at double resolution. No font files or disk cache.
fn badge(count: u32) -> Option<Image<'static>> {
    if count == 0 {
        return None;
    }
    let text = if count > 99 {
        "99+".into()
    } else {
        count.to_string()
    };
    let mut rgba = vec![0u8; 32 * 32 * 4];
    for y in 0..32i32 {
        for x in 0..32i32 {
            if (2 * x - 31).pow(2) + (2 * y - 31).pow(2) <= 32 * 32 {
                let p = ((y * 32 + x) * 4) as usize;
                rgba[p..p + 4].copy_from_slice(&[200 + (x as u8), 165, 255 - (x as u8), 255]);
            }
        }
    }
    const FONT: [[u8; 5]; 11] = [
        [7, 5, 5, 5, 7],
        [2, 6, 2, 2, 7],
        [7, 1, 7, 4, 7],
        [7, 1, 7, 1, 7],
        [5, 5, 7, 1, 1],
        [7, 4, 7, 1, 7],
        [7, 4, 7, 5, 7],
        [7, 1, 1, 2, 2],
        [7, 5, 7, 5, 7],
        [7, 5, 7, 1, 7],
        [0, 2, 7, 2, 0],
    ];
    let scale = match text.len() {
        1 => 4,
        2 => 3,
        _ => 2,
    };
    let left = (32 - (text.len() * 4 - 1) * scale) / 2;
    let top = (32 - 5 * scale) / 2;
    for (i, c) in text.bytes().enumerate() {
        let glyph = FONT[if c == b'+' { 10 } else { (c - b'0') as usize }];
        for y in 0..5 * scale {
            for x in 0..3 * scale {
                if glyph[y / scale] & (4 >> (x / scale)) != 0 {
                    let p = ((top + y) * 32 + left + i * 4 * scale + x) * 4;
                    rgba[p..p + 4].copy_from_slice(&[24, 16, 36, 255]);
                }
            }
        }
    }
    Some(Image::new_owned(rgba, 32, 32))
}

pub fn restore(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

pub fn setup(window: &WebviewWindow) -> tauri::Result<()> {
    let app = window.app_handle();
    let open = MenuItem::with_id(app, "restore", "Bucko öffnen", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Bucko beenden", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    TrayIconBuilder::with_id("inbox")
        .icon(app.default_window_icon().unwrap().clone())
        .tooltip("Bucko")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "restore" => restore(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                restore(tray.app_handle())
            }
        })
        .build(app)?
        .set_visible(false)?;
    let handle = app.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            if handle.state::<Inbox>().keep_open.load(Ordering::Relaxed) {
                if let Some(win) = handle.get_webview_window("main") {
                    if win.hide().is_ok() {
                        api.prevent_close()
                    }
                }
            }
        }
    });
    Ok(())
}

#[tauri::command]
pub fn sync_inbox(
    window: WebviewWindow,
    count: u32,
    tray: bool,
    sender: String,
    subject: String,
) -> Result<(), String> {
    let url = window.url().map_err(|e| e.to_string())?;
    if window.label() != "main"
        || url.origin().ascii_serialization() != "https://buco.stato-okja.de"
    {
        return Err("Workspace nicht zulässig".into());
    }
    let app = window.app_handle();
    if let Some(icon) = app.tray_by_id("inbox") {
        let state = app.state::<Inbox>();
        if tray != state.keep_open.load(Ordering::Relaxed) {
            icon.set_visible(tray).map_err(|e| e.to_string())?;
            state.keep_open.store(tray, Ordering::Relaxed);
            if !tray && !window.is_visible().unwrap_or(true) {
                restore(app)
            }
        }
        let label = if count == 0 {
            "Bucko".into()
        } else {
            format!("Bucko · {} ungelesen", count)
        };
        let _ = icon.set_tooltip(Some(label));
    }
    window
        .set_overlay_icon(badge(count))
        .map_err(|e| e.to_string())?;
    if count > 0 && !sender.is_empty() {
        let handle = app.clone();
        tauri_winrt_notification::Toast::new(&app.config().identifier)
            .title(&sender.chars().take(100).collect::<String>())
            .text1(&subject.chars().take(200).collect::<String>())
            .on_activated(move |_| {
                restore(&handle);
                Ok(())
            })
            .show()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn overlay_sizes() {
        assert!(badge(0).is_none());
        for n in 1..=100 {
            let icon = badge(n).unwrap();
            assert_eq!(icon.rgba().len(), 4096);
            assert!(icon.rgba().chunks_exact(4).any(|p| p[0] == 24));
        }
        assert_eq!(badge(100).unwrap().rgba(), badge(u32::MAX).unwrap().rgba());
        assert_ne!(badge(1).unwrap().rgba(), badge(2).unwrap().rgba());
    }
}
