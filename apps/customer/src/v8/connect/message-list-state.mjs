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
