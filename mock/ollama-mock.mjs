// Minimal stand-in for Ollama's HTTP API, for testing the UI without Ollama.
import http from "node:http";

const models = [
  { name: "llama3.2:3b", size: 2019393189, details: { parameter_size: "3.2B", quantization_level: "Q4_K_M", family: "llama" } },
  { name: "qwen2.5-coder:7b", size: 4683087332, details: { parameter_size: "7.6B", quantization_level: "Q4_K_M", family: "qwen2" } },
];
const loaded = new Set();
const reply = [
  "Here's a **quick** example in Python:\n\n",
  "```python\ndef fib(n: int) -> int:\n    a, b = 0, 1\n    for _ in range(n):\n        a, b = b, a + b\n    return a\n```\n\n",
  "It runs in linear time. A few notes:\n\n- Uses constant memory\n- Handles `n = 0`\n- See [the docs](https://docs.python.org) for more\n\n",
  "| n | fib(n) |\n|---|---|\n| 5 | 5 |\n| 10 | 55 |\n",
];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
};
let lastChat = null; // last /api/chat body, so tests can check what the app sent
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  const send = (o) => { res.writeHead(200, { ...cors, "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
  const body = await new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => r(d ? JSON.parse(d) : {})); });

  if (req.url === "/api/version") return send({ version: "0.9.0-mock" });
  if (req.url === "/api/tags") return send({ models });
  if (req.url === "/__last") return send(lastChat);
  if (req.url === "/api/ps") return send({ models: [...loaded].map((name) => ({ name })) });

  if (req.url === "/api/chat") {
    if (!models.find((m) => m.name === body.model)) {
      res.writeHead(404, { ...cors, "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: `model '${body.model}' not found` }));
    }
    res.writeHead(200, { ...cors, "Content-Type": "application/x-ndjson" });
    let closed = false; res.on("close", () => (closed = true));
    if (!loaded.has(body.model)) { await sleep(900); loaded.add(body.model); }
    lastChat = body;
    const last = body.messages[body.messages.length - 1].content;
    if (last.startsWith("Continue exactly where your previous reply stopped")) {
      res.write(JSON.stringify({ message: { role: "assistant", content: " And that is the rest of it." }, done: false }) + "\n");
      res.write(JSON.stringify({ done: true, done_reason: "stop", prompt_eval_count: 300, eval_count: 8, eval_duration: 2e8 }) + "\n");
      return res.end();
    }
    if (last.includes("FAIL")) { res.write(JSON.stringify({ error: "mock: something went wrong" }) + "\n"); return res.end(); }
    if (last.includes("THINK")) {
      for (const ch of ["Let me work ", "this out first."]) {
        res.write(JSON.stringify({ message: { role: "assistant", content: "", thinking: ch }, done: false }) + "\n");
        await sleep(40);
      }
    }
    // LENGTH: stop at the output limit. CUT: drop the connection with no final chunk.
    const parts = last.includes("LENGTH") || last.includes("CUT") ? reply.slice(0, 2) : reply;
    for (const part of parts) {
      for (const ch of part.match(/.{1,6}/gs)) {
        if (closed) return;
        res.write(JSON.stringify({ message: { role: "assistant", content: ch }, done: false }) + "\n");
        await sleep(last.includes("SLOW") ? 120 : 12);
      }
    }
    if (last.includes("CUT")) return res.destroy();
    const reason = last.includes("LENGTH") ? "length" : "stop";
    res.write(JSON.stringify({ done: true, done_reason: reason, prompt_eval_count: 120, eval_count: 140, eval_duration: 3.4e9 }) + "\n");
    return res.end();
  }

  if (req.url === "/api/pull") {
    res.writeHead(200, { ...cors, "Content-Type": "application/x-ndjson" });
    let closed = false; res.on("close", () => (closed = true));
    const w = (o) => res.write(JSON.stringify(o) + "\n");
    w({ status: "pulling manifest" });
    for (let i = 0; i <= 20; i++) {
      if (closed) return;
      w({ status: "pulling abc123", total: 1000, completed: i * 50 });
      w({ status: "pulling def456", total: 100, completed: i * 5 });
      await sleep(80);
    }
    w({ status: "verifying sha256 digest" }); w({ status: "writing manifest" });
    models.push({ name: body.model, size: 1.1e9, details: { parameter_size: "1.2B", quantization_level: "Q4_0", family: "mock" } });
    w({ status: "success" });
    return res.end();
  }
  res.writeHead(404, cors); res.end("{}");
}).listen(11434, "127.0.0.1", () => console.log("mock ollama on 11434"));
