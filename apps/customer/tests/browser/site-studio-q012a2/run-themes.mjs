// Q-012-A6 browser check: WBD-007 Theme developer studio — creator theme submissions on the contract double (Codex 9d60474 contract).
// Journeys: empty state, validation before sending, submit, retry-safe resubmission after a dropped connection, revise, history, revision
// conflict, withdraw with confirmation, account and organisation isolation, view-only and no-role refusal, routes not installed, server error
// and recovery, signed out, stale list after an account switch, no browser storage, layout at 390/768/1280/1440 px, no page errors.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs [SHOTS=<dir>] node apps/customer/tests/browser/site-studio-q012a2/run-themes.mjs
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "site-studio-themes-"));
await build({ root: here, configFile: false, base: "./", logLevel: "warn", plugins: [react()], build: { outDir: out, emptyOutDir: true, minify: false } });
const srv = http.createServer((req, res) => {
  let p = path.join(out, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (p.endsWith("/")) p += "index.html";
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(out, "index.html");
  res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "text/html" }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}/`;
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT).href : "playwright");
const SHOTS = process.env.SHOTS || ""; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const results = []; const ok = (n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"} | ${n}${x ? " | " + String(x).slice(0, 200) : ""}`);
// If a step throws, still print what was recorded so far, mark the run failed, and say where it stopped.
process.on("uncaughtException", (e) => { console.log(results.join("\n")); console.log(`STOPPED: ${String(e && e.message).split("\n").slice(0, 3).join(" ")}`); console.log(`RESULT: ${results.filter((r) => r.startsWith("PASS")).length}/${results.length} passed before stopping`); process.exit(1); });
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(base, { waitUntil: "load" });
await page.getByRole("button", { name: "Use", exact: true }).first().waitFor({ timeout: 8000 });

const W = page.locator('[data-testid="WBD007"]');
const go = async (id = "WBD007", p = {}) => { await page.evaluate(([x, y]) => window.__go(x, y), [id, p]); await page.waitForTimeout(250); };
const T = () => page.evaluate(() => { const t = window.__themes; return { rows: t.rows.map((r) => ({ code: r.code, series: r.series, revision: r.revision, name: r.name, user: r.user, space: r.space, key: r.requestKey })), withdrawals: t.withdrawals.length, posts: t.posts.length, lastBody: t.posts.length ? t.posts[t.posts.length - 1].body : null, unsupported: t.unsupported || null }; });
const set = (o) => page.evaluate((x) => Object.assign(window.__themes, x), o);
const text = () => W.innerText();
const btn = (name) => W.getByRole("button", { name, exact: true });
// The description is a textarea inside its label; its text content confuses label matching once it holds text, so it is located by element.
const field = (label) => (label === "Short description" ? W.locator("textarea") : W.getByLabel(label, { exact: true }));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); };
const fillGood = async (name = "Market Day") => {
  await field("Theme name").fill(name); await field("Category").selectOption("RETAIL");
  await field("Short description").fill("A bright storefront look for weekly markets."); await W.getByRole("radio", { name: "My own original work" }).click();
};
const declare = async () => { if (!(await W.getByRole("checkbox").isChecked())) await W.getByText("I confirm that I have the rights to submit these design materials.").click(); };
const storageKeys = () => page.evaluate(() => Object.keys(localStorage).length + Object.keys(sessionStorage).length);
const keys0 = await storageKeys();

// ---- 1. empty state and honesty
await go(); await page.getByRole("heading", { name: "Theme developer studio" }).waitFor({ timeout: 8000 }); await W.getByText("You have not submitted a theme").waitFor({ timeout: 5000 });
let t = await text();
ok("WBD-007 empty state: 'You have not submitted a theme in this organisation yet.' and 'New theme submission'", /You have not submitted a theme in this organisation yet\./.test(t) && (await btn("New theme submission").count()) === 1);
ok("WBD-007 honesty note: text description only, no file upload, nothing published, listed, sold or paid for, rights not checked by HOWDI, review outcome not shown", /No theme file is uploaded/.test(t) && /Nothing is published, listed, sold or paid for here/.test(t) && /HOWDI has not checked the rights you declare/.test(t) && /its outcome is not shown in this app yet/.test(t));
ok("WBD-007 reading the screen sends no write", (await T()).posts === 0);
ok("WBD-007 has no file input, no price and no buy/publish/pay control", (await W.locator('input[type="file"]').count()) === 0 && !/₹/.test(t) && !(await W.getByRole("button").allInnerTexts()).some((b) => /\b(buy|pay|publish|upload|sell)\b/i.test(b)));

