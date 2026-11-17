'use strict';
const { mayAct: __mayAct } = require('./account-status.cjs');
const { createGeminiProvider } = require('./spark-gemini-provider.cjs');
const { normalizeSparkImage } = require('./spark-image-input.cjs');
// Spark Gateway — Phase 1 (founder-approved 2026-10-21): authenticated, provider-neutral, mock by default; Gemini explicitly opt-in.
//   GET    /api/v8/spark/status
//   GET    /api/v8/spark/conversations                       (own, newest first)
//   POST   /api/v8/spark/conversations                       {title?}
//   GET    /api/v8/spark/conversations/{SPC-…}               (own history)
//   DELETE /api/v8/spark/conversations/{SPC-…}               (own; hides it)
//   POST   /api/v8/spark/conversations/{SPC-…}/messages      {text, stream?:true}  -> SSE (meta, delta*, done|error) or JSON
// Identity comes from the bearer session only. Every conversation/message query is scoped by user_id; another user's
// code answers 404. Gemini requires SPARK_PROVIDER=gemini, SPARK_GEMINI_ENABLED=true, a server-only
// GEMINI_API_KEY and an explicit SPARK_GEMINI_MODEL. Other providers fail closed before message writes.
// Text plus explicitly enabled PNG/JPEG understanding. Original images are not persisted.
// No tools, voice, web search, citations or money actions.
const crypto = require('node:crypto');

const MAX_TEXT = 2000, HISTORY_WINDOW = 20, MAX_CONVOS = 200, MAX_MESSAGES_PER_CONVO = 400;
const MOCK_LABEL = 'Test output from the Spark mock provider — not a real AI answer.';
const PROVIDERS = {
  mock: {
    id: 'mock', real: false,
    // Deterministic: depends only on the supplied history. Triggers [[fail]] and [[slow]] exist for failure/cancel tests.
    async *stream({ history, delayMs, assistant }) {
      const users = history.filter((m) => m.role === 'user');
      const last = users[users.length - 1]?.content || '';
      if (/\[\[fail\]\]/.test(last)) { yield 'Starting… '; throw Object.assign(new Error('mock provider failure'), { code: 'PROVIDER_FAILED' }); }
      const prev = users.length > 1 ? users[users.length - 2].content : null;
      const who = assistant && assistant !== 'general' ? `[${ASSISTANTS[assistant].title}, test mode] ` : '';
      const text = `${who}${MOCK_LABEL} You said: “${last.slice(0, 160)}”. This chat has ${users.length} message${users.length === 1 ? '' : 's'} from you so far.` + (prev ? ` Your previous message was: “${prev.slice(0, 120)}”.` : '');
      const step = 14, wait = /\[\[slow\]\]/.test(last) ? Math.max(delayMs, 200) : delayMs;
      for (let i = 0; i < text.length; i += step) { if (wait) await new Promise((r) => setTimeout(r, wait)); yield text.slice(i, i + step); }
    },
  },
};
// Assistants are focus labels over the same gateway. Keyword routing is local and never calls a provider.
const ASSISTANTS = {
  general: { title: 'Spark', focus: 'general help', words: [] },
  business: { title: 'Business assistant', focus: 'running a small business: pricing, customers, stock, accounts', words: ['business', 'shop', 'customer', 'price', 'pricing', 'stock', 'invoice', 'gst', 'sales', 'profit', 'supplier'] },
  agriculture: { title: 'Agriculture assistant', focus: 'farming: crops, seasons, soil, pests, mandi prices', words: ['farm', 'crop', 'seed', 'soil', 'harvest', 'irrigation', 'fertiliser', 'fertilizer', 'pest', 'mandi', 'paddy', 'wheat'] },
  career: { title: 'Career assistant', focus: 'careers: CVs, interviews, skills, job search', words: ['career', 'resume', 'cv', 'interview', 'job', 'salary', 'skills', 'hiring', 'internship'] },
  events: { title: 'Event planning assistant', focus: 'planning events: budgets, guest lists, schedules, vendors', words: ['event', 'wedding', 'party', 'birthday', 'guest', 'venue', 'catering', 'conference', 'festival'] },
  media: { title: 'Media and entertainment assistant', focus: 'media: scripts, music, films, content ideas', words: ['film', 'movie', 'song', 'music', 'script', 'video', 'podcast', 'series', 'lyrics', 'content'] },
};
const route = (text) => {
  const t = ` ${String(text || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')} `; let best = 'general', n = 0;
  for (const [k, a] of Object.entries(ASSISTANTS)) { const c = a.words.filter((w) => t.includes(` ${w} `)).length; if (c > n) { n = c; best = k; } }
  return { assistant: best, matched: n };
};
const dayKey = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10); // Asia/Kolkata day
const nextReset = () => { const t = new Date(Date.now() + 5.5 * 3600000); t.setUTCHours(24, 0, 0, 0); return new Date(t.getTime() - 5.5 * 3600000).toISOString(); };

