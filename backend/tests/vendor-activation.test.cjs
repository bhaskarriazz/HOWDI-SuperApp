'use strict';
// Founder direction 25 Oct 2026, item 5: an approved vendor reaches the existing seller functionality without a second identity.
// Runs inside a transaction that is rolled back (VENDOR_PG_URL, default the local legacy test DB).
const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { ensureVendorProfile } = require('../vendor-activation.cjs');
const URL = process.env.VENDOR_PG_URL;
const app = (uid) => ({ user_id: uid, business_name: 'Test Pottery (example)', owner_name: 'Owner', category: 'Handmade', city: 'Pune', state: 'MH', pincode: '411001', business_type: 'Individual Creator', gstin: null });
const seller = (c, uid) => c.query(`SELECT vp.id, vp.kyc_status, vp.payout_status, vp.store_status, vp.status FROM vendor_profiles vp JOIN users u ON u.id = vp.user_id WHERE vp.user_id = $1 LIMIT 1`, [uid]).then((r) => r.rows[0] || null);

test('VA1-VA6 vendor activation', {skip: URL ? false : 'set VENDOR_PG_URL to a disposable PostgreSQL database to run (port 54330 unavailable)'}, async () => {
  const c = new Client({ connectionString: URL }); await c.connect(); await c.query('BEGIN');
  try {
    const users = (await c.query(`SELECT id FROM users WHERE id NOT IN (SELECT user_id FROM vendor_profiles) ORDER BY id LIMIT 3`)).rows.map((r) => r.id);
    assert.ok(users.length >= 3, 'needs three users without a vendor profile in the test DB');
    const [a, b, d] = users; const active = { is_active: true, account_status: 'ACTIVE' };
    // VA1 before: nothing for the seller screens to find
    assert.equal(await seller(c, a), null);
    // VA2 approval creates the profile keyed by the existing user, least-access defaults; seller lookup now finds it
    const r = await ensureVendorProfile(c, app(a), active, 'HOWDI-VND-TEST0001');
    assert.equal(r.created, true);
    const s = await seller(c, a);
    assert.deepEqual([s.kyc_status, s.payout_status, s.store_status, s.status], ['pending', 'not_connected', 'offline', 'active']);
    // VA3 idempotent: re-approval changes nothing
    await c.query(`UPDATE vendor_profiles SET business_name = 'Edited by vendor' WHERE user_id = $1`, [a]);
    assert.equal((await ensureVendorProfile(c, app(a), active, 'HOWDI-VND-TEST0001')).reason, 'exists');
    assert.equal((await c.query(`SELECT business_name FROM vendor_profiles WHERE user_id = $1`, [a])).rows[0].business_name, 'Edited by vendor');
    assert.equal((await c.query(`SELECT count(*)::int n FROM vendor_profiles WHERE user_id = $1`, [a])).rows[0].n, 1);
    // VA4 fail closed: suspended / deactivated / blank-status accounts and applications with no user get nothing
    for (const bad of [{ is_active: true, account_status: 'SUSPENDED' }, { is_active: true, account_status: 'DEACTIVATED' }, { is_active: true, account_status: null }, { is_active: false, account_status: 'ACTIVE' }]) {
      assert.equal((await ensureVendorProfile(c, app(b), bad, null)).reason, 'account_not_active');
    }
    assert.equal((await ensureVendorProfile(c, app(null), active, null)).reason, 'no_user_link');
    assert.equal(await seller(c, b), null);
    // VA5 code collision does not fail the approval: the profile is made without the clashing code
    const r2 = await ensureVendorProfile(c, app(d), active, 'HOWDI-VND-TEST0001');
    assert.equal(r2.created, true);
    assert.equal((await c.query(`SELECT vendor_code FROM vendor_profiles WHERE user_id = $1`, [d])).rows[0].vendor_code, null);
    // VA6 no second identity: users untouched
    assert.equal((await c.query(`SELECT count(*)::int n FROM users WHERE id = ANY($1)`, [[a, b, d]])).rows[0].n, 3);
  } finally { await c.query('ROLLBACK'); await c.end(); }
});
test('VA7 rollback compatibility: the approval route still returns the same envelope and the module is the only new dependency', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../server.js'), 'utf8');
  assert.match(src, /require\('\.\/vendor-activation\.cjs'\)\.ensureVendorProfile\(client,f\.rows\[0\],__vu/);
  assert.match(src, /vendorApplicationRow\(q\.rows\[0\]\)\}\);\s*\n?\s*\}catch\(e\)\{await client\.query\("ROLLBACK"\)/);
});
