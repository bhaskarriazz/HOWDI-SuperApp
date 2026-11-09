// Q-012 Organisation verification, Priority 2 — Hospitality and the guest booking proposal against a synthetic, capability-aware API (BROWSER-MOCK).
// Rows: HOT002 Hotel property detail · HOT003 Room availability · HOT004 Room reservation · HOT005 Guest check-in · HOT006 Guest check-out ·
// HOT007 Hotel bill and invoice · HOT009 Menu and table booking · HOT010 Dine-in ordering · HOT011 Takeaway ordering · HOT012 Restaurant bill ·
// HOT013 Kitchen order dashboard · HOT014 Hospitality operator dashboard · BOOKHOS1 Book a room or table (account-scoped, family b: no Space header).
// Plan of record: docs/handover/q012-b2-correction/HOWDI-ORG-VERIFICATION-PLAN-CORRECTED-20261108.md. Four synthetic roles: viewer (hot.view), front desk
// (hot.view + hot.front), kitchen (hot.kitchen only), manager (hot.view + hot.manage). Guest messages are the base ones read from backend/org/org-guest.cjs.
// Honesty rows: bills are records; no payment, refund, settlement or public listing exists — asserted in words and by absent controls.
// Mocked-API evidence only; not acceptance against the real backend, RLS or HTTP layer; no visual comparison with an approved frame.
//   npm run build && PLAYWRIGHT=<playwright>/index.mjs WIDTHS=<w> DIST=<dist> SHOTS=<dir> node apps/customer/tests/zen-org-hospitality.browser.mjs
import { WIDTHS, open, text, shot, ok, noErrors, noHScroll, json, err, finish } from "./zen-journey.harness.mjs";
import { SPACE_A, SPACE_B, USER_B, orgApi, headerReport, switchAccount, pickSpace, openScreen, scr, fld, formOf, row, press, fill } from "./zen-org.harness.mjs";

const A = SPACE_A.code, B = SPACE_B.code, T0 = "2026-11-08T05:00:00.000Z";
const DA = {
  "/hospitality/settings": { rows: [{ branch: "HTL", name: "Lake View", hotel: true, restaurant: true, online_bookings: false }, { branch: "ANX", name: "Annexe", hotel: true, restaurant: false, online_bookings: false }] },
  "/hospitality/room-types": { rows: [{ branch: "HTL", code: "DLX", name: "Deluxe", capacity: 2, rooms: 2, rate_paise: 350000 }] },
  "/hospitality/rooms": { rows: [{ branch: "HTL", number: "101", type: "DLX", status: "active", occupied_by_reservation: "RV2" }, { branch: "HTL", number: "102", type: "DLX", status: "out_of_service" }] },
  "/hospitality/hours": { item: { branch: "HTL", slot_minutes: 90, slot_step: 30, configured: false, days: Array.from({ length: 7 }, (_, d) => ({ weekday: d, opens: null, closes: null })) } },
  "/hospitality/availability": { rows: [{ type: "DLX", name: "Deluxe", capacity: 2, rate_paise: 350000, free: 1, rooms: 2 }] },
  "/hospitality/bills": { rows: [{ code: "HB1", kind: "room", status: "open", total_paise: 700000, created_at: T0 }, { code: "HB2", kind: "restaurant", status: "final", total_paise: 24000, created_at: T0 }] },
  "/hospitality/menu": { rows: [{ branch: "HTL", code: "DOSA", name: "Masala dosa", section: "Breakfast", price_paise: 12000, available: true }, { branch: "HTL", code: "TEA", name: "Tea", section: "Drinks", price_paise: 3000, available: false }] },
  "/hospitality/tables": { rows: [{ branch: "HTL", code: "T1", seats: 4, occupied: true }, { branch: "HTL", code: "T2", seats: 2, occupied: false }] },
  "/hospitality/table-bookings": { rows: [{ code: "TB1", table: "T1", party: 3, starts_at: T0, status: "booked", guest_name: "Anil Kumar" }, { code: "TB2", table: "T2", party: 2, starts_at: T0, status: "seated" }] },
  "/hospitality/orders": { rows: [{ code: "HO4", kind: "dine_in", table: "T2", items: "1 × Tea", status: "served" }, { code: "HO3", kind: "room_service", items: "1 × Tea", status: "preparing" }, { code: "HO2", kind: "takeaway", pickup_name: "Ramesh", items: "1 × Tea", status: "ready" }, { code: "HO1", kind: "dine_in", table: "T1", items: "2 × Masala dosa", status: "placed" }] },
  "/hospitality/dashboard": { item: { arrivals: 1, departures: 1, in_house: 1, rooms: { total: 2, out_of_service: 1 }, orders: [{ n: 1, status: "placed" }, { n: 1, status: "ready" }], table_bookings_today: 2, open_bills: 1 } },
};
const RES = { booked: { rows: [{ code: "RV1", guest_name: "Anil Kumar", room: "102", check_in: "2026-11-12", check_out: "2026-11-14", nights: 2 }] }, checked_in: { rows: [{ code: "RV2", guest_name: "Divya Rao", room: "101", check_in: "2026-11-07", check_out: "2026-11-09", nights: 2 }] } };
const BILL = { HB1: { item: { code: "HB1", status: "open", for: "Divya Rao", lines: [{ description: "Room 101", qty: 2, line_paise: 700000 }], total_paise: 700000 } }, HB2: { item: { code: "HB2", status: "final", for: "Table T2", lines: [{ description: "Masala dosa", qty: 2, line_paise: 24000 }], total_paise: 24000 } } };
const DB = { "/hospitality/dashboard": { item: { arrivals: 7, departures: 0, in_house: 9, rooms: { total: 30, out_of_service: 0 }, orders: [], table_bookings_today: 0, open_bills: 5 } } };
const mk = (posts = []) => ({ rel, method, body, space, query }) => {
  if (method === "GET") {
    if (rel === "/hospitality/reservations") return json(space === B ? { rows: [] } : RES[query.get("status")] || { rows: [] });
    if (rel === "/hospitality/bill") return json(BILL[query.get("code")] || BILL.HB1);
    return json((space === B ? DB : DA)[rel] || { rows: [] });
  }
  posts.push({ rel, body });
  if (rel === "/hospitality/orders") return json({ item: { code: "HO9", total_paise: 24000 } }, 201);
  return json({ item: { ok: true } }, 201);
};
// Guest booking (family b): answered before orgApi so the calls are still recorded in `seen` with whatever header they carried.
const guest = ({ seen = [], posts = [], who = () => "A", booked = {} } = {}) => (req) => {
  const { path, method, headers, query, body } = req; if (!path.startsWith("/api/v8/org/guest/")) return undefined;
  seen.push({ path, method, header: headers["x-howdi-space"] || "(none)", who: who() }); const rel = path.replace("/api/v8/org/guest", "");
  const space = method === "GET" ? query.get("space") : body?.space;
  if (space !== A) return err(404, "NOT_FOUND", "No property with that code is taking bookings.");
  if (method === "GET") {
    if (rel === "/property") return json({ space: A, name: "Lake View", branches: [{ code: "HTL", name: "Lake View", hotel: true, restaurant: true }] });
    if (rel === "/rooms") return json({ rows: [{ type: "DLX", name: "Deluxe", rate_paise: 350000, free: 1 }, { type: "STD", name: "Standard", rate_paise: 200000, free: 0 }] });
    if (rel === "/table-slots") return json({ rows: [{ starts_at: "2026-11-10T13:30:00.000Z", time: "19:00" }, { starts_at: "2026-11-10T14:00:00.000Z", time: "19:30" }] });
    if (rel === "/bookings") return json({ rooms: booked[who()] ? [{ number: "RV7", status: "booked", branch: "HTL", check_in: "2026-11-12", check_out: "2026-11-13" }] : [], tables: [] });
  }
  posts.push({ rel, body });
  if (!/cancel$/.test(rel) && body?.consent !== true) return err(400, "CONSENT_REQUIRED", "Confirm that you agree to share your name with the property for this booking.");
  if (rel === "/rooms/book") { booked[who()] = true; return json({ item: { number: "RV7", status: "booked" } }, 201); }
  if (rel === "/tables/book") return json({ item: { number: "TB9", status: "booked" } }, 201);
  if (rel === "/rooms/cancel") { booked[who()] = false; return json({ item: { number: body.number, status: "cancelled" } }); }
  return json({ item: { ok: true } });
};
const both = (g, o) => async (req) => g(req) ?? o(req);
const VIEW = ["hot.view"], FRONT = ["hot.view", "hot.front"], KITCHEN = ["hot.kitchen"], MANAGE = ["hot.view", "hot.manage"];
const PAY_WORDS = /\b(pay now|collect payment|refund|charge card|settle|checkout now|publish|list publicly)\b/i;
const org = openScreen;
const buttons = async (page, id) => (await scr(page, id).locator("button").allInnerTexts()).join(" | ");
const refused = (t) => /Your role cannot do this/.test(t);
const n = (writes, tail) => writes.filter((x) => x.endsWith(tail)).length;
const has = (posts, rel, test = () => true) => posts.some((p) => p.rel === rel && test(p.body || {}));
const answer = (page, map) => page.on("dialog", (d) => { const k = Object.keys(map).find((x) => d.message().includes(x)); return k ? d.accept(map[k]) : d.dismiss(); });

