const MAX_PROMPT_LENGTH = 2000;
const MAX_HISTORY_MESSAGES = 40;

export function normalizeSparkFailure(error, { aborted = false } = {}) {
  const status = Number(error?.status || 0);
  const code = String(error?.code || "").toUpperCase();
  if (aborted || error?.name === "AbortError") return { kind: "cancelled", retryEligible: true };
  if (status === 401 || code === "AUTH_REQUIRED" || code === "UNAUTHENTICATED") return { kind: "auth_required", retryEligible: false };
  if (status === 403 || code === "PERMISSION_DENIED" || code === "FORBIDDEN") return { kind: "permission_denied", retryEligible: false };
  if (status === 429 || /RATE.?LIMIT/.test(code)) return { kind: "rate_limited", retryEligible: false };
  if (/QUOTA/.test(code)) return { kind: "quota_exhausted", retryEligible: false };
  if (status === 502 || status === 503 || code === "PROVIDER_UNAVAILABLE") return { kind: "provider_unavailable", retryEligible: true };
  return { kind: "provider_failure", retryEligible: true };
}

export function normalizeGatewayRequest({ prompt, conversationId, history = [] } = {}) {
  const cleanPrompt = String(prompt ?? "").trim();
  if (!cleanPrompt || cleanPrompt.length > MAX_PROMPT_LENGTH) throw new TypeError("Prompt is empty or too long");
  const safeHistory = Array.isArray(history) ? history.slice(-MAX_HISTORY_MESSAGES).flatMap((item) => {
    if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") return [];
    return [{ role: item.role, content: item.content.slice(0, MAX_PROMPT_LENGTH) }];
  }) : [];
  return { prompt: cleanPrompt, conversationId: String(conversationId || "").slice(0, 100), history: safeHistory };
}

export function classifySparkPrompt(value) {
  const prompt = String(value ?? "").trim();
  if (!prompt || prompt.length > MAX_PROMPT_LENGTH) return { kind: "invalid" };
  const match = /^(?:find|search|show|look for)\s+(?:me\s+)?(?:a\s+|the\s+)?(?:product|products|item|items|gift|gifts)\s+(.{2,})$/i.exec(prompt)
    || /^(?:shop for)\s+(.{2,})$/i.exec(prompt);
  return match ? { kind: "product_search", query: match[1].trim() } : { kind: "assistant" };
}

/**
 * Frontend injection seam. `transport.sendTurn` is supplied by an approved adapter or a test mock;
 * this module does not choose an HTTP endpoint, auth scheme, event framing, storage or provider.
 */
export function createSparkGatewayAdapter(transport) {
  if (!transport || typeof transport.sendTurn !== "function") return null;
  return Object.freeze({
    sendTurn(request, { signal, onDelta } = {}) {
      if (signal?.aborted) return Promise.reject(Object.assign(new Error("Request cancelled"), { name: "AbortError" }));
      const safeRequest = normalizeGatewayRequest(request);
      const emitDelta = (value) => { if (typeof value === "string" && value && !signal?.aborted) onDelta?.(value); };
      return transport.sendTurn(safeRequest, { signal, onDelta: emitDelta });
    },
    async cancelTurn(context = {}) {
      if (typeof transport.cancelTurn === "function") return transport.cancelTurn({ conversationId: String(context.conversationId || "").slice(0, 100) });
      return undefined;
    },
  });
}

export async function cancelSparkRequest({ controller, adapter, conversationId } = {}) {
  if (!controller) return;
  if (!controller.signal.aborted) controller.abort();
  try { await adapter?.cancelTurn?.({ conversationId }); } catch { /* the AbortSignal remains the client-side stop */ }
}

export function createSparkConversation(id, title = "New conversation", mode = "general") {
  return { id: String(id), title: String(title).slice(0, 80), mode, messages: [], updatedAt: Date.now() };
}

export function makeSparkTitle(prompt) {
  return String(prompt || "New conversation").replace(/\s+/g, " ").trim().slice(0, 48) || "New conversation";
}
