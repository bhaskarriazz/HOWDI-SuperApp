'use strict';
// Zen V2 activity module — unit tests (no database) and the real-PostgreSQL suite wrapper.
//   node --test backend/tests/zen-activity.test.cjs                                  (unit tests; the PG test is skipped)
//   ZEN_ACTIVITY_PG_URL=postgresql://…/any_db node --test backend/tests/zen-activity.test.cjs   (also runs the PG suites; role needs CREATEDB)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const mod = require('../zen-activity-v8.cjs');
const I = mod._internal;

test('limit and days: whole numbers only, clamped to the allowed range', () => {
  assert.deepEqual(I.parseLimit(undefined), { value: 20 });
  assert.deepEqual(I.parseLimit(''), { value: 20 });
  assert.deepEqual(I.parseLimit('0'), { value: 1 });
  assert.deepEqual(I.parseLimit('7'), { value: 7 });
  assert.deepEqual(I.parseLimit('100000'), { value: 50 });
  for (const bad of ['abc', '-1', '1.5', '1e3', ' 5', '5 ', '9999999', '0x10']) assert.equal(I.parseLimit(bad).error, 'BAD_LIMIT', bad);
  assert.deepEqual(I.parseDays(undefined), { value: 90 });
  assert.deepEqual(I.parseDays('0'), { value: 1 });
  assert.deepEqual(I.parseDays('99999'), { value: 365 });
  assert.equal(I.parseDays('x').error, 'BAD_DAYS');
});

test('cursor: round trip, and every malformed or hostile value is refused', () => {
  const c = I.encodeCursor(1760000000000, 'ord.abc-123');
  assert.deepEqual(I.decodeCursor(c), { value: { at: 1760000000000, key: 'ord.abc-123' } });
  assert.deepEqual(I.decodeCursor(undefined), { value: null });
  assert.deepEqual(I.decodeCursor(''), { value: null });
  const enc = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
  for (const bad of ['!!!', 'a'.repeat(300), 'AAAA', enc([1]), enc(['x', 'ord.a']), enc([-1, 'ord.a']), enc([1.5, 'ord.a']), enc([1, '../etc/passwd']), enc([1, 'ord.a b']), enc([5e12, 'ord.a']), enc({ a: 1 })]) {
    assert.equal(I.decodeCursor(bad).error, 'BAD_CURSOR', String(bad).slice(0, 20));
  }
  assert.ok(I.decodeCursor(enc([1, 'ord.abc.refund'])).value, 'a refund item key (extra segment) is a valid cursor key');
});

test('mergePage: newest first, ties ordered by key, a cursor resumes exactly after the last item', () => {
  const mk = (key, atMs) => ({ key, atMs });
  const a = [mk('ord.a', 300), mk('ord.b', 100)], b = [mk('bkg.c', 300), mk('ride.d', 200), mk('crs.e', 100)];
  const first = I.mergePage([a, b], null, 3);
  assert.deepEqual(first.page.map((x) => x.key), ['ord.a', 'bkg.c', 'ride.d']);
  assert.ok(first.next);
  const cur = I.decodeCursor(first.next).value;
  const second = I.mergePage([a, b], cur, 3);
  assert.deepEqual(second.page.map((x) => x.key), ['ord.b', 'crs.e']);
  assert.equal(second.next, null);
  const all = I.mergePage([a, b], null, 50);
  assert.deepEqual(all.page.map((x) => x.key), [...first.page, ...second.page].map((x) => x.key));
  assert.equal(all.next, null);
  assert.deepEqual(I.mergePage([[], []], null, 5), { page: [], next: null });
});

