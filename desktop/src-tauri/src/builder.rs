//! Sign-in to the workflow builder, and the tools of its MCP server that the
//! window may use. The person signs in with their browser (OAuth with PKCE),
//! and the app is only allowed to read. The window never gets the tokens.

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::io::{ErrorKind, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use ureq::tls::{TlsConfig, TlsProvider};
use url::Url;

/// Nothing else can be called, whatever the window asks for
const TOOLS: [&str; 4] = [
    "list_my_tickets",
    "list_projects",
    "search_project_tickets",
    "get_ticket",
];
const SCOPES: &str = "workflows:read offline_access";
const MCP_PATH: &str = "/api/mcp";
const CALLBACK_PATH: &str = "/callback";
const SIGN_IN_TIME: Duration = Duration::from_secs(5 * 60);
/// A token is renewed a bit early, so it doesn't end on the way
const EARLY_SECONDS: u64 = 60;
const MAX_REQUEST: usize = 16 * 1024;
const CANCELLED: &str = "The sign-in was cancelled";

/// What is kept in the Keychain
#[derive(Clone, PartialEq, Serialize, Deserialize)]
pub struct Session {
    /// Address of the MCP server. The tokens are sent nowhere else
    resource: String,
    token_endpoint: String,
    revocation_endpoint: Option<String>,
    client_id: String,
    access_token: String,
    refresh_token: Option<String>,
    expires_at: u64,
}

pub enum Answer {
    Data(Value),
    /// The person has to sign in again
    SignedOut,
}

#[derive(Deserialize)]
struct Resource {
    resource: String,
    authorization_servers: Vec<String>,
}

#[derive(Deserialize)]
struct Server {
    issuer: String,
    authorization_endpoint: String,
    token_endpoint: String,
    registration_endpoint: String,
    revocation_endpoint: Option<String>,
}

#[derive(Deserialize)]
struct Tokens {
    access_token: String,
    refresh_token: Option<String>,
    #[serde(default)]
    expires_in: u64,
}

fn to_text(error: impl std::fmt::Display) -> String {
    error.to_string()
}

fn get_agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(60)))
        .http_status_as_error(false)
        // A token must not follow a redirect to another address
        .max_redirects(0)
        .max_redirects_will_error(false)
        .tls_config(
            TlsConfig::builder()
                .provider(TlsProvider::NativeTls)
                .build(),
        )
        .build()
        .into()
}

/// HTTPS only. A debug build can also use a server on this computer
fn check_url(text: &str) -> Result<Url, String> {
    let url = Url::parse(text).map_err(|_| format!("{text} is not an address"))?;
    let is_test = cfg!(debug_assertions) && url.host_str() == Some("127.0.0.1");
    if url.scheme() == "https" || (is_test && url.scheme() == "http") {
        Ok(url)
    } else {
        Err(format!("{text} is not a secure address"))
    }
}

fn read_json<T: DeserializeOwned>(
    response: Result<ureq::http::Response<ureq::Body>, ureq::Error>,
) -> Result<(u16, Option<T>), String> {
    let mut response =
        response.map_err(|error| format!("The workflow builder can't be reached: {error}"))?;
    let status = response.status().as_u16();
    Ok((status, response.body_mut().read_json().ok()))
}

fn discover<T: DeserializeOwned>(address: &str, name: &str) -> Result<T, String> {
    // The name goes between the host and the path
    let mut url = check_url(address)?;
    let path = url.path().trim_end_matches('/').to_owned();
    url.set_path(&format!("/.well-known/{name}{path}"));
    match read_json(get_agent().get(url.as_str()).call())? {
        (200, Some(found)) => Ok(found),
        (status, _) => Err(format!(
            "The workflow builder doesn't offer a sign-in for apps (HTTP {status})"
        )),
    }
}

fn get_random() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(to_text)?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

fn get_time() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| time.as_secs())
}

/// The page that the browser shows at the end
fn answer_browser(stream: &mut TcpStream, status: &str, text: &str) {
    let body = format!(
        "<!doctype html><meta charset=utf-8><title>{text}</title>\
         <body style=\"font:16px system-ui;margin:20vh auto;max-width:28rem;padding:0 1rem\">{text}"
    );
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\n\
         Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
}

