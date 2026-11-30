import { F1_PRODUCTS, makeSyntheticVendorOrders } from "./commerceDemo.mjs";

/* This adapter never calls fetch. It returns fictional DTO fixtures for an
 * explicit endpoint allowlist. Only the School rehearsal endpoints below may
 * update the shared, in-memory Founder demo store; all other mutations are
 * refused before dispatch. None of this is backend or account persistence. */
const err = (message, code, status) => Object.assign(new Error(message), { code, status, requestAttempted: false, sent: false });
const clone = value => JSON.parse(JSON.stringify(value));
const emptySection = Object.freeze({ state: "empty", items: [] });
const HOME_SECTIONS = Object.freeze(Object.fromEntries([
  "forYou", "worksRecommendations", "learnRecommendations", "continueYourJourney", "dailyQuote", "recommendedCreators", "trendingArticles",
].map((key) => [key, emptySection])));

const SCHOOL_ROLES = new Set(["student", "guardian", "school-admin", "school-teacher"]);
const GUARDIAN_CONSENT = Object.freeze({ attendance: true, homework: true, marks: true, fees: true, messaging: false });
const SCHOOL_MEMBERS = [
  { name: "Asha Demo", admission_no: "SYNTH-STU-001", status: "present" },
  { name: "Nikhil Sample", admission_no: "SYNTH-STU-002", status: "present" },
  { name: "Riya Fiction", admission_no: "SYNTH-STU-003", status: "absent" },
];

export function createFounderDemoStore() {
  return {
    school: {
      homework: [{ code: "HW-DEMO01", class: "7", section: "B", subject: "MATH", subject_name: "Mathematics", title: "One-step equations", details: "Solve the sample practice set.", due_on: "2026-12-05", status: "published" }],
      submissions: {},
      attendance: clone(SCHOOL_MEMBERS),
      timetable: [
        { weekday: 1, period: 1, starts_at: "09:00", ends_at: "09:45", subject: "MATH", subject_name: "Mathematics", room: "Room B2" },
        { weekday: 1, period: 2, starts_at: "10:00", ends_at: "10:45", subject: "SCI", subject_name: "Science", room: "Room B2" },
        { weekday: 2, period: 1, starts_at: "09:00", ends_at: "09:45", subject: "ENG", subject_name: "English", room: "Room B2" },
        { weekday: 6, period: 1, starts_at: "09:00", ends_at: "09:45", subject: "MATH", subject_name: "Mathematics", room: "Room B2" },
      ],
      subjects: [{ code: "MATH", name: "Mathematics" }, { code: "SCI", name: "Science" }, { code: "ENG", name: "English" }],
      notices: [{ title: "Fictional school notice", body: "This example is synthetic and visible only in the local walkthrough.", audience: "school", status: "published", synthetic: true }],
      assessments: [{ code: "AS-DEMO01", class: "7", section: "B", subject: "Mathematics", name: "Unit check · sample result", max_marks: 20, state: "published", synthetic: true }],
    },
  };
}

function schoolToday(store) {
  const student = { name: "Asha Demo", class: "7", section: "B", admission_no: "SYNTH-STU-001" };
  const status = store.school.attendance.find(row => row.admission_no === student.admission_no)?.status || "present";
  const weekday = new Date().getDay();
  return {
    student,
    attendance: { today: status, month: { percent: 94 } },
    timetable: { weekday, periods: store.school.timetable.filter(row => row.weekday === weekday).map(row => ({ ...row, subject_name: row.subject_name || store.school.subjects.find(s => s.code === row.subject)?.name || row.subject })) },
    subjects: clone(store.school.subjects),
    homework: store.school.homework.filter(item => item.status !== "withdrawn").map(item => ({ ...item, submission: store.school.submissions[item.code]?.status || null })),
    results: [{ subject: "Mathematics", name: "Unit assessment · synthetic", score: 18, max_marks: 20, state: "published" }],
    notes: [{ code: "NOTE-DEMO01", title: "Revision notes", subject_name: "Mathematics", body: "Synthetic notes for the founder walkthrough.", kind: "exam" }],
    notices: store.school.notices.filter(item => item.status === "published").map(({ title, body }) => ({ title, body })),
    synthetic: true,
  };
}

