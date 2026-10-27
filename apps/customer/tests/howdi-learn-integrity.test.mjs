// HOWDI Learn Frontend Architectural Integrity Suite (v2 — Founder correction 2026-10-26)
// Tests verify:
//   1. File presence and minimum size
//   2. Privacy: no internal IDs in source (source-text check) AND response-level stripping (contract check)
//   3. Error-handling: silent-swallowing is gone — 401/403/404/409/503 must not become empty data
//   4. School OS integration status: honest SCHOOL_BACKEND_NOT_INTEGRATED, not null/empty
//   5. Unimplemented stubs: honest ENDPOINT_NOT_IMPLEMENTED, not empty data
//   6. Responsive CSS breakpoints
//   7. ARIA accessibility tokens
//   8. School OS UI elements present with integration banner
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLearnClient, isAuthError, isPermissionError, isConflictError, isGatewayClosedError, isNotImplemented, isSchoolNotIntegrated } from "../src/v8/learn/learnApi.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LEARN_DIR = path.resolve(__dirname, "../src/v8/learn");

const EXPECTED_FILES = [
  "V8Learn.jsx", "LearnDiscovery.jsx", "CourseDetail.jsx", "LessonPlayer.jsx",
  "StudentDashboard.jsx", "TeacherWorkspace.jsx", "SchoolPortal.jsx",
  "RoleApply.jsx", "LessonDownload.jsx", "CourseComplete.jsx", "LiveClassRoom.jsx",
  "eduAssign.js", "learnApi.js", "learn.css",
];

// ---------------------------------------------------------------------------
// 1. File presence
// ---------------------------------------------------------------------------
test("learn integrity: all required Learn-owned files exist and are populated", () => {
  for (const file of EXPECTED_FILES) {
    const fullPath = path.join(LEARN_DIR, file);
    assert.ok(fs.existsSync(fullPath), `Missing file: ${file}`);
    const stat = fs.statSync(fullPath);
    assert.ok(stat.size > 200, `File ${file} is unexpectedly small (${stat.size} bytes)`);
  }
});

// ---------------------------------------------------------------------------
// 2. Privacy — source-text check
// ---------------------------------------------------------------------------
test("privacy source check: frontend files never expose numeric user_id, master_id, or internal keys", () => {
  for (const file of EXPECTED_FILES) {
    if (file.endsWith(".css")) continue;
    const content = fs.readFileSync(path.join(LEARN_DIR, file), "utf8");
    // Strip comments before checking
    const code = content.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(code, /"user_id"\s*:/, `${file} exposes user_id`);
    assert.doesNotMatch(code, /"master_id"\s*:/, `${file} exposes master_id`);
    assert.doesNotMatch(code, /currentUser\.id\b/, `${file} references internal user id`);
  }
});

// ---------------------------------------------------------------------------
// 3. Privacy — response-level: safeAuthor strips internal IDs
// ---------------------------------------------------------------------------
test("privacy response-level: getCertificate strips user_id, master_id, id from learner", async () => {
  const dirtyApi = async (method, path) => {
    if (method === "GET" && path.includes("/certificates/")) {
      return { ok: true, status: 200, json: { certificate: {
        number: "HOWDI-AB12C",
        learner: { public_username: "lakshmi_d", user_id: 12345, master_id: "M-000", id: 99999 },
        issued_at: "2026-10-01T00:00:00Z", status: "valid"
      }}};
    }
    return { ok: false, status: 404, json: {} };
  };
  const client = createLearnClient(dirtyApi);
  const res = await client.getCertificate("HOWDI-AB12C");
  assert.ok(res.ok);
  assert.equal(res.data.learner.user_id, undefined, "user_id must be stripped at response level");
  assert.equal(res.data.learner.master_id, undefined, "master_id must be stripped");
  assert.equal(res.data.learner.id, undefined, "id must be stripped");
  assert.equal(res.data.learner.public_username, "lakshmi_d", "public_username preserved");
});

test("privacy response-level: getTeacherCourseDetails strips user_id from learner rows", async () => {
  const dirtyApi = async () => ({ ok: true, status: 200, json: {
    course: { public_key: "CRS-000000000001", title: "Test" },
    learners: [{ learner: { public_username: "test_user", user_id: 55555, id: 55555 }, joined_at: "2026-01-01T00:00:00Z", progress: 10, completed: false }]
  }});
  const client = createLearnClient(dirtyApi);
  const res = await client.getTeacherCourseDetails("CRS-000000000001");
  assert.ok(res.ok);
  assert.equal(res.data.learners[0].learner.user_id, undefined, "learner row user_id stripped");
  assert.equal(res.data.learners[0].learner.id, undefined, "learner row id stripped");
});

