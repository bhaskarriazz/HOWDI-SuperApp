// Pure helpers for the Zen Work booking flow (W02 Describe -> W03 Choose -> RequestSheet -> W04, R09 Cancel, R10 No-show).
// No React and no network here, so they are unit-tested in apps/customer/tests/zen-work.logic.test.mjs (node --test).
// Every time is India time (IST, +05:30, no daylight saving) because the booking backend creates and books its slots in IST.
const IST_MS = 330 * 60000, DAY_MS = 86400000;
export const LATE_AFTER_MIN = 15; // a confirmed booking shows the "hasn't arrived" notice this long after its start time

export const dayIndex = (ms) => Math.floor((ms + IST_MS) / DAY_MS);
export const minuteOfDay = (ms) => Math.floor((((ms + IST_MS) % DAY_MS) + DAY_MS) % DAY_MS / 60000);
const parts = (min) => { const h24 = ((Math.floor(min / 60) % 24) + 24) % 24; return { h: h24 % 12 || 12, m: ((min % 60) + 60) % 60, ap: h24 >= 12 ? "pm" : "am" }; };
const fmt = ({ h, m, ap }, withAp) => `${h}${m ? `:${String(m).padStart(2, "0")}` : ""}${withAp ? ` ${ap}` : ""}`;
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// "10–11 am", "11 am–12 pm", "9:30–10:30 am"
export function slotRange(startMs, mins = 60) {
  const a = parts(minuteOfDay(startMs)), b = parts(minuteOfDay(startMs) + mins);
  return a.ap === b.ap ? `${fmt(a, false)}–${fmt(b, true)}` : `${fmt(a, true)}–${fmt(b, true)}`;
}
export const clockText = (ms) => (Number.isFinite(ms) ? fmt(parts(minuteOfDay(ms)), true) : ""); // "9:41 am"
// "today" / "tomorrow" / "yesterday" / "Sat 17 Oct"
export function dayWord(ms, nowMs) {
  const d = dayIndex(ms) - dayIndex(nowMs);
  if (d === 0) return "today"; if (d === 1) return "tomorrow"; if (d === -1) return "yesterday";
  const t = new Date(ms + IST_MS); return `${WD[t.getUTCDay()]} ${t.getUTCDate()} ${MO[t.getUTCMonth()]}`;
}
export const slotLabel = (ms, nowMs) => `${cap(dayWord(ms, nowMs))}, ${slotRange(ms)}`; // "Tomorrow, 10–11 am"
export const slotInline = (ms, nowMs) => `${dayWord(ms, nowMs)} ${slotRange(ms)}`;      // "tomorrow 10–11 am"

// ---- "When" chips of W02 -> which open slots count -------------------------------------------------------------------------------------------
export const WHEN_LABEL = { now: "Now", evening: "Today evening", morning: "Tomorrow morning" };
const WINDOW = { evening: [0, 16 * 60, 21 * 60], morning: [1, 6 * 60, 12 * 60] }; // [days from today, from minute, to minute)
export function inWindow(ms, whenKey, nowMs) {
  const w = WINDOW[whenKey]; if (!w) return true; // "now" (or nothing chosen): any open slot
  const m = minuteOfDay(ms); return dayIndex(ms) - dayIndex(nowMs) === w[0] && m >= w[1] && m < w[2];
}
// GET /workers/{ref}/slots -> every slot the backend calls "available" and that is still in the future, earliest first.
export function openSlots(resp, nowMs) {
  return (resp?.days || []).flatMap((d) => d?.slots || []).filter((s) => s && s.state === "available")
    .map((s) => ({ iso: s.starts_at, ms: Date.parse(s.starts_at) })).filter((s) => Number.isFinite(s.ms) && s.ms > nowMs).sort((a, b) => a.ms - b.ms);
}
// { all, inWindow, chosen, exact }: exact=false means nothing is open in the chosen window, so `chosen` is simply the next open time.
export function pickSlots(resp, whenKey, nowMs) {
  const all = openSlots(resp, nowMs), win = all.filter((s) => inWindow(s.ms, whenKey, nowMs));
  return { all, inWindow: win, chosen: win[0] || all[0] || null, exact: win.length > 0 };
}

