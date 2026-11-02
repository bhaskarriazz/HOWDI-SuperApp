// X07 (blocked) / X11 (report) client for backend/customer-safety.cjs. Identity is the bearer session; nothing here sends a user id,
// and other people are addressed only by public @username.
import { describeError } from "../spark/bridge/bridgeClient.mjs";
export { describeError };
export const REPORT_REASONS = Object.freeze([["Scam or fake", "SCAM"], ["Harassment or hate", "HARASSMENT"], ["Unsafe or illegal", "UNSAFE"], ["Wrong or misleading", "MISLEADING"], ["Something else", "OTHER"]]);
export const reasonCode = (label) => (REPORT_REASONS.find((r) => r[0] === label) || [])[1] || null;
export const cleanHandle = (v) => String(v == null ? "" : v).trim().replace(/^@/, "");
export const validHandle = (v) => /^[A-Za-z0-9_.]{2,30}$/.test(cleanHandle(v));

export const safetyApi = (api) => ({
  blocks: () => api("/api/v8/safety/blocks"),
  block: (username) => api("/api/v8/safety/blocks", { method: "POST", body: { username: cleanHandle(username) } }),
  unblock: (username) => api(`/api/v8/safety/blocks/${encodeURIComponent(cleanHandle(username))}`, { method: "DELETE" }),
  report: ({ username, reasonLabel, details, alsoBlock }) => {
    const reason = reasonCode(reasonLabel);
    if (!reason || !validHandle(username)) return Promise.reject(Object.assign(new Error("Choose what is wrong."), { status: 400 }));
    return api("/api/v8/safety/reports", { method: "POST", body: { username: cleanHandle(username), reason, details: String(details || "").slice(0, 500), also_block: alsoBlock === true } });
  },
});
