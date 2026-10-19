'use strict';

// Real HTTP/PostgreSQL behavioral coverage for route-local self-service SQL
// seams and the first reachable support-ticket route contract.
const assertBase = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { Pool } = require('pg');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let assertionChecks = 0;
function assert(...args) { assertionChecks++; return assertBase(...args); }
assert.equal = (...args) => { assertionChecks++; return assertBase.equal(...args); };
assert.notEqual = (...args) => { assertionChecks++; return assertBase.notEqual(...args); };
assert.match = (...args) => { assertionChecks++; return assertBase.match(...args); };
assert.doesNotMatch = (...args) => { assertionChecks++; return assertBase.doesNotMatch(...args); };
const suffix = crypto.randomBytes(8).toString('hex');
let child;
let pool;
let serverLogs = '';
let childExit = null;
let port;
let base;
const fixtures = [];

async function unusedPort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
  const selected = probe.address().port;
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  return selected;
}

async function request(method, route, token, body) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(base + route, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000)
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

async function account(label, { active = true, status = 'ACTIVE', sessionActive = true, expired = false } = {}) {
  const user = (await pool.query(
    `INSERT INTO users(full_name,email,password_hash,is_active,account_status)
     VALUES($1,$2,'test-fixture',$3,$4) RETURNING id`,
    [`Route SQL ${label}`, `route-sql-${suffix}-${label.toLowerCase()}@example.test`, active, status]
  )).rows[0];
  const token = `route-sql-${suffix}-${label.toLowerCase()}`;
  await pool.query(
    `INSERT INTO user_sessions(user_id,session_token,is_active,expires_at)
     VALUES($1,$2,$3,CASE WHEN $4 THEN NOW()-INTERVAL '1 minute' ELSE NOW()+INTERVAL '2 hours' END)`,
    [user.id, token, sessionActive, expired]
  );
  const value = { id: Number(user.id), token };
  fixtures.push(value.id);
  return value;
}

async function stopServer() {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([
    new Promise(resolve => child.once('exit', resolve)),
    sleep(4000).then(() => { if (child.exitCode === null) child.kill('SIGKILL'); })
  ]);
}

async function startServer() {
  port = await unusedPort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(port), NODE_ENV: 'test', HOWDI_PREVIEW_SANDBOX: '1' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.on('data', data => { serverLogs += data.toString(); });
  child.stderr.on('data', data => { serverLogs += data.toString(); });
  child.on('exit', (code, signal) => { childExit = { code, signal }; });

  let ready = false;
  for (let i = 0; i < 240 && !ready; i++) {
    if (childExit) throw new Error(`SERVER_EXITED_BEFORE_READY ${JSON.stringify(childExit)}\n${serverLogs.slice(-14000)}`);
    try { ready = (await fetch(base + '/api/health', { signal: AbortSignal.timeout(1500) })).status === 200; } catch {}
    if (!ready) await sleep(500);
  }
  if (!ready) throw new Error(`SERVER_START_TIMEOUT\n${serverLogs.slice(-18000)}`);
}

