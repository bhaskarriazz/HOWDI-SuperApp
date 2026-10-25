// School OS — adversarial end-to-end on the REAL chain: built Zen app → real backend/server.js → authorisation → PostgreSQL.
//
//   . /tmp/howdi-school-rt/env.sh
//   BUILD_DIR=<vite build output> PLAYWRIGHT=<playwright/index.mjs> SHOTS=<dir> node backend/tests/school-pg/e2e/run.mjs
//
// Nothing is mocked. The real server boots on 127.0.0.1:5000 (the app's API base) against the disposable database from
// harness/pg-up.sh; accounts are registered through the real sign-up route with synthetic details generated here (never printed);
// two fictional schools are provisioned; then the twelve scenarios from the founder's handoff (§30) run as a real browser session
// and as direct API calls. Credentials live only in this process.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

process.env.HOWDI_ORG_ACTIVE_KINDS = "school"; // this process provisions the two schools; the server gets the same switch below
const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.resolve(HERE, "..", "..", "..");
const { Pool } = require(path.join(BACKEND, "node_modules", "pg"));
const { provisionSchool } = require(path.join(BACKEND, "scripts", "school-provision.cjs"));

const BUILD_DIR = process.env.BUILD_DIR;
const SHOTS = process.env.SHOTS || path.join(HERE, "..", "..", "..", "..", "docs", "school", "evidence", "e2e");
const PW = process.env.PLAYWRIGHT || "playwright";
const PORT = 5000;
const API = `http://127.0.0.1:${PORT}`;
const ORG_URL = process.env.HOWDI_ORG_DATABASE_URL;
const MAIN_URL = process.env.DATABASE_URL;
if (!BUILD_DIR || !ORG_URL || !MAIN_URL) { console.error("BUILD_DIR, DATABASE_URL and HOWDI_ORG_DATABASE_URL are required"); process.exit(2); }
if (!/_preview$/.test(new URL(ORG_URL).pathname)) { console.error("refusing: database must end in _preview"); process.exit(2); }

const rand = (n = 12) => crypto.randomBytes(n).toString("base64url");
const stamp = Date.now().toString().slice(-8);
const results = [];
const ok = (name, cond, detail = "") => { results.push([cond ? "PASS" : "FAIL", name, cond ? "" : detail]); };

// ---------------------------------------------------------------- the real server
async function freePort(p) { return new Promise((r) => { const s = net.createServer(); s.once("error", () => r(false)); s.listen(p, "127.0.0.1", () => s.close(() => r(true))); }); }
async function bootServer() {
  if (!(await freePort(PORT))) throw new Error(`port ${PORT} is busy`);
  const env = { ...process.env, PORT: String(PORT), HOST: "127.0.0.1", NODE_ENV: "development",
    JWT_SECRET: `jwt-${rand()}`, HOWDI_CONNECT_REF_SECRET: `ref-${rand()}`, HOWDI_HOME_CURSOR_KEY: `cur-${rand()}`,
    HOWDI_ORG_ACTIVE_KINDS: "school", HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME: "test.e2e.admin", ADMIN_PASSWORD: `Adm-${rand()}-1a`,
    HOWDI_ORG_ADMIN_DEV: "1", HOWDI_ORG_ADMIN_DEV_IDENTITIES: "test.e2e.admin=org_supervisor|org_auditor" };
  const child = spawn(process.execPath, [path.join(BACKEND, "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; child.stdout.on("data", (d) => { log += d; }); child.stderr.on("data", (d) => { log += d; });
  for (let i = 0; i < 400; i += 1) {
    if (child.exitCode !== null) throw new Error(`server exited:\n${log.slice(-1500)}`);
    try { const r = await fetch(`${API}/api/health`); if (r.status === 200) break; } catch { /* not up */ }
    await new Promise((r) => setTimeout(r, 250));
    if (i === 399) throw new Error("server did not become ready");
  }
  return { env, stop: () => new Promise((r) => { child.once("exit", r); child.kill("SIGTERM"); }), log: () => log };
}

async function call(method, p, { token, space, body, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  if (space) h["x-howdi-space"] = space;
  if (body !== undefined) h["content-type"] = "application/json";
  const r = await fetch(API + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { json = null; }
  return { status: r.status, json };
}

// A synthetic person: registered through the real sign-up, with a public @handle set through the real profile route.
async function person(handle, name) {
  const email = `${handle}.${stamp}@example.test`;
  const phone = `7${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  const password = `Pw-${rand(9)}-A1`;
  const r = await call("POST", "/api/auth/register", { body: { full_name: name, email, phone, password, role: "customer" } });
  if (r.status !== 201) throw new Error(`register ${handle}: ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
  const token = r.json.token;
  const pr = await call("PUT", "/api/profile/me", { token, body: { public_username: handle } });
  if (pr.status !== 200) throw new Error(`handle ${handle}: ${pr.status} ${JSON.stringify(pr.json).slice(0, 200)}`);
  return { handle, name, token, email, phone, user: { full_name: name, public_username: handle, email } };
}

// ---------------------------------------------------------------- static app server
function serveBuild(dir) {
  const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };
  return new Promise((resolve) => {
    const root = path.resolve(dir);
    const srv = http.createServer((req, res) => {
      let p = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
      if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(root, "index.html");
      res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream", "Cache-Control": "no-store" });
      fs.createReadStream(p).pipe(res);
    });
    srv.listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => srv.close(r)) }));
  });
}

