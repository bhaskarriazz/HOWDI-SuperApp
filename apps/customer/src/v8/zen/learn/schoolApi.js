// HOWDI Zen V2 — the School OS client.
//
// Every call goes to /api/v8/school with one extra header, X-HOWDI-Space, naming the school. The header is only a selector: the
// server re-checks the membership, the role and the permission on every request, so nothing here can grant anything.
// The chosen school is remembered per viewer (localStorage) purely as a convenience; the list always comes from the server.
//
// A person may belong to no school at all (most people), to one, or to several (a teacher who is also a parent elsewhere).

const KEY = "howdi.zen.school.space.v1";

export const readSpace = (viewerKey) => { try { const k = viewerKey ? `${KEY}.${viewerKey}` : KEY; return localStorage.getItem(k) || (!viewerKey ? localStorage.getItem(KEY) : null); } catch { return null; } };
export const writeSpace = (code, viewerKey) => { try { const k = viewerKey ? `${KEY}.${viewerKey}` : KEY; if (code) { localStorage.setItem(k, code); } else { localStorage.removeItem(k); if (viewerKey) localStorage.removeItem(KEY); } } catch { /* storage blocked */ } };

export const EDUCATION_KINDS = new Set(["school", "college", "university", "coaching_institute", "training_institute"]);

/** The educational institutions (schools, colleges, institutes) this account belongs to, newest answer always from the server. */
export async function listSchools(ctx) {
  const r = await ctx.api("/api/v8/org/spaces");
  const all = (r && r.spaces) || [];
  return all.filter((s) => EDUCATION_KINDS.has(s.kind) || s.kind === "school");
}

