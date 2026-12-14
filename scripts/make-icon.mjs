// Derives the app-icon source from public/bench-logo.svg by adding 6% breathing room on each
// side (the artwork itself is not changed). `npm run icons` then lets `tauri icon` generate
// every platform icon (multi-size .ico, .icns, PNGs) into src-tauri/icons.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const svg = readFileSync("public/bench-logo.svg", "utf8");
const m = svg.match(/viewBox="([\d.\-]+) ([\d.\-]+) ([\d.\-]+) ([\d.\-]+)"/);
if (!m) throw new Error("public/bench-logo.svg has no viewBox");
const [x, y, w, h] = m.slice(1).map(Number);
const pad = w * 0.06;
const out = svg.replace(m[0], `viewBox="${x - pad} ${y - pad} ${w + 2 * pad} ${h + 2 * pad}"`);
mkdirSync("assets/brand", { recursive: true });
writeFileSync("assets/brand/bench-icon.svg", out);
console.log("wrote assets/brand/bench-icon.svg");