// ---- which worker / service / address ---------------------------------------------------------------------------------------------------------
const stem = (s) => String(s || "").toLowerCase().replace(/[^a-z]/g, "").slice(0, 5);
const firstWord = (s) => String(s || "").trim().toLowerCase().split(/[\s&]+/)[0] || "";
const matches = (name, term) => { const t = firstWord(term); if (stem(t).length < 3) return false; return stem(name) === stem(t) || String(name || "").toLowerCase().includes(t); };
// A search term that is short enough to be a service / place name (a whole problem description is never sent as a search).
export const searchTerm = (q) => { const s = String(q || "").trim(); return s && s.length <= 30 && s.split(/\s+/).length <= 3 ? s : ""; };
export const serviceCodeFor = (services, term) => (term ? (services || []).find((s) => matches(s.name, term))?.code || "" : "");
export function pickServiceCode(worker, svcName) {
  const list = Array.isArray(worker?.services) ? worker.services : [];
  return (svcName && list.find((s) => matches(s.name, svcName))?.code) || list[0]?.code || ""; // the backend lists the primary service first
}
export const lastSegment = (area) => String(area || "").split(",").map((x) => x.trim()).filter(Boolean).pop() || "";

// Saved address (GET /api/addresses/me) -> the public "area" and the private exact address of a booking.
export const pickHome = (list) => (Array.isArray(list) && (list.find((a) => a && a.is_default) || list[0])) || null;
export const areaFromAddress = (a) => (a ? [a.address_line2 || a.landmark, a.city].filter(Boolean).map((x) => String(x).trim()).filter(Boolean).join(", ") : "");
export const addressText = (a) => (a ? [a.address_line1, a.address_line2, a.city, a.state].filter(Boolean).map((x) => String(x).trim()).filter(Boolean).join(", ") : "");

// ---- the request itself -------------------------------------------------------------------------------------------------------------------------
// Idempotency key (backend: ^[A-Za-z0-9_-]{8,64}$). One key per opened request sheet, so a retry after an unconfirmed send can never create a second booking.
export function newKey() {
  try { if (globalThis.crypto?.randomUUID) return `zw-${globalThis.crypto.randomUUID()}`; } catch { /* fall through */ }
  const a = new Uint8Array(16); try { globalThis.crypto.getRandomValues(a); } catch { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); }
  return `zw-${Array.from(a, (x) => x.toString(16).padStart(2, "0")).join("")}`;
}
// "after_job": nothing is charged by the app. HPay stays off until the payment gateway is connected.
export function buildBookingBody({ worker, service, startsAt, area, summary, address, landmark, pincode, key }) {
  const pv = { address: String(address || "").trim() };
  if (landmark && String(landmark).trim()) pv.landmark = String(landmark).trim().slice(0, 120);
  if (/^\d{6}$/.test(String(pincode || ""))) pv.pincode = String(pincode);
  return { worker: worker.ref, service, starts_at: startsAt, area: String(area || "").trim(), summary: String(summary || "").trim(), method: "after_job", private: pv, idempotency_key: key };
}
const PHONE = /\b[6-9]\d{9}\b/;
// Same checks the server makes, so the person is told in plain words before anything is sent.
export function requestProblem({ area, summary, address, startsAt, service }) {
  if (!service) return "Choose which service you need.";
  if (!startsAt) return "Pick a time.";
  if (String(area || "").trim().length < 3) return "Add your area, for example “Nayeem Nagar, Hanamkonda”.";
  if (String(summary || "").trim().length < 3) return "Describe the problem in a few words, for example “Kitchen tap is leaking”.";
  if (PHONE.test(`${area} ${summary}`)) return "Don't put a phone number in the area or the problem — the worker sees those before they accept. Numbers stay hidden in HOWDI.";
  if (String(address || "").trim().length < 6) return "Add the exact address. It stays private until you confirm the worker.";
  return "";
}
// Server / network failure of the create call -> { kind, text } in plain words.
export function bookingError(e, nm = "The worker") {
  if (e?.offlineBeforeSend) return { kind: "offline", text: "You're offline, so nothing was sent. Try again when you're back online." };
  if (!e?.status && (e?.sent || e?.timedOut)) return { kind: "unconfirmed", text: "We couldn't confirm whether your request was sent. Tap Send again to check — it will not create a second booking." };
  const code = e?.code, st = e?.status;
  if (st === 401 || code === "SIGN_IN_REQUIRED") return { kind: "signin", text: "Sign in to send a booking request." };
  if (code === "SLOT_TAKEN") return { kind: "slot", text: "That time isn't available any more. Pick another open time." };
  if (code === "NO_PRICE") return { kind: "other", text: `${nm} hasn't set a price yet, so they can't be booked.` };
  if (code === "SELF") return { kind: "other", text: "That's your own worker profile — you can't book yourself." };
  if (code === "NOT_FOUND" || st === 404) return { kind: "other", text: `${nm} isn't available any more.` };
  if (code === "PAYMENT_PROVIDER_REQUIRED") return { kind: "other", text: "Paying with HPay isn't connected yet. Requests are paid after the job." };
  return { kind: "other", text: (e && e.message) || "Couldn't send the request. Please try again." };
}
// Cancel call failure -> plain words (the cancel is only treated as done when the server confirmed it).
export function cancelError(e) {
  if (e?.offlineBeforeSend) return "You're offline, so nothing was sent. The booking is not cancelled.";
  if (!e?.status && (e?.sent || e?.timedOut)) return "We couldn't confirm the cancellation. Check your bookings before trying again.";
  return (e && e.message) || "Couldn't cancel the booking. Please try again.";
}