test('Shop order state and money words follow the real status vocabulary', () => {
  const st = (o) => I.orderState(o).state;
  assert.equal(st({ status: 'DELIVERED', payment_status: 'PAID' }), 'delivered');
  assert.equal(st({ status: 'PLACED', ship_statuses: ['OUT_FOR_DELIVERY'] }), 'out_for_delivery');
  assert.equal(st({ status: 'PLACED', ship_statuses: ['SHIPPED'] }), 'on_the_way');
  assert.equal(st({ status: 'PLACED', ship_statuses: ['IN_TRANSIT', 'DELIVERED'] }), 'on_the_way');
  assert.equal(st({ status: 'PLACED', ship_statuses: ['DELIVERED', 'DELIVERED'] }), 'delivered');
  assert.equal(st({ status: 'PLACED', ship_statuses: ['DELIVERED', 'CANCELLED'] }), 'delivered');
  assert.equal(st({ status: 'PLACED', ship_statuses: ['PACKED'] }), 'packed');
  assert.equal(st({ status: 'PLACED', ship_statuses: ['REJECTED'] }), 'placed');
  assert.equal(st({ status: 'CANCELLED', payment_status: 'REFUNDED' }), 'refunded');
  assert.equal(st({ status: 'CANCELLED', payment_status: 'PENDING' }), 'cancelled');
  assert.equal(st({ status: 'CANCELLATION_PENDING' }), 'cancelling');
  assert.equal(st({ status: 'PAYMENT_EXPIRED' }), 'payment_failed');
  assert.equal(st({ status: 'PLACED', payment_status: 'FAILED' }), 'payment_failed');
  assert.equal(st({ status: 'PLACED', payment_status: 'PENDING', payment_method: 'UPI' }), 'payment_pending');
  assert.equal(st({ status: 'PLACED', payment_status: 'PENDING', payment_method: 'COD' }), 'placed');
  assert.equal(st({ status: 'something_new' }), 'placed', 'an unknown status never becomes a made-up state');
  assert.equal(st({}), 'placed');
  const mo = (o) => I.orderMoney(o).money;
  assert.equal(mo({ payment_status: 'PAID' }), 'paid');
  assert.equal(mo({ payment_status: 'REFUNDED' }), 'refunded');
  assert.equal(mo({ payment_status: 'FAILED' }), 'failed');
  assert.equal(mo({ payment_status: 'PENDING', payment_method: 'COD' }), 'cod');
  assert.equal(mo({ payment_status: 'PENDING', payment_method: 'UPI' }), 'pending');
  assert.equal(mo({ status: 'CANCELLED', payment_status: 'PENDING', payment_method: 'COD' }), 'none');
  assert.equal(mo({ order_kind: 'REPLACEMENT', payment_status: 'PAID' }), 'none');
  const shaped = I.shapeOrder({ id: 'u1', order_number: 'N1', status: 'DELIVERED', payment_status: 'PAID', payment_method: 'UPI', grand_total: '1249.00', created_at: '2026-10-10T05:00:00Z', items: [{ name: 'Crochet tote' }], ship_statuses: ['DELIVERED'] });
  assert.equal(shaped.amount, 1249); assert.equal(shaped.receipt, true); assert.equal(shaped.title, 'Crochet tote'); assert.equal(shaped.atMs, Date.parse('2026-10-10T05:00:00Z'));
  assert.equal(I.shapeOrder({ id: 'u2', status: 'PLACED', created_at: '2026-10-10T05:00:00Z', items: [] }).title, 'Shop order');
});

test('Works: a late read is shown as the next read would settle it (display only, mirrors works-v8 advance)', () => {
  const now = Date.parse('2026-10-16T12:00:00Z'), min = 60000, hour = 3600e3;
  const at = (offset) => new Date(now - offset).toISOString();
  assert.equal(I.effectiveWorksState({ state: 'REQUESTED', requested_at: at(29 * min) }, now), 'REQUESTED');
  assert.equal(I.effectiveWorksState({ state: 'REQUESTED', requested_at: at(31 * min) }, now), 'EXPIRED');
  assert.equal(I.effectiveWorksState({ state: 'ACCEPTED', requested_at: at(hour), consent_due: at(-5 * min) }, now), 'ACCEPTED');
  assert.equal(I.effectiveWorksState({ state: 'ACCEPTED', requested_at: at(hour), consent_due: at(5 * min) }, now), 'EXPIRED');
  assert.equal(I.effectiveWorksState({ state: 'COMPLETED', completed_at: at(47 * hour) }, now), 'COMPLETED');
  assert.equal(I.effectiveWorksState({ state: 'COMPLETED', completed_at: at(49 * hour) }, now), 'CLOSED');
  assert.equal(I.effectiveWorksState({ state: 'IN_PROGRESS', requested_at: at(99 * hour) }, now), 'IN_PROGRESS');
  const exp = I.shapeBooking({ code: 'BKG-AAAAAAAAAAAA', state: 'REQUESTED', requested_at: at(2 * hour), amount: '400', method: 'HPAY', pay_state: 'HELD', service: 'Tap repair', worker_handle: 'suresh' }, now);
  assert.equal(exp.state, 'expired'); assert.match(exp.money_label, /refund pending/i); assert.equal(exp.sandbox, true); assert.equal(exp.title, 'Tap repair — @suresh');
  const later = I.shapeBooking({ code: 'BKG-BBBBBBBBBBBB', state: 'CLOSED', requested_at: at(hour), amount: '500', method: 'LATER', pay_state: 'OFFLINE', service: 'Wiring' }, now);
  assert.equal(later.money, 'offline'); assert.equal(later.receipt, false); assert.equal(later.sandbox, false); assert.equal(later.title, 'Wiring');
  const none = I.shapeBooking({ code: 'BKG-CCCCCCCCCCCC', state: 'REQUESTED', requested_at: at(min), amount: '500', method: 'HPAY', pay_state: 'NONE', service: 'Wiring' }, now);
  assert.equal(none.money, 'none'); assert.equal(none.receipt, false);
});

