// Synthetic after-login demonstrations for the School and Student dashboards.
// Every auth/org/school API response is intercepted; this script has no backend credentials.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const out = process.env.OUT || path.resolve("docs/school/issue-144-khammam-pilot-review/after-login");
const base = process.env.HOWDI_APP_URL || "http://127.0.0.1:5173/";
const apiOrigin = process.env.HOWDI_API_ORIGIN || "http://127.0.0.1:5000";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] });
const contexts = [];
const scenarios = [
  { role: "school-admin", persona: "principal", screen: "CA04", user: { full_name: "Synthetic Principal", public_username: "demo.principal" } },
  { role: "student", persona: "student", screen: "CA08", user: { full_name: "Synthetic Student", public_username: "demo.student" } },
];
const widths = (process.env.WIDTHS || "390,768,1024,1280,1366,1440,1920").split(",").map((x) => Number(x.trim()));
const themes = (process.env.THEMES || "light,dark").split(",").map((x) => x.trim());
const results = [];
const date = new Date().toISOString().slice(0, 10);

function fixture(scenario, pathname) {
  if (pathname === "/api/health") return [200, { status: "ok" }];
  if (pathname === "/api/auth/login") return [200, { status: "success", token: `SYNTHETIC-${scenario.role}-TOKEN`, user: scenario.user }];
  if (pathname === "/api/profile/me") return [200, { status: "success", user: scenario.user }];
  if (pathname === "/api/customer/home-preferences") return [200, { status: "success", preferences: { selected_pillars: [], aura: "blue", nickname: "Ask HOWDI" } }];
  if (pathname === "/api/v8/org/spaces") return [200, { status: "success", spaces: [{ code: "ORG-DEMO-KHM", kind: "school", name: "Khammam Pilot School", role: scenario.persona, role_label: scenario.persona === "student" ? "Student" : "Principal" }] }];
  if (pathname === "/api/v8/school/overview" && scenario.screen === "CA04") return [200, {
    year: "2026–27", attendance_today: { percent: 94, marked: 127, present: 119 },
    fees: { open: 0, open_amount: 0, recorded_amount: 0 }, students: 128, students_active: 123,
    sections: 16, results_waiting: 1, guardian_links_waiting: 3,
  }];
  if (pathname === "/api/v8/school/me/today" && scenario.screen === "CA08") return [200, {
    date, student: { name: scenario.user.full_name, admission_no: "SYN-101", class: "Class 8", section: "A" },
    attendance: { today: [{ period: 1, status: "present" }], month: { marked: 12, present: 11, percent: 92 } },
    timetable: { weekday: new Date(`${date}T12:00:00Z`).getUTCDay(), periods: [
      { period: 1, starts_at: "09:00", ends_at: "09:45", subject: "MATH", subject_name: "Mathematics", room: "R8" },
      { period: 2, starts_at: "09:50", ends_at: "10:35", subject: "SCI", subject_name: "Science", room: "R8" },
    ] },
    homework: [{ code: "HW-SYN-001", subject: "MATH", subject_name: "Mathematics", title: "Practice 4.2", details: "Synthetic read-only example", due_on: date, submission: null }],
    results: [{ subject: "MATH", name: "Unit test · synthetic", score: 22, max_marks: 25, published_at: `${date}T08:00:00.000Z` }],
    notes: [{ code: "NT-SYN-001", title: "Revision notes: equations", subject_name: "Mathematics", kind: "exam" }],
    notices: [{ title: "Assembly notice · synthetic", body: "This notice is synthetic fixture content; it is not an actual school announcement." }],
    subjects: [{ code: "MATH", name: "Mathematics" }, { code: "SCI", name: "Science" }], withheld: [],
  }];
  if (pathname.startsWith("/api/v8/school/")) {
    if (pathname.endsWith("/years")) return [200, { years: [] }];
    return [200, {}];
  }
  if (pathname.startsWith("/api/")) return [404, { error: "Not included in this read-only after-login fixture." }];
  return null;
}

