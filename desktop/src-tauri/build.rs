fn main() {
    // Only commands listed here and in capabilities/main.json can be called
    let commands = tauri_build::AppManifest::new().commands(&[
        "get_setup",
        "choose_folder",
        "trust_folder",
        "save_key",
        "remove_key",
        "start_chat",
        "send_to_helper",
        "open_page",
        "is_signed_in",
        "sign_in",
        "cancel_sign_in",
        "sign_out",
        "read_builder",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands))
        .expect("the Tauri build failed");
}
