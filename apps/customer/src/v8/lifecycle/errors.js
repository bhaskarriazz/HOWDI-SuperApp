// Pure error -> catalog mapping for Zen transports (no React). Unit-tested with a real HTTP server.
import { classifyResult, writeFailureKey } from "./machine.js";
import { messageFor } from "./messages.js";
import { getConnection } from "./connection.js";

// Lifecycle: map a thrown request error to a shared catalog key (null = nothing to say). Reads only here; see writeMessage for writes.
export function keyForError(e, { signedIn = false } = {}) {
  if (!e) return null;
  const online = getConnection().online;
  if (e.timedOut) return "timeout";
  if (!e.status && e.offlineBeforeSend) return "offline";
  return classifyResult({ ok: false, status: Number(e.status) || 0, json: { code: e.code } }, { online, signedIn });
}
// Words for a failed WRITE. A network loss mid-write is "unconfirmed" (it may have been saved), never "failed". We never replay a write.
export function writeMessage(e, { signedIn = true } = {}) {
  const status = Number(e?.status) || 0;
  if (status >= 400 && status < 500 && status !== 401 && status !== 429 && e?.message && !/^Request failed/.test(e.message)) return e.message; // the server's own, person-readable reason
  // A failure with no HTTP status after the request was sent (lost network, timeout) may still have been applied: "unconfirmed".
  // `sent:false` only when the transport proved it never attempted the request (requestAttempted === false); otherwise unconfirmed.
  const k = writeFailureKey(keyForError(e, { signedIn }), { sent: e?.requestAttempted === false ? false : true });
  return messageFor(k || "unconfirmed").text;
}
