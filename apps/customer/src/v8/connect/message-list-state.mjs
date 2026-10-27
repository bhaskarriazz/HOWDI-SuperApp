export function peopleSearchView({ query = "", status = "idle", results = [], errorStatus = 0 } = {}) {
  const term = String(query).trim().replace(/^@/, "");
  if (term.length < 2) return "idle";
  if (status === "loading") return "loading";
  if (status === "error") {
    if (errorStatus === 401) return "sign-in-required";
    if (errorStatus === 403) return "permission-denied";
    return "error";
  }
  if (status === "success") return results.length ? "results" : "empty";
  return "loading";
}

export function sameAuthScope(requestScope, currentScope) {
  return requestScope === currentScope;
}

export function visibleForSession(value, valueScope, currentScope, emptyValue) {
  return sameAuthScope(valueScope, currentScope) ? value : emptyValue;
}

export function isCurrentRequest(requestId, latestRequestId, requestScope, currentScope) {
  return requestId === latestRequestId && sameAuthScope(requestScope, currentScope);
}

export function canSearchPeople(user, normalizedTerm) {
  return Boolean(user) && String(normalizedTerm || "").trim().length >= 2;
}

const BEARER = /^Bearer\s+(\S+)\s*$/i;
function tokenDigest(token) {
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < token.length; i += 1) {
    const code = token.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x01000193) >>> 0;
  }
  return `${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}`;
}

// Produces a local-only session boundary. The bearer credential is neither
// returned nor stored in UI state; a generation change also separates repeated
// credentials observed across sign-out/sign-in.
export function createSessionBoundary(getAuthHeaders) {
  let previousDigest;
  let generation = 0;
  let current = null;
  return function sessionBoundary() {
    let headers;
    try { headers = typeof getAuthHeaders === "function" ? getAuthHeaders() : getAuthHeaders; }
    catch { headers = null; }
    const authorization = headers && typeof headers === "object"
      ? (headers.Authorization ?? headers.authorization)
      : null;
    const match = typeof authorization === "string" ? authorization.match(BEARER) : null;
    const digest = match && match[1].length >= 16 ? tokenDigest(match[1]) : null;
    if (digest !== previousDigest) {
      generation += 1;
      previousDigest = digest;
      current = digest ? `session-${generation}-${digest}` : null;
    }
    return current;
  };
}

export function conversationListView({ loaded = false, hasResults = false, hasError = false } = {}) {
  if (!loaded) return "loading";
  if (hasError && !hasResults) return "error";
  if (!hasResults) return "empty";
  return "results";
}

export function peopleSearchErrorText(status, message = "") {
  if (status === 401) return "Sign in to search people.";
  if (status === 403) return "People search isn’t available for this account.";
  return String(message || "").trim() || "People couldn’t be loaded. Try again.";
}

export function listErrorText(status, message = "") {
  if (status === 401) return "Sign in to view your conversations.";
  if (status === 403) return "You don’t have permission to view these conversations.";
  return String(message || "").trim() || "Chats couldn’t load. Try again.";
}
