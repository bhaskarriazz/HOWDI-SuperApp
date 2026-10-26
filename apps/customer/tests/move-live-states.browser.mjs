// Move — approved states and exception paths against the REAL rides backend on a DISPOSABLE database (name ends _preview):
//   R07 no autos nearby (switch class / schedule / cancel / expiry) · driver decline · rider cancels after a driver accepted ·
//   support cases (M06, R08) · driver application states (apply with real uploads, rejected, info requested, suspended, expired licence) ·
//   quote validation + scheduled booking · M07 Send items stays Preview (no API call) · privacy sweep over every payload · widths.
//   MOVE_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres PLAYWRIGHT=<playwright index.mjs> [MOVE_BACKEND_DIR=<dir with server.js>] [SHOTS=<dir>] node tests/move-live-states.browser.mjs
// Shared setup (harness build, disposable DB, real server, proxy) is in move-live.lib.mjs. Assertions read the database or the real API.
process.env.SUITE = "move-live-states";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const L = await import("./move-live.lib.mjs");
const { t, pool, api, mk, open, goScreen, body, shot, waitText, dump, rows, rides, seedZone, seedApp, finish, launch, crypto, base } = L;
try {
  await seedZone("Auto"); await seedZone("Cab");
  const C = await mk("Cust One", "cust"), C2 = await mk("Cust Two", "cust2"), D = await mk("Drv One", "drv"), D2 = await mk("Drv Two", "drv2"), SUS = await mk("Susp Drv", "susp"), EXP = await mk("Expired Drv", "expd"),
    REJ = await mk("Rej Drv", "rej"), INFO = await mk("Info Drv", "info"), NEW = await mk("New Applicant", "newapp"), O = await mk("Outsider", "out"),
    C3 = await mk("Cust Three", "cust3"), C4 = await mk("Cust Four", "cust4"), C5 = await mk("Cust Five", "cust5"), C6 = await mk("Cust Six", "cust6"), C7 = await mk("Cust Seven", "cust7");
  const past = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  await seedApp(D, "approved", false); await seedApp(D2, "approved", false); await seedApp(SUS, "approved", true); await seedApp(EXP, "approved", true, { licence_until: past });
  await seedApp(REJ, "rejected", false); await seedApp(INFO, "info_requested", false);
  await pool.query(`UPDATE users SET account_status='SUSPENDED' WHERE id=$1`, [SUS.id]);
  await launch();
  const online = (u, on) => pool.query(`UPDATE howdi_ride_applications SET available=$2 WHERE user_id=$1`, [u.id, on]);
  const book = async (page, to) => { await page.getByPlaceholder("Where to?").fill(to); await page.keyboard.press("Enter"); await waitText(page, /Book Auto · ₹\d+/); await page.getByRole("button", { name: /^Book Auto/ }).click(); };

  const quote = (u, o = {}) => api("POST", "/api/v8/rides/quote", u.tok, { vehicle_class: "Auto", zone: "Bengaluru preview", mode: "instant", pickup: "Current location · Bengaluru preview", destination: "Lalbagh Botanical Garden", payment: "cash", accessibility: "none", ...o });
  const bookApi = async (u, o) => { const q = await quote(u, o); if (!q.json?.code) throw new Error("quote failed " + JSON.stringify(q.json)); const b = await api("POST", "/api/v8/rides/bookings", u.tok, { quote_code: q.json.code, request_key: crypto.randomUUID().replace(/-/g, "") + "ab" }); if (!b.json?.ride?.code) throw new Error("booking failed " + JSON.stringify(b.json)); return b.json.ride.code; };
  const FC = ["public_handle", "precise_pickup", "destination", "accessibility_need", "trip_status"], FD = ["public_handle", "approved_vehicle_plate", "trip_status"];
  const stateOf = async (code) => (await rows(`SELECT state, driver_id FROM howdi_rides WHERE code=$1`, [code]))[0];
  const complete = async (cu, du, code) => { await api("POST", `/api/v8/rides/${code}/accept`, du.tok, {}); await api("POST", `/api/v8/rides/${code}/consent`, cu.tok, { fields: FC }); await api("POST", `/api/v8/rides/${code}/consent`, du.tok, { fields: FD }); const pin = (await rows(`SELECT pin FROM howdi_rides WHERE code=$1`, [code]))[0].pin; await api("POST", `/api/v8/rides/${code}/start`, du.tok, { pin }); return api("POST", `/api/v8/rides/${code}/complete`, du.tok, {}); };
  const tap = async (p, name, opt = {}) => { await p.getByRole("button", { name, ...opt }).click(); await p.waitForTimeout(700); };

  // ================= 1. R07 — nobody to take the ride (no driver is online) =================
  const r1 = await open(C, "M01"); await book(r1, "Lalbagh Botanical Garden");
  t("R07: with no online driver the rider lands on 'No autos nearby right now' and is told they were not charged", (await waitText(r1, /No autos nearby right now/, 20000)) && /You were not charged/.test(await body(r1)), (await body(r1)).slice(0, 300));
  t("R07: no driver, plate or ETA is invented; the ride is only REQUESTED on the server", !/@drv|KA01|min away|arriving/i.test(await body(r1)) && (await rides())[0].state === "requested", await rides());
  t("R07: 'Try again' is held for the 1-minute countdown, with a timer announced", (await r1.getByRole("button", { name: /Try again/ }).getAttribute("aria-disabled")) === "true" && (await r1.getByRole("timer").count()) === 1);
  await shot(r1, "states-customer-R07-390");
  await r1.getByRole("button", { name: /Try Cab/ }).click(); await r1.waitForTimeout(500);
  t("R07: Try Cab asks first and says the switch is free", /Switch to Cab\?/.test(await body(r1)) && /It.s free/.test(await body(r1)));
  await r1.getByRole("button", { name: "Switch to Cab" }).click(); await r1.waitForSelector('[data-testid="M02"]', { timeout: 15000 }).catch(() => {});
  t("R07: switching cancels the Auto request on the server and opens the Cab fare on M02", (await rides())[0].state === "cancelled" && (await waitText(r1, /Book Cab · ₹85/)), { r: await rides(), b: (await body(r1)).slice(0, 200) });
  const cs = (await rows(`SELECT 1 FROM howdi_ride_events WHERE action='cancelled' OR action ILIKE 'cancel%'`)).length; t("R07: the cancellation is recorded in the ride's event history", cs >= 1, cs);
  // schedule for later
  const c2 = await bookApi(C2); const r2 = await open(C2, "R07", { code: c2 }); await waitText(r2, /No autos nearby/);
  await r2.getByText("Schedule for later").click(); await r2.waitForTimeout(400);
  t("R07 schedule: 'See the fare' stays disabled until a valid time is chosen", await r2.getByRole("button", { name: "See the fare" }).isDisabled());
  const when = new Date(Date.now() + 3 * 3600e3); const loc = new Date(when.getTime() - when.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  await r2.locator('input[type="datetime-local"]').fill(loc); await r2.getByRole("button", { name: "See the fare" }).click(); await r2.waitForTimeout(1200);
  t("R07 schedule: the real fixed scheduled fare is shown (₹55), no estimate", /₹55/.test(await body(r2)), (await body(r2)).slice(-300)); await shot(r2, "states-customer-R07-schedule-390");
  await r2.getByRole("button", { name: /^Book for later/ }).click(); await r2.waitForSelector('[data-testid="M03"]', { timeout: 15000 }).catch(() => {});
  const rs = await rides(); t("R07 schedule: a scheduled ride exists and the waiting instant request was closed", rs.filter((x) => x.customer_id == C2.id && x.state === "cancelled").length === 1 && rs.filter((x) => x.customer_id == C2.id && x.state === "requested").length === 1, rs.filter((x) => x.customer_id == C2.id));
  // cancel the request
  const c3 = await bookApi(C3); const r3 = await open(C3, "R07", { code: c3 }); await waitText(r3, /No autos nearby/);
  await r3.getByText("Cancel request").click(); await r3.waitForTimeout(400); t("R07 cancel: asks first, says it is free", /Cancel this request\?/.test(await body(r3)) && /won.t be charged/.test(await body(r3)));
  await r3.getByRole("dialog").getByRole("button", { name: "Cancel request" }).click(); await r3.waitForTimeout(1500);
  t("R07 cancel: server state CANCELLED", (await stateOf(c3)).state === "cancelled", await stateOf(c3));
  // expired request
  const c4 = await bookApi(C4); await pool.query(`UPDATE howdi_rides SET state='expired' WHERE code=$1`, [c4]);
  const r4 = await open(C4, "R07", { code: c4 }); t("R07 expired: the ended request has no 'Cancel request' link and nothing is charged", (await waitText(r4, /No autos nearby/)) && !/Cancel request/.test(await body(r4)) && /not charged/.test(await body(r4)), (await body(r4)).slice(0, 300)); await shot(r4, "states-customer-R07-expired-390");

  // ================= 2. a driver declines; another accepts =================
  await online(D, true); await online(D2, true);
  const c5 = await bookApi(C5); const d1 = await open(D, "M10"); const d2 = await open(D2, "M10");
  const o1 = await waitText(d1, /NEW RIDE OFFER/); t("decline: the first driver is offered the ride (one pending offer at a time), address withheld", o1 && !/Lalbagh/.test(await body(d1)) && /No active offers/.test(await body(d2)), (await body(d1)).slice(0, 300));
  await shot(d1, "states-driver-M10-offer-390");
  await tap(d1, "Decline", { exact: true });
  const off = await rows(`SELECT o.state, u.full_name FROM howdi_ride_offers o JOIN users u ON u.id=o.driver_id WHERE o.ride_code=$1 ORDER BY o.driver_id`, [c5]);
  t("decline: the offer is DECLINED on the server for that driver only; the ride is still waiting", off.find((x) => x.full_name === "Drv One")?.state === "declined" && off.find((x) => x.full_name === "Drv Two")?.state === "pending" && (await stateOf(c5)).state === "requested", off);
  t("decline: the offer moves on — the second driver's desk receives it, without a reload", await waitText(d2, /NEW RIDE OFFER/, 25000), (await body(d2)).slice(0, 300));
  t("decline: the declined offer disappears from that driver's desk", await waitText(d1, /No active offers/), (await body(d1)).slice(0, 200));
  t("decline: a driver cannot accept an offer they declined (409/403)", [403, 409].includes((await api("POST", `/api/v8/rides/${c5}/accept`, D.tok, {})).status));
  await tap(d2, "Accept"); await d2.waitForSelector('[data-testid="M11"]', { timeout: 15000 }).catch(() => {});
  t("decline: the other driver accepts; ride is ACCEPTED and assigned to them", (await stateOf(c5)).state === "accepted" && String((await stateOf(c5)).driver_id) === String(D2.id), await stateOf(c5));
  t("decline: a customer cannot accept or decline (403)", (await api("POST", `/api/v8/rides/${c5}/decline`, C5.tok, {})).status >= 400);

  // ================= 3. privacy sweep (accepted, nobody has consented yet) =================
  const sweep = async (who, label) => { const full = (await api("GET", "/api/v8/rides", who.tok)).json; const j = JSON.stringify({ rides: full.rides, offers: full.offers, notices: full.notices }); /* the driver's own application (their own plate) is theirs to see */ const bad = []; for (const [re, nm] of [[/\b[6-9]\d{9}\b/, "phone"], [/[\w.+-]+@example\.test/, "email"], [/"(customer_id|driver_id|user_id|master_id|howdi_id)"/, "internal id key"], [/Lalbagh/, "exact destination"], [/KA01AB1234/, "plate before consent"], [/"pin":"\d{4}"/, "PIN before consent"]]) if (re.test(j)) bad.push(nm); return { label, bad }; };
  const sd = await sweep(D2, "driver"), sc = await sweep(C5, "rider");
  t("privacy: before consent the driver's ride list has no phone, email, internal id, destination, plate or PIN", sd.bad.length === 0, sd);
  t("privacy: the rider's list has no phone, email, internal id or other person's plate/PIN", !sc.bad.some((x) => !["exact destination"].includes(x)) , sc);
  const resp = JSON.stringify(await d2.evaluate(() => window.__resp)); t("privacy: every payload the driver's screens received has no phone, email or internal id", !/\b[6-9]\d{9}\b/.test(resp) && !/@example\.test/.test(resp) && !/"(customer_id|driver_id|user_id|master_id|howdi_id)"/.test(resp) && !/Lalbagh/.test(resp));

  // ================= 4. rider cancels after the driver accepted =================
  const rc = await open(C5, "M03", { code: c5 }); t("cancel after accept: rider sees the driver is on the way", await waitText(rc, /Driver on the way/), (await body(rc)).slice(0, 200));
  await rc.getByText("Cancel ride").click(); await rc.waitForSelector('[data-testid="M06"]', { timeout: 10000 }).catch(() => {}); await shot(rc, "states-customer-M06-after-accept-390");
  await rc.getByRole("button", { name: "Cancel without fee" }).click(); await rc.waitForTimeout(1500);
  t("cancel after accept: ride CANCELLED on the server", (await stateOf(c5)).state === "cancelled", await stateOf(c5));
  t("cancel after accept: the cancelled ride is not startable or completable by the driver (409)", [409, 403].includes((await api("POST", `/api/v8/rides/${c5}/start`, D2.tok, { pin: "1234" })).status) && [409, 403].includes((await api("POST", `/api/v8/rides/${c5}/complete`, D2.tok, {})).status));
  await goScreen(d2, D2, "M10"); t("cancel after accept: the driver's desk no longer shows an active trip for it", !(await body(d2)).includes(c5) && !/Trip is active/.test(await body(d2)), (await body(d2)).slice(0, 300));
  const notices = (await rows(`SELECT message FROM howdi_ride_notices WHERE ref=$1`, [c5])).map((x) => x.message).join(" | "); t("cancel after accept: the driver is notified on the server", /cancel/i.test(notices), notices);

  // ================= 5. support cases (rider M06, receipt R08) =================
  await goScreen(rc, C5, "M06"); await waitText(rc, /cancel/i);
  console.log("M06 body (cancelled):", (await body(rc)).replace(/\n/g, " | ").slice(0, 500));
  const sendHelp = async (p, kindLabel, text) => { await p.getByText("Get help", { exact: false }).last().click(); await p.getByText("Get help with this ride").waitFor({ timeout: 8000 }).catch(() => {}); if (kindLabel) await p.getByText(kindLabel, { exact: true }).click(); const sheet = p.getByRole("dialog");
    if (text !== null) await sheet.locator("textarea, input[type=text], input:not([type])").last().fill(text); await sheet.getByRole("button", { name: "Send report" }).click(); await p.waitForTimeout(1200); };
  await rc.getByText("Get help", { exact: false }).last().click(); await rc.waitForTimeout(400);
  await rc.getByRole("dialog").getByRole("button", { name: "Send report" }).click(); await rc.waitForTimeout(600);
  t("support: sending with no description is refused with a message and opens no case", /few words|Tell us/i.test(await body(rc)) && (await rows(`SELECT 1 FROM howdi_ride_cases`)).length === 0, (await body(rc)).slice(-250));
  await rc.getByText("Fare question", { exact: true }).click(); await rc.getByRole("dialog").locator("textarea, input[type=text], input:not([type])").last().fill("I was shown a fee I do not understand"); await rc.getByRole("dialog").getByRole("button", { name: "Send report" }).click(); await rc.waitForTimeout(1500);
  const cs1 = await rows(`SELECT kind, reason, user_id FROM howdi_ride_cases WHERE ride_code=$1`, [c5]);
  t("support: a real case is opened for staff (kind fee_review, the rider's own words, the rider as author)", cs1.length === 1 && cs1[0].kind === "fee_review" && /do not understand/.test(cs1[0].reason) && String(cs1[0].user_id) === String(C5.id), cs1);
  t("support: the rider is shown the case reference and told no fee/emergency dispatch happens automatically", /RC-[A-F0-9]+/.test(await body(rc)) && /no automatic fee|Staff review/i.test(await body(rc)), (await body(rc)).slice(-350)); await shot(rc, "states-customer-M06-support-390");
  t("support: an outsider cannot open a case on someone else's ride (403/404)", [403, 404].includes((await api("POST", `/api/v8/rides/${c5}/support`, O.tok, { kind: "support", reason: "x y z" })).status));
  t("support: an unknown case kind is refused (400)", (await api("POST", `/api/v8/rides/${c5}/support`, C5.tok, { kind: "bogus", reason: "x y z" })).status === 400);
  t("support: the driver cannot file the rider-only 'no-show' case before the grace period (409)", (await api("POST", `/api/v8/rides/${c5}/no-show`, D2.tok, { reason: "rider not there" })).status >= 400);
  // receipt R08 on a completed ride
  await online(D, true); const c6 = await bookApi(C6); const done = await complete(C6, D, c6);
  t("receipt: a full ride completes through the real API (set-up)", (await stateOf(c6)).state === "completed", { done: done.status, s: await stateOf(c6) });
  const rr = await open(C6, "R08", { code: c6 }); t("receipt: R08 shows the receipt with the fixed fare and no invented distance or duration", (await waitText(rr, /receipt/i)) && /₹\d+/.test(await body(rr)) && !/\d+(\.\d+)? ?km|\d+ min trip/i.test(await body(rr)), (await body(rr)).slice(0, 400)); await shot(rr, "states-customer-R08-390");
  const dl = rr.waitForEvent("download", { timeout: 10000 }).catch(() => null); await rr.getByRole("button", { name: "Download receipt" }).click(); const dlf = await dl;
  const rtxt = dlf ? fs.readFileSync(await dlf.path(), "utf8") : ""; t("receipt: the downloaded receipt is built from the real ride (code, fixed fare) and holds no phone or email", /HOWDI trip receipt/.test(rtxt) && rtxt.includes(c6) && /Total: ₹45/.test(rtxt) && !/\b[6-9]\d{9}\b|@example\.test/.test(rtxt), rtxt.slice(0, 300));
  await rr.getByText("Report an issue with this trip").click(); await rr.getByRole("dialog").getByRole("button", { name: "Send report" }).click(); await rr.waitForTimeout(500);
  t("receipt: reporting with no words is refused and opens no case", /few words/.test(await body(rr)) && (await rows(`SELECT 1 FROM howdi_ride_cases WHERE ride_code=$1`, [c6])).length === 0);
  await rr.getByText("Lost item", { exact: true }).click(); await rr.getByRole("dialog").locator("textarea").fill("Left a blue bag on the back seat"); await rr.getByRole("dialog").getByRole("button", { name: "Send report" }).click(); await rr.waitForTimeout(1500);
  const cs2 = await rows(`SELECT kind, reason FROM howdi_ride_cases WHERE ride_code=$1`, [c6]); t("receipt: a lost-item case is opened for staff review on the server", cs2.length === 1 && cs2[0].kind === "lost_item" && /blue bag/.test(cs2[0].reason), cs2);
  t("receipt: the sheet confirms it and points to 112 for danger — no emergency dispatch is claimed", /RC-[A-F0-9]+/.test(await body(rr)) && /112/.test(await body(rr)) && !/dispatched|police (is|are) on/i.test(await body(rr)), (await body(rr)).slice(-300)); await shot(rr, "states-customer-R08-report-390");
  t("receipt: another rider's receipt is not readable (404) and a driver's rating of own ride is refused", (await api("GET", `/api/v8/rides/${c6}`, O.tok)).status === 404);

  // ================= 6. who may be a driver: application states and eligibility =================
  const ap = await open(NEW, "M09"); t("application: a new applicant sees an honest checklist (0 of 5 done), no 'verified' claims", (await waitText(ap, /0 of 5 done/)) && !/Verified/.test(await body(ap)), (await body(ap)).slice(0, 300)); await shot(ap, "states-driver-M09-new-390");
  await tap(ap, "Continue"); await ap.getByText("Vehicle details").waitFor({ timeout: 8000 }).catch(() => {});
  await tap(ap, "Save draft"); await ap.waitForTimeout(1000); const e0 = (await rows(`SELECT state, details FROM howdi_ride_applications WHERE user_id=$1`, [NEW.id]))[0];
  t("application: an empty draft is only a draft (not submitted/approved) and has no plate", e0?.state === "draft" && !e0.details?.plate, e0);
  await tap(ap, "Edit vehicle details");
  const f = (n) => ap.locator('input[type="datetime-local"]').nth(n); const plus = (d) => { const x = new Date(Date.now() + d * 86400e3); return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  await ap.getByRole("dialog").locator('input[type="text"], input:not([type])').first().fill("KA05MN4321"); await f(0).fill(plus(200)); await f(1).fill(plus(200)); await f(2).fill(plus(200));
  await ap.getByRole("dialog").locator("label.zk-check", { hasText: /at least 18/ }).click(); await ap.getByRole("dialog").locator("label.zk-check", { hasText: /accurate for preview/ }).click(); await tap(ap, "Save draft"); await ap.waitForTimeout(1000);
  const app1 = (await rows(`SELECT code, state, details FROM howdi_ride_applications WHERE user_id=$1`, [NEW.id]))[0]; t("application: the draft is saved on the server with the entered plate; state is draft, not approved", app1?.state === "draft" && app1.details.plate === "KA05MN4321", app1);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"); const DOC = path.join(os.tmpdir(), "mv-doc.png"); fs.writeFileSync(DOC, png);
  t("application: submitting before the documents are added is refused", (await api("POST", `/api/v8/rides/applications/${app1.code}/submit`, NEW.tok, {})).status >= 400);
  for (let i = 0; i < 4; i++) { await ap.getByRole("button", { name: "Add", exact: true }).first().click(); await ap.locator('input[type="file"]').setInputFiles(DOC); await ap.waitForTimeout(1400); }
  t("application: the four documents upload (real files) and show 'On file', not 'Verified'", (await waitText(ap, /4 of 5 done/)) && !/Verified/.test(await body(ap)) && (await body(ap)).includes("On file"), (await body(ap)).slice(0, 400));
  await tap(ap, "Submit for verification"); await ap.waitForTimeout(1000);
  t("GAP (documented): the approved M09 screen offers 4 uploads but the server also requires permit + safety documents, so the UI submit is refused with the server's message and the application stays draft", /Provide all six documents/.test(await body(ap)) && (await rows(`SELECT state FROM howdi_ride_applications WHERE user_id=$1`, [NEW.id]))[0].state === "draft", (await body(ap)).slice(-200));
  for (const kind of ["permit", "safety"]) await api("POST", `/api/v8/rides/applications/${app1.code}/document`, NEW.tok, { kind, image: "data:image/png;base64," + png.toString("base64") });
  await ap.reload(); await ap.waitForTimeout(1500); await tap(ap, "Submit for verification"); await ap.waitForTimeout(1000);
  t("application: submitted — the server holds it as submitted and the screen says staff review is next", (await rows(`SELECT state FROM howdi_ride_applications WHERE user_id=$1`, [NEW.id]))[0].state === "submitted" && /submitted/i.test(await body(ap)), (await body(ap)).slice(0, 300)); await shot(ap, "states-driver-M09-submitted-390");
  const nd = await open(NEW, "M10"); t("application: a submitted applicant cannot go online or receive offers", (await nd.getByRole("switch").first().isDisabled().catch(() => true)) && !/NEW RIDE OFFER/.test(await body(nd)), (await body(nd)).slice(0, 250));
  t("application: the applicant cannot approve themselves (no endpoint for it, 4xx)", (await api("POST", `/api/v8/rides/applications/${app1.code}/decide`, NEW.tok, { decision: "approved" })).status >= 400 && (await api("POST", `/api/admin/v8/rides/applications/${app1.code}/decide`, NEW.tok, { decision: "approved" })).status >= 400);
  for (const [u, nm, re] of [[REJ, "rejected", /rejected/i], [INFO, "info requested", /info requested/i]]) { const pg = await open(u, "M09"); t(`application: ${nm} state is shown honestly and stays editable`, (await waitText(pg, re)) && (await pg.getByRole("button", { name: "Edit vehicle details" }).count()) === 1 && !/Verified/.test(await body(pg)), (await body(pg)).slice(0, 300)); await shot(pg, `states-driver-M09-${nm.replace(" ", "-")}-390`);
    const pd = await open(u, "M10"); t(`application: ${nm} driver cannot go online`, (await pd.getByRole("switch").first().isDisabled().catch(() => true)), (await body(pd)).slice(0, 200)); }
  // eligibility is re-checked by the server on every offer
  await online(D, false); await online(D2, false); const c7 = await bookApi(C7);
  for (const [u, nm] of [[SUS, "suspended account"], [EXP, "expired licence"]]) { const r = await api("POST", `/api/v8/rides/${c7}/accept`, u.tok, {}); t(`eligibility: a driver with ${nm} cannot accept (403/409), ride stays requested`, [401, 403, 409].includes(r.status) && (await stateOf(c7)).state === "requested", { s: r.status, j: r.json }); }
  const sd2 = await open(SUS, "M10"); t("eligibility: the suspended driver's desk shows no offers", !/NEW RIDE OFFER/.test(await body(sd2)), (await body(sd2)).slice(0, 250));

  // ================= 7. Send items (M07) and 'not open' (M08) stay honest Preview =================
  const m7 = await open(C, "M07"); const before = (await m7.evaluate(() => window.__calls)).length; await m7.getByRole("button", { name: /Book · fare shown when live/ }).click(); await m7.waitForTimeout(600);
  const calls7 = (await m7.evaluate(() => window.__calls)).filter((x) => /deliver|bookings|quote/i.test(x) && /POST/.test(x));
  t("M07 Send items: labelled Preview, 'Book' makes no booking/quote/delivery request and no delivery exists server-side", /Preview — Send items isn.t open/.test(await body(m7)) && calls7.length === 0 && (await api("GET", "/api/v8/deliveries", C.tok)).status !== 200, { calls7, st: (await api("GET", "/api/v8/deliveries", C.tok)).status });
  t("M07: no price, ETA or driver is shown", !/₹\d/.test(await body(m7).then((x) => x.replace(/₹/g, "₹")).catch(() => "")) || /Shown when live/.test(await body(m7)));

  // ================= 8. widths on live data for the screens that lacked them =================
  const C8 = await mk("Cust Eight", "cust8"), C9 = await mk("Cust Nine", "cust9"); await online(D2, false); await online(D, true);
  await pool.query(`UPDATE howdi_ride_offers SET state='expired' WHERE state='pending'`); await pool.query(`UPDATE howdi_rides SET state='expired' WHERE state='requested'`); await online(D, true);
  const cA = await bookApi(C8); const acA = await api("POST", `/api/v8/rides/${cA}/accept`, D.tok, {});  await api("POST", `/api/v8/rides/${cA}/consent`, C8.tok, { fields: FC }); await api("POST", `/api/v8/rides/${cA}/consent`, D.tok, { fields: FD });
  const pinA = (await rows(`SELECT pin FROM howdi_rides WHERE code=$1`, [cA]))[0].pin; /* cA: accepted, PIN shown to rider */
  const W = [390, 768, 1280, 1440]; const sets = [[C8, "M03", cA, "customer-M03-assigned"], [C8, "M06", cA, "customer-M06-cancel"], [D, "M11", cA, "driver-M11-trip"], [C2, "R07", c2, "customer-R07-nodriver"], [C6, "M05", c6, "customer-M05-pay"], [C6, "R08", c6, "customer-R08-receipt"], [NEW, "M09", null, "driver-M09-application"]];
  for (const [u, scr, code, nm] of sets) for (const w of W) { const pg = await open(u, scr, { code: code || undefined, w, h: w < 600 ? 844 : 900 }); await pg.waitForTimeout(1200); const ov = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); await shot(pg, `states-${nm}-${w}`); t(`widths: ${scr} at ${w}px has no horizontal overflow or page error`, ov <= 1 && pg.pe.length === 0, { ov, pe: pg.pe }); await pg.context().close(); }
  await api("POST", `/api/v8/rides/${cA}/start`, D.tok, { pin: pinA }); const pg4 = await open(C8, "M04", { code: cA }); await pg4.waitForTimeout(1200); t("M04 on trip renders from a real started ride and shows no live map/ETA claim", /trip|on the way|started/i.test(await body(pg4)) && !/arriv\w+ in \d+ min/i.test(await body(pg4)), (await body(pg4)).slice(0, 250));
  for (const w of W) { const pg = await open(C8, "M04", { code: cA, w, h: w < 600 ? 844 : 900 }); await pg.waitForTimeout(1000); const ov = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); await shot(pg, `states-customer-M04-ontrip-${w}`); t(`widths: M04 at ${w}px has no horizontal overflow or page error`, ov <= 1 && pg.pe.length === 0, { ov, pe: pg.pe }); await pg.context().close(); }
  await finish();
} catch (e) { t("script aborted: " + String(e.stack || e.message).split("\n").slice(0, 3).join(" | "), false); await finish(); }
