// M10 contrast: proposal screenshots of compliant alternatives (existing tokens/typography only). Nothing here changes the product. AXE=<axe.min.js> PLAYWRIGHT=<playwright> SHOTS=<dir>
//   cd apps/customer && PLAYWRIGHT=<path to playwright index.mjs> node tests/move-journeys.browser.mjs   (SHOTS=<dir> to write screenshots)
import { build } from "vite";
import { fileURLToPath } from "node:url";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
import { createMock } from "./move-harness/mockRides.mjs";

const PW = process.env.PLAYWRIGHT || "playwright"; const { chromium } = await import(PW);
const here = path.dirname(fileURLToPath(import.meta.url)); const out = fs.mkdtempSync(path.join(os.tmpdir(), "move-harness-")); process.env.MOVE_HARNESS_OUT = out;
await build({ configFile: path.join(here, "move-harness/vite.config.mjs"), logLevel: "error" });
const mock = createMock(out); await new Promise((r) => mock.server.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${mock.server.address().port}`;
const post = (p, b = {}) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
const state = () => fetch(base + "/__mock/state").then((r) => r.json());
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0; const t = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("FAIL", name, extra === undefined ? "" : JSON.stringify(extra).slice(0, 300)); } };
const browser = await chromium.launch();
const open = async (as, screen, { w = 390, h = 844, errs } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const page = await ctx.newPage(); const pe = []; page.on("pageerror", (e) => pe.push(String(e))); page.pe = pe;
  await page.goto(`${base}/?${as ? "as=" + as : ""}#zen=${screen}`); await page.waitForSelector(`[data-testid="${screen}"]`, { timeout: 8000 }).catch(() => {}); return page;
};
const goScreen = async (p, as, scr) => { await p.goto(`${base}/?as=${as}#zen=${scr}`); await p.reload(); await p.waitForSelector(`[data-testid="${scr}"]`, { timeout: 8000 }); };
const body = (p) => p.locator("body").innerText();
const _unused = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); };


const AXE = fs.readFileSync(process.env.AXE, "utf8"); const OUTD = process.env.SHOTS; fs.mkdirSync(OUTD, { recursive: true });
// Compliant alternatives for the open M10 contrast conflict. Each uses ONLY existing tokens (or typography); none is applied in the product.
const OPTS = { "0-current": "", 
  "A-muted-label": ".zmv .zmv-teal small{color:var(--z-muted)}",
  "B-ink2-label": ".zmv .zmv-teal small{color:var(--z-ink2)}",
  "C-white-card": ".zmv .zmv-teal{background:var(--z-card);box-shadow:inset 0 0 0 1px var(--z-line)}",
  "D-large-label-typography": ".zmv .zmv-teal small{font-size:18.7px;font-weight:800}" };
const res = [];
try {
  await post("/__mock/reset");
  for (const [k, css] of Object.entries(OPTS)) for (const w of [390, 1280]) {
    const p = await open("driver1", "M10", { w, h: w < 600 ? 844 : 900 }); await p.waitForTimeout(400); if (css) await p.addStyleTag({ content: css }); await p.addScriptTag({ content: AXE });
    const r = await p.evaluate(async () => { const x = await window.axe.run(document, { runOnly: ["color-contrast"] }); return x.violations.flatMap((v) => v.nodes.map((n) => n.html.slice(0, 60) + " :: " + (n.any[0]?.data?.contrastRatio || ""))); });
    const clip = await p.locator(".zmv-teal").first().boundingBox(); await p.screenshot({ path: path.join(OUTD, `M10-${k}-${w}.png`), fullPage: true });
    res.push({ k, w, violations: r.length, detail: r }); await p.context().close(); }
} catch (e) { console.log("ERR", e.message); }
console.log(JSON.stringify(res.map((x) => `${x.k} @${x.w}: ${x.violations} contrast violation(s) ${x.detail.join("; ")}`), null, 1));
await browser.close(); mock.server.close(); fs.rmSync(out, { recursive: true, force: true });
