#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{Url, WebviewUrl, WebviewWindowBuilder};

fn open_web(url: Url) {
    if !matches!(url.scheme(), "https" | "http")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return;
    }
    #[cfg(windows)]
    {
        use std::ptr::{null, null_mut};
        use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
        let uri: Vec<u16> = url.as_str().encode_utf16().chain([0]).collect();
        // SAFETY: the URI is UTF-16, NUL-terminated and alive during the synchronous call.
        // Pass a web URL to the default handler without a shell command or parameters.
        unsafe {
            ShellExecuteW(
                null_mut(),
                null(),
                uri.as_ptr(),
                null(),
                null(),
                SW_SHOWNORMAL,
            );
        }
    }
    #[cfg(target_os = "linux")]
    {
        let _ = std::process::Command::new("xdg-open")
            .arg(url.as_str())
            .spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open").arg(url.as_str()).spawn();
    }
}
fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let home = Url::parse("https://buco.stato-okja.de/")?;
            let origin = home.origin();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(home))
                .title("Bucko")
                .inner_size(1420.0, 900.0)
                .min_inner_size(800.0, 580.0)
                .center()
                .on_new_window(|url, _| {
                    open_web(url);
                    tauri::webview::NewWindowResponse::Deny
                })
                .on_navigation(move |url| url.origin() == origin)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Bucko konnte nicht gestartet werden");
}
