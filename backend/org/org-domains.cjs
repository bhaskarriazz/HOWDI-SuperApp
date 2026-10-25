'use strict';
// Organisation OS — domain onboarding foundations on the shared kernel (founder batch 24 Oct 2026, steps J–P).
//   J  guardian relationships between two identities (consent-based; many-to-many)
//   K  teacher linking = invitation kind 'teacher' (org-people) + capability verification here when the organisation requires it
//   L–P vendor/store, vehicle showroom, pharmacy, rider (unchanged, preview), ambulance provider: one organisation kernel, one branch
//       hierarchy, per-branch licences with expiry, member capability verification, explicit operational state decided by HOWDI.
// Nothing here activates a capability from a persona, a kind or a role: every operating permission is a verified, expiring record.
const crypto = require('crypto');
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const need = (ctx, cap) => { if (!ctx.can(cap)) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const text = (v, field, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${field}.`); return t; };
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const newCode = (prefix) => prefix + '-' + Array.from(crypto.randomBytes(8), (b) => ALPHA[b % 32]).join('');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const audit = (q, ctx, action, subjectType, subjectRef, detail = {}) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType, subjectRef, detail });
const RELATIONS = ['mother', 'father', 'guardian', 'grandparent', 'sibling', 'other'];
const SCOPES = ['view', 'pay', 'consent'];
// Which licence types a regulated kind needs on EVERY operating branch before HOWDI may mark it operational (foundation list;
// the legal list is a founder / compliance decision and is NOT asserted here as complete).
const REQUIRED_LICENCES = { pharmacy: ['drug_licence'], ambulance_provider: ['ambulance_permit', 'vehicle_fitness'], vehicle_showroom: ['dealer_authorisation'] };
const MEMBER_CAPS = { pharmacist: 'pharmacist', emergency_driver: 'driver', emergency_medical: 'medical_staff', vehicle_sales: 'sales', teacher: 'teacher' };

// ---------- J. guardian relationships (user scope) ----------
async function myRelationships(db, userId) {
  return db.asUser(userId, async (q) => {
    const rows = (await q.query(`SELECT public_code, guardian_user_id, learner_user_id, relation, status, scopes, proposed_by, verified_method, created_at, activated_at FROM howdi_org.howdi_guardian_relationships WHERE guardian_user_id = $1 OR learner_user_id = $1 ORDER BY id DESC`, [String(userId)])).rows;
    return rows.map((r) => ({ relationship: r.public_code, role: String(r.guardian_user_id) === String(userId) ? 'guardian' : 'learner', other_user_id: String(r.guardian_user_id) === String(userId) ? r.learner_user_id : r.guardian_user_id, relation: r.relation, status: r.status, scopes: r.scopes, proposed_by: r.proposed_by, verified_method: r.verified_method, since: r.created_at, active_since: r.activated_at }));
  });
}
// A guardian proposes to a learner (by @handle, resolved by the route) or a learner proposes a guardian. The OTHER side accepts.
async function proposeRelationship(db, userId, { otherUserId, as, relation, scopes }) {
  if (!['guardian', 'learner'].includes(as)) throw new OrgError(400, 'INVALID_INPUT', 'Say whether you are the guardian or the learner.');
  if (!RELATIONS.includes(relation)) throw new OrgError(400, 'INVALID_INPUT', 'Choose a relation.');
  if (!otherUserId || String(otherUserId) === String(userId)) throw new OrgError(400, 'INVALID_PERSON', 'Choose another HOWDI account.');
  const sc = Array.isArray(scopes) ? scopes.filter((s) => SCOPES.includes(s)) : ['view']; if (!sc.includes('view')) sc.unshift('view');
  const g = as === 'guardian' ? String(userId) : String(otherUserId); const l = as === 'guardian' ? String(otherUserId) : String(userId);
  return db.asUser(userId, async (q) => {
    const code = newCode('GRL');
    const r = await q.query(`INSERT INTO howdi_org.howdi_guardian_relationships (public_code, guardian_user_id, learner_user_id, relation, proposed_by, scopes) VALUES ($1, $2, $3, $4, $5, $6::jsonb) ON CONFLICT DO NOTHING RETURNING public_code`, [code, g, l, relation, as, JSON.stringify(sc)]).catch((e) => { if (e.code === '23505') return { rows: [] }; throw e; });
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_PROPOSED', 'A relationship between these two accounts is already proposed or active.');
    return { relationship: code, status: 'proposed', awaiting: as === 'guardian' ? 'learner' : 'guardian' };
  });
}
async function respondRelationship(db, userId, { relationship, accept }) {
  return db.asUser(userId, async (q) => {
    const r = (await q.query(`SELECT id, guardian_user_id, learner_user_id, proposed_by, status FROM howdi_org.howdi_guardian_relationships WHERE public_code = $1 FOR UPDATE`, [String(relationship || '')])).rows[0];
    if (!r || r.status !== 'proposed') throw new OrgError(404, 'NOT_FOUND', 'No open proposal with that code.');
    const responder = String(r.guardian_user_id) === String(userId) ? 'guardian' : 'learner';
    if (responder === r.proposed_by) throw new OrgError(403, 'OTHER_SIDE_ACCEPTS', 'The other person must accept this.');
    await q.query(`UPDATE howdi_org.howdi_guardian_relationships SET status = $2::text, verified_method = CASE WHEN $2::text = 'active' THEN 'learner_accept' END, activated_at = CASE WHEN $2::text = 'active' THEN now() END, ended_at = CASE WHEN $2::text = 'rejected' THEN now() END WHERE id = $1`, [r.id, accept ? 'active' : 'rejected']);
    return { relationship: String(relationship), status: accept ? 'active' : 'rejected' };
  });
}
async function endRelationship(db, userId, { relationship }) {
  return db.asUser(userId, async (q) => {
    const r = await q.query(`UPDATE howdi_org.howdi_guardian_relationships SET status = 'withdrawn', ended_at = now() WHERE public_code = $1 AND status IN ('proposed', 'active') AND (guardian_user_id = $2 OR learner_user_id = $2) RETURNING public_code`, [String(relationship || ''), String(userId)]);
    if (!r.rows[0]) throw new OrgError(404, 'NOT_FOUND', 'No active relationship with that code.');
    return { relationship: String(relationship), status: 'withdrawn' };
  });
}
// Guardian permission comes from the ACTIVE relationship and its scopes, never from having paid for something.
async function guardianScopes(q, guardianUserId, learnerUserId) {
  const r = (await q.query(`SELECT scopes FROM howdi_org.howdi_guardian_relationships WHERE guardian_user_id = $1 AND learner_user_id = $2 AND status = 'active'`, [String(guardianUserId), String(learnerUserId)])).rows[0];
  return r ? r.scopes : null;
}

// ---------- L–P. branch licences, operational verification, member capabilities, public profile (tenant scope) ----------
async function listLicences(db, ctx) {
  need(ctx, 'structure.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT l.public_code AS licence, br.code AS branch, l.licence_type, l.issued_by, l.valid_from, l.valid_to, l.status, l.verified_at, br.verification_status AS branch_status
    FROM howdi_org.howdi_org_branch_licences l JOIN howdi_org.howdi_org_branches br ON br.id = l.branch_id WHERE l.tenant_id = $1 ORDER BY br.code, l.licence_type, l.id DESC`, [ctx.tenantId])).rows);
}
async function submitLicence(db, ctx, input) {
  need(ctx, 'structure.manage');
  const type = text(input.licence_type, 'the licence type', 3, 40).toLowerCase(); if (!/^[a-z][a-z0-9_]{2,39}$/.test(type)) throw new OrgError(400, 'INVALID_INPUT', 'Check the licence type.');
  const number = text(input.licence_number, 'the licence number', 3, 60); const issuedBy = text(input.issued_by, 'the issuing authority', 2, 120);
  const from = text(input.valid_from, 'valid from', 10, 10); const to = text(input.valid_to, 'valid to', 10, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to <= from) throw new OrgError(400, 'INVALID_INPUT', 'Check the validity dates.');
  return db.asTenant(ctx, async (q) => {
    const br = (await q.query(`SELECT id, code FROM howdi_org.howdi_org_branches WHERE tenant_id = $1 AND code = $2 AND status = 'active'`, [ctx.tenantId, String(input.branch || '').toUpperCase()])).rows[0];
    if (!br) throw new OrgError(404, 'NOT_FOUND', 'That branch does not exist here.');
    const lcode = newCode('LIC');
    const r = await q.query(`INSERT INTO howdi_org.howdi_org_branch_licences (public_code, tenant_id, branch_id, licence_type, licence_number_hash, issued_by, valid_from, valid_to, evidence_ref) VALUES ($9, $1, $2, $3, $4, $5, $6, $7, $8) RETURNING public_code`,
      [ctx.tenantId, br.id, type, sha(`howdi.licence.${type}.${number}`), issuedBy, from, to, input.evidence_ref ? String(input.evidence_ref).slice(0, 20) : null, lcode]);
    // a new submission puts the branch under review again (never operational by itself)
    await q.query(`UPDATE howdi_org.howdi_org_branches SET verification_status = 'pending' WHERE id = $1 AND verification_status IN ('not_required', 'expired', 'revoked', 'pending')`, [br.id]);
    await audit(q, ctx, 'licence.submitted', 'branch', br.code, { licence_type: type, valid_to: to });
    return { licence: r.rows[0].public_code, branch: br.code, licence_type: type, status: 'submitted', note: 'HOWDI verifies the licence before the branch can operate.' };
  });
}
async function requestMemberVerification(db, ctx, input) {
  need(ctx, 'members.manage');
  const cap = String(input.capability || ''); if (!MEMBER_CAPS[cap]) throw new OrgError(400, 'INVALID_INPUT', `Choose a capability: ${Object.keys(MEMBER_CAPS).join(', ')}.`);
  const userId = input.userId; if (!userId) throw new OrgError(400, 'INVALID_PERSON', 'Give the member’s @handle.');
  return db.asTenant(ctx, async (q) => {
    const m = (await q.query(`SELECT 1 FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id WHERE m.tenant_id = $1 AND m.user_id = $2 AND m.status = 'active' AND b.code = $3`, [ctx.tenantId, String(userId), MEMBER_CAPS[cap]])).rows[0];
    if (!m) throw new OrgError(409, 'ROLE_REQUIRED', `The person must hold the ${MEMBER_CAPS[cap]} role here first.`);
    const r = await q.query(`INSERT INTO howdi_org.howdi_org_member_verifications (tenant_id, user_id, capability, evidence_ref) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING id`, [ctx.tenantId, String(userId), cap, input.evidence_ref ? String(input.evidence_ref).slice(0, 20) : null]).catch((e) => { if (e.code === '23505') return { rows: [] }; throw e; });
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_OPEN', 'A verification for this capability is already open or verified.');
    await audit(q, ctx, 'verification.member_requested', 'member', cap, { capability: cap, subject_user_id: String(userId) });
    return { capability: cap, status: 'submitted' };
  });
}
async function listMemberVerifications(db, ctx) {
  need(ctx, 'members.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT user_id AS member_user_id, capability, status, valid_to, decided_at FROM howdi_org.howdi_org_member_verifications WHERE tenant_id = $1 ORDER BY id DESC`, [ctx.tenantId])).rows);
}
// A verified, unexpired capability for THIS member in THIS organisation (the only way a role becomes an operating permission).
async function memberHasCapability(q, tenantId, userId, cap) {
  const r = (await q.query(`SELECT 1 FROM howdi_org.howdi_org_member_verifications WHERE tenant_id = $1 AND user_id = $2 AND capability = $3 AND status = 'verified' AND (valid_to IS NULL OR valid_to >= CURRENT_DATE)`, [tenantId, String(userId), cap])).rows[0];
  return !!r;
}
// Ambulance eligibility: provider kind, operational branch, verified driver + vehicle licences, and (for medical categories) verified
// medical staff. A normal rider is never eligible. This is the rule later dispatch will call; no dispatch exists in this batch.
async function emergencyEligibility(db, ctx) {
  return db.asTenant(ctx, async (q) => {
    const t = (await q.query(`SELECT kind FROM howdi_org.howdi_org_tenants WHERE id = $1`, [ctx.tenantId])).rows[0];
    const branches = (await q.query(`SELECT id, code, verification_status FROM howdi_org.howdi_org_branches WHERE tenant_id = $1 AND status = 'active'`, [ctx.tenantId])).rows;
    const drivers = (await q.query(`SELECT count(*)::int n FROM howdi_org.howdi_org_member_verifications WHERE tenant_id = $1 AND capability = 'emergency_driver' AND status = 'verified' AND (valid_to IS NULL OR valid_to >= CURRENT_DATE)`, [ctx.tenantId])).rows[0].n;
    const medical = (await q.query(`SELECT count(*)::int n FROM howdi_org.howdi_org_member_verifications WHERE tenant_id = $1 AND capability = 'emergency_medical' AND status = 'verified' AND (valid_to IS NULL OR valid_to >= CURRENT_DATE)`, [ctx.tenantId])).rows[0].n;
    const operational = branches.filter((b) => b.verification_status === 'verified').map((b) => b.code);
    const eligible = t.kind === 'ambulance_provider' && operational.length > 0 && drivers > 0;
    return { kind: t.kind, eligible, operational_branches: operational, verified_drivers: drivers, verified_medical_staff: medical,
      categories: eligible ? (medical > 0 ? ['basic', 'patient_transport', 'inter_hospital', 'advanced_life_support', 'icu', 'neonatal'] : ['basic', 'patient_transport']) : [],
      fallback: 'When HOWDI cannot fulfil an emergency request, the product shows the public emergency number (108) and never implies guaranteed availability.' };
  });
}
async function getPublicProfile(db, ctx) { need(ctx, 'structure.view'); return db.asTenant(ctx, async (q) => (await q.query(`SELECT headline, about, category_label, city, show_branches, published, updated_at FROM howdi_org.howdi_org_public_profiles WHERE tenant_id = $1`, [ctx.tenantId])).rows[0] || { published: false }); }
async function setPublicProfile(db, ctx, input) {
  need(ctx, 'structure.manage');
  const clearMode = Object.prototype.hasOwnProperty.call(input, 'clear_fields');
  const textFields = ['headline', 'about', 'category_label', 'city'];
  const clearFields = clearMode ? input.clear_fields : [];
  if (clearMode && (!Array.isArray(clearFields) || clearFields.some((f) => !textFields.includes(f)) || new Set(clearFields).size !== clearFields.length)) {
    throw new OrgError(400, 'INVALID_INPUT', 'clear_fields must contain unique profile text field names.');
  }
  if (clearMode && clearFields.some((f) => Object.prototype.hasOwnProperty.call(input, f))) {
    throw new OrgError(400, 'INVALID_INPUT', 'A profile field cannot be set and cleared in the same request.');
  }
  if (clearMode) for (const field of ['show_branches', 'published']) {
    if (Object.prototype.hasOwnProperty.call(input, field) && typeof input[field] !== 'boolean') {
      throw new OrgError(400, 'INVALID_INPUT', `${field} must be a boolean.`);
    }
  }
  const explicitClear = new Set(clearFields);
  const has = (field) => Object.prototype.hasOwnProperty.call(input, field);
  const textValue = (field, max, label) => {
    if (explicitClear.has(field)) return { update: true, value: null };
    const raw = input[field];
    // Legacy clients use omitted, null, or empty text to mean "leave as is". Keep that behavior.
    if (!raw) return { update: false, value: null };
    if (field === 'headline' || field === 'about') return { update: true, value: text(raw, label, 1, max) };
    return { update: true, value: String(raw).slice(0, max) };
  };
  const headline = textValue('headline', 120, 'the headline');
  const about = textValue('about', 600, 'the description');
  const category = textValue('category_label', 60, 'the category');
  const city = textValue('city', 80, 'the city');
  const showBranches = clearMode && !has('show_branches') ? { update: false, value: false } : { update: true, value: input.show_branches === true };
  const published = clearMode && !has('published') ? { update: false, value: false } : { update: true, value: input.published === true };
  return db.asTenant(ctx, async (q) => {
    // publishing a regulated organisation's profile needs at least one operational branch (no "pharmacy" claim before verification)
    const t = (await q.query(`SELECT t.kind, k.regulated FROM howdi_org.howdi_org_tenants t LEFT JOIN howdi_org.howdi_org_kinds k ON k.kind = t.kind WHERE t.id = $1`, [ctx.tenantId])).rows[0];
    if (input.published === true && t.regulated) {
      const op = (await q.query(`SELECT 1 FROM howdi_org.howdi_org_branches WHERE tenant_id = $1 AND status = 'active' AND verification_status = 'verified' LIMIT 1`, [ctx.tenantId])).rows[0];
      if (!op) throw new OrgError(409, 'NOT_OPERATIONAL', 'A regulated organisation can publish its profile only after HOWDI has verified at least one branch.');
    }
    const saved = await q.query(`INSERT INTO howdi_org.howdi_org_public_profiles (tenant_id, headline, about, category_label, city, show_branches, published) VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (tenant_id) DO UPDATE SET
        headline = CASE WHEN $8 THEN $2 ELSE howdi_org.howdi_org_public_profiles.headline END,
        about = CASE WHEN $9 THEN $3 ELSE howdi_org.howdi_org_public_profiles.about END,
        category_label = CASE WHEN $10 THEN $4 ELSE howdi_org.howdi_org_public_profiles.category_label END,
        city = CASE WHEN $11 THEN $5 ELSE howdi_org.howdi_org_public_profiles.city END,
        show_branches = CASE WHEN $12 THEN $6 ELSE howdi_org.howdi_org_public_profiles.show_branches END,
        published = CASE WHEN $13 THEN $7 ELSE howdi_org.howdi_org_public_profiles.published END,
        updated_at = now()
      RETURNING published`,
      [ctx.tenantId, headline.value, about.value, category.value, city.value, showBranches.value, published.value,
        headline.update, about.update, category.update, city.update, showBranches.update, published.update]);
    await audit(q, ctx, 'profile.updated', 'tenant', ctx.code, { published: saved.rows[0].published });
    // Read the saved row on this transaction. Calling getPublicProfile here would open a second transaction
    // and could return the previous committed values before this write commits.
    return (await q.query(`SELECT headline, about, category_label, city, show_branches, published, updated_at
      FROM howdi_org.howdi_org_public_profiles WHERE tenant_id = $1`, [ctx.tenantId])).rows[0] || { published: false };
  });
}
// Operational state of the organisation as the kernel sees it (what the customer app shows before any domain module runs).
async function operationalState(db, ctx) {
  return db.asTenant(ctx, async (q) => {
    const t = (await q.query(`SELECT t.kind, t.status, k.regulated, k.family FROM howdi_org.howdi_org_tenants t LEFT JOIN howdi_org.howdi_org_kinds k ON k.kind = t.kind WHERE t.id = $1`, [ctx.tenantId])).rows[0];
    const branches = (await q.query(`SELECT code, name, unit_kind, verification_status FROM howdi_org.howdi_org_branches WHERE tenant_id = $1 AND status = 'active' ORDER BY code`, [ctx.tenantId])).rows;
    const required = REQUIRED_LICENCES[t.kind] || [];
    const operational = t.regulated ? branches.filter((b) => b.verification_status === 'verified').map((b) => b.code) : branches.map((b) => b.code);
    return { kind: t.kind, family: t.family, organisation_status: t.status, regulated: !!t.regulated, required_licences_per_branch: required, branches, operational_branches: operational,
      operational: t.status === 'active' && (!t.regulated || operational.length > 0) };
  });
}

// ---------- HOWDI admin decisions (admin scope): licence verification, branch operational state, member capability ----------
async function adminDecideLicence(db, admin, { code, licence, decision, reasonCode }) {
  if (!['verified', 'rejected', 'revoked'].includes(decision)) throw new OrgError(400, 'INVALID_INPUT', 'decision must be verified, rejected or revoked.');
  return db.asAdmin(admin.username, async (q) => {
    const l = (await q.query(`SELECT l.id, l.tenant_id, l.branch_id, l.licence_type, l.valid_to, t.public_code, t.kind, br.code AS branch FROM howdi_org.howdi_org_branch_licences l JOIN howdi_org.howdi_org_tenants t ON t.id = l.tenant_id JOIN howdi_org.howdi_org_branches br ON br.id = l.branch_id WHERE t.public_code = $1 AND l.public_code = $2 FOR UPDATE OF l`, [String(code), String(licence || '')])).rows[0];
    if (!l) throw new OrgError(404, 'NOT_FOUND', 'Licence not found.');
    await q.query(`UPDATE howdi_org.howdi_org_branch_licences SET status = $2, verified_by = $3, verified_at = now() WHERE id = $1`, [l.id, decision, admin.username]);
    // branch operational state follows ITS licences: operational only when every required type is verified and unexpired
    const req = REQUIRED_LICENCES[l.kind] || [];
    const have = (await q.query(`SELECT DISTINCT licence_type FROM howdi_org.howdi_org_branch_licences WHERE branch_id = $1 AND status = 'verified' AND valid_to >= CURRENT_DATE`, [l.branch_id])).rows.map((r) => r.licence_type);
    const ok = req.every((r) => have.some((h) => h.startsWith(r)));
    const next = decision === 'revoked' ? 'revoked' : ok ? 'verified' : 'pending';
    await q.query(`UPDATE howdi_org.howdi_org_branches SET verification_status = $2 WHERE id = $1`, [l.branch_id, next]);
    await appendAudit(q, { tenantId: l.tenant_id, actorKind: 'howdi_admin', actorAdmin: admin.username, action: 'licence.decided', subjectType: 'branch', subjectRef: l.branch, detail: { licence_type: l.licence_type, decision, reason_code: reasonCode || null, branch_status: next } });
    return { organisation: l.public_code, branch: l.branch, licence_type: l.licence_type, decision, branch_status: next };
  });
}
async function adminDecideMember(db, admin, { code, userId, capability, decision, validTo }) {
  if (!['verified', 'rejected', 'revoked', 'suspended'].includes(decision)) throw new OrgError(400, 'INVALID_INPUT', 'decision must be verified, rejected, revoked or suspended.');
  return db.asAdmin(admin.username, async (q) => {
    const t = (await q.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [String(code)])).rows[0]; if (!t) throw new OrgError(404, 'NOT_FOUND', 'Organisation not found.');
    const r = await q.query(`UPDATE howdi_org.howdi_org_member_verifications SET status = $4, decided_by = $5, decided_at = now(), valid_to = $6 WHERE tenant_id = $1 AND user_id = $2 AND capability = $3 AND status IN ('submitted', 'verified', 'suspended') RETURNING id`, [t.id, String(userId), String(capability), decision, admin.username, validTo && /^\d{4}-\d{2}-\d{2}$/.test(validTo) ? validTo : null]);
    if (!r.rows[0]) throw new OrgError(404, 'NOT_FOUND', 'No open verification for that member and capability.');
    await appendAudit(q, { tenantId: t.id, actorKind: 'howdi_admin', actorAdmin: admin.username, action: 'verification.member_decided', subjectType: 'member', subjectRef: String(capability), detail: { capability: String(capability), decision, subject_user_id: String(userId) } });
    return { organisation: String(code), capability: String(capability), decision };
  });
}
// Expiry sweep (idempotent; run by an operator or a scheduled job later): expired licences expire their branch; expired capabilities expire.
async function expirySweep(db, admin) {
  return db.asAdmin(admin.username, async (q) => {
    const lic = await q.query(`UPDATE howdi_org.howdi_org_branch_licences SET status = 'expired' WHERE status = 'verified' AND valid_to < CURRENT_DATE RETURNING branch_id, tenant_id`);
    for (const r of lic.rows) await q.query(`UPDATE howdi_org.howdi_org_branches SET verification_status = 'expired' WHERE id = $1 AND verification_status = 'verified'`, [r.branch_id]);
    const mv = await q.query(`UPDATE howdi_org.howdi_org_member_verifications SET status = 'expired' WHERE status = 'verified' AND valid_to IS NOT NULL AND valid_to < CURRENT_DATE RETURNING id`);
    return { licences_expired: lic.rowCount, branches_expired: lic.rows.length, capabilities_expired: mv.rowCount };
  });
}

const GET = { licences: 'listLicences', 'members/verifications': 'listMemberVerifications', 'emergency/eligibility': 'emergencyEligibility', profile: 'getPublicProfile', state: 'operationalState' };
const POST = { licences: 'submitLicence', 'members/verifications': 'requestMemberVerification', profile: 'setPublicProfile' };
module.exports = { myRelationships, proposeRelationship, respondRelationship, endRelationship, guardianScopes, listLicences, submitLicence, requestMemberVerification, listMemberVerifications, memberHasCapability,
  emergencyEligibility, getPublicProfile, setPublicProfile, operationalState, adminDecideLicence, adminDecideMember, expirySweep, REQUIRED_LICENCES, MEMBER_CAPS, RELATIONS, SCOPES, GET, POST };