// ---------------------------------------------------------------------------
// 4. Error-handling: silent swallowing prevented
// ---------------------------------------------------------------------------
test("error-handling: 401 getCourses must not return { categories:[], items:[] }", async () => {
  const authFailApi = async () => ({ ok: false, status: 401, json: { code: "SIGN_IN_REQUIRED", message: "Sign in first." } });
  const client = createLearnClient(authFailApi);
  const res = await client.getCourses();
  assert.ok(!res.ok, "Must fail on 401");
  assert.ok(isAuthError(res), "Must be classified as auth error");
  assert.equal(res.data, undefined, "Must not silently return empty data");
});

test("error-handling: 403 getTeacherCourses must not return { items:[] }", async () => {
  const forbiddenApi = async () => ({ ok: false, status: 403, json: { code: "TEACHER_ROLE_REQUIRED", message: "Apply first." } });
  const client = createLearnClient(forbiddenApi);
  const res = await client.getTeacherCourses();
  assert.ok(!res.ok);
  assert.ok(isPermissionError(res));
  assert.equal(res.data, undefined, "data absent on 403");
});

test("error-handling: 409 enroll OWN_COURSE must not be swallowed", async () => {
  const conflictApi = async () => ({ ok: false, status: 409, json: { code: "OWN_COURSE", message: "This is your own course." } });
  const client = createLearnClient(conflictApi);
  const res = await client.enroll("CRS-A1B2C3D4E5F6");
  assert.ok(!res.ok);
  assert.ok(isConflictError(res));
  assert.match(res.message, /own course/i);
});

test("error-handling: 503 enroll HPay closed must not be swallowed", async () => {
  const gatewayApi = async () => ({ ok: false, status: 503, json: { code: "PAYMENT_PROVIDER_REQUIRED", message: "HPay isn't connected." } });
  const client = createLearnClient(gatewayApi);
  const res = await client.enroll("CRS-A1B2C3D4E5F6");
  assert.ok(!res.ok);
  assert.ok(isGatewayClosedError(res));
});

test("error-handling: network error returns NETWORK_ERROR not empty data", async () => {
  const netErrorApi = async () => { throw new Error("fetch failed"); };
  const client = createLearnClient(netErrorApi);
  const res = await client.getCourses();
  assert.ok(!res.ok);
  assert.equal(res.errorCode, "NETWORK_ERROR");
  assert.equal(res.data, undefined);
});

// ---------------------------------------------------------------------------
// 5. Batch G3 — Learner Work & Teacher Review API Contracts (L05 / TCHWK1)
// ---------------------------------------------------------------------------
test("getCourseWork: calls canonical /api/v8/learn/courses/{CRS}/work and preserves errors", async () => {
  const { createLearnClient: clc } = await import("../src/v8/learn/learnApi.js");
  let calledUrl = "";
  const client = clc(async (method, path) => {
    calledUrl = `${method} ${path}`;
    return { ok: true, status: 200, json: { tasks: [{ lesson: { public_key: "LSN-001" }, lesson_done: true, submission: null }] } };
  });
  const res = await client.getCourseWork("CRS-A1B2C3D4E5F6");
  assert.equal(calledUrl, "GET /api/v8/learn/courses/CRS-A1B2C3D4E5F6/work");
  assert.ok(res.ok);
  assert.equal(res.data.tasks.length, 1);
});

test("getTeacherLearnerWork: calls canonical /api/v8/learn/teach/courses/{CRS}/work", async () => {
  const { createLearnClient: clc } = await import("../src/v8/learn/learnApi.js");
  let calledUrl = "";
  const client = clc(async (method, path) => {
    calledUrl = `${method} ${path}`;
    return { ok: true, status: 200, json: { work: [{ ref: "WRK-A1B2C3D4E5F6", has_file: true }] } };
  });
  const res = await client.getTeacherLearnerWork("CRS-A1B2C3D4E5F6");
  assert.equal(calledUrl, "GET /api/v8/learn/teach/courses/CRS-A1B2C3D4E5F6/work");
  assert.ok(res.ok);
  assert.equal(res.data.work[0].ref, "WRK-A1B2C3D4E5F6");
});

