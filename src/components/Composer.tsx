import { useEffect, useRef, useState } from "react";
import { IconStop, IconUp } from "./Icons";

interface Props {
  model: string | null;
  disabledReason: string | null;
  streaming: boolean;
  focusKey: string | null;
  onSend: (text: string) => void;
  onStop: () => void;
}

export function Composer({ model, disabledReason, streaming, focusKey, onSend, onStop }: Props) {
  const [text, setText] = useState("");
  const ta = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { ta.current?.focus(); }, [focusKey]);

  const fit = () => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 200) + "px";
  };
  useEffect(fit, [text]);

  const send = () => {
    const t = text.trim();
    if (!t || streaming || disabledReason) return;
    onSend(t);
    setText("");
  };

  return (
    <div className="composer">
      <textarea
        ref={ta}
        rows={1}
        value={text}
        disabled={!!disabledReason}
        placeholder={disabledReason ?? (model ? `Message ${model}` : "Message")}
        aria-label="Message"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
      />
      {streaming ? (
        <button type="button" className="send stop" onClick={onStop} aria-label="Stop generating" title="Stop">
          <IconStop />
        </button>
      ) : (
        <button
          type="button"
          className="send"
          onClick={send}
          disabled={!text.trim() || !!disabledReason}
          aria-label="Send message"
          title="Send (Enter)"
        >
          <IconUp />
        </button>
      )}
    </div>
  );
}
