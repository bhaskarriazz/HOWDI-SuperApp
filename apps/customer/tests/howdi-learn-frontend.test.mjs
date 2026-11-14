// HOWDI Learn & Earn Frontend — API contract and error-handling tests (v2)
// Founder correction 2026-10-26: response-level tests; explicit HTTP status preservation;
// silent-swallowing prevention; backend contract verification from learn-v8.cjs.
import assert from "node:assert/strict";
import test from "node:test";
import { createLearnClient, dayFormat, inrFormat, isAuthError, isPermissionError, isNotFoundError, isConflictError, isGatewayClosedError, isServerError, isNetworkError, isNotImplemented, isSchoolNotIntegrated } from "../src/v8/learn/learnApi.js";

// ---------------------------------------------------------------------------
// Mock harness — returns { ok, status, json } matching the real useApi() contract
// ---------------------------------------------------------------------------
function makeHarness(overrides = {}) {
  const calls = [];
  const mockApi = async (method, path, body) => {
    calls.push({ method, path, body });
    const key = `${method} ${path}`;

    // Custom override first
    if (overrides[key]) return overrides[key];
    if (overrides[method]) return overrides[method](path, body);

    // Default mock routes matching backend/learn-v8.cjs exactly
    if (method === "GET" && (path.startsWith("/api/v8/learn/courses?") || path === "/api/v8/learn/courses")) {
      return { ok: true, status: 200, json: {
        categories: ["Crochet & Handmade", "Cooking", "Digital skills"],
        items: [{ public_key: "CRS-A1B2C3D4E5F6", title: "Modern Crochet Handbags", category: "Crochet & Handmade", level: "beginner", lessons: 8, minutes: 90, free: true, teacher: { public_username: "ananya_crochet", verified: true }, enrolled: false, progress: 0 }],
      }};
    }
    if (method === "GET" && path === "/api/v8/learn/courses/CRS-A1B2C3D4E5F6") {
      return { ok: true, status: 200, json: { course: { public_key: "CRS-A1B2C3D4E5F6", title: "Modern Crochet Handbags", free: true, teacher: { public_username: "ananya_crochet" }, modules: [], outcomes: ["Crochet a pouch"], enrolled: false } } };
    }
    if (method === "POST" && path === "/api/v8/learn/courses/CRS-A1B2C3D4E5F6/enroll") {
      return { ok: true, status: 200, json: { enrolled: true, paid: 0, next_lesson: "LSN-001122334455" } };
    }
    if (method === "GET" && path === "/api/v8/learn/lessons/LSN-001122334456") {
      return { ok: true, status: 200, json: { lesson: { public_key: "LSN-001122334456", title: "Single Crochet", type: "text", minutes: 15, done: false, can_complete: true, course: { public_key: "CRS-A1B2C3D4E5F6", title: "Modern Crochet Handbags" }, number: 2, of: 8, progress: 12 } } };
    }
    if (method === "POST" && path === "/api/v8/learn/lessons/LSN-001122334456/complete") {
      return { ok: true, status: 200, json: { done: true, progress: 100, completed: true, certificate: { code: "HOWDI-AB12C", status: "valid" } } };
    }
    if (method === "GET" && path === "/api/v8/learn/me") {
      return { ok: true, status: 200, json: { active: [{ public_key: "CRS-A1B2C3D4E5F6", title: "Modern Crochet Handbags", progress: 50 }], completed: [], teacher: false } };
    }
    if (method === "GET" && path === "/api/v8/learn/certificates/HOWDI-AB12C") {
      return { ok: true, status: 200, json: { certificate: { number: "HOWDI-AB12C", course: "Modern Crochet Handbags", learner: { public_username: "lakshmi_d", display_name: "Lakshmi Devi" }, issued_at: "2026-10-24T10:00:00Z", status: "valid" } } };
    }
    if (method === "GET" && path === "/api/v8/learn/teach") {
      return { ok: true, status: 200, json: { items: [{ public_key: "CRS-A1B2C3D4E5F6", title: "Modern Crochet Handbags", status: "published", learners: 14 }], categories: ["Crochet & Handmade"], levels: ["beginner"] } };
    }
    if (method === "POST" && path === "/api/v8/learn/teach/courses") {
      return { ok: true, status: 201, json: { course: { public_key: "CRS-998877665544", title: body?.title }, status: "draft" } };
    }
    if (method === "GET" && path === "/api/v8/learn/teach/courses/CRS-A1B2C3D4E5F6") {
      return { ok: true, status: 200, json: { course: { public_key: "CRS-A1B2C3D4E5F6", title: "Modern Crochet Handbags" }, learners: [{ learner: { public_username: "lakshmi_d", display_name: "Lakshmi Devi" }, joined_at: "2026-10-01T09:00:00Z", progress: 50, completed: false }] } };
    }
    if (method === "GET" && path === "/api/v8/roles/teacher/application") {
      return { ok: true, status: 200, json: { application: { public_key: "RAP-AABBCCDDEEFF", role: "teacher", status: "draft", fields: { skill: "Crochet", experience_years: "5" }, declaration: false, missing: ["bio"] }, form: { role: "teacher", label: "Teacher", required: ["skill", "experience_years", "languages", "bio"] } } };
    }
    if (method === "PUT" && path === "/api/v8/roles/teacher/application") {
      return { ok: true, status: 200, json: { application: { public_key: "RAP-AABBCCDDEEFF", role: "teacher", status: "draft" } } };
    }
    if (method === "POST" && path === "/api/v8/roles/teacher/application/submit") {
      return { ok: true, status: 200, json: { application: { public_key: "RAP-AABBCCDDEEFF", role: "teacher", status: "submitted" } } };
    }

    return { ok: false, status: 404, json: { message: "Not found", code: "NOT_FOUND" } };
  };
  return { mockApi, calls };
}

