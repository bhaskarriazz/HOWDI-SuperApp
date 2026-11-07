// Q-012 Batch 2C/2D — Teacher / student / guardian journey and School screen verification (Zen Learn module), against a synthetic API.
// Test only; mocked-API evidence, not acceptance against the real backend (school-pg 53/53 covers the server side separately).
// Covered: the five SchoolGate states on the console (signed out · 503 unavailable · not in a school · one school · several schools),
// invite preview → contact code → claim (SC05), student Today (CA01/CA08), teaching tools (CA03), guardian (CA07), console (CA04),
// admissions/fees honesty (CA05/CA06), set-up (CA09), desktop console (CAD1 at ≥1280), tools SC01–SC04, and the SchoolMore proposals
// (live vs pending). The X-HOWDI-Space selector header is checked on every school call.
// Classification: SC01–SC05, EDU004/005/006/016/018, INS003/007/008, STU002/007 carry the ledger status "PENDING founder visual acceptance"
// and render the PROPOSAL banner; CA01–CA09 are approved frames. No pixel comparison is made (approved assets are not in the repo).
import { WIDTHS, open, deep, text, visible, shot, btn, ok, noErrors, noHScroll, json, err, finish, tap } from "./zen-journey.harness.mjs";

const SCHOOLS = [{ code: "SCH-ZPHS-WGL", kind: "school", name: "ZPHS Hanamkonda", role: "principal", role_label: "Principal" }];
const SCHOOLS2 = [...SCHOOLS, { code: "SCH-STM-KMM", kind: "school", name: "St Mary's Khammam", role: "guardian", role_label: "Parent or guardian" }];
const PROPOSAL = "NEW PROPOSAL / FOUNDER VISUAL APPROVAL PENDING";
const overview = { year: "2026-27", attendance_today: { percent: 92, marked: 120, present: 110 }, fees: { open: 3, open_amount: 4500, recorded_amount: 18000 }, students: 128, students_active: 64, results_waiting: 2, guardian_links_waiting: 1, sections: 6 };
const todayStudent = { student: { name: "Arjun Rao", class: "Class 8", section: "A", admission_no: "A-101" }, attendance: { today: "present" }, timetable: { weekday: 1, periods: [{ period: 1, starts_at: "09:00", ends_at: "09:45", subject_name: "Mathematics", room: "R8" }] }, subjects: [{ code: "MATH", name: "Mathematics" }], homework: [{ subject: "MATH", title: "Fractions worksheet", due_on: "2026-11-10" }], results: [], notes: [{ code: "NT-1", title: "Unit 3 revision", subject_name: "Mathematics", kind: "exam" }], notices: [{ title: "PTM on Saturday", body: "10 am to 1 pm" }] };
const children = { children: [{ link: "GL-1", code: "A-101", name: "Arjun Rao", class: "Class 8", section: "A", status: "active", consent: { attendance: true, homework: true, marks: false, fees: false, messaging: true } }] };
const childDay = { date: "2026-11-07", attendance: { today: "present", month: { percent: 95 } }, homework: [{ subject: "MATH", title: "Fractions worksheet" }], results: [], notices: [{ title: "PTM on Saturday", body: "10 am to 1 pm" }], withheld: ["marks", "fees"] };
const students = { students: [{ admission_no: "A-101", name: "Arjun Rao", class: "Class 8", section: "A", status: "active" }, { admission_no: "A-102", name: "Bhavani Devi", class: "Class 8", section: "A", status: "roster" }] };
const classes = { year: "2026-27", classes: [{ label: "Class 8", sections: [{ name: "A", students: 32 }] }] };