(async () => {
  assert(process.env.DATABASE_URL, 'DATABASE_URL_REQUIRED');
  await startServer();
  pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4, connectionTimeoutMillis: 10000 });

  let schemaReady = false;
  for (let i = 0; i < 240 && !schemaReady; i++) {
    try {
      schemaReady = (await pool.query(`
        SELECT count(*)::int AS n
        FROM information_schema.columns
        WHERE table_schema=current_schema() AND table_name='user_privacy_preferences'
          AND column_name IN ('user_id','marketing_email','marketing_sms','analytics_enabled','updated_at')
      `)).rows[0].n === 5;
    } catch {}
    if (!schemaReady) await sleep(500);
  }
  assert(schemaReady, 'AUTHORITATIVE_PRIVACY_PREFERENCE_SCHEMA_NOT_READY');
  const supportBootstrapReady = await pool.query(`
    SELECT (SELECT count(*) FROM information_schema.columns WHERE table_schema=current_schema()
      AND table_name='support_tickets' AND column_name=ANY(ARRAY['ticket_number','user_id','category_id','subject','description','priority','status']))=7 AS tickets,
      (SELECT count(*) FROM information_schema.columns WHERE table_schema=current_schema()
      AND table_name='support_ticket_messages' AND column_name=ANY(ARRAY['ticket_id','user_id','sender_type','message']))=4 AS messages
  `);
  assert(supportBootstrapReady.rows[0].tickets && supportBootstrapReady.rows[0].messages,
    'AUTHORITATIVE_SUPPORT_BOOTSTRAP_SHAPE_MISSING');

  const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const ticketTableDefinitions = serverSource.match(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+support_tickets\s*\(/gi) || [];
  const messageTableDefinitions = serverSource.match(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+support_ticket_messages\s*\(/gi) || [];
  assert.equal(ticketTableDefinitions.length, 1, 'SUPPORT_TICKETS_MUST_HAVE_ONE_BOOTSTRAP_DEFINITION');
  assert.equal(messageTableDefinitions.length, 1, 'SUPPORT_MESSAGES_MUST_HAVE_ONE_BOOTSTRAP_DEFINITION');
  const ticketCreateRegistrations = serverSource.match(/if\s*\(\s*req\.method\s*===\s*"POST"\s*&&\s*pathname\s*===\s*"\/api\/support\/tickets"\s*\)\s*\{/g) || [];
  assert.equal(ticketCreateRegistrations.length, 1, 'SUPPORT_TICKET_CREATE_MUST_HAVE_ONE_LEGACY_ROUTER_REGISTRATION');
  const appTicketCreateRegistrations = serverSource.match(/app\.post\s*\(\s*["']\/api\/support\/tickets\/?["']/g) || [];
  assert.equal(appTicketCreateRegistrations.length, 0, 'SUPPORT_TICKET_CREATE_DUPLICATED_IN_COMPATIBILITY_ROUTER');
  const ticketCreateStart = serverSource.indexOf('if(req.method==="POST" && pathname==="/api/support/tickets"){');
  const ticketCreateEnd = serverSource.indexOf(String.raw`if(req.method==="PUT" && /^\/api\/support\/tickets\/[^/]+\/status\/?$/.test(pathname)){`, ticketCreateStart);
  assert(ticketCreateStart >= 0 && ticketCreateEnd > ticketCreateStart, 'CANONICAL_SUPPORT_CREATE_ROUTE_BOUNDARY_MISSING');
  const ticketCreateSource = serverSource.slice(ticketCreateStart, ticketCreateEnd);
  const ticketCreateExecutableSource = ticketCreateSource.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');
  assert(ticketCreateSource.includes('k5eRequireSelf(req,res)'), 'SUPPORT_CREATE_ACTOR_NOT_SESSION_DERIVED');
  assert.doesNotMatch(ticketCreateExecutableSource, /body\.(?:user_id|userId|actor_id|actorId|owner_id|ownerId|account_id|accountId)/,
    'SUPPORT_CREATE_ROUTE_READS_CLIENT_ACTOR_SELECTOR');
  assert.match(ticketCreateExecutableSource, /INSERT\s+INTO\s+support_tickets\s*\(ticket_number,user_id,category_id,subject,description,priority,status\)/i,
    'SUPPORT_CREATE_NOT_USING_NORMALIZED_TICKET_SCHEMA');
  assert(ticketCreateExecutableSource.includes('[ticketNumber,userId,category.id,subject,message,priority]'),
    'SUPPORT_CREATE_INSERT_ACTOR_PARAMETER_NOT_SESSION_DERIVED');

  const a = await account('A');
  const b = await account('B');

  const anonymousRead = await request('GET', '/api/privacy/preferences/me', null);
  const anonymousWrite = await request('PUT', '/api/privacy/preferences/me', null, { marketing_email: false });
  assert.equal(anonymousRead.status, 401, `ANONYMOUS_READ_ALLOWED ${JSON.stringify(anonymousRead)}`);
  assert.equal(anonymousWrite.status, 401, `ANONYMOUS_WRITE_ALLOWED ${JSON.stringify(anonymousWrite)}`);
  const anonymousSupportWrite = await request('POST', '/api/support/tickets', null, {
    subject: `anonymous-support-${suffix}`, message: 'must not persist', user_id: b.id
  });
  assert.equal(anonymousSupportWrite.status, 401, `ANONYMOUS_SUPPORT_WRITE_ALLOWED ${JSON.stringify(anonymousSupportWrite)}`);
  assert.equal((await pool.query('SELECT count(*)::int n FROM support_tickets WHERE subject=$1', [`anonymous-support-${suffix}`])).rows[0].n, 0,
    'ANONYMOUS_SUPPORT_WRITE_LEFT_ROW');

  const aWrite = await request('PUT', '/api/privacy/preferences/me?user_id=' + b.id, a.token, {
    marketing_email: false,
    analytics_enabled: false,
    user_id: b.id,
    userId: b.id,
    actor_id: b.id,
    actorId: b.id
  });
  assert.equal(aWrite.status, 200, `AUTHENTICATED_A_WRITE_FAILED ${JSON.stringify(aWrite)}`);
  assert.equal(aWrite.body.preferences.marketing_email, false);
  assert.equal(aWrite.body.preferences.analytics_enabled, false);
  assert(!Object.hasOwn(aWrite.body.preferences, 'user_id'), 'RESPONSE_EXPOSED_INTERNAL_USER_ID');

  const bRead = await request('GET', '/api/privacy/preferences/me?user_id=' + a.id, b.token);
  assert.equal(bRead.status, 200, `AUTHENTICATED_B_READ_FAILED ${JSON.stringify(bRead)}`);
  assert.equal(bRead.body.preferences.marketing_email, true, 'A_SPOOFED_WRITE_CHANGED_B_PREFERENCE');
  const dbRows = (await pool.query(
    'SELECT user_id,marketing_email,analytics_enabled FROM user_privacy_preferences WHERE user_id=ANY($1::bigint[]) ORDER BY user_id',
    [[a.id, b.id]]
  )).rows;
  const aRow = dbRows.find(row => String(row.user_id) === String(a.id));
  const bRow = dbRows.find(row => String(row.user_id) === String(b.id));
  assert.equal(aRow.marketing_email, false, 'A_SESSION_DID_NOT_UPDATE_A');
  assert.equal(aRow.analytics_enabled, false);
  assert.equal(bRow.marketing_email, true, 'CLIENT_SELECTOR_REDIRECTED_WRITE_TO_B');
  assert.equal(bRow.analytics_enabled, true);

  // The first blank-database bootstrap defines normalized ticket/category and
  // message tables. Verify that runtime bootstrap produced that authoritative
  // shape before exercising the reachable route.
  const supportColumns = new Set((await pool.query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema=current_schema() AND table_name='support_tickets'
  `)).rows.map(row => row.column_name));
  const expectedTicketColumns = ['id', 'ticket_number', 'user_id', 'category_id', 'subject', 'description', 'priority', 'status', 'created_at', 'updated_at', 'resolved_at'];
  assert.equal(JSON.stringify([...supportColumns].sort()), JSON.stringify([...expectedTicketColumns].sort()),
    'SUPPORT_TICKETS_RUNTIME_COLUMNS_DIFFER_FROM_CANONICAL_CONTRACT');
  const supportMessageColumns = (await pool.query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema=current_schema() AND table_name='support_ticket_messages'
    ORDER BY ordinal_position
  `)).rows.map(row => row.column_name);
  assert.equal(JSON.stringify(supportMessageColumns), JSON.stringify(['id', 'ticket_id', 'user_id', 'sender_type', 'message', 'created_at']),
    'SUPPORT_MESSAGES_RUNTIME_COLUMNS_DIFFER_FROM_CANONICAL_CONTRACT');
  const supportTicketConstraints = (await pool.query(`
    SELECT pg_get_constraintdef(oid) AS definition
    FROM pg_constraint WHERE conrelid='support_tickets'::regclass AND convalidated
  `)).rows.map(row => row.definition);
  for (const expected of [
    /PRIMARY KEY \(id\)/i,
    /UNIQUE \(ticket_number\)/i,
    /FOREIGN KEY \(user_id\) REFERENCES users\(id\) ON DELETE CASCADE/i,
    /FOREIGN KEY \(category_id\) REFERENCES support_ticket_categories\(id\) ON DELETE SET NULL/i,
    /CHECK.*priority.*LOW.*NORMAL.*HIGH.*URGENT/i,
    /CHECK.*status.*OPEN.*IN_PROGRESS.*WAITING_CUSTOMER.*RESOLVED.*CLOSED/i
  ]) assert(supportTicketConstraints.some(definition => expected.test(definition)), `SUPPORT_TICKETS_CONSTRAINT_MISSING:${expected}`);
  const retainedIndexes = (await pool.query(`
    SELECT indexname FROM pg_indexes WHERE schemaname=current_schema()
      AND tablename='support_tickets' AND indexname=ANY($1::text[])
  `, [['support_tickets_user_idx', 'support_tickets_user_created_idx']])).rows.map(row => row.indexname).sort();
  assert.equal(JSON.stringify(retainedIndexes), JSON.stringify(['support_tickets_user_created_idx', 'support_tickets_user_idx']),
    'SUPPORT_TICKET_QUERY_INDEX_COMPATIBILITY_CHANGED');
  const category = (await pool.query(`SELECT id,category_code FROM support_ticket_categories WHERE category_code='OTHER' AND is_active=TRUE LIMIT 1`)).rows[0];
  assert(category, 'SEEDED_ACTIVE_OTHER_CATEGORY_REQUIRED');
  const categoryId = Number(category.id);

  const supportSubject = `support-spoof-${suffix}`;
  const supportWrite = await request('POST', `/api/support/tickets?user_id=${b.id}`, a.token, {
    subject: supportSubject, description: 'synthetic support request', category_id: categoryId,
    user_id: b.id, userId: b.id, actor_id: b.id, actorId: b.id,
    owner_id: b.id, ownerId: b.id, account_id: b.id, accountId: b.id, priority: 'NORMAL'
  });
  assert.equal(supportWrite.status, 201, `SUPPORT_WRITE_FAILED ${JSON.stringify(supportWrite)}`);
  assert.equal(supportWrite.body.ticket.ticket_number, supportWrite.body.ticket.ticket_code);
  assert.equal(supportWrite.body.ticket.message, 'synthetic support request');
  assert.equal(supportWrite.body.ticket.category, 'OTHER');
  assert(!Object.hasOwn(supportWrite.body.ticket, 'user_id'), 'SUPPORT_RESPONSE_EXPOSED_USER_ID');
  const persisted = (await pool.query(`
    SELECT t.id,t.user_id,t.ticket_number,t.category_id,t.subject,t.description,t.status,t.priority,
      count(m.id)::int AS initial_message_count
    FROM support_tickets t LEFT JOIN support_ticket_messages m ON m.ticket_id=t.id
    WHERE t.subject=$1 GROUP BY t.id
  `, [supportSubject])).rows[0];
  assert(persisted, 'SUPPORT_WRITE_NOT_PERSISTED');
  assert.equal(String(persisted.user_id), String(a.id), 'SUPPORT_BODY_SPOOF_REDIRECTED_OWNER');
  assert.equal(String(persisted.category_id), String(categoryId));
  assert.equal(persisted.initial_message_count, 1, 'INITIAL_SUPPORT_MESSAGE_NOT_ATOMICALLY_PERSISTED');

  const ownTickets = await request('GET', '/api/support/tickets/me', a.token);
  const otherTickets = await request('GET', '/api/support/tickets/me', b.token);
  const categoriesPublic = await request('GET', '/api/support/categories', null);
  assert.equal(ownTickets.status, 200);
  assert.equal(otherTickets.status, 200);
  assert.equal(categoriesPublic.status, 200, 'PUBLIC_SUPPORT_CATEGORY_LIST_FAILED');
  assert(categoriesPublic.body.categories.some(row => row.category_code === 'OTHER'), 'SUPPORT_CATEGORY_SEED_NOT_EXPOSED');
  assert(ownTickets.body.tickets.some(ticket => String(ticket.id) === String(persisted.id)), 'OWNER_CANNOT_READ_OWN_TICKET');
  assert(!otherTickets.body.tickets.some(ticket => String(ticket.id) === String(persisted.id)), 'CROSS_USER_TICKET_LIST_LEAK');
  const numericCompatibilityList = await request('GET', `/api/support/tickets/${b.id}`, a.token);
  const foreignNumericCompatibilityList = await request('GET', `/api/support/tickets/${a.id}`, b.token);
  assert.equal(numericCompatibilityList.status, 200);
  assert(numericCompatibilityList.body.tickets.some(ticket => String(ticket.id) === String(persisted.id)), 'NUMERIC_COMPATIBILITY_LIST_MISSING_OWN_TICKET');
  assert(!foreignNumericCompatibilityList.body.tickets.some(ticket => String(ticket.id) === String(persisted.id)), 'NUMERIC_PATH_SELECTOR_LEAKED_FOREIGN_TICKET');
  const ownerDetail = await request('GET', `/api/support/tickets/${persisted.id}/detail?user_id=${b.id}`, a.token);
  const foreignDetail = await request('GET', `/api/support/tickets/${persisted.id}/detail?user_id=${a.id}`, b.token);
  assert.equal(ownerDetail.status, 200, `OWNER_DETAIL_FAILED ${JSON.stringify(ownerDetail)}`);
  assert.equal(foreignDetail.status, 404, `CROSS_USER_DETAIL_NOT_HIDDEN ${JSON.stringify(foreignDetail)}`);
  const spoofedPathList = await request('GET', `/api/support/tickets/user/${b.id}`, a.token);
  assert.equal(spoofedPathList.status, 200);
  assert(spoofedPathList.body.tickets.some(ticket => String(ticket.id) === String(persisted.id)), 'SESSION_OWNER_PATH_LIST_MISSING_OWN_TICKET');
  assert(!spoofedPathList.body.tickets.some(ticket => String(ticket.user_id) === String(b.id)), 'PATH_SELECTOR_EXPOSED_OTHER_ACCOUNT_TICKET');
  const foreignClose = await request('POST', `/api/support/tickets/${persisted.id}/close`, b.token, { user_id: a.id });
  assert.equal(foreignClose.status, 404, `CROSS_USER_CLOSE_ALLOWED ${JSON.stringify(foreignClose)}`);
  const ownerStatus = await request('PUT', `/api/support/tickets/${persisted.id}/status`, a.token, { status: 'IN_PROGRESS', user_id: b.id });
  const foreignStatus = await request('PUT', `/api/support/tickets/${persisted.id}/status`, b.token, { status: 'CLOSED', user_id: a.id });
  assert.equal(ownerStatus.status, 200, `OWNER_STATUS_UPDATE_FAILED ${JSON.stringify(ownerStatus)}`);
  assert.equal(ownerStatus.body.ticket.status, 'IN_PROGRESS');
  assert.equal(foreignStatus.status, 404, `CROSS_USER_STATUS_UPDATE_ALLOWED ${JSON.stringify(foreignStatus)}`);
  const invalidStatus = await request('PUT', `/api/support/tickets/${persisted.id}/status`, a.token, { status: 'DROP TABLE' });
  assert.equal(invalidStatus.status, 400, `INVALID_STATUS_NOT_BOUNDED ${JSON.stringify(invalidStatus)}`);
  const ownerMessage = await request('POST', `/api/support/tickets/${persisted.id}/messages`, a.token, { message: 'follow-up from owner', user_id: b.id });
  const foreignMessage = await request('POST', `/api/support/tickets/${persisted.id}/messages`, b.token, { message: 'foreign attempt', user_id: a.id });
  assert.equal(ownerMessage.status, 201, `OWNER_MESSAGE_FAILED ${JSON.stringify(ownerMessage)}`);
  assert.equal(foreignMessage.status, 404, `CROSS_USER_MESSAGE_ALLOWED ${JSON.stringify(foreignMessage)}`);
  const appended = await pool.query(`SELECT user_id,sender_type,message FROM support_ticket_messages WHERE id=$1`, [ownerMessage.body.support_message.id]);
  assert.equal(String(appended.rows[0].user_id), String(a.id), 'SUPPORT_MESSAGE_ACTOR_SPOOF_REDIRECTED');
  assert.equal(appended.rows[0].sender_type, 'CUSTOMER');
  const ownerClose = await request('POST', `/api/support/tickets/${persisted.id}/close`, a.token, { user_id: b.id });
  assert.equal(ownerClose.status, 200, `OWNER_CLOSE_FAILED ${JSON.stringify(ownerClose)}`);
  assert.equal(ownerClose.body.ticket.status, 'CLOSED');

  // The legacy form submits category/message; the current support-center form
  // submits category_id/description. Both adapt to the normalized schema.
  const legacyForm = await request('POST', '/api/support/tickets', a.token, {
    user_id: b.id, category: 'GENERAL', subject: `support-legacy-${suffix}`,
    message: 'legacy client payload', priority: 'HIGH'
  });
  assert.equal(legacyForm.status, 201, `LEGACY_SUPPORT_PAYLOAD_FAILED ${JSON.stringify(legacyForm)}`);
  assert.equal(legacyForm.body.ticket.category, 'OTHER');
  assert.equal(legacyForm.body.ticket.priority, 'HIGH');
  const deliveryAlias = await request('POST', '/api/support/tickets', a.token, {
    category: 'DELIVERY', subject: `support-delivery-${suffix}`, message: 'delivery issue'
  });
  assert.equal(deliveryAlias.status, 201, `DELIVERY_SUPPORT_ALIAS_FAILED ${JSON.stringify(deliveryAlias)}`);
  assert.equal(deliveryAlias.body.ticket.category, 'ORDER');

  const invalidMissing = await request('POST', '/api/support/tickets', a.token, { category_id: categoryId, message: 'no subject' });
  const invalidCategory = await request('POST', '/api/support/tickets', a.token, { category: 'NOT_A_REAL_CATEGORY', subject: 'invalid', message: 'invalid category' });
  const invalidPriority = await request('POST', '/api/support/tickets', a.token, { category_id: categoryId, subject: 'bad priority', message: 'x', priority: 'ROOT' });
  const tooLongSubject = await request('POST', '/api/support/tickets', a.token, { category_id: categoryId, subject: 's'.repeat(251), message: 'x' });
  const tooLongMessage = await request('POST', '/api/support/tickets', a.token, { category_id: categoryId, subject: 'long message', message: 'm'.repeat(5001) });
  assert.equal(invalidMissing.status, 400, `MISSING_FIELDS_NOT_BOUNDED ${JSON.stringify(invalidMissing)}`);
  assert.equal(invalidCategory.status, 400, `INVALID_CATEGORY_NOT_BOUNDED ${JSON.stringify(invalidCategory)}`);
  assert.equal(invalidPriority.status, 400, `INVALID_PRIORITY_NOT_BOUNDED ${JSON.stringify(invalidPriority)}`);
  assert.equal(tooLongSubject.status, 400, `OVERSIZE_SUBJECT_NOT_BOUNDED ${JSON.stringify(tooLongSubject)}`);
  assert.equal(tooLongMessage.status, 400, `OVERSIZE_MESSAGE_NOT_BOUNDED ${JSON.stringify(tooLongMessage)}`);
  const invalidCategoryId = await request('POST', '/api/support/tickets', a.token, { category_id: 'not-an-id', subject: 'bad id', message: 'x' });
  assert.equal(invalidCategoryId.status, 400, `INVALID_CATEGORY_ID_NOT_BOUNDED ${JSON.stringify(invalidCategoryId)}`);

  // No Idempotency-Key contract exists: identical POSTs are independent ticket
  // creations. Unique ticket_number constraints protect simultaneous creates.
  const duplicatePayload = { category_id: categoryId, subject: `support-duplicate-${suffix}`, message: 'same payload' };
  const duplicateResults = await Promise.all([
    request('POST', '/api/support/tickets', a.token, duplicatePayload),
    request('POST', '/api/support/tickets', a.token, duplicatePayload)
  ]);
  assert(duplicateResults.every(result => result.status === 201), 'REPEATED_SUPPORT_CREATE_NOT_DETERMINISTIC');
  assert.notEqual(duplicateResults[0].body.ticket.ticket_number, duplicateResults[1].body.ticket.ticket_number,
    'INDEPENDENT_CREATE_REUSED_TICKET_NUMBER');
  const concurrentCreates = await Promise.all(Array.from({ length: 8 }, (_, index) => request('POST', '/api/support/tickets', a.token, {
    category_id: categoryId, subject: `support-race-${suffix}-${index}`, message: `concurrent request ${index}`
  })));
  assert(concurrentCreates.every(result => result.status === 201), `CONCURRENT_SUPPORT_CREATE_FAILED ${JSON.stringify(concurrentCreates.map(r => r.status))}`);
  assert.equal(new Set(concurrentCreates.map(result => result.body.ticket.ticket_number)).size, 8, 'CONCURRENT_TICKET_NUMBER_COLLISION');
  const raceSubjects = Array.from({ length: 8 }, (_, index) => `support-race-${suffix}-${index}`);
  const concurrentRows = await pool.query(`SELECT count(*)::int n FROM support_tickets WHERE subject=ANY($1::text[]) AND user_id=$2`, [raceSubjects, a.id]);
  assert.equal(concurrentRows.rows[0].n, 8, 'CONCURRENT_SUPPORT_CREATE_LOST_OR_CROSS_OWNED_ROW');

  // Re-run the actual shared-runtime bootstrap against the same disposable
  // PostgreSQL database. This proves CREATE IF NOT EXISTS/bootstrap order is
  // safe on reapplication and that created tickets/messages survive restart.
  await stopServer();
  child = null;
  childExit = null;
  serverLogs = '';
  await startServer();
  let reapplySchemaReady = false;
  for (let i = 0; i < 240 && !reapplySchemaReady; i++) {
    try {
      const shape = await pool.query(`
        SELECT count(*)::int AS n FROM information_schema.columns
        WHERE table_schema=current_schema() AND table_name='support_tickets'
          AND column_name=ANY(ARRAY['ticket_number','user_id','category_id','subject','description','priority','status'])
      `);
      reapplySchemaReady = shape.rows[0].n === 7;
    } catch {}
    if (!reapplySchemaReady) await sleep(250);
  }
  assert(reapplySchemaReady, 'SUPPORT_BOOTSTRAP_REAPPLY_SCHEMA_NOT_READY');
  const afterReapply = await pool.query(`
    SELECT (SELECT count(*)::int FROM support_tickets WHERE id=$1 AND user_id=$2) AS ticket_count,
      (SELECT count(*)::int FROM support_ticket_messages WHERE ticket_id=$1 AND user_id=$2) AS message_count
  `, [persisted.id, a.id]);
  assert.equal(afterReapply.rows[0].ticket_count, 1, 'SUPPORT_BOOTSTRAP_REAPPLY_LOST_TICKET');
  assert.equal(afterReapply.rows[0].message_count, 2, 'SUPPORT_BOOTSTRAP_REAPPLY_LOST_MESSAGES');

  const expired = await account('Expired', { expired: true });
  const revoked = await account('Revoked', { sessionActive: false });
  const inactive = await account('Inactive', { active: false });
  assert.equal((await request('GET', '/api/privacy/preferences/me', expired.token)).status, 401, 'EXPIRED_SESSION_ALLOWED');
  assert.equal((await request('PUT', '/api/privacy/preferences/me', revoked.token, { marketing_email: false })).status, 401, 'REVOKED_SESSION_ALLOWED');
  assert.equal((await request('GET', '/api/privacy/preferences/me', inactive.token)).status, 401, 'INACTIVE_ACCOUNT_ALLOWED');
  for (const [label, fixture] of [['expired', expired], ['revoked', revoked], ['inactive', inactive]]) {
    const denied = await request('POST', '/api/support/tickets', fixture.token, {
      category_id: categoryId, subject: `support-denied-${label}-${suffix}`, message: 'must not be created'
    });
    assert.equal(denied.status, 401, `SUPPORT_${label.toUpperCase()}_SESSION_ALLOWED ${JSON.stringify(denied)}`);
  }

  await pool.query(`UPDATE users SET account_status='SUSPENDED' WHERE id=$1`, [a.id]);
  const suspendedRead = await request('GET', '/api/privacy/preferences/me', a.token);
  const suspendedWrite = await request('PUT', '/api/privacy/preferences/me', a.token, { marketing_email: true });
  assert.equal(suspendedRead.status, 401, `SUSPENDED_OLD_SESSION_READ ${JSON.stringify(suspendedRead)}`);
  assert.equal(suspendedWrite.status, 401, `SUSPENDED_OLD_SESSION_WRITE ${JSON.stringify(suspendedWrite)}`);
  assert.equal((await request('GET', '/api/support/tickets/me', a.token)).status, 401, 'SUSPENDED_SUPPORT_READ_ALLOWED');
  assert.equal((await request('POST', '/api/support/tickets', a.token, {
    category_id: categoryId, subject: `support-suspended-${suffix}`, message: 'must not be created'
  })).status, 401, 'SUSPENDED_SUPPORT_CREATE_ALLOWED');
  assert.equal((await pool.query('SELECT marketing_email FROM user_privacy_preferences WHERE user_id=$1', [a.id])).rows[0].marketing_email, false, 'SUSPENDED_WRITE_PERSISTED');
  assert.equal((await request('GET', '/api/privacy/preferences/me', b.token)).status, 200, 'A_SUSPENSION_AFFECTED_B');

  // Deterministically hold the preference row after the request has passed
  // authentication. Concurrent account suspension must serialize against the
  // in-flight protected mutation; it may linearize before (request denied) or
  // after (request commits first), never between auth and write.
  const race = await account('SuspensionRace');
  await pool.query('INSERT INTO user_privacy_preferences(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING', [race.id]);
  const blocker = await pool.connect();
  let raceWrite;
  let suspensionPromise;
  try {
    await blocker.query('BEGIN');
    await blocker.query('SELECT user_id FROM user_privacy_preferences WHERE user_id=$1 FOR UPDATE', [race.id]);
    raceWrite = request('PUT', '/api/privacy/preferences/me', race.token, { marketing_email: false });
    let appBlocked = false;
    for (let i = 0; i < 160 && !appBlocked; i++) {
      const activeQuery = (await pool.query(`
        SELECT wait_event_type FROM pg_stat_activity
        WHERE datname=current_database() AND pid<>pg_backend_pid()
          AND (lower(query) LIKE '%insert into user_privacy_preferences%'
            OR lower(query) LIKE '%update user_privacy_preferences set%')
          AND wait_event_type='Lock'
        LIMIT 1
      `)).rows[0];
      appBlocked = Boolean(activeQuery);
      if (!appBlocked) await sleep(25);
    }
    assert(appBlocked, 'RACE_REQUEST_DID_NOT_REACH_LOCKED_PREFERENCE_ROW');

    let suspensionFinished = false;
    suspensionPromise = pool.query("UPDATE users SET account_status='SUSPENDED' WHERE id=$1", [race.id])
      .then(result => { suspensionFinished = true; return result; });
    let suspensionBlockedByAuthorization = false;
    for (let i = 0; i < 80 && !suspensionFinished && !suspensionBlockedByAuthorization; i++) {
      suspensionBlockedByAuthorization = Boolean((await pool.query(`
        SELECT 1 FROM pg_stat_activity
        WHERE datname=current_database() AND pid<>pg_backend_pid()
          AND lower(query) LIKE '%update users set account_status%'
          AND wait_event_type='Lock'
        LIMIT 1
      `)).rows[0]);
      if (!suspensionFinished && !suspensionBlockedByAuthorization) await sleep(25);
    }
    const suspensionCommittedBeforeWrite = suspensionFinished;
    console.log(JSON.stringify({
      scenario: 'suspension-vs-inflight-privacy-mutation',
      appQueryBlocked: appBlocked,
      suspensionWaitedForAuthorizationLock: suspensionBlockedByAuthorization,
      suspensionCommittedBeforeMutationResumed: suspensionCommittedBeforeWrite
    }));
    await blocker.query('COMMIT');
    const [raceResponse] = await Promise.all([raceWrite, suspensionPromise]);
    assert.equal(suspensionCommittedBeforeWrite, false,
      'SUSPENSION_COMMITTED_DURING_AUTHORIZED_MUTATION_BEFORE_WRITE');
    assert.equal(suspensionBlockedByAuthorization, true,
      'SUSPENSION_DID_NOT_WAIT_FOR_INFLIGHT_AUTHORIZATION');
    assert.equal(raceResponse.status, 200, `SERIALIZED_PRE_SUSPENSION_WRITE_FAILED ${JSON.stringify(raceResponse)}`);
    assert.equal((await request('PUT', '/api/privacy/preferences/me', race.token, { marketing_email: true })).status, 401,
      'POST_SUSPENSION_SESSION_REGAINED_WRITE_ACCESS');
  } finally {
    await blocker.query('ROLLBACK').catch(() => {});
    blocker.release();
    if (raceWrite) await raceWrite.catch(() => {});
    if (suspensionPromise) await suspensionPromise.catch(() => {});
  }

  console.log(JSON.stringify({
    ok: true,
    scenario: 'route-local-privacy-preference-sql-authorization-real-http-postgresql',
    assertionChecks,
    anonymousReadWrite: '401',
    authenticatedActor: 'session A updated A only despite body/query spoof selectors',
    crossUserIsolation: 'B preferences unchanged; B session reads B only',
    responseMinimization: 'internal user_id omitted',
    expiredRevokedSession: '401',
    suspendedAndInactiveAccountOldSession: 'GET/PUT 401; no post-suspension write',
    suspensionMutationRace: 'suspension serialized against in-flight authorized write; stale session denied after commit',
    supportTicketRoute: '201; normalized schema row and initial message persisted transactionally; owner-only reads/status/close; selector spoof denied; invalid input 400; concurrent creates unique; bootstrap restart preserved ticket/message',
    currentSessionOtherAccount: 'unaffected',
    schemaChanges: 0
  }));
})().catch(error => {
  console.error('ROUTE_SQL_AUTH_SEAMS_FAILED', error.stack || error.message);
  if (childExit) console.error('SERVER_EXIT', JSON.stringify(childExit));
  if (serverLogs) console.error('SERVER_LOG_TAIL', serverLogs.slice(-18000));
  process.exitCode = 1;
}).finally(async () => {
  if (pool) {
    if (fixtures.length) await pool.query('DELETE FROM users WHERE id=ANY($1::bigint[])', [fixtures]).catch(() => {});
    await pool.end().catch(() => {});
  }
  await stopServer();
});
