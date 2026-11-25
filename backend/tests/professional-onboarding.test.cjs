'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PERSONAS: INITIAL_PERSONAS } = require('../onboarding-personas.cjs');
const { PERSONAS, RULES, PERSONA_CATALOGUE, addPersona, identityView } = require('../identity-core.cjs');
const { readState, PUBLIC_CAPABILITY_CODES } = require('../onboarding-personas.cjs');
const { createProfessionalVerification } = require('../connect-professional-verification.cjs');
const { classify } = require('../admin-route-policy.cjs');

test('Professional is an addable profile persona with no automatic role grant', async () => {
  assert.ok(PERSONAS.includes('PROFESSIONAL'));
  assert.equal(INITIAL_PERSONAS.includes('PROFESSIONAL'), false, 'the initial role selection stays unchanged; Professional is an Add Role persona');
  assert.deepEqual(RULES.PROFESSIONAL, { status: 'PROFILE_CREATED', grants: null });
  assert.equal(PERSONA_CATALOGUE.PROFESSIONAL.flow, 'professional_profile');
  assert.match(PERSONA_CATALOGUE.PROFESSIONAL.capability, /profile only/i);
  assert.equal(PERSONA_CATALOGUE.PROFESSIONAL.next, '/api/connect/profile/me');

  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (/INSERT INTO user_personas/.test(sql)) return { rows: [{ id: 7 }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const result = await addPersona({ connect: async () => client }, 42, 'PROFESSIONAL', 'user:****0042');
  assert.equal(result.added, true);
  assert.equal(result.persona_status, 'PROFILE_CREATED');
  assert.equal(result.next, '/api/connect/profile/me');
  assert.equal(calls.some((c) => /INSERT INTO user_roles/.test(c.sql)), false, 'profile selection must not grant a platform role');
  assert.match(calls.find((c) => /INSERT INTO howdi_connect_profiles/.test(c.sql)).sql, /profile_type, professional_mode/);
  assert.equal(calls.find((c) => /INSERT INTO user_personas/.test(c.sql)).params[2], 'PROFILE_CREATED');
  const audit = calls.find((c) => /INSERT INTO identity_audit/.test(c.sql));
  assert.equal(audit.params[1], 'PERSONA_ADDED');
  assert.deepEqual(JSON.parse(audit.params[3]), { persona: 'PROFESSIONAL', persona_status: 'PROFILE_CREATED' });
  assert.equal(calls.at(-1).sql, 'COMMIT');
});

test('shared identity view joins the existing professional profile and published Connect articles', async () => {
  const pool = { query: async (sql) => {
    if (/to_regclass/.test(sql)) return { rows: [{ ok: true }] };
    if (/FROM users WHERE id/.test(sql)) return { rows: [{ identity_uuid: 'abcdef12-3456', full_name: 'Test Professional', phone: null, email: null, password_enabled: true, account_status: 'ACTIVE', is_active: true, created_at: new Date('2026-01-01T00:00:00Z') }] };
    if (/FROM howdi_connect_profiles WHERE user_id = \$1 AND profile_type = 'PROFESSIONAL'/.test(sql)) return { rows: [{ public_username: 'researcher_one', profile_type: 'PROFESSIONAL', professional_category: 'SCIENCE', profession_title: 'Researcher', organization_name: '', education_focus: 'Physics', expertise: 'Optics', interests: 'Photonics', portfolio_url: '', professional_mode: true, published_articles: 3, latest_credential_status: 'PENDING' }] };
    if (/FROM howdi_connect_profiles WHERE user_id/.test(sql)) return { rows: [{ public_username: 'researcher_one' }] };
    return { rows: [] };
  } };
  const view = await identityView(pool, 42);
  assert.equal(view.profiles.professional.public_username, 'researcher_one');
  assert.equal(view.profiles.professional.published_articles, 3);
  assert.equal(view.profiles.professional.latest_credential_status, 'PENDING');
  assert.doesNotMatch(JSON.stringify(view.profiles.professional), /user_id|howdi_id|"id"/);
});

test('customer identity and onboarding capability DTOs exclude internal staff roles', async () => {
  assert.deepEqual(PUBLIC_CAPABILITY_CODES, ['CUSTOMER', 'CREATOR', 'VENDOR', 'WORKER', 'LEARNER', 'TEACHER', 'INSTITUTE', 'STARTUP']);
  const roleRows = [
    { code: 'ADMIN', status: 'ACTIVE' }, { code: 'CUSTOMER_SUPPORT', status: 'ACTIVE' },
    { code: 'CUSTOMER', status: 'ACTIVE' }, { code: 'FINANCE', status: 'ACTIVE' },
    { code: 'TEACHER', status: 'PENDING' },
  ];
  const calls = [];
  const pool = { query: async (sql, params = []) => {
    calls.push({ sql, params });
    if (/FROM users WHERE id/.test(sql)) return { rows: [{ identity_uuid: 'abcdef12-3456', full_name: 'Test', phone: null, email: null, password_enabled: true, account_status: 'ACTIVE', created_at: new Date('2026-01-01T00:00:00Z') }] };
    if (/FROM user_roles ur JOIN roles r/.test(sql)) {
      const allowed = roleRows.filter((r) => params[1].includes(r.code));
      return { rows: /ur\.role_status = 'ACTIVE' AND r\.is_active = TRUE/.test(sql) ? allowed.filter((r) => r.status === 'ACTIVE') : allowed };
    }
    if (/FROM user_onboarding/.test(sql)) return { rows: [{ primary_persona: 'PERSONAL', state: 'COMPLETE' }] };
    if (/FROM user_personas/.test(sql)) return { rows: [] };
    if (/to_regclass/.test(sql)) return { rows: [{ ok: false }] };
    return { rows: [] };
  } };
  const identity = await identityView(pool, 42);
  assert.deepEqual(identity.capabilities, [
    { code: 'CUSTOMER', status: 'ACTIVE' }, { code: 'TEACHER', status: 'PENDING' },
  ]);
  const state = await readState(pool, 42);
  assert.deepEqual(state.capabilities, ['CUSTOMER'], 'pending role rows are applications, not granted capabilities');
  for (const call of calls.filter((x) => /FROM user_roles ur JOIN roles r/.test(x.sql))) {
    assert.match(call.sql, /r\.code = ANY\(\$2::varchar\[\]\)/);
    assert.deepEqual(call.params[1], PUBLIC_CAPABILITY_CODES);
  }
  assert.match(calls.find((x) => /SELECT r\.code FROM user_roles ur JOIN roles r/.test(x.sql)).sql,
    /ur\.role_status = 'ACTIVE' AND r\.is_active = TRUE/);
  assert.doesNotMatch(JSON.stringify(identity), /ADMIN|FINANCE|CUSTOMER_SUPPORT/);
});

function responseHarness() {
  const res = {};
  const service = createProfessionalVerification({
    pool: null,
    sendJSON: (target, status, body) => { target.status = status; target.body = body; },
    getBody: async (req) => req.body,
    getSessionUserFromRequest: async (req) => req.sessionUser || null,
    getReviewerIdentity: async () => ({ userIds: [] }),
  });
  return { res, service };
}

test('Professional credential submission is session-bound, masked and atomically audited', async () => {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (/INSERT INTO howdi_connect_profile_verification_requests/.test(sql)) return { rows: [{ public_code: params[0], verification_type: params[2], status: 'PENDING', created_at: 'now' }] };
      return { rows: [], rowCount: 1 };
    }, release() {},
  };
  const pool = { connect: async () => client };
  const res = {};
  const svc = createProfessionalVerification({ pool, sendJSON: (r, status, body) => { r.status = status; r.body = body; },
    getBody: async (req) => req.body, getSessionUserFromRequest: async (req) => req.sessionUser || null, getReviewerIdentity: async () => ({ userIds: [] }) });
  await svc.handle({ method: 'POST', body: { userId: 999, evidenceText: 'PhD in Science', credentialExpiresAt: '2030-12-31' }, sessionUser: { id: 42 } }, res, '/api/connect/profile-verification');
  assert.equal(res.status, 201);
  assert.equal(res.body.request.status, 'PENDING', 'self-declared evidence is never marked verified');
  assert.match(res.body.request.code, /^PV-[A-F0-9]{16}$/);
  assert.doesNotMatch(JSON.stringify(res.body), /user_id|userId|"id"/);
  const insert = calls.find((c) => /INSERT INTO howdi_connect_profile_verification_requests/.test(c.sql));
  assert.equal(insert.params[1], 42, 'session identity wins over a forged userId');
  assert.equal(insert.params[3], 'PhD in Science');
  assert.equal(calls.some((c) => /INSERT INTO identity_audit/.test(c.sql)), true);
  assert.equal(calls.at(-1).sql, 'COMMIT');

  const beforeExpired = calls.length;
  const expiredRes = {};
  await svc.handle({ method: 'POST', body: { evidenceText: 'Expired credential', credentialExpiresAt: '2020-01-01' }, sessionUser: { id: 42 } }, expiredRes, '/api/connect/profile-verification');
  assert.equal(expiredRes.status, 400);
  assert.equal(calls.length, beforeExpired, 'invalid expired evidence is rejected before database writes');

  const { service: anonService, res: anonRes } = responseHarness();
  await anonService.handle({ method: 'POST', body: { userId: 42, evidenceText: 'claim' } }, anonRes, '/api/connect/profile-verification');
  assert.equal(anonRes.status, 401);
});

