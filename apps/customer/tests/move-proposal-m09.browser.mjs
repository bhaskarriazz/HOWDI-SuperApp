// M09 Option B (six document rows) — PROPOSAL screenshots + guards. PLAYWRIGHT=<index.mjs> SHOTS=<dir> node tests/move-proposal-m09.browser.mjs
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { fileURLToPath } from "node:url"; import { build } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright"); const here = path.dirname(fileURLToPath(import.meta.url)); const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "m09p-")); const SHOTS = process.env.SHOTS || ""; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
process.env.MOVE_PROPOSAL_OUT = OUT; await build({ configFile: path.join(here, "move-proposal-harness/vite.config.mjs"), logLevel: "error" });
const srv = http.createServer((q, r) => { const p = q.url.split("?")[0]; const f = path.join(OUT, p === "/" ? "index.html" : p); if (!f.startsWith(OUT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": f.endsWith(".js") ? "text/javascript" : f.endsWith(".css") ? "text/css" : "text/html" }); r.end(fs.readFileSync(f)); });
await new Promise((o) => srv.listen(0, "127.0.0.1", o)); const BASE = `http://127.0.0.1:${srv.address().port}`; const browser = await chromium.launch({ args: ["--no-sandbox"] }); let fails = 0, n = 0; const t = (m, c, x = "") => { n++; if (!c) { fails++; console.log("FAIL", m, x); } };
try {
  for (const st of ["new", "four", "six", "submitted"]) for (const w of [390, 768, 1280, 1440]) {
    const c = await browser.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 } }); const p = await c.newPage(); const pe = []; p.on("pageerror", (e) => pe.push(String(e))); await p.route(/fonts\./, (r) => r.abort()); await p.goto(`${BASE}/?state=${st}`); await p.locator('[data-testid="M09-optionB"]').waitFor(); await p.waitForTimeout(150);
    const b = await p.locator("body").innerText(); const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `M09-optionB-${st}-${w}.png`), fullPage: true });
    if (w === 390) { const rows = (await p.locator(".zk-row").count());
      t(`${st}: FOUNDER VISUAL APPROVAL PENDING ribbon present`, /FOUNDER VISUAL APPROVAL PENDING/.test(b)); t(`${st}: six document rows + Bank row (7 rows), Permit and Safety document present`, rows === 7 && /Permit/.test(b) && /Safety document/.test(b), rows);
      t(`${st}: counter reads x of 6 and Bank is not counted`, /\d of 6 done/.test(b) && /Not available yet/.test(b)); t(`${st}: no network call`, (await p.evaluate(() => window.__calls)).length === 0);
      if (st === "four") t("four-of-six shows 4 of 6 (what today's UI can supply) so the gap is visible", /4 of 6 done/.test(b)); if (st === "six") t("six of six", /6 of 6 done/.test(b)); if (st === "submitted") t("submitted rows say In review, never Verified", (b.match(/In review/g) || []).length === 6 && !/Verified/.test(b)); }
    t(`${st} @${w}: no overflow, no page error`, ov <= 1 && pe.length === 0, { ov, pe }); await c.close(); }
  const reg = fs.readFileSync(path.join(here, "../src/v8/zen/move/ZenMove.jsx"), "utf8"); t("proposal is NOT registered in ZenMove.jsx", !/M09OptionB|proposals\//.test(reg));
} catch (e) { t("aborted " + e.message, false); }
await browser.close(); srv.close(); fs.rmSync(OUT, { recursive: true, force: true }); console.log(`move-proposal-m09: ${n - fails} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