function deniedWrite() { throw err("This Founder fixture does not allow this write. No request was sent or saved.", "DEMO_READ_ONLY", 503); }
function teacherOrPrincipal(role) { return role === "school-admin" || role === "school-teacher"; }
function deniedRead() { throw err("This fictional role does not have access to this School record.", "NOT_ALLOWED", 403); }

export function createFounderFixtureApi({ demoRole = "", onCall = () => {}, store = createFounderDemoStore() } = {}) {
  return async function founderDemoApi(path, options = {}) {
    const method = String(options.method || "GET").toUpperCase();
    onCall({ path: String(path), method });
    const [p, query = ""] = String(path).split("?");
    const params = new URLSearchParams(query);
    const input = options.body || {};
    if (!new Set(["GET", "HEAD", "OPTIONS"]).has(method)) {
      if (!p.startsWith("/api/v8/school/") || method !== "POST") return deniedWrite();
      if (demoRole === "student" && /^\/api\/v8\/school\/homework\/HW-[A-Z0-9]+\/submit$/.test(p)) {
        const code = p.split("/").at(-2);
        const homework = store.school.homework.find(item => item.code === code);
        if (!homework) throw err("No matching fictional assignment is available in this demo.", "HOMEWORK_NOT_FOUND", 404);
        if (!String(input.body || "").trim()) throw err("Add an answer before submitting this demo assignment.", "INVALID_INPUT", 400);
        const prior = store.school.submissions[code];
        if (prior?.status === "reviewed") throw err("This synthetic assignment has already been reviewed.", "HOMEWORK_FINAL", 409);
        store.school.submissions[code] = { status: "submitted", body: String(input.body).trim(), synthetic: true };
        return { status: "submitted", late: false, resubmitted: Boolean(prior), synthetic: true, saved: false };
      }
      if (!teacherOrPrincipal(demoRole)) return deniedWrite();
      if (p === "/api/v8/school/attendance") {
        if (!Array.isArray(input.marks) || !input.marks.length) throw err("Mark at least one fictional student before saving this local rehearsal.", "INVALID_INPUT", 400);
        const unknown = [];
        for (const mark of input.marks) {
          const row = store.school.attendance.find(item => item.admission_no === mark.student);
          if (!row || !["present", "absent"].includes(mark.status)) { unknown.push(mark.student); continue; }
          row.status = mark.status;
        }
        return { saved: input.marks.length - unknown.length, unknown, synthetic: true, savedToBackend: false };
      }
      if (p === "/api/v8/school/homework") {
        const code = `HW-DEMO${String(store.school.homework.length + 1).padStart(2, "0")}`;
        store.school.homework.unshift({ ...input, code, subject_name: store.school.subjects.find(row => row.code === input.subject)?.name || input.subject, status: "published", synthetic: true });
        return { code, status: "published", synthetic: true, savedToBackend: false };
      }
      if (p === "/api/v8/school/timetable") {
        if (demoRole !== "school-admin") return deniedWrite();
        store.school.timetable = clone(input.slots || []);
        return { periods: store.school.timetable.length, synthetic: true, savedToBackend: false };
      }
      if (p === "/api/v8/school/notices") {
        if (input.publish !== false && demoRole !== "school-admin") return deniedWrite();
        if (String(input.title || "").trim().length < 2) throw err("Enter a notice title before saving this local rehearsal.", "INVALID_INPUT", 400);
        const status = input.publish === false ? "draft" : "published";
        store.school.notices.unshift({ title: input.title, body: input.body || "", audience: input.audience || "school", status, synthetic: true });
        return { title: input.title, status, synthetic: true, savedToBackend: false };
      }
      return deniedWrite();
    }
    if (!new Set(["GET", "HEAD", "OPTIONS"]).has(method)) return deniedWrite();
    if (p === "/api/connect/home") return { status: "success", sections: HOME_SECTIONS };
    if (p === "/api/vendor/me") return { vendor: { businessName: demoRole === "seller" ? "Fictional HOWDI Test Store" : "Fictional HOWDI Store", storeStatus: demoRole === "seller" ? "test-active" : "pending_verification", status: demoRole === "seller" ? "test-active" : "pending_verification", synthetic: true } };
    if (p === "/api/vendor/orders") return { orders: demoRole === "seller" ? makeSyntheticVendorOrders().filter(order => order.items[0].status !== "RETURN_REQUESTED") : [] };
    if (p === "/api/vendor/products") return { products: demoRole === "seller" ? F1_PRODUCTS.map((product, index) => ({
      id: index + 1,
      sku: product.sku,
      name: product.name,
      description: product.description,
      category: product.category,
      subcategory: product.category,
      price: product.unitPricePaise / 100,
      mrp: product.unitPricePaise / 100,
      stock: product.stock,
      lowStockThreshold: product.lowStockThreshold,
      status: product.status,
      imageUrls: [],
      variantOptions: { colors: [], sizes: [] },
      synthetic: true,
    })) : [] };
    if (p === "/api/v8/rides/config") return { zone: "Preview only", classes: [], preview: true, production_gate: "CLOSED", modes: [] };
    if (p === "/api/v8/rides") return { rides: [], applications: [], offers: [] };
    if (p === "/api/v8/rides/activity") return { rides: [], syntheticRequests: [] };
    if (p === "/api/v8/works/worker/me") return { worker: null };
    if (p === "/api/v8/learn/teach") return { items: [] };
    if (p === "/api/v8/learn/teach/doubts") return { doubts: [] };
    if (p === "/api/v8/learn/teach/batches") return { batches: [] };
    if (p === "/api/v8/org/spaces") {
      if (SCHOOL_ROLES.has(demoRole)) {
        return { spaces: [{ code: "SYNTH-SCHOOL", name: "Fictional school workspace", kind: "school", role: "demo-only", role_label: "Synthetic role — not an access grant" }] };
      }
      if (["startup", "org-owner", "employee", "institute", "hospitality", "grocery", "pharmacy", "showroom"].includes(demoRole)) {
        const kind = demoRole === "institute" || demoRole === "school-admin" ? "school" : demoRole === "startup" ? "startup" : "other";
        return { spaces: [{ code: "DEMO-ORG", name: "Fictional organization workspace", kind, role: "demo-only", role_label: "Synthetic role — not an access grant" }] };
      }
      return { spaces: [] };
    }
    if (SCHOOL_ROLES.has(demoRole) && p === "/api/v8/org/roles") {
      if (demoRole === "school-admin") {
        const role = { code: "principal", label: "Principal · synthetic demo", capabilities: ["school.structure", "attendance.mark", "homework.set", "notice.draft", "notice.publish"] };
        return { roles: [role], you: [role.code], synthetic: true };
      }
      if (demoRole === "school-teacher") {
        const role = { code: "teacher", label: "Teacher · synthetic demo", capabilities: ["attendance.mark", "homework.set", "notice.draft"] };
        return { roles: [role], you: [role.code], synthetic: true };
      }
      return { roles: [], you: [], synthetic: true };
    }
    if (p === "/api/v8/school/overview") {
      if (demoRole !== "school-admin") return deniedRead();
      return { year: "2026–27 · DEMO", attendance_today: { percent: 94, marked: 96, present: 90 }, fees: { open: 14, open_amount: 46200, recorded_amount: 182000 }, students: 128, students_active: 116, sections: 8, results_waiting: 2, guardian_links_waiting: 3, staff: 14, synthetic: true };
    }
    if (p === "/api/v8/school/me/today") return demoRole === "student" ? schoolToday(store) : deniedRead();
    if (p === "/api/v8/school/me/classes") return teacherOrPrincipal(demoRole) ? { classes: [{ class: "7", section: "B" }], year: "2026–27 · DEMO", synthetic: true } : deniedRead();
    if (p === "/api/v8/school/classes") return teacherOrPrincipal(demoRole) ? { year: "2026–27 · DEMO", classes: [{ label: "7", sections: [{ name: "B", students: 3 }] }, { label: "8", sections: [{ name: "A", students: 2 }] }], synthetic: true } : deniedRead();
    if (p === "/api/v8/school/subjects") return teacherOrPrincipal(demoRole) ? { year: "2026–27 · DEMO", subjects: clone(store.school.subjects), synthetic: true } : deniedRead();
    if (p === "/api/v8/school/attendance") {
      if (!teacherOrPrincipal(demoRole)) return deniedRead();
      const students = clone(store.school.attendance);
      const present = students.filter(row => row.status === "present").length;
      return { summary: { marked: students.length, present, percent: Math.round((present / Math.max(1, students.length)) * 100) }, students, synthetic: true };
    }
    if (p === "/api/v8/school/timetable") return teacherOrPrincipal(demoRole) ? { slots: clone(store.school.timetable), periods: store.school.timetable.length, synthetic: true } : deniedRead();
    if (p === "/api/v8/school/homework") return teacherOrPrincipal(demoRole) ? { year: "2026–27 · DEMO", class: params.get("class") || "7", section: params.get("section") || "B", homework: clone(store.school.homework), synthetic: true } : deniedRead();
    if (p === "/api/v8/school/notices") {
      if (!teacherOrPrincipal(demoRole)) return deniedRead();
      const status = params.get("status");
      return { notices: clone(store.school.notices.filter(item => !status || item.status === status)), synthetic: true };
    }
    if (p === "/api/v8/school/assessments") return teacherOrPrincipal(demoRole) ? { assessments: clone(store.school.assessments), synthetic: true } : deniedRead();
    if (p === "/api/v8/school/assessments/AS-DEMO01/marks") {
      if (!teacherOrPrincipal(demoRole)) return deniedRead();
      return { code: "AS-DEMO01", max_marks: 20, marks: [{ name: "Asha Demo", admission_no: "SYNTH-STU-001", score: 18 }, { name: "Nikhil Sample", admission_no: "SYNTH-STU-002", score: 16 }], synthetic: true };
    }
    if (p === "/api/v8/school/homework/HW-DEMO01/submissions") {
      if (!teacherOrPrincipal(demoRole)) return deniedRead();
      const submission = store.school.submissions["HW-DEMO01"];
      return { title: "One-step equations", submitted: submission ? 1 : 0, students: 3, submissions: submission ? [{ name: "Asha Demo", admission_no: "SYNTH-STU-001", status: submission.status, synthetic: true }] : [], synthetic: true };
    }
    if (p === "/api/v8/school/me/children") return demoRole === "guardian" ? { children: [{ link: "CHILD-DEMO01", name: "Asha Demo", class: "7", section: "B", status: "active", consent: clone(GUARDIAN_CONSENT), synthetic: true }] } : deniedRead();
    if (p === "/api/v8/school/me/children/CHILD-DEMO01") return demoRole === "guardian" ? {
      date: new Date().toISOString().slice(0, 10),
      attendance: { today: [{ status: "present" }], month: { percent: 94 } },
      homework: schoolToday(store).homework.filter(item => GUARDIAN_CONSENT.homework),
      results: GUARDIAN_CONSENT.marks ? schoolToday(store).results : [],
      notices: schoolToday(store).notices,
      fees: GUARDIAN_CONSENT.fees ? { items: [{ code: "FEE-DEMO01", term: "TEST-ONLY · Term 1", amount: 12000, status: "issued", synthetic: true }] } : null,
      withheld: Object.entries(GUARDIAN_CONSENT).filter(([, allowed]) => !allowed).map(([scope]) => scope),
      synthetic: true,
    } : deniedRead();
    if (p === "/api/v8/school/me/children/CHILD-DEMO01/report-card") return demoRole === "guardian" ? { student: "Asha Demo", results: schoolToday(store).results, synthetic: true } : deniedRead();
    if (p === "/api/v8/school/me/report-card") return demoRole === "student" ? { student: "Asha Demo", results: schoolToday(store).results, synthetic: true } : deniedRead();
    if (p === "/api/v8/org/members") return { members: [] };
    if (p === "/api/v8/org/audit") return { events: [] };
    throw err("This mounted source screen needs an API contract outside the Founder fixture allowlist. No request was sent.", "DEMO_API_UNAVAILABLE", 503);
  };
}

export const founderDemoPolicy = Object.freeze({
  networkFetch: false,
  reads: "Explicit allowlist only; all fixture values are fictional.",
  writes: "Only allowlisted School POST rehearsal actions mutate in-memory demo state; they never reach the backend or persist. All other mutations are rejected before dispatch.",
  authentication: "No login, logout, role grant or session token is created.",
  money: "No checkout, COD collection, ledger, payment, refund, payout or settlement endpoint is called.",
});
