'use strict';

const crypto = require('node:crypto');
const domain = require('./finance-charge-coupon-domain.cjs');
const { createFinanceAuthorizationService } = domain;
const { canonicalHash } = require('./finance-draft-store.cjs');

const READ_ACTION = Object.freeze({ pricing: domain.FINANCE_ACTIONS.pricing.read, coupon: domain.FINANCE_ACTIONS.coupon.read });
const MUTATION_ACTION = Object.freeze({
  pricing: { create: domain.FINANCE_ACTIONS.pricing.draft, edit: domain.FINANCE_ACTIONS.pricing.draft, submit: domain.FINANCE_ACTIONS.pricing.draft, review: domain.FINANCE_ACTIONS.pricing.review, approve: domain.FINANCE_ACTIONS.pricing.approve },
  coupon: { create: domain.FINANCE_ACTIONS.coupon.create, edit: domain.FINANCE_ACTIONS.coupon.edit, submit: domain.FINANCE_ACTIONS.coupon.edit, review: domain.FINANCE_ACTIONS.coupon.review, approve: domain.FINANCE_ACTIONS.coupon.approve, pause: domain.FINANCE_ACTIONS.coupon.pause },
});
const normalizeStaffSession = session => {
  const staffId=Number(session?.staff_id);
  if (session?.auth_method !== 'staff' || !Number.isSafeInteger(staffId) || staffId<=0 || typeof session.id !== 'string') return null;
  return { ...session, staff_id: staffId };
};
const freshMfa = (session, now) => {
  if (session?.auth_method !== 'staff' || !Number.isSafeInteger(Number(session.staff_id)) || Number(session.staff_id) <= 0 || !session.id || !session.mfa_verified_at) return false;
  const age = now - Date.parse(session.mfa_verified_at);
  return age >= 0 && age <= 5 * 60 * 1000;
};
const isPlain = value => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;

