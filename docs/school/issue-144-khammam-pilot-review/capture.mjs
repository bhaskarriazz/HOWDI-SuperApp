// Issue #144 screenshots: actual Customer React pages, synthetic read-only API fixtures.
// This does not create accounts, call a backend, write data, or prove authenticated acceptance.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const out = process.env.OUT || path.resolve("docs/school/issue-144-khammam-pilot-review/screenshots");
const base = process.env.HOWDI_APP_URL || "http://127.0.0.1:5173/";
const baseOrigin = new URL(base).origin;
const owner = { display_name: "Demo School Admin", public_username: "demo.school.admin", email: "demo-admin@example.test" };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] });
const views = [];
const errors = [];

function fixture(url) {
  const p = url.pathname;
  if (p === "/api/profile/me") return [200, { status: "success", user: owner }];
  if (p === "/api/health") return [200, { status: "ok" }];
  if (p === "/api/v8/org/spaces") return [200, { spaces: [{ code: "ORG-DEMO-KHM", kind: "school", name: "Khammam demo school · SYNTHETIC" }] }];
  if (p === "/api/v8/org/roles") return [200, { roles: [], you: [], effective_capabilities: [] }];
  if (p === "/api/v8/learn/me") return [200, { active: [], completed: [] }];
  if (p === "/api/v8/learn/courses") return [200, { items: [], categories: [] }];
  if (p === "/api/v8/school/me/today") return [403, { code: "NOT_ALLOWED", error: "Synthetic admin fixture has no student membership." }];
  if (p.startsWith("/api/v8/school/")) {
    if (p.endsWith("/years")) return [200, { years: [] }];
    if (p.endsWith("/classes")) return [200, { year: "2026-27", classes: [] }];
    if (p.endsWith("/subjects")) return [200, { year: "2026-27", subjects: [] }];
    if (p.endsWith("/students")) return [200, { students: [], next_cursor: null }];
    if (p.endsWith("/overview")) return [200, { year: null, attendance_today: { percent: null, marked: 0, present: 0 }, fees: { open: 0, open_amount: 0, recorded_amount: 0 }, students: 0, students_active: 0, sections: 0, results_waiting: 0, guardian_links_waiting: 0 }];
    if (p.endsWith("/admissions")) return [200, { applications: [], counts: {} }];
    if (p.endsWith("/fees")) return [200, { fees: [] }];
    if (p.endsWith("/me/children")) return [200, { children: [] }];
    if (p.endsWith("/timetable")) return [200, { year: "2026-27", class: "", section: "", slots: [] }];
    if (p.endsWith("/notes")) return [200, { notes: [] }];
    if (p.endsWith("/reports/attendance")) return [200, { sections: [], below_75_percent: [] }];
    if (p.endsWith("/reports/marks")) return [200, { assessments: [] }];
    if (p.endsWith("/reports/fees")) return [200, { by_status: [], terms: [] }];
    if (p.endsWith("/assessments")) return [200, { assessments: [] }];
    if (p.endsWith("/notices")) return [200, { notices: [] }];
    if (p.endsWith("/me/classes")) return [200, { classes: [], subjects: [] }];
    return [200, {}];
  }
  if (p.startsWith("/api/")) return [404, { error: "Not included in the screenshot fixture." }];
  return null;
}

