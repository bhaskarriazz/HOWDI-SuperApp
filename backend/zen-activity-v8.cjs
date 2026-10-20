'use strict';
// ZEN V2 — Activity & receipts, activity timeline, published legal documents.   (helper a2-activity)
//
// READ-ONLY. This module never inserts, updates or deletes a domain row and creates no table. It reads records that other
// features already wrote (Shop orders, Works bookings, Move rides, Learn purchases/enrolments, refunds, role changes,
// sign-ins) for the SIGNED-IN person only, and answers "not enabled" for a source whose table does not exist in this
// deployment (Works / Move / Learn V8 tables exist only in the V8 preview). Nothing is invented: a person with no records
// gets an empty list.
//
// Routes (GET only; documented in docs/zen/a2-activity-API.md):
//   /api/v8/activity/receipts?filter=&limit=&cursor=     session   one row per money/booking record
//   /api/v8/activity/receipts/:key                       session   one receipt; another person's record = 404
//   /api/v8/activity/timeline?limit=&cursor=&days=       session   latest state of each of the person's own records
//   /api/v8/legal/documents                              public    which legal documents are published
//   /api/v8/legal/documents/:slug                        public    one published document (404 NOT_PUBLISHED otherwise)
//
// Identity is the Bearer session only. No query/body field can name another person. Internal numeric ids never leave the
// server; only public codes (order uuid, BKG-/HR-/CRS- codes, order numbers, transaction codes) and @handles do.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const FILTERS = ['all', 'orders', 'bookings', 'rides', 'payments', 'learning'];
const MAX_LIMIT = 50, DEFAULT_LIMIT = 20, MAX_DAYS = 365, DEFAULT_DAYS = 90;
const REQUEST_TTL_MIN = 30, AUTO_CONFIRM_H = 48; // mirror of works-v8.cjs advance() (read-only evaluation, nothing is written)

// ---------------------------------------------------------------- pure helpers (unit-tested)
const up = (v) => String(v == null ? '' : v).trim().toUpperCase();
const money = (n) => Math.round(Number(n || 0) * 100) / 100;
const text = (v, max) => String(v == null ? '' : v).normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const iso = (v) => { if (!v) return null; const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString() : null; };
const ms = (v) => { const t = v ? new Date(v).getTime() : NaN; return Number.isFinite(t) ? t : 0; };
const human = (s) => { const t = String(s || '').toLowerCase().replace(/_/g, ' ').trim(); return t ? t[0].toUpperCase() + t.slice(1) : 'Updated'; };
const opaque = (id) => crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 16);
const firstPart = (s, n) => { const t = text(String(s || '').split(',')[0], 200); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };

function parseLimit(raw) {
  if (raw == null || raw === '') return { value: DEFAULT_LIMIT };
  if (!/^\d{1,6}$/.test(String(raw))) return { error: 'BAD_LIMIT' };
  return { value: Math.min(MAX_LIMIT, Math.max(1, parseInt(raw, 10))) };
}
function parseDays(raw) {
  if (raw == null || raw === '') return { value: DEFAULT_DAYS };
  if (!/^\d{1,6}$/.test(String(raw))) return { error: 'BAD_DAYS' };
  return { value: Math.min(MAX_DAYS, Math.max(1, parseInt(raw, 10))) };
}
const KEY_RE = /^(ord|bkg|ride|crs|lrn)\.[A-Za-z0-9-]{1,64}$/;          // a receipt key
const CURSOR_KEY_RE = /^[a-z]{2,6}\.[A-Za-z0-9._-]{1,100}$/;            // any feed item key (receipts and timeline)
function encodeCursor(atMs, key) { return Buffer.from(JSON.stringify([atMs, key])).toString('base64url'); }
function decodeCursor(raw) {
  if (raw == null || raw === '') return { value: null };
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(String(raw))) return { error: 'BAD_CURSOR' };
  try {
    const [a, k] = JSON.parse(Buffer.from(String(raw), 'base64url').toString('utf8'));
    if (!Number.isSafeInteger(a) || a < 0 || a > 4e12 || !CURSOR_KEY_RE.test(String(k))) return { error: 'BAD_CURSOR' };
    return { value: { at: a, key: String(k) } };
  } catch { return { error: 'BAD_CURSOR' }; }
}
// Newest first; ties broken by key so the order is total and a cursor is exact.
const newer = (x, y) => (y.atMs - x.atMs) || (x.key < y.key ? 1 : x.key > y.key ? -1 : 0);
function mergePage(lists, cursor, limit) {
  let all = [].concat(...lists);
  if (cursor) all = all.filter((x) => x.atMs < cursor.at || (x.atMs === cursor.at && x.key < cursor.key));
  all.sort(newer);
  const page = all.slice(0, limit);
  const more = all.length > limit;
  return { page, next: more && page.length ? encodeCursor(page[page.length - 1].atMs, page[page.length - 1].key) : null };
}

