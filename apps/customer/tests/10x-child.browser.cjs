const assert = require("node:assert/strict");
const { mkdir } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const base = process.env.FIXTURE_BASE || "http://127.0.0.1:48884";
const phase = process.env.PROOF_PHASE || "after";
const widths = process.env.PROOF_WIDTHS?.split(",").map(Number) || [320, 360, 390, 430, 768, 1024, 1280, 1440];

async function check(browser, width, theme) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const open = (surface) => page.goto(`${base}/tests/browser/10x-child/?surface=${surface}&theme=${theme}`);
  async function capture(surface) {
    if (process.env.PROOF_DIR && [390, 768, 1440].includes(width)) {
      await page.screenshot({ path: path.join(process.env.PROOF_DIR, `${phase}-${surface}-${width}-${theme}.png`) });
    }
  }
  try {
    if (process.env.PROOF_EXISTING === "1") {
      await open("spark");
      await page.getByText(/Voice isn't live yet/).waitFor();
      await page.getByRole("button", { name: "Keyboard", exact: true }).click();
      assert.deepEqual(await page.evaluate(() => window.fixtureRoutes), [["SP02", {}]]);
      await open("learn");
      await page.getByRole("button", { name: "Continue lesson 2", exact: true }).click();
      assert.deepEqual(await page.evaluate(() => window.fixtureRoutes), [["L03", { code: "LSN-000000000002" }]]);
      assert.deepEqual(errors, []);
      console.log(`PASS existing Spark preview → keyboard and Learn authoritative resume ${width}px ${theme}`);
      return;
    }
    await open("connect");
    const opener = page.getByRole("button", { name: "Manage your post" });
    await opener.focus();
    await opener.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Manage your post" });
    await dialog.waitFor();
    if (phase === "after") await dialog.getByRole("button", { name: "Close" }).and(page.locator(":focus")).waitFor();
    const initialFocus = await dialog.evaluate((el) => el.contains(document.activeElement));
    assert.equal(initialFocus, phase === "after");
    await capture("connect");
    if (phase === "after") {
      await page.keyboard.press("Shift+Tab");
      assert.equal(await dialog.getByRole("button", { name: /Delete post/ }).evaluate((el) => el === document.activeElement), true);
      await page.keyboard.press("Tab");
      await dialog.getByRole("button", { name: /Edit post/ }).click();
      await page.getByRole("dialog", { name: "Edit post" }).getByRole("button", { name: "Close" }).and(page.locator(":focus")).waitFor();
      await page.keyboard.press("Escape");
      await opener.and(page.locator(":focus")).waitFor();
    }

    await open("shop");
    await page.getByRole("radio", { name: "Red" }).click();
    const add = page.getByRole("button", { name: "Add to bag", exact: true });
    assert.equal(await add.isEnabled(), phase === "after");
    await capture("shop");
    if (phase === "after") {
      await add.click();
      await page.getByText("Fixture out of stock").waitFor();
      const validation = await page.evaluate(() => window.fixtureCalls.filter(({ path }) => path === "/api/shop/cart/validate"));
      assert.deepEqual(validation.map(({ body }) => body), [{ items: [{ productId: "123", variantId: "102", quantity: 1 }] }]);
      assert.deepEqual(await page.evaluate(() => window.fixtureRoutes), []);
    }

    await open("move");
    await page.getByRole("button", { name: /Ride Auto & Cab/ }).click();
    const destination = page.getByRole("textbox", { name: "Where to?" });
    assert.equal(await destination.evaluate((el) => el === document.activeElement), phase === "after");
    await capture("move");
    if (phase === "after") {
      await destination.fill("Fixture station");
      await destination.press("Enter");
      await page.getByTestId("M02").waitFor();
    }
    if (phase === "after") {
      await open("work");
      const worker = page.locator(".zw-wk").first();
      await worker.waitFor();
      assert.equal(await worker.getAttribute("aria-pressed"), "false");
      assert.equal(await page.getByRole("button", { name: /^Book / }).count(), 0);
      await capture("work");
      await worker.click();
      await page.getByRole("button", { name: /^Book / }).waitFor();
      assert.equal(await worker.getAttribute("aria-pressed"), "true");
      assert((await page.evaluate(() => window.fixtureCalls)).every(({ method }) => method === "GET"));
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    console.log(`PASS ${phase} ${phase === "after" ? "CONNECT/SHOP/MOVE/WORK" : "CONNECT/SHOP/MOVE"} ${width}px ${theme}`);
  } finally { await page.close(); }
}

(async () => {
  if (process.env.PROOF_DIR) await mkdir(process.env.PROOF_DIR, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  try {
    for (const width of widths) for (const theme of ["light", "dark"]) await check(browser, width, theme);
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exit(1); });
