// Browser check for the School OS screens (CA04–CA09, CAD1, SC01–SC05) against a BUILT app with the school API mocked.
//   BUILD_DIR=<vite build output> SHOTS=<dir> PLAYWRIGHT=<playwright/index.mjs> WIDTHS=390,768,1280,1440 node school-ui.mjs
// The mock answers exactly what backend/school returns (shapes copied from docs/school/API-CONTRACT.md), so this checks the
// screens, not the server: the server has its own 38-test suite on a real PostgreSQL.
import { serve, launch, openApp, openZen, shot, legacyVisible, zenOnScreen, tests } from "./zlib.mjs";

const OUT = process.env.BUILD_DIR || "dist";
const SHOTS = process.env.SHOTS || "test-results/school";
const WIDTHS = (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number);

const SPACE = "ORG-SRIVID";
const overview = {
  status: "success", space: SPACE, year: "2027-28", date: "2026-10-20", students: 412, students_active: 389, staff: 34, sections: 14,
  attendance_today: { marked: 401, present: 377, percent: 94 }, notices_draft: 1, results_waiting: 2, guardian_links_waiting: 5,
  fees: { open: 23, open_amount: 420000, recorded_amount: 1725000, collection: "not_connected" },
};
const api = ({ path, method, query }) => {
  if (path === "/api/v8/org/spaces") return { json: { status: "success", spaces: [{ code: SPACE, kind: "school", name: "Sri Vidya Model School (example)", role: "owner", role_label: "Correspondent" }] } };
  if (path === "/api/v8/school/overview") return { json: overview };
  if (path === "/api/v8/school/years") return { json: { status: "success", years: [{ name: "2027-28", starts_on: "2027-06-01", ends_on: "2028-04-30", status: "active" }] } };
  if (path === "/api/v8/school/classes") return { json: { status: "success", year: "2027-28", classes: [
    { label: "Class 8", sort_order: 8, sections: [{ name: "A", students: 42 }, { name: "B", students: 40 }] },
    { label: "Class 9", sort_order: 9, sections: [{ name: "A", students: 38 }] }] } };
  if (path === "/api/v8/school/students") return { json: { status: "success", next_cursor: null, students: [
    { admission_no: "A-101", name: "Student One (example)", class: "Class 8", section: "A", status: "active" },
    { admission_no: "A-102", name: "Student Two (example)", class: "Class 8", section: "A", status: "roster" }] } };
  if (/^\/api\/v8\/school\/students\/[^/]+$/.test(path)) return { json: { status: "success", admission_no: "A-101", name: "Student One (example)", class: "Class 8", section: "A", status: "active",
    guardians: [{ code: "GRD-AAA234", name: "Guardian One (example)", relation: "mother", status: "active" }] } };
  if (path === "/api/v8/school/fees") {
    const st = query.get("status");
    return { json: { status: "success", collection: "Records only — the payment gateway is not connected, so no money moves in HOWDI.", next_cursor: null,
      fees: st === "issued" ? [{ code: "FEE-AAA234", student: "A-101", name: "Student One (example)", term: "Term 2", amount: 12500, status: "issued", due_on: "2026-10-31" }] : [] } };
  }
  if (path === "/api/v8/school/me/children") return { json: { status: "success", consent_text_version: "2026-10-20", scopes: ["attendance", "homework", "marks", "fees", "messaging"],
    children: [{ link: "GRD-AAA234", relation: "mother", admission_no: "A-101", name: "Student One (example)", class: "Class 8", section: "A", status: "active",
      consent: { attendance: true, homework: true, marks: true, fees: true, messaging: false } }] } };
  if (/^\/api\/v8\/school\/me\/children\/GRD-/.test(path)) return { json: { status: "success", child: { admission_no: "A-101", name: "Student One (example)", class: "Class 8", section: "A" },
    consent: { attendance: true, homework: true, marks: true, fees: true, messaging: false }, date: "2026-10-20", withheld: [],
    attendance: { today: [{ period: 0, status: "present" }], month: { marked: 18, present: 17, percent: 94 } },
    homework: [{ title: "Exercise 4.2", details: "Sums 1 to 10", due_on: "2026-10-21", subject: "MATH", subject_name: "Mathematics" }],
    results: [{ subject: "MATH", name: "Unit test 1", score: 22, max_marks: 25, published_at: "2026-10-19T10:00:00.000Z" }],
    fees: { items: [{ code: "FEE-AAA234", term: "Term 2", amount: 12500, status: "issued", due_on: "2026-10-31" }], collection: "Records only — the payment gateway is not connected, so no money moves in HOWDI." },
    notices: [{ audience: "section", to: "Class 8 A", title: "PTM on Saturday", body: "10 am to 1 pm", status: "published", published_at: "2026-10-19T04:00:00.000Z" }],
    subjects: [{ code: "MATH", name: "Mathematics" }, { code: "SCI", name: "Science" }] } };
  if (path === "/api/v8/school/me/today") return { json: { status: "success", student: { admission_no: "A-101", name: "Student One (example)", class: "Class 8", section: "A" },
    date: "2026-10-20", withheld: [], attendance: { today: [{ period: 0, status: "present" }], month: { marked: 18, present: 17, percent: 94 } },
    homework: [{ title: "Exercise 4.2", details: "", due_on: "2026-10-21", subject: "MATH", subject_name: "Mathematics" }],
    results: [{ subject: "MATH", name: "Unit test 1", score: 22, max_marks: 25, published_at: "2026-10-19T10:00:00.000Z" }],
    notices: [{ audience: "school", to: "school", title: "Dussehra holidays", body: "20 to 24 October", status: "published", published_at: "2026-10-18T04:00:00.000Z" }],
    subjects: [{ code: "MATH", name: "Mathematics" }, { code: "SCI", name: "Science" }] } };
  if (path === "/api/v8/school/me/classes") return { json: { status: "success", classes: [{ class: "Class 8", section: "A", year: "2027-28", is_class_teacher: true, students: 42 }], subjects: [{ class: "Class 8", section: "A", subject: "MATH" }] } };
  if (path === "/api/v8/school/attendance") return { json: { status: "success", year: "2027-28", class: "Class 8", section: "A", date: "2026-10-20", period: 0,
    summary: { students: 2, marked: 1, present: 1, percent: 100 },
    students: [{ admission_no: "A-101", name: "Student One (example)", status: "present" }, { admission_no: "A-102", name: "Student Two (example)", status: null }] } };
  if (path === "/api/v8/school/assessments") return { json: { status: "success", next_cursor: null, assessments: [
    { code: "ASM-AAA234", class: "Class 8", section: "A", subject: "MATH", name: "Unit test 1", max_marks: 25, state: "submitted", published_at: null }] } };
  if (/^\/api\/v8\/school\/assessments\/.+\/marks$/.test(path) && method === "GET") return { json: { status: "success", code: "ASM-AAA234", name: "Unit test 1", max_marks: 25, state: "submitted",
    marks: [{ admission_no: "A-101", name: "Student One (example)", score: 22, version: 1 }] } };
  if (path === "/api/v8/school/notices") return { json: { status: "success", notices: [
    { audience: "school", to: "school", title: "Dussehra holidays", body: "20 to 24 October", status: "published", published_at: "2026-10-18T04:00:00.000Z" },
    { audience: "section", to: "Class 8 A", title: "Science fair", body: "Next Friday", status: "draft", published_at: null }] } };
  if (path === "/api/v8/school/admissions") return { json: { status: "success", next_cursor: null, counts: { submitted: 1, enrolled: 1 }, applications: [
    { code: "ADM-AAA234", year: "2027-28", applicant_name: "Applicant Child (example)", class: "Class 6", guardian_name: "Applicant Parent (example)", guardian_relation: "mother", contact_hint: "•••••99", note: "", state: "submitted", admission_no: null, created_at: "2026-10-18T04:00:00.000Z", updated_at: "2026-10-18T04:00:00.000Z" },
    { code: "ADM-AAA235", year: "2027-28", applicant_name: "Enrolled Child (example)", class: "Class 8", guardian_name: "Enrolled Parent (example)", guardian_relation: "father", contact_hint: "•••••12", note: "", state: "enrolled", admission_no: "A-201", created_at: "2026-10-10T04:00:00.000Z", updated_at: "2026-10-19T04:00:00.000Z" }] } };
  if (path === "/api/v8/school/invites/preview") return { json: { status: "success", kind: "guardian", for_name: "Guardian One (example)", role: null,
    school: { code: SPACE, name: "Sri Vidya Model School (example)" }, expires_at: "2026-10-27T00:00:00.000Z" } };
  return undefined;
};

