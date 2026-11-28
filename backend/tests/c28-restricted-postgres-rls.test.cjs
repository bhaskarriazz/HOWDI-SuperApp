// backend/tests/c28-restricted-postgres-rls.test.cjs
// Verification of restricted-PostgreSQL runtime role, transaction safety, and RLS isolation for Issue #142.

const assert = require('node:assert/strict');
const test = require('node:test');
const { Pool } = require('pg');

// Fail-closed environment guard: explicit restricted runtime URL, disposable owner URL, and database-owner approval required
const RESTRICTED_PG_URL = process.env.HOWDI_RESTRICTED_TEST_DB_URL || process.env.RESTRICTED_DATABASE_URL;
const OWNER_PG_URL = process.env.HOWDI_DISPOSABLE_TEST_DB_URL || process.env.DATABASE_URL;
const DB_OWNER_APPROVED = process.env.HOWDI_DISPOSABLE_DB_APPROVED === '1' || process.env.HOWDI_DISPOSABLE_DB_APPROVED === 'true';

if (!DB_OWNER_APPROVED) {
  console.error('\n[FATAL] Missing explicit database-owner approval:');
  console.error('  HOWDI_DISPOSABLE_DB_APPROVED=1 must be explicitly set by the authorized database owner.');
  console.error('FAIL-CLOSED: Database-name pattern matching alone is prohibited. Explicit owner approval is required.');
  process.exit(1);
}

if (!RESTRICTED_PG_URL || !OWNER_PG_URL) {
  console.error('\n[FATAL] Missing required environment variables:');
  console.error('  - HOWDI_RESTRICTED_TEST_DB_URL (or RESTRICTED_DATABASE_URL)');
  console.error('  - HOWDI_DISPOSABLE_TEST_DB_URL (or DATABASE_URL)');
  console.error('FAIL-CLOSED: Automatic privileged database fallbacks are removed. Both URLs must be explicitly provided.');
  process.exit(1);
}

