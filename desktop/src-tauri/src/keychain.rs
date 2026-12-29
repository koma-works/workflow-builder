//! The person's Anthropic API key, in the macOS Keychain. The window can save
//! and remove it, but never gets it back.

use security_framework::passwords::{
    delete_generic_password, get_generic_password, set_generic_password,
};

const ACCOUNT: &str = "anthropic-api-key";
const NOT_FOUND: i32 = -25300;

pub fn read(service: &str) -> Result<Option<String>, String> {
    match get_generic_password(service, ACCOUNT) {
        Ok(key) => String::from_utf8(key)
            .map(Some)
            .map_err(|error| error.to_string()),
        Err(error) if error.code() == NOT_FOUND => Ok(None),
        Err(error) => Err(format!("The Keychain can't be read: {error}")),
    }
}

pub fn save(service: &str, key: &str) -> Result<(), String> {
    set_generic_password(service, ACCOUNT, key.as_bytes())
        .map_err(|error| format!("The Keychain didn't save the key: {error}"))
}

pub fn remove(service: &str) -> Result<(), String> {
    match delete_generic_password(service, ACCOUNT) {
        Err(error) if error.code() != NOT_FOUND => {
            Err(format!("The Keychain didn't remove the key: {error}"))
        }
        _ => Ok(()),
    }
}
