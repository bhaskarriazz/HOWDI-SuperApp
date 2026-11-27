// Run after the Admin build. Set PLAYWRIGHT_MODULE to the local Playwright ESM entry if needed.
// This runs the built Admin app. All staff credentials, sessions, grants, and API data are synthetic.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const dist = process.env.ADMIN_DIST || fileURLToPath(new URL("../dist/", import.meta.url));
const out = process.env.EVIDENCE_DIR || "/tmp/howdi-admin-integration";
await mkdir(out, { recursive: true });
const mount = "/admin/";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const file = pathname === mount ? "index.html" : pathname.startsWith(mount) ? pathname.slice(mount.length) : "";
  if (!/^(index\.html|assets\/[\w.-]+)$/.test(file)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const contents = await readFile(path.join(dist, file));
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" }).end(contents);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const sessionKey = "howdi-admin-session-v1";
const staffToken = "synthetic-browser-session";
const stamp = "2026-11-26T08:00:00.000Z";
// These are grant profiles for module coverage, rather than privileges implied by a role title.
// The platform profiles below use a super_admin identity, with deliberately restricted grants.
const grantProfiles = {
  super_admin: ["users.read.masked", "moderation.read", "support.case.read", "support.case.update", "staff.read", "staff.grant", "staff.suspend", "roles.review", "boost.read", "safety.read", "subscriptions.read"],
  operations: ["learn.read", "roles.review", "boost.read", "subscriptions.read", "safety.read", "support.case.read"],
  finance: ["finance.read", "subscriptions.read"],
  support: ["users.read.masked", "support.case.read", "support.case.update", "support.access.read"],
  reviewer: ["support.case.read", "audit.read"],
  audit_only: ["audit.read"],
};
const orgStaff = { id: "22", staff_code: "STF-TARGET", display_name: "Example Operator", role: "support", status: "active", organization_id: "412" };
const account = { account_ref: "USR-browser-fixture", display_name: "Asha Example", public_handle: "@ashareview", account_type: { name: "Personal" }, account_status: "ACTIVE", email: "a***@example.invalid", phone: "—" };
const supportCase = { case_id: "208", module: "CONNECT", subject: "Caption review for a community story", priority: "NORMAL", status: "OPEN", assigned_staff_code: null, assigned_to_me: false, created_at: stamp };
const report = { code: "MOD-208", entity_type: "POST", status: "OPEN", reason: "Harassment", reported_at: stamp, reporter: "@classdemo", similar_open: 0, assigned_to: null };
const initialApi = (url, role, grantProfile) => {
  switch (url.pathname) {
    case "/api/admin/staff/me":
      return { identity: { type: "staff", role, display_name: "Synthetic Staff", staff_code: "STF-FIXTURE" } };
    case "/api/admin/authz/whoami":
      return { role_label: role, staff_code: "STF-FIXTURE", grants: grantProfiles[grantProfile].map((action) => ({ action, scope: "global" })), money_enabled: false };
    case "/api/admin/users": {
      const offset = Number(url.searchParams.get("offset"));
      const q = url.searchParams.get("q");
      const status = url.searchParams.get("status");
      if (q && q !== "@ashareview" || status && status !== "ACTIVE") return { users: [], count: 0 };
      return { users: [offset ? { ...account, display_name: "Next Account", public_handle: "@nextaccount" } : account], count: q ? 1 : 26 };
    }
    case "/api/admin/users/ref/USR-browser-fixture": return { user: account };
    case "/api/admin/users/ref/USR-browser-fixture/status-history": return { history: [] };
    case "/api/admin/users/status-review": return { reviews: [], pending: 0 };
    case "/api/admin/support-cases": return { count: 1, cases: [supportCase] };
    case "/api/admin/support-cases/208": return { item: supportCase, events: [] };
    case "/api/admin/v165c/support":
      return { items: [
        { module: "CONNECT", subject: "Caption review for a community story", priority: "NORMAL", status: "OPEN", created_at: stamp },
        { module: "SHOP", subject: "Seller catalogue help", priority: "HIGH", status: "RESOLVED", created_at: stamp },
      ] };
    case "/api/admin/learn-earn/overview":
      return { overview: {
        courses: { total: 3, active: 3, published: 2, unpublished: 1 },
        enrollments: { total: 4, enrolled: 1, in_progress: 2, completed: 1 },
        teachers: { total: 1, submitted: 1, under_review: 0, approved: 0, changes_required: 0, rejected: 0, suspended: 0 },
        incidents: { total: 0, open: 0, high_or_critical_open: 0 },
      } };
    case "/api/admin/v165c/audit": return { audit: [{ action: "STAFF_SIGNIN", entity_type: "staff", created_at: stamp }] };
    case "/api/admin/moderation/summary": return { counts: { OPEN: 1, IN_REVIEW: 0, ESCALATED: 0, RESOLVED: 0 } };
    case "/api/admin/moderation/reports": return { items: [report] };
    case "/api/admin/moderation/reports/MOD-208": return { report, timeline: [] };
    case "/api/admin/hpay/oversight":
      return { overview: { latestRun: { number: "RUN-TEST-1", status: "COMPLETE", issues: 0, createdAt: stamp },
        programTotals: [{ program: "Learn programme", gross: 100, fees: 2, deductions: 8, net: 90, paid: 0, unpaid: 90 }],
        exceptionSummary: { open: 1, acknowledged: 0, inReview: 0, resolved: 0, unresolvedCritical: 0, unresolvedWarning: 1 } } };
    case "/api/admin/v8/roles/applications": return { counts: { submitted: 2 }, applications: [] };
    case "/api/admin/boosts": return { counts: { pending: 3, approved: 0 } };
    case "/api/admin/subscriptions": return { plans: [], features: [], matrix: [] };
    case "/api/admin/smartview": return { reports: [] };
    case "/api/shop/v162d/admin/queues": return { disputes: [] };
    case "/api/admin/staff/logout": return {};
    default: throw new Error(`Missing fixture for ${url.pathname}`);
  }
};

let browser;
const receipts = [];
const pageErrors = [];
const unhandledRequests = [];
const requests = [];
const syntheticWrites = [];
const isMobile = (width) => width <= 768;

async function show(locator) {
  await locator.waitFor({ state: "visible" });
}
function navigation(page) {
  return page.getByRole("navigation", { name: "Admin navigation", includeHidden: true });
}
async function openDrawer(page) {
  const button = page.locator('button[aria-label="Open navigation menu"]');
  if (!await button.isVisible()) return null;
  if (await button.getAttribute("aria-expanded") !== "true") await button.click();
  await show(navigation(page).getByRole("link", { name: "Overview", exact: true }));
  return button;
}
async function navigate(page, label, heading) {
  await openDrawer(page);
  const link = navigation(page).getByRole("link", { name: label, exact: true });
  await link.click();
  await show(page.getByRole("heading", { name: heading, exact: true, level: 1 }));
  assert.equal(await navigation(page).locator('[aria-current="page"]').textContent(), label);
}
async function layout(page, width) {
  const metrics = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    main: Math.round(document.querySelector("main").getBoundingClientRect().width),
    header: Math.round(document.querySelector(".topbar").getBoundingClientRect().right),
  }));
  assert.equal(metrics.viewport, width);
  assert.ok(metrics.document <= width, `Document overflows at ${width}px: ${JSON.stringify(metrics)}`);
  assert.ok(metrics.main > 0 && metrics.header <= width, "Main and header fit the viewport");
  return metrics;
}
async function capture(page, filename) {
  await page.screenshot({ path: path.join(out, filename), animations: "disabled" });
  return filename;
}

