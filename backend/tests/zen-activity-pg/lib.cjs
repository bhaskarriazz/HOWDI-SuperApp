'use strict';
// Zen activity PG suite helpers. Reuses the Worker suite harness (real backend/server.js on a scratch *_preview database).
// People are synthetic and created at run time: a users row plus a random session token (no password is ever used).
const L = require('../worker-pg/lib.cjs');
const { pool } = L;

const PREVIEW_ENV = ['HOWDI_V8_CUSTOMER_PREVIEW', 'HOWDI_PREVIEW_SANDBOX', 'NODE_ENV', 'HOWDI_WORKS_PREVIEW', 'HOWDI_RIDES_PREVIEW'];
async function startWith(vars) { for (const k of PREVIEW_ENV) delete process.env[k]; Object.assign(process.env, vars); return L.start(); }
const PREVIEW_ON = { HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development', HOWDI_WORKS_PREVIEW: '1', HOWDI_RIDES_PREVIEW: '1' };

let seq = 0;
const bigId = () => 7700000 + (++seq) * 7919; // distinctive internal ids the leak scan looks for
async function person(name, handle) {
  const u = await L.mkUser(name, { id: bigId() });
  if (handle) await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username,discoverable,headline,updated_at) VALUES($1,$2,TRUE,'',NOW()) ON CONFLICT(user_id) DO UPDATE SET public_username=EXCLUDED.public_username`, [u.id, handle]);
  return { ...u, handle };
}
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const rand = (n = 6) => require('node:crypto').randomBytes(n).toString('hex').toUpperCase();

// ---- Shop
async function order(user, o = {}) {
  const n = o.number || 'T' + rand(4);
  const r = (await pool.query(
    `INSERT INTO orders(order_number,user_id,status,payment_status,payment_method,subtotal,discount_total,shipping_total,tax_total,grand_total,currency,delivery_city,delivery_state,delivery_name,delivery_phone,delivery_address_line1,created_at,updated_at,order_kind,delivered_at,cancelled_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'INR','Warangal','Telangana','Asha Owner','9000011111','14 Hidden Lane',$11,$11,$12,$13,$14) RETURNING id`,
    [n, user.id, o.status || 'PLACED', o.pay || 'PENDING', o.method || 'COD', o.subtotal ?? o.total ?? 100, o.discount ?? 0, o.shipping ?? 0, o.tax ?? 0, o.total ?? 100, o.created || ago(60), o.kind || 'SALE', o.delivered || null, o.cancelled || null])).rows[0];
  const names = o.items || ['Crochet tote'];
  for (let i = 0; i < names.length; i++) await pool.query(`INSERT INTO order_items(order_id,product_name,quantity,unit_price,line_total,created_at) VALUES($1,$2,1,$3,$3,$4)`, [r.id, names[i], (o.total ?? 100) / names.length, new Date(Date.parse(o.created || ago(60)) + i * 1000).toISOString()]);
  for (const s of o.ships || []) await pool.query(`INSERT INTO order_shipments(order_id,dispatch_owner_type,status,created_at,updated_at) VALUES($1,'VENDOR',$2,NOW(),NOW())`, [r.id, s]);
  let tx = null;
  if (o.tx) tx = (await pool.query(`INSERT INTO payment_transactions(transaction_code,order_id,customer_user_id,provider,method,amount,currency,status,paid_at,created_at,updated_at) VALUES($1,$2,$3,'razorpay',$4,$5,'INR',$6,$7,$7,$7) RETURNING id`, ['PT' + rand(4), r.id, user.id, o.txMethod || 'UPI', o.total ?? 100, o.tx, o.created || ago(60)])).rows[0];
  if (o.refund) await pool.query(`INSERT INTO payment_refunds(refund_code,transaction_id,order_id,amount,currency,reason,status,requested_at,processed_at) VALUES($1,$2,$3,$4,'INR','Customer cancelled',$5,$6,$7)`, ['RF' + rand(4), tx ? tx.id : null, r.id, o.total ?? 100, o.refund, o.refundAt || ago(30), o.refund === 'PROCESSED' ? (o.refundAt || ago(30)) : null]);
  return { id: r.id, number: n };
}

// ---- Works (preview tables)
async function service(name) {
  return (await pool.query(`INSERT INTO works_services(service_code,name) VALUES($1,$2) ON CONFLICT (name) DO UPDATE SET name=EXCLUDED.name RETURNING id`, ['SVC-' + rand(3), name])).rows[0].id;
}
async function booking(customer, worker, o = {}) {
  const wo = await L.mkWorkOrder({ customer });
  const w = o.worker || (await L.mkWorker(worker));
  const svc = o.service || (await service(o.serviceName || 'Tap repair'));
  const code = 'BKG-' + rand(6);
  await pool.query(
    `INSERT INTO howdi_v8_works_bookings(work_order_id,worker_id,customer_user_id,service_id,state,starts_at,area,summary,amount,fee,method,pay_state,hold_txn,release_txn,refund_txn,requested_at,accepted_at,consent_due,completed_at,cancelled_at,closed_at)
     VALUES($1,$2,$3,$4,$5,$6,'Kazipet','Leaking kitchen tap',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
    [wo.id, w.id, customer.id, svc, o.state || 'REQUESTED', o.starts || ago(-60), o.amount ?? 650, o.fee ?? 65, o.method || 'HPAY', o.pay || 'HELD', o.hold || 'HPW-' + rand(4), o.release || null, o.refund || null, o.requested || ago(5), o.accepted || null, o.consentDue || null, o.completed || null, o.cancelled || null, o.closed || null]);
  await pool.query(`INSERT INTO howdi_v8_refs2(entity_type,entity_key,public_code) VALUES('WBKG',$1,$2)`, [String(wo.id), code]);
  return { code, workOrder: wo.id, worker: w };
}