const text = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));

const run = async () => {
  const t = tests("School OS screens");
  const srv = await serve(OUT, 0);
  const browser = await launch();
  try {
    for (const width of WIDTHS) {
      t.at(String(width));
      const { page, errs, writes, ctx } = await openApp(browser, srv.url, { width, api });
      const screens = [
        ["CA04", /Sri Vidya Model School|Attendance|Students/i, "console"],
        ["CA05", /Admissions|Applicant Child/i, "admissions"],
        ["CA06", /Records only|payment gateway/i, "fees"],
        ["CA07", /School today|Student One/i, "guardian"],
        ["CA08", /Today|Homework/i, "student"],
        ["CA09", /Set up your school|Academic year/i, "setup"],
        ["CAD1", /SCHOOL CONSOLE|Classes/i, "desktop"],
        ["SC01", /Students|Import a list/i, "students"],
        ["SC02", /Attendance|Class 8/i, "attendance"],
        ["SC03", /Results|Unit test 1/i, "results"],
        ["SC04", /Notices|Publish/i, "notices"],
        ["SC05", /Join with a code|code/i, "join"],
      ];
      for (const [id, expect, name] of screens) {
        await openZen(page, "learn", id);
        const on = await zenOnScreen(page);
        t.ok(`${id} is on screen`, on.includes(`learn:${id}`), on.join(","));
        const body = await text(page);
        t.ok(`${id} shows its own content`, expect.test(body), body.slice(0, 140));
        const stale = body.match(/Sri Sai High School|Mr\. Rao|Ms\. Kavitha|₹18,40,000/);
        t.ok(`${id} has no leftover sample data`, !stale, stale ? `found "${stale[0]}"` : "");
        const legacy = await legacyVisible(page);
        t.ok(`${id} shows no old screen`, legacy.length === 0, legacy.join(","));
        await shot(page, `${SHOTS}/${id}-${name}-${width}.png`);
      }
      // the money rule, in the words a person reads
      await openZen(page, "learn", "CA06");
      const fees = await text(page);
      t.ok("fees say plainly that no money moves", /no money moves|payment gateway/i.test(fees), fees.slice(0, 160));
      t.ok("fees offer no way to pay", !/\bPay now\b|\bCollect\b/i.test(fees), fees.slice(0, 160));
      // the new screens carry the proposal label
      await openZen(page, "learn", "SC01");
      t.ok("new screens are labelled as proposals", /NEW PROPOSAL/i.test(await text(page)));
      t.ok("no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
      const mine = writes.filter((w) => !/\/api\/connect\/presence|\/api\/profile\/me\/settings/.test(w)); // app-level pings, not the school screens
      t.ok("no unexpected writes", mine.length === 0, mine.join(","));
      await ctx.close();
    }
  } finally { await browser.close(); await srv.close(); }
  process.exit(await t.done() ? 1 : 0);
};
run().catch((e) => { console.error(e); process.exit(1); });