/** A client bound to one school. Every method returns the server's payload, or throws an Error carrying .code and .status. */
export function school(ctx, space) {
  const call = (path, opts = {}) => ctx.api(`/api/v8/school${path}`, { ...opts, headers: { "X-HOWDI-Space": space, ...(opts.headers || {}) } });
  const q = (o) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(o || {})) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  return {
    space,
    roles: () => ctx.api("/api/v8/org/roles", { headers: { "X-HOWDI-Space": space } }),
    members: () => ctx.api("/api/v8/org/members", { headers: { "X-HOWDI-Space": space } }),
    overview: (date) => call(`/overview${q({ date })}`),
    years: () => call("/years"),
    createYear: (body) => call("/years", { method: "POST", body }),
    activateYear: (name) => call(`/years/${encodeURIComponent(name)}/activate`, { method: "POST" }),
    classes: (year) => call(`/classes${q({ year })}`),
    createClass: (body) => call("/classes", { method: "POST", body }),
    createSection: (body) => call("/sections", { method: "POST", body }),
    setClassTeacher: (body) => call("/sections/class-teacher", { method: "POST", body }),
    subjects: (year) => call(`/subjects${q({ year })}`),
    createSubject: (body) => call("/subjects", { method: "POST", body }),
    assignSubject: (body) => call("/subjects/teacher", { method: "POST", body }),

    // Higher-Ed Aliases
    departments: (year) => call(`/departments${q({ year })}`),
    createDepartment: (body) => call("/departments", { method: "POST", body }),
    programmes: (year) => call(`/programmes${q({ year })}`),
    createProgramme: (body) => call("/programmes", { method: "POST", body }),
    courses: (year) => call(`/courses${q({ year })}`),
    createCourse: (body) => call("/courses", { method: "POST", body }),
    batches: (year) => call(`/batches${q({ year })}`),
    createBatch: (body) => call("/batches", { method: "POST", body }),
    transcripts: (student) => call(`/transcripts${q({ student })}`),
    myTranscript: () => call("/me/transcript"),

    createImport: (body) => call("/imports", { method: "POST", body }),
    getImport: (code, cursor) => call(`/imports/${code}${q({ cursor })}`),
    fixRow: (code, row, body) => call(`/imports/${code}/rows/${row}`, { method: "POST", body }),
    applyImport: (code) => call(`/imports/${code}/apply`, { method: "POST" }),

    students: (o) => call(`/students${q(o)}`),
    student: (no) => call(`/students/${encodeURIComponent(no)}`),
    inviteStudent: (no) => call(`/students/${encodeURIComponent(no)}/invite`, { method: "POST" }),
    addGuardian: (no, body) => call(`/students/${encodeURIComponent(no)}/guardians`, { method: "POST", body }),
    revokeGuardian: (code) => call(`/guardian-links/${code}/revoke`, { method: "POST" }),
    setConsent: (code, body) => call(`/guardian-links/${code}/consent`, { method: "POST", body }),

    attendance: (o) => call(`/attendance${q(o)}`),
    markAttendance: (body) => call("/attendance", { method: "POST", body }),
    timetable: (o) => call(`/timetable${q(o)}`),
    setTimetable: (body) => call("/timetable", { method: "POST", body }),
    notes: (o) => call(`/notes${q(o)}`),
    createNote: (body) => call("/notes", { method: "POST", body }),
    withdrawNote: (code) => call(`/notes/${encodeURIComponent(code)}/withdraw`, { method: "POST" }),
    homework: (o) => call(`/homework${q(o)}`),
    setHomework: (body) => call("/homework", { method: "POST", body }),
    submitHomework: (code, body) => call(`/homework/${encodeURIComponent(code)}/submit`, { method: "POST", body }),
    submissions: (code) => call(`/homework/${encodeURIComponent(code)}/submissions`),
    reviewHomework: (code, body) => call(`/homework/${encodeURIComponent(code)}/review`, { method: "POST", body }),
    reportCard: (student) => call(`/report-card${q({ student })}`),
    myReportCard: () => call("/me/report-card"),
    childReportCard: (code) => call(`/me/children/${encodeURIComponent(code)}/report-card`),
    report: (kind, o) => call(`/reports/${kind}${q(o)}`),
    notices: (status) => call(`/notices${q({ status })}`),
    createNotice: (body) => call("/notices", { method: "POST", body }),

    assessments: (o) => call(`/assessments${q(o)}`),
    createAssessment: (body) => call("/assessments", { method: "POST", body }),
    marks: (code) => call(`/assessments/${encodeURIComponent(code)}/marks`),
    enterMarks: (code, body) => call(`/assessments/${encodeURIComponent(code)}/marks`, { method: "POST", body }),
    submitMarks: (code) => call(`/assessments/${encodeURIComponent(code)}/submit`, { method: "POST" }),
    reviewMarks: (code, decision) => call(`/assessments/${encodeURIComponent(code)}/review`, { method: "POST", body: { decision } }),
    approveMarks: (code) => call(`/assessments/${encodeURIComponent(code)}/approve`, { method: "POST" }),
    publishMarks: (code) => call(`/assessments/${encodeURIComponent(code)}/publish`, { method: "POST" }),

    fees: (o) => call(`/fees${q(o)}`),
    issueFee: (body) => call("/fees", { method: "POST", body }),
    recordFee: (code, as) => call(`/fees/${encodeURIComponent(code)}/record`, { method: "POST", body: { as } }),

    admissions: (o) => call(`/admissions${q(o)}`),
    recordAdmission: (body) => call("/admissions", { method: "POST", body }),
    decideAdmission: (code, body) => call(`/admissions/${encodeURIComponent(code)}/decide`, { method: "POST", body }),

    myClasses: () => call("/me/classes"),
    myToday: (date) => call(`/me/today${q({ date })}`),
    myChildren: () => call("/me/children"),
    child: (code, date) => call(`/me/children/${encodeURIComponent(code)}${q({ date })}`),
  };
}

/** Claiming an invitation needs no school: the one-time code is the whole authority. */
export const previewInvite = (ctx, code) => ctx.api(`/api/v8/school/invites/preview?code=${encodeURIComponent(code)}`);
export const claimInvite = (ctx, code, scopes, contactCode) => ctx.api("/api/v8/school/invites/claim", { method: "POST", body: { code, scopes, contact_code: contactCode } });
// A code alone never joins anyone: a fresh code goes to the mobile number on this account and must be typed with the invitation code.
export const requestContactCode = (ctx) => ctx.api("/api/v8/school/invites/contact-code", { method: "POST", body: {} });

export const today = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
// Two initials for an avatar tile: "Student One (example)" -> "SO".
export const initials = (name) => String(name || "").replace(/\(.*?\)/g, "").trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase() || "?";
export const rupees = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
// The one sentence every money surface in School carries until a payment gateway is connected.
export const MONEY_NOTE = "Records only — the payment gateway isn't connected, so no money moves in HOWDI.";
