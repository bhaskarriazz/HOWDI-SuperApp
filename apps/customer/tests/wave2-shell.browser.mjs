import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";

const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const shots = process.env.WAVE2_SHOTS || "";
if (shots) fs.mkdirSync(shots, { recursive: true });
const server = await preview({
  root: fileURLToPath(new URL("..", import.meta.url)),
  ...(process.env.DIST ? { build: { outDir: path.resolve(process.env.DIST) } } : {}),
  preview: { host: "127.0.0.1", port: 0 },
});
const base = server.resolvedUrls.local[0].replace(/\/$/, "");
const launchOptions = { args: ["--no-sandbox"] };
if (process.env.CHROMIUM_PATH) launchOptions.executablePath = process.env.CHROMIUM_PATH;
const browser = await chromium.launch(launchOptions);
const results = [];
const pageErrors = [];
const check = (width, name, pass, detail = "") => {
  results.push(`${pass ? "PASS" : "FAIL"} [${width}] ${name}${detail ? ` — ${detail}` : ""}`);
};
const user = {
  id: "internal-uuid-sentinel",
  full_name: "Lakshmi Devi",
  public_username: "lakshmi",
};
const roleRecords = [
  ...["VENDOR", "WORKER", "TEACHER", "CREATOR"].map((code) => ({ id: "internal-uuid-sentinel", code, status: "ACTIVE" })),
  { code: "ADMIN", status: "ACTIVE" },
  { code: "SCHOOL", status: "ACTIVE" },
  { code: "ORGANISATION", status: "ACTIVE" },
];

async function open(width, roles = roleRecords) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(`[${width}] ${error.message}`));
  await page.addInitScript((currentUser) => {
    localStorage.setItem("howdiWelcomeSeen", "1");
    localStorage.setItem("howdiIntroSeen", "1");
    localStorage.setItem("howdiUser", JSON.stringify(currentUser));
    localStorage.setItem("howdiSessionToken", "test-token");
    sessionStorage.setItem("s", "1");
  }, user);
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (route) => route.abort());
  await page.route(/^http:\/\/localhost:5000\//, async (route) => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
    if (url.pathname === "/api/profile/me") return json({ status: "success", user, profile: user });
    if (url.pathname === "/api/my-howdi/roles") return json({ status: "success", roles });
    if (url.pathname === "/api/v8/rides") return json({ status: "success", applications: [] });
    if (url.pathname.startsWith("/api/connect/public-profile/username/")) {
      return json({ profile: { username: "internal-uuid-sentinel", display_name: "Lakshmi Devi" } });
    }
    if (url.pathname === "/api/connect/profile-content") return json({ posts: [] });
    if (url.pathname === "/api/connect/home") {
      const sections = {};
      for (const key of (url.searchParams.get("sections") || "").split(",").filter(Boolean)) {
        sections[key] = key === "special" || key === "hero" || key === "dailyQuote"
          ? { state: "empty", item: null }
          : { state: "empty", items: [], next_cursor: null, has_more: false };
      }
      return json({ status: "success", sections });
    }
    if (url.pathname === "/api/connect/home/feed") return json({ status: "success", items: [], next_cursor: null, has_more: false });
    return json({
      status: "success",
      posts: [],
      items: [],
      applications: [],
      transactions: [],
      history: [],
      summary: {},
      wallet: { balance: 0, transactions: [] },
    });
  });
  await page.goto(`${base}/`);
  await page.locator(".howdi-dock-v2").waitFor({ timeout: 20000 });
  return { context, page };
}

