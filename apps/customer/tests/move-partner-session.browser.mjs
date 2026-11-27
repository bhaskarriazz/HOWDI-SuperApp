import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const base = process.env.FIXTURE_BASE || "http://127.0.0.1:48887";
const proofDir = process.env.PROOF_DIR;
if (proofDir) await mkdir(proofDir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", headless: true });
let checks = 0;
const check = (name, value) => { assert.ok(value, name); checks += 1; console.log(`PASS ${name}`); };
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${base}/tests/browser/move-partner-session/?theme=light#zen=M09`);
  await page.getByTestId("M09").waitFor();
  await page.getByRole("button", { name: "Edit vehicle details" }).waitFor();
  await page.getByRole("button", { name: "Edit vehicle details" }).click();
  await page.getByRole("textbox", { name: "Plate" }).fill("A_TEMP_PLATE");

  await page.evaluate(() => { window.movePartnerFixture.ridesPending.B = true; window.switchMoveAccount("B"); });
  await page.waitForTimeout(50);
  const interim = await page.locator('[data-testid="M09"]').innerText();
  check("Account A application and open form disappear immediately on session switch", !interim.includes("A Zone") && !interim.includes("A_TEMP_PLATE") && !(await page.getByRole("dialog").count()));
  await page.evaluate(() => window.releaseMoveRides("A"));
  await page.waitForTimeout(40);
  check("delayed Account A response cannot restore its vehicle or application state", !(await page.locator('[data-testid="M09"]').innerText()).includes("A Zone"));
  await page.evaluate(() => window.releaseMoveRides("B"));
  await page.getByText(/Status: draft · B Zone/).waitFor();
  await page.getByRole("button", { name: "Edit vehicle details" }).click();
  const plate = await page.getByRole("textbox", { name: "Plate" }).inputValue();
  check("Account B receives only its own saved vehicle data after the open A form is cleared", plate === "BB02BB2222");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByText(/Status: draft · B Zone/).waitFor();
  const bWrites = await page.evaluate(() => window.movePartnerFixture.calls.filter((call) => call.account === "B" && call.method === "PUT"));
  check("vehicle detail edit uses the existing authenticated PUT application contract", bWrites.length === 1 && bWrites[0].path === "/api/v8/rides/application" && bWrites[0].body.vehicle_class === "Auto");

  await page.evaluate(() => window.switchMoveAccount("C"));
  await page.getByText(/Status: submitted · C Zone/).waitFor();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  check("server-reported submitted application remains under review and cannot enter the driver desk", !(await page.getByTestId("M10").count()) && /Status: submitted · C Zone/.test(await page.locator('[data-testid="M09"]').innerText()));

  // Account E fails the first load, then the retry path returns a real-shaped empty state.
  await page.evaluate(() => { window.movePartnerFixture.apps.E = null; window.movePartnerFixture.failNext.add("E"); window.switchMoveAccount("E"); });
  await page.getByRole("button", { name: "Retry" }).waitFor();
  await page.getByRole("button", { name: "Retry" }).click();
  await page.getByTestId("M09").waitFor();
  await page.getByRole("button", { name: "Continue", exact: true }).waitFor();
  check("Move service failure exposes retry and successful empty result supports starting a new application", await page.locator('[data-testid="M09"]').count() === 1);

  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("textbox", { name: "Plate" }).fill("EE04EE4444");
  for (const [label, value] of [["Licence valid until", "2027-12-31T12:00"], ["Permit valid until", "2027-12-31T12:00"], ["Insurance valid until", "2027-12-31T12:00"]]) await page.getByLabel(label).fill(value);
  await page.getByText("I am at least 18.", { exact: true }).click();
  await page.getByText("These documents and vehicle details are accurate for preview verification.", { exact: true }).click();
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByText(/Status: draft · E Zone/).waitFor();
  const created = await page.evaluate(() => window.movePartnerFixture.calls.filter((call) => call.account === "E" && call.method === "PUT"));
  check("new driver application saves its own vehicle details through the existing PUT contract", created.length === 1 && created[0].path === "/api/v8/rides/application" && created[0].body.plate === "EE04EE4444");

  await page.getByRole("button", { name: "Submit for verification" }).click();
  await page.getByText("Provide all six required documents.").waitFor();
  check("incomplete evidence is rejected visibly and does not create a submitted state", (await page.evaluate(() => window.movePartnerFixture.apps.E.state)) === "draft");

  const samplePng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  for (const label of ["Driving licence", "RC (registration)", "Commercial vehicle permit", "Vehicle insurance", "Vehicle fitness & safety"]) {
    await page.getByRole("button", { name: "Add", exact: true }).first().click();
    await page.getByLabel(label).setInputFiles({ name: "synthetic.png", mimeType: "image/png", buffer: samplePng });
    await page.waitForFunction((name) => window.movePartnerFixture.apps.E.document_kinds.length >= 2 + ["Driving licence", "RC (registration)", "Commercial vehicle permit", "Vehicle insurance", "Vehicle fitness & safety"].indexOf(name), label);
  }
  await page.getByRole("button", { name: "Submit for verification" }).click();
  await page.getByText(/Status: submitted · E Zone/).waitFor();
  check("server-confirmed submission moves the application to pending review, not activation", (await page.evaluate(() => window.movePartnerFixture.apps.E.state)) === "submitted" && !(await page.getByTestId("M10").count()));
  await page.waitForTimeout(3200); // let the existing success toast clear before the review captures

  for (const width of [390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
    const metrics = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    check(`M09 Light has no horizontal overflow at ${width}px`, metrics.scroll <= metrics.client + 1);
    if (proofDir) await page.locator('[data-testid="M09"]').screenshot({ path: path.join(proofDir, `move-m09-${width}-light.png`) });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  for (const width of [390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
    const metrics = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    check(`M09 Dark has no horizontal overflow at ${width}px`, metrics.scroll <= metrics.client + 1);
    if (proofDir) await page.locator('[data-testid="M09"]').screenshot({ path: path.join(proofDir, `move-m09-${width}-dark.png`) });
  }
  check("no uncaught browser errors", errors.length === 0);
  await page.evaluate(() => window.switchMoveAccount("D"));
  await page.getByText(/Status: approved · D Zone/).waitFor();
  await page.getByRole("button", { name: "Open driver desk" }).click();
  await page.getByTestId("M10").waitFor();
  check("driver desk route opens only after server-confirmed approved status", await page.getByTestId("M10").count() === 1);
  await page.close();
  console.log(`Move partner browser checks: ${checks} passed, 0 failed.`);
} finally { await browser.close(); }
