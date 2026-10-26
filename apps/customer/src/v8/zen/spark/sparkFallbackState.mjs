const COPY = Object.freeze({
  provider_unavailable: { title: "Spark is unavailable", message: "Spark couldn't connect to its response service. Your prompt is still here." },
  provider_failure: { title: "Spark couldn't finish", message: "The response service returned an error. Your prompt is still here." },
  rate_limited: { title: "Please wait before trying again", message: "Spark has reached its current request limit. Your prompt is still here." },
  interrupted: { title: "Response interrupted", message: "The response was interrupted. Your prompt is still here." },
  cancelled: { title: "Response cancelled", message: "The response was cancelled. Your prompt is still here." },
  partial: { title: "Response incomplete", message: "Only part of the response arrived. Your prompt remains available while you review it." },
  auth_required: { title: "Sign in to continue", message: "Spark needs your authenticated session before it can answer. Your prompt is still here." },
  permission_denied: { title: "Spark is not available for this session", message: "This session does not have permission to use this Spark service. Your prompt is still here." },
  quota_exhausted: { title: "Spark limit reached", message: "No more requests are available right now. Your prompt is still here." },
});

export function failureCopy(kind) {
  return COPY[kind] || COPY.provider_failure;
}

export function classifySparkPrompt(value) {
  const prompt = String(value ?? "").trim();
  if (!prompt || prompt.length > 2000) return { kind: "invalid" };
  const match = /^(?:find|search|show|look for)\s+(?:me\s+)?(?:a\s+|the\s+)?(?:product|products|item|items|gift|gifts)\s+(.{2,})$/i.exec(prompt)
    || /^(?:shop for)\s+(.{2,})$/i.exec(prompt);
  return match ? { kind: "product_search", query: match[1].trim() } : { kind: "assistant_unavailable" };
}

/** Creates one instance-scoped retry action and blocks overlapping activations. */
export function createRetryHandler({ allowed = false, onRetry, onPendingChange = () => {}, lock = { busy: false } } = {}) {
  return async function retry() {
    if (!allowed || typeof onRetry !== "function" || lock.busy) return false;
    lock.busy = true;
    onPendingChange(true);
    try {
      await onRetry();
      return true;
    } finally {
      lock.busy = false;
      onPendingChange(false);
    }
  };
}
