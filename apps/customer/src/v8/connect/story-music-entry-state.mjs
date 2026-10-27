/**
 * Derive the approved first-Story music entry from a successful, viewer-scoped
 * story response. A failed or incomplete response must never look like empty.
 */
export function getStoryMusicEntryState({ authenticated, status, stories }) {
  if (!authenticated) return "hidden";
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

export function isCurrentStoryRequest({ requestId, currentRequestId, requestedScope, currentScope }) {
  return requestId === currentRequestId && requestedScope === currentScope;
}

export function storiesForScope({ currentScope, dataScope, stories }) {
  return currentScope === dataScope && Array.isArray(stories) ? stories : [];
}
