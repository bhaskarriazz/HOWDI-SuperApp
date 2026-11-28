// backend/tests/authenticated-customer-journeys.test.cjs
// End-to-end authenticated Customer journeys test suite running against real backend daemon and PostgreSQL.

const assert = require('node:assert/strict');
const test = require('node:test');
const { Pool } = require('pg');
const http = require('node:http');
const sr04 = require('../security-sr04.cjs');

// Fail-closed environment guard: explicit disposable database configuration and owner approval required
const PG_URL = process.env.HOWDI_DISPOSABLE_TEST_DB_URL || process.env.DATABASE_URL;
const DB_OWNER_APPROVED = process.env.HOWDI_DISPOSABLE_DB_APPROVED === '1' || process.env.HOWDI_DISPOSABLE_DB_APPROVED === 'true';

if (!DB_OWNER_APPROVED) {
  console.error('\n[FATAL] Missing explicit database-owner approval:');
  console.error('  HOWDI_DISPOSABLE_DB_APPROVED=1 must be explicitly set by authorized database owner.');
  console.error('FAIL-CLOSED: Database-name pattern matching alone is prohibited. Explicit owner approval is required.');
  process.exit(1);
}

if (!PG_URL) {
  console.error('\n[FATAL] Missing required environment variable: HOWDI_DISPOSABLE_TEST_DB_URL or DATABASE_URL');
  console.error('FAIL-CLOSED: Automatic privileged database fallbacks are removed. Explicit disposable database configuration is required.');
  process.exit(1);
}

try {
  const parsed = new URL(PG_URL);
  const dbName = parsed.pathname.replace(/^\//, '');
  const isIsolated = /(_preview|_sandbox|_disposable|_test)/i.test(dbName);
  if (!isIsolated) {
    console.error(`\n[FATAL] Target database "${dbName}" is not an authorized isolated test database.`);
    console.error('FAIL-CLOSED: Target database name must match isolated patterns (_preview, _sandbox, _disposable, or _test).');
    process.exit(1);
  }
} catch (err) {
  console.error(`\n[FATAL] Failed to parse DATABASE_URL: ${err.message}`);
  process.exit(1);
}

const API_BASE = process.env.API_BASE || 'http://127.0.0.1:5050';

const pool = new Pool({ connectionString: PG_URL });

function apiRequest(method, pathname, { token, body } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(pathname, API_BASE);
    const reqData = body ? JSON.stringify(body) : null;
    const headers = {
      'Accept': 'application/json',
      'Content-Type': 'application/json'
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (reqData) headers['Content-Length'] = Buffer.byteLength(reqData);

    const req = http.request(url, { method, headers }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch { parsed = data; }
        resolve({ status: res.statusCode, headers: res.headers, body: parsed });
      });
    });
    req.on('error', reject);
    if (reqData) req.write(reqData);
    req.end();
  });
}

