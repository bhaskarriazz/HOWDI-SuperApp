'use strict';

// Admin support cases reuse the existing V16.5C queue. This module performs no
// schema changes at runtime. Its additive schema is an owner-run proposal under
// backend/schema-proposals/ADM-CASE-WORKFLOW.md.
// Keep workflow cases separate from the existing read-only operations queue.
const BASE = '/api/admin/support-cases';
const STATES = new Set(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']);
const PRIORITIES = new Set(['LOW', 'NORMAL', 'HIGH', 'URGENT']);
const MODULES = new Set(['PLATFORM', 'CONNECT', 'SHOP', 'WORKS', 'LEARN', 'MOVE']);
const ASSIGNMENTS = new Set(['me', 'assigned', 'unassigned']);
const TRANSITIONS = Object.freeze({
  OPEN: new Set(['IN_PROGRESS']),
  IN_PROGRESS: new Set(['OPEN', 'RESOLVED']),
  RESOLVED: new Set(['OPEN', 'CLOSED']),
  CLOSED: new Set(),
});
const rejectCaseOperation = (status, code, message) => {
  const error = new Error(message);
  error.caseResponse = { status, code, message };
  return error;
};

const SCHEMA_PREFLIGHT_SQL = `
WITH s AS (SELECT current_schema() AS n),
o AS (
  SELECT current_user AS db_role, current_database() AS db_name,
    to_regclass(format('%I.%I', s.n, 'howdi_admin_support_queue_v165c')) AS q,
    to_regclass(format('%I.%I', s.n, 'howdi_admin_support_events_v165c')) AS e,
    to_regclass(format('%I.%I', s.n, 'howdi_staff')) AS staff,
    to_regclass(format('%I.%I', s.n, 'howdi_staff_audit')) AS audit
  FROM s
),
columns_ok AS (
  SELECT
    (SELECT count(*) FROM information_schema.columns c, s WHERE c.table_schema=s.n AND c.table_name='howdi_admin_support_queue_v165c'
      AND c.column_name = ANY(ARRAY['id','module','reference_type','reference_id','subject','priority','status','assigned_staff_id','sla_due_at','internal_notes','created_at','updated_at'])) = 12 AS queue_columns,
    (SELECT count(*) FROM information_schema.columns c, s WHERE c.table_schema=s.n AND c.table_name='howdi_admin_support_events_v165c'
      AND c.column_name = ANY(ARRAY['id','support_case_id','action','actor_staff_id','actor_session_id','from_status','to_status','from_assigned_staff_id','to_assigned_staff_id','note','created_at'])) = 11 AS event_columns,
    (SELECT count(*) FROM information_schema.columns c, s WHERE c.table_schema=s.n AND c.table_name='howdi_staff_audit'
      AND c.column_name = ANY(ARRAY['id','actor_staff_id','actor_label','session_id','action','target_staff_id','ip_address','metadata'])) = 8 AS audit_columns
)
SELECT o.db_role, o.db_name,
  o.q IS NOT NULL AND o.e IS NOT NULL AND o.staff IS NOT NULL AND o.audit IS NOT NULL AS relations_exist,
  c.queue_columns AND c.event_columns AND c.audit_columns AS columns_exist,
  COALESCE(has_table_privilege(o.db_role,o.q,'SELECT') AND has_table_privilege(o.db_role,o.q,'INSERT') AND has_table_privilege(o.db_role,o.q,'UPDATE'),FALSE) AS queue_privileges,
  COALESCE(has_table_privilege(o.db_role,o.e,'SELECT') AND has_table_privilege(o.db_role,o.e,'INSERT'),FALSE) AS event_privileges,
  COALESCE(has_table_privilege(o.db_role,o.staff,'SELECT'),FALSE) AS staff_read,
  COALESCE(has_table_privilege(o.db_role,o.audit,'INSERT'),FALSE) AS audit_insert,
  COALESCE(NOT has_table_privilege(o.db_role,o.q,'DELETE') AND NOT has_table_privilege(o.db_role,o.q,'TRUNCATE'),FALSE) AS queue_delete_denied,
  COALESCE(NOT has_table_privilege(o.db_role,o.e,'UPDATE') AND NOT has_table_privilege(o.db_role,o.e,'DELETE')
    AND NOT has_table_privilege(o.db_role,o.e,'TRUNCATE'),FALSE) AS event_mutation_denied,
  COALESCE(NOT has_table_privilege(o.db_role,o.audit,'UPDATE') AND NOT has_table_privilege(o.db_role,o.audit,'DELETE')
    AND NOT has_table_privilege(o.db_role,o.audit,'TRUNCATE'),FALSE) AS audit_mutation_denied,
  COALESCE(has_sequence_privilege(o.db_role,to_regclass(format('%I.%I',current_schema(),'howdi_admin_support_events_v165c_id_seq')),'USAGE'),FALSE) AS event_sequence_usage,
  NOT EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname=o.db_role AND (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls)) AS runtime_role_restricted,
  NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.oid IN (o.q,o.e,o.audit) AND c.relowner=(SELECT oid FROM pg_roles WHERE rolname=o.db_role)) AS runtime_not_object_owner,
  COALESCE(has_schema_privilege(o.db_role,current_schema(),'USAGE') AND NOT has_schema_privilege(o.db_role,current_schema(),'CREATE'),FALSE) AS schema_usage_without_create,
  NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.oid IN (o.q,o.e,o.audit)
    AND pg_has_role(o.db_role,c.relowner,'MEMBER')) AS no_owner_role_membership,
  EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid=o.audit AND t.tgname='howdi_staff_audit_ro_trg' AND t.tgenabled <> 'D') AS staff_audit_append_only,
  EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid=o.e AND t.tgname='howdi_admin_support_events_append_only' AND t.tgenabled <> 'D') AS event_append_only
FROM o CROSS JOIN columns_ok c`;

const safeText = (value, max = 1000) => String(value ?? '').slice(0, max)
  .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, '[email]')
  .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/ig, '[identifier]')
  .replace(/\b\d{12,}\b/g, '[identifier]')
  .replace(/\b(?:\+?\d[\d\s().-]{7,}\d)\b/g, '[phone]');

