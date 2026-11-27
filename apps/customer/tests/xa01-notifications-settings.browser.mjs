// XA01 focused UI verification. Test data and API interception are confined to this harness.
// Run after `npm --workspace apps/customer run build` with:
// PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/xa01-notifications-settings.browser.mjs
import { createServer } from "vite";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const root = fileURLToPath(new URL("..", import.meta.url));
const server = await createServer({ root, server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = [];
const check = (name, pass, detail = "") => results.push(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
const json = (route, data, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
const profile = (patch = {}) => ({ status: "success", preferences: { push_enabled: true, messages_enabled: true, orders_enabled: true, offers_enabled: false, email_enabled: false, quiet_hours_enabled: true, quiet_hours_start: "22:00:00", quiet_hours_end: "07:00:00", ...patch } });
const open = async (width = 390) => {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  return { context, page };
};

try {
  // Account switch while the first account's GET is still in flight; the late response must not replace account B.
  let gets = 0; let puts = 0; let releaseA; let firstGetSeenResolve;
  const firstGetSeen = new Promise((resolve) => { firstGetSeenResolve = resolve; });
  let failNextPut = true;
  const { context, page } = await open(390);
  await page.route("**/api/notifications/preferences/me", async (route) => {
    const req = route.request();
    if (req.method() === "GET") {
      gets += 1;
      if (gets === 1) {
        firstGetSeenResolve();
        await new Promise((resolve) => { releaseA = resolve; });
        return json(route, profile({ messages_enabled: true }));
      }
      return json(route, profile({ messages_enabled: false }));
    }
    puts += 1;
    const body = req.postDataJSON();
    check("account PUT uses documented field and contains no identity keys", Object.keys(body).join(",") === "messages_enabled" && body.messages_enabled === true && !Object.keys(body).some((k) => /user|id/i.test(k)), JSON.stringify(body));
    if (failNextPut) { failNextPut = false; return json(route, { status: "error", message: "temporary failure" }, 503); }
    return json(route, { status: "success", preferences: body });
  });
  await page.goto(`${base}/tests/fixtures/xa01-harness.html`);
  await page.locator('[data-testid="XA01"]').first().waitFor();
  await firstGetSeen;
  check("loading is announced and account controls are disabled", await page.getByRole("status").getByText("Loading your account settings…").count() === 1 && !(await page.getByRole("switch", { name: "Messages" }).isEnabled()));
  await page.getByRole("button", { name: "Switch test account" }).click();
  await page.getByRole("switch", { name: "Messages" }).waitFor({ state: "visible" });
  await page.waitForFunction(() => document.querySelector('[data-testid="XA01"] [role="switch"][aria-label="Messages"]')?.getAttribute("aria-checked") === "false");
  releaseA();
  await page.waitForTimeout(80);
  check("late previous-account response cannot overwrite current preference", await page.getByRole("switch", { name: "Messages" }).getAttribute("aria-checked") === "false", `GETs=${gets}`);

  const messages = page.getByRole("switch", { name: "Messages" });
  await messages.focus(); await page.keyboard.press("Space");
  await page.getByRole("status").getByText("Saving your account settings…").waitFor();
  await page.getByRole("button", { name: "Retry saving account notification settings" }).waitFor();
  check("save failure is announced with an accessible retry", puts === 1 && await page.getByRole("alert").getByText(/Couldn't save the last change/).count() === 1);
  await page.getByRole("button", { name: "Retry saving account notification settings" }).click();
  await page.getByRole("status").getByText(/saved to your account/).waitFor();
  check("retry persists the failed account change", puts === 2 && await messages.getAttribute("aria-checked") === "true");

  // Device-only preferences stay local and do not call the account endpoint.
  await page.getByRole("switch", { name: "Likes and comments" }).click();
  check("device-only preference does not issue account PUT", puts === 2);
  check("switch controls expose accessible roles and names", await page.getByRole("switch").count() === 10);
  await context.close();

  // A failed account load has a retry path; it does not masquerade as a valid empty/default account response.
  let loadCalls = 0;
  const second = await open(768);
  await second.page.route("**/api/notifications/preferences/me", async (route) => {
    if (route.request().method() !== "GET") { puts += 1; return json(route, { status: "success" }); }
    loadCalls += 1;
    if (loadCalls === 1) return json(route, { status: "error", message: "offline" }, 503);
    return json(route, profile({ messages_enabled: false }));
  });
  await second.page.goto(`${base}/tests/fixtures/xa01-harness.html`);
  await second.page.getByRole("button", { name: "Retry loading account notification settings" }).waitFor();
  check("load failure is announced with retry", await second.page.getByRole("alert").getByText(/Couldn't reach your account settings/).count() === 1);
  await second.page.getByRole("button", { name: "Retry loading account notification settings" }).click();
  await second.page.waitForFunction(() => document.querySelector('[data-testid="XA01"] [role="switch"][aria-label="Messages"]')?.getAttribute("aria-checked") === "false");
  check("retry loads account preferences", loadCalls === 2);

  for (const width of [390, 768, 1280, 1440]) {
    await second.page.setViewportSize({ width, height: 900 });
    await second.page.waitForTimeout(30);
    const dims = await second.page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    check(`responsive layout has no horizontal overflow at ${width}px`, dims.scroll <= dims.client + 1, `${dims.scroll}/${dims.client}`);
  }
  await second.context.close();
} finally {
  await browser.close();
  await server.close();
}

const failed = results.filter((line) => line.startsWith("FAIL")).length;
console.log(results.join("\n"));
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
