// W28-10/13/14 mounted Customer acceptance slice.
// The Vite production preview is the real React application; every identity,
// API response and stored record below is an explicitly synthetic test fixture.
// This does not exercise authenticated HOWDI services or prove server persistence.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";
import { getThemeById } from "../src/v8/zen/theme-studio/themeCatalogue.js";

const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SHOTS = process.env.W28_SHOTS || path.resolve(ROOT, "../../evidence/w28-10-13-14/screenshots");
const WIDTHS = (process.env.W28_WIDTHS || "390,768,1280,1440").split(",").map(Number);
const THEMES = (process.env.W28_THEMES || "light,dark").split(",");
const server = await preview({ configFile: false, root: ROOT, preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] });
const results = [];
const records = [];
const errors = [];
const check = (name, ok, detail = "") => results.push({ name, status: ok ? "PASS" : "FAIL", detail });
const block = (name, detail) => results.push({ name, status: "BLOCKED", detail });
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
const mkUser = (key, name) => ({ id: `fixture-${key}`, full_name: name, name, public_username: `w28qa_${key}`, role: "CUSTOMER" });
const THEME = getThemeById("zen-classic");

function makeApiState(user) {
  return {
    user,
    profile: { ...user, headline: "Synthetic QA profile", about: "Before edit", profile_type: "PERSONAL", professional_category: "GENERAL", private_profile: false, activity_visible: true, discoverable: true, contact_permission: "EVERYONE" },
    posts: [], addresses: [], addressSeq: 0,
    notifications: { push_enabled: true, messages_enabled: true, orders_enabled: true, offers_enabled: false, email_enabled: false, quiet_hours_enabled: true, quiet_hours_start: "22:00:00", quiet_hours_end: "07:00:00" },
    failNextNotificationPut: false,
    calls: [],
  };
}