// Search the same kinds of redacted subject data shown to staff. Never search
// internal notes, reference IDs or staff information.
const CASE_QUEUE_WHERE = String.raw`
  WHERE ($1::text IS NULL OR c.status=$1)
    AND ($2::text IS NULL OR c.module=$2)
    AND ($3::text IS NULL OR c.priority=$3)
    AND ($4::text IS NULL OR ($4='me' AND c.assigned_staff_id=$6::bigint)
      OR ($4='assigned' AND c.assigned_staff_id IS NOT NULL)
      OR ($4='unassigned' AND c.assigned_staff_id IS NULL))
    AND ($5::text IS NULL OR strpos(lower(left(
      regexp_replace(regexp_replace(regexp_replace(regexp_replace(c.subject,
        $$[[:alnum:]_.+-]+@[[:alnum:]_.-]+\.[[:alpha:]]{2,}$$, '[email]', 'g'),
        $$\m[0-9A-Fa-f]{8}-[0-9A-Fa-f-]{27,}\M$$, '[identifier]', 'g'),
        $$\m[0-9]{12,}\M$$, '[identifier]', 'g'),
        $$\m[0-9][0-9[:space:]().-]{7,}[0-9]\M$$, '[phone]', 'g'), 220)),
      lower($5::text)) > 0)`;

