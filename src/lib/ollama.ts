import { invoke } from "@tauri-apps/api/core";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import type { ModelInfo } from "./types";

/** True inside the packaged app; false when running `vite` in a plain browser. */
export const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const BASE = "http://127.0.0.1:11434";

// Inside Tauri the request is made from Rust, which avoids browser CORS rules
// and lets the capability file restrict the app to the local Ollama port only.
//
// The plugin stamps every request with the webview's origin (http://tauri.localhost
// on Windows), and Ollama answers that with 403 Forbidden. An empty Origin header is
// the plugin's documented way to omit it (needs its `unsafe-headers` feature, see
// Cargo.toml). Without this, every call to Ollama fails even though it is running.
const http: typeof fetch = (input, init) => {
  if (!isTauri) return fetch(input, init);
  const headers = new Headers(init?.headers);
  headers.set("Origin", "");
  return (tauriFetch as unknown as typeof fetch)(input, { ...init, headers });
};

export interface Probe {
  version?: string;
  /** Why Ollama could not be reached, in words a person can act on. */
  reason?: string;
}

/**
 * Asks Ollama for its version. In the packaged app this runs in Rust over a plain
 * socket, so recognising an already-running Ollama never depends on the webview.
 */
export async function probe(timeoutMs = 1500): Promise<Probe> {
  if (isTauri) {
    try {
      const h = await invoke<{ version?: string | null; error?: string | null }>("ollama_health");
      return h.version ? { version: h.version } : { reason: h.error ?? "no answer" };
    } catch (e) {
      return { reason: String(e) };
    }
  }
  const v = await getVersion(timeoutMs);
  return v ? { version: v } : { reason: "no answer" };
}

export async function getVersion(timeoutMs = 1500): Promise<string | null> {
  try {
    const r = await http(`${BASE}/api/version`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { version?: string };
    return j.version ?? "unknown";
  } catch {
    return null;
  }
}

export async function listModels(): Promise<ModelInfo[]> {
  const r = await http(`${BASE}/api/tags`);
  if (!r.ok) throw new Error(await errorText(r));
  const j = (await r.json()) as { models?: any[] };
  return (j.models ?? []).map((m) => ({
    name: String(m.name ?? m.model),
    size: Number(m.size ?? 0),
    params: String(m.details?.parameter_size ?? ""),
    quant: String(m.details?.quantization_level ?? ""),
    family: String(m.details?.family ?? ""),
  }));
}

/** Models currently resident in memory. Asked for on demand, never polled. */
export async function listLoaded(): Promise<Set<string>> {
  try {
    const r = await http(`${BASE}/api/ps`, { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return new Set();
    const j = (await r.json()) as { models?: any[] };
    return new Set((j.models ?? []).map((m) => String(m.name ?? m.model)));
  } catch {
    return new Set();
  }
}

async function errorText(r: Response): Promise<string> {
  try {
    const j = JSON.parse(await r.text());
    if (j?.error) return String(j.error);
  } catch {
    /* fall through */
  }
  return `Ollama returned HTTP ${r.status}.`;
}

async function* ndjson(r: Response): AsyncGenerator<any> {
  if (!r.body) return;
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line) yield JSON.parse(line);
      }
    }
    const tail = buf.trim();
    if (tail) yield JSON.parse(tail);
  } finally {
    reader.cancel().catch(() => {});
  }
}

export interface ChatChunk {
  message?: { content?: string; thinking?: string };
  done?: boolean;
  done_reason?: string;
  prompt_eval_count?: number;
  eval_count?: number;
  eval_duration?: number;
}

export interface GenOptions {
  /** Context window in tokens. Ollama silently drops the oldest messages beyond it. */
  num_ctx?: number;
  /** Max tokens to generate. -1 = no limit other than the context window. */
  num_predict?: number;
}

export async function* chatStream(
  model: string,
  messages: { role: string; content: string }[],
  signal: AbortSignal,
  options?: GenOptions,
): AsyncGenerator<ChatChunk> {
  const r = await http(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages, stream: true, ...(options ? { options } : {}) }),
    signal,
  });
  if (!r.ok) throw new Error(await errorText(r));
  for await (const c of ndjson(r)) {
    if (c.error) throw new Error(String(c.error));
    yield c as ChatChunk;
  }
}

export interface PullChunk {
  status?: string;
  total?: number;
  completed?: number;
}

export async function* pullStream(
  model: string,
  signal: AbortSignal,
): AsyncGenerator<PullChunk> {
  const r = await http(`${BASE}/api/pull`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, stream: true }),
    signal,
  });
  if (!r.ok) throw new Error(await errorText(r));
  for await (const c of ndjson(r)) {
    if (c.error) throw new Error(String(c.error));
    yield c as PullChunk;
  }
}
