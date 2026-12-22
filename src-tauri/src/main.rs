#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{Url, WebviewUrl, WebviewWindowBuilder};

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
                .on_navigation(move |url| url.origin() == origin)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Bucko konnte nicht gestartet werden");
}
