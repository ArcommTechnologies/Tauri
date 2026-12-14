import { useEffect, useMemo, useState } from "react";
import type { Conv } from "../lib/types";
import type { OllamaState } from "../lib/useOllama";
import { groupOf } from "../lib/format";
import { IconPlus, IconTrash, Spinner } from "./Icons";

interface Props {
  convs: Conv[];
  activeId: string | null;
  ollama: OllamaState & { retry: () => void };
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
}

export function Sidebar({ convs, activeId, ollama, onSelect, onNew, onDelete }: Props) {
  const [confirm, setConfirm] = useState<string | null>(null);

  // A pending delete confirmation expires on its own.
  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(null), 3000);
    return () => clearTimeout(t);
  }, [confirm]);

  const groups = useMemo(() => {
    const sorted = [...convs].sort((a, b) => b.updatedAt - a.updatedAt);
    const out: { label: string; items: Conv[] }[] = [];
    for (const c of sorted) {
      const label = groupOf(c.updatedAt);
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(c);
      else out.push({ label, items: [c] });
    }
    return out;
  }, [convs]);

  return (
    <aside className="side" aria-label="Conversations">
      <div className="side-inner">
        <div className="brand">
          <img className="brand-mark" src="/bench-logo.svg" alt="" width={24} height={24} />
          <span>Bench</span>
        </div>
        <button type="button" className="new" onClick={onNew}>
          <IconPlus /> New chat
        </button>

        <nav className="history">
          {groups.length === 0 && (
            <p className="history-empty">Conversations you start are saved on this PC.</p>
          )}
          {groups.map((g) => (
            <section key={g.label}>
              <h2 className="group">{g.label}</h2>
              {g.items.map((c) => (
                <div key={c.id} className={c.id === activeId ? "row active" : "row"}>
                  <button
                    type="button"
                    className="row-main"
                    onClick={() => onSelect(c.id)}
                    aria-current={c.id === activeId ? "true" : undefined}
                    title={c.title}
                  >
                    {c.title}
                  </button>
                  {confirm === c.id ? (
                    <button
                      type="button"
                      className="row-confirm"
                      onClick={() => { setConfirm(null); onDelete(c.id); }}
                    >
                      Delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="row-x"
                      aria-label={`Delete ${c.title}`}
                      onClick={() => setConfirm(c.id)}
                    >
                      <IconTrash />
                    </button>
                  )}
                </div>
              ))}
            </section>
          ))}
        </nav>

        <Status ollama={ollama} />
      </div>
    </aside>
  );
}

function Status({ ollama }: { ollama: Props["ollama"] }) {
  const { phase, version, retry } = ollama;
  const label =
    phase === "ready" ? `Ollama ${version}` :
    phase === "checking" ? "Looking for Ollama" :
    phase === "starting" ? "Starting Ollama" :
    phase === "missing" ? "Ollama not installed" : "Ollama unreachable";
  return (
    <div className="status" role="status">
      {phase === "checking" || phase === "starting" ? (
        <Spinner />
      ) : (
        <span className={`ring ${phase}`} aria-hidden />
      )}
      <span className="status-text">{label}</span>
      {(phase === "error" || phase === "missing") && (
        <button type="button" className="link" onClick={retry}>Retry</button>
      )}
    </div>
  );
}