test('Move: fares are stored in paise and shown in rupees; unpaid rides have no receipt', () => {
  const quote = { vehicle_class: 'Auto', pickup: 'Kazipet Junction, Warangal', destination: 'Hanamkonda Bus Stand, Warangal', payment: 'cash', fare: { total: 5500 } };
  const paid = I.shapeRide({ code: 'HR-1', state: 'completed', payment_state: 'paid', created_at: '2026-10-07T05:00:00Z', quote });
  assert.equal(paid.amount, 55); assert.equal(paid.receipt, true); assert.equal(paid.title, 'Auto to Hanamkonda Bus Stand'); assert.equal(paid.sub, 'from Kazipet Junction'); assert.equal(paid.money_label, 'Paid in cash');
  const pending = I.shapeRide({ code: 'HR-2', state: 'requested', payment_state: 'pending', created_at: '2026-10-07T05:00:00Z', quote });
  assert.equal(pending.receipt, false); assert.equal(pending.money, 'cod');
  const cancelled = I.shapeRide({ code: 'HR-3', state: 'cancelled', payment_state: 'pending', created_at: '2026-10-07T05:00:00Z', quote });
  assert.equal(cancelled.money, 'none'); assert.equal(cancelled.done, true);
  const noFare = I.shapeRide({ code: 'HR-4', state: 'requested', payment_state: 'pending', created_at: '2026-10-07T05:00:00Z', quote: { vehicle_class: 'Cab' } });
  assert.equal(noFare.amount, null); assert.equal(noFare.title, 'Cab');
});

test('Learn: purchases and HPay-test payments become receipts only when money moved', () => {
  const base = { purchase_code: 'LP1', title: 'Crochet basics', payable_amount: '199', created_at: '2026-10-02T05:00:00Z' };
  assert.equal(I.shapePurchase({ ...base, payment_status: 'PAID', purchase_status: 'ACTIVE' }).receipt, true);
  assert.equal(I.shapePurchase({ ...base, payment_status: 'PENDING', purchase_status: 'PENDING' }).receipt, false);
  assert.equal(I.shapePurchase({ ...base, payment_status: 'FAILED' }).money, 'failed');
  assert.equal(I.shapePurchase({ ...base, payment_status: 'PAID', purchase_status: 'REFUNDED' }).money, 'refunded');
  const hp = I.shapeLearnPayment({ txn: 'HPL-1', title: 'Pottery', amount: '99', created_at: '2026-10-02T05:00:00Z' });
  assert.equal(hp.sandbox, true); assert.equal(hp.receipt, true); assert.equal(hp.key, 'lrn.HPL-1');
});

