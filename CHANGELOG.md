# Changelog

## 0.1.1
### Fixed
- Bench reported "Ollama was started but didn't answer on port 11434 within 25 seconds" while Ollama was running fine.
  Cause: the HTTP plugin adds an `Origin` header (`http://tauri.localhost` on Windows) to every request, and Ollama
  answers a non-local origin with 403. Every call failed, including the health check.
  - The plugin is now built with `unsafe-headers` and every request sends an empty `Origin`, which removes it.
  - The plugin's `system-proxy` feature is off, so requests to localhost can't be routed through a proxy.
  - Startup now probes Ollama from Rust over a plain socket (`ollama_health`), independent of the webview.
  - If the port is already open but the probe fails, Bench waits up to 10 s and reports why, and never starts a second Ollama.
  - Error messages now include the real reason (e.g. `HTTP 403`) and no longer say "started" when Bench didn't start it.
### Added
- Rust unit tests for the health check (plain and chunked responses, error statuses, no Origin header, closed port, garbage).
- Project documents: ROADMAP.md, CHANGELOG.md, DEVELOPMENT.md, NEXT_SESSION.md.
- `.gitignore` (it was missing from the repository).
### Not included in the commit
- `src-tauri/Cargo.lock` was generated locally and is NOT in the repository yet (too large to publish through the GitHub tools). CI resolves dependencies without it. Commit it from a local clone when possible, for reproducible builds.
### Tests
- Reproduced the bug with the real compiled app (Linux) against a mock Ollama that rejects non-local origins; fixed build connects.

## 0.1.0
- First release: Tauri 2 + React app, Ollama attach/start, model picker and downloads, streaming chat, markdown + code
  blocks, local history, light theme, GitHub Actions Windows build (`.github/workflows/build.yml`).