function adminClient({ prior, failAudit = false }) {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (/SELECT id,public_code,user_id,verification_type,status,credential_expires_at/.test(sql)) return { rows: prior ? [prior] : [] };
      if (/UPDATE howdi_connect_profile_verification_requests/.test(sql)) return { rows: [{ public_code: prior.public_code, verification_type: prior.verification_type,
        status: params[1], created_at: 'created', updated_at: 'updated', credential_expires_at: prior.credential_expires_at }] };
      if (/INSERT INTO howdi_admin_security_audit/.test(sql) && failAudit) throw new Error('synthetic mandatory audit failure');
      return { rows: [], rowCount: 1 };
    }, release() {},
  };
  return { client, calls };
}

test('verification review is staff-only, permissioned, transition-checked and audit-atomic', async () => {
  const policy = classify('PATCH', '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF');
  assert.deepEqual({ kind: policy.kind, action: policy.action, staffOnly: policy.staffOnly }, { kind: 'action', action: 'verification.review', staffOnly: true });

  const prior = { id: 5, public_code: 'PV-0123456789ABCDEF', user_id: 42, verification_type: 'PROFESSIONAL', status: 'PENDING', credential_expires_at: null };
  const { client, calls } = adminClient({ prior });
  const res = {};
  const svc = createProfessionalVerification({ pool: { connect: async () => client }, sendJSON: (r, s, b) => { r.status = s; r.body = b; }, getBody: async (req) => req.body, getSessionUserFromRequest: async () => null, getReviewerIdentity: async () => ({ userIds: [] }) });
  await svc.handle({ method: 'PATCH', url: '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF', adminSession: { auth_method: 'staff', staff_id: 8, id: 'session', username: 'staff#8', mfa_verified_at: new Date() }, body: { status: 'VERIFIED', userId: 999 } }, res, '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF');
  assert.equal(res.status, 200);
  assert.equal(res.body.request.status, 'VERIFIED');
  assert.doesNotMatch(JSON.stringify(res.body), /user_id|userId|"id"/);
  const audit = calls.find((c) => /INSERT INTO howdi_admin_security_audit/.test(c.sql));
  assert.ok(audit);
  assert.deepEqual(JSON.parse(audit.params[5]), { request: prior.public_code, verification_type: 'PROFESSIONAL', from_status: 'PENDING', to_status: 'VERIFIED' });
  assert.equal(calls.at(-1).sql, 'COMMIT');

  const badPrior = { ...prior, status: 'PENDING' };
  const bad = adminClient({ prior: badPrior });
  const badRes = {};
  const badSvc = createProfessionalVerification({ pool: { connect: async () => bad.client }, sendJSON: (r, s, b) => { r.status = s; r.body = b; }, getBody: async (req) => req.body, getSessionUserFromRequest: async () => null, getReviewerIdentity: async () => ({ userIds: [] }) });
  await badSvc.handle({ method: 'PATCH', url: '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF', adminSession: { auth_method: 'staff', staff_id: 8, id: 'session', mfa_verified_at: new Date() }, body: { status: 'REVOKED' } }, badRes, '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF');
  assert.equal(badRes.status, 409, 'a pending request cannot jump directly to revoked');
  assert.equal(bad.calls.some((c) => /UPDATE howdi_connect_profile_verification_requests/.test(c.sql)), false);
  assert.equal(bad.calls.at(-1).sql, 'ROLLBACK');

  const expiredPrior = { ...prior, credential_expires_at: '2020-01-01' };
  const expired = adminClient({ prior: expiredPrior });
  const expiredRes = {};
  const expiredSvc = createProfessionalVerification({ pool: { connect: async () => expired.client }, sendJSON: (r, s, b) => { r.status = s; r.body = b; }, getBody: async (req) => req.body, getSessionUserFromRequest: async () => null, getReviewerIdentity: async () => ({ userIds: [] }) });
  await expiredSvc.handle({ method: 'PATCH', url: '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF', adminSession: { auth_method: 'staff', staff_id: 8, id: 'session', mfa_verified_at: new Date() }, body: { status: 'VERIFIED' } }, expiredRes, '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF');
  assert.equal(expiredRes.status, 409, 'expired credentials cannot transition to verified');
  assert.equal(expired.calls.some((c) => /UPDATE howdi_connect_profile_verification_requests/.test(c.sql)), false);
});