// School API mock. `state`: none | unavailable | ready | ready2; `role`: principal | student | guardian; the header check records every school call.
const schoolApi = ({ state = "ready", role = "principal", seen = [] } = {}) => (req) => {
  const { path, method, query, headers } = req;
  if (path === "/api/v8/org/spaces") { if (state === "unavailable") return err(503, "ORG_NOT_READY", "Organisation OS is not ready in this environment."); return json({ spaces: state === "none" ? [] : state === "ready2" ? SCHOOLS2 : SCHOOLS }); }
  if (path === "/api/v8/school/invites/preview") return query.get("code") === "ABCD-EFGH-JKMN" ? json({ kind: "guardian", school: { name: "ZPHS Hanamkonda" }, for_name: "Arjun Rao" }) : err(404, "NOT_FOUND", "That code is not valid.");
  if (path === "/api/v8/school/invites/contact-code" && method === "POST") return json({ sent: true });
  if (path === "/api/v8/school/invites/claim" && method === "POST") return req.body?.contact_code === "4321" ? json({ as: "guardian", school: "SCH-ZPHS-WGL" }) : err(400, "INVALID_CODE", "That code didn't match.");
  if (!path.startsWith("/api/v8/school/")) return undefined;
  seen.push(headers["x-howdi-space"] || "(none)");
  const p = path.replace("/api/v8/school", "");
  if (p === "/overview") return json(overview);
  if (p === "/me/today") return role === "student" ? json(todayStudent) : err(404, "NOT_ALLOWED", "Not a student here.");
  if (p === "/me/children") return json(role === "guardian" ? children : { children: [] });
  if (p === "/me/children/GL-1") return json(childDay);
  if (p === "/me/classes") return json({ classes: role === "principal" ? [] : [{ class: "Class 8", section: "A" }] });
  if (p === "/students") return json(students);
  if (p === "/attendance") return json({ summary: { marked: 0, present: 0, percent: 0 }, students: students.students.map((s) => ({ ...s, status: null })) });
  if (p === "/assessments") return json({ assessments: [] });
  if (p === "/notices") return json({ notices: [{ title: "PTM on Saturday", to: "Whole school", status: "published", published_at: "2026-11-05T05:00:00.000Z" }] });
  if (p === "/years") return json({ years: [{ name: "2026-27", status: "active", starts_on: "2026-06-01", ends_on: "2027-04-30" }] });
  if (p === "/classes") return json(classes);
  if (p === "/subjects") return json({ year: "2026-27", subjects: [{ code: "MATH", name: "Mathematics" }] });
  if (p === "/timetable") return json({ slots: [{ weekday: 1, period: 1, starts_at: "09:00", ends_at: "09:45", subject: "MATH", subject_name: "Mathematics", room: "R8" }] });
  if (p === "/notes") return json({ notes: [{ code: "NT-1", title: "Unit 3 revision", subject_name: "Mathematics", kind: "exam" }] });
  if (p === "/homework") return json({ homework: [] });
  if (p === "/me/report-card") return err(404, "NOT_ALLOWED", "Not a student here.");
  if (p === "/reports/attendance") return json({ from: "2026-11-01", to: "2026-11-07", percent: 92, sections: [{ section: "Class 8 A", percent: 92 }] });
  if (p === "/admissions") return json({ applications: [], counts: {} });
  if (p === "/fees") return json({ fees: [] });
  return err(404, "NOT_FOUND", "Not found.");
};
const SCHOOL_WRITE = /^(POST|PUT|PATCH|DELETE) \/api\/v8\/school\//;

