'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGeminiProvider } = require('../spark-gemini-provider.cjs');
const { createSparkGateway } = require('../spark-gateway.cjs');

const ON = { SPARK_PROVIDER: 'gemini', SPARK_GEMINI_ENABLED: 'true', GEMINI_API_KEY: 'synthetic-key-never-live', SPARK_GEMINI_MODEL: 'gemini-2.5-flash' };
const history = [{ role: 'user', content: 'Explain soil health', user_id: 'private-id', token: 'private-session' }];
const event = (text, finishReason) => `data: ${JSON.stringify({ candidates: [{ index: 0, content: { parts: [{ text }] }, ...(finishReason ? { finishReason } : {}) }] })}\r\n\r\n`;
function response(text, stride = 7) {
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += stride) c.enqueue(bytes.slice(i, i + stride)); c.close(); } }), { headers: { 'content-type': 'text/event-stream' } });
}
async function collect(provider, options = {}) { let out = ''; for await (const text of provider.stream({ history, ...options })) out += text; return out; }

test('configuration requires explicit provider, enable flag, key and safe model; construction is inert', () => {
  let calls = 0; const fetchImpl = () => { calls++; throw Error('must not run'); };
  for (const env of [{}, { ...ON, SPARK_PROVIDER: 'mock' }, { ...ON, SPARK_GEMINI_ENABLED: '1' }, { ...ON, GEMINI_API_KEY: '' }, { ...ON, GEMINI_API_KEY: 'x\ny' }, { ...ON, SPARK_GEMINI_MODEL: '../secrets' }]) assert.equal(createGeminiProvider({ env, fetchImpl }), null);
  assert.equal(createGeminiProvider({ env: ON, fetchImpl }).id, 'gemini');
  assert.equal(calls, 0);
});

test('requesting Gemini without complete opt-in refuses messages before quota, persistence or network', async () => {
  for (const env of [{ ...ON, SPARK_GEMINI_ENABLED: 'false' }, { ...ON, GEMINI_API_KEY: '' }, { ...ON, SPARK_GEMINI_MODEL: '' }]) {
    const queries = []; let result, requests = 0;
    const gateway = createSparkGateway({ env,
      pool: { query: async sql => { queries.push(sql); return { rows: [{ id: 9, code: 'SPC-AAAAAAAAAAAAAAAA' }] }; }, connect: () => { throw Error('must not write'); } },
      getBody: async () => ({ text: 'Hello' }),
      getSessionUserFromRequest: async () => ({ id: 101, is_active: true, account_status: 'ACTIVE' }),
      sendJSON: (_res, status, body) => { result = { status, body }; },
      fetchImpl: async () => { requests++; throw Error('must not call'); },
    });
    await gateway.handle({ method: 'POST' }, {}, new URL('http://local/api/v8/spark/conversations/SPC-AAAAAAAAAAAAAAAA/messages'));
    assert.equal(result.status, 503); assert.equal(result.body.code, 'PROVIDER_UNAVAILABLE');
    assert.equal(queries.length, 1); assert.equal(requests, 0);
    assert.deepEqual(Object.keys(gateway.PROVIDERS), ['mock']);
  }
});

