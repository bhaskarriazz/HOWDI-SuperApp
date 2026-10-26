// In-memory mock of the EXISTING /api/v8/rides preview contract (shapes copied from backend/rides-v8.cjs rideDto/list/config).
// It is a test double, not the backend: no payments, no HPay, no real matching. Used only by tests/move-journeys.browser.mjs.
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export function createMock(staticDir) {
  const fare = { Auto: 8500, Cab: 14000 };
  let seq = 0, rides, keys, apps, cases, fails, offers;
  const reset = (o = {}) => {
    rides = new Map(); keys = new Map(); cases = []; fails = []; offers = new Set();
    const approved = (u, extra = {}) => ({ code: `HA-${u}`, user_id: u, vehicle_class: "Auto", zone: "Pilot Zone", state: "approved", available: true, eligible_now: true, document_kinds: ["licence", "rc", "insurance", "photo", "permit"], ...extra });
    apps = new Map([["driver1", approved("driver1", o.driverOffline ? { available: false } : {})]]);
    if (o.pendingDriver) apps.set("driver2", approved("driver2", { state: "submitted", available: false, eligible_now: false }));
  };
  reset();
  const handles = { customer1: "asha_c", customer2: "bala_c", driver1: "ravi_d", driver2: "dev_d", outsider: "out_x", nohandle: null };
  const err = (status, code, message) => Object.assign(new Error(message), { status, code });
  const need = (c, status, code, msg) => { if (!c) throw err(status, code, msg); };
  const dto = (r, u) => {
    const cust = r.customer_id === u, disclosed = r.customer_consent && r.driver_consent && r.state !== "requested";
    return { code: r.code, state: r.state, matching: r.state === "requested" ? (offers.has(r.code) ? "waiting_for_acceptance" : "no_eligible_driver") : null, quote: r.quote, customer: handles[r.customer_id], driver: r.driver_id ? handles[r.driver_id] : null,
      side: cust ? "customer" : "driver", consent_fields: cust ? ["public_handle", "precise_pickup", "destination", "accessibility_need", "trip_status"] : ["public_handle", "approved_vehicle_plate", "trip_status"],
      customer_consent: r.customer_consent, driver_consent: r.driver_consent, ...(cust || disclosed ? { pickup: r.pickup, destination: r.destination } : {}), ...(disclosed ? { plate: "KA01-TEST-0001" } : {}),
      ...(cust && disclosed && r.state === "accepted" ? { pin: r.pin, pin_expires_at: new Date(Date.now() + 600000).toISOString() } : {}), reason: r.reason || null, payment_state: r.payment_state, payout_state: "pending", ledger: [],
      offer_expires_at: offers.has(r.code) ? new Date(Date.now() + 90000).toISOString() : null, preview: true };
  };
  async function route(method, p, b, u) {
    if (p === "/api/addresses/me") return { addresses: [] };
    need(u, 401, "SIGN_IN_REQUIRED", "Sign in to use Rides."); need(handles[u] !== null && u in handles, u in handles ? 409 : 401, u in handles ? "NEED_HANDLE" : "SIGN_IN_REQUIRED", "Choose your public @handle first.");
    if (p === "/api/v8/rides/config" && method === "GET") return { zone: "Pilot Zone", classes: ["Auto", "Cab"], preview: true, production_gate: "CLOSED", modes: [{ name: "Bike", enabled: false, reason: "Not available" }, { name: "Auto", enabled: true }, { name: "Cab", enabled: true }, { name: "Women Special", enabled: false }] };
    if (p === "/api/v8/rides" && method === "GET") {
      const mine = [...rides.values()].filter((r) => r.customer_id === u || r.driver_id === u).reverse().map((r) => dto(r, u));
      const app = apps.get(u);
      const off = [...rides.values()].filter((r) => r.state === "requested" && offers.has(r.code) && r.customer_id !== u && app?.available && app.state === "approved").map((r) => dto(r, u));
      return { rides: mine, offers: off, applications: [...apps.values()].filter((a) => a.user_id === u), preview: true };
    }
    if (p === "/api/v8/rides/quote" && method === "POST") {
      need(["Auto", "Cab"].includes(b.vehicle_class), 400, "PILOT_ONLY", "Choose Auto or Cab in the preview pilot area."); need(typeof b.destination === "string" && b.destination.trim().length >= 4, 400, "DESTINATION_INVALID", "Enter a destination of at least 4 characters.");
      const q = { code: `RQ-${++seq}`, mode: "instant", zone: "Pilot Zone", vehicle_class: b.vehicle_class, fare: { total: fare[b.vehicle_class], currency: "INR" }, payment: b.payment === "cash" ? "cash" : "hpay_test", expires_at: new Date(Date.now() + 600000).toISOString(), cancellation: "Free cancellation until a driver is assigned.", pickup: b.pickup, destination: b.destination.trim() };
      keys.set(q.code, q); return q;
    }
    if (p === "/api/v8/rides/bookings" && method === "POST") {
      need(/^[A-Za-z0-9_-]{16,100}$/.test(b.request_key || ""), 400, "KEY_REQUIRED", "A retry-safe request key is required.");
      const old = [...rides.values()].find((r) => r.customer_id === u && r.request_key === b.request_key);
      if (old) { need(old.quote_code === b.quote_code, 409, "KEY_CONFLICT", "This retry key belongs to a different quote."); return { ride: dto(old, u), duplicate: true }; }
      const q = keys.get(b.quote_code); need(q, 404, "QUOTE_NOT_FOUND", "Quote not found.");
      const r = { code: `HR-${crypto.randomBytes(4).toString("hex").toUpperCase()}`, state: "requested", customer_id: u, driver_id: null, request_key: b.request_key, quote_code: q.code, quote: q, pickup: q.pickup, destination: q.destination, customer_consent: false, driver_consent: false, pin: "4821", payment_state: "pending" };
      rides.set(r.code, r); if ([...apps.values()].some((a) => a.available && a.state === "approved")) offers.add(r.code); return { ride: dto(r, u), duplicate: false };
    }
    const m = p.match(/^\/api\/v8\/rides\/(HR-[A-F0-9]+)\/(accept|decline|consent|start|complete|cash|cancel|support|rating)$/);
    if (m) {
      const r = rides.get(m[1]); need(r, 404, "RIDE_NOT_FOUND", "Ride not found."); const cust = r.customer_id === u, drv = r.driver_id === u, a = m[2];
      if (a === "accept") { const app = apps.get(u); need(app?.state === "approved" && app.available, 403, "NOT_ELIGIBLE", "You are not eligible for this offer."); need(r.state === "requested" && offers.has(r.code), 409, "OFFER_GONE", "That offer is no longer available."); r.state = "accepted"; r.driver_id = u; offers.delete(r.code); return { ride: dto(r, u) }; }
      if (a === "decline") { need(r.state === "requested", 409, "OFFER_GONE", "That offer is no longer available."); offers.delete(r.code); return { ok: true }; }
      if (a === "consent") { need(cust || drv, 403, "NOT_YOUR_RIDE", "This is not your ride."); r[cust ? "customer_consent" : "driver_consent"] = true; return { ride: dto(r, u) }; }
      if (a === "start") { need(drv, 403, "DRIVER_ONLY", "Only the assigned driver can start the trip."); need(r.state === "accepted" && r.customer_consent && r.driver_consent, 409, "CONSENT_REQUIRED", "Both of you must confirm first."); need(b.pin === r.pin, 400, "PIN_INVALID", "That PIN is not correct."); r.state = "in_trip"; return { ride: dto(r, u) }; }
      if (a === "complete") { need(drv, 403, "DRIVER_ONLY", "Only the assigned driver can complete the trip."); need(r.state === "in_trip", 409, "STATE", "The trip is not in progress."); r.state = "completed"; return { ride: dto(r, u) }; }
      if (a === "cash") { need(drv && r.state === "completed", 409, "STATE", "Not available."); r.payment_state = "paid"; return { ride: dto(r, u) }; }
      if (a === "cancel") { need(cust, 403, "CUSTOMER_ONLY", "Only the rider can cancel this ride."); need(["requested", "accepted"].includes(r.state), 409, "STATE", "This ride can no longer be cancelled."); r.state = "cancelled"; offers.delete(r.code); r.reason = b.reason || "Cancelled by rider"; return { ride: dto(r, u) }; }
      if (a === "support") { need(cust || drv, 403, "NOT_YOUR_RIDE", "This is not your ride."); need(String(b.reason || "").trim().length >= 3, 400, "REASON_REQUIRED", "Tell us what happened."); cases.push({ ride: r.code, by: u, kind: b.kind }); return { case: { code: `HC-${cases.length}` } }; }
      if (a === "rating") { need(cust && r.state === "completed", 400, "RATING_INVALID", "Rate a completed ride from 1 to 5."); need(Number.isInteger(b.stars) && b.stars >= 1 && b.stars <= 5, 400, "RATING_INVALID", "Rate a completed ride from 1 to 5."); r.stars = b.stars; return { ok: true }; }
    }
    throw err(404, "NOT_FOUND", "Not found.");
  }
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x"); const send = (s, o) => { res.writeHead(s, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(o)); };
    let raw = ""; for await (const c of req) raw += c; const b = raw ? JSON.parse(raw) : {};
    if (url.pathname === "/__mock/reset") { reset(b); return send(200, { ok: true }); }
    if (url.pathname === "/__mock/fail") { fails.push({ ...b }); return send(200, { ok: true }); }
    if (url.pathname === "/__mock/state") return send(200, { rides: [...rides.values()], cases });
    if (url.pathname.startsWith("/api/")) {
      const f = fails.find((x) => url.pathname.includes(x.match) && (!x.method || x.method === req.method) && x.times > 0);
      if (f) { f.times--; return send(f.status, { status: "error", code: f.code || "INJECTED", message: f.message || "Something went wrong. Please try again." }); }
      try { return send(200, await route(req.method, url.pathname, b, req.headers["x-mock-user"])); } catch (e) { return send(e.status || 500, { status: "error", code: e.code || "SERVER_ERROR", message: e.message }); }
    }
    if (staticDir) {
      const f = path.join(staticDir, url.pathname === "/" ? "index.html" : url.pathname); const ok = f.startsWith(staticDir) && fs.existsSync(f) && fs.statSync(f).isFile();
      const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
      if (ok) { res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" }); return res.end(fs.readFileSync(f)); }
    }
    send(404, { error: "not found" });
  });
  return { server, reset };
}
