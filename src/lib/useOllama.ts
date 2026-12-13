import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getVersion, isTauri } from "./ollama";
import { sleep } from "./format";

export type Phase = "checking" | "starting" | "ready" | "missing" | "error";
export interface OllamaState {
  phase: Phase;
  version?: string;
  message?: string;
}

interface Status {
  installed: boolean;
  running: boolean;
}

/**
 * Attach to a running Ollama, or find and start one. Order matters:
 * 1. Ask the API first, so an Ollama that is already up is never touched.
 * 2. Only if that fails, ask Rust whether it is installed.
 * 3. Start it (Rust re-checks the port to avoid duplicates), then wait.
 */
export function useOllama() {
  const [state, setState] = useState<OllamaState>({ phase: "checking" });
  const runId = useRef(0);

  const run = useCallback(async () => {
    const id = ++runId.current;
    const set = (s: OllamaState) => id === runId.current && setState(s);
    set({ phase: "checking" });

    let v = await getVersion();
    if (v) return set({ phase: "ready", version: v });

    if (!isTauri) {
      return set({
        phase: "error",
        message: "Nothing is answering at 127.0.0.1:11434.",
      });
    }

    try {
      const st = await invoke<Status>("ollama_status");
      if (!st.installed && !st.running) return set({ phase: "missing" });
      set({ phase: "starting" });
      if (!st.running) await invoke<boolean>("start_ollama");

      const deadline = Date.now() + 25_000;
      while (Date.now() < deadline) {
        if (id !== runId.current) return;
        v = await getVersion(800);
        if (v) return set({ phase: "ready", version: v });
        await sleep(300);
      }
      set({
        phase: "error",
        message: "Ollama was started but didn't answer on port 11434 within 25 seconds.",
      });
    } catch (e) {
      set({ phase: "error", message: String(e) });
    }
  }, []);

  useEffect(() => {
    void run();
  }, [run]);

  return { ...state, retry: run };
}
