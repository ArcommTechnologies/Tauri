import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "./ollama";
import type { PersistedState } from "./types";

const LS_KEY = "bench-state";

export async function loadState(): Promise<PersistedState | null> {
  try {
    const raw = isTauri
      ? await invoke<string>("load_state")
      : localStorage.getItem(LS_KEY) ?? "";
    if (!raw) return null;
    const s = JSON.parse(raw) as PersistedState;
    return s?.version === 1 ? s : null;
  } catch (e) {
    console.error("Couldn't read saved state", e);
    return null;
  }
}

export async function saveState(s: PersistedState): Promise<void> {
  const text = JSON.stringify(s);
  try {
    if (isTauri) await invoke("save_state", { contents: text });
    else localStorage.setItem(LS_KEY, text);
  } catch (e) {
    console.error("Couldn't save state", e);
  }
}