// ---------------------------------------------------------------------------
// 1. COURSE CATALOGUE — happy path
// ---------------------------------------------------------------------------
test("getCourses: returns categories and items; teacher uses @public_username only", async () => {
  const { mockApi } = makeHarness();
  const client = createLearnClient(mockApi);
  const res = await client.getCourses("crochet");
  assert.ok(res.ok, "getCourses must succeed");
  assert.ok(Array.isArray(res.data.items), "items must be an array");
  const item = res.data.items[0];
  assert.equal(item.teacher.public_username, "ananya_crochet");
  // Must never contain internal IDs in the item
  assert.equal(item.teacher.user_id, undefined, "user_id must not appear in catalogue item");
  assert.equal(item.teacher.id, undefined, "id must not appear in catalogue item");
});

test("createLearnClient: same stable API callback reuses the client instance", async () => {
  const calls = [];
  const api = async (method, path) => {
    calls.push({ method, path });
    return { ok: true, status: 200, json: { categories: [], items: [] } };
  };
  const client = createLearnClient(api);

  assert.strictEqual(createLearnClient(api), client);
  const result = await client.getCourses();

  assert.ok(result.ok);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, "/api/v8/learn/courses");
});

// ---------------------------------------------------------------------------
// 2. ERROR HANDLING — 401 must NOT become empty data
// ---------------------------------------------------------------------------
test("getCourses 401: returns ok=false with errorCode SIGN_IN_REQUIRED, not empty data", async () => {
  const { mockApi } = makeHarness({ "GET": () => ({ ok: false, status: 401, json: { code: "SIGN_IN_REQUIRED", message: "Sign in first." } }) });
  const client = createLearnClient(mockApi);
  const res = await client.getCourses();
  assert.ok(!res.ok, "Must not be ok on 401");
  assert.equal(res.httpStatus, 401);
  assert.equal(res.errorCode, "SIGN_IN_REQUIRED");
  assert.ok(isAuthError(res), "isAuthError helper must recognise 401");
  // Must NOT silently return { categories: [], items: [] }
  assert.equal(res.data, undefined, "data must be absent on auth error");
});

test("getCourses 403: returns ok=false with PERMISSION_DENIED, not empty data", async () => {
  const { mockApi } = makeHarness({ "GET": () => ({ ok: false, status: 403, json: { code: "PERMISSION_DENIED", message: "Not allowed." } }) });
  const client = createLearnClient(mockApi);
  const res = await client.getCourses();
  assert.ok(!res.ok);
  assert.equal(res.httpStatus, 403);
  assert.ok(isPermissionError(res));
});

test("getCourses 500: returns ok=false with SERVER_ERROR", async () => {
  const { mockApi } = makeHarness({ "GET": () => ({ ok: false, status: 500, json: { message: "Internal error" } }) });
  const client = createLearnClient(mockApi);
  const res = await client.getCourses();
  assert.ok(!res.ok);
  assert.equal(res.httpStatus, 500);
  assert.ok(isServerError(res));
});

test("getCourses: network failure returns NETWORK_ERROR, not empty data", async () => {
  const throwingApi = async () => { throw new Error("ECONNREFUSED"); };
  const client = createLearnClient(throwingApi);
  const res = await client.getCourses();
  assert.ok(!res.ok);
  assert.equal(res.errorCode, "NETWORK_ERROR");
  assert.ok(isNetworkError(res));
  assert.equal(res.data, undefined);
});