test('Authenticated Customer journeys: signup, roles, applications, review states, activation and A/B isolation', async (t) => {
  let userAId, userBId;
  let tokenA, tokenB;
  let workerAppId;
  let convertedWorkerId;
  let teacherAppId;

  const runId = `acj_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const emailA = `${runId}_a@test.howdi.in`;
  const emailB = `${runId}_b@test.howdi.in`;
  const phoneA = `+9199${Math.floor(10000000 + Math.random() * 90000000)}`;
  const phoneB = `+9199${Math.floor(10000000 + Math.random() * 90000000)}`;
  const handleA = `u_${runId}_a`;
  const handleB = `u_${runId}_b`;
  const runHex = Math.random().toString(16).slice(2, 10).toUpperCase();
  const workerAppCode = `WAP-${runHex}`;
  const teacherAppCode = `RAP-${runHex}`;

  try {
    await t.test('Setup: seed authorized test accounts A and B with active sessions', async () => {
      // Insert Account A
      const resA = await pool.query(`
        INSERT INTO users (full_name, email, phone, role, is_active, account_status, password_hash, password_enabled)
        VALUES ('Test Customer A', $1, $2, 'customer', TRUE, 'ACTIVE', '$2a$10$abcdefghijklmnopqrstuvwxyz0123456789', TRUE)
        RETURNING id
      `, [emailA, phoneA]);
      userAId = resA.rows[0].id;

      await pool.query(`
        INSERT INTO howdi_connect_profiles (user_id, public_username)
        VALUES ($1, $2)
        ON CONFLICT (user_id) DO UPDATE SET public_username = $2
      `, [userAId, handleA]);

      tokenA = sr04.newSessionToken();
      const tokenHashA = sr04.hashSessionToken(tokenA);
      await pool.query(`
        INSERT INTO user_sessions (user_id, session_token, session_token_hash, is_active, expires_at)
        VALUES ($1, $2, $3, TRUE, NOW() + INTERVAL '1 day')
      `, [userAId, tokenA, tokenHashA]);

      // Insert Account B
      const resB = await pool.query(`
        INSERT INTO users (full_name, email, phone, role, is_active, account_status, password_hash, password_enabled)
        VALUES ('Test Customer B', $1, $2, 'customer', TRUE, 'ACTIVE', '$2a$10$abcdefghijklmnopqrstuvwxyz0123456789', TRUE)
        RETURNING id
      `, [emailB, phoneB]);
      userBId = resB.rows[0].id;

      await pool.query(`
        INSERT INTO howdi_connect_profiles (user_id, public_username)
        VALUES ($1, $2)
        ON CONFLICT (user_id) DO UPDATE SET public_username = $2
      `, [userBId, handleB]);

      tokenB = sr04.newSessionToken();
      const tokenHashB = sr04.hashSessionToken(tokenB);
      await pool.query(`
        INSERT INTO user_sessions (user_id, session_token, session_token_hash, is_active, expires_at)
        VALUES ($1, $2, $3, TRUE, NOW() + INTERVAL '1 day')
      `, [userBId, tokenB, tokenHashB]);

      assert.ok(userAId && userBId, 'Both test users created');
    });

  await t.test('Journey 1: Initial My HOWDI role query returns Customer ACTIVE and others AVAILABLE', async () => {
    const res = await apiRequest('GET', '/api/my-howdi/roles', { token: tokenA });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'success');
    assert.equal(res.body.internalIdentityExposed, false);

    const customerRole = res.body.roles.find(r => r.code === 'CUSTOMER');
    assert.ok(customerRole, 'Customer role exists');
    assert.equal(customerRole.status, 'ACTIVE');
    assert.equal(customerRole.isPrimary, true);

    const workerRole = res.body.roles.find(r => r.code === 'WORKER');
    assert.ok(workerRole, 'Worker role exists');
    assert.equal(workerRole.status, 'AVAILABLE');
    assert.equal(workerRole.application, null);
  });

  await t.test('Journey 2: Worker application submission surfaces in role status as UNDER_REVIEW with public reference', async () => {
    const appRes = await pool.query(`
      INSERT INTO works_worker_applications (user_id, application_code, full_name, phone, city, claimed_skill, status, review_note, created_at, updated_at)
      VALUES ($1, 'WAP-AUTHTEST-001', 'Test Customer A', '+919999900001', 'Mumbai', 'Electrician', 'submitted', '', NOW(), NOW())
      RETURNING id
    `, [userAId]);
    workerAppId = appRes.rows[0].id;

    // Insert reference in howdi_v8_refs2
    await pool.query(`
      INSERT INTO howdi_v8_refs2 (entity_type, entity_key, public_code)
      VALUES ('WAPP', $1, 'WAP-AUTHTEST-001')
      ON CONFLICT (entity_type, entity_key) DO UPDATE SET public_code = 'WAP-AUTHTEST-001'
    `, [String(workerAppId)]);

    const res = await apiRequest('GET', '/api/my-howdi/roles', { token: tokenA });
    assert.equal(res.status, 200);

    const workerRole = res.body.roles.find(r => r.code === 'WORKER');
    assert.ok(workerRole && workerRole.application, 'Worker application is attached');
    assert.equal(workerRole.status, 'PENDING');
    assert.equal(workerRole.application.status, 'pending_review');
    assert.equal(workerRole.application.publicReference, 'WAP-AUTHTEST-001');
    assert.equal(workerRole.application.approved, false);
    assert.equal(workerRole.application.activated, false);
    assert.equal(workerRole.application.nextAction.code, 'await_review');
  });

  await t.test('Journey 3: Review transition to correction-required exposes reviewerReason and provide_corrections action', async () => {
    await pool.query(`
      UPDATE works_worker_applications
      SET status = 'info_requested', review_note = 'Please provide clearer address proof document.', updated_at = NOW()
      WHERE id = $1
    `, [workerAppId]);

    const res = await apiRequest('GET', '/api/my-howdi/roles', { token: tokenA });
    assert.equal(res.status, 200);

    const workerRole = res.body.roles.find(r => r.code === 'WORKER');
    assert.equal(workerRole.status, 'NEEDS_INFORMATION');
    assert.equal(workerRole.application.correctionRequired, true);
    assert.equal(workerRole.application.reviewerReason, 'Please provide clearer address proof document.');
    assert.equal(workerRole.application.nextAction.code, 'provide_corrections');
  });

  await t.test('Journey 4: Approved application is NOT activated; workspace access is denied', async () => {
    // Create converted worker record with pending account status
    const wRes = await pool.query(`
      INSERT INTO works_workers (worker_code, full_name, phone, user_id, kyc_status, skill_status, account_status, created_at, updated_at)
      VALUES ('WRK-AUTHTEST-001', 'Test Customer A', '+919999900001', $1, 'verified', 'verified', 'pending', NOW(), NOW())
      RETURNING id
    `, [userAId]);
    convertedWorkerId = wRes.rows[0].id;

    await pool.query(`
      UPDATE works_worker_applications
      SET status = 'approved', converted_worker_id = $2, review_note = '', updated_at = NOW()
      WHERE id = $1
    `, [workerAppId, convertedWorkerId]);

    const res = await apiRequest('GET', '/api/my-howdi/roles', { token: tokenA });
    assert.equal(res.status, 200);

    const workerRole = res.body.roles.find(r => r.code === 'WORKER');
    assert.equal(workerRole.status, 'APPROVED');
    assert.equal(workerRole.application.approved, true);
    assert.equal(workerRole.application.activated, false);
    assert.equal(workerRole.application.nextAction.code, 'complete_verification');

    // Attempting to activate prematurely via POST /activate returns onboarding_required
    const actRes = await apiRequest('POST', '/api/my-howdi/roles/WORKER/activate', { token: tokenA });
    assert.equal(actRes.status, 409);
    assert.equal(actRes.body.status, 'onboarding_required');
  });

  await t.test('Journey 5: Verified activation grant activates role and unlocks workspace action', async () => {
    await pool.query(`
      UPDATE works_workers
      SET account_status = 'active', updated_at = NOW()
      WHERE id = $1
    `, [convertedWorkerId]);

    // Ensure WORKER role row exists in roles
    const roleRow = (await pool.query(`SELECT id FROM roles WHERE code = 'WORKER'`)).rows[0];
    const workerRoleId = roleRow ? roleRow.id : (await pool.query(`INSERT INTO roles (code, name, is_active) VALUES ('WORKER', 'Worker', TRUE) RETURNING id`)).rows[0].id;

    // Grant active role in user_roles
    await pool.query(`
      INSERT INTO user_roles (user_id, role_id, is_primary, role_status, requested_at, decided_at, onboarding_state)
      VALUES ($1, $2, FALSE, 'ACTIVE', NOW(), NOW(), 'COMPLETE')
      ON CONFLICT (user_id, role_id) DO UPDATE SET role_status = 'ACTIVE', onboarding_state = 'COMPLETE'
    `, [userAId, workerRoleId]);

    const res = await apiRequest('GET', '/api/my-howdi/roles', { token: tokenA });
    assert.equal(res.status, 200);

    const workerRole = res.body.roles.find(r => r.code === 'WORKER');
    assert.equal(workerRole.status, 'ACTIVE');
    assert.equal(workerRole.application.approved, true);
    assert.equal(workerRole.application.activated, true);
    assert.equal(workerRole.application.nextAction.code, 'open_workspace');
  });

  await t.test('Journey 6: Rejection surfaces decision reason and resubmit_application nextAction', async () => {
    // Test rejection using Teacher application flow in howdi_v8_role_apps
    const teachApp = await pool.query(`
      INSERT INTO howdi_v8_role_apps (user_id, role, status, review_note, submitted_at, decided_at, created_at, updated_at)
      VALUES ($1, 'teacher', 'rejected', 'Teaching credentials could not be verified.', NOW(), NOW(), NOW(), NOW())
      RETURNING id
    `, [userAId]);
    teacherAppId = teachApp.rows[0].id;

    await pool.query(`
      INSERT INTO howdi_v8_refs2 (entity_type, entity_key, public_code)
      VALUES ('RAPP', $1, $2)
      ON CONFLICT (entity_type, entity_key) DO UPDATE SET public_code = $2
    `, [String(teacherAppId), teacherAppCode]);

    const res = await apiRequest('GET', '/api/my-howdi/roles', { token: tokenA });
    assert.equal(res.status, 200);

    const teacherRole = res.body.roles.find(r => r.code === 'TEACHER');
    assert.equal(teacherRole.status, 'REJECTED');
    assert.ok(teacherRole.application, 'Teacher application present');
    assert.equal(teacherRole.application.reviewerReason, 'Teaching credentials could not be verified.');
    assert.equal(teacherRole.application.resubmissionEligible, true);
    assert.equal(teacherRole.application.nextAction.code, 'resubmit_application');
  });

  await t.test('Journey 7: Role suspension locks out capability and denies workspace access', async () => {
    const roleRow = (await pool.query(`SELECT id FROM roles WHERE code = 'WORKER'`)).rows[0];
    await pool.query(`
      UPDATE user_roles
      SET role_status = 'SUSPENDED', updated_at = NOW()
      WHERE user_id = $1 AND role_id = $2
    `, [userAId, roleRow.id]);

    const res = await apiRequest('GET', '/api/my-howdi/roles', { token: tokenA });
    assert.equal(res.status, 200);

    const workerRole = res.body.roles.find(r => r.code === 'WORKER');
    assert.equal(workerRole.status, 'SUSPENDED');
    assert.equal(workerRole.application.activated, false);
    // Suspended role does NOT have open_workspace
    assert.notEqual(workerRole.application?.nextAction?.code, 'open_workspace');
  });

  await t.test('Journey 8: Strict Account A/B Isolation — Account B has zero visibility into Account A', async () => {
    const resB = await apiRequest('GET', '/api/my-howdi/roles', { token: tokenB });
    assert.equal(resB.status, 200);

    // Account B should only have default Customer ACTIVE
    const custB = resB.body.roles.find(r => r.code === 'CUSTOMER');
    assert.equal(custB.status, 'ACTIVE');

    // Account B must NOT see any of Account A's applications or roles
    const workerB = resB.body.roles.find(r => r.code === 'WORKER');
    assert.equal(workerB.status, 'AVAILABLE');
    assert.equal(workerB.application, null);

    const teacherB = resB.body.roles.find(r => r.code === 'TEACHER');
    assert.equal(teacherB.status, 'AVAILABLE');
    assert.equal(teacherB.application, null);

    // Supplemental applications list must be empty for Account B
    assert.equal(resB.body.applications.length, 0);
  });

  await t.test('Journey 9: Customer home preferences HTTP route exercises transaction rollback on invalid write and clean connection reuse', async () => {
    // 1. Invalid payload: empty selectedPillars
    const resInvalid = await apiRequest('PUT', '/api/customer/home-preferences', {
      token: tokenA,
      body: { selectedPillars: [], aura: 'blue', nickname: 'Test' }
    });
    assert.equal(resInvalid.status, 400);
    assert.equal(resInvalid.body.code, 'INVALID_HOME_PREFERENCES');

    // Confirm transaction rollback: 0 rows in table
    const checkRow = await pool.query('SELECT * FROM howdi_customer_home_preferences WHERE user_id = $1', [userAId]);
    assert.equal(checkRow.rows.length, 0, 'No preferences row created after invalid payload rollback');

    // 2. Valid payload on reused connection
    const resValid = await apiRequest('PUT', '/api/customer/home-preferences', {
      token: tokenA,
      body: { selectedPillars: ['Connect', 'Shop', 'Spark'], aura: 'mint', nickname: 'CustANick' }
    });
    assert.equal(resValid.status, 200);
    assert.equal(resValid.body.status, 'success');
    assert.deepEqual(resValid.body.preferences.selected_pillars, ['Connect', 'Shop', 'Spark']);
    assert.equal(resValid.body.preferences.aura, 'mint');
    assert.equal(resValid.body.preferences.nickname, 'CustANick');

    // 3. GET preferences retrieves committed preferences
    const resGetA = await apiRequest('GET', '/api/customer/home-preferences', { token: tokenA });
    assert.equal(resGetA.status, 200);
    assert.equal(resGetA.body.configured, true);
    assert.equal(resGetA.body.preferences.nickname, 'CustANick');

    // 4. Account B isolation: Account B query returns unconfigured defaults
    const resGetB = await apiRequest('GET', '/api/customer/home-preferences', { token: tokenB });
    assert.equal(resGetB.status, 200);
    assert.equal(resGetB.body.configured, false);
    assert.equal(resGetB.body.preferences.nickname, 'Ask HOWDI');
  });

  await t.test('Journey 10: Session revocation invalidates token and returns HTTP 401', async () => {
    await pool.query(`UPDATE user_sessions SET is_active = FALSE WHERE user_id = $1`, [userAId]);

    const res = await apiRequest('GET', '/api/my-howdi/roles', { token: tokenA });
    assert.equal(res.status, 401);
    assert.equal(res.body.status, 'error');
  });

  } finally {
    // Guaranteed bounded cleanup even on failure
    try {
      if (workerAppId) {
        await pool.query(`DELETE FROM howdi_v8_refs2 WHERE entity_type = 'WAPP' AND entity_key = $1`, [String(workerAppId)]);
        await pool.query(`DELETE FROM works_worker_applications WHERE id = $1`, [workerAppId]);
      }
      if (convertedWorkerId) {
        await pool.query(`DELETE FROM works_workers WHERE id = $1`, [convertedWorkerId]);
      }
      if (teacherAppId) {
        await pool.query(`DELETE FROM howdi_v8_refs2 WHERE entity_type = 'RAPP' AND entity_key = $1`, [String(teacherAppId)]);
        await pool.query(`DELETE FROM howdi_v8_role_apps WHERE id = $1`, [teacherAppId]);
      }
      if (userAId || userBId) {
        await pool.query(`DELETE FROM howdi_customer_home_preferences WHERE user_id = ANY($1::bigint[])`, [[userAId, userBId].filter(Boolean)]);
        await pool.query(`DELETE FROM howdi_connect_profiles WHERE user_id = ANY($1::bigint[])`, [[userAId, userBId].filter(Boolean)]);
        await pool.query(`DELETE FROM user_sessions WHERE user_id = ANY($1::bigint[])`, [[userAId, userBId].filter(Boolean)]);
        await pool.query(`DELETE FROM user_roles WHERE user_id = ANY($1::bigint[])`, [[userAId, userBId].filter(Boolean)]);
        await pool.query(`DELETE FROM users WHERE id = ANY($1::bigint[])`, [[userAId, userBId].filter(Boolean)]);
      }
    } catch (cleanupErr) {
      console.error('[CLEANUP WARNING]', cleanupErr.message);
    }
    await pool.end();
  }
});
