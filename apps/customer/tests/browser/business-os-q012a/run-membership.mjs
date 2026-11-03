// Q-012A ORG009 membership requests and ORG010 role assignment against org-membership.cjs and org-tenants.cjs (contract double through the
// real UI and the real zenApi transport). members.manage is owner-only and members.view is owner and manager, as the migrations seed them.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-membership.mjs
// Mock-backed only. Not authenticated HTTP, PostgreSQL or RLS acceptance.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bizos-members-"));
await build({ root: here, configFile: false, base: "./", logLevel: "warn", plugins: [react()], build: { outDir: out, emptyOutDir: true, minify: false } });
const srv = http.createServer((req, res) => {
  let p = path.join(out, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (p.endsWith("/")) p += "index.html";
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(out, "index.html");
  res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "text/html" }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}/`;
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT).href : "playwright");
const results = []; const ok = (n, c, x = "") => { const line = `${c ? "PASS" : "FAIL"} | ${n}${x ? " | " + x : ""}`; results.push(line); console.log("STEP", line); };
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(base, { waitUntil: "load" });
const wait = (ms) => page.waitForTimeout(ms);
const go = async (id) => { await page.evaluate(([x, y]) => window.__go(x, y), [id, { space: "S-A" }]); await page.locator(`[data-testid="${id}"]`).waitFor({ state: "attached", timeout: 8000 }); await wait(400); };
const as = async (uid) => { await page.evaluate((u) => window.__setUser(u), uid); await wait(250); };
const raw = (m, p, b) => page.evaluate(([x, y, w]) => window.__raw(x, y, "S-A", w), [m, p, b]);
const hasText = async (t, ms = 4000) => { try { await page.getByText(t).first().waitFor({ state: "visible", timeout: ms }); return true; } catch { return false; } };
const screen = () => page.locator(".zk").first().evaluate((el) => el.innerText);
const row = (t) => page.locator(".zk-row").filter({ hasText: t });
const reqs = async () => (await raw("GET", "/api/v8/org/membership/requests", null)).body.rows;
const members = async () => (await raw("GET", "/api/v8/org/members", null)).body.members;
const block = async (name, fn) => { try { await fn(); } catch (e) { ok(`block completed without an error: ${name}`, false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); } };
const change = async (h, from, to) => { const f = page.locator("form").filter({ hasText: "Change someone's role" }); await f.getByLabel("Their @handle").fill(h); await f.getByLabel("Current role").selectOption(from); await f.getByLabel("New role").selectOption(to); await f.getByRole("button", { name: "Save" }).click(); await wait(400); };

await block("ORG009 lists and decides", async () => {
  await as(101); await go("ORG009");
  const t = await screen();
  ok("ORG009 lists only pending requests by @handle with their message", t.includes("visitor_v") && t.includes("I run the evening shift") && !t.includes("visitor_w") && !/\b(909|910)\b/.test(t));
  const opts = await row("visitor_v").locator("select").locator("option").allInnerTexts();
  ok("ORG009 offers the organisation's roles from the server", ["Owner", "Manager", "Sales", "Catalogue", "Packing"].every((x) => opts.includes(x)), opts.join(","));
  ok("ORG009 shows open invitations from the server", (await hasText("Invited, not yet accepted · 1")) && (await hasText("invitee_i")));
  await row("visitor_v").locator("select").selectOption("sales");
  await row("visitor_v").getByRole("button", { name: "Approve" }).click(); await wait(400);
  const j1 = (await reqs()).find((r) => r.id === "1");
  ok("ORG009 approves with the chosen role on the server", (await hasText("Approved. They are now a member.")) && j1.status === "approved" && j1.role_given === "sales", JSON.stringify(j1));
  ok("ORG009 the approved person is now a member with that role", (await members()).some((m) => m.handle === "visitor_v" && m.role === "sales"));
  ok("ORG009 the approved request leaves the pending list", (await row("visitor_v").count()) === 0);
  await row("owner_a").getByRole("button", { name: "Approve" }).click(); await wait(400);
  ok("ORG009 refuses deciding your own request (403 SELF_APPROVAL) in words", await hasText("Someone else must decide your own request."));
  ok("ORG009 a settled request cannot be decided again (409)", (await raw("POST", "/api/v8/org/membership/requests/decide", { id: "3", decision: "approve", role: "sales" })).body.code === "BAD_TRANSITION");
  await row("owner_a").getByRole("button", { name: "Decline" }).click(); await wait(400);
  ok("ORG009 declining your own request is refused too", (await reqs()).find((r) => r.id === "2").status === "pending");
});
await block("ORG010 role changes", async () => {
  await as(101); await go("ORG010");
  const t = await screen();
  ok("ORG010 lists members by @handle and role label, no internal ids", t.includes("visitor_v") && t.includes("Sales · Active") && t.includes("owner_a") && !/\b(101|404|505|606|707|808|909)\b/.test(t));
  await change("visitor_v", "sales", "catalog");
  ok("ORG010 changes a role on the server", (await hasText("Role changed.")) && (await members()).some((m) => m.handle === "visitor_v" && m.role === "catalog"));
  await change("owner_a", "owner", "manager");
  ok("ORG010 refuses changing your own role (422) in words", await hasText("You can’t change your own role here."));
  await change("visitor_v", "owner", "manager");
  ok("ORG010 refuses a role the person does not hold (404) in words", await hasText("That person does not hold that role here."));
  await change("visitor_v", "catalog", "catalog");
  ok("ORG010 refuses a change to the same role (409) in words", await hasText("They already have that role."));
  await change("owner_x", "owner", "manager");
  ok("ORG010 an owner can change another owner while one owner remains", (await members()).some((m) => m.handle === "owner_x" && m.role === "manager"));
});
await block("roles without members.manage", async () => {
  await as(606); await go("ORG009");
  ok("manager (members.view, no members.manage): join requests refused in words", await hasText("Your role here doesn't include join requests."));
  await go("ORG010");
  ok("manager: the member list is readable", await hasText("owner_a"));
  await change("visitor_v", "catalog", "packing");
  ok("manager: a role change is refused by the server in words", (await hasText("Your role cannot do this.")) && (await members()).some((m) => m.handle === "visitor_v" && m.role === "catalog"));
  await as(404); await go("ORG010");
  ok("sales role (no members.view): the member list is refused in words", await hasText("Your role here doesn't include members."));
});
await block("mobile width", async () => {
  await page.setViewportSize({ width: 390, height: 900 }); await as(101); const bad = [];
  for (const id of ["ORG009", "ORG010"]) { await go(id); const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 1) bad.push(`${id}@${o}`); }
  ok("no horizontal scroll on ORG009 and ORG010 at 390px", bad.length === 0, bad.join(" "));
});
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