async function scenario(name, { width = 390, role, grantProfile = role, theme = "light", route = "", seeded = true, override }, task) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(4500);
  page.on("pageerror", (error) => pageErrors.push({ name, message: error.message }));
  if (seeded) await page.addInitScript(([key, token]) => sessionStorage.setItem(key, token), [sessionKey, staffToken]);
  await context.route("**/*", async (handler) => {
    const request = handler.request();
    const url = new URL(request.url());
    if (url.origin !== base) {
      unhandledRequests.push({ name, url: url.origin, reason: "Unexpected external request" });
      await handler.abort();
      return;
    }
    if (!url.pathname.startsWith("/api/")) return handler.continue();
    const method = request.method();
    const authenticated = request.headers()["x-howdi-admin-token"] === staffToken;
    const entry = { scenario: name, method, pathname: url.pathname, query: url.search, authenticated };
    requests.push(entry);
    if (method !== "GET") syntheticWrites.push(entry);
    const respond = (data, status = 200) => handler.fulfill({ status, json: { status: status >= 400 ? "error" : "success", ...data } });
    try {
      const handled = await override?.({ url, method, request, respond, handler, authenticated });
      if (handled) return;
      if (!authenticated) return respond({ code: "STAFF_SESSION_REQUIRED" }, 401);
      return respond(initialApi(url, role, grantProfile));
    } catch (error) {
      unhandledRequests.push({ name, pathname: url.pathname, message: error.message });
      return respond({ code: "FIXTURE_UNEXPECTED_REQUEST" }, 500);
    }
  });
  try {
    await page.goto(`${base}${mount}#/${route}${theme === "dark" ? "?theme=dark" : ""}`);
    const result = await task(page);
    receipts.push({ name, width, role, grantProfile, theme, result: "PASS", ...result });
    console.log(`PASS ${name}`);
  } catch (error) {
    const filename = `failed-${name.replace(/[^\w-]/g, "-")}.png`;
    await capture(page, filename).catch(() => {});
    receipts.push({ name, width, role, grantProfile, theme, result: "FAIL", message: error.message, screenshot: filename });
    console.error(`FAIL ${name}: ${error.message}`);
  } finally {
    await context.close();
  }
}

