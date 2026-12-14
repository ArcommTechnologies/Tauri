# NEXT SESSION - read this first

**Say "Continue with Bench development" and Claude should read ROADMAP.md, CHANGELOG.md, DEVELOPMENT.md, this file.**

## Where things stand
- `main` is 0.1.1. Version **0.1.2 (Phase 1.1 code) is on branch `phase-1-1-generation-reliability`** (PR #1, open) and is not on `main` until the owner merges it.
- 0.1.2 was verified only in a browser build against the mock: typecheck, build, and 38/38 UI checks (5 clean runs). Rust was not changed.
- **Not verified:** real Ollama, a real Tauri build, Windows. Whether 0.1.1 connects on the owner's Windows machine is also still unconfirmed.
- Leftovers: branch `github-mcp-test` can be deleted on GitHub; `Cargo.lock` is not in the repository.

## Phase 2 status (2026-12-14)
- Branch `phase-2-workspace` is stacked on PR #1's branch. Only 2.4 branding is started (see CHANGELOG "Unreleased"): UI logo done; the app/exe icon still needs the owner's manual step (ROADMAP "External setup"). 2.1-2.3 are NOT started.
- This environment had no Rust toolchain and no webkit2gtk, so no Rust could be compiled or run. Do 2.1+ where `cargo check` works, or rely on the Windows CI run and read its result.
- The GitHub tool here cannot push binaries or edit `.github/workflows` (404). Everything else pushes fine, including SVG/text.
- The owner's Phase 2 brief names `BENCH_ROADMAP.md`; the real file is `ROADMAP.md`.

## First actions next session
1. Ask: does the Windows build (0.1.1/0.1.2 and this branch) connect to Ollama? Has the icon step (ROADMAP "External setup") been done, and is the icon correct in the exe/taskbar/installer? Run **Build Windows app** (workflow_dispatch) on `phase-2-workspace`.
2. Start 2.1 with the Rust side: authorised-root registry, scoped file read/list/write with backups, project `.bench/` Markdown files; then the project UI.
3. Ask the owner for the GitHub OAuth App client ID before 2.3 (see ROADMAP "External setup").

## Rules to keep
Preserve existing features and the visual identity; no big dependencies without need; never claim untested things work;
update the four documents after meaningful progress; finish a phase's completion checklist before moving on.
Do not use `pkill -f <name>` in a shell command that also contains that name (it kills the shell); use stored PIDs.
