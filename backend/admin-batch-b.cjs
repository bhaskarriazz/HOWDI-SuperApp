'use strict';

// Admin Batch B adds only privacy-limited Shop oversight endpoints. Every route is
// classified by admin-route-policy before this module is reached.
function createAdminBatchB({ pool, sendJSON, getBody }) {
  const prefix = '/api/admin/batch-b/shop';
  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '');
    if (p === '/api/admin/batch-b/work/applications' && req.method === 'GET') {
      if (!req.adminSession || req.adminSession.auth_method !== 'staff') {
        sendJSON(res, 403, { status: 'error', code: 'STAFF_IDENTITY_REQUIRED', message: 'An individual staff session is required.' });
        return true;
      }
      const rows = (await pool.query(`SELECT id::text AS id, application_code AS "applicationCode",
          full_name AS "fullName", claimed_skill AS "claimedSkill", city, state,
          experience_years AS "experienceYears", status, created_at AS "createdAt"
        FROM works_worker_applications ORDER BY created_at DESC LIMIT 100`)).rows;
      sendJSON(res, 200, { status: 'success', applications: rows });
      return true;
    }
    if (p === '/api/admin/batch-b/work/jobs' && req.method === 'GET') {
      if (!req.adminSession || req.adminSession.auth_method !== 'staff') {
        sendJSON(res, 403, { status: 'error', code: 'STAFF_IDENTITY_REQUIRED', message: 'An individual staff session is required.' });
        return true;
      }
      const rows = (await pool.query(`SELECT work_code AS "workCode", title, service_name AS "serviceName",
          city, status, priority, schedule_date AS "scheduleDate", created_at AS "createdAt"
        FROM works_work_orders WHERE active=TRUE ORDER BY created_at DESC LIMIT 100`)).rows;
      sendJSON(res, 200, { status: 'success', jobs: rows });
      return true;
    }
    if (!p.startsWith(prefix)) return false;
    if (!req.adminSession || req.adminSession.auth_method !== 'staff') {
      sendJSON(res, 403, { status: 'error', code: 'STAFF_IDENTITY_REQUIRED', message: 'An individual staff session is required.' });
      return true;
    }
    try {
      if (p === `${prefix}/products` && req.method === 'GET') {
        const rows = (await pool.query(`
          SELECT p.id::text AS product_code, p.name, p.category, p.status AS catalogue_status,
                 v.business_name AS store_name, m.status AS moderation_status, m.reason,
                 m.created_at AS submitted_at
            FROM vendor_products p
            JOIN vendor_profiles v ON v.id=p.vendor_profile_id
            LEFT JOIN LATERAL (SELECT status,reason,created_at FROM howdi_shop_product_moderation_v162c
                                WHERE product_id=p.id ORDER BY created_at DESC,id DESC LIMIT 1) m ON TRUE
           WHERE COALESCE(p.status,'') <> 'archived'
           ORDER BY COALESCE(m.created_at,p.created_at) DESC,p.id DESC LIMIT 100`)).rows;
        sendJSON(res, 200, { status: 'success', products: rows });
        return true;
      }
      if (p === `${prefix}/orders` && req.method === 'GET') {
        const rows = (await pool.query(`
          SELECT o.order_number, o.status, o.created_at, COUNT(i.id)::int AS item_count,
                 COUNT(DISTINCT i.vendor_profile_id)::int AS vendor_count
            FROM orders o LEFT JOIN order_items i ON i.order_id=o.id
           GROUP BY o.id ORDER BY o.created_at DESC LIMIT 100`)).rows;
        sendJSON(res, 200, { status: 'success', orders: rows });
        return true;
      }
      if (p === `${prefix}/support` && req.method === 'GET') {
        const rows = (await pool.query(`
          SELECT id::text AS case_code, order_id::text AS order_ref, issue_type,
                 description, priority, status, created_at, updated_at
            FROM howdi_shop_order_support
           WHERE status NOT IN ('RESOLVED','CLOSED') ORDER BY priority DESC,created_at ASC LIMIT 100`)).rows;
        sendJSON(res, 200, { status: 'success', cases: rows });
        return true;
      }
      const match = p.match(/^\/api\/admin\/batch-b\/shop\/products\/(\d{1,18})\/moderation$/);
      if (match && req.method === 'POST') {
        const body = await getBody(req);
        const status = String(body.status || '').toUpperCase();
        const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
        if (!['APPROVED', 'REJECTED', 'SUSPENDED'].includes(status)) {
          sendJSON(res, 400, { status: 'error', code: 'INVALID_STATUS', message: 'Choose approve, reject or suspend.' }); return true;
        }
        if (status !== 'APPROVED' && reason.length < 5) {
          sendJSON(res, 400, { status: 'error', code: 'REASON_REQUIRED', message: 'Give a reason of at least 5 characters.' }); return true;
        }
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const owner = (await client.query(`SELECT u.identity_uuid FROM vendor_products p
            JOIN vendor_profiles v ON v.id=p.vendor_profile_id JOIN users u ON u.id=v.user_id
            WHERE p.id=$1::bigint FOR UPDATE OF p`, [match[1]])).rows[0];
          if (!owner?.identity_uuid) { await client.query('ROLLBACK'); sendJSON(res, 404, { status: 'error', code: 'NOT_FOUND', message: 'Product not found.' }); return true; }
          await client.query(`INSERT INTO howdi_shop_product_moderation_v162c
            (product_id,seller_user_id,status,reason,reviewed_by,reviewed_at)
            VALUES($1::bigint,$2::uuid,$3,$4,$5::uuid,NOW())`,
            [match[1], owner.identity_uuid, status, reason || null, req.adminSession.id]);
          // Keep the audit record atomic with the moderation history. A failed audit
          // write rolls back the operational decision.
          await client.query(`INSERT INTO howdi_admin_security_audit
            (session_id,username,action,method,path,ip_address,metadata)
            VALUES($1,$2,'SHOP_PRODUCT_MODERATION',$3,$4,$5,$6::jsonb)`,
            [req.adminSession.id, req.adminSession.username, req.method, req.url,
              req.socket?.remoteAddress || null, JSON.stringify({ productCode: match[1], status })]);
          await client.query('COMMIT');
          sendJSON(res, 200, { status: 'success', moderation: { productCode: match[1], status } });
        } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
        finally { client.release(); }
        return true;
      }
      sendJSON(res, 404, { status: 'error', code: 'NOT_FOUND', message: 'Not found.' });
      return true;
    } catch (e) {
      console.error('[Admin Batch B Shop]', e.message);
      if (!res.headersSent) sendJSON(res, 500, { status: 'error', code: 'SERVER_ERROR', message: 'Unable to load Shop oversight.' });
      return true;
    }
  }
  return { handle };
}

module.exports = { createAdminBatchB };