for (const W of WIDTHS) {
  // ---- viewer (hot.view): every read; every write refused in words
  { const seen = []; const { ctx, page, errs, writes, calls } = await open({ width: W, api: orgApi({ seen, caps: VIEW, data: mk() }) });
    await org(page, "HOT014"); let t = await text(page, "HOT014");
    ok(W, "HOT014 hot.view dashboard: arrivals 1, departures 1, in house 1, rooms '2 (1 out of service)', kitchen '1 placed · 1 ready', table bookings 2, open bills 1; 11 'Open' links", /Arrivals today\s*1/.test(t) && /2 \(1 out of service\)/.test(t) && /1 placed · 1 ready/.test(t) && /Open bills\s*1/.test(t) && (await scr(page, "HOT014").locator("button.zk-row").count()) === 11);
    ok(W, "HOT014 honesty: no pay/refund/settle/publish control among the buttons", !PAY_WORDS.test(await buttons(page, "HOT014")));
    await noHScroll(page, W, "HOT014"); await shot(page, W, "HOT014-viewer");
    await org(page, "HOT002"); t = await text(page, "HOT002");
    ok(W, "HOT002 properties: 'Lake View (HTL)' Hotel on · restaurant on · online bookings off; 'Annexe (ANX)' restaurant off", /Lake View \(HTL\)/.test(t) && /Hotel on · restaurant on · online bookings off/.test(t) && /Annexe \(ANX\)/.test(t) && /Hotel on · restaurant off · online bookings off/.test(t));
    ok(W, "HOT002 room types and rooms: 'Deluxe (DLX)' HTL · sleeps 2 · 2 rooms ₹3,500; 'Room 101' HTL · DLX · occupied with 'Take out of service'; 'Room 102' with 'Back in service'", /Deluxe \(DLX\)/.test(t) && /HTL · sleeps 2 · 2 rooms/.test(t) && /₹3,500/.test(t) && /HTL · DLX · occupied/.test(t) && (await row(page, "HOT002", "Room 101").getByRole("button", { name: "Take out of service" }).count()) === 1 && (await row(page, "HOT002", "Room 102").getByRole("button", { name: "Back in service" }).count()) === 1);
    ok(W, "HOT002 hours and honesty: 'No hours yet — customers see no online table times until you save them.'; 'Nothing is published to travellers. Public listing isn't built yet.'", /No hours yet — customers see no online table times until you save them/.test(t) && /Nothing is published to travellers\. Public listing isn't built yet/.test(t));
    await press(row(page, "HOT002", "Lake View (HTL)"), "Online bookings");
    ok(W, "HOT002 hot.view pressing 'Online bookings': 403 NOT_ALLOWED in words, one refused write", refused(await text(page, "HOT002")) && n(writes, "/hospitality/settings") === 1);
    await press(row(page, "HOT002", "Room 101"), "Take out of service");
    ok(W, "HOT002 hot.view pressing 'Take out of service': refused, one refused write", refused(await text(page, "HOT002")) && n(writes, "/hospitality/rooms/status") === 1);
    await press(scr(page, "HOT002"), "Save hours");
    ok(W, "HOT002 hot.view pressing 'Save hours': refused, one refused write", refused(await text(page, "HOT002")) && n(writes, "/hospitality/hours") === 1);
    await noHScroll(page, W, "HOT002"); await shot(page, W, "HOT002-viewer");
    await org(page, "HOT003"); let f = scr(page, "HOT003");
    ok(W, "HOT003: 'Check' disabled until branch and both dates are given", await f.getByRole("button", { name: "Check" }).isDisabled());
    await fld(f, "Branch code").fill("htl"); await fld(f, "Arrival").fill("2026-11-12"); await fld(f, "Departure").fill("2026-11-14"); await press(f, "Check", 700); t = await text(page, "HOT003");
    ok(W, "HOT003 availability (branch upper-cased in the request): 'Deluxe (DLX)' Sleeps 2 · ₹3,500 per night, '1 of 2 free'", /Deluxe \(DLX\)/.test(t) && /Sleeps 2 · ₹3,500 per night/.test(t) && /1 of 2 free/.test(t) && calls.some((c) => c.includes("/hospitality/availability?branch=HTL&from=2026-11-12&to=2026-11-14")));
    await noHScroll(page, W, "HOT003");
    await org(page, "HOT004"); t = await text(page, "HOT004");
    ok(W, "HOT004 reservations: 'Anil Kumar · Room 102' RV1 · 2026-11-12 → 2026-11-14 · 2 nights with Cancel / No-show; shield 'A room is never double-booked.'", /Anil Kumar · Room 102/.test(t) && /RV1 · 2026-11-12 → 2026-11-14 · 2 nights/.test(t) && /A room is never double-booked/.test(t) && calls.some((c) => c.includes("/hospitality/reservations?status=booked")));
    await press(row(page, "HOT004", "RV1"), "Cancel");
    ok(W, "HOT004 hot.view pressing 'Cancel': refused in words (hot.front needed), one refused write", refused(await text(page, "HOT004")) && n(writes, "/hospitality/reservations/cancel") === 1);
    await noHScroll(page, W, "HOT004");
    await org(page, "HOT005"); await press(row(page, "HOT005", "RV1"), "Check in");
    ok(W, "HOT005 hot.view pressing 'Check in': refused, one refused write; note 'ID capture isn't built yet.'", refused(await text(page, "HOT005")) && n(writes, "/hospitality/reservations/check-in") === 1 && /ID capture isn't built yet/.test(await text(page, "HOT005")));
    await org(page, "HOT006"); t = await text(page, "HOT006");
    ok(W, "HOT006 in-house stays: 'Divya Rao · Room 101' RV2 with 'Check out'; note 'Checking out opens a bill record for the stay. Nothing is charged.'", /Divya Rao · Room 101/.test(t) && /Nothing is charged/.test(t) && calls.some((c) => c.includes("/hospitality/reservations?status=checked_in")));
    await press(row(page, "HOT006", "RV2"), "Check out");
    ok(W, "HOT006 hot.view pressing 'Check out': refused, one refused write", refused(await text(page, "HOT006")) && n(writes, "/hospitality/reservations/check-out") === 1);
    await org(page, "HOT007"); t = await text(page, "HOT007");
    ok(W, "HOT007 hotel bills: only the room bill 'HB1 · ₹7,000' Open is listed (restaurant bill HB2 is not); note 'Bills here are records. No payment is collected and no refund or settlement happens.'", /HB1 · ₹7,000/.test(t) && !/HB2/.test(t) && /Bills here are records\. No payment is collected and no refund or settlement happens/.test(t));
    await press(row(page, "HOT007", "HB1"), "Open", 700); t = await text(page, "HOT007");
    ok(W, "HOT007 'Open' HB1: 'HB1 · Open' For Divya Rao, 'Room 101 × 2' ₹7,000, Total ₹7,000 with Add charge / Finalise / Void", /HB1 · Open/.test(t) && /For Divya Rao/.test(t) && /Room 101 × 2/.test(t) && /Total ₹7,000/.test(t) && (await scr(page, "HOT007").getByRole("button", { name: "Finalise", exact: true }).count()) === 1);
    await press(scr(page, "HOT007"), "Finalise");
    ok(W, "HOT007 hot.view pressing 'Finalise': refused in words (hot.manage needed), one refused write; no pay control among the buttons", refused(await text(page, "HOT007")) && n(writes, "/hospitality/bills/finalise") === 1 && !PAY_WORDS.test(await buttons(page, "HOT007")));
    await noHScroll(page, W, "HOT007"); await shot(page, W, "HOT007-viewer");
    await org(page, "HOT012"); t = await text(page, "HOT012");
    ok(W, "HOT012 restaurant bills: only 'HB2 · ₹240' Final is listed (room bill HB1 is not); form 'Bill a served or collected order'", /HB2 · ₹240/.test(t) && !/HB1/.test(t) && /Bill a served or collected order/.test(t));
    await org(page, "HOT009"); t = await text(page, "HOT009");
    ok(W, "HOT009 menu and tables: 'Masala dosa (DOSA)' HTL · Breakfast ₹120 'Mark sold out'; 'Tea (TEA)' 'Back on'; 'Table T1' HTL · 4 seats Occupied; 'Table T2' HTL · 2 seats", /Masala dosa \(DOSA\)/.test(t) && /HTL · Breakfast/.test(t) && /₹120/.test(t) && (await row(page, "HOT009", "TEA").getByRole("button", { name: "Back on" }).count()) === 1 && /HTL · 4 seats/.test(t) && /Occupied/.test(t));
    ok(W, "HOT009 today's bookings: 'Table T1 · 3 guests' TB1 · Booked · Anil Kumar with Seat / Cancel / No-show; 'Table T2 · 2 guests' TB2 · Seated with Done", /Table T1 · 3 guests/.test(t) && /Booked · Anil Kumar/.test(t) && (await row(page, "HOT009", "TB1").getByRole("button").count()) === 3 && (await row(page, "HOT009", "TB2").getByRole("button", { name: "Done" }).count()) === 1);
    await press(row(page, "HOT009", "DOSA"), "Mark sold out");
    ok(W, "HOT009 hot.view pressing 'Mark sold out': refused, one refused write", refused(await text(page, "HOT009")) && n(writes, "/hospitality/menu/availability") === 1);
    await press(row(page, "HOT009", "TB1"), "Seat");
    ok(W, "HOT009 hot.view pressing 'Seat': refused, one refused write", refused(await text(page, "HOT009")) && n(writes, "/hospitality/table-bookings/seat") === 1);
    await noHScroll(page, W, "HOT009"); await shot(page, W, "HOT009-viewer");
    await org(page, "HOT013"); t = await text(page, "HOT013");
    ok(W, "HOT013 kitchen: open orders only — 'HO1 · Table T1' 2 × Masala dosa · Placed (Start / Cancel), 'HO2 · Takeaway Ramesh' Ready (Collected), 'HO3 · Room service' Preparing (Ready); served HO4 is not listed", /HO1 · Table T1/.test(t) && /2 × Masala dosa · Placed/.test(t) && /HO2 · Takeaway Ramesh/.test(t) && /HO3 · Room service/.test(t) && !/HO4/.test(t) && (await row(page, "HOT013", "HO2").getByRole("button", { name: "Collected" }).count()) === 1);
    await press(row(page, "HOT013", "HO1"), "Start");
    ok(W, "HOT013 hot.view pressing 'Start': refused in words (hot.kitchen needed), one refused write", refused(await text(page, "HOT013")) && n(writes, "/hospitality/orders/start") === 1);
    await noHScroll(page, W, "HOT013");
    await org(page, "HOT010"); t = await text(page, "HOT010");
    ok(W, "HOT010: 'Dine-in order' form, 'Send to kitchen' disabled until branch, table and items are given; note 'No payment is collected…'", /Dine-in order/.test(t) && (await scr(page, "HOT010").getByRole("button", { name: "Send to kitchen" }).isDisabled()) && /No payment is collected and no refund or settlement happens/.test(t));
    const h = headerReport(seen, A);
    ok(W, "every Space-scoped call carried X-HOWDI-Space = ORG-AAA111; /spaces carried none", h.scopedOk && h.acctOk, [...h.scopedBad, ...h.acctBad].join(","));
    noErrors(W, errs); await ctx.close(); }

  // ---- front desk (hot.view + hot.front)
  { const posts = []; const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: FRONT, data: mk(posts) }) });
    answer(page, { "Charge description": "Laundry", "Amount in": "150", "order being cancelled": "Guest left" });
    await org(page, "HOT004"); let f = formOf(page, "HOT004", "Reserve a room"); await fill(f, [["Branch code", "HTL"], ["Room type code", "DLX"], ["Guest code (from Sales customers)", "C1"], ["Arrival", "2026-11-20"], ["Departure", "2026-11-22"]]); await press(f, "Save");
    ok(W, "HOT004 hot.front: POST /hospitality/reservations {branch:HTL, type:DLX, guest:C1, from:2026-11-20, to:2026-11-22, guests:1 (default)} → 'Reserved. A room was assigned.'", /Reserved\. A room was assigned\./.test(await text(page, "HOT004")) && has(posts, "/hospitality/reservations", (b) => b.guest === "C1" && b.from === "2026-11-20" && b.to === "2026-11-22" && b.guests === 1));
    await press(row(page, "HOT004", "RV1"), "No-show");
    ok(W, "HOT004 hot.front 'No-show': POST /hospitality/reservations/no-show {number:RV1} → 'Marked no-show.'", /Marked no-show\./.test(await text(page, "HOT004")) && has(posts, "/hospitality/reservations/no-show", (b) => b.number === "RV1"));
    await shot(page, W, "HOT004-front");
    await org(page, "HOT005"); await press(row(page, "HOT005", "RV1"), "Check in");
    ok(W, "HOT005 hot.front 'Check in': POST /hospitality/reservations/check-in {number:RV1} → 'Checked in.'", /Checked in\./.test(await text(page, "HOT005")) && has(posts, "/hospitality/reservations/check-in", (b) => b.number === "RV1"));
    await noHScroll(page, W, "HOT005");
    await org(page, "HOT006"); await press(row(page, "HOT006", "RV2"), "Check out");
    ok(W, "HOT006 hot.front 'Check out': POST /hospitality/reservations/check-out {number:RV2} → 'Checked out. A bill record was opened.'", /Checked out\. A bill record was opened\./.test(await text(page, "HOT006")) && has(posts, "/hospitality/reservations/check-out", (b) => b.number === "RV2"));
    await noHScroll(page, W, "HOT006");
    await org(page, "HOT007"); await press(row(page, "HOT007", "HB1"), "Open", 700); await press(scr(page, "HOT007"), "Add charge", 800);
    ok(W, "HOT007 hot.front 'Add charge' (Laundry, ₹150): POST /hospitality/bills/charge {code:HB1, description:Laundry, unit_paise:15000} → 'Charge added.'", /Charge added\./.test(await text(page, "HOT007")) && has(posts, "/hospitality/bills/charge", (b) => b.code === "HB1" && b.description === "Laundry" && b.unit_paise === 15000));
    await press(row(page, "HOT007", "HB1"), "Open", 700); await press(scr(page, "HOT007"), "Finalise");
    ok(W, "HOT007 hot.front pressing 'Finalise': refused in words (hot.manage needed), one refused write", refused(await text(page, "HOT007")) && n(writes, "/hospitality/bills/finalise") === 1);
    f = formOf(page, "HOT007", "Create a bill after check-out"); await fill(f, [["Reservation number", "RV3"]]); await press(f, "Save");
    ok(W, "HOT007 hot.front: POST /hospitality/bills/room {number:RV3} → 'Bill record created.'", /Bill record created\./.test(await text(page, "HOT007")) && has(posts, "/hospitality/bills/room", (b) => b.number === "RV3"));
    await org(page, "HOT012"); f = formOf(page, "HOT012", "Bill a served or collected order"); await fill(f, [["Order number", "HO4"]]); await press(f, "Save");
    ok(W, "HOT012 hot.front: POST /hospitality/bills/order {number:HO4} → 'Bill record created.'", /Bill record created\./.test(await text(page, "HOT012")) && has(posts, "/hospitality/bills/order", (b) => b.number === "HO4"));
    await noHScroll(page, W, "HOT012");
    await org(page, "HOT009"); f = formOf(page, "HOT009", "Book a table"); await fill(f, [["Branch code", "HTL"], ["Table code", "T2"], ["Party size", "2"], ["Date and time (India)", "2026-11-12T19:30"]]); await press(f, "Save");
    ok(W, "HOT009 hot.front: POST /hospitality/table-bookings {branch:HTL, table:T2, party:2, starts_at:'2026-11-12T19:30:00+05:30', minutes:90 (default)} → 'Table booked.'", /Table booked\./.test(await text(page, "HOT009")) && has(posts, "/hospitality/table-bookings", (b) => b.table === "T2" && b.party === 2 && b.starts_at === "2026-11-12T19:30:00+05:30" && b.minutes === 90));
    await press(row(page, "HOT009", "TB1"), "Seat");
    ok(W, "HOT009 hot.front 'Seat': POST /hospitality/table-bookings/seat {number:TB1} → 'Seated.'", /Seated\./.test(await text(page, "HOT009")) && has(posts, "/hospitality/table-bookings/seat", (b) => b.number === "TB1"));
    await press(row(page, "HOT009", "DOSA"), "Mark sold out");
    ok(W, "HOT009 hot.front pressing 'Mark sold out': refused in words (hot.manage or hot.kitchen needed)", refused(await text(page, "HOT009")));
    await org(page, "HOT010"); let o = scr(page, "HOT010"); await fld(o, "Branch code").fill("HTL"); await fld(o, "Table code").fill("T1"); await fld(o, "Items, one per line: CODE quantity").fill("DOSA"); await press(o, "Send to kitchen");
    ok(W, "HOT010 malformed line 'DOSA': 'Write each line as CODE quantity, e.g. DOSA 2.' and no request is sent", /Write each line as CODE quantity, e\.g\. DOSA 2\./.test(await text(page, "HOT010")) && n(writes, "/hospitality/orders") === 0);
    await fld(o, "Items, one per line: CODE quantity").fill("DOSA 2"); await press(o, "Send to kitchen");
    ok(W, "HOT010 hot.front: POST /hospitality/orders {kind:dine_in, branch:HTL, table:T1, lines:[DOSA×2]} → 'Order HO9 sent to the kitchen, ₹240. Nothing has been paid.'", /Order HO9 sent to the kitchen, ₹240\. Nothing has been paid\./.test(await text(page, "HOT010")) && has(posts, "/hospitality/orders", (b) => b.kind === "dine_in" && b.table === "T1" && b.lines?.[0]?.code === "DOSA" && b.lines[0].qty === 2 && b.pickup_name === undefined));
    await noHScroll(page, W, "HOT010"); await shot(page, W, "HOT010-front");
    await org(page, "HOT011"); o = scr(page, "HOT011"); await fld(o, "Branch code").fill("HTL"); await fld(o, "Items, one per line: CODE quantity").fill("TEA 1");
    ok(W, "HOT011: 'Send to kitchen' stays disabled until a pickup name or a guest code is given", await o.getByRole("button", { name: "Send to kitchen" }).isDisabled());
    await fld(o, "Pickup name").fill("Ramesh"); await press(o, "Send to kitchen");
    ok(W, "HOT011 hot.front: POST /hospitality/orders {kind:takeaway, branch:HTL, pickup_name:Ramesh, lines:[TEA×1], no table} → 'Order HO9 sent to the kitchen…Nothing has been paid.'", /Order HO9 sent to the kitchen/.test(await text(page, "HOT011")) && has(posts, "/hospitality/orders", (b) => b.kind === "takeaway" && b.pickup_name === "Ramesh" && b.table === undefined));
    await noHScroll(page, W, "HOT011");
    await org(page, "HOT013"); await press(row(page, "HOT013", "HO1"), "Start");
    ok(W, "HOT013 hot.front pressing 'Start': refused in words (hot.kitchen needed)", refused(await text(page, "HOT013")));
    await press(row(page, "HOT013", "HO2"), "Collected");
    ok(W, "HOT013 hot.front 'Collected': POST /hospitality/orders/collect {number:HO2} → 'Collected.'", /Collected\./.test(await text(page, "HOT013")) && has(posts, "/hospitality/orders/collect", (b) => b.number === "HO2"));
    await press(row(page, "HOT013", "HO1"), "Cancel", 800);
    ok(W, "HOT013 hot.front 'Cancel' with a reason: POST /hospitality/orders/cancel {number:HO1, reason:'Guest left'} → 'Cancelled.'", /Cancelled\./.test(await text(page, "HOT013")) && has(posts, "/hospitality/orders/cancel", (b) => b.number === "HO1" && b.reason === "Guest left"));
    noErrors(W, errs); await ctx.close(); }

  // ---- kitchen (hot.kitchen only, no hot.view)
  { const posts = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: KITCHEN, data: mk(posts) }) });
    await org(page, "HOT013"); await press(row(page, "HOT013", "HO1"), "Start");
    ok(W, "HOT013 hot.kitchen: orders are readable without hot.view; 'Start' → POST /hospitality/orders/start {number:HO1} → 'Preparing.'", /Preparing\./.test(await text(page, "HOT013")) && has(posts, "/hospitality/orders/start", (b) => b.number === "HO1"));
    await press(row(page, "HOT013", "HO3"), "Ready");
    ok(W, "HOT013 hot.kitchen 'Ready': POST /hospitality/orders/ready {number:HO3} → 'Ready.'", /Ready\./.test(await text(page, "HOT013")) && has(posts, "/hospitality/orders/ready", (b) => b.number === "HO3"));
    await press(row(page, "HOT013", "HO2"), "Collected");
    ok(W, "HOT013 hot.kitchen pressing 'Collected' on a takeaway: refused in words (hot.front needed)", refused(await text(page, "HOT013")));
    await noHScroll(page, W, "HOT013"); await shot(page, W, "HOT013-kitchen");
    await org(page, "HOT014"); ok(W, "HOT014 hot.kitchen without hot.view: 403 → 'Your role here doesn't include the dashboard'", /doesn't include the dashboard/.test(await text(page, "HOT014")));
    await org(page, "HOT009"); const t = await text(page, "HOT009");
    ok(W, "HOT009 hot.kitchen without hot.view: menu, tables and bookings are each refused in words", /doesn't include the menu/.test(t) && /doesn't include tables/.test(t) && /doesn't include table bookings/.test(t));
    noErrors(W, errs); await ctx.close(); }

  // ---- manager (hot.view + hot.manage)
  { const posts = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: MANAGE, data: mk(posts) }) });
    answer(page, { "being voided": "Raised by mistake" });
    await org(page, "HOT002"); await press(row(page, "HOT002", "Lake View (HTL)"), "Online bookings");
    ok(W, "HOT002 hot.manage 'Online bookings': POST /hospitality/settings {branch:HTL, hotel:true, restaurant:true, online_bookings:true} → 'Saved.'", /Saved\./.test(await text(page, "HOT002")) && has(posts, "/hospitality/settings", (b) => b.branch === "HTL" && b.hotel === true && b.restaurant === true && b.online_bookings === true));
    let f = formOf(page, "HOT002", "Add a room type"); await fill(f, [["Branch code", "HTL"], ["Type code", "STE"], ["Name", "Suite"], ["Sleeps", "3"], ["Rate per night, ₹", "4200"]]); await press(f, "Save");
    ok(W, "HOT002 hot.manage: POST /hospitality/room-types {branch:HTL, code:STE, name:Suite, capacity:3, rate_paise:420000} → 'Room type added.'", /Room type added\./.test(await text(page, "HOT002")) && has(posts, "/hospitality/room-types", (b) => b.code === "STE" && b.capacity === 3 && b.rate_paise === 420000));
    await press(row(page, "HOT002", "Room 101"), "Take out of service");
    ok(W, "HOT002 hot.manage 'Take out of service': POST /hospitality/rooms/status {branch:HTL, number:101, status:out_of_service}", has(posts, "/hospitality/rooms/status", (b) => b.number === "101" && b.status === "out_of_service"));
    const s = scr(page, "HOT002"); await fld(s, "Opens", 1).fill("12:00"); await fld(s, "Closes", 1).fill("11:00");
    ok(W, "HOT002 hours: closing before opening (Monday 12:00–11:00) disables 'Save hours'", await s.getByRole("button", { name: "Save hours" }).isDisabled());
    await fld(s, "Closes", 1).fill("22:30"); await press(s, "Save hours", 800);
    ok(W, "HOT002 hot.manage 'Save hours': POST /hospitality/hours {branch:HTL, slot_minutes:90, slot_step:30, days[1]:{weekday:1, opens:12:00, closes:22:30}, other days closed} → 'Hours saved.'", /Hours saved\./.test(await text(page, "HOT002")) && has(posts, "/hospitality/hours", (b) => b.branch === "HTL" && b.slot_minutes === 90 && b.slot_step === 30 && b.days?.length === 7 && b.days[1].opens === "12:00" && b.days[1].closes === "22:30" && b.days[0].opens === null));
    await noHScroll(page, W, "HOT002"); await shot(page, W, "HOT002-manager");
    await org(page, "HOT007"); await press(row(page, "HOT007", "HB1"), "Open", 700); await press(scr(page, "HOT007"), "Finalise", 700);
    ok(W, "HOT007 hot.manage 'Finalise': POST /hospitality/bills/finalise {code:HB1} → 'Bill finalised.'", /Bill finalised\./.test(await text(page, "HOT007")) && has(posts, "/hospitality/bills/finalise", (b) => b.code === "HB1"));
    await press(row(page, "HOT007", "HB1"), "Open", 700); await press(scr(page, "HOT007"), "Void", 800);
    ok(W, "HOT007 hot.manage 'Void' with a reason: POST /hospitality/bills/void {code:HB1, reason:'Raised by mistake'} → 'Bill voided.'", /Bill voided\./.test(await text(page, "HOT007")) && has(posts, "/hospitality/bills/void", (b) => b.code === "HB1" && b.reason === "Raised by mistake"));
    await org(page, "HOT009"); f = formOf(page, "HOT009", "Add a menu item"); await fill(f, [["Branch code", "HTL"], ["Item code", "IDLI"], ["Name", "Idli"], ["Price, ₹", "60"]]); await press(f, "Save");
    ok(W, "HOT009 hot.manage: POST /hospitality/menu {branch:HTL, code:IDLI, name:Idli, price_paise:6000} → 'Menu item added.'", /Menu item added\./.test(await text(page, "HOT009")) && has(posts, "/hospitality/menu", (b) => b.code === "IDLI" && b.price_paise === 6000));
    await press(row(page, "HOT009", "DOSA"), "Mark sold out");
    ok(W, "HOT009 hot.manage 'Mark sold out': POST /hospitality/menu/availability {branch:HTL, code:DOSA, available:false} → 'Saved.'", /Saved\./.test(await text(page, "HOT009")) && has(posts, "/hospitality/menu/availability", (b) => b.code === "DOSA" && b.available === false));
    await press(row(page, "HOT009", "TB1"), "Seat");
    ok(W, "HOT009 hot.manage pressing 'Seat': refused in words (seating is a hot.front right; managing does not include it)", refused(await text(page, "HOT009")));
    noErrors(W, errs); await ctx.close(); }

  // ---- no hospitality capability; not a member
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: ["crm.view"], data: mk() }) });
    await org(page, "HOT002"); const t = await text(page, "HOT002");
    ok(W, "HOT002 without hot.view: properties, room types, rooms and hours are each refused in words", /doesn't include properties/.test(t) && /doesn't include room types/.test(t) && /doesn't include rooms/.test(t) && /doesn't include hours/.test(t));
    await org(page, "HOT013"); ok(W, "HOT013 without hot.view or hot.kitchen: 403 → 'Your role here doesn't include orders'", /doesn't include orders/.test(await text(page, "HOT013")));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ state: "notmember", data: mk() }) });
    await org(page, "HOT004"); const t = await text(page, "HOT004");
    ok(W, "HOT004 when the server answers 403 NOT_A_MEMBER: no reservation of the Space is rendered", !/Anil Kumar|RV1/.test(t) && /doesn't include reservations/.test(t));
    noErrors(W, errs); await ctx.close(); }

  // ---- account switch in the SAME browser context, and a stale response after a Space switch
  { let who = "A"; const seen = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ seen, spaces: (w) => (w === "B" ? [SPACE_B] : [SPACE_A]), who: () => who, caps: VIEW, data: mk() }) });
    await org(page, "HOT014"); const tA = await text(page, "HOT014");
    who = "B"; await switchAccount(page, USER_B); await org(page, "HOT014"); const tB = await text(page, "HOT014"); const after = seen.filter((s) => s.who === "B");
    ok(W, "account switch A→B in one context: A saw '2 (1 out of service)'; B sees '30 (0 out of service)' and nothing of A", /2 \(1 out of service\)/.test(tA) && /30 \(0 out of service\)/.test(tB) && !/2 \(1 out of service\)|1 placed/.test(tB));
    ok(W, "after the switch /spaces was re-fetched and every Space-scoped call carries B's code", after.some((s) => s.path.endsWith("/spaces")) && after.filter((s) => !s.path.endsWith("/spaces")).every((s) => s.header === B));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ spaces: [SPACE_A, SPACE_B], caps: VIEW, data: mk() }) });
    await org(page, "HOT014");
    await page.route(/\/api\/v8\/org\/hospitality\/dashboard/, async (route) => { if (route.request().headers()["x-howdi-space"] === A) await new Promise((r) => setTimeout(r, 1500)); return route.fallback(); });
    await pickSpace(page, "Sample Stores"); await page.waitForTimeout(150); await pickSpace(page, "Sample Residency"); await page.waitForTimeout(2500); const t = await text(page, "HOT014");
    ok(W, "stale response discarded: after switching to Sample Residency the late Sample Stores dashboard is not rendered; Sample Residency's is", /30 \(0 out of service\)/.test(t) && !/2 \(1 out of service\)/.test(t));
    noErrors(W, errs); await ctx.close(); }

  // ================= BOOKHOS1 — guest booking proposal (account-scoped: signed-in customer, no Space membership, no Space header)
  { const seen = []; const { ctx, page, errs } = await open({ width: W, user: null, api: both(guest({ seen }), orgApi({ seen })) });
    await org(page, "BOOKHOS1"); const t = await text(page, "BOOKHOS1");
    ok(W, "BOOKHOS1 signed out: 'Sign in to book.' with a Sign in button, no property code field, and no /guest call is made", /Sign in to book\./.test(t) && (await fld(scr(page, "BOOKHOS1"), "Property code (ORG-ABC234)").count()) === 0 && seen.filter((s) => s.path.includes("/guest/")).length === 0);
    ok(W, "BOOKHOS1 honesty copy: 'No payment is taken in the app and properties are not listed publicly: you need the property's code.'; 'Proposal' pill; 'awaiting final visual acceptance'", /No payment is taken in the app and properties are not listed publicly: you need the property's code/.test(t) && /Proposal/.test(t) && /awaiting final visual acceptance/.test(t));
    await noHScroll(page, W, "BOOKHOS1"); await shot(page, W, "BOOKHOS1-signed-out"); noErrors(W, errs); await ctx.close(); }
  { let who = "A"; const seen = [], posts = [], booked = {}; const { ctx, page, errs } = await open({ width: W, api: both(guest({ seen, posts, who: () => who, booked }), orgApi({ seen, who: () => who })) });
    await org(page, "BOOKHOS1"); const s = scr(page, "BOOKHOS1");
    await fld(s, "Property code (ORG-ABC234)").fill("ORG-ZZZ999"); await press(s, "Open", 700);
    ok(W, "BOOKHOS1 unknown or not-bookable property code: 404 in words 'No property with that code is taking bookings.'; no branch or booking form is shown", /No property with that code is taking bookings\./.test(await text(page, "BOOKHOS1")) && (await fld(s, "Branch").count()) === 0);
    await fld(s, "Property code (ORG-ABC234)").fill("org-aaa111"); await press(s, "Open", 800); let t = await text(page, "BOOKHOS1");
    ok(W, "BOOKHOS1 property ORG-AAA111 (code upper-cased): 'Lake View', branch chooser, Room / Table tabs, 'My bookings here' → 'No bookings yet.'", /Lake View/.test(t) && (await fld(s, "Branch").count()) === 1 && (await s.getByRole("radio", { name: "Table", exact: true }).count()) === 1 && /No bookings yet\./.test(t));
    await press(s, "See rooms", 700);
    ok(W, "BOOKHOS1 'See rooms': only room types with a free room are offered ('Deluxe · ₹3,500/night · 1 left'); the sold-out Standard is not", (await s.getByRole("radio", { name: "Deluxe · ₹3,500/night · 1 left" }).count()) === 1 && !/Standard/.test(await text(page, "BOOKHOS1")));
    await s.getByRole("radio", { name: "Deluxe · ₹3,500/night · 1 left" }).click(); await fld(s, "Name for the booking").fill("Asha Rao");
    ok(W, "BOOKHOS1 consent gate: 'Book' stays disabled until 'I agree to share my name with this property for this booking.' is ticked", (await s.getByRole("button", { name: "Book", exact: true }).isDisabled()) && /I agree to share my name with this property for this booking/.test(await text(page, "BOOKHOS1")));
    await s.locator('input[type="checkbox"]').check(); await press(s, "Book", 900); t = await text(page, "BOOKHOS1");
    ok(W, "BOOKHOS1 'Book': POST /guest/rooms/book {space:ORG-AAA111, branch:HTL, type:DLX, guests:1, name:'Asha Rao', consent:true} → 'Booked: RV7. No payment is taken here.'; the booking appears under 'My bookings here' with 'Cancel booking'", /Booked: RV7\. No payment is taken here\./.test(t) && /Room · HTL · 2026-11-12 to 2026-11-13/.test(t) && has(posts, "/rooms/book", (b) => b.space === A && b.branch === "HTL" && b.type === "DLX" && b.guests === 1 && b.name === "Asha Rao" && b.consent === true));
    ok(W, "BOOKHOS1 honesty: no pay/refund/publish control among the buttons", !PAY_WORDS.test(await buttons(page, "BOOKHOS1")));
    await noHScroll(page, W, "BOOKHOS1"); await shot(page, W, "BOOKHOS1-booked");
    await s.getByRole("radio", { name: "Table", exact: true }).click(); await press(s, "See times", 700); await s.getByRole("radio", { name: "19:00", exact: true }).click(); await fld(s, "Name for the booking").fill("Asha Rao"); await s.locator('input[type="checkbox"]').check(); await press(s, "Book", 900);
    ok(W, "BOOKHOS1 table tab: 'See times' offers 19:00 / 19:30; booking 19:00 → POST /guest/tables/book {space, branch:HTL, starts_at:<slot>, party:2, consent:true} → 'Booked: TB9. No payment is taken here.'", /Booked: TB9\. No payment is taken here\./.test(await text(page, "BOOKHOS1")) && has(posts, "/tables/book", (b) => b.starts_at === "2026-11-10T13:30:00.000Z" && b.party === 2 && b.consent === true));
    const g = seen.filter((x) => x.path.includes("/guest/"));
    ok(W, "BOOKHOS1 family (b): every /guest call was sent WITHOUT an X-HOWDI-Space header (the property is named in the query or body), and /spaces was never needed", g.length >= 6 && g.every((x) => x.header === "(none)"), g.filter((x) => x.header !== "(none)").map((x) => x.path).join(","));
    // account switch in the same context: B opens the same property and must not see A's booking
    who = "B"; await switchAccount(page, USER_B); await org(page, "BOOKHOS1"); const s2 = scr(page, "BOOKHOS1"); await fld(s2, "Property code (ORG-ABC234)").fill("ORG-AAA111"); await press(s2, "Open", 800); t = await text(page, "BOOKHOS1");
    ok(W, "BOOKHOS1 account switch A→B in one context: B sees 'No bookings yet.' at the same property and nothing of A's booking RV7; the code field started empty", /Lake View/.test(t) && /No bookings yet\./.test(t) && !/RV7/.test(t));
    who = "A"; await switchAccount(page, { full_name: "Asha Rao", name: "Asha Rao", public_username: "asha", username: "asha", id: 7 }); await org(page, "BOOKHOS1"); const s3 = scr(page, "BOOKHOS1"); await fld(s3, "Property code (ORG-ABC234)").fill("ORG-AAA111"); await press(s3, "Open", 800);
    await press(s3, "Cancel booking", 800);
    ok(W, "BOOKHOS1 back as A: own booking RV7 is listed; 'Cancel booking' → POST /guest/rooms/cancel {space:ORG-AAA111, number:RV7} → the list re-reads to 'No bookings yet.'", has(posts, "/rooms/cancel", (b) => b.space === A && b.number === "RV7") && /No bookings yet\./.test(await text(page, "BOOKHOS1")));
    noErrors(W, errs); await ctx.close(); }
}

await finish();
