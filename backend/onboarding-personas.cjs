// Onboarding persona state, kept SEPARATE from authorisation.
//   user_personas   : what the person chose and where its application stands (never a grant).
//   user_onboarding : which persona is primary and whether onboarding is complete.
//   user_roles      : the only place a capability is granted (existing table, unchanged rules).
// Selecting a persona never grants a privileged capability. Only the rules below with grants != null grant anything,
// and only capabilities that need no verification (CUSTOMER at account creation, LEARNER for students).
'use strict';

// Initial role-selection list; identity-core.cjs widens the same identity table for Add Role personas, including PROFESSIONAL.
const PERSONAS = ['PERSONAL', 'SELLER', 'WORKER', 'TEACHER', 'STUDENT', 'KISAN', 'ORGANISATION', 'GUARDIAN', 'CREATOR', 'RIDER', 'EMPLOYEE'];

// Capability codes that may be represented in Customer identity/onboarding DTOs.
// Platform staff authority uses howdi_staff + grants, never these customer responses.
const PUBLIC_CAPABILITY_CODES = Object.freeze([
  'CUSTOMER', 'CREATOR', 'VENDOR', 'WORKER', 'LEARNER', 'TEACHER', 'INSTITUTE', 'STARTUP',
]);

// status: ACTIVE (no verification needed) | PENDING_VERIFICATION (application awaiting checks) |
//         PROFILE_CREATED (domain profile, no protected capability) | DRAFT (organisation registration not built yet)
const RULES = {
  PERSONAL:     { status: 'ACTIVE',               grants: 'CUSTOMER' },
  STUDENT:      { status: 'ACTIVE',               grants: 'LEARNER' },
  WORKER:       { status: 'PENDING_VERIFICATION', grants: null },
  SELLER:       { status: 'PENDING_VERIFICATION', grants: null },
  TEACHER:      { status: 'PENDING_VERIFICATION', grants: null },
  KISAN:        { status: 'PROFILE_CREATED',       grants: null },
  ORGANISATION: { status: 'DRAFT',                grants: null },
  GUARDIAN:     { status: 'PROFILE_CREATED',       grants: null }, // capability comes from an approved guardian relationship, never the persona
  CREATOR:      { status: 'PROFILE_CREATED',       grants: null }, // CREATOR is activated through Role Center (instant, no verification)
  RIDER:        { status: 'PENDING_VERIFICATION', grants: null }, // driver + vehicle verification (rides application)
  EMPLOYEE:     { status: 'PROFILE_CREATED',       grants: null }, // an organisation membership, never a global role
};

async function ensureSchema(pool) {
  // Passwordless accounts: password_hash may be NULL only when password_enabled is FALSE.
  await pool.query(`ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_enabled BOOLEAN NOT NULL DEFAULT TRUE`);
  await pool.query(`
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_passwordless_consistent;
    ALTER TABLE users ADD CONSTRAINT users_passwordless_consistent CHECK (password_hash IS NOT NULL OR password_enabled = FALSE);
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_onboarding (
      user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      primary_persona VARCHAR(30),
      state VARCHAR(30) NOT NULL DEFAULT 'IN_PROGRESS',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_personas (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      persona VARCHAR(30) NOT NULL CHECK (persona IN ('PERSONAL','SELLER','WORKER','TEACHER','STUDENT','KISAN','ORGANISATION','GUARDIAN','CREATOR','RIDER','EMPLOYEE')),
      status VARCHAR(30) NOT NULL CHECK (status IN ('ACTIVE','PENDING_VERIFICATION','PROFILE_CREATED','DRAFT')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, persona)
    )`);
  // Records which user_roles rows were added BY a persona grant, so a change of primary persona revokes exactly those.
  // Base grants (CUSTOMER from signup) are never recorded here, so they are never revoked.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_persona_grants (
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_id BIGINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      persona VARCHAR(30) NOT NULL,
      granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, role_id)
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS kisan_profiles (
      user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      language_code VARCHAR(10),
      location_text TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
}

async function readState(pool, userId) {
  const ob = (await pool.query(`SELECT primary_persona, state FROM user_onboarding WHERE user_id = $1`, [userId])).rows[0];
  const personas = (await pool.query(
    `SELECT persona, status FROM user_personas WHERE user_id = $1 ORDER BY persona`, [userId])).rows;
  const capabilities = (await pool.query(
    `SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1 AND r.code = ANY($2::varchar[])
       AND ur.role_status = 'ACTIVE' AND r.is_active = TRUE ORDER BY r.code`, [userId, PUBLIC_CAPABILITY_CODES])).rows.map((r) => r.code);
  return {
    primary_persona: ob?.primary_persona || null,
    onboarding_state: ob?.state || 'NOT_STARTED',
    personas: personas.map((p) => ({ persona: p.persona, status: p.status })),
    capabilities,
  };
}

