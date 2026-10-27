/**
 * Derive the approved first-Story music entry from a successful, viewer-scoped
 * story response. A failed or incomplete response must never look like empty.
 */
export function isOpaqueSessionBoundary(value) {
  return typeof value === "string" && /^session-[a-f0-9-]{32,36}$/.test(value);
}

export function getStoryMusicEntryState({ authenticated, sessionBoundary, dataScope, currentAccount, dataAccount, status, stories }) {
  if (!authenticated) return "hidden";
  if (!isOpaqueSessionBoundary(sessionBoundary)) return "boundary-unavailable";
  if (sessionBoundary !== dataScope || currentAccount !== dataAccount) return "loading";
  if (status === "loading") return "loading";
  if (status === "login") return "login";
  if (status === "denied") return "denied";
  if (status === "error") return "error";
  if (status !== "ready" || !Array.isArray(stories)) return "hidden";

  // The API contract returns an explicit boolean `mine` for each visible row.
  // Treat malformed/legacy responses as unknown, not as proof the member has none.
  if (stories.some((story) => !story || typeof story.mine !== "boolean")) return "hidden";
  return stories.some((story) => story.mine) ? "hidden" : "prompt";
}

export function isCurrentStoryRequest({ requestId, currentRequestId, requestedScope, currentScope, requestedAccount, currentAccount }) {
  return requestId === currentRequestId && requestedScope === currentScope && requestedAccount === currentAccount;
}

export function storiesForScope({ currentScope, dataScope, currentAccount, dataAccount, stories }) {
  return currentScope === dataScope && currentAccount === dataAccount && Array.isArray(stories) ? stories : [];
}