for (const width of [390, 768, 1280, 1440]) {
  const { context, page } = await open(width);
  await page.locator("header .brand").click();
  const home = page.locator('.zen-host[data-zen-area="home"][data-zen-screen="G01"]');
  await page.locator(".howdi-fro-card").waitFor({ timeout: 10000 });
  const dims = await page.evaluate(() => ({
    width: innerWidth,
    headerInputs: document.querySelectorAll("header.header input").length,
    globalSearch: document.querySelectorAll("header.header .howdi-ai-header-search, header.header .howdi-mobile-search-toggle").length,
    locationSelectors: document.querySelectorAll("header.header .location-button").length,
    dock: document.querySelector(".howdi-dock-v2").getBoundingClientRect().toJSON(),
    spark: document.querySelector('.howdi-dock-v2 [data-destination="spark"]').getBoundingClientRect().toJSON(),
    labels: [...document.querySelectorAll(".howdi-dock-v2 .howdi-dock-v2-label")].map((node) => node.textContent.trim()),
    horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
  }));
  check(width, "actual viewport width", dims.width === width, String(dims.width));
  check(width, "six pillars stay in canonical order", dims.labels.join("|") === "Connect|Shop|Spark|Move|Work|Learn", dims.labels.join("|"));
  check(width, "Spark remains centered in the dock", Math.abs((dims.spark.left + dims.spark.right) / 2 - (dims.dock.left + dims.dock.right) / 2) <= 3);
  check(width, "Home has no horizontal overflow", !dims.horizontalOverflow);
  check(width, "header has no duplicated search or location selector", dims.headerInputs === 0 && dims.globalSearch === 0 && dims.locationSelectors === 0, JSON.stringify({
    headerInputs: dims.headerInputs,
    globalSearch: dims.globalSearch,
    locationSelectors: dims.locationSelectors,
  }));
  check(width, "first-run orientation is mounted", await page.locator("[data-howdi-first-run-orientation]").isVisible());
  await page.getByRole("button", { name: "తెలుగుకు మారండి" }).click();
  check(width, "orientation switches to Telugu", (await page.locator("[data-howdi-first-run-orientation]").innerText()).includes("స్వాగతం, @lakshmi"));
  await page.getByRole("button", { name: "Switch to English" }).click();
  await page.locator("header .brand").click();
  await home.waitFor({ state: "attached", timeout: 10000 });
  check(width, "HOWDI logo returns to Home", (await home.count()) === 1 && await page.locator(".howdi-fro-card").isVisible());
  if (shots) await page.screenshot({ path: path.join(shots, `home-${width}.png`), fullPage: true });

  await page.locator("header .howdi-global-account").click();
  const dashboard = page.locator('[data-testid="G06"]');
  await page.locator("[data-howdi-workspace-launcher]").waitFor({ timeout: 10000 });
  const name = await dashboard.locator(".zh-mh .n").innerText();
  const workspaces = await page.locator("[data-howdi-workspace-launcher] .howdi-ws-badge").allTextContents();
  const launcherText = await page.locator("[data-howdi-workspace-launcher]").innerText();
  check(width, "My HOWDI uses only the public @username", name.trim().startsWith("@lakshmi") && !name.includes("internal-uuid-sentinel"), name.trim());
  check(width, "only active Vendor, Worker, Teacher and Creator workspaces resolve", workspaces.join("|") === "Vendor|Worker|Teacher|Creator", workspaces.join("|"));
  check(width, "Admin, School and Organisation labels expose no workspaces", !/Admin|School|Organisation/i.test(launcherText));
  check(width, "workspace launcher exposes no internal UUID", !launcherText.includes("internal-uuid-sentinel"));
  check(width, "My HOWDI has no horizontal overflow", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  if (shots) await page.screenshot({ path: path.join(shots, `myhowdi-${width}.png`), fullPage: true });

  if (width === 390) {
    const destinations = [
      ["Vendor Workspace", '.zen-host[data-zen-area="roles"][data-zen-screen="BZ02"]'],
      ["Works Console", '.zen-host[data-zen-area="work"][data-zen-screen="W10"]'],
      ["Teacher Desk", '.zen-host[data-zen-area="work"][data-zen-screen="T01"]'],
      ["Creator Studio", '.cw2.page[aria-label="Creator workspace"]'],
    ];
    for (const [label, target] of destinations) {
      const card = page.locator(".howdi-ws-item").filter({ hasText: label });
      await card.getByRole("button").click();
      const arrived = await page.locator(target).waitFor({ state: "attached", timeout: 8000 }).then(() => true, () => false);
      check(width, `${label} opens its existing role destination`, arrived, target);
      if (!arrived) break;
      await page.locator("header .howdi-global-account").click();
      await page.locator("[data-howdi-workspace-launcher]").waitFor({ timeout: 8000 });
    }
  }

  await dashboard.locator(".zh-mh").click();
  const profile = page.locator('[data-testid="G05"]');
  await profile.locator(".zh-pbadge").waitFor({ timeout: 10000 });
  const profileText = await profile.innerText();
  check(width, "profile route keeps the public @username, not generic username/id", profileText.includes("@lakshmi") && !profileText.includes("internal-uuid-sentinel"));

  await page.locator("header .howdi-global-hpay:not(.howdi-global-cart-context)").click();
  const hpay = page.locator('.zen-host[data-zen-area="spark"][data-zen-screen="H01"]');
  await hpay.locator(".zsp").waitFor({ state: "attached", timeout: 10000 });
  const activeScreen = await page.evaluate(() => {
    const host = document.querySelector(".zen-host");
    return host ? `${host.dataset.zenArea}:${host.dataset.zenScreen}` : "";
  });
  check(width, "HPay header action opens H01", activeScreen === "spark:H01", activeScreen);
  check(width, "HPay remains explicitly preview-only", /gateway isn't connected|money can't move|Preview/i.test(await hpay.innerText()));
  check(width, "no uncaught page errors", pageErrors.filter((error) => error.startsWith(`[${width}]`)).length === 0);
  await context.close();
}

{
  const { context, page } = await open(390, []);
  await page.locator("header .brand").click();
  await page.locator(".howdi-fro-card").waitFor({ timeout: 10000 });
  await page.locator("header .howdi-global-account").click();
  const emptyLauncher = page.locator(".howdi-ws-empty-card");
  await emptyLauncher.waitFor({ timeout: 10000 });
  check(390, "role-free account gets the existing Explore Roles state", await emptyLauncher.isVisible());
  check(390, "role-free launcher does not expose administrative workspaces", !/Admin|School|Organisation/i.test(await emptyLauncher.innerText()));
  await context.close();
}

await browser.close();
await server.close();
const failures = results.filter((result) => result.startsWith("FAIL")).length;
console.log(results.join("\n"));
console.log(`\n${results.length - failures}/${results.length} passed`);
console.log(pageErrors.length ? `Page errors:\n${pageErrors.join("\n")}` : "Page errors: none");
process.exit(failures ? 1 : 0);
