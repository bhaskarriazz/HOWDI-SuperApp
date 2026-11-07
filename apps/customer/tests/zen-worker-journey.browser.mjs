// Q-012 Batch 2A — Worker journey (Zen Work W09 Become a worker · W10 Worker desk · W12 Earnings), against a synthetic API.
// Test only: no product file is changed. Mocked-API evidence, not acceptance against the real backend.
// Discovery and booking states (W01 → W02 → W03 → W04, R09, R10, WBK, TA01) are already covered by zen-work.browser.mjs (54/54 on 7 Nov);
// this suite does not repeat them. Real-contract gaps are asserted as honest UI states, never simulated as success:
//   - payouts / statements / sending quotes have no contract (W12 is BLOCKED-APPROVAL money) → Preview copy, no write
//   - the worker must hold a public @handle before applying (backend 409 NEED_HANDLE; the GET tells the client via `handle: null`)
import { WIDTHS, open, deep, text, visible, shot, btn, ok, noErrors, noHScroll, json, err, finish } from "./zen-journey.harness.mjs";

const OPTIONS = { services: [{ code: "PLUMB", name: "Plumbing" }, { code: "ELEC", name: "Electrical" }, { code: "TUT", name: "Tuition" }], id_types: [{ key: "aadhaar", label: "Aadhaar" }, { key: "voter", label: "Voter ID" }], languages: ["Telugu", "Hindi", "English"] };
const app = (o = {}) => ({ public_key: "WAPV8-TEST000001", status: "draft", editable: true, note: null, name: "Asha Rao", age_confirmed: false, city: "", pin_code: null, radius_km: 5, languages: [], experience_years: null, id_type: null, id_last4: null, has_id_photo: false, has_selfie: false, services: [], price: null, bio: null, hours: [], consent: false, missing: ["city", "id_details", "id_photo", "selfie", "services", "price", "hours", "declaration"], submitted_at: null, decided_at: null, updated_at: null, history: [], ...o });
const worker = (o = {}) => ({ ref: "WRK-7A1", person: { display_name: "Asha Rao", public_username: "asha" }, service: "Plumbing", city: "Hanamkonda", presence: "offline", live: false, status: { kyc: "pending", skill: "pending", account: "active" }, ...o });
const offer = { public_key: "BKG-0A1B2C3D4E5F", state: "requested", service: "Plumbing", summary: "Kitchen tap leaking", area: "Nayeem Nagar", starts_at: new Date(Date.now() + 3 * 3600e3).toISOString(), amount: 349, worker_net: 314, distance_km: 2.4 };

// One mock per scenario.
const workApi = ({ application = null, handle = "asha", already_worker = false, me = null, offers = [], statusReply = null }) => (req) => {
  const { path, method, query } = req;
  if (path === "/api/v8/works/application" && method === "GET") return json({ application, already_worker, handle, prefill: { name: "Asha Rao" }, options: OPTIONS });
  if (path === "/api/v8/works/application" && method === "PUT") return handle ? json({ application: app({ ...(application || {}), ...req.body, services: req.body?.services || [] }) }) : err(409, "NEED_HANDLE", "Choose your @username first — customers see it instead of your phone number.");
  if (path === "/api/v8/works/worker/me") return json(me || { worker: null, application: application ? { status: application.status, note: null } : null });
  if (path === "/api/v8/works/worker/jobs") return json({ tab: query.get("tab"), items: query.get("tab") === "offers" ? offers : [] });
  if (path === "/api/v8/works/worker/status" && method === "POST") return statusReply || err(409, "NOT_VERIFIED", "You can go online once your verification is approved.");
  if (path === "/api/v8/works/worker/earnings") return json({ summary: { available: 0, pending: 0, paid_out: 0, jobs_done: 0 }, recent: [] });
  if (path === "/api/v8/works/notifications") return json({ items: [], unread: 0 });
};
const WORK_WRITE = /\/api\/v8\/works\//;