try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
  for (const width of [390, 768, 1280, 1440]) {
    for (const theme of ["light", "dark"]) {
      await scenario(`users-${width}-${theme}`, { width, theme, role: "super_admin" }, async (page) => {
        await show(page.getByRole("heading", { name: "Overview", exact: true }));
        await show(page.getByTestId("card-Boost approvals pending").getByText("3", { exact: true }));
        const overview = await capture(page, `overview-${width}-${theme}.png`);
        await navigate(page, "Users & Identity", "Users & Identity");
        await show(page.getByText("@ashareview", { exact: true }));
        assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
        if (width === 390) {
          const table = page.getByRole("region", { name: "Scrollable users and accounts table" });
          const dimensions = await table.evaluate((element) => ({ client: element.clientWidth, content: element.scrollWidth }));
          assert.ok(dimensions.content > dimensions.client, "The seven-column directory scrolls inside its labelled region on mobile");
          await table.focus();
          assert.ok(await table.evaluate((element) => element === document.activeElement), "The mobile table scroll region is keyboard focusable");
        }
        const screenshot = await capture(page, `users-${width}-${theme}.png`);
        const metrics = await layout(page, width);
        if (theme === "light") {
          await page.getByRole("button", { name: "Next", exact: true }).click();
          await show(page.getByText("@nextaccount", { exact: true }));
          await page.getByRole("button", { name: "Previous", exact: true }).click();
          await show(page.getByText("@ashareview", { exact: true }));
          await page.getByRole("textbox", { name: "Search users by name or public handle" }).fill("@ashareview");
          await page.getByRole("button", { name: "Search", exact: true }).click();
          await show(page.getByText("1–1 of 1", { exact: true }));
          await page.getByRole("combobox", { name: "Filter by account status" }).selectOption("SUSPENDED");
          await show(page.getByText("No matching accounts on this page."));
          await page.getByRole("combobox", { name: "Filter by account status" }).selectOption("ACTIVE");
          await show(page.getByText("@ashareview", { exact: true }));
          await page.getByRole("button", { name: "View", exact: true }).click();
          await show(page.getByTestId("account-detail").getByRole("heading", { name: "Asha Example" }));
          assert.equal(await page.getByRole("button", { name: "Suspend account" }).count(), 0);
        }
        if (isMobile(width)) {
          const trigger = await openDrawer(page);
          assert.ok(trigger, "Drawer uses the mobile navigation trigger");
          assert.ok(await navigation(page).locator('[aria-current="page"]').evaluate((el) => el === document.activeElement));
          await page.keyboard.press("Escape");
          assert.equal(await trigger.getAttribute("aria-expanded"), "false");
          assert.ok(await trigger.evaluate((el) => el === document.activeElement));
        }
        return { screenshots: [overview, screenshot], metrics };
      });
    }
  }

  for (const width of [390, 768, 1280, 1440]) {
    await scenario(`operations-module-${width}`, { width, role: "super_admin", grantProfile: "operations" }, async (page) => {
      await show(page.getByRole("heading", { name: "Overview", exact: true }));
      await openDrawer(page);
      assert.equal(await navigation(page).getByRole("link", { name: "HPay/Finance", exact: true }).count(), 0);
      assert.equal(await navigation(page).getByRole("link", { name: "Staff admin roles", exact: true }).count(), 0);
      await navigate(page, "Learn & Earn", "Learn & Earn overview");
      await show(page.getByTestId("learn-overview-metrics"));
      assert.match(await page.getByRole("region", { name: "Courses" }).innerText(), /Published\s+2/);
      return { screenshot: await capture(page, `operations-learn-${width}-light.png`), metrics: await layout(page, width) };
    });

    await scenario(`finance-read-only-${width}`, { width, role: "super_admin", grantProfile: "finance", theme: "dark" }, async (page) => {
      await show(page.getByRole("heading", { name: "Overview", exact: true }));
      await openDrawer(page);
      assert.equal(await navigation(page).getByRole("link", { name: "Users & Identity", exact: true }).count(), 0);
      await navigate(page, "HPay/Finance", "Financial records");
      await show(page.getByRole("table", { name: "HPay program totals" }));
      await show(page.getByTestId("hpay-read-only"));
      assert.equal(await page.getByRole("button", { name: /approve refund|release payout|send payment/i }).count(), 0);
      return { screenshot: await capture(page, `finance-${width}-dark.png`), metrics: await layout(page, width) };
    });
  }

  let ownedCase = { ...supportCase };
  const caseActions = [];
  await scenario("customer-support-search-and-cases", {
    width: 390, role: "super_admin", grantProfile: "support", theme: "dark",
    override: async ({ url, method, request, respond, authenticated }) => {
      if (url.pathname === "/api/admin/support-cases" && method === "GET") {
        const status = url.searchParams.get("status");
        const cases = !status || status === ownedCase.status ? [ownedCase] : [];
        await respond({ count: cases.length, cases });
      } else if (url.pathname === "/api/admin/support-cases/208" && method === "GET") {
        await respond({ item: ownedCase, events: [] });
      } else if (url.pathname === "/api/admin/support-cases/208" && method === "PATCH") {
        assert.ok(authenticated);
        const body = request.postDataJSON();
        caseActions.push(body.action);
        if (body.action === "claim") {
          assert.equal(ownedCase.assigned_to_me, false);
          ownedCase = { ...ownedCase, assigned_staff_code: "STF-FIXTURE", assigned_to_me: true };
          await respond({ case_id: "208", action: "CLAIMED", case_status: ownedCase.status, assigned_to_me: true });
        } else if (body.action === "status") {
          assert.equal(ownedCase.assigned_to_me, true);
          assert.equal(body.status, "IN_PROGRESS");
          ownedCase = { ...ownedCase, status: body.status };
          await respond({ case_id: "208", action: "STATUS_CHANGED", case_status: body.status, assigned_to_me: true });
        } else throw new Error("Unexpected synthetic case mutation");
      } else return false;
      return true;
    },
  }, async (page) => {
    await show(page.getByRole("heading", { name: "Overview", exact: true }));
    await navigate(page, "Support", "Support queue");
    await show(page.getByText("Seller catalogue help", { exact: true }));
    await page.getByRole("searchbox", { name: "Search support queue" }).fill("Caption");
    await show(page.getByText("Caption review for a community story", { exact: true }));
    assert.equal(await page.getByText("Seller catalogue help", { exact: true }).count(), 0);
    const support = await capture(page, "support-queue-390-dark.png");
    await navigate(page, "Support cases", "Cases & Support");
    await show(page.getByRole("button", { name: "New case" }));
    await page.getByRole("tab", { name: "Resolved" }).click();
    await show(page.getByText("No support cases right now", { exact: true }));
    await page.getByRole("tab", { name: "Open", exact: true }).click();
    await show(page.getByRole("button", { name: "208", exact: true }));
    const caseSearch = page.getByRole("searchbox", { name: "Search loaded case IDs or references" });
    await caseSearch.fill("999");
    await show(page.getByText("No matching loaded cases right now", { exact: true }));
    await caseSearch.fill("208");
    await page.getByRole("button", { name: "208", exact: true }).click();
    await show(page.getByRole("button", { name: "Claim case" }));
    assert.equal(await page.getByRole("button", { name: "Set In Progress", exact: true }).count(), 0);
    await page.getByRole("button", { name: "Claim case" }).click();
    const statusButton = page.getByRole("button", { name: "Set In Progress", exact: true });
    await show(statusButton);
    await statusButton.click();
    const detail = page.getByTestId("case-detail");
    await show(detail.getByText("In Progress", { exact: false }).first());
    assert.deepEqual(caseActions, ["claim", "status"]);
    return { screenshots: [support, await capture(page, "support-case-390-dark.png")], metrics: await layout(page, 390) };
  });

  await scenario("reviewer-read-only-and-direct-denied", { width: 768, role: "super_admin", grantProfile: "reviewer", route: "x/support-cases" }, async (page) => {
    await show(page.getByRole("heading", { name: "Cases & Support" }));
    await page.getByRole("button", { name: "208", exact: true }).click();
    await show(page.getByRole("heading", { name: "Caption review for a community story" }));
    assert.equal(await page.getByRole("button", { name: /New case|Claim case|Set in progress/i }).count(), 0);
    const screenshot = await capture(page, "reviewer-read-only-768-light.png");
    await page.evaluate(() => { window.location.hash = "#/x/hpay"; });
    await show(page.getByTestId("denied"));
    assert.ok(!requests.some((item) => item.scenario === "reviewer-read-only-and-direct-denied" && item.pathname === "/api/admin/hpay/oversight"));
    return { screenshot };
  });

  for (const [role, route, action, navItem, api] of [
    ["operations", "x/learn", "learn.read", "Learn & Earn", "/api/admin/learn-earn/overview"],
    ["finance", "x/hpay", "finance.read", "HPay/Finance", "/api/admin/hpay/oversight"],
    ["support", "x/support", "support.case.read", "Support", "/api/admin/v165c/support"],
    ["reviewer", "x/audit", "audit.read", "Audit & Security", "/api/admin/v165c/audit"],
  ]) {
    const name = `org-scoped-${role}-platform-denied`;
    await scenario(name, {
      width: 1280, role, route,
      override: async ({ url, respond }) => {
        if (url.pathname !== "/api/admin/authz/whoami") return false;
        await respond({ grants: [{ action, scope: "org:412" }] });
        return true;
      },
    }, async (page) => {
      await show(page.getByTestId("denied"));
      assert.equal(await navigation(page).getByRole("link", { name: navItem, exact: true }).count(), 0);
      assert.ok(!requests.some((item) => item.scenario === name && item.pathname === api));
      return { screenshot: await capture(page, `${name}-1280-light.png`) };
    });
  }

  await scenario("org-scoped-staff-read", {
    width: 768, role: "reviewer", route: "staff-roles",
    override: async ({ url, respond }) => {
      if (url.pathname === "/api/admin/authz/whoami") await respond({ grants: [{ action: "staff.read", scope: "org:412" }] });
      else if (url.pathname === "/api/admin/staff") await respond({ staff: [orgStaff] });
      else if (url.pathname === "/api/admin/staff/22/grants") await respond({ grants: [] });
      else return false;
      return true;
    },
  }, async (page) => {
    await show(page.getByRole("heading", { name: "Staff admin roles", exact: true }));
    await show(page.getByText(/STF-TARGET · Example Operator/));
    await page.getByRole("button", { name: "Permissions", exact: true }).click();
    await show(page.getByText("No active permissions.", { exact: true }));
    assert.equal(await page.getByRole("button", { name: /Invite with|Suspend|Reactivate|Revoke|Remove|^Add$/i }).count(), 0);
    assert.ok(!requests.some((row) => row.scenario === "org-scoped-staff-read" && row.pathname === "/api/admin/authz/catalogue"));
    return { screenshot: await capture(page, "staff-scoped-768-light.png") };
  });

  let suspendRequests = 0;
  let verified = false;
  let suspended = false;
  await scenario("staff-mutation-step-up-and-manual-retry", {
    width: 1280, role: "super_admin", route: "staff-roles",
    override: async ({ url, request, authenticated, respond }) => {
      if (url.pathname === "/api/admin/staff") {
        assert.ok(authenticated);
        await respond({ staff: [{ ...orgStaff, status: suspended ? "suspended" : "active" }] });
      } else if (url.pathname === "/api/admin/authz/catalogue") {
        await respond({ actions: [], roles: { support: { global: false, reference_actions: [] } }, money_enabled: false });
      } else if (url.pathname === "/api/admin/staff/22/suspend") {
        assert.ok(authenticated);
        suspendRequests++;
        if (!verified) await respond({ code: "STEP_UP_REQUIRED" }, 403);
        else {
          suspended = true;
          await respond({});
        }
      } else if (url.pathname === "/api/admin/staff/me/step-up") {
        assert.ok(authenticated);
        if (request.postDataJSON().code !== "123456") await respond({ code: "STAFF_AUTH_FAILED" }, 401);
        else {
          verified = true;
          await respond({ step_up_valid_seconds: 300 });
        }
      } else return false;
      return true;
    },
  }, async (page) => {
    await page.getByRole("button", { name: "Suspend", exact: true }).click();
    const field = page.getByLabel("6-digit authenticator code", { exact: true });
    await field.fill("111111");
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await show(page.getByRole("alert").getByText(/That code didn’t work/));
    assert.ok(await page.evaluate((key) => Boolean(sessionStorage.getItem(key)), sessionKey));
    await field.fill("123456");
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await show(page.getByText("Authenticator verified. Return to the action and retry it.", { exact: true }));
    assert.equal(suspendRequests, 1, "Step-up must never replay a rejected mutation");
    const screenshot = await capture(page, "staff-step-up-1280-light.png");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await page.getByRole("button", { name: "Suspend", exact: true }).click();
    await show(page.getByText("Suspended. Their sessions were ended.", { exact: true }));
    assert.equal(suspendRequests, 2);
    return { screenshot, syntheticMutationAttempts: suspendRequests };
  });

  await scenario("connect-report-code-and-theme", { width: 1440, role: "super_admin", route: "x/connect", theme: "dark" }, async (page) => {
    await show(page.getByRole("button", { name: "MOD-208", exact: true }));
    const lookup = page.getByRole("searchbox", { name: "Search report code", exact: true });
    await lookup.fill("mod-208");
    await lookup.press("Enter");
    await show(page.getByRole("heading", { name: /^MOD-208/ }));
    assert.match(new URL(page.url()).hash, /theme=dark/);
    assert.match(new URL(page.url()).hash, /report=MOD-208/);
    const accountMenu = page.getByRole("button", { name: /^Account menu:/ });
    await accountMenu.click();
    await page.getByRole("button", { name: "Light theme", exact: true }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
    await show(page.getByRole("heading", { name: /^MOD-208/ }));
    assert.match(new URL(page.url()).hash, /report=MOD-208/);
    return { screenshot: await capture(page, "moderation-report-1440-light.png") };
  });

  let releaseQueue;
  let queueMode = "loading";
  const queueGate = new Promise((resolve) => { releaseQueue = resolve; });
  await scenario("loading-empty-unavailable-denied-recovery", {
    width: 768, role: "super_admin", grantProfile: "support", route: "x/support",
    override: async ({ url, respond }) => {
      if (url.pathname !== "/api/admin/v165c/support") return false;
      if (queueMode === "loading") await queueGate;
      if (queueMode === "unavailable") await respond({ code: "SERVICE_UNAVAILABLE", message: "Synthetic queue temporarily unavailable." }, 503);
      else if (queueMode === "denied") await respond({ code: "FORBIDDEN", message: "Synthetic server-side denial." }, 403);
      else if (queueMode === "invalid") await respond({ items: null });
      else await respond({ items: [] });
      return true;
    },
  }, async (page) => {
    try {
      await show(page.getByText("Loading support queue…", { exact: true }));
      queueMode = "empty";
      releaseQueue();
      await show(page.getByText("No support requests right now", { exact: true }));
      const refresh = page.getByRole("button", { name: "Refresh", exact: true });
      queueMode = "unavailable";
      await refresh.click();
      await show(page.getByTestId("unavailable"));
      const screenshot = await capture(page, "support-unavailable-768-light.png");
      queueMode = "invalid";
      await refresh.click();
      await show(page.getByRole("alert").getByText("Couldn't load support queue", { exact: true }));
      queueMode = "denied";
      await refresh.click();
      await show(page.getByTestId("denied"));
      queueMode = "empty";
      await refresh.click();
      await show(page.getByText("No support requests right now", { exact: true }));
      return { screenshot };
    } finally {
      releaseQueue();
    }
  });

  let dashboardSupportReads = 0;
  await scenario("staff-sign-in-mfa-expired-session", {
    width: 390, role: "super_admin", grantProfile: "support", seeded: false,
    override: async ({ url, method, request, respond, authenticated }) => {
      if (url.pathname === "/api/admin/staff/login") {
        assert.equal(method, "POST");
        assert.equal(authenticated, false);
        assert.equal(request.postDataJSON().email, "qa-staff@example.invalid");
        await respond({ status: "mfa_required", step: "verify", pending_token: "synthetic-mfa" });
        return true;
      }
      if (url.pathname === "/api/admin/staff/mfa/verify") {
        assert.deepEqual(request.postDataJSON(), { pending_token: "synthetic-mfa", code: "123456" });
        await respond({ token: staffToken });
        return true;
      }
      if (url.pathname === "/api/admin/v165c/support") {
        assert.equal(authenticated, true);
        // The permission-gated Overview now reads a recent support summary;
        // expire the session on the explicit Support route visit below.
        dashboardSupportReads++;
        if (dashboardSupportReads === 1) { await respond({ items: [] }); return true; }
        await respond({ code: "SESSION_EXPIRED" }, 401);
        return true;
      }
      return false;
    },
  }, async (page) => {
    await show(page.getByRole("form", { name: "STAFF SIGN-IN" }));
    const screenshot = await capture(page, "staff-sign-in-390-light.png");
    await page.getByLabel("Work email").fill("qa-staff@example.invalid");
    await page.getByLabel("Password", { exact: true }).fill("synthetic-browser-only");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await show(page.getByRole("form", { name: "TWO-STEP VERIFICATION" }));
    await page.getByLabel("6-digit code from your authenticator").fill("123456");
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await show(page.getByRole("heading", { name: "Overview", exact: true }));
    await openDrawer(page);
    await navigation(page).getByRole("link", { name: "Support", exact: true }).click();
    await show(page.getByText("Your session ended. Sign in again.", { exact: true }));
    assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), sessionKey), null);
    assert.equal(await page.getByRole("heading", { name: "Overview", exact: true }).count(), 0);
    return { screenshot };
  });

  // W28-02: Home tiles follow the authenticated permission grants and open
  // their existing Admin routes. The audit-only profile exercises auditor
  // capability without inventing an unsupported staff role identifier.
  await scenario("dashboard-operations-grants", {
    width: 768, role: "operations", grantProfile: "operations", theme: "light",
  }, async (page) => {
    await show(page.getByRole("heading", { name: "Overview", exact: true }));
    await show(page.getByTestId("card-Learn courses").getByText("3", { exact: true }));
    assert.equal(await page.getByTestId("card-Open disputes").count(), 0);
    const dashboardScreenshot = await capture(page, "dashboard-operations-768-light.png");
    await page.getByTestId("card-Learn courses").focus();
    assert.equal(await page.getByTestId("card-Learn courses").evaluate((element) => element === document.activeElement), true);
    assert.equal(await page.getByTestId("card-Learn courses").getAttribute("href"), "#/x/learn");
    await page.keyboard.press("Enter");
    await show(page.getByRole("heading", { name: "Learn & Earn overview", exact: true }));
    return { screenshots: [dashboardScreenshot, await capture(page, "dashboard-operations-learn-768-light.png")], metrics: await layout(page, 768) };
  });

  await scenario("dashboard-finance-grants", {
    width: 1280, role: "finance", grantProfile: "finance", theme: "dark",
  }, async (page) => {
    await show(page.getByRole("heading", { name: "Overview", exact: true }));
    await show(page.getByTestId("card-Open disputes"));
    await show(page.getByTestId("card-Subscription plans"));
    assert.equal(await page.getByTestId("card-Recent support items").count(), 0);
    assert.equal(await page.getByTestId("card-Recent audit events").count(), 0);
    const scenarioRequests = requests.filter((request) => request.scenario === "dashboard-finance-grants");
    assert.ok(scenarioRequests.some((request) => request.pathname === "/api/shop/v162d/admin/queues"));
    assert.ok(!scenarioRequests.some((request) => ["/api/admin/v165c/support", "/api/admin/v165c/audit"].includes(request.pathname)));
    return { screenshot: await capture(page, "dashboard-finance-1280-dark.png"), metrics: await layout(page, 1280) };
  });

  await scenario("dashboard-support-grants", {
    width: 390, role: "support", grantProfile: "support", theme: "light",
  }, async (page) => {
    await show(page.getByTestId("card-Recent support items").getByText("2", { exact: true }));
    assert.equal(await page.getByTestId("card-Subscription plans").count(), 0);
    const dashboardScreenshot = await capture(page, "dashboard-support-390-light.png");
    await page.getByTestId("card-Recent support items").click();
    await show(page.getByRole("heading", { name: "Support queue", exact: true }));
    return { screenshots: [dashboardScreenshot, await capture(page, "support-queue-390-light.png")], metrics: await layout(page, 390) };
  });

  await scenario("dashboard-reviewer-audit-grant", {
    width: 1440, role: "reviewer", grantProfile: "audit_only", theme: "dark",
  }, async (page) => {
    await show(page.getByTestId("card-Recent audit events").getByText("1", { exact: true }));
    assert.equal(await page.getByTestId("card-Recent support items").count(), 0);
    assert.equal(await page.getByTestId("card-Learn courses").count(), 0);
    const scenarioRequests = requests.filter((request) => request.scenario === "dashboard-reviewer-audit-grant");
    assert.deepEqual(scenarioRequests.map((request) => request.pathname).sort(), ["/api/admin/v165c/audit", "/api/admin/authz/whoami", "/api/admin/staff/me"].sort());
    const dashboardScreenshot = await capture(page, "dashboard-audit-only-1440-dark.png");
    await page.getByTestId("card-Recent audit events").click();
    await show(page.getByRole("heading", { name: "Audit & Security", exact: true }));
    return { screenshots: [dashboardScreenshot, await capture(page, "audit-reviewer-1440-dark.png")], metrics: await layout(page, 1440) };
  });
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  const failed = receipts.filter((row) => row.result === "FAIL").length;
  await writeFile(path.join(out, "browser-results.json"), JSON.stringify({
    fixture: "Built Admin React application served under /admin/ with synthetic staff sessions and intercepted same-origin /api responses",
    passed: receipts.length - failed, failed, pageErrors, unhandledRequests, syntheticWrites, receipts,
  }, null, 2) + "\n");
  console.log(`${receipts.length - failed}/${receipts.length} scenarios passed. Page errors: ${pageErrors.length}. Unexpected requests: ${unhandledRequests.length}.`);
  if (failed || pageErrors.length || unhandledRequests.length) process.exitCode = 1;
}
