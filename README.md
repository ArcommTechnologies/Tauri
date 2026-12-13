# Bench

A Windows desktop chat client for local Ollama models. Tauri 2 + React + TypeScript.

## Get the .exe (no local toolchain)
Push this folder to a GitHub repo. The **Build Windows app** workflow runs on `windows-latest`
and uploads `bench.exe` plus an NSIS installer as the `bench-windows` artifact (Actions tab).

## Build locally on Windows
Needs Node 20+, Rust (MSVC toolchain), and WebView2 (preinstalled on Windows 11).

    npm install
    npx tauri build      # output: src-tauri/target/release/bench.exe and bundle/nsis/

`npm run tauri dev` runs it with hot reload.

## How Ollama is handled
1. On launch the app asks `127.0.0.1:11434/api/version`. If it answers, Bench attaches and never touches the process.
2. If not, Rust looks for `ollama.exe` (PATH, `%LOCALAPPDATA%\Programs\Ollama`, Program Files).
   Not found: the app shows an install screen with a download link.
3. Found: Rust re-checks the port, then runs `ollama serve` with no console window, and the UI polls until it answers (25 s limit).
4. On exit, Bench kills (process tree) only an Ollama it spawned itself. A pre-existing one is never stored, so it is never killed.

Network access from the app is limited to `127.0.0.1:11434` / `localhost:11434` (see `src-tauri/capabilities/default.json`).

## Data
Conversations and settings: `%APPDATA%\app.bench.desktop\state.json`, written atomically (temp file + rename).

## Tests
`mock/ollama-mock.mjs` fakes the Ollama API; `mock/e2e.py` drives the built UI in Chromium (Playwright):

    npm run build && npx vite preview --port 4173 &
    node mock/ollama-mock.mjs &
    python3 mock/e2e.py
