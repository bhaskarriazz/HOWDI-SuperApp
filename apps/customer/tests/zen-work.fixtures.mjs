// Synthetic API for the Zen Work browser spec and for screenshot runs. NO real people, phones or addresses: every name, number and
// address below is demo data that mirrors the approved Zen V2 frames (Suresh the plumber, Asha the customer, Sunitha the teacher).
// The shapes follow backend/works-v8.cjs, works-v8-onboarding.cjs and learn-v8.cjs; the rules (slot availability, one-hour clash,
// area / address minimums, idempotency key replay, state guards) copy what those handlers enforce, so a client bug shows up here the
// same way it would against the real backend. Nothing here is a claim about the real API: real-backend runs are reported separately.
//
//   const db = makeDb({ now });            // now = frozen "current time" (ms); the spec freezes the browser clock to the same value
//   const r  = handle(db, { method, path, query, body });   // -> { status, json } | undefined (not mocked)

export const IST_MIN = 330;
// Mon 12 Oct 2026, 09:15 IST — the date the frames use (T01 "Mon, 12 Oct", W10 day strip from Mon 12, W12 "6-12 Oct").
export const NOW = Date.parse("2026-10-12T03:45:00Z");
export const istDay = (ms) => new Date(ms + IST_MIN * 60000).toISOString().slice(0, 10);
const atIst = (day, min) => new Date(Date.parse(`${day}T00:00:00Z`) + (min - IST_MIN) * 60000).toISOString();
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export const WORKERS = [
  { ref: "HW-SUR001", name: "Suresh", handle: "suresh_plumber", rating: 4.7, reviews: 41, jobs: 120, price: 149, years: 6, presence: "online", services: [["plumber", "Plumber"], ["geyser", "Geyser repair"]] },
  { ref: "HW-IMR002", name: "Imran", handle: "imran_fix", rating: 4.6, reviews: 22, jobs: 64, price: 180, years: 4, presence: "online", services: [["plumber", "Plumber"]] },
  { ref: "HW-VEN003", name: "Venkat", handle: "venkat_pipes", rating: 4.5, reviews: 18, jobs: 51, price: 159, years: 8, presence: "busy", services: [["plumber", "Plumber"], ["electrician", "Electrician"]] },
  { ref: "HW-MEE004", name: "Meena", handle: "meena_paints", rating: 4.8, reviews: 30, jobs: 80, price: 299, years: 5, presence: "online", services: [["painter", "Painter"]] },
];
export const SERVICES = [["plumber", "Plumber"], ["electrician", "Electrician"], ["painter", "Painter"], ["mason", "Mason"], ["carpenter", "Carpenter"], ["cleaning", "Cleaning"], ["geyser", "Geyser repair"]];
const card = (w, extra = {}) => ({ ref: w.ref, person: { display_name: w.name, public_username: w.handle, avatar_url: null }, service: w.services[0][1], services: w.services.map(([code, name]) => ({ code, name })), city: "Hanamkonda", rating: w.rating, reviews: w.reviews, jobs: w.jobs, price_from: w.price, experience_years: w.years, presence: w.presence, verified: true, route: `/works/workers/${w.ref}`, saved: false, is_me: false, ...extra });

export function makeDb({ now = NOW, user = { full_name: "Asha Rao", public_username: "asha" } } = {}) {
  return { now, user, seq: 0, bookings: new Map(), idem: new Map(), writes: [], addresses: [{ id: 11, label: "Home", full_name: "Asha Rao", address_line1: "12-4, Gandhi Street", address_line2: "Nayeem Nagar", landmark: "Near the post office", city: "Hanamkonda", state: "Telangana", pincode: "506001", is_default: true }],
    isWorker: false, presence: "online", saved: [], application: null, teacher: { active: true, app: null, courses: null }, workerJobs: [], messages: [], failNext: null };
}