/// The address that the browser asks for, from the first line of the request
fn read_request(stream: &mut TcpStream) -> Option<Url> {
    stream.set_nonblocking(false).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    let mut request = Vec::new();
    let mut part = [0u8; 2048];
    while !request.windows(4).any(|end| end == b"\r\n\r\n") {
        let length = stream.read(&mut part).ok()?;
        if length == 0 || request.len() > MAX_REQUEST {
            return None;
        }
        request.extend_from_slice(&part[..length]);
    }
    let text = String::from_utf8_lossy(&request);
    let mut words = text.lines().next()?.split(' ');
    match (words.next()?, words.next()?) {
        ("GET", path) => Url::parse("http://127.0.0.1").ok()?.join(path).ok(),
        _ => None,
    }
}

fn get_param(url: &Url, name: &str) -> Option<String> {
    url.query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.into_owned())
}

/// Waits until the browser comes back with the code
fn wait_for_code(
    listener: &TcpListener,
    state: &str,
    issuer: &str,
    is_cancelled: impl Fn() -> bool,
) -> Result<String, String> {
    listener.set_nonblocking(true).map_err(to_text)?;
    let start = Instant::now();
    while start.elapsed() < SIGN_IN_TIME {
        if is_cancelled() {
            return Err(CANCELLED.into());
        }
        let mut stream = match listener.accept() {
            Ok((stream, _)) => stream,
            Err(error) if error.kind() == ErrorKind::WouldBlock => {
                thread::sleep(Duration::from_millis(100));
                continue;
            }
            Err(error) => return Err(to_text(error)),
        };
        // Anything on this computer can call this port, so only an answer to
        // this sign-in counts
        let url = read_request(&mut stream).filter(|url| {
            url.path() == CALLBACK_PATH
                && get_param(url, "state").as_deref() == Some(state)
                && get_param(url, "iss").is_none_or(|found| found == issuer)
        });
        let Some(url) = url else {
            answer_browser(&mut stream, "404 Not Found", "Nothing here");
            continue;
        };
        if let Some(code) = get_param(&url, "code") {
            answer_browser(
                &mut stream,
                "200 OK",
                "You are signed in. You can close this page and go back to the app.",
            );
            return Ok(code);
        }
        answer_browser(
            &mut stream,
            "200 OK",
            "The app was not connected. You can close this page.",
        );
        return Err(match get_param(&url, "error").as_deref() {
            Some("access_denied") => CANCELLED.into(),
            error => format!("The sign-in failed: {}", error.unwrap_or("no code")),
        });
    }
    Err("The sign-in took too long. Try again.".into())
}

fn request_tokens(endpoint: &str, form: &[(&str, &str)]) -> Result<Option<Tokens>, String> {
    let url = check_url(endpoint)?;
    match read_json(
        get_agent()
            .post(url.as_str())
            .send_form(form.iter().copied()),
    )? {
        (200, Some(tokens)) => Ok(Some(tokens)),
        // The builder doesn't accept the code or token any more
        (400 | 401, _) => Ok(None),
        (status, _) => Err(format!("The workflow builder answered HTTP {status}")),
    }
}

