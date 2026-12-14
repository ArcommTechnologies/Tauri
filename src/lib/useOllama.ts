import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { probe, isTauri } from "./ollama";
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
 * 1. Probe first, so an Ollama that is already up is attached to and never touched.
 * 2. If the port is open but the probe still fails, something is listening: never
 *    start a second copy, wait briefly (it may be warming up) and report the reason.
 * 3. Only if nothing is listening: check it is installed, start it (Rust re-checks
 *    the port to avoid duplicates), then wait for it to answer.
 */
export function useOllama() {
  const [state, setState] = useState<OllamaState>({ phase: "checking" });
  const runId = useRef(0);

  const run = useCallback(async () => {
    const id = ++runId.current;
    const set = (s: OllamaState) => id === runId.current && setState(s);
    set({ phase: "checking" });

    let p = await probe();
    if (p.version) return set({ phase: "ready", version: p.version });

    if (!isTauri) {
      return set({ phase: "error", message: `Nothing is answering at 127.0.0.1:11434 (${p.reason}).` });
    }

    try {
      const st = await invoke<Status>("ollama_status");

      if (st.running) {
        // Something already owns the port. Give it a few seconds, but never launch another.
        const until = Date.now() + 10_000;
        while (Date.now() < until) {
          if (id !== runId.current) return;
          await sleep(500);
          p = await probe(800);
          if (p.version) return set({ phase: "ready", version: p.version });
        }
        return set({
          phase: "error",
          message: `Something is listening on port 11434, but it didn't answer like Ollama (${p.reason}).`,
        });
      }

      if (!st.installed) return set({ phase: "missing" });

      set({ phase: "starting" });
      await invoke<boolean>("start_ollama");

      const deadline = Date.now() + 25_000;
      while (Date.now() < deadline) {
        if (id !== runId.current) return;
        p = await probe(800);
        if (p.version) return set({ phase: "ready", version: p.version });
        await sleep(300);
      }
      set({
        phase: "error",
        message: `Bench started Ollama, but it didn't answer on port 11434 within 25 seconds (${p.reason}).`,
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
