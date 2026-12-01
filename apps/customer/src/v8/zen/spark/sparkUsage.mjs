// Presentation helpers for the existing authenticated Spark status contract.
// The runtime quota is message-based. Weighted credits are not part of this API.

const count = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;

export function normalizeSparkQuota(value) {
  if (!value || typeof value !== "object") return null;
  const dailyLimit = count(value.daily_limit);
  const used = count(value.used);
  const remaining = count(value.remaining);
  const resetMs = typeof value.resets_at === "string" ? Date.parse(value.resets_at) : NaN;
  if (dailyLimit === null || dailyLimit < 1 || used === null || remaining === null ||
      remaining > dailyLimit || remaining !== Math.max(0, dailyLimit - used) || !Number.isFinite(resetMs)) return null;
  return {
    unit: "messages",
    dailyLimit,
    used,
    remaining,
    resetAt: new Date(resetMs).toISOString(),
    usedPercent: Math.max(0, Math.min(100, Math.round((used / dailyLimit) * 100))),
  };
}

export function normalizeSparkStatus(payload) {
  if (!payload || typeof payload !== "object" || payload.status !== "success") return null;
  const available = payload.available === true;
  let engine = { mode: "unconfirmed", label: "Spark engine could not be confirmed" };
  if (payload.available === false) engine = { mode: "unavailable", label: "Spark provider unavailable" };
  else if (available && payload.real_ai === false && payload.mock === true) {
    engine = { mode: "mock", label: "HOWDI Built-In · Mock provider (test output)" };
  } else if (available && payload.real_ai === true && payload.mock === false) {
    const provider = String(payload.provider || "").toLowerCase();
    engine = {
      mode: "server-provider",
      label: provider === "gemini" ? "Server-managed provider · Gemini" : "Server-managed AI provider",
    };
  }
  return { engine, quota: normalizeSparkQuota(payload.quota) };
}

export function formatSparkReset(resetAt, timeZone = "Asia/Kolkata") {
  const ms = typeof resetAt === "string" ? Date.parse(resetAt) : NaN;
  if (!Number.isFinite(ms)) return "Reset time unavailable";
  try {
    const formatted = new Intl.DateTimeFormat("en-IN", {
      timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(ms));
    return `${formatted} ${timeZone === "Asia/Kolkata" ? "IST" : timeZone}`;
  } catch {
    return "Reset time unavailable";
  }
}

const safeTokenCount = (value) => count(value);
const safeText = (value) => typeof value === "string" && value.trim() ? value.trim().slice(0, 80) : null;

/**
 * Normalize an already-authorized provider-neutral presentation model.
 * This is not an API DTO: the current backend has no token-usage endpoint.
 * Counts must be explicitly reported; totals are never calculated from input/output.
 */
export function normalizeTokenUsageReport(report) {
  if (!report || report.available !== true) return null;
  const normalizeGroup = (group) => {
    if (!group || typeof group !== "object") return null;
    return {
      input: safeTokenCount(group.input),
      output: safeTokenCount(group.output),
      totalReported: safeTokenCount(group.totalReported),
    };
  };
  const session = normalizeGroup(report.session);
  const monthly = normalizeGroup(report.monthly);
  if (!session && !monthly) return null;
  return {
    session,
    monthly,
    provider: safeText(report.provider),
    model: safeText(report.model),
    periodStart: safeText(report.periodStart),
    periodEnd: safeText(report.periodEnd),
    serverEnforcement: typeof report.serverEnforcement === "boolean" ? report.serverEnforcement : null,
  };
}

export function tokenThresholdState(totalReported, threshold) {
  const total = safeTokenCount(totalReported);
  const limit = typeof threshold === "string" && threshold.trim() ? Number(threshold) : threshold;
  if (total === null || !Number.isSafeInteger(limit) || limit < 1) return "unavailable";
  return total >= limit ? "reached" : total >= Math.ceil(limit * 0.8) ? "warning" : "below";
}

export function formatTokenCount(value) {
  const valid = safeTokenCount(value);
  return valid === null ? "Usage unavailable" : valid.toLocaleString("en-IN");
}
