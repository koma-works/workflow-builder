//! Runs the helper program (see helper/main.ts) and passes its messages on

use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;
use std::{env, fs, thread};
use tauri::ipc::Channel;

/// Whatever the shell's start files print comes before this line
const ENV_MARK: &str = "__ENV__";

pub struct Helper {
    child: Child,
}

/// Both programs are next to the app's own, in the bundle and in development
fn find_program(name: &str) -> Result<PathBuf, String> {
    let app = env::current_exe().map_err(|error| error.to_string())?;
    let program = app.with_file_name(name);
    if program.is_file() {
        Ok(program)
    } else {
        Err(format!("{name} is missing from the app"))
    }
}

/// An app that is opened from the Finder doesn't get the PATH of the person's
/// terminal, so commands such as pnpm would not be found. Ask their shell.
fn read_shell_path() -> Option<String> {
    let shell = env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let (sender, receiver) = mpsc::channel();
    thread::spawn(move || {
        let output = Command::new(shell)
            .args(["-ilc", &format!("echo; echo {ENV_MARK}; /usr/bin/env")])
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output();
        let _ = sender.send(output);
    });
    let output = receiver.recv_timeout(Duration::from_secs(5)).ok()?.ok()?;
    let text = String::from_utf8_lossy(&output.stdout).into_owned();
    text.lines()
        .skip_while(|line| *line != ENV_MARK)
        .find_map(|line| line.strip_prefix("PATH="))
        .filter(|path| !path.is_empty())
        .map(str::to_owned)
}

impl Helper {
    pub fn start(
        folder: &Path,
        config: &Path,
        key: &str,
        on_message: Channel<Value>,
    ) -> Result<Self, String> {
        fs::create_dir_all(config).map_err(|error| error.to_string())?;
        let mut command = Command::new(find_program("agent-helper")?);
        // Settings of the person's own Claude Code must not change this one
        for (name, _) in env::vars_os() {
            let text = name.to_string_lossy();
            let is_test_api = cfg!(debug_assertions) && text == "ANTHROPIC_BASE_URL";
            if (text.starts_with("ANTHROPIC_") || text.starts_with("CLAUDE")) && !is_test_api {
                command.env_remove(&name);
            }
        }
        if let Some(path) = read_shell_path() {
            command.env("PATH", path);
        }
        let mut child = command
            .current_dir(folder)
            .env("ANTHROPIC_API_KEY", key)
            .env("CLAUDE_CONFIG_DIR", config)
            .env("CLAUDE_BINARY", find_program("claude-agent")?)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            // Its own group, so that everything it started ends with it
            .process_group(0)
            .spawn()
            .map_err(|error| format!("Claude couldn't start: {error}"))?;

        let output = child.stdout.take().expect("stdout is piped");
        thread::spawn(move || {
            for line in BufReader::new(output).lines().map_while(Result::ok) {
                if let Ok(message) = serde_json::from_str(&line) {
                    let _ = on_message.send(message);
                }
            }
            let _ = on_message.send(json!({ "type": "closed" }));
        });
        Ok(Self { child })
    }

    pub fn send(&mut self, message: &Value) -> Result<(), String> {
        let input = self.child.stdin.as_mut().expect("stdin is piped");
        writeln!(input, "{message}").map_err(|_| "Claude isn't running".to_owned())
    }
}

impl Drop for Helper {
    fn drop(&mut self) {
        // SAFETY: only sends a signal to the group that was made in start()
        unsafe {
            libc::killpg(self.child.id() as libc::pid_t, libc::SIGTERM);
        }
        let _ = self.child.wait();
    }
}

#[cfg(test)]
mod tests {
    use super::read_shell_path;

    #[test]
    fn finds_the_path_of_the_shell() {
        let path = read_shell_path().expect("the shell has a PATH");
        assert!(path.split(':').any(|folder| folder == "/usr/bin"), "{path}");
    }
}
