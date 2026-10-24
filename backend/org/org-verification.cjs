'use strict';
// Organisation verification (migration 0029): organisation details, verified representative contact, evidence of authority,
// resubmission after a correction request, and what the applicant may see of HOWDI's decisions.
// Every write runs as the signed-in applicant (row-level security) and is audited in the organisation's hash chain.
// Free text never enters the audit trail; files never leave the private store except to a named HOWDI reviewer.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { OrgError, isId } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');

const REG_TYPES = ['gstin', 'cin', 'llpin', 'udyam', 'shop_establishment', 'society', 'trust', 'school_udise', 'other', 'not_registered'];
const EVIDENCE_TYPES = ['registration_certificate', 'authorisation_letter', 'board_resolution', 'partnership_deed', 'trust_deed', 'gst_certificate', 'other'];
const MIMES = { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const MAX_FILE = 4 * 1024 * 1024;
const MAX_EVIDENCE_PER_REVISION = 5;
const CODE_RE = /^ORG-[A-Z2-7]{6}$/;
const REF_RE = /^EVD-[A-Z2-7]{6}$/;
const evidenceDir = () => process.env.HOWDI_ORG_EVIDENCE_DIR || path.join(__dirname, '..', 'private_uploads', 'org_authority_evidence');
const REASON_TEXT = {
  documents_incomplete: 'Some documents are missing. Add the missing evidence and resubmit.',
  documents_unreadable: 'A document could not be read. Upload a clear copy and resubmit.',
  details_mismatch: 'The details do not match the documents. Correct them and resubmit.',
  ineligible_business: 'This organisation is not eligible.',
  documents_invalid: 'The documents could not be accepted.',
  duplicate_application: 'This organisation already has an application.',
  applicant_withdrew: 'The application was withdrawn.',
  documents_verified: 'Your details and documents were verified.',
  review_started: 'HOWDI has started reviewing your application.',
  correction_received: 'Your corrections are being reviewed.',
};

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const newRef = () => { const b = crypto.randomBytes(6); let s = 'EVD-'; for (let i = 0; i < 6; i += 1) s += B32[b[i] % 32]; return s; };
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max + 1);

function validateDetails(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new OrgError(400, 'DETAILS_REQUIRED', 'Add the organisation details.');
  const out = {
    legal_name: clean(d.legal_name, 160),
    registration_type: clean(d.registration_type, 30).toLowerCase(),
    registration_number: d.registration_number == null || d.registration_number === '' ? null : clean(d.registration_number, 40).toUpperCase().replace(/\s+/g, ''),
    address_line: clean(d.address_line, 200), city: clean(d.city, 80), state: clean(d.state, 80), pincode: clean(d.pincode, 6),
  };
  if (out.legal_name.length < 2 || out.legal_name.length > 160) throw new OrgError(400, 'INVALID_LEGAL_NAME', 'Enter the registered name (2–160 characters).');
  if (!REG_TYPES.includes(out.registration_type)) throw new OrgError(400, 'INVALID_REGISTRATION_TYPE', 'Choose a registration type.');
  if (out.registration_type === 'not_registered') out.registration_number = null;
  else if (!out.registration_number || !/^[A-Z0-9/-]{3,40}$/.test(out.registration_number)) throw new OrgError(400, 'INVALID_REGISTRATION_NUMBER', 'Enter the registration number (letters, digits, / or -).');
  if (out.address_line.length < 3 || out.address_line.length > 200) throw new OrgError(400, 'INVALID_ADDRESS', 'Enter the organisation address.');
  if (out.city.length < 2 || out.city.length > 80) throw new OrgError(400, 'INVALID_CITY', 'Enter the city.');
  if (out.state.length < 2 || out.state.length > 80) throw new OrgError(400, 'INVALID_STATE', 'Enter the state.');
  if (!/^[1-9][0-9]{5}$/.test(out.pincode)) throw new OrgError(400, 'INVALID_PINCODE', 'Enter a 6-digit PIN code.');
  return out;
}