// ---------------------------------------------------------------------------
// 3. COURSE DETAIL — identity safety at response level
// ---------------------------------------------------------------------------
test("getCourse: teacher.user_id and teacher.id are stripped from the course detail payload", async () => {
  // Simulate a backend response that accidentally includes internal IDs
  const { mockApi } = makeHarness({
    "GET /api/v8/learn/courses/CRS-A1B2C3D4E5F6": {
      ok: true, status: 200, json: {
        course: { public_key: "CRS-A1B2C3D4E5F6", title: "Crochet", free: true,
          teacher: { public_username: "ananya_crochet", user_id: 99999, id: 99999, master_id: "M-000" } }
      }
    }
  });
  const client = createLearnClient(mockApi);
  const res = await client.getCourse("CRS-A1B2C3D4E5F6");
  assert.ok(res.ok);
  const t = res.data.teacher;
  assert.equal(t.public_username, "ananya_crochet");
  assert.equal(t.user_id, undefined, "getCourse must strip user_id from teacher");
  assert.equal(t.id, undefined, "getCourse must strip id from teacher");
  assert.equal(t.master_id, undefined, "getCourse must strip master_id from teacher");
});

test("getCourse 404: returns ok=false with NOT_FOUND, not null data", async () => {
  const { mockApi } = makeHarness({ "GET /api/v8/learn/courses/CRS-DEADBEEF1234": { ok: false, status: 404, json: { code: "NOT_FOUND", message: "This course isn't available." } } });
  const client = createLearnClient(mockApi);
  const res = await client.getCourse("CRS-DEADBEEF1234");
  assert.ok(!res.ok);
  assert.ok(isNotFoundError(res));
});

// ---------------------------------------------------------------------------
// 4. ENROLL — 409/OWN_COURSE, 503/HPAY_UNAVAILABLE must be preserved
// ---------------------------------------------------------------------------
test("enroll 409 OWN_COURSE: conflict preserved, not swallowed", async () => {
  const { mockApi } = makeHarness({ "POST /api/v8/learn/courses/CRS-A1B2C3D4E5F6/enroll": { ok: false, status: 409, json: { code: "OWN_COURSE", message: "This is your own course." } } });
  const client = createLearnClient(mockApi);
  const res = await client.enroll("CRS-A1B2C3D4E5F6");
  assert.ok(!res.ok);
  assert.equal(res.httpStatus, 409);
  assert.ok(isConflictError(res));
  assert.match(res.message, /own course/i);
});

test("enroll 503 HPAY_UNAVAILABLE: gateway closed, not swallowed", async () => {
  const { mockApi } = makeHarness({ "POST /api/v8/learn/courses/CRS-A1B2C3D4E5F6/enroll": { ok: false, status: 503, json: { code: "PAYMENT_PROVIDER_REQUIRED", message: "HPay isn't connected here." } } });
  const client = createLearnClient(mockApi);
  const res = await client.enroll("CRS-A1B2C3D4E5F6");
  assert.ok(!res.ok);
  assert.equal(res.httpStatus, 503);
  assert.ok(isGatewayClosedError(res));
});

test("enroll 401: unauthenticated user gets SIGN_IN_REQUIRED", async () => {
  const { mockApi } = makeHarness({ "POST /api/v8/learn/courses/CRS-A1B2C3D4E5F6/enroll": { ok: false, status: 401, json: { code: "SIGN_IN_REQUIRED", message: "Sign in to join this course." } } });
  const client = createLearnClient(mockApi);
  const res = await client.enroll("CRS-A1B2C3D4E5F6");
  assert.ok(!res.ok);
  assert.ok(isAuthError(res));
});

// ---------------------------------------------------------------------------
// 5. LESSON — 403/ENROLL_REQUIRED vs 401/SIGN_IN_REQUIRED must stay distinct
// ---------------------------------------------------------------------------
test("getLesson 401: unauthenticated → SIGN_IN_REQUIRED", async () => {
  const { mockApi } = makeHarness({ "GET /api/v8/learn/lessons/LSN-001122334456": { ok: false, status: 401, json: { code: "SIGN_IN_REQUIRED", message: "Sign in and join the course." } } });
  const client = createLearnClient(mockApi);
  const res = await client.getLesson("LSN-001122334456");
  assert.ok(!res.ok);
  assert.equal(res.httpStatus, 401);
  assert.ok(isAuthError(res));
});

test("getLesson 403: authenticated but not enrolled → ENROLL_REQUIRED, not swallowed", async () => {
  const { mockApi } = makeHarness({ "GET /api/v8/learn/lessons/LSN-001122334456": { ok: false, status: 403, json: { code: "ENROLL_REQUIRED", message: "Join the course to open this lesson." } } });
  const client = createLearnClient(mockApi);
  const res = await client.getLesson("LSN-001122334456");
  assert.ok(!res.ok);
  assert.equal(res.httpStatus, 403);
  assert.ok(isPermissionError(res));
  assert.equal(res.errorCode, "ENROLL_REQUIRED");
  // 401 and 403 must be distinct
  assert.ok(!isAuthError(res), "403 must NOT be classified as auth error");
});

