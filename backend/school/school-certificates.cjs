'use strict';

// School-issued certificates are distinct from Learn certificates. This contract is dormant until its owner-reviewed schema
// proposal is installed. All reads and writes run inside the existing tenant-scoped RLS transaction.
const C = require('./school-core.cjs');
const S = require('./school-structure.cjs');
const { OrgError } = require('../org/org-db.cjs');

const TYPES = ['enrolment_confirmation', 'completion', 'transfer'];
const ELIGIBILITY = {
  eligible: ['enrolment_verified', 'completion_record_verified', 'transfer_record_verified'],
  ineligible: ['criteria_not_met', 'source_record_missing', 'duplicate_record'],
};
const DECISIONS = {
  approve: ['school_policy_verified', 'records_complete'],
  reject: ['criteria_not_met', 'source_record_missing', 'duplicate_request'],
};
const REVOKE_REASONS = ['incorrect_record', 'artifact_compromised', 'school_authority_request'];
const CERT_CODE = /^CER-[A-Z2-7]{6}$/;
const CERT_SCHEMA = 'howdi_org.howdi_school_issued_certificates';
const CERT_COLUMNS = [
  'id', 'tenant_id', 'public_code', 'student_id', 'certificate_type', 'state', 'requested_by_user_id', 'requested_at',
  'reviewed_by_user_id', 'reviewed_at', 'review_reason_code', 'decided_by_user_id', 'decided_at', 'decision_reason_code',
  'issuance_started_by_user_id', 'issuance_started_at', 'issuance_outcome', 'artifact_storage_ref', 'artifact_sha256',
  'artifact_mime_type', 'artifact_size_bytes', 'issued_by_user_id', 'issued_at', 'revoked_by_user_id', 'revoked_at',
  'revocation_reason_code', 'replaces_certificate_id', 'reissue_reason_code', 'created_at', 'updated_at',
];

function requireSchool(ctx) {
  if (ctx?.kind !== 'school') throw new OrgError(404, 'NOT_FOUND', 'School certificates are available only in a school Space.');
}

function requireCode(code) {
  if (!CERT_CODE.test(String(code || ''))) throw new OrgError(400, 'INVALID_INPUT', 'Enter a valid certificate code.');
  return String(code);
}

const dto = (r) => ({
  code: r.public_code,
  type: r.certificate_type,
  state: r.state,
  admission_no: r.admission_no || undefined,
  requested_at: r.requested_at || null,
  reviewed_at: r.reviewed_at || null,
  decided_at: r.decided_at || null,
  issued_at: r.issued_at || null,
  revoked_at: r.revoked_at || null,
  replaces: r.replaces_code || null,
});

