# NEXT SESSION - read this first

**Say "Continue with Bench development" and Claude should read ROADMAP.md, CHANGELOG.md, DEVELOPMENT.md, this file.**

## Where things stand
- Version 0.1.1 is on `main` (commit e14e38d). Phase 0 (baseline) is complete. **Phase 1 has NOT been started.**
- The 0.1.1 fix (Ollama 403 from the Origin header) was verified with the real app on Linux against a strict-origin
  mock, 6 Rust unit tests and 25 UI checks. **Not yet confirmed on the user's Windows machine.**
- Publishing works through the GitHub MCP tools (see DEVELOPMENT.md, Delivery).
- Leftovers: the branch `github-mcp-test` still exists (no delete tool; the owner can delete it in GitHub). `Cargo.lock`
  and the mock/ test files are not in the repository yet.

## First actions next session
1. Ask whether the 0.1.1 build connects on Windows, and whether the **Build Windows app** run for e14e38d succeeded.
   If not, get the exact message shown and fix that first.
2. Do not skip ahead: begin **Phase 1.1 (generation reliability)**, then 1.2 to 1.5 in order.
3. Ask the owner about the dark-theme discrepancy (ROADMAP "Open decisions").

## Phase 1.1 starting points
- `src/App.tsx` `runChat` and `src/lib/ollama.ts` `chatStream`: capture `done`, `done_reason`, `eval_count`; add a message
  status (complete / length / error / interrupted / stopped) in `types.ts`; show it in `Messages.tsx` with a Continue action.
- Existing conversations in state.json have no status field: treat missing as complete (keep history compatible).
- Extend `mock/ollama-mock.mjs` to emit `done_reason: "length"`, an abrupt stream cut, and thinking chunks, and add checks to `mock/e2e.py`.

## Rules to keep
Preserve existing features and the visual identity; no big dependencies without need; never claim untested things work;
update the four documents after meaningful progress; finish a phase's completion checklist before moving on.
