'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const crypto = require('node:crypto');
const { Pool } = require('pg');
const { ensureSubjectFoundationSchema } = require('../identity/subject-foundation.cjs');
let assertionCount = 0;
for (const method of ['equal', 'ok', 'match', 'deepEqual']) {
  const original = assert[method].bind(assert);
  assert[method] = (...args) => { assertionCount++; return original(...args); };
}
const originalRejects = assert.rejects.bind(assert);
assert.rejects = async (...args) => { await originalRejects(...args); assertionCount++; };

(async () => {
  const port = Number(process.env.SUBJECT_TEST_PORT || 5237);
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(port), NODE_ENV: 'test', HOWDI_PREVIEW_SANDBOX: '1' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stdout = '', stderr = '', exitInfo = null;
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });
  child.on('exit', (code, signal) => { exitInfo = { code, signal }; });
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 8 });
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const assertStatus = (response, status, label) => {
    assert.equal(response.status, status, `${label}: ${response.status} ${JSON.stringify(response.body)}`);
    return response.body;
  };
  async function request(url, { method = 'GET', token, body, key } = {}) {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (key) headers['idempotency-key'] = key;
    const response = await fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json().catch(() => null) };
  }
  async function createUser(label) {
    const email = `subject-${label}-${crypto.randomUUID()}@example.test`;
    return (await pool.query(`INSERT INTO users(full_name,email,password_hash,is_active,account_status)
      VALUES($1,$2,'test-only',TRUE,'ACTIVE') RETURNING id`, [label, email])).rows[0];
  }
  async function createSession(userId) {
    const token = `subject-session-${crypto.randomUUID()}`;
    const session = (await pool.query(`INSERT INTO user_sessions(user_id,session_token,is_active,expires_at)
      VALUES($1,$2,TRUE,NOW()+INTERVAL '1 hour') RETURNING id`, [userId, token])).rows[0];
    return { id: session.id, token };
  }
  async function permissionId(key) {
    const existing = (await pool.query('SELECT id FROM organization_permissions WHERE permission_key=$1', [key])).rows[0];
    if (existing) return existing.id;
    return (await pool.query('INSERT INTO organization_permissions(permission_key) VALUES($1) RETURNING id', [key])).rows[0].id;
  }
  async function grant(orgId, userId, roleKey, permissionKeys) {
    const role = (await pool.query(`INSERT INTO organization_roles(organization_id,role_key,display_name,lifecycle_status)
      VALUES($1,$2,$2,'ACTIVE') RETURNING id`, [orgId, roleKey])).rows[0];
    const membership = (await pool.query(`INSERT INTO organization_membership_episodes(organization_id,user_id,lifecycle_status)
      VALUES($1,$2,'ACTIVE') RETURNING id`, [orgId, userId])).rows[0];
    await pool.query('INSERT INTO organization_membership_roles(membership_id,role_id,lifecycle_status) VALUES($1,$2,\'ACTIVE\')', [membership.id, role.id]);
    for (const key of permissionKeys) {
      const pid = await permissionId(key);
      await pool.query('INSERT INTO organization_role_permissions(role_id,permission_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [role.id, pid]);
    }
    return membership.id;
  }
  async function selectContext(sessionId, userId, orgId) {
    await pool.query(`INSERT INTO session_contexts(session_id,user_id,organization_id,expires_at)
      VALUES($1,$2,$3,NOW()+INTERVAL '1 hour')`, [sessionId, userId, orgId]);
  }
  const key = label => `${label}-${crypto.randomUUID()}`;

  try {
    let ready = false;
    for (let i = 0; i < 90 && !ready && !exitInfo; i++) {
      await wait(500);
      try { ready = (await fetch(`${base}/api/health`)).status === 200; } catch { /* readiness probe */ }
    }
    if (!ready) throw new Error(`SERVER_NOT_READY exit=${JSON.stringify(exitInfo)} stdout=${stdout.slice(-5000)} stderr=${stderr.slice(-5000)}`);

    const pgVersion = (await pool.query('SHOW server_version')).rows[0].server_version;
    assert.match(pgVersion, /^16\./, `expected PostgreSQL 16, got ${pgVersion}`);
    await ensureSubjectFoundationSchema(pool);
    assert.equal((await pool.query("SELECT count(*)::int n FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('subjects','subject_events','subject_relationships','subject_relationship_events','approval_policies','approval_requests','approval_request_events')")).rows[0].n, 7, 'schema/bootstrap reapplication is idempotent');
    const userA = await createUser('Subject guardian A');
    const userB = await createUser('Subject approver B');
    const userC = await createUser('Unrelated person C');
    const sessionA = await createSession(userA.id);
    const sessionB = await createSession(userB.id);
    const sessionC = await createSession(userC.id);
    const org = (await pool.query(`INSERT INTO organizations(organization_key,name,lifecycle_status)
      VALUES($1,'Forward subject test organization','ACTIVE') RETURNING id`, [`subject-test-${crypto.randomUUID()}`])).rows[0];
    const membershipA = await grant(org.id, userA.id, `SUBJECT_REQUESTER_${crypto.randomUUID()}`, ['subjects.create','subjects.read','subjects.relationship.request','subjects.relationship.approve']);
    await grant(org.id, userB.id, `SUBJECT_APPROVER_${crypto.randomUUID()}`, ['subjects.read','subjects.relationship.approve']);
    await grant(org.id, userC.id, `SUBJECT_OTHER_GUARDIAN_${crypto.randomUUID()}`, ['subjects.read','subjects.relationship.request']);
    await selectContext(sessionA.id, userA.id, org.id);
    await selectContext(sessionB.id, userB.id, org.id);
    await selectContext(sessionC.id, userC.id, org.id);
    const policy = (await pool.query(`INSERT INTO approval_policies(organization_id,resource_type,action_key,policy_version,request_permission_key,decision_permission_key,allow_self_approval)
      VALUES($1,'SUBJECT_RELATIONSHIP','ACTIVATE',1,'subjects.relationship.request','subjects.relationship.approve',FALSE) RETURNING id`, [org.id])).rows[0];
    assert.ok(policy.id);

    assertStatus(await request('/api/subjects'), 401, 'unauthenticated subject collection');
    const createdPersonal = assertStatus(await request('/api/subjects', { method: 'POST', token: sessionA.token, body: { scope: 'PERSONAL' }, key: key('subject-create-personal') }), 201, 'create unlinked subject');
    const personal = (await pool.query('SELECT person_user_id,created_by_user_id FROM subjects WHERE public_ref=$1', [createdPersonal.subjectRef])).rows[0];
    assert.equal(personal.person_user_id, null, 'subject without login remains unlinked');
    assert.equal(String(personal.created_by_user_id), String(userA.id));
    assertStatus(await request('/api/subjects', { method: 'POST', token: sessionA.token, body: { scope: 'PERSONAL', user_id: userB.id }, key: key('subject-selector-spoof') }), 403, 'body user_id spoof rejected');
    assertStatus(await request(`/api/subjects/${createdPersonal.subjectRef}`, { token: sessionA.token }), 404, 'creator is not implicitly guardian');
    assertStatus(await request(`/api/subjects/${createdPersonal.subjectRef}/link-self`, { method: 'POST', token: sessionA.token, body: {} }), 200, 'explicit self link');
    assertStatus(await request(`/api/subjects/${createdPersonal.subjectRef}/link-self`, { method: 'POST', token: sessionA.token, body: {} }), 200, 'self link replay');
    assertStatus(await request(`/api/subjects/${createdPersonal.subjectRef}/link-self`, { method: 'POST', token: sessionB.token, body: {} }), 403, 'other person cannot claim creator subject');
    assert.equal(String((await pool.query('SELECT person_user_id FROM subjects WHERE public_ref=$1', [createdPersonal.subjectRef])).rows[0].person_user_id), String(userA.id));
    assertStatus(await request(`/api/subjects/${createdPersonal.subjectRef}`, { token: sessionA.token }), 200, 'linked person can read own subject');
    assertStatus(await request(`/api/subjects/${createdPersonal.subjectRef}`, { token: sessionB.token }), 404, 'unrelated person denied');

    const createdOrg = assertStatus(await request('/api/subjects', { method: 'POST', token: sessionA.token, body: { scope: 'ORGANIZATION' }, key: key('subject-create-org') }), 201, 'create organization subject from server context');
    assert.equal((await pool.query('SELECT organization_id FROM subjects WHERE public_ref=$1', [createdOrg.subjectRef])).rows[0].organization_id, org.id);
    const pending = assertStatus(await request(`/api/subjects/${createdOrg.subjectRef}/relationships`, { method: 'POST', token: sessionA.token, body: { relationshipType: 'GUARDIAN', scope: ['subject.read'], consentEvidenceRef: `consent-${crypto.randomUUID()}` }, key: key('relationship-request') }), 201, 'create pending explicit guardian relationship');
    assert.equal(pending.status, 'PENDING');
    assertStatus(await request(`/api/subjects/${createdOrg.subjectRef}`, { token: sessionA.token }), 404, 'pending relationship does not grant access');
    const approvalRequestBody = { resourceType: 'SUBJECT_RELATIONSHIP', resourceRef: pending.relationshipRef, actionKey: 'ACTIVATE' };
    const approvalRequestKey = key('approval-request');
    const requestApproval = assertStatus(await request('/api/approvals', { method: 'POST', token: sessionA.token, body: approvalRequestBody, key: approvalRequestKey }), 201, 'request resource-scoped approval');
    assertStatus(await request('/api/approvals', { method: 'POST', token: sessionA.token, body: approvalRequestBody, key: approvalRequestKey }), 200, 'approval request replay is idempotent');
    const org2 = (await pool.query(`INSERT INTO organizations(organization_key,name,lifecycle_status)
      VALUES($1,'Second organization','ACTIVE') RETURNING id`, [`subject-test-${crypto.randomUUID()}`])).rows[0];
    await grant(org2.id, userB.id, `SUBJECT_OTHER_ORG_${crypto.randomUUID()}`, ['subjects.read','subjects.relationship.approve']);
    await pool.query('UPDATE session_contexts SET organization_id=$2 WHERE session_id=$1', [sessionB.id, org2.id]);
    assertStatus(await request(`/api/approvals/${requestApproval.approvalRef}/decision`, { method: 'POST', token: sessionB.token, body: { decision: 'APPROVED' } }), 403, 'approval cannot cross the current organization context');
    await pool.query('UPDATE session_contexts SET organization_id=$2 WHERE session_id=$1', [sessionB.id, org.id]);
    assertStatus(await request(`/api/approvals/${requestApproval.approvalRef}/decision`, { method: 'POST', token: sessionA.token, body: { decision: 'APPROVED' } }), 403, 'self approval denied');
    assertStatus(await request(`/api/approvals/${requestApproval.approvalRef}/decision`, { method: 'POST', token: sessionB.token, body: { decision: 'APPROVED' } }), 200, 'authorized approver activates relationship');
    assertStatus(await request(`/api/approvals/${requestApproval.approvalRef}/decision`, { method: 'POST', token: sessionB.token, body: { decision: 'APPROVED' } }), 200, 'same approver decision replay is idempotent');
    assertStatus(await request(`/api/subjects/${createdOrg.subjectRef}`, { token: sessionA.token }), 200, 'approved guardian can access dependent');
    assertStatus(await request(`/api/subjects/${createdOrg.subjectRef}`, { token: sessionB.token }), 404, 'approver without relationship cannot access dependent');
    assertStatus(await request(`/api/subjects/${createdOrg.subjectRef}`, { token: sessionC.token }), 404, 'unrelated account cannot access dependent');
    await pool.query("UPDATE organization_membership_episodes SET lifecycle_status='SUSPENDED' WHERE id=$1", [membershipA]);
    assertStatus(await request(`/api/subjects/${createdOrg.subjectRef}`, { token: sessionA.token }), 404, 'membership suspension immediately removes organization-scoped access');
    await pool.query("UPDATE organization_membership_episodes SET lifecycle_status='ACTIVE' WHERE id=$1", [membershipA]);
    await pool.query("UPDATE organizations SET lifecycle_status='SUSPENDED' WHERE id=$1", [org.id]);
    assertStatus(await request(`/api/subjects/${createdOrg.subjectRef}`, { token: sessionA.token }), 404, 'organization suspension immediately removes access');
    await pool.query("UPDATE organizations SET lifecycle_status='ACTIVE' WHERE id=$1", [org.id]);

    await pool.query('UPDATE session_contexts SET organization_id=$2 WHERE session_id=$1', [sessionB.id, org2.id]);
    assertStatus(await request(`/api/subjects/${createdOrg.subjectRef}`, { token: sessionB.token }), 404, 'cross-organization context cannot read subject');
    await pool.query('UPDATE session_contexts SET organization_id=$2 WHERE session_id=$1', [sessionB.id, org.id]);

    const sibling = assertStatus(await request('/api/subjects', { method: 'POST', token: sessionA.token, body: { scope: 'ORGANIZATION' }, key: key('subject-create-sibling') }), 201, 'create sibling subject');
    const siblingRel = assertStatus(await request(`/api/subjects/${sibling.subjectRef}/relationships`, { method: 'POST', token: sessionC.token, body: { relationshipType: 'GUARDIAN', scope: ['subject.read'], consentEvidenceRef: `consent-${crypto.randomUUID()}` }, key: key('sibling-relationship') }), 201, 'separate guardian requests sibling relationship');
    const siblingApproval = assertStatus(await request('/api/approvals', { method: 'POST', token: sessionC.token, body: { resourceType: 'SUBJECT_RELATIONSHIP', resourceRef: siblingRel.relationshipRef, actionKey: 'ACTIVATE' }, key: key('sibling-approval') }), 201, 'request sibling approval');
    const race = await Promise.all([
      request(`/api/approvals/${siblingApproval.approvalRef}/decision`, { method: 'POST', token: sessionB.token, body: { decision: 'APPROVED', reasonCode: 'TEST_APPROVE' } }),
      request(`/api/approvals/${siblingApproval.approvalRef}/decision`, { method: 'POST', token: sessionB.token, body: { decision: 'REJECTED', reasonCode: 'TEST_REJECT' } })
    ]);
    assert.deepEqual(race.map(x => x.status).sort((a,b)=>a-b), [200,409], 'concurrent approve/reject is single-winner');
    const approvalEvents = await pool.query('SELECT event_kind FROM approval_request_events WHERE request_id=(SELECT id FROM approval_requests WHERE public_ref=$1) ORDER BY sequence_no', [siblingApproval.approvalRef]);
    assert.equal(approvalEvents.rowCount, 2, 'request plus exactly one decision event');
    const relState = (await pool.query('SELECT lifecycle_status FROM subject_relationships WHERE public_ref=$1', [siblingRel.relationshipRef])).rows[0].lifecycle_status;
    assert.equal(relState, race.find(x=>x.status===200).body.status === 'ACTIVE' ? 'ACTIVE' : 'REJECTED');
    if (relState === 'ACTIVE') assertStatus(await request(`/api/subjects/${sibling.subjectRef}`, { token: sessionC.token }), 200, 'active sibling relationship grants only its linked guardian');
    else assertStatus(await request(`/api/subjects/${sibling.subjectRef}`, { token: sessionC.token }), 404, 'rejected sibling relationship grants no access');
    assertStatus(await request(`/api/subjects/${sibling.subjectRef}`, { token: sessionA.token }), 404, 'guardian for another subject cannot access sibling by organization membership or client context');
    assertStatus(await request(`/api/subjects/${sibling.subjectRef}`, { token: sessionB.token }), 404, 'approver is not granted subject access by approval authority');

    assertStatus(await request(`/api/subjects/${createdOrg.subjectRef}/relationships/${pending.relationshipRef}/revoke`, { method: 'POST', token: sessionA.token, body: {} }), 200, 'relationship owner revocation');
    assertStatus(await request(`/api/subjects/${createdOrg.subjectRef}`, { token: sessionA.token }), 404, 'revocation immediately removes access');
    assert.equal((await pool.query("SELECT count(*)::int n FROM subject_relationship_events WHERE relationship_id=(SELECT id FROM subject_relationships WHERE public_ref=$1) AND event_kind='REVOKED'", [pending.relationshipRef])).rows[0].n, 1);

    const beforeDeactivation = (await pool.query('SELECT id FROM subjects WHERE public_ref=$1', [createdPersonal.subjectRef])).rows[0].id;
    await pool.query('UPDATE users SET is_active=FALSE,account_status=\'SUSPENDED\' WHERE id=$1', [userA.id]);
    assert.equal((await pool.query('SELECT id FROM subjects WHERE id=$1', [beforeDeactivation])).rowCount, 1, 'account deactivation preserves Subject history');
    assertStatus(await request(`/api/subjects/${createdPersonal.subjectRef}`, { token: sessionA.token }), 401, 'deactivated account session fails closed');
    await pool.query("UPDATE users SET is_active=TRUE,account_status='ACTIVE' WHERE id=$1", [userA.id]);

    const appendOnly = await pool.query('SELECT id FROM subject_events WHERE subject_id=(SELECT id FROM subjects WHERE public_ref=$1) LIMIT 1', [createdPersonal.subjectRef]);
    await assert.rejects(pool.query("UPDATE subject_events SET event_detail='{}'::jsonb WHERE id=$1", [appendOnly.rows[0].id]), e => e.code === '55000');
    const fkRows = await pool.query(`SELECT count(*)::int n FROM pg_constraint c
      JOIN pg_class t ON t.oid=c.conrelid WHERE c.contype='f'
      AND t.relname IN ('subjects','subject_events','subject_relationships','subject_relationship_events','approval_policies','approval_requests','approval_request_events')
      AND c.confdeltype <> 'r'`);
    assert.equal(fkRows.rows[0].n, 0, 'all forward history FKs are restrictive');
    const report = {
      ok: true,
      postgres: pgVersion,
      assertions: assertionCount,
      concurrency: { approvalDecisionRaces: 1, successes: 1, conflicts: 1, decisionEvents: 1 },
      subjectWithoutLogin: true,
      explicitSelfLink: true,
      guardianRequiresApproval: true,
      siblingIsolation: true,
      crossOrganizationDenied: true,
      revocationFailClosed: true,
      accountDeactivationPreservesSubject: true,
      appendOnlyEvents: true,
      restrictiveHistoryForeignKeys: true
    };
    console.log(JSON.stringify(report));
  } catch (e) {
    console.error('SUBJECT_RELATIONSHIP_FOUNDATION_FAILED', e.stack || e.message, `server_exit=${JSON.stringify(exitInfo)}`, `server_stderr=${stderr.slice(-3000)}`);
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => {});
    if (child.exitCode == null) child.kill('SIGTERM');
    await Promise.race([
      new Promise(resolve => child.once('exit', resolve)),
      wait(4000).then(() => { if (child.exitCode == null) child.kill('SIGKILL'); })
    ]);
  }
})();