test('Timeline wording: only what the record says', () => {
  assert.equal(I.timelineRefund({ order_id: 'o', status: 'REQUESTED', amount: '249', at: '2026-10-16T05:00:00Z' }).title, 'Refund in progress — ₹249');
  assert.equal(I.timelineRefund({ order_id: 'o', status: 'PROCESSED', amount: '249', at: '2026-10-16T05:00:00Z' }).tone, 'done');
  assert.equal(I.timelineRefund({ order_id: 'o', status: 'REJECTED', amount: '249', at: '2026-10-16T05:00:00Z' }).title, 'Refund not approved — ₹249');
  assert.equal(I.timelineRefund({ order_id: 'o', status: 'WEIRD_NEW', amount: '10', at: '2026-10-16T05:00:00Z' }).title, 'Refund weird new — ₹10');
  const c = I.timelineCourse({ course_id: '11111111-1111-4111-8111-111111111111', status: 'IN_PROGRESS', progress: 40, title: 'Crochet basics', at: '2026-10-16T05:00:00Z', course_code: null });
  assert.match(c.key, /^crs\.[0-9a-f]{16}$/, 'without a public code the key is an opaque hash, never the course uuid');
  assert.equal(c.title, 'Keep going — 40% done'); assert.equal(c.action, 'Continue'); assert.equal(c.ref.code, null);
  assert.equal(I.timelineCourse({ course_id: 'c', status: 'COMPLETED', progress: 100, title: 'X', at: '2026-10-16T05:00:00Z' }).title, 'Course completed');
  assert.equal(I.timelineCourse({ course_id: 'c', status: 'ENROLLED', progress: 0, title: 'X', at: '2026-10-16T05:00:00Z' }).title, 'Course started');
  assert.equal(I.timelineLogin({ day: '2026-10-16', n: 3, at: '2026-10-16T05:00:00Z' }).title, 'Signed in 3 times');
  assert.equal(I.timelineLogin({ day: '2026-10-16', n: 1, at: '2026-10-16T05:00:00Z' }).title, 'Signed in');
  assert.equal(I.timelineRole({ code: 'TEACHER', name: 'Teacher', role_status: 'PENDING', at: '2026-10-16T05:00:00Z' }).title, 'Teacher request sent');
  assert.equal(I.timelineRole({ code: 'TEACHER', name: 'Teacher', role_status: 'REJECTED', at: '2026-10-16T05:00:00Z' }).title, 'Teacher request not approved');
  const accepted = I.timelineBooking({ code: 'BKG-1', state: 'ACCEPTED', requested_at: new Date().toISOString(), consent_due: new Date(Date.now() + 600000).toISOString(), service: 'Tap repair', at: new Date().toISOString() });
  assert.equal(accepted.tone, 'action'); assert.equal(accepted.action, 'Review');
});

