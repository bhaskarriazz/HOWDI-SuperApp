'use strict';

const crypto = require('node:crypto');

function createProfessionalVerification({ pool, sendJSON, getBody, getSessionUserFromRequest, getReviewerIdentity }) {
  // INT-CRASH-01: handle() must return true once it has answered. The server's sendJSON returns undefined, so returning its
  // result told the dispatcher the request was unhandled: dispatch continued and the next header write crashed the process.
  const send = (res, status, body) => { sendJSON(res, status, body); return true; };
  const clean = (value, limit) => String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, limit);
  const publicCode = () => `PV-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
  const dateOnly = (value) => {
    if (value == null || value === '') return null;
    const s = String(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
    const d = new Date(`${s}T00:00:00.000Z`);
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : undefined;
  };
  const expiredOn = (value) => {
    if (!value) return false;
    const day = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) && day < new Date().toISOString().slice(0, 10);
  };
  const isStaffReviewer = (req) => req.adminSession?.auth_method === 'staff' && Number.isSafeInteger(Number(req.adminSession.staff_id)) && Number(req.adminSession.staff_id) > 0;
  const hasFreshMfa = (req) => {
    const verifiedAt = new Date(req.adminSession?.mfa_verified_at || 0).getTime();
    const age = Date.now() - verifiedAt;
    return Number.isFinite(verifiedAt) && age >= 0 && age <= 5 * 60 * 1000;
  };
  const reviewerUserIds = async (req) => {
    if (typeof getReviewerIdentity !== 'function') throw new Error('REVIEWER_IDENTITY_UNAVAILABLE');
    const identity = await getReviewerIdentity(req.adminSession);
    if (!identity || !Array.isArray(identity.userIds)) throw new Error('REVIEWER_IDENTITY_UNAVAILABLE');
    return new Set(identity.userIds.map(String));
  };

  async function handle(req, res, pathname) {
    if (req.method === 'POST' && pathname === '/api/connect/profile-verification') {
      const user = await getSessionUserFromRequest(req);
      const userId = Number(user?.id);
      if (!Number.isSafeInteger(userId) || userId <= 0) return send(res, 401, { status: 'error', message: 'Login required' });
      const body = (await getBody(req)) || {};
      const type = String(body.verificationType || 'PROFESSIONAL').toUpperCase();
      if (!['PROFESSIONAL', 'CREATOR', 'INSTITUTION', 'EDUCATION'].includes(type)) return send(res, 400, { status: 'error', code: 'INVALID_VERIFICATION_TYPE', message: 'Choose a supported profile claim.' });
      const evidenceText = clean(body.evidenceText, 1500);
      const evidenceUrl = clean(body.evidenceUrl, 3000);
      const expiresAt = dateOnly(body.credentialExpiresAt);
      if (!evidenceText) return send(res, 400, { status: 'error', code: 'EVIDENCE_REQUIRED', message: 'Describe the qualification or claim being submitted.' });
      if (expiresAt === undefined) return send(res, 400, { status: 'error', code: 'INVALID_EXPIRY', message: 'Use a valid YYYY-MM-DD credential expiry date.' });
      if (expiredOn(expiresAt)) return send(res, 400, { status: 'error', code: 'CREDENTIAL_ALREADY_EXPIRED', message: 'An already expired credential cannot be submitted for verification.' });
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const code = publicCode();
        const row = (await client.query(`INSERT INTO howdi_connect_profile_verification_requests
          (public_code,user_id,verification_type,evidence_text,evidence_url,credential_expires_at,status)
          VALUES($1,$2,$3,$4,$5,$6,'PENDING') RETURNING public_code,verification_type,status,created_at`,
        [code, userId, type, evidenceText, evidenceUrl, expiresAt])).rows[0];
        await client.query(`INSERT INTO identity_audit(user_id,action,actor,detail) VALUES($1,'PROFILE_CREDENTIAL_SUBMITTED',$2,$3::jsonb)`,
          [userId, `user:${String(userId).slice(-4).padStart(4, '*')}`, JSON.stringify({ request: row.public_code, verification_type: type, has_evidence_url: Boolean(evidenceUrl), has_expiry: Boolean(expiresAt) })]);
        await client.query('COMMIT');
        return send(res, 201, { status: 'success', request: { code: row.public_code, type: row.verification_type, status: row.status, created_at: row.created_at } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }

    if (req.method === 'GET' && pathname === '/api/admin/connect/profile-verifications') {
      if (!isStaffReviewer(req)) return send(res, 401, { status: 'error', code: 'STAFF_SESSION_REQUIRED', message: 'Authorised staff session required.' });
      if (!hasFreshMfa(req)) return send(res, 403, { status: 'error', code: 'STEP_UP_REQUIRED', message: 'Confirm with your authenticator before viewing qualification evidence.' });
      let relatedUserIds;
      try { relatedUserIds = await reviewerUserIds(req); } catch { return send(res, 503, { status: 'error', code: 'REVIEWER_INDEPENDENCE_UNAVAILABLE', message: 'Reviewer independence could not be verified.' }); }
      const rows = (await pool.query(`SELECT v.public_code,v.user_id,v.verification_type,v.evidence_text,v.evidence_url,v.credential_expires_at,v.status,v.reviewer_note,v.created_at,
        u.full_name,cp.public_username FROM howdi_connect_profile_verification_requests v
        JOIN users u ON u.id=v.user_id LEFT JOIN howdi_connect_profiles cp ON cp.user_id=v.user_id
        WHERE v.status='PENDING' ORDER BY v.created_at,v.id LIMIT 100`)).rows;
      return send(res, 200, { status: 'success', requests: rows.filter((r) => !relatedUserIds.has(String(r.user_id))).map((r) => ({ code: r.public_code, type: r.verification_type,
        evidence_text: r.evidence_text, evidence_url: r.evidence_url, credential_expires_at: r.credential_expires_at,
        status: r.status, reviewer_note: r.reviewer_note, created_at: r.created_at,
        applicant: { display_name: r.full_name, public_username: r.public_username || null } })) });
    }

    const decisionPath = req.method === 'PATCH' && pathname.match(/^\/api\/admin\/connect\/profile-verifications\/(PV-[A-F0-9]{16})$/);
    if (decisionPath) {
      if (!isStaffReviewer(req)) return send(res, 401, { status: 'error', code: 'STAFF_SESSION_REQUIRED', message: 'Authorised staff session required.' });
      if (!hasFreshMfa(req)) return send(res, 403, { status: 'error', code: 'STEP_UP_REQUIRED', message: 'Confirm with your authenticator before changing verification status.' });
      const body = (await getBody(req)) || {};
      const next = String(body.status || '').toUpperCase();
      const note = clean(body.note, 500);
      if (!['VERIFIED', 'REJECTED', 'EXPIRED', 'REVOKED'].includes(next)) return send(res, 400, { status: 'error', code: 'INVALID_DECISION', message: 'Choose a supported verification decision.' });
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const prior = (await client.query(`SELECT id,public_code,user_id,verification_type,status,credential_expires_at FROM howdi_connect_profile_verification_requests WHERE public_code=$1 FOR UPDATE`, [decisionPath[1]])).rows[0];
        if (!prior) { await client.query('ROLLBACK'); return send(res, 404, { status: 'error', code: 'REQUEST_NOT_FOUND', message: 'Verification request not found.' }); }
        let relatedUserIds;
        try { relatedUserIds = await reviewerUserIds(req); } catch {
          await client.query('ROLLBACK');
          return send(res, 503, { status: 'error', code: 'REVIEWER_INDEPENDENCE_UNAVAILABLE', message: 'Reviewer independence could not be verified.' });
        }
        if (relatedUserIds.has(String(prior.user_id))) {
          await client.query(`INSERT INTO howdi_admin_security_audit(session_id,username,action,method,path,ip_address,metadata)
            VALUES($1,$2,'CONNECT_PROFILE_VERIFICATION_SELF_REVIEW_DENIED',$3,$4,$5,$6::jsonb)`,
          [req.adminSession.id, req.adminSession.username || null, req.method, String(req.url || '').split('?')[0], req.ip || null,
            JSON.stringify({ request: prior.public_code, verification_type: prior.verification_type })]);
          await client.query('COMMIT');
          return send(res, 403, { status: 'error', code: 'SELF_REVIEW_FORBIDDEN', message: 'You cannot review a qualification request associated with your own HOWDI identity.' });
        }
        if (next === 'VERIFIED' && expiredOn(prior.credential_expires_at)) { await client.query('ROLLBACK'); return send(res, 409, { status: 'error', code: 'CREDENTIAL_EXPIRED', message: 'An expired credential cannot be verified.' }); }
        const allowed = (prior.status === 'PENDING' && ['VERIFIED', 'REJECTED'].includes(next)) ||
          (prior.status === 'VERIFIED' && next === 'REVOKED') ||
          (prior.status === 'VERIFIED' && next === 'EXPIRED' && expiredOn(prior.credential_expires_at));
        if (!allowed) { await client.query('ROLLBACK'); return send(res, 409, { status: 'error', code: 'INVALID_STATE_TRANSITION', message: 'That verification state change is not allowed.' }); }
        const updated = (await client.query(`UPDATE howdi_connect_profile_verification_requests SET status=$2,reviewer_note=$3,reviewed_by_staff_id=$4,reviewed_at=NOW(),updated_at=NOW()
          WHERE id=$1 AND status=$5 RETURNING public_code,verification_type,status,created_at,updated_at,credential_expires_at`,
        [prior.id, next, note, Number(req.adminSession.staff_id), prior.status])).rows[0];
        if (!updated) { await client.query('ROLLBACK'); return send(res, 409, { status: 'error', code: 'REQUEST_CHANGED', message: 'Verification request changed; reload the queue.' }); }
        await client.query(`INSERT INTO howdi_admin_security_audit(session_id,username,action,method,path,ip_address,metadata)
          VALUES($1,$2,'CONNECT_PROFILE_VERIFICATION_DECIDED',$3,$4,$5,$6::jsonb)`,
        [req.adminSession.id, req.adminSession.username || null, req.method, String(req.url || '').split('?')[0], req.ip || null,
          JSON.stringify({ request: updated.public_code, verification_type: updated.verification_type, from_status: prior.status, to_status: next })]);
        await client.query('COMMIT');
        return send(res, 200, { status: 'success', request: { code: updated.public_code, type: updated.verification_type,
          status: updated.status, created_at: updated.created_at, updated_at: updated.updated_at, credential_expires_at: updated.credential_expires_at } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }
    return false;
  }

  return { handle };
}

module.exports = { createProfessionalVerification };
