import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { localDateKey } from "../src/v8/zen/myTime.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const base = process.env.MY_TIME_APP_URL || "http://127.0.0.1:48879/tests/fixtures/r48-monday/index.html";
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.setDefaultTimeout(5000);
const errors = [];
const requests = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("request", (request) => {
  if (new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
});
const date = localDateKey();
const useSession = (account, epoch) => page.evaluate(([a, e]) => window.setFixtureSession(a, e), [account, epoch]);
const show = (copy) => page.getByText(copy, { exact: true }).waitFor();
const button = (name) => page.getByRole("button", { name, exact: true });
async function capture(name) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (!process.env.SHOTS) return;
  await mkdir(process.env.SHOTS, { recursive: true });
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true, animations: "disabled" });
}

try {
  await page.goto(`${base}?screen=walking`);
  await show("No days recorded yet.");
  await button("Save entry").click();
  await show("Enter walking minutes, steps, or both.");
  await page.getByLabel("Walking minutes").fill("24");
  await button("Save entry").click();
  await show("Entry saved on this device.");
  await show("24 minutes logged · No steps logged");
  await page.reload();
  await show("24 minutes logged · No steps logged");
  await capture("walking-390");
  await button("Save entry").click();
  await page.getByLabel("Steps").fill("1200");
  await button("Save entry").click();
  await show("This date already has an entry. Edit it from the history.");
  console.log("PASS Walking validation, server-free save and reload, duplicate date protection");

  await button(`Edit entry for ${date}`).click();
  await page.getByLabel("Steps").fill("1200");
  await button("Save changes").click();
  await show("Entry updated on this device.");
  await show("24 minutes logged · 1,200 steps logged");
  await button(`Edit entry for ${date}`).click();
  await page.getByLabel("Entry type").selectOption("rest");
  await button("Save changes").click();
  await show("0 walking days · 1 rest day");
  await show("No minutes logged · No steps logged");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("howdi.walking-log.v1:fixture-a")));
  assert.deepEqual(saved.entries, [{ date, kind: "rest" }]);
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.emulateMedia({ colorScheme: "dark" });
  await capture("walking-rest-820");
  console.log("PASS Walking edit, rest-day history and weekly totals");

  await useSession(null, null);
  await show("Sign in to open your walking log.");
  await useSession("fixture-b", "second");
  await show("No days recorded yet.");
  await useSession("fixture-a", "third");
  await show("0 walking days · 1 rest day");
  await button(`Delete entry for ${date}`).click();
  await button("Cancel deletion").click();
  await show("0 walking days · 1 rest day");
  await button(`Delete entry for ${date}`).click();
  await button("Confirm deletion").click();
  await show("No days recorded yet.");
  await page.reload();
  await show("No days recorded yet.");
  await page.goto(`${base}?screen=walking&readOnly=1`);
  await show("Weekly summary");
  assert.equal(await button("Save entry").count(), 0);
  assert.equal(await page.getByRole("heading", { name: "History" }).count(), 0);
  console.log("PASS Walking account isolation, deletion, and read-only summary");

  await page.goto(`${base}?screen=session`);
  await page.getByLabel("Minutes of active HOWDI time").fill("31");
  await button("Save goal on this device").click();
  await show("Your device-only goal is 31 minutes per day.");
  await useSession(null, null);
  await show("Sign in to open My Time. No usage data is read or stored without an account session.");
  assert.equal(await page.getByText(/31 minutes/).count(), 0);
  await useSession("fixture-b", "second");
  await show("No tracked time yet");
  assert.equal(await page.getByLabel("Minutes of active HOWDI time").inputValue(), "");
  await page.getByLabel("Minutes of active HOWDI time").fill("42");
  await button("Save goal on this device").click();
  await show("Your device-only goal is 42 minutes per day.");
  await useSession("fixture-a", "third");
  await show("Your device-only goal is 31 minutes per day.");
  assert.equal(await page.getByText(/42 minutes/).count(), 0);
  await useSession("fixture-b", "fourth");
  await show("Your device-only goal is 42 minutes per day.");
  assert.equal(await page.getByText(/31 minutes/).count(), 0);
  console.log("PASS My Time logout, account switch and re-login in the same mounted React tree");
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log("PASS No API requests or page errors");
} finally {
  await browser.close();
}