async function auditRequired(client, userId, action, actor, detail = {}) {
  await client.query(
    `INSERT INTO identity_audit (user_id, action, actor, detail) VALUES ($1, $2, $3, $4::jsonb)`,
    [userId, action, String(actor).slice(0, 80), JSON.stringify(detail)]);
}

// Returns true when the request was handled.
async function handle(req, res, pathname, deps) {
  const { pool, sendJSON, getBody, requireSelf } = deps;
  const send = (code, body) => { sendJSON(res, code, body); return true; };
  if (req.method === 'GET' && pathname === '/api/onboarding/state') {
    const userId = await requireSelf(req, res);
    if (userId === null) return true;
    return send(200, { status: 'success', state: await readState(pool, userId) });
  }
  if (req.method === 'PUT' && pathname === '/api/onboarding/persona') {
    const userId = await requireSelf(req, res);
    if (userId === null) return true;
    const body = (await getBody(req)) || {};
    // Only `persona` and `primary` are read. Any role, capability or status field in the body is ignored.
    const persona = String(body.persona || '').toUpperCase();
    if (!PERSONAS.includes(persona)) return send(400, { status: 'error', code: 'UNKNOWN_PERSONA', message: 'Choose one of the listed options.' });
    const rule = RULES[persona];
    const actor = `user:${String(userId).slice(-4).padStart(4, '*')}`;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO user_personas (user_id, persona, status) VALUES ($1, $2, $3)
         ON CONFLICT (user_id, persona) DO UPDATE SET status = EXCLUDED.status, updated_at = NOW()`,
        [userId, persona, rule.status]);
      // Grants follow the PRIMARY persona only. Selecting a non-primary persona records it and grants nothing.
      const cur = (await client.query(`SELECT primary_persona FROM user_onboarding WHERE user_id = $1 FOR UPDATE`, [userId])).rows[0];
      const becomesPrimary = body.primary === true || !cur || !cur.primary_persona;
      const previousPrimary = cur?.primary_persona || null;
      if (becomesPrimary) {
        // Revoke only the capabilities that a DIFFERENT persona added. Base grants (CUSTOMER from signup) are not recorded.
        await client.query(
          `DELETE FROM user_roles WHERE user_id = $1 AND role_id IN
             (SELECT role_id FROM user_persona_grants WHERE user_id = $1 AND persona <> $2)`,
          [userId, persona]);
        await client.query(`DELETE FROM user_persona_grants WHERE user_id = $1 AND persona <> $2`, [userId, persona]);
        if (rule.grants) {
          // Grant only for a verification-free role (see RULES). Record only rows this persona actually added.
          const added = await client.query(
            `INSERT INTO user_roles (user_id, role_id, is_primary)
             SELECT $1, r.id, FALSE FROM roles r WHERE r.code = $2 AND r.is_active = TRUE
             ON CONFLICT (user_id, role_id) DO NOTHING RETURNING role_id`,
            [userId, rule.grants]);
          for (const row of added.rows) {
            await client.query(
              `INSERT INTO user_persona_grants (user_id, role_id, persona) VALUES ($1, $2, $3)
               ON CONFLICT (user_id, role_id) DO NOTHING`,
              [userId, row.role_id, persona]);
          }
        }
      }
      if (persona === 'KISAN') {
        await client.query(`INSERT INTO kisan_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`, [userId]);
      }
      await client.query(
        `INSERT INTO user_onboarding (user_id, primary_persona, state)
         VALUES ($1, CASE WHEN $3::boolean THEN $2 ELSE NULL END, 'IN_PROGRESS')
         ON CONFLICT (user_id) DO UPDATE SET
           primary_persona = CASE WHEN $3::boolean THEN EXCLUDED.primary_persona ELSE user_onboarding.primary_persona END,
           updated_at = NOW()`,
        [userId, persona, becomesPrimary]);
      await auditRequired(client, userId, becomesPrimary ? 'PRIMARY_PERSONA_SET' : 'PERSONA_SELECTED', actor, {
        persona,
        persona_status: rule.status,
        previous_primary: previousPrimary,
        primary: becomesPrimary,
        granted_capability: becomesPrimary ? rule.grants : null,
      });
      await client.query('COMMIT');
    } catch (e) {
      try { await client.query('ROLLBACK'); } catch { }
      throw e;
    } finally { client.release(); }
    return send(200, { status: 'success', state: await readState(pool, userId) });
  }
  return false;
}

module.exports = { ensureSchema, handle, readState, PERSONAS, RULES, PUBLIC_CAPABILITY_CODES };
