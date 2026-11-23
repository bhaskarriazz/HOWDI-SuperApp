'use strict';

// School HOTS media-job contract. This is intentionally dormant until its owner-reviewed schema,
// private media store, learner-age/consent policy adapter, and approved provider adapter are installed.
// All records are tenant-scoped through org-db; no public media URLs or internal identifiers leave this module.
const crypto = require('crypto');
const C = require('./school-core.cjs');
const S = require('./school-structure.cjs');
const A = require('./school-academics.cjs');
const { OrgError } = require('../org/org-db.cjs');

const TABLE = Object.freeze({ jobs: 'howdi_org.howdi_school_hots_media_jobs', assignments: 'howdi_org.howdi_school_hots_assignments', progress: 'howdi_org.howdi_school_hots_progress' });
const REQUIRED_COLUMNS = Object.freeze({
  [TABLE.jobs]: ['id','tenant_id','public_code','idempotency_key','request_fingerprint','requested_by_user_id','year_id','class_id','section_id','subject_id','topic','objective','age_band','original_asset_ref','original_asset_sha256','original_asset_mime_type','original_asset_size_bytes','generation_state','provider_outcome','provider_job_ref','provider_request_key','provider_attempts','provider_failure_code','cancel_requested_at','cancelled_at','generated_asset_ref','generated_asset_sha256','captions','checkpoints','review_state','reviewed_by_user_id','review_corrections','approval_state','approved_by_user_id','approval_reason_code','created_at','updated_at'],
  [TABLE.assignments]: ['id','tenant_id','public_code','job_id','section_id','student_id','assigned_by_user_id','policy_decision_ref','status','created_at','revoked_at'],
  [TABLE.progress]: ['id','tenant_id','assignment_id','student_id','state','checkpoint_code','updated_at'],
});
const AGE_BANDS = Object.freeze(['2-5','6-9','10-14']);
const CODE_RE = /^HVT-[A-Z2-7]{6}$/;
const HASH_RE = /^[a-f0-9]{64}$/i;
const SAFE_REF_RE = /^artifact:[A-Za-z0-9][A-Za-z0-9._:/-]{0,500}$/;
const PROVIDER_REF_RE = /^provider:[A-Za-z0-9][A-Za-z0-9._:/-]{0,500}$/;
const IDEMPOTENCY_RE = /^[A-Za-z0-9._:-]{16,128}$/;

