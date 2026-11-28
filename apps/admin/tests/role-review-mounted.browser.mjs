import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

let playwrightModule;
if (process.env.PLAYWRIGHT_MODULE) {
  playwrightModule = await import(process.env.PLAYWRIGHT_MODULE);
} else {
  try {
    playwrightModule = await import("playwright");
  } catch {
    const customerPlaywright = path.resolve(repoRoot, "apps/customer/node_modules/playwright/index.js");
    playwrightModule = await import(pathToFileURL(customerPlaywright).href);
  }
}
const chromium = playwrightModule.chromium || playwrightModule.default?.chromium;
if (!chromium) throw new Error("The configured Playwright module did not export chromium.");

const defaultEvidence = path.resolve(repoRoot, "evidence/admin-role-review");
const evidence = process.env.EVIDENCE_DIR || defaultEvidence;
await fs.mkdir(evidence, { recursive: true });

const candidateBrowsers = [
  process.env.CHROMIUM_PATH,
  process.platform !== "win32" ? "/usr/bin/chromium" : null,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].filter(Boolean);

let chromiumPath = null;
for (const p of candidateBrowsers) {
  try {
    await fs.stat(p);
    chromiumPath = p;
    break;
  } catch {}
}
if (!chromiumPath) {
  try {
    chromiumPath = chromium.executablePath();
  } catch {}
}

let viteServer = null;
try {
  await fetch("http://127.0.0.1:5174/tests/browser/");
} catch {
  const { createServer } = await import("vite");
  const adminRoot = path.resolve(__dirname, "..");
  viteServer = await createServer({
    root: adminRoot,
    server: { host: "127.0.0.1", port: 5174 }
  });
  await viteServer.listen();
}

const browser = await chromium.launch({
  ...(chromiumPath ? { executablePath: chromiumPath } : {}),
  args: ["--no-sandbox"]
});
const receipts = [];
const rows = Array.from({ length: 12 }, (_, index) => {
  const number = index + 1;
  return {
    public_key: `RAP-${String(number).padStart(12, "0")}`,
    role: number === 12 ? "institute" : "teacher",
    label: number === 12 ? "Institute / College" : "Teacher",
    status: "submitted",
    fields: { skill: `Synthetic skill ${number}`, languages: "English" },
    applicant: { display_name: `Synthetic Applicant ${String(number).padStart(3, "0")}` },
    submitted_at: new Date(Date.UTC(2026, 0, number)).toISOString(),
    missing: [],
    history: [],
  };
});
const statusMap = new Map(rows.map((row) => [row.public_key, row]));
const writes = [];
let queueMode = "ok";
let detailMode = "ok";

function json(status, data) { return { status, contentType: "application/json", body: JSON.stringify(data) }; }
function counts() {
  const result = { submitted: 0, info_requested: 0, approved: 0, rejected: 0 };
  for (const row of statusMap.values()) result[row.status] = (result[row.status] || 0) + 1;
  return result;
}
async function mockApi(route) {
  const request = route.request();
  const url = new URL(request.url());
  const path = url.pathname;
  if (path === "/api/admin/staff/me") return route.fulfill(json(200, { identity: { type: "staff", display_name: "Synthetic Reviewer", staff_code: "STF-TEST", role: "operations" } }));
  if (path === "/api/admin/authz/whoami") return route.fulfill(json(200, { role_label: "reviewer", grants: [{ action: "roles.review", scope: "global" }], money_enabled: false }));
  if (path === "/api/admin/v8/roles/applications" && request.method() === "GET") {
    if (queueMode === "denied") return route.fulfill(json(403, { code: "FORBIDDEN", message: "Not permitted." }));
    if (queueMode === "unavailable") return route.fulfill(json(503, { code: "ROLE_REVIEW_UNAVAILABLE", message: "Review queue unavailable." }));
    if (queueMode === "expired") return route.fulfill(json(401, { code: "STAFF_SESSION_EXPIRED", message: "Sign in again." }));
    const status = url.searchParams.get("status") || "submitted";
    const role = url.searchParams.get("role");
    const items = [...statusMap.values()].filter((item) => item.status === status && (!role || item.role === role));
    return route.fulfill(json(200, { status, role: role || null, counts: counts(), items }));
  }
  const detail = path.match(/^\/api\/admin\/v8\/roles\/applications\/(RAP-[0-9A-F]{12})(?:\/(decide))?$/);
  if (detail && request.method() === "GET") {
    if (detailMode === "unavailable") return route.fulfill(json(503, { code: "ROLE_DETAIL_UNAVAILABLE", message: "Application detail unavailable." }));
    const item = statusMap.get(detail[1]);
    return route.fulfill(item ? json(200, { application: item }) : json(404, { code: "NOT_FOUND", message: "Application not found." }));
  }
  if (detail && detail[2] === "decide" && request.method() === "POST") {
    const body = request.postDataJSON();
    writes.push({ path, body });
    const item = statusMap.get(detail[1]);
    if (!item || item.status !== "submitted") return route.fulfill(json(409, { code: "INVALID_STATE", message: "Already reviewed." }));
    const to = { approve: "approved", reject: "rejected", request_info: "info_requested" }[body.decision];
    item.status = to;
    item.history.push({ actor: "admin · synthetic reviewer", action: to, reason: body.reason || null, at: new Date().toISOString() });
    return route.fulfill(json(200, { application: item }));
  }
  if (path === "/api/admin/staff/logout") return route.fulfill(json(200, { status: "success" }));
  return route.fulfill(json(404, { code: "NO_FIXTURE", message: `No synthetic fixture for ${path}` }));
}

