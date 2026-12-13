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