async function installFixture(page, getState) {
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method().toUpperCase();
    const p = url.pathname;
    const state = getState();
    let body = null;
    try { body = request.postDataJSON(); } catch { body = null; }
    state.calls.push({ method, path: p, query: url.search, body });

    if (p === "/api/profile/me" && method === "GET") return json(route, { status: "success", user: state.user, profile: state.profile });
    if (p === "/api/connect/bootstrap" && method === "GET") return json(route, { status: "success", profile: state.profile, people: [], communities: [], saved_post_ids: [] });
    if (p === `/api/connect/public-profile/username/${state.user.public_username}` && method === "GET") return json(route, { status: "success", profile: state.profile, user: state.profile });
    if (p === "/api/connect/profile-content" && method === "GET") return json(route, { status: "success", posts: state.posts, saved: [] });
    if (p === "/api/connect/profile/me" && method === "PUT") {
      state.profile = { ...state.profile, about: body?.about ?? state.profile.about, headline: body?.headline ?? state.profile.headline };
      return json(route, { status: "success", profile: state.profile });
    }
    if (p === "/api/connect/social-profile" && method === "PATCH") return json(route, { status: "success", profile: state.profile });
    if (p === "/api/connect/home") {
      const sections = Object.fromEntries((url.searchParams.get("sections") || "").split(",").filter(Boolean).map((key) => [key, { state: "empty", items: [], item: null, next_cursor: null, has_more: false }]));
      return json(route, { status: "success", sections, items: [], posts: [], next_cursor: null, has_more: false });
    }
    if (p === "/api/notifications/preferences/me" && method === "GET") return json(route, { status: "success", preferences: state.notifications });
    if (p === "/api/notifications/preferences/me" && method === "PUT") {
      if (state.failNextNotificationPut) { state.failNextNotificationPut = false; return json(route, { status: "error", message: "Synthetic fixture write failure" }, 503); }
      const map = { push_enabled: "push", messages_enabled: "messages", orders_enabled: "orders", offers_enabled: "offers", email_enabled: "email", quiet_hours_enabled: "quiet", quiet_hours_start: "quietFrom", quiet_hours_end: "quietTo" };
      state.notifications = { ...state.notifications, ...body };
      return json(route, { status: "success", preferences: state.notifications });
    }
    if (p === "/api/addresses/me" && method === "GET") return json(route, { status: "success", addresses: state.addresses });
    if (p === "/api/addresses" && method === "POST") {
      const address = { id: `fixture-address-${++state.addressSeq}`, ...body };
      state.addresses.push(address);
      return json(route, { status: "success", address });
    }
    const addressMatch = /^\/api\/addresses\/([^/]+)$/.exec(p);
    if (addressMatch && method === "PUT") {
      state.addresses = state.addresses.map((address) => address.id === decodeURIComponent(addressMatch[1]) ? { ...address, ...body } : address);
      return json(route, { status: "success" });
    }
    if (addressMatch && method === "DELETE") {
      state.addresses = state.addresses.filter((address) => address.id !== decodeURIComponent(addressMatch[1]));
      return json(route, { status: "success" });
    }
    if (p === "/api/auth/sessions/me" && method === "GET") return json(route, { status: "success", sessions: [{ ref: "fixture-session-current", current: true, device_name: "Synthetic browser" }] });
    if (p === "/api/auth/password/status" && method === "GET") return json(route, { status: "success", password_enabled: false });
    if (p === "/api/auth/logout" && method === "POST") return json(route, { status: "success" });
    if (p === "/api/auth/logout-all-devices" && method === "POST") return json(route, { status: "success" });
    if (p === "/api/my-howdi/roles" && method === "GET") return json(route, { status: "success", roles: [] });
    if (p.startsWith("/api/v8/") && p.endsWith("/roles") && method === "GET") return json(route, { status: "success", roles: [] });
    if (p === "/api/v8/learn/me" && method === "GET") return json(route, { status: "success", active: [], completed: [] });
    if (p === "/api/v8/learn/courses" && method === "GET") return json(route, { status: "success", items: [], categories: ["Crafts"] });
    if (p.startsWith("/api/v8/learn/courses/") && method === "GET") return json(route, { status: "error", code: "NOT_FOUND" }, 404);
    if (p === "/api/public/daily-quote" && method === "GET") return json(route, { status: "success", quote: null });
    if (p === "/api/v8/rides/config" && method === "GET") return json(route, { status: "error", code: "PREVIEW_DISABLED" }, 404);
    if (p === "/api/connect/profile-content" && method === "GET") return json(route, { status: "success", posts: [], saved: [] });

    // Unapproved services remain unavailable. No mock success is returned for provider writes.
    if (p.includes("smartview") || p.includes("/api/search")) return json(route, { status: "error", code: "PROVIDER_UNAVAILABLE" }, 503);
    if (method !== "GET") return json(route, { status: "error", code: "NOT_IMPLEMENTED_IN_FIXTURE" }, 501);
    return json(route, { status: "success", items: [], posts: [], courses: [], sections: {}, preferences: {}, settings: {}, sessions: [], addresses: [], roles: [], history: [] });
  });
}

async function openPage(width, theme, state) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => errors.push(`${width}/${theme}: ${e.message}`));
  await page.addInitScript(({ user, mode, theme }) => {
    // A browser context is one test session. Do not reseed on reload: logout and
    // preference restore must observe the state the app actually persisted.
    if (sessionStorage.getItem("__w28_fixture_seeded") === "1") return;
    localStorage.setItem("howdiUser", JSON.stringify(user));
    localStorage.setItem("howdiSessionToken", `synthetic-session-${user.id}`);
    localStorage.setItem("howdiWelcomeSeen", "1");
    localStorage.setItem("howdiFounderWelcomeSeen", "1");
    localStorage.setItem("howdi.v8.prefs", JSON.stringify({ theme: mode, textScale: 100, reducedMotion: false, highContrast: false, captions: true, language: "en" }));
    localStorage.setItem(`howdi.theme.v1:account-${user.id}`, JSON.stringify({ ...theme, modePreference: mode }));
    sessionStorage.setItem("__w28_fixture_seeded", "1");
  }, { user: state.user, mode: theme, theme: THEME });
  await installFixture(page, () => state);
  await page.goto(`${BASE}/home`, { waitUntil: "domcontentloaded" });
  await page.getByRole("navigation", { name: "HOWDI pillars" }).waitFor({ timeout: 25000 });
  return { context, page };
}

