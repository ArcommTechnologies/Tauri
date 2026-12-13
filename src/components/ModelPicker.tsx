import { useEffect, useRef, useState } from "react";
import type { ModelInfo, PullState } from "../lib/types";
import { formatBytes } from "../lib/format";
import { IconChevron, IconRefresh, Lamp, Spinner } from "./Icons";

interface Props {
  models: ModelInfo[];
  loaded: Set<string>;
  current: ModelInfo | null;
  open: boolean;
  setOpen: (v: boolean) => void;
  disabled: boolean;
  pull: PullState | null;
  refreshing: boolean;
  onSelect: (name: string) => void;
  onRefresh: () => void;
  onPull: (name: string) => void;
  onCancelPull: () => void;
}

export function ModelPicker(p: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [name, setName] = useState("");

  useEffect(() => {
    if (!p.open) return;
    const down = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) p.setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && p.setOpen(false);
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [p.open, p]);

  const pulling = !!p.pull && !p.pull.error && p.pull.status !== "success";
  const pct = p.pull && p.pull.total > 0 ? Math.min(100, Math.round((p.pull.completed / p.pull.total) * 100)) : null;

  const submit = () => {
    const n = name.trim();
    if (!n || pulling) return;
    p.onPull(n);
    setName("");
  };

  return (
    <div className="picker" ref={root}>
      <button
        type="button"
        className="picker-btn"
        onClick={() => p.setOpen(!p.open)}
        disabled={p.disabled}
        aria-haspopup="listbox"
        aria-expanded={p.open}
      >
        {p.current ? (
          <>
            <Lamp on={p.loaded.has(p.current.name)} />
            <span className="mono model-name">{p.current.name}</span>
            {p.current.params && <span className="mono dim">{p.current.params}</span>}
          </>
        ) : (
          <span>{p.disabled ? "Models" : "Choose a model"}</span>
        )}
        {pulling && (
          <span className="mono dim">pulling{pct !== null ? ` ${pct}%` : ""}</span>
        )}
        <IconChevron />
      </button>

      {p.open && (
        <div className="pop" role="dialog" aria-label="Models">
          <div className="pop-head">
            <span>Installed</span>
            <span className="pop-hint">Filled ring means loaded in memory</span>
            <button
              type="button"
              className="icon sm"
              onClick={p.onRefresh}
              aria-label="Refresh models"
              title="Refresh"
            >
              {p.refreshing ? <Spinner /> : <IconRefresh />}
            </button>
          </div>

          <div className="pop-list" role="listbox" aria-label="Installed models">
            {p.models.length === 0 && (
              <p className="pop-empty">No models installed yet. Pull one below.</p>
            )}
            {p.models.map((m) => (
              <button
                key={m.name}
                type="button"
                role="option"
                aria-selected={m.name === p.current?.name}
                className={m.name === p.current?.name ? "opt sel" : "opt"}
                onClick={() => { p.onSelect(m.name); p.setOpen(false); }}
              >
                <Lamp on={p.loaded.has(m.name)} />
                <span className="mono opt-name">{m.name}</span>
                <span className="mono opt-meta">
                  <span>{m.params || "-"}</span>
                  <span>{m.quant || "-"}</span>
                  <span>{formatBytes(m.size)}</span>
                </span>
              </button>
            ))}
          </div>

          <form
            className="pull"
            onSubmit={(e) => { e.preventDefault(); submit(); }}
          >
            <input
              className="mono"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="llama3.2:3b"
              aria-label="Model to download"
              spellCheck={false}
              autoComplete="off"
            />
            <button type="submit" className="btn" disabled={!name.trim() || pulling}>
              Download
            </button>
          </form>

          {p.pull && (
            <div className="pull-state" aria-live="polite">
              {p.pull.error ? (
                <p className="err">{p.pull.error}</p>
              ) : (
                <>
                  <div className="pull-line">
                    <span className="mono">{p.pull.name}</span>
                    <span className="dim">{p.pull.status}{pct !== null && pulling ? ` ${pct}%` : ""}</span>
                    {pulling && (
                      <button type="button" className="link" onClick={p.onCancelPull}>Cancel</button>
                    )}
                  </div>
                  <div className="bar" aria-hidden>
                    <div
                      className={pct === null && pulling ? "bar-fill indet" : "bar-fill"}
                      style={pct === null ? undefined : { transform: `scaleX(${pct / 100})` }}
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
