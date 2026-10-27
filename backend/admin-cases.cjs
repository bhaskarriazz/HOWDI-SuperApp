'use strict';

// Admin support case operations use the existing platform-wide V16.5C queue.
// The source table has no tenant key, so this API requires explicit global
// support.case.* grants and never accepts caller-supplied tenant scope.
function createAdminCases({ pool, authz, sendJSON, getBody }) {
  const base = '/api/admin/v165c/support';
  const statuses = new Set(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']);
  let schemaPromise = null;

  async function ensureSchema() {
    await pool.query(`ALTER TABLE howdi_admin_support_queue_v165c
      ADD COLUMN IF NOT EXISTS assigned_staff_id BIGINT`);
    await pool.query(`DO $do$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint
        WHERE conname='howdi_admin_support_assigned_staff_fk'
          AND conrelid='howdi_admin_support_queue_v165c'::regclass) THEN
        ALTER TABLE howdi_admin_support_queue_v165c
          ADD CONSTRAINT howdi_admin_support_assigned_staff_fk
          FOREIGN KEY (assigned_staff_id) REFERENCES howdi_staff(id) ON DELETE RESTRICT;
      END IF;
    END $do$`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_admin_support_events_v165c (
      id BIGSERIAL PRIMARY KEY,
      support_case_id BIGINT NOT NULL REFERENCES howdi_admin_support_queue_v165c(id) ON DELETE RESTRICT,
      action VARCHAR(32) NOT NULL CHECK (action IN ('CASE_CREATED','CLAIMED','RELEASED','STATUS_CHANGED','NOTE_ADDED','ESCALATION_RECORDED')),
      actor_staff_id BIGINT NOT NULL REFERENCES howdi_staff(id) ON DELETE RESTRICT,
      actor_session_id UUID REFERENCES howdi_admin_sessions(id) ON DELETE SET NULL,
      from_status VARCHAR(24), to_status VARCHAR(24),
      from_assigned_staff_id BIGINT, to_assigned_staff_id BIGINT,
      note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    await pool.query(`CREATE INDEX IF NOT EXISTS howdi_admin_support_events_case_idx
      ON howdi_admin_support_events_v165c(support_case_id,created_at DESC,id DESC)`);
  }

  async function ready() {
    if (!schemaPromise) schemaPromise = ensureSchema().catch((e) => { schemaPromise = null; throw e; });
    return schemaPromise;
  }

  const sendError = (res, status, code, message) => sendJSON(res, status, { status: 'error', code, message });
  const limitOf = (v) => /^\d+$/.test(String(v || '')) ? Math.max(1, Math.min(Number(v), 100)) : 50;
  const offsetOf = (v) => /^\d+$/.test(String(v || '')) ? Math.min(Number(v), 1000000) : 0;

  async function permitted(req, res, action) {
    const session = req.adminSession;
    if (!session || session.auth_method !== 'staff' || !Number.isSafeInteger(Number(session.staff_id)) || Number(session.staff_id) < 1) {
      sendError(res, 403, 'STAFF_IDENTITY_REQUIRED', 'An individual Admin staff session is required.');
      return false;
    }
    const decision = await authz.can(session, action);
    if (!decision.allowed) {
      sendError(res, decision.reason === 'ORG_VALIDATION_UNAVAILABLE' ? 503 : 403,
        decision.reason === 'ORG_VALIDATION_UNAVAILABLE' ? 'AUTHORIZATION_UNAVAILABLE' : 'FORBIDDEN',
        'You do not have the required platform support permission.');
      return false;
    }
    return true;
  }

  async function audit(client, req, action, caseId, metadata = {}) {
    await client.query(`INSERT INTO howdi_admin_security_audit
      (session_id,staff_id,username,action,method,path,ip_address,metadata)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`, [
      req.adminSession.id, req.adminSession.staff_id, req.adminSession.staff_code || req.adminSession.username || null,
      action, req.method, req.url, req.socket?.remoteAddress || null,
      JSON.stringify({ resource_type: 'support_case', resource_id: String(caseId), outcome: 'success', ...metadata }),
    ]);
  }

  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (p !== base && !new RegExp(`^${base}/\\d+$`).test(p)) return false;
    const idMatch = p.match(new RegExp(`^${base}/(\\d+)$`));
    const action = req.method === 'GET' ? 'support.case.read' : 'support.case.update';
    if (!['GET', 'POST', 'PATCH'].includes(req.method)) { sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed.'); return true; }
    if (req.method === 'POST' && p !== base) { sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Create a case at the support queue.'); return true; }
    if (req.method === 'PATCH' && !idMatch) { sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Update a selected case.'); return true; }
    if (!(await permitted(req, res, action))) return true;

    try {
      await ready();
      if (req.method === 'POST') {
        const body = (await getBody(req)) || {};
        const module = String(body.module || 'PLATFORM').trim().toUpperCase();
        const referenceType = body.referenceType == null || body.referenceType === '' ? null : String(body.referenceType).trim().toUpperCase();
        const referenceId = body.referenceId == null || body.referenceId === '' ? null : String(body.referenceId).trim();
        const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
        const priority = String(body.priority || 'NORMAL').trim().toUpperCase();
        if (!/^[A-Z][A-Z0-9_]{0,29}$/.test(module) ||
            (referenceType !== null && !/^[A-Z][A-Z0-9_]{0,49}$/.test(referenceType)) ||
            (referenceId !== null && (!referenceId || referenceId.length > 180)) ||
            !subject || subject.length > 220 || !/^[A-Z][A-Z0-9_]{0,15}$/.test(priority)) {
          sendError(res, 400, 'INVALID_CASE', 'Provide a valid module, subject and optional reference.'); return true;
        }
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const created = (await client.query(`INSERT INTO howdi_admin_support_queue_v165c
            (module,reference_type,reference_id,subject,priority,status,assigned_staff_id)
            VALUES($1,$2,$3,$4,$5,'OPEN',NULL) RETURNING id`, [module, referenceType, referenceId, subject, priority])).rows[0];
          const event = (await client.query(`INSERT INTO howdi_admin_support_events_v165c
            (support_case_id,action,actor_staff_id,actor_session_id,from_status,to_status,note)
            VALUES($1,'CASE_CREATED',$2,$3,NULL,'OPEN',NULL) RETURNING id`, [created.id, req.adminSession.staff_id, req.adminSession.id])).rows[0];
          await audit(client, req, 'ADMIN_SUPPORT_CASE_CREATED', created.id, { event_id: String(event.id), module, reference_type: referenceType });
          await client.query('COMMIT');
          sendJSON(res, 201, { status: 'success', case_id: String(created.id), case_status: 'OPEN', event_id: String(event.id) });
        } catch (e) {
          await client.query('ROLLBACK').catch(() => {});
          throw e;
        } finally { client.release(); }
        return true;
      }
      if (req.method === 'GET' && !idMatch) {
        const status = String(url.searchParams.get('status') || '').toUpperCase();
        if (status && !statuses.has(status)) { sendError(res, 400, 'INVALID_STATUS', 'Choose a valid case status.'); return true; }
        const limit = limitOf(url.searchParams.get('limit'));
        const offset = offsetOf(url.searchParams.get('offset'));
        const values = status ? [status] : [];
        const where = status ? 'WHERE c.status=$1' : '';
        const count = Number((await pool.query(`SELECT COUNT(*)::int AS count FROM howdi_admin_support_queue_v165c c ${where}`, values)).rows[0]?.count || 0);
        values.push(limit, offset);
        const rows = (await pool.query(`SELECT c.id::text AS case_id,c.module,c.reference_type,c.reference_id,
            c.subject,c.priority,c.status,c.assigned_staff_id::text AS assigned_staff_id,
            s.staff_code AS assigned_staff_code,s.display_name AS assigned_staff_name,
            c.sla_due_at,c.created_at,c.updated_at
          FROM howdi_admin_support_queue_v165c c
          LEFT JOIN howdi_staff s ON s.id=c.assigned_staff_id
          ${where} ORDER BY c.created_at ASC,c.id ASC LIMIT $${values.length - 1} OFFSET $${values.length}`, values)).rows;
        await pool.query(`INSERT INTO howdi_admin_security_audit(session_id,staff_id,username,action,method,path,ip_address,metadata)
          VALUES($1,$2,$3,'ADMIN_SUPPORT_CASE_LIST_READ',$4,$5,$6,$7::jsonb)`, [req.adminSession.id, req.adminSession.staff_id,
          req.adminSession.staff_code || null, req.method, req.url, req.socket?.remoteAddress || null,
          JSON.stringify({ outcome: 'success', count: rows.length, status: status || null })]);
        sendJSON(res, 200, { status: 'success', cases: rows, count, limit, offset });
        return true;
      }

      const caseId = idMatch[1];
      if (req.method === 'GET') {
        const result = await pool.query(`SELECT c.id::text AS case_id,c.module,c.reference_type,c.reference_id,
            c.subject,c.priority,c.status,c.assigned_staff_id::text AS assigned_staff_id,
            s.staff_code AS assigned_staff_code,s.display_name AS assigned_staff_name,
            c.sla_due_at,c.internal_notes,c.created_at,c.updated_at
          FROM howdi_admin_support_queue_v165c c LEFT JOIN howdi_staff s ON s.id=c.assigned_staff_id
          WHERE c.id=$1`, [caseId]);
        const item = result.rows[0];
        if (!item) { sendError(res, 404, 'NOT_FOUND', 'Support case not found.'); return true; }
        const events = (await pool.query(`SELECT e.action,e.from_status,e.to_status,
            e.from_assigned_staff_id::text AS from_assigned_staff_id,e.to_assigned_staff_id::text AS to_assigned_staff_id,
            e.note,s.staff_code AS actor_staff_code,e.created_at
          FROM howdi_admin_support_events_v165c e JOIN howdi_staff s ON s.id=e.actor_staff_id
          WHERE e.support_case_id=$1 ORDER BY e.created_at DESC,e.id DESC LIMIT 100`, [caseId])).rows;
        await pool.query(`INSERT INTO howdi_admin_security_audit(session_id,staff_id,username,action,method,path,ip_address,metadata)
          VALUES($1,$2,$3,'ADMIN_SUPPORT_CASE_READ',$4,$5,$6,$7::jsonb)`, [req.adminSession.id, req.adminSession.staff_id,
          req.adminSession.staff_code || null, req.method, req.url, req.socket?.remoteAddress || null,
          JSON.stringify({ outcome: 'success', resource_type: 'support_case', resource_id: String(caseId) })]);
        sendJSON(res, 200, { status: 'success', item, events });
        return true;
      }

      const body = (await getBody(req)) || {};
      const op = String(body.action || '');
      const note = typeof body.note === 'string' ? body.note.trim() : '';
      const staffId = Number(req.adminSession.staff_id);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const locked = (await client.query(`SELECT id,status,assigned_staff_id,priority,internal_notes
          FROM howdi_admin_support_queue_v165c WHERE id=$1 FOR UPDATE`, [caseId])).rows[0];
        if (!locked) { await client.query('ROLLBACK'); sendError(res, 404, 'NOT_FOUND', 'Support case not found.'); return true; }
        const fromStatus = String(locked.status || '').toUpperCase();
        if (!statuses.has(fromStatus)) { await client.query('ROLLBACK'); sendError(res, 409, 'INVALID_STATE', 'This case has an unsupported status and is read-only.'); return true; }
        const currentOwner = locked.assigned_staff_id == null ? null : Number(locked.assigned_staff_id);
        let actionName, toStatus = fromStatus, toOwner = currentOwner;
        if (['status', 'note', 'escalate'].includes(op) && currentOwner !== staffId) {
          await client.query('ROLLBACK'); sendError(res, 409, 'NOT_CASE_OWNER', 'Claim this case before updating it.'); return true;
        }
        if (op === 'claim') {
          if (fromStatus === 'CLOSED') { await client.query('ROLLBACK'); sendError(res, 409, 'CASE_CLOSED', 'Closed cases cannot be claimed.'); return true; }
          if (currentOwner != null && currentOwner !== staffId) { await client.query('ROLLBACK'); sendError(res, 409, 'CASE_OWNED', 'This case is assigned to another staff member.'); return true; }
          if (currentOwner === staffId) { await client.query('ROLLBACK'); sendError(res, 409, 'ALREADY_OWNED', 'You already own this case.'); return true; }
          toOwner = staffId; actionName = 'CLAIMED';
        } else if (op === 'release') {
          if (currentOwner !== staffId) { await client.query('ROLLBACK'); sendError(res, 409, 'NOT_CASE_OWNER', 'Only the assigned staff member can release this case.'); return true; }
          toOwner = null; actionName = 'RELEASED';
        } else if (op === 'status') {
          const wanted = String(body.status || '').toUpperCase();
          const transitions = { OPEN: new Set(['IN_PROGRESS']), IN_PROGRESS: new Set(['OPEN','RESOLVED']), RESOLVED: new Set(['OPEN','CLOSED']), CLOSED: new Set() };
          if (!statuses.has(wanted) || !transitions[fromStatus].has(wanted)) { await client.query('ROLLBACK'); sendError(res, 409, 'INVALID_TRANSITION', 'That case status transition is not allowed.'); return true; }
          toStatus = wanted; actionName = 'STATUS_CHANGED';
        } else if (op === 'note') {
          if (!note || note.length > 1000) { await client.query('ROLLBACK'); sendError(res, 400, 'NOTE_REQUIRED', 'Enter an internal note of 1–1000 characters.'); return true; }
          actionName = 'NOTE_ADDED';
        } else if (op === 'escalate') {
          if (note.length < 5 || note.length > 1000) { await client.query('ROLLBACK'); sendError(res, 400, 'REASON_REQUIRED', 'Enter an escalation reason of 5–1000 characters.'); return true; }
          actionName = 'ESCALATION_RECORDED';
        } else { await client.query('ROLLBACK'); sendError(res, 400, 'INVALID_ACTION', 'Choose a supported case action.'); return true; }

        await client.query(`UPDATE howdi_admin_support_queue_v165c SET status=$2,assigned_staff_id=$3,
          internal_notes=CASE WHEN $4::boolean THEN CONCAT_WS(E'\\n',NULLIF(internal_notes,''),$5::text) ELSE internal_notes END,
          updated_at=NOW() WHERE id=$1`, [caseId, toStatus, toOwner, actionName === 'NOTE_ADDED', actionName === 'NOTE_ADDED' ? note : null]);
        const event = (await client.query(`INSERT INTO howdi_admin_support_events_v165c
          (support_case_id,action,actor_staff_id,actor_session_id,from_status,to_status,
           from_assigned_staff_id,to_assigned_staff_id,note)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [caseId, actionName, staffId, req.adminSession.id,
          fromStatus, toStatus, currentOwner, toOwner, note || null])).rows[0];
        await audit(client, req, `ADMIN_SUPPORT_CASE_${actionName}`, caseId, { event_id: String(event.id), before_status: fromStatus,
          after_status: toStatus, before_assignee: currentOwner == null ? null : String(currentOwner),
          after_assignee: toOwner == null ? null : String(toOwner) });
        await client.query('COMMIT');
        sendJSON(res, 200, { status: 'success', case_id: String(caseId), action: actionName, case_status: toStatus,
          assigned_to_me: toOwner === staffId, event_id: String(event.id) });
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally { client.release(); }
      return true;
    } catch (e) {
      console.error('[Admin cases]', e && e.message);
      if (!res.headersSent) sendError(res, 500, 'SERVER_ERROR', 'Unable to load or update support cases.');
      return true;
    }
  }

  return { handle, ensureSchema };
}

module.exports = { createAdminCases };