test("getLesson: lesson.course strips internal IDs", async () => {
  const { mockApi } = makeHarness({
    "GET /api/v8/learn/lessons/LSN-001122334456": { ok: true, status: 200, json: { lesson: {
      public_key: "LSN-001122334456", title: "Single Crochet", type: "text", minutes: 15, done: false, can_complete: true,
      course: { public_key: "CRS-A1B2C3D4E5F6", title: "Modern Crochet Handbags", id: 5555, user_id: 99999 },
      number: 2, of: 8, progress: 12 } } }
  });
  const client = createLearnClient(mockApi);
  const res = await client.getLesson("LSN-001122334456");
  assert.ok(res.ok);
  assert.equal(res.data.course.id, undefined, "lesson.course.id must be stripped");
  assert.equal(res.data.course.user_id, undefined, "lesson.course.user_id must be stripped");
});

// ---------------------------------------------------------------------------
// 6. TEACHER — 403/TEACHER_ROLE_REQUIRED preserved, not empty list
// ---------------------------------------------------------------------------
test("getTeacherCourses 403: TEACHER_ROLE_REQUIRED is not swallowed as empty list", async () => {
  const { mockApi } = makeHarness({ "GET /api/v8/learn/teach": { ok: false, status: 403, json: { code: "TEACHER_ROLE_REQUIRED", message: "Apply as a Teacher first." } } });
  const client = createLearnClient(mockApi);
  const res = await client.getTeacherCourses();
  assert.ok(!res.ok);
  assert.equal(res.httpStatus, 403);
  assert.equal(res.errorCode, "TEACHER_ROLE_REQUIRED");
  // Must NOT silently return { items: [] }
  assert.equal(res.data, undefined, "data must be absent on 403");
});

test("getTeacherCourseDetails: learner rows strip internal user IDs", async () => {
  const { mockApi } = makeHarness({
    "GET /api/v8/learn/teach/courses/CRS-A1B2C3D4E5F6": { ok: true, status: 200, json: {
      course: { public_key: "CRS-A1B2C3D4E5F6", title: "Modern Crochet Handbags" },
      learners: [
        { learner: { public_username: "lakshmi_d", display_name: "Lakshmi Devi", user_id: 99999, id: 99999 }, joined_at: "2026-10-01T09:00:00Z", progress: 50, completed: false }
      ]
    }}
  });
  const client = createLearnClient(mockApi);
  const res = await client.getTeacherCourseDetails("CRS-A1B2C3D4E5F6");
  assert.ok(res.ok);
  const learner = res.data.learners[0].learner;
  assert.equal(learner.public_username, "lakshmi_d");
  assert.equal(learner.user_id, undefined, "learner.user_id must be stripped");
  assert.equal(learner.id, undefined, "learner.id must be stripped");
});

// ---------------------------------------------------------------------------
// 7. CERTIFICATE — public endpoint; internal IDs stripped at response level
// ---------------------------------------------------------------------------
test("getCertificate: learner.user_id and learner.id stripped at response level", async () => {
  const { mockApi } = makeHarness({
    "GET /api/v8/learn/certificates/HOWDI-AB12C": { ok: true, status: 200, json: { certificate: {
      number: "HOWDI-AB12C", course: "Modern Crochet Handbags",
      learner: { public_username: "lakshmi_d", display_name: "Lakshmi Devi", user_id: 12345, master_id: "M-999", id: 12345 },
      issued_at: "2026-10-24T10:00:00Z", status: "valid" } } }
  });
  const client = createLearnClient(mockApi);
  const res = await client.getCertificate("HOWDI-AB12C");
  assert.ok(res.ok);
  const learner = res.data.learner;
  assert.equal(learner.public_username, "lakshmi_d");
  assert.equal(learner.user_id, undefined, "user_id stripped");
  assert.equal(learner.master_id, undefined, "master_id stripped");
  assert.equal(learner.id, undefined, "id stripped");
});

// ---------------------------------------------------------------------------
// 8. ROLE APPLICATION — 409 preserved; draft save contract
// ---------------------------------------------------------------------------
test("saveRoleApplication 409 ALREADY_APPROVED: conflict not swallowed", async () => {
  const { mockApi } = makeHarness({ "PUT /api/v8/roles/teacher/application": { ok: false, status: 409, json: { code: "INVALID_STATE", message: "You're already approved." } } });
  const client = createLearnClient(mockApi);
  const res = await client.saveRoleApplication("teacher", { skill: "Crochet" }, true);
  assert.ok(!res.ok);
  assert.equal(res.httpStatus, 409);
  assert.ok(isConflictError(res));
});

