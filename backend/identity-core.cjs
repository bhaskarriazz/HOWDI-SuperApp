'use strict';
// HOWDI shared identity foundation (founder batch 24 Oct 2026, steps A–B).
//   ONE HUMAN IDENTITY (users row + identity_uuid) -> MANY PERSONAS (user_personas) -> MANY ORGANISATION MEMBERSHIPS (howdi_org)
//   -> MANY CONTEXT-SCOPED ROLES (org role bundles; platform user_roles) -> ONE AUDITABLE ACCOUNT (identity_audit).
// This module adds no new identity table. It gives every domain one view of the person and one way to add a persona,
// and it detects duplicate humans WITHOUT merging them (a link request is recorded for review; nothing is merged here).
//
// Routes (customer session):
//   GET  /api/me/identity                 one identity view: account, personas, platform capabilities, organisation memberships, domain profiles
//   GET  /api/me/identity/personas        the persona catalogue (account-creation matrix for individuals) and the person's state in each
//   POST /api/me/identity/personas        { persona }  add a persona to THIS identity (never a new identity; never a grant by itself)
//   POST /api/me/identity/duplicates/check { phone?, email? }  does another HOWDI identity hold this phone/e-mail? (own values only)
//   POST /api/me/identity/link-requests   { phone|email, note? }  ask for two identities to be reviewed for linking (no merge)
//   GET  /api/me/identity/link-requests
const { PERSONAS: BASE_PERSONAS, RULES: BASE_RULES } = require('./onboarding-personas.cjs');

// Individual account-creation matrix. `next` = the domain flow that gives the persona its capability (never the persona itself).
// Every entry is a persona of the SAME identity; none creates a separate account or identity table.
const PERSONA_CATALOGUE = {
  PERSONAL:     { label: 'Personal',            flow: 'none',                 capability: 'CUSTOMER (base)',                   next: null },
  STUDENT:      { label: 'Student / Learner',   flow: 'none',                 capability: 'LEARNER',                           next: null },
  GUARDIAN:     { label: 'Parent / Guardian',   flow: 'guardian_link',        capability: 'per learner (relationship)',        next: '/api/v8/school/guardian or organisation invitation (kind guardian)' },
  TEACHER:      { label: 'Teacher',             flow: 'teacher_application',  capability: 'TEACHER after review; org membership via invitation', next: '/api/v8/roles/teacher/application' },
  CREATOR:      { label: 'Creator',             flow: 'instant_profile',      capability: 'CREATOR',                           next: '/api/my-howdi/roles/CREATOR/activate' },
  KISAN:        { label: 'Kisan',               flow: 'profile',              capability: 'CUSTOMER (base) + kisan profile',   next: '/api/kisan/profile' },
  WORKER:       { label: 'Worker',              flow: 'worker_application',   capability: 'WORKER after review',               next: '/api/v8/works/application' },
  SELLER:       { label: 'Seller / Vendor',     flow: 'vendor_application',   capability: 'VENDOR after review',               next: '/api/vendors/applications' },
  RIDER:        { label: 'Rider',               flow: 'rider_application',    capability: 'approved ride application (preview)', next: '/api/v8/rides/application' },
  EMPLOYEE:     { label: 'Employee',            flow: 'organisation_invite',  capability: 'organisation membership (employee bundle)', next: 'accept an organisation invitation' },
  PROFESSIONAL: { label: 'Professional',         flow: 'professional_profile', capability: 'professional profile only; regulated permissions require separate eligibility checks', next: '/api/connect/profile/me' },
  ORGANISATION: { label: 'Organisation owner',  flow: 'organisation_application', capability: 'owner membership after approval', next: '/api/v8/org/applications' },
};
const PERSONAS = Object.keys(PERSONA_CATALOGUE);
// Add Role personas extend the initial selector's rules here; Professional is PROFILE_CREATED and grants nothing.
const RULES = { ...BASE_RULES, PROFESSIONAL: { status: 'PROFILE_CREATED', grants: null } };
for (const p of PERSONAS) if (!RULES[p]) throw new Error(`persona ${p} has no onboarding rule`);
for (const p of BASE_PERSONAS) if (!PERSONA_CATALOGUE[p]) throw new Error(`persona ${p} missing from the catalogue`);
// Staff-type personas (Manager, Finance staff, Support staff) are NOT customer personas: they are organisation memberships (role bundles)
// or HOWDI staff accounts (admin-staff), so they never appear in this catalogue.