// ---- 2. validation before sending
await btn("New theme submission").click(); await btn("Submit for review").click(); t = await text();
ok("empty form: every required field is marked in words and 'Check the marked fields. Nothing was sent.'; no request leaves the browser", /Give the theme a name\./.test(t) && /Choose a category\./.test(t) && /at least 20 characters/.test(t) && /Say whose work this is\./.test(t) && /Confirm that you have the rights/.test(t) && /Check the marked fields\. Nothing was sent\./.test(t) && (await T()).posts === 0);
ok("invalid fields are exposed to assistive technology (aria-invalid on name, category, description)", (await field("Theme name").getAttribute("aria-invalid")) === "true" && (await field("Category").getAttribute("aria-invalid")) === "true" && (await field("Short description").getAttribute("aria-invalid")) === "true");
await fillGood(); await W.getByRole("radio", { name: "Licensed from someone else" }).click(); await declare(); await btn("Submit for review").click(); t = await text();
ok("licensed without details: 'Name who holds the rights.' and 'Add the https:// address of the licence or source.'; nothing sent", /Name who holds the rights\./.test(t) && /Add the https:\/\/ address of the licence or source\./.test(t) && (await T()).posts === 0);
await field("Rights holder").fill("Studio Nila"); await field("Licence or source address (https://)").fill("http://example.org/licence"); await btn("Submit for review").click();
ok("non-HTTPS source address: 'Use a full https:// address.'; nothing sent", /Use a full https:\/\/ address\./.test(await text()) && (await T()).posts === 0);
await field("Theme name").fill("Market <b>Day</b>"); await btn("Submit for review").click();
ok("markup in the name is refused locally ('Use plain text without < or >.'); nothing sent", /Use plain text without < or >\./.test(await text()) && (await T()).posts === 0);
await field("Short description").fill("Line one of the description\nline two"); 
ok("the description stays on one line (a typed line break becomes a space, as the server refuses control characters)", !(await field("Short description").inputValue()).includes("\n"));
await page.setViewportSize({ width: 390, height: 900 }); await shot("WBD007-validation-390"); await page.setViewportSize({ width: 1280, height: 900 });

// ---- 3. a licensed submission is recorded
await field("Theme name").fill("Market Day"); await field("Short description").fill("A bright storefront look for weekly markets."); await field("Licence or source address (https://)").fill("https://example.org/licence");
await btn("Submit for review").click(); await W.getByText("Submitted. It is waiting for review.").waitFor({ timeout: 5000 }); let d = await T(); t = await text();
ok("valid licensed submission: one POST to /theme-submissions; 'Submitted. It is waiting for review.'; the list shows 'Market Day' Retail · revision 1 · 'Waiting for review'", d.posts === 1 && d.rows.length === 1 && d.rows[0].user === 101 && d.rows[0].space === "S-A" && d.rows[0].revision === 1 && /Market Day/.test(t) && /Retail · revision 1/.test(t) && /Waiting for review/.test(t) && /Your submissions · 1/.test(t));
ok("the request body carries only the documented fields (the double refuses any other key) and no user, tenant or author identity", d.unsupported === null && Object.keys(d.lastBody).sort().join(",") === "category,licenseBasis,name,requestKey,rightsDeclaration,rightsHolder,sourceReference,summary" && d.lastBody.rightsDeclaration === true && /^[A-Za-z0-9._:-]{8,80}$/.test(d.lastBody.requestKey));
ok("the form closes after a confirmed submission and the 'New theme submission' button is back", (await W.getByRole("form").count()) === 0 && (await btn("New theme submission").count()) === 1);
await btn("Details").click(); await W.getByText("History").waitFor({ timeout: 5000 }); t = await text();
ok("Details: description, 'Licensed from someone else · rights holder: Studio Nila · source: https://example.org/licence', 'declared by you, not verified by HOWDI', 'free, no payment', the reference code, and a one-entry history", /A bright storefront look/.test(t) && /Licensed from someone else · rights holder: Studio Nila · source: https:\/\/example\.org\/licence/.test(t) && /declared by you, not verified by HOWDI/.test(t) && /free, no payment/.test(t) && /THM-[0-9A-F]{20}/.test(t) && /Revision 1 · Market Day/.test(t));
await shot("WBD007-submitted-details-1280"); await btn("Hide details").click();