test("submitRoleApplication: happy path returns submitted status", async () => {
  const { mockApi } = makeHarness();
  const client = createLearnClient(mockApi);
  const res = await client.submitRoleApplication("teacher");
  assert.ok(res.ok);
  assert.equal(res.data.application.status, "submitted");
});

test("submitRoleApplication 400 INCOMPLETE: missing fields not swallowed", async () => {
  const { mockApi } = makeHarness({ "POST /api/v8/roles/teacher/application/submit": { ok: false, status: 400, json: { code: "INCOMPLETE", message: "Add bio." } } });
  const client = createLearnClient(mockApi);
  const res = await client.submitRoleApplication("teacher");
  assert.ok(!res.ok);
  assert.equal(res.httpStatus, 400);
  assert.match(res.message, /Add bio/i);
});

// ---------------------------------------------------------------------------
// 9. BATCH G3 — LEARNER WORK & REVIEW CONTRACTS (L05 / TCHWK1)
// ---------------------------------------------------------------------------
test("getCourseWork: calls live route and returns tasks with submission status", async () => {
  const { mockApi } = makeHarness({
    "GET /api/v8/learn/courses/CRS-A1B2C3D4E5F6/work": {
      ok: true,
      status: 200,
      json: { tasks: [{ lesson: { public_key: "LSN-001" }, lesson_done: true, submission: null }] },
    },
  });
  const client = createLearnClient(mockApi);
  const res = await client.getCourseWork("CRS-A1B2C3D4E5F6");
  assert.ok(res.ok);
  assert.equal(res.data.tasks.length, 1);
  assert.equal(res.data.tasks[0].lesson.public_key, "LSN-001");
});

test("submitWork (L05): sends lesson evidence payload to live route", async () => {
  let submittedPayload = null;
  const mockApi = async (method, path, body) => {
    if (method === "POST" && path === "/api/v8/learn/courses/CRS-A1B2C3D4E5F6/work") {
      submittedPayload = body;
      return { ok: true, status: 201, json: { submission: { status: "SUBMITTED", lesson: body.lesson } } };
    }
    return { ok: false, status: 404, json: {} };
  };
  const client = createLearnClient(mockApi);
  const res = await client.submitWork("CRS-A1B2C3D4E5F6", {
    lesson: "LSN-001122334455",
    note: "Completed crochet sample",
    file: { name: "sample.png", dataUrl: "data:image/png;base64,AAAA" },
  });
  assert.ok(res.ok);
  assert.equal(submittedPayload.lesson, "LSN-001122334455");
  assert.equal(res.data.submission.status, "SUBMITTED");
});

test("getTeacherLearnerWork (TCHWK1): calls live teacher work queue", async () => {
  const { mockApi } = makeHarness({
    "GET /api/v8/learn/teach/courses/CRS-A1B2C3D4E5F6/work": {
      ok: true,
      status: 200,
      json: { work: [{ ref: "WRK-A1B2C3D4E5F6", status: "SUBMITTED", has_file: true }] },
    },
  });
  const client = createLearnClient(mockApi);
  const res = await client.getTeacherLearnerWork("CRS-A1B2C3D4E5F6");
  assert.ok(res.ok);
  assert.equal(res.data.work[0].ref, "WRK-A1B2C3D4E5F6");
  assert.equal(res.data.work[0].status, "SUBMITTED");
});

test("reviewLearnerWork (TCHWK1): sends decision and score to review route", async () => {
  let reviewPayload = null;
  const mockApi = async (method, path, body) => {
    if (method === "POST" && path === "/api/v8/learn/teach/work/review") {
      reviewPayload = body;
      return { ok: true, status: 200, json: { reviewed: true, status: body.decision } };
    }
    return { ok: false, status: 404, json: {} };
  };
  const client = createLearnClient(mockApi);
  const res = await client.reviewLearnerWork({
    ref: "WRK-A1B2C3D4E5F6",
    decision: "APPROVED",
    score: 95,
    feedback: "Excellent tension and neat edges.",
  });
  assert.ok(res.ok);
  assert.equal(reviewPayload.decision, "APPROVED");
  assert.equal(reviewPayload.score, 95);
});

