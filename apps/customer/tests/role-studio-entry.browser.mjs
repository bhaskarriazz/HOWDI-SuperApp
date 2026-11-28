import assert from "node:assert/strict";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const playwrightPath = process.env.PLAYWRIGHT_MODULE || "/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
const { chromium } = await import(playwrightPath.startsWith("/") ? pathToFileURL(playwrightPath).href : playwrightPath);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const failures = [];
const apiRequests = [];
page.on("pageerror", error => failures.push(error.message));
page.on("console", message => { if (message.type() === "error") failures.push(message.text()); });
page.on("request", request => { if (/\/api\//.test(request.url())) apiRequests.push(`${request.method()} ${request.url()}`); });

const scenarios = [
  { role: "seller", screen: "BZ02", visible: "Business OS" },
  { role: "worker", screen: "W10", visible: "You're not a HOWDI worker yet" },
  { role: "rider", screen: "M10", visible: "Driver onboarding required" },
  { role: "startup", screen: "OAD001", visible: "Fictional organization workspace" },
  { role: "student", screen: "CA08", visible: "Today" },
];
const results = [];

try {
  await page.goto(process.env.BASE_URL ? `${process.env.BASE_URL}/founder-role-studio.html` : "http://127.0.0.1:5173/founder-role-studio.html", { waitUntil: "networkidle" });
  for (const item of scenarios) {
    await page.locator(`[data-role-id="${item.role}"]`).click();
    await page.waitForFunction(expected => document.querySelector(".zen-host")?.dataset.zenScreen === expected, item.screen, { timeout: 10000 });
    await page.getByText(item.visible, { exact: false }).first().waitFor({ state: "visible", timeout: 10000 });
    if (item.role === "rider") {
      assert.match(await page.locator(".ars-mounted-label").innerText(), /PREVIEW.*MOVE GATE CLOSED/);
      assert.equal(await page.getByText("Driver onboarding required", { exact: false }).count(), 1);
    }
    if (item.role === "worker") assert.equal(await page.getByText("You're not a HOWDI worker yet", { exact: false }).count(), 1);
    if (item.role === "startup") assert.equal(await page.getByText("Synthetic role — not an access grant", { exact: false }).count(), 1);
    results.push({ role: item.role, expectedScreen: item.screen, mounted: true, expectedStateVisible: true });
    if (item !== scenarios.at(-1)) {
      await page.getByRole("button", { name: "Return to Role Atlas" }).first().click();
      await page.locator(`[data-role-id="${scenarios[scenarios.indexOf(item) + 1].role}"]`).waitFor({ state: "visible", timeout: 10000 });
    }
  }
  await page.getByRole("button", { name: "Return to Role Atlas" }).first().click();
  await page.locator('[data-role-id="platform-reviewer"]').click();
  await page.getByText("No approval, audit or finance action is demonstrated", { exact: false }).waitFor({ state: "visible", timeout: 10000 });
  results.push({ role: "platform-reviewer", expectedScreen: "protected/source-only", mounted: true, impersonationBlocked: true });
  assert.deepEqual(apiRequests, [], "fixture studio must not issue network API calls");
  assert.deepEqual(failures, []);
  const report = { route: "/founder-role-studio.html", outcome: "PASS · synthetic mounted route checks only", results, apiRequests, failures };
  const evidence = new URL("../evidence/role-studio/entry-correction-browser-verification.json", import.meta.url);
  fs.writeFileSync(evidence, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