test('streams split UTF-8/CRLF frames; sends only role/text to the fixed official host', async () => {
  let request;
  const provider = createGeminiProvider({ env: ON, fetchImpl: async (url, init) => { request = { url, init }; return response(event('మట్టి ') + event('health', 'STOP'), 1); } });
  assert.equal(await collect(provider, { focus: 'agriculture' }), 'మట్టి health');
  assert.equal(request.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse');
  assert.equal(request.init.headers['x-goog-api-key'], ON.GEMINI_API_KEY);
  assert.equal(request.init.redirect, 'error');
  assert.deepEqual(JSON.parse(request.init.body).contents, [{ role: 'user', parts: [{ text: 'Explain soil health' }] }]);
  assert.doesNotMatch(request.init.body, /private-id|private-session|synthetic-key/);
  assert.equal(JSON.parse(request.init.body).tools, undefined);
});

test('maps assistant to model and bounds the history and output budget', async () => {
  let body;
  const provider = createGeminiProvider({ env: { ...ON, SPARK_GEMINI_MAX_OUTPUT_TOKENS: '999999' }, fetchImpl: async (_url, init) => { body = JSON.parse(init.body); return response(event('ok', 'STOP')); } });
  await collect(provider, { history: [...Array.from({ length: 30 }, () => ({ role: 'assistant', content: 'a'.repeat(20000) })), ...history] });
  assert.equal(body.contents.length, 20);
  assert.equal(body.contents[0].role, 'model');
  assert.equal(body.contents[0].parts[0].text.length, 16000);
  assert.equal(body.generationConfig.maxOutputTokens, 1024);
});

test('does not expose thought text', async () => {
  const data = { candidates: [{ content: { parts: [{ thought: true, text: 'hidden reasoning' }, { text: 'answer' }] }, finishReason: 'STOP' }] };
  const p = createGeminiProvider({ env: ON, fetchImpl: async () => response(`data: ${JSON.stringify(data)}\n\n`) });
  assert.equal(await collect(p), 'answer');
});

for (const [name, wire] of [
  ['truncated stream', event('partial')],
  ['malformed JSON', 'data: {bad}\n\n'],
  ['blocked prompt', 'data: {"promptFeedback":{"blockReason":"SAFETY"}}\n\n'],
  ['blocked candidate', event('unsafe', 'SAFETY')],
  ['empty response', event('', 'STOP')],
  ['tool response', 'data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"pay"}}]},"finishReason":"STOP"}]}\n\n'],
  ['oversized output', event('x'.repeat(16001), 'STOP')],
  ['oversized wire', `:${'x'.repeat(262145)}\n\n`],
]) test(`${name} fails closed with a sanitized error`, async () => {
  const p = createGeminiProvider({ env: ON, fetchImpl: async () => response(wire) });
  await assert.rejects(collect(p), e => e.code === 'PROVIDER_FAILED' && !/synthetic|unsafe|pay/.test(e.message));
});

test('HTTP and network errors never echo upstream details or retry', async () => {
  for (const fetchImpl of [async () => new Response('secret-key prompt private-session', { status: 429 }), async () => { throw Error('secret-key private-session'); }]) {
    let calls = 0;
    const p = createGeminiProvider({ env: ON, fetchImpl: (...args) => { calls++; return fetchImpl(...args); } });
    await assert.rejects(collect(p), e => e.code === 'PROVIDER_FAILED' && !/secret|session/.test(e.message));
    assert.equal(calls, 1);
  }
});

test('timeout aborts a provider stalled before response headers', async () => {
  let aborted = false;
  const p = createGeminiProvider({ env: { ...ON, SPARK_GEMINI_TIMEOUT_MS: '100' }, fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => { aborted = true; reject(Error('aborted')); }, { once: true })) });
  await assert.rejects(collect(p), { code: 'PROVIDER_FAILED' });
  assert.equal(aborted, true);
});

test('cancellation aborts a stalled response body and closes its reader', async () => {
  const ac = new AbortController(); let body, upstreamSignal;
  const p = createGeminiProvider({ env: ON, fetchImpl: async (_url, { signal }) => {
    upstreamSignal = signal;
    body = new ReadableStream({ start(c) { signal.addEventListener('abort', () => c.error(Error('aborted')), { once: true }); } });
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
  } });
  const pending = collect(p, { signal: ac.signal });
  setTimeout(() => ac.abort(), 10);
  await assert.rejects(pending, { code: 'PROVIDER_FAILED' });
  assert.equal(upstreamSignal.aborted, true);
  assert.equal(body.locked, false);
});

test('consumer stopping after a partial answer aborts the upstream request', async () => {
  let signal;
  const p = createGeminiProvider({ env: ON, fetchImpl: async (_url, init) => { signal = init.signal; return response(event('part') + event('rest', 'STOP')); } });
  for await (const _text of p.stream({ history })) break;
  assert.equal(signal.aborted, true);
});