function createAdminCases({ pool, authz, sendJSON, getRequestIp = (req) => req.socket?.remoteAddress || null }) {
  if (!pool || !authz || typeof sendJSON !== 'function') throw new TypeError('Admin cases require pool, authz and sendJSON.');
  const reply = (res, status, code, message, extra = {}) => sendJSON(res, status, { status: status >= 200 && status < 300 ? 'success' : 'error', ...(code ? { code } : {}), ...(message ? { message } : {}), ...extra });

  async function ready() {
    try {
      const row = (await pool.query(SCHEMA_PREFLIGHT_SQL)).rows?.[0];
      return Boolean(row && row.relations_exist && row.columns_exist && row.queue_privileges && row.event_privileges && row.staff_read && row.audit_insert &&
        row.queue_delete_denied && row.event_mutation_denied && row.audit_mutation_denied && row.event_sequence_usage && row.runtime_role_restricted && row.runtime_not_object_owner &&
        row.schema_usage_without_create && row.no_owner_role_membership && row.staff_audit_append_only && row.event_append_only);
    } catch {
      return false;
    }
  }

  async function permitted(req, res, action) {
    const session = req.adminSession;
    if (!session || session.auth_method !== 'staff' || !Number.isSafeInteger(Number(session.staff_id)) || Number(session.staff_id) < 1 || !session.mfa_verified_at) {
      reply(res, 403, 'STAFF_IDENTITY_REQUIRED', 'An active individual Admin staff session is required.');
      return false;
    }
    try {
      const decision = await authz.can(session, action, { organizationId: null });
      if (decision?.allowed) return true;
      const unavailable = decision?.reason === 'ORG_VALIDATION_UNAVAILABLE';
      reply(res, unavailable ? 503 : 403, unavailable ? 'AUTHORIZATION_UNAVAILABLE' : 'FORBIDDEN', 'The required platform support permission was not verified.');
      return false;
    } catch {
      reply(res, 503, 'AUTHORIZATION_UNAVAILABLE', 'The required platform support permission could not be verified.');
      return false;
    }
  }

  async function withTransaction(work, { consistentRead = false } = {}) {
    const client = await pool.connect();
    try {
      await client.query(consistentRead ? 'BEGIN ISOLATION LEVEL REPEATABLE READ' : 'BEGIN');
      const value = await work(client);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async function appendEvent(client, req, caseId, event) {
    const session = req.adminSession;
    const row = (await client.query(`INSERT INTO howdi_admin_support_events_v165c
      (support_case_id,action,actor_staff_id,actor_session_id,from_status,to_status,
       from_assigned_staff_id,to_assigned_staff_id,note)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [
      caseId, event.action, Number(session.staff_id), session.id || null, event.fromStatus ?? null,
      event.toStatus ?? null, event.fromAssignee ?? null, event.toAssignee ?? null, event.note ?? null,
    ])).rows[0];
    await client.query(`INSERT INTO howdi_staff_audit
      (actor_staff_id,actor_label,session_id,action,target_staff_id,ip_address,metadata)
      VALUES($1,$2,$3,$4,NULL,$5,$6::jsonb)`, [
      Number(session.staff_id), `staff:${String(session.staff_code || 'STF-UNKNOWN').slice(0, 20)}`,
      session.id || null, `SUPPORT_CASE_${event.action}`.slice(0, 60), String(getRequestIp(req) || '').slice(0, 100),
      JSON.stringify({ resource_type: 'support_case', resource_id: String(caseId), event_id: String(row.id),
        before_status: event.fromStatus ?? null, after_status: event.toStatus ?? null,
        outcome: 'success' }),
    ]);
    return row;
  }

  const caseDto = (row, session) => ({
    case_id: String(row.case_id), module: row.module, reference_type: row.reference_type || null,
    reference_id: safeText(row.reference_id, 180) || null, subject: safeText(row.subject, 220),
    priority: row.priority, status: row.status, assigned_staff_code: row.assigned_staff_code || null,
    assigned_staff_name: row.assigned_staff_code ? safeText(row.assigned_staff_name, 120) : null,
    assigned_to_me: Boolean(row.assigned_staff_id && Number(row.assigned_staff_id) === Number(session.staff_id)),
    sla_due_at: row.sla_due_at || null, created_at: row.created_at, updated_at: row.updated_at,
  });

  async function unavailable(res) {
    reply(res, 503, 'ADMIN_CASE_SCHEMA_NOT_READY', 'Support case storage is not installed with the required least-privilege and append-only protections.');
  }

  async function list(req, res) {
    if (!(await permitted(req, res, 'support.case.read'))) return;
    const status = String(req.query?.status || '').trim().toUpperCase();
    const module = String(req.query?.module || '').trim().toUpperCase();
    const priority = String(req.query?.priority || '').trim().toUpperCase();
    const assignment = String(req.query?.assignment || '').trim().toLowerCase();
    const search = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
    if (status && status !== 'ALL' && !STATES.has(status)) return reply(res, 400, 'INVALID_STATUS', 'Choose a valid support case status.');
    if (module && module !== 'ALL' && !MODULES.has(module)) return reply(res, 400, 'INVALID_MODULE', 'Choose a valid support case module.');
    if (priority && priority !== 'ALL' && !PRIORITIES.has(priority)) return reply(res, 400, 'INVALID_PRIORITY', 'Choose a valid support case priority.');
    if (assignment && assignment !== 'all' && !ASSIGNMENTS.has(assignment)) return reply(res, 400, 'INVALID_ASSIGNMENT', 'Choose a valid assignment filter.');
    if ((req.query?.q != null && typeof req.query.q !== 'string') ||
        (search && (search.length < 2 || search.length > 100 || /[\u0000-\u001f\u007f]/.test(search)))) {
      return reply(res, 400, 'INVALID_SEARCH', 'Search by 2–100 characters of the case subject.');
    }
    if (!(await ready())) return unavailable(res);
    const limit = /^\d+$/.test(String(req.query?.limit ?? '')) ? Math.max(1, Math.min(Number(req.query.limit), 100)) : 50;
    const offset = /^\d+$/.test(String(req.query?.offset ?? '')) ? Math.min(Number(req.query.offset), 1000000) : 0;
    const selected = (value) => value && value.toLowerCase() !== 'all' ? value : null;
    const filters = [selected(status), selected(module), selected(priority), selected(assignment), search || null, Number(req.adminSession.staff_id)];
    try {
      const result = await withTransaction(async (client) => {
        const count = Number((await client.query(`SELECT COUNT(*)::int AS count FROM howdi_admin_support_queue_v165c c ${CASE_QUEUE_WHERE}`, filters)).rows[0]?.count || 0);
        const rows = (await client.query(`SELECT c.id::text AS case_id,c.module,c.reference_type,c.reference_id,c.subject,c.priority,c.status,
            c.assigned_staff_id::text AS assigned_staff_id,s.staff_code AS assigned_staff_code,s.display_name AS assigned_staff_name,
            c.sla_due_at,c.created_at,c.updated_at
          FROM howdi_admin_support_queue_v165c c LEFT JOIN howdi_staff s ON s.id=c.assigned_staff_id
          ${CASE_QUEUE_WHERE} ORDER BY c.created_at ASC,c.id ASC LIMIT $7 OFFSET $8`, [...filters, limit, offset])).rows;
        await appendEventAuditOnly(client, req, 'SUPPORT_CASE_LIST_READ', {
          count: rows.length, status: filters[0], module: filters[1], priority: filters[2], assignment: filters[3],
          subject_search: Boolean(search),
        });
        return { count, cases: rows.map((row) => caseDto(row, req.adminSession)), limit, offset };
      }, { consistentRead: true });
      reply(res, 200, null, null, result);
    } catch {
      reply(res, 500, 'SERVER_ERROR', 'Unable to load the support case queue.');
    }
  }

  async function appendEventAuditOnly(client, req, action, metadata) {
    const session = req.adminSession;
    await client.query(`INSERT INTO howdi_staff_audit
      (actor_staff_id,actor_label,session_id,action,target_staff_id,ip_address,metadata)
      VALUES($1,$2,$3,$4,NULL,$5,$6::jsonb)`, [
      Number(session.staff_id), `staff:${String(session.staff_code || 'STF-UNKNOWN').slice(0, 20)}`,
      session.id || null, action.slice(0, 60), String(getRequestIp(req) || '').slice(0, 100), JSON.stringify(metadata),
    ]);
  }

  async function detail(req, res) {
    if (!(await permitted(req, res, 'support.case.read'))) return;
    if (!(await ready())) return unavailable(res);
    const caseId = req.params?.caseId;
    if (!/^\d{1,18}$/.test(String(caseId || ''))) return reply(res, 400, 'INVALID_CASE_ID', 'The support case reference is invalid.');
    try {
      const result = await withTransaction(async (client) => {
        const row = (await client.query(`SELECT c.id::text AS case_id,c.module,c.reference_type,c.reference_id,c.subject,c.priority,c.status,
            c.assigned_staff_id::text AS assigned_staff_id,s.staff_code AS assigned_staff_code,s.display_name AS assigned_staff_name,
            c.sla_due_at,c.internal_notes,c.created_at,c.updated_at
          FROM howdi_admin_support_queue_v165c c LEFT JOIN howdi_staff s ON s.id=c.assigned_staff_id WHERE c.id=$1`, [caseId])).rows[0];
        if (!row) return null;
        const events = (await client.query(`SELECT e.action,e.from_status,e.to_status,e.note,
            fa.staff_code AS from_assigned_staff_code,ta.staff_code AS to_assigned_staff_code,
            actor.staff_code AS actor_staff_code,e.created_at
          FROM howdi_admin_support_events_v165c e JOIN howdi_staff actor ON actor.id=e.actor_staff_id
          LEFT JOIN howdi_staff fa ON fa.id=e.from_assigned_staff_id LEFT JOIN howdi_staff ta ON ta.id=e.to_assigned_staff_id
          WHERE e.support_case_id=$1 ORDER BY e.created_at DESC,e.id DESC LIMIT 100`, [caseId])).rows;
        await appendEventAuditOnly(client, req, 'SUPPORT_CASE_DETAIL_READ', { resource_type: 'support_case', resource_id: String(caseId) });
        const item = caseDto(row, req.adminSession);
        return { item: { ...item, internal_notes: safeText(row.internal_notes, 10000) }, events: events.map((event) => ({
          action: event.action, from_status: event.from_status, to_status: event.to_status,
          from_assigned_staff_code: event.from_assigned_staff_code || null, to_assigned_staff_code: event.to_assigned_staff_code || null,
          actor_staff_code: event.actor_staff_code, note: safeText(event.note, 1000) || null, created_at: event.created_at,
        })) };
      });
      if (!result) return reply(res, 404, 'NOT_FOUND', 'Support case not found.');
      reply(res, 200, null, null, result);
    } catch {
      reply(res, 500, 'SERVER_ERROR', 'Unable to load support case details.');
    }
  }

  async function create(req, res) {
    if (!(await permitted(req, res, 'support.case.update'))) return;
    if (!(await ready())) return unavailable(res);
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const module = String(body.module || 'PLATFORM').trim().toUpperCase();
    const referenceType = body.referenceType == null || body.referenceType === '' ? null : String(body.referenceType).trim().toUpperCase();
    const referenceId = body.referenceId == null || body.referenceId === '' ? null : String(body.referenceId).trim();
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const priority = String(body.priority || 'NORMAL').trim().toUpperCase();
    const rawUserId = body.user_id ?? body.userId ?? body.customer_id ?? body.customerId;
    if (rawUserId != null && rawUserId !== '') return reply(res, 400, 'CLIENT_IDENTITY_FORBIDDEN', 'Requester identity is resolved by HOWDI and cannot be supplied by this form.');
    if (!MODULES.has(module) || (referenceType !== null && !/^[A-Z][A-Z0-9_]{0,49}$/.test(referenceType)) ||
        (referenceId !== null && (!referenceId || referenceId.length > 180 || /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(referenceId) || /^[0-9]+$/.test(referenceId) || /@/.test(referenceId))) ||
        !subject || subject.length > 220 || !PRIORITIES.has(priority)) return reply(res, 400, 'INVALID_CASE', 'Provide a valid module, subject and safe optional reference.');
    try {
      const result = await withTransaction(async (client) => {
        const row = (await client.query(`INSERT INTO howdi_admin_support_queue_v165c
          (module,reference_type,reference_id,subject,priority,status,assigned_staff_id)
          VALUES($1,$2,$3,$4,$5,'OPEN',NULL) RETURNING id`, [module, referenceType, referenceId, subject, priority])).rows[0];
        await appendEvent(client, req, row.id, { action: 'CASE_CREATED', toStatus: 'OPEN' });
        return String(row.id);
      });
      reply(res, 201, null, null, { case_id: result, case_status: 'OPEN' });
    } catch {
      reply(res, 500, 'SERVER_ERROR', 'Unable to create the support case.');
    }
  }

  async function update(req, res) {
    if (!(await permitted(req, res, 'support.case.update'))) return;
    if (!(await ready())) return unavailable(res);
    const caseId = req.params?.caseId;
    if (!/^\d{1,18}$/.test(String(caseId || ''))) return reply(res, 400, 'INVALID_CASE_ID', 'The support case reference is invalid.');
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const op = String(body.action || '');
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    const staffId = Number(req.adminSession.staff_id);
    try {
      const result = await withTransaction(async (client) => {
        const locked = (await client.query(`SELECT id,status,assigned_staff_id,priority,internal_notes
          FROM howdi_admin_support_queue_v165c WHERE id=$1 FOR UPDATE`, [caseId])).rows[0];
        if (!locked) throw rejectCaseOperation(404, 'NOT_FOUND', 'Support case not found.');
        const fromStatus = String(locked.status || '').toUpperCase();
        if (!STATES.has(fromStatus)) throw rejectCaseOperation(409, 'INVALID_STATE', 'This case status is unsupported and read-only.');
        const currentOwner = locked.assigned_staff_id == null ? null : Number(locked.assigned_staff_id);
        let action, toStatus = fromStatus, toOwner = currentOwner;
        if (['status', 'note', 'escalate'].includes(op) && currentOwner !== staffId) throw rejectCaseOperation(409, 'NOT_CASE_OWNER', 'Claim this case before updating it.');
        if (op === 'claim') {
          if (fromStatus === 'CLOSED') throw rejectCaseOperation(409, 'CASE_CLOSED', 'Closed cases cannot be claimed.');
          if (currentOwner != null && currentOwner !== staffId) throw rejectCaseOperation(409, 'CASE_OWNED', 'This case is assigned to another staff member.');
          if (currentOwner === staffId) throw rejectCaseOperation(409, 'ALREADY_OWNED', 'You already own this case.');
          toOwner = staffId; action = 'CLAIMED';
        } else if (op === 'release') {
          if (currentOwner !== staffId) throw rejectCaseOperation(409, 'NOT_CASE_OWNER', 'Only the assigned staff member can release this case.');
          toOwner = null; action = 'RELEASED';
        } else if (op === 'status') {
          const wanted = String(body.status || '').toUpperCase();
          if (!STATES.has(wanted) || !TRANSITIONS[fromStatus].has(wanted)) throw rejectCaseOperation(409, 'INVALID_TRANSITION', 'That case status transition is not allowed.');
          toStatus = wanted; action = 'STATUS_CHANGED';
        } else if (op === 'note') {
          if (!note || note.length > 1000) throw rejectCaseOperation(400, 'NOTE_REQUIRED', 'Enter an internal note of 1–1000 characters.');
          action = 'NOTE_ADDED';
        } else if (op === 'escalate') {
          if (note.length < 5 || note.length > 1000) throw rejectCaseOperation(400, 'REASON_REQUIRED', 'Enter an escalation reason of 5–1000 characters.');
          action = 'ESCALATION_RECORDED';
        } else throw rejectCaseOperation(400, 'INVALID_ACTION', 'Choose a supported case action.');

        await client.query(`UPDATE howdi_admin_support_queue_v165c SET status=$2,assigned_staff_id=$3,
          internal_notes=CASE WHEN $4::boolean THEN CONCAT_WS(E'\\n',NULLIF(internal_notes,''),$5::text) ELSE internal_notes END,
          updated_at=NOW() WHERE id=$1`, [caseId, toStatus, toOwner, action === 'NOTE_ADDED', action === 'NOTE_ADDED' ? note : null]);
        await appendEvent(client, req, caseId, { action, fromStatus, toStatus, fromAssignee: currentOwner, toAssignee: toOwner, note: note || null });
        return { case_id: String(caseId), action, case_status: toStatus, assigned_to_me: toOwner === staffId };
      });
      reply(res, 200, null, null, result);
    } catch (error) {
      if (error?.caseResponse) return reply(res, error.caseResponse.status, error.caseResponse.code, error.caseResponse.message);
      reply(res, 500, 'SERVER_ERROR', 'Unable to update the support case.');
    }
  }

  function methodNotAllowed(_req, res) { reply(res, 405, 'METHOD_NOT_ALLOWED', 'This method is not supported for support cases.'); }
  function register(app) {
    app.get(BASE, list); app.post(BASE, create); app.put(BASE, methodNotAllowed); app.patch(BASE, methodNotAllowed); app.delete(BASE, methodNotAllowed);
    app.get(`${BASE}/:caseId`, detail); app.post(`${BASE}/:caseId`, methodNotAllowed); app.put(`${BASE}/:caseId`, methodNotAllowed); app.patch(`${BASE}/:caseId`, update); app.delete(`${BASE}/:caseId`, methodNotAllowed);
  }
  return { register, list, detail, create, update, ready, schemaPreflightSql: SCHEMA_PREFLIGHT_SQL };
}

module.exports = { createAdminCases, SCHEMA_PREFLIGHT_SQL, safeText };
