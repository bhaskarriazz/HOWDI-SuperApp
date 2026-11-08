// Q-012 Organisation verification, Priority 1 — Employee workspace and HR screens against a synthetic, capability-aware API (BROWSER-MOCK).
// Rows: EMP006 My shifts · EMP007 My tasks · EMP011 Policies & acknowledgements · EMP012 My documents · HRM002 Job requisition · HRM005 Applicant
// tracking · HRM006 Interview scheduling · HRM007 Offer management · HRM008 Employee onboarding · HRM010 Shift roster · HRM013 Performance review ·
// HRM014 Exit requests (no settlement).  Plan of record: docs/handover/q012-b2-correction/HOWDI-ORG-VERIFICATION-PLAN-CORRECTED-20261108.md.
// Mocked-API evidence of the screens' handling of the base hr2 contract (org-hr2.cjs at 86a17a7); not acceptance against the real backend;
// no visual comparison (these screens carry the "Proposal" pill). No pay, payslip or settlement path exists and none is driven.
//   npm run build && PLAYWRIGHT=<playwright>/index.mjs WIDTHS=<w> DIST=<dist> SHOTS=<dir> node apps/customer/tests/zen-org-employee-hr.browser.mjs
import { WIDTHS, open, deep, text, shot, ok, noErrors, noHScroll, json, finish } from "./zen-journey.harness.mjs";
import { SPACE_A, SPACE_B, USER_B, orgApi, headerReport, switchAccount, link } from "./zen-org.harness.mjs";

const A = SPACE_A.code, B = SPACE_B.code;
const D = {
  "/hr2/my-shifts": { rows: [{ code: "SH1", day: "2026-11-10", starts_at: "09:00", ends_at: "17:00", branch: "MAIN" }] },
  "/hr2/my-tasks": { rows: [{ code: "TK1", title: "Count the tea shelf", status: "open", due_on: "2026-11-09", details: "Aisle 3" }] },
  "/hr2/policies": { rows: [{ code: "PL1", title: "Leave policy", version: 2, status: "active", body: "Apply three days ahead.", acknowledged: false }, { code: "PL2", title: "Dress code", version: 1, status: "active", body: "Uniform on shift.", acknowledged: true }] },
  "/hr2/documents": { rows: [{ code: "DC1", title: "Employee handbook", category: "handbook", scope: "company" }] },
  "/hr2/document": { item: { code: "DC1", title: "Employee handbook", body: "Welcome to Sample Stores." } },
  "/hr2/requisitions": { rows: [{ code: "RQ1", title: "Cashier", status: "open", headcount: 2, candidates: 1, branch: "MAIN" }] },
  "/hr2/candidates": { rows: [{ code: "CN1", name: "Kiran", title: "Cashier", requisition: "RQ1", stage: "screening" }] },
  "/hr2/interviews": { rows: [{ code: "IV1", name: "Kiran", scheduled_at: "2026-11-12T04:30:00.000Z", mode: "in_person", status: "scheduled" }] },
  "/hr2/offers": { rows: [{ code: "OF1", name: "Kiran", job_title: "Cashier", joining_on: "2026-12-01", status: "draft" }] },
  "/hr2/onboarding": { rows: [{ employee_handle: "@kiran", title: "Collect ID card", due_on: "2026-12-02", done: false }] },
  "/hr2/roster": { rows: [{ code: "SH1", employee_handle: "@ravi", day: "2026-11-10", starts_at: "09:00", ends_at: "17:00", branch: "MAIN" }] },
  "/hr2/tasks": { rows: [{ code: "TK1", title: "Count the tea shelf", status: "open" }] },
  "/hr2/reviews": { rows: [{ code: "RV1", subject_handle: "@ravi", period: "Q3 2026", status: "draft", rating: null, summary: "" }] },
  "/hr2/exits": { rows: [{ code: "EX1", employee_handle: "@ravi", last_day: "2026-12-31", reason: "resignation", status: "requested" }] },
};
const data = ({ rel, method, body }) => {
  if (method === "GET") return json(D[rel] || { rows: [] });
  if (rel === "/hr2/tasks/finish") return json({ code: body?.code, status: "done" });
  if (rel === "/hr2/policies/ack") return json({ code: body?.code, acknowledged: true });
  if (rel === "/hr2/exits/approve") return json({ code: body?.code, status: "approved" });
  if (rel === "/hr2/requisitions/status") return json({ code: body?.code, status: body?.status });
  return json({ ok: true }, 201);
};
const EMPLOYEE = ["self.work"];
const HR = ["hr.view", "hr.recruit", "hr.roster", "hr.docs", "hr.review", "self.work"];
const VIEW_ONLY = ["hr.view"];
const org = (page, id) => deep(page, `zenmod=home&zen=${id}`, id);