// ---- slots (copy of slotsFor in works-v8.cjs: Mon-Sat 09:00-18:00 IST, one-hour slots, "past" if < now+60 min, "booked" if within 60 min of a live booking)
const LIVE = ["requested", "accepted", "confirmed", "en_route", "arrived", "in_progress"];
export function slotsFor(db, ref, days = 7) {
  const busy = [...db.bookings.values()].filter((b) => b.workerRef === ref && LIVE.includes(b.state)).map((b) => Date.parse(b.starts_at));
  const out = [];
  for (let i = 0; i < days; i++) {
    const day = istDay(db.now + i * 86400000); const wd = new Date(`${day}T00:00:00Z`).getUTCDay(); const slots = [];
    if (wd !== 0) for (let m = 540; m + 60 <= 1080; m += 60) {
      const at = atIst(day, m); const t = Date.parse(at);
      slots.push({ time: `${String(Math.floor(m / 60)).padStart(2, "0")}:00`, starts_at: at, state: t < db.now + 3600000 ? "past" : busy.some((x) => Math.abs(x - t) < 3600000) ? "booked" : "available" });
    }
    out.push({ date: day, weekday: wd, off: wd === 0, slots });
  }
  return { timezone: "Asia/Kolkata (IST)", days: out };
}

// ---- booking DTO (customer or worker view), shaped like bookingDto()
const STEPS = ["requested", "accepted", "confirmed", "en_route", "arrived", "in_progress", "completed", "closed"];
export function bookingDto(db, b, role = "customer") {
  const w = WORKERS.find((x) => x.ref === b.workerRef) || WORKERS[0]; const st = b.state;
  const out = { public_key: b.code, role, state: st, service: b.service, starts_at: b.starts_at, area: b.area, summary: b.summary || null, amount: b.amount, fee: Math.round(b.amount * 0.1), worker_net: b.amount - Math.round(b.amount * 0.1), currency: "INR",
    payment: { method: b.method === "later" ? "after_job" : "hpay", state: b.method === "later" ? (st === "closed" ? "offline" : "none") : "held", sandbox: b.method !== "later" },
    requested_at: b.requested_at, consent_due: st === "accepted" ? new Date(db.now + 12 * 60000).toISOString() : null, request_expires: st === "requested" ? new Date(Date.parse(b.requested_at) + 30 * 60000).toISOString() : null,
    cancel_reason: b.cancel_reason || null, cancelled_by: b.cancelled_by || null, decline_reason: b.decline_reason || null,
    steps: STEPS.map((s) => ({ key: s, done: STEPS.indexOf(s) <= STEPS.indexOf(st) && STEPS.includes(st) })), worker: card(w) };
  const consented = ["confirmed", "en_route", "arrived", "in_progress", "completed", "closed", "disputed"].includes(st);
  if (role === "customer") {
    out.consent = consented ? { status: "given", fields: b.shared || ["address"] } : null;
    out.consent_fields = [["name", "Your name", false], ["address", "Exact address", true], ["phone", "Phone number", false], ["notes", "Private notes", false]].map(([key, label, required]) => ({ key, label, required }));
    out.my_details = { name: null, location: b.address ? `${b.address}` : null, contact: null, notes: null };
    if (["arrived", "in_progress"].includes(st)) out.job_pin = { pin: st === "arrived" ? "3195" : null, verified: st === "in_progress", attempts: 0, locked: false };
    out.actions = st === "accepted" ? ["consent", "decline_consent", "cancel"] : ["requested"].includes(st) ? ["cancel"] : ["confirmed", "en_route"].includes(st) ? ["withdraw", "cancel"] : st === "completed" ? ["confirm", "issue"] : ["arrived", "in_progress"].includes(st) ? ["issue"] : [];
  } else {
    out.customer = consented ? { name: b.customerName || "Asha", handle: "asha", verified_member: true } : { label: "HOWDI customer", verified_member: true };
    out.private = consented ? { hidden: false, released: b.shared || ["address"], location: `${b.address || "12-4 Nayeem Nagar, Hanamkonda"}` } : { hidden: true, released: [] };
    if (st === "arrived") out.pin_entry = { tries_left: 5, locked_until: null };
    out.actions = st === "requested" ? ["accept", "decline"] : st === "confirmed" ? ["en_route", "worker_cancel"] : st === "en_route" ? ["arrived", "worker_cancel"] : st === "arrived" ? ["pin", "worker_cancel"] : st === "in_progress" ? ["complete"] : [];
  }
  out.timeline = b.timeline || [];
  out.review = b.review || null; out.can_review = role === "customer" && st === "closed" && !b.review; out.can_respond = false;
  out.chat_open = consented; out.receipt = null;
  return out;
}
export function addBooking(db, o) {
  db.seq += 1; const code = o.code || `BKG-${String(db.seq).padStart(2, "0")}A1B2C3D4E5`.slice(0, 16).toUpperCase();
  const w = WORKERS.find((x) => x.ref === (o.workerRef || "HW-SUR001"));
  const b = { code, workerRef: w.ref, service: o.service || "Plumber", starts_at: o.starts_at, area: o.area || "Nayeem Nagar, Hanamkonda", summary: o.summary || "Kitchen tap is leaking at the base, drips all night.", amount: o.amount || w.price,
    method: o.method || "later", state: o.state || "requested", requested_at: o.requested_at || new Date(db.now - 5 * 60000).toISOString(), address: o.address || "12-4, Gandhi Street, Nayeem Nagar", shared: o.shared, timeline: o.timeline || [], review: o.review };
  db.bookings.set(code, b); return b;
}
const evt = (event, at, actor = "worker") => ({ actor, event, note: null, at });

