import { Marked, type Renderer, type Tokens } from "marked";
import DOMPurify from "dompurify";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import go from "highlight.js/lib/languages/go";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import powershell from "highlight.js/lib/languages/powershell";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";

const langs: Record<string, any> = {
  bash, c, cpp, csharp, css, diff, go, java, javascript, json, markdown,
  powershell, python, rust, sql, typescript, xml, yaml,
};
for (const [name, def] of Object.entries(langs)) hljs.registerLanguage(name, def);
const aliases: Record<string, string> = {
  js: "javascript", jsx: "javascript", ts: "typescript", tsx: "typescript",
  sh: "bash", shell: "bash", zsh: "bash", ps1: "powershell", py: "python",
  html: "xml", svg: "xml", yml: "yaml", rs: "rust", cs: "csharp", md: "markdown",
  "c++": "cpp", golang: "go",
};
for (const [alias, target] of Object.entries(aliases)) {
  hljs.registerAliases(alias, { languageName: target });
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const md = new Marked({ gfm: true });
md.use({
  renderer: {
    code({ text, lang }: Tokens.Code) {
      const l = (lang ?? "").trim().split(/\s+/)[0].toLowerCase();
      const known = l && hljs.getLanguage(l);
      const body = known
        ? hljs.highlight(text, { language: l, ignoreIllegals: true }).value
        : esc(text);
      return (
        `<div class="code"><div class="code-head"><span>${esc(l || "text")}</span>` +
        `<button type="button" class="copy" data-copy>Copy</button></div>` +
        `<pre><code class="hljs">${body}</code></pre></div>`
      );
    },
    link(this: Renderer, { href, tokens }: Tokens.Link) {
      return `<a href="${esc(href)}" data-ext>${this.parser.parseInline(tokens)}</a>`;
    },
  },
});

/** Model output is untrusted: always sanitise before it reaches the DOM. */
export function renderMarkdown(src: string): string {
  const html = md.parse(src, { async: false }) as string;
  return DOMPurify.sanitize(html, { FORBID_TAGS: ["style", "form", "input"] });
}
