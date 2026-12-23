fn main() {
    let commands = tauri_build::AppManifest::new().commands(&["sync_inbox"]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands)).expect("build");
}