test('legal documents: nothing is published unless a real file is listed; hostile manifests are ignored', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zen-legal-'));
  try {
    assert.equal(I.legalDocument(dir, 'terms').published, false, 'no manifest → unpublished');
    assert.equal(I.legalDocument(dir, 'nothing'), null);
    assert.equal(I.grievanceOfficer(dir), null);
    fs.writeFileSync(path.join(dir, 'terms.md'), '# Terms of use\n\nFirst paragraph\nsecond line.\n\n- one\n- two\n\nLast <b>paragraph</b>.\n');
    fs.writeFileSync(path.join(dir, 'empty.md'), '   \n');
    fs.writeFileSync(path.join(dir, 'secret.txt'), 'outside');
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
      documents: [{ slug: 'terms', file: 'terms.md', updated: '2026-10-01' }, { slug: 'privacy', file: '../secret.txt' }, { slug: 'refunds', file: 'empty.md' }, { slug: 'payments', file: 'missing.md' }, { slug: 'community', file: '/etc/passwd' }, { slug: 'scams', file: 'terms.md', updated: 'yesterday' }],
      grievance_officer: { name: 'Priya Rao', email: 'grievance@example.test' },
    }));
    const t = I.legalDocument(dir, 'terms');
    assert.equal(t.published, true); assert.equal(t.updated_at, '2026-10-01'); assert.equal(t.title, 'Terms of use');
    assert.deepEqual(t.blocks.map((b) => b.type), ['h', 'p', 'li', 'li', 'p']);
    assert.equal(t.blocks[1].text, 'First paragraph second line.');
    assert.equal(t.blocks[4].text, 'Last <b>paragraph</b>.', 'text is returned as plain text; the screen never renders it as HTML');
    for (const slug of ['privacy', 'refunds', 'payments', 'community']) assert.equal(I.legalDocument(dir, slug).published, false, slug);
    assert.equal(I.legalDocument(dir, 'scams').updated_at, null, 'a date that is not YYYY-MM-DD is dropped');
    assert.deepEqual(I.grievanceOfficer(dir), { name: 'Priya Rao', email: 'grievance@example.test' });
    for (const g of [{ name: '[NAME TBD]', email: 'g@example.test' }, { name: 'TBD', email: 'g@example.test' }, { name: 'Priya', email: 'not-an-email' }, { name: '', email: 'g@example.test' }, null, 'x']) {
      fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ grievance_officer: g }));
      assert.equal(I.grievanceOfficer(dir), null, JSON.stringify(g));
    }
    fs.writeFileSync(path.join(dir, 'manifest.json'), '{ not json');
    assert.equal(I.legalDocument(dir, 'terms').published, false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---- the handler with a fake pool and a fake response (no database)
function harness({ user = { id: 42 }, query } = {}) {
  const sent = [];
  const sendJSON = (res, status, body) => { sent.push({ status, body }); };
  const m = mod.createZenActivityV8({ pool: { query }, sendJSON, getSessionUserFromRequest: async () => user, legalDir: path.join(os.tmpdir(), 'zen-no-such-legal-dir'), logger: { error() {} } });
  const res = { setHeader() {} };
  const call = async (method, p) => { sent.length = 0; const handled = await m.handle({ method }, res, new URL('http://x' + p)); return { handled, ...(sent[0] || {}) }; };
  return { call };
}
test('handler: routes it does not own fall through; wrong methods → 405; signed out → 401', async () => {
  const h = harness({ query: async () => ({ rows: [{}] }) });
  assert.equal((await h.call('GET', '/api/v8/activity/other')).handled, false);
  assert.equal((await h.call('GET', '/api/v8/legal/documents/Terms')).handled, false);
  assert.equal((await h.call('GET', '/api/v8/activity')).handled, false);
  assert.equal((await h.call('POST', '/api/v8/activity/receipts')).status, 405);
  assert.equal((await h.call('DELETE', '/api/v8/legal/documents')).status, 405);
  const out = harness({ user: null, query: async () => ({ rows: [{}] }) });
  const r = await out.call('GET', '/api/v8/activity/timeline'); assert.equal(r.status, 401); assert.equal(r.body.code, 'SIGN_IN_REQUIRED');
  assert.equal((await out.call('GET', '/api/v8/legal/documents')).status, 200, 'legal documents are public');
  assert.equal((await out.call('GET', '/api/v8/legal/documents/terms')).body.code, 'NOT_PUBLISHED');
});
test('handler: with no source tables the answer is an honest empty list; with every source failing it is 503, never a made-up list', async () => {
  const none = harness({ query: async (sql) => (/to_regclass/.test(sql) ? { rows: [Object.fromEntries(['orders', 'order_items', 'order_shipments', 'payment_transactions', 'payment_refunds', 'howdi_v8_works_bookings', 'works_services', 'works_workers', 'howdi_connect_profiles', 'howdi_v8_refs2', 'howdi_rides', 'howdi_ride_events', 'howdi_ride_ledger', 'learning_course_purchases', 'learning_courses', 'howdi_v8_learn_payments', 'user_course_enrollments', 'user_roles', 'roles', 'user_security_events'].map((k) => [k, false]))] } : (() => { throw new Error('must not query a missing source'); })()) });
  for (const p of ['/api/v8/activity/receipts', '/api/v8/activity/timeline']) {
    const r = await none.call('GET', p);
    assert.equal(r.status, 200, p); assert.deepEqual(r.body.items, []); assert.equal(r.body.next_cursor, null); assert.equal(r.body.partial, false);
    assert.ok(Object.values(r.body.sources).every((s) => s === 'not_enabled'), JSON.stringify(r.body.sources));
  }
  const allTrue = Object.fromEntries(['orders', 'order_items', 'order_shipments', 'payment_transactions', 'payment_refunds', 'howdi_v8_works_bookings', 'works_services', 'works_workers', 'howdi_connect_profiles', 'howdi_v8_refs2', 'howdi_rides', 'howdi_ride_events', 'howdi_ride_ledger', 'learning_course_purchases', 'learning_courses', 'howdi_v8_learn_payments', 'user_course_enrollments', 'user_roles', 'roles', 'user_security_events'].map((k) => [k, true]));
  const broken = harness({ query: async (sql) => { if (/to_regclass/.test(sql)) return { rows: [allTrue] }; const e = new Error('relation "orders" does not exist'); e.code = '42P01'; throw e; } });
  for (const p of ['/api/v8/activity/receipts', '/api/v8/activity/timeline']) {
    const r = await broken.call('GET', p);
    assert.equal(r.status, 503, p); assert.equal(r.body.code, 'SOURCES_UNAVAILABLE'); assert.ok(!/relation|orders|42P01/.test(JSON.stringify(r.body)), 'no SQL detail in the message');
  }
  const bad = await broken.call('GET', '/api/v8/activity/receipts?filter=nope'); assert.equal(bad.status, 400);
  const nokey = await broken.call('GET', '/api/v8/activity/receipts/..%2F..%2Fetc'); assert.equal(nokey.status, 404);
});

test('Zen activity real-PostgreSQL suites (starts the real server on scratch *_preview databases)', { skip: process.env.ZEN_ACTIVITY_PG_URL ? false : 'set ZEN_ACTIVITY_PG_URL to a disposable PostgreSQL server (role with CREATEDB) to run' }, () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'zen-activity-pg/run.cjs')], { env: process.env, encoding: 'utf8', timeout: 15 * 60 * 1000 });
  process.stdout.write(r.stdout || '');
  assert.equal(r.status, 0, 'Zen activity PG suites failed:\n' + (r.stdout || '') + (r.stderr || ''));
});
