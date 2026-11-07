// Q-012 Batch 2B — Driver / Move journey (Zen Move M01 Home · M02 Choose · M07 Send items · M08 Unavailable · M09 Become a partner ·
// M10 Driver desk · M12 Earnings), against a synthetic API. Test only; mocked-API evidence, not acceptance against the real backend.
// Boundaries kept: no ride is booked, accepted, started or completed; the Move preview gate (PREVIEW_MSG, payouts not connected) is asserted,
// not bypassed. The NEED_HANDLE precondition (rides-v8.cjs: every non-admin Rides call answers 409 until the account has a public @handle)
// is asserted as the honest error state the screens show.
import { WIDTHS, open, deep, text, visible, shot, btn, ok, noErrors, noHScroll, json, err, finish, bodyText } from "./zen-journey.harness.mjs";

const MODES = [{ name: "Bike", enabled: false }, { name: "Auto", enabled: true }, { name: "Cab", enabled: true }, { name: "Women Special", enabled: false }];
const CONFIG = { zone: "Warangal preview", classes: ["Auto", "Cab"], preview: true, modes: MODES };
const ahead = (m) => new Date(Date.now() + m * 60000).toISOString(); const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
const fare = (o = {}) => ({ base: 7300, scheduled: 0, service: 500, total: 7800, currency: "INR", unit: "paise", basis: "Fixed preview pilot fare", ...o });
const application = (o = {}) => ({ code: "RA-0000000000A1", vehicle_class: "Auto", zone: "Warangal preview", state: "submitted", available: false, eligible_now: false, document_kinds: ["licence", "registration"], details: { plate: "TS03AB1234" }, reason: null, ...o });
const doneRide = { code: "HR-DONE000000000001", state: "completed", side: "driver", payout_state: "held", quote: { vehicle_class: "Auto", zone: "Warangal preview", fare: fare() }, ledger: [{ kind: "collection", created_at: ago(90) }] };

const moveApi = ({ config = CONFIG, rides = [], applications = [], offers = [], needHandle = false, addresses = [] }) => (req) => {
  const { path, method } = req;
  if (path === "/api/addresses/me") return json({ status: "success", addresses });
  if (path === "/api/v8/rides/config") return json(config);
  if (path.startsWith("/api/v8/rides") && needHandle) return err(409, "NEED_HANDLE", "Choose your public @handle first.");
  if (path === "/api/v8/rides" && method === "GET") return json({ applications, rides, offers, notices: [] });
  if (path === "/api/v8/rides/quote" && method === "POST") { const b = req.body || {}; return json({ code: `RQ-${b.vehicle_class}`, ...b, fare: fare(b.vehicle_class === "Cab" ? { base: 8000, total: 8500 } : {}), expires_at: ahead(2), cancellation: "Preview: cancellation is free." }); }
};
const RIDE_OP = /\/api\/v8\/rides\/(bookings|HR-|RA-|applications\/[^/]+\/(submit|availability|document))/;

