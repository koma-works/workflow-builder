//! Secrets of the person, in the macOS Keychain. The window can save and remove
//! them, but never gets them back.

use security_framework::passwords::{
    delete_generic_password, get_generic_password, set_generic_password,
};

/// Their Anthropic API key
pub const API_KEY: &str = "anthropic-api-key";
/// Their session at the workflow builder
pub const BUILDER_SESSION: &str = "workflow-builder-session";
const NOT_FOUND: i32 = -25300;

pub fn read(service: &str, account: &str) -> Result<Option<String>, String> {
    match get_generic_password(service, account) {
        Ok(secret) => String::from_utf8(secret)
            .map(Some)
            .map_err(|error| error.to_string()),
        Err(error) if error.code() == NOT_FOUND => Ok(None),
        Err(error) => Err(format!("The Keychain can't be read: {error}")),
    }
}

pub fn save(service: &str, account: &str, secret: &str) -> Result<(), String> {
    set_generic_password(service, account, secret.as_bytes())
        .map_err(|error| format!("The Keychain didn't save it: {error}"))
}

pub fn remove(service: &str, account: &str) -> Result<(), String> {
    match delete_generic_password(service, account) {
        Err(error) if error.code() != NOT_FOUND => {
            Err(format!("The Keychain didn't remove it: {error}"))
        }
        _ => Ok(()),
    }
}