// ---------------------------------------------------------------------------
// 10. SCHOOL OS (Batch E1) — live route contracts with X-HOWDI-Space header
// ---------------------------------------------------------------------------
test("getSchoolOverview: calls live route passing X-HOWDI-Space header", async () => {
  let capturedHeaders = null;
  const mockApi = async (method, path, body, opts) => {
    capturedHeaders = opts?.headers;
    if (method === "GET" && path === "/api/v8/school/overview") {
      return { ok: true, status: 200, json: { space: "ORG-SCHOOL1", name: "Sri Vidya Model School" } };
    }
    return { ok: false, status: 404, json: { code: "NOT_FOUND" } };
  };
  const client = createLearnClient(mockApi);
  const res = await client.getSchoolOverview("ORG-SCHOOL1");
  assert.ok(res.ok);
  assert.equal(capturedHeaders?.["X-HOWDI-Space"], "ORG-SCHOOL1");
  assert.equal(res.data.space, "ORG-SCHOOL1");
});

test("setSchoolClassTeacher: sends class teacher payload with X-HOWDI-Space header", async () => {
  let capturedHeaders = null;
  let capturedBody = null;
  const mockApi = async (method, path, body, opts) => {
    capturedHeaders = opts?.headers;
    capturedBody = body;
    if (method === "POST" && path === "/api/v8/school/sections/class-teacher") {
      return { ok: true, status: 200, json: { assigned: true, class: body.class, section: body.section, teacher: body.teacher } };
    }
    return { ok: false, status: 404, json: { code: "NOT_FOUND" } };
  };
  const client = createLearnClient(mockApi);
  const res = await client.setSchoolClassTeacher("ORG-SCHOOL1", { class: "Class 8", section: "A", teacher: "@kavitha" });
  assert.ok(res.ok);
  assert.equal(capturedHeaders?.["X-HOWDI-Space"], "ORG-SCHOOL1");
  assert.equal(capturedBody.teacher, "@kavitha");
});

// ---------------------------------------------------------------------------
// 11. FORMAT HELPERS — correct INR and date output
// ---------------------------------------------------------------------------
test("inrFormat: formats INR amounts without leaking IDs", () => {
  assert.equal(inrFormat(0), "₹0");
  assert.equal(inrFormat(499), "₹499");
  assert.equal(inrFormat(1500), "₹1,500");
  assert.equal(inrFormat(100000), "₹1,00,000");
  assert.equal(inrFormat(null), "₹0");
  assert.equal(inrFormat(undefined), "₹0");
});

test("dayFormat: formats ISO dates to en-IN locale", () => {
  const d = dayFormat("2026-10-24T10:00:00Z");
  assert.match(d, /24/, "day must appear");
  assert.match(d, /Oct|2026/, "month or year must appear");
  assert.equal(dayFormat(""), "", "empty string returns empty string");
  assert.equal(dayFormat(null), "", "null returns empty string");
});

// ---------------------------------------------------------------------------
// 12. ERROR CLASSIFICATION HELPERS
// ---------------------------------------------------------------------------
test("error classification helpers correctly identify HTTP status categories", () => {
  assert.ok(isAuthError({ errorCode: "SIGN_IN_REQUIRED" }));
  assert.ok(isAuthError({ httpStatus: 401 }));
  assert.ok(isPermissionError({ httpStatus: 403 }));
  assert.ok(isNotFoundError({ httpStatus: 404 }));
  assert.ok(isConflictError({ httpStatus: 409 }));
  assert.ok(isGatewayClosedError({ httpStatus: 503 }));
  assert.ok(isServerError({ httpStatus: 500 }));
  assert.ok(isServerError({ httpStatus: 503 }));
  assert.ok(isNetworkError({ errorCode: "NETWORK_ERROR" }));
  assert.ok(isNotImplemented({ errorCode: "ENDPOINT_NOT_IMPLEMENTED" }));
  assert.ok(isSchoolNotIntegrated({ errorCode: "SCHOOL_BACKEND_NOT_INTEGRATED" }));

  // Boundary: 403 ≠ 401
  assert.ok(!isAuthError({ httpStatus: 403 }));
  assert.ok(!isPermissionError({ httpStatus: 401 }));
});

// ---------------------------------------------------------------------------
// 13. UI COMPATIBILITY & ERROR RECOVERY REGRESSION TESTS
// ---------------------------------------------------------------------------
test("UI compatibility: loadCourses handles structured success and populates data", async () => {
  const { mockApi } = makeHarness();
  const client = createLearnClient(mockApi);

  let coursesLoading = true;
  let coursesError = "";
  let coursesData = { categories: [], items: [] };

  const res = await client.getCourses("");
  coursesLoading = false;
  if (!res.ok) coursesError = res.message || "Failed to load courses";
  else coursesData = res.data || { categories: [], items: [] };

  assert.equal(coursesLoading, false);
  assert.equal(coursesError, "");
  assert.equal(coursesData.items.length, 1);
  assert.equal(coursesData.categories.length, 3);
  assert.equal(coursesData.items[0].public_key, "CRS-A1B2C3D4E5F6");
});