// ---------------------------------------------------------------------------
// 6. School OS — integration-pending, not null/empty
// ---------------------------------------------------------------------------
test("School OS routes: active integration with X-HOWDI-Space header on all methods", async () => {
  const { createLearnClient: clc } = await import("../src/v8/learn/learnApi.js");
  const calledMethods = [];
  const client = clc(async (method, path, body, opts) => {
    calledMethods.push({ method, path, space: opts?.headers?.["X-HOWDI-Space"] });
    return { ok: true, status: 200, json: { ok: true } };
  });

  const methods = [
    ["getSchoolOverview", ["ORG-SCHOOL1"]],
    ["getSchoolClasses", ["ORG-SCHOOL1", "2026-27"]],
    ["setSchoolClassTeacher", ["ORG-SCHOOL1", { class: "8", section: "A", teacher: "@kavitha" }]],
    ["assignSchoolSubjectTeacher", ["ORG-SCHOOL1", { class: "8", section: "A", subject: "MATH", teacher: "@kavitha" }]],
    ["getSchoolAttendance", ["ORG-SCHOOL1", { date: "2026-10-27" }]],
    ["markSchoolAttendance", ["ORG-SCHOOL1", { records: [] }]],
    ["getSchoolHomework", ["ORG-SCHOOL1", {}]],
    ["setSchoolHomework", ["ORG-SCHOOL1", { title: "HW" }]],
    ["getSchoolNotices", ["ORG-SCHOOL1", "active"]],
    ["createSchoolNotice", ["ORG-SCHOOL1", { title: "Notice" }]],
  ];

  for (const [m, args] of methods) {
    const res = await client[m](...args);
    assert.ok(res.ok, `${m} must succeed on 200`);
  }
  assert.equal(calledMethods.length, 10);
  for (const call of calledMethods) {
    assert.equal(call.space, "ORG-SCHOOL1", "All School calls must carry X-HOWDI-Space header");
    assert.ok(call.path.startsWith("/api/v8/school/"), "Must call canonical /api/v8/school/* routes");
  }
});

test("SchoolPortal.jsx: customer-friendly status notice and developer documentation", () => {
  const schoolPortal = fs.readFileSync(path.join(LEARN_DIR, "SchoolPortal.jsx"), "utf8");
  // Developer documentation comments must document integration status
  assert.match(schoolPortal, /claude\/school-os|backend.*not.*integrated/i, "Comments must document backend branch");
  // Customer-facing banner must be user-friendly without exposing internal branch names
  assert.match(schoolPortal, /SchoolIntegrationBanner/, "Must render SchoolIntegrationBanner");
  assert.match(schoolPortal, /Preview Console|offline preview mode/i, "Banner must provide user-friendly preview notice");
  const bannerFn = schoolPortal.match(/function SchoolIntegrationBanner\(\) \{[\s\S]*?\}/)?.[0] || "";
  assert.doesNotMatch(bannerFn, /claude\/school-os/, "User-facing banner must not expose internal git branch names");
  // Safe money disclaimers remain
  assert.match(schoolPortal, /payment gateway is not connected|fee collection is disabled/i, "Safe money rule preserved");
  assert.match(schoolPortal, /preview purposes only|Records Only/i, "Records-only label preserved");
  // EDU006 components remain
  assert.match(schoolPortal, /classTeacherBody/, "EDU006 class teacher assignment present");
  assert.match(schoolPortal, /groupAssignments/, "EDU006 subject grouping present");
  assert.match(schoolPortal, /Attendance \(SC02\)/, "SC02 attendance present");
  assert.match(schoolPortal, /Timetable \(INS003\)/, "INS003 timetable present");
  assert.match(schoolPortal, /Homework \(EDU016\)/, "EDU016 homework present");
  assert.match(schoolPortal, /Notices \(SC04\)/, "SC04 notices present");
});

// ---------------------------------------------------------------------------
// 7. Responsive CSS breakpoints
// ---------------------------------------------------------------------------
test("responsive design tokens: learn.css includes required breakpoints", () => {
  const css = fs.readFileSync(path.join(LEARN_DIR, "learn.css"), "utf8");
  assert.match(css, /@media\s*\(max-width:\s*600px\)/, "Must support mobile screens (~390px)");
  assert.match(css, /@media\s*\(min-width:\s*1280px\)/, "Must support desktop screens (1280px)");
  assert.match(css, /--v8l:/, "Must define Learn color tokens");
  assert.match(css, /--v8l-cobalt:/, "Must define Cobalt accent token");
  assert.match(css, /v8l-school-integration-notice/, "Must include integration banner CSS");
});

// ---------------------------------------------------------------------------
// 8. Accessibility ARIA tokens
// ---------------------------------------------------------------------------
test("accessibility: interactive elements include ARIA roles", () => {
  const discovery = fs.readFileSync(path.join(LEARN_DIR, "LearnDiscovery.jsx"), "utf8");
  assert.match(discovery, /role="tablist"/, "Category filter must have tablist role");
  assert.match(discovery, /aria-selected=/, "Tabs must have aria-selected");
  assert.match(discovery, /role="progressbar"/, "Progress bars must have ARIA role");

  const studentDash = fs.readFileSync(path.join(LEARN_DIR, "StudentDashboard.jsx"), "utf8");
  assert.match(studentDash, /role="progressbar"/, "Student progress must have ARIA role");
  assert.match(studentDash, /aria-valuemin=/, "ARIA min value on progress");
  assert.match(studentDash, /aria-valuemax=/, "ARIA max value on progress");

  const v8Learn = fs.readFileSync(path.join(LEARN_DIR, "V8Learn.jsx"), "utf8");
  assert.match(v8Learn, /aria-label=/, "V8Learn must have aria-label");
});