// ---- the handler ---------------------------------------------------------------------------------------------------------------------
const J = (json, status = 200) => ({ status, json });
const ERR = (status, code, message) => ({ status, json: { status: "error", code, message } });
const LANGS = ["Telugu", "Hindi", "English", "Urdu", "Tamil", "Kannada"];

export function handle(db, { method, path, query, body }) {
  if (db.failNext && db.failNext.test(`${method} ${path}`)) { const f = db.failNext; db.failNext = null; return ERR(f.status || 500, f.code || "SERVER", f.message || "Something went wrong."); }
  let m;
  const isW = path.startsWith("/api/v8/works/");
  if (method !== "GET") db.writes.push(`${method} ${path}`);

  if (path === "/api/addresses/me") return J({ status: "success", addresses: db.addresses, count: db.addresses.length });

  if (isW) {
    if (path === "/api/v8/works/services") return J({ items: SERVICES.map(([code, name]) => ({ code, name, workers: WORKERS.filter((w) => w.services.some((s) => s[0] === code)).length })) });
    if (path === "/api/v8/works/workers" && method === "GET") {
      const svc = query.get("service"); const q = (query.get("q") || "").toLowerCase();
      let list = WORKERS.filter((w) => (!svc || w.services.some((s) => s[0] === svc)) && (!q || w.services.some((s) => s[1].toLowerCase().includes(q)) || w.handle.includes(q)));
      list = [...list].sort((a, b) => b.rating - a.rating);
      return J({ items: list.map((w) => card(w, { saved: db.saved.includes(w.ref) })), sort: "rating" });
    }
    if ((m = path.match(/^\/api\/v8\/works\/workers\/([^/]+)(?:\/(slots))?$/)) && method === "GET") {
      const ref = decodeURIComponent(m[1]); const w = WORKERS.find((x) => x.ref === ref || `@${x.handle}` === ref);
      if (!w) return ERR(404, "NOT_FOUND", "This worker isn’t available.");
      if (m[2] === "slots") return J(slotsFor(db, w.ref, Math.min(14, Number(query.get("days")) || 7)));
      const next = slotsFor(db, w.ref, 3).days.flatMap((d) => d.slots.filter((s) => s.state === "available"))[0];
      return J({ worker: card(w, { saved: db.saved.includes(w.ref), radius_km: 8, next_slot: next ? next.starts_at : null, histogram: [5, 4, 3, 2, 1].map((s) => ({ stars: s, count: 0 })), review_list: [] }) });
    }
    if (path === "/api/v8/works/saved") return J({ items: db.saved.map((r) => card(WORKERS.find((w) => w.ref === r), { saved: true })) });

    if (path === "/api/v8/works/bookings" && method === "POST") {
      const b = body || {};
      if (/^[A-Za-z0-9_-]{8,64}$/.test(String(b.idempotency_key || "")) && db.idem.has(b.idempotency_key)) return J({ booking: bookingDto(db, db.bookings.get(db.idem.get(b.idempotency_key))), replayed: true });
      const w = WORKERS.find((x) => x.ref === b.worker); if (!w) return ERR(404, "NOT_FOUND", "This worker isn’t available.");
      const svc = w.services.find((s) => s[0] === b.service); if (!svc) return ERR(400, "VALIDATION", "Choose one of this worker’s services.");
      const slot = slotsFor(db, w.ref, 14).days.flatMap((d) => d.slots).find((s) => s.starts_at === (Number.isFinite(Date.parse(b.starts_at)) ? new Date(b.starts_at).toISOString() : ""));
      if (!slot || slot.state !== "available") return ERR(409, "SLOT_TAKEN", "That time isn’t available any more. Choose another slot.");
      const area = String(b.area || "").trim(); const summary = String(b.summary || "").trim();
      if (area.length < 3) return ERR(400, "VALIDATION", "Add your area or locality (e.g. “Wyra Road, Khammam”).");
      if (/\b[6-9]\d{9}\b/.test(`${area} ${summary}`)) return ERR(400, "PRIVATE_IN_PUBLIC", "Don’t put a phone number in the area or job summary — those are shown before the worker accepts. Add it under private details.");
      const address = String(b.private?.address || "").trim(); if (address.length < 6) return ERR(400, "VALIDATION", "Add the exact address. It stays private until you confirm the worker.");
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(String(b.idempotency_key || ""))) return ERR(400, "VALIDATION", "Missing booking key. Please try again.");
      if (b.method === "hpay") return ERR(503, "PAYMENT_PROVIDER_REQUIRED", "HPay isn’t connected in this environment. Choose “Pay after the job”.");
      const row = addBooking(db, { workerRef: w.ref, service: svc[1], starts_at: slot.starts_at, area, summary, address, method: "later", state: "requested", timeline: [{ actor: "customer", event: "requested", note: `${svc[1]} · pay after the job`, at: new Date(db.now).toISOString() }] });
      db.idem.set(b.idempotency_key, row.code);
      return J({ booking: bookingDto(db, row) }, 201);
    }
    if (path === "/api/v8/works/bookings" && method === "GET") {
      const tab = query.get("tab") || "upcoming"; const rows = [...db.bookings.values()];
      const t = (b) => (["requested", "accepted", "confirmed", "en_route", "arrived", "in_progress", "completed", "disputed"].includes(b.state) ? "upcoming" : b.state === "closed" ? "completed" : "cancelled");
      return J({ tab, items: rows.filter((b) => t(b) === tab).map((b) => bookingDto(db, b)) });
    }
    if ((m = path.match(/^\/api\/v8\/works\/bookings\/(BKG-[0-9A-Za-z]+)(?:\/([a-z/-]+))?$/))) {
      const b = db.bookings.get(m[1]); if (!b) return ERR(404, "NOT_FOUND", "This booking isn’t available.");
      const sub = m[2] || ""; const role = db.asWorker ? "worker" : "customer";
      if (!sub && method === "GET") return J({ booking: bookingDto(db, b, role) });
      if (sub === "messages") {
        if (method === "GET") return J({ items: db.messages.filter((x) => x.code === b.code).map((x) => ({ mine: x.mine, from: x.mine ? "customer" : "worker", text: x.text, at: x.at })) });
        db.messages.push({ code: b.code, mine: true, text: body?.text, at: new Date(db.now).toISOString() }); return J({ sent: true }, 201);
      }
      const need = (states) => (states.includes(b.state) ? null : ERR(409, "INVALID_STATE", `This booking is ${b.state.replace("_", " ")}.`));
      if (sub === "consent") { const e = need(["accepted"]); if (e) return e; if (!(body?.fields || []).includes("address")) return ERR(400, "ADDRESS_REQUIRED", "The worker needs your exact address to come to you."); b.state = "confirmed"; b.shared = body.fields; b.timeline.push(evt("consented", new Date(db.now).toISOString(), "customer")); return J({ booking: bookingDto(db, b) }); }
      if (sub === "cancel") { const e = need(["requested", "accepted", "confirmed", "en_route"]); if (e) return e; b.state = "cancelled"; b.cancelled_by = "customer"; b.cancel_reason = String(body?.reason || "Cancelled by customer").slice(0, 300); return J({ booking: bookingDto(db, b), message: "Booking cancelled." }); }
      if (sub === "confirm") { const e = need(["completed"]); if (e) return e; b.state = "closed"; return J({ booking: bookingDto(db, b) }); }
      if (sub === "issue") { const e = need(["arrived", "in_progress", "completed"]); if (e) return e; b.state = "disputed"; return J({ booking: bookingDto(db, b), message: "Reported." }); }
      if (sub === "review") { const e = need(["closed"]); if (e) return e; b.review = { rating: Number(body?.rating), text: body?.text || null, at: new Date(db.now).toISOString(), response: null }; return J({ booking: bookingDto(db, b) }); }
      if (["accept", "decline", "stage", "pin", "complete", "worker-cancel"].includes(sub)) {
        if (sub === "accept") { const e = need(["requested"]); if (e) return e; b.state = "accepted"; }
        else if (sub === "decline") { const e = need(["requested"]); if (e) return e; b.state = "declined"; b.decline_reason = body?.reason || "Not available"; }
        else if (sub === "stage") { b.state = body?.stage === "arrived" ? "arrived" : "en_route"; }
        else if (sub === "pin") { if (String(body?.pin) !== "3195") return ERR(403, "PIN_WRONG", "Wrong PIN. 4 tries left. Ask the customer to read it from their booking."); b.state = "in_progress"; }
        else if (sub === "complete") { b.state = "completed"; }
        else b.state = "cancelled";
        return J({ booking: bookingDto(db, b, "worker") });
      }
      return ERR(404, "NOT_FOUND", "Not found.");
    }

    if (path === "/api/v8/works/worker/me") {
      if (!db.isWorker) return J({ worker: null, application: db.application ? { status: db.application.status } : null });
      return J({ worker: { ...card(WORKERS[0]), live: true, status: { kyc: "verified", skill: "verified", account: "active" }, presence: db.presence }, counts: { offers: 2, active: 0 }, earnings: { available: 1850, pending: 420, today: 1180, total: 9240, paid_directly: 650 } });
    }
    if (path === "/api/v8/works/worker/status" && method === "POST") { db.presence = body?.status; return J({ status: body?.status, message: "ok" }); }
    if (path === "/api/v8/works/worker/jobs") {
      const tab = query.get("tab") || "offers";
      const tomorrow = atIst(addDays(istDay(db.now), 1), 600); const today5 = atIst(istDay(db.now), 1020);
      const offers = [{ ...bookingDto(db, addBooking(db, { code: "BKG-OFFER00000A1", workerRef: "HW-SUR001", service: "Plumber", starts_at: tomorrow, area: "Hanamkonda", summary: "Tap leak", amount: 149, state: "requested" }), "worker"), distance_km: 2.1 },
        { ...bookingDto(db, addBooking(db, { code: "BKG-OFFER00000B2", workerRef: "HW-SUR001", service: "Plumber", starts_at: today5, area: "Kazipet", summary: "Pipe fitting", amount: 180, state: "requested" }), "worker"), distance_km: 4.3 }];
      const hist = (db.workerHistory || []).map((b) => bookingDto(db, b, "worker"));
      return J({ tab, items: tab === "offers" ? offers : tab === "history" ? hist : [] });
    }
    if (path === "/api/v8/works/worker/earnings") {
      const at = (d) => new Date(db.now - d * 86400000).toISOString();
      return J({ sandbox: true, summary: { available: 5240, pending: 0, today: 569, total: 9240, paid_directly: 0 }, entries: [
        { reference: "HPW-1", kind: "earning", direction: "in", amount: 569, booking: "BKG-0000000000A1", note: "Works job earnings", status: "completed", at: at(0) }, { reference: "HPW-2", kind: "earning", direction: "in", amount: 1120, booking: "BKG-0000000000A2", note: "", status: "completed", at: at(2) }, { reference: "HPW-3", kind: "earning", direction: "in", amount: 349, booking: "BKG-0000000000A3", note: "", status: "completed", at: at(3) }], payouts: [] });
    }
    if (path === "/api/v8/works/application") {
      if (method === "GET") return J({ application: db.application, already_worker: false, handle: db.user.public_username || null, prefill: { name: db.user.full_name || null }, options: { services: SERVICES.slice(0, 6).map(([code, name]) => ({ code, name })), id_types: [{ key: "aadhaar", label: "Aadhaar" }], languages: LANGS } });
      if (method === "PUT") {
        const application = { ...(db.application || {}), ...body, status: "draft", editable: true, services: body?.services || [], city: body?.city || null, pin_code: body?.pincode || null, radius_km: body?.radius_km || 5, hours: body?.hours || [], languages: body?.languages || [] };
        application.missing = [
          ...(!application.age_confirmed ? ["age"] : []),
          ...(!application.id_type || !/^\d{4}$/.test(application.id_last4 || "") ? ["id_details"] : []),
          ...(!application.has_id_photo ? ["id_photo"] : []),
          ...(!application.has_selfie ? ["selfie"] : []),
          ...(!application.services.length ? ["services"] : []),
          ...(Number(application.price) < 50 ? ["price"] : []),
          ...(!application.hours.length ? ["hours"] : []),
          ...(!application.consent ? ["declaration"] : []),
        ];
        db.application = application;
        db.writes.push("PUT /api/v8/works/application");
      }
      return J({ application: db.application });
    }
  }

  // ---- teaching (T01-T04) and the role application (TA01)
  if (path === "/api/v8/learn/teach" && method === "GET") {
    if (!db.teacher.active) return ERR(403, "TEACHER_ROLE_REQUIRED", "Apply as a Teacher first.");
    return J({ items: [{ public_key: "CRS-CROCHET0001", title: "Crochet beginners · Batch 3", category: "Crochet & Handmade", lessons: 12, free: true, price: 0, learners: 18, completed: 4, earned: 3600, status: "published" }, { public_key: "CRS-GRANNY00002", title: "Granny squares · Batch 1", category: "Crochet & Handmade", lessons: 8, free: false, price: 299, learners: 9, completed: 2, earned: 3200, status: "published" }], categories: ["Crochet & Handmade"], levels: ["beginner"] });
  }
  if ((m = path.match(/^\/api\/v8\/learn\/teach\/courses\/(CRS-[A-Z0-9]+)$/))) {
    if (!db.teacher.active) return ERR(403, "TEACHER_ROLE_REQUIRED", "Apply as a Teacher first.");
    const who = [["Asha", 4], ["Lakshmi", 6], ["Meena", 4], ["Padma", 2], ["Radha", 9]];
    return J({ course: { public_key: m[1], title: "Crochet beginners · Batch 3", lessons: 12, status: "published" }, learners: who.map(([n, l]) => ({ learner: { display_name: n, public_username: n.toLowerCase(), avatar_url: null }, joined_at: new Date(db.now - 5 * 86400000).toISOString(), progress: Math.round((l / 12) * 100), completed: false })) });
  }
  if ((m = path.match(/^\/api\/v8\/roles\/teacher\/application(?:\/(submit))?$/))) {
    const META = { role: "teacher", label: "Teacher", required: ["skill", "experience_years", "languages", "bio"], categories: ["Crochet & Handmade", "Tailoring & Textiles", "Cooking", "Digital skills", "Business & Selling", "Languages", "Wellness"] };
    const a = db.teacher.app; const dto = (x) => (x ? { public_key: "RAP-0000000000A1", role: "teacher", label: "Teacher", status: x.status, editable: ["draft", "info_requested", "rejected"].includes(x.status), note: x.note || null, fields: x.fields || {}, declaration: Boolean(x.declaration), missing: ["skill", "experience_years", "languages", "bio"].filter((k) => !String(x.fields?.[k] || "").trim()).concat(x.declaration ? [] : ["declaration"]), submitted_at: x.submitted_at || null, decided_at: null, open_route: x.status === "approved" ? "/learn/teach" : null, history: [] } : null);
    if (method === "GET") return J({ application: dto(a), form: META });
    if (method === "PUT") {
      if (a && !["draft", "info_requested", "rejected"].includes(a.status)) return ERR(409, "INVALID_STATE", a.status === "approved" ? "You’re already approved." : "Your application is with HOWDI now.");
      if (body?.experience_years && !/^\d{1,2}$/.test(String(body.experience_years))) return ERR(400, "INVALID_FIELD", "Experience must be in years (0–99).");
      const f = { ...(a?.fields || {}) }; for (const k of ["skill", "experience_years", "languages", "sample", "bio"]) if (body && body[k] !== undefined) f[k] = String(body[k]);
      db.teacher.app = { ...(a || {}), status: a?.status === "rejected" || !a ? "draft" : a.status, fields: f, declaration: body?.declaration === true };
      return J({ application: dto(db.teacher.app), form: META });
    }
    if (method === "POST" && m[1] === "submit") {
      if (!a || !["draft", "info_requested"].includes(a.status)) return ERR(409, "INVALID_STATE", "Nothing to submit.");
      const miss = dto(a).missing; if (miss.length) return ERR(400, "INCOMPLETE", `Add ${miss.join(", ").replace(/_/g, " ")}.`);
      db.teacher.app = { ...a, status: "submitted", submitted_at: new Date(db.now).toISOString() }; return J({ application: dto(db.teacher.app) });
    }
  }
  return undefined;
}
export { atIst, addDays, evt };
