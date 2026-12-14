# NEXT SESSION - read this first

**Say "Continue with Bench development" and Claude should read ROADMAP.md, CHANGELOG.md, DEVELOPMENT.md, this file.**

## Where things stand
- `main` is 0.1.1. Version **0.1.2 (Phase 1.1 code) is on branch `phase-1-1-generation-reliability`** and is not on `main` until the owner merges it.
- 0.1.2 was verified only in a browser build against the mock: typecheck, build, and 38/38 UI checks (5 clean runs). Rust was not changed.
- **Not verified:** real Ollama, a real Tauri build, Windows. Whether 0.1.1 connects on the owner's Windows machine is also still unconfirmed.
- Leftovers: branch `github-mcp-test` can be deleted on GitHub; `Cargo.lock` is not in the repository.

## First actions next session
1. Ask: does the 0.1.1/0.1.2 Windows build connect, and did the **Build Windows app** run succeed? Fix that first if not.
2. Verify 1.1 with real models (Gemma, Qwen, DeepSeek): force a cut-off (small context), Stop mid-reply then Continue, kill Ollama mid-reply, close the app mid-reply and reopen. Record results in CHANGELOG; fix what breaks.
3. Only then start **1.2 (file and folder access)**. Read the remaining 1.1 gaps in ROADMAP first (effective context size from Ollama, history trimming).
4. Ask the owner about the dark-theme discrepancy (ROADMAP "Open decisions").

## Rules to keep
Preserve existing features and the visual identity; no big dependencies without need; never claim untested things work;
update the four documents after meaningful progress; finish a phase's completion checklist before moving on.
Do not use `pkill -f <name>` in a shell command that also contains that name (it kills the shell); use stored PIDs.