test('reviewers cannot inspect or decide qualification requests tied to their own HOWDI identities', async () => {
  const prior = { id: 5, public_code: 'PV-0123456789ABCDEF', user_id: 42, verification_type: 'PROFESSIONAL', status: 'PENDING', credential_expires_at: null };
  const { client, calls } = adminClient({ prior });
  const res = {};
  const svc = createProfessionalVerification({ pool: { connect: async () => client }, sendJSON: (r, s, b) => { r.status = s; r.body = b; },
    getBody: async (req) => req.body, getSessionUserFromRequest: async () => null, getReviewerIdentity: async () => ({ status: 'unverified', userIds: ['42'] }) });
  await svc.handle({ method: 'PATCH', url: '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF', adminSession: { auth_method: 'staff', staff_id: 8, id: 'session', username: 'staff#8', mfa_verified_at: new Date() }, body: { status: 'VERIFIED' } }, res, '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF');
  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'SELF_REVIEW_FORBIDDEN');
  assert.equal(calls.some((c) => /UPDATE howdi_connect_profile_verification_requests/.test(c.sql)), false);
  assert.equal(JSON.parse(calls.find((c) => /CONNECT_PROFILE_VERIFICATION_SELF_REVIEW_DENIED/.test(c.sql)).params[5]).request, prior.public_code);
  assert.equal(calls.at(-1).sql, 'COMMIT', 'the denied attempt audit is preserved');

  let queueCalls = 0;
  const queueRes = {};
  const queueSvc = createProfessionalVerification({ pool: { query: async () => { queueCalls++; return { rows: [{ id: 6, user_id: 42, public_code: prior.public_code,
    verification_type: 'PROFESSIONAL', evidence_text: 'claim', evidence_url: '', credential_expires_at: null, status: 'PENDING', reviewer_note: '', created_at: 'now', full_name: 'Researcher', public_username: 'researcher' }] }; } },
  sendJSON: (r, s, b) => { r.status = s; r.body = b; }, getBody: async () => ({}), getSessionUserFromRequest: async () => null, getReviewerIdentity: async () => ({ status: 'unverified', userIds: ['42'] }) });
  await queueSvc.handle({ method: 'GET', adminSession: { auth_method: 'staff', staff_id: 8, mfa_verified_at: new Date() } }, queueRes, '/api/admin/connect/profile-verifications');
  assert.equal(queueRes.status, 200);
  assert.equal(queueRes.body.requests.length, 0, 'the reviewer cannot inspect evidence tied to their own identity');
  assert.equal(queueCalls, 1);
});