for (const scenario of scenarios) {
  for (const theme of themes) {
      const firstWidth = widths[0];
      const firstHeight = firstWidth === 390 ? 844 : firstWidth === 768 ? 1024 : firstWidth === 1024 ? 768 : firstWidth === 1920 ? 1080 : 900;
      const context = await browser.newContext({ viewport: { width: firstWidth, height: firstHeight }, deviceScaleFactor: 1, reducedMotion: "reduce" });
      await context.addInitScript((selectedTheme) => {
        localStorage.setItem("howdi.v8.prefs", JSON.stringify({ theme: selectedTheme, textScale: 100, reducedMotion: true, highContrast: false, captions: true, language: "en" }));
        localStorage.setItem("howdiThemeV3", selectedTheme);
        localStorage.setItem("howdiWelcomeSeen", "1");
        localStorage.setItem("howdiFounderWelcomeSeen", "1");
        localStorage.setItem("howdiIntroSeen", "1");
      }, theme);
      const requests = [];
      await context.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.pathname.startsWith("/api/")) {
          const data = fixture(scenario, url.pathname);
          requests.push({ method: request.method(), path: url.pathname, status: data?.[0] ?? 404,
            bearerPresent: Boolean(request.headers().authorization) });
          return route.fulfill({ status: data?.[0] ?? 404, contentType: "application/json", body: JSON.stringify(data?.[1] ?? { error: "Not included in this fixture." }) });
        }
        if (url.origin === new URL(base).origin) return route.continue();
        return route.abort();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      await page.goto(new URL("/welcome", base).toString(), { waitUntil: "domcontentloaded" });
      // Exercise the published Founder Auth V3 route and its existing session handoff.
      await page.locator(".hfw-signin-link").click();
      const auth = page.locator('[data-howdi-auth="login"]');
      await auth.waitFor({ state: "visible" });
      await auth.getByRole("button", { name: "Use my password" }).click();
      await auth.getByLabel("Email or @username").fill(scenario.user.public_username);
      await auth.locator("#hfa-password").fill("synthetic-password-unused");
      await auth.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForFunction((token) => localStorage.getItem("howdiSessionToken") === token, `SYNTHETIC-${scenario.role}-TOKEN`);
      const target = page.locator(`[data-testid="${scenario.screen}"] .zk-page`).last();
      await target.waitFor({ state: "visible", timeout: 15000 });
      await page.waitForTimeout(350);
      const directory = path.join(out, scenario.role);
      await mkdir(directory, { recursive: true });
      for (const width of widths) {
      const height = width === 390 ? 844 : width === 768 ? 1024 : width === 1024 ? 768 : width === 1920 ? 1080 : 900;
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(120);
      const captured = await target.evaluate((el) => ({
        title: el.querySelector("h1")?.textContent?.trim() || "",
        text: el.innerText,
        horizontalOverflow: el.scrollWidth > el.clientWidth,
        pageScrollWidth: document.documentElement.scrollWidth,
        viewportWidth: innerWidth,
      }));
      const required = scenario.screen === "CA08" ? ["Timetable", "Homework", "Results", "Notices", "Notes and exam prep"] : ["Attendance", "Fees open", "Students", "Quick actions", "Admissions"];
      const missingRequired = required.filter((text) => !captured.text.includes(text));
      const file = `${scenario.role}-${width}-${theme}.jpg`;
      await page.screenshot({ path: path.join(directory, file), type: "jpeg", quality: 84, fullPage: false, animations: "disabled" });
      results.push({ role: scenario.role, screen: scenario.screen, file: path.join(scenario.role, file), width, height, theme,
        syntheticFixture: true, backendAuthenticated: false, pageErrors, missingRequired,
        horizontalOverflow: captured.horizontalOverflow || captured.pageScrollWidth > captured.viewportWidth,
        title: captured.title, requests: [...requests], ui: captured.text });
      if (width === 390 || width === 1440) {
        const maxScroll = await target.evaluate((el) => el.scrollHeight - el.clientHeight);
        for (const position of ["middle", "bottom"]) {
          await target.evaluate((el, y) => { el.scrollTop = y; }, position === "middle" ? Math.floor(maxScroll / 2) : maxScroll);
          await page.waitForTimeout(80);
          const detailFile = `${scenario.role}-${width}-${theme}-${position}.jpg`;
          await page.screenshot({ path: path.join(directory, detailFile), type: "jpeg", quality: 84, fullPage: false, animations: "disabled" });
          results.push({ role: scenario.role, screen: scenario.screen, file: path.join(scenario.role, detailFile), width, height, theme,
            view: position, syntheticFixture: true, backendAuthenticated: false, pageErrors,
            missingRequired: [], horizontalOverflow: captured.horizontalOverflow || captured.pageScrollWidth > captured.viewportWidth,
            title: captured.title, requests: [...requests], ui: captured.text });
        }
        await target.evaluate((el) => { el.scrollTop = 0; });
      }
      }
      await context.close();
  }
}

