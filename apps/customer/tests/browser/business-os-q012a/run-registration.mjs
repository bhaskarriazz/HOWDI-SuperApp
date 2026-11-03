// Q-012A ORG002-ORG005 organisation registration inside ORG001 (orgRegister.jsx) against org-routes-v8.cjs, org-tenants.cjs and
// org-verification.cjs shapes (contract double through the real UI, the real lifecycle and the global fetch the screen uses).
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-registration.mjs
// Mock-backed only. Not authenticated HTTP, PostgreSQL, SMS delivery or HOWDI review acceptance. The review decision is simulated.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bizos-register-"));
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
const go = async (id) => { await page.evaluate(([x, y]) => window.__go(x, y), [id, { space: "S-A" }]); await page.locator(`[data-testid="${id}"]`).waitFor({ state: "attached", timeout: 8000 }); await wait(500); };
const reenter = async () => { await go("ORG009"); await go("ORG001"); };
const as = async (uid) => { await page.evaluate((u) => window.__setUser(u), uid); await wait(400); };
const raw = (m, p, b) => page.evaluate(([x, y, w]) => window.__raw(x, y, "S-A", w), [m, p, b]);
const hasText = async (t, ms = 4000) => { try { await page.getByText(t).first().waitFor({ state: "visible", timeout: ms }); return true; } catch { return false; } };
const screen = () => page.locator(".zk").first().evaluate((el) => el.innerText);
const row = (t) => page.locator(".zk-row").filter({ hasText: t });
const posts = async (p) => (await page.evaluate(() => window.__calls || [])).filter((c) => c.method === "POST" && c.path === p && !c.test).length;
const mineApps = async () => (await raw("GET", "/api/v8/org/applications", null)).body.applications;
const block = async (name, fn) => { try { await fn(); } catch (e) { ok(`block completed without an error: ${name}`, false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); } };
const F = () => page.locator('[data-testid="org-register"]');
const EV = () => page.locator('[data-testid="org-evidence"]');
const RS = () => page.locator('[data-testid="org-resubmit"]');
const fillDetails = async (L, v) => {
  await L.getByLabel("Registered (legal) name", { exact: true }).fill(v.legal);
  await L.getByLabel("Registration type").selectOption(v.type || "gstin");
  if ((v.type || "gstin") !== "not_registered") await L.getByLabel("Registration number", { exact: true }).fill(v.regno);
  await L.getByLabel("Address", { exact: true }).fill(v.address); await L.getByLabel("City", { exact: true }).fill(v.city);
  await L.getByLabel("State", { exact: true }).fill(v.state); await L.getByLabel("PIN code", { exact: true }).fill(v.pin);
};
const GOOD = { name: "Green Leaf Grocers", legal: "Green Leaf Grocers Pvt Ltd", regno: "27ABCDE1234F1Z5", address: "12 Market Road", city: "Pune", state: "Maharashtra", pin: "411001", position: "Proprietor" };
const fillApply = async (v) => {
  await F().getByLabel("Organisation name", { exact: true }).fill(v.name); await fillDetails(F(), v);
  await F().getByLabel("Your position in the organisation (for example Owner, Proprietor, Principal)").fill(v.position);
  await F().getByLabel("I am authorised to represent this organisation", { exact: false }).check();
};
const sendCode = async (L) => { await L.getByRole("button", { name: /Send (a|a new) code/ }).click(); await L.getByLabel("Code from your phone (4 digits)").waitFor({ state: "visible", timeout: 4000 }); };
const rawApply = (name) => raw("POST", "/api/v8/org/applications", { kind: "store", name, position_title: "Owner", authority_declared: true, contact_code: "2468",
  details: { legal_name: name + " LLP", registration_type: "not_registered", address_line: "4 Station Road", city: "Nashik", state: "Maharashtra", pincode: "422001" } });
const file = (name, mimeType, text) => ({ name, mimeType, buffer: Buffer.from(text) });
const PDF = "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n";
let A1 = "", A2 = "";

