export type Role = "user" | "assistant";

/**
 * How a reply ended. A missing status means "complete" so conversations saved before
 * this field existed keep working (see statusOf).
 */
export type MsgStatus = "complete" | "length" | "interrupted" | "error" | "stopped";

export interface Msg {
  id: string;
  role: Role;
  content: string;
  ts: number;
  model?: string;
  tps?: number;
  error?: string;
  stopped?: boolean;
  status?: MsgStatus;
  /** Ollama's done_reason from the final chunk ("stop", "length", ...). */
  doneReason?: string;
  /** Reasoning text from thinking models. Shown on demand, never sent back to the model. */
  thinking?: string;
  /** Tokens Ollama reported for the last request (prompt + reply). May under-count when its prompt cache is reused. */
  ctxUsed?: number;
}

/** A reply that was streaming when the app last saved. Recovered as an interrupted message on next start. */
export interface Draft {
  content: string;
  thinking?: string;
  model: string;
  ts: number;
  /** Set when the draft extends an existing message (the Continue action). */
  resumeId?: string;
}

export function statusOf(m: Msg): MsgStatus {
  if (m.status) return m.status;
  if (m.error) return "error";
  if (m.stopped) return "stopped";
  return "complete";
}

export interface Conv {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  model: string | null;
  messages: Msg[];
  draft?: Draft;
}

export interface Settings {
  model: string | null;
  sidebar: boolean;
  /** Per-model context size (num_ctx) chosen by the user. Absent = the default from gen.ts. */
  ctx?: Record<string, number>;
}

export interface PersistedState {
  version: 1;
  conversations: Conv[];
  activeId: string | null;
  settings: Settings;
}

export interface ModelInfo {
  name: string;
  size: number;
  params: string;
  quant: string;
  family: string;
}

export interface PullState {
  name: string;
  status: string;
  completed: number;
  total: number;
  error?: string;
}

export interface StreamState {
  convId: string;
  model: string;
  text: string;
  phase: "waiting" | "thinking" | "streaming";
  /** True while extending an existing reply (Continue). */
  continuing?: boolean;
}
