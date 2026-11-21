'use strict';
// Preview-only reconciliation of existing private Customer API contracts.
// Session identity is supplied by the main server; this module does no DDL.
const crypto = require('node:crypto');
const CANONICAL_PLANS = Object.freeze(['HOWDI_MEMBER','HOWDI_PLUS','HOWDI_PREMIUM']);
const clean = (value, max) => String(value == null ? '' : value).trim().slice(0, max);
const numeric = value => /^[1-9]\d{0,18}$/.test(String(value));
const uuid = value => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(value));
const fault = (http, code, message) => Object.assign(new Error(message), { http, code });
function createQ004PrivateContracts({ pool, getBody, requireSelf, sendJSON }) {
  async function transaction(fn) { const c = await pool.connect(); try { await c.query('BEGIN'); const result = await fn(c); await c.query('COMMIT'); return result; } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); } }
  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/$/, ''), method = req.method;
    const communication = p === '/api/communications/user/me';
    const messages = /^\/api\/messages(?:\/|$)/.test(p);
    const tickets = /^\/api\/support\/tickets(?:\/|$)/.test(p);
    const notification = p === '/api/notifications/me' || p === '/api/notifications/read-all' || /^\/api\/notifications\/[^/]+\/read$/.test(p);
    const membership = /^\/api\/(?:memberships|membership|subscription)(?:\/|$)/.test(p);
    if (!communication && !messages && !tickets && !notification && !membership) return false;
    res.setHeader('Cache-Control', 'no-store');
    const ok = (data, http = 200) => sendJSON(res, http, { status: 'success', ...data });
    try {
      if (membership && method === 'GET' && ['/api/memberships/plans', '/api/membership/plans'].includes(p)) {
        const rows = (await pool.query('SELECT plan_code,name,description,billing_cycle,benefits,sort_order,is_active FROM membership_plans WHERE plan_code=ANY($1::text[]) ORDER BY sort_order,plan_code',[CANONICAL_PLANS])).rows;
        const plans = rows.map((row) => {
          const basePlan = row.plan_code === 'HOWDI_MEMBER';
          const catalogStatus = basePlan && row.is_active === true ? 'AVAILABLE' : basePlan ? 'UNAVAILABLE' : 'PRICING_NOT_FINAL';
          return {
            plan_code: row.plan_code,
            name: clean(row.name, 120),
            description: clean(row.description, 500),
            price: basePlan ? 0 : null,
            billing_cycle: clean(row.billing_cycle, 30),
            benefits: Array.isArray(row.benefits) ? row.benefits.slice(0, 20).map((item) => clean(item, 200)) : [],
            sort_order: Number.isSafeInteger(Number(row.sort_order)) ? Number(row.sort_order) : 0,
            catalog_status: catalogStatus,
            purchase_enabled: false,
          };
        });
        ok({ plans, organisation_access: false, billing_available: false }); return true;
      }
      const uid = await requireSelf(req, res); if (uid == null) return true;
      const body = ['POST', 'PUT', 'PATCH'].includes(method) ? await getBody(req) || {} : {};
      if (membership) {
        // Historical account-plan data is preserved. It is never an organisation membership.
        if (method !== 'GET') {
          const planCode=body.plan_code ?? body.plan;
          if(planCode!=null&&!CANONICAL_PLANS.includes(String(planCode))) throw fault(400,'INVALID_SUBSCRIPTION_PLAN','Use the canonical HOWDI subscription plan identifiers.');
          throw fault(503, 'MONEY_DISABLED', 'Subscription changes are disabled in this preview. No payment or access change was made.');
        }
        if (!['/api/subscription/user/me', '/api/memberships/user/me'].includes(p)) throw fault(404, 'NOT_FOUND', 'Membership route unavailable.');
        const item = (await pool.query(`SELECT s.id,s.status,s.started_at,s.ends_at,s.auto_renew,s.cancelled_at,s.created_at,s.updated_at,
          p.plan_code,p.name AS plan_name,p.price,p.billing_cycle,p.benefits FROM user_subscriptions s JOIN membership_plans p ON p.id=s.plan_id
          WHERE s.user_id=$1 ORDER BY s.created_at DESC,s.id DESC LIMIT 1`, [uid])).rows[0] || null;
        const history = (await pool.query(`SELECT h.id,h.plan_code,h.billing_cycle,h.action,h.amount,h.created_at
          FROM subscription_billing_history h WHERE h.user_id=$1 AND (h.subscription_id IS NULL OR EXISTS
          (SELECT 1 FROM user_subscriptions s WHERE s.id=h.subscription_id AND s.user_id=$1))
          ORDER BY h.created_at DESC,h.id DESC LIMIT 100`, [uid])).rows;
        ok({ membership: item, subscription: item, history, activity: history, organisation_access: false, billing_available: false }); return true;
      }
      if (communication && method === 'GET') {
        const [m,n] = await Promise.all([
          pool.query('SELECT id,subject,title,message,message_type,icon,recipient,direction,status,is_read,customer_last_read_at,created_at,updated_at FROM user_messages WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100', [uid]),
          pool.query('SELECT id,notification_type,icon,title,message,is_read,read_at,created_at,action_url,action_label,action_target FROM user_notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100', [uid])]);
        ok({ messages: m.rows, notifications: n.rows }); return true;
      }
      if (notification) {
        if (method === 'GET' && p === '/api/notifications/me') { ok({ notifications: (await pool.query('SELECT id,notification_type,title,message,action_label,action_path,reference_type,reference_id,is_read,read_at,created_at FROM customer_notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100', [uid])).rows }); return true; }
        if (['POST', 'PUT'].includes(method) && p === '/api/notifications/read-all') {
          await transaction(async c => { await c.query('UPDATE customer_notifications SET is_read=TRUE,read_at=NOW() WHERE user_id=$1 AND is_read=FALSE', [uid]); await c.query('UPDATE user_notifications SET is_read=TRUE,read_at=NOW() WHERE user_id=$1 AND is_read=FALSE', [uid]); }); ok({}); return true;
        }
        const id = p.split('/')[3]; if (!numeric(id) && !uuid(id)) throw fault(404,'NOT_FOUND','Notification not found.');
        if (['POST','PUT'].includes(method)) { const table = uuid(id) ? 'user_notifications' : 'customer_notifications'; const row = await pool.query(`UPDATE ${table} SET is_read=TRUE,read_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING id`, [id,uid]); if (!row.rowCount) throw fault(404,'NOT_FOUND','Notification not found.'); ok({}); return true; }
      }
      if (messages) {
        if (method === 'GET' && (p === '/api/messages/me' || /^\/api\/messages\/user\/[^/]+$/.test(p))) { ok({ messages: (await pool.query('SELECT id,subject,title,message,message_type,icon,recipient,direction,status,is_read,customer_last_read_at,created_at,updated_at FROM user_messages WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100', [uid])).rows }); return true; }
        if (method === 'POST' && p === '/api/messages') {
          const message = clean(body.message ?? body.text, 2000), recipient = clean(body.recipient,255), title = clean(body.subject ?? body.title,220) || (recipient ? `Message to ${recipient}`.slice(0,220) : 'Support message');
          if (!message) throw fault(400,'INVALID_MESSAGE','Message is required.');
          const result = await pool.query(`INSERT INTO user_messages(user_id,subject,title,message,message_type,icon,recipient,direction,is_read,status)
            VALUES($1,$2,$2,$3,$4,'✉️',$5,'SENT',TRUE,'OPEN') RETURNING id,subject,title,message,message_type,icon,recipient,direction,is_read,status,created_at,updated_at`, [uid,title,message,recipient?'sent':'SUPPORT',recipient || null]);
          ok({ message: 'Message saved', item: result.rows[0] },201); return true;
        }
        if (['POST','PUT'].includes(method) && p === '/api/messages/read-all') { await pool.query('UPDATE user_messages SET is_read=TRUE,customer_last_read_at=NOW(),updated_at=NOW() WHERE user_id=$1', [uid]); ok({}); return true; }
        const match = p.match(/^\/api\/messages\/([^/]+)(?:\/(read))?$/);
        if (match && numeric(match[1]) && ((match[2] && ['POST','PUT'].includes(method)) || (!match[2] && method === 'DELETE'))) {
          const sql = method === 'DELETE' ? 'DELETE FROM user_messages WHERE id=$1 AND user_id=$2 RETURNING id' : 'UPDATE user_messages SET is_read=TRUE,customer_last_read_at=NOW(),updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING id';
          if (!(await pool.query(sql,[match[1],uid])).rowCount) throw fault(404,'NOT_FOUND','Message not found.'); ok({}); return true;
        }
      }
      if (tickets) {
        if (method === 'GET' && (p === '/api/support/tickets/me' || /^\/api\/support\/tickets\/user\/[^/]+$/.test(p))) { ok({ tickets: (await pool.query('SELECT id,ticket_number,ticket_code,subject,description,message,category_id,category,status,priority,created_at,updated_at,resolved_at FROM support_tickets WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100',[uid])).rows }); return true; }
        if (method === 'POST' && p === '/api/support/tickets') {
          const subject=clean(body.subject,250), message=clean(body.message ?? body.description,4000), priority=clean(body.priority || 'NORMAL',20).toUpperCase();
          if (!subject || !message || !['LOW','NORMAL','HIGH','URGENT'].includes(priority)) throw fault(400,'INVALID_TICKET','Valid subject, message and priority are required.');
          const result = await transaction(async c => {
            let category;
            if (body.category_id != null) { if(!numeric(body.category_id)) throw fault(400,'INVALID_CATEGORY','Choose a valid category.'); category=(await c.query('SELECT id,category_code FROM support_ticket_categories WHERE id=$1 AND is_active=TRUE',[body.category_id])).rows[0]; }
            else category=(await c.query(`SELECT id,category_code FROM support_ticket_categories WHERE is_active=TRUE AND (lower(category_code)=lower($1) OR lower(name)=lower($1)) ORDER BY sort_order,id LIMIT 1`,[clean(body.category || 'general',80)])).rows[0];
            if(!category) throw fault(400,'INVALID_CATEGORY','Choose a valid category.');
            const code='HD-'+crypto.randomBytes(8).toString('hex').toUpperCase();
            const row=(await c.query(`INSERT INTO support_tickets(ticket_number,ticket_code,user_id,category_id,category,subject,description,message,priority,status)
              VALUES($1,$1,$2,$3,$4,$5,$6,$6,$7,'OPEN') RETURNING id,ticket_number,ticket_code,subject,description,message,category_id,category,status,priority,created_at,updated_at`,[code,uid,category.id,category.category_code,subject,message,priority])).rows[0];
            await c.query(`INSERT INTO support_ticket_messages(ticket_id,user_id,sender_type,message) VALUES($1,$2,'CUSTOMER',$3)`,[row.id,uid,message]); return row;
          }); ok({ ticket:result },201); return true;
        }
        const match=p.match(/^\/api\/support\/tickets\/([^/]+)\/(detail|messages|status|close)$/);
        if (match && numeric(match[1])) {
          const row=(await pool.query('SELECT id,ticket_number,ticket_code,subject,description,message,category_id,category,status,priority,created_at,updated_at,resolved_at FROM support_tickets WHERE id=$1 AND user_id=$2',[match[1],uid])).rows[0];
          if(!row) throw fault(404,'NOT_FOUND','Ticket not found.');
          if(method==='GET' && match[2]==='detail') { ok({ticket:row,messages:(await pool.query('SELECT id,sender_type,message,created_at FROM support_ticket_messages WHERE ticket_id=$1 ORDER BY created_at,id',[row.id])).rows});return true; }
          if(method==='POST' && match[2]==='messages') { const message=clean(body.message,2000);if(!message)throw fault(400,'INVALID_MESSAGE','Message is required.');await transaction(async c=>{const lock=await c.query('SELECT id,status FROM support_tickets WHERE id=$1 AND user_id=$2 FOR UPDATE',[row.id,uid]);if(!lock.rowCount)throw fault(404,'NOT_FOUND','Ticket not found.');if(['RESOLVED','CLOSED'].includes(lock.rows[0].status))throw fault(400,'TICKET_CLOSED','This support ticket is closed for new messages.');await c.query(`INSERT INTO support_ticket_messages(ticket_id,user_id,sender_type,message) VALUES($1,$2,'CUSTOMER',$3)`,[row.id,uid,message]);await c.query("UPDATE support_tickets SET status='WAITING_CUSTOMER',updated_at=NOW() WHERE id=$1 AND user_id=$2",[row.id,uid]);});ok({});return true; }
          if(method==='POST' && match[2]==='close') { await pool.query("UPDATE support_tickets SET status='CLOSED',updated_at=NOW() WHERE id=$1 AND user_id=$2",[row.id,uid]);ok({ticket:{...row,status:'CLOSED'}});return true; }
          if(method==='PUT' && match[2]==='status') { const status=clean(body.status,30).toUpperCase();if(!['OPEN','RESOLVED','CLOSED'].includes(status))throw fault(400,'INVALID_STATUS','Choose an allowed Customer status.');await pool.query('UPDATE support_tickets SET status=$1,updated_at=NOW() WHERE id=$2 AND user_id=$3',[status,row.id,uid]);ok({ticket:{...row,status}});return true; }
        }
      }
      throw fault(405,'METHOD_NOT_ALLOWED','This operation is unavailable.');
    } catch(e) { const known=Number.isInteger(e.http); sendJSON(res,known?e.http:503,{status:'error',code:known?e.code:'PRIVATE_CONTRACT_NOT_READY',message:known?e.message:'This private feature is unavailable. Retry later.'}); }
    return true;
  }
  return {handle};
}
module.exports={createQ004PrivateContracts,CANONICAL_PLANS};