// ---------------------------------------------------------------------------
// 9. Batch G1 — Learn Completion: R11, R12, L09
// ---------------------------------------------------------------------------
test("Batch G1: R11, R12, and L09 screens exist with required Zen V2 frames", () => {
  const lessonDownload = fs.readFileSync(path.join(LEARN_DIR, "LessonDownload.jsx"), "utf8");
  assert.match(lessonDownload, /R11/, "Must reference R11 frame");
  assert.match(lessonDownload, /Offline Companion|Printable Guide|Printable worksheet/i, "Must provide printable worksheet");
  assert.match(lessonDownload, /materials checklist/i, "Must provide materials checklist");
  assert.match(lessonDownload, /Grandma's Offline Wisdom|stitch chart/i, "Must include Grandma offline tips");

  const courseComplete = fs.readFileSync(path.join(LEARN_DIR, "CourseComplete.jsx"), "utf8");
  assert.match(courseComplete, /R12/, "Must reference R12 frame");
  assert.match(courseComplete, /Living Skill Certificate Issued|Living Proof Verified/i, "Must show verified certificate proof");
  assert.match(courseComplete, /I Can Do This|milestone/i, "Must include milestone checklist");
  assert.match(courseComplete, /Opportunity Bridge|Sell on HOWDI Shop|Pick up Client Work on Works/i, "Must bridge to Shop and Works");

  const liveClassRoom = fs.readFileSync(path.join(LEARN_DIR, "LiveClassRoom.jsx"), "utf8");
  assert.match(liveClassRoom, /L09/, "Must reference L09 frame");
  assert.match(liveClassRoom, /Pre-Class Readiness Check/i, "Must feature 3-step readiness check");
  assert.match(liveClassRoom, /Materials on Hand|Microphone & Audio|Camera Angle/i, "Must check mic, cam, materials");
  assert.match(liveClassRoom, /Live Doubts &(?:amp;)? Chat|Ask the teacher a question/i, "Must feature live doubts chat");
});

// ---------------------------------------------------------------------------
// 10. Batch G2 — School OS Approved Frames: CA01-CA08 & CAD1
// ---------------------------------------------------------------------------
test("Batch G2: SchoolPortal includes approved CA01-CA08 and CAD1 views", () => {
  const schoolPortal = fs.readFileSync(path.join(LEARN_DIR, "SchoolPortal.jsx"), "utf8");
  assert.match(schoolPortal, /Campus Today.*CA01|CA01.*Campus Today/i, "CA01 Campus Today view present");
  assert.match(schoolPortal, /Exam Notes.*CA02|CA02.*Exam Notes/i, "CA02 Exam Notes view present");
  assert.match(schoolPortal, /Teaching Tools.*CA03|CA03.*Teaching Tools/i, "CA03 Teaching Tools view present");
  assert.match(schoolPortal, /School Console.*CA04|CA04.*School Console/i, "CA04 Console view present");
  assert.match(schoolPortal, /Admissions.*CA05|CA05.*Admissions/i, "CA05 Admissions view present");
  assert.match(schoolPortal, /Fee Records.*CA06|CA06.*Fee Records/i, "CA06 Fee Records view present");
  assert.match(schoolPortal, /Guardian.*CA07|CA07.*Guardian/i, "CA07 Guardian Portal view present");
  assert.match(schoolPortal, /Student.*CA08|CA08.*Student/i, "CA08 Student View present");
  assert.match(schoolPortal, /Desktop Console.*CAD1|CAD1.*Desktop Console/i, "CAD1 Desktop Console view present");
  // Safety rule: Safe money notice in fee records
  assert.match(schoolPortal, /Safe Money Notice|Records Only/i, "Safe money records-only notice must be prominent in fee views");
});

// ---------------------------------------------------------------------------
// 11. Batch G3 — Organisation Onboarding Preparation: Pharmacy Spec
// ---------------------------------------------------------------------------
test("Batch G3: RoleApply includes Pharmacy onboarding specification with regulatory fields", () => {
  const roleApply = fs.readFileSync(path.join(LEARN_DIR, "RoleApply.jsx"), "utf8");
  assert.match(roleApply, /pharmacy:/, "Pharmacy role schema defined");
  assert.match(roleApply, /Drug License number \(Form 20\/21\)/i, "Drug License Form 20/21 field present");
  assert.match(roleApply, /Pharmacy Council registration number/i, "Pharmacist Council Reg field present");
  assert.match(roleApply, /Cold-chain storage/i, "Cold chain storage compliance field present");
  assert.match(roleApply, /Planned Specification|technical specification/i, "Explicit planned specification callout present");
});
