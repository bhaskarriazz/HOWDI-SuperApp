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

const invalidCapabilityResponse = (message = "The school permission response could not be verified.") => {
  const e = new Error(message); e.code = "INVALID_CAPABILITY_RESPONSE"; e.status = 502; return e;
};
const capabilityUnavailable = () => {
  const e = new Error("The server has not provided a self-only permission list for this school. Editing remains unavailable.");
  e.code = "SELF_CAPABILITIES_UNAVAILABLE"; e.status = 501; return e;
};
const capabilityList = (value) => {
  if (!Array.isArray(value) || value.some(x => typeof x !== "string" || !/^[a-z][a-z0-9_.-]{0,63}$/i.test(x))) {
    throw invalidCapabilityResponse();
  }
  return [...new Set(value)];
};

/** Normalize the existing role-directory contract without trusting its catalogue-wide capability list. */
export function capabilitiesFromRoleDirectory(data) {
  if (!Array.isArray(data?.roles) || !Array.isArray(data?.you) || data.you.some(x => typeof x !== "string")) {
    throw invalidCapabilityResponse();
  }
  const active = new Set(data.you);
  const own = data.roles.filter(r => r && typeof r.code === "string" && active.has(r.code));
  if (active.size && own.length !== active.size) throw invalidCapabilityResponse();
  return [...new Set(own.flatMap(r => capabilityList(r.capabilities)))];
}

/** The fallback contract may contain only the current viewer's effective grants for the exact selected space. */
export function capabilitiesFromSelfSpace(data, space) {
  if (!Array.isArray(data?.spaces)) throw invalidCapabilityResponse();
  const selected = data.spaces.find(s => s && s.code === space);
  if (!selected) {
    const e = new Error("This account is no longer a member of the selected school."); e.code = "NOT_A_MEMBER"; e.status = 403; throw e;
  }
  if (!Array.isArray(selected.self_capabilities)) throw capabilityUnavailable();
  return capabilityList(selected.self_capabilities);
}

/** Subject choices from /me/classes are safe only when the server scopes each row to a year and section. */
export function subjectsForAssignedSection(rows, { year, klass, section } = {}) {
  if (!Array.isArray(rows) || !year || !klass || !section) return [];
  const found = rows.filter(x => x && x.year === year && x.class === klass && x.section === section && typeof x.subject === "string");
  return [...new Set(found.map(x => x.subject))].sort().map(code => ({ code, name: code }));
}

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
    // Broad role-directory access remains the preferred source. If it is denied,
    // consume only an additive self_capabilities field on the existing spaces DTO.
    // No capability is inferred or cached in the browser.
    capabilities: async () => {
      try {
        const data = await ctx.api("/api/v8/org/roles", { headers: { "X-HOWDI-Space": space } });
        return { capabilities: capabilitiesFromRoleDirectory(data), source: "role-directory" };
      } catch (e) {
        if (e?.status !== 403) throw e;
      }
      const data = await ctx.api("/api/v8/org/spaces");
      return { capabilities: capabilitiesFromSelfSpace(data, space), source: "self-space" };
    },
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
