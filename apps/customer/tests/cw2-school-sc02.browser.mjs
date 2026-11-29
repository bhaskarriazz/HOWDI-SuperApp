// SC02 mounted React browser regression tests. All test accounts and school records are synthetic.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || "/workspace/work/runtime/node_modules/playwright/index.mjs"));
const url = process.env.SCHOOL_SC02_FIXTURE_URL || "http://127.0.0.1:5446/apps/customer/tests/fixtures/cw2-school-sc02.html";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
await page.goto(url);
await page.getByRole("tab", { name: "Class 8 A · 2026-27" }).waitFor();

await page.getByRole("tab", { name: "Class 8 A · 2025-26" }).click();
await page.waitForFunction(() => window.__attendanceCalls.reads.some((x) => x.year === "2025-26"));
assert.equal(await page.getByText("Student Example").count(), 1, "selected historical-year roster is displayed");
await page.getByRole("button", { name: "Present" }).click();
await page.getByRole("button", { name: "Save the roll" }).click();
await page.getByText("Saved for 1 student.").waitFor();
const { write, selectedYearRead } = await page.evaluate(() => ({
  write: window.__attendanceCalls.writes[0],
  selectedYearRead: window.__attendanceCalls.reads.findLast((x) => x.year === "2025-26"),
}));
assert.equal(write.year, "2025-26");
assert.equal(write.class, "Class 8");
assert.equal(write.section, "A");
assert.equal(write.date, selectedYearRead.date);
assert.deepEqual(write.marks, [{ student: "ADM-SYNTHETIC", status: "present" }]);

await page.getByRole("tab", { name: "Class 8 A · 2026-27" }).click();
await page.waitForFunction(() => window.__attendanceCalls.reads.some((x) => x.year === "2026-27"));
assert.ok(await page.getByRole("button", { name: "Save the roll" }).isDisabled(), "switching year clears unsaved marks");
for (const width of [390, 768, 1280]) {
  await page.setViewportSize({ width, height: 900 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `no horizontal overflow at ${width}px`);
}
assert.deepEqual(errors, [], "no mounted React runtime errors");
console.log("PASS SC02 selects duplicate class/section by academic year, reads and writes the selected year, clears marks after switching and has no horizontal overflow at 390/768/1280px (all synthetic)");
await browser.close();