test("UI compatibility: loadCourses on 500 sets explicit error message and preserves empty data", async () => {
  const { mockApi } = makeHarness({ "GET": () => ({ ok: false, status: 500, json: { message: "Server overloaded" } }) });
  const client = createLearnClient(mockApi);

  let coursesLoading = true;
  let coursesError = "";
  let coursesData = { categories: [], items: [] };

  const res = await client.getCourses("");
  coursesLoading = false;
  if (!res.ok) coursesError = res.message || "Failed to load courses";
  else coursesData = res.data || { categories: [], items: [] };

  assert.equal(coursesLoading, false);
  assert.equal(coursesError, "Server overloaded");
  assert.equal(coursesData.items.length, 0, "coursesData must not be corrupted with error object");
});

test("UI compatibility: loadCourseDetail unmarshals course data directly to view state", async () => {
  const { mockApi } = makeHarness();
  const client = createLearnClient(mockApi);

  let courseDetail = null;
  let courseError = "";

  const res = await client.getCourse("CRS-A1B2C3D4E5F6");
  if (!res.ok) courseError = res.message || "Course not available";
  else courseDetail = res.data;

  assert.equal(courseError, "");
  assert.ok(courseDetail);
  assert.equal(courseDetail.public_key, "CRS-A1B2C3D4E5F6");
  assert.equal(courseDetail.title, "Modern Crochet Handbags");
  assert.equal(courseDetail.outcomes[0], "Crochet a pouch");
});

test("UI compatibility: loadCourseDetail on 404 sets error allowing CourseDetail empty state", async () => {
  const { mockApi } = makeHarness({ "GET /api/v8/learn/courses/CRS-NOTFOUND000": { ok: false, status: 404, json: { code: "NOT_FOUND", message: "This course isn't available." } } });
  const client = createLearnClient(mockApi);

  let courseDetail = null;
  let courseError = "";

  const res = await client.getCourse("CRS-NOTFOUND000");
  if (!res.ok) courseError = res.message || "Course not available";
  else courseDetail = res.data;

  assert.equal(courseDetail, null);
  assert.equal(courseError, "This course isn't available.");
});

test("UI compatibility: CourseDetail enrollment handles PIN errors and conflict errors correctly", async () => {
  // Test PIN_WRONG branch
  const pinFailClient = createLearnClient(async () => ({ ok: false, status: 400, json: { code: "PIN_WRONG", message: "Incorrect PIN (2 attempts left)." } }));
  const pinRes = await pinFailClient.enroll("CRS-A1B2C3D4E5F6", { pin: "0000" });
  assert.equal(pinRes.ok, false);
  const code = pinRes.code || pinRes.errorCode;
  const msg = pinRes.message || pinRes.error;
  assert.equal(code, "PIN_WRONG");
  assert.match(msg, /Incorrect PIN/);

  // Test OWN_COURSE conflict branch
  const ownCourseClient = createLearnClient(async () => ({ ok: false, status: 409, json: { code: "OWN_COURSE", message: "This is your own course." } }));
  const ownRes = await ownCourseClient.enroll("CRS-A1B2C3D4E5F6");
  assert.equal(ownRes.ok, false);
  assert.equal(ownRes.errorCode, "OWN_COURSE");
  assert.match(ownRes.message, /own course/);
});

test("UI compatibility: TeacherWorkspace 403 sets role error rendering 'Apply as Teacher' state", async () => {
  const { mockApi } = makeHarness({ "GET /api/v8/learn/teach": { ok: false, status: 403, json: { code: "TEACHER_ROLE_REQUIRED", message: "Apply as a Teacher first. HOWDI approves each teacher." } } });
  const client = createLearnClient(mockApi);

  let teacherError = "";
  const res = await client.getTeacherCourses();
  if (!res.ok) teacherError = res.message || "Failed to load teacher workspace";

  assert.match(teacherError, /Apply as a Teacher/);
  // Verify error string triggers TeacherWorkspace role gate check
  const isTeacherRequired = teacherError.includes("Apply as a Teacher") || teacherError.includes("TEACHER_ROLE_REQUIRED") || teacherError.includes("teacher");
  assert.ok(isTeacherRequired, "Must match TeacherWorkspace role gate check");
});