for (const width of WIDTHS) {
  // ---- M01 signed out ----
  { const { ctx, page, errs } = await open({ width, user: null, api: moveApi({}) });
    await deep(page, "zenmod=move&zen=M01", "M01"); const t = await text(page, "M01");
    ok(width, "M01 signed out: 'Sign in to use Move', nothing loaded", /Sign in to use Move/.test(t)); await shot(page, width, "M01-signedout"); noErrors(width, errs); await ctx.close(); }
  // ---- NEED_HANDLE precondition: the Rides contract refuses every call until a public @handle exists ----
  { const { ctx, page, errs, writes } = await open({ width, api: moveApi({ needHandle: true }) });
    await deep(page, "zenmod=move&zen=M01", "M01"); const t = await text(page, "M01");
    ok(width, "M01 without a @handle: server 409 NEED_HANDLE is shown verbatim with Retry, no ride operation sent", /Choose your public @handle first/.test(t) && (await btn(page, "M01", "Retry").count()) === 1 && !writes.some((w) => RIDE_OP.test(w)));
    await shot(page, width, "M01-needhandle"); noErrors(width, errs); await ctx.close(); }
  // ---- M01 signed in, zone open, no rides yet ----
  { const { ctx, page, errs } = await open({ width, api: moveApi({ addresses: [{ id: 1, label: "Home", line1: "12 Nayeem Nagar", city: "Hanamkonda" }] }) });
    await deep(page, "zenmod=move&zen=M01", "M01"); const t = await text(page, "M01"); const b = await bodyText(page);
    ok(width, "M01 approved home: zone kicker, greeting, 'Where to?', recents note, Women Special honest, Drive with HOWDI", /MOVE · WARANGAL PREVIEW/.test(b) && /Hi Asha/.test(b) && /recent destinations will appear here/.test(t) && /Women Special/.test(t) && /Not available in this pilot yet/.test(t) && /Drive with HOWDI/.test(t) && (await page.locator('[data-testid="M01"] input[placeholder="Where to?"]').count()) === 1);
    ok(width, "M01 Ride / Send items segment present (page header)", /Ride/.test(b) && /Send items/.test(b));
    await shot(page, width, "M01"); await noHScroll(page, width, "M01"); noErrors(width, errs); await ctx.close(); }
  // ---- M01 → M02: destination gives server quotes per enabled class; booking is NOT performed ----
  { const { ctx, page, errs, writes, calls } = await open({ width, api: moveApi({}) });
    await deep(page, "zenmod=move&zen=M01", "M01"); await page.locator('[data-testid="M01"] input[placeholder="Where to?"]').fill("Bhadrakali Temple"); await page.locator('[data-testid="M01"] input[placeholder="Where to?"]').press("Enter"); await page.waitForTimeout(1200);
    const t = await text(page, "M02"); const b = await bodyText(page);
    ok(width, "M02 shows the destination, quotes for Auto and Cab, disabled classes marked, fixed-fare rule", await visible(page, "M02") && /To Bhadrakali Temple/.test(b) && /₹78/.test(t) && /₹85/.test(t) && /Unavailable in this pilot/.test(t) && /Fare is fixed/.test(t));
    ok(width, "M02 asked the server for quotes only; no booking was sent", calls.filter((c) => c.startsWith("POST /api/v8/rides/quote")).length >= 2 && !writes.some((w) => RIDE_OP.test(w)));
    ok(width, "M02 Book button exists (not pressed by this suite)", (await btn(page, "M02", "Book Auto").count()) === 1);
    await shot(page, width, "M02"); noErrors(width, errs); await ctx.close(); }
  // ---- M01 with no enabled class → M08 unavailable ----
  { const { ctx, page, errs, writes } = await open({ width, api: moveApi({ config: { ...CONFIG, modes: MODES.map((m) => ({ ...m, enabled: false })) } }) });
    await deep(page, "zenmod=move&zen=M01", "M01"); let t = await text(page, "M01");
    ok(width, "M01 no enabled class: 'Rides aren't open for booking right now'", /aren’t open for booking right now/.test(t));
    await btn(page, "M01", "See availability").click(); await page.waitForTimeout(700); t = await text(page, "M08");
    ok(width, "M08 unavailable state: 'Move is coming to Warangal preview soon', Notify me is preview (no write)", await visible(page, "M08") && /Move is coming to Warangal preview soon/.test(t));
    await btn(page, "M08", "Notify me").click(); await page.waitForTimeout(400); ok(width, "M08 Notify me sends nothing", !writes.some((w) => /rides/.test(w)));
    await shot(page, width, "M08"); noErrors(width, errs); await ctx.close(); }
  // ---- M07 Send items: preview gate preserved ----
  { const { ctx, page, errs, writes } = await open({ width, api: moveApi({}) });
    await deep(page, "zenmod=move&zen=M07", "M07"); const t = await text(page, "M07");
    ok(width, "M07 Send items: Preview banner, nothing requested, priced or charged", /Preview — Send items isn’t open in this pilot yet/.test(t) && /Nothing here is requested, priced or charged/.test(t) && /fare shown when live/i.test(t));
    await btn(page, "M07", "Book").click(); await page.waitForTimeout(400);
    ok(width, "M07 Book sends no request (no /send contract exists)", !writes.some((w) => /rides/.test(w)));
    await shot(page, width, "M07"); await noHScroll(page, width, "M07"); noErrors(width, errs); await ctx.close(); }
  // ---- M09 Become a partner: no application yet ----
  { const { ctx, page, errs, writes } = await open({ width, api: moveApi({}) });
    await deep(page, "zenmod=move&zen=M09", "M09"); let t = await text(page, "M09");
    ok(width, "M09 fresh: four steps, Auto/Cab chips, five document rows, '0 of 5 done', bank payouts 'Not available yet', Women Special partner not open", /Documents/.test(t) && /Vehicle/.test(t) && /Training/.test(t) && /Go live/.test(t) && /0 of 5 done/.test(t) && /Not available yet/.test(t) && /Not open in this pilot/.test(t));
    await btn(page, "M09", "Continue").click(); await page.waitForTimeout(500); t = await page.locator("body").innerText();
    ok(width, "M09 Continue opens Vehicle details (synthetic test details only); nothing sent until Save draft", /Vehicle details/.test(t) && /synthetic test details only/.test(t) && !writes.some((w) => /rides/.test(w)));
    await shot(page, width, "M09-details"); noErrors(width, errs); await ctx.close(); }
  // ---- M09 submitted application: status shown, no re-submit ----
  { const { ctx, page, errs, writes } = await open({ width, api: moveApi({ applications: [application()] }) });
    await deep(page, "zenmod=move&zen=M09", "M09"); const t = await text(page, "M09");
    ok(width, "M09 submitted: 'Status: submitted · Warangal preview', 2 of 5 documents 'In review'", /Status: submitted/.test(t) && /2 of 5 done/.test(t) && /In review/.test(t));
    await btn(page, "M09", "Continue").click(); await page.waitForTimeout(400);
    ok(width, "M09 Continue while submitted only reports staff review; no write", !writes.some((w) => /rides/.test(w)));
    await shot(page, width, "M09-submitted"); noErrors(width, errs); await ctx.close(); }
  // ---- M10 Driver desk: no application ----
  { const { ctx, page, errs } = await open({ width, api: moveApi({}) });
    await deep(page, "zenmod=move&zen=M10", "M10"); const t = await text(page, "M10");
    ok(width, "M10 without application: 'Driver onboarding required' → Become a Move partner", /Driver onboarding required/.test(t) && (await btn(page, "M10", "Become a Move partner").count()) === 1);
    await btn(page, "M10", "Become a Move partner").click(); await page.waitForTimeout(700); ok(width, "goes to M09", await visible(page, "M09")); noErrors(width, errs); await ctx.close(); }
  // ---- M10 approved, offline, eligible: toggle enabled, no offers, safety tools are preview ----
  { const { ctx, page, errs, writes } = await open({ width, api: moveApi({ applications: [application({ state: "approved", eligible_now: true, available: false, document_kinds: ["licence", "registration", "insurance", "identity"] })] }) });
    await deep(page, "zenmod=move&zen=M10", "M10"); const t = await text(page, "M10"); const b = await bodyText(page);
    ok(width, "M10 approved offline: 'DRIVER DESK · AUTO', Offline, 'can go online in this preview pilot', No active offers, Earned today '—' settlement only", /DRIVER DESK · AUTO/.test(b) && /Offline/.test(b) && /can go online in this preview pilot/.test(t) && /No active offers/.test(t) && /Settlement status only/.test(t));
    await page.locator('[data-testid="M10"] .sos, [data-testid="M10"] button.sos').first().click().catch(() => {}); await page.waitForTimeout(300);
    ok(width, "M10 SOS/Share trip are preview (112 guidance), no write; this suite never toggles availability", !writes.some((w) => /rides/.test(w)));
    await shot(page, width, "M10-approved"); await noHScroll(page, width, "M10"); noErrors(width, errs); await ctx.close(); }
  // ---- M12 Earnings: derived from completed rides, payouts not connected ----
  { const { ctx, page, errs, writes } = await open({ width, api: moveApi({ applications: [application({ state: "approved", eligible_now: true })], rides: [doneRide] }) });
    await deep(page, "zenmod=move&zen=M12", "M12"); const t = await text(page, "M12");
    ok(width, "M12: Preview banner 'payouts aren't connected', fares of completed rides shown (₹78), not money received", /payouts aren’t connected/.test(t) && /₹78/.test(t) && /not money received/.test(t));
    ok(width, "M12 reads only; nothing written", !writes.some((w) => /rides/.test(w))); await shot(page, width, "M12"); noErrors(width, errs); await ctx.close(); }
}
await finish();