for (const W of WIDTHS) {
  // ---- Employee workspace, self.work only (reads succeed, HR-only forms are refused by the server when tried)
  { const seen = []; const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ seen, caps: EMPLOYEE, data }) });
    await org(page, "EMP006"); const s = await text(page, "EMP006");
    ok(W, "EMP006 My shifts (self.work): 2026-11-10 09:00–17:00 at MAIN listed; reading writes nothing", /2026-11-10 · 09:00–17:00/.test(s) && /MAIN/.test(s) && writes.length === 0);
    await noHScroll(page, W, "EMP006");
    await org(page, "EMP007"); const t = await text(page, "EMP007");
    ok(W, "EMP007 My tasks: 'Count the tea shelf' open, due 2026-11-09, Done link present", /Count the tea shelf/.test(t) && /due 2026-11-09/.test(t) && (await link(page, "EMP007", "Done").count()) === 1);
    await link(page, "EMP007", "Done").click(); await page.waitForTimeout(500);
    ok(W, "EMP007 Done posts /hr2/tasks/finish {code} and renders 'Marked done.'", writes.filter((x) => x.endsWith("/hr2/tasks/finish")).length === 1 && /Marked done\./.test(await text(page, "EMP007")));
    await org(page, "EMP011"); const p = await text(page, "EMP011");
    ok(W, "EMP011 Policies: Leave policy v2 unacknowledged shows 'I have read this'; Dress code v1 shows 'Acknowledged ✓'", /Leave policy \(v2\)/.test(p) && /I have read this/.test(p) && /Acknowledged ✓/.test(p));
    await link(page, "EMP011", "I have read this").click(); await page.waitForTimeout(500);
    ok(W, "EMP011 acknowledging posts /hr2/policies/ack {code} → 'Acknowledged.'", writes.filter((x) => x.endsWith("/hr2/policies/ack")).length === 1 && /Acknowledged\./.test(await text(page, "EMP011")));
    await shot(page, W, "EMP011-employee");
    await org(page, "EMP012"); const d = await text(page, "EMP012");
    ok(W, "EMP012 My documents: Employee handbook (company) listed; audit-trail shield note; 'Open a document' form", /Employee handbook/.test(d) && /recorded in the audit trail/.test(d) && /Open a document/.test(d));
    await page.locator('[data-testid="EMP012"] input[name="c"]').fill("DC1"); await link(page, "EMP012", "Read").click(); await page.waitForTimeout(600);
    ok(W, "EMP012 reading DC1 shows its body from GET /hr2/document (self.work)", /Welcome to Sample Stores/.test(await text(page, "EMP012")));
    const h = headerReport(seen, A);
    ok(W, "every Space-scoped call carried X-HOWDI-Space = ORG-AAA111; /spaces carried none", h.scopedOk && h.acctOk, [...h.scopedBad, ...h.acctBad].join(","));
    noErrors(W, errs); await ctx.close(); }

  // ---- HR screens with the full HR capability set: reads, one write each where the screen offers it, no-pay copy
  { const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: HR, data }) });
    await org(page, "HRM002"); const r = await text(page, "HRM002");
    ok(W, "HRM002 Job requisition: Cashier (RQ1) open · 2 to hire · 1 candidates; Filled/Close actions; 'New requisition' form", /Cashier \(RQ1\)/.test(r) && /2 to hire/.test(r) && (await link(page, "HRM002", "Filled").count()) === 1 && /New requisition/.test(r));
    await link(page, "HRM002", "Close").click(); await page.waitForTimeout(500);
    ok(W, "HRM002 Close posts /hr2/requisitions/status {code,status:closed} → 'Closed.'", writes.filter((x) => x.endsWith("/hr2/requisitions/status")).length === 1 && /Closed\./.test(await text(page, "HRM002")));
    await org(page, "HRM005"); const c = await text(page, "HRM005");
    ok(W, "HRM005 Applicant tracking: Kiran (CN1) at Screening with Reject action; 'Add a candidate' form", /Kiran \(CN1\)/.test(c) && /Screening/.test(c) && (await link(page, "HRM005", "Reject").count()) === 1 && /Add a candidate/.test(c));
    await org(page, "HRM006"); const i = await text(page, "HRM006");
    ok(W, "HRM006 Interviews: IV1 scheduled with Cancel; schedule and record-result forms", /IV1/.test(i) && (await link(page, "HRM006", "Cancel").count()) === 1 && /Schedule an interview/.test(i) && /Record the result/.test(i));
    await org(page, "HRM007"); const o = await text(page, "HRM007");
    ok(W, "HRM007 Offers: Kiran · Cashier draft with Send/Withdraw; no-pay shield", /Kiran · Cashier/.test(o) && (await link(page, "HRM007", "Send").count()) === 1 && /Pay, salary, payslips and settlements are not part of this/.test(o));
    await org(page, "HRM008"); const b = await text(page, "HRM008");
    ok(W, "HRM008 Onboarding: 'Collect ID card' for @kiran open with 'Mark done'", /Collect ID card/.test(b) && /@kiran/.test(b) && (await link(page, "HRM008", "Mark done").count()) === 1);
    await org(page, "HRM010"); const sh = await text(page, "HRM010");
    ok(W, "HRM010 Shift roster: @ravi 2026-11-10 09:00–17:00 with Cancel; 'Add a shift' and 'Assign a task' forms", /@ravi · 2026-11-10 09:00–17:00/.test(sh) && /Add a shift/.test(sh) && /Assign a task/.test(sh));
    await noHScroll(page, W, "HRM010"); await shot(page, W, "HRM010-hr");
    await org(page, "HRM013"); const rv = await text(page, "HRM013");
    ok(W, "HRM013 Performance review: @ravi · Q3 2026 draft with Submit; 'Nobody can review themselves' shield", /@ravi · Q3 2026/.test(rv) && (await link(page, "HRM013", "Submit").count()) === 1 && /Nobody can review themsel/.test(rv));
    await org(page, "HRM014"); const ex = await text(page, "HRM014");
    ok(W, "HRM014 Exit requests: @ravi last day 2026-12-31 requested, Approve/Cancel; 'Final settlement, pay and dues are not available'", /@ravi · last day 2026-12-31/.test(ex) && (await link(page, "HRM014", "Approve").count()) === 1 && /Final settlement, pay and dues are not available/.test(ex));
    await link(page, "HRM014", "Approve").click(); await page.waitForTimeout(500);
    ok(W, "HRM014 Approve posts /hr2/exits/approve {code} → 'Approved.' (record only; nothing is settled)", writes.filter((x) => x.endsWith("/hr2/exits/approve")).length === 1 && /Approved\./.test(await text(page, "HRM014")));
    noErrors(W, errs); await ctx.close(); }

  // ---- Read-denial and edit-denial splits (ORG-02 pattern on hr2 capabilities)
  { const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: VIEW_ONLY, data }) });
    await org(page, "HRM002"); ok(W, "HRM002 hr.view only: requisition list reads (hr.recruit OR hr.view)", /Cashier \(RQ1\)/.test(await text(page, "HRM002")));
    await link(page, "HRM002", "Close").click(); await page.waitForTimeout(500);
    ok(W, "HRM002 hr.view only pressing Close: 403 NOT_ALLOWED in words (status change needs hr.recruit)", /Your role cannot do this/.test(await text(page, "HRM002")) && writes.length === 1);
    await org(page, "HRM005"); ok(W, "HRM005 hr.view only: candidates read is refused → 'Your role here doesn't include candidates' (hr.recruit only)", /doesn't include candidates/.test(await text(page, "HRM005")));
    await org(page, "EMP006"); ok(W, "EMP006 hr.view only (no self.work): 'Your role here doesn't include your shifts'", /doesn't include your shifts/.test(await text(page, "EMP006")));
    await org(page, "HRM014"); ok(W, "HRM014 hr.view only: exits read refused (hr.review OR self.work) → 'doesn't include exit requests'", /doesn't include exit requests/.test(await text(page, "HRM014")));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: EMPLOYEE, data }) });
    await org(page, "HRM010"); ok(W, "HRM010 self.work only: roster read refused (hr.roster OR hr.view) → 'doesn't include the roster'", /doesn't include the roster/.test(await text(page, "HRM010")));
    await org(page, "HRM013"); ok(W, "HRM013 self.work: reviews read allowed (hr.review OR self.work); Submit refused when pressed", /@ravi · Q3 2026/.test(await text(page, "HRM013")));
    await link(page, "HRM013", "Submit").click(); await page.waitForTimeout(500);
    ok(W, "HRM013 self.work pressing Submit: 403 in words (submit needs hr.review)", /Your role cannot do this/.test(await text(page, "HRM013")));
    noErrors(W, errs); await ctx.close(); }

  // ---- Not a member: a Space the account is not in is refused on the first read
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ state: "notmember", caps: EMPLOYEE, data }) });
    await org(page, "EMP007"); ok(W, "EMP007 not a member (403 NOT_A_MEMBER): shown as a role refusal, no retry loop", /doesn't include your tasks/.test(await text(page, "EMP007")));
    noErrors(W, errs); await ctx.close(); }

  // ---- §3.2 case 3: account switch in the same context (employee A → employee B in another Space)
  { let who = "A"; const seen = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ seen, caps: EMPLOYEE, spaces: (w) => (w === "B" ? [SPACE_B] : [SPACE_A]), who: () => who, data: ({ rel, method, who: w }) => (method === "GET" && rel === "/hr2/my-tasks" ? json({ rows: [{ code: w === "B" ? "TKB" : "TKA", title: w === "B" ? "Prepare room 204" : "Count the tea shelf", status: "open" }] }) : data({ rel, method })) }) });
    await org(page, "EMP007"); const tA = await text(page, "EMP007");
    who = "B"; await switchAccount(page, USER_B); await org(page, "EMP007"); const tB = await text(page, "EMP007");
    ok(W, "account switch A→B: A's task (Count the tea shelf) is gone; B's task (Prepare room 204) is shown", /Count the tea shelf/.test(tA) && /Prepare room 204/.test(tB) && !/Count the tea shelf/.test(tB));
    ok(W, "after the switch every Space-scoped call carries B's code", seen.filter((s) => s.who === "B" && !s.path.endsWith("/spaces")).every((s) => s.header === B));
    noErrors(W, errs); await ctx.close(); }
}

await finish();
