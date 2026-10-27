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

function createOpaqueSessionId() {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return `session-${cryptoApi.randomUUID()}`;
  if (typeof cryptoApi?.getRandomValues === "function") {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    return `session-${Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("")}`;
  }
  return null;
}

// The public username is used only to notice account transitions. It is never
// used as the UI scope key. The scope value is a component-local, random ID.
export function createSessionBoundary(createId = createOpaqueSessionId) {
  let previousAccount = null;
  let previousEpoch = null;
  let current = null;
  // Returns the opaque boundary for the signed-in account, or null when signed out or unknown.
  // The boundary rotates when the account changes, when the host reports an authentication
  // transition (authEpoch changes on every sign-in, sign-out or fresh authentication, even for
  // the same public username), and whenever no valid boundary exists.
  return function sessionBoundary(user, authEpoch = null) {
    const account = typeof user?.public_username === "string"
      ? user.public_username.trim().toLowerCase()
      : "";
    if (!account) {
      previousAccount = null;
      previousEpoch = null;
      current = null;
      return null;
    }
    if (account !== previousAccount || authEpoch !== previousEpoch || !current) {
      previousAccount = account;
      previousEpoch = authEpoch;
      try {
        const candidate = createId();
        current = typeof candidate === "string" && /^session-[a-f0-9-]{32,36}$/.test(candidate)
          ? candidate
          : null;
      } catch {
        current = null;
      }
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