// ---- Shop order vocabulary (orders.status / payment_status / order_shipments.status as written by server.js) ----
function shipmentSummary(statuses) {
  const s = (Array.isArray(statuses) ? statuses : []).map(up).filter((x) => x && x !== 'CANCELLED' && x !== 'REJECTED');
  if (!s.length) return '';
  if (s.every((x) => x === 'DELIVERED')) return 'DELIVERED';
  if (s.includes('OUT_FOR_DELIVERY')) return 'OUT_FOR_DELIVERY';
  if (s.some((x) => x === 'SHIPPED' || x === 'IN_TRANSIT')) return 'IN_TRANSIT';
  if (s.some((x) => x === 'PACKED' || x === 'READY_FOR_HANDOVER')) return 'PACKED';
  return 'PENDING';
}
function orderState(o) {
  const st = up(o.status), pay = up(o.payment_status), ship = shipmentSummary(o.ship_statuses);
  if (st === 'CANCELLED' || st === 'CANCELED') return pay === 'REFUNDED' ? { state: 'refunded', label: 'Refunded', done: true } : { state: 'cancelled', label: 'Cancelled', done: true };
  if (st === 'CANCELLATION_PENDING' || st === 'CANCELLATION_REVIEW') return { state: 'cancelling', label: 'Cancellation in progress', done: false };
  if (st === 'PAYMENT_EXPIRED' || pay === 'FAILED') return { state: 'payment_failed', label: 'Payment failed', done: true };
  if (st === 'DELIVERED' || ship === 'DELIVERED') return { state: 'delivered', label: 'Delivered', done: true };
  if (pay === 'REFUNDED') return { state: 'refunded', label: 'Refunded', done: true };
  if (ship === 'OUT_FOR_DELIVERY') return { state: 'out_for_delivery', label: 'Out for delivery', done: false };
  if (ship === 'IN_TRANSIT' || st === 'SHIPPED') return { state: 'on_the_way', label: 'On the way', done: false };
  if (ship === 'PACKED' || st === 'PACKED') return { state: 'packed', label: 'Packed', done: false };
  if (pay === 'PENDING' && up(o.payment_method) !== 'COD') return { state: 'payment_pending', label: 'Payment pending', done: false };
  return { state: 'placed', label: 'Order placed', done: false };
}
function orderMoney(o) {
  const pay = up(o.payment_status), cod = up(o.payment_method) === 'COD', st = up(o.status);
  if (up(o.order_kind) === 'REPLACEMENT') return { money: 'none', label: 'Replacement — nothing to pay' };
  if (pay === 'PAID') return { money: 'paid', label: 'Paid' };
  if (pay === 'REFUNDED') return { money: 'refunded', label: 'Refunded' };
  if (pay === 'FAILED' || st === 'PAYMENT_EXPIRED') return { money: 'failed', label: 'Payment failed' };
  if (st === 'CANCELLED' || st === 'CANCELED') return { money: 'none', label: 'Cancelled — nothing charged' };
  if (cod) return { money: 'cod', label: 'Pay on delivery' };
  if (pay === 'PENDING') return { money: 'pending', label: 'Payment pending' };
  return { money: 'none', label: 'No payment needed' };
}
const itemsTitle = (items) => {
  const names = (Array.isArray(items) ? items : []).map((i) => text(i && i.name, 80)).filter(Boolean);
  if (!names.length) return 'Shop order';
  return names.length > 1 ? `${names[0]} + ${names.length - 1} more` : names[0];
};
function shapeOrder(o) {
  const st = orderState(o), mo = orderMoney(o);
  const grand = money(o.grand_total);
  const replacement = up(o.order_kind) === 'REPLACEMENT';
  return {
    key: `ord.${o.id}`, kind: 'order', pillar: 'Shop', title: itemsTitle(o.items), sub: o.order_number ? `Order ${text(o.order_number, 40)}` : null,
    at: iso(o.created_at), atMs: ms(o.created_at), amount: replacement ? null : grand, currency: text(o.currency || 'INR', 3) || 'INR',
    state: st.state, state_label: st.label, done: st.done, money: mo.money, money_label: mo.label, receipt: mo.money === 'paid' || mo.money === 'refunded', sandbox: false,
    ref: { kind: 'order', id: String(o.id) },
  };
}

// ---- Works booking (read-only mirror of works-v8.cjs advance(): a booking read late is shown in the state the next read would give it)
function effectiveWorksState(b, now = Date.now()) {
  const st = up(b.state);
  if (st === 'REQUESTED' && now - ms(b.requested_at) > REQUEST_TTL_MIN * 60000) return 'EXPIRED';
  if (st === 'ACCEPTED' && b.consent_due && now > ms(b.consent_due)) return 'EXPIRED';
  if (st === 'COMPLETED' && b.completed_at && now - ms(b.completed_at) > AUTO_CONFIRM_H * 3600e3) return 'CLOSED';
  return st;
}
const WORKS_LABEL = { REQUESTED: 'Waiting for the worker', ACCEPTED: 'Worker accepted — confirm to continue', CONFIRMED: 'Confirmed', EN_ROUTE: 'Worker on the way', ARRIVED: 'Worker arrived', IN_PROGRESS: 'Work in progress', COMPLETED: 'Job done — please confirm', CLOSED: 'Completed', DISPUTED: 'Issue raised', CANCELLED: 'Cancelled', DECLINED: 'Declined', EXPIRED: 'Expired', REJECTED: 'Declined' };
const WORKS_DONE = new Set(['CLOSED', 'CANCELLED', 'DECLINED', 'EXPIRED', 'REJECTED']);
function worksMoney(b, state) {
  const method = up(b.method), pay = up(b.pay_state);
  if (method === 'HPAY') {
    if (pay === 'HELD') return ['CANCELLED', 'DECLINED', 'EXPIRED', 'REJECTED'].includes(state)
      ? { money: 'held', label: 'Refund pending (HPay test)', sandbox: true } // works-v8 refunds on its next read; this module never writes
      : { money: 'held', label: 'Held until the job is done', sandbox: true };
    if (pay === 'RELEASED') return { money: 'paid', label: 'Paid (HPay test)', sandbox: true };
    if (pay === 'REFUNDED') return { money: 'refunded', label: 'Refunded (HPay test)', sandbox: true };
    return { money: 'none', label: 'No payment taken yet', sandbox: true };
  }
  if (state === 'CANCELLED' || state === 'DECLINED' || state === 'EXPIRED' || state === 'REJECTED') return { money: 'none', label: 'Nothing charged', sandbox: false };
  return { money: 'offline', label: 'Pay the worker directly', sandbox: false };
}
function shapeBooking(b, now = Date.now()) {
  const state = effectiveWorksState(b, now), mo = worksMoney(b, state);
  const handle = b.worker_handle ? `@${text(b.worker_handle, 40).replace(/^@/, '')}` : '';
  const service = text(b.service, 60) || 'Work booking';
  return {
    key: `bkg.${b.code}`, kind: 'booking', pillar: 'Work', title: handle ? `${service} — ${handle}` : service, sub: b.area ? text(b.area, 80) : null,
    at: iso(b.requested_at), atMs: ms(b.requested_at), amount: money(b.amount), currency: 'INR', state: state.toLowerCase(), state_label: WORKS_LABEL[state] || human(state), done: WORKS_DONE.has(state),
    money: mo.money, money_label: mo.label, receipt: ['paid', 'refunded', 'held'].includes(mo.money), sandbox: mo.sandbox,
    ref: { kind: 'booking', code: b.code, state: state.toLowerCase() },
  };
}

