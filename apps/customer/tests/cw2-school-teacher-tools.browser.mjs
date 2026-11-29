// Mounted Teacher-tools year-scope regression tests. All accounts and school records are synthetic.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || "/workspace/work/runtime/node_modules/playwright/index.mjs"));
const url = process.env.SCHOOL_TEACHER_TOOLS_FIXTURE_URL || "http://127.0.0.1:5447/apps/customer/tests/fixtures/cw2-school-teacher-tools.html";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const errors = [];
const pages = [];

async function open(screen, duplicate = true, permission = "restricted", withdraw = false) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  pages.push(page);
  page.on("pageerror", error => errors.push(error.message));
  const withdrawValue = typeof withdraw === "string" ? withdraw : withdraw ? "1" : "0";
  await page.goto(`${url}?screen=${screen}&duplicate=${duplicate ? "1" : "0"}&permission=${permission}&withdraw=${withdrawValue}`);
  return page;
}

// Homework readback selects a year-qualified assignment from the restricted /me/classes fallback.
const homeworkAmbiguous = await open("EDU016", true);
await homeworkAmbiguous.getByRole("radio", { name: "Class 8 A · 2025-26" }).click();
await homeworkAmbiguous.waitForFunction(() => window.__teacherToolCalls.homeworkReads.some(x => x.year === "2025-26"));
assert.ok(await homeworkAmbiguous.getByText(/server has not provided a self-only capability response/i).count(), "management actions fail closed when neither permission contract can confirm access");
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
assert.ok(await notes.getByText(/server has not provided a self-only capability response/i).count(), "note publishing fails closed when neither permission contract can confirm access");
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

// A narrow teacher has no role-directory permission. A server-issued self_capabilities
// list and year-scoped /me/classes subjects permit only the actions actually returned.
const homeworkNarrow = await open("EDU016", false, "narrow");
await homeworkNarrow.getByLabel(/Subject code/).waitFor();
await homeworkNarrow.getByLabel(/Subject code/).fill("MATH");
await homeworkNarrow.getByLabel("Title").fill("Synthetic narrow-role assignment");
await homeworkNarrow.getByLabel("Due on").fill("2026-12-01");
await homeworkNarrow.getByRole("button", { name: "Save" }).click();
await homeworkNarrow.getByText("Homework set.").waitFor();
assert.equal(await homeworkNarrow.evaluate(() => window.__teacherToolCalls.homeworkWrites[0].year), "2026-27");
assert.equal(await homeworkNarrow.evaluate(() => window.__teacherToolCalls.homeworkWrites[0].subject), "MATH");

// An author-specific note action comes from the note DTO itself. It is usable
// even when the broad role directory and the self-capability extension are absent.
const ownNote = await open("STU007", false, "restricted", true);
await ownNote.waitForFunction(() => window.__teacherToolCalls.noteReads.length > 0);
await ownNote.getByRole("button", { name: "Withdraw" }).click();
await ownNote.getByText("Your note was withdrawn.").waitFor();
assert.equal(await ownNote.evaluate(() => window.__teacherToolCalls.noteWithdrawals.length), 1);
assert.equal(await ownNote.getByRole("button", { name: "Withdraw" }).count(), 0, "withdrawn note action is removed only after the server response confirms withdrawal");

const nonAuthorNote = await open("STU007", false, "restricted", false);
await nonAuthorNote.waitForFunction(() => window.__teacherToolCalls.noteReads.length > 0);
assert.equal(await nonAuthorNote.getByRole("button", { name: "Withdraw" }).count(), 0, "does not expose note withdrawal when the server omits the author-specific flag");

const malformedWithdraw = await open("STU007", false, "restricted", "malformed");
await malformedWithdraw.waitForFunction(() => window.__teacherToolCalls.noteReads.length > 0);
await malformedWithdraw.getByRole("button", { name: "Withdraw" }).click();
await malformedWithdraw.getByText(/server did not confirm that this note was withdrawn/i).waitFor();
assert.equal(await malformedWithdraw.getByText("Read-only example").count(), 1, "malformed 200 response does not remove a note or claim success");

const deniedWithdraw = await open("STU007", false, "restricted", "denied");
await deniedWithdraw.waitForFunction(() => window.__teacherToolCalls.noteReads.length > 0);
await deniedWithdraw.getByRole("button", { name: "Withdraw" }).click();
await deniedWithdraw.getByText(/role in this school doesn’t include this/i).waitFor();
assert.equal(await deniedWithdraw.getByText("Read-only example").count(), 1, "a denied write keeps the note visible and reports the server denial");

for (const width of [390, 768, 1280]) {
  await notesSingle.setViewportSize({ width, height: 900 });
  assert.equal(await notesSingle.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `no horizontal overflow at ${width}px`);
}
assert.deepEqual(errors, [], "no mounted React runtime errors");
console.log("PASS EDU016, INS003 and STU007: server-scoped capability fallback, year-bound assigned subjects, author-only note withdrawal, read-only/error paths and 390/768/1280px overflow (all synthetic)");
await Promise.all(pages.map(page => page.close()));
await browser.close();
