'use strict';
// Zen V2 activity: /api/v8/activity/receipts, /receipts/:key, /timeline and /api/v8/legal/documents against the real backend.
// People are synthetic (created at run time, random session tokens). Covers: success, validation (400), signed out (401),
// cross-person access (404, indistinguishable from "does not exist"), paging, replay/idempotency, bounds, read-only proof
// (no domain row changes), partial answers when one source fails, injection strings, and a leak scan of every response.
const K = require('./lib.cjs');
const { check, api, pool, ago } = K;
const LABEL = 'zen activity 01 receipts+timeline';
const RECEIPTS = '/api/v8/activity/receipts', TIMELINE = '/api/v8/activity/timeline';
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/ig;

K.run(LABEL, async () => {
  const started = await K.startWith(K.PREVIEW_ON);
  check('server starts (preview on)', started, K.serverLog().slice(-600)); if (!started) return;
  const all = []; // every response, for the final leak scan
  const call = async (m, p, o) => { const r = await api(m, p, o); all.push(r); return r; };

  // ------------------------------------------------------------------ people and records
  const asha = await K.person('Asha Customer', 'asha_c'), ravi = await K.person('Ravi Other', 'ravi_o'), newbie = await K.person('Nina Newcomer', 'nina_n');
  const suresh = await K.person('Suresh Worker', 'suresh_w'), driver = await K.person('Dev Driver', 'dev_d');
  const people = [asha, ravi, newbie, suresh, driver];
  const wk = await K.mkWorker(suresh); // one Works worker row (a person can hold only one)
  const day = 24 * 60;

  const o1 = await K.order(asha, { status: 'DELIVERED', pay: 'PAID', method: 'UPI', total: 1249, items: ['Crochet tote'], created: ago(9 * day), delivered: ago(7 * day), ships: ['DELIVERED'], tx: 'PAID' });
  const o2 = await K.order(asha, { status: 'PLACED', pay: 'PENDING', method: 'COD', total: 650, items: ['Brass tap', 'Washer set'], created: ago(5 * 60), ships: ['OUT_FOR_DELIVERY'] });
  const o3 = await K.order(asha, { status: 'CANCELLED', pay: 'REFUNDED', method: 'UPI', total: 249, items: ['Clay lamp'], created: ago(3 * day), tx: 'REFUNDED', refund: 'PROCESSED', refundAt: ago(2 * day) });
  const o4 = await K.order(asha, { status: 'PLACED', pay: 'PENDING', method: 'UPI', total: 80, items: ['Hand towel'], created: ago(2 * 60) });
  const o5 = await K.order(asha, { status: 'PLACED', pay: 'NOT_REQUIRED', method: 'COD', total: 0, items: ['Replacement tote'], created: ago(60), kind: 'REPLACEMENT' });
  const b1 = await K.booking(asha, suresh, { worker: wk, state: 'CLOSED', pay: 'RELEASED', amount: 650, requested: ago(6 * day), completed: ago(5 * day), closed: ago(5 * day), release: 'HPW-REL1ABC' });
  const b2 = await K.booking(asha, suresh, { worker: wk, state: 'REQUESTED', pay: 'HELD', amount: 400, requested: ago(120) }); // older than the 30-minute reply window → shown as expired
  const b3 = await K.booking(asha, suresh, { worker: wk, state: 'ACCEPTED', method: 'LATER', pay: 'NONE', amount: 500, requested: ago(20), accepted: ago(10), consentDue: ago(-5) });
  const r1 = await K.ride(asha, driver, { state: 'completed', pay: 'paid', payment: 'cash', created: ago(4 * day), ledger: true });
  const r2 = await K.ride(asha, null, { state: 'requested', pay: 'pending', payment: 'hpay_test', created: ago(10), cls: 'Cab', destination: 'Airport Road' });
  const cA = await K.course('Crochet basics', { price: 199, code: 'CRS-A1B2C3D4E5F6' }), cB = await K.course('Pottery wheel', { price: 99 }), cC = await K.course('Kitchen garden', { price: 49 });
  const p1 = await K.purchase(asha, cA, { amount: 199, at: ago(8 * day) });
  const p2 = await K.purchase(asha, cC, { amount: 49, pay: 'PENDING', status: 'PENDING', at: ago(3 * 60) });
  await pool.query(`INSERT INTO howdi_v8_learn_payments(user_id,course_id,amount,txn,created_at) VALUES($1,$2,99,'HPL-9F8E7D6C5B',$3)`, [asha.id, cB.id, ago(2 * day)]);
  await pool.query(`INSERT INTO user_course_enrollments(user_id,course_id,progress,status,started_at,updated_at) VALUES($1,$2,40,'IN_PROGRESS',$3,$4)`, [asha.id, cA.id, ago(8 * day), ago(1 * day)]);
  const roleId = (await pool.query(`SELECT id FROM roles WHERE code='LEARNER'`)).rows[0].id;
  await pool.query(`INSERT INTO user_roles(user_id,role_id,is_primary,role_status,requested_at,decided_at,onboarding_state) VALUES($1,$2,FALSE,'ACTIVE',$3,$4,'COMPLETE')`, [asha.id, roleId, ago(8 * day), ago(8 * day - 10)]);
  const istMidnight = `(date_trunc('day', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')`;
  for (const m of [30, 40, 50]) await pool.query(`INSERT INTO user_security_events(user_id,event_type,event_message,created_at) VALUES($1,'LOGIN_SUCCESS','Successful OTP login',${istMidnight} + ($2 || ' minutes')::interval)`, [asha.id, String(m)]);
  await pool.query(`INSERT INTO user_security_events(user_id,event_type,event_message,created_at) VALUES($1,'LOGIN_SUCCESS','Successful OTP login',${istMidnight} - interval '12 hours')`, [asha.id]);
  await pool.query(`INSERT INTO user_security_events(user_id,event_type,event_message,created_at) VALUES($1,'PASSWORD_CHANGED','x',NOW())`, [asha.id]); // not a sign-in: must not show
  // Ravi's own records (must never appear for Asha, and Asha's must never appear for Ravi)
  const ro = await K.order(ravi, { status: 'DELIVERED', pay: 'PAID', method: 'UPI', total: 777, items: ['Ravi secret kettle'], created: ago(day), tx: 'PAID', ships: ['DELIVERED'] });
  const rb = await K.booking(ravi, suresh, { worker: wk, state: 'CLOSED', pay: 'RELEASED', amount: 321, requested: ago(day), completed: ago(day), closed: ago(day), serviceName: 'Ravi roof job' });
  const rr = await K.ride(ravi, driver, { state: 'completed', pay: 'paid', payment: 'cash', created: ago(day), ledger: true, destination: 'Ravi Private Lane' });

  const expired = await K.person('Expired Session', 'exp_s');
  await pool.query(`UPDATE user_sessions SET expires_at = NOW() - interval '1 hour' WHERE user_id=$1`, [expired.id]);
  const before = await K.tableCounts();

  // ------------------------------------------------------------------ signed out / bad tokens / methods
  for (const p of [RECEIPTS, TIMELINE, `${RECEIPTS}/ord.${o1.id}`]) {
    const r = await call('GET', p);
    check(`${p.split('/api/v8/')[1].slice(0, 28)} signed out → 401 SIGN_IN_REQUIRED`, r.status === 401 && r.json && r.json.code === 'SIGN_IN_REQUIRED', r.text.slice(0, 160));
    const bad = await call('GET', p, { token: 'not-a-real-token' });
    check(`${p.split('/api/v8/')[1].slice(0, 28)} bad token → 401`, bad.status === 401);
  }
  check('expired session → 401', (await call('GET', RECEIPTS, { token: expired.token })).status === 401);
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) check(`${m} receipts → 405`, (await call(m, RECEIPTS, { token: asha.token, body: {} })).status === 405);
  check('POST timeline → 405', (await call('POST', TIMELINE, { token: asha.token, body: {} })).status === 405);

  // ------------------------------------------------------------------ receipts list
  const full = await call('GET', `${RECEIPTS}?limit=50`, { token: asha.token });
  check('receipts 200 success', full.status === 200 && full.json.status === 'success' && Array.isArray(full.json.items), full.text.slice(0, 200));
  const items = full.json.items || [];
  check('13 records: 5 orders, 3 bookings, 2 rides, 3 learning', items.length === 13 && items.filter((i) => i.kind === 'order').length === 5 && items.filter((i) => i.kind === 'booking').length === 3 && items.filter((i) => i.kind === 'ride').length === 2 && items.filter((i) => i.kind === 'course').length === 3, `${items.length} ${items.map((i) => i.kind).join(',')}`);
  check('newest first', items.every((x, i) => i === 0 || Date.parse(items[i - 1].at) >= Date.parse(x.at)), items.map((i) => i.at).join(' '));
  check('every source answered', Object.values(full.json.sources).every((s) => s === 'ok') && full.json.partial === false, JSON.stringify(full.json.sources));
  check('no cursor when everything fits; statement honestly unavailable', full.json.next_cursor === null && full.json.statement.available === false && /not available/i.test(full.json.statement.reason));
  const by = (key) => items.find((i) => i.key === key);
  const i1 = by(`ord.${o1.id}`), i2 = by(`ord.${o2.id}`), i3 = by(`ord.${o3.id}`), i4 = by(`ord.${o4.id}`), i5 = by(`ord.${o5.id}`);
  check('paid delivered order: ₹1,249 · Delivered · receipt', i1 && i1.amount === 1249 && i1.title === 'Crochet tote' && i1.state === 'delivered' && i1.money === 'paid' && i1.receipt === true && i1.pillar === 'Shop' && i1.ref.id === o1.id, JSON.stringify(i1));
  check('COD order out for delivery: pay on delivery, no receipt, "+ 1 more"', i2 && i2.title === 'Brass tap + 1 more' && i2.state === 'out_for_delivery' && i2.money === 'cod' && i2.receipt === false && i2.money_label === 'Pay on delivery', JSON.stringify(i2));
  check('cancelled+refunded order: refunded, receipt', i3 && i3.state === 'refunded' && i3.money === 'refunded' && i3.receipt === true, JSON.stringify(i3));
  check('online payment pending: no receipt', i4 && i4.state === 'payment_pending' && i4.money === 'pending' && i4.receipt === false, JSON.stringify(i4));
  check('replacement order: no amount, no receipt', i5 && i5.amount === null && i5.receipt === false && i5.money === 'none', JSON.stringify(i5));
  const k1 = by(`bkg.${b1.code}`), k2 = by(`bkg.${b2.code}`), k3 = by(`bkg.${b3.code}`);
  check('closed booking: ₹650 paid (test), @handle, receipt, sandbox', k1 && k1.amount === 650 && k1.title === 'Tap repair — @suresh_w' && k1.money === 'paid' && k1.receipt && k1.sandbox === true && k1.pillar === 'Work', JSON.stringify(k1));
  check('unanswered request older than 30 min shows as expired (not as live)', k2 && k2.state === 'expired' && k2.state_label === 'Expired' && k2.done === true, JSON.stringify(k2));
  check('expired booking with held test payment says refund pending', k2 && k2.money === 'held' && /refund pending/i.test(k2.money_label), JSON.stringify(k2));
  check('pay-later booking: pay the worker directly, no receipt', k3 && k3.money === 'offline' && k3.receipt === false && k3.state === 'accepted', JSON.stringify(k3));
  const d1 = by(`ride.${r1.code}`), d2 = by(`ride.${r2.code}`);
  check('completed cash ride: ₹55 paid in cash, receipt, "Auto to Hanamkonda Bus Stand"', d1 && d1.amount === 55 && d1.title === 'Auto to Hanamkonda Bus Stand' && d1.sub === 'from Kazipet Junction' && d1.money === 'paid' && d1.receipt && d1.pillar === 'Move' && d1.sandbox === false, JSON.stringify(d1));
  check('requested ride: payment pending, no receipt, test payment flagged', d2 && d2.state === 'requested' && d2.money === 'pending' && d2.receipt === false && d2.sandbox === true && d2.title === 'Cab to Airport Road', JSON.stringify(d2));
  const l1 = by(`crs.${p1.code}`), l2 = by(`crs.${p2.code}`), l3 = by('lrn.HPL-9F8E7D6C5B');
  check('course purchase paid: ₹199, receipt, course code link', l1 && l1.amount === 199 && l1.money === 'paid' && l1.receipt && l1.pillar === 'Learn' && l1.ref.code === 'CRS-A1B2C3D4E5F6', JSON.stringify(l1));
  check('course purchase pending: no receipt', l2 && l2.money === 'pending' && l2.receipt === false, JSON.stringify(l2));
  check('course paid with HPay test: ₹99, receipt, sandbox', l3 && l3.amount === 99 && l3.receipt && l3.sandbox === true, JSON.stringify(l3));
  check('items carry no internal fields', items.every((x) => !('atMs' in x) && !('user_id' in x)));

  // ---- filters
  const f = async (name) => (await call('GET', `${RECEIPTS}?filter=${name}&limit=50`, { token: asha.token }));
  const fo = await f('orders'), fb = await f('bookings'), fr = await f('rides'), fl = await f('learning'), fp = await f('payments'), fa = await f('all');
  check('filter orders → 5 orders only', fo.status === 200 && fo.json.items.length === 5 && fo.json.items.every((i) => i.kind === 'order'));
  check('filter bookings → 3', fb.json.items.length === 3 && fb.json.items.every((i) => i.kind === 'booking'));
  check('filter rides → 2', fr.json.items.length === 2 && fr.json.items.every((i) => i.kind === 'ride'));
  check('filter learning → 3', fl.json.items.length === 3 && fl.json.items.every((i) => i.kind === 'course'));
  check('filter payments → only money that moved (7)', fp.json.items.length === 7 && fp.json.items.every((i) => ['paid', 'refunded', 'held', 'failed'].includes(i.money)), fp.json.items.map((i) => i.key + ':' + i.money).join(' '));
  check('filter all equals no filter', JSON.stringify(fa.json.items) === JSON.stringify(items));
  const fe = await call('GET', `${RECEIPTS}?filter=orders&limit=50`, { token: ravi.token });
  check('another person’s orders filter shows only theirs', fe.json.items.length === 1 && fe.json.items[0].title === 'Ravi secret kettle' && !fe.text.includes('Crochet tote'), fe.text.slice(0, 200));

  // ---- validation and bounds
  const badFilter = await call('GET', `${RECEIPTS}?filter=everything`, { token: asha.token });
  check('unknown filter → 400 BAD_FILTER', badFilter.status === 400 && badFilter.json.code === 'BAD_FILTER');
  for (const v of ['abc', '-1', '1.5', '1e3', '%20', '9999999']) check(`limit=${v} → 400 BAD_LIMIT`, (await call('GET', `${RECEIPTS}?limit=${v}`, { token: asha.token })).status === 400);
  check('limit=0 is raised to 1', (await call('GET', `${RECEIPTS}?limit=0`, { token: asha.token })).json.items.length === 1);
  check('limit=100000 is capped at 50', (await call('GET', `${RECEIPTS}?limit=100000`, { token: asha.token })).json.items.length === 13);
  check('no limit → default page of 20', (await call('GET', RECEIPTS, { token: asha.token })).json.items.length === 13);
  for (const c of ['!!!', 'AAAA', Buffer.from('[1,"x"]').toString('base64url'), Buffer.from('[-5,"ord.x"]').toString('base64url'), Buffer.from('[1,"../../etc/passwd"]').toString('base64url'), 'a'.repeat(300)]) {
    const r = await call('GET', `${RECEIPTS}?cursor=${encodeURIComponent(c)}`, { token: asha.token });
    check(`bad cursor "${c.slice(0, 12)}…" → 400 BAD_CURSOR`, r.status === 400 && r.json.code === 'BAD_CURSOR', r.text.slice(0, 120));
  }
  const inj = await call('GET', `${RECEIPTS}?filter=${encodeURIComponent("all'; DROP TABLE orders; --")}`, { token: asha.token });
  check('SQL text in filter → 400 and the table still exists', inj.status === 400 && (await pool.query(`SELECT COUNT(*)::int n FROM orders`)).rows[0].n >= 5);
  const spoof = await call('GET', `${RECEIPTS}?limit=50&user_id=${ravi.id}&userId=${ravi.id}&customer_id=${ravi.id}`, { token: asha.token, headers: { 'x-user-id': String(ravi.id), 'x-howdi-user-id': String(ravi.id) } });
  check('client-supplied identity is ignored (still Asha’s records)', spoof.status === 200 && JSON.stringify(spoof.json.items) === JSON.stringify(items) && !spoof.text.includes('Ravi secret kettle'));

  // ---- paging walks the whole list exactly once
  for (const size of [1, 2, 4, 5]) {
    const seen = []; let cursor = null, guard = 0, pages = 0;
    do {
      const r = await call('GET', `${RECEIPTS}?limit=${size}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`, { token: asha.token });
      if (r.status !== 200) { check(`paging size ${size}: page ok`, false, r.text.slice(0, 160)); break; }
      seen.push(...r.json.items.map((i) => i.key)); cursor = r.json.next_cursor; pages++;
    } while (cursor && ++guard < 40);
    check(`paging size ${size}: ${pages} pages, every record once, same order`, JSON.stringify(seen) === JSON.stringify(items.map((i) => i.key)), `${seen.length} of ${items.length}`);
  }
  const replay = await call('GET', `${RECEIPTS}?limit=50`, { token: asha.token });
  check('replay: the same request gives the same answer', JSON.stringify(replay.json.items) === JSON.stringify(items));

  // ------------------------------------------------------------------ one receipt
  const one = async (key, token) => call('GET', `${RECEIPTS}/${encodeURIComponent(key)}`, { token });
  const ro1 = await one(`ord.${o1.id}`, asha.token);
  const R1 = ro1.json && ro1.json.receipt;
  check('order receipt 200', ro1.status === 200 && R1, ro1.text.slice(0, 200));
  check('order receipt: items, totals, payment, no street or phone', R1 && R1.lines.length === 1 && R1.lines[0].label === 'Crochet tote' && R1.lines[0].amount === 1249 && R1.total === 1249 && R1.totals.some((t) => t.label === 'Items') && R1.totals.some((t) => t.label === 'Delivery')
    && R1.payment.method === 'UPI' && R1.payment.status === 'paid' && /^PT/.test(R1.payment.reference) && R1.number === o1.number && R1.deliver_to === 'Warangal, Telangana' && !ro1.text.includes('Hidden Lane') && !ro1.text.includes('9000011111'), ro1.text.slice(0, 500));
  check('receipt says plainly that no file exists yet', R1 && R1.download.available === false && /not available/i.test(R1.download.reason));
  const ro3 = await one(`ord.${o3.id}`, asha.token);
  check('refunded order receipt lists the refund', ro3.status === 200 && ro3.json.receipt.refunds.length === 1 && ro3.json.receipt.refunds[0].amount === 249 && ro3.json.receipt.refunds[0].status === 'Processed', ro3.text.slice(0, 300));
  const ro2 = await one(`ord.${o2.id}`, asha.token);
  check('COD order receipt: pay on delivery, nothing paid', ro2.status === 200 && ro2.json.receipt.payment.status === 'cod' && ro2.json.receipt.payment.method === 'Cash on delivery' && ro2.json.receipt.payment.paid_at === null && ro2.json.receipt.payment.reference === null, ro2.text.slice(0, 300));
  const rb1 = await one(`bkg.${b1.code}`, asha.token);
  check('booking receipt: test payment flagged, reference shown', rb1.status === 200 && rb1.json.receipt.payment.sandbox === true && rb1.json.receipt.payment.reference === 'HPW-REL1ABC' && rb1.json.receipt.total === 650 && rb1.json.receipt.lines[0].label === 'Tap repair', rb1.text.slice(0, 400));
  const rr1 = await one(`ride.${r1.code}`, asha.token);
  check('ride receipt: fare lines in rupees add up, cash reference', rr1.status === 200 && rr1.json.receipt.total === 55 && rr1.json.receipt.lines.map((l) => l.amount).reduce((a, b) => a + b, 0) === 55 && rr1.json.receipt.payment.method === 'Cash' && /^CASH-/.test(rr1.json.receipt.payment.reference) && rr1.json.receipt.route.to === 'Hanamkonda Bus Stand, Warangal', rr1.text.slice(0, 400));
  const rp1 = await one(`crs.${p1.code}`, asha.token);
  check('course purchase receipt', rp1.status === 200 && rp1.json.receipt.number === p1.code && rp1.json.receipt.total === 199 && rp1.json.receipt.payment.status === 'paid', rp1.text.slice(0, 300));
  const rl3 = await one('lrn.HPL-9F8E7D6C5B', asha.token);
  check('HPay-test course receipt', rl3.status === 200 && rl3.json.receipt.payment.sandbox === true && rl3.json.receipt.total === 99 && rl3.json.receipt.lines[0].label === 'Pottery wheel', rl3.text.slice(0, 300));

  // ---- cross-person: another person’s record is 404, and looks exactly like a record that does not exist
  const missing = await one('ord.00000000-0000-4000-8000-000000000000', ravi.token);
  const theirs = [[`ord.${o1.id}`, 'order'], [`bkg.${b1.code}`, 'booking'], [`ride.${r1.code}`, 'ride'], [`crs.${p1.code}`, 'course purchase'], ['lrn.HPL-9F8E7D6C5B', 'HPay course payment']];
  for (const [key, what] of theirs) {
    const r = await one(key, ravi.token);
    check(`Ravi asks for Asha’s ${what} → 404 NOT_FOUND`, r.status === 404 && r.json.code === 'NOT_FOUND', r.text.slice(0, 160));
    check(`…and nothing of it leaks (${what})`, !/Crochet|Tap repair|Hanamkonda|Pottery|Kazipet|Asha/.test(r.text), r.text.slice(0, 160));
  }
  check('404 for someone else’s record is byte-identical to 404 for a missing record', (await one(`ord.${o1.id}`, ravi.token)).text === missing.text);
  check('Ravi still reads his own receipt', (await one(`ord.${ro.id}`, ravi.token)).status === 200 && (await one(`bkg.${rb.code}`, ravi.token)).status === 200 && (await one(`ride.${rr.code}`, ravi.token)).status === 200);
  check('Asha cannot read Ravi’s receipts', (await one(`ord.${ro.id}`, asha.token)).status === 404 && (await one(`bkg.${rb.code}`, asha.token)).status === 404 && (await one(`ride.${rr.code}`, asha.token)).status === 404);
  for (const bad of ['x', 'ord.', 'ord.not-a-uuid', 'ord.' + 'a'.repeat(80), "ord.1' OR '1'='1", 'bkg.BKG-ZZZZ', 'ride.HR-', 'crs.%', 'lrn.', 'zzz.123', '../../etc/passwd', 'ord.00000000-0000-4000-8000-00000000000g']) {
    const r = await one(bad, asha.token);
    check(`malformed key "${bad.slice(0, 24)}" → 404`, r.status === 404 && r.json && r.json.code === 'NOT_FOUND', `${r.status} ${r.text.slice(0, 100)}`);
  }
  check('receipt for a signed-out caller → 401, not 404', (await call('GET', `${RECEIPTS}/ord.${o1.id}`)).status === 401);

  // ------------------------------------------------------------------ timeline
  const tl = await call('GET', `${TIMELINE}?limit=50`, { token: asha.token });
  const T = tl.json.items || [];
  check('timeline 200 success', tl.status === 200 && tl.json.status === 'success' && Array.isArray(T) && tl.json.days === 90, tl.text.slice(0, 200));
  check('timeline newest first, every source ok', T.every((x, i) => i === 0 || Date.parse(T[i - 1].at) >= Date.parse(x.at)) && Object.values(tl.json.sources).every((s) => s === 'ok') && tl.json.partial === false, JSON.stringify(tl.json.sources));
  const tk = (k) => T.find((x) => x.key === k);
  check('out for delivery is live with "Track"', tk(`ord.${o2.id}`) && tk(`ord.${o2.id}`).title === 'Out for delivery' && tk(`ord.${o2.id}`).tone === 'live' && tk(`ord.${o2.id}`).action === 'Track' && tk(`ord.${o2.id}`).detail === 'Brass tap + 1 more' && tk(`ord.${o2.id}`).ref.id === o2.id, JSON.stringify(tk(`ord.${o2.id}`)));
  check('delivered order is done', tk(`ord.${o1.id}`) && tk(`ord.${o1.id}`).title === 'Delivered' && tk(`ord.${o1.id}`).tone === 'done');
  check('refund completed shows the amount', T.some((x) => x.kind === 'refund' && x.title === 'Refund completed — ₹249' && x.tone === 'done' && x.ref.id === o3.id), JSON.stringify(T.filter((x) => x.kind === 'refund')));
  check('accepted booking needs the person (Review)', tk(`bkg.${b3.code}`) && tk(`bkg.${b3.code}`).tone === 'action' && tk(`bkg.${b3.code}`).action === 'Review' && tk(`bkg.${b3.code}`).ref.code === b3.code, JSON.stringify(tk(`bkg.${b3.code}`)));
  check('expired request is done, not live', tk(`bkg.${b2.code}`) && tk(`bkg.${b2.code}`).title === 'Expired' && tk(`bkg.${b2.code}`).tone === 'done');
  check('paid completed ride → "Ride receipt ready"', tk(`ride.${r1.code}`) && tk(`ride.${r1.code}`).title === 'Ride receipt ready' && tk(`ride.${r1.code}`).tone === 'done' && tk(`ride.${r1.code}`).pillar === 'Move');
  check('open ride request is live', tk(`ride.${r2.code}`) && tk(`ride.${r2.code}`).title === 'Finding a driver' && tk(`ride.${r2.code}`).tone === 'live');
  check('course in progress: percent, Continue, course code link', tk('crs.CRS-A1B2C3D4E5F6') && tk('crs.CRS-A1B2C3D4E5F6').title === 'Keep going — 40% done' && tk('crs.CRS-A1B2C3D4E5F6').action === 'Continue' && tk('crs.CRS-A1B2C3D4E5F6').detail === 'Crochet basics' && tk('crs.CRS-A1B2C3D4E5F6').ref.code === 'CRS-A1B2C3D4E5F6', JSON.stringify(tk('crs.CRS-A1B2C3D4E5F6')));
  check('role change shows', T.some((x) => x.kind === 'role' && x.title === 'Learner role is active' && x.pillar === 'Account'), JSON.stringify(T.filter((x) => x.kind === 'role')));
  const logins = T.filter((x) => x.kind === 'login');
  check('sign-ins are grouped per day; password change is not a sign-in', logins.length === 2 && logins.some((x) => x.title === 'Signed in 3 times') && logins.some((x) => x.title === 'Signed in') && !T.some((x) => /password/i.test(x.title + x.detail)), JSON.stringify(logins));
  check('no invented entries: only kinds we have records for', T.every((x) => ['order', 'refund', 'booking', 'ride', 'course', 'role', 'login'].includes(x.kind)) && !T.some((x) => /civic|streetlight|quote/i.test(x.title)));
  check('no Ravi record in Asha’s timeline', !tl.text.includes('Ravi') && !tl.text.includes('kettle') && !tl.text.includes(ro.id) && !tl.text.includes(rb.code) && !tl.text.includes(rr.code));
  const rtl = await call('GET', `${TIMELINE}?limit=50`, { token: ravi.token });
  check('Ravi’s timeline has only Ravi’s records', rtl.status === 200 && rtl.json.items.length >= 3 && !rtl.text.includes('Crochet') && !rtl.text.includes(o1.id) && !rtl.text.includes(b1.code) && !rtl.text.includes(r1.code) && rtl.json.items.some((x) => x.key === `ord.${ro.id}`), rtl.text.slice(0, 200));
  const d1days = await call('GET', `${TIMELINE}?days=1&limit=50`, { token: asha.token });
  check('days=1 keeps only the last day', d1days.status === 200 && d1days.json.days === 1 && d1days.json.items.some((x) => x.key === `ord.${o2.id}`) && !d1days.json.items.some((x) => x.key === `ord.${o1.id}` || x.key === `bkg.${b1.code}`), d1days.json.items.map((x) => x.key).join(' '));
  check('days=0 is raised to 1; days=99999 is capped at 365', (await call('GET', `${TIMELINE}?days=0`, { token: asha.token })).json.days === 1 && (await call('GET', `${TIMELINE}?days=99999`, { token: asha.token })).json.days === 365);
  for (const v of ['abc', '-3', '2.5', '9999999']) check(`days=${v} → 400 BAD_DAYS`, (await call('GET', `${TIMELINE}?days=${v}`, { token: asha.token })).json.code === 'BAD_DAYS');
  check('timeline limit=abc → 400 BAD_LIMIT; bad cursor → 400', (await call('GET', `${TIMELINE}?limit=abc`, { token: asha.token })).status === 400 && (await call('GET', `${TIMELINE}?cursor=zzz`, { token: asha.token })).status === 400);
  for (const size of [1, 3, 6]) {
    const seen = []; let cursor = null, guard = 0;
    do {
      const r = await call('GET', `${TIMELINE}?limit=${size}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`, { token: asha.token });
      if (r.status !== 200) { check(`timeline paging ${size}: page ok`, false, r.text.slice(0, 160)); break; }
      seen.push(...r.json.items.map((i) => i.key)); cursor = r.json.next_cursor;
    } while (cursor && ++guard < 40);
    check(`timeline paging size ${size}: every entry once, same order`, JSON.stringify(seen) === JSON.stringify(T.map((i) => i.key)), `${seen.length} of ${T.length}`);
  }
  check('timeline replay is identical', JSON.stringify((await call('GET', `${TIMELINE}?limit=50`, { token: asha.token })).json.items) === JSON.stringify(T));

  // ---- a person with no records gets honest empty answers
  const e1 = await call('GET', RECEIPTS, { token: newbie.token }), e2 = await call('GET', TIMELINE, { token: newbie.token });
  check('no records → receipts empty list (200), no cursor', e1.status === 200 && e1.json.items.length === 0 && e1.json.next_cursor === null && e1.json.partial === false);
  check('no records → timeline empty list (200), no invented entry', e2.status === 200 && e2.json.items.length === 0 && e2.json.next_cursor === null);

  // ------------------------------------------------------------------ read-only proof
  const after = await K.tableCounts();
  check('nothing was written to any domain table by all those reads', JSON.stringify(before) === JSON.stringify(after), JSON.stringify({ before, after }));
  const b2row = (await pool.query(`SELECT state, pay_state, cancelled_at FROM howdi_v8_works_bookings WHERE customer_user_id=$1 AND amount=400`, [asha.id])).rows[0];
  check('the expired-looking booking is still REQUESTED/HELD in the database (display only)', b2row && b2row.state === 'REQUESTED' && b2row.pay_state === 'HELD' && b2row.cancelled_at === null, JSON.stringify(b2row));

  // ------------------------------------------------------------------ legal documents (nothing published in this deployment)
  const lg = await call('GET', '/api/v8/legal/documents');
  check('legal list is public (no sign-in)', lg.status === 200 && lg.json.status === 'success' && lg.json.documents.length === 6, lg.text.slice(0, 200));
  check('legal: nothing is published here → every document says so, no officer invented', lg.json.documents.every((d) => d.published === false && d.updated_at === null) && lg.json.grievance_officer === null, lg.text.slice(0, 300));
  check('legal titles match the Zen frame', lg.json.documents.map((d) => d.title).join('|') === 'Terms of use|Privacy policy|Refund & returns policy|Payments policy|Community guidelines|Scam awareness');
  const lt = await call('GET', '/api/v8/legal/documents/terms');
  check('unpublished document → 404 NOT_PUBLISHED (no text made up)', lt.status === 404 && lt.json.code === 'NOT_PUBLISHED', lt.text.slice(0, 160));
  check('unknown document → 404 NOT_FOUND', (await call('GET', '/api/v8/legal/documents/nothing')).json.code === 'NOT_FOUND');
  check('legal POST → 405', (await call('POST', '/api/v8/legal/documents', { body: {} })).status === 405);

  // ------------------------------------------------------------------ one failing source degrades the answer, never fakes it
  await pool.query(`ALTER TABLE howdi_rides RENAME COLUMN quote TO quote_x`);
  const deg = await call('GET', `${RECEIPTS}?limit=50`, { token: asha.token });
  const degT = await call('GET', `${TIMELINE}?limit=50`, { token: asha.token });
  await pool.query(`ALTER TABLE howdi_rides RENAME COLUMN quote_x TO quote`);
  check('receipts: a failing source → 200, partial:true, source marked error, other records still there', deg.status === 200 && deg.json.partial === true && deg.json.sources.rides === 'error' && deg.json.sources.orders === 'ok' && deg.json.items.length === 11, JSON.stringify(deg.json.sources) + ' ' + (deg.json.items || []).length);
  check('timeline: a failing source → 200 partial:true', degT.status === 200 && degT.json.partial === true && degT.json.sources.rides === 'error' && degT.json.items.some((x) => x.kind === 'order'));
  check('the error text names no table, column or SQL', !/relation|column|SELECT|howdi_rides|quote_x/i.test(deg.text + degT.text));
  await pool.query(`ALTER TABLE howdi_rides RENAME TO howdi_rides_off`);
  const off = await call('GET', `${RECEIPTS}?limit=50`, { token: asha.token });
  await pool.query(`ALTER TABLE howdi_rides_off RENAME TO howdi_rides`);
  check('a source whose table does not exist is "not_enabled", not an error', off.status === 200 && off.json.sources.rides === 'not_enabled' && off.json.partial === false && off.json.items.length === 11, JSON.stringify(off.json.sources));
  check('after repair the full list is back', (await call('GET', `${RECEIPTS}?limit=50`, { token: asha.token })).json.items.length === 13);

  // ------------------------------------------------------------------ leak scan over every response of this run
  let leakCount = 0, firstLeak = '';
  for (const r of all) { const l = K.leaks(r, people); if (l.length) { leakCount++; firstLeak = firstLeak || l.join(',') + ' in ' + r.text.slice(0, 100); } }
  check(`leak scan: ${all.length} responses carry no internal ids, emails, phones or identity keys`, leakCount === 0, firstLeak);
  const uuids = new Set(); const known = new Set([o1.id, o2.id, o3.id, o4.id, o5.id, ro.id].map(String));
  for (const r of all) for (const u of r.text.match(UUID_RE) || []) uuids.add(u.toLowerCase());
  check('the only UUIDs in any response are order ids (the public Shop order id)', [...uuids].every((u) => known.has(u)), [...uuids].filter((u) => !known.has(u)).join(','));
  check('server log has no stack trace from these routes', !/\[Zen activity\].*(TypeError|ReferenceError)/.test(K.serverLog()), K.serverLog().split('\n').filter((l) => /Zen activity/.test(l)).slice(0, 3).join(' | '));
});