try {
  for (const width of [390, 768, 1440, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 950 } });
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.route("**/api/**", mockApi);
    await page.goto("http://127.0.0.1:5174/tests/browser/#/roles");
    await page.getByRole("heading", { name: "Role verification", exact: true }).waitFor();
    await page.getByRole("button", { name: /RAP-000000000001/ }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `horizontal overflow at ${width}px`);
    assert.equal(await page.getByLabel("Search this queue", { exact: true }).count(), 1);
    assert.equal(await page.getByLabel("Role", { exact: true }).count(), 1);
    assert.equal(await page.getByLabel("Sort by", { exact: true }).count(), 1);
    await page.getByRole("button", { name: "Approve", exact: true }).waitFor();
    assert.ok((await page.getByRole("button", { name: "Approve", exact: true }).boundingBox()).height >= 44, `review action target is too small at ${width}px`);
    await page.screenshot({ path: `${evidence}/role-review-${width}.png`, fullPage: true });
    receipts.push({ width, check: "mounted queue, accessible controls, no horizontal overflow", pass: true });
    if (width === 1280) {
      const search = page.getByLabel("Search this queue", { exact: true });
      await search.fill("no matching applicant");
      await page.getByText("No matching applications right now", { exact: true }).waitFor();
      assert.equal(await page.getByRole("button", { name: /Review application/ }).count(), 0);
      await search.fill("Synthetic Applicant 005");
      assert.equal(await page.getByRole("button", { name: /RAP-000000000005/ }).count(), 1);
      await search.fill("");
      const roleFilter = page.getByLabel("Role", { exact: true });
      await roleFilter.selectOption("institute");
      await page.getByRole("button", { name: /Review application RAP-000000000012/ }).waitFor();
      assert.equal(await page.getByRole("button", { name: /Review application/ }).count(), 1);
      assert.equal(await page.getByRole("button", { name: /RAP-000000000012/ }).count(), 1);
      await roleFilter.selectOption("all");
      await page.getByLabel("Sort by", { exact: true }).selectOption("newest");
      assert.match(await page.locator('button[aria-label^="Review application"]').first().getAttribute("aria-label"), /RAP-000000000012/);
      await page.getByLabel("Sort by", { exact: true }).selectOption("oldest");
      receipts.push({ width, check: "search, empty state, role filter, newest/oldest sort", pass: true });
      assert.match(await page.getByText("Showing 1–10 of 12").textContent(), /Showing 1–10 of 12/);
      await page.getByRole("button", { name: "Next", exact: true }).click();
      assert.match(await page.getByText("Showing 11–12 of 12").textContent(), /Showing 11–12 of 12/);
      assert.equal(await page.getByRole("button", { name: /RAP-000000000012/ }).count(), 1);
      detailMode = "unavailable";
      await page.getByRole("button", { name: /RAP-000000000012/ }).click();
      await page.getByText("Application details are temporarily unavailable").waitFor();
      detailMode = "ok";
      await page.getByRole("button", { name: "Retry details", exact: true }).click();
      await page.getByText("APPLICATION", { exact: true }).waitFor();
      assert.equal(await page.getByRole("button", { name: /^Suspend/ }).count(), 0, "V8 application endpoint has no suspend decision");
      await page.getByRole("button", { name: "Ask for information", exact: true }).click();
      const confirm = page.getByRole("button", { name: "Confirm decision", exact: true });
      assert.equal(await confirm.isDisabled(), true, "request-info requires a validated reason");
      await page.getByLabel(/Decision reason/).fill("Please provide a legible institution record.");
      assert.equal(await confirm.isEnabled(), true);
      await confirm.focus();
      await page.keyboard.press("Enter");
      await page.getByRole("status").filter({ hasText: "Server recorded an information request" }).waitFor();
      assert.equal(writes.length, 1);
      assert.equal(writes[0].path, "/api/admin/v8/roles/applications/RAP-000000000012/decide");
      assert.equal(writes[0].body.decision, "request_info");
      await page.locator(".checkline").filter({ hasText: "synthetic reviewer" }).waitFor();
      const auditText = (await page.locator(".checkline").allTextContents()).join(" ");
      assert.match(auditText.toLocaleLowerCase(), /admin · synthetic reviewer.*info requested/);
      assert.equal(await page.getByText(/Role activation is not verified/).count(), 1);
      assert.equal(await page.getByRole("button", { name: "Approve", exact: true }).count(), 0, "decided record is read-only");
      receipts.push({ width, check: "public-reference detail, local pagination, confirmation, validated request-info, audit readback and no activation claim", pass: true });

      await page.getByRole("tab", { name: /Information requested/ }).click();
      await page.getByRole("button", { name: /Review application RAP-000000000012/ }).waitFor();
      assert.equal(await page.getByRole("button", { name: "Approve", exact: true }).count(), 0, "non-submitted application is read-only");
      await page.getByRole("tab", { name: /Pending review/ }).click();
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await page.getByRole("button", { name: /Review application RAP-000000000011/ }).waitFor();
      await page.getByRole("button", { name: /Review application RAP-000000000011/ }).click();
      await page.getByRole("button", { name: "Reject", exact: true }).click();
      await page.getByLabel(/Decision reason/).fill("The submitted teaching record needs correction.");
      await page.getByRole("button", { name: "Confirm decision", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "Server recorded rejection" }).waitFor();
      await page.locator(".checkline").filter({ hasText: "synthetic reviewer" }).waitFor();
      assert.equal(writes[1].body.decision, "reject");
      assert.equal(await page.getByRole("button", { name: "Reject", exact: true }).count(), 0);

      await page.getByRole("button", { name: /Review application RAP-000000000010/ }).click();
      await page.getByRole("button", { name: "Approve", exact: true }).click();
      await page.getByRole("button", { name: "Confirm decision", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "Server recorded approval" }).waitFor();
      await page.locator(".checkline").filter({ hasText: "synthetic reviewer" }).waitFor();
      assert.equal(writes[2].body.decision, "approve");
      assert.equal(await page.getByText(/Role activation is not verified/).count(), 1);
      receipts.push({ width, check: "rejection and approval confirmations, server status and audit readback", pass: true });

      queueMode = "unavailable";
      await page.getByRole("button", { name: "Refresh status" }).first().click();
      await page.getByTestId("unavailable").waitFor();
      queueMode = "ok";
      await page.getByRole("button", { name: "Retry queue" }).click();
      await page.getByRole("button", { name: /Review application RAP-000000000001/ }).waitFor();
      receipts.push({ width, check: "service-unavailable state and successful retry", pass: true });

      queueMode = "denied";
      await page.getByRole("button", { name: "Refresh status" }).first().click();
      await page.getByTestId("denied").waitFor();
      receipts.push({ width, check: "permission-denied response hides queue contents", pass: true });
      queueMode = "ok";
      await page.getByRole("button", { name: "Retry queue" }).click();
      await page.getByRole("button", { name: /Review application RAP-000000000001/ }).waitFor();
      queueMode = "expired";
      await page.getByRole("button", { name: "Refresh status" }).first().click();
      await page.getByText("Your session ended. Sign in again.", { exact: true }).waitFor();
      assert.equal(await page.getByRole("heading", { name: "Role verification", exact: true }).count(), 0);
      receipts.push({ width, check: "expired API session returns to staff sign-in and clears protected screen", pass: true });
      await page.close();
      assert.deepEqual(pageErrors, []);
      queueMode = "ok";
    } else {
      await page.close();
      assert.deepEqual(pageErrors, []);
    }
  }
} finally {
  if (browser) await browser.close();
  if (viteServer) await viteServer.close();
  await fs.writeFile(`${evidence}/results.json`, JSON.stringify({ synthetic: true, pass: receipts.filter((item) => item.pass).length, fail: receipts.filter((item) => !item.pass).length, receipts }, null, 2));
}
console.log(JSON.stringify({ synthetic: true, pass: receipts.filter((item) => item.pass).length, fail: receipts.filter((item) => !item.pass).length, evidence }));
