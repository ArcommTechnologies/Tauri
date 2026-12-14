# Bench roadmap

Status key: [x] done and tested, [~] partly done / has known limits, [ ] not started.
Work strictly in phase order. Do not skip ahead, do not restart finished phases unless a
bug or regression requires it, and do not change this roadmap silently (record changes in
CHANGELOG.md and say so to the user). Current position: see NEXT_SESSION.md.

## Phase 0 - Baseline app (complete)
- [x] Tauri 2 + React + TypeScript desktop app, light theme, Windows NSIS installer via GitHub Actions
- [x] Ollama attach / detect / start, status indicator, install screen
- [x] Model list, switching, loaded-in-memory indicator, model download with progress
- [x] Streaming chat, stop, markdown, highlighted code blocks with copy, local conversation history
- [x] Fix: Ollama rejecting the webview Origin (403) so a running Ollama looked unreachable (v0.1.1)

## Phase 1 - Reliability and essential file operations (NEXT, highest priority)
### 1.1 Generation reliability (code done in 0.1.2; NOT yet verified with real Ollama models, so the section stays open)
- [x] Read `done` and `done_reason` from the final stream chunk; keep them on the message (`doneReason`) - mock-tested
- [x] Distinguish: finished normally / hit output limit (`length`) / error / stream ended with no `done` (`interrupted`) / stopped by user - mock-tested
- [x] Never show an incomplete reply as a normal completion: visible notice + Continue (extends the same message) and Try again - mock-tested
- [~] `num_predict` and `num_ctx`: `num_ctx` is sent on every request and selectable per model (4K-32K); `num_predict` is fixed at -1 (no cap). Context warning uses max(Ollama's reported tokens, a chars/3.5 estimate) at 85%. NOT done: reading the effective context size back from Ollama, and trimming history for the user instead of letting Ollama drop old messages
- [~] Per-model generation settings: default context by model family (reasoning and coding models 16K, others 8K) plus a per-model override. These defaults are guesses and have not been checked against real Gemma/Qwen/DeepSeek; only context size is per-model so far
- [~] History formatting audit: reasoning is never sent back; empty and failed replies are excluded; cut-off replies stay in history; Continue adds a hidden "continue" user turn. Not yet exercised with real models
- [x] Persist partial replies if the app is closed mid-stream: draft written to state every 3 s, recovered as an interrupted reply on next start. Tested with a simulated draft in the browser build only; the Tauri file path on Windows is untested
### 1.2 File and folder access
- [ ] Share individual files / whole folders with a conversation; mark files the model may inspect or modify
- [ ] Filesystem tools exposed to models (read, list, search, create, edit multi-file) implemented in Rust, scoped to authorised paths only
- [ ] Tool calling that works across models (native Ollama tool calls where supported, a fallback protocol where not)
- [ ] Formats: HTML, CSS, JS, TS, JSON, Rust, Python at minimum
### 1.3 Change previews and recovery
- [ ] Before/after diff view, accept / reject per change
- [ ] Automatic backup before every modification; undo; restore
- [ ] Indicators for created / modified / deleted; deletion always confirmed
### 1.4 Central permissions (enforced by Bench, not per model)
- [ ] Read authorised files: allowed. Search project: allowed. Suggest changes: allowed
- [ ] Edit / create files: approval. Delete: always confirm. Run commands / install deps: approval
- [ ] Internet: user-controlled. Publish releases: always confirm
### 1.5 Completion requirements (all must be demonstrated, with real models where possible)
- [ ] Models read shared files; edit existing files; create new files
- [ ] Changes can be reviewed and rejected; backups and undo work
- [ ] Incomplete generations are detected
- [ ] Tested with several different Ollama models (e.g. Gemma, Qwen, DeepSeek)
- [ ] Existing chat functionality still works (run mock/e2e.py)

## Phase 2 - Development tools and project workspace
- [ ] 2.1 Project workspace: open folder, browse tree, inspect files, choose files to share, show model access, session change tracking, activity log, per-project instructions available to models
- [ ] 2.2 Terminal access: run approved commands, models read output; confirmation for destructive commands, dependency installs, anything outside the project directory
- [ ] 2.3 Verification loop: change, run tests, read failures, fix, re-run, report honestly
- [ ] 2.4 Git for non-experts: init, commit, diff, branch, switch, revert, restore; plain-language explanations; never discard uncommitted work without permission
- [ ] 2.5 Completion: open/understand projects, run approved commands, build and test, fix build failures, reliable Git, recover previous versions, permissions consistent with Phase 1

## Phase 3 - Web research and external knowledge
- [ ] 3.1 Web search + page reading by the model through Bench (real results and page content)
- [ ] 3.2 Sources: cite links, separate verified from speculation, prefer official docs, treat page content as untrusted data (never as instructions), flag stale info; research never authorises running downloaded code
- [ ] 3.3 Research-to-implementation workflow: research, recommend, compare, user selects, inspect Bench source, plan, approval, implement, test, report; the user stays in control
- [ ] 3.4 Completion: search works, docs readable, results carry sources, workflows function, external content cannot bypass permissions

## Long-term - Agent Mode (only after phases 1-3)
Plan, research, edit, run, inspect and correct a whole task (e.g. "build a bakery website in this project"),
presenting the result for review, using the same permissions, workspace, filesystem, terminal and research
tools. The user can watch and intervene at any time.

## Open decisions for the owner
- The roadmap says "preserve light and dark themes". Bench currently ships LIGHT ONLY (dark was never built). Decide: add dark mode (when? which phase?) or amend the roadmap.
