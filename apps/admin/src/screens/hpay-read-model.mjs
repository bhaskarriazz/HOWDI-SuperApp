const finite = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const label = (value, fallback = "-") => {
  const text = String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return text ? text.slice(0, 80) : fallback;
};

/** Project the safe aggregate endpoint into the deliberately small Admin view model. */
export function buildHpayReadModel({ overview } = {}) {
  const source = overview && typeof overview === "object" ? overview : {};
  const run = (row) => row ? {
    number: label(row.number), status: label(row.status),
    issues: Math.max(0, Math.trunc(finite(row.issues))), createdAt: row.createdAt || null,
  } : null;
  const period = (row) => ({
    number: label(row.number), start: row.start || null, end: row.end || null,
    status: label(row.status), total: finite(row.total),
  });
  const summary = source.exceptionSummary || {};
  return {
    latestRun: run(source.latestRun),
    exceptionSummary: {
      open: Math.max(0, Math.trunc(finite(summary.open))),
      acknowledged: Math.max(0, Math.trunc(finite(summary.acknowledged))),
      inReview: Math.max(0, Math.trunc(finite(summary.inReview))),
      resolved: Math.max(0, Math.trunc(finite(summary.resolved))),
      unresolvedCritical: Math.max(0, Math.trunc(finite(summary.unresolvedCritical))),
      unresolvedWarning: Math.max(0, Math.trunc(finite(summary.unresolvedWarning))),
    },
    programTotals: (Array.isArray(source.programTotals) ? source.programTotals : []).slice(0, 3).map((row) => ({
      program: label(row.program), gross: finite(row.gross), fees: finite(row.fees),
      deductions: finite(row.deductions), net: finite(row.net), paid: finite(row.paid), unpaid: finite(row.unpaid),
    })),
    recentRuns: (Array.isArray(source.recentRuns) ? source.recentRuns : []).slice(0, 12).map(run),
    periods: (Array.isArray(source.periods) ? source.periods : []).slice(0, 12).map(period),
    close: source.close ? period(source.close) : null,
  };
}
