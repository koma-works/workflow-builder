//! The folder that is open, and the folders that the person trusts

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub folder: Option<PathBuf>,
    trusted: Vec<PathBuf>,
}

fn get_file(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|dir| dir.join("settings.json"))
        .map_err(|error| error.to_string())
}

impl Settings {
    /// Starts empty when nothing was saved, or when it can't be read
    pub fn load(app: &AppHandle) -> Self {
        let mut settings: Self = get_file(app)
            .ok()
            .and_then(|file| fs::read(file).ok())
            .and_then(|text| serde_json::from_slice(&text).ok())
            .unwrap_or_default();
        settings.folder = settings.folder.filter(|path| path.is_dir());
        settings
    }

    pub fn save(&self, app: &AppHandle) -> Result<(), String> {
        let file = get_file(app)?;
        let text = serde_json::to_vec_pretty(self).map_err(|error| error.to_string())?;
        fs::create_dir_all(file.parent().unwrap())
            .and_then(|()| fs::write(file, text))
            .map_err(|error| error.to_string())
    }

    pub fn is_trusted(&self, folder: &Path) -> bool {
        self.trusted.iter().any(|path| path == folder)
    }

    pub fn trust_current(&mut self) {
        if let Some(folder) = self.folder.clone() {
            if !self.is_trusted(&folder) {
                self.trusted.push(folder);
            }
        }
    }
}
