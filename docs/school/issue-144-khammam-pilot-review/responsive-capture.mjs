// Issue #144: actual Customer React screenshots at responsive School viewports.
// All API responses are synthetic, read-only UI fixtures; this is not authenticated acceptance.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const out = process.env.OUT || path.resolve("docs/school/issue-144-khammam-pilot-review/responsive-review");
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

const targetMeta = new Map([
  ["CA04", ["School admin / principal dashboard", "school console"]], ["CA05", ["Admissions", "admissions"]],
  ["CA07", ["Guardian / parent today", "school today"]], ["CA08", ["Student today", "my school (student)"]],
  ["CA09", ["School setup", "set up your school"]], ["CAD1", ["Desktop school console", "desktop console"]],
  ["CA03", ["Teacher tools", "teaching tools"]], ["SC01", ["Student roster", "students"]],
  ["SC02", ["Attendance", "attendance"]], ["SC03", ["Results review", "results"]],
  ["INS003", ["Timetable builder", "timetable builder"]], ["INS008", ["Reports", "reports"]],
  ["EDU004", ["Academic year setup", "academic year setup"]], ["EDU005", ["Course catalog", "course catalog"]],
  ["EDU006", ["Class and section setup", "class and section setup"]], ["STU007", ["Library / resources", "library / resources"]],
]);

async function row(page, root, text) {
  await page.locator(`[data-testid="${root}"] .zk-row`).filter({ hasText: text }).first().click();
}

async function navigateTo(page, id) {
  // Home -> Learn is the app's real cross-pillar route and gives every capture
  // a deterministic starting screen without private test hooks or app reloads.
  await page.locator('.fhv-brand[aria-label="HOWDI Home"]:visible').first().click();
  await page.locator('button[data-destination="learn"]:visible').first().click();
  await page.locator('[data-testid="L01"] .zk-page h1').waitFor({ state: "visible" });
  await row(page, "L01", "Campus & school");
  await page.locator('[data-testid="CAHUB"] .zk-page h1').waitFor({ state: "visible" });
  if (["CA04", "CA05", "SC01", "SC02", "SC03"].includes(id)) {
    await row(page, "CAHUB", "School console");
    await page.locator('[data-testid="CA04"] .zk-page h1').waitFor({ state: "visible" });
    if (id === "CA04") return;
    if (id === "CA05") return row(page, "CA04", "Admissions");
    const label = { SC01: "Students", SC02: "Attendance", SC03: "Results" }[id];
    await page.locator('[data-testid="CA04"] .zl-qa button').filter({ hasText: label }).first().click();
    return;
  }
  if (["CA07", "CA08", "CA09", "CAD1", "CA03"].includes(id)) {
    const target = ({ CA07: "School today", CA08: "My school (student)", CA09: "Set up your school", CAD1: "Desktop console", CA03: "Teaching tools" })[id];
    return row(page, "CAHUB", target);
  }
  await row(page, "CAHUB", "New proposals");
  await page.locator('[data-testid="SCX00"] .zk-page h1').waitFor({ state: "visible" });
  return row(page, "SCX00", ({ INS003: "Timetable builder", INS008: "Reports", EDU004: "Academic year setup", EDU005: "Course catalog", EDU006: "Class and section setup", STU007: "Library / resources" })[id]);
}

async function geometry(page, id, theme) {
  return page.evaluate(({ screenId, selectedTheme }) => {
    document.documentElement.setAttribute("data-theme", selectedTheme);
    document.documentElement.style.colorScheme = selectedTheme;
    const rect = (element) => {
      if (!element) return null;
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height), maxWidth: style.maxWidth, paddingLeft: style.paddingLeft, paddingRight: style.paddingRight, gridColumns: style.gridTemplateColumns };
    };
    // Screen ids are intentionally retained in navigation history; measure the
    // most recently mounted instance rather than an earlier hidden copy.
    const root = Array.from(document.querySelectorAll(`[data-testid="${screenId}"]`)).at(-1);
    const page = root?.querySelector(".zk-page");
    const content = page?.querySelector(".zk-in");
    const contentBox = content?.getBoundingClientRect();
    const pageBox = page?.getBoundingClientRect();
    const columns = root?.querySelector(".zl-school-dashboard-grid, .zl-school-admissions-grid, .zl-school-today-grid, .zl-school-timetable-grid, .zl-school-report-grid, .zl-dcols");
    const columnRect = columns?.getBoundingClientRect();
    return {
      viewport: { width: innerWidth, height: innerHeight }, theme: document.documentElement.getAttribute("data-theme"),
      page: rect(page), content: rect(content),
      workspaceAvailableWidth: pageBox ? Math.round(pageBox.width - parseFloat(getComputedStyle(page).paddingLeft) - parseFloat(getComputedStyle(page).paddingRight)) : null,
      contentUsedWidth: contentBox ? Math.round(contentBox.width - parseFloat(getComputedStyle(content).paddingLeft) - parseFloat(getComputedStyle(content).paddingRight)) : null,
      screenScrollWidth: page?.scrollWidth || null, screenClientWidth: page?.clientWidth || null,
      documentHorizontalOverflow: document.documentElement.scrollWidth > innerWidth,
      shellHeader: rect(document.querySelector(".fhv-header")), dock: rect(document.querySelector(".fhv-dock")),
      innerColumns: columns ? { x: Math.round(columnRect.x), width: Math.round(columnRect.width), gridTemplateColumns: getComputedStyle(columns).gridTemplateColumns } : null,
    };
  }, { screenId: id, selectedTheme: theme });
}

