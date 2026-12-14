use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Manager, RunEvent, State};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

/// CREATE_NO_WINDOW: keeps `ollama serve` from opening a console window.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const OLLAMA_ADDR: &str = "127.0.0.1:11434";

/// Holds the Ollama process *only if this app started it*. An Ollama that was
/// already running (tray app, service, a terminal) is never stored here, so it
/// is never killed when Bench closes.
#[derive(Default)]
struct OllamaProc(Mutex<Option<Child>>);

fn port_open() -> bool {
    let addr: SocketAddr = OLLAMA_ADDR.parse().expect("valid address");
    TcpStream::connect_timeout(&addr, Duration::from_millis(400)).is_ok()
}

fn find_ollama() -> Option<PathBuf> {
    let exe = if cfg!(windows) { "ollama.exe" } else { "ollama" };

    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            let candidate = dir.join(exe);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    let mut extra: Vec<PathBuf> = Vec::new();
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        extra.push(PathBuf::from(local).join("Programs").join("Ollama").join(exe));
    }
    if let Some(pf) = std::env::var_os("ProgramFiles") {
        extra.push(PathBuf::from(pf).join("Ollama").join(exe));
    }
    extra.into_iter().find(|p| p.is_file())
}

/// Result of asking Ollama for its version. Exactly one field is set.
#[derive(serde::Serialize)]
struct Health {
    version: Option<String>,
    error: Option<String>,
}

fn decode_chunked(mut b: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    while let Some(pos) = b.windows(2).position(|w| w == b"\r\n") {
        let size_text = std::str::from_utf8(&b[..pos]).unwrap_or("0");
        let size_text = size_text.split(';').next().unwrap_or("0").trim();
        let Ok(size) = usize::from_str_radix(size_text, 16) else {
            break;
        };
        b = &b[pos + 2..];
        if size == 0 {
            break;
        }
        if b.len() < size {
            out.extend_from_slice(b);
            break;
        }
        out.extend_from_slice(&b[..size]);
        b = &b[size..];
        if b.starts_with(b"\r\n") {
            b = &b[2..];
        }
    }
    out
}

/// Splits a raw HTTP/1.1 response into (status code, body).
fn parse_http_response(raw: &[u8]) -> Result<(u16, Vec<u8>), String> {
    let split = raw
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .ok_or("incomplete response")?;
    let head = std::str::from_utf8(&raw[..split]).map_err(|_| "unreadable response headers")?;
    let mut lines = head.split("\r\n");
    let code: u16 = lines
        .next()
        .and_then(|l| l.split_whitespace().nth(1))
        .and_then(|c| c.parse().ok())
        .ok_or("unreadable status line")?;
    let chunked = lines.any(|l| {
        let l = l.to_ascii_lowercase();
        l.starts_with("transfer-encoding:") && l.contains("chunked")
    });
    let body = &raw[split + 4..];
    Ok((code, if chunked { decode_chunked(body) } else { body.to_vec() }))
}

/// GET /api/version over a plain socket. No webview, no proxy, no Origin header,
/// so a running Ollama is recognised no matter how it is configured.
fn fetch_version_from(addr: SocketAddr) -> Result<String, String> {
    let mut s = TcpStream::connect_timeout(&addr, Duration::from_millis(800))
        .map_err(|e| format!("couldn't connect to {addr}: {e}"))?;
    let _ = s.set_read_timeout(Some(Duration::from_secs(2)));
    let _ = s.set_write_timeout(Some(Duration::from_secs(2)));
    let req = format!(
        "GET /api/version HTTP/1.1\r\nHost: {addr}\r\nAccept: application/json\r\nConnection: close\r\n\r\n"
    );
    s.write_all(req.as_bytes())
        .map_err(|e| format!("couldn't send request: {e}"))?;

    let mut raw = Vec::new();
    let read = s.read_to_end(&mut raw);
    if raw.is_empty() {
        return Err(match read {
            Err(e) => format!("no response: {e}"),
            Ok(_) => "empty response".to_string(),
        });
    }

    let (code, body) = parse_http_response(&raw)?;
    if code != 200 {
        return Err(format!("HTTP {code}"));
    }
    let v: serde_json::Value =
        serde_json::from_slice(&body).map_err(|e| format!("unexpected reply: {e}"))?;
    v.get("version")
        .and_then(|x| x.as_str())
        .map(str::to_owned)
        .ok_or_else(|| "reply had no version field".to_string())
}

fn health_check() -> Health {
    let addr: SocketAddr = OLLAMA_ADDR.parse().expect("valid address");
    match fetch_version_from(addr) {
        Ok(version) => Health { version: Some(version), error: None },
        Err(error) => Health { version: None, error: Some(error) },
    }
}

