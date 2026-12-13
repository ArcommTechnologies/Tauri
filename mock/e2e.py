from playwright.sync_api import sync_playwright
import json, sys

URL = "http://localhost:4173"
results = []
def check(name, ok, extra=""):
    results.append((name, ok)); print(("PASS " if ok else "FAIL ") + name, extra)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1120, "height": 760})
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    pg.goto(URL)
    pg.wait_for_selector(".display.mono")
    check("empty state shows model spec", "llama3.2:3b" in pg.inner_text(".display") and "Q4_K_M" in pg.inner_text(".spec"))
    check("status ready", "Ollama 0.9.0-mock" in pg.inner_text(".status"))
    pg.screenshot(path="shots/1-empty.png")

    # picker
    pg.click(".picker-btn"); pg.wait_for_selector(".pop")
    check("picker lists both models", pg.locator(".opt").count() == 2)
    pg.screenshot(path="shots/2-picker.png")
    pg.click(".opt >> nth=1")
    check("switching model updates header", "qwen2.5-coder:7b" in pg.inner_text(".picker-btn"))
    check("placeholder follows model", "qwen2.5-coder:7b" in (pg.get_attribute(".composer textarea", "placeholder") or ""))

    # send + stream
    pg.fill(".composer textarea", "write fib")
    pg.keyboard.press("Enter")
    pg.wait_for_selector(".wait")
    check("loading indicator while model loads", "into memory" in pg.inner_text(".wait"))
    pg.wait_for_selector(".msg.bot .md", timeout=5000)
    pg.wait_for_selector(".send:not(.stop)", timeout=15000)
    check("code block + copy button", pg.locator(".code .copy").count() == 1)
    check("syntax highlighted", pg.locator(".code .hljs-keyword").count() > 0)
    check("table rendered", pg.locator(".md table").count() == 1)
    check("tok/s shown", "tok/s" in pg.inner_text(".msg.bot .tag"))
    check("sidebar has conversation", pg.locator(".row").count() == 1)
    pg.screenshot(path="shots/3-chat.png")

    # copy
    ctx.grant_permissions(["clipboard-read", "clipboard-write"])
    pg.click(".code .copy")
    check("copy button feedback", pg.inner_text(".code .copy") == "Copied")
    clip = pg.evaluate("navigator.clipboard.readText()")
    check("clipboard has code", "def fib" in clip)

    # shift+enter newline
    pg.fill(".composer textarea", "line1")
    pg.keyboard.press("Shift+Enter"); pg.keyboard.type("line2")
    check("shift+enter makes newline", pg.input_value(".composer textarea") == "line1\nline2")
    pg.fill(".composer textarea", "")

    # stop
    pg.fill(".composer textarea", "SLOW please"); pg.keyboard.press("Enter")
    pg.wait_for_selector(".msg.bot >> nth=1 >> .md", timeout=5000)
    pg.click(".send.stop")
    pg.wait_for_selector(".send:not(.stop)")
    check("stop keeps partial reply and marks it", "Stopped" in pg.inner_text(".msg.bot >> nth=1"))

    # error + retry
    pg.fill(".composer textarea", "FAIL now"); pg.keyboard.press("Enter")
    pg.wait_for_selector(".fail")
    check("error shown inline with retry", "something went wrong" in pg.inner_text(".fail") and pg.locator(".fail .btn").count() == 1)
    pg.screenshot(path="shots/4-error.png")

    # new chat keeps the old one
    pg.click(".new")
    pg.wait_for_selector(".display.mono")
    check("new chat shows empty state, old chat kept", pg.locator(".row").count() == 1)
    check("model choice survived new chat", "qwen2.5-coder:7b" in pg.inner_text(".display"))

    # pull
    pg.click(".picker-btn"); pg.fill(".pull input", "tiny:1b"); pg.click(".pull .btn")
    pg.wait_for_selector(".pull-state .bar")
    pg.wait_for_timeout(500)
    pg.screenshot(path="shots/5-pull.png")
    check("pull progress visible", "%" in pg.inner_text(".pull-state"))
    pg.wait_for_function("document.querySelectorAll('.opt').length === 3", timeout=8000)
    check("pulled model appears in list", True)
    pg.keyboard.press("Escape")

    # persistence across reload
    pg.reload(); pg.wait_for_selector(".row")
    check("conversations survive reload", pg.locator(".row").count() == 1)
    pg.click(".row-main")
    pg.wait_for_selector(".msg.bot")
    check("messages restored", pg.locator(".msg.user").count() >= 3)
    pg.screenshot(path="shots/6-restored.png")

    # sidebar toggle
    pg.click(".top .icon"); pg.wait_for_timeout(300)
    check("sidebar collapses", pg.evaluate("document.querySelector('.side').getBoundingClientRect().width") < 2)
    pg.screenshot(path="shots/7-collapsed.png")

    # delete w/ confirm
    pg.click(".top .icon"); pg.wait_for_timeout(300)
    pg.hover(".row"); pg.click(".row-x"); pg.click(".row-confirm")
    check("delete conversation", pg.locator(".row").count() == 0)

    # narrow
    pg.set_viewport_size({"width": 720, "height": 520}); pg.screenshot(path="shots/8-min.png")
    check("no console/page errors", not errs, errs[:3])
    b.close()

bad = [n for n, ok in results if not ok]
print(f"\n{len(results)-len(bad)}/{len(results)} passed"); sys.exit(1 if bad else 0)