class FinanceRouteError extends Error {
  constructor(code, status = 400) { super(code); this.name = 'FinanceRouteError'; this.code = code; this.status = status; }
}
function deny(code, status) { throw new FinanceRouteError(code, status); }
function routePattern(pathname) {
  const path = String(pathname || '').split('?')[0].replace(/\/+$/, '') || '/';
  const list = path.match(/^\/api\/admin\/finance\/(pricing|coupons)\/drafts$/);
  if (list) return { kind: list[1] === 'pricing' ? 'pricing' : 'coupon', operation: 'collection' };
  const item = path.match(/^\/api\/admin\/finance\/(pricing|coupons)\/drafts\/([A-Za-z][A-Za-z0-9._:-]{2,119})(?:\/(submit|review|approve|resubmit|pause))?$/);
  if (item) return { kind: item[1] === 'pricing' ? 'pricing' : 'coupon', publicRef: item[2], operation: item[3] || 'item' };
  return null;
}
function expectedRevision(req, publicRef) {
  const raw = String(req.headers?.['if-match'] || '');
  const match = /^"fin-([A-Za-z][A-Za-z0-9._:-]{2,119})-r([1-9]\d{0,14})"$/.exec(raw);
  if (!match) deny('IF_MATCH_REQUIRED', 428);
  if (match[1] !== publicRef) deny('ETAG_RESOURCE_MISMATCH', 412);
  const revision = Number(match[2]);
  if (!Number.isSafeInteger(revision)) deny('INVALID_ETAG', 400);
  return revision;
}
function etag(ref, revision) { return `"fin-${ref}-r${revision}"`; }
function kindTables(kind) { return { validator: kind === 'pricing' ? domain.validateChargePolicyDraft : domain.validateCouponDraft }; }
function validatePayload(kind, input, version, { now, reservedCodes = [] }) {
  if (!isPlain(input)) deny('INVALID_DRAFT', 400);
  const { validator } = kindTables(kind);
  const normalized = validator({ ...input, version }, { now, reservedCodes });
  return normalized.policy || normalized.coupon;
}
function fromRow(row) {
  return domain.restoreFinanceWorkflow({
    kind: row.kind, publicRef: row.public_ref, version: Number(row.version), payloadHash: row.payload_hash,
    status: row.status, activationState: row.activation_state, reviewReason: row.review_reason || null, approvalReason: row.approval_reason || null,
    participants: {
      maker: { staffKey: String(row.maker_staff_id), sessionKey: String(row.maker_session_id) },
      reviewer: row.reviewer_staff_id == null ? null : { staffKey: String(row.reviewer_staff_id), sessionKey: String(row.reviewer_session_id) },
      approver: row.approver_staff_id == null ? null : { staffKey: String(row.approver_staff_id), sessionKey: String(row.approver_session_id) },
      priorReview: row.prior_review || null,
    },
  });
}
function participantColumns(snapshot) {
  return {
    makerStaff: snapshot.participants.maker.staffKey, makerSession: snapshot.participants.maker.sessionKey,
    reviewerStaff: snapshot.participants.reviewer?.staffKey || null, reviewerSession: snapshot.participants.reviewer?.sessionKey || null,
    approverStaff: snapshot.participants.approver?.staffKey || null, approverSession: snapshot.participants.approver?.sessionKey || null,
  };
}
function publicDraft(row) {
  return Object.freeze({
    publicRef: row.public_ref, kind: row.kind, status: row.status, activationState: 'INACTIVE',
    version: Number(row.version), revision: Number(row.revision), payload: row.payload,
    reviewReason: row.review_reason || null, approvalReason: row.approval_reason || null,
    createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString(),
  });
}
function validateTransitionInput(kind, operation, body) {
  if (!isPlain(body)) deny('INVALID_BODY', 400);
  if (operation === 'submit' || operation === 'pause') {
    if (Object.keys(body).length) deny('UNKNOWN_FIELD', 400);
    return null;
  }
  if (operation === 'review') {
    const allowed = new Set(['decision','reason']);
    if (Object.keys(body).some(key => !allowed.has(key)) || !['PASS_TO_APPROVER','REQUEST_CHANGES'].includes(body.decision)) deny('INVALID_REVIEW_DECISION', 400);
    return body;
  }
  if (operation === 'approve') {
    const allowed = new Set(['decision','reason']);
    if (Object.keys(body).some(key => !allowed.has(key)) || !['APPROVE_INACTIVE','REJECT'].includes(body.decision)) deny('INVALID_APPROVAL_DECISION', 400);
    return body;
  }
  if (operation === 'resubmit') return body;
  deny('UNKNOWN_OPERATION', 404);
}
function errorStatus(code) {
  if (['ADMIN_SESSION_REQUIRED','STALE_STAFF_BOUNDARY'].includes(code)) return 401;
  if (['FRESH_MFA_REQUIRED','NAMED_ACTIVE_STAFF_REQUIRED','PLATFORM_FINANCE_GRANT_REQUIRED','MAKER_CANNOT_REVIEW','MAKER_CHECKER_APPROVER_MUST_DIFFER','ONLY_DRAFT_MAKER_MAY_RESUBMIT','DRAFT_MAKER_REQUIRED','AUTHORIZED_FINANCE_ACTOR_REQUIRED'].includes(code)) return 403;
  if (['VERSION_CONFLICT','REVIEW_NOT_PENDING','INDEPENDENT_REVIEW_REQUIRED','CHANGES_NOT_REQUESTED','COUPON_NOT_PAUSABLE','INVALID_FINANCE_TRANSITION','IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD','IDEMPOTENCY_IN_PROGRESS','FINANCE_WRITE_CONFLICT'].includes(code)) return 409;
  if (code === 'IF_MATCH_REQUIRED') return 428;
  if (code === 'ETAG_RESOURCE_MISMATCH') return 412;
  if (['FINANCE_STORAGE_NOT_READY','FINANCE_STORAGE_UNAVAILABLE','FINANCE_IDEMPOTENCY_UNAVAILABLE','FINANCE_RUNTIME_BLOCKED'].includes(code)) return 503;
  return 400;
}
function publicError(res, sendJSON, error) {
  const knownCode = typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]{1,79}$/.test(error.code);
  const code = knownCode ? error.code : 'FINANCE_RUNTIME_UNAVAILABLE';
  const status = Number.isInteger(error?.status) ? error.status : (knownCode ? errorStatus(code) : 503);
  sendJSON(res, status, { status: 'error', code, message: status === 503 ? 'Finance draft storage is not available in this environment.' : 'Finance draft request could not be completed.' });
}