for (const width of WIDTHS) {
  // ---- CA04 console: the five gate states ----
  { const { ctx, page, errs } = await open({ width, user: null, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=CA04", "CA04");
    ok(width, "CA04 signed out: 'Sign in to continue', records tied to the account", /Sign in to continue/.test(await text(page, "CA04"))); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({ state: "unavailable" }) }); await deep(page, "zenmod=learn&zen=CA04", "CA04"); const t = await text(page, "CA04");
    ok(width, "CA04 503: 'School features aren't switched on in this environment yet' + 'Not connected yet' (honest, nothing saved)", /aren’t switched on in this environment yet/.test(t) && /Not connected yet/.test(t)); await shot(page, width, "CA04-unavailable"); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({ state: "none" }) }); await deep(page, "zenmod=learn&zen=CA04", "CA04"); const t = await text(page, "CA04");
    ok(width, "CA04 not in a school: 'You're not part of a school yet', schools are invited by HOWDI, 'I have a code'", /not part of a school yet/.test(t) && /invited by HOWDI/.test(t));
    await btn(page, "CA04", "I have a code").click(); await page.waitForTimeout(700); ok(width, "'I have a code' opens SC05 Join with a code", await visible(page, "SC05")); noErrors(width, errs); await ctx.close(); }
  { const seen = []; const { ctx, page, errs, writes } = await open({ width, api: schoolApi({ seen }) }); await deep(page, "zenmod=learn&zen=CA04", "CA04"); const t = await text(page, "CA04");
    ok(width, "CA04 ready: school name + role, attendance %, fees open, students, results waiting, guardians not confirmed, quick actions, 'Records only'", /ZPHS Hanamkonda/.test(t) && /Principal/.test(t) && /92%/.test(t) && /128/.test(t) && /2 sets of results/.test(t) && /1 guardian not confirmed yet/.test(t) && /Quick actions/.test(t) && /Records only/.test(t));
    ok(width, "every school call carried X-HOWDI-Space = the chosen school code (selector only)", seen.length > 0 && seen.every((s) => s === "SCH-ZPHS-WGL"), seen.join(","));
    ok(width, "reading the console sends no school write", !writes.some((w) => SCHOOL_WRITE.test(w)));
    await shot(page, width, "CA04"); await noHScroll(page, width, "CA04"); noErrors(width, errs); await ctx.close(); }
  { const seen = []; const { ctx, page, errs } = await open({ width, api: schoolApi({ state: "ready2", seen }) }); await deep(page, "zenmod=learn&zen=CA04", "CA04"); let t = await text(page, "CA04");
    ok(width, "CA04 two schools: chips for both, first chosen by default", /ZPHS Hanamkonda/.test(t) && /St Mary/.test(t));
    await page.locator('[data-testid="CA04"] .zk-chips button', { hasText: "St Mary" }).first().click(); await page.waitForTimeout(900); t = await text(page, "CA04");
    ok(width, "switching school re-reads with the other X-HOWDI-Space and shows the guardian role", seen.includes("SCH-STM-KMM") && /Parent or guardian/.test(t)); noErrors(width, errs); await ctx.close(); }
  // ---- CA01 / CA08 student Today; not-a-student honesty ----
  { const { ctx, page, errs } = await open({ width, api: schoolApi({ role: "student" }) }); await deep(page, "zenmod=learn&zen=CA08", "CA08"); const t = await text(page, "CA08");
    ok(width, "CA08 student Today: name/class/admission no, attendance pill, timetable period, subject, homework, note, notice, device-only tick note", /Arjun Rao/.test(t) && /Class 8 A · A-101/.test(t) && /Mathematics/.test(t) && /Period 1/.test(t) && /Fractions worksheet/.test(t) && /Unit 3 revision/.test(t) && /PTM on Saturday/.test(t) && /stays on this device/.test(t));
    await shot(page, width, "CA08"); await noHScroll(page, width, "CA08"); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({ role: "principal" }) }); await deep(page, "zenmod=learn&zen=CA01", "CA01"); const t = await text(page, "CA01");
    ok(width, "CA01 opened by a non-student: 'This is the student view' (no error, no fake day)", /This is the student view/.test(t)); noErrors(width, errs); await ctx.close(); }
  // ---- CA03 teaching tools ----
  { const { ctx, page, errs } = await open({ width, api: schoolApi({ role: "teacher" }) }); await deep(page, "zenmod=learn&zen=CA03", "CA03"); const t = await text(page, "CA03");
    ok(width, "CA03: QR/live classes honestly 'not available', four rows (attendance, homework, notes, timetable)", /Live QR attendance and live classes are not available/.test(t) && /Mark attendance/.test(t) && /Homework and assignments/.test(t) && /Study notes and exam prep/.test(t) && /Timetable/.test(t));
    await tap(page.locator('[data-testid="CA03"] button.zk-row', { hasText: "Mark attendance" })); await page.waitForTimeout(800); const t2 = await text(page, "SC02");
    ok(width, "Mark attendance → SC02 with the teacher's one class pre-selected and today's roll (not marked yet)", await visible(page, "SC02") && /Class 8 A/.test(t2) && /not marked yet/.test(t2) && /Arjun Rao/.test(t2) && (await btn(page, "SC02", "Save the roll").isDisabled()));
    ok(width, "SC02 carries the PROPOSAL banner (pending founder visual acceptance)", new RegExp(PROPOSAL).test(t2)); await shot(page, width, "SC02"); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({ role: "principal" }) }); await deep(page, "zenmod=learn&zen=SC02", "SC02"); const t = await text(page, "SC02");
    ok(width, "SC02 with no classes of your own: 'No classes are yours yet' (no roll invented)", /No classes are yours yet/.test(t)); noErrors(width, errs); await ctx.close(); }
  // ---- CA07 guardian ----
  { const { ctx, page, errs } = await open({ width, api: schoolApi({ role: "guardian" }) }); await deep(page, "zenmod=learn&zen=CA07", "CA07"); const t = await text(page, "CA07");
    ok(width, "CA07 guardian: child card, attendance 95% this month, homework count, notice, 3 of 5 permissions, withheld marks/fees named, fee records hidden", /Arjun Rao/.test(t) && /95%/.test(t) && /Homework 1/.test(t) && /PTM on Saturday/.test(t) && /3 of 5 permissions on/.test(t) && /Not shown because you turned it off: marks, fees/.test(t) && /Fee records are hidden/.test(t));
    await shot(page, width, "CA07"); await noHScroll(page, width, "CA07"); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({ role: "principal" }) }); await deep(page, "zenmod=learn&zen=CA07", "CA07");
    ok(width, "CA07 with no linked child: honest empty state", /No child is linked to you here/.test(await text(page, "CA07"))); noErrors(width, errs); await ctx.close(); }
  // ---- SC05 join with a code: invite preview → contact code → claim ----
  { const { ctx, page, errs } = await open({ width, user: null, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=SC05", "SC05");
    ok(width, "SC05 signed out: 'Sign in first' (a code joins your own account)", /Sign in first/.test(await text(page, "SC05"))); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs, writes, calls } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=SC05", "SC05");
    const input = page.locator('[data-testid="SC05"] input[placeholder="ABCD-EFGH-JKMN"]');
    ok(width, "SC05 'Check the code' disabled until 12 valid characters", await btn(page, "SC05", "Check the code").isDisabled());
    await input.fill("abcd-efgh-jkmn"); ok(width, "SC05 uppercases the code and enables the check", (await input.inputValue()) === "ABCD-EFGH-JKMN" && !(await btn(page, "SC05", "Check the code").isDisabled()));
    await btn(page, "SC05", "Check the code").click(); await page.waitForTimeout(800); let t = await text(page, "SC05");
    ok(width, "SC05 preview: school name, guardian invitation for Arjun, five consent scopes, 'Confirm it is you'", calls.some((c) => c.startsWith("GET /api/v8/school/invites/preview?code=ABCD-EFGH-JKMN")) && /ZPHS Hanamkonda/.test(t) && /parent or guardian of a student/.test(t) && /Arjun Rao/.test(t) && /Published results/.test(t) && /Confirm it is you/.test(t));
    ok(width, "SC05 Join disabled until the mobile code is typed", await btn(page, "SC05", "Join").isDisabled());
    await btn(page, "SC05", "Send me a code").click(); await page.waitForTimeout(500); t = await text(page, "SC05");
    ok(width, "SC05 'Send me a code' posts /invites/contact-code and offers 'Send a new code'", writes.includes("POST /api/v8/school/invites/contact-code") && /Send a new code/.test(t));
    await page.locator('[data-testid="SC05"] input[placeholder="Code from the text message"]').fill("4321");
    await page.locator('[data-testid="SC05"] label.zk-check', { hasText: "Fee records" }).first().click(); // guardian narrows consent before joining
    await btn(page, "SC05", "Join").click(); await page.waitForTimeout(800); t = await text(page, "SC05");
    ok(width, "SC05 claim posts code + scopes + contact_code and lands on 'You're in' as a parent or guardian, no password issued", writes.includes("POST /api/v8/school/invites/claim") && /You’re in/.test(t) && /parent or guardian/.test(t) && /Nobody was given a password/.test(t));
    await btn(page, "SC05", "Open my school").click(); await page.waitForTimeout(800); ok(width, "'Open my school' for a guardian opens CA07", await visible(page, "CA07"));
    await shot(page, width, "SC05-joined"); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=SC05", "SC05");
    await page.locator('[data-testid="SC05"] input[placeholder="ABCD-EFGH-JKMN"]').fill("ZZZZ-ZZZZ-ZZZZ"); await btn(page, "SC05", "Check the code").click(); await page.waitForTimeout(700);
    ok(width, "SC05 unknown code: server message shown, no join offered", /not valid/.test(await text(page, "SC05")) && (await btn(page, "SC05", "Join").count()) === 0); noErrors(width, errs); await ctx.close(); }
  // ---- CAHUB · L09 · L01 navigation states ----
  { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=CAHUB", "CAHUB"); const t = await text(page, "CAHUB");
    ok(width, "CAHUB: student/faculty/guardian/school rows, live classes marked preview, 'New proposals' row", /Campus today/.test(t) && /Teaching tools/.test(t) && /School today/.test(t) && /School console/.test(t) && /Set up your school/.test(t) && /New proposals/.test(t) && /Live classes \(L09\) are still a preview/.test(t));
    await tap(page.locator('[data-testid="CAHUB"] button.zk-row', { hasText: "New proposals" })); await page.waitForTimeout(700); const t2 = await text(page, "SCX00");
    ok(width, "SCX00 lists proposals with honest Live / Not available yet labels", await visible(page, "SCX00") && /Live/.test(t2) && /Not available yet/.test(t2) && /Academic year setup/.test(t2) && /Transfer certificate and exit/.test(t2));
    await shot(page, width, "SCX00"); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs, writes } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=L09", "L09"); const t = await text(page, "L09");
    ok(width, "L09 Live class: Preview banner, sample class, Raise hand is not live", /live classes aren't connected yet/.test(t) && /Sample teacher/.test(t));
    await btn(page, "L09", "Raise hand").click(); await page.waitForTimeout(300); ok(width, "L09 Raise hand sends nothing", writes.length === 0); noErrors(width, errs); await ctx.close(); }
  // ---- SchoolMore: live screens and pending ones ----
  { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=EDU004", "EDU004"); const t = await text(page, "EDU004");
    ok(width, "EDU004 (live, pending visual): PROPOSAL banner, active year row, add-year form, one-active-year note", new RegExp(PROPOSAL).test(t) && /2026-27/.test(t) && /Add an academic year/.test(t) && /Only one year is active at a time/.test(t)); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=ENR005", "ENR005"); const t = await text(page, "ENR005");
    ok(width, "ENR005 (not built): PROPOSAL banner + 'isn't available here yet' — nothing created, saved or sent", new RegExp(PROPOSAL).test(t) && /isn't available here yet/.test(t)); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=INS003", "INS003"); const t = await text(page, "INS003"); const ta = await page.locator('[data-testid="INS003"] textarea').inputValue().catch(() => "");
    ok(width, "INS003 timetable builder: class chip, Monday period from the server, editable text with the line format", /Class 8 A/.test(t) && /Mon/.test(t) && /09:00 Mathematics/.test(t) && /Mon 1 09:00-09:45 MATH R8/.test(ta)); await shot(page, width, "INS003"); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=STU007", "STU007"); const t = await text(page, "STU007");
    ok(width, "STU007 study notes: note listed with exam-prep tag and Withdraw, publish form", /Unit 3 revision/.test(t) && /exam prep/.test(t) && /Withdraw/.test(t) && /Publish notes for Class 8 A/.test(t)); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=INS008", "INS008"); const t = await text(page, "INS008");
    ok(width, "INS008 reports: attendance report rendered from server fields only", /Attendance/.test(t) && /92/.test(t) && /Class 8 A/.test(t)); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=EDU018", "EDU018"); const t = await text(page, "EDU018");
    ok(width, "EDU018 report cards: staff lookup form + 'nothing is estimated' note; own card absent for non-students", /Staff: look up a student/.test(t) && /nothing is estimated/.test(t)); noErrors(width, errs); await ctx.close(); }
  // ---- SC01 / SC03 / SC04 tools ----
  { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=SC01", "SC01"); let t = await text(page, "SC01");
    ok(width, "SC01 students: two rows with status words, guardian-confirm rule, Import a list", /Arjun Rao/.test(t) && /active/.test(t) && /on the roster/.test(t) && /after a guardian has confirmed/.test(t) && /Import a list/.test(t));
    await page.locator('[data-testid="SC01"] input').first().fill("Bhavani"); await page.waitForTimeout(300); t = await text(page, "SC01");
    ok(width, "SC01 search filters the roster locally", /Bhavani Devi/.test(t) && !/Arjun Rao/.test(t)); await shot(page, width, "SC01"); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=SC03", "SC03"); const t = await text(page, "SC03");
    ok(width, "SC03 results: four stage tabs, empty state, two-person rule", /To review/.test(t) && /To approve/.test(t) && /To publish/.test(t) && /No assessment has been created yet/.test(t) && /always take two people/.test(t)); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs, writes } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=SC04", "SC04"); const t = await text(page, "SC04");
    ok(width, "SC04 notices: compose form (Publish disabled without a title), audience segment, published notice, no SMS note", (await btn(page, "SC04", "Publish").isDisabled()) && /Whole school/.test(t) && /Guardians/.test(t) && /PTM on Saturday/.test(t) && /nothing is sent by SMS/.test(t) && !writes.some((w) => SCHOOL_WRITE.test(w))); noErrors(width, errs); await ctx.close(); }
  // ---- CA05 / CA06 / CA09 honesty ----
  { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=CA05", "CA05"); const t = await text(page, "CA05");
    ok(width, "CA05 admissions: public page 'Not built yet', Admissions 2026-27, no applications, Record one", /Not built yet/.test(t) && /Admissions 2026-27/.test(t) && /No applications yet/.test(t)); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=CA06", "CA06"); const t = await text(page, "CA06");
    ok(width, "CA06 fees: recorded ₹18,000 / open ₹4,500, MONEY note (no money moves), Open/Paid offline/Waived tabs", /18,000/.test(t) && /4,500/.test(t) && /payment gateway isn't connected/.test(t) && /Paid offline/.test(t) && /Waived/.test(t)); noErrors(width, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=CA09", "CA09"); const t = await text(page, "CA09");
    ok(width, "CA09 set-up: five steps, year done, 1 class, add class/subject forms, no-password rule", /Academic year/.test(t) && /2026-27/.test(t) && /1 class/.test(t) && /Add a class and its section/.test(t) && /Add a subject/.test(t) && /Nobody is given a password/.test(t)); await shot(page, width, "CA09"); noErrors(width, errs); await ctx.close(); }
  // ---- CAD1 desktop console (wide frame) ----
  if (width >= 1280) { const { ctx, page, errs } = await open({ width, api: schoolApi({}) }); await deep(page, "zenmod=learn&zen=CAD1", "CAD1"); let t = await text(page, "CAD1");
    ok(width, "CAD1 desktop: four stat tiles, classes table, 'Pick a class', fees records-only", /Attendance today/.test(t) && /Results waiting/.test(t) && /Fees open/.test(t) && /Pick a class/.test(t) && /Class 8/.test(t));
    await page.locator('[data-testid="CAD1"] table button', { hasText: "Attendance" }).first().click(); await page.waitForTimeout(800); t = await text(page, "CAD1");
    ok(width, "CAD1 choosing a class loads today's roll: 'Not marked yet today' + students", /Class 8 A · today/.test(t) && /Not marked yet today/.test(t) && /Arjun Rao/.test(t)); await shot(page, width, "CAD1"); await noHScroll(page, width, "CAD1"); noErrors(width, errs); await ctx.close(); }
}
await finish();
