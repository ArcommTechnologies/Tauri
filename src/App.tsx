import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Conv, Draft, ModelInfo, Msg, MsgStatus, PullState, Settings, StreamState } from "./lib/types";
import { statusOf } from "./lib/types";
import { CONTINUE_PROMPT, INTERRUPTED_TEXT, NUM_PREDICT, ctxFor, estimateTokens } from "./lib/gen";
import { chatStream, listLoaded, listModels, pullStream } from "./lib/ollama";
import { loadState, saveState } from "./lib/store";
import { titleFrom, uid, sleep } from "./lib/format";
import { useOllama } from "./lib/useOllama";
import { Sidebar } from "./components/Sidebar";
import { ModelPicker } from "./components/ModelPicker";
import { MessageView, StreamView } from "./components/Messages";
import { Composer } from "./components/Composer";
import { CtxBar } from "./components/CtxBar";
import { Empty } from "./components/Empty";
import { IconPanel } from "./components/Icons";
import { openExternal } from "./lib/external";

const niceStatus = (s: string) =>
  s.startsWith("pulling ") && s !== "pulling manifest" ? "downloading" : s;

/** How often a streaming reply is written to the saved state. */
const DRAFT_MS = 3000;
/** Reasoning text kept per message (it can be very long). */
const THINK_KEEP = 20000;

/** Turns a draft left by a closed app into an interrupted message the user can continue. */
function recoverDraft(c: Conv): Conv {
  const d = c.draft;
  if (!d) return c;
  const rest: Conv = { ...c };
  delete rest.draft;
  if (!d.content) return rest;
  const error = "Bench was closed before this reply was finished.";
  if (d.resumeId && rest.messages.some((m) => m.id === d.resumeId)) {
    rest.messages = rest.messages.map((m) =>
      m.id === d.resumeId
        ? { ...m, content: d.content, thinking: d.thinking ?? m.thinking, status: "interrupted", error }
        : m,
    );
  } else {
    rest.messages = [
      ...rest.messages,
      { id: uid(), role: "assistant", content: d.content, thinking: d.thinking, ts: d.ts, model: d.model, status: "interrupted", error },
    ];
  }
  return rest;
}

function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  // Transport failures differ by engine (Chromium: "network error", the Tauri HTTP plugin: "error
  // decoding response body", ...). Ollama's own errors never match these and pass through unchanged.
  if (/error sending request|failed to fetch|network ?error|connection|decoding response body|error reading|incomplete|terminated|socket|reset by peer|unexpected eof/i.test(m)) {
    return "Lost the connection to Ollama. Check that it's still running, then try again.";
  }
  return m;
}