function createFinanceAdminDraftRoutes({ store, authz, getBody, sendJSON, resolveStaffSession, verifyDisposableTarget, env = process.env, now = () => Date.now(), randomBytes = crypto.randomBytes } = {}) {
  if (!store || typeof store.getDraft !== 'function' || typeof store.listDrafts !== 'function' || typeof store.mutate !== 'function') throw new TypeError('Finance draft routes require the PostgreSQL store');
  if (!authz || typeof authz.can !== 'function' || typeof getBody !== 'function' || typeof sendJSON !== 'function' || typeof resolveStaffSession !== 'function') throw new TypeError('Finance draft route dependencies are incomplete');
  const runtimeReady = async () => env.MONEY_DISABLED === 'true' && env.NODE_ENV !== 'production' && env.HOWDI_FINANCE_DRAFT_API_ENABLED === '1' && typeof verifyDisposableTarget === 'function' && await verifyDisposableTarget() === true;
  const authorization = (req, initial) => createFinanceAuthorizationService({
    resolveStaffSession: async reference => {
      if (reference !== initial?.id) return null;
      const latest = normalizeStaffSession(await resolveStaffSession(req));
      return latest && latest.id === initial.id && latest.staff_id === initial.staff_id ? latest : null;
    },
    authorizeStaff: (session, action, scope) => authz.can(session, action, scope),
    verifyFreshMfa: async (session, _action, reference) => {
      if (reference !== initial?.id || !freshMfa(session, now())) return false;
      const latest = normalizeStaffSession(await resolveStaffSession(req));
      return Boolean(latest && latest.id === session.id && latest.staff_id === session.staff_id && freshMfa(latest, now()));
    },
    now,
  });
  async function authorize(req, session, action) {
    if (!session || session.auth_method !== 'staff') deny('ADMIN_SESSION_REQUIRED', 401);
    return authorization(req, session).authorize(session.id, action);
  }
  const newPublicRef = kind => `${kind === 'pricing' ? 'FPR' : 'FCP'}-${randomBytes(16).toString('hex').toUpperCase()}`;

  async function handle(req, res, pathname, session) {
    const route = routePattern(pathname);
    if (!route) return false;
    res.setHeader?.('Cache-Control', 'private, no-store');
    res.setHeader?.('Pragma', 'no-cache');
    try {
      session = normalizeStaffSession(session);
      if (!session) deny('ADMIN_SESSION_REQUIRED', 401);
      if (!(await runtimeReady())) deny('FINANCE_RUNTIME_BLOCKED', 503);
      const { kind, operation } = route;
      const path = new URL(req.url, 'http://howdi.invalid');
      const forbiddenScopeKeys = new Set(['organization', 'organizationid', 'organization_id', 'organisation', 'organisationid', 'organisation_id', 'org', 'orgid', 'org_id', 'tenant', 'tenantid', 'tenant_id']);
      for (const key of path.searchParams.keys()) if (forbiddenScopeKeys.has(key.toLowerCase())) deny('PLATFORM_SCOPE_ONLY', 400);
      const method = String(req.method || '').toUpperCase();
      if (operation === 'collection' && ['GET','HEAD'].includes(method)) {
        await authorize(req, session, READ_ACTION[kind]);
        const limit = path.searchParams.has('limit') ? Number(path.searchParams.get('limit')) : 50;
        const page = await store.listDrafts({ sessionId: session.id, action: READ_ACTION[kind], kind, status: path.searchParams.get('status'), limit, cursor: path.searchParams.get('cursor') });
        return sendJSON(res, 200, { status: 'success', items: page.rows.map(publicDraft), nextCursor: page.nextCursor });
      }
      if (operation === 'item' && ['GET','HEAD'].includes(method)) {
        await authorize(req, session, READ_ACTION[kind]);
        const row = await store.getDraft({ sessionId: session.id, action: READ_ACTION[kind], kind, publicRef: route.publicRef });
        if (!row) deny('NOT_FOUND', 404);
        const dto = publicDraft(row); res.setHeader?.('ETag', etag(dto.publicRef, dto.revision));
        return sendJSON(res, 200, { status: 'success', draft: dto });
      }
      const transitionOperation=['submit','review','approve','resubmit','pause'].includes(operation);
      if (!((operation==='collection' && method==='POST') || (operation==='item' && method==='PUT') || (transitionOperation && method==='POST'))) deny('METHOD_NOT_ALLOWED', 405);
      const body = await getBody(req);
      const idempotencyKey = String(req.headers?.['idempotency-key'] || '');
      if (operation === 'collection' && method === 'POST') {
        if (method !== 'POST' || route.publicRef) deny('METHOD_NOT_ALLOWED', 405);
        const action = MUTATION_ACTION[kind].create;
        await authorize(req, session, action);
        const payload = validatePayload(kind, body, 1, { now: new Date(now()) });
        const ref = newPublicRef(kind); const payloadHash = canonicalHash(payload);
        const response = await store.mutate({ sessionId: session.id, action, idempotencyKey, requestPayload: { operation, kind, payload }, work: async (client, staffId) => {
          const participants = { maker: { staffKey: staffId, sessionKey: session.id }, reviewer: null, approver: null, priorReview: null };
          const cols = participantColumns({ participants });
          const insert = await client.query(`INSERT INTO howdi_finance.drafts
            (public_ref,kind,status,activation_state,version,revision,payload,payload_hash,maker_staff_id,maker_session_id,last_actor_staff_id,last_actor_session_id)
            VALUES($1,$2,'DRAFT','INACTIVE',1,1,$3::jsonb,$4,$5::bigint,$6::uuid,$5::bigint,$6::uuid)
            RETURNING public_ref,kind,status,activation_state,version,revision,payload,payload_hash,maker_staff_id,maker_session_id,reviewer_staff_id,reviewer_session_id,approver_staff_id,approver_session_id,review_reason,approval_reason,created_at,updated_at`,
            [ref, kind, JSON.stringify(payload), payloadHash, cols.makerStaff, cols.makerSession]);
          await client.query(`INSERT INTO howdi_finance.draft_versions(public_ref,kind,version,payload,payload_hash,actor_staff_id,actor_session_id,event_type)
            VALUES($1,$2,1,$3::jsonb,$4,$5::bigint,$6::uuid,'DRAFT_CREATED')`, [ref, kind, JSON.stringify(payload), payloadHash, staffId, session.id]);
          const row = insert.rows[0]; const dto = publicDraft(row);
          return { httpStatus: 201, response: { status: 'success', draft: dto }, etag: etag(ref, 1), audit: { draftRef: ref, kind, eventType: 'DRAFT_CREATED', toStatus: 'DRAFT', version: 1, payloadHash, metadata: { activationState: 'INACTIVE' } } };
        } });
        if (response.etag) res.setHeader?.('ETag', response.etag);
        return sendJSON(res, response.httpStatus, response.response);
      }
      const revision = expectedRevision(req, route.publicRef);
      let action;
      if (operation === 'item' && method === 'PUT') action = MUTATION_ACTION[kind].edit;
      else if (operation === 'submit') action = MUTATION_ACTION[kind].submit;
      else if (operation === 'review') action = MUTATION_ACTION[kind].review;
      else if (operation === 'approve') action = MUTATION_ACTION[kind].approve;
      else if (operation === 'resubmit') action = MUTATION_ACTION[kind].edit;
      else if (operation === 'pause' && kind === 'coupon') action = domain.FINANCE_ACTIONS.coupon.pause;
      else deny('UNKNOWN_OPERATION', 404);
      if (kind === 'coupon' && operation === 'submit') {
        const canCreate = await authz.can(session, domain.FINANCE_ACTIONS.coupon.create, { organizationId: null });
        const canEdit = await authz.can(session, domain.FINANCE_ACTIONS.coupon.edit, { organizationId: null });
        if (!canCreate?.allowed && !canEdit?.allowed) deny('PLATFORM_FINANCE_GRANT_REQUIRED', 403);
        action = canCreate?.allowed ? domain.FINANCE_ACTIONS.coupon.create : domain.FINANCE_ACTIONS.coupon.edit;
      }
      const actor = await authorize(req, session, action);
      const known = await store.getDraft({ sessionId: session.id, action, kind, publicRef: route.publicRef });
      if (!known) deny('NOT_FOUND', 404);
      const transitionBody = operation === 'item' && method === 'PUT' ? body : validateTransitionInput(kind, operation, body);
      const effectiveBody = operation === 'item' && method === 'PUT' ? body : transitionBody;
      const payloadForHash = { operation, kind, publicRef: route.publicRef, revision, body: effectiveBody };
      const mutation = await store.mutate({ sessionId: session.id, action, idempotencyKey, requestPayload: payloadForHash, work: async (client, staffId) => {
        const locked = (await client.query(`SELECT public_ref,kind,status,activation_state,version,revision,payload,payload_hash,
          maker_staff_id,maker_session_id,reviewer_staff_id,reviewer_session_id,approver_staff_id,approver_session_id,prior_review,review_reason,approval_reason,created_at,updated_at
          FROM howdi_finance.drafts WHERE public_ref=$1 AND kind=$2 FOR UPDATE`, [route.publicRef, kind])).rows?.[0];
        if (!locked) deny('NOT_FOUND', 404);
        if (Number(locked.revision) !== revision) deny('VERSION_CONFLICT', 409);
        const beforeStatus = locked.status; let nextPayload = locked.payload; let nextSnapshot;
        let eventType;
        if (operation === 'item' && method === 'PUT') {
          if (locked.status !== 'DRAFT' || String(locked.maker_staff_id) !== String(staffId)) deny('DRAFT_MAKER_REQUIRED', 403);
          nextPayload = validatePayload(kind, body, Number(locked.version) + 1, { now: new Date(now()) });
          const priorCode = locked.payload?.code?.toUpperCase(); const newCode = nextPayload.code?.toUpperCase();
          if (kind === 'coupon' && newCode) {
            const conflict = (await client.query(`SELECT 1 FROM howdi_finance.drafts WHERE kind='coupon' AND public_ref<>$1 AND upper(payload->>'code')=$2 LIMIT 1`, [route.publicRef,newCode])).rows?.[0];
            if (conflict) deny('COUPON_CODE_CONFLICT', 409);
          }
          eventType = 'DRAFT_UPDATED';
          const nextVersion = Number(locked.version) + 1; const payloadHash = canonicalHash(nextPayload);
          const update = await client.query(`UPDATE howdi_finance.drafts SET version=$3,revision=revision+1,payload=$4::jsonb,payload_hash=$5,
            status='DRAFT',review_reason=NULL,approval_reason=NULL,last_actor_staff_id=$6::bigint,last_actor_session_id=$7::uuid,updated_at=clock_timestamp()
            WHERE public_ref=$1 AND kind=$2 AND revision=$8 RETURNING public_ref,kind,status,activation_state,version,revision,payload,payload_hash,maker_staff_id,maker_session_id,reviewer_staff_id,reviewer_session_id,approver_staff_id,approver_session_id,review_reason,approval_reason,created_at,updated_at`,
            [route.publicRef,kind,nextVersion,JSON.stringify(nextPayload),payloadHash,staffId,session.id,revision]);
          if (!update.rowCount) deny('VERSION_CONFLICT',409);
          await client.query(`INSERT INTO howdi_finance.draft_versions(public_ref,kind,version,payload,payload_hash,actor_staff_id,actor_session_id,event_type)
            VALUES($1,$2,$3,$4::jsonb,$5,$6::bigint,$7::uuid,$8)`, [route.publicRef,kind,nextVersion,JSON.stringify(nextPayload),payloadHash,staffId,session.id,eventType]);
          const dto=publicDraft(update.rows[0]); return { httpStatus:200,response:{status:'success',draft:dto},etag:etag(dto.publicRef,dto.revision),audit:{draftRef:route.publicRef,kind,eventType,fromStatus:beforeStatus,toStatus:'DRAFT',version:nextVersion,payloadHash,metadata:{oldCode:priorCode||null,newCode:newCode||null}} };
        }
        const workflow = fromRow({ ...locked, prior_review: locked.prior_review || null });
        if (operation === 'submit') {
          if (String(locked.maker_staff_id) !== String(staffId)) deny('DRAFT_MAKER_REQUIRED',403);
          if (locked.status !== 'DRAFT') deny('REVIEW_NOT_PENDING',409);
          const validated = validatePayload(kind, locked.payload, Number(locked.version), { now:new Date(now()) });
          const next = domain.startFinanceReview({ kind, publicRef:route.publicRef, version:Number(locked.version), payload:validated, actor });
          nextSnapshot = domain.snapshotFinanceWorkflow(next); eventType='DRAFT_SUBMITTED';
        } else if (operation === 'review') {
          nextSnapshot = domain.snapshotFinanceWorkflow(domain.reviewFinanceDraft(workflow,actor,effectiveBody.decision,effectiveBody.reason||'')); eventType=effectiveBody.decision==='REQUEST_CHANGES'?'DRAFT_CHANGES_REQUESTED':'DRAFT_REVIEWED';
        } else if (operation === 'approve') {
          nextSnapshot = domain.snapshotFinanceWorkflow(domain.approveFinanceDraft(workflow,actor,effectiveBody.decision,effectiveBody.reason||'')); eventType=effectiveBody.decision==='REJECT'?'DRAFT_REJECTED':'DRAFT_APPROVED_INACTIVE';
        } else if (operation === 'resubmit') {
          const nextVersion=Number(locked.version)+1; const validated=validatePayload(kind,effectiveBody,nextVersion,{now:new Date(now())});
          const resubmission=domain.resubmitFinanceDraft(workflow,actor,{...effectiveBody,version:nextVersion},{now:new Date(now())});
          nextSnapshot=domain.snapshotFinanceWorkflow(resubmission.workflow);
          nextPayload=validated; eventType='DRAFT_RESUBMITTED';
        } else if (operation === 'pause' && kind === 'coupon') {
          nextSnapshot=domain.snapshotFinanceWorkflow(domain.pauseCouponDraft(workflow,actor)); eventType='COUPON_PAUSED_INACTIVE';
        }
        if (!nextSnapshot) deny('INVALID_FINANCE_TRANSITION',409);
        const participants=participantColumns(nextSnapshot); const nextVersion=Number(nextSnapshot.version); const payloadHash=canonicalHash(nextPayload);
        const update=await client.query(`UPDATE howdi_finance.drafts SET status=$3,activation_state='INACTIVE',version=$4,revision=revision+1,payload=$5::jsonb,payload_hash=$6,
          maker_staff_id=$7::bigint,maker_session_id=$8::uuid,reviewer_staff_id=$9::bigint,reviewer_session_id=$10::uuid,
          approver_staff_id=$11::bigint,approver_session_id=$12::uuid,prior_review=$13::jsonb,review_reason=$14,approval_reason=$15,
          last_actor_staff_id=$16::bigint,last_actor_session_id=$17::uuid,updated_at=clock_timestamp()
          WHERE public_ref=$1 AND kind=$2 AND revision=$18 RETURNING public_ref,kind,status,activation_state,version,revision,payload,payload_hash,maker_staff_id,maker_session_id,reviewer_staff_id,reviewer_session_id,approver_staff_id,approver_session_id,review_reason,approval_reason,created_at,updated_at`,
          [route.publicRef,kind,nextSnapshot.status,nextVersion,JSON.stringify(nextPayload),payloadHash,
            participants.makerStaff,participants.makerSession,participants.reviewerStaff,participants.reviewerSession,participants.approverStaff,participants.approverSession,
            nextSnapshot.participants.priorReview?JSON.stringify(nextSnapshot.participants.priorReview):null,nextSnapshot.reviewReason||null,nextSnapshot.approvalReason||null,staffId,session.id,revision]);
        if (!update.rowCount) deny('VERSION_CONFLICT',409);
        if (nextVersion > Number(locked.version)) await client.query(`INSERT INTO howdi_finance.draft_versions(public_ref,kind,version,payload,payload_hash,actor_staff_id,actor_session_id,event_type)
          VALUES($1,$2,$3,$4::jsonb,$5,$6::bigint,$7::uuid,$8)`, [route.publicRef,kind,nextVersion,JSON.stringify(nextPayload),payloadHash,staffId,session.id,eventType]);
        const dto=publicDraft(update.rows[0]); return {httpStatus:200,response:{status:'success',draft:dto},etag:etag(dto.publicRef,dto.revision),audit:{draftRef:route.publicRef,kind,eventType,fromStatus:beforeStatus,toStatus:nextSnapshot.status,version:nextVersion,payloadHash,metadata:{activationState:'INACTIVE'}}};
      }});
      if (mutation.etag) res.setHeader?.('ETag',mutation.etag);
      return sendJSON(res,mutation.httpStatus,mutation.response);
    } catch (error) {
      return publicError(res,sendJSON,error);
    }
  }
  return Object.freeze({ handle, runtimeReady });
}

module.exports = { createFinanceAdminDraftRoutes, FinanceRouteError, routePattern, expectedRevision, etag, publicDraft, freshMfa };