// ---- 4. retry safety: the connection drops after the server recorded the submission
await btn("New theme submission").click(); await fillGood("Farm Gate"); await declare(); await set({ dropAfterSend: true });
await btn("Submit for review").click(); await W.getByText(/cannot confirm it/).waitFor({ timeout: 5000 }); d = await T();
ok("dropped connection after sending: the screen says it cannot confirm and does NOT show the submission as saved; the form and what was typed stay", d.rows.length === 2 && /cannot confirm it/.test(await text()) && !/Submitted\. It is waiting/.test(await text()) && (await field("Theme name").inputValue()) === "Farm Gate");
const key1 = d.lastBody.requestKey;
await btn("Submit for review").click(); await W.getByText("That was already recorded. Nothing was sent twice.").waitFor({ timeout: 5000 }); d = await T();
ok("pressing submit again sends the SAME request key, the server answers idempotently, and exactly one 'Farm Gate' record exists ('That was already recorded. Nothing was sent twice.')", d.lastBody.requestKey === key1 && d.rows.filter((r) => r.name === "Farm Gate").length === 1 && d.rows.length === 2);
await btn("New theme submission").click(); await fillGood("Farm Gate"); await declare(); await set({ failNext: { status: 503, code: "UNAVAILABLE" } });
await btn("Submit for review").click(); await W.getByText(/isn't responding right now/).waitFor({ timeout: 5000 });
const key2 = (await T()).lastBody.requestKey; await field("Theme name").fill("Farm Gate Two"); await btn("Submit for review").click(); await W.getByText("Submitted. It is waiting for review.").waitFor({ timeout: 5000 }); d = await T();
ok("after a 503 the typed details are kept; changing them before the retry uses a NEW request key (no 409 key-reuse refusal) and records one new submission", d.lastBody.requestKey !== key2 && d.rows.length === 3 && d.rows[2].name === "Farm Gate Two");

// ---- 5. revise, history, conflict
const card = (name) => W.locator(".zk-card", { hasText: name }).filter({ has: page.getByRole("button", { name: "Details" }) }).first();
await card("Market Day").getByRole("button", { name: "Revise", exact: true }).click(); await W.getByRole("form", { name: "Revise theme submission" }).waitFor({ timeout: 5000 });
ok("Revise pre-fills the details (name, category, licence basis, holder, source) but NOT the rights declaration, and says a revision is a new record", (await field("Theme name").inputValue()) === "Market Day" && (await field("Category").inputValue()) === "RETAIL" && (await field("Rights holder").inputValue()) === "Studio Nila" && !(await W.getByRole("checkbox").isChecked()) && /A revision is added as a new record/.test(await text()));
ok("while a form is open the other cards' Revise and Withdraw are disabled", await card("Farm Gate Two").getByRole("button", { name: "Withdraw", exact: true }).isDisabled());
await field("Theme name").fill("Market Day Plus"); await btn("Submit revision").click();
ok("a revision without re-confirming the rights is stopped locally; nothing sent", /Confirm that you have the rights/.test(await text()) && (await T()).posts === d.posts);
await declare(); await btn("Submit revision").click(); await W.getByText("Revision 2 submitted. It is waiting for review.").waitFor({ timeout: 5000 }); d = await T(); t = await text();
ok("revision: POST /theme-submissions/revise with the latest code; 'Revision 2 submitted…'; the card now reads 'Market Day Plus' revision 2 of 2; the first record is unchanged on the server", /theme-submissions\/revise$/.test((await page.evaluate(() => window.__themes.posts.at(-1).path))) && d.lastBody.code === d.rows[0].code && d.rows.some((r) => r.revision === 2 && r.name === "Market Day Plus" && r.series === d.rows[0].series) && d.rows[0].name === "Market Day" && /revision 2 of 2/.test(t) && /Your submissions · 3/.test(t));
await card("Market Day Plus").getByRole("button", { name: "Details", exact: true }).click(); await W.getByText("Revision 1 · Market Day").waitFor({ timeout: 5000 });
ok("history lists both revisions, newest first", (await text()).indexOf("Revision 2 · Market Day Plus") < (await text()).indexOf("Revision 1 · Market Day") && (await text()).includes("Revision 2 · Market Day Plus"));
await card("Market Day Plus").getByRole("button", { name: "Hide details", exact: true }).click();
await card("Market Day Plus").getByRole("button", { name: "Revise", exact: true }).click();
await page.evaluate(() => { const t = window.__themes; const last = t.rows.filter((r) => r.name === "Market Day Plus")[0]; t.seq += 1; t.rows.push({ ...last, code: "THM-" + t.seq.toString(16).toUpperCase().padStart(20, "0"), revision: 3, name: "Changed elsewhere", requestKey: "elsewhere-0001", hash: "x", created_at: new Date().toISOString() }); });
await declare(); await field("Theme name").fill("Market Day Final"); await btn("Submit revision").click(); await W.getByText(/A newer revision of this theme exists/).waitFor({ timeout: 5000 });
ok("revising from a stale record: 409 REVISION_CONFLICT in words 'A newer revision of this theme exists. Reload your submissions and revise the latest one.'; no fourth revision is recorded", (await T()).rows.filter((r) => r.series === d.rows[0].series).length === 3);
await btn("Cancel").click();

// ---- 6. withdraw with confirmation
await card("Farm Gate Two").getByRole("button", { name: "Withdraw", exact: true }).click(); const before = (await T()).posts;
ok("Withdraw asks first: 'This cannot be undone, and a withdrawn theme cannot be revised. The history is kept.'; nothing is sent until confirmed", /This cannot be undone, and a withdrawn theme cannot be revised\. The history is kept\./.test(await text()) && (await T()).posts === before);
await card("Farm Gate Two").getByRole("button", { name: "Keep it", exact: true }).click();
ok("'Keep it' sends nothing and the theme stays", (await T()).posts === before && (await T()).withdrawals === 0);
await card("Farm Gate Two").getByRole("button", { name: "Withdraw", exact: true }).click(); await card("Farm Gate Two").getByRole("button", { name: "Withdraw this theme", exact: true }).click();
await W.getByText(/was withdrawn\. Its history is kept\./).waitFor({ timeout: 5000 }); d = await T();
ok("confirmed withdrawal: POST /theme-submissions/withdraw {code}; the card shows 'Withdrawn' and offers neither Revise nor Withdraw; the record itself still exists", d.withdrawals === 1 && Object.keys(d.lastBody).join(",") === "code" && /Withdrawn/.test(await card("Farm Gate Two").innerText()) && (await card("Farm Gate Two").getByRole("button", { name: "Revise", exact: true }).count()) === 0 && (await card("Farm Gate Two").getByRole("button", { name: "Withdraw", exact: true }).count()) === 0 && d.rows.some((r) => r.name === "Farm Gate Two"));
await shot("WBD007-list-withdrawn-1280");

// ---- 7. account and organisation isolation
await btn("New theme submission").click(); await field("Theme name").fill("Unsent draft of A");
await page.click("#to-b"); await W.getByText("You have not submitted a theme").waitFor({ timeout: 5000 }); t = await text();
ok("switching to account B (another organisation) while A's form is open: B sees an empty list, no open form, and nothing A typed or submitted", /You have not submitted a theme/.test(t) && !/Market Day|Farm Gate|Unsent draft of A/.test(t) && (await W.getByRole("form").count()) === 0);
await btn("New theme submission").click(); ok("B's new form starts empty", (await field("Theme name").inputValue()) === "");
await fillGood("Hostel Welcome"); await declare(); await btn("Submit for review").click(); await W.getByText("Submitted. It is waiting for review.").waitFor({ timeout: 5000 }); d = await T();
ok("B's submission is recorded for B in organisation S-B", d.rows.at(-1).user === 202 && d.rows.at(-1).space === "S-B" && d.rows.at(-1).name === "Hostel Welcome");
await set({ delayList: 1500 }); await page.click("#to-a"); await page.waitForTimeout(150); await page.click("#to-b"); await page.waitForTimeout(2200); t = await text();
ok("stale response: A's slow list answer arriving after the switch back to B is discarded — B sees only 'Hostel Welcome'", /Hostel Welcome/.test(t) && !/Market Day|Farm Gate/.test(t));
await page.click("#to-a"); await W.getByText("Changed elsewhere").first().waitFor({ timeout: 5000 }); t = await text();
ok("back as A: A's three series are listed and B's 'Hostel Welcome' is not", /Your submissions · 3/.test(t) && !/Hostel Welcome/.test(t));

// ---- 8. roles
await page.click("#to-c"); await W.getByText("You have not submitted a theme").waitFor({ timeout: 5000 }); t = await text();
ok("account C (same organisation, web.view only): only C's own submissions are listed — none of A's", !/Market Day|Farm Gate/.test(t));
await btn("New theme submission").click(); await fillGood("Viewer Try"); await declare(); const rowsBefore = (await T()).rows.length; await btn("Submit for review").click(); await W.getByText(/cannot submit or change themes/).waitFor({ timeout: 5000 });
ok("C submitting: 403 NOT_ALLOWED in words 'Your role in this organisation cannot submit or change themes.'; nothing is recorded and what C typed stays", (await T()).rows.length === rowsBefore && (await field("Theme name").inputValue()) === "Viewer Try");
await page.click("#to-d"); await W.getByText(/does not include website work/).waitFor({ timeout: 5000 });
ok("account D (no website role): 'Your role in this organisation does not include website work, so theme submissions are not shown.'; no form or submit control is offered", (await btn("New theme submission").count()) === 0 && (await W.getByRole("form").count()) === 0);

// ---- 9. server states
await page.click("#to-a"); await set({ off: true }); await go("WBD003", {}); await go(); await W.getByText(/not available on this server yet/).waitFor({ timeout: 5000 }); const postsOff = (await T()).posts;
ok("routes not installed on the server (404): 'Theme submission is not available on this server yet. Nothing can be sent or saved from this screen.'; no form, no submit control, no pretended list", (await btn("New theme submission").count()) === 0 && !/Your submissions/.test(await text()) && (await T()).posts === postsOff);
await shot("WBD007-not-installed-1280");
await set({ off: false, failNext: { status: 500, code: "SERVER_ERROR", message: 'pg: relation "howdi_org.web_theme_submissions" does not exist' } }); await go("WBD003", {}); await go(); await W.getByText(/isn't responding right now/).waitFor({ timeout: 5000 });
ok("list read fails with 500: plain words and 'Try again'; no internal detail (table or driver text) is shown", (await btn("Try again").count()) === 1 && !/pg:|relation|howdi_org/.test(await text()));
await btn("Try again").click(); await W.getByText("Changed elsewhere").first().waitFor({ timeout: 5000 });
ok("'Try again' recovers the list", /Your submissions · 3/.test(await text()));
await set({ failNext: { status: 401, code: "SIGN_IN_REQUIRED" } }); await go("WBD003", {}); await go(); await W.getByText(/Your session has ended\. Sign in again/).waitFor({ timeout: 5000 });
ok("expired session on the list read: 'Your session has ended. Sign in again to continue.'", true);
const calls0 = await page.evaluate(() => window.__apiCalls); await page.click("#out"); await page.waitForTimeout(300); t = await text();
ok("signed out: 'Sign in to submit a theme for review…' with a Sign in button; no list, no form, no API call", /Sign in to submit a theme for review/.test(t) && !/Market Day/.test(t) && (await page.evaluate(() => window.__apiCalls)) === calls0);
ok("nothing was written to localStorage or sessionStorage by this screen", (await storageKeys()) === keys0);

// ---- 10. layout
await page.click("#to-a"); await W.getByText("Changed elsewhere").first().waitFor({ timeout: 5000 });
await card("Changed elsewhere").getByRole("button", { name: "Details", exact: true }).click(); await W.getByText("History").first().waitFor({ timeout: 5000 });
for (const width of [390, 768, 1280, 1440]) {
  await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(150);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const small = await W.getByRole("button").evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height < 32; }).length);
  ok(`list with details open at ${width}px: no horizontal scroll, the long source address wraps, no action button under 32 px tall`, over <= 0 && small === 0, `overflow=${over} small=${small}`);
  await shot(`WBD007-list-${width}`);
}
await card("Changed elsewhere").getByRole("button", { name: "Hide details", exact: true }).click(); await btn("New theme submission").click();
for (const width of [390, 768, 1280, 1440]) {
  await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(150);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(`open form at ${width}px: no horizontal scroll`, over <= 0, `overflow=${over}`); await shot(`WBD007-form-${width}`);
}
ok("no page errors", errs.length === 0, errs.join(" | "));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