async function ensureSchema(pool) {
  // Widen the persona CHECK on the existing table (no new table): the same identity gains the new personas.
  await pool.query(`ALTER TABLE user_personas DROP CONSTRAINT IF EXISTS user_personas_persona_check`);
  await pool.query(`ALTER TABLE user_personas ADD CONSTRAINT user_personas_persona_check CHECK (persona IN (${PERSONAS.map((p) => `'${p}'`).join(',')}))`);
  await pool.query(`CREATE TABLE IF NOT EXISTS identity_audit (
    id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id), action VARCHAR(40) NOT NULL,
    actor VARCHAR(80) NOT NULL, detail JSONB NOT NULL DEFAULT '{}'::jsonb, at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE INDEX IF NOT EXISTS identity_audit_user ON identity_audit (user_id, id)`);
  await pool.query(`CREATE OR REPLACE FUNCTION identity_audit_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'identity_audit is append-only'; END $$`);
  await pool.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'identity_audit_no_change') THEN
    CREATE TRIGGER identity_audit_no_change BEFORE UPDATE OR DELETE ON identity_audit FOR EACH ROW EXECUTE FUNCTION identity_audit_immutable(); END IF; END $$`);
  // Duplicate-identity link requests: recorded for a reviewed, audited decision. NOTHING here merges, moves or deletes identities.
  await pool.query(`CREATE TABLE IF NOT EXISTS identity_link_requests (
    id BIGSERIAL PRIMARY KEY, public_code VARCHAR(16) NOT NULL UNIQUE, requested_by_user_id BIGINT NOT NULL REFERENCES users(id),
    other_user_id BIGINT NOT NULL REFERENCES users(id), matched_on VARCHAR(10) NOT NULL CHECK (matched_on IN ('phone','email')),
    note VARCHAR(300), status VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','withdrawn')),
    decided_by VARCHAR(80), decided_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), CHECK (requested_by_user_id <> other_user_id))`);
}

const { safeErrorCode } = require('./audit-write-contract.cjs');
const writeIdentityAudit = (db, userId, action, actor, detail = {}) => db.query(
  `INSERT INTO identity_audit (user_id, action, actor, detail) VALUES ($1, $2, $3, $4::jsonb)`,
  [userId, action, actor, JSON.stringify(detail)]
);
const genericAuditUnavailable = () => ({ status: 'error', code: 'IDENTITY_AUDIT_UNAVAILABLE', message: 'Identity verification is temporarily unavailable.' });

class IdentityOperationError extends Error {
  constructor(stage, cause) {
    super('Identity operation failed');
    this.name = 'IdentityOperationError';
    this.auditStage = stage;
    this.cause = cause;
  }
}

function reportIdentityFailure(stage, error, logger = console) {
  const allowedStages = new Set(['lookup', 'audit_write', 'transaction_begin', 'transaction_sql', 'transaction_commit', 'transaction_rollback', 'client']);
  const safeStage = allowedStages.has(stage) ? stage : 'transaction_sql';
  const category = safeErrorCode(error);
  try {
    if (logger && typeof logger.error === 'function') logger.error(`[identity-audit-failed] ${safeStage}`, category);
  } catch (_) {
    // Diagnostics are best effort and cannot alter the generic response contract.
  }
  return { stage: safeStage, category };
}
// Only this explicit SQLSTATE allowlist is considered safe to return to the
// reusable pool after a successful rollback. Unknown/codeless driver errors
// are treated as connection-fatal and the client is destroyed conservatively.
const ROLLBACK_SAFE_CODES = new Set(['23502', '23503', '23505', '40001', '40P01', '42501', '42P01', '42703', '55P03', '57014']);
const CONNECTION_FATAL_CODES = new Set(['08000', '08001', '08003', '08004', '08006', '08P01', '57P01', '57P03', 'ECONNRESET', 'ECONNREFUSED', 'EPIPE']);
const connectionFatal = (error) => {
  const code = error && typeof error.code === 'string' ? error.code : '';
  return !code || CONNECTION_FATAL_CODES.has(code) || !ROLLBACK_SAFE_CODES.has(code);
};

async function createLinkRequest(pool, { userId, otherUserId, matchedOn, note, actor }) {
  let client = null;
  let begun = false;
  let commitAttempted = false;
  let destroyClient = false;
  try {
    try { client = await pool.connect(); } catch (error) { throw new IdentityOperationError('client', error); }
    try { await client.query('BEGIN'); begun = true; } catch (error) { destroyClient = connectionFatal(error); throw new IdentityOperationError('transaction_begin', error); }
    // Serialize requests from this identity so the existing pending-request
    // replay behavior remains deterministic under concurrent submissions.
    let open;
    try {
      await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
      open = (await client.query(`SELECT public_code FROM identity_link_requests WHERE requested_by_user_id = $1 AND other_user_id = $2 AND status = 'pending' FOR UPDATE`, [userId, otherUserId])).rows[0];
    } catch (error) { destroyClient = connectionFatal(error); throw new IdentityOperationError('transaction_sql', error); }
    if (open) {
      commitAttempted = true;
      try { await client.query('COMMIT'); } catch (error) { destroyClient = true; throw new IdentityOperationError('transaction_commit', error); }
      return { replayed: true, request: open.public_code };
    }
    const code = newCode();
    try {
      await client.query(`INSERT INTO identity_link_requests (public_code, requested_by_user_id, other_user_id, matched_on, note) VALUES ($1, $2, $3, $4, $5)`, [code, userId, otherUserId, matchedOn, note || null]);
    } catch (error) { destroyClient = connectionFatal(error); throw new IdentityOperationError('transaction_sql', error); }
    // Required audit: the request and its audit row share this transaction.
    try {
      await writeIdentityAudit(client, userId, 'LINK_REQUESTED', actor, { request: code, matched_on: matchedOn });
    } catch (error) { destroyClient = connectionFatal(error); throw new IdentityOperationError('audit_write', error); }
    commitAttempted = true;
    try { await client.query('COMMIT'); } catch (error) { destroyClient = true; throw new IdentityOperationError('transaction_commit', error); }
    return { replayed: false, request: code };
  } catch (error) {
    let failure = error instanceof IdentityOperationError ? error : new IdentityOperationError('transaction_sql', error);
    if (client && begun && !commitAttempted) {
      try { await client.query('ROLLBACK'); }
      catch (rollbackError) { destroyClient = true; failure = new IdentityOperationError('transaction_rollback', rollbackError); }
    }
    failure.destroyClient = destroyClient;
    throw failure;
  } finally {
    if (client) client.release(destroyClient);
  }
}
const newCode = () => 'ILR-' + Array.from({ length: 8 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('');
const exists = async (pool, t) => (await pool.query(`SELECT to_regclass($1) IS NOT NULL AS ok`, [`public.${t}`])).rows[0].ok;

// One identity view. Internal ids never leave the server (handles and public codes only).
async function identityView(pool, userId, { orgPool } = {}) {
  const u = (await pool.query(`SELECT identity_uuid, full_name, phone, email, password_enabled, account_status, is_active, created_at FROM users WHERE id = $1`, [userId])).rows[0];
  if (!u) return null;
  const handle = (await pool.query(`SELECT public_username FROM howdi_connect_profiles WHERE user_id = $1`, [userId]).catch(() => ({ rows: [] }))).rows[0]?.public_username || null;
  const ob = (await pool.query(`SELECT primary_persona, state FROM user_onboarding WHERE user_id = $1`, [userId])).rows[0];
  const personas = (await pool.query(`SELECT persona, status, created_at FROM user_personas WHERE user_id = $1 ORDER BY persona`, [userId])).rows;
  const roles = (await pool.query(`SELECT r.code, COALESCE(ur.role_status, 'ACTIVE') AS status FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1 ORDER BY r.code`, [userId])).rows;
  const profiles = {};
  const probe = async (key, t, sql, params) => { if (await exists(pool, t)) { const r = (await pool.query(sql, params).catch(() => ({ rows: [] }))).rows[0]; if (r) profiles[key] = r; } };
  await probe('professional', 'howdi_connect_profiles', `SELECT public_username, profile_type, professional_category, profession_title, organization_name, education_focus, expertise, interests, portfolio_url, professional_mode,
    (SELECT COUNT(*)::int FROM howdi_community_posts p WHERE p.user_id = $1 AND p.post_type = 'ARTICLE' AND p.post_status = 'PUBLISHED') AS published_articles,
    (SELECT CASE WHEN v.status = 'VERIFIED' AND v.credential_expires_at IS NOT NULL AND v.credential_expires_at < CURRENT_DATE THEN 'EXPIRED' ELSE v.status END
      FROM howdi_connect_profile_verification_requests v WHERE v.user_id = $1 ORDER BY v.id DESC LIMIT 1) AS latest_credential_status
    FROM howdi_connect_profiles WHERE user_id = $1 AND profile_type = 'PROFESSIONAL'`, [userId]);
  await probe('kisan', 'kisan_profiles', `SELECT 'present' AS state FROM kisan_profiles WHERE user_id = $1`, [userId]);
  await probe('teacher', 'learning_teacher_profiles', `SELECT application_status AS state FROM learning_teacher_profiles WHERE user_id = $1`, [userId]);
  await probe('vendor', 'howdi_vendor_applications', `SELECT status AS state FROM howdi_vendor_applications WHERE user_id = $1 ORDER BY id DESC LIMIT 1`, [userId]);
  await probe('worker', 'works_workers', `SELECT account_status AS state FROM works_workers WHERE user_id = $1`, [userId]);
  await probe('rider', 'howdi_ride_applications', `SELECT state FROM howdi_ride_applications WHERE user_id = $1 ORDER BY id DESC LIMIT 1`, [userId]);
  let memberships = [];
  if (orgPool) {
    // read under the person's own RLS scope (user scope) through the kernel's scoped runner
    const orgDb = require('./org/org-db.cjs').createOrgDb(orgPool);
    memberships = await orgDb.asUser(String(userId), async (q) => (await q.query(
      `SELECT t.public_code AS organisation, t.display_name AS name, t.kind, t.status AS organisation_status, b.code AS role, b.label AS role_label, m.status
       FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id
       WHERE m.user_id = $1 AND m.status <> 'ended' ORDER BY t.display_name, b.code`, [String(userId)])).rows).catch(() => []);
  }
  return {
    identity: { ref: String(u.identity_uuid || '').slice(0, 8) || null, name: u.full_name, handle, phone_masked: u.phone ? '••••••' + String(u.phone).slice(-4) : null,
      email_masked: u.email ? u.email.replace(/^(.).*(@.*)$/, '$1•••$2') : null, password_enabled: u.password_enabled !== false, account_status: u.account_status, since: new Date(u.created_at).toISOString() },
    onboarding: { primary_persona: ob?.primary_persona || null, state: ob?.state || 'NOT_STARTED' },
    personas: personas.map((p) => ({ persona: p.persona, status: p.status, since: new Date(p.created_at).toISOString(), ...PERSONA_CATALOGUE[p.persona] })),
    capabilities: roles,
    memberships,
    profiles,
  };
}

async function addPersona(pool, userId, persona, actor) {
  if (!PERSONAS.includes(persona)) return { error: [400, 'UNKNOWN_PERSONA', 'Choose one of the listed personas.'] };
  const rule = RULES[persona];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Share the same per-account serialization point as primary-persona selection.
    // This prevents concurrent add/select operations from racing first-time onboarding rows.
    await client.query(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [userId]);
    const r = await client.query(`INSERT INTO user_personas (user_id, persona, status) VALUES ($1, $2, $3) ON CONFLICT (user_id, persona) DO NOTHING RETURNING id`, [userId, persona, rule.status]);
    if (persona === 'PROFESSIONAL') await client.query(`INSERT INTO howdi_connect_profiles (user_id, profile_type, professional_mode) VALUES ($1, 'PROFESSIONAL', TRUE)
      ON CONFLICT (user_id) DO UPDATE SET profile_type = 'PROFESSIONAL', professional_mode = TRUE, updated_at = NOW()`, [userId]);
    if (persona === 'KISAN') await client.query(`INSERT INTO kisan_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`, [userId]);
    await client.query(`INSERT INTO user_onboarding (user_id, primary_persona, state) VALUES ($1, NULL, 'IN_PROGRESS') ON CONFLICT (user_id) DO NOTHING`, [userId]);
    await client.query(
      `INSERT INTO identity_audit (user_id, action, actor, detail) VALUES ($1, $2, $3, $4::jsonb)`,
      [userId, r.rowCount ? 'PERSONA_ADDED' : 'PERSONA_ALREADY_PRESENT', String(actor).slice(0, 80), JSON.stringify({ persona, persona_status: rule.status })]);
    await client.query('COMMIT');
    return { added: r.rowCount > 0, persona, persona_status: rule.status, next: PERSONA_CATALOGUE[persona].next };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

// Duplicate detection: is the given phone / e-mail held by a DIFFERENT identity? Only the signed-in person's own values are
// checked (never a lookup service): the value must equal one of their own account values or a value they are adding.
async function findDuplicate(pool, userId, { phone, email }) {
  const out = { phone: null, email: null };
  if (phone) { const p = String(phone).replace(/\D/g, '').slice(-10); if (/^\d{10}$/.test(p)) { const r = (await pool.query(`SELECT id FROM users WHERE phone = $1 AND id <> $2`, [p, userId])).rows[0]; out.phone = r ? { duplicate: true, other: String(r.id) } : { duplicate: false }; } }
  if (email) { const e = String(email).trim().toLowerCase(); if (/^[^@\s]+@[^@\s]+$/.test(e)) { const r = (await pool.query(`SELECT id FROM users WHERE lower(email) = $1 AND id <> $2`, [e, userId])).rows[0]; out.email = r ? { duplicate: true, other: String(r.id) } : { duplicate: false }; } }
  return out;
}

async function handle(req, res, pathname, deps) {
  if (!pathname.startsWith('/api/me/identity')) return false;
  const { pool, sendJSON, getBody, requireSelf, orgPool } = deps;
  const send = (code, body) => { sendJSON(res, code, body); return true; };
  const userId = await requireSelf(req, res); if (userId === null) return true;
  const actor = `user:${String(userId).slice(-4).padStart(4, '*')}`;
  if (req.method === 'GET' && pathname === '/api/me/identity') { const v = await identityView(pool, userId, { orgPool }); return v ? send(200, { status: 'success', ...v }) : send(404, { status: 'error', message: 'Account not found.' }); }
  if (req.method === 'GET' && pathname === '/api/me/identity/personas') {
    const mine = new Map((await pool.query(`SELECT persona, status FROM user_personas WHERE user_id = $1`, [userId])).rows.map((r) => [r.persona, r.status]));
    return send(200, { status: 'success', personas: PERSONAS.map((p) => ({ persona: p, ...PERSONA_CATALOGUE[p], mine: mine.get(p) || null, on_select: RULES[p].status, grants_on_select: RULES[p].grants && p === 'PERSONAL' ? 'CUSTOMER (base)' : null })) });
  }
  if (req.method === 'POST' && pathname === '/api/me/identity/personas') {
    const body = (await getBody(req)) || {};
    const r = await addPersona(pool, userId, String(body.persona || '').toUpperCase(), actor);
    if (r.error) return send(r.error[0], { status: 'error', code: r.error[1], message: r.error[2] });
    return send(200, { status: 'success', ...r });
  }
  if (req.method === 'POST' && pathname === '/api/me/identity/duplicates/check') {
    const body = (await getBody(req)) || {};
    let d;
    try { d = await findDuplicate(pool, userId, body); }
    catch (error) { reportIdentityFailure('lookup', error); return send(503, genericAuditUnavailable()); }
    try {
      await writeIdentityAudit(pool, userId, 'DUPLICATE_CHECK', actor, { phone: !!d.phone, email: !!d.email, found: !!((d.phone && d.phone.duplicate) || (d.email && d.email.duplicate)) });
    } catch (error) {
      reportIdentityFailure('audit_write', error);
      // Do not disclose whether a matching account was found when required audit fails.
      return send(503, genericAuditUnavailable());
    }
    // The other account's id never leaves the server; only whether a duplicate exists.
    return send(200, { status: 'success', phone: d.phone ? { duplicate: d.phone.duplicate } : null, email: d.email ? { duplicate: d.email.duplicate } : null, note: 'Identities are never merged automatically. Ask for a review with a link request.' });
  }
  if (req.method === 'POST' && pathname === '/api/me/identity/link-requests') {
    const body = (await getBody(req)) || {};
    let d;
    try { d = await findDuplicate(pool, userId, body); }
    catch (error) { reportIdentityFailure('lookup', error); return send(503, genericAuditUnavailable()); }
    const hit = d.phone && d.phone.duplicate ? ['phone', d.phone.other] : d.email && d.email.duplicate ? ['email', d.email.other] : null;
    if (!hit) return send(404, { status: 'error', code: 'NO_DUPLICATE', message: 'No other HOWDI account holds that phone or e-mail.' });
    try {
      const result = await createLinkRequest(pool, { userId, otherUserId: hit[1], matchedOn: hit[0], note: String(body.note || '').slice(0, 300), actor });
      if (result.replayed) return send(200, { status: 'success', request: result.request, state: 'pending', replayed: true });
      return send(201, { status: 'success', request: result.request, state: 'pending', note: 'A reviewer will check both accounts. Nothing is merged or moved until then.' });
    } catch (error) {
      reportIdentityFailure(error.auditStage || 'transaction_sql', error.cause || error);
      return send(503, genericAuditUnavailable());
    }
  }
  if (req.method === 'GET' && pathname === '/api/me/identity/link-requests') {
    const rows = (await pool.query(`SELECT public_code, matched_on, status, created_at, decided_at FROM identity_link_requests WHERE requested_by_user_id = $1 ORDER BY id DESC LIMIT 20`, [userId])).rows;
    return send(200, { status: 'success', requests: rows.map((r) => ({ request: r.public_code, matched_on: r.matched_on, state: r.status, created_at: new Date(r.created_at).toISOString(), decided_at: r.decided_at ? new Date(r.decided_at).toISOString() : null })) });
  }
  return send(404, { status: 'error', message: 'Not found.' });
}

module.exports = { ensureSchema, handle, identityView, addPersona, findDuplicate, createLinkRequest, writeIdentityAudit, reportIdentityFailure, PERSONAS, PERSONA_CATALOGUE, RULES };
