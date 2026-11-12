// Shop/Learn-owned adapter for the existing live ZenHost contract. No credentials are copied.
// A retained origin must be current before the host is allowed to obtain live headers.
const reads = new Set(["GET", "HEAD", "OPTIONS"]);
export function moduleSessionKey(ctx) {
  return `${ctx?.sessionBoundary || ctx?.authPhase || "unknown"}:${ctx?.authEpoch ?? "unknown"}`;
}
function current(ctx, read) {
  try {
    if (ctx.user) return Boolean(ctx.sessionBoundary && ctx.isLiveInstance?.() && ctx.isCurrentBoundary?.(ctx.sessionBoundary));
    return Boolean(read && ctx.isLiveGuest?.());
  } catch { return false; }
}
export const moduleSessionReady = (ctx) => current(ctx, true);
function changed(dispatched, read) {
  return Object.assign(new Error("Your session changed. Open this screen again before continuing."), {
    code: "SESSION_CHANGED", status: 401, requestAttempted: dispatched, sent: dispatched && !read,
  });
}
export function sessionRequests(ctx, { readOnlyPosts = [] } = {}) {
  return { ...ctx, api: async (path, options = {}) => {
    const method = String(options.method || "GET").toUpperCase();
    const read = reads.has(method) || (method === "POST" && readOnlyPosts.includes(path));
    if (!current(ctx, read)) throw changed(false, read);
    if (typeof ctx.api !== "function") throw Object.assign(new Error("This feature is unavailable. Nothing was sent."), { code: "API_UNAVAILABLE", status: 503, requestAttempted: false, sent: false });
    try {
      const value = await ctx.api(path, options);
      if (!current(ctx, read)) throw changed(true, read);
      return value;
    } catch (error) {
      if (!current(ctx, read)) throw changed(true, read);
      throw error;
    }
  } };
}