function createSparkGateway({ pool, getBody, getSessionUserFromRequest, sendJSON, env = process.env, fetchImpl = globalThis.fetch }) {
  const providers = { ...PROVIDERS };
  const gemini = createGeminiProvider({ env, fetchImpl });
  if (gemini) providers.gemini = gemini;
  const selectedProvider = () => providers[String(env.SPARK_PROVIDER || 'mock').toLowerCase()];
  const providerLabel = (provider) => provider?.real ? provider.label : MOCK_LABEL;
  const cfg = () => ({ provider: String(env.SPARK_PROVIDER || 'mock').toLowerCase(), quota: Math.max(1, parseInt(env.SPARK_DAILY_MESSAGE_QUOTA || '30', 10) || 30), delayMs: Math.max(0, parseInt(env.SPARK_MOCK_DELAY_MS || '15', 10) || 0) });
  const inflight = new Set();
  const ctls = new Map(); // conversation id -> { cancelled } so the owner can stop an answer explicitly
  const burst = new Map(); // user id -> recent send times (rolling minute)
  const perMinute = () => Math.max(1, parseInt(env.SPARK_RATE_PER_MINUTE || '30', 10) || 30);
  async function ensureSchema() {
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_spark_conversations(id BIGSERIAL PRIMARY KEY, code VARCHAR(24) NOT NULL UNIQUE, user_id BIGINT NOT NULL, title VARCHAR(80) NOT NULL DEFAULT 'New chat', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), deleted_at TIMESTAMPTZ)`);
    await pool.query(`ALTER TABLE howdi_spark_conversations ADD COLUMN IF NOT EXISTS assistant VARCHAR(16) NOT NULL DEFAULT 'general'`);
    await pool.query(`CREATE INDEX IF NOT EXISTS howdi_spark_conv_user_idx ON howdi_spark_conversations(user_id, updated_at DESC)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_spark_messages(id BIGSERIAL PRIMARY KEY, conversation_id BIGINT NOT NULL REFERENCES howdi_spark_conversations(id) ON DELETE CASCADE, seq INT NOT NULL, role VARCHAR(10) NOT NULL CHECK (role IN ('user','assistant')), content TEXT NOT NULL DEFAULT '', status VARCHAR(12) NOT NULL DEFAULT 'complete', provider VARCHAR(16), mock BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(conversation_id, seq))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_spark_usage(user_id BIGINT NOT NULL, day DATE NOT NULL, messages INT NOT NULL DEFAULT 0, chars_in INT NOT NULL DEFAULT 0, chars_out INT NOT NULL DEFAULT 0, cancelled INT NOT NULL DEFAULT 0, failed INT NOT NULL DEFAULT 0, PRIMARY KEY(user_id, day))`);
    await pool.query(`UPDATE howdi_spark_messages SET status='failed' WHERE status='streaming'`); // a restart interrupted these
  }
  const err = (res, http, code, message, extra) => sendJSON(res, http, { status: 'error', code, message, ...(extra || {}) });
  const okj = (res, body, http = 200) => { res.setHeader('Cache-Control', 'no-store'); sendJSON(res, http, { status: 'success', ...body }); };
  const convDto = (c) => ({ code: c.code, assistant: c.assistant || 'general', title: c.title, updated_at: c.updated_at, created_at: c.created_at });
  const msgDto = (m) => ({ seq: m.seq, role: m.role, content: m.content, status: m.status, mock: m.mock, provider: m.provider, created_at: m.created_at });
  async function usage(uid) {
    const c = cfg(); const u = (await pool.query(`SELECT messages FROM howdi_spark_usage WHERE user_id=$1 AND day=$2`, [uid, dayKey()])).rows[0];
    const used = u ? u.messages : 0; return { daily_limit: c.quota, used, remaining: Math.max(0, c.quota - used), resets_at: nextReset() };
  }
  const status = async (uid) => {
    const provider = selectedProvider();
    return { provider: provider?.id || 'unavailable', real_ai: Boolean(provider?.real), mock: !provider?.real, label: providerLabel(provider), available: Boolean(provider), reason: provider ? null : 'Real AI provider is not configured or enabled.',
      quota: await usage(uid), features: { streaming: true, cancel: true, routing: true, assistants: Object.keys(ASSISTANTS).length, history: true, images: Boolean(provider?.supportsImages && env.SPARK_GEMINI_IMAGES === 'true'), citations: false, voice: false, web_search: false, howdi_actions: false } };
  };

  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '');
    if (!(p === '/api/v8/spark' || p.startsWith('/api/v8/spark/'))) return false;
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' }); res.end(); return true; }
    let u = null; try { u = await getSessionUserFromRequest(req); } catch { u = null; }
    const uid = Number(u && u.id);
    if (!__mayAct(u) || !Number.isSafeInteger(uid) || uid <= 0) { err(res, 401, 'SIGN_IN_REQUIRED', 'Sign in to use Spark.'); return true; }
    try {
      if (p === '/api/v8/spark/status' && req.method === 'GET') { okj(res, await status(uid)); return true; }
      if (p === '/api/v8/spark/assistants' && req.method === 'GET') {
        const provider = selectedProvider();
        okj(res, { assistants: Object.entries(ASSISTANTS).map(([id, a]) => ({ id, title: a.title, focus: a.focus, live: Boolean(provider?.real), mode: provider?.real ? 'ai' : provider ? 'test' : 'unavailable', note: provider ? providerLabel(provider) : 'Real AI provider is not configured or enabled.' })) }); return true;
      }
      if (p === '/api/v8/spark/route' && req.method === 'POST') {
        const b = (await getBody(req)) || {}; const text = typeof b.text === 'string' ? b.text.trim().slice(0, MAX_TEXT) : ''; if (!text) { err(res, 400, 'TEXT_REQUIRED', 'Type a message first.'); return true; }
        const r = route(text); okj(res, { assistant: r.assistant, title: ASSISTANTS[r.assistant].title, matched: r.matched, reason: r.matched ? 'Matched words in your message.' : 'No specific topic found; the general assistant is suggested.' }); return true;
      }
      if (p === '/api/v8/spark/conversations' && req.method === 'GET') {
        const want = url.searchParams.get('assistant'); const a = ASSISTANTS[want] ? want : null;
        const rows = (await pool.query(`SELECT code,assistant,title,created_at,updated_at FROM howdi_spark_conversations WHERE user_id=$1 AND deleted_at IS NULL AND ($2::text IS NULL OR assistant=$2) ORDER BY updated_at DESC LIMIT 50`, [uid, a])).rows;
        okj(res, { conversations: rows.map(convDto) }); return true;
      }
      if (p === '/api/v8/spark/conversations' && req.method === 'POST') {
        const b = (await getBody(req)) || {};
        const n = Number((await pool.query(`SELECT COUNT(*) n FROM howdi_spark_conversations WHERE user_id=$1 AND deleted_at IS NULL`, [uid])).rows[0].n);
        if (n >= MAX_CONVOS) { err(res, 409, 'TOO_MANY_CONVERSATIONS', 'Delete an old chat before starting a new one.'); return true; }
        const asst = b.assistant == null ? 'general' : String(b.assistant); if (!ASSISTANTS[asst]) { err(res, 400, 'UNKNOWN_ASSISTANT', 'Choose one of the listed assistants.'); return true; }
        const title = String(b.title || '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'New chat';
        const c = (await pool.query(`INSERT INTO howdi_spark_conversations(code,user_id,title,assistant) VALUES($1,$2,$3,$4) RETURNING code,assistant,title,created_at,updated_at`, ['SPC-' + crypto.randomBytes(8).toString('hex').toUpperCase(), uid, title, asst])).rows[0];
        okj(res, { conversation: convDto(c) }, 201); return true;
      }
      const m = p.match(/^\/api\/v8\/spark\/conversations\/(SPC-[A-F0-9]{16})(?:\/(messages|cancel))?$/);
      if (!m) { err(res, 404, 'NOT_FOUND', 'Not found.'); return true; }
      const conv = (await pool.query(`SELECT id,code,assistant,title,created_at,updated_at FROM howdi_spark_conversations WHERE code=$1 AND user_id=$2 AND deleted_at IS NULL`, [m[1], uid])).rows[0];
      if (!conv) { err(res, 404, 'NOT_FOUND', 'Conversation not found.'); return true; }
      if (!m[2] && req.method === 'GET') {
        const msgs = (await pool.query(`SELECT seq,role,content,status,provider,mock,created_at FROM howdi_spark_messages WHERE conversation_id=$1 ORDER BY seq LIMIT $2`, [conv.id, MAX_MESSAGES_PER_CONVO])).rows;
        okj(res, { conversation: convDto(conv), messages: msgs.map(msgDto), label: providerLabel(selectedProvider()) }); return true;
      }
      if (!m[2] && req.method === 'DELETE') { await pool.query(`UPDATE howdi_spark_conversations SET deleted_at=NOW() WHERE id=$1 AND user_id=$2`, [conv.id, uid]); okj(res, { deleted: true }); return true; }
      if (m[2] === 'cancel' && req.method === 'POST') { const c = ctls.get(conv.id); if (c) { c.cancelled = true; c.controller.abort(); } okj(res, { cancelled: Boolean(c) }); return true; }
      if (m[2] === 'messages' && req.method === 'POST') { await send(req, res, uid, conv); return true; }
      err(res, 405, 'METHOD_NOT_ALLOWED', 'Unsupported action.'); return true;
    } catch (e) {
      console.error('[Spark gateway]', e && e.message);
      if (!res.headersSent) err(res, 500, 'SERVER_ERROR', 'Something went wrong. Please try again.');
      return true;
    }
  }

  async function send(req, res, uid, conv) {
    const b = (await getBody(req)) || {}; const c = cfg();
    const text = typeof b.text === 'string' ? b.text.trim() : '';
    if (!text) return err(res, 400, 'TEXT_REQUIRED', 'Type a message first.');
    if (text.length > MAX_TEXT) return err(res, 400, 'TEXT_TOO_LONG', `Keep messages under ${MAX_TEXT} characters.`);
    const provider = selectedProvider();
    if (!provider) return err(res, 503, 'PROVIDER_UNAVAILABLE', 'Real AI isn’t enabled yet. Nothing was sent or charged.');
    let image;
    if (b.image != null) {
      if (!provider.supportsImages || env.SPARK_GEMINI_IMAGES !== 'true') return err(res, 503, 'IMAGE_UNAVAILABLE', 'Photo understanding is not enabled. No image was sent.');
      if (b.share_image !== true) return err(res, 400, 'IMAGE_CONSENT_REQUIRED', 'Confirm sending this image to Gemini.');
      try { image = normalizeSparkImage(b.image); } catch (e) { return err(res, 400, 'IMAGE_INVALID', e.message); }
    }
    const storedText = image ? '[Image supplied for this turn; original not stored by HOWDI]\n' + text : text;
    { const now = Date.now(); const recent = (burst.get(uid) || []).filter((t) => now - t < 60000); if (recent.length >= perMinute()) { burst.set(uid, recent); return err(res, 429, 'RATE_LIMITED', 'You are sending messages too quickly. Wait a moment.'); } recent.push(now); burst.set(uid, recent); }
    if (inflight.has(conv.id)) return err(res, 409, 'BUSY', 'Spark is still answering your last message.');
    inflight.add(conv.id); const ctl = { cancelled: false, controller: new AbortController() }; ctls.set(conv.id, ctl);
    const disconnected = () => { if (!finished) { ctl.cancelled = true; ctl.controller.abort(); } };
    let am = null, partial = '', finished = false;
    res.once?.('close', disconnected);
    try {
      // reserve quota + store the user turn + create the assistant placeholder atomically
      const client = await pool.connect(); let reserved;
      try {
        await client.query('BEGIN');
        const up = await client.query(`INSERT INTO howdi_spark_usage(user_id,day,messages,chars_in) VALUES($1,$2,1,$3) ON CONFLICT(user_id,day) DO UPDATE SET messages=howdi_spark_usage.messages+1, chars_in=howdi_spark_usage.chars_in+$3 WHERE howdi_spark_usage.messages<$4 RETURNING messages`, [uid, dayKey(), text.length, c.quota]);
        if (!up.rows.length) { await client.query('ROLLBACK'); return err(res, 429, 'QUOTA_EXHAUSTED', 'You’ve used today’s Spark messages. Try again tomorrow.', { quota: await usage(uid) }); }
        const seq = Number((await client.query(`SELECT COALESCE(MAX(seq),0) s FROM howdi_spark_messages WHERE conversation_id=$1`, [conv.id])).rows[0].s);
        if (seq + 2 > MAX_MESSAGES_PER_CONVO) { await client.query('ROLLBACK'); return err(res, 409, 'CONVERSATION_FULL', 'This chat is full. Start a new one.'); }
        await client.query(`INSERT INTO howdi_spark_messages(conversation_id,seq,role,content,status) VALUES($1,$2,'user',$3,'complete')`, [conv.id, seq + 1, storedText]);
        am = (await client.query(`INSERT INTO howdi_spark_messages(conversation_id,seq,role,content,status,provider,mock) VALUES($1,$2,'assistant','','streaming',$3,$4) RETURNING seq`, [conv.id, seq + 2, provider.id, !provider.real])).rows[0];
        if (seq === 0) await client.query(`UPDATE howdi_spark_conversations SET title=$2 WHERE id=$1 AND title='New chat'`, [conv.id, text.replace(/\s+/g, ' ').slice(0, 40)]);
        await client.query(`UPDATE howdi_spark_conversations SET updated_at=NOW() WHERE id=$1`, [conv.id]);
        await client.query('COMMIT'); reserved = true;
      } catch (e) { try { await client.query('ROLLBACK'); } catch {} throw e; } finally { client.release(); }
      if (!reserved) return;
      const history = (await pool.query(`SELECT role,content FROM howdi_spark_messages WHERE conversation_id=$1 AND seq<$2 AND status IN ('complete','cancelled') AND content<>'' ORDER BY seq DESC LIMIT $3`, [conv.id, am.seq, HISTORY_WINDOW])).rows.reverse();
      const sse = b.stream !== false;
      const meta = { conversation: conv.code, assistant_seq: am.seq, mock: !provider.real, label: providerLabel(provider), quota: await usage(uid) };
      if (sse) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no', 'Access-Control-Allow-Origin': '*' });
        const ev = (name, data) => { if (!res.writableEnded && !res.destroyed) res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`); };
        ev('meta', meta);
        let failed = null;
        try { for await (const d of provider.stream({ history, delayMs: c.delayMs, assistant: conv.assistant, focus: ASSISTANTS[conv.assistant]?.focus, signal: ctl.controller.signal, image })) { if (ctl.cancelled) break; partial += d; ev('delta', { text: d }); } }
        catch (e) { failed = e; }
        const state = ctl.cancelled ? 'cancelled' : failed ? 'failed' : 'complete';
        await pool.query(`UPDATE howdi_spark_messages SET content=$3,status=$4 WHERE conversation_id=$1 AND seq=$2`, [conv.id, am.seq, partial, state]);
        await pool.query(`UPDATE howdi_spark_usage SET chars_out=chars_out+$3, cancelled=cancelled+$4, failed=failed+$5 WHERE user_id=$1 AND day=$2`, [uid, dayKey(), partial.length, state === 'cancelled' ? 1 : 0, state === 'failed' ? 1 : 0]);
        finished = true;
        if (state === 'failed') ev('error', { code: failed.code || 'PROVIDER_FAILED', message: 'Spark couldn’t finish this answer. What arrived is kept; you can ask again.' });
        else if (state === 'cancelled') ev('cancelled', { message: { seq: am.seq, role: 'assistant', content: partial, status: 'cancelled', mock: !provider.real }, quota: await usage(uid) });
        else if (state === 'complete') ev('done', { message: { seq: am.seq, role: 'assistant', content: partial, status: 'complete', mock: !provider.real }, quota: await usage(uid) });
        if (!res.writableEnded) res.end();
        return;
      }
      let failed = null;
      try { for await (const d of provider.stream({ history, delayMs: 0, assistant: conv.assistant, focus: ASSISTANTS[conv.assistant]?.focus, signal: ctl.controller.signal, image })) { partial += d; if (ctl.cancelled) break; } } catch (e) { failed = e; }
      const state = ctl.cancelled ? 'cancelled' : failed ? 'failed' : 'complete';
      await pool.query(`UPDATE howdi_spark_messages SET content=$3,status=$4 WHERE conversation_id=$1 AND seq=$2`, [conv.id, am.seq, partial, state]);
      await pool.query(`UPDATE howdi_spark_usage SET chars_out=chars_out+$3, failed=failed+$4, cancelled=cancelled+$5 WHERE user_id=$1 AND day=$2`, [uid, dayKey(), partial.length, state === 'failed' ? 1 : 0, state === 'cancelled' ? 1 : 0]);
      finished = true;
      if (state === 'failed') return err(res, 502, 'PROVIDER_FAILED', 'Spark couldn’t finish this answer. You can ask again.', { partial });
      okj(res, { message: { seq: am.seq, role: 'assistant', content: partial, status: state, mock: !provider.real, label: providerLabel(provider) }, quota: await usage(uid) });
    } finally {
      ctl.controller.abort();
      res.removeListener?.('close', disconnected);
      inflight.delete(conv.id); ctls.delete(conv.id);
      if (am && !finished) { try { await pool.query(`UPDATE howdi_spark_messages SET content=$3,status='failed' WHERE conversation_id=$1 AND seq=$2 AND status='streaming'`, [conv.id, am.seq, partial]); } catch {} }
    }
  }
  return { ensureSchema, handle, PROVIDERS: providers };
}
module.exports = { createSparkGateway, MOCK_LABEL, ASSISTANTS, route };