// ---- Move ride (fare is stored in paise)
const RIDE_LABEL = { requested: 'Finding a driver', accepted: 'Driver on the way', in_trip: 'On the trip', completed: 'Trip finished', cancelled: 'Cancelled', expired: 'No driver found' };
function rideMoney(r) {
  const ps = String(r.payment_state || '').toLowerCase(), method = r.quote && r.quote.payment;
  const sandbox = method === 'hpay_test';
  if (ps === 'paid') return { money: 'paid', label: method === 'cash' ? 'Paid in cash' : 'Paid (HPay test)', sandbox };
  if (ps === 'refunded') return { money: 'refunded', label: 'Refunded', sandbox };
  if (ps === 'failed') return { money: 'failed', label: 'Payment failed', sandbox };
  if (['cancelled', 'expired'].includes(String(r.state))) return { money: 'none', label: 'Nothing charged', sandbox };
  return { money: method === 'cash' ? 'cod' : 'pending', label: method === 'cash' ? 'Pay the driver in cash' : 'Payment pending', sandbox };
}
const rupeesFromPaise = (p) => money((Number(p) || 0) / 100);
function shapeRide(r) {
  const q = r.quote || {}, mo = rideMoney(r), state = String(r.state || '');
  const cls = text(q.vehicle_class, 20) || 'Ride';
  const dest = firstPart(q.destination, 30);
  return {
    key: `ride.${r.code}`, kind: 'ride', pillar: 'Move', title: dest ? `${cls} to ${dest}` : cls, sub: q.pickup ? `from ${firstPart(q.pickup, 30)}` : null,
    at: iso(r.created_at), atMs: ms(r.created_at), amount: q.fare && Number.isFinite(Number(q.fare.total)) ? rupeesFromPaise(q.fare.total) : null, currency: 'INR',
    state, state_label: RIDE_LABEL[state] || human(state), done: ['completed', 'cancelled', 'expired'].includes(state), money: mo.money, money_label: mo.label,
    receipt: mo.money === 'paid' || mo.money === 'refunded', sandbox: mo.sandbox, ref: { kind: 'ride', code: r.code, state },
  };
}

// ---- Learn
function learnMoney(p) {
  const pay = up(p.payment_status), ps = up(p.purchase_status);
  if (pay === 'REFUNDED' || ps === 'REFUNDED') return { money: 'refunded', label: 'Refunded' };
  if (pay === 'PAID') return { money: 'paid', label: 'Paid' };
  if (pay === 'FAILED') return { money: 'failed', label: 'Payment failed' };
  if (pay === 'PENDING') return { money: 'pending', label: 'Payment pending' };
  return { money: 'none', label: 'No payment needed' };
}
function shapePurchase(p) {
  const mo = learnMoney(p), at = p.paid_at || p.created_at;
  return {
    key: `crs.${p.purchase_code}`, kind: 'course', pillar: 'Learn', title: text(p.title, 90) || 'Course', sub: 'Course purchase', at: iso(at), atMs: ms(at), amount: money(p.payable_amount), currency: text(p.currency || 'INR', 3) || 'INR',
    state: mo.money, state_label: mo.label, done: true, money: mo.money, money_label: mo.label, receipt: mo.money === 'paid' || mo.money === 'refunded', sandbox: false,
    ref: { kind: 'course', code: p.course_code || null },
  };
}
function shapeLearnPayment(p) {
  return {
    key: `lrn.${p.txn}`, kind: 'course', pillar: 'Learn', title: text(p.title, 90) || 'Course', sub: 'Course (HPay test)', at: iso(p.created_at), atMs: ms(p.created_at), amount: money(p.amount), currency: 'INR',
    state: 'paid', state_label: 'Paid (HPay test)', done: true, money: 'paid', money_label: 'Paid (HPay test)', receipt: true, sandbox: true, ref: { kind: 'course', code: p.course_code || null },
  };
}

// ---- Timeline shaping (latest state of each of the person's own records)
const ACTION_LABEL = { order: 'Track', booking: 'Open', ride: 'Open', course: 'Continue', refund: 'View', role: 'Open' };
function timelineOrder(o) {
  const st = orderState(o);
  const tone = st.done ? 'done' : 'live';
  return { key: `ord.${o.id}`, kind: 'order', pillar: 'Shop', title: st.label, detail: itemsTitle(o.items), at: iso(o.at), atMs: ms(o.at), tone, action: st.done ? 'Open' : ACTION_LABEL.order, ref: { kind: 'order', id: String(o.id) } };
}
function timelineBooking(b, now = Date.now()) {
  const state = effectiveWorksState(b, now);
  const needs = state === 'ACCEPTED' || state === 'COMPLETED';
  const tone = WORKS_DONE.has(state) ? 'done' : needs ? 'action' : 'live';
  const handle = b.worker_handle ? ` · @${text(b.worker_handle, 40).replace(/^@/, '')}` : '';
  return { key: `bkg.${b.code}`, kind: 'booking', pillar: 'Work', title: WORKS_LABEL[state] || human(state), detail: `${text(b.service, 60) || 'Work booking'}${handle}`, at: iso(b.at), atMs: ms(b.at), tone, action: needs ? 'Review' : ACTION_LABEL.booking, ref: { kind: 'booking', code: b.code, state: state.toLowerCase() } };
}
function timelineRide(r) {
  const q = r.quote || {}, state = String(r.state || '');
  const paid = String(r.payment_state || '') === 'paid';
  const title = state === 'completed' ? (paid ? 'Ride receipt ready' : 'Trip finished') : (RIDE_LABEL[state] || human(state));
  const dest = firstPart(q.destination, 30);
  return { key: `ride.${r.code}`, kind: 'ride', pillar: 'Move', title, detail: dest ? `${text(q.vehicle_class, 20) || 'Ride'} to ${dest}` : 'Ride', at: iso(r.at), atMs: ms(r.at), tone: ['completed', 'cancelled', 'expired'].includes(state) ? 'done' : 'live', action: ACTION_LABEL.ride, ref: { kind: 'ride', code: r.code, state } };
}
const REFUND_PROGRESS = new Set(['REQUESTED', 'PENDING', 'APPROVED', 'PROCESSING', 'INITIATED']);
function timelineRefund(f) {
  const st = up(f.status), amt = money(f.amount);
  const title = REFUND_PROGRESS.has(st) ? `Refund in progress — ₹${amt}` : st === 'PROCESSED' || st === 'COMPLETED' || st === 'REFUNDED' || st === 'SUCCESS' ? `Refund completed — ₹${amt}` : st === 'REJECTED' ? `Refund not approved — ₹${amt}` : st === 'FAILED' ? `Refund failed — ₹${amt}` : `Refund ${human(st).toLowerCase()} — ₹${amt}`;
  return { key: `ord.${f.order_id}.refund`, kind: 'refund', pillar: 'Shop', title, detail: f.order_number ? `Order ${text(f.order_number, 40)}` : 'Refund', at: iso(f.at), atMs: ms(f.at), tone: REFUND_PROGRESS.has(st) ? 'live' : 'done', action: ACTION_LABEL.refund, ref: { kind: 'order', id: String(f.order_id) } };
}
function timelineCourse(c) {
  const done = up(c.status) === 'COMPLETED';
  const pct = Math.max(0, Math.min(100, parseInt(c.progress, 10) || 0));
  return { key: `crs.${c.course_code || opaque(c.course_id)}`, kind: 'course', pillar: 'Learn', title: done ? 'Course completed' : pct > 0 ? `Keep going — ${pct}% done` : 'Course started', detail: text(c.title, 90) || 'Course', at: iso(c.at), atMs: ms(c.at), tone: done ? 'done' : 'live', action: done ? 'Open' : ACTION_LABEL.course, ref: { kind: 'course', code: c.course_code || null } };
}
function timelineRole(r) {
  const st = up(r.role_status), name = text(r.name, 60) || 'Role';
  const title = st === 'ACTIVE' ? `${name} role is active` : st === 'REJECTED' ? `${name} request not approved` : st === 'SUSPENDED' ? `${name} role paused` : `${name} request sent`;
  return { key: `role.${r.code}`, kind: 'role', pillar: 'Account', title, detail: 'Your roles', at: iso(r.at), atMs: ms(r.at), tone: st === 'ACTIVE' || st === 'REJECTED' || st === 'SUSPENDED' ? 'done' : 'live', action: ACTION_LABEL.role, ref: { kind: 'role', code: String(r.code) } };
}
function timelineLogin(l) {
  const n = Number(l.n) || 1;
  return { key: `login.${l.day}`, kind: 'login', pillar: 'Account', title: n > 1 ? `Signed in ${n} times` : 'Signed in', detail: 'Your account', at: iso(l.at), atMs: ms(l.at), tone: 'done', action: null, ref: null };
}