// ---- Move (preview tables)
async function ride(customer, driver, o = {}) {
  const code = 'HR-' + rand(4), qcode = 'HQ-' + rand(4);
  const quote = { mode: 'scheduled', pickup: o.pickup || 'Kazipet Junction, Warangal', destination: o.destination || 'Hanamkonda Bus Stand, Warangal', scheduled_at: ago(-30), zone: 'Local_preview_zone', vehicle_class: o.cls || 'Auto', accessibility: 'none', payment: o.payment || 'cash', fare: { base: 4000, scheduled: 1000, service: 500, total: 5500, currency: 'INR', unit: 'paise' } };
  await pool.query(`INSERT INTO howdi_ride_quotes(code,user_id,quote) VALUES($1,$2,$3)`, [qcode, customer.id, quote]);
  await pool.query(`INSERT INTO howdi_rides(code,customer_id,driver_id,request_key,quote_code,quote,state,payment_state,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [code, customer.id, driver ? driver.id : null, 'rk-' + rand(4), qcode, quote, o.state || 'completed', o.pay || 'paid', o.created || ago(120)]);
  await pool.query(`INSERT INTO howdi_ride_events(ref,actor,action,detail,created_at) VALUES($1,'customer','requested','{}',$2)`, [code, o.created || ago(120)]);
  if (o.ledger) await pool.query(`INSERT INTO howdi_ride_ledger(ride_code,kind,amount,payment,reference,created_at) VALUES($1,'collection',5500,$2,$3,$4)`, [code, quote.payment, (quote.payment === 'cash' ? 'CASH-' : 'HPTEST-') + rand(3), o.created || ago(120)]);
  return { code };
}

// ---- Learn
async function course(title, { price = 0, lessons = 3, code } = {}) {
  const c = (await pool.query(`INSERT INTO learning_courses(title,category,level,price,publish_status,is_active) VALUES($1,'Crafts','Beginner',$2,'PUBLISHED',TRUE) RETURNING id`, [title, price])).rows[0];
  if (code) await pool.query(`INSERT INTO howdi_v8_refs2(entity_type,entity_key,public_code) VALUES('LCRS',$1,$2)`, [String(c.id), code]);
  return { id: c.id };
}
async function purchase(user, c, o = {}) {
  const code = 'LP' + rand(4);
  await pool.query(`INSERT INTO learning_course_purchases(purchase_code,user_id,course_id,list_price,discount_amount,payable_amount,currency,payment_status,purchase_status,payment_method,paid_at,created_at) VALUES($1,$2,$3,$4,$5,$6,'INR',$7,$8,$9,$10,$10)`,
    [code, user.id, c.id, o.list ?? 199, o.discount ?? 0, o.amount ?? 199, o.pay || 'PAID', o.status || 'ACTIVE', o.method || 'UPI', o.at || ago(300)]);
  return { code };
}

const tableCounts = async () => (await pool.query(
  `SELECT (SELECT COUNT(*) FROM orders)::int orders, (SELECT COUNT(*) FROM order_items)::int items, (SELECT COUNT(*) FROM order_shipments)::int ships, (SELECT COUNT(*) FROM payment_transactions)::int tx, (SELECT COUNT(*) FROM payment_refunds)::int refunds,
          (SELECT COUNT(*) FROM howdi_v8_works_bookings)::int bookings, (SELECT string_agg(state||pay_state,',' ORDER BY work_order_id) FROM howdi_v8_works_bookings) booking_states, (SELECT COUNT(*) FROM howdi_rides)::int rides, (SELECT COUNT(*) FROM howdi_ride_events)::int ride_events, (SELECT COUNT(*) FROM howdi_ride_ledger)::int ledger,
          (SELECT COUNT(*) FROM learning_course_purchases)::int purchases, (SELECT COUNT(*) FROM user_course_enrollments)::int enrol, (SELECT COUNT(*) FROM howdi_v8_refs2)::int refs, (SELECT COUNT(*) FROM user_roles)::int roles, (SELECT COUNT(*) FROM user_security_events)::int sec,
          (SELECT COUNT(*) FROM howdi_v8_notifications)::int notes, (SELECT COUNT(*) FROM wallet_transactions)::int wallet, (SELECT COUNT(*) FROM users)::int users`)).rows[0];

// Nothing internal may appear: raw numeric ids of the people in the test, identity-bearing keys, emails, phones.
function leaks(r, people) {
  const hits = r.json ? L.forbiddenKeys(r.json) : [];
  for (const p of people) {
    if (new RegExp(`(^|[^0-9])${p.id}([^0-9]|$)`).test(r.text)) hits.push('raw id ' + p.id);
    if (p.email && r.text.includes(p.email)) hits.push('email');
    if (p.phone && r.text.includes(p.phone)) hits.push('phone');
  }
  return hits;
}

// crash handling as in the other suites: an exception fails the process with a non-zero exit code
const describeError = (e) => (e && e.stack) ? String(e.stack) : String(e);
process.on('unhandledRejection', (e) => { console.log('FAIL unhandled rejection :: ' + describeError(e)); process.exit(1); });
process.on('uncaughtException', (e) => { console.log('FAIL uncaught exception :: ' + describeError(e)); process.exit(1); });
async function run(label, body) {
  try { await body(); } catch (e) { console.log('FAIL suite crashed :: ' + describeError(e)); L.check('suite completed without an unexpected exception', false, String((e && e.message) || e)); }
  try { await L.finish(label); } catch (e) { console.log('FAIL finish crashed :: ' + describeError(e)); process.exit(1); }
  process.exit(1);
}

module.exports = { ...L, run, startWith, PREVIEW_ON, person, ago, rand, order, service, booking, ride, course, purchase, tableCounts, leaks };