/// Opens the browser with the given function, and waits for the person
pub fn sign_in(
    builder: &str,
    app_name: &str,
    open: impl Fn(&str) -> Result<(), String>,
    is_cancelled: impl Fn() -> bool,
) -> Result<Session, String> {
    let address = check_url(builder)?.join(MCP_PATH).map_err(to_text)?;
    // The builder can have several addresses. It says which one is its own
    let resource: Resource = discover(address.as_str(), "oauth-protected-resource")?;
    check_url(&resource.resource)?;
    let issuer = resource
        .authorization_servers
        .first()
        .ok_or("The workflow builder doesn't say where to sign in")?;
    let server: Server = discover(issuer, "oauth-authorization-server")?;
    if server.issuer != *issuer {
        return Err("The sign-in address of the workflow builder doesn't match".into());
    }

    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(to_text)?;
    let port = listener.local_addr().map_err(to_text)?.port();
    let redirect = format!("http://127.0.0.1:{port}{CALLBACK_PATH}");

    #[derive(Deserialize)]
    struct Client {
        client_id: String,
    }
    let registration = check_url(&server.registration_endpoint)?;
    let client =
        match read_json::<Client>(get_agent().post(registration.as_str()).send_json(json!({
            "client_name": app_name,
            "redirect_uris": [redirect],
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "token_endpoint_auth_method": "none",
            "scope": SCOPES,
        })))? {
            (200 | 201, Some(client)) => client,
            (status, _) => {
                return Err(format!(
                    "The workflow builder didn't accept this app (HTTP {status})"
                ))
            }
        };

    let state = get_random()?;
    let verifier = get_random()?;
    let mut page = check_url(&server.authorization_endpoint)?;
    page.query_pairs_mut().extend_pairs([
        ("response_type", "code"),
        ("client_id", &client.client_id),
        ("redirect_uri", &redirect),
        ("scope", SCOPES),
        ("resource", &resource.resource),
        ("state", &state),
        ("code_challenge_method", "S256"),
        (
            "code_challenge",
            &URL_SAFE_NO_PAD.encode(Sha256::digest(&verifier)),
        ),
    ]);
    open(page.as_str())?;
    let code = wait_for_code(&listener, &state, &server.issuer, is_cancelled)?;

    let tokens = request_tokens(
        &server.token_endpoint,
        &[
            ("grant_type", "authorization_code"),
            ("code", &code),
            ("code_verifier", &verifier),
            ("redirect_uri", &redirect),
            ("client_id", &client.client_id),
            ("resource", &resource.resource),
        ],
    )?
    .ok_or("The workflow builder didn't accept the sign-in. Try again.")?;
    Ok(Session {
        resource: resource.resource,
        token_endpoint: server.token_endpoint,
        revocation_endpoint: server.revocation_endpoint,
        client_id: client.client_id,
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_at: get_time() + tokens.expires_in,
    })
}

/// The answer is JSON, or the same as an event of a stream
fn read_answer(text: &str) -> Option<Value> {
    if let Ok(answer) = serde_json::from_str(text) {
        return Some(answer);
    }
    text.lines()
        .filter_map(|line| line.strip_prefix("data:"))
        .filter_map(|data| serde_json::from_str::<Value>(data.trim()).ok())
        .find(|answer| answer["id"] == 1)
}

fn read_result(answer: &Value) -> Result<Value, String> {
    if let Some(message) = answer["error"]["message"].as_str() {
        return Err(message.to_owned());
    }
    let result = &answer["result"];
    let text = result["content"][0]["text"]
        .as_str()
        .ok_or("The workflow builder sent an answer this app can't read")?;
    if result["isError"] == true {
        return Err(text.to_owned());
    }
    serde_json::from_str(text).map_err(to_text)
}

impl Session {
    /// False when the person has to sign in again
    pub fn renew(&mut self) -> Result<bool, String> {
        let Some(refresh_token) = &self.refresh_token else {
            return Ok(false);
        };
        let tokens = request_tokens(
            &self.token_endpoint,
            &[
                ("grant_type", "refresh_token"),
                ("refresh_token", refresh_token),
                ("client_id", &self.client_id),
                ("resource", &self.resource),
            ],
        )?;
        let Some(tokens) = tokens else {
            return Ok(false);
        };
        self.access_token = tokens.access_token;
        self.expires_at = get_time() + tokens.expires_in;
        if tokens.refresh_token.is_some() {
            self.refresh_token = tokens.refresh_token;
        }
        Ok(true)
    }

    pub fn is_old(&self) -> bool {
        get_time() + EARLY_SECONDS >= self.expires_at
    }

    pub fn call(&self, tool: &str, input: &Value) -> Result<Answer, String> {
        if !TOOLS.contains(&tool) {
            return Err(format!("This app can't use {tool}"));
        }
        let mut response = get_agent()
            .post(check_url(&self.resource)?.as_str())
            .header("Authorization", format!("Bearer {}", self.access_token))
            .header("Accept", "application/json, text/event-stream")
            .header("MCP-Protocol-Version", "2025-11-25")
            .send_json(json!({
                "jsonrpc": "2.0",
                "id": 1,
                "method": "tools/call",
                "params": { "name": tool, "arguments": input },
            }))
            .map_err(|error| format!("The workflow builder can't be reached: {error}"))?;
        let status = response.status().as_u16();
        if status == 401 {
            return Ok(Answer::SignedOut);
        }
        let text = response.body_mut().read_to_string().map_err(to_text)?;
        match read_answer(&text) {
            Some(answer) => read_result(&answer).map(Answer::Data),
            None => Err(format!("The workflow builder answered HTTP {status}")),
        }
    }