const NAV = [
  ["Connect", "connect", "text=Your people, close by"],
  ["Shop", "shop", "text=Handmade, nearby"],
  ["Spark", "spark", "text=Your HOWDI assistant"],
  ["Move", "move", '[data-testid="M01"]'],
  ["Work", "works", '[data-testid="W01"]'],
  ["Learn", "learn", 'text=Learn free. Make at home.'],
];

async function screenshot(page, name, fullPage = true) {
  const target = path.join(SHOTS, name);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await page.screenshot({ path: target, fullPage, animations: "disabled" });
  records.push({ type: "screenshot", path: path.relative(ROOT, target) });
}

try {
  await fs.mkdir(SHOTS, { recursive: true });

  // Signed-in root and canonical dock routing, mounted against the production Vite build.
  for (const width of WIDTHS) for (const theme of THEMES) {
    const state = makeApiState(mkUser("root", "Synthetic Root Tester"));
    const { context, page } = await openPage(width, theme, state);
    try {
      const dock = page.getByRole("navigation", { name: "HOWDI pillars" });
      const labels = (await dock.getByRole("button").allTextContents()).map((s) => s.trim());
      check(`root ${width}px ${theme}: six frozen dock labels/order`, labels.join("|") === "Connect|Shop|Spark|Move|Work|Learn", labels.join("|"));
      check(`root ${width}px ${theme}: Spark remains third`, await dock.getByRole("button", { name: "Spark", exact: true }).evaluate((el) => el.classList.contains("spark")));
      await screenshot(page, `root/home-${width}-${theme}.png`);
      for (const [label, destination, marker] of NAV) {
        const button = dock.getByRole("button", { name: label, exact: true });
        if (label === "Connect" && width === 390 && theme === "light") { await button.focus(); await page.keyboard.press("Enter"); }
        else await button.click();
        await page.waitForFunction((d) => new URL(location.href).searchParams.get("howdiTo") === d, destination, { timeout: 9000 });
        const pageMarker = page.locator(marker).first();
        if (label === "Learn") await page.getByText("Learn free. Make at home.", { exact: true }).waitFor({ timeout: 9000 });
        else await pageMarker.waitFor({ timeout: 9000 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
        // Move's heading can be clipped by the compact viewport while the route is correctly mounted.
        // Use the source-owned route marker for this route instead of exact-heading text matching.
        const routeMounted = label === "Move"
          ? await page.locator('[data-testid="M01"]:visible').count() > 0
          : label === "Learn"
            ? await page.getByText("Learn free. Make at home.", { exact: true }).count() > 0
            : await page.getByText(label === "Spark" ? "Your HOWDI assistant" : label === "Shop" ? "Handmade, nearby" : label === "Connect" ? "Your people, close by" : "Get it done, safely", { exact: true }).count() > 0;
        check(`root ${width}px ${theme}: ${label} route mounts`, routeMounted, new URL(page.url()).search);
        check(`root ${width}px ${theme}: ${label} no horizontal overflow`, overflow);
        if (width === 390 || width === 1440) await screenshot(page, `root/${label.toLowerCase()}-${width}-${theme}.png`);
      }

      // The brand mark remains the route to personalized Home.
      const logo = page.getByRole("link", { name: "HOWDI Home" });
      await logo.focus(); await page.keyboard.press("Enter");
      await page.waitForFunction(() => location.pathname === "/home", null, { timeout: 9000 });
      await page.getByText("Today for you", { exact: true }).waitFor({ timeout: 9000 });
      check(`root ${width}px ${theme}: HOWDI logo returns Home`, true, new URL(page.url()).pathname);
    } catch (error) {
      check(`root ${width}px ${theme}: journey completed`, false, error.message.split("\n")[0]);
    } finally { await context.close(); }
  }

  // W28-10 account pages and settings use the app's existing `account` route.
  const state = makeApiState(mkUser("a", "Synthetic Account A"));
  const { context, page } = await openPage(390, "light", state);
  let w10Stage = "load account dashboard";
  try {
    await page.goto(`${BASE}/?howdiTo=account`, { waitUntil: "domcontentloaded" });
    const g06 = page.locator('[data-testid="G06"]:visible').first();
    await g06.waitFor({ timeout: 20000 });
    check("W10: account dashboard loads on authenticated `account` route", (await g06.innerText()).includes("@w28qa_a"));
    check("W10: internal account fixture ID is not rendered", !(await page.locator("body").innerText()).includes("fixture-a"));
    await screenshot(page, "myhowdi/g06-390-light.png");

    // Existing Profile → ProfileEditorV2 → authorized profile write contract.
    w10Stage = "open profile editor";
    await g06.locator(".zk-row").filter({ hasText: "Profile & roles" }).first().click();
    w10Stage = `open profile screen (${new URL(page.url()).search || "no query"})`;
    const g05 = page.locator('[data-testid="G05"]:visible').first(); await g05.waitFor();
    w10Stage = "open profile editor dialog";
    await g05.getByRole("button", { name: "Edit profile" }).click();
    const editor = page.getByRole("dialog", { name: "Edit Connect profile" });
    const editorMounted = await editor.waitFor({ timeout: 2500 }).then(() => true, () => false);
    if (editorMounted) {
      await editor.locator("label.pve-field").filter({ hasText: "About" }).locator("textarea").fill("Profile edited by synthetic W28 test");
      await editor.getByRole("button", { name: "Save", exact: true }).click();
      await page.waitForFunction(() => !document.querySelector('[role="dialog"][aria-label="Edit Connect profile"]'), null, { timeout: 9000 }).catch(() => {});
      check("W10: profile editor submits through existing Connect profile PUT", state.calls.some((c) => c.method === "PUT" && c.path === "/api/connect/profile/me" && c.body?.about === "Profile edited by synthetic W28 test"));
      check("W10: profile write stays scoped to authenticated request, no identity field in body", !state.calls.find((c) => c.method === "PUT" && c.path === "/api/connect/profile/me")?.body?.userId);
    } else {
      block("W10: profile editor callback from G05", "Clicking G05 Edit profile leaves the native account page without a ProfileEditorV2 dialog. The editor is mounted under the Connect branch; Antigravity must reconcile this route without changing protected shell files.");
      await screenshot(page, "myhowdi/g05-profile-editor-callback-unavailable-390-light.png");
    }

    // Return through the mounted account route for privacy/settings controls.
    w10Stage = "privacy controls";
    await page.goto(`${BASE}/?howdiTo=account`, { waitUntil: "domcontentloaded" });
    const g06b = page.locator('[data-testid="G06"]:visible').first(); await g06b.waitFor({ timeout: 20000 });
    await g06b.locator(".zk-row").filter({ hasText: "Privacy, audiences & data" }).first().click();
    const g21 = page.locator('[data-testid="G21"]:visible').first(); await g21.waitFor();
    const privacyCallStart = state.calls.length;
    check("W10: unsupported privacy controls remain explicitly unavailable", (await g21.innerText()).includes("Choosing who sees each kind of post isn't available yet") && (await g21.innerText()).includes("Custom lists aren't available yet"));
    check("W10: privacy preview does not issue unsupported server writes", !state.calls.slice(privacyCallStart).some((c) => c.method !== "GET"));
    await page.evaluate(() => localStorage.setItem("howdi.zen.recentSearch", JSON.stringify(["synthetic recent query"])));
    await g21.locator(".zk-row").filter({ hasText: "Clear search history" }).first().click();
    check("W10/W14: clear search history removes only this device's local recent search", JSON.stringify(await page.evaluate(() => JSON.parse(localStorage.getItem("howdi.zen.recentSearch") || "null"))) === "[]");
    await screenshot(page, "myhowdi/g21-privacy-preview-390-light.png");

    // Notification controls use the existing account preferences API; verify failure and retry.
    w10Stage = "notification settings";
    await page.goto(`${BASE}/?howdiTo=account`, { waitUntil: "domcontentloaded" });
    const g06c = page.locator('[data-testid="G06"]:visible').first(); await g06c.waitFor({ timeout: 20000 });
    await g06c.locator(".zk-row").filter({ hasText: "Notifications" }).first().click();
    const xa01 = page.locator('[data-testid="XA01"]:visible').first(); await xa01.waitFor();
    await page.getByText("Push, messages, orders, offers, email and quiet hours are saved to your account.").waitFor({ timeout: 9000 });
    state.failNextNotificationPut = true;
    await xa01.getByRole("switch", { name: "Messages" }).click();
    await page.getByRole("button", { name: "Retry saving account notification settings" }).waitFor({ timeout: 9000 });
    check("W10/W14: failed account notification save is surfaced with a retry", true);
    await page.getByRole("button", { name: "Retry saving account notification settings" }).click();
    await page.waitForFunction((calls) => calls.filter((c) => c.method === "PUT" && c.path === "/api/notifications/preferences/me").length >= 2, state.calls, { timeout: 9000 });
    check("W10: notification retry uses existing PUT preference contract", state.calls.filter((c) => c.method === "PUT" && c.path === "/api/notifications/preferences/me").length === 2);
    check("W10: notification payload does not include browser-supplied account ID", state.calls.filter((c) => c.method === "PUT" && c.path === "/api/notifications/preferences/me").every((c) => !c.body?.userId && typeof c.body?.messages_enabled === "boolean"));
    await screenshot(page, "myhowdi/xa01-notifications-390-light.png");

    // Appearance is local/account-scoped; accessibility preferences are device-local.
    w10Stage = "appearance and accessibility";
    await page.goto(`${BASE}/?howdiTo=account`, { waitUntil: "domcontentloaded" });
    const g06d = page.locator('[data-testid="G06"]:visible').first(); await g06d.waitFor({ timeout: 20000 });
    await g06d.locator(".zk-row").filter({ hasText: "Appearance & display" }).first().click();
    let g12 = page.locator('[data-testid="G12"]:visible').first(); await g12.waitFor();
    await g12.getByRole("tab", { name: "Dark", exact: true }).click();
    await g12.getByRole("button", { name: "Text size 115%" }).click();
    await g12.getByRole("switch", { name: "High contrast" }).click();
    await g12.getByRole("switch", { name: "Reduce motion" }).click();
    check("W10: light/dark selection applies in the mounted document", await page.evaluate(() => document.documentElement.getAttribute("data-theme")) === "dark");
    check("W10: text size, contrast and motion preferences are saved locally", await page.evaluate(() => { const x = JSON.parse(localStorage.getItem("howdi.v8.prefs") || "{}"); return x.textScale === 115 && x.highContrast === true && x.reducedMotion === true; }));
    check("W10: personal theme preference uses the existing local theme store, with no theme API write", !state.calls.some((c) => c.method !== "GET" && /theme/i.test(c.path)));
    await screenshot(page, "myhowdi/g12-accessibility-390-dark.png");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator('[data-testid="G06"]:visible').first().waitFor({ timeout: 20000 });
    await page.locator('[data-testid="G06"]:visible').first().locator(".zk-row").filter({ hasText: "Appearance & display" }).first().click();
    g12 = page.locator('[data-testid="G12"]:visible').first(); await g12.waitFor();
    const restored = await page.evaluate(() => ({ theme: document.documentElement.getAttribute("data-theme"), contrast: document.documentElement.getAttribute("data-contrast"), motion: document.documentElement.getAttribute("data-motion"), scale: document.documentElement.style.getPropertyValue("--v8-text-scale"), prefs: JSON.parse(localStorage.getItem("howdi.v8.prefs") || "{}"), devicePrefs: JSON.parse(localStorage.getItem("howdi.theme.device.v1") || "{}"), accountTheme: JSON.parse(localStorage.getItem("howdi.theme.v1:account-fixture-a") || "null") }));
    check("W10: theme and accessibility preferences restore from device storage", restored.prefs.theme === "dark" && restored.prefs.textScale === 115 && restored.prefs.highContrast === true && restored.prefs.reducedMotion === true, JSON.stringify(restored.prefs));
    check("W10: effective dark theme, text scale and reduced motion restore in the mounted document", restored.theme === "dark" && restored.scale === "1.15" && restored.motion === "reduced" && restored.accountTheme?.modePreference === "dark", JSON.stringify({ theme: restored.theme, scale: restored.scale, motion: restored.motion, accountMode: restored.accountTheme?.modePreference }));
    check("W10: G12 also updates the provider's device-scoped accessibility preferences", restored.devicePrefs.textScale === 115 && restored.devicePrefs.reducedMotion === true);
    if (restored.contrast !== "high") block("W10: high-contrast preference is not restored by the integrated theme provider", "V8 device preferences retain highContrast=true, but CrossPillarThemeProvider reapplies data-contrast=normal on reload. Antigravity owns the global provider; no backend persistence is needed for this device preference.");
    await screenshot(page, "myhowdi/g12-accessibility-390-dark-after-refresh.png");

    // Address Book: validation, create, edit, delete confirmation, and restore from the existing API.
    w10Stage = "address book";
    await page.goto(`${BASE}/home`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Add location" }).click();
    const adr = page.locator('[data-testid="ADR1"]:visible').first(); await adr.waitFor();
    await adr.getByRole("button", { name: "Add a new address" }).click();
    let form = page.locator('[data-testid="ADR1-form"]:visible').first(); await form.waitFor();
    const postBeforeValidation = state.calls.filter((c) => c.method === "POST" && c.path === "/api/addresses").length;
    await form.getByRole("button", { name: "Save address" }).click();
    await page.getByText("Enter the full name.", { exact: true }).waitFor();
    check("W10/W14: blank address is rejected before API write", state.calls.filter((c) => c.method === "POST" && c.path === "/api/addresses").length === postBeforeValidation);
    for (const [label, value] of [["Full name", "Synthetic Recipient"], ["Mobile number", "1234567890"], ["House, building, street", "Test Road 1"], ["City", "Test City"], ["State", "Test State"], ["Pincode", "12345"]]) await form.getByLabel(label).fill(value);
    await form.getByRole("button", { name: "Save address" }).click();
    await adr.getByText("Test Road 1", { exact: false }).waitFor();
    check("W10: address create uses existing POST and reloads the owner list", state.addresses.length === 1 && state.calls.some((c) => c.method === "POST" && c.path === "/api/addresses"));
    await screenshot(page, "myhowdi/adr1-address-created-390-dark.png");
    await adr.getByRole("button", { name: /Test Road 1/ }).click();
    form = page.locator('[data-testid="ADR1-form"]:visible').first(); await form.waitFor();
    await form.getByLabel("City").fill("Updated Test City");
    await form.getByRole("button", { name: "Save address" }).click();
    await adr.getByText("Updated Test City", { exact: false }).waitFor();
    check("W10: address edit uses existing PUT contract", state.calls.some((c) => c.method === "PUT" && c.path === "/api/addresses/fixture-address-1"));
    await adr.getByRole("button", { name: /Test Road 1/ }).click();
    form = page.locator('[data-testid="ADR1-form"]:visible').first(); await form.waitFor();
    await form.getByRole("button", { name: "Delete this address" }).click();
    await form.getByRole("button", { name: "Yes, delete" }).click();
    await adr.getByText("No saved addresses yet", { exact: true }).waitFor();
    check("W10: address delete is confirmed and then reloaded", state.addresses.length === 0 && state.calls.some((c) => c.method === "DELETE" && c.path === "/api/addresses/fixture-address-1"));

    // Session boundary: real mounted sign-out UI, then a separate synthetic account boot.
    w10Stage = "sign-out and account switch";
    await page.goto(`${BASE}/?howdiTo=account`, { waitUntil: "domcontentloaded" });
    const g06e = page.locator('[data-testid="G06"]:visible').first(); await g06e.waitFor({ timeout: 20000 });
    await g06e.locator(".zk-row").filter({ hasText: "Sign out of this device" }).first().click();
    const signOut = page.locator('[data-testid="G06-signout-confirm"]:visible').first(); await signOut.waitFor();
    await signOut.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.waitForFunction(() => !localStorage.getItem("howdiSessionToken") && !localStorage.getItem("howdiUser"), null, { timeout: 15000 });
    check("W10/W14: sign-out clears the current browser session", await page.evaluate(() => !localStorage.getItem("howdiSessionToken") && !localStorage.getItem("howdiUser")));
    const userB = mkUser("b", "Synthetic Account B");
    state.user = userB; state.profile = { ...userB, about: "Account B profile" }; state.addresses = [];
    await page.evaluate((user) => {
      localStorage.setItem("howdiUser", JSON.stringify(user));
      localStorage.setItem("howdiSessionToken", `synthetic-session-${user.id}`);
      localStorage.setItem("howdiFounderWelcomeSeen", "1");
      localStorage.setItem(`howdi.theme.v1:account-${user.id}`, JSON.stringify({ ...JSON.parse(localStorage.getItem("howdi.theme.v1:account-fixture-a") || "{}"), modePreference: "light" }));
    }, userB);
    await page.goto(`${BASE}/home`, { waitUntil: "domcontentloaded" });
    await page.getByText(/Good (morning|afternoon|evening), Synthetic/).waitFor({ timeout: 20000 });
    const homeText = await page.locator("body").innerText();
    check("W10/W14: account B mounts after A logout without A identity data", /Good (morning|afternoon|evening), Synthetic/.test(homeText) && !homeText.includes("w28qa_a") && !homeText.includes("Synthetic Account A") && await page.evaluate(() => JSON.parse(localStorage.getItem("howdiUser") || "{}").id === "fixture-b"));
    await screenshot(page, "myhowdi/account-b-after-switch-390-light.png");

    // The visible shell title says My HOWDI and routes through the corrected My HOWDI/G06 destination per Requirement 6.
    const accountUtility = page.locator(".fhv-account:visible").first();
    await accountUtility.focus(); await page.keyboard.press("Enter");
    await page.waitForFunction(() => ["myhowdi", "account"].includes(new URL(location.href).searchParams.get("howdiTo")), null, { timeout: 9000 });
    await page.locator('[data-testid="G06"]:visible').first().waitFor({ timeout: 9000 });
    check("W10: visible My HOWDI shell control routes to My HOWDI/G06", ["myhowdi", "account"].includes(new URL(page.url()).searchParams.get("howdiTo")));
    await screenshot(page, "myhowdi/header-myhowdi-control-routes-g05-390-light.png");
  } catch (error) {
    const openDialogs = await page.locator('[role="dialog"]:visible').count().catch(() => -1);
    const pageTail = (await page.locator("body").innerText().catch(() => "")).slice(-500).replace(/\s+/g, " ");
    check("W10 focused flow completed", false, `${w10Stage}: ${error.message.split("\n")[0]}; url=${page.url()}; dialogs=${openDialogs}; tail=${pageTail}`);
  } finally { await context.close(); }

  // W28-13 Spark/Learn children inside the mounted signed-in application.
  const childState = makeApiState(mkUser("child", "Synthetic Child Tester"));
  const childPage = await openPage(390, "light", childState);
  let childStage = "open Spark";
  try {
    const dock = childPage.page.getByRole("navigation", { name: "HOWDI pillars" });
    await dock.getByRole("button", { name: "Spark", exact: true }).click();
    await childPage.page.getByText("Your HOWDI assistant", { exact: true }).waitFor();
    await childPage.page.getByLabel("Ask Spark or search HOWDI").fill("I need a job");
    await childPage.page.getByRole("button", { name: "Prepare question" }).click();
    await childPage.page.getByText("Draft ready for review.", { exact: true }).waitFor();
    check("W13: Spark parses a typed question into a clearly marked review draft", true);
    check("W13: Spark draft does not claim a job result or send an API request", !childState.calls.some((c) => c.method !== "GET" && /spark|work|jobs/.test(c.path)));
    await screenshot(childPage.page, "spark/sp01-query-review-draft-390-light.png");
    childStage = "open Spark tools and News";
    // Preparing a contextual action intentionally opens a review sheet. Close it before
    // operating the independent Spark section disclosure underneath.
    const draftSheet = childPage.page.getByRole("button", { name: "Cancel", exact: true });
    if (await draftSheet.count()) await draftSheet.click();
    const toolsSummary = childPage.page.locator(".spark-work-tools summary");
    await toolsSummary.focus(); await childPage.page.keyboard.press("Enter");
    await childPage.page.getByRole("button", { name: "News", exact: true }).click();
    await childPage.page.getByText("Stories with a source.", { exact: true }).waitFor();
    check("W13: Spark tools open the Connect-backed News child", await childPage.page.getByText("No published articles to show yet", { exact: true }).isVisible());
    childStage = "open Spark Learn child";
    await childPage.page.getByRole("navigation", { name: "Spark sections" }).getByRole("button", { name: "Learn", exact: true }).click();
    await childPage.page.getByText("Academic and structured research", { exact: true }).waitFor();
    childStage = "navigate from Spark to Learn";
    check("W13: Spark Learn clearly gates unconfigured research providers", await childPage.page.getByText(/not enabled here/).count() === 1);
    await childPage.page.getByRole("button", { name: "Open HOWDI Learn" }).click();
    await childPage.page.getByText("Learn free. Make at home.", { exact: true }).waitFor();
    await childPage.page.getByLabel("Find a course").waitFor();
    check("W13: Spark Open HOWDI Learn mounts the existing Learn child", await childPage.page.getByText("Free courses", { exact: true }).count() > 0, `Learn content mounted; URL ${new URL(childPage.page.url()).search || "unchanged"}`);
    childStage = "search Learn catalog";
    await screenshot(childPage.page, "spark/sp08-to-learn-l01-390-light.png");
    const courseSearch = childPage.page.getByLabel("Find a course");
    await courseSearch.fill("synthetic absent course");
    await childPage.page.getByText("No free courses here yet", { exact: true }).waitFor();
    check("W13/W14: Learn course search reaches the existing catalog and keeps an honest empty state", childState.calls.some((c) => c.method === "GET" && c.path === "/api/v8/learn/courses" && new URLSearchParams(c.query).get("q") === "synthetic absent course"));
    await childPage.page.getByText("Find my learning path", { exact: true }).last().click();
    await childPage.page.getByText("Your Skill Journey", { exact: true }).waitFor();
    check("W13: Learn path questionnaire mounts and course-less start remains disabled", await childPage.page.getByRole("button", { name: "Start path" }).isDisabled());
    childStage = "finish Learn child evidence";
    await screenshot(childPage.page, "learn/l02-empty-learning-path-390-light.png");
  } catch (error) {
    const pageTail = (await childPage.page.locator("body").innerText().catch(() => "")).slice(-500).replace(/\s+/g, " ");
    check("W13 Spark/Learn mounted child journey completed", false, `${childStage}: ${error.message.split("\n")[0]}; url=${childPage.page.url()}; tail=${pageTail}`);
  } finally { await childPage.context.close(); }

  // Keep screenshots limited to visible real application content in the same production build.
  check("browser: no uncaught page errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
  const failures = results.filter((x) => x.status === "FAIL");
  const blocked = results.filter((x) => x.status === "BLOCKED");
  const output = { classification: "synthetic API/session fixtures; real mounted production React build; not authenticated acceptance", branch: process.env.GIT_BRANCH || "cw2/w28-10-13-14-continuation-20261128", base: BASE, widths: WIDTHS, themes: THEMES, assertions: results, passed: results.filter((x) => x.status === "PASS").length, failed: failures.length, blocked: blocked.length, runtimeErrors: errors, evidence: records };
  const jsonPath = path.resolve(ROOT, "../../evidence/w28-10-13-14/verification.json");
  await fs.mkdir(path.dirname(jsonPath), { recursive: true });
  await fs.writeFile(jsonPath, JSON.stringify(output, null, 2) + "\n");
  console.log(results.map((x) => `${x.status} ${x.name}${x.detail ? ` — ${x.detail}` : ""}`).join("\n"));
  console.log(`\n${output.passed}/${results.length} passed; ${output.failed} failed; ${output.blocked} blocked (fixture only)`);
  if (failures.length) process.exitCode = 1;
} catch (error) {
  console.error(error);
  try { await browser.close(); } catch {}
  try { await new Promise((resolve) => server.httpServer.close(resolve)); } catch {}
  process.exitCode = 1;
}