for (const [name, urlStr] of [['RESTRICTED_DATABASE_URL', RESTRICTED_PG_URL], ['DATABASE_URL', OWNER_PG_URL]]) {
  try {
    const parsed = new URL(urlStr);
    const dbName = parsed.pathname.replace(/^\//, '');
    const isIsolated = /(_preview|_sandbox|_disposable|_test)/i.test(dbName);
    if (!isIsolated) {
      console.error(`\n[FATAL] ${name} database "${dbName}" is not an authorized isolated test database.`);
      console.error('FAIL-CLOSED: Database name must match isolated patterns (_preview, _sandbox, _disposable, or _test).');
      process.exit(1);
    }
  } catch (err) {
    console.error(`\n[FATAL] Failed to parse ${name}: ${err.message}`);
    process.exit(1);
  }
}

const restrictedPool = new Pool({ connectionString: RESTRICTED_PG_URL });
const ownerPool = new Pool({ connectionString: OWNER_PG_URL });

test('Issue #142: Restricted PostgreSQL RLS enforcement, transaction rollback and Account A/B isolation', async (t) => {
  let userAId;
  let userBId;
  const runId = `rls_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const emailA = `${runId}_a@test.howdi.in`;
  const emailB = `${runId}_b@test.howdi.in`;

  try {
    await t.test('Setup: create valid test customer records in users table', async () => {
      const resA = await ownerPool.query(`
        INSERT INTO users (full_name, email, phone, role, is_active, account_status, password_hash, password_enabled)
        VALUES ('RLS Test A', $1, '+919999800001', 'customer', TRUE, 'ACTIVE', '$2a$10$abcdefghijklmnopqrstuvwxyz0123456789', TRUE)
        RETURNING id
      `, [emailA]);
      userAId = String(resA.rows[0].id);

      const resB = await ownerPool.query(`
        INSERT INTO users (full_name, email, phone, role, is_active, account_status, password_hash, password_enabled)
        VALUES ('RLS Test B', $1, '+919999800002', 'customer', TRUE, 'ACTIVE', '$2a$10$abcdefghijklmnopqrstuvwxyz0123456789', TRUE)
        RETURNING id
      `, [emailB]);
      userBId = String(resB.rows[0].id);

      assert.ok(userAId && userBId, 'Test users A and B created');
    });

  await t.test('Attestation 1: Connected role is restricted runtime role with zero elevated privileges', async () => {
    const res = await restrictedPool.query(`
      SELECT 
        current_user,
        session_user,
        r.rolsuper,
        r.rolbypassrls,
        r.rolcreaterole,
        r.rolcreatedb,
        (SELECT pg_get_userbyid(d.datdba) FROM pg_database d WHERE d.datname = current_database()) AS database_owner,
        (SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'howdi_customer_home_preferences') AS table_owner
      FROM pg_roles r
      WHERE r.rolname = current_user
    `);

    const row = res.rows[0];
    assert.equal(row.current_user, 'howdi_local_runtime', 'current_user is howdi_local_runtime');
    assert.equal(row.session_user, 'howdi_local_runtime', 'session_user is howdi_local_runtime');
    assert.equal(row.rolsuper, false, 'rolsuper is false');
    assert.equal(row.rolbypassrls, false, 'rolbypassrls is false');
    assert.equal(row.rolcreaterole, false, 'rolcreaterole is false');
    assert.equal(row.rolcreatedb, false, 'rolcreatedb is false');
    assert.notEqual(row.current_user, row.database_owner, 'Runtime role is not database owner');
    assert.notEqual(row.current_user, row.table_owner, 'Runtime role is not table owner');
    assert.equal(row.table_owner, 'howdi_local_owner', 'Table owner is howdi_local_owner');
  });

  await t.test('Attestation 2: Table has RLS and FORCE RLS enabled with session-scoped policy', async () => {
    const res = await restrictedPool.query(`
      SELECT 
        c.relname,
        c.relrowsecurity,
        c.relforcerowsecurity,
        p.polname,
        pg_get_expr(p.polqual, p.polrelid) AS qual,
        pg_get_expr(p.polwithcheck, p.polrelid) AS with_check
      FROM pg_class c
      JOIN pg_policy p ON p.polrelid = c.oid
      WHERE c.relnamespace = 'public'::regnamespace
        AND c.relname = 'howdi_customer_home_preferences'
    `);

    assert.ok(res.rows.length >= 1, 'Policy exists on howdi_customer_home_preferences');
    const row = res.rows[0];
    assert.equal(row.relrowsecurity, true, 'relrowsecurity is TRUE');
    assert.equal(row.relforcerowsecurity, true, 'relforcerowsecurity is TRUE (FORCE RLS)');
    assert.ok(row.qual.includes('howdi.customer_user_id'), 'Policy enforces howdi.customer_user_id qual');
    assert.ok(row.with_check.includes('howdi.customer_user_id'), 'Policy enforces howdi.customer_user_id with_check');
  });

  await t.test('RLS Gate 1: Unscoped queries return zero rows under restricted role', async () => {
    const client = await restrictedPool.connect();
    try {
      // With no session variable set, RLS evaluates NULLIF to NULL, matching zero rows
      const res = await client.query('SELECT * FROM howdi_customer_home_preferences');
      assert.equal(res.rows.length, 0, 'Unscoped query returns zero rows');
    } finally {
      client.release();
    }
  });

  await t.test('RLS Gate 2: Account A can insert and read its own scoped preferences', async () => {
    const client = await restrictedPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('howdi.customer_user_id', $1, true)`, [userAId]);

      await client.query(`
        INSERT INTO howdi_customer_home_preferences (user_id, selected_pillars, aura, nickname, updated_at)
        VALUES ($1, ARRAY['Connect', 'Shop'], 'blue', 'NickA', NOW())
        ON CONFLICT (user_id) DO UPDATE SET selected_pillars = ARRAY['Connect', 'Shop']
      `, [userAId]);

      const res = await client.query('SELECT user_id, selected_pillars, aura, nickname FROM howdi_customer_home_preferences WHERE user_id = $1', [userAId]);
      assert.equal(res.rows.length, 1);
      assert.equal(res.rows[0].user_id, userAId);
      assert.deepEqual(res.rows[0].selected_pillars, ['Connect', 'Shop']);
      assert.equal(res.rows[0].aura, 'blue');
      assert.equal(res.rows[0].nickname, 'NickA');
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });

  await t.test('RLS Gate 3: Account B cannot read Account A preferences (Cross-tenant leak prevention)', async () => {
    const client = await restrictedPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('howdi.customer_user_id', $1, true)`, [userBId]);

      // Attempt to query Account A while scoped to Account B
      const queryA = await client.query('SELECT * FROM howdi_customer_home_preferences WHERE user_id = $1', [userAId]);
      assert.equal(queryA.rows.length, 0, 'Account B cannot see Account A rows by explicit filter');

      // Table scan while scoped to Account B
      const scanAll = await client.query('SELECT * FROM howdi_customer_home_preferences');
      assert.equal(scanAll.rows.length, 0, 'Account B scan returns 0 rows when Account B has no preferences');

      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });

  await t.test('RLS Gate 4: Account B cannot write into Account A row (Write RLS violation check)', async () => {
    const client = await restrictedPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('howdi.customer_user_id', $1, true)`, [userBId]);

      let errorCaught = null;
      try {
        await client.query(`
          INSERT INTO howdi_customer_home_preferences (user_id, selected_pillars, aura, nickname, updated_at)
          VALUES ($1, ARRAY['Connect'], 'blue', 'EvilNick', NOW())
        `, [userAId]);
      } catch (err) {
        errorCaught = err;
      }

      assert.ok(errorCaught, 'Write to Account A while scoped to Account B must throw');
      assert.equal(errorCaught.code, '42501', 'Error code 42501 (insufficient_privilege / RLS policy violation)');
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  await t.test('Transaction Gate 5: Invalid write rolls back cleanly and pool client is safely reusable for Account B', async () => {
    const client = await restrictedPool.connect();
    try {
      // 1. Start transaction as Account A
      await client.query('BEGIN');
      await client.query(`SELECT set_config('howdi.customer_user_id', $1, true)`, [userAId]);

      // 2. Execute invalid SQL syntax / constraint error
      let errThrown = false;
      try {
        await client.query('SELECT invalid_column_error_simulation FROM howdi_customer_home_preferences');
      } catch (e) {
        errThrown = true;
      }
      assert.equal(errThrown, true, 'Error simulated inside transaction');

      // 3. Rollback
      await client.query('ROLLBACK');

      // 4. Verify transaction state is back to idle
      const txCheck = await client.query('SELECT pg_current_xact_id_if_assigned()');
      assert.equal(txCheck.rows[0].pg_current_xact_id_if_assigned, null, 'Transaction is idle');

      // 5. Reuse SAME client for Account B
      await client.query('BEGIN');
      await client.query(`SELECT set_config('howdi.customer_user_id', $1, true)`, [userBId]);

      await client.query(`
        INSERT INTO howdi_customer_home_preferences (user_id, selected_pillars, aura, nickname, updated_at)
        VALUES ($1, ARRAY['Spark', 'Work'], 'mint', 'NickB', NOW())
      `, [userBId]);

      const resB = await client.query('SELECT user_id, selected_pillars, aura, nickname FROM howdi_customer_home_preferences WHERE user_id = $1', [userBId]);
      assert.equal(resB.rows.length, 1);
      assert.equal(resB.rows[0].user_id, userBId);
      assert.deepEqual(resB.rows[0].selected_pillars, ['Spark', 'Work']);
      assert.equal(resB.rows[0].aura, 'mint');
      assert.equal(resB.rows[0].nickname, 'NickB');

      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });

  } finally {
    // Guaranteed bounded cleanup even on failure
    try {
      if (userAId || userBId) {
        await ownerPool.query(`DELETE FROM howdi_customer_home_preferences WHERE user_id = ANY($1::bigint[])`, [[userAId, userBId].filter(Boolean)]);
        await ownerPool.query(`DELETE FROM users WHERE id = ANY($1::bigint[])`, [[userAId, userBId].filter(Boolean)]);
      }
    } catch (cleanupErr) {
      console.error('[CLEANUP WARNING]', cleanupErr.message);
    }
    await restrictedPool.end();
    await ownerPool.end();
  }
});
