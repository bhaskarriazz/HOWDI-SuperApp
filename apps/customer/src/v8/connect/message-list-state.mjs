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

// Fail-closed scope equality: a scope is equal only when it is a valid opaque session id AND identical to the current one.
// null, undefined, empty and malformed values never match, even when both sides are missing.
const SESSION_SCOPE_RE = /^session-[a-f0-9-]{32,36}$/;
export function sameAuthScope(requestScope, currentScope) {
  return typeof requestScope === "string" && SESSION_SCOPE_RE.test(requestScope) && requestScope === currentScope;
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