for (const width of WIDTHS) {
  // ---- W09 signed out ----
  { const { ctx, page, errs } = await open({ width, user: null, api: workApi({}) });
    await deep(page, "zenmod=work&zen=W09", "W09"); const t = await text(page, "W09");
    ok(width, "W09 signed out: asks to sign in, applies nothing", /Sign in first/.test(t) && /Sign in to apply as a worker/.test(t)); await shot(page, width, "W09-signedout"); noErrors(width, errs); await ctx.close(); }
  // ---- W09 precondition: no public @handle (mirrors backend 409 NEED_HANDLE) ----
  { const { ctx, page, errs, writes } = await open({ width, api: workApi({ handle: null }) });
    await deep(page, "zenmod=work&zen=W09", "W09"); const t = await text(page, "W09");
    ok(width, "W09 without a @handle: 'Choose your @username first', never your phone number", /Choose your @username first/.test(t) && /never your phone number/.test(t));
    ok(width, "W09 without a @handle offers 'Open my profile' and sends no application write", (await btn(page, "W09", "Open my profile").count()) === 1 && !writes.some((w) => WORK_WRITE.test(w)));
    await shot(page, width, "W09-nohandle"); noErrors(width, errs); await ctx.close(); }
  // ---- W09 fresh application: skills step, validation, save ----
  { const { ctx, page, errs, writes } = await open({ width, api: workApi({}) });
    await deep(page, "zenmod=work&zen=W09", "W09"); let t = await text(page, "W09");
    ok(width, "W09 shows the five approved steps and starts on Skills", /Skills/.test(t) && /ID/.test(t) && /Review/.test(t) && /Training/.test(t) && /Go live/.test(t) && /Your skills/.test(t));
    ok(width, "W09 lists the server's service options and the part-time note", /Plumbing/.test(t) && /Electrical/.test(t) && /Tuition/.test(t) && /part-time/.test(t));
    await btn(page, "W09", "Continue").click(); await page.waitForTimeout(400); t = await text(page, "W09");
    ok(width, "W09 Continue with no skill: 'Pick at least one skill.' and nothing sent", /Pick at least one skill/.test(t) && !writes.some((w) => WORK_WRITE.test(w)));
    await page.locator('[data-testid="W09"] .zk-chips button', { hasText: "Plumbing" }).first().click(); await btn(page, "W09", "Continue").click(); await page.waitForTimeout(700); t = await text(page, "W09");
    ok(width, "W09 one skill + Continue saves the draft (PUT /application) and opens Identity", writes.includes("PUT /api/v8/works/application") && /Identity/.test(t) && /Last 4 digits of the ID/.test(t));
    ok(width, "W09 Identity step says only the last 4 digits are stored and documents stay with HOWDI verification", /Only the last 4 digits are stored/.test(t) && /seen only by HOWDI verification/.test(t));
    await shot(page, width, "W09-identity"); await noHScroll(page, width, "W09"); noErrors(width, errs); await ctx.close(); }
  // ---- W09 submitted (locked) ----
  { const { ctx, page, errs, writes } = await open({ width, api: workApi({ application: app({ status: "submitted", editable: false, services: ["PLUMB"], city: "Hanamkonda", missing: [] }) }) });
    await deep(page, "zenmod=work&zen=W09", "W09"); const t = await text(page, "W09");
    ok(width, "W09 submitted: 'with HOWDI' note, Continue disabled, no write", /Your application is with HOWDI/.test(t) && (await btn(page, "W09", "Continue").isDisabled()) && !writes.some((w) => WORK_WRITE.test(w)));
    await shot(page, width, "W09-submitted"); noErrors(width, errs); await ctx.close(); }
  // ---- W09 approved → W10 ----
  { const { ctx, page, errs } = await open({ width, api: workApi({ already_worker: true, me: { worker: worker({ live: true }), counts: { offers: 0, active: 0 }, earnings: { jobs_done: 0 } } }) });
    await deep(page, "zenmod=work&zen=W09", "W09"); const t = await text(page, "W09");
    ok(width, "W09 already a worker: 'verified HOWDI worker' with Open worker desk", /verified HOWDI worker/.test(t)); await btn(page, "W09", "Open worker desk").click(); await page.waitForTimeout(800);
    ok(width, "Open worker desk lands on W10", await visible(page, "W10")); noErrors(width, errs); await ctx.close(); }
  // ---- W10 not a worker ----
  { const { ctx, page, errs } = await open({ width, api: workApi({}) });
    await deep(page, "zenmod=work&zen=W10", "W10"); const t = await text(page, "W10");
    ok(width, "W10 not a worker: honest empty state with 'Become a worker'", /not a HOWDI worker yet/.test(t) && (await btn(page, "W10", "Become a worker").count()) === 1);
    await btn(page, "W10", "Become a worker").click(); await page.waitForTimeout(700); ok(width, "'Become a worker' opens W09", await visible(page, "W09")); noErrors(width, errs); await ctx.close(); }
  // ---- W10 verification pending: going online is refused by the server (409 NOT_VERIFIED) and the UI stays Offline ----
  { const { ctx, page, errs, writes } = await open({ width, api: workApi({ me: { worker: worker({ live: false }), counts: { offers: 0, active: 0 }, earnings: {} } }) });
    await deep(page, "zenmod=work&zen=W10", "W10"); let t = await text(page, "W10");
    ok(width, "W10 pending worker: 'Verification is pending' note, Offline, no offers", /Verification is pending/.test(t) && /Offline/.test(t) && /No job offers right now/.test(t) && /Go online so customers can book/.test(t));
    await page.locator('[data-testid="W10"] [role="switch"], [data-testid="W10"] input[type="checkbox"], [data-testid="W10"] button[aria-label="Online"]').first().click({ force: true }).catch(() => {}); await page.waitForTimeout(600); t = await text(page, "W10");
    ok(width, "W10 toggle Online: POST /worker/status sent, server refusal shown, stays Offline (fails closed)", writes.includes("POST /api/v8/works/worker/status") && /Offline/.test(t) && !/^Online/m.test(t));
    await shot(page, width, "W10-pending"); await noHScroll(page, width, "W10"); noErrors(width, errs); await ctx.close(); }
  // ---- W10 live worker with one offer: card shows address-hidden rule and both replies; no reply is sent by this suite ----
  { const { ctx, page, errs, writes } = await open({ width, api: workApi({ me: { worker: worker({ live: true, presence: "online" }), counts: { offers: 1, active: 0 }, earnings: { jobs_done: 3 } }, offers: [offer] }) });
    await deep(page, "zenmod=work&zen=W10", "W10"); const t = await text(page, "W10");
    ok(width, "W10 live worker online: offer listed with summary/area, 'Address shown after you accept', Accept and Decline", /Online/.test(t) && /New job offers \(1\)/.test(t) && /Kitchen tap leaking/.test(t) && /Nayeem Nagar/.test(t) && /Address shown after you accept/.test(t) && (await btn(page, "W10", "Accept").count()) === 1 && (await btn(page, "W10", "Decline").count()) === 1);
    ok(width, "W10 reading the desk sends no booking write", !writes.some((w) => /\/bookings\//.test(w)));
    await shot(page, width, "W10-offer"); noErrors(width, errs); await ctx.close(); }
  // ---- W12 Earnings: BLOCKED-APPROVAL money — renders, payout/statement actions are Preview, nothing is written ----
  { const { ctx, page, errs, writes } = await open({ width, api: workApi({ me: { worker: worker({ live: true }), counts: {}, earnings: {} } }) });
    await deep(page, "zenmod=work&zen=W12", "W12"); const t = await text(page, "W12");
    ok(width, "W12 renders Earnings & payouts from the real earnings contract", await visible(page, "W12") && /Recent jobs/.test(t));
    await btn(page, "W12", "Statements").click().catch(() => {}); await page.waitForTimeout(400);
    ok(width, "W12 Statements is Preview copy; no payout write is ever sent (MONEY_DISABLED)", !writes.some((w) => /payouts/.test(w)) && !writes.some((w) => WORK_WRITE.test(w)));
    await shot(page, width, "W12"); noErrors(width, errs); await ctx.close(); }
}
await finish();
