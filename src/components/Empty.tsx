import { openUrl } from "@tauri-apps/plugin-opener";
import type { ModelInfo } from "../lib/types";
import type { OllamaState } from "../lib/useOllama";
import { formatBytes } from "../lib/format";
import { isTauri } from "../lib/ollama";
import { Lamp, Spinner } from "./Icons";

interface Props {
  ollama: OllamaState & { retry: () => void };
  current: ModelInfo | null;
  loaded: boolean;
  modelCount: number;
  onOpenPicker: () => void;
}

const DOWNLOAD = "https://ollama.com/download";

export function Empty({ ollama, current, loaded, modelCount, onOpenPicker }: Props) {
  const open = () => (isTauri ? openUrl(DOWNLOAD) : window.open(DOWNLOAD, "_blank"));

  if (ollama.phase === "checking" || ollama.phase === "starting") {
    return (
      <section className="empty">
        <img className="empty-mark" src="/bench-logo.svg" alt="" width={48} height={48} />
        <h1 className="mono display">{ollama.phase === "starting" ? "Starting Ollama" : "Looking for Ollama"}</h1>
        <p className="lede"><Spinner /> This usually takes a few seconds.</p>
      </section>
    );
  }

  if (ollama.phase === "missing") {
    return (
      <section className="empty">
        <img className="empty-mark" src="/bench-logo.svg" alt="" width={48} height={48} />
        <h1 className="display">Ollama isn't installed</h1>
        <p className="lede">
          Bench runs your models through Ollama. Install it, then come back and press Check again.
          Models you download are stored on this PC.
        </p>
        <div className="actions">
          <button type="button" className="btn primary" onClick={open}>Download Ollama</button>
          <button type="button" className="btn" onClick={ollama.retry}>Check again</button>
        </div>
      </section>
    );
  }

  if (ollama.phase === "error") {
    return (
      <section className="empty">
        <h1 className="display">Can't reach Ollama</h1>
        <p className="lede">{ollama.message}</p>
        <div className="actions">
          <button type="button" className="btn primary" onClick={ollama.retry}>Try again</button>
        </div>
      </section>
    );
  }

  if (!current || modelCount === 0) {
    return (
      <section className="empty">
        <h1 className="display">No models on this PC yet</h1>
        <p className="lede">
          Download one to begin. Smaller models such as llama3.2:3b answer quickly on most machines.
        </p>
        <div className="actions">
          <button type="button" className="btn primary" onClick={onOpenPicker}>Download a model</button>
        </div>
      </section>
    );
  }

  return (
    <section className="empty">
      <h1 className="mono display">{current.name}</h1>
      <dl className="spec">
        <dt>Parameters</dt><dd className="mono">{current.params || "unknown"}</dd>
        <dt>Quantization</dt><dd className="mono">{current.quant || "unknown"}</dd>
        <dt>On disk</dt><dd className="mono">{formatBytes(current.size)}</dd>
        <dt>Memory</dt>
        <dd className="mono mem"><Lamp on={loaded} />{loaded ? "Loaded" : "Not loaded"}</dd>
      </dl>
      {!loaded && <p className="lede">The first reply loads it into memory, which can take a few seconds.</p>}
    </section>
  );
}
