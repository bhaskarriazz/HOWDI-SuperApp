// Q-012 Organisation source fixes, focused browser evidence (Claude Main, owner of apps/customer/src/v8/zen/home/extra/).
// Covers only the two corrections below, on the screens that showed them. It is NOT the Organisation P2 matrix (Claude Code's).
//   OBS-ORG-02  CRM014 "Set a target": the Measure shown by default was not sent, and the server refused the request.
//   OBS-ORG-03  GRO009 picking: picking a line reloaded the list, the status moved on, and the opened lines closed.
// Run: PLAYWRIGHT=/abs/path/playwright/index.mjs [DIST=<built dist>] node apps/customer/tests/q012-org-source/run-org-source-fixes.mjs
// The backend at localhost:5000 is a stateful in-memory mock: this shows what the client sends and shows, not server behaviour.
import { build, preview } from "vite";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const root = fileURLToPath(new URL("../..", import.meta.url));
if (!process.env.PLAYWRIGHT) { console.error("set PLAYWRIGHT to playwright's index.mjs"); process.exit(2); }
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT).href);
let outDir = process.env.DIST;
if (!outDir) { outDir = fs.mkdtempSync(path.join(os.tmpdir(), "q012-org-")); await build({ root, logLevel: "error", build: { outDir, emptyOutDir: true } }); }
const server = await preview({ root, logLevel: "error", build: { outDir }, preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const WIDTHS = (process.env.WIDTHS || "390,1280").split(",").map(Number);
const results = [];
const ok = (w, group, name, cond, extra = "") => { results.push(!!cond); console.log(`${cond ? "PASS" : "FAIL"} | ${w} | ${group} | ${name}${extra ? " | " + String(extra).slice(0, 220) : ""}`); };
// A step the build will not allow (a control that never appears because of the defect) is recorded and the run carries on, so one
// run on an unfixed build shows every check these defects touch instead of stopping at the first one.
const journey = async (w, group, ctx, body) => { try { await body(); } catch (e) { ok(w, group, "the journey ran to the end", false, String(e.message).split("\n")[0]); } finally { await ctx.close(); } };

// ---- mock organisation backend ---------------------------------------------------------------------------------------------------
function fixture() {
  const S = { log: [], targets: [], orders: null };
  const user = { full_name: "Asha Rao", name: "Asha Rao", email: "a@example.com", phone: "9000000011", public_username: "asha_a", role: "customer" };
  const lines = () => [
    { position: 1, sku: "RICE5", name: "Rice 5 kg", qty: 1, unit: "kg", line_status: "to_pick", picked_qty: null, substitute_sku: null },
    { position: 2, sku: "MILK1", name: "Milk 1 L", qty: 2, unit: "l", line_status: "to_pick", picked_qty: null, substitute_sku: null },
  ];
  S.orders = [
    { code: "GO-1", customer: "Ravi", status: "placed", mode: "delivery", day: "2026-11-10", starts_at: "09:00", picker_handle: null, lines: lines(), total_paise: 48000, substitution: "any" },
    { code: "GO-2", customer: "Meena", status: "placed", mode: "pickup", day: "2026-11-10", starts_at: "11:00", picker_handle: null, lines: lines(), total_paise: 22000, substitution: "any" },
  ];
  S.handle = (route) => {
    const req = route.request(); const url = new URL(req.url()); const p = url.pathname; const m = req.method();
    let body = {}; try { body = JSON.parse(req.postData() || "{}"); } catch { /* not JSON */ }
    const space = req.headers()["x-howdi-space"] || "";
    S.log.push({ m, p, body, space, q: url.search });
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(b) });
    if (m === "OPTIONS") return route.fulfill({ status: 204 });
    if (p === "/api/profile/me") return json({ status: "success", user, profile: user });
    if (p === "/api/v8/org/spaces") return S.spacesStatus ? json({ status: "error", message: "Organisations are unavailable" }, S.spacesStatus) : json({ status: "success", spaces: [{ code: "ACME", name: "Acme Foods", role: "owner" }] });
    // CRM014 targets
    if (p === "/api/v8/org/crm2/targets" && m === "GET") return json({ status: "success", rows: S.targets });
    if (p === "/api/v8/org/crm2/targets" && m === "POST") {
      // the server's own rule: a target needs the measure it is counted in
      if (!body.metric) return json({ status: "error", message: "metric is required", code: "METRIC_REQUIRED" }, 400);
      S.targets.push({ code: `T${S.targets.length + 1}`, seller_handle: body.handle, metric: body.metric, goal: body.goal, actual: 0, percent: 0, from: body.from, to: body.to, status: "active" });
      return json({ status: "success" });
    }
    // GRO009 picking
    if (p === "/api/v8/org/grocery/orders") return json({ status: "success", rows: S.orders.map(({ lines: _l, ...o }) => o) });
    if (p === "/api/v8/org/grocery/order") { const o = S.orders.find((x) => x.code === url.searchParams.get("number")); return o ? json({ status: "success", item: o }) : json({ status: "error" }, 404); }
    if (p === "/api/v8/org/grocery/orders/pick-start") {
      const o = S.orders.find((x) => x.code === body.number); if (!o) return json({ status: "error" }, 404);
      o.status = "picking"; o.picker_handle = "asha_a"; // the move that used to replace the card
      return json({ status: "success" });
    }
    if (p === "/api/v8/org/grocery/orders/pick") {
      const o = S.orders.find((x) => x.code === body.number); if (!o) return json({ status: "error" }, 404);
      const l = o.lines.find((x) => x.position === body.position); if (l) { l.line_status = "picked"; l.picked_qty = body.picked_qty; }
      return json({ status: "success" });
    }
    if (p === "/api/v8/org/grocery/config") return json({ status: "success", rows: [] });
    return json({ status: "success", rows: [], spaces: [], items: [], orders: [] });
  };
  S.posts = (p) => S.log.filter((c) => c.p === p && c.m === "POST");
  return S;
}
const open = async (browser, width, S, hash) => {
  const ctx = await browser.newContext({ viewport: { width, height: 1000 }, locale: "en-IN" }); const errs = [];
  await ctx.addInitScript(() => { try { localStorage.setItem("howdiIntroSeen", "1"); localStorage.setItem("howdiWelcomeSeen", "1"); localStorage.setItem("howdiSessionToken", "t-A"); localStorage.setItem("howdiUser", JSON.stringify({ full_name: "Asha Rao", public_username: "asha_a", email: "a@example.com", phone: "9000000011" })); } catch { /* storage blocked */ } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(e.message));
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await page.route(/^http:\/\/localhost:5000\//, S.handle);
  await page.goto(`${BASE}/${hash}`);
  await page.locator(".howdi-dock-v2").first().waitFor({ state: "attached", timeout: 30000 });
  return { ctx, page, errs };
};
// The screen root carries no height of its own (its children lay out), so attachment is what "the screen is here" means.
const screen = (page, id) => page.locator(`[data-testid="${id}"]`).first();
const onScreen = (page, id, ms = 15000) => screen(page, id).waitFor({ state: "attached", timeout: ms });

const browser = await chromium.launch({ args: ["--no-sandbox"] });
for (const w of WIDTHS) {
  // ---- OBS-ORG-02 · CRM014: the Measure on screen is the Measure that is sent --------------------------------------------------
  {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S, "#zenmod=home&zen=CRM014&space=ACME");
    await journey(w, "OBS-ORG-02", ctx, async () => {
    await onScreen(page, "CRM014");
    const form = page.locator(".zk-card", { hasText: "Set a target" }).first();
    await form.waitFor({ timeout: 10000 });
    const sel = form.locator("select").first();
    const shown = await sel.inputValue();
    ok(w, "OBS-ORG-02", "the Measure field shows a choice before anyone touches it", shown === "orders_paise", `shown=${shown}`);
    await form.locator("input[type='text']").first().fill("@ravi_s");          // Seller @handle
    await form.locator("input[type='number']").first().fill("2500");           // Goal in rupees
    const dates = form.locator("input[type='date']");
    await dates.nth(0).fill("2026-11-01"); await dates.nth(1).fill("2026-11-30");
    await form.locator("button[type='submit']").click();
    await page.waitForTimeout(900);
    const sent = S.posts("/api/v8/org/crm2/targets");
    ok(w, "OBS-ORG-02", "the untouched Measure is sent, so the server accepts the target", sent.length === 1 && sent[0].body.metric === shown, JSON.stringify(sent[0]?.body || {}));
    ok(w, "OBS-ORG-02", "the goal is sent in paise for an order-value target (₹2,500 → 250000)", sent[0]?.body.goal === 250000, String(sent[0]?.body.goal));
    ok(w, "OBS-ORG-02", "the organisation is named in the request header", sent[0]?.space === "ACME", sent[0]?.space);
    ok(w, "OBS-ORG-02", "the form says the target was set, not refused", /Target set\./.test(await form.innerText()), (await form.innerText()).slice(0, 120));
    ok(w, "OBS-ORG-02", "the new target is listed with its measure", (await page.getByText(/@ravi_s · Confirmed order value/).count()) === 1);
    // a deliberate choice still wins
    await form.locator("select").first().selectOption("leads_won");
    await form.locator("input[type='text']").first().fill("@bilal_b");
    await form.locator("input[type='number']").first().fill("12");
    await form.locator("input[type='date']").nth(0).fill("2026-11-01"); await form.locator("input[type='date']").nth(1).fill("2026-11-30");
    await form.locator("button[type='submit']").click(); await page.waitForTimeout(900);
    const second = S.posts("/api/v8/org/crm2/targets")[1];
    ok(w, "OBS-ORG-02", "a Measure the person chooses is sent unchanged, and a count is not turned into paise", second?.body.metric === "leads_won" && second?.body.goal === 12, JSON.stringify(second?.body || {}));
    ok(w, "OBS-ORG-02", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    });
  }

  // ---- OBS-ORG-03 · GRO009: picking a line keeps the opened lines open ----------------------------------------------------------
  {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S, "#zenmod=home&zen=GRO009&space=ACME");
    await journey(w, "OBS-ORG-03", ctx, async () => {
    await onScreen(page, "GRO009");
    const card = (code) => page.locator(".zk-card", { hasText: code }).first();
    await card("GO-1").waitFor({ timeout: 10000 });
    ok(w, "OBS-ORG-03", "both orders waiting to be picked are listed", (await page.locator(".zk-card", { hasText: "GO-" }).count()) >= 2);
    await card("GO-1").getByRole("button", { name: "Show lines" }).click();
    await card("GO-1").getByText("Rice 5 kg").waitFor({ timeout: 8000 });
    ok(w, "OBS-ORG-03", "the picker opens the lines of one order", /Rice 5 kg/.test(await card("GO-1").innerText()));
    ok(w, "OBS-ORG-03", "the other order's lines stay closed (no state shared between cards)", (await card("GO-2").getByRole("button", { name: "Show lines" }).count()) === 1 && !/Rice 5 kg/.test(await card("GO-2").innerText()));
    // Start picking is the step that moves the status on (placed -> picking) and used to replace the card under the picker.
    await card("GO-1").getByRole("button", { name: "Start picking" }).click();
    await page.waitForTimeout(1400);
    const started = S.posts("/api/v8/org/grocery/orders/pick-start");
    ok(w, "OBS-ORG-03", "starting to pick is sent for the order the picker opened", started.length === 1 && started[0].body.number === "GO-1", JSON.stringify(started[0]?.body || {}));
    let after = await card("GO-1").innerText();
    ok(w, "OBS-ORG-03", "the order's status moved on (picking)", /picking/i.test(after), after.split("\n").slice(0, 2).join(" / "));
    ok(w, "OBS-ORG-03", "the lines the picker opened are still open after the status changed", /Rice 5 kg/.test(after) && /Milk 1 L/.test(after));
    ok(w, "OBS-ORG-03", "the card still offers Refresh, so it was not replaced by a fresh one", (await card("GO-1").getByRole("button", { name: "Refresh" }).count()) === 1);
    ok(w, "OBS-ORG-03", "the untouched order is unaffected and still closed", (await card("GO-2").getByRole("button", { name: "Show lines" }).count()) === 1);
    // now the per-line controls are available: type a quantity on the second line, record the first as picked
    const qtys = card("GO-1").locator("input[placeholder='qty']");
    await qtys.nth(1).fill("2");
    await card("GO-1").getByRole("button", { name: "Picked" }).first().click();
    await page.waitForTimeout(1400);
    const pick = S.posts("/api/v8/org/grocery/orders/pick");
    ok(w, "OBS-ORG-03", "the picked line is sent for the right order, line and quantity", pick.length === 1 && pick[0].body.number === "GO-1" && pick[0].body.position === 1 && pick[0].body.picked_qty === 1, JSON.stringify(pick[0]?.body || {}));
    after = await card("GO-1").innerText();
    ok(w, "OBS-ORG-03", "the line now reads as picked and the lines are still open", /picked 1/.test(after) && /Milk 1 L/.test(after), after.match(/picked[^\n]*/)?.[0] || "");
    ok(w, "OBS-ORG-03", "the quantity typed on the line not yet picked is still there", (await card("GO-1").locator("input[placeholder='qty']").nth(1).inputValue()) === "2");
    ok(w, "OBS-ORG-03", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    });
  }

  // ---- OBS-ORG-01 · an organisations service that is down is not an empty list ---------------------------------------------------
  for (const [status, kind] of [[503, "down"], [404, "absent"]]) {
    const S = fixture(); S.spacesStatus = status;
    const { ctx, page, errs } = await open(browser, w, S, "#zenmod=home&zen=CRM014&space=ACME");
    await journey(w, "OBS-ORG-01", ctx, async () => {
    await onScreen(page, "CRM014");
    await page.waitForTimeout(1200);
    const t = await page.locator('[data-testid="CRM014"]').first().innerText();
    const failed = /didn't load/.test(t) && (await page.getByText("Try again").count()) >= 1;
    const empty = /don't belong to an organisation yet/.test(t);
    if (status === 503) {
      ok(w, "OBS-ORG-01", "an organisations service that is down says so and offers a retry", failed, t.split("\n").slice(0, 4).join(" / "));
      ok(w, "OBS-ORG-01", "a service that is down never tells the person they belong to no organisation", !empty, t.split("\n").slice(0, 4).join(" / "));
    } else {
      ok(w, "OBS-ORG-01", `a server without the feature (${status}) still shows the empty state, not a failure`, empty && !failed, t.split("\n").slice(0, 4).join(" / "));
    }
    ok(w, "OBS-ORG-01", `no page errors (${kind})`, errs.length === 0, errs.slice(0, 2).join(" | "));
    });
  }
}
await browser.close(); await server.close();
const failed = results.filter((r) => !r).length;
console.log(`\nRESULT: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
