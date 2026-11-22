"use strict";

const number = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const finiteCount = (value) => Math.max(0, Math.trunc(number(value)));
const boundedLabel = (value, max = 40) => String(value || "UNKNOWN").slice(0, max);

async function optionalAggregate(pool, sql) {
  try {
    return { available: true, rows: (await pool.query(sql)).rows || [] };
  } catch (error) {
    // Older installations or restricted runtime roles may not expose these
    // supplemental tables. Report unavailable, never a misleading zero.
    if (["42P01", "42501"].includes(error?.code)) return { available: false, rows: [] };
    throw error;
  }
}

/**
 * Safe HPay oversight projection for finance.read staff.
 * This module issues SELECT statements only and never returns database IDs,
 * account handles, actor notes, payment references, or reconciliation entity references.
 */
async function getHpayReadOnlyOverview(pool) {
  const runs = (await pool.query(`
    SELECT run_number,status,issue_count,created_at
    FROM hpay_reconciliation_runs
    ORDER BY created_at DESC,id DESC
    LIMIT 12
  `)).rows;
  const latest = runs[0] || null;

  let exceptions = { open: 0, acknowledged: 0, inReview: 0, resolved: 0, unresolvedCritical: 0, unresolvedWarning: 0 };
  if (latest) {
    const row = (await pool.query(`
      SELECT
        COUNT(*) FILTER(WHERE status='OPEN')::int AS open,
        COUNT(*) FILTER(WHERE status='ACKNOWLEDGED')::int AS acknowledged,
        COUNT(*) FILTER(WHERE status='IN_REVIEW')::int AS in_review,
        COUNT(*) FILTER(WHERE status='RESOLVED')::int AS resolved,
        COUNT(*) FILTER(WHERE severity='CRITICAL' AND status<>'RESOLVED')::int AS unresolved_critical,
        COUNT(*) FILTER(WHERE severity='WARNING' AND status<>'RESOLVED')::int AS unresolved_warning
      FROM hpay_reconciliation_issues
      WHERE run_id=(SELECT id FROM hpay_reconciliation_runs ORDER BY created_at DESC,id DESC LIMIT 1)
    `)).rows[0] || {};
    exceptions = {
      open: finiteCount(row.open), acknowledged: finiteCount(row.acknowledged), inReview: finiteCount(row.in_review),
      resolved: finiteCount(row.resolved), unresolvedCritical: finiteCount(row.unresolved_critical), unresolvedWarning: finiteCount(row.unresolved_warning),
    };
  }

  const close = (await pool.query(`
    SELECT close_number,period_start,period_end,status,total_finance_value
    FROM hpay_finance_closes
    ORDER BY CASE status WHEN 'CLOSED' THEN 1 WHEN 'APPROVED' THEN 2 WHEN 'REVIEWED' THEN 3 WHEN 'PREPARED' THEN 4 ELSE 5 END,
      period_end DESC,id DESC
    LIMIT 1
  `)).rows[0] || null;
  const periods = (await pool.query(`
    SELECT close_number,period_start,period_end,status,total_finance_value
    FROM hpay_finance_closes
    ORDER BY period_end DESC,id DESC
    LIMIT 12
  `)).rows;
  let programTotals = [];

  if (close) {
    const vendor = (await pool.query(`
      SELECT
        COALESCE(SUM(gross_amount),0)::numeric AS gross,
        COALESCE(SUM(commission_amount),0)::numeric AS fees,
        COALESCE(SUM(gateway_fee_amount+delivery_deduction_amount+tax_withholding_amount),0)::numeric AS deductions,
        COALESCE(SUM(net_payable_amount),0)::numeric AS net,
        COALESCE(SUM(net_payable_amount) FILTER(WHERE status='PAID'),0)::numeric AS paid,
        COALESCE(SUM(net_payable_amount) FILTER(WHERE status<>'PAID'),0)::numeric AS unpaid
      FROM vendor_settlements
      WHERE created_at::date BETWEEN $1::date AND $2::date
    `, [close.period_start, close.period_end])).rows[0] || {};
    const universal = (await pool.query(`
      SELECT
        hp.program_key,hp.program_name,
        COALESCE(SUM(s.gross_amount),0)::numeric AS gross,
        COALESCE(SUM(s.howdi_fee_amount),0)::numeric AS fees,
        COALESCE(SUM(s.other_deduction_amount-s.incentive_amount),0)::numeric AS deductions,
        COALESCE(SUM(s.net_payable_amount),0)::numeric AS net,
        COALESCE(SUM(s.net_payable_amount) FILTER(WHERE s.status='PAID'),0)::numeric AS paid,
        COALESCE(SUM(s.net_payable_amount) FILTER(WHERE s.status<>'PAID'),0)::numeric AS unpaid
      FROM hpay_programs hp
      LEFT JOIN hpay_universal_settlements s ON s.program_id=hp.id AND s.created_at::date BETWEEN $1::date AND $2::date
      WHERE hp.program_key IN ('worker_services','learn_earn')
      GROUP BY hp.program_key,hp.program_name
      ORDER BY hp.program_name
    `, [close.period_start, close.period_end])).rows;
    const adjustments = (await pool.query(`
      SELECT program_key,COALESCE(SUM(amount),0)::numeric AS amount
      FROM hpay_finance_adjustments
      WHERE status='POSTED' AND posted_at::date BETWEEN $1::date AND $2::date
      GROUP BY program_key
    `, [close.period_start, close.period_end])).rows;
    const adjustmentFor = (key) => number(adjustments.find((row) => row.program_key === key)?.amount);
    programTotals = [{
      program: "Vendor Commerce", gross: number(vendor.gross), fees: number(vendor.fees), deductions: number(vendor.deductions),
      net: number(vendor.net) + adjustmentFor("vendor_commerce"), paid: number(vendor.paid), unpaid: number(vendor.unpaid),
    }, ...universal.map((row) => ({
      program: String(row.program_name || row.program_key), gross: number(row.gross), fees: number(row.fees), deductions: number(row.deductions),
      net: number(row.net) + adjustmentFor(row.program_key), paid: number(row.paid), unpaid: number(row.unpaid),
    }))];
  }

  // Supplemental records are aggregate-only. Actor, account, entity, reason,
  // refund code, batch reference and payment-reference fields never leave SQL.
  const [refundResult, payoutResult, tipResult, ruleResult, ledgerResult, intentResult, walletRefundResult, transferResult, transactionResult] = await Promise.all([
    optionalAggregate(pool, `
      SELECT UPPER(status) AS status,UPPER(currency) AS currency,
        COUNT(*)::int AS records,COALESCE(SUM(amount),0)::numeric AS amount
      FROM payment_refunds
      GROUP BY UPPER(status),UPPER(currency)
      ORDER BY UPPER(status),UPPER(currency)
      LIMIT 40
    `),
    optionalAggregate(pool, `
      SELECT UPPER(status) AS status,COUNT(*)::int AS batches,
        COALESCE(SUM(settlement_count),0)::int AS settlements,
        COALESCE(SUM(gross_settlement_amount),0)::numeric AS gross,
        COALESCE(SUM(payout_amount),0)::numeric AS payout
      FROM vendor_payout_batches
      GROUP BY UPPER(status)
      ORDER BY UPPER(status)
      LIMIT 40
    `),
    optionalAggregate(pool, `
      SELECT source,status,currency,COUNT(*)::int AS records,
        COALESCE(SUM(amount),0)::numeric AS amount
      FROM (
        SELECT 'post'::text AS source,UPPER(status) AS status,UPPER(currency) AS currency,amount
        FROM howdi_connect_tips
        UNION ALL
        SELECT 'space'::text AS source,UPPER(status) AS status,UPPER(currency) AS currency,amount
        FROM howdi_connect_space_tips
      ) tips
      GROUP BY source,status,currency
      ORDER BY source,status,currency
      LIMIT 40
    `),
    optionalAggregate(pool, `
      SELECT rule_name,commission_type,commission_value,settlement_hold_days,
        payment_gateway_fee_percent,payment_gateway_fee_flat,tax_withholding_percent,
        is_active
      FROM vendor_settlement_rules
      WHERE is_default=TRUE
      ORDER BY id DESC
      LIMIT 1
    `),
    optionalAggregate(pool, `
      SELECT UPPER(direction) AS direction,UPPER(event_type) AS event_type,
        UPPER(status) AS status,UPPER(currency) AS currency,COUNT(*)::int AS records,
        COALESCE(SUM(amount),0)::numeric AS amount
      FROM howdi_hpay_ledger_v164a
      GROUP BY UPPER(direction),UPPER(event_type),UPPER(status),UPPER(currency)
      ORDER BY UPPER(direction),UPPER(event_type),UPPER(status),UPPER(currency)
      LIMIT 80
    `),
    optionalAggregate(pool, `
      SELECT UPPER(module) AS module,UPPER(payment_source) AS payment_source,
        UPPER(status) AS status,UPPER(currency) AS currency,COUNT(*)::int AS records,
        COALESCE(SUM(amount),0)::numeric AS amount
      FROM howdi_hpay_payment_intents_v164a
      GROUP BY UPPER(module),UPPER(payment_source),UPPER(status),UPPER(currency)
      ORDER BY UPPER(module),UPPER(payment_source),UPPER(status),UPPER(currency)
      LIMIT 80
    `),
    optionalAggregate(pool, `
      SELECT UPPER(status) AS status,COUNT(*)::int AS records
      FROM howdi_hpay_refunds_v164a
      GROUP BY UPPER(status)
      ORDER BY UPPER(status)
      LIMIT 40
    `),
    optionalAggregate(pool, `
      SELECT UPPER(status) AS status,UPPER(currency) AS currency,
        COUNT(*)::int AS records,COALESCE(SUM(amount),0)::numeric AS amount
      FROM howdi_hpay_transfers_v164a
      GROUP BY UPPER(status),UPPER(currency)
      ORDER BY UPPER(status),UPPER(currency)
      LIMIT 40
    `),
    optionalAggregate(pool, `
      SELECT UPPER(status) AS status,UPPER(currency) AS currency,
        COUNT(*)::int AS records,COALESCE(SUM(amount),0)::numeric AS amount
      FROM payment_transactions
      GROUP BY UPPER(status),UPPER(currency)
      ORDER BY UPPER(status),UPPER(currency)
      LIMIT 40
    `),
  ]);

  return {
    latestRun: latest ? { number: String(latest.run_number || ""), status: String(latest.status || ""), issues: finiteCount(latest.issue_count), createdAt: latest.created_at || null } : null,
    exceptionSummary: exceptions,
    recentRuns: runs.map((row) => ({ number: String(row.run_number || ""), status: String(row.status || ""), issues: finiteCount(row.issue_count), createdAt: row.created_at || null })),
    close: close ? { number: String(close.close_number || ""), start: close.period_start || null, end: close.period_end || null, status: String(close.status || ""), total: number(close.total_finance_value) } : null,
    periods: periods.map((row) => ({ number: String(row.close_number || ""), start: row.period_start || null, end: row.period_end || null, status: String(row.status || ""), total: number(row.total_finance_value) })),
    programTotals,
    operationalRecords: {
      refunds: { available: refundResult.available, byStatus: refundResult.rows.map((row) => ({ status: boundedLabel(row.status), currency: boundedLabel(row.currency, 10), records: finiteCount(row.records), amount: number(row.amount) })) },
      payoutBatches: { available: payoutResult.available, byStatus: payoutResult.rows.map((row) => ({ status: boundedLabel(row.status), batches: finiteCount(row.batches), settlements: finiteCount(row.settlements), gross: number(row.gross), payout: number(row.payout) })) },
      tips: { available: tipResult.available, byStatus: tipResult.rows.map((row) => ({ source: row.source === "space" ? "space" : "post", status: boundedLabel(row.status), currency: boundedLabel(row.currency, 10), records: finiteCount(row.records), amount: number(row.amount) })) },
      commissionRule: {
        available: ruleResult.available,
        current: ruleResult.rows[0] ? {
          name: boundedLabel(ruleResult.rows[0].rule_name, 140), type: boundedLabel(ruleResult.rows[0].commission_type, 30),
          value: number(ruleResult.rows[0].commission_value), settlementHoldDays: finiteCount(ruleResult.rows[0].settlement_hold_days),
          gatewayFeePercent: number(ruleResult.rows[0].payment_gateway_fee_percent), gatewayFeeFlat: number(ruleResult.rows[0].payment_gateway_fee_flat),
          taxWithholdingPercent: number(ruleResult.rows[0].tax_withholding_percent), active: ruleResult.rows[0].is_active === true,
        } : null,
      },
      ledger: { available: ledgerResult.available, byStatus: ledgerResult.rows.map((row) => ({ direction: boundedLabel(row.direction), eventType: boundedLabel(row.event_type), status: boundedLabel(row.status), currency: boundedLabel(row.currency, 10), records: finiteCount(row.records), amount: number(row.amount) })) },
      paymentIntents: { available: intentResult.available, byStatus: intentResult.rows.map((row) => ({ module: boundedLabel(row.module), source: boundedLabel(row.payment_source), status: boundedLabel(row.status), currency: boundedLabel(row.currency, 10), records: finiteCount(row.records), amount: number(row.amount) })) },
      walletRefunds: { available: walletRefundResult.available, byStatus: walletRefundResult.rows.map((row) => ({ status: boundedLabel(row.status), records: finiteCount(row.records) })) },
      transfers: { available: transferResult.available, byStatus: transferResult.rows.map((row) => ({ status: boundedLabel(row.status), currency: boundedLabel(row.currency, 10), records: finiteCount(row.records), amount: number(row.amount) })) },
      transactions: { available: transactionResult.available, byStatus: transactionResult.rows.map((row) => ({ status: boundedLabel(row.status), currency: boundedLabel(row.currency, 10), records: finiteCount(row.records), amount: number(row.amount) })) },
    },
  };
}

module.exports = { getHpayReadOnlyOverview };