export default function App() {
  const ollama = useOllama();
  const [ready, setReady] = useState(false);
  const [convs, setConvs] = useState<Conv[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>({ model: null, sidebar: true });
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [loaded, setLoaded] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [streaming, setStreaming] = useState<StreamState | null>(null);
  const [pull, setPull] = useState<PullState | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const abortRef = useRef<AbortController | null>(null);
  const pullAbort = useRef<AbortController | null>(null);
  const freshIds = useRef(new Set<string>());
  const scrollRef = useRef<HTMLDivElement>(null);
  const colRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  // ---------- persistence ----------
  useEffect(() => {
    void loadState().then((s) => {
      if (s) {
        setConvs(s.conversations.map(recoverDraft));
        setActiveId(s.conversations.some((c) => c.id === s.activeId) ? s.activeId : null);
        setSettings(s.settings);
      }
      setReady(true);
    });
  }, []);

  // Saves happen on send, finish, delete and selection: never per streamed token.
  useEffect(() => {
    if (!ready) return;
    void saveState({ version: 1, conversations: convs, activeId, settings });
  }, [ready, convs, activeId, settings]);

  // ---------- models ----------
  const refreshLoaded = useCallback(async () => setLoaded(await listLoaded()), []);

  const refreshModels = useCallback(async () => {
    setRefreshing(true);
    try {
      const [m, l] = await Promise.all([listModels(), listLoaded()]);
      setModels(m);
      setLoaded(l);
    } catch {
      /* the status line already reports an unreachable server */
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (ollama.phase === "ready") void refreshModels();
  }, [ollama.phase, refreshModels]);

  useEffect(() => {
    if (pickerOpen && ollama.phase === "ready") void refreshLoaded();
  }, [pickerOpen, ollama.phase, refreshLoaded]);

  const active = useMemo(() => convs.find((c) => c.id === activeId) ?? null, [convs, activeId]);
  const wanted = active?.model ?? settings.model;
  const current = useMemo(
    () => models.find((m) => m.name === wanted) ?? models[0] ?? null,
    [models, wanted],
  );

  const updateConv = useCallback((id: string, fn: (c: Conv) => Conv) => {
    setConvs((prev) => prev.map((c) => (c.id === id ? fn(c) : c)));
  }, []);

  const selectModel = (name: string) => {
    setSettings((s) => ({ ...s, model: name }));
    if (active) updateConv(active.id, (c) => ({ ...c, model: name }));
    void refreshLoaded();
  };

  // ---------- chat ----------
  const runChat = useCallback(
    async (
      convId: string,
      model: string,
      history: Msg[],
      resume?: { id: string; content: string; thinking: string },
    ) => {
      const ac = new AbortController();
      abortRef.current = ac;
      stick.current = true;
      setStreaming({ convId, model, text: "", phase: "waiting", continuing: !!resume });

      const base = resume?.content ?? "";
      const baseThink = resume?.thinking ?? "";
      let acc = "";
      let think = "";
      let raf = 0;
      let tps: number | undefined;
      let error: string | undefined;
      let stopped = false;
      let thinking = false;
      let sawDone = false;
      let doneReason: string | undefined;
      let ctxUsed: number | undefined;
      let lastDraft = 0;
      // Tokens are batched to one render per frame so the UI stays responsive.
      const flush = () => {
        raf = 0;
        setStreaming((s) => (s && s.convId === convId ? { ...s, text: acc, phase: "streaming" } : s));
      };
      // The partial reply is written to the saved state every few seconds, so closing the
      // app mid-stream loses at most that interval (recoverDraft turns it into a message).
      const saveDraft = () => {
        const now = Date.now();
        if (now - lastDraft < DRAFT_MS) return;
        lastDraft = now;
        const draft: Draft = {
          content: base + acc,
          thinking: baseThink + think || undefined,
          model,
          ts: now,
          resumeId: resume?.id,
        };
        updateConv(convId, (c) => ({ ...c, draft }));
      };

      try {
        const payload = history
          .filter((m) => m.content)
          .map((m) => ({ role: m.role, content: m.content }));
        if (resume) payload.push({ role: "user", content: CONTINUE_PROMPT });
        const options = { num_ctx: ctxFor(model, settingsRef.current.ctx), num_predict: NUM_PREDICT };
        for await (const c of chatStream(model, payload, ac.signal, options)) {
          const t = c.message?.content;
          if (t) {
            acc += t;
            if (!raf) raf = requestAnimationFrame(flush);
            saveDraft();
          } else if (c.message?.thinking) {
            think += c.message.thinking;
            if (!acc && !thinking) {
              thinking = true;
              setStreaming((s) => (s ? { ...s, phase: "thinking" } : s));
            }
          }
          if (c.done) {
            sawDone = true;
            doneReason = c.done_reason;
            if (c.eval_count && c.eval_duration) tps = c.eval_count / (c.eval_duration / 1e9);
            if (c.prompt_eval_count || c.eval_count) {
              ctxUsed = (c.prompt_eval_count ?? 0) + (c.eval_count ?? 0);
            }
          }
        }
      } catch (e) {
        if (ac.signal.aborted) stopped = true;
        else error = friendly(e);
      }
      if (raf) cancelAnimationFrame(raf);

      // Decide how the reply really ended. A stream that stops without a final `done`
      // chunk is never a normal completion.
      const content = base + acc;
      let status: MsgStatus;
      if (stopped) {
        status = "stopped";
      } else if (error) {
        status = content ? "interrupted" : "error";
      } else if (!sawDone) {
        status = content ? "interrupted" : "error";
        error = INTERRUPTED_TEXT;
      } else if (doneReason === "length") {
        status = "length";
      } else if (!content.trim()) {
        status = "error";
        error = think
          ? "The model only produced reasoning and no answer. Try again, or raise the context size."
          : "The model returned an empty reply.";
      } else {
        status = "complete";
      }

      const fields: Partial<Msg> = {
        content,
        thinking: (baseThink + think).slice(0, THINK_KEEP) || undefined,
        model,
        tps,
        status,
        doneReason,
        ctxUsed,
        error: status === "complete" || status === "length" || status === "stopped" ? undefined : error,
        stopped: status === "stopped" ? true : undefined,
      };
      const botId = uid();
      const saveReply = !(stopped && !acc);
      updateConv(convId, (c) => {
        const next: Conv = { ...c, updatedAt: Date.now() };
        delete next.draft;
        if (!saveReply) return next;
        next.messages = resume
          ? c.messages.map((m) => (m.id === resume.id ? { ...m, ...fields } : m))
          : [...c.messages, { id: botId, role: "assistant", ts: Date.now(), ...fields } as Msg];
        return next;
      });
      setStreaming(null);
      abortRef.current = null;
      void refreshLoaded();
    },
    [updateConv, refreshLoaded],
  );

  const send = (text: string) => {
    if (!current || streaming) return;
    const model = current.name;
    const now = Date.now();
    const userMsg: Msg = { id: uid(), role: "user", content: text, ts: now };
    freshIds.current.add(userMsg.id);

    let convId: string;
    let history: Msg[];
    if (active) {
      convId = active.id;
      history = [...active.messages, userMsg];
      updateConv(convId, (c) => ({ ...c, model, updatedAt: now, messages: history }));
    } else {
      const c: Conv = { id: uid(), title: titleFrom(text), createdAt: now, updatedAt: now, model, messages: [userMsg] };
      convId = c.id;
      history = c.messages;
      setConvs((p) => [c, ...p]);
      setActiveId(c.id);
    }
    void runChat(convId, model, history);
  };

  const retry = () => {
    if (!active || !current || streaming) return;
    const last = active.messages[active.messages.length - 1];
    const st = last ? statusOf(last) : "complete";
    if (last?.role !== "assistant" || (st !== "error" && st !== "interrupted")) return;
    const history = active.messages.slice(0, -1);
    updateConv(active.id, (c) => ({ ...c, messages: history }));
    void runChat(active.id, current.name, history);
  };

  // Extends the last reply (cut off by a limit, a lost connection, or Stop) instead of starting over.
  const continueReply = () => {
    if (!active || !current || streaming) return;
    const last = active.messages[active.messages.length - 1];
    if (last?.role !== "assistant" || !last.content) return;
    const st = statusOf(last);
    if (st === "complete" || st === "error") return;
    const model = last.model && models.some((m) => m.name === last.model) ? last.model : current.name;
    void runChat(active.id, model, active.messages, {
      id: last.id,
      content: last.content,
      thinking: last.thinking ?? "",
    });
  };

  const setCtx = (n: number) => {
    const name = current?.name;
    if (name) setSettings((s) => ({ ...s, ctx: { ...s.ctx, [name]: n } }));
  };

  const stop = () => abortRef.current?.abort();

  const newChat = () => {
    freshIds.current.clear();
    setActiveId(null);
  };
  const selectConv = (id: string) => {
    freshIds.current.clear();
    stick.current = true;
    setActiveId(id);
  };
  const deleteConv = (id: string) => {
    if (streaming?.convId === id) abortRef.current?.abort();
    setConvs((p) => p.filter((c) => c.id !== id));
    if (activeId === id) setActiveId(null);
  };

  // ---------- model downloads ----------
  const pullModel = async (name: string) => {
    const ac = new AbortController();
    pullAbort.current = ac;
    setPull({ name, status: "starting", completed: 0, total: 0 });
    const layers = new Map<string, { t: number; c: number }>();
    let lastPaint = 0;
    try {
      for await (const c of pullStream(name, ac.signal)) {
        const status = c.status ?? "";
        if (c.total) layers.set(status, { t: c.total, c: c.completed ?? 0 });
        const now = performance.now();
        if (now - lastPaint < 120 && !/^(success|verifying|writing)/.test(status)) continue;
        lastPaint = now;
        let total = 0, done = 0;
        layers.forEach((l) => { total += l.t; done += l.c; });
        setPull({ name, status: niceStatus(status), completed: done, total });
      }
      await refreshModels();
      setSettings((s) => (s.model ? s : { ...s, model: name }));
      setPull({ name, status: "success", completed: 1, total: 1 });
      await sleep(1800);
      setPull((p) => (p && p.status === "success" ? null : p));
    } catch (e) {
      if (ac.signal.aborted) setPull(null);
      else setPull({ name, status: "", completed: 0, total: 0, error: friendly(e) });
    } finally {
      pullAbort.current = null;
    }
  };

  // ---------- scrolling ----------
  const onScroll = () => {
    const el = scrollRef.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [active?.messages.length, streaming?.text, streaming?.phase, activeId]);

  // Messages use content-visibility, so a new one is first laid out at a placeholder height and
  // grows when it is rendered. Re-pin to the bottom on any size change while the user is at the bottom.
  useEffect(() => {
    const col = colRef.current;
    const el = scrollRef.current;
    if (!ready || !col || !el) return;
    const ro = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(col);
    return () => ro.disconnect();
  }, [ready]);

  // Copy buttons and links inside rendered markdown are handled by delegation.
  const onContentClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    const copy = t.closest<HTMLButtonElement>("[data-copy]");
    if (copy) {
      const code = copy.closest(".code")?.querySelector("pre")?.textContent ?? "";
      void copyText(code).then(() => {
        copy.textContent = "Copied";
        setTimeout(() => { copy.textContent = "Copy"; }, 1200);
      });
      return;
    }
    const a = t.closest<HTMLAnchorElement>("a[data-ext]");
    if (a) {
      e.preventDefault();
      openExternal(a.getAttribute("href") ?? "");
    }
  };

  if (!ready) return <div className="app" />;

  const ollamaReady = ollama.phase === "ready";
  const disabledReason = !ollamaReady
    ? "Waiting for Ollama"
    : !current
      ? "Download a model to start chatting"
      : null;
  const lastIdx = active ? active.messages.length - 1 : -1;
  const ctxSize = current ? ctxFor(current.name, settings.ctx) : 0;
  const lastCtx = active ? [...active.messages].reverse().find((m) => m.ctxUsed)?.ctxUsed ?? 0 : 0;
  const chars = active ? active.messages.reduce((n, m) => n + m.content.length, 0) : 0;
  const ctxUsed = Math.max(lastCtx, estimateTokens(chars));
  const showStream = streaming && active && streaming.convId === active.id;

  return (
    <div className="app" data-side={settings.sidebar ? "open" : "closed"}>
      <Sidebar
        convs={convs}
        activeId={activeId}
        ollama={ollama}
        onSelect={selectConv}
        onNew={newChat}
        onDelete={deleteConv}
      />

      <main className="main">
        <header className="top">
          <button
            type="button"
            className="icon"
            aria-label={settings.sidebar ? "Hide sidebar" : "Show sidebar"}
            aria-pressed={settings.sidebar}
            onClick={() => setSettings((s) => ({ ...s, sidebar: !s.sidebar }))}
          >
            <IconPanel />
          </button>
          <ModelPicker
            models={models}
            loaded={loaded}
            current={current}
            open={pickerOpen}
            setOpen={setPickerOpen}
            disabled={!ollamaReady}
            pull={pull}
            refreshing={refreshing}
            onSelect={selectModel}
            onRefresh={() => void refreshModels()}
            onPull={(n) => void pullModel(n)}
            onCancelPull={() => pullAbort.current?.abort()}
          />
        </header>

        <div className="scroll" ref={scrollRef} onScroll={onScroll} onClick={onContentClick}>
          <div className="col" ref={colRef}>
            {!active ? (
              <Empty
                ollama={ollama}
                current={current}
                loaded={current ? loaded.has(current.name) : false}
                modelCount={models.length}
                onOpenPicker={() => setPickerOpen(true)}
              />
            ) : (
              <>
                {active.messages.map((m, i) => (
                  <MessageView
                    key={m.id}
                    m={m}
                    loaded={!!m.model && loaded.has(m.model)}
                    fresh={freshIds.current.has(m.id)}
                    canAct={i === lastIdx && !streaming}
                    onRetry={retry}
                    onContinue={continueReply}
                  />
                ))}
                {showStream && (
                  <StreamView
                    model={streaming.model}
                    text={streaming.text}
                    phase={streaming.phase}
                    loaded={loaded.has(streaming.model)}
                    continuing={streaming.continuing}
                  />
                )}
              </>
            )}
          </div>
        </div>

        <div className="dock">
          <Composer
            model={current?.name ?? null}
            disabledReason={disabledReason}
            streaming={!!streaming}
            focusKey={activeId ?? "new"}
            onSend={send}
            onStop={stop}
          />
          {current && <CtxBar size={ctxSize} used={ctxUsed} onChange={setCtx} />}
        </div>
      </main>
    </div>
  );
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}