// ---- running late (R10) -------------------------------------------------------------------------------------------------------------------------
export function lateMinutes(b, nowMs) { const t = Date.parse(b?.starts_at); return Number.isFinite(t) ? Math.max(0, Math.floor((nowMs - t) / 60000)) : 0; }
export const isNoShow = (b, nowMs) => ["confirmed", "en_route"].includes(b?.state) && lateMinutes(b, nowMs) >= LATE_AFTER_MIN;
// First timeline event whose name contains one of the keywords -> its time in ms (NaN when there is none).
export function eventTime(b, ...keys) {
  const e = (b?.timeline || []).find((x) => keys.some((k) => String(x?.event || "").toLowerCase().includes(k)));
  return e ? Date.parse(e.at) : NaN;
}
// How the person is told about lateness: "15 min late", "1 h 5 min late".
export const lateText = (min) => (min < 60 ? `${min} min late` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""} late`);

// ---- reschedule status line on W04 -> { kind: "info"|"err"|"ok", text } or null. Only states the backend really reports.
export function rescheduleNote(rs, name, nowMs) {
  if (!rs) return null;
  const at = (iso) => slotLabel(Date.parse(iso), nowMs);
  if (rs.pending) return { kind: "info", text: `You asked ${name} to move this to ${at(rs.pending.requested_starts_at)}. Your booking stays at ${at(rs.pending.original_starts_at)} until ${name} accepts.` };
  const l = rs.last; if (!l) return null;
  if (l.status === "accepted") return { kind: "ok", text: `${name} accepted — your booking moved to ${at(l.requested_starts_at)}.` };
  if (l.status === "declined") return { kind: "err", text: `${name} couldn't move it${l.response_note ? `: ${l.response_note}` : ""}. Your booking stays at ${at(l.original_starts_at)}.` };
  if (l.status === "expired") return { kind: "info", text: `Your reschedule request wasn't answered in time. Your booking stays at ${at(l.original_starts_at)}.` };
  return null;
}

// ---- worker job card (W11): pending reschedule request -> display lines (or null). Expiry is the earlier of the 24h reply window and the booking start.
export function workerRescheduleCard(rs, nowMs) {
  const p = rs?.pending; if (!p) return null;
  const exp = Date.parse(p.expires_at); const left = Number.isFinite(exp) ? exp - nowMs : NaN;
  const mins = Math.max(0, Math.ceil(left / 60000));
  const expiry = !Number.isFinite(left) ? "" : left <= 0 ? "This request has expired." : mins < 60 ? `Reply within ${mins} min.` : `Reply within ${Math.ceil(mins / 60)} h.`;
  return { original: slotLabel(Date.parse(p.original_starts_at), nowMs), proposed: slotLabel(Date.parse(p.requested_starts_at), nowMs), reason: p.reason || "", expiry, expired: Number.isFinite(left) && left <= 0 };
}