// The declared type must match the file's own signature (never trust the name or the declared MIME alone).
function sniffOk(buf, mime) {
  if (mime === 'application/pdf') return buf.slice(0, 5).toString('latin1') === '%PDF-';
  if (mime === 'image/png') return buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mime === 'image/jpeg') return buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mime === 'image/webp') return buf.length > 12 && buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP';
  return false;
}

async function insertDetails(q, tenantId, d) {
  await q.query(
    `INSERT INTO howdi_org.howdi_org_application_details (tenant_id, legal_name, registration_type, registration_number, address_line, city, state, pincode)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [tenantId, d.legal_name, d.registration_type, d.registration_number, d.address_line, d.city, d.state, d.pincode]);
}

async function ownTenant(q, userId, code) {
  if (typeof code !== 'string' || !CODE_RE.test(code)) throw new OrgError(404, 'NOT_FOUND', 'Application not found.');
  const t = (await q.query(`SELECT id, public_code, status, kind FROM howdi_org.howdi_org_tenants WHERE public_code = $1 AND created_by_user_id = $2`, [code, String(userId)])).rows[0];
  if (!t) throw new OrgError(404, 'NOT_FOUND', 'Application not found.');
  return t;
}

async function addEvidence(db, { userId, code, evidenceType, description, file }) {
  if (!isId(userId)) throw new OrgError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
  const type = clean(evidenceType, 30).toLowerCase();
  if (!EVIDENCE_TYPES.includes(type)) throw new OrgError(400, 'INVALID_EVIDENCE_TYPE', 'Choose what kind of document this is.');
  const desc = clean(description, 200);
  if (desc.length < 3 || desc.length > 200) throw new OrgError(400, 'INVALID_DESCRIPTION', 'Say what the document shows (3–200 characters).');
  const m = file && typeof file.dataUrl === 'string' ? file.dataUrl.match(/^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=]+)$/i) : null;
  const mime = m ? m[1].toLowerCase() : '';
  if (!m || !MIMES[mime]) throw new OrgError(400, 'FILE_TYPE', 'Upload a PDF, JPG, PNG or WEBP file.');
  const raw = Buffer.from(m[2], 'base64');
  if (!raw.length || raw.length > MAX_FILE) throw new OrgError(400, 'FILE_SIZE', 'The file must be 4 MB or smaller.');
  if (!sniffOk(raw, mime)) throw new OrgError(400, 'FILE_CONTENT', 'The file does not match its type. Upload the original document.');
  const name = clean(file.name || 'document', 120).replace(/[\\/]/g, '_') || 'document';
  const key = `${crypto.randomBytes(16).toString('hex')}${MIMES[mime]}`;
  const sha = crypto.createHash('sha256').update(raw).digest('hex');
  const dir = evidenceDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const fp = path.join(dir, key);
  fs.writeFileSync(fp, raw, { mode: 0o600, flag: 'wx' });
  try {
    return await db.asUser(userId, async (q) => {
      const t = await ownTenant(q, userId, code);
      if (!['applied', 'correction_requested'].includes(t.status)) throw new OrgError(409, 'NOT_EDITABLE', 'Documents can be added only while the application is open to you.');
      const det = (await q.query(`SELECT revision FROM howdi_org.howdi_org_application_details WHERE tenant_id = $1`, [t.id])).rows[0];
      const revision = (det ? det.revision : 1) + (t.status === 'correction_requested' ? 1 : 0);
      const n = (await q.query(`SELECT count(*)::int AS n FROM howdi_org.howdi_org_authority_evidence WHERE tenant_id = $1 AND revision = $2`, [t.id, revision])).rows[0].n;
      if (n >= MAX_EVIDENCE_PER_REVISION) throw new OrgError(409, 'TOO_MANY_DOCUMENTS', `Up to ${MAX_EVIDENCE_PER_REVISION} documents per submission.`);
      let ref;
      for (let i = 0; i < 5 && !ref; i += 1) {
        const r = await q.query(
          `INSERT INTO howdi_org.howdi_org_authority_evidence (public_ref, tenant_id, revision, evidence_type, description, file_name, file_mime, file_size, file_sha256, storage_key, uploaded_by_user_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (public_ref) DO NOTHING RETURNING public_ref`,
          [newRef(), t.id, revision, type, desc, name, mime, raw.length, sha, key, String(userId)]);
        ref = r.rows[0] && r.rows[0].public_ref;
      }
      if (!ref) throw new OrgError(503, 'REF_UNAVAILABLE', 'Please try again.');
      await q.setScope('tenant', { tenantId: t.id, userId });
      await appendAudit(q, { tenantId: t.id, actorKind: 'member', actorUserId: userId, action: 'evidence.added',
        subjectType: 'evidence', subjectRef: ref, detail: { evidence_type: type, revision, sha256: sha } });
      return { ref, evidence_type: type, description: desc, file_name: name, revision };
    });
  } catch (e) {
    try { fs.unlinkSync(fp); } catch { /* already gone */ }
    throw e;
  }
}

async function resubmit(db, { userId, code, details, positionTitle }) {
  if (!isId(userId)) throw new OrgError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
  const d = validateDetails(details);
  const position = clean(positionTitle, 80);
  if (position.length < 2 || position.length > 80) throw new OrgError(400, 'INVALID_POSITION', 'Enter your position in the organisation (2–80 characters).');
  return db.asUser(userId, async (q) => {
    const t = await ownTenant(q, userId, code);
    if (t.status !== 'correction_requested') throw new OrgError(409, 'NOT_EDITABLE', 'Only an application with a correction request can be resubmitted.');
    const det = (await q.query(`SELECT revision FROM howdi_org.howdi_org_application_details WHERE tenant_id = $1 FOR UPDATE`, [t.id])).rows[0];
    if (!det) throw new OrgError(409, 'DETAILS_MISSING', 'This application has no details to update.');
    const revision = det.revision + 1;
    const ev = (await q.query(`SELECT count(*)::int AS n FROM howdi_org.howdi_org_authority_evidence WHERE tenant_id = $1`, [t.id])).rows[0].n;
    if (ev < 1) throw new OrgError(409, 'EVIDENCE_REQUIRED', 'Add evidence of your authority before resubmitting.');
    await q.query(
      `UPDATE howdi_org.howdi_org_application_details SET revision = $2, legal_name = $3, registration_type = $4, registration_number = $5,
         address_line = $6, city = $7, state = $8, pincode = $9, updated_at = now() WHERE tenant_id = $1`,
      [t.id, revision, d.legal_name, d.registration_type, d.registration_number, d.address_line, d.city, d.state, d.pincode]);
    const up = await q.query(`UPDATE howdi_org.howdi_org_tenant_representatives SET position_title = $2, contact_verified_at = now(), contact_channel = 'phone'
                              WHERE tenant_id = $1 AND user_id = $3`, [t.id, position, String(userId)]);
    if (up.rowCount !== 1) throw new OrgError(409, 'REPRESENTATIVE_MISSING', 'This application has no representative to update.');
    await q.query(`UPDATE howdi_org.howdi_org_tenants SET status = 'applied', updated_at = now() WHERE id = $1`, [t.id]);
    await q.setScope('tenant', { tenantId: t.id, userId });
    await appendAudit(q, { tenantId: t.id, actorKind: 'member', actorUserId: userId, action: 'tenant.resubmitted',
      subjectType: 'tenant', subjectRef: t.public_code, detail: { revision } });
    return { code: t.public_code, status: 'applied', revision };
  });
}

// What the applicant sees about each application: details, documents (metadata), representative state, latest decision.
async function applicationExtras(q, tenantIds) {
  if (!tenantIds.length) return new Map();
  const det = (await q.query(`SELECT * FROM howdi_org.howdi_org_application_details WHERE tenant_id = ANY($1::bigint[])`, [tenantIds])).rows;
  const ev = (await q.query(`SELECT tenant_id, public_ref, revision, evidence_type, description, file_name, created_at FROM howdi_org.howdi_org_authority_evidence WHERE tenant_id = ANY($1::bigint[]) ORDER BY created_at`, [tenantIds])).rows;
  const rv = (await q.query(`SELECT DISTINCT ON (tenant_id) tenant_id, decision, reason_code, decided_at FROM howdi_org.howdi_org_reviews WHERE tenant_id = ANY($1::bigint[]) ORDER BY tenant_id, decided_at DESC, id DESC`, [tenantIds])).rows;
  const out = new Map(tenantIds.map((id) => [String(id), { details: null, evidence: [], decision: null }]));
  for (const d of det) out.get(String(d.tenant_id)).details = { revision: d.revision, legal_name: d.legal_name, registration_type: d.registration_type, registration_number: d.registration_number, address_line: d.address_line, city: d.city, state: d.state, pincode: d.pincode };
  for (const e of ev) out.get(String(e.tenant_id)).evidence.push({ ref: e.public_ref, revision: e.revision, evidence_type: e.evidence_type, description: e.description, file_name: e.file_name, added_at: new Date(e.created_at).toISOString() });
  for (const r of rv) out.get(String(r.tenant_id)).decision = { decision: r.decision, reason_code: r.reason_code, reason: REASON_TEXT[r.reason_code] || null, decided_at: new Date(r.decided_at).toISOString() };
  return out;
}

const hasVerificationTables = async (q) => (await q.query(`SELECT to_regclass('howdi_org.howdi_org_reviews') IS NOT NULL AS ok`)).rows[0].ok;

// Admin side: what must be true before an approval, and the immutable review record.
const REQUIRED_CHECKS = ['details_ok', 'identity_ok', 'contact_ok', 'authority_ok'];
const sanitizeChecks = (c) => Object.fromEntries(REQUIRED_CHECKS.map((k) => [k, !!(c && typeof c === 'object' && c[k] === true)]));
async function approvalGaps(q, tenantId, checks) {
  const gaps = [];
  if (!(await q.query(`SELECT 1 FROM howdi_org.howdi_org_application_details WHERE tenant_id = $1`, [tenantId])).rows[0]) gaps.push('organisation_details');
  const rep = (await q.query(`SELECT contact_verified_at FROM howdi_org.howdi_org_tenant_representatives WHERE tenant_id = $1`, [tenantId])).rows[0];
  if (!rep || !rep.contact_verified_at) gaps.push('verified_contact');
  if ((await q.query(`SELECT count(*)::int AS n FROM howdi_org.howdi_org_authority_evidence WHERE tenant_id = $1`, [tenantId])).rows[0].n < 1) gaps.push('evidence_of_authority');
  const c = sanitizeChecks(checks);
  for (const k of REQUIRED_CHECKS) if (!c[k]) gaps.push(`check:${k}`);
  return gaps;
}
async function recordReview(q, { tenantId, decision, reasonCode, checks, admin }) {
  const det = (await q.query(`SELECT revision FROM howdi_org.howdi_org_application_details WHERE tenant_id = $1`, [tenantId])).rows[0];
  await q.query(`INSERT INTO howdi_org.howdi_org_reviews (tenant_id, revision, decision, reason_code, checks, reviewer_admin) VALUES ($1,$2,$3,$4,$5,$6)`,
    [tenantId, det ? det.revision : 1, decision, reasonCode, JSON.stringify(sanitizeChecks(checks)), admin]);
}

module.exports = {
  REG_TYPES, EVIDENCE_TYPES, MIMES, MAX_FILE, MAX_EVIDENCE_PER_REVISION, REF_RE, REASON_TEXT, REQUIRED_CHECKS, evidenceDir,
  validateDetails, insertDetails, sniffOk, addEvidence, resubmit, applicationExtras, hasVerificationTables, approvalGaps, recordReview, sanitizeChecks,
};
