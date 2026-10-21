// Spark chat client logic (pure). Talks to the authenticated Spark Gateway (/api/v8/spark/*) — mock provider only in Phase 1.
export const BASE = "/api/v8/spark";
// Incremental SSE parser: feed text, get complete events and the unparsed rest.
export function parseSSE(buf) {
  const events = []; let rest = String(buf);
  for (let i; (i = rest.indexOf("\n\n")) >= 0;) {
    const blk = rest.slice(0, i); rest = rest.slice(i + 2);
    const name = (blk.match(/^event: (.*)$/m) || [])[1]; const raw = (blk.match(/^data: (.*)$/m) || [])[1];
    if (!name) continue; let data = null; try { data = JSON.parse(raw); } catch { data = null; }
    events.push({ name, data });
  }
  return { events, rest };
}
export const errorText = (code, status) => ({
  QUOTA_EXHAUSTED: "You’ve used today’s Spark test messages. Try again tomorrow.",
  PROVIDER_UNAVAILABLE: "Real AI isn’t enabled yet, so Spark can’t answer. Nothing was sent or charged.",
  PROVIDER_FAILED: "Spark couldn’t finish this answer. What arrived is kept — you can ask again.",
  BUSY: "Spark is still answering your last message.",
  TEXT_TOO_LONG: "That message is too long. Keep it under 2,000 characters.",
  TEXT_REQUIRED: "Type a message first.",
  CONVERSATION_FULL: "This chat is full. Start a new one.",
  SIGN_IN_REQUIRED: "Sign in to use Spark.",
})[code] || (status === 401 ? "Sign in to use Spark." : status === 429 ? "Too many requests. Wait a moment." : "Spark didn’t respond. Nothing was lost — try again.");
// Sends one message and streams the answer. onEvent receives {name,data}. Resolves when the stream ends; rejects with {code,status}.
export async function streamMessage({ apiBase, headers, fetchImpl, code, text, signal, onEvent }) {
  const f = fetchImpl || ((...a) => fetch(...a));
  const r = await f(`${apiBase}${BASE}/conversations/${code}/messages`, { method: "POST", signal, headers: { "Content-Type": "application/json", ...(headers || {}) }, body: JSON.stringify({ text, stream: true }) });
  if (!/event-stream/.test(r.headers.get("content-type") || "")) { let j = null; try { j = await r.json(); } catch { j = null; } throw Object.assign(new Error(j?.message || "Request failed"), { code: j?.code, status: r.status }); }
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "";
  for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); const p = parseSSE(buf); buf = p.rest; p.events.forEach(onEvent); }
}
