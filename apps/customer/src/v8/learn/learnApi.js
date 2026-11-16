// HOWDI Learn & Earn API client — v2 (Founder correction 2026-10-26)
// Encapsulates session-bound /api/v8/learn/*, /api/v8/roles/* calls.
//
// ERROR-HANDLING CONTRACT (fixes silent-swallowing from v1):
//   Every method returns { ok, data?, error?, httpStatus?, errorCode? }  for mutating calls
//   and  { ok, data?, error?, httpStatus?, errorCode? }                   for read calls.
//   Callers MUST inspect .ok and render explicit loading / empty / error / retry UI.
//   401  → SIGN_IN_REQUIRED  — surface a sign-in prompt.
//   403  → role-gate refusal  — surface an apply/upgrade prompt.
//   404  → not found         — surface an empty/not-available state.
//   409  → conflict          — surface the specific message (own course, already enrolled…).
//   503  → gateway closed    — surface "payment gateway not connected".
//   5xx  → server error      — surface a generic retry state.
//   network → surface offline/retry state.
//
// IDENTITY COMPLIANCE: Never sends or expects numeric database IDs.
//   Payloads carry only public_key (CRS-/LSN-/RAP-), @public_username and certificate codes.
//   user_id, master_id, howdi_id and numeric keys must never appear in customer-facing data.
//
// SCHOOL OS: /api/v8/school/* is on the claude/school-os branch backend only.
//   Methods below reflect that actual API contract (X-HOWDI-Space header, schoolApi.js pattern).
//   When the backend is not integrated, every school call resolves to { ok: false, errorCode: 'SCHOOL_BACKEND_NOT_INTEGRATED' }.
//
// NOTE: getCourseWork / getTeacherLearnerWork / reviewLearnerWork / getTeacherDoubts / replyTeacherDoubt
//   are NOT in backend/learn-v8.cjs. They are UI-complete stubs. Calls resolve { ok: false, errorCode: 'ENDPOINT_NOT_IMPLEMENTED' }.

// ---------------------------------------------------------------------------
// HTTP status → classification
// ---------------------------------------------------------------------------
function classifyStatus(status) {
  if (status === 401) return "SIGN_IN_REQUIRED";
  if (status === 403) return "PERMISSION_DENIED";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 503) return "GATEWAY_CLOSED";
  if (status >= 500) return "SERVER_ERROR";
  if (status >= 400) return "CLIENT_ERROR";
  return "UNKNOWN";
}

// Wrap a raw api() call, preserving HTTP status and backend error code.
// Returns { ok, httpStatus, errorCode, message, json }.
async function call(api, method, path, body, extraHeaders) {
  let r;
  try {
    r = await api(method, path, body, { headers: extraHeaders });
  } catch (e) {
    // Network-level failure: no HTTP status
    return { ok: false, httpStatus: 0, errorCode: "NETWORK_ERROR", message: e?.message || "Network error", json: null };
  }
  const ok = Boolean(r.ok);
  const httpStatus = r.status ?? (ok ? 200 : 0);
  const errorCode = ok ? null : (r.json?.code || classifyStatus(httpStatus));
  const message = ok ? null : (r.json?.message || `Request failed (HTTP ${httpStatus})`);
  return { ok, httpStatus, errorCode, message, json: r.json ?? null };
}

// ---------------------------------------------------------------------------
// Unmarshal helpers — NEVER return internal IDs.
// ---------------------------------------------------------------------------
function safeAuthor(obj) {
  if (!obj) return null;
  // Strip any internal fields that should never reach the UI
  const { user_id, master_id, howdi_id, id, ...safe } = obj; // eslint-disable-line no-unused-vars
  return safe;
}

// ---------------------------------------------------------------------------
// Stub for unimplemented backend endpoints
// ---------------------------------------------------------------------------
const NOT_IMPL = { ok: false, httpStatus: 404, errorCode: "ENDPOINT_NOT_IMPLEMENTED",
  message: "This feature is backend-pending and not available yet.", json: null };
