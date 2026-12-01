'use strict';

const path = require('node:path');

const APP_REF = /^HOWDI-[A-Z0-9-]{1,72}$/;
const KYC_ROUTE = /^\/api\/admin\/vendors\/applications\/(HOWDI-[A-Z0-9-]{1,72})\/kyc(?:\/(document|decision))?\/?$/;
const ACTIVATE_ROUTE = /^\/api\/admin\/vendors\/applications\/(HOWDI-[A-Z0-9-]{1,72})\/activate\/?$/;
const MIME_BY_EXT = new Map([
  ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.png', 'image/png'],
  ['.webp', 'image/webp'], ['.pdf', 'application/pdf'],
]);

function createVendorAdminLifecycle({
  pool,
  sendJSON,
  getBody,
  uploadDir,
  fileSystem = require('node:fs'),
  pathImpl = path,
  authorize,
  getReviewerIdentity,
  checkReviewerIndependence = require('./admin-application-review-safety.cjs').checkReviewerIndependence,
  audit,
}) {
  if (!pool || typeof sendJSON !== 'function' || typeof getBody !== 'function' || typeof uploadDir !== 'function') {
    throw new TypeError('vendor admin lifecycle dependencies are required');
  }

  const response = (res, status, code, message, extra = {}) => sendJSON(res, status, {
    status: status < 400 ? 'success' : 'error', ...(code ? { code } : {}), message, ...extra,
  });

  async function gate(req, res, write) {
    const session = req && req.adminSession;
    if (!session || session.auth_method !== 'staff' || !session.mfa_verified_at || !Number.isSafeInteger(Number(session.staff_id)) || Number(session.staff_id) <= 0) {
      response(res, 401, 'ADMIN_STAFF_SESSION_REQUIRED', 'A verified staff session is required.');
      return false;
    }
    if (typeof authorize !== 'function') {
      response(res, 503, 'VENDOR_REVIEW_AUTHZ_UNAVAILABLE', 'Vendor review authorization is temporarily unavailable.');
      return false;
    }
    let grant;
    try { grant = await authorize(session); } catch { grant = null; }
    if (!grant) {
      response(res, 503, 'VENDOR_REVIEW_AUTHZ_UNAVAILABLE', 'Vendor review authorization is temporarily unavailable.');
      return false;
    }
    if (grant.allowed !== true) {
      response(res, 403, 'FORBIDDEN', 'You do not have permission for this vendor review action.');
      return false;
    }
    if (write) {
      const at = session.mfa_verified_at ? new Date(session.mfa_verified_at).getTime() : 0;
      const age = Date.now() - at;
      // Keep this module safe if it is ever mounted without the central route gate.
      if (!(age >= 0 && age <= 5 * 60 * 1000)) {
        response(res, 403, 'STEP_UP_REQUIRED', 'Confirm with your authenticator code to continue.');
        return false;
      }
    }
    return true;
  }

  async function loadApplication(db, reference, { lock = false } = {}) {
    return (await db.query(`SELECT id,user_id,application_code,status,converted_vendor_id
      FROM howdi_vendor_applications WHERE application_code=$1 ${lock ? 'FOR UPDATE' : ''}`, [reference])).rows[0] || null;
  }

  async function independentReviewer(req, applicantUserId) {
    if (!applicantUserId) return { ok: false, status: 503, code: 'REVIEWER_INDEPENDENCE_UNAVAILABLE' };
    return checkReviewerIndependence(getReviewerIdentity, req.adminSession, applicantUserId);
  }

  async function handleKyc(req, res, reference, action) {
    if (req.method === 'GET' && action === undefined) {
      if (!(await gate(req, res, false))) return true;
      const row = (await pool.query(`SELECT a.application_code,a.status AS application_status,
          vk.document_type,vk.pan_last4,vk.status AS kyc_status,vk.submitted_at,vk.reviewed_at,vk.rejection_reason
        FROM howdi_vendor_applications a
        JOIN vendor_profiles vp ON vp.user_id=a.user_id
        JOIN vendor_kyc vk ON vk.vendor_profile_id=vp.id
        WHERE a.application_code=$1 LIMIT 1`, [reference])).rows[0];
      if (!row) { response(res, 404, 'VENDOR_KYC_NOT_FOUND', 'Vendor verification record not found.'); return true; }
      return sendJSON(res, 200, { status: 'success', applicationReference: row.application_code,
        applicationStatus: row.application_status,
        kyc: { status: row.kyc_status, documentType: row.document_type || null,
          panMasked: row.pan_last4 ? `******${row.pan_last4}` : null,
          submittedAt: row.submitted_at || null, reviewedAt: row.reviewed_at || null,
          reason: row.rejection_reason || null } });
    }

    if (req.method === 'GET' && action === 'document') {
      if (!(await gate(req, res, false))) return true;
      const row = (await pool.query(`SELECT a.application_code,a.status AS application_status,
          vk.document_type,vk.document_file,vk.status AS kyc_status
        FROM howdi_vendor_applications a
        JOIN vendor_profiles vp ON vp.user_id=a.user_id
        JOIN vendor_kyc vk ON vk.vendor_profile_id=vp.id
        WHERE a.application_code=$1 LIMIT 1`, [reference])).rows[0];
      if (!row || String(row.application_status || '').toLowerCase() !== 'approved' ||
          !['submitted', 'under_review', 'verified', 'rejected'].includes(String(row.kyc_status || '').toLowerCase())) {
        response(res, 404, 'VENDOR_KYC_DOCUMENT_NOT_FOUND', 'Verification document not found.'); return true;
      }
      const leaf = String(row.document_file || '');
      const ext = pathImpl.extname(leaf).toLowerCase();
      const mime = MIME_BY_EXT.get(ext);
      if (!leaf || pathImpl.basename(leaf) !== leaf || !mime) {
        response(res, 404, 'VENDOR_KYC_DOCUMENT_NOT_FOUND', 'Verification document not found.'); return true;
      }
      try {
        const base = await fileSystem.promises.realpath(uploadDir());
        const file = await fileSystem.promises.realpath(pathImpl.join(base, leaf));
        if (!file.startsWith(base + pathImpl.sep)) {
          response(res, 404, 'VENDOR_KYC_DOCUMENT_NOT_FOUND', 'Verification document not found.'); return true;
        }
        const stat = await fileSystem.promises.stat(file);
        if (!stat.isFile() || stat.size > 3 * 1024 * 1024) {
          response(res, 404, 'VENDOR_KYC_DOCUMENT_NOT_FOUND', 'Verification document not found.'); return true;
        }
        const bytes = await fileSystem.promises.readFile(file);
        if (typeof audit !== 'function') throw new Error('audit unavailable');
        await audit(pool, req, 'VENDOR_KYC_DOCUMENT_VIEWED', { application_reference: reference, document_type: row.document_type || null });
        res.statusCode = 200;
        res.setHeader('Content-Type', mime);
        res.setHeader('Content-Length', String(bytes.length));
        res.setHeader('Content-Disposition', `inline; filename="vendor-verification-document${ext}"`);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        res.end(bytes);
        return true;
      } catch {
        response(res, 503, 'VENDOR_KYC_DOCUMENT_UNAVAILABLE', 'Verification document is temporarily unavailable.');
        return true;
      }
    }

    if (req.method === 'POST' && action === 'decision') {
      if (!(await gate(req, res, true))) return true;
      let body;
      try { body = await getBody(req); } catch { response(res, 400, 'BAD_BODY', 'A valid decision body is required.'); return true; }
      const decision = String(body?.decision || '').trim().toLowerCase();
      const reason = String(body?.reason || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 500);
      if (!['verified', 'rejected'].includes(decision)) {
        response(res, 400, 'INVALID_KYC_DECISION', 'Decision must be verified or rejected.'); return true;
      }
      if (decision === 'rejected' && !reason) {
        response(res, 400, 'REJECTION_REASON_REQUIRED', 'A reason is required when rejecting verification.'); return true;
      }
      const client = await pool.connect();
      let open = false;
      try {
        await client.query('BEGIN'); open = true;
        const app = await loadApplication(client, reference, { lock: true });
        if (!app) { await client.query('ROLLBACK'); open = false; response(res, 404, 'APPLICATION_NOT_FOUND', 'Vendor application not found.'); return true; }
        if (String(app.status || '').toLowerCase() !== 'approved' || !app.user_id || !app.converted_vendor_id) {
          await client.query('ROLLBACK'); open = false; response(res, 409, 'VENDOR_APPLICATION_NOT_APPROVED', 'Application approval is required before KYC review.'); return true;
        }
        const independent = await independentReviewer(req, app.user_id);
        if (!independent.ok) {
          await client.query('ROLLBACK'); open = false;
          response(res, independent.status, independent.code, independent.status === 403 ? 'A reviewer cannot decide their own application.' : 'Independent reviewer verification is temporarily unavailable.'); return true;
        }
        const profile = (await client.query(`SELECT id FROM vendor_profiles WHERE user_id=$1 FOR UPDATE`, [app.user_id])).rows[0];
        if (!profile) { await client.query('ROLLBACK'); open = false; response(res, 409, 'VENDOR_PROFILE_NOT_READY', 'Vendor profile is not ready for KYC review.'); return true; }
        const kyc = (await client.query(`SELECT id,status FROM vendor_kyc WHERE vendor_profile_id=$1 FOR UPDATE`, [profile.id])).rows[0];
        if (!kyc) { await client.query('ROLLBACK'); open = false; response(res, 409, 'VENDOR_KYC_NOT_SUBMITTED', 'Vendor verification documents have not been submitted.'); return true; }
        if (!['submitted', 'under_review'].includes(String(kyc.status || '').toLowerCase())) {
          await client.query('ROLLBACK'); open = false; response(res, 409, 'VENDOR_KYC_ALREADY_DECIDED', 'Vendor verification is no longer awaiting a decision.'); return true;
        }
        await client.query(`UPDATE vendor_kyc SET status=$2,reviewed_at=NOW(),reviewed_by=$3,
            rejection_reason=NULLIF($4,''),updated_at=NOW() WHERE id=$1`, [kyc.id, decision, Number(req.adminSession.staff_id), decision === 'rejected' ? reason : '']);
        await client.query(`UPDATE vendor_profiles SET kyc_status=$2,updated_at=NOW() WHERE id=$1`, [profile.id, decision]);
        await client.query(`UPDATE howdi_vendors SET kyc_status=$2,updated_at=NOW() WHERE id=$1`, [app.converted_vendor_id, decision]);
        if (typeof audit !== 'function') throw new Error('audit unavailable');
        await audit(client, req, 'VENDOR_KYC_DECISION', { application_reference: reference, decision, reason: decision === 'rejected' ? reason : null });
        await client.query('COMMIT'); open = false;
        return sendJSON(res, 200, { status: 'success', applicationReference: reference,
          kyc: { status: decision, reviewedAt: new Date().toISOString(), reason: decision === 'rejected' ? reason : null },
          capability: { status: 'pending', activationRequired: true } });
      } catch {
        if (open) await client.query('ROLLBACK').catch(() => {});
        response(res, 503, 'VENDOR_KYC_REVIEW_UNAVAILABLE', 'Vendor verification could not be updated. No decision was recorded.');
        return true;
      } finally { client.release(); }
    }
    return false;
  }

  async function activate(req, res, reference) {
    if (!(await gate(req, res, true))) return true;
    const client = await pool.connect();
    let open = false;
    try {
      await client.query('BEGIN'); open = true;
      const app = await loadApplication(client, reference, { lock: true });
      if (!app) { await client.query('ROLLBACK'); open = false; response(res, 404, 'APPLICATION_NOT_FOUND', 'Vendor application not found.'); return true; }
      if (String(app.status || '').toLowerCase() !== 'approved' || !app.user_id || !app.converted_vendor_id) {
        await client.query('ROLLBACK'); open = false; response(res, 409, 'VENDOR_APPLICATION_NOT_APPROVED', 'Application approval is required before capability activation.'); return true;
      }
      const independent = await independentReviewer(req, app.user_id);
      if (!independent.ok) {
        await client.query('ROLLBACK'); open = false;
        response(res, independent.status, independent.code, independent.status === 403 ? 'A reviewer cannot activate their own vendor capability.' : 'Independent reviewer verification is temporarily unavailable.'); return true;
      }
      const user = (await client.query(`SELECT id,is_active,account_status FROM users WHERE id=$1 FOR UPDATE`, [app.user_id])).rows[0];
      const profile = (await client.query(`SELECT id,status,kyc_status FROM vendor_profiles WHERE user_id=$1 FOR UPDATE`, [app.user_id])).rows[0];
      const kyc = profile && (await client.query(`SELECT status FROM vendor_kyc WHERE vendor_profile_id=$1 FOR UPDATE`, [profile.id])).rows[0];
      const business = (await client.query(`SELECT id,status,kyc_status,active,catalogue_access FROM howdi_vendors WHERE id=$1 FOR UPDATE`, [app.converted_vendor_id])).rows[0];
      const role = (await client.query(`SELECT id FROM roles WHERE code='VENDOR' AND is_active=TRUE LIMIT 1`)).rows[0];
      const grant = role && (await client.query(`SELECT role_status FROM user_roles WHERE user_id=$1 AND role_id=$2 FOR UPDATE`, [app.user_id, role.id])).rows[0];
      if (!user || user.is_active !== true || String(user.account_status || '').toUpperCase() !== 'ACTIVE') {
        await client.query('ROLLBACK'); open = false; response(res, 409, 'ACCOUNT_NOT_ACTIVE', 'An active account is required for vendor capability activation.'); return true;
      }
      if (!profile || String(profile.status || '').toLowerCase() !== 'active' || !['verified', 'approved'].includes(String(profile.kyc_status || '').toLowerCase()) ||
          !kyc || !['verified', 'approved'].includes(String(kyc.status || '').toLowerCase()) ||
          !business || business.active !== true || !['verified', 'approved'].includes(String(business.kyc_status || '').toLowerCase()) ||
          !['pending', 'active'].includes(String(business.status || '').toLowerCase())) {
        await client.query('ROLLBACK'); open = false; response(res, 409, 'VENDOR_VERIFICATION_INCOMPLETE', 'Approved application, verified documents and active vendor records are required.'); return true;
      }
      if (!role || !grant) {
        await client.query('ROLLBACK'); open = false; response(res, 503, 'VENDOR_CAPABILITY_RECORD_UNAVAILABLE', 'Vendor capability records are unavailable. No activation was recorded.'); return true;
      }
      if (!['pending', 'active'].includes(String(grant.role_status || '').toLowerCase())) {
        await client.query('ROLLBACK'); open = false; response(res, 409, 'VENDOR_CAPABILITY_NOT_ACTIVATABLE', 'A suspended or revoked vendor capability cannot be reactivated through onboarding.'); return true;
      }
      const alreadyActive = String(grant.role_status || '').toUpperCase() === 'ACTIVE' &&
        String(business.status || '').toLowerCase() === 'active' && business.catalogue_access === true;
      if (alreadyActive) {
        await client.query('COMMIT'); open = false;
        return sendJSON(res, 200, { status: 'success', applicationReference: reference,
          capability: { code: 'VENDOR', status: 'ACTIVE' }, catalogue: { status: 'eligible' },
          payout: { status: 'unchanged' }, moneyOperations: 'disabled', alreadyActive: true });
      }
      await client.query(`UPDATE howdi_vendors SET status='active',catalogue_access=TRUE,updated_at=NOW() WHERE id=$1`, [business.id]);
      await client.query(`UPDATE user_roles SET role_status='ACTIVE',decided_at=NOW(),onboarding_state='COMPLETE',rejection_reason=NULL,updated_at=NOW()
        WHERE user_id=$1 AND role_id=$2 AND role_status IN ('PENDING','ACTIVE')`, [app.user_id, role.id]);
      if (typeof audit !== 'function') throw new Error('audit unavailable');
      await audit(client, req, 'VENDOR_CAPABILITY_ACTIVATED', { application_reference: reference, capability: 'VENDOR', catalogue_access: true, payout_status: 'unchanged' });
      await client.query('COMMIT'); open = false;
      return sendJSON(res, 200, { status: 'success', applicationReference: reference,
        capability: { code: 'VENDOR', status: 'ACTIVE' }, catalogue: { status: 'eligible' },
        payout: { status: 'unchanged' }, moneyOperations: 'disabled' });
    } catch {
      if (open) await client.query('ROLLBACK').catch(() => {});
      response(res, 503, 'VENDOR_CAPABILITY_ACTIVATION_UNAVAILABLE', 'Vendor capability could not be activated. No activation was recorded.');
      return true;
    } finally { client.release(); }
  }

  async function handle(req, res, pathname) {
    const kycMatch = KYC_ROUTE.exec(pathname);
    if (kycMatch && ['GET', 'POST'].includes(String(req.method || '').toUpperCase())) {
      if (kycMatch[2] === 'decision' && req.method !== 'POST') return false;
      if (kycMatch[2] === 'document' && req.method !== 'GET') return false;
      if (!APP_REF.test(kycMatch[1])) { response(res, 400, 'INVALID_APPLICATION_REFERENCE', 'A valid public application reference is required.'); return true; }
      return handleKyc(req, res, kycMatch[1], kycMatch[2]);
    }
    const activationMatch = ACTIVATE_ROUTE.exec(pathname);
    if (activationMatch && req.method === 'POST') return activate(req, res, activationMatch[1]);
    return false;
  }

  return { handle };
}

module.exports = { createVendorAdminLifecycle };