async function captureContext(width, height, theme, targets) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await context.addInitScript(({ user, theme: currentTheme }) => {
    localStorage.setItem("howdiUser", JSON.stringify(user)); localStorage.setItem("howdiSessionToken", "synthetic-issue144-session");
    localStorage.setItem("howdiWelcomeSeen", "1"); localStorage.setItem("howdiFounderWelcomeSeen", "1"); localStorage.setItem("howdiIntroSeen", "1");
    localStorage.setItem("howdi.v8.prefs", JSON.stringify({ theme: currentTheme, textScale: 100, reducedMotion: true, highContrast: false, captions: true, language: "en" }));
  }, { user: owner, theme });
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === baseOrigin && !url.pathname.startsWith("/api/")) return route.continue();
    const result = fixture(url);
    if (result) return route.fulfill({ status: result[0], contentType: "application/json", body: JSON.stringify(result[1]) });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "Not included in the read-only screenshot fixture." }) });
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  try {
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await page.locator('button[data-destination="learn"]:visible').first().waitFor({ state: "visible" });
    await page.waitForTimeout(2200);
    for (const id of targets) {
      console.log(`capture ${id} ${width} ${theme}`);
      await navigateTo(page, id);
      await page.locator(`[data-testid="${id}"] .zk-page:visible h1`).last().waitFor({ state: "visible" });
      // Let the native pillar's page transition and first read settle before recording geometry.
      await page.waitForTimeout(450);
      const file = `${id.toLowerCase()}-${width}-${theme}.jpg`;
      const measured = await geometry(page, id, theme);
      await page.screenshot({ path: path.join(out, file), type: "jpeg", quality: 82, fullPage: false, animations: "disabled" });
      const scrollElement = page.locator(`[data-testid="${id}"] .zk-page:visible`).last();
      const xScroll = await scrollElement.evaluate((element) => element.scrollWidth > element.clientWidth);
      if (pageErrors.length) errors.push({ id, width, theme, pageErrors: [...pageErrors] });
      views.push({ id, label: targetMeta.get(id)?.[0] || id, file, width, height, theme, geometry: measured, screenHorizontalOverflow: xScroll, syntheticApiFixture: true, readOnly: true, authenticatedBackendAcceptance: false });
    }
  } finally { await context.close(); }
}

const allTargets = [...targetMeta.keys()];
const requested = process.env.ONLY ? new Set(process.env.ONLY.split(",").map((id) => id.trim())) : null;
const targets = allTargets.filter((id) => !requested || requested.has(id));
const widths = (process.env.WIDTHS || "1024,1280,1366,1440,1920").split(",").map((n) => Number(n.trim()));
const themes = (process.env.THEMES || "light,dark").split(",").map((theme) => theme.trim());
await mkdir(out, { recursive: true });
for (const width of widths) {
  const height = width === 390 ? 844 : width === 768 ? 1024 : width === 1024 ? 768 : width === 1920 ? 1080 : 900;
  for (const theme of themes) await captureContext(width, height, theme, targets);
}
const manifest = {
  note: "Full viewport captures from the mounted Customer React application. All API responses are synthetic, read-only fixtures; screenshots are not authenticated or hosted acceptance.",
  app: base, phase: process.env.PHASE || "review",
  fixtureScope: "Synthetic Khammam school label and scoped read-only API fixtures; no backend writes, real student records, or production environment.",
  pageErrors: errors, views,
};
await writeFile(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
await browser.close();
if (errors.length) throw new Error(`Browser page errors: ${JSON.stringify(errors)}`);
if (views.some((view) => view.screenHorizontalOverflow)) throw new Error("At least one School page has horizontal overflow.");
console.log(JSON.stringify({ captures: views.length, pageErrors: errors, horizontalOverflow: views.filter((view) => view.screenHorizontalOverflow).length, out }, null, 2));