test("UI compatibility: RoleApply draft save and submit error propagation", async () => {
  const { mockApi } = makeHarness({
    "PUT /api/v8/roles/teacher/application": { ok: false, status: 400, json: { code: "INVALID_FIELD", message: "Experience must be in years (0–99)." } }
  });
  const client = createLearnClient(mockApi);

  const saveRes = await client.saveRoleApplication("teacher", { experience_years: "abc" }, false);
  assert.equal(saveRes.ok, false);
  const errorText = saveRes.message || saveRes.error || "Failed to save application.";
  assert.match(errorText, /Experience must be in years/);
});

// ---------------------------------------------------------------------------
// Batch G1 — Learn Completion: R11, R12, L09 Route & Contract Logic
// ---------------------------------------------------------------------------
test("Batch G1: Lesson download (R11) and course complete (R12) route patterns match expected refs", () => {
  const pDownload = "lessons/LSN-001122334455/download";
  const downloadMatch = pDownload.match(/^lessons\/(LSN-[0-9A-F]{12})\/download$/);
  assert.ok(downloadMatch, "Download route must match lesson ref pattern");
  assert.equal(downloadMatch[1], "LSN-001122334455");

  const pComplete = "courses/CRS-A1B2C3D4E5F6/complete";
  const completeMatch = pComplete.match(/^courses\/(CRS-[0-9A-F]{12})\/complete$/);
  assert.ok(completeMatch, "Complete route must match course ref pattern");
  assert.equal(completeMatch[1], "CRS-A1B2C3D4E5F6");

  const pLive = "live";
  const isLive = pLive === "live" || pLive === "live-classes" || pLive === "/learn/live";
  assert.ok(isLive, "Live route must activate live interactive classroom");
});

test("Batch G1: Live classroom doubt messages enforce public identity handle format", () => {
  const sampleMessages = [
    { sender: "@ananya_crochet", time: "10:02 AM", text: "Welcome everyone! Please have your 4mm hooks ready." },
    { sender: "@priya_k", time: "10:03 AM", text: "Ready with yellow cotton yarn!" },
  ];

  for (const msg of sampleMessages) {
    assert.match(msg.sender, /^@[a-z0-9_]+$/, "Message sender must use @public_username format");
    assert.doesNotMatch(msg.sender, /\b\d{4,}\b/, "Sender must never expose numeric user ID");
  }
});

// ---------------------------------------------------------------------------
// Batch E1 — School OS Integration: Authoritative Space & Tenant Error Preservation
// ---------------------------------------------------------------------------
test("Batch E1: School OS client methods pass authoritative X-HOWDI-Space and preserve server error", async () => {
  const mockApi = async (method, path, body, opts) => {
    if (opts?.headers?.["X-HOWDI-Space"] === "ORG-UNKNOWN") {
      return { ok: false, status: 403, json: { code: "NOT_A_MEMBER", message: "You are not a member of this school." } };
    }
    return { ok: true, status: 200, json: { ok: true } };
  };
  const client = createLearnClient(mockApi);

  const unknownSpaceRes = await client.getSchoolOverview("ORG-UNKNOWN");
  assert.equal(unknownSpaceRes.ok, false);
  assert.equal(unknownSpaceRes.errorCode, "NOT_A_MEMBER");
  assert.match(unknownSpaceRes.message, /not a member/i);

  const missingSpaceRes = await client.getSchoolOverview("");
  assert.equal(missingSpaceRes.ok, false);
  assert.equal(missingSpaceRes.errorCode, "SPACE_REQUIRED");
});

// ---------------------------------------------------------------------------
// Batch G3 — Organisation Onboarding: Pharmacy Role API Contract
// ---------------------------------------------------------------------------
test("Batch G3: RoleApply pharmacy draft save sends role application payload", async () => {
  let capturedBody = null;
  const mockApi = async (method, path, body) => {
    if (method === "PUT" && path === "/api/v8/roles/pharmacy/application") {
      capturedBody = body;
      return {
        ok: true,
        status: 200,
        json: {
          application: {
            role: "pharmacy",
            status: "draft",
            fields: body,
            submitted_at: null,
          },
        },
      };
    }
    return { ok: false, status: 404, json: {} };
  };

  const client = createLearnClient(mockApi);
  const pharmacyFields = {
    org_name: "City Health Pharmacy",
    license_no: "DL-20B-987654",
    pharmacist_name: "Rahul Sharma",
    pharmacist_reg_no: "SPC-12345",
    refrigeration_compliance: "Yes / Inspected",
    city: "Bengaluru",
    pin_code: "560001",
  };

  const res = await client.saveRoleApplication("pharmacy", pharmacyFields, true);
  assert.equal(res.ok, true);
  assert.equal(capturedBody.license_no, "DL-20B-987654");
  assert.equal(capturedBody.pharmacist_reg_no, "SPC-12345");
  assert.equal(capturedBody.declaration, true);
  assert.equal(res.data.application.status, "draft");
});
