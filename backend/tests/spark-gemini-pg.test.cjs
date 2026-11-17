'use strict';
// Actual HTTP + PostgreSQL gateway integration. Synthetic bearer resolver and injected Gemini transport;
// this is NOT proof of HOWDI login, hosted deployment, or a live Google provider call.
// PHASE3_PG_URL must target a disposable database named howdi_cw2_*.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { Pool } = require('pg');
const { createSparkGateway } = require('../spark-gateway.cjs');

test('Gemini gateway HTTP/PostgreSQL contract', { skip: !process.env.PHASE3_PG_URL }, async t => {
  const url = new URL(process.env.PHASE3_PG_URL);
  assert.match(url.pathname, /^\/howdi_cw2_[a-z0-9_]+$/);
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
  const pool = new Pool({ connectionString: url.toString() });
  let transportMode = 'ok', calls = 0, upstreamSignal;
  const chunks = text => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] })}\n\n`;
  const env = { SPARK_PROVIDER: 'gemini', SPARK_GEMINI_ENABLED: 'true', GEMINI_API_KEY: 'synthetic-no-live-key', SPARK_GEMINI_MODEL: 'gemini-2.5-flash', SPARK_DAILY_MESSAGE_QUOTA: '5' };
  const gateway = createSparkGateway({ pool, env,
    getBody: async req => { let body = ''; for await (const chunk of req) body += chunk; return JSON.parse(body || '{}'); },
    getSessionUserFromRequest: async req => {
      const token = req.headers.authorization;
      return token === 'Bearer synthetic-A' ? { id: 101, is_active: true, account_status: 'ACTIVE' }
        : token === 'Bearer synthetic-B' ? { id: 202, is_active: true, account_status: 'ACTIVE' }
          : token === 'Bearer suspended' ? { id: 303, is_active: true, account_status: 'SUSPENDED' } : null;
    },
    sendJSON: (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); },
    fetchImpl: async (_url, init) => {
      calls++; upstreamSignal = init.signal;
      const body = JSON.parse(init.body);
      assert.equal(body.contents.at(-1).role, 'user');
      assert.doesNotMatch(init.body, /synthetic-A|synthetic-B|user_id|Bearer/);
      if (transportMode === 'error') return new Response('synthetic-no-live-key secret upstream detail', { status: 403 });
      if (transportMode === 'stall') return new Response(new ReadableStream({ start(c) {
        c.enqueue(new TextEncoder().encode('data: {"candidates":[{"content":{"parts":[{"text":"partial answer"}]}}]}\n\n'));
        init.signal.addEventListener('abort', () => c.error(Error('aborted')), { once: true });
      } }), { headers: { 'Content-Type': 'text/event-stream' } });
      return new Response(chunks('Synthetic Gemini transport answer'), { headers: { 'Content-Type': 'text/event-stream' } });
    },
  });
  const server = http.createServer((req, res) => gateway.handle(req, res, new URL(req.url, 'http://local')).catch(() => { res.statusCode = 500; res.end(); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (method, path, token = 'synthetic-A', body) => {
    const r = await fetch(base + '/api/v8/spark' + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, body: await r.json() };
  };
  try {
    await gateway.ensureSchema();
    let code;
    await t.test('unauthenticated and suspended requests cannot reach provider or create chats', async () => {
      assert.equal((await api('POST', '/conversations', '', {})).status, 401);
      assert.equal((await api('POST', '/conversations', 'suspended', {})).status, 401);
      assert.equal(calls, 0);
    });
    await t.test('status truthfully identifies configured Gemini without an upstream call', async () => {
      const r = await api('GET', '/status');
      assert.equal(r.body.real_ai, true); assert.equal(r.body.mock, false); assert.equal(r.body.provider, 'gemini');
      assert.equal(r.body.features.howdi_actions, false); assert.equal(r.body.features.voice, false);
      assert.equal(calls, 0);
      assert.doesNotMatch(JSON.stringify(r), /synthetic-no-live-key/);
    });
    await t.test('real conversation create + JSON answer persist provider and mock=false', async () => {
      const created = await api('POST', '/conversations', 'synthetic-A', { title: 'Private A', assistant: 'agriculture' });
      assert.equal(created.status, 201); code = created.body.conversation.code;
      const r = await api('POST', `/conversations/${code}/messages`, 'synthetic-A', { text: 'Soil health?', stream: false });
      assert.equal(r.status, 200); assert.equal(r.body.message.mock, false);
      assert.match(r.body.message.label, /Gemini/); assert.equal(r.body.quota.used, 1);
      const rows = (await pool.query('SELECT role, content, provider, mock, status FROM howdi_spark_messages ORDER BY seq')).rows;
      assert.equal(rows.length, 2); assert.equal(rows[1].provider, 'gemini'); assert.equal(rows[1].mock, false);
      assert.equal(rows[1].status, 'complete'); assert.equal(rows[1].content, r.body.message.content);
    });
    await t.test('another account cannot read, send to, delete or cancel the conversation', async () => {
      const before = calls;
      for (const [method, path, body] of [['GET', '', undefined], ['POST', '/messages', { text: 'tamper' }], ['POST', '/cancel', {}], ['DELETE', '', undefined]]) assert.equal((await api(method, `/conversations/${code}${path}`, 'synthetic-B', body)).status, 404);
      assert.equal(calls, before);
      assert.equal((await api('GET', '/conversations', 'synthetic-B')).body.conversations.length, 0);
    });
    await t.test('SSE answer has truthful metadata and persists before done', async () => {
      const r = await fetch(`${base}/api/v8/spark/conversations/${code}/messages`, { method: 'POST', headers: { Authorization: 'Bearer synthetic-A', 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'Follow up' }) });
      assert.equal(r.status, 200); const wire = await r.text();
      assert.match(wire, /event: meta/); assert.match(wire, /"mock":false/); assert.match(wire, /event: done/);
      assert.doesNotMatch(wire, /Test output|synthetic-no-live-key/);
      assert.equal((await api('GET', `/conversations/${code}`)).body.messages.at(-1).status, 'complete');
    });
    await t.test('upstream rejection persists failed state; never exposes secrets or retries', async () => {
      transportMode = 'error'; const before = calls;
      const r = await api('POST', `/conversations/${code}/messages`, 'synthetic-A', { text: 'Failure', stream: false });
      assert.equal(r.status, 502); assert.equal(calls, before + 1);
      assert.doesNotMatch(JSON.stringify(r), /secret|synthetic-no-live-key/);
      assert.equal((await api('GET', `/conversations/${code}`)).body.messages.at(-1).status, 'failed');
    });
    await t.test('explicit cancel interrupts a stalled upstream and retains partial answer', async () => {
      transportMode = 'stall';
      const r = await fetch(`${base}/api/v8/spark/conversations/${code}/messages`, { method: 'POST', headers: { Authorization: 'Bearer synthetic-A', 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'Stop me' }) });
      const reader = r.body.getReader(); let wire = '';
      while (!wire.includes('partial answer')) { const chunk = await reader.read(); assert.equal(chunk.done, false); wire += new TextDecoder().decode(chunk.value); }
      const cancelled = await api('POST', `/conversations/${code}/cancel`, 'synthetic-A', {});
      assert.equal(cancelled.body.cancelled, true);
      while (true) { const chunk = await reader.read(); if (chunk.done) break; wire += new TextDecoder().decode(chunk.value); }
      assert.equal(upstreamSignal.aborted, true); assert.match(wire, /event: cancelled/);
      const m = (await api('GET', `/conversations/${code}`)).body.messages.at(-1);
      assert.equal(m.status, 'cancelled'); assert.equal(m.content, 'partial answer'); assert.equal(m.mock, false);
    });
    await t.test('chat works after cancellation; quota refuses the next call before provider use', async () => {
      transportMode = 'ok';
      assert.equal((await api('POST', `/conversations/${code}/messages`, 'synthetic-A', { text: 'Retry', stream: false })).status, 200);
      const before = calls;
      const rejected = await api('POST', `/conversations/${code}/messages`, 'synthetic-A', { text: 'over quota', stream: false });
      assert.equal(rejected.status, 429); assert.equal(rejected.body.code, 'QUOTA_EXHAUSTED'); assert.equal(calls, before);
      const usage = (await pool.query('SELECT messages,failed,cancelled FROM howdi_spark_usage WHERE user_id=101')).rows[0];
      assert.deepEqual(usage, { messages: 5, failed: 1, cancelled: 1 });
    });
  } finally {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    await pool.end();
  }
});