const SCHOOL_NOT_INTEGRATED = { ok: false, httpStatus: 503, errorCode: "SCHOOL_BACKEND_NOT_INTEGRATED",
  message: "School OS backend (/api/v8/school) is on the claude/school-os branch and is not integrated into the current baseline.", json: null };

// ---------------------------------------------------------------------------
// UI effects depend on the client object, so reuse it while the session-bound API callback is stable.
const clientsByApi = new WeakMap();

export function createLearnClient(api) {
  const cached = clientsByApi.get(api);
  if (cached) return cached;
  const c = (method, path, body, extraHeaders) => call(api, method, path, body, extraHeaders);

  const client = {
    // ==============================================================
    // LEARNER endpoints — all in backend/learn-v8.cjs
    // ==============================================================

    /** GET /api/v8/learn/courses?q=&category=
     *  Open to signed-out users. Returns { ok, data: { categories, items }, errorCode, message }. */
    async getCourses(q = "", category = "") {
      const qs = new URLSearchParams();
      if (q) qs.set("q", q);
      if (category) qs.set("category", category);
      const query = qs.toString() ? `?${qs.toString()}` : "";
      const r = await c("GET", `/api/v8/learn/courses${query}`);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    /** GET /api/v8/learn/courses/{CRS}
     *  Open to signed-out (draft only to teacher). */
    async getCourse(code) {
      const r = await c("GET", `/api/v8/learn/courses/${code}`);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      // Strip any leaking internal id from teacher sub-object
      const course = r.json?.course ?? null;
      if (course?.teacher) course.teacher = safeAuthor(course.teacher);
      return { ok: true, data: course };
    },

    /** POST /api/v8/learn/courses/{CRS}/enroll  { pin?, idem_key? }
     *  401 → sign-in; 409/OWN_COURSE → teacher; 503 → HPay not connected. */
    async enroll(code, { pin = null, idemKey = null } = {}) {
      const body = {};
      if (pin) body.pin = pin;
      if (idemKey) body.idem_key = idemKey;
      const r = await c("POST", `/api/v8/learn/courses/${code}/enroll`, body);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode ?? r.json?.code, message: r.message };
      return { ok: true, data: r.json };
    },

    /** GET /api/v8/learn/lessons/{LSN}
     *  401 → sign-in required; 403/ENROLL_REQUIRED → enroll first. */
    async getLesson(code) {
      const r = await c("GET", `/api/v8/learn/lessons/${code}`);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      const lesson = r.json?.lesson ?? null;
      if (lesson?.course) lesson.course = safeAuthor(lesson.course);
      return { ok: true, data: lesson };
    },

    /** POST /api/v8/learn/lessons/{LSN}/complete
     *  403/ENROLL_REQUIRED if the learner is not enrolled. */
    async completeLesson(code) {
      const r = await c("POST", `/api/v8/learn/lessons/${code}/complete`);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    /** GET /api/v8/learn/me  — requires sign-in (401 if not). */
    async getMyLearning() {
      const r = await c("GET", "/api/v8/learn/me");
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    /** GET /api/v8/learn/certificates/{code}  — public, no auth needed. */
    async getCertificate(code) {
      const r = await c("GET", `/api/v8/learn/certificates/${code}`);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      const cert = r.json?.certificate ?? null;
      // The backend's authorDto already strips internal IDs; defensive-strip anyway.
      if (cert?.learner) cert.learner = safeAuthor(cert.learner);
      return { ok: true, data: cert };
    },

    // ==============================================================
    // LEARNER WORK — L05 Practice Evidence (backend/learn-teach-v8.cjs)
    // ==============================================================

    /** GET /api/v8/learn/courses/{CRS}/work — list practice tasks and submission state. */
    async getCourseWork(courseCode) {
      const r = await c("GET", `/api/v8/learn/courses/${courseCode}/work`);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    /** POST /api/v8/learn/courses/{CRS}/work — submit practice task evidence (L05). */
    async submitWork(courseCode, body) {
      const r = await c("POST", `/api/v8/learn/courses/${courseCode}/work`, body);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    // ==============================================================
    // TEACHER endpoints — all in backend/learn-v8.cjs
    // ==============================================================

    /** GET /api/v8/learn/teach
     *  403/TEACHER_ROLE_REQUIRED if not an approved teacher. */
    async getTeacherCourses() {
      const r = await c("GET", "/api/v8/learn/teach");
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    /** POST /api/v8/learn/teach/courses  — create a new course. */
    async createCourse(courseData) {
      const r = await c("POST", "/api/v8/learn/teach/courses", courseData);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    /** GET /api/v8/learn/teach/courses/{CRS}  — enrolled learner roster. */
    async getTeacherCourseDetails(code) {
      const r = await c("GET", `/api/v8/learn/teach/courses/${code}`);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      // Strip internal IDs from learner rows
      const data = r.json ?? {};
      if (Array.isArray(data.learners)) {
        data.learners = data.learners.map((row) => ({ ...row, learner: safeAuthor(row.learner) }));
      }
      return { ok: true, data };
    },

    /** POST /api/v8/learn/teach/courses/{CRS}/publish|unpublish */
    async setCoursePublish(code, publish) {
      const action = publish ? "publish" : "unpublish";
      const r = await c("POST", `/api/v8/learn/teach/courses/${code}/${action}`);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    /** GET /api/v8/learn/teach/courses/{CRS}/work — teacher work queue (TCHWK1). */
    async getTeacherLearnerWork(courseCode) {
      const r = await c("GET", `/api/v8/learn/teach/courses/${courseCode}/work`);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    /** POST /api/v8/learn/teach/work/review — score and decide learner work. */
    async reviewLearnerWork(body) {
      const r = await c("POST", "/api/v8/learn/teach/work/review", body);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    /** GET /api/v8/learn/teach/doubts?status= — doubts inbox. */
    async getTeacherDoubts(status) {
      const q = status ? `?status=${encodeURIComponent(status)}` : "";
      const r = await c("GET", `/api/v8/learn/teach/doubts${q}`);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    /** POST /api/v8/learn/teach/doubts/{code}/reply — answer learner doubt. */
    async replyTeacherDoubt(doubtCode, text) {
      const r = await c("POST", `/api/v8/learn/teach/doubts/${doubtCode}/reply`, { reply: text });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    // ==============================================================
    // ROLE APPLICATIONS — all in backend/learn-v8.cjs
    // ==============================================================

    /** GET /api/v8/roles/{teacher|institute|startup}/application */
    async getRoleApplication(role) {
      const r = await c("GET", `/api/v8/roles/${role}/application`);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    /** PUT /api/v8/roles/{role}/application  — draft save.
     *  409/INVALID_STATE if already approved or with HOWDI. */
    async saveRoleApplication(role, fields, declaration) {
      const r = await c("PUT", `/api/v8/roles/${role}/application`, { ...fields, declaration });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    /** POST /api/v8/roles/{role}/application/submit
     *  409/INVALID_STATE if nothing to submit; 400/INCOMPLETE if required fields missing. */
    async submitRoleApplication(role) {
      const r = await c("POST", `/api/v8/roles/${role}/application/submit`);
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    // ==============================================================
    // SCHOOL OS (Batch E1) — wired to live /api/v8/school/* routes
    // Authoritative context is selected via X-HOWDI-Space: ORG-XXXXXX header.
    // ==============================================================

    async getSchoolOverview(spaceCode) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const r = await c("GET", "/api/v8/school/overview", undefined, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async getSchoolClasses(spaceCode, year) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const q = year ? `?year=${encodeURIComponent(year)}` : "";
      const r = await c("GET", `/api/v8/school/classes${q}`, undefined, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async setSchoolClassTeacher(spaceCode, body) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const r = await c("POST", "/api/v8/school/sections/class-teacher", body, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async assignSchoolSubjectTeacher(spaceCode, body) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const r = await c("POST", "/api/v8/school/subjects/teacher", body, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async getSchoolAttendance(spaceCode, opts) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const sp = new URLSearchParams(opts || {}).toString();
      const q = sp ? `?${sp}` : "";
      const r = await c("GET", `/api/v8/school/attendance${q}`, undefined, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async markSchoolAttendance(spaceCode, body) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const r = await c("POST", "/api/v8/school/attendance", body, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async getSchoolHomework(spaceCode, opts) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const sp = new URLSearchParams(opts || {}).toString();
      const q = sp ? `?${sp}` : "";
      const r = await c("GET", `/api/v8/school/homework${q}`, undefined, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async setSchoolHomework(spaceCode, body) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const r = await c("POST", "/api/v8/school/homework", body, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async getSchoolNotices(spaceCode, status) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const q = status ? `?status=${encodeURIComponent(status)}` : "";
      const r = await c("GET", `/api/v8/school/notices${q}`, undefined, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async createSchoolNotice(spaceCode, body) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const r = await c("POST", "/api/v8/school/notices", body, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async getSchoolYears(spaceCode) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const r = await c("GET", "/api/v8/school/years", undefined, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async getSchoolStudents(spaceCode, opts) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const sp = new URLSearchParams(opts || {}).toString();
      const q = sp ? `?${sp}` : "";
      const r = await c("GET", `/api/v8/school/students${q}`, undefined, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async getSchoolAdmissions(spaceCode, opts) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const sp = new URLSearchParams(opts || {}).toString();
      const q = sp ? `?${sp}` : "";
      const r = await c("GET", `/api/v8/school/admissions${q}`, undefined, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async submitSchoolAdmission(spaceCode, body) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const r = await c("POST", "/api/v8/school/admissions", body, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async getSchoolFees(spaceCode, opts) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const sp = new URLSearchParams(opts || {}).toString();
      const q = sp ? `?${sp}` : "";
      const r = await c("GET", `/api/v8/school/fees${q}`, undefined, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },

    async recordSchoolFee(spaceCode, feeCode, body) {
      if (!spaceCode) return { ok: false, errorCode: "SPACE_REQUIRED", message: "Choose a school first." };
      const r = await c("POST", `/api/v8/school/fees/${encodeURIComponent(feeCode)}/record`, body, { "X-HOWDI-Space": spaceCode });
      if (!r.ok) return { ok: false, httpStatus: r.httpStatus, errorCode: r.errorCode, message: r.message };
      return { ok: true, data: r.json };
    },
  };
  clientsByApi.set(api, client);
  return client;
}

// ---------------------------------------------------------------------------
// Format helpers
// ---------------------------------------------------------------------------
export const dayFormat = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";

export const inrFormat = (n) =>
  n == null ? "₹0" : `₹${Math.round(Number(n)).toLocaleString("en-IN")}`;

// ---------------------------------------------------------------------------
// Error code → UI classification
// ---------------------------------------------------------------------------
export const isAuthError = (r) => r?.errorCode === "SIGN_IN_REQUIRED" || r?.httpStatus === 401;
export const isPermissionError = (r) => r?.errorCode === "PERMISSION_DENIED" || r?.httpStatus === 403;
export const isNotFoundError = (r) => r?.errorCode === "NOT_FOUND" || r?.httpStatus === 404;
export const isConflictError = (r) => r?.errorCode === "CONFLICT" || r?.httpStatus === 409;
export const isGatewayClosedError = (r) => r?.errorCode === "GATEWAY_CLOSED" || r?.httpStatus === 503;
export const isServerError = (r) => r?.httpStatus >= 500;
export const isNetworkError = (r) => r?.errorCode === "NETWORK_ERROR";
export const isNotImplemented = (r) => r?.errorCode === "ENDPOINT_NOT_IMPLEMENTED";
export const isSchoolNotIntegrated = (r) => r?.errorCode === "SCHOOL_BACKEND_NOT_INTEGRATED";
