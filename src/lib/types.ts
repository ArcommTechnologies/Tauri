export type Role = "user" | "assistant";

export interface Msg {
  id: string;
  role: Role;
  content: string;
  ts: number;
  model?: string;
  tps?: number;
  error?: string;
  stopped?: boolean;
}

export interface Conv {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  model: string | null;
  messages: Msg[];
}

export interface Settings {
  model: string | null;
  sidebar: boolean;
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
}
