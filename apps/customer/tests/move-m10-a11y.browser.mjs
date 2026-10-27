// M10 (FD-MOVE-M10-A11Y-001, Option A): axe + token + layout-invariance + before/after screenshots at 390/768/1280/1440.
// AXE=<axe.min.js> PLAYWRIGHT=<playwright> SHOTS=<dir> node tests/move-m10-a11y.browser.mjs
// Move journeys in a real browser against a mock of the existing rides contract. Builds a Move-only harness (no App.jsx, shell or dock).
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
let n = 0, bad = 0; const chk = (m, c, x = "") => { n++; if (!c) { bad++; console.log("FAIL", m, JSON.stringify(x).slice(0, 400)); } };
// "Before" = the same page with the new rule neutralised (labels back to the teal they had) — identical to the previous CSS.
const BEFORE = ".zmv .zmv-teal small{color:var(--z-teal) !important}";
const rects = (p) => p.evaluate(() => [...document.querySelectorAll("body *:not(script):not(style)")].map((e) => { const r = e.getBoundingClientRect(); return [e.tagName, Math.round(r.x * 10) / 10, Math.round(r.y * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10].join(":"); }));
try {
  await post("/__mock/reset");
  for (const w of [390, 768, 1280, 1440]) {
    const h = w < 600 ? 844 : 900;
    const b = await open("driver1", "M10", { w, h }); await b.waitForTimeout(500); await b.addStyleTag({ content: BEFORE }); await b.waitForTimeout(100);
    const bRects = await rects(b); await b.screenshot({ path: path.join(OUTD, `M10-before-${w}.png`), fullPage: true });
    const bColor = await b.evaluate(() => [...document.querySelectorAll(".zmv-teal small")].map((e) => getComputedStyle(e).color)); const bStyle = await b.evaluate(() => { const c = document.querySelector(".zmv-teal"), n = c.querySelector("b"); const g = (e) => { const x = getComputedStyle(e); return [x.backgroundColor, x.color, x.fontSize, x.fontWeight, x.borderTopWidth, x.borderRadius, x.padding, x.lineHeight].join("|"); }; return [g(c), g(n)]; }); await b.context().close();
    const a = await open("driver1", "M10", { w, h }); await a.waitForTimeout(500); await a.addScriptTag({ content: AXE });
    const aRects = await rects(a); await a.screenshot({ path: path.join(OUTD, `M10-after-${w}.png`), fullPage: true });
    const info = await a.evaluate(() => { const probe = document.createElement("i"); probe.style.color = "var(--z-muted)"; document.querySelector(".zmv").appendChild(probe); const muted = getComputedStyle(probe).color; probe.remove(); const labels = [...document.querySelectorAll(".zmv-teal small")]; return { muted, labels: labels.map((e) => [e.textContent, getComputedStyle(e).color]), num: getComputedStyle(document.querySelector(".zmv-teal b")).color, bg: getComputedStyle(document.querySelector(".zmv-teal")).backgroundColor }; });
    const aStyle = await a.evaluate(() => { const c = document.querySelector(".zmv-teal"), n = c.querySelector("b"); const g = (e) => { const x = getComputedStyle(e); return [x.backgroundColor, x.color, x.fontSize, x.fontWeight, x.borderTopWidth, x.borderRadius, x.padding, x.lineHeight].join("|"); }; return [g(c), g(n)]; });
    const ax = await a.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] })).violations.map((v) => `${v.id}:${v.nodes.length}`));
    chk(`@${w}: axe WCAG2 A/AA on M10 reports zero violations (incl. color-contrast)`, ax.length === 0, ax);
    chk(`@${w}: exactly the two labels (Earned today, Settlement status only) are styled`, info.labels.length === 2 && info.labels[0][0] === "Earned today" && info.labels[1][0] === "Settlement status only", info.labels);
    chk(`@${w}: both labels compute to the --z-muted colour (${info.muted})`, info.labels.every(([, c]) => c === info.muted), info);
    chk(`@${w}: before-state labels were the teal (control: the override really restored the old look)`, bColor.length === 2 && bColor.every((c) => c !== info.muted), bColor);
    chk(`@${w}: teal card (background, border, radius, padding) and the number (colour, size, weight) are unchanged`, JSON.stringify(bStyle) === JSON.stringify(aStyle), { bStyle, aStyle });
    chk(`@${w}: no layout change — every element's position and size identical before/after`, JSON.stringify(bRects) === JSON.stringify(aRects), { before: bRects.length, after: aRects.length, firstDiff: bRects.findIndex((x, i) => x !== aRects[i]) });
    await a.context().close(); }
} catch (e) { chk("aborted " + e.message, false); }
console.log(`move-m10-a11y: ${n - bad} passed, ${bad} failed`);
await browser.close(); mock.server.close(); fs.rmSync(out, { recursive: true, force: true }); process.exit(bad ? 1 : 0);