test('verification review fails closed when reviewer identity independence cannot be checked', async () => {
  let writes = 0;
  const res = {};
  const svc = createProfessionalVerification({ pool: { query: async () => ({ rows: [] }), connect: async () => ({ query: async () => { writes++; return { rows: [] }; }, release() {} }) },
    sendJSON: (r, s, b) => { r.status = s; r.body = b; }, getBody: async () => ({}), getSessionUserFromRequest: async () => null,
    getReviewerIdentity: async () => { throw new Error('synthetic identity service unavailable'); } });
  await svc.handle({ method: 'GET', adminSession: { auth_method: 'staff', staff_id: 8, mfa_verified_at: new Date() } }, res, '/api/admin/connect/profile-verifications');
  assert.equal(res.status, 503);
  assert.equal(res.body.code, 'REVIEWER_INDEPENDENCE_UNAVAILABLE');
  assert.equal(writes, 0);
});

test('review evidence requires a fresh staff MFA step-up and queue DTO omits internal IDs', async () => {
  let queried = false;
  const pool = { query: async () => { queried = true; return { rows: [{ id: 6, user_id: 42, public_code: 'PV-0123456789ABCDEF', verification_type: 'PROFESSIONAL',
    evidence_text: 'Qualification claim', evidence_url: 'https://example.test/evidence', credential_expires_at: null, status: 'PENDING',
    reviewer_note: '', created_at: 'created', full_name: 'Researcher', public_username: 'researcher' }] }; } };
  const svc = createProfessionalVerification({ pool, sendJSON: (r, s, b) => { r.status = s; r.body = b; }, getBody: async () => ({}), getSessionUserFromRequest: async () => null, getReviewerIdentity: async () => ({ userIds: [] }) });
  const stale = {};
  await svc.handle({ method: 'GET', adminSession: { auth_method: 'staff', staff_id: 8, mfa_verified_at: new Date(Date.now() - 6 * 60 * 1000) } }, stale, '/api/admin/connect/profile-verifications');
  assert.equal(stale.status, 403);
  assert.equal(queried, false, 'stale MFA is refused before reading evidence');
  const fresh = {};
  await svc.handle({ method: 'GET', adminSession: { auth_method: 'staff', staff_id: 8, mfa_verified_at: new Date() } }, fresh, '/api/admin/connect/profile-verifications');
  assert.equal(fresh.status, 200);
  assert.equal(fresh.body.requests[0].applicant.public_username, 'researcher');
  assert.doesNotMatch(JSON.stringify(fresh.body), /"id"|user_id/);
});

test('verification decision rolls back when mandatory admin audit persistence fails', async () => {
  const prior = { id: 5, public_code: 'PV-0123456789ABCDEF', user_id: 42, verification_type: 'PROFESSIONAL', status: 'PENDING', credential_expires_at: null };
  const { client, calls } = adminClient({ prior, failAudit: true });
  const svc = createProfessionalVerification({ pool: { connect: async () => client }, sendJSON: () => {}, getBody: async (req) => req.body, getSessionUserFromRequest: async () => null, getReviewerIdentity: async () => ({ userIds: [] }) });
  await assert.rejects(svc.handle({ method: 'PATCH', url: '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF', adminSession: { auth_method: 'staff', staff_id: 8, id: 'session', mfa_verified_at: new Date() }, body: { status: 'VERIFIED' } }, {}, '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF'), /synthetic mandatory audit failure/);
  assert.equal(calls.at(-1).sql, 'ROLLBACK');
});