function requireSchool(ctx) {
  if (ctx?.kind !== 'school') throw new OrgError(404, 'NOT_FOUND', 'HOTS media is available only in a school Space.');
}
function requireCode(code) {
  if (!CODE_RE.test(String(code || ''))) throw new OrgError(404, 'NOT_FOUND', 'That media job was not found.');
  return String(code);
}
function validateJsonList(value, field, { maxItems = 40, maxText = 500 } = {}) {
  if (!Array.isArray(value) || value.length > maxItems) throw new OrgError(400, 'INVALID_INPUT', `Enter up to ${maxItems} ${field}.`);
  return value.map((v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new OrgError(400, 'INVALID_INPUT', `Each ${field} entry must be an object.`);
    const code = C.text(v.code, { field: `${field} code`, min: 1, max: 40, pattern: /^[A-Za-z0-9._-]+$/ });
    const text = C.text(v.text, { field: `${field} text`, min: 1, max: maxText });
    if (/https?:\/\//i.test(text)) throw new OrgError(400, 'INVALID_INPUT', 'Media URLs cannot be stored in captions or checkpoints.');
    return { code, text };
  });
}
function dto(row) {
  return {
    code: row.public_code, topic: row.topic, objective: row.objective, age_band: row.age_band,
    generation_state: row.generation_state, provider_outcome: row.provider_outcome,
    review_state: row.review_state, approval_state: row.approval_state,
    provider_attempts: Number(row.provider_attempts || 0), created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
}

function createSchoolHots({ pool, db, mediaStore = null, provider = null, learnerPolicy = null }) {
  async function assertReady() {
    if (!pool) throw new OrgError(503, 'HOTS_SCHEMA_UNAVAILABLE', 'School media jobs are not available yet.');
    try {
      const expected = Object.entries(REQUIRED_COLUMNS);
      const names = expected.map(([name]) => name);
      const columns = expected.flatMap(([table, cols]) => cols.map((column) => `${table}|${column}`));
      const row = (await pool.query(`
        SELECT cardinality($1::text[]) = (SELECT count(*) FROM unnest($1::text[]) x WHERE to_regclass(x) IS NOT NULL)
          AND cardinality($2::text[]) = (
            SELECT count(*) FROM unnest($2::text[]) expected(item)
            WHERE EXISTS (
              SELECT 1 FROM pg_attribute a
              WHERE a.attrelid = split_part(expected.item,'|',1)::regclass
                AND a.attnum > 0 AND NOT a.attisdropped
                AND a.attname = split_part(expected.item,'|',2))) AS ready`, [names, columns])).rows[0];
      if (row?.ready !== true) throw new Error('HOTS schema is incomplete');
    } catch {
      throw new OrgError(503, 'HOTS_SCHEMA_UNAVAILABLE', 'School media jobs are not available yet.');
    }
  }

  function requireAdapter(name, methods) {
    const adapter = name === 'mediaStore' ? mediaStore : name === 'provider' ? provider : learnerPolicy;
    if (!adapter || methods.some((method) => typeof adapter[method] !== 'function')) {
      const code = name === 'provider' ? 'HOTS_PROVIDER_UNAVAILABLE' : name === 'learnerPolicy' ? 'HOTS_LEARNER_POLICY_UNAVAILABLE' : 'HOTS_PRIVATE_MEDIA_UNAVAILABLE';
      throw new OrgError(503, code, 'School media is not available yet.');
    }
    return adapter;
  }

  async function assertSectionAccess(q, ctx, sectionId) {
    if (ctx.can('school.structure') || ctx.can('hots.media.manage_all')) return;
    await A.needsSection(q, ctx, sectionId);
  }

  async function getJob(q, ctx, code, lock = false) {
    const row = (await q.query(`SELECT j.id,j.public_code,j.requested_by_user_id,j.section_id,j.topic,j.objective,j.age_band,j.original_asset_ref,
      j.original_asset_sha256,j.original_asset_mime_type,j.original_asset_size_bytes,j.generation_state,j.provider_outcome,j.provider_job_ref,
      j.provider_request_key,j.provider_attempts,j.provider_failure_code,j.cancel_requested_at,j.cancelled_at,j.generated_asset_ref,
      j.generated_asset_sha256,j.captions,j.checkpoints,j.review_state,j.reviewed_by_user_id,j.review_corrections,j.approval_state,
      j.approved_by_user_id,j.approval_reason_code,j.created_at,j.updated_at
      FROM ${TABLE.jobs} j WHERE j.tenant_id=$1 AND j.public_code=$2${lock ? ' FOR UPDATE' : ''}`,
      [ctx.tenantId, requireCode(code)])).rows[0];
    if (!row) throw new OrgError(404, 'NOT_FOUND', 'That media job was not found.');
    await assertSectionAccess(q, ctx, row.section_id);
    return row;
  }

  async function create(ctx, input) {
    requireSchool(ctx); C.need(ctx, 'hots.media.request');
    await assertReady();
    const store = requireAdapter('mediaStore', ['inspectOriginal']);
    const topic = C.text(input.topic, { field: 'the topic', min: 3, max: 160 });
    const objective = C.text(input.objective, { field: 'the learning objective', min: 3, max: 500 });
    const ageBand = C.oneOf(input.age_band, AGE_BANDS, 'the learner age band');
    const idempotency = C.text(input.idempotency_key, { field: 'the idempotency key', min: 16, max: 128, pattern: IDEMPOTENCY_RE });
    if (typeof input.original_asset_ref !== 'string' || input.original_asset_ref.length > 600 || /^https?:\/\//i.test(input.original_asset_ref)) {
      throw new OrgError(400, 'INVALID_INPUT', 'Choose an original upload from this school’s private media library.');
    }
    const target = await db.asTenant(ctx, async (q) => {
      const { section, cls, year } = await S.resolveSection(q, ctx, input);
      await assertSectionAccess(q, ctx, section.id);
      const subject = await S.resolveSubject(q, ctx, year, input.subject);
      return { yearId: String(year.id), classId: String(cls.id), sectionId: String(section.id), subjectId: String(subject.id) };
    });
    const requestFingerprint = crypto.createHash('sha256').update(JSON.stringify([
      target.yearId, target.classId, target.sectionId, target.subjectId, topic, objective, ageBand, input.original_asset_ref,
    ])).digest('hex');
    const prior = await db.asTenant(ctx, async (q) => (await q.query(
      'SELECT public_code,request_fingerprint FROM howdi_org.howdi_school_hots_media_jobs WHERE tenant_id=$1 AND requested_by_user_id=$2 AND idempotency_key=$3',
      [ctx.tenantId, String(ctx.userId), idempotency])).rows[0] || null);
    if (prior) {
      if (String(prior.request_fingerprint) !== requestFingerprint) throw new OrgError(409, 'IDEMPOTENCY_CONFLICT', 'The request key is already in use.');
      return { job: { code: prior.public_code, replayed: true } };
    }
    const inspected = await store.inspectOriginal({ tenantCode: ctx.code, actorUserId: String(ctx.userId), assetRef: input.original_asset_ref });
    if (!inspected || inspected.accepted !== true || inspected.tenantCode !== ctx.code ||
        typeof inspected.storageRef !== 'string' || !SAFE_REF_RE.test(inspected.storageRef) || inspected.storageRef.includes('..') ||
        !HASH_RE.test(String(inspected.sha256 || '')) || !/^video\/(mp4|webm|quicktime)$/.test(String(inspected.mimeType || '')) ||
        !Number.isSafeInteger(inspected.sizeBytes) || inspected.sizeBytes < 1 || inspected.sizeBytes > 500_000_000) {
      throw new OrgError(422, 'ORIGINAL_ASSET_REJECTED', 'That upload is not an approved private video asset.');
    }
    return db.asTenant(ctx, async (q) => {
      const { section, cls, year } = await S.resolveSection(q, ctx, input);
      await assertSectionAccess(q, ctx, section.id);
      const subject = await S.resolveSubject(q, ctx, year, input.subject);
      if ([String(year.id), String(cls.id), String(section.id), String(subject.id)].some((id, i) =>
          id !== [target.yearId, target.classId, target.sectionId, target.subjectId][i]))
        throw new OrgError(409, 'SCHOOL_STRUCTURE_CHANGED', 'The school structure changed while the request was being checked.');
      const existing = (await q.query(`SELECT public_code,request_fingerprint FROM ${TABLE.jobs} WHERE tenant_id=$1 AND requested_by_user_id=$2 AND idempotency_key=$3`,
        [ctx.tenantId, String(ctx.userId), idempotency])).rows[0];
      if (existing) {
        if (String(existing.request_fingerprint) !== requestFingerprint) throw new OrgError(409, 'IDEMPOTENCY_CONFLICT', 'The request key is already in use.');
        return { job: { code: existing.public_code, replayed: true } };
      }
      const row = (await q.query(`INSERT INTO ${TABLE.jobs}
        (tenant_id,public_code,idempotency_key,request_fingerprint,requested_by_user_id,year_id,class_id,section_id,subject_id,topic,objective,age_band,
         original_asset_ref,original_asset_sha256,original_asset_mime_type,original_asset_size_bytes)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,decode($14,'hex'),$15,$16)
        ON CONFLICT (tenant_id,requested_by_user_id,idempotency_key) DO NOTHING
        RETURNING public_code,topic,objective,age_band,generation_state,provider_outcome,review_state,approval_state,provider_attempts,created_at,updated_at`,
      [ctx.tenantId, C.newCode('HVT'), idempotency, requestFingerprint, String(ctx.userId), year.id, cls.id, section.id, subject.id, topic, objective, ageBand,
        inspected.storageRef, inspected.sha256, inspected.mimeType, inspected.sizeBytes])).rows[0];
      if (!row) {
        const replay = (await q.query(`SELECT public_code,request_fingerprint FROM ${TABLE.jobs} WHERE tenant_id=$1 AND requested_by_user_id=$2 AND idempotency_key=$3`,
          [ctx.tenantId, String(ctx.userId), idempotency])).rows[0];
        if (!replay || String(replay.request_fingerprint) !== requestFingerprint) throw new OrgError(409, 'IDEMPOTENCY_CONFLICT', 'The request key is already in use.');
        return { job: { code: replay.public_code, replayed: true } };
      }
      await S.audit(q, ctx, 'school.hots_media_requested', 'hots_media_job', row.public_code, { age_band: ageBand, state: 'queued' });
      return { job: dto(row), replayed: false };
    });
  }

  async function list(ctx, { state = null, cursor = null } = {}) {
    requireSchool(ctx); C.need(ctx, 'hots.media.read'); await assertReady();
    const wanted = state ? C.oneOf(state, ['queued','running','failed','ready'], 'the generation state') : null;
    const after = C.cursorAfter(cursor) || '0';
    return db.asTenant(ctx, async (q) => {
      const rows = (await q.query(`SELECT id,public_code,topic,objective,age_band,generation_state,provider_outcome,review_state,approval_state,provider_attempts,created_at,updated_at,section_id
        FROM ${TABLE.jobs} WHERE tenant_id=$1 AND id>$2::bigint AND ($3::text IS NULL OR generation_state=$3) ORDER BY id LIMIT 51`, [ctx.tenantId, after, wanted])).rows;
      const visible = [];
      for (const row of rows) { try { await assertSectionAccess(q, ctx, row.section_id); visible.push(row); } catch (e) { if (e?.code !== 'NOT_ALLOWED') throw e; } }
      const page = visible.slice(0, 50);
      return { jobs: page.map(dto), next_cursor: rows.length > 50 && page.length ? C.encodeCursor({ a: String(page[page.length - 1].id) }) : null };
    });
  }

  async function detail(ctx, code) {
    requireSchool(ctx); C.need(ctx, 'hots.media.read'); await assertReady();
    return db.asTenant(ctx, async (q) => {
      const row = await getJob(q, ctx, code);
      return { job: { ...dto(row), captions: row.generation_state === 'ready' ? row.captions : [], checkpoints: row.generation_state === 'ready' ? row.checkpoints : [] } };
    });
  }

  async function teacherPreview(ctx, code) {
    requireSchool(ctx); C.need(ctx, 'hots.media.review'); await assertReady();
    const store = requireAdapter('mediaStore', ['createPlaybackSession']);
    return db.asTenant(ctx, async (q) => {
      const row = await getJob(q, ctx, code);
      if (row.generation_state !== 'ready' || !row.generated_asset_ref) throw new OrgError(409, 'MEDIA_NOT_READY', 'This media is not ready for review.');
      const session = await store.createPlaybackSession({ tenantCode: ctx.code, assetRef: row.generated_asset_ref,
        userId: String(ctx.userId), expiresInSeconds: 90, purpose: 'teacher_review' });
      if (!session || session.accepted !== true || !/^[A-Za-z0-9_-]{24,160}$/.test(String(session.sessionId || '')) ||
          !Number.isFinite(Date.parse(session.expiresAt)) || Date.parse(session.expiresAt) <= Date.now() || Date.parse(session.expiresAt) > Date.now() + 120_000)
        throw new OrgError(503, 'PRIVATE_PLAYBACK_UNAVAILABLE', 'Private review playback could not be authorized.');
      await S.audit(q, ctx, 'school.hots_media_teacher_previewed', 'hots_media_job', row.public_code, {});
      return { job: row.public_code, playback: { session_id: session.sessionId, expires_at: new Date(session.expiresAt).toISOString() } };
    });
  }

  async function generate(ctx, code, { retry = false } = {}) {
    requireSchool(ctx); C.need(ctx, retry ? 'hots.media.retry' : 'hots.media.generate'); await assertReady();
    const adapter = requireAdapter('provider', ['start']);
    const claim = await db.asTenant(ctx, async (q) => {
      const prior = await getJob(q, ctx, code, true);
      if (retry) {
        if (prior.generation_state !== 'failed' || !['rejected','failed'].includes(prior.provider_outcome))
          throw new OrgError(409, 'RETRY_NOT_ALLOWED', 'Only a confirmed provider failure can be retried.');
      } else if (prior.generation_state !== 'queued') {
        throw new OrgError(409, 'ILLEGAL_TRANSITION', 'Only a queued media request can start generation.');
      }
      const attempts = Number(prior.provider_attempts || 0) + 1;
      const requestKey = crypto.createHash('sha256').update(`${ctx.code}|${prior.public_code}|${attempts}`).digest('hex');
      const row = (await q.query(`UPDATE ${TABLE.jobs} SET generation_state='running',provider_outcome='started',provider_attempts=$3,provider_request_key=$4,provider_failure_code=NULL,updated_at=now()
        WHERE tenant_id=$1 AND id=$2 RETURNING public_code,topic,objective,age_band,original_asset_ref,original_asset_sha256,original_asset_mime_type,original_asset_size_bytes,provider_attempts,provider_request_key`,
      [ctx.tenantId, prior.id, attempts, requestKey])).rows[0];
      await S.audit(q, ctx, 'school.hots_media_generation_started', 'hots_media_job', row.public_code, { attempt: String(attempts) });
      return row;
    });
    const key = claim.provider_request_key;
    let result;
    try {
      result = await adapter.start({ tenantCode: ctx.code, jobCode: claim.public_code, topic: claim.topic, objective: claim.objective,
        ageBand: claim.age_band, originalAsset: { storageRef: claim.original_asset_ref, sha256: Buffer.from(claim.original_asset_sha256).toString('hex'), mimeType: claim.original_asset_mime_type, sizeBytes: Number(claim.original_asset_size_bytes) }, idempotencyKey: key });
    } catch {
      await setProviderUncertain(ctx, claim.public_code);
      throw new OrgError(503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Generation status is unresolved. Do not retry until it is reconciled.');
    }
    if (result?.definitiveFailure === true) {
      await setProviderFailed(ctx, claim.public_code, safeFailureCode(result.failureCode));
      throw new OrgError(502, 'PROVIDER_REJECTED', 'The approved media provider could not accept this request.');
    }
    if (result?.accepted !== true || typeof result.jobRef !== 'string' || !PROVIDER_REF_RE.test(result.jobRef) || result.jobRef.includes('..') ||
        !['queued','running'].includes(result.state)) {
      await setProviderUncertain(ctx, claim.public_code);
      throw new OrgError(503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Generation status is unresolved. Do not retry until it is reconciled.');
    }
    await db.asTenant(ctx, async (q) => {
      await q.query(`UPDATE ${TABLE.jobs} SET generation_state=$3,provider_outcome='accepted',provider_job_ref=$4,updated_at=now()
        WHERE tenant_id=$1 AND public_code=$2 AND generation_state='running' AND provider_outcome IN ('started','uncertain')`,
      [ctx.tenantId, claim.public_code, result.state, result.jobRef]);
    });
    return { job: { code: claim.public_code, generation_state: result.state, provider_outcome: 'accepted', provider_attempts: claim.provider_attempts } };
  }

  async function refresh(ctx, code) {
    requireSchool(ctx); C.need(ctx, 'hots.media.generate'); await assertReady();
    const adapter = requireAdapter('provider', ['getStatus']);
    const row = await db.asTenant(ctx, (q) => getJob(q, ctx, code, true));
    if (!['queued','running'].includes(row.generation_state) || (!row.provider_job_ref && !row.provider_request_key))
      throw new OrgError(409, 'ILLEGAL_TRANSITION', 'This media job has no reconcilable provider job.');
    let result;
    try {
      if (row.provider_job_ref) result = await adapter.getStatus({ tenantCode: ctx.code, jobRef: row.provider_job_ref });
      else if (row.provider_request_key && typeof adapter.getStatusByIdempotency === 'function')
        result = await adapter.getStatusByIdempotency({ tenantCode: ctx.code, idempotencyKey: row.provider_request_key });
      else throw new Error('provider status lookup is unavailable');
    }
    catch { throw new OrgError(503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Generation status could not be reconciled.'); }
    if (!result || !['queued','running','failed','ready','cancelled'].includes(result.state)) throw new OrgError(503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Generation status could not be reconciled.');
    let generated = null;
    if (result.state === 'ready') {
      const store = requireAdapter('mediaStore', ['inspectGenerated']);
      generated = await store.inspectGenerated({ tenantCode: ctx.code, jobCode: row.public_code, asset: result.asset });
      if (!generated || generated.accepted !== true || generated.tenantCode !== ctx.code || typeof generated.storageRef !== 'string' ||
          !SAFE_REF_RE.test(generated.storageRef) || generated.storageRef.includes('..') || !HASH_RE.test(String(generated.sha256 || '')) ||
          !/^video\/(mp4|webm|quicktime)$/.test(String(generated.mimeType || '')) || !Number.isSafeInteger(generated.sizeBytes) || generated.sizeBytes < 1 || generated.sizeBytes > 500_000_000) {
        throw new OrgError(503, 'HOTS_PRIVATE_MEDIA_UNAVAILABLE', 'The generated media is not stored in the approved private library.');
      }
    }
    const captions = result.state === 'ready' ? validateJsonList(result.captions || [], 'captions', { maxText: 1200 }) : null;
    const checkpoints = result.state === 'ready' ? validateJsonList(result.checkpoints || [], 'checkpoints') : null;
    return db.asTenant(ctx, async (q) => {
      const state = result.state === 'cancelled' ? 'failed' : result.state;
      const out = (await q.query(`UPDATE ${TABLE.jobs} SET generation_state=$3,provider_outcome=$4,provider_failure_code=$5,
        generated_asset_ref=COALESCE($6,generated_asset_ref),generated_asset_sha256=COALESCE(decode($7,'hex'),generated_asset_sha256),
        captions=COALESCE($8::jsonb,captions),checkpoints=COALESCE($9::jsonb,checkpoints),cancelled_at=CASE WHEN $10 THEN now() ELSE cancelled_at END,updated_at=now()
        WHERE tenant_id=$1 AND public_code=$2 AND generation_state IN ('queued','running') RETURNING public_code,topic,objective,age_band,generation_state,provider_outcome,review_state,approval_state,provider_attempts,created_at,updated_at`,
      [ctx.tenantId, row.public_code, state, result.state === 'failed' ? 'failed' : result.state === 'cancelled' ? 'cancelled' : 'accepted',
        result.state === 'failed' ? safeFailureCode(result.failureCode) : null, generated?.storageRef || null, generated?.sha256 || null,
        captions ? JSON.stringify(captions) : null, checkpoints ? JSON.stringify(checkpoints) : null, result.state === 'cancelled'])).rows[0];
      if (!out) throw new OrgError(409, 'ILLEGAL_TRANSITION', 'The media job changed while provider status was being reconciled.');
      await S.audit(q, ctx, 'school.hots_media_status_reconciled', 'hots_media_job', out.public_code, { state: out.generation_state });
      return { job: dto(out) };
    });
  }

  async function cancel(ctx, code) {
    requireSchool(ctx); C.need(ctx, 'hots.media.cancel'); await assertReady();
    const prior = await db.asTenant(ctx, async (q) => {
      const row = await getJob(q, ctx, code, true);
      if (!['queued','running'].includes(row.generation_state) || row.cancelled_at) throw new OrgError(409, 'ILLEGAL_TRANSITION', 'Only an active media job can be cancelled.');
      if (row.generation_state === 'running' && (!provider || typeof provider.cancel !== 'function' || !row.provider_job_ref))
        throw new OrgError(503, 'HOTS_PROVIDER_UNAVAILABLE', 'The provider cannot confirm cancellation yet.');
      await q.query(`UPDATE ${TABLE.jobs} SET cancel_requested_at=COALESCE(cancel_requested_at,now()),updated_at=now() WHERE tenant_id=$1 AND id=$2`, [ctx.tenantId, row.id]);
      return row;
    });
    if (prior.generation_state === 'running') {
      let result;
      try { result = await provider.cancel({ tenantCode: ctx.code, jobRef: prior.provider_job_ref }); } catch { throw new OrgError(503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Cancellation status is unresolved. Reconcile provider status before retrying.'); }
      if (!result || result.confirmed !== true) throw new OrgError(503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Cancellation status is unresolved. Reconcile provider status before retrying.');
    }
    return db.asTenant(ctx, async (q) => {
      const out = (await q.query(`UPDATE ${TABLE.jobs} SET generation_state='failed',provider_outcome='cancelled',cancelled_at=now(),provider_failure_code='cancelled',updated_at=now()
        WHERE tenant_id=$1 AND public_code=$2 AND generation_state IN ('queued','running') AND cancel_requested_at IS NOT NULL
        RETURNING public_code,generation_state,provider_outcome,cancelled_at`, [ctx.tenantId, prior.public_code])).rows[0];
      if (!out) throw new OrgError(409, 'ILLEGAL_TRANSITION', 'The media job changed while cancellation was being confirmed.');
      await S.audit(q, ctx, 'school.hots_media_cancelled', 'hots_media_job', out.public_code, { state: 'failed' });
      return { job: { code: out.public_code, generation_state: out.generation_state, provider_outcome: out.provider_outcome, cancelled_at: out.cancelled_at } };
    });
  }

  async function review(ctx, code, input) {
    requireSchool(ctx); C.need(ctx, 'hots.media.review'); await assertReady();
    const outcome = C.oneOf(input.outcome, ['reviewed','changes_requested','rejected'], 'the review outcome');
    const corrections = C.text(input.corrections || (outcome === 'reviewed' ? '-' : ''), { field: 'the review note', min: 1, max: 2000 });
    const captions = input.captions === undefined ? null : validateJsonList(input.captions, 'captions', { maxText: 1200 });
    const checkpoints = input.checkpoints === undefined ? null : validateJsonList(input.checkpoints, 'checkpoints');
    return db.asTenant(ctx, async (q) => {
      const row = await getJob(q, ctx, code, true);
      if (row.generation_state !== 'ready') throw new OrgError(409, 'ILLEGAL_TRANSITION', 'Only ready media can be reviewed.');
      if (String(row.requested_by_user_id) === String(ctx.userId)) throw new OrgError(403, 'SECOND_PERSON_REQUIRED', 'A different teacher must review the request.');
      const state = outcome;
      const next = (await q.query(`UPDATE ${TABLE.jobs} SET review_state=$3,reviewed_by_user_id=$4,review_corrections=$5,
        captions=COALESCE($6::jsonb,captions),checkpoints=COALESCE($7::jsonb,checkpoints),approval_state='pending',approved_by_user_id=NULL,approval_reason_code=NULL,updated_at=now()
        WHERE tenant_id=$1 AND id=$2 AND generation_state='ready'
        RETURNING public_code,generation_state,review_state,approval_state`,
      [ctx.tenantId, row.id, state, String(ctx.userId), corrections === '-' ? null : corrections,
        captions ? JSON.stringify(captions) : null, checkpoints ? JSON.stringify(checkpoints) : null])).rows[0];
      await S.audit(q, ctx, 'school.hots_media_reviewed', 'hots_media_job', row.public_code, { outcome });
      return { job: next };
    });
  }

  async function approve(ctx, code, input) {
    requireSchool(ctx); C.need(ctx, 'hots.media.approve'); await assertReady();
    const decision = C.oneOf(input.decision, ['approve','reject'], 'the approval decision');
    const reason = C.oneOf(input.reason_code, decision === 'approve' ? ['school_policy_verified','age_band_verified','content_safety_reviewed'] : ['child_safety_concern','policy_not_met','rights_not_verified'], 'the approval reason');
    return db.asTenant(ctx, async (q) => {
      const row = await getJob(q, ctx, code, true);
      if (row.generation_state !== 'ready' || row.review_state !== 'reviewed' || row.approval_state !== 'pending')
        throw new OrgError(409, 'ILLEGAL_TRANSITION', 'Only teacher-reviewed media can be approved.');
      if ([row.requested_by_user_id, row.reviewed_by_user_id].some((id) => String(id) === String(ctx.userId)))
        throw new OrgError(403, 'SECOND_PERSON_REQUIRED', 'A separate school authority must approve this media.');
      const state = decision === 'approve' ? 'approved' : 'rejected';
      const out = (await q.query(`UPDATE ${TABLE.jobs} SET approval_state=$3,approved_by_user_id=$4,approval_reason_code=$5,updated_at=now()
        WHERE tenant_id=$1 AND id=$2 AND approval_state='pending' RETURNING public_code,approval_state`,
      [ctx.tenantId, row.id, state, String(ctx.userId), reason])).rows[0];
      await S.audit(q, ctx, 'school.hots_media_approval_decided', 'hots_media_job', row.public_code, { state, reason_code: reason });
      return { job: out };
    });
  }

  async function assign(ctx, code, input) {
    requireSchool(ctx); C.need(ctx, 'hots.media.assign'); await assertReady();
    const admission = input.student == null || input.student === '' ? null : C.text(input.student, { field: 'the admission number', min: 1, max: 24, pattern: /^[A-Za-z0-9/-]+$/ });
    const policy = requireAdapter('learnerPolicy', ['validateAssignment']);
    return db.asTenant(ctx, async (q) => {
      const row = await getJob(q, ctx, code, true);
      if (row.generation_state !== 'ready' || row.review_state !== 'reviewed' || row.approval_state !== 'approved')
        throw new OrgError(409, 'ILLEGAL_TRANSITION', 'Only approved media can be assigned to learners.');
      const target = await S.resolveSection(q, ctx, input);
      await assertSectionAccess(q, ctx, target.section.id);
      let studentId = null;
      if (admission) {
        const student = (await q.query(`SELECT id,section_id,status FROM howdi_org.howdi_school_students WHERE tenant_id=$1 AND admission_no=$2`, [ctx.tenantId, admission])).rows[0];
        if (!student || String(student.section_id) !== String(target.section.id) || student.status !== 'active') throw new OrgError(404, 'STUDENT_NOT_FOUND', 'That active student was not found in this section.');
        studentId = String(student.id);
      }
      const allowed = await policy.validateAssignment({ tenantCode: ctx.code, sectionRef: `${target.year.name}/${target.cls.label}/${target.section.name}`,
        admissionNo: admission, ageBand: row.age_band, operatorUserId: String(ctx.userId) });
      if (!allowed || allowed.accepted !== true || allowed.ageBand !== row.age_band || allowed.tenantCode !== ctx.code ||
          typeof allowed.decisionRef !== 'string' || !/^policy:[A-Za-z0-9._:-]{16,180}$/.test(allowed.decisionRef))
        throw new OrgError(422, 'LEARNER_POLICY_REJECTED', 'The age-band and learner safety policy could not verify this assignment.');
      const assignment = (await q.query(`INSERT INTO ${TABLE.assignments}
        (tenant_id,public_code,job_id,section_id,student_id,assigned_by_user_id,policy_decision_ref)
        VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING public_code,status`,
      [ctx.tenantId, C.newCode('HVA'), row.id, target.section.id, studentId, String(ctx.userId), allowed.decisionRef])).rows[0];
      if (!assignment) throw new OrgError(409, 'ALREADY_ASSIGNED', 'This media is already assigned to that learner group.');
      await S.audit(q, ctx, 'school.hots_media_assigned', 'hots_media_assignment', assignment.public_code, { age_band: row.age_band, target: admission ? 'student' : 'section' });
      return { assignment: { code: assignment.public_code, status: assignment.status, age_band: row.age_band, target: admission ? 'student' : 'section' } };
    });
  }

  async function learnerContent(ctx, assignmentCode) {
    requireSchool(ctx); C.need(ctx, 'self.view'); await assertReady();
    const policy = requireAdapter('learnerPolicy', ['resolveLearner']);
    const store = requireAdapter('mediaStore', ['createPlaybackSession']);
    const learner = await policy.resolveLearner({ tenantCode: ctx.code, userId: String(ctx.userId) });
    if (!learner || learner.accepted !== true || learner.permissionVerified !== true || learner.tenantCode !== ctx.code || !['2-5','6-9','10-14'].includes(learner.ageBand))
      throw new OrgError(403, 'LEARNER_NOT_ELIGIBLE', 'This learner is not eligible for this media.');
    if (learner.ageBand === '2-5')
      throw new OrgError(403, 'GUARDIAN_OR_TEACHER_REQUIRED', 'A verified adult-operated learning route is required for this age band.');
    return db.asTenant(ctx, async (q) => {
      const row = (await q.query(`SELECT a.public_code,a.student_id,a.section_id,j.public_code AS job_code,j.topic,j.objective,j.age_band,j.generated_asset_ref,j.captions,j.checkpoints
        FROM ${TABLE.assignments} a JOIN ${TABLE.jobs} j ON j.id=a.job_id AND j.tenant_id=a.tenant_id
        JOIN howdi_org.howdi_school_students st ON st.tenant_id=a.tenant_id AND st.user_id=$3 AND st.status='active'
        WHERE a.tenant_id=$1 AND a.public_code=$2 AND a.status='active' AND j.generation_state='ready' AND j.approval_state='approved'
          AND j.age_band=$4 AND st.section_id=a.section_id AND (a.student_id IS NULL OR a.student_id=st.id)`,
      [ctx.tenantId, requireAssignmentCode(assignmentCode), String(ctx.userId), learner.ageBand])).rows[0];
      if (!row) throw new OrgError(404, 'NOT_FOUND', 'That learning assignment is not available.');
      const session = await store.createPlaybackSession({ tenantCode: ctx.code, assetRef: row.generated_asset_ref, userId: String(ctx.userId), expiresInSeconds: 90 });
      if (!session || session.accepted !== true || !/^[A-Za-z0-9_-]{24,160}$/.test(String(session.sessionId || '')) ||
          !Number.isFinite(Date.parse(session.expiresAt)) || Date.parse(session.expiresAt) <= Date.now() || Date.parse(session.expiresAt) > Date.now() + 120_000)
        throw new OrgError(503, 'PRIVATE_PLAYBACK_UNAVAILABLE', 'Private playback could not be authorized.');
      await S.audit(q, ctx, 'school.hots_media_accessed', 'hots_media_assignment', row.public_code, { age_band: learner.ageBand });
      return { assignment: row.public_code, topic: row.topic, objective: row.objective, age_band: learner.ageBand,
        captions: row.captions || [], checkpoints: row.checkpoints || [], playback: { session_id: session.sessionId, expires_at: new Date(session.expiresAt).toISOString() } };
    });
  }

  async function progress(ctx, assignmentCode, input) {
    requireSchool(ctx); C.need(ctx, 'self.view'); await assertReady();
    const policy = requireAdapter('learnerPolicy', ['resolveLearner']);
    const learner = await policy.resolveLearner({ tenantCode: ctx.code, userId: String(ctx.userId) });
    if (!learner || learner.accepted !== true || learner.permissionVerified !== true || learner.tenantCode !== ctx.code || !AGE_BANDS.includes(learner.ageBand)) throw new OrgError(403, 'LEARNER_NOT_ELIGIBLE', 'This learner is not eligible for this media.');
    if (learner.ageBand === '2-5')
      throw new OrgError(403, 'GUARDIAN_OR_TEACHER_REQUIRED', 'A verified adult-operated learning route is required for this age band.');
    const state = C.oneOf(input.state, ['started','paused','completed'], 'the progress state');
    const checkpoint = input.checkpoint_code == null ? null : C.text(input.checkpoint_code, { field: 'the checkpoint', min: 1, max: 40, pattern: /^[A-Za-z0-9._-]+$/ });
    return db.asTenant(ctx, async (q) => {
      const assignment = (await q.query(`SELECT a.id,a.public_code,a.section_id,a.student_id,j.checkpoints,j.age_band FROM ${TABLE.assignments} a
        JOIN ${TABLE.jobs} j ON j.id=a.job_id AND j.tenant_id=a.tenant_id JOIN howdi_org.howdi_school_students st ON st.tenant_id=a.tenant_id AND st.user_id=$3
        WHERE a.tenant_id=$1 AND a.public_code=$2 AND a.status='active' AND j.generation_state='ready' AND j.approval_state='approved'
          AND j.age_band=$4 AND st.status='active' AND st.section_id=a.section_id AND (a.student_id IS NULL OR a.student_id=st.id)`,
      [ctx.tenantId, requireAssignmentCode(assignmentCode), String(ctx.userId), learner.ageBand])).rows[0];
      if (!assignment) throw new OrgError(404, 'NOT_FOUND', 'That learning assignment is not available.');
      if (checkpoint && !(assignment.checkpoints || []).some((x) => x.code === checkpoint)) throw new OrgError(400, 'INVALID_INPUT', 'That checkpoint is not part of this activity.');
      await q.query(`INSERT INTO ${TABLE.progress}(tenant_id,assignment_id,student_id,state,checkpoint_code,updated_at)
        SELECT $1,$2,st.id,$4,$5,now() FROM howdi_org.howdi_school_students st WHERE st.tenant_id=$1 AND st.user_id=$3 AND st.status='active'
        ON CONFLICT (tenant_id,assignment_id,student_id) DO UPDATE SET state=EXCLUDED.state,checkpoint_code=EXCLUDED.checkpoint_code,updated_at=now()`,
      [ctx.tenantId, assignment.id, String(ctx.userId), state, checkpoint]);
      await S.audit(q, ctx, 'school.hots_media_progress_saved', 'hots_media_assignment', assignment.public_code, { state, checkpoint: checkpoint || 'none', learner: C.studentRef(ctx, learner.studentId) });
      return { assignment: assignment.public_code, state, checkpoint_code: checkpoint };
    });
  }

  async function setProviderUncertain(ctx, code) {
    try { await db.asTenant(ctx, async (q) => { await q.query(`UPDATE ${TABLE.jobs} SET provider_outcome='uncertain',updated_at=now() WHERE tenant_id=$1 AND public_code=$2 AND generation_state='running'`, [ctx.tenantId, code]); await S.audit(q, ctx, 'school.hots_media_provider_uncertain', 'hots_media_job', code, { state: 'running' }); }); } catch { /* remain running; never retry */ }
  }
  async function setProviderFailed(ctx, code, failureCode) {
    await db.asTenant(ctx, async (q) => { await q.query(`UPDATE ${TABLE.jobs} SET generation_state='failed',provider_outcome='rejected',provider_failure_code=$3,updated_at=now() WHERE tenant_id=$1 AND public_code=$2 AND generation_state='running'`, [ctx.tenantId, code, failureCode]); await S.audit(q, ctx, 'school.hots_media_provider_rejected', 'hots_media_job', code, { reason_code: failureCode }); });
  }
  return { create, list, detail, teacherPreview, generate, refresh, cancel, review, approve, assign, learnerContent, progress, assertReady };
}

function requireAssignmentCode(code) {
  if (!/^HVA-[A-Z2-7]{6}$/.test(String(code || ''))) throw new OrgError(404, 'NOT_FOUND', 'That learning assignment was not found.');
  return String(code);
}
function safeFailureCode(code) { return /^[a-z][a-z0-9_]{1,39}$/.test(String(code || '')) ? String(code) : 'provider_rejected'; }

module.exports = { createSchoolHots, AGE_BANDS, TABLE, REQUIRED_COLUMNS, dto, validateJsonList, requireAssignmentCode };
