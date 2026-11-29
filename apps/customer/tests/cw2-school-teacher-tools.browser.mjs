// Mounted Teacher-tools year-scope regression tests. All accounts and school records are synthetic.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || "/workspace/work/runtime/node_modules/playwright/index.mjs"));
const url = process.env.SCHOOL_TEACHER_TOOLS_FIXTURE_URL || "http://127.0.0.1:5447/apps/customer/tests/fixtures/cw2-school-teacher-tools.html";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const errors = [];
const pages = [];

async function open(screen, duplicate = true, permission = "restricted") {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  pages.push(page);
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(`${url}?screen=${screen}&duplicate=${duplicate ? "1" : "0"}&permission=${permission}`);
  return page;
}

// Homework readback selects a year-qualified assignment from the restricted /me/classes fallback.
const homeworkAmbiguous = await open("EDU016", true);
await homeworkAmbiguous.getByRole("radio", { name: "Class 8 A · 2025-26" }).click();
await homeworkAmbiguous.waitForFunction(() => window.__teacherToolCalls.homeworkReads.some(x => x.year === "2025-26"));
assert.ok(await homeworkAmbiguous.getByText(/could not confirm homework-management permission/i).count(), "management actions fail closed when the role directory is unavailable");
assert.equal(await homeworkAmbiguous.getByText("Set homework for Class 8 A · 2025-26").count(), 0, "does not allow potentially wrong-year subject selection");
assert.equal(await homeworkAmbiguous.getByRole("button", { name: "See submissions" }).count(), 0, "does not expose submission review without confirmed permission");

// With one assigned year, the existing homework endpoint is used and year is preserved on save.
const homeworkSingle = await open("EDU016", false, "manager");
await homeworkSingle.waitForFunction(() => window.__teacherToolCalls.homeworkReads.some(x => x.year === "2026-27"));
await homeworkSingle.getByLabel(/Subject code/).fill("MATH");
await homeworkSingle.getByLabel("Title").fill("Synthetic class practice");
await homeworkSingle.getByLabel("Due on").fill("2026-12-01");
await homeworkSingle.getByRole("button", { name: "Save" }).click();
await homeworkSingle.getByText("Homework set.").waitFor();
assert.equal(await homeworkSingle.evaluate(() => window.__teacherToolCalls.homeworkWrites[0].year), "2026-27");

const homeworkReadOnly = await open("EDU016", false, "reader");
await homeworkReadOnly.waitForFunction(() => window.__teacherToolCalls.homeworkReads.some(x => x.year === "2026-27"));
await homeworkReadOnly.getByText("Your school role can view homework but cannot create assignments or review submissions.").waitFor();
assert.equal(await homeworkReadOnly.getByRole("button", { name: "See submissions" }).count(), 0);

// Timetable view is read-only without school.structure, but reads the selected year correctly.
const timetable = await open("INS003", true);
await timetable.getByRole("radio", { name: "Class 8 A · 2025-26" }).click();
await timetable.waitForFunction(() => window.__teacherToolCalls.timetableReads.some(x => x.year === "2025-26"));
assert.equal(await timetable.getByText("Your timetable is read-only. School staff with structure access can edit it.").count(), 1);
assert.equal(await timetable.getByRole("button", { name: "Save timetable" }).count(), 0, "no edit action without structure capability");

// Study notes read the selected year; subject publication stops when fallback rows cannot be year-matched.
const notes = await open("STU007", true, "restricted");
await notes.getByRole("radio", { name: "Class 8 A · 2025-26" }).click();
await notes.waitForFunction(() => window.__teacherToolCalls.noteReads.some(x => x.year === "2025-26"));
assert.ok(await notes.getByText(/could not confirm note-management permission/i).count(), "note publishing fails closed when the role directory is unavailable");
assert.equal(await notes.getByLabel("Title").count(), 0, "does not display a publish form with ambiguous yearless subject data");
assert.equal(await notes.getByRole("button", { name: "Withdraw" }).count(), 0, "does not offer withdrawal without an author-specific grant");

const notesSingle = await open("STU007", false, "manager");
await notesSingle.waitForFunction(() => window.__teacherToolCalls.noteReads.some(x => x.year === "2026-27"));
await notesSingle.getByLabel("Subject").selectOption("MATH");
await notesSingle.getByLabel("Title").fill("Synthetic study note");
await notesSingle.getByRole("textbox", { name: "Notes" }).fill("Year-scoped study material.");
await notesSingle.getByRole("button", { name: "Publish notes" }).click();
await notesSingle.getByText("Notes published to the class.").waitFor();
assert.equal(await notesSingle.evaluate(() => window.__teacherToolCalls.noteWrites[0].year), "2026-27");

const notesReadOnly = await open("STU007", false, "reader");
await notesReadOnly.waitForFunction(() => window.__teacherToolCalls.noteReads.some(x => x.year === "2026-27"));
await notesReadOnly.getByText("Your school role has read-only access to study notes.").waitFor();
assert.equal(await notesReadOnly.getByLabel("Title").count(), 0);

for (const width of [390, 768, 1280]) {
  await notesSingle.setViewportSize({ width, height: 900 });
  assert.equal(await notesSingle.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `no horizontal overflow at ${width}px`);
}
assert.deepEqual(errors, [], "no mounted React runtime errors");
console.log("PASS EDU016, INS003 and STU007 preserve year-specific reads/writes, hide write/review actions without confirmed grants, and keep notes read-only without author authorization; no overflow at 390/768/1280px (all synthetic)");
await Promise.all(pages.map(page => page.close()));
await browser.close();
