// Accessibility scan (axe-core, WCAG 2 A/AA) of K03 + AG00–AG09. AXE=<path to axe.min.js>.
//   PLAYWRIGHT=/path/to/playwright/index.mjs SHOTS=<dir> node apps/customer/tests/field.browser.mjs
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { fileURLToPath } from "node:url"; import { build } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const here = path.dirname(fileURLToPath(import.meta.url)); const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "field-h-")); const SHOTS = process.env.SHOTS || ""; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
process.env.FIELD_HARNESS_OUT = OUT; await build({ configFile: path.join(here, "field-harness/vite.config.mjs"), logLevel: "error" });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const srv = http.createServer((q, r) => { const p = q.url.split("?")[0]; const f = path.join(OUT, p === "/" ? "index.html" : p); if (!f.startsWith(OUT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); r.end(fs.readFileSync(f)); });
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); const BASE = `http://127.0.0.1:${srv.address().port}`;
const { FORBIDDEN_CLAIMS } = await import("../src/v8/zen/work/field/fieldModel.mjs");
const browser = await chromium.launch({ args: ["--no-sandbox"] }); const results = []; let fails = 0;
const t = (n, c, x = "") => { results.push(`${c ? "PASS" : "FAIL"}  ${n}${!c && x ? "  — " + String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 300) : ""}`); if (!c) fails++; };
const body = (p) => p.locator("body").innerText();
const SEED = () => { const d = new Date(Date.now() + 2 * 86400e3); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T07:00`; return { service: "tractor", village: "Near the temple, Jangaon", acres: "4", crop: "Paddy", basis: "hour", qty: 3, start: iso }; };
async function open(screen, w = 390, h = 844, seed = null) { const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const p = await ctx.newPage(); p.pe = []; p.on("pageerror", (e) => p.pe.push(String(e))); await p.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort()); await p.goto(`${BASE}/${seed ? "?seed=" + encodeURIComponent(JSON.stringify(seed)) : ""}#zen=${screen}`); await p.locator(`[data-testid="${screen}"]`).waitFor({ timeout: 10000 }); return p; }
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + ".png"), fullPage: true }); };
const AXE = fs.readFileSync(process.env.AXE, "utf8");
try {
  for (const id of ["AG00", "K03", "AG01", "AG02", "AG03", "AG04", "AG05", "AG06", "AG07", "AG08", "AG09"]) for (const w of [390, 1280]) {
    const p = await open(id, w, 844, ["AG02", "AG03", "AG04"].includes(id) ? SEED() : null); await p.addScriptTag({ content: AXE });
    const r = await p.evaluate(async () => { const x = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }); return x.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, ex: v.nodes[0].html.slice(0, 140), why: v.nodes[0].failureSummary?.split("\n").slice(1, 3).join(" ").slice(0, 200) })); });
    t(`${id} @${w}: axe WCAG2 A/AA — ${r.length} violation type(s)`, r.length === 0, r); await p.context().close(); }
} catch (e) { t("aborted: " + String(e.stack || e.message).split("\n").slice(0, 3).join(" | "), false); }
await browser.close(); srv.close(); fs.rmSync(OUT, { recursive: true, force: true });
console.log(results.join("\n")); console.log(`field-a11y: ${results.length - fails} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