async function openAs(browser, appUrl, who, { width = 390, height = 900 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => { errs.push(e.message); if (process.env.E2E_DEBUG) console.log("PAGEERROR", e.message.slice(0, 300)); });
  if (process.env.E2E_DEBUG) {
    page.on("response", async (r) => { if (/\/api\/v8\/(org|school)/.test(r.url())) console.log("RESP", r.status(), r.url(), (await r.text().catch(() => "")).slice(0, 160)); });
    page.on("requestfailed", (r) => { if (/\/api\//.test(r.url())) console.log("REQFAIL", r.url(), r.failure()?.errorText); });
    page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text().slice(0, 200)); });
  }
  await page.addInitScript(({ user, token }) => {
    try { localStorage.setItem("howdiIntroSeen", "1"); localStorage.setItem("howdiUser", JSON.stringify(user)); localStorage.setItem("howdiSessionToken", token); } catch { /* blocked */ }
  }, { user: who.user, token: who.token });
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  // the app calls http://localhost:5000 and server.js binds 127.0.0.1 only; Chromium may resolve localhost to ::1, so the
  // request is carried to the IPv4 address unchanged (a pass-through, not a mock)
  await page.route(/^http:\/\/localhost:5000\//, (r) => r.continue({ url: r.request().url().replace("http://localhost:5000", API) }));
  await page.goto(`${appUrl}/`);
  await page.locator(".howdi-dock-v2").waitFor({ timeout: 20000 });
  return { ctx, page, errs };
}
const openZen = async (page, area, id) => {
  await page.evaluate(([a, i]) => { window.location.hash = `zenmod=${a}&zen=${i}`; }, [area, id]);
  await page.locator(`[data-testid="${id}"]`).first().waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(600);
};
const text = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
const shot = async (page, name) => { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };

// ---------------------------------------------------------------- main
const main = async () => {
  const server = await bootServer();
  const orgPool = new Pool({ connectionString: ORG_URL, max: 3 });
  const app = await serveBuild(BUILD_DIR);
  const { chromium } = await import(PW);
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  try {
    // people (all fictional)
    const P = {};
    for (const [k, h, n] of [["headA", `e2e.head.a.${stamp}`, "Head A (example)"], ["principalA", `e2e.principal.a.${stamp}`, "Principal A (example)"],
      ["hodA", `e2e.hod.a.${stamp}`, "HOD A (example)"], ["teacherA", `e2e.teacher.a.${stamp}`, "Teacher A (example)"],
      ["adminA", `e2e.office.a.${stamp}`, "Office A (example)"], ["headB", `e2e.head.b.${stamp}`, "Head B (example)"],
      ["guardian1", `e2e.guardian.one.${stamp}`, "Guardian One (example)"], ["guardian2", `e2e.guardian.two.${stamp}`, "Guardian Two (example)"],
      ["student1", `e2e.student.one.${stamp}`, "Student One (example)"], ["outsider", `e2e.outsider.${stamp}`, "Outsider (example)"]]) {
      P[k] = await person(h, n);
    }
    // the real profile route hides ids from the client; read them from the database for provisioning only
    const mainPool = new Pool({ connectionString: MAIN_URL, max: 2 });
    const idOf = async (p) => String((await mainPool.query("SELECT id FROM users WHERE email = $1", [p.email])).rows[0].id);
    const A = await provisionSchool({ pool: orgPool, name: `Sri Vidya Model School (example ${stamp})`, ownerUserId: await idOf(P.headA) });
    const B = await provisionSchool({ pool: orgPool, name: `Green Valley Public School (example ${stamp})`, ownerUserId: await idOf(P.headB) });
    await mainPool.end();
    ok("P0 two schools provisioned through the organisation core", /^ORG-/.test(A.code) && /^ORG-/.test(B.code), `${A.code} ${B.code}`);

    // staff join School A through real one-time codes (the only way in)
    const headA = { token: P.headA.token, space: A.code };
    const staffImport = await call("POST", "/api/v8/school/imports", { ...headA, body: { kind: "staff", rows: [
      { full_name: P.principalA.name, role: "principal", contact: P.principalA.phone }, { full_name: P.hodA.name, role: "hod", contact: P.hodA.phone },
      { full_name: P.teacherA.name, role: "teacher", contact: P.teacherA.phone }, { full_name: P.adminA.name, role: "school_admin", contact: P.adminA.phone }] } });
    const staffApplied = await call("POST", `/api/v8/school/imports/${staffImport.json.code}/apply`, headA);
    ok("P1 staff invitations issued", staffApplied.status === 200 && staffApplied.json.created.length === 4, JSON.stringify(staffApplied.json).slice(0, 200));
    const codeFor = (name) => staffApplied.json.created.find((c) => c.name === name).invite_code;
    for (const who of ["principalA", "hodA", "teacherA", "adminA"]) {
      const c = await call("POST", "/api/v8/school/invites/claim", { token: P[who].token, body: { code: codeFor(P[who].name) } });
      ok(`P2 ${who} joined with a one-time code`, c.status === 200 && c.json.joined === true, JSON.stringify(c.json));
    }

    // structure + roster, through the real API as the correspondent
    await call("POST", "/api/v8/school/years", { ...headA, body: { name: "2027-28", starts_on: "2027-06-01", ends_on: "2028-04-30" } });
    await call("POST", "/api/v8/school/years/2027-28/activate", headA);
    await call("POST", "/api/v8/school/classes", { ...headA, body: { label: "Class 8" } });
    const sec = await call("POST", "/api/v8/school/sections", { ...headA, body: { class: "Class 8", name: "A", class_teacher: `@${P.teacherA.handle}` } });
    ok("P3 the class teacher is resolved by @handle among this school's members", sec.status === 200, JSON.stringify(sec.json));
    await call("POST", "/api/v8/school/subjects", { ...headA, body: { code: "MATH", name: "Mathematics" } });
    await call("POST", "/api/v8/school/subjects/teacher", { ...headA, body: { class: "Class 8", section: "A", subject: "MATH", teacher: `@${P.teacherA.handle}` } });
    const roster = await call("POST", "/api/v8/school/imports", { ...headA, body: { kind: "student", rows: [
      { admission_no: "A-101", full_name: "Student One (example)", class: "Class 8", section: "A", guardian_name: P.guardian1.name, guardian_relation: "mother", guardian_contact: P.guardian1.phone },
      { admission_no: "A-102", full_name: "Student Two (example)", class: "Class 8", section: "A", guardian_name: P.guardian2.name, guardian_relation: "father", guardian_contact: P.guardian2.phone }] } });
    const rosterApplied = await call("POST", `/api/v8/school/imports/${roster.json.code}/apply`, headA);
    ok("P4 student roster applied with guardian invitations", rosterApplied.status === 200 && rosterApplied.json.created.length === 2, JSON.stringify(rosterApplied.json).slice(0, 200));
    const gCode = (no) => rosterApplied.json.created.find((c) => c.admission_no === no).invite_code;

    // ============================================================ the twelve scenarios
    // 1. School A attempts School B's student
    const headB = { token: P.headB.token, space: B.code };
    const s1a = await call("GET", "/api/v8/school/students/A-101", headB);
    const s1b = await call("GET", "/api/v8/school/students", { token: P.headB.token, space: A.code });
    ok("1 School B cannot reach School A's student (404) nor School A's roster with A's Space (403 NOT_A_MEMBER)",
      s1a.status === 404 && s1b.status === 403 && s1b.json.code === "NOT_A_MEMBER", `${s1a.status} ${s1b.status}`);

    // 2. School A attempts School B's staff
    await call("POST", "/api/v8/school/years", { ...headB, body: { name: "2027-28", starts_on: "2027-06-01", ends_on: "2028-04-30" } });
    await call("POST", "/api/v8/school/years/2027-28/activate", headB);
    await call("POST", "/api/v8/school/classes", { ...headB, body: { label: "Class 8" } });
    const s2 = await call("POST", "/api/v8/school/sections", { ...headB, body: { class: "Class 8", name: "A", class_teacher: `@${P.teacherA.handle}` } });
    ok("2 School B cannot assign School A's teacher (@handle is not a member there)", s2.status === 404 && s2.json.code === "NOT_A_MEMBER", JSON.stringify(s2.json));

    // 3. guardian attempts another guardian's child — guardian 1 claims, then tries guardian 2's child
    const g1 = await call("POST", "/api/v8/school/invites/claim", { token: P.guardian1.token, body: { code: gCode("A-101"), scopes: ["attendance", "homework", "marks", "fees"] } });
    const g2 = await call("POST", "/api/v8/school/invites/claim", { token: P.guardian2.token, body: { code: gCode("A-102"), scopes: ["attendance"] } });
    ok("3a both guardians confirmed with their own accounts", g1.status === 200 && g2.status === 200, `${g1.status} ${g2.status}`);
    const kids2 = await call("GET", "/api/v8/school/me/children", { token: P.guardian2.token, space: A.code });
    const link2 = kids2.json.children[0].link;
    const s3 = await call("GET", `/api/v8/school/me/children/${link2}`, { token: P.guardian1.token, space: A.code });
    const s3b = await call("GET", "/api/v8/school/me/children", { token: P.guardian1.token, space: A.code });
    ok("3 a guardian cannot open another guardian's child (404) and sees only their own in the list",
      s3.status === 404 && s3b.json.children.length === 1 && s3b.json.children[0].admission_no === "A-101", `${s3.status} ${JSON.stringify(s3b.json).slice(0, 120)}`);

    // 7. school admin attempts child activation without guardian approval — A-102's guardian only consented; A-101 fully. Use a THIRD student with no guardian.
    const extra = await call("POST", "/api/v8/school/imports", { ...headA, body: { kind: "student", rows: [
      { admission_no: "A-103", full_name: "Student Three (example)", class: "Class 8", section: "A", guardian_name: "Nobody Yet (example)", guardian_relation: "guardian", guardian_contact: "9000000103" }] } });
    await call("POST", `/api/v8/school/imports/${extra.json.code}/apply`, headA);
    const inv103 = await call("POST", "/api/v8/school/students/A-103/invite", { token: P.adminA.token, space: A.code });
    const s7 = await call("POST", "/api/v8/school/invites/claim", { token: P.student1.token, body: { code: inv103.json.invite_code } });
    ok("7 a student cannot activate before a guardian has confirmed (409 GUARDIAN_REQUIRED)", s7.status === 409 && s7.json.code === "GUARDIAN_REQUIRED", JSON.stringify(s7.json));
    // and A-101, whose guardian did confirm, can
    const inv101 = await call("POST", "/api/v8/school/students/A-101/invite", { token: P.adminA.token, space: A.code });
    const s7b = await call("POST", "/api/v8/school/invites/claim", { token: P.student1.token, body: { code: inv101.json.invite_code } });
    ok("7b the same student activates once their guardian has confirmed", s7b.status === 200 && s7b.json.as === "student", JSON.stringify(s7b.json));

    // results: teacher enters, then the attempts
    const asm = await call("POST", "/api/v8/school/assessments", { token: P.teacherA.token, space: A.code, body: { class: "Class 8", section: "A", subject: "MATH", name: "Unit test 1", max_marks: 25 } });
    await call("POST", `/api/v8/school/assessments/${asm.json.code}/marks`, { token: P.teacherA.token, space: A.code, body: { marks: [{ student: "A-101", score: 21 }, { student: "A-102", score: 17 }] } });
    // 4. student attempts unpublished results
    const s4 = await call("GET", "/api/v8/school/me/today", { token: P.student1.token, space: A.code });
    const s4b = await call("GET", `/api/v8/school/assessments/${asm.json.code}/marks`, { token: P.student1.token, space: A.code });
    ok("4 a student sees no unpublished result (own view empty) and cannot open the mark sheet (403)",
      s4.status === 200 && (s4.json.results || []).length === 0 && s4b.status === 403, `${s4.status} ${JSON.stringify(s4.json.results)} ${s4b.status}`);
    // 5. teacher attempts principal-only publication
    await call("POST", `/api/v8/school/assessments/${asm.json.code}/submit`, { token: P.teacherA.token, space: A.code });
    const s5 = await call("POST", `/api/v8/school/assessments/${asm.json.code}/publish`, { token: P.teacherA.token, space: A.code });
    const s5b = await call("POST", `/api/v8/school/assessments/${asm.json.code}/approve`, { token: P.teacherA.token, space: A.code });
    ok("5 a teacher can neither publish nor approve (403 NOT_ALLOWED)", s5.status === 403 && s5b.status === 403, `${s5.status} ${s5b.status}`);
    // 6. HOD attempts to bypass the principal
    const hodReview = await call("POST", `/api/v8/school/assessments/${asm.json.code}/review`, { token: P.hodA.token, space: A.code, body: { decision: "approve" } });
    const s6 = await call("POST", `/api/v8/school/assessments/${asm.json.code}/publish`, { token: P.hodA.token, space: A.code });
    const s6b = await call("POST", `/api/v8/school/assessments/${asm.json.code}/approve`, { token: P.hodA.token, space: A.code });
    ok("6 the HOD reviews but cannot approve or publish (403)", hodReview.status === 200 && s6.status === 403 && s6b.status === 403, `${hodReview.status} ${s6.status} ${s6b.status}`);
    const prApprove = await call("POST", `/api/v8/school/assessments/${asm.json.code}/approve`, { token: P.principalA.token, space: A.code });
    const prPublish = await call("POST", `/api/v8/school/assessments/${asm.json.code}/publish`, { token: P.principalA.token, space: A.code });
    ok("6b the principal approves and publishes — three different people in total", prApprove.status === 200 && prPublish.status === 200, `${prApprove.status} ${prPublish.status}`);

    // 8. used invite replay
    const s8 = await call("POST", "/api/v8/school/invites/claim", { token: P.outsider.token, body: { code: gCode("A-101") } });
    const s8b = await call("GET", `/api/v8/school/invites/preview?code=${gCode("A-101")}`, { token: P.outsider.token });
    ok("8 a used code cannot be replayed or even previewed (404 INVITE_NOT_VALID)", s8.status === 404 && s8b.status === 404, `${s8.status} ${s8b.status}`);

    // 9. expired invite — expire it in the database the way time would, then try
    const inv102 = await call("POST", "/api/v8/school/students/A-102/invite", { token: P.adminA.token, space: A.code });
    const oc = await orgPool.connect();
    try {
      await oc.query("BEGIN");
      await oc.query(`SELECT set_config('howdi_org.scope','admin',true), set_config('howdi_org.admin','test.inspector',true)`);
      const tid = (await oc.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [A.code])).rows[0].id;
      await oc.query(`SELECT set_config('howdi_org.scope','tenant',true), set_config('howdi_org.tenant_id',$1,true), set_config('howdi_org.admin','',true)`, [String(tid)]);
      // the app role may change only an invitation's status, so this is exactly what the expiry sweep would do
      await oc.query(`UPDATE howdi_org.howdi_school_invites SET status = 'expired' WHERE public_code = $1`, [inv102.json.invite]);
      await oc.query("COMMIT");
    } finally { oc.release(); }
    const s9 = await call("POST", "/api/v8/school/invites/claim", { token: P.outsider.token, body: { code: inv102.json.invite_code } });
    ok("9 an expired code is refused (404 INVITE_NOT_VALID)", s9.status === 404 && s9.json.code === "INVITE_NOT_VALID", JSON.stringify(s9.json));

    // 10. withdrawn consent then subsequent access
    const kids1 = await call("GET", "/api/v8/school/me/children", { token: P.guardian1.token, space: A.code });
    const link1 = kids1.json.children[0].link;
    const before = await call("GET", `/api/v8/school/me/children/${link1}`, { token: P.guardian1.token, space: A.code });
    await call("POST", `/api/v8/school/guardian-links/${link1}/consent`, { token: P.guardian1.token, space: A.code, body: { scope: "marks", granted: false } });
    const after = await call("GET", `/api/v8/school/me/children/${link1}`, { token: P.guardian1.token, space: A.code });
    ok("10 withdrawing the results permission removes results on the very next request",
      (before.json.results || []).length === 1 && after.json.results === undefined && after.json.withheld.includes("marks"), `${JSON.stringify(before.json.results)} → ${JSON.stringify(after.json.withheld)}`);

    // 11. unauthorised staff direct API request (an outsider with a valid session, a forged Space, a forged body)
    const s11a = await call("GET", "/api/v8/school/students", { token: P.outsider.token, space: A.code });
    const s11b = await call("POST", "/api/v8/school/attendance", { token: P.adminA.token, space: A.code, body: { class: "Class 8", section: "A", date: new Date().toISOString().slice(0, 10), marks: [{ student: "A-101", status: "absent" }], role: "teacher" } });
    const s11c = await call("GET", "/api/v8/school/students", { token: "not-a-session-token", space: A.code });
    ok("11 an outsider (403), the office marking attendance with a forged role (403), and a bad token (401) are all refused",
      s11a.status === 403 && s11b.status === 403 && s11c.status === 401, `${s11a.status} ${s11b.status} ${s11c.status}`);

    // 12. HOWDI internal/admin identity attempts child-record access
    const adminLogin = await call("POST", "/api/admin/login", { body: { username: server.env.ADMIN_USERNAME, password: server.env.ADMIN_PASSWORD } });
    const adminToken = adminLogin.json?.token;
    const s12a = await call("GET", `/api/admin/v1/org/tenants/${A.code}`, { headers: { "x-howdi-admin-token": adminToken } });
    const s12b = await call("GET", `/api/admin/v1/org/tenants/${A.code}/audit`, { headers: { "x-howdi-admin-token": adminToken } });
    const s12c = await call("GET", "/api/v8/school/students", { headers: { "x-howdi-admin-token": adminToken, "x-howdi-space": A.code } });
    const s12d = await call("GET", `/api/admin/v1/org/tenants/${A.code}/students`, { headers: { "x-howdi-admin-token": adminToken } });
    const auditBlob = JSON.stringify(s12b.json);
    if (process.env.E2E_DEBUG) console.log("S12 verification:", JSON.stringify(s12b.json.verification), "events:", (s12b.json.events || []).length, auditBlob.slice(0, 600));
    ok("12 a HOWDI admin sees the organisation and its audit trail, but no route into the children, and no child in the trail",
      adminLogin.status === 200 && s12a.status === 200 && s12b.status === 200 && s12c.status === 401 && s12d.status === 404
      && !auditBlob.includes("A-101") && !auditBlob.includes("Student One") && !auditBlob.includes(P.guardian1.name) && !auditBlob.includes(P.guardian1.phone)
      && !auditBlob.includes(P.guardian1.email) && s12b.json.verification?.ok === true,
      `${adminLogin.status} ${s12a.status} ${s12b.status} ${s12c.status} ${s12d.status}`);

    // ============================================================ the same chain through the real screens (no mocks)
    const g = await openAs(browser, app.url, P.guardian1);
    await openZen(g.page, "learn", "CA07");
    await shot(g.page, "e2e-CA07-debug");
    const gt = await text(g.page);
    ok("UI guardian sees their own child on CA07 from the real server", /Student One/.test(gt) && !/Student Two/.test(gt), gt.slice(0, 160));
    ok("UI guardian screen reflects the withdrawn results permission", !/Unit test 1/.test(gt), gt.slice(0, 160));
    await shot(g.page, "e2e-CA07-guardian-real");
    await g.ctx.close();

    const st = await openAs(browser, app.url, P.student1);
    await openZen(st.page, "learn", "CA08");
    const stt = await text(st.page);
    ok("UI student sees their own published result on CA08", /Unit test 1/.test(stt) && /21 of 25/.test(stt), stt.slice(0, 160));
    ok("UI student never sees the other student", !/Student Two|A-102/.test(stt), stt.slice(0, 160));
    await shot(st.page, "e2e-CA08-student-real");
    await st.ctx.close();

    const t = await openAs(browser, app.url, P.teacherA);
    await openZen(t.page, "learn", "SC02");
    await shot(t.page, "e2e-SC02-before-pick");
    // the teacher has one class, so it is already chosen; the roll arrives from the real server
    await t.page.locator(".zl-rrow").first().waitFor({ timeout: 15000 });
    const rows = t.page.locator(".zl-rrow");
    ok("UI teacher sees their own roll on SC02", (await rows.count()) === 3, String(await rows.count()));
    await rows.nth(0).getByRole("button", { name: "Present" }).click();
    await rows.nth(1).getByRole("button", { name: "Absent" }).click();
    await t.page.getByRole("button", { name: /Save the roll/ }).click();
    await t.page.getByText(/Saved for/).waitFor({ timeout: 15000 }).catch(() => {});
    const saved = await text(t.page);
    ok("UI the roll is saved through the real API", /Saved for 2 students/.test(saved), saved.slice(0, 160));
    await shot(t.page, "e2e-SC02-attendance-real");
    const verify = await call("GET", `/api/v8/school/attendance?class=Class%208&section=A&date=${new Date().toISOString().slice(0, 10)}`, { token: P.principalA.token, space: A.code });
    ok("DB the saved roll is what the principal reads back", verify.json.summary.marked === 2 && verify.json.summary.present === 1, JSON.stringify(verify.json.summary));
    await t.ctx.close();

    const h = await openAs(browser, app.url, P.headA);
    await openZen(h.page, "learn", "CA04");
    const ht = await text(h.page);
    ok("UI correspondent console shows the real school and today's roll", new RegExp(A.name.replace(/[()]/g, "\\$&")).test(ht) && /1 of 2 today/.test(ht), ht.slice(0, 200));
    await shot(h.page, "e2e-CA04-console-real");
    await h.ctx.close();

    const o = await openAs(browser, app.url, P.outsider);
    await openZen(o.page, "learn", "CA04");
    const ot = await text(o.page);
    ok("UI an outsider is told plainly they are not part of a school, and sees nothing", /not part of a school/i.test(ot) && !/Student One|Class 8/.test(ot), ot.slice(0, 160));
    await shot(o.page, "e2e-CA04-outsider-real");
    await o.ctx.close();

    const b = await openAs(browser, app.url, P.headB);
    await openZen(b.page, "learn", "SC01");
    const bt = await text(b.page);
    ok("UI School B's head sees no School A student on the real roster screen", /No students yet/.test(bt) && !/Student One|A-101/.test(bt), bt.slice(0, 160));
    await b.ctx.close();
  } catch (e) {
    ok("run completed without an exception", false, String(e && e.message).slice(0, 300));
  } finally {
    await browser.close(); await app.close(); await orgPool.end(); await server.stop();
  }
  const failed = results.filter((r) => r[0] === "FAIL").length;
  console.log(results.map((r) => `${r[0]}  ${r[1]}${r[2] ? `  — ${r[2]}` : ""}`).join("\n"));
  console.log(`\nSchool OS real-chain E2E: ${results.length - failed}/${results.length} passed`);
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(path.join(SHOTS, "RESULTS.txt"), `${new Date().toISOString()}\n${results.map((r) => `${r[0]}  ${r[1]}`).join("\n")}\n${results.length - failed}/${results.length} passed\n`);
  process.exit(failed ? 1 : 0);
};
main().catch((e) => { console.error(e); process.exit(1); });
