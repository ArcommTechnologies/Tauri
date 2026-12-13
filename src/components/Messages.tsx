import { memo, useMemo } from "react";
import type { Msg } from "../lib/types";
import { renderMarkdown } from "../lib/markdown";
import { Lamp, Spinner } from "./Icons";

export const MessageView = memo(function MessageView(props: {
  m: Msg;
  loaded: boolean;
  fresh: boolean;
  canRetry: boolean;
  onRetry: () => void;
}) {
  const { m, loaded, fresh, canRetry, onRetry } = props;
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

  return (
    <article className={fresh ? "msg bot enter" : "msg bot"}>
      <header className="tag">
        <Lamp on={loaded} />
        <span className="mono">{m.model}</span>
        {m.tps ? <span className="mono dim">{m.tps.toFixed(0)} tok/s</span> : null}
        {m.stopped && <span className="dim">Stopped</span>}
      </header>
      {m.content && <div className="md" dangerouslySetInnerHTML={{ __html: html }} />}
      {m.error && (
        <div className="fail" role="alert">
          <p>{m.error}</p>
          {canRetry && <button type="button" className="btn" onClick={onRetry}>Try again</button>}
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
}) {
  const html = useMemo(() => renderMarkdown(props.text), [props.text]);
  const label =
    props.phase === "thinking" ? "Thinking" :
    props.loaded ? "Waiting for the first token" : `Loading ${props.model} into memory`;
  return (
    <article className="msg bot">
      <header className="tag">
        <Lamp on={props.loaded || props.phase === "streaming"} />
        <span className="mono">{props.model}</span>
      </header>
      {props.text && <div className="md" dangerouslySetInnerHTML={{ __html: html }} />}
      {props.phase !== "streaming" && (
        <div className="wait" role="status"><Spinner /> {label}</div>
      )}
    </article>
  );
}