function createSchoolCertificates({ pool, db, artifacts = null }) {
  async function assertReady() {
    if (!pool) throw new OrgError(503, 'CERTIFICATE_WORKFLOW_UNAVAILABLE', 'School certificates are not available yet.');
    try {
      const row = (await pool.query(`
        SELECT to_regclass($1) IS NOT NULL
          AND (SELECT count(*) = cardinality($2::text[])
               FROM pg_attribute a
               WHERE a.attrelid = to_regclass($1) AND a.attnum > 0 AND NOT a.attisdropped
                 AND a.attname = ANY($2::text[])) AS ready`, [CERT_SCHEMA, CERT_COLUMNS])).rows[0];
      if (row?.ready !== true) throw new Error('schema missing');
    } catch {
      throw new OrgError(503, 'CERTIFICATE_WORKFLOW_UNAVAILABLE', 'School certificates are not available yet.');
    }
  }

  async function getCertificate(q, ctx, code, lock = false) {
    code = requireCode(code);
    const row = (await q.query(`
      SELECT c.*, st.admission_no, st.full_name AS student_name, st.user_id AS student_user_id, prev.public_code AS replaces_code
      FROM ${CERT_SCHEMA} c
      JOIN howdi_org.howdi_school_students st ON st.id = c.student_id AND st.tenant_id = c.tenant_id
      LEFT JOIN ${CERT_SCHEMA} prev ON prev.id = c.replaces_certificate_id AND prev.tenant_id = c.tenant_id
      WHERE c.tenant_id = $1 AND c.public_code = $2${lock ? ' FOR UPDATE OF c' : ''}`, [ctx.tenantId, code])).rows[0];
    if (!row) throw new OrgError(404, 'NOT_FOUND', 'No school certificate has this code.');
    return row;
  }

  async function list(ctx, { state = null, cursor = null } = {}) {
    requireSchool(ctx);
    C.need(ctx, 'certificates.read');
    await assertReady();
    const wanted = state == null || state === '' ? null : C.oneOf(state,
      ['requested', 'eligible', 'ineligible', 'approved', 'rejected', 'issuance_pending', 'issued', 'revoked'], 'the certificate state');
    const after = C.cursorAfter(cursor) || '0';
    return db.asTenant(ctx, async (q) => {
      const rows = (await q.query(`
        SELECT c.id,c.public_code,c.certificate_type,c.state,c.requested_at,c.reviewed_at,c.decided_at,c.issued_at,c.revoked_at,
               st.admission_no,prev.public_code AS replaces_code
        FROM ${CERT_SCHEMA} c
        JOIN howdi_org.howdi_school_students st ON st.id=c.student_id AND st.tenant_id=c.tenant_id
        LEFT JOIN ${CERT_SCHEMA} prev ON prev.id=c.replaces_certificate_id AND prev.tenant_id=c.tenant_id
        WHERE c.tenant_id=$1 AND c.id>$2::bigint AND ($3::text IS NULL OR c.state=$3)
        ORDER BY c.id LIMIT 51`, [ctx.tenantId, after, wanted])).rows;
      const hasMore = rows.length > 50;
      const page = rows.slice(0, 50);
      return { certificates: page.map(dto), next_cursor: hasMore ? C.encodeCursor({ a: String(page[page.length - 1].id) }) : null };
    });
  }

  async function own(ctx) {
    requireSchool(ctx);
    C.need(ctx, 'self.view');
    await assertReady();
    return db.asTenant(ctx, async (q) => {
      const rows = (await q.query(`
        SELECT c.public_code,c.certificate_type,c.state,c.requested_at,c.reviewed_at,c.decided_at,c.issued_at,c.revoked_at,
               prev.public_code AS replaces_code
        FROM ${CERT_SCHEMA} c
        JOIN howdi_org.howdi_school_students st ON st.id=c.student_id AND st.tenant_id=c.tenant_id
        LEFT JOIN ${CERT_SCHEMA} prev ON prev.id=c.replaces_certificate_id AND prev.tenant_id=c.tenant_id
        WHERE c.tenant_id=$1 AND st.user_id=$2
        ORDER BY c.requested_at DESC,c.id DESC LIMIT 50`, [ctx.tenantId, String(ctx.userId)])).rows;
      return { certificates: rows.map(dto) };
    });
  }

  async function detail(ctx, code) {
    requireSchool(ctx);
    await assertReady();
    return db.asTenant(ctx, async (q) => {
      const row = await getCertificate(q, ctx, code);
      const staff = ctx.can('certificates.read');
      const student = ctx.can('self.view') && String(row.student_user_id || '') === String(ctx.userId);
      if (!staff && !student) throw new OrgError(404, 'NOT_FOUND', 'No school certificate has this code.');
      return { certificate: dto(row) };
    });
  }

  async function request(ctx, input) {
    requireSchool(ctx);
    C.need(ctx, 'certificates.request');
    await assertReady();
    const type = C.oneOf(input.type, TYPES, 'the certificate type');
    const admission = C.text(input.admission_no, { field: 'the admission number', min: 1, max: 24, pattern: /^[A-Za-z0-9/-]+$/ });
    return db.asTenant(ctx, async (q) => {
      const row = (await q.query(`
        INSERT INTO ${CERT_SCHEMA} (tenant_id,public_code,student_id,certificate_type,requested_by_user_id)
        SELECT $1,$2,st.id,$3,$4
        FROM howdi_org.howdi_school_students st
        WHERE st.tenant_id=$1 AND st.admission_no=$5
        RETURNING public_code,certificate_type,state,requested_at`,
      [ctx.tenantId, C.newCode('CER'), type, String(ctx.userId), admission])).rows[0];
      if (!row) throw new OrgError(404, 'STUDENT_NOT_FOUND', 'No student has that admission number in this school.');
      await S.audit(q, ctx, 'school.certificate_requested', 'certificate', row.public_code, { type, state: row.state });
      return { certificate: dto(row) };
    }).catch((e) => {
      if (e?.code === '23505' && e?.constraint === 'howdi_school_cert_open_request_uq') {
        throw new OrgError(409, 'REQUEST_ALREADY_OPEN', 'An open request already exists for this certificate type and student.');
      }
      throw e;
    });
  }

  async function review(ctx, code, input) {
    requireSchool(ctx);
    C.need(ctx, 'certificates.review');
    await assertReady();
    const outcome = C.oneOf(input.outcome, Object.keys(ELIGIBILITY), 'the eligibility outcome');
    const reason = C.oneOf(input.reason_code, ELIGIBILITY[outcome], 'the review reason');
    return db.asTenant(ctx, async (q) => {
      const prior = await getCertificate(q, ctx, code, true);
      if (prior.state !== 'requested') throw new OrgError(409, 'ILLEGAL_TRANSITION', 'Only a new request can receive an eligibility review.');
      if (String(prior.requested_by_user_id) === String(ctx.userId)) throw new OrgError(403, 'SECOND_PERSON_REQUIRED', 'A different school staff member must review this request.');
      const state = outcome === 'eligible' ? 'eligible' : 'ineligible';
      const row = (await q.query(`UPDATE ${CERT_SCHEMA}
        SET state=$2,reviewed_by_user_id=$3,reviewed_at=now(),review_reason_code=$4,updated_at=now()
        WHERE tenant_id=$1 AND id=$5 AND state='requested'
        RETURNING public_code,certificate_type,state,requested_at,reviewed_at`,
      [ctx.tenantId, state, String(ctx.userId), reason, prior.id])).rows[0];
      if (!row) throw new OrgError(409, 'ILLEGAL_TRANSITION', 'This request changed while it was being reviewed.');
      await S.audit(q, ctx, 'school.certificate_eligibility_reviewed', 'certificate', row.public_code, { state, reason_code: reason });
      return { certificate: dto(row) };
    });
  }

  async function decide(ctx, code, input) {
    requireSchool(ctx);
    C.need(ctx, 'certificates.approve');
    await assertReady();
    const decision = C.oneOf(input.decision, Object.keys(DECISIONS), 'the certificate decision');
    const reason = C.oneOf(input.reason_code, DECISIONS[decision], 'the decision reason');
    return db.asTenant(ctx, async (q) => {
      const prior = await getCertificate(q, ctx, code, true);
      if (prior.state !== 'eligible') throw new OrgError(409, 'ILLEGAL_TRANSITION', 'Only an eligibility-cleared request can be approved or rejected.');
      if ([prior.requested_by_user_id, prior.reviewed_by_user_id].some((id) => String(id) === String(ctx.userId))) {
        throw new OrgError(403, 'SECOND_PERSON_REQUIRED', 'The requester and eligibility reviewer cannot decide this request.');
      }
      const state = decision === 'approve' ? 'approved' : 'rejected';
      const row = (await q.query(`UPDATE ${CERT_SCHEMA}
        SET state=$2,decided_by_user_id=$3,decided_at=now(),decision_reason_code=$4,updated_at=now()
        WHERE tenant_id=$1 AND id=$5 AND state='eligible'
        RETURNING public_code,certificate_type,state,requested_at,reviewed_at,decided_at`,
      [ctx.tenantId, state, String(ctx.userId), reason, prior.id])).rows[0];
      if (!row) throw new OrgError(409, 'ILLEGAL_TRANSITION', 'This request changed while a decision was being recorded.');
      await S.audit(q, ctx, decision === 'approve' ? 'school.certificate_approved' : 'school.certificate_rejected',
        'certificate', row.public_code, { state, reason_code: reason });
      return { certificate: dto(row) };
    });
  }

  async function issue(ctx, code) {
    requireSchool(ctx);
    C.need(ctx, 'certificates.issue');
    await assertReady();
    if (!artifacts || typeof artifacts.issue !== 'function') {
      throw new OrgError(503, 'CERTIFICATE_ARTIFACT_UNAVAILABLE', 'Private certificate storage is not configured.');
    }
    const claimed = await db.asTenant(ctx, async (q) => {
      const prior = await getCertificate(q, ctx, code, true);
      if (prior.state !== 'approved') throw new OrgError(409, 'ILLEGAL_TRANSITION', 'Only an approved certificate can be issued.');
      if (String(prior.decided_by_user_id) !== String(ctx.userId)) throw new OrgError(403, 'ISSUER_MUST_BE_APPROVER', 'The approving authority must complete issuance.');
      const row = (await q.query(`UPDATE ${CERT_SCHEMA}
        SET state='issuance_pending',issuance_started_by_user_id=$3,issuance_started_at=now(),issuance_outcome='started',updated_at=now()
        WHERE tenant_id=$1 AND id=$2 AND state='approved'
        RETURNING id,public_code,certificate_type,student_id`, [ctx.tenantId, prior.id, String(ctx.userId)])).rows[0];
      if (!row) throw new OrgError(409, 'ILLEGAL_TRANSITION', 'This certificate is already being issued or has changed state.');
      await S.audit(q, ctx, 'school.certificate_issuance_started', 'certificate', row.public_code, { state: 'issuance_pending' });
      return { ...row, student_name: prior.student_name, admission_no: prior.admission_no };
    });

    // Provider calls are idempotency-keyed by the school certificate code. Any uncertain result remains issuance_pending;
    // it is deliberately not retried automatically and requires owner reconciliation.
    let artifact;
    try {
      artifact = await artifacts.issue({ tenantCode: ctx.code, certificateCode: claimed.public_code,
        certificateType: claimed.certificate_type, student: { name: claimed.student_name, admissionNo: claimed.admission_no },
        idempotencyKey: claimed.public_code });
    } catch {
      await recordUncertainIssue(ctx, claimed.public_code);
      throw new OrgError(503, 'ISSUANCE_RECONCILIATION_REQUIRED', 'The artifact result is unresolved. Do not retry until the private store is reconciled.');
    }
    if (!artifact || artifact.accepted !== true || typeof artifact.storageRef !== 'string' ||
        !/^artifact:[A-Za-z0-9][A-Za-z0-9._:/-]{0,500}$/.test(artifact.storageRef) || artifact.storageRef.includes('..') ||
        !/^[a-f0-9]{64}$/i.test(String(artifact.sha256 || '')) || artifact.mimeType !== 'application/pdf' ||
        !Number.isSafeInteger(artifact.sizeBytes) || artifact.sizeBytes < 1 || artifact.sizeBytes > 10_000_000) {
      await recordUncertainIssue(ctx, claimed.public_code);
      throw new OrgError(503, 'ISSUANCE_RECONCILIATION_REQUIRED', 'The private artifact response is unresolved. Do not retry until it is reconciled.');
    }
    try {
      return await db.asTenant(ctx, async (q) => {
        const row = (await q.query(`UPDATE ${CERT_SCHEMA}
          SET state='issued',issuance_outcome='accepted',artifact_storage_ref=$3,artifact_sha256=decode($4,'hex'),artifact_mime_type=$5,artifact_size_bytes=$6,
              issued_by_user_id=$7,issued_at=now(),updated_at=now()
          WHERE tenant_id=$1 AND public_code=$2 AND state='issuance_pending' AND issuance_started_by_user_id=$7
          RETURNING public_code,certificate_type,state,requested_at,reviewed_at,decided_at,issued_at`,
        [ctx.tenantId, claimed.public_code, artifact.storageRef, artifact.sha256, artifact.mimeType, artifact.sizeBytes, String(ctx.userId)])).rows[0];
        if (!row) throw new OrgError(409, 'ISSUANCE_RECONCILIATION_REQUIRED', 'The artifact was accepted but the certificate record did not finalize.');
        await S.audit(q, ctx, 'school.certificate_issued', 'certificate', row.public_code, { state: 'issued', artifact_sha256: artifact.sha256 });
        return { certificate: dto(row) };
      });
    } catch {
      throw new OrgError(503, 'ISSUANCE_RECONCILIATION_REQUIRED', 'The artifact was accepted but its database record is unresolved. Do not retry.');
    }
  }

  async function revoke(ctx, code, input) {
    C.need(ctx, 'certificates.revoke');
    await assertReady();
    const reason = C.oneOf(input.reason_code, REVOKE_REASONS, 'the revocation reason');
    return db.asTenant(ctx, async (q) => {
      const prior = await getCertificate(q, ctx, code, true);
      if (prior.state !== 'issued') throw new OrgError(409, 'ILLEGAL_TRANSITION', 'Only an issued certificate can be revoked.');
      const row = (await q.query(`UPDATE ${CERT_SCHEMA}
        SET state='revoked',revoked_by_user_id=$3,revoked_at=now(),revocation_reason_code=$4,updated_at=now()
        WHERE tenant_id=$1 AND id=$2 AND state='issued'
        RETURNING public_code,certificate_type,state,requested_at,reviewed_at,decided_at,issued_at,revoked_at`,
      [ctx.tenantId, prior.id, String(ctx.userId), reason])).rows[0];
      if (!row) throw new OrgError(409, 'ILLEGAL_TRANSITION', 'This certificate changed while revocation was being recorded.');
      await S.audit(q, ctx, 'school.certificate_revoked', 'certificate', row.public_code, { state: 'revoked', reason_code: reason });
      return { certificate: dto(row) };
    });
  }

  async function reissue(ctx, code, input) {
    requireSchool(ctx);
    C.need(ctx, 'certificates.request');
    await assertReady();
    const reason = C.oneOf(input.reason_code, ['corrected_record', 'replacement_copy'], 'the reissue reason');
    return db.asTenant(ctx, async (q) => {
      const old = await getCertificate(q, ctx, code, true);
      if (old.state !== 'revoked') throw new OrgError(409, 'ILLEGAL_TRANSITION', 'A replacement request requires a revoked certificate.');
      const row = (await q.query(`
        INSERT INTO ${CERT_SCHEMA} (tenant_id,public_code,student_id,certificate_type,requested_by_user_id,replaces_certificate_id,reissue_reason_code)
        VALUES($1,$2,$3,$4,$5,$6,$7)
        RETURNING public_code,certificate_type,state,requested_at,replaces_certificate_id`,
      [ctx.tenantId, C.newCode('CER'), old.student_id, old.certificate_type, String(ctx.userId), old.id, reason])).rows[0];
      const out = { ...row, admission_no: old.admission_no, replaces_code: old.public_code };
      await S.audit(q, ctx, 'school.certificate_reissue_requested', 'certificate', row.public_code, { type: row.certificate_type, reason_code: reason, replaces: old.public_code });
      return { certificate: dto(out) };
    }).catch((e) => {
      if (e?.code === '23505' && e?.constraint === 'howdi_school_cert_open_request_uq') {
        throw new OrgError(409, 'REQUEST_ALREADY_OPEN', 'An open request already exists for this certificate type and student.');
      }
      throw e;
    });
  }

  async function verify(ctx, code) {
    requireSchool(ctx);
    C.need(ctx, 'certificates.verify');
    await assertReady();
    code = requireCode(code);
    return db.asTenant(ctx, async (q) => {
      const row = (await q.query(`SELECT public_code,certificate_type,state,issued_at,revoked_at
        FROM ${CERT_SCHEMA} WHERE tenant_id=$1 AND public_code=$2`, [ctx.tenantId, code])).rows[0];
      if (!row) throw new OrgError(404, 'NOT_FOUND', 'No school certificate has this code.');
      const valid = row.state === 'issued' && row.revoked_at == null;
      await S.audit(q, ctx, 'school.certificate_verified', 'certificate', row.public_code, { valid, state: row.state });
      return { verification: { code: row.public_code, type: row.certificate_type, valid, state: row.state, issued_at: row.issued_at || null } };
    });
  }

  async function download(ctx, code) {
    requireSchool(ctx);
    await assertReady();
    if (!artifacts || typeof artifacts.createDownloadUrl !== 'function') {
      throw new OrgError(503, 'CERTIFICATE_ARTIFACT_UNAVAILABLE', 'Private certificate storage is not configured.');
    }
    return db.asTenant(ctx, async (q) => {
      const row = await getCertificate(q, ctx, code);
      const staff = ctx.can('certificates.download');
      const ownStudent = ctx.can('self.view') && String(row.student_user_id || '') === String(ctx.userId);
      if (!staff && !ownStudent) throw new OrgError(404, 'NOT_FOUND', 'No school certificate has this code.');
      if (row.state !== 'issued' || row.revoked_at) throw new OrgError(404, 'NOT_FOUND', 'This certificate is not available for download.');
      const link = await artifacts.createDownloadUrl({ storageRef: row.artifact_storage_ref, expiresInSeconds: 90 });
      const expires = Date.parse(link?.expiresAt || '');
      if (typeof link?.url !== 'string' || !link.url.startsWith('https://') ||
          typeof artifacts.isApprovedDownloadUrl !== 'function' || artifacts.isApprovedDownloadUrl(link.url) !== true ||
          !Number.isFinite(expires) || expires > Date.now() + 5 * 60_000 || expires <= Date.now()) {
        throw new OrgError(503, 'CERTIFICATE_ARTIFACT_UNAVAILABLE', 'A private download link could not be created.');
      }
      await S.audit(q, ctx, 'school.certificate_download_link_issued', 'certificate', row.public_code, { expires_in_seconds: 90 });
      return { download: { url: link.url, expires_at: new Date(expires).toISOString() } };
    });
  }

  async function recordUncertainIssue(ctx, code) {
    try {
      await db.asTenant(ctx, async (q) => {
        const row = (await q.query(`UPDATE ${CERT_SCHEMA}
          SET issuance_outcome='uncertain',updated_at=now()
          WHERE tenant_id=$1 AND public_code=$2 AND state='issuance_pending' AND issuance_started_by_user_id=$3
          RETURNING public_code`, [ctx.tenantId, code, String(ctx.userId)])).rows[0];
        if (row) await S.audit(q, ctx, 'school.certificate_issuance_uncertain', 'certificate', row.public_code, { state: 'issuance_pending' });
      });
    } catch {
      // The committed claim remains issuance_pending; never retry or report success when uncertainty cannot be recorded.
    }
  }

  return { list, own, detail, request, review, decide, issue, revoke, reissue, verify, download };
}

module.exports = { createSchoolCertificates, TYPES, ELIGIBILITY, DECISIONS, REVOKE_REASONS };
