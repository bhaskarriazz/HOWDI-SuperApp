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
  const records = source.operationalRecords || {};
  const groupRows = (section, fields) => {
    const value = records[section] || {};
    return {
      available: value.available === true,
      rows: (Array.isArray(value.byStatus) ? value.byStatus : []).slice(0, 40).map((row) => {
        const result = {};
        for (const field of fields) {
          result[field] = ["status", "currency", "source", "direction", "eventType", "module"].includes(field)
            ? label(row[field], "UNKNOWN")
            : Math.max(0, finite(row[field]));
        }
        return result;
      }),
    };
  };
  const rule = records.commissionRule || {};
  const currentRule = rule.current && typeof rule.current === "object" ? rule.current : null;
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
    operationalRecords: {
      refunds: groupRows("refunds", ["status", "currency", "records", "amount"]),
      payoutBatches: groupRows("payoutBatches", ["status", "batches", "settlements", "gross", "payout"]),
      tips: groupRows("tips", ["source", "status", "currency", "records", "amount"]),
      ledger: groupRows("ledger", ["direction", "eventType", "status", "currency", "records", "amount"]),
      paymentIntents: groupRows("paymentIntents", ["module", "source", "status", "currency", "records", "amount"]),
      walletRefunds: groupRows("walletRefunds", ["status", "records"]),
      transfers: groupRows("transfers", ["status", "currency", "records", "amount"]),
      transactions: groupRows("transactions", ["status", "currency", "records", "amount"]),
      commissionRule: {
        available: rule.available === true,
        current: currentRule ? {
          name: label(currentRule.name), type: label(currentRule.type), value: finite(currentRule.value),
          settlementHoldDays: Math.max(0, Math.trunc(finite(currentRule.settlementHoldDays))),
          gatewayFeePercent: finite(currentRule.gatewayFeePercent), gatewayFeeFlat: finite(currentRule.gatewayFeeFlat),
          taxWithholdingPercent: finite(currentRule.taxWithholdingPercent), active: currentRule.active === true,
        } : null,
      },
    },
  };
}
