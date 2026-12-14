import { memo, useMemo } from "react";
import type { Msg } from "../lib/types";
import { statusOf } from "../lib/types";
import { renderMarkdown } from "../lib/markdown";
import { Lamp, Spinner } from "./Icons";

export const MessageView = memo(function MessageView(props: {
  m: Msg;
  loaded: boolean;
  fresh: boolean;
  canAct: boolean;
  onRetry: () => void;
  onContinue: () => void;
}) {
  const { m, loaded, fresh, canAct, onRetry, onContinue } = props;
  const html = useMemo(
    () => (m.role === "assistant" ? renderMarkdown(m.content) : ""),
    [m.role, m.content],
  );

  if (m.role === "user") {
    return (
      <article className={fresh ? "msg user enter" : "msg user"}>
        <div className="bubble">{m.content}</div>
      </article>
    );
  }

  const status = statusOf(m);
  const cutOff = status === "length" || status === "interrupted" || status === "stopped";

  return (
    <article className={fresh ? "msg bot enter" : "msg bot"}>
      <header className="tag">
        <Lamp on={loaded} />
        <span className="mono">{m.model}</span>
        {m.tps ? <span className="mono dim">{m.tps.toFixed(0)} tok/s</span> : null}
        {status === "stopped" && <span className="dim">Stopped</span>}
      </header>
      {m.thinking && (
        <details className="think">
          <summary>Reasoning</summary>
          <pre>{m.thinking}</pre>
        </details>
      )}
      {m.content && <div className="md" dangerouslySetInnerHTML={{ __html: html }} />}
      {status === "length" && (
        <p className="note">This reply is cut off: the model reached its output or context limit.</p>
      )}
      {status === "interrupted" && (
        <p className="note">{m.error ?? "This reply was not finished."}</p>
      )}
      {status === "error" && (
        <div className="fail" role="alert">
          <p>{m.error}</p>
          {canAct && <button type="button" className="btn" onClick={onRetry}>Try again</button>}
        </div>
      )}
      {canAct && cutOff && m.content && (
        <div className="actions">
          <button type="button" className="btn" onClick={onContinue}>Continue</button>
          {status === "interrupted" && (
            <button type="button" className="btn" onClick={onRetry}>Try again</button>
          )}
        </div>
      )}
    </article>
  );
});

export function StreamView(props: {
  model: string;
  text: string;
  phase: "waiting" | "thinking" | "streaming";
  loaded: boolean;
  continuing?: boolean;
}) {
  const html = useMemo(() => renderMarkdown(props.text), [props.text]);
  const label =
    props.phase === "thinking" ? "Thinking" :
    props.loaded ? "Waiting for the first token" : `Loading ${props.model} into memory`;
  return (
    <article className={props.continuing ? "msg bot cont" : "msg bot"}>
      {!props.continuing && (
        <header className="tag">
          <Lamp on={props.loaded || props.phase === "streaming"} />
          <span className="mono">{props.model}</span>
        </header>
      )}
      {props.text && <div className="md" dangerouslySetInnerHTML={{ __html: html }} />}
      {props.phase !== "streaming" && (
        <div className="wait" role="status"><Spinner /> {label}</div>
      )}
    </article>
  );
}
