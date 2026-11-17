'use strict';

// Server-only Gemini REST adapter. No SDK, tools, persistent media uploads, user identifiers or arbitrary URLs.
// Construction is inert; an explicitly enabled gateway message is the only caller of stream().
const LABEL = 'AI-generated answer from Gemini. Check important information.';
const { normalizeSparkImage } = require('./spark-image-input.cjs');
const MAX_WIRE_BYTES = 262144;
const MAX_OUTPUT_CHARS = 16000;
const failure = () => Object.assign(new Error('Spark provider could not complete the answer.'), { code: 'PROVIDER_FAILED' });
const bounded = (value, fallback, low, high) => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= low && n <= high ? n : fallback;
};

function createGeminiProvider({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  // No implicit enablement from a key being present. Require an explicit model, too.
  if (env.SPARK_PROVIDER !== 'gemini' || env.SPARK_GEMINI_ENABLED !== 'true') return null;
  const key = typeof env.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : '';
  const model = typeof env.SPARK_GEMINI_MODEL === 'string' ? env.SPARK_GEMINI_MODEL.trim() : '';
  if (!key || /[\r\n]/.test(key) || !/^gemini-[a-z0-9.-]{1,100}$/.test(model) || typeof fetchImpl !== 'function') return null;
  const timeoutMs = bounded(env.SPARK_GEMINI_TIMEOUT_MS, 30000, 100, 60000);
  const maxOutputTokens = bounded(env.SPARK_GEMINI_MAX_OUTPUT_TOKENS, 1024, 1, 2048);

  return {
    id: 'gemini', real: true, label: LABEL, supportsImages: env.SPARK_GEMINI_IMAGES === 'true',
    async *stream({ history, focus = 'general help', signal, image }) {
      const contents = (Array.isArray(history) ? history : []).slice(-20)
        .filter(m => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
        .map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content.slice(0, 16000) }] }));
      if (!contents.length || contents.at(-1).role !== 'user') throw failure();
      if (image) {
        if (env.SPARK_GEMINI_IMAGES !== 'true') throw failure();
        const normalized = normalizeSparkImage(image);
        contents.at(-1).parts.push({ inlineData: { mimeType: normalized.mime_type, data: normalized.data } });
      }
      const controller = new AbortController();
      const cancel = () => controller.abort();
      if (signal?.aborted) controller.abort();
      signal?.addEventListener('abort', cancel, { once: true });
      const timeout = setTimeout(cancel, timeoutMs);
      let reader;
      try {
        const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
          method: 'POST', redirect: 'error', signal: controller.signal,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            contents,
            systemInstruction: { parts: [{ text: `You are Spark, HOWDI's text assistant. Focus: ${String(focus).slice(0, 200)}. You cannot browse, cite verified sources, dispatch, buy, pay, or perform HOWDI actions. Do not claim to have done those actions. Do not invent verified people, availability, prices, bookings or account data. Explain uncertainty. An image is available only when supplied on this current turn; never claim to inspect a previously supplied image again from history text alone.` }] },
            generationConfig: { candidateCount: 1, maxOutputTokens },
          }),
        });
        // Never echo provider error bodies: they may contain credentials, prompts or internals.
        if (!response.ok || !/text\/event-stream/i.test(response.headers.get('content-type') || '') || !response.body) {
          await response.body?.cancel().catch(() => {});
          throw failure();
        }
        reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8', { fatal: true });
        let buffer = '', bytes = 0, output = 0, terminal = false;
        const parse = (frame) => {
          const raw = frame.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n');
          if (!raw) return '';
          if (terminal) throw failure();
          const data = JSON.parse(raw);
          if (data.error || data.promptFeedback?.blockReason) throw failure();
          const candidates = data.candidates;
          if (!Array.isArray(candidates) || candidates.length !== 1) throw failure();
          const c = candidates[0];
          if (c.index != null && c.index !== 0) throw failure();
          if (c.finishReason && !['STOP', 'MAX_TOKENS'].includes(c.finishReason)) throw failure();
          let text = '';
          for (const p of c.content?.parts || []) {
            if (p.thought === true) continue;
            if (typeof p.text !== 'string') throw failure();
            text += p.text;
          }
          output += text.length;
          if (output > MAX_OUTPUT_CHARS) throw failure();
          if (c.finishReason) terminal = true;
          return text;
        };
        while (true) {
          const { value, done } = await reader.read();
          if (done) { buffer += decoder.decode(); break; }
          bytes += value.byteLength;
          if (bytes > MAX_WIRE_BYTES) throw failure();
          buffer += decoder.decode(value, { stream: true });
          // Normalize CRLF only after a complete line has arrived (chunks can split CR/LF).
          buffer = buffer.replace(/\r\n/g, '\n');
          let i;
          while ((i = buffer.indexOf('\n\n')) !== -1) {
            const frame = buffer.slice(0, i); buffer = buffer.slice(i + 2);
            const text = parse(frame);
            if (text) yield text;
          }
        }
        if (buffer.trim()) { const text = parse(buffer.replace(/\r\n/g, '\n')); if (text) yield text; }
        if (!terminal || output === 0) throw failure();
      } catch {
        // Includes timeout, network, protocol, safety and JSON failures. No raw upstream detail escapes.
        throw failure();
      } finally {
        controller.abort();
        clearTimeout(timeout);
        signal?.removeEventListener('abort', cancel);
        if (reader) { await reader.cancel().catch(() => {}); reader.releaseLock(); }
      }
    },
  };
}

module.exports = { createGeminiProvider, GEMINI_LABEL: LABEL };
