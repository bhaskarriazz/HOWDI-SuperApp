// Agricultural field services — pure model (no network, no React). Per founder decision FD-A1 (26 Oct 2026):
// field services + machinery hiring belong to WORK, transport belongs to MOVE, Kisan (K03) is the discovery entry.
// Nothing here talks to a backend: no field-service / machinery / labour endpoint exists. BOOKING_OPEN is a hard false so that no
// screen can claim a booking was made until a founder-approved backend contract exists.
export const BOOKING_OPEN = false;
export const UNAVAILABLE = "Booking isn't open yet — nothing was sent.";

// owner: which pillar runs the service once built (FD-A1).
export const SERVICES = [
  { id: "tractor", label: "Tractor", owner: "work", bases: ["hour", "day", "season", "work"], work: "acre" },
  { id: "rotavator", label: "Rotavator", owner: "work", bases: ["hour", "day", "work"], work: "acre" },
  { id: "harvester", label: "Harvester", owner: "work", bases: ["hour", "day", "season", "work"], work: "acre" },
  { id: "sprayer", label: "Sprayer", owner: "work", bases: ["hour", "day", "work"], work: "acre" },
  { id: "drone", label: "Spraying drone", owner: "work", bases: ["hour", "work"], work: "acre" },
  { id: "operator", label: "Machine operator", owner: "work", bases: ["hour", "day", "season"], work: "job" },
  { id: "labour", label: "Farm labour", owner: "work", bases: ["day", "season", "work"], work: "job" },
  { id: "crop_transport", label: "Crop transport", owner: "move", bases: ["work"], work: "trip" },
  { id: "machine_transport", label: "Machine transport", owner: "move", bases: ["work"], work: "trip" },
];
export const BASES = {
  hour: { label: "By the hour", unit: "hour", plain: "Pay for the hours the machine or person works. You confirm the hours when the job ends." },
  day: { label: "By the day", unit: "day", plain: "A full working day. Good for labour teams and long machine jobs." },
  season: { label: "For the season", unit: "day", plain: "Reserve a window in the crop season. This only records your wish — it is reconfirmed before the job and is no promise that anyone will be free." },
  work: { label: "Per job", unit: "unit", plain: "Priced for the work itself — per acre, per trip or per job — instead of time." },
};
export const CROPS = ["Paddy", "Cotton", "Maize", "Sugarcane", "Chilli", "Other"];
export const service = (id) => SERVICES.find((s) => s.id === id) || null;
export const ownerOf = (id) => service(id)?.owner || null;
export const basesFor = (id) => (service(id)?.bases || []).slice();
export const unitFor = (serviceId, basis) => { const s = service(serviceId); if (!s || !BASES[basis]) return ""; return basis === "work" ? s.work : BASES[basis].unit; };
export const plural = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;

export const emptyDraft = () => ({ service: "", village: "", acres: "", crop: "", basis: "", qty: 1, start: "", seasonEnd: "", note: "" });

// Validation. `now` is injected so tests are deterministic. Returns { ok, errors } with one plain sentence per field.
export function validate(d, now = Date.now()) {
  const e = {}; const s = service(d.service);
  if (!s) e.service = "Choose what you need.";
  if (!String(d.village || "").trim()) e.village = "Tell us the village or landmark near your field.";
  else if (String(d.village).trim().length > 80) e.village = "Please keep this under 80 characters.";
  if (s && s.owner === "work" && s.work === "acre" && d.basis === "work") {
    const a = Number(d.acres); if (!Number.isFinite(a) || a <= 0) e.acres = "Enter the plot size in acres."; else if (a > 500) e.acres = "That looks too large — check the number.";
  }
  if (s && !s.bases.includes(d.basis)) e.basis = "Choose how you want to book.";
  const q = Number(d.qty); if (!Number.isInteger(q) || q < 1) e.qty = "Enter a whole number, 1 or more."; else if (q > 365) e.qty = "That is more than a year — check the number.";
  const st = Date.parse(d.start); if (!d.start || !Number.isFinite(st)) e.start = "Pick the start date and time."; else if (st < now - 60000) e.start = "That time has passed. Pick a later time.";
  if (d.basis === "season") { const en = Date.parse(d.seasonEnd); if (!d.seasonEnd || !Number.isFinite(en)) e.seasonEnd = "Pick the last day you can use this."; else if (Number.isFinite(st) && en <= st) e.seasonEnd = "The last day must be after the start."; }
  return { ok: Object.keys(e).length === 0, errors: e };
}

// What the review screen may show. NEVER a price: no rate source exists. Only what the person typed.
export function summary(d) {
  const s = service(d.service); const b = BASES[d.basis]; const u = unitFor(d.service, d.basis); const rows = [];
  if (s) rows.push(["Need", s.label]); rows.push(["Near", String(d.village || "").trim() || "—"]);
  if (d.acres) rows.push(["Plot", `${Number(d.acres)} acres${d.crop ? ` · ${d.crop}` : ""}`]);
  if (b) rows.push(["Basis", `${b.label} · ${plural(Number(d.qty) || 0, u === "unit" ? "job" : u)}`]);
  if (d.start) rows.push(["Starts", d.start.replace("T", " ")]); if (d.basis === "season" && d.seasonEnd) rows.push(["Until", d.seasonEnd.replace("T", " ")]);
  rows.push(["Price", "Shown when verified owners are connected"]);
  return rows;
}
// Sample estimate for the approved K03 foundation only (hr/day/trip × the SAMPLE rate printed on the sample listing). Never a quote.
export const sampleEstimate = (rate, n) => (Number.isFinite(rate) && Number.isInteger(n) && n >= 1 ? rate * n : null);
// Words that must never appear on these screens (nothing is live): used by the tests as a copy contract.
export const FORBIDDEN_CLAIMS = [/\bconfirmed\b/i, /\bbooked\b/i, /\bon (the|its) way\b/i, /\barriving\b/i, /\bETA\b/i, /\bavailable (now|today|in)\b/i, /\bguarantee/i, /\bverified (owner|operator|driver)s? (near|nearby)\b/i, /\bwithin \d+ ?(min|hour)/i];
