import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Conv, ModelInfo, Msg, PullState, Settings, StreamState } from "./lib/types";
import { chatStream, listLoaded, listModels, pullStream } from "./lib/ollama";
import { loadState, saveState } from "./lib/store";
import { titleFrom, uid, sleep } from "./lib/format";
import { useOllama } from "./lib/useOllama";
import { Sidebar } from "./components/Sidebar";
import { ModelPicker } from "./components/ModelPicker";
import { MessageView, StreamView } from "./components/Messages";
import { Composer } from "./components/Composer";
import { Empty } from "./components/Empty";
import { IconPanel } from "./components/Icons";
import { openExternal } from "./lib/external";

const niceStatus = (s: string) =>
  s.startsWith("pulling ") && s !== "pulling manifest" ? "downloading" : s;

function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/error sending request|failed to fetch|networkerror|connection/i.test(m)) {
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

  const abortRef = useRef<AbortController | null>(null);
  const pullAbort = useRef<AbortController | null>(null);
  const freshIds = useRef(new Set<string>());
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  // ---------- persistence ----------
  useEffect(() => {
    void loadState().then((s) => {
      if (s) {
        setConvs(s.conversations);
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
    async (convId: string, model: string, history: Msg[]) => {
      const ac = new AbortController();
      abortRef.current = ac;
      stick.current = true;
      setStreaming({ convId, model, text: "", phase: "waiting" });

      let acc = "";
      let raf = 0;
      let tps: number | undefined;
      let error: string | undefined;
      let stopped = false;
      let thinking = false;
      // Tokens are batched to one render per frame so the UI stays responsive.
      const flush = () => {
        raf = 0;
        setStreaming((s) => (s && s.convId === convId ? { ...s, text: acc, phase: "streaming" } : s));
      };

      try {
        const payload = history
          .filter((m) => m.content)
          .map((m) => ({ role: m.role, content: m.content }));
        for await (const c of chatStream(model, payload, ac.signal)) {
          const t = c.message?.content;
          if (t) {
            acc += t;
            if (!raf) raf = requestAnimationFrame(flush);
          } else if (c.message?.thinking && !acc && !thinking) {
            thinking = true;
            setStreaming((s) => (s ? { ...s, phase: "thinking" } : s));
          }
          if (c.done && c.eval_count && c.eval_duration) {
            tps = c.eval_count / (c.eval_duration / 1e9);
          }
        }
      } catch (e) {
        if (ac.signal.aborted) stopped = true;
        else error = friendly(e);
      }
      if (raf) cancelAnimationFrame(raf);

      const bot: Msg | null =
        acc || error
          ? { id: uid(), role: "assistant", content: acc, ts: Date.now(), model, tps, error, stopped: stopped || undefined }
          : null;
      updateConv(convId, (c) => ({
        ...c,
        updatedAt: Date.now(),
        messages: bot ? [...c.messages, bot] : c.messages,
      }));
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
    if (last?.role !== "assistant" || !last.error) return;
    const history = active.messages.slice(0, -1);
    updateConv(active.id, (c) => ({ ...c, messages: history }));
    void runChat(active.id, current.name, history);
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
          <div className="col">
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
                    canRetry={i === lastIdx && !streaming}
                    onRetry={retry}
                  />
                ))}
                {showStream && (
                  <StreamView
                    model={streaming.model}
                    text={streaming.text}
                    phase={streaming.phase}
                    loaded={loaded.has(streaming.model)}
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