    /// Ends the session on the server too. It also ends without this, later
    pub fn revoke(&self) {
        let (Some(endpoint), Some(token)) = (&self.revocation_endpoint, &self.refresh_token) else {
            return;
        };
        if let Ok(url) = check_url(endpoint) {
            let _ = get_agent().post(url.as_str()).send_form([
                ("token", token.as_str()),
                ("token_type_hint", "refresh_token"),
                ("client_id", self.client_id.as_str()),
            ]);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader};
    use std::process::{Child, Command, Stdio};

    struct FakeBuilder {
        process: Child,
        url: String,
    }

    impl FakeBuilder {
        fn start() -> Self {
            let mut process = Command::new("node")
                .args(["../test/fake-builder.mjs", "0"])
                .stdout(Stdio::piped())
                .spawn()
                .expect("node starts");
            let mut line = String::new();
            BufReader::new(process.stdout.take().unwrap())
                .read_line(&mut line)
                .unwrap();
            let url = line.trim().rsplit(' ').next().unwrap().to_owned();
            Self { process, url }
        }

        fn get(&self, path: &str) {
            get_agent()
                .get(format!("{}{path}", self.url))
                .call()
                .unwrap();
        }

        fn sign_in(&self) -> Session {
            sign_in(&self.url, "Test app", |page| visit(page, ""), || false)
                .unwrap_or_else(|error| panic!("{error}"))
        }
    }

    impl Drop for FakeBuilder {
        fn drop(&mut self) {
            let _ = self.process.kill();
            let _ = self.process.wait();
        }
    }

    /// Stands in for the browser: says yes and goes back to the app
    fn visit(page: &str, extra: &'static str) -> Result<(), String> {
        let page = format!("{page}{extra}");
        thread::spawn(move || {
            let response = get_agent().get(page).call().unwrap();
            let back = response.headers()["location"].to_str().unwrap().to_owned();
            // Another program on this computer guesses first
            let port = Url::parse(&back).unwrap().port().unwrap();
            let guess = format!("http://127.0.0.1:{port}/callback?code=stolen&state=guess");
            assert_eq!(get_agent().get(guess).call().unwrap().status(), 404);
            get_agent().get(back).call().unwrap();
        });
        Ok(())
    }

    fn get_data(answer: Result<Answer, String>) -> Value {
        match answer {
            Ok(Answer::Data(data)) => data,
            Ok(Answer::SignedOut) => panic!("signed out"),
            Err(error) => panic!("{error}"),
        }
    }

    #[test]
    fn signs_in_and_reads_tickets() {
        let builder = FakeBuilder::start();
        let session = builder.sign_in();
        assert!(!session.is_old());
        let mine = get_data(session.call("list_my_tickets", &json!({})));
        assert_eq!(mine["tickets"][0]["key"], "SHOP-12");
        let ticket = get_data(session.call("get_ticket", &json!({ "key": "SHOP-12" })));
        assert_eq!(ticket["ticket"]["comments"][0]["author"], "Mari");
        let error = session.call("get_ticket", &json!({ "key": "SHOP-404" }));
        assert_eq!(error.err().as_deref(), Some("Ticket not found"));
    }

    #[test]
    fn can_only_read_tickets() {
        let builder = FakeBuilder::start();
        let session = builder.sign_in();
        assert!(session.call("start_workflow", &json!({})).is_err());
    }

    #[test]
    fn renews_the_session_and_notices_its_end() {
        let builder = FakeBuilder::start();
        let mut session = builder.sign_in();
        builder.get("/test/expire");
        assert!(matches!(
            session.call("list_projects", &json!({})),
            Ok(Answer::SignedOut)
        ));
        assert_eq!(session.renew(), Ok(true));
        get_data(session.call("list_projects", &json!({})));
        session.revoke();
        assert_eq!(session.renew(), Ok(false));
    }

    #[test]
    fn stops_when_the_person_says_no_or_cancels() {
        let builder = FakeBuilder::start();
        let refused = sign_in(
            &builder.url,
            "Test",
            |page| visit(page, "&deny=1"),
            || false,
        );
        assert_eq!(refused.err().as_deref(), Some(CANCELLED));
        let cancelled = sign_in(&builder.url, "Test", |_| Ok(()), || true);
        assert_eq!(cancelled.err().as_deref(), Some(CANCELLED));
    }

    #[test]
    fn refuses_addresses_without_https() {
        assert!(check_url("http://example.com").is_err());
        assert!(check_url("https://example.com").is_ok());
    }
}