await writeFile(path.join(out, "manifest.json"), JSON.stringify({
  note: "Role-based sign-in and School screens rendered in the actual Customer React application. Credentials, login, active memberships, overview and student-day responses are synthetic intercepted fixtures. No real backend was contacted; no writes were accepted.",
  base, widths, themes, results,
}, null, 2) + "\n");
const esc = (value) => String(value).replace(/[&<>\"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
const makeGallery = (role) => {
  const items = results.filter((item) => item.role === role);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>HOWDI ${esc(role)} after-login gallery</title><style>body{margin:0;background:#f4f6fa;color:#172033;font:16px/1.5 system-ui,sans-serif}main{max-width:1500px;margin:auto;padding:24px}h1{margin:0 0 8px}.notice{padding:14px 16px;border:1px solid #d69325;background:#fff6df;border-radius:12px;margin:18px 0 24px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:18px}.shot{background:white;border:1px solid #dce1ea;border-radius:14px;padding:12px}.shot img{display:block;max-width:100%;height:auto;max-height:760px;object-fit:contain;object-position:top;border-radius:8px;margin:auto}.shot b{display:block;margin-top:10px}.shot p{margin:2px 0 0;color:#516075;font-size:13px}</style><main><h1>HOWDI ${esc(role === "school-admin" ? "School Admin / Principal" : "Student")} after-login screens</h1><div class="notice"><b>Synthetic UI evidence only.</b> These captures exercise the actual Customer React application with intercepted login, active-school and read-only School API fixtures. No real HOWDI backend session, database rows, or student data were used. This is not authenticated acceptance.</div><div class="grid">${items.map((item) => `<article class="shot"><a href="${esc(item.file)}"><img loading="lazy" src="${esc(item.file)}" alt="${esc(role)} ${item.width}px ${item.theme} ${item.view || "top"} view"></a><b>${item.width} × ${item.height} · ${esc(item.theme)}${item.view ? ` · ${esc(item.view)} scroll` : ""}</b><p>${esc(item.screen)} · React route after synthetic password sign-in</p></article>`).join("")}</div></main></html>`;
};
for (const role of ["school-admin", "student"]) {
  const directory = path.join(out, role);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "index.html"), makeGallery(role));
}
await writeFile(path.join(out, "index.html"), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>HOWDI School after-login galleries</title><style>body{font:18px/1.5 system-ui,sans-serif;max-width:850px;margin:60px auto;padding:24px;color:#172033}li{margin:14px 0}.notice{padding:16px;border:1px solid #d69325;background:#fff6df;border-radius:12px}</style><h1>HOWDI School after-login evidence</h1><p class="notice"><b>Synthetic UI evidence only.</b> Actual Customer React screens and role-routing flow; auth and API data were browser-intercepted fixtures. No authenticated backend acceptance is claimed.</p><ul><li><a href="school-admin/index.html">School Admin / Principal gallery</a></li><li><a href="student/index.html">Student gallery</a></li></ul><p><a href="manifest.json">Capture and request manifest</a></p></html>`);
await browser.close();
const failures = results.filter((item) => item.pageErrors.length || item.missingRequired.length || item.horizontalOverflow ||
  !item.requests.some((request) => request.path === "/api/v8/org/spaces" && request.status === 200) ||
  !item.requests.some((request) => request.path === (item.screen === "CA08" ? "/api/v8/school/me/today" : "/api/v8/school/overview") && request.status === 200) ||
  item.requests.some((request) => request.method !== "GET" && request.path !== "/api/auth/login" && request.status < 400));
console.log(JSON.stringify({ captures: results.length, failures: failures.map(({ role, width, theme, pageErrors, missingRequired, horizontalOverflow }) => ({ role, width, theme, pageErrors, missingRequired, horizontalOverflow })), out }, null, 2));
if (failures.length) process.exitCode = 1;
