import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const customerRoot = fileURLToPath(new URL("../", import.meta.url));
const evidenceDir = path.join(customerRoot, "evidence/role-studio");
const playwrightPath = process.env.PLAYWRIGHT_MODULE || process.env.PLAYWRIGHT || "/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
const { chromium } = await import(playwrightPath.startsWith("/") ? pathToFileURL(playwrightPath).href : playwrightPath);
const route = `${process.env.BASE_URL || "http://127.0.0.1:5173"}/founder-role-studio.html`;
const failures = [];
const apiRequests = [];
const screenshots = [];
const responsive = [];
fs.mkdirSync(evidenceDir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(7000);
page.on("pageerror", error => failures.push({ type: "pageerror", message: error.message }));
page.on("console", message => { if (message.type() === "error") failures.push({ type: "console", message: message.text() }); });
page.on("response", response => { if (response.status() >= 400) failures.push({ type: "http", status: response.status(), url: response.url() }); });
page.on("request", request => { if (/\/api\//.test(request.url())) apiRequests.push({ method: request.method(), url: request.url() }); });

async function chooseRole(id) {
  const selector = page.getByLabel("Switch fictional role");
  if (await selector.count()) {
    await selector.selectOption(id);
    return;
  }
  await page.locator(`[data-role-id="${id}"]`).click();
}
async function currentScreen(id) {
  const screen = page.locator(`[data-zen-screen="${id}"]`);
  await screen.waitFor({ state: "attached" });
  await screen.locator("h1").waitFor({ state: "visible" });
  assert.equal(await screen.count(), 1, `${id} is the mounted route`);
}
async function capture(name) {
  await page.screenshot({ path: path.join(evidenceDir, name), animations: "disabled" });
  screenshots.push(name);
}
async function overflow(width, theme) {
  const metrics = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  const pass = metrics.document <= metrics.viewport && metrics.body <= metrics.viewport;
  responsive.push({ width, theme, ...metrics, pass });
  assert.ok(pass, `horizontal overflow ${width}px ${theme}: ${JSON.stringify(metrics)}`);
}
async function setTheme(name) {
  const current = (await page.locator(".ars-root").getAttribute("class")).includes(" dark") ? "dark" : "light";
  if (current !== name) await page.locator(".fhv-theme").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), name);
}

try {
  await page.goto(route, { waitUntil: "networkidle" });
  assert.equal(await page.title(), "HOWDI · All-Role Experience Studio");
  assert.deepEqual(await page.locator(".fhv-dock button").allTextContents().then(values => values.map(value => value.trim())), ["Connect", "Shop", "Spark", "Move", "Work", "Learn"]);

  // Principal: native CA04 dashboard -> Notice composer -> local-only published fixture.
  await chooseRole("school-admin");
  await currentScreen("CA04");
  assert.match(await page.locator("[data-zen-screen='CA04']").innerText(), /128[\s\S]*Students/);
  await capture("school-ca04-principal-1440-light.png");
  await page.locator("[data-zen-screen='CA04']").getByRole("button", { name: "Notices" }).click();
  await currentScreen("SC04");
  await page.getByLabel("Notice", { exact: true }).fill("Synthetic assembly notice");
  await page.getByLabel("Details", { exact: true }).fill("A fictional local rehearsal; no school accounts are notified.");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByText("Notice published inside HOWDI.").waitFor();
  await page.getByText("Synthetic assembly notice", { exact: true }).waitFor();

  // Teacher: CA03 -> SC02 roll call, reflected in shared in-memory demo data for student read-only view.
  await chooseRole("school-teacher");
  await currentScreen("CA03");
  await page.getByText("Mark attendance", { exact: true }).click();
  await currentScreen("SC02");
  await page.getByRole("button", { name: "Absent" }).first().click();
  await page.getByRole("button", { name: "Save the roll" }).click();
  await page.getByText("Saved for 1 student", { exact: false }).waitFor();

  // Student: the role selector now opens the actual CA08 dashboard. Submit one fictional assignment and observe its state.
  await chooseRole("student");
  await currentScreen("CA08");
  await page.getByText("Asha Demo", { exact: true }).waitFor();
  await page.getByText("Timetable · Sat", { exact: true }).waitFor();
  await page.getByText("18 of 20", { exact: true }).waitFor();
  await page.getByText("MATH · One-step equations", { exact: true }).waitFor();
  await page.getByText("Absent", { exact: true }).waitFor();
  await page.getByText("Synthetic assembly notice", { exact: true }).waitFor();
  await capture("school-ca08-student-390-light-before-submit.png");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await currentScreen("STU002");
  await page.getByLabel("Your answer or submission notes").fill("My fictional answer for the local walkthrough.");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await page.getByText("Submitted successfully.").waitFor();
  await page.locator("[data-zen-screen='CA08'] h1").waitFor({ state: "visible", timeout: 5000 });
  await page.getByText("Submitted · awaiting review", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Submit", exact: true }).count(), 0, "submitted homework cannot be accidentally submitted again");

  // Guardian: read-only linked-child view; no teacher capability or write action is exposed.
  await chooseRole("guardian");
  await currentScreen("CA07");
  await page.getByText("Asha Demo", { exact: false }).first().waitFor();
  await page.getByText(/TEST-ONLY · Term 1/).first().waitFor();
  assert.equal(await page.getByRole("button", { name: "Save the roll", exact: true }).count(), 0);
  assert.equal(await page.getByRole("button", { name: "Publish", exact: true }).count(), 0);

  // Responsive layout checks on the actual mounted Student screen. Capture only new action evidence, not a repeated gallery.
  await chooseRole("student");
  await currentScreen("CA08");
  for (const width of [390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (const theme of ["light", "dark"]) {
      await setTheme(theme);
      await overflow(width, theme);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await setTheme("dark");
  const tail = page.getByText("Ticking homework is just for you — it stays on this device.", { exact: true });
  await tail.scrollIntoViewIfNeeded();
  const clearance = await page.evaluate(() => {
    const text = [...document.querySelectorAll("p")].find(node => node.textContent.includes("Ticking homework is just for you"));
    const dock = document.querySelector(".fhv-dock");
    return { textBottom: text?.getBoundingClientRect().bottom, dockTop: dock?.getBoundingClientRect().top, pageScrollY: window.scrollY };
  });
  assert.ok(clearance.textBottom <= clearance.dockTop, `student content remains scrollable above the dock: ${JSON.stringify(clearance)}`);
  await capture("school-ca08-student-390-dark-submitted.png");

  // The synthetic store is deliberately page-memory only; prove it does not survive refresh.
  await page.reload({ waitUntil: "networkidle" });
  await chooseRole("student");
  await currentScreen("CA08");
  await page.getByRole("button", { name: "Submit", exact: true }).waitFor();
  assert.equal(await page.getByText("Submitted · awaiting review", { exact: true }).count(), 0);
  assert.equal(await page.getByText("Synthetic assembly notice", { exact: true }).count(), 0);

  assert.deepEqual(apiRequests, [], "all Founder rehearsal API calls were fulfilled by the local fixture, not the network");
  assert.deepEqual(failures, []);
  const result = {
    status: "PASS · SYNTHETIC-MOUNTED ONLY",
    assertions: [
      "Principal CA04 mounted from Role Atlas, read synthetic overview, and published a local notice fixture.",
      "Teacher CA03 mounted, marked synthetic attendance through SC02, and the student view reflected it.",
      "Student CA08 displayed a synthetic same-day timetable entry and a published sample mark.",
      "Student CA08 submitted synthetic homework; the dashboard showed Submitted · awaiting review and removed Submit.",
      "Guardian CA07 showed a synthetic linked child and TEST-ONLY fee record with no staff write controls.",
      "Six-pillars dock remained Connect, Shop, Spark, Move, Work, Learn.",
      "No /api network requests; a real browser refresh reset local fixture actions, proving there was no persistence.",
    ],
    responsive,
    screenshots,
    networkApiRequests: apiRequests,
    errors: failures,
    authenticatedBackend: "NOT TESTED · no real HOWDI session or disposable School tenant was used",
  };
  fs.writeFileSync(path.join(evidenceDir, "school-browser-verification.json"), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
