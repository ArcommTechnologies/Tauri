# Changelog

## Unreleased (Phase 2.4 branding, started)
### Changed
- ROADMAP.md: Phase 2 replaced by the owner's revised Phase 2 (workspace, persistent knowledge, dev tools, GitHub, branding). Phase 1.2-1.4 are folded into 2.1/2.2. Owner-requested; recorded here as the roadmap requires.
### Added
- `public/bench-logo.svg`: the supplied Arcomm Bench SVG with only its full-canvas white background rectangle removed and the viewBox set square around the artwork (paths untouched, nothing cropped or stretched).
- Logo in the sidebar header, on the "Starting Ollama / Looking for Ollama" and "Ollama isn't installed" screens, and as the favicon (`src/brand.css`).
- `npm run icons` (`scripts/make-icon.mjs`): derives `assets/brand/bench-icon.svg` (git-ignored) from the logo with 6% padding and runs `tauri icon` to write the multi-size `.ico`, `.icns` and PNGs into `src-tauri/icons`.
### Findings about the supplied files
- `arcommbenchlogo.ico` contains a single 32x32 image: too small for Windows (taskbar, installer and Explorer need up to 256x256), so it is not used. `arcommbenchlogo.jpeg` is 2048x2048 with no transparency. The SVG is a VTracer trace with a solid #FEFEFE background rectangle.
- The logo is dark navy (#0F244E) with a coral dot, so it will be low-contrast on a dark theme (Bench is light-only today).
### Verified / not verified
- Verified (Linux, browser build + mock): typecheck, build, 38/38 UI checks, sidebar logo renders. `npm run icons` generated an .ico with 16/24/32/48/64/256 and transparent PNGs (checked in /tmp, not committed).
- NOT done: the app/exe/installer icon in the repository is still the OLD yellow ring. Regenerated icons are binary files and the CI step edits `.github/workflows/build.yml`; the GitHub tool used here can push neither (workflow edits return 404). See ROADMAP "External setup".
- NOT verified: anything on Windows (build, installer, taskbar/exe icon), `npm run icons` on the CI runner.

## 0.1.2 (Phase 1.1, generation reliability)
### Fixed
- A reply whose stream ended without Ollama's final `done` chunk was saved as a normal, finished message. It is now marked interrupted.
- A reply that stopped at the output or context limit (`done_reason: "length"`) looked complete. It now says it is cut off.
- A reply that was only reasoning (no answer text) showed as an empty message. It now says so.
- Transport errors from a dropped stream showed raw engine text such as "network error"; they now map to the existing "Lost the connection to Ollama" message.
- Auto-scroll could stop short after a reply finished, because messages use `content-visibility` and grow after the scroll. A ResizeObserver now keeps the view at the bottom while the user is at the bottom; scrolling up is respected.
### Added
- Message status (`complete` / `length` / `interrupted` / `error` / `stopped`); missing status on saved conversations is read as before (`statusOf`), so history stays compatible.
- Continue: extends the same message by asking the model to carry on (a hidden user turn, not shown or saved). Available after a limit cut-off, a dropped connection, or Stop.
- `num_ctx` and `num_predict` sent with every chat request; per-model context size chooser (4K to 32K) under the composer, with a notice when the chat is near the limit.
- Reasoning from thinking models is kept on the message, shown under "Reasoning", and never sent back to the model.
- Partial replies are saved every 3 s while streaming and recovered after the app is closed mid-stream.
- Mock server: `LENGTH`, `CUT` and `THINK` triggers, `done_reason`, and `/__last` (the last chat body the app sent). 13 new UI checks (38 total).
### Not verified
- Nothing in this release was run against a real Ollama, a real Tauri build, or Windows. Everything above was exercised against the mock in a browser build.
- How the Tauri HTTP plugin reports a mid-stream cut is unknown; both "error thrown" and "stream just ends" are handled, but only the browser's behaviour was observed.
- Ollama's `prompt_eval_count` can under-report when its prompt cache is reused, which is why the warning also uses an estimate.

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
