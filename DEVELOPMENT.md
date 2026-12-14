# Bench development notes

## Stack
Tauri 2 (Rust) + React 18 + TypeScript + Vite. No UI library. Markdown: marked + highlight.js (core, 18 languages) +
DOMPurify (model output is untrusted and always sanitised). Light theme only (see ROADMAP open decisions).

## Layout
    src/App.tsx              state, chat loop (runChat), model pulls, persistence wiring
    src/components/          Sidebar, ModelPicker, Messages, Composer, CtxBar, Empty, Icons
    src/lib/gen.ts           generation defaults (context size per model family, num_predict, continue prompt)
    src/lib/ollama.ts        Ollama HTTP client (NDJSON streaming), probe(), Origin handling
    src/lib/useOllama.ts     startup: attach / detect / start / wait state machine
    src/lib/store.ts         load/save state (Tauri commands; localStorage when run in a plain browser)
    src/lib/markdown.ts      marked + hljs + DOMPurify
    src/styles.css           all styling, oklch tokens, concentric radii
    src-tauri/src/lib.rs     commands: ollama_status, ollama_health, start_ollama, load_state, save_state
    src-tauri/capabilities/  http scope limited to 127.0.0.1:11434 / localhost:11434
    mock/                    fake Ollama server + Playwright UI test (in the project zip; not yet in the repository)
    .github/workflows/build.yml   Windows build (windows-latest) -> artifact `bench-windows`

## Key decisions (and why)
- **Ollama is reached through tauri-plugin-http, not the webview's fetch**, so CORS doesn't apply and the capability
  file can restrict the app to the local Ollama port.
- **Origin must be removed.** The plugin adds `Origin: http://tauri.localhost` (Windows) to every request; Ollama
  returns 403 for it. Fix = Cargo feature `unsafe-headers` + an empty `Origin` header on every request
  (`http()` in ollama.ts). Both halves are required. Do not remove either.
- **Health check is in Rust** (`ollama_health`, plain TCP HTTP/1.1, no Origin, no proxy) so attaching to a running
  Ollama can never be broken by webview/plugin behaviour.
- **Never start a second Ollama:** probe first; if the port is open, only wait/report; `start_ollama` re-checks the port.
- **Only an Ollama Bench spawned is killed on exit** (process tree via taskkill). Pre-existing ones are never stored.
- **Tokens are batched per animation frame**; conversations are saved on send/finish/delete/select, not per token. The one exception is a draft of the streaming reply, written at most every 3 s (`DRAFT_MS`) so a closed app loses little.
- **A reply is only "complete" if Ollama sent `done` and `done_reason` is not `length`.** Anything else is `interrupted`, `length` or `error` and offers Continue and/or Try again. Older saved messages without `status` are read via `statusOf`.
- **Continue** appends a hidden user turn (`CONTINUE_PROMPT`) to the request only; the result is merged into the same message. Reasoning (`thinking`) is stored for display but never sent back.
- **Context:** `num_ctx` is sent on every request (default by family in gen.ts, user override per model); changing it makes Ollama reload the model. `num_predict` is -1.
- **Scroll pinning uses a ResizeObserver** on the message column because `.msg` uses `content-visibility: auto` and grows after first layout. Do not replace it with scrolling only in an effect.
- State file: `%APPDATA%\app.bench.desktop\state.json`, written atomically (temp + rename).
- Dev-only quirk: in plain-browser mode (`vite`) the app uses window.fetch and localStorage so it can be tested without Tauri.

## Testing
UI: `npm run build && npx vite preview --port 4173 &` , `node mock/ollama-mock.mjs &`, `python3 mock/e2e.py` (38 checks; restart the mock before each run).
Mock strict mode `STRICT_ORIGIN=1` rejects non-local origins, reproducing the Windows 403.
Rust: `cd src-tauri && cargo test --lib` (6 tests for the health check).
Real app on Linux (used to reproduce/verify the Origin bug): build with `cargo build --features tauri/custom-protocol`,
run under `xvfb-run` with `WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 LIBGL_ALWAYS_SOFTWARE=1`,
screenshot with ImageMagick `import -window root`.

### Claude sandbox setup (needed again each new session; the filesystem resets)
- apt: libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libssl-dev build-essential pkg-config cmake libxdo-dev
  libayatana-appindicator3-dev imagemagick x11-utils (xvfb is preinstalled)
- Rust: rust.lang.org is blocked; use conda-forge via micromamba
  (`curl https://conda.anaconda.org/conda-forge/linux-64/micromamba-2.3.2-0.tar.bz2`, then `micromamba create -n rs -c conda-forge rust`)
- Disk is small (~6-7 GB free): build with `CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0 CARGO_TARGET_DIR=/tmp/target`
  and delete the target dir when finished. Calls are capped at 300 s and background jobs die when a call returns:
  run servers and tests in the same call; re-run long cargo builds until they finish.
- Cannot be tested in the sandbox: Windows process launch/kill (`CREATE_NO_WINDOW`, taskkill), real Ollama, WebView2,
  the NSIS installer. These are verified only by the Windows CI build and by the user.

## Delivery
Claude publishes through the GitHub MCP tools (`mcp__github__*`), which can write to ArcommTechnologies/Tauri.
These tools can create branches, commit single files or several files at once (`push_files`), and open pull requests.
They cannot delete branches, and they cannot commit binary files or very large files (such as Cargo.lock).
Always load them with tool_search before saying they are unavailable. Hidden folders (`.github`) must be committed
explicitly; they are not picked up by manual web uploads.

## Known limitations / bugs
- Phase 1.1 is implemented but only verified against the mock (see CHANGELOG 0.1.2 "Not verified"). Real Ollama, the Tauri HTTP plugin's behaviour on a mid-stream cut, and Windows are untested.
- The whole history is still sent every time; Ollama drops the oldest messages silently once `num_ctx` is full. Bench only warns.
- The effective context size is not read back from Ollama.
- Per-model defaults in `gen.ts` are guesses by name pattern.
- `mock/` state persists between runs (the pull test adds a model): restart the mock before each `e2e.py` run.
- `src-tauri/Cargo.lock` is not in the repository.