async function capture(id, label, width, height, theme) {
  console.log(`capture ${id} ${width} ${theme}`);
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await context.addInitScript(({ user, theme }) => {
    localStorage.setItem("howdiUser", JSON.stringify(user));
    localStorage.setItem("howdiSessionToken", "synthetic-issue144-session");
    localStorage.setItem("howdiWelcomeSeen", "1");
    localStorage.setItem("howdiFounderWelcomeSeen", "1");
    localStorage.setItem("howdiIntroSeen", "1");
    localStorage.setItem("howdi.v8.prefs", JSON.stringify({ theme, textScale: 100, reducedMotion: true, highContrast: false, captions: true, language: "en" }));
  }, { user: owner, theme });
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === baseOrigin) return route.continue();
    const result = fixture(url);
    if (result) return route.fulfill({ status: result[0], contentType: "application/json", body: JSON.stringify(result[1]) });
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  try {
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2200);
    await page.locator('button[data-destination="learn"]:visible').first().click();
    await page.locator('[data-testid="L01"] .zk-page h1').waitFor({ state: "visible" });
    await page.locator('[data-testid="L01"] .zk-row').filter({ hasText: "Campus & school" }).click();
    await page.locator('[data-testid="CAHUB"] .zk-page h1').waitFor({ state: "visible" });
    if (id === "CAHUB") {
      // Already on the target.
    } else if (id === "SCX00") {
      await page.locator('[data-testid="CAHUB"] .zk-row').filter({ hasText: "New proposals" }).click();
    } else if (id === "CA05" || id === "CA06") {
      await page.locator('[data-testid="CAHUB"] .zk-row').filter({ hasText: "School console" }).click();
      await page.locator('[data-testid="CA04"] .zk-page h1').waitFor({ state: "visible" });
      await page.locator(`[data-testid="CA04"] .zk-row`).filter({ hasText: id === "CA05" ? "Admissions" : "Fees" }).click();
    } else if (["SC01", "SC02", "SC03", "SC04"].includes(id)) {
      await page.locator('[data-testid="CAHUB"] .zk-row').filter({ hasText: "School console" }).click();
      await page.locator('[data-testid="CA04"] .zk-page h1').first().waitFor({ state: "visible" });
      const row = { SC01: "Students", SC02: "Attendance", SC03: "Results", SC04: "Notices" }[id];
      if (id === "SC03") await page.locator('[data-testid="CA04"] .zl-qa button').filter({ hasText: row }).click();
      else await page.locator('[data-testid="CA04"] .zk-row').filter({ hasText: row }).click();
    } else if (["CA01", "CA03", "CA04", "CA07", "CA08", "CA09", "CAD1"].includes(id)) {
      const row = { CA01: "Campus today", CA03: "Teaching tools", CA04: "School console", CA07: "School today", CA08: "My school (student)", CA09: "Set up your school", CAD1: "Desktop console" }[id];
      await page.locator('[data-testid="CAHUB"] .zk-row').filter({ hasText: row }).click();
    } else {
      await page.locator('[data-testid="CAHUB"] .zk-row').filter({ hasText: "New proposals" }).click();
      await page.locator('[data-testid="SCX00"] .zk-page h1').waitFor({ state: "visible" });
      const label = {
        EDU001: "Institute landing", EDU004: "Academic year setup", EDU005: "Course catalog", EDU006: "Class and section setup",
        EDU016: "Homework and assignments", EDU018: "Report cards", EDU020: "Transfer certificate and exit",
        ENR001: "Enrollment type selection", ENR003: "Sibling enrollment", ENR005: "Guardian consent", ENR006: "Minor account invitation",
        ENR008: "Hybrid enrollment", ENR009: "Offline enrollment", ENR011: "Scholarship and discount", ENR013: "Document submission",
        ENR014: "Batch assignment", ENR016: "Doubt resolution", ENR018: "Cancellation and refund request",
        STU002: "Assignment submission", STU007: "Library / resources", INS003: "Timetable builder", INS005: "Staff attendance",
        INS006: "Transport", INS007: "Student records", INS008: "Reports", SC01: "Students", SC02: "Attendance",
        SC03: "Results", SC04: "Notices", SC05: "Join with a code",
      }[id];
      if (!label) throw new Error(`No route label for ${id}`);
      await page.locator('[data-testid="SCX00"] .zk-row').filter({ hasText: label }).click();
    }
    await page.locator(`[data-testid="${id}"] .zk-page h1`).first().waitFor({ state: "visible" });
    const file = `${id.toLowerCase()}-${width}-${theme}.jpg`;
    await page.screenshot({ path: path.join(out, file), type: "jpeg", quality: 82, fullPage: true, animations: "disabled" });
    if (pageErrors.length) errors.push({ id, width, theme, pageErrors });
    views.push({ id, label, file, width, height, theme, syntheticApiFixture: true, readOnly: true, authenticatedBackendAcceptance: false });
  } finally {
    await context.close();
  }
}

await mkdir(out, { recursive: true });
const baseScreens = [
  ["CAHUB", "Learn → Campus & school"], ["CA04", "School console"], ["CA05", "Admissions"], ["CA09", "Set up your school"],
  ["CA07", "Guardian school today (no child linked)"], ["CA08", "My school (student; admin fixture denial)"],
  ["EDU004", "Academic year setup"], ["EDU006", "Class and section setup"], ["INS003", "Timetable builder"],
  ["SC03", "Results workflow (proposal; empty fixture)"], ["EDU020", "School certificate unavailable"],
];
const requested = process.env.ONLY ? new Set(process.env.ONLY.split(",").map((id) => id.trim())) : null;
for (const [id, label] of baseScreens) if (!requested || requested.has(id)) await capture(id, label, 1280, 900, "light");
if (errors.length) throw new Error(`Browser page errors: ${JSON.stringify(errors)}`);
const manifest = {
  note: "Actual Customer React app and routes; profile/session/school/learn API responses are synthetic fixtures. No backend was called and no writes were made. Screenshots are visual evidence only, not authenticated role acceptance.",
  app: base,
  fixtures: "Synthetic Khammam school label, empty or unavailable state DTOs, and admin session token are used only to render read-only screenshots.",
  pageErrors: errors,
  consoleErrors: "Not collected; app-shell API failures can be logged when the fixture does not cover unrelated account/learning endpoints.",
  views,
};
await writeFile(path.resolve(out, "..", "screenshots-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
await browser.close();
console.log(JSON.stringify({ captures: views.length, pageErrors: errors, out }, null, 2));