/// Async so the short blocking socket wait never stalls the UI thread.
#[tauri::command]
async fn ollama_health() -> Health {
    tauri::async_runtime::spawn_blocking(health_check)
        .await
        .unwrap_or_else(|e| Health { version: None, error: Some(e.to_string()) })
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct OllamaStatus {
    installed: bool,
    path: Option<String>,
    running: bool,
}

#[tauri::command]
fn ollama_status() -> OllamaStatus {
    let path = find_ollama();
    OllamaStatus {
        installed: path.is_some(),
        path: path.map(|p| p.to_string_lossy().into_owned()),
        running: port_open(),
    }
}

/// Starts `ollama serve` unless something already answers on the port.
/// Returns true if this call spawned a new process.
#[tauri::command]
fn start_ollama(state: State<'_, OllamaProc>) -> Result<bool, String> {
    if port_open() {
        return Ok(false);
    }

    let mut guard = state.0.lock().map_err(|e| e.to_string())?;

    // We already spawned one and it is still alive: it is just warming up.
    if let Some(child) = guard.as_mut() {
        if matches!(child.try_wait(), Ok(None)) {
            return Ok(false);
        }
    }

    let path = find_ollama().ok_or_else(|| "Ollama is not installed.".to_string())?;

    let mut cmd = Command::new(path);
    cmd.arg("serve")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let child = cmd
        .spawn()
        .map_err(|e| format!("Couldn't start Ollama: {e}"))?;
    *guard = Some(child);
    Ok(true)
}

fn kill_spawned(app: &AppHandle) {
    let Some(state) = app.try_state::<OllamaProc>() else {
        return;
    };
    let Ok(mut guard) = state.0.lock() else {
        return;
    };
    if let Some(mut child) = guard.take() {
        // `ollama serve` launches runner subprocesses, so kill the whole tree.
        #[cfg(windows)]
        {
            let _ = Command::new("taskkill")
                .args(["/PID", &child.id().to_string(), "/T", "/F"])
                .creation_flags(CREATE_NO_WINDOW)
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status();
        }
        let _ = child.kill();
        let _ = child.wait();
    }
}

fn state_file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("state.json"))
}

#[tauri::command]
fn load_state(app: AppHandle) -> Result<String, String> {
    let file = state_file(&app)?;
    match std::fs::read_to_string(&file) {
        Ok(text) => Ok(text),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
        Err(e) => Err(e.to_string()),
    }
}

/// Writes to a temp file first, then renames, so a crash mid-write cannot
/// corrupt saved conversations.
#[tauri::command]
fn save_state(app: AppHandle, contents: String) -> Result<(), String> {
    let file = state_file(&app)?;
    let tmp = file.with_extension("json.tmp");
    std::fs::write(&tmp, contents).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &file).map_err(|e| e.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .manage(OllamaProc::default())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            ollama_status,
            ollama_health,
            start_ollama,
            load_state,
            save_state
        ])
        .build(tauri::generate_context!())
        .expect("error while building Bench")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                kill_spawned(app);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::sync::mpsc;
    use std::thread;

    /// One-shot fake server: replies with `response`, reports the request it received.
    fn serve_once(response: &'static [u8]) -> (SocketAddr, mpsc::Receiver<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let (tx, rx) = mpsc::channel();
        thread::spawn(move || {
            let (mut conn, _) = listener.accept().unwrap();
            let mut buf = [0u8; 2048];
            let n = conn.read(&mut buf).unwrap();
            let _ = tx.send(String::from_utf8_lossy(&buf[..n]).into_owned());
            conn.write_all(response).unwrap();
        });
        (addr, rx)
    }

    #[test]
    fn reads_version_from_plain_response() {
        let (addr, _) = serve_once(
            b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 20\r\n\r\n{\"version\":\"0.9.0\"}\n ",
        );
        assert_eq!(fetch_version_from(addr).unwrap(), "0.9.0");
    }

    #[test]
    fn reads_version_from_chunked_response() {
        let (addr, _) = serve_once(
            b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\nf\r\n{\"version\":\"0.9\r\n4\r\n.0\"}\r\n0\r\n\r\n",
        );
        assert_eq!(fetch_version_from(addr).unwrap(), "0.9.0");
    }

    #[test]
    fn request_has_no_origin_header() {
        let (addr, rx) = serve_once(b"HTTP/1.1 200 OK\r\nContent-Length: 16\r\n\r\n{\"version\":\"1\"}");
        let _ = fetch_version_from(addr);
        let req = rx.recv().unwrap().to_ascii_lowercase();
        assert!(req.starts_with("get /api/version http/1.1"));
        assert!(!req.contains("origin:"));
    }

    #[test]
    fn reports_http_errors_instead_of_hiding_them() {
        let (addr, _) = serve_once(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n");
        assert_eq!(fetch_version_from(addr).unwrap_err(), "HTTP 403");
    }

    #[test]
    fn closed_port_is_an_error() {
        let addr = {
            let l = TcpListener::bind("127.0.0.1:0").unwrap();
            l.local_addr().unwrap()
        };
        assert!(fetch_version_from(addr).unwrap_err().contains("couldn't connect"));
    }

    #[test]
    fn garbage_is_an_error() {
        let (addr, _) = serve_once(b"not http at all");
        assert!(fetch_version_from(addr).is_err());
    }
}
