// SCRATCH (outside repo): M12 loading / empty / error / retry / stale probes against the mock rides API, with axe.
import { build } from "vite"; import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const R = "/home/claude/howdi-move/apps/customer/tests";
const { createMock } = await import(R + "/move-harness/mockRides.mjs");
const { chromium } = await import("/opt/npm-tools/node_modules/playwright/index.mjs");
const AXE = fs.readFileSync("/tmp/axe/node_modules/axe-core/axe.min.js", "utf8");
const out = fs.mkdtempSync(path.join(os.tmpdir(), "m12-harness-")); process.env.MOVE_HARNESS_OUT = out;
await build({ configFile: R + "/move-harness/vite.config.mjs", logLevel: "error" });
const mock = createMock(out); await new Promise((r) => mock.server.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${mock.server.address().port}`;
await fetch(base + "/__mock/reset", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
const browser = await chromium.launch(); const rows = [];
const rec = (state, check, ok, detail = "") => { rows.push({ state, check, ok, detail }); console.log(ok ? "PASS" : "FAIL", state, "|", check, detail ? "| " + String(detail).slice(0, 200) : ""); };
const axe = async (p) => { await p.addScriptTag({ content: AXE }); const r = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] })).violations.map((v) => v.id + ":" + v.nodes.length)); return r; };
const fresh = async (w = 390) => { const c = await browser.newContext({ viewport: { width: w, height: 844 } }); const p = await c.newPage(); p.pe = []; p.on("pageerror", (e) => p.pe.push(String(e))); return p; };
const url = `${base}/?as=driver1#zen=M12`;

// 1 LOADING: delay both API calls 2.5s
{ const p = await fresh(); await p.route("**/api/v8/rides**", async (r) => { await new Promise((x) => setTimeout(x, 2500)); r.continue(); });
  await p.goto(url); await p.waitForSelector('[data-testid="M12"]');
  const busy = await p.locator('[data-testid="M12"] [aria-busy="true"]').count();
  const txt = await p.locator("body").innerText();
  rec("loading", "testid present while skeleton shown (root cause of race)", busy === 1, `aria-busy=${busy} body=${JSON.stringify(txt)}`);
  rec("loading", "no fabricated amount while loading", !/₹/.test(txt));
  const live = await p.locator('[data-testid="M12"] [role=status],[data-testid="M12"] [aria-live]').count();
  rec("loading", "loading announced to AT (role=status/aria-live)", live > 0, `live regions in body: ${live} (skeleton has aria-busy only, no name/live region)`);
  const v = await axe(p); rec("loading", "axe WCAG2 A/AA", v.length === 0, v.join(","));
  await p.waitForFunction(() => !document.querySelector("[aria-busy=true]"), null, { timeout: 15000 });
  const t2 = await p.locator("body").innerText();
  rec("loading→empty", "resolves to empty copy", /No completed rides yet/.test(t2), JSON.stringify(t2.slice(0, 160)));
  rec("empty", "no fabricated amount, payouts-not-connected copy present", !/₹4,380/.test(t2) && /aren.t available yet|aren.t connected/.test(t2));
  const v2 = await axe(p); rec("empty", "axe WCAG2 A/AA", v2.length === 0, v2.join(","));
  rec("all", "no page errors", p.pe.length === 0, p.pe.join("|")); }

// 2 ERROR → RETRY: first-load calls fail with 500, then recover
{ for (const w of [390, 1280]) { const p = await fresh(w); let failing = true;
  await p.route("**/api/v8/rides**", (r) => failing ? r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Server unavailable" }) }) : r.continue());
  await p.goto(url); await p.waitForSelector('[data-testid="M12"]'); await p.waitForFunction(() => !document.querySelector("[aria-busy=true]"), null, { timeout: 15000 });
  const alert = await p.locator('[data-testid="M12"] [role=alert]').count(); const retry = await p.getByRole("button", { name: "Retry" }).count();
  const t = await p.locator("body").innerText();
  rec(`error@${w}`, "error note (role=alert) + Retry button", alert === 1 && retry === 1, JSON.stringify(t.slice(0, 120)));
  rec(`error@${w}`, "no fabricated amount / no stale data shown", !/₹4,380/.test(t) && !/Your completed rides/.test(t));
  const v = await axe(p); rec(`error@${w}`, "axe WCAG2 A/AA", v.length === 0, v.join(","));
  failing = false; await p.getByRole("button", { name: "Retry" }).click();
  await p.waitForFunction(() => /Your completed rides|No completed rides yet/.test(document.body.innerText), null, { timeout: 10000 }).then(() => rec(`retry@${w}`, "Retry recovers to content", true), () => rec(`retry@${w}`, "Retry recovers to content", false));
  rec(`retry@${w}`, "error note cleared after recovery", (await p.locator('[data-testid="M12"] [role=alert]').count()) === 0);
  const v2 = await axe(p); rec(`retry@${w}`, "axe WCAG2 A/AA after recovery", v2.length === 0, v2.join(",")); } }

// 3 STALE (run on M10 because M12 has no polling): loads OK, then background poll (6s) fails → stale note, data kept; then recover
{ const p = await fresh(); let failing = false;
  await p.route("**/api/v8/rides**", (r) => failing ? r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Unavailable" }) }) : r.continue());
  await p.goto(`${base}/?as=driver1#zen=M10`); await p.waitForFunction(() => /No active offers/.test(document.body.innerText), null, { timeout: 10000 });
  failing = true; await p.waitForFunction(() => /could not be refreshed/.test(document.body.innerText), null, { timeout: 16000 }).then(() => rec("stale(M10)", "poll failure shows stale note and keeps last data", true), () => rec("stale(M10)", "poll failure shows stale note and keeps last data", false));
  const t = await p.locator("body").innerText(); rec("stale(M10)", "last confirmed content still visible", /No active offers/.test(t));
  rec("stale(M10)", "stale note is role=alert", (await p.locator('[data-testid="M10"] [role=alert]').count()) === 1);
  const v = await axe(p); rec("stale(M10)", "axe WCAG2 A/AA", v.length === 0, v.join(","));
  failing = false; await p.locator('[data-testid="M10"]').getByRole("button", { name: "Retry" }).click();
  await p.waitForFunction(() => !/could not be refreshed/.test(document.body.innerText), null, { timeout: 8000 }).then(() => rec("stale(M10)", "Retry clears stale note", true), () => rec("stale(M10)", "Retry clears stale note", false)); }

// 4 offline: browser offline during poll → polling suppressed (navigator.onLine) — informational
{ const p = await fresh(); await p.goto(url); await p.waitForFunction(() => /No completed rides yet/.test(document.body.innerText), null, { timeout: 10000 });
  await p.context().setOffline(true); await p.waitForTimeout(7500); const t = await p.locator("body").innerText();
  rec("offline", "no false error while offline (poll skipped, last data kept)", /No completed rides yet/.test(t) && !/could not be refreshed/.test(t)); }

// 5 widths axe, empty state
for (const w of [390, 768, 1280, 1440]) { const p = await fresh(w); await p.goto(url); await p.waitForFunction(() => /No completed rides yet/.test(document.body.innerText), null, { timeout: 10000 });
  const v = await axe(p); const ov = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  rec(`empty@${w}`, "axe + no horizontal overflow", v.length === 0 && !ov, v.join(",") + (ov ? " overflow" : "")); }

fs.writeFileSync(process.env.OUT || "/dev/null", JSON.stringify(rows, null, 1));
console.log(`probe: ${rows.filter((r) => r.ok).length} PASS, ${rows.filter((r) => !r.ok).length} FAIL`);
await browser.close(); mock.server.close(); process.exit(0);