// ---- Receipt detail helpers
const PAY_METHOD = { COD: 'Cash on delivery', UPI: 'UPI', CARD: 'Card', NETBANKING: 'Net banking', WALLET: 'Wallet', ONLINE: 'Online payment', RAZORPAY: 'Online payment' };
const payMethodLabel = (m) => PAY_METHOD[up(m)] || (m ? human(m) : 'Not recorded');

// ---- Legal documents (file-backed; nothing is published unless a real file exists)
const LEGAL_DOCS = [
  { slug: 'terms', title: 'Terms of use' },
  { slug: 'privacy', title: 'Privacy policy' },
  { slug: 'refunds', title: 'Refund & returns policy' },
  { slug: 'payments', title: 'Payments policy' },
  { slug: 'community', title: 'Community guidelines' },
  { slug: 'scams', title: 'Scam awareness' },
];
function parseLegalText(raw) {
  const blocks = []; let para = [];
  const flush = () => { if (para.length) { blocks.push({ type: 'p', text: text(para.join(' '), 4000) }); para = []; } };
  for (const line of String(raw || '').replace(/\r/g, '').split('\n')) {
    const t = line.trim();
    if (!t) { flush(); continue; }
    const h = /^#{1,3}\s+(.+)$/.exec(t);
    if (h) { flush(); blocks.push({ type: 'h', text: text(h[1], 200) }); continue; }
    const li = /^[-*]\s+(.+)$/.exec(t);
    if (li) { flush(); blocks.push({ type: 'li', text: text(li[1], 1000) }); continue; }
    para.push(t);
  }
  flush();
  return blocks.filter((b) => b.text);
}
function readManifest(dir) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    return m && typeof m === 'object' ? m : {};
  } catch { return {}; }
}
function legalDocument(dir, slug) {
  const meta = LEGAL_DOCS.find((d) => d.slug === slug); if (!meta) return null;
  const m = readManifest(dir); const entry = (Array.isArray(m.documents) ? m.documents : []).find((d) => d && d.slug === slug);
  const out = { slug, title: meta.title, published: false, updated_at: null, blocks: [] };
  if (!entry || typeof entry.file !== 'string' || !/^[A-Za-z0-9._-]{1,80}$/.test(entry.file)) return out;
  try {
    const full = path.join(dir, entry.file);
    if (path.dirname(full) !== path.resolve(dir)) return out;
    const st = fs.statSync(full); if (!st.isFile() || st.size === 0 || st.size > 400 * 1024) return out;
    const blocks = parseLegalText(fs.readFileSync(full, 'utf8'));
    if (!blocks.length) return out;
    const upd = /^\d{4}-\d{2}-\d{2}$/.test(String(entry.updated || '')) ? String(entry.updated) : null;
    return { ...out, published: true, updated_at: upd, blocks };
  } catch { return out; }
}
function grievanceOfficer(dir) {
  const g = readManifest(dir).grievance_officer;
  if (!g || typeof g !== 'object') return null;
  const name = text(g.name, 80), email = text(g.email, 120);
  if (!name || /tbd|todo|xxx/i.test(name) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return null;
  return { name, email };
}

// ---------------------------------------------------------------- the module
function createZenActivityV8({ pool, sendJSON, getSessionUserFromRequest, legalDir, logger = console }) {
  const LEGAL_DIR = legalDir || path.join(__dirname, 'legal');
  const reply = (res, status, body) => { res.setHeader('Cache-Control', 'no-store'); return sendJSON(res, status, body); };
  const fail = (res, status, code, message) => reply(res, status, { status: 'error', code, message });
  const ok = (res, body) => reply(res, 200, { status: 'success', ...body });

  async function sourcesAvailable() {
    const names = ['orders', 'order_items', 'order_shipments', 'payment_transactions', 'payment_refunds', 'howdi_v8_works_bookings', 'works_services', 'works_workers', 'howdi_connect_profiles', 'howdi_v8_refs2',
      'howdi_rides', 'howdi_ride_events', 'howdi_ride_ledger', 'learning_course_purchases', 'learning_courses', 'howdi_v8_learn_payments', 'user_course_enrollments', 'user_roles', 'roles', 'user_security_events'];
    const row = (await pool.query(`SELECT ${names.map((n, i) => `to_regclass($${i + 1}) IS NOT NULL AS "${n}"`).join(', ')}`, names.map((n) => `public.${n}`))).rows[0];
    const has = (...n) => n.every((x) => row[x] === true);
    return {
      orders: has('orders', 'order_items'), shipments: has('order_shipments'), tx: has('payment_transactions'), refunds: has('payment_refunds', 'orders'),
      bookings: has('howdi_v8_works_bookings', 'works_services', 'works_workers', 'howdi_connect_profiles', 'howdi_v8_refs2'),
      rides: has('howdi_rides'), rideEvents: has('howdi_ride_events'), rideLedger: has('howdi_ride_ledger'),
      purchases: has('learning_course_purchases', 'learning_courses'), learnPay: has('howdi_v8_learn_payments', 'learning_courses'), enrol: has('user_course_enrollments', 'learning_courses'), refs: has('howdi_v8_refs2'),
      roles: has('user_roles', 'roles'), logins: has('user_security_events'),
    };
  }

  // Course public codes (CRS-…) only if they were already issued; this module never issues one.
  async function courseCodes(ids) {
    const uniq = [...new Set(ids.filter(Boolean).map(String))]; const out = new Map();
    if (!uniq.length) return out;
    const rows = (await pool.query(`SELECT entity_key, public_code FROM howdi_v8_refs2 WHERE entity_type='LCRS' AND entity_key=ANY($1::text[])`, [uniq])).rows;
    for (const r of rows) out.set(String(r.entity_key), r.public_code);
    return out;
  }

  // ---------------------------------------------------------- receipts list
  async function receiptSources(uid, filter, before, n, av) {
    const beforeTs = before == null ? null : new Date(before).toISOString();
    const lens = (name) => filter === 'all' || filter === 'payments' || filter === name;
    const payOnly = filter === 'payments';
    const jobs = [];
    if (lens('orders')) jobs.push(['orders', av.orders, async () => {
      const rows = (await pool.query(
        `SELECT o.id, o.order_number, o.status, o.payment_status, o.payment_method, o.order_kind, o.grand_total, o.currency, o.created_at,
                (SELECT COALESCE(json_agg(json_build_object('name', x.product_name) ORDER BY x.created_at, x.id), '[]'::json) FROM order_items x WHERE x.order_id=o.id) AS items,
                ${av.shipments ? `(SELECT COALESCE(array_agg(DISTINCT s.status), ARRAY[]::varchar[]) FROM order_shipments s WHERE s.order_id=o.id)` : `ARRAY[]::varchar[]`} AS ship_statuses
           FROM orders o WHERE o.user_id=$1 AND ($2::timestamptz IS NULL OR o.created_at <= $2::timestamptz)
            ${payOnly ? `AND UPPER(COALESCE(o.payment_status,'')) IN ('PAID','REFUNDED','FAILED')` : ''}
          ORDER BY o.created_at DESC, o.id DESC LIMIT $3`, [uid, beforeTs, n])).rows;
      return rows.map(shapeOrder);
    }]);
    if (lens('bookings')) jobs.push(['bookings', av.bookings, async () => {
      const rows = (await pool.query(
        `SELECT b.state, b.requested_at, b.consent_due, b.completed_at, b.amount, b.method, b.pay_state, b.area, sv.name AS service, rf.public_code AS code,
                (SELECT p.public_username FROM works_workers w JOIN howdi_connect_profiles p ON p.user_id=w.user_id WHERE w.id=b.worker_id) AS worker_handle
           FROM howdi_v8_works_bookings b
           JOIN howdi_v8_refs2 rf ON rf.entity_type='WBKG' AND rf.entity_key=b.work_order_id::text
           LEFT JOIN works_services sv ON sv.id=b.service_id
          WHERE b.customer_user_id=$1 AND ($2::timestamptz IS NULL OR b.requested_at <= $2::timestamptz)
            ${payOnly ? `AND UPPER(COALESCE(b.pay_state,'')) IN ('HELD','RELEASED','REFUNDED')` : ''}
          ORDER BY b.requested_at DESC, b.work_order_id DESC LIMIT $3`, [uid, beforeTs, n])).rows;
      const now = Date.now(); return rows.map((r) => shapeBooking(r, now));
    }]);
    if (lens('rides')) jobs.push(['rides', av.rides, async () => {
      const rows = (await pool.query(
        `SELECT r.code, r.state, r.payment_state, r.created_at, r.quote FROM howdi_rides r
          WHERE r.customer_id=$1 AND ($2::timestamptz IS NULL OR r.created_at <= $2::timestamptz)
            ${payOnly ? `AND r.payment_state IN ('paid','refunded','failed')` : ''}
          ORDER BY r.created_at DESC, r.code DESC LIMIT $3`, [uid, beforeTs, n])).rows;
      return rows.map(shapeRide);
    }]);
    if (lens('learning')) {
      jobs.push(['learning', av.purchases, async () => {
        const rows = (await pool.query(
          `SELECT p.purchase_code, p.payable_amount, p.currency, p.payment_status, p.purchase_status, p.paid_at, p.created_at, p.course_id, c.title
             FROM learning_course_purchases p JOIN learning_courses c ON c.id=p.course_id
            WHERE p.user_id=$1 AND ($2::timestamptz IS NULL OR COALESCE(p.paid_at,p.created_at) <= $2::timestamptz)
              ${payOnly ? `AND UPPER(COALESCE(p.payment_status,'')) IN ('PAID','REFUNDED','FAILED')` : ''}
            ORDER BY COALESCE(p.paid_at,p.created_at) DESC, p.purchase_code DESC LIMIT $3`, [uid, beforeTs, n])).rows;
        const codes = av.refs ? await courseCodes(rows.map((r) => r.course_id)) : new Map();
        return rows.map((r) => shapePurchase({ ...r, course_code: codes.get(String(r.course_id)) || null }));
      }]);
      jobs.push(['learning_hpay', av.learnPay, async () => {
        const rows = (await pool.query(
          `SELECT p.txn, p.amount, p.created_at, p.course_id, c.title FROM howdi_v8_learn_payments p JOIN learning_courses c ON c.id=p.course_id
            WHERE p.user_id=$1 AND ($2::timestamptz IS NULL OR p.created_at <= $2::timestamptz) AND p.txn IS NOT NULL
            ORDER BY p.created_at DESC, p.txn DESC LIMIT $3`, [uid, beforeTs, n])).rows;
        const codes = av.refs ? await courseCodes(rows.map((r) => r.course_id)) : new Map();
        return rows.map((r) => shapeLearnPayment({ ...r, course_code: codes.get(String(r.course_id)) || null }));
      }]);
    }
    return runJobs(jobs);
  }

  // Every source runs on its own: one failing source degrades the answer ("partial") but never fabricates or hides the others.
  async function runJobs(jobs) {
    const sources = {}, lists = [];
    await Promise.all(jobs.map(async ([name, available, run]) => {
      if (!available) { sources[name] = 'not_enabled'; return; }
      try { lists.push(await run()); sources[name] = 'ok'; }
      catch (e) { sources[name] = 'error'; logger.error('[Zen activity] source failed:', name, e && (e.code || e.message)); }
    }));
    return { sources, lists };
  }

  const publicItem = (x) => { const { atMs, ...rest } = x; return rest; };
  function answerOrFail(res, sources, page) {
    const states = Object.values(sources);
    const enabled = states.filter((s) => s !== 'not_enabled');
    if (enabled.length && enabled.every((s) => s === 'error')) return fail(res, 503, 'SOURCES_UNAVAILABLE', 'Your activity could not be loaded right now. Please try again.');
    return null;
  }

  async function listReceipts(req, res, url, user) {
    const q = url.searchParams;
    const filter = q.has('filter') ? String(q.get('filter')) : 'all';
    if (!FILTERS.includes(filter)) return fail(res, 400, 'BAD_FILTER', 'Choose one of: all, orders, bookings, rides, payments, learning.');
    const lim = parseLimit(q.get('limit')); if (lim.error) return fail(res, 400, lim.error, 'Limit must be a whole number from 1 to 50.');
    const cur = decodeCursor(q.get('cursor')); if (cur.error) return fail(res, 400, cur.error, 'That page marker is not valid.');
    const av = await sourcesAvailable();
    const { sources, lists } = await receiptSources(user.id, filter, cur.value ? cur.value.at : null, lim.value + 1, av);
    const bad = answerOrFail(res, sources); if (bad) return bad;
    let items = [].concat(...lists);
    if (filter === 'payments') items = items.filter((i) => ['paid', 'refunded', 'held', 'failed'].includes(i.money));
    const { page, next } = mergePage([items], cur.value, lim.value);
    return ok(res, { filter, items: page.map(publicItem), next_cursor: next, sources, partial: Object.values(sources).includes('error'), statement: { available: false, reason: 'A combined statement is not available yet.' } });
  }

  // ---------------------------------------------------------- one receipt
  async function receiptOrder(uid, id, av) {
    if (!/^[0-9a-f-]{36}$/i.test(id) || !av.orders) return null;
    const o = (await pool.query(`SELECT * FROM orders WHERE id=$1::uuid AND user_id=$2`, [id, uid])).rows[0];
    if (!o) return null;
    const items = (await pool.query(`SELECT product_name AS name, variant_name, quantity, unit_price, line_total FROM order_items WHERE order_id=$1 ORDER BY created_at, id`, [o.id])).rows;
    const ships = av.shipments ? (await pool.query(`SELECT DISTINCT status FROM order_shipments WHERE order_id=$1`, [o.id])).rows.map((r) => r.status) : [];
    const tx = av.tx ? (await pool.query(`SELECT transaction_code, method, status, amount, paid_at, failed_at, refunded_at, created_at FROM payment_transactions WHERE order_id=$1 AND customer_user_id=$2 ORDER BY created_at DESC LIMIT 5`, [o.id, uid])).rows : [];
    const refunds = av.refunds ? (await pool.query(`SELECT refund_code, amount, status, reason, requested_at, processed_at FROM payment_refunds WHERE order_id=$1 ORDER BY requested_at DESC LIMIT 5`, [o.id])).rows : [];
    const base = shapeOrder({ ...o, items: items.map((i) => ({ name: i.name })), ship_statuses: ships });
    const paidTx = tx.find((t) => up(t.status) === 'PAID' || up(t.status) === 'REFUNDED') || null;
    const lines = items.map((i) => ({ label: text(i.name, 120), detail: text(i.variant_name, 80) || null, qty: Number(i.quantity) || 1, amount: money(i.line_total) }));
    const totals = [{ label: 'Items', amount: money(o.subtotal) }];
    if (money(o.discount_total) > 0) totals.push({ label: 'Discount', amount: -money(o.discount_total) });
    if (money(o.coupon_discount_total) > 0) totals.push({ label: o.coupon_code ? `Coupon ${text(o.coupon_code, 30)}` : 'Coupon', amount: -money(o.coupon_discount_total) });
    totals.push({ label: 'Delivery', amount: money(o.shipping_total) });
    if (money(o.tax_total) > 0) totals.push({ label: 'Tax', amount: money(o.tax_total) });
    return {
      ...publicItem(base), number: o.order_number ? text(o.order_number, 40) : null, lines, totals, total: money(o.grand_total),
      payment: { method: payMethodLabel(o.payment_method), status: base.money, status_label: base.money_label, paid_at: paidTx ? iso(paidTx.paid_at || paidTx.refunded_at) : null, reference: paidTx ? text(paidTx.transaction_code, 40) : null, sandbox: false },
      refunds: refunds.map((r) => ({ code: text(r.refund_code, 40), amount: money(r.amount), status: human(r.status), at: iso(r.processed_at || r.requested_at) })),
      placed_at: iso(o.created_at), delivered_at: iso(o.delivered_at), cancelled_at: iso(o.cancelled_at), deliver_to: [text(o.delivery_city, 60), text(o.delivery_state, 60)].filter(Boolean).join(', ') || null,
    };
  }
  async function receiptBooking(uid, code, av) {
    if (!/^BKG-[0-9A-F]{12}$/.test(code) || !av.bookings) return null;
    const b = (await pool.query(
      `SELECT b.state, b.requested_at, b.accepted_at, b.completed_at, b.cancelled_at, b.closed_at, b.consent_due, b.starts_at, b.amount, b.method, b.pay_state, b.hold_txn, b.release_txn, b.refund_txn, b.area, b.summary, b.cancel_reason, sv.name AS service, rf.public_code AS code,
              (SELECT p.public_username FROM works_workers w JOIN howdi_connect_profiles p ON p.user_id=w.user_id WHERE w.id=b.worker_id) AS worker_handle
         FROM howdi_v8_refs2 rf JOIN howdi_v8_works_bookings b ON b.work_order_id::text=rf.entity_key AND b.customer_user_id=$2
         LEFT JOIN works_services sv ON sv.id=b.service_id
        WHERE rf.entity_type='WBKG' AND rf.public_code=$1`, [code, uid])).rows[0];
    if (!b) return null;
    const base = shapeBooking(b);
    const ref = b.refund_txn || b.release_txn || b.hold_txn || null;
    return {
      ...publicItem(base), number: b.code, lines: [{ label: text(b.service, 80) || 'Work booking', detail: text(b.summary, 200) || null, qty: 1, amount: money(b.amount) }], totals: [], total: money(b.amount),
      payment: { method: up(b.method) === 'HPAY' ? 'HPay (test)' : 'Pay the worker directly', status: base.money, status_label: base.money_label, paid_at: null, reference: ref ? text(ref, 40) : null, sandbox: base.sandbox },
      refunds: [], starts_at: iso(b.starts_at), placed_at: iso(b.requested_at), completed_at: iso(b.completed_at), cancelled_at: iso(b.cancelled_at), cancel_reason: b.cancel_reason ? text(b.cancel_reason, 200) : null,
    };
  }
  async function receiptRide(uid, code, av) {
    if (!/^HR-[A-F0-9]+$/.test(code) || code.length > 40 || !av.rides) return null;
    const r = (await pool.query(`SELECT code, state, payment_state, created_at, quote FROM howdi_rides WHERE code=$1 AND customer_id=$2`, [code, uid])).rows[0];
    if (!r) return null;
    const base = shapeRide(r), fare = (r.quote && r.quote.fare) || {};
    const ledger = av.rideLedger ? (await pool.query(`SELECT kind, amount, payment, reference, created_at FROM howdi_ride_ledger WHERE ride_code=$1 ORDER BY created_at`, [r.code])).rows : [];
    const lines = [{ label: 'Base fare', qty: 1, amount: rupeesFromPaise(fare.base) }];
    if (Number(fare.scheduled) > 0) lines.push({ label: 'Scheduled ride', qty: 1, amount: rupeesFromPaise(fare.scheduled) });
    lines.push({ label: 'Service fee', qty: 1, amount: rupeesFromPaise(fare.service) });
    const collection = ledger.find((l) => l.kind === 'collection');
    return {
      ...publicItem(base), number: r.code, lines, totals: [], total: base.amount,
      payment: { method: r.quote && r.quote.payment === 'cash' ? 'Cash' : 'HPay test', status: base.money, status_label: base.money_label, paid_at: collection ? iso(collection.created_at) : null, reference: collection ? text(collection.reference, 40) : null, sandbox: base.sandbox },
      refunds: ledger.filter((l) => l.kind === 'refund').map((l) => ({ code: text(l.reference, 40), amount: Math.abs(rupeesFromPaise(l.amount)), status: 'Refunded', at: iso(l.created_at) })),
      placed_at: iso(r.created_at), route: { from: r.quote && r.quote.pickup ? text(r.quote.pickup, 120) : null, to: r.quote && r.quote.destination ? text(r.quote.destination, 120) : null },
    };
  }
  async function receiptPurchase(uid, code, av) {
    if (!/^[A-Za-z0-9-]{4,64}$/.test(code) || !av.purchases) return null;
    const p = (await pool.query(
      `SELECT p.purchase_code, p.payable_amount, p.list_price, p.discount_amount, p.currency, p.payment_status, p.purchase_status, p.payment_method, p.paid_at, p.created_at, p.course_id, c.title
         FROM learning_course_purchases p JOIN learning_courses c ON c.id=p.course_id WHERE p.purchase_code=$1 AND p.user_id=$2`, [code, uid])).rows[0];
    if (!p) return null;
    const codes = av.refs ? await courseCodes([p.course_id]) : new Map();
    const base = shapePurchase({ ...p, course_code: codes.get(String(p.course_id)) || null });
    const totals = [{ label: 'Course price', amount: money(p.list_price) }]; if (money(p.discount_amount) > 0) totals.push({ label: 'Discount', amount: -money(p.discount_amount) });
    return {
      ...publicItem(base), number: p.purchase_code, lines: [{ label: text(p.title, 120), qty: 1, amount: money(p.payable_amount) }], totals, total: money(p.payable_amount),
      payment: { method: payMethodLabel(p.payment_method), status: base.money, status_label: base.money_label, paid_at: iso(p.paid_at), reference: null, sandbox: false }, refunds: [], placed_at: iso(p.created_at),
    };
  }
  async function receiptLearnPayment(uid, txn, av) {
    if (!/^[A-Za-z0-9-]{4,64}$/.test(txn) || !av.learnPay) return null;
    const p = (await pool.query(`SELECT p.txn, p.amount, p.created_at, p.course_id, c.title FROM howdi_v8_learn_payments p JOIN learning_courses c ON c.id=p.course_id WHERE p.txn=$1 AND p.user_id=$2`, [txn, uid])).rows[0];
    if (!p) return null;
    const codes = av.refs ? await courseCodes([p.course_id]) : new Map();
    const base = shapeLearnPayment({ ...p, course_code: codes.get(String(p.course_id)) || null });
    return { ...publicItem(base), number: p.txn, lines: [{ label: text(p.title, 120), qty: 1, amount: money(p.amount) }], totals: [], total: money(p.amount), payment: { method: 'HPay (test)', status: 'paid', status_label: 'Paid (HPay test)', paid_at: iso(p.created_at), reference: text(p.txn, 40), sandbox: true }, refunds: [], placed_at: iso(p.created_at) };
  }

  async function oneReceipt(req, res, key, user) {
    const m = /^(ord|bkg|ride|crs|lrn)\.([A-Za-z0-9-]{1,64})$/.exec(key);
    if (!m) return fail(res, 404, 'NOT_FOUND', 'We could not find that receipt.');
    const av = await sourcesAvailable();
    const fn = { ord: receiptOrder, bkg: receiptBooking, ride: receiptRide, crs: receiptPurchase, lrn: receiptLearnPayment }[m[1]];
    const r = await fn(user.id, m[2], av);
    if (!r) return fail(res, 404, 'NOT_FOUND', 'We could not find that receipt.');
    // No receipt file exists anywhere in HOWDI yet: say so instead of offering a download that cannot work.
    return ok(res, { receipt: { ...r, download: { available: false, reason: 'Receipt files are not available yet. This page is your record.' } } });
  }

  // ---------------------------------------------------------- timeline
  async function timelineSources(uid, days, av) {
    const since = new Date(Date.now() - days * 86400e3).toISOString(), CAP = 60;
    const jobs = [];
    jobs.push(['orders', av.orders, async () => (await pool.query(
      `SELECT o.id, o.status, o.payment_status, o.payment_method, o.order_kind, o.updated_at, o.created_at, GREATEST(o.updated_at, o.created_at) AS at,
              (SELECT COALESCE(json_agg(json_build_object('name', x.product_name) ORDER BY x.created_at, x.id), '[]'::json) FROM order_items x WHERE x.order_id=o.id) AS items,
              ${av.shipments ? `(SELECT COALESCE(array_agg(DISTINCT s.status), ARRAY[]::varchar[]) FROM order_shipments s WHERE s.order_id=o.id)` : `ARRAY[]::varchar[]`} AS ship_statuses
         FROM orders o WHERE o.user_id=$1 AND GREATEST(o.updated_at, o.created_at) >= $2::timestamptz ORDER BY at DESC, o.id DESC LIMIT ${CAP}`, [uid, since])).rows.map(timelineOrder)]);
    jobs.push(['refunds', av.refunds, async () => (await pool.query(
      `SELECT f.order_id, f.amount, f.status, o.order_number, GREATEST(f.requested_at, COALESCE(f.processed_at, f.requested_at), COALESCE(f.rejected_at, f.requested_at), COALESCE(f.failed_at, f.requested_at)) AS at
         FROM payment_refunds f JOIN orders o ON o.id=f.order_id WHERE o.user_id=$1 AND f.requested_at >= $2::timestamptz ORDER BY at DESC LIMIT ${CAP}`, [uid, since])).rows.map(timelineRefund)]);
    jobs.push(['bookings', av.bookings, async () => {
      const now = Date.now();
      return (await pool.query(
        `SELECT b.state, b.requested_at, b.consent_due, b.completed_at, sv.name AS service, rf.public_code AS code,
                GREATEST(b.requested_at, COALESCE(b.accepted_at,b.requested_at), COALESCE(b.confirmed_at,b.requested_at), COALESCE(b.started_at,b.requested_at), COALESCE(b.completed_at,b.requested_at), COALESCE(b.cancelled_at,b.requested_at), COALESCE(b.closed_at,b.requested_at)) AS at,
                (SELECT p.public_username FROM works_workers w JOIN howdi_connect_profiles p ON p.user_id=w.user_id WHERE w.id=b.worker_id) AS worker_handle
           FROM howdi_v8_works_bookings b JOIN howdi_v8_refs2 rf ON rf.entity_type='WBKG' AND rf.entity_key=b.work_order_id::text LEFT JOIN works_services sv ON sv.id=b.service_id
          WHERE b.customer_user_id=$1 AND b.requested_at >= $2::timestamptz ORDER BY at DESC, rf.public_code DESC LIMIT ${CAP}`, [uid, since])).rows.map((r) => timelineBooking(r, now));
    }]);
    jobs.push(['rides', av.rides, async () => (await pool.query(
      `SELECT r.code, r.state, r.payment_state, r.quote, ${av.rideEvents ? `GREATEST(r.created_at, COALESCE((SELECT MAX(e.created_at) FROM howdi_ride_events e WHERE e.ref=r.code), r.created_at))` : 'r.created_at'} AS at
         FROM howdi_rides r WHERE r.customer_id=$1 AND r.created_at >= $2::timestamptz ORDER BY at DESC, r.code DESC LIMIT ${CAP}`, [uid, since])).rows.map(timelineRide)]);
    jobs.push(['learning', av.enrol, async () => {
      const rows = (await pool.query(
        `SELECT e.course_id, e.progress, e.status, GREATEST(e.updated_at, e.started_at) AS at, c.title
           FROM user_course_enrollments e JOIN learning_courses c ON c.id=e.course_id WHERE e.user_id=$1 AND GREATEST(e.updated_at, e.started_at) >= $2::timestamptz ORDER BY at DESC, e.course_id DESC LIMIT ${CAP}`, [uid, since])).rows;
      const codes = av.refs ? await courseCodes(rows.map((r) => r.course_id)) : new Map();
      return rows.map((r) => timelineCourse({ ...r, course_code: codes.get(String(r.course_id)) || null }));
    }]);
    jobs.push(['roles', av.roles, async () => (await pool.query(
      `SELECT r.code, r.name, ur.role_status, GREATEST(ur.created_at, COALESCE(ur.requested_at, ur.created_at), COALESCE(ur.decided_at, ur.created_at)) AS at
         FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 AND GREATEST(ur.created_at, COALESCE(ur.requested_at, ur.created_at), COALESCE(ur.decided_at, ur.created_at)) >= $2::timestamptz ORDER BY at DESC, r.code DESC LIMIT ${CAP}`, [uid, since])).rows.map(timelineRole)]);
    jobs.push(['logins', av.logins, async () => (await pool.query(
      `SELECT to_char((created_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS day, COUNT(*)::int AS n, MAX(created_at) AS at
         FROM user_security_events WHERE user_id=$1 AND event_type='LOGIN_SUCCESS' AND created_at >= $2::timestamptz GROUP BY 1 ORDER BY 1 DESC LIMIT 30`, [uid, since])).rows.map(timelineLogin)]);
    return runJobs(jobs);
  }

  async function timeline(req, res, url, user) {
    const q = url.searchParams;
    const lim = parseLimit(q.get('limit')); if (lim.error) return fail(res, 400, lim.error, 'Limit must be a whole number from 1 to 50.');
    const dys = parseDays(q.get('days')); if (dys.error) return fail(res, 400, dys.error, 'Days must be a whole number from 1 to 365.');
    const cur = decodeCursor(q.get('cursor')); if (cur.error) return fail(res, 400, cur.error, 'That page marker is not valid.');
    const av = await sourcesAvailable();
    const { sources, lists } = await timelineSources(user.id, dys.value, av);
    const bad = answerOrFail(res, sources); if (bad) return bad;
    const { page, next } = mergePage(lists, cur.value, lim.value);
    return ok(res, { items: page.map(publicItem), next_cursor: next, days: dys.value, sources, partial: Object.values(sources).includes('error') });
  }

  // ---------------------------------------------------------- legal
  function legalList(res) {
    const docs = LEGAL_DOCS.map((d) => { const x = legalDocument(LEGAL_DIR, d.slug); return { slug: d.slug, title: d.title, published: x.published, updated_at: x.updated_at }; });
    return ok(res, { documents: docs, grievance_officer: grievanceOfficer(LEGAL_DIR) });
  }
  function legalOne(res, slug) {
    const d = legalDocument(LEGAL_DIR, slug);
    if (!d) return fail(res, 404, 'NOT_FOUND', 'We could not find that document.');
    if (!d.published) return fail(res, 404, 'NOT_PUBLISHED', 'This document has not been published yet.');
    return ok(res, { document: d });
  }

  // ---------------------------------------------------------- router
  async function handle(req, res, url) {
    const p = String(url.pathname || '').replace(/\/{2,}/g, '/').replace(/\/+$/, '');
    let m;
    const isLegal = p === '/api/v8/legal/documents' || (m = /^\/api\/v8\/legal\/documents\/([a-z]{2,20})$/.exec(p));
    const isAct = p === '/api/v8/activity/receipts' || p === '/api/v8/activity/timeline' || /^\/api\/v8\/activity\/receipts\/[^/]{1,300}$/.test(p);
    if (!isLegal && !isAct) return false;
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); fail(res, 405, 'METHOD_NOT_ALLOWED', 'This page can only be read.'); return true; }
    if (isLegal) { if (p === '/api/v8/legal/documents') legalList(res); else legalOne(res, m[1]); return true; }
    const user = await getSessionUserFromRequest(req);
    if (!user) { fail(res, 401, 'SIGN_IN_REQUIRED', 'Sign in to see your activity.'); return true; }
    if (p === '/api/v8/activity/receipts') await listReceipts(req, res, url, user);
    else if (p === '/api/v8/activity/timeline') await timeline(req, res, url, user);
    else { let key = ''; try { key = decodeURIComponent(p.split('/').pop()); } catch { key = ''; } await oneReceipt(req, res, key, user); }
    return true;
  }

  return { handle };
}

// One shared instance per pool, so the server hook can stay a single block.
const instances = new WeakMap();
function forServer(deps) {
  let inst = instances.get(deps.pool);
  if (!inst) { inst = createZenActivityV8(deps); instances.set(deps.pool, inst); }
  return inst;
}

module.exports = {
  createZenActivityV8, forServer,
  _internal: { FILTERS, LEGAL_DOCS, parseLimit, parseDays, encodeCursor, decodeCursor, mergePage, shipmentSummary, orderState, orderMoney, shapeOrder, effectiveWorksState, shapeBooking, shapeRide, rideMoney,
    shapePurchase, shapeLearnPayment, timelineOrder, timelineBooking, timelineRide, timelineRefund, timelineCourse, timelineRole, timelineLogin, parseLegalText, legalDocument, grievanceOfficer, payMethodLabel },
};
