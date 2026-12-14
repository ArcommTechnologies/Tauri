import { CTX_CHOICES, ctxLabel } from "../lib/gen";

/** Context size for the selected model, plus a notice when the chat is close to filling it. */
export function CtxBar(props: { size: number; used: number; onChange: (n: number) => void }) {
  const { size, used, onChange } = props;
  const choices = CTX_CHOICES.includes(size) ? CTX_CHOICES : [...CTX_CHOICES, size].sort((a, b) => a - b);
  const near = used >= size * 0.85;
  return (
    <div className="ctxbar">
      {near && (
        <span className="ctxwarn" role="status">
          This chat is at about {used.toLocaleString()} of {size.toLocaleString()} tokens. Once it is full,
          Ollama drops the oldest messages. Raise the context size or start a new chat.
        </span>
      )}
      <label className="ctxsel" title="Changing this makes Ollama reload the model on the next message">
        <span>Context</span>
        <select value={size} onChange={(e) => onChange(Number(e.target.value))} aria-label="Context size in tokens">
          {choices.map((n) => (
            <option key={n} value={n}>{ctxLabel(n)}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