await block("ORG001 registration: empty state and kinds", async () => {
  await as(101); await go("ORG001");
  ok("registration section is shown inside ORG001", await hasText("Register an organisation"));
  ok("no applications yet: the empty state is shown", await hasText("You haven't applied for an organisation yet."));
  const radios = await F().locator('input[name="org-kind"]').count();
  ok("organisation types come from the server (store only today)", radios === 1 && (await F().getByText("Store or shop").count()) === 1, `radios=${radios}`);
});
await block("ORG002 apply: local checks, phone code, server refusal, success", async () => {
  await F().getByRole("button", { name: "Submit application" }).click(); await wait(200);
  ok("submit without a phone code asks for it, nothing sent", (await hasText("Verify your phone number with the 4-digit code.")) && (await posts("/api/v8/org/applications")) === 0);
  await sendCode(F());
  ok("sending a code calls the contact-code route once and offers a new code", (await posts("/api/v8/org/applications/contact-code")) === 1 && (await F().getByRole("button", { name: "Send a new code" }).count()) === 1);
  await F().getByLabel("Code from your phone (4 digits)").fill("2a4b");
  ok("the code field keeps digits only", (await F().getByLabel("Code from your phone (4 digits)").inputValue()) === "24");
  await F().getByLabel("Code from your phone (4 digits)").fill("1357");
  await F().getByRole("button", { name: "Submit application" }).click(); await wait(200);
  ok("with a code but empty fields: complete every field, nothing sent", (await hasText("Complete every field and the declaration.")) && (await posts("/api/v8/org/applications")) === 0);
  await fillApply(GOOD);
  await F().getByRole("button", { name: "Submit application" }).click(); await wait(500);
  ok("a wrong phone code is refused by the server in its words (401)", (await hasText("That code didn't work. Check it, or request a new one.")) && (await mineApps()).length === 0);
  await F().getByLabel("Code from your phone (4 digits)").fill("2468");
  await F().getByRole("button", { name: "Submit application" }).click(); await wait(600);
  const list = await mineApps(); A1 = list[0] && list[0].code;
  ok("the right code submits: the code is shown to the applicant", !!A1 && (await hasText(`Application submitted (${A1}). Next, add evidence of your authority below.`)), A1);
  const a = list[0] || {};
  ok("the server holds the details as typed (registration number normalised)", a.name === GOOD.name && a.details.legal_name === GOOD.legal && a.details.registration_number === GOOD.regno && a.details.pincode === GOOD.pin && a.representative.position_title === GOOD.position && a.status === "applied", JSON.stringify(a.details));
  ok("the form is cleared after submitting", (await F().getByLabel("Organisation name", { exact: true }).inputValue()) === "" && !(await F().getByLabel("I am authorised to represent this organisation", { exact: false }).isChecked()));
  ok("the list shows the application with type, code and status", (await row(A1).count()) === 1 && (await row(A1).innerText()).includes(`Store or shop · ${A1} · Submitted · waiting for review`));
  ok("evidence upload opens for the new application", (await EV().count()) === 1);
});
await block("ORG003 evidence upload", async () => {
  await EV().getByRole("button", { name: "Upload document" }).click(); await wait(200);
  ok("upload without a file: choose a file, nothing sent", (await hasText("Choose a file.")) && (await posts("/api/v8/org/applications/evidence")) === 0);
  await EV().locator('input[type="file"]').setInputFiles(file("letter.pdf", "application/pdf", PDF)); await wait(200);
  await EV().getByRole("button", { name: "Upload document" }).click(); await wait(200);
  ok("upload without a description: say what it shows, nothing sent", (await hasText("Say what the document shows.")) && (await posts("/api/v8/org/applications/evidence")) === 0);
  await EV().getByLabel("What the document shows").fill("Authorisation letter from the proprietor");
  await EV().locator('input[type="file"]').setInputFiles(file("notes.txt", "text/plain", "hello")); await wait(200);
  await EV().getByRole("button", { name: "Upload document" }).click(); await wait(500);
  ok("a file of another type is refused by the server in words", await hasText("Upload a PDF, JPG, PNG or WEBP file."));
  await EV().locator('input[type="file"]').setInputFiles(file("photo.png", "image/png", "this is not a picture")); await wait(200);
  await EV().getByRole("button", { name: "Upload document" }).click(); await wait(500);
  ok("a file whose content does not match its type is refused in words", await hasText("The file does not match its type. Upload the original document."));
  ok("refused uploads store nothing", ((await mineApps())[0].evidence || []).length === 0);
  await EV().getByLabel("Document type").selectOption("authorisation_letter");
  await EV().locator('input[type="file"]').setInputFiles(file("letter.pdf", "application/pdf", PDF)); await wait(200);
  await EV().getByRole("button", { name: "Upload document" }).click(); await wait(700);
  const ev = (await mineApps()).find((x) => x.code === A1).evidence;
  ok("a real PDF is stored on the server", ev.length === 1 && ev[0].file_name === "letter.pdf", JSON.stringify(ev));
  ok("the stored document is listed with its description", await hasText("Authorisation letter from the proprietor · letter.pdf"));
  ok("resubmitting an application without a correction request is refused (409)", (await raw("POST", "/api/v8/org/applications/resubmit", { code: A1, contact_code: "2468", position_title: "Owner", details: { legal_name: "Green Leaf", registration_type: "not_registered", address_line: "12 Market Road", city: "Pune", state: "Maharashtra", pincode: "411001" } })).body.code === "NOT_EDITABLE");
});
await block("ORG004 correction request and resubmit", async () => {
  A2 = (await rawApply("Second Shop")).body.application.code;
  await page.evaluate(([a, b]) => { window.__appDecide(a, "correction_requested", "Upload the authorisation letter signed by a director."); window.__appDecide(b, "correction_requested", "Add the shop licence."); }, [A1, A2]);
  await reenter();
  ok("the decision reason is shown to the applicant", (await hasText("Upload the authorisation letter signed by a director.")) && (await row(A1).innerText()).includes("Changes requested"));
  await row(A2).click(); await wait(300);
  ok("opening a correction shows resubmit with the details filled in", (await RS().count()) === 1 && (await RS().getByLabel("Registered (legal) name", { exact: true }).inputValue()) === "Second Shop LLP");
  await sendCode(RS()); await RS().getByLabel("Code from your phone (4 digits)").fill("2468");
  await RS().getByRole("button", { name: "Resubmit application" }).click(); await wait(500);
  ok("resubmit without any evidence is refused by the server in words", (await hasText("Add evidence of your authority before resubmitting.")) && (await mineApps()).find((x) => x.code === A2).status === "correction_requested");
  await row(A1).click(); await wait(300);
  ok("only one application is open at a time", (await RS().count()) === 1 && (await RS().getByLabel("Registered (legal) name", { exact: true }).inputValue()) === GOOD.legal);
  await RS().getByLabel("City", { exact: true }).fill("Pimpri");
  await RS().getByRole("button", { name: "Resubmit application" }).click(); await wait(200);
  ok("resubmit without a code asks for it, nothing sent", (await hasText("Enter the 4-digit code from your phone.")) && (await posts("/api/v8/org/applications/resubmit")) === 1);
  await sendCode(RS()); await RS().getByLabel("Code from your phone (4 digits)").fill("1111");
  await RS().getByRole("button", { name: "Resubmit application" }).click(); await wait(500);
  ok("a wrong code on resubmit is refused in words", await hasText("That code didn't work. Check it, or request a new one."));
  await RS().getByLabel("Code from your phone (4 digits)").fill("2468");
  await RS().getByRole("button", { name: "Resubmit application" }).click(); await wait(700);
  const a = (await mineApps()).find((x) => x.code === A1);
  ok("resubmit succeeds: back to review with the corrected details, reason cleared", a.status === "applied" && a.details.city === "Pimpri" && !a.decision, JSON.stringify(a));
  ok("after resubmitting the panel closes and the status reads waiting for review", (await RS().count()) === 0 && (await row(A1).innerText()).includes("Submitted · waiting for review") && !(await screen()).includes("Upload the authorisation letter signed by a director."));
});
await block("ORG005 rejection and the open-application limit", async () => {
  await page.evaluate((b) => window.__appDecide(b, "rejected", "The registration does not match the documents."), A2);
  await reenter();
  ok("a rejection shows its reason and that the application is closed", (await hasText("The registration does not match the documents.")) && (await hasText("This application is closed. You can submit a new application above.")) && (await row(A2).innerText()).includes("Not approved"));
  await row(A2).click(); await wait(300);
  ok("a rejected application cannot be opened for evidence or resubmit", (await EV().count()) === 0 && (await RS().count()) === 0);
  ok("adding evidence to a rejected application is refused by the server (409)", (await raw("POST", "/api/v8/org/applications/evidence", { code: A2, evidence_type: "other", description: "Late document", file: { name: "a.pdf", dataUrl: "data:application/pdf;base64," + Buffer.from(PDF).toString("base64") } })).body.code === "NOT_EDITABLE");
  await rawApply("Third Shop"); await rawApply("Fourth Shop"); await reenter();
  await fillApply({ ...GOOD, name: "Fifth Shop" }); await sendCode(F()); await F().getByLabel("Code from your phone (4 digits)").fill("2468");
  await F().getByRole("button", { name: "Submit application" }).click(); await wait(600);
  ok("a fourth open application is refused by the server in words (409)", (await hasText("You already have 3 applications waiting for review.")) && (await mineApps()).length === 4);
  ok("no internal account ids appear on the screen", !/\b(101|404|202|303|505|606|707|808|909)\b/.test(await screen()));
});
await block("account switch and availability", async () => {
  await F().getByLabel("Organisation name", { exact: true }).fill("Typed by owner_a");
  await as(404); await page.locator('[data-testid="org-register"]').waitFor({ timeout: 6000 }); await wait(500);
  const t = await screen();
  ok("another account sees none of the first account's applications", t.includes("You haven't applied for an organisation yet.") && !t.includes(A1) && !t.includes("Green Leaf"));
  ok("another account does not inherit the first account's typed name", (await F().getByLabel("Organisation name", { exact: true }).inputValue()) === "");
  await as(101); await page.locator('[data-testid="org-register"]').waitFor({ timeout: 6000 }); await wait(500);
  ok("back on the first account its applications are listed again", (await row(A1).count()) === 1);
  for (const st of [503, 404]) {
    await page.evaluate((s) => { window.__failNext = { match: "/api/v8/org/applications", status: s }; }, st); await reenter();
    ok(`a ${st} on the list says registration is not available here yet`, (await hasText("Organisation registration isn't available here yet.")) && (await F().count()) === 0);
  }
  await page.evaluate(() => { window.__failNext = { match: "/api/v8/org/applications", status: 500 }; }); await reenter();
  ok("a 500 on the list keeps the form and shows a load failure, not 'not available'", (await F().count()) === 1 && !(await screen()).includes("isn't available here yet") && (await row(A1).count()) === 0);
});
await block("mobile width", async () => {
  await page.setViewportSize({ width: 390, height: 900 }); await reenter(); await row(A1).click(); await wait(300);
  const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok("no horizontal scroll on ORG001 registration at 390px with an application open", o <= 1, String(o));
});
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
