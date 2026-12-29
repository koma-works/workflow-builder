#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod helper;
mod keychain;
mod settings;

use helper::Helper;
use serde::Serialize;
use serde_json::Value;
use settings::Settings;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{ipc::Channel, AppHandle, Manager, RunEvent, State};
use tauri_plugin_dialog::DialogExt;

/// The window never says which folder to use. It asks for the dialog, and the
/// folder that the person picked is kept here.
#[derive(Default)]
struct AppState {
    settings: Mutex<Settings>,
    helper: Mutex<Option<Helper>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Folder {
    path: PathBuf,
    name: String,
    is_trusted: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Setup {
    folder: Option<Folder>,
    has_key: bool,
}

fn to_text(error: impl std::fmt::Display) -> String {
    error.to_string()
}

fn describe_setup(app: &AppHandle, settings: &Settings) -> Result<Setup, String> {
    let folder = settings.folder.as_ref().map(|path| Folder {
        name: path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| path.display().to_string()),
        is_trusted: settings.is_trusted(path),
        path: path.clone(),
    });
    Ok(Setup {
        folder,
        has_key: keychain::read(&app.config().identifier)?.is_some(),
    })
}

fn stop_helper(state: &AppState) {
    // Dropping it ends the program
    state.helper.lock().unwrap().take();
}

#[tauri::command(async)]
fn get_setup(app: AppHandle, state: State<AppState>) -> Result<Setup, String> {
    describe_setup(&app, &state.settings.lock().unwrap())
}

#[tauri::command(async)]
fn choose_folder(app: AppHandle, state: State<AppState>) -> Result<Setup, String> {
    let picked = app.dialog().file().blocking_pick_folder();
    let mut settings = state.settings.lock().unwrap();
    if let Some(picked) = picked {
        let path = picked.into_path().map_err(to_text)?;
        // The real path, so that a link can't lead to another folder later
        let path = path.canonicalize().map_err(to_text)?;
        stop_helper(&state);
        settings.folder = Some(path);
        settings.save(&app)?;
    }
    describe_setup(&app, &settings)
}

#[tauri::command(async)]
fn trust_folder(app: AppHandle, state: State<AppState>) -> Result<Setup, String> {
    let mut settings = state.settings.lock().unwrap();
    settings.trust_current();
    settings.save(&app)?;
    describe_setup(&app, &settings)
}

#[tauri::command(async)]
fn save_key(app: AppHandle, state: State<AppState>, key: String) -> Result<Setup, String> {
    let key = key.trim();
    if key.is_empty() {
        return Err("Paste a key first".into());
    }
    keychain::save(&app.config().identifier, key)?;
    describe_setup(&app, &state.settings.lock().unwrap())
}

#[tauri::command(async)]
fn remove_key(app: AppHandle, state: State<AppState>) -> Result<Setup, String> {
    stop_helper(&state);
    keychain::remove(&app.config().identifier)?;
    describe_setup(&app, &state.settings.lock().unwrap())
}

/// Starts Claude in the folder. A chat that was open ends.
#[tauri::command(async)]
fn start_chat(
    app: AppHandle,
    state: State<AppState>,
    on_message: Channel<Value>,
) -> Result<(), String> {
    let folder = {
        let settings = state.settings.lock().unwrap();
        settings
            .folder
            .clone()
            .filter(|path| settings.is_trusted(path))
            .ok_or("Open a folder first")?
    };
    let key = keychain::read(&app.config().identifier)?.ok_or("Add an API key first")?;
    let config: &Path = &app.path().app_data_dir().map_err(to_text)?.join("claude");
    let mut current = state.helper.lock().unwrap();
    current.take();
    *current = Some(Helper::start(&folder, config, &key, on_message)?);
    Ok(())
}

#[tauri::command(async)]
fn send_to_helper(state: State<AppState>, message: Value) -> Result<(), String> {
    state
        .helper
        .lock()
        .unwrap()
        .as_mut()
        .ok_or("Claude isn't running")?
        .send(&message)
}

/// Opens the workflow builder in the browser, where the person is signed in
#[tauri::command(async)]
fn open_builder(url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("Only https addresses can be opened".into());
    }
    std::process::Command::new("/usr/bin/open")
        .arg(url)
        .status()
        .map(|_| ())
        .map_err(to_text)
}

/// macOS turns typed quotes into curly ones and "--" into a dash, which breaks
/// code and commands in the message field. This changes it for this app only.
#[cfg(target_os = "macos")]
fn keep_typed_text() {
    use objc2_foundation::{ns_string, NSDictionary, NSNumber, NSUserDefaults};
    let off = NSNumber::new_bool(false);
    let defaults = NSDictionary::from_slices(
        &[
            ns_string!("WebAutomaticQuoteSubstitutionEnabled"),
            ns_string!("WebAutomaticDashSubstitutionEnabled"),
            ns_string!("NSAutomaticQuoteSubstitutionEnabled"),
            ns_string!("NSAutomaticDashSubstitutionEnabled"),
        ],
        &[&*off, &*off, &*off, &*off].map(|value| value as &objc2_foundation::NSObject as _),
    );
    unsafe { NSUserDefaults::standardUserDefaults().registerDefaults(&defaults) };
}

fn main() {
    #[cfg(target_os = "macos")]
    keep_typed_text();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .setup(|app| {
            let settings = Settings::load(app.handle());
            *app.state::<AppState>().settings.lock().unwrap() = settings;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_setup,
            choose_folder,
            trust_folder,
            save_key,
            remove_key,
            start_chat,
            send_to_helper,
            open_builder
        ])
        .build(tauri::generate_context!())
        .expect("the app couldn't start")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                stop_helper(&app.state::<AppState>());
            }
        });
}
