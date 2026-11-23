import React, { useCallback, useEffect, useRef, useState } from "react";
import { call, callBlob, adminSessionBoundary } from "../live.js";
import { EmptyState, IconLock, PageHead } from "../core.jsx";
import { buildHpayReadModel } from "./hpay-read-model.mjs";

const money = (value, currency = "INR") => new Intl.NumberFormat("en-IN", { style: "currency", currency: /^[A-Z]{3}$/.test(currency) ? currency : "INR", maximumFractionDigits: 2 }).format(Number(value || 0));
const date = (value) => value ? new Date(value).toLocaleDateString() : "—";
const chip = (value) => <span className="chip neutral">{String(value || "UNKNOWN").replace(/_/g, " ")}</span>;

export default function HpayFinanceReadOnly() {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const request = useRef(0);
  const [exceptions, setExceptions] = useState([]);
  const [exceptionsLoading, setExceptionsLoading] = useState(true);
  const [exceptionsError, setExceptionsError] = useState("");
  const exceptionsRequest = useRef(0);
  const [sandboxScenario, setSandboxScenario] = useState("DUPLICATE_WEBHOOK");
  const [sandboxResult, setSandboxResult] = useState(null);
  const [sandboxError, setSandboxError] = useState("");
  const [sandboxBusy, setSandboxBusy] = useState(false);
  const sandboxRequest = useRef(0);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState("");

  const exportAggregates = useCallback(async () => {
    const boundary = adminSessionBoundary();
    if (boundary == null) return;
    setExportBusy(true);
    setExportError("");
    const result = await callBlob("/api/admin/hpay/oversight/export.csv");
    if (boundary !== adminSessionBoundary()) return;
    setExportBusy(false);
    if (!result.ok) {
      setExportError(result.message || "The audited aggregate export is unavailable.");
      return;
    }
    const objectUrl = URL.createObjectURL(result.blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = `howdi-finance-aggregates-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.hidden = true;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }, []);

  const load = useCallback(async () => {
    const boundary = adminSessionBoundary();
    if (boundary == null) return;
    const requestId = ++request.current;
    setLoading(true);
    setError("");
    const result = await call("/api/admin/hpay/oversight");
    if (requestId !== request.current || boundary !== adminSessionBoundary()) return;
    if (!result.ok) {
      setError(result.kind === "denied" ? "Your staff account does not have platform finance.read access." : result.message || "Finance reporting is unavailable.");
      setSnapshot(null);
      setLoading(false);
      return;
    }
    setSnapshot(buildHpayReadModel({ overview: result.data?.overview }));
    setLoading(false);
  }, []);

  const loadExceptions = useCallback(async () => {
    const boundary = adminSessionBoundary();
    if (boundary == null) return;
    const requestId = ++exceptionsRequest.current;
    setExceptionsLoading(true);
    setExceptionsError("");
    const result = await call("/api/admin/hpay/reconciliation/exceptions?days=30&limit=50");
    if (requestId !== exceptionsRequest.current || boundary !== adminSessionBoundary()) return;
    if (!result.ok) {
      setExceptionsError(result.message || "The read-only exception review is unavailable.");
      setExceptions([]);
      setExceptionsLoading(false);
      return;
    }
    setExceptions(Array.isArray(result.data?.exceptions) ? result.data.exceptions : []);
    setExceptionsLoading(false);
  }, []);

  useEffect(() => {
    load();
    loadExceptions();
    return () => { request.current++; exceptionsRequest.current++; sandboxRequest.current++; };
  }, [load, loadExceptions]);

  const runSandbox = useCallback(async () => {
    const boundary = adminSessionBoundary();
    if (boundary == null) return;
    const requestId = ++sandboxRequest.current;
    setSandboxBusy(true);
    setSandboxError("");
    setSandboxResult(null);
    const response = await call("/api/admin/hpay/sandbox/reconciliation", {
      method: "POST",
      body: { scenario_id: sandboxScenario },
    });
    if (requestId !== sandboxRequest.current || boundary !== adminSessionBoundary()) return;
    if (!response.ok) {
      setSandboxError(response.message || "The synthetic finance rehearsal is unavailable.");
      setSandboxBusy(false);
      return;
    }
    setSandboxResult(response.data?.simulation || null);
    setSandboxBusy(false);
  }, [sandboxScenario]);

  return (
    <>
      <PageHead kicker="HPAY · FINANCE OVERSIGHT" title="Financial records">
        <div className="row">
          <button className="btn" type="button" onClick={exportAggregates} disabled={exportBusy}>{exportBusy ? "Preparing export…" : "Export aggregates CSV"}</button>
          <button className="btn" type="button" onClick={() => { load(); loadExceptions(); }} disabled={loading || exceptionsLoading}>Refresh</button>
        </div>
      </PageHead>
      {exportError && <p role="alert" className="statebody">{exportError}</p>}
      <div className="card" data-testid="hpay-read-only" style={{ marginBottom: 14 }}>
        <div className="pad row" style={{ alignItems: "flex-start", gap: 12 }}>
          <IconLock width="17" height="17" />
          <div>
            <b>Read only · Money operations disabled</b>
            <div className="hint">These are existing recorded summaries. This screen cannot create reconciliation runs, adjustments, subscriptions, refunds, or payouts.</div>
          </div>
          <span className="chip hold" style={{ marginLeft: "auto" }}>MONEY_DISABLED=true</span>
        </div>
      </div>
      <section className="card" data-testid="hpay-sandbox-rehearsal" aria-label="Synthetic HPay reconciliation rehearsal" style={{ marginBottom: 14 }}>
        <div className="pad">
          <div className="sectionlbl">FINANCE SANDBOX · FIXED SYNTHETIC SCENARIOS</div>
          <p className="hint">This rehearsal does not read transaction records or call a provider. It creates no financial entries. The only persisted record is the privacy-safe Admin audit event for the chosen preset.</p>
          <div className="row" style={{ alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <label className="dim" htmlFor="hpay-sandbox-scenario">Scenario</label>
            <select id="hpay-sandbox-scenario" className="input" value={sandboxScenario} onChange={(event) => setSandboxScenario(event.target.value)} disabled={sandboxBusy}>
              <option value="DUPLICATE_WEBHOOK">Duplicate provider event</option>
              <option value="OUT_OF_ORDER_CALLBACK">Out-of-order callback</option>
              <option value="REFUND_SETTLEMENT_RACE">Refund and settlement race</option>
              <option value="LEDGER_TOTAL_MISMATCH">Provider/ledger total mismatch</option>
              <option value="PAYOUT_DUAL_CONTROL">Payout approval separation</option>
              <option value="COMMISSION_RULE_REVIEW">Commission rule review (test only)</option>
              <option value="REFUND_REPLAY">Duplicate refund request</option>
              <option value="DISPUTE_REFUND_REVIEW">Q-011 dispute and refund review (test only)</option>
              <option value="RESERVATION_REVERSAL_REVIEW">Q-011 reservation and reversal review (test only)</option>
              <option value="SUBSCRIPTION_ORG_ISOLATION">Subscription and organisation access separation</option>
              <option value="SUBSCRIPTION_LIFECYCLE">Q-011 subscription lifecycle (test only)</option>
              <option value="BOOST_BUDGET_CAP">Boost creative lifecycle (test only)</option>
              <option value="TIP_DISPUTE_REVIEW">Creator tip dispute lifecycle (test only)</option>
              <option value="LEDGER_CONSERVATION">Ledger conservation and replay controls</option>
              <option value="FINANCIAL_CONTROL_SUITE">Run all synthetic finance controls</option>
            </select>
            <button className="btn" type="button" onClick={runSandbox} disabled={sandboxBusy}>
              {sandboxBusy ? "Running synthetic case…" : "Run dry rehearsal"}
            </button>
          </div>
          {sandboxError && <p className="statebody" role="alert">{sandboxError}</p>}
          {sandboxResult && <div className="card" role="status" style={{ marginTop: 12 }}>
            <div className="pad">
              <div className="sectionlbl">{sandboxResult.title} · {sandboxResult.evidenceType}</div>
              <p>{sandboxResult.summary}</p>
              <div className="checkline plainw"><span>Expected control</span><b>{sandboxResult.control}</b></div>
              <ul aria-label="Synthetic scenario metrics">
                {Object.entries(sandboxResult.metrics || {}).map(([key, value]) => <li key={key}>{key.replace(/([A-Z])/g, " $1")}: <b>{String(value)}</b></li>)}
              </ul>
              {Array.isArray(sandboxResult.checks) && <ul aria-label="Synthetic finance control results">
                {sandboxResult.checks.map((item) => <li key={item.id}><b>{item.status}</b> · {item.id.replace(/-/g, " ")} — {item.detail}</li>)}
              </ul>}
              <p className="hint" style={{ marginBottom: 0 }}>Illustrative preset only. It is not live reconciliation evidence; no provider was called and no financial records were written.</p>
            </div>
          </div>}
        </div>
      </section>
      {error ? <div className="card stategrid" role="alert"><div><div className="statetitle">Finance data unavailable</div><div className="statebody">{error}</div></div></div>
        : loading ? <div className="card stategrid" role="status"><div><div className="spinner" style={{ margin: "0 auto" }} /><div className="statetitle">Loading finance records…</div></div></div>
          : !snapshot ? <EmptyState what="finance records" hint="No finance data is available." /> : (
            <>
              <section aria-label="Finance control summary" className="cardsgrid">
                {[
                  ["Open exceptions", snapshot.exceptionSummary.open],
                  ["Critical unresolved", snapshot.exceptionSummary.unresolvedCritical],
                  ["Warnings unresolved", snapshot.exceptionSummary.unresolvedWarning],
                  ["Latest reconciliation", snapshot.latestRun?.status || "No run"],
                ].map(([title, value]) => <div className="card stat" key={title}><div className="l">{title}</div><div className="v">{value}</div></div>)}
              </section>

              <div className="split" style={{ marginTop: 14 }}>
                <section className="card" aria-label="Latest reconciliation">
                  <div className="pad">
                    <div className="sectionlbl">LATEST RECONCILIATION</div>
                    {snapshot.latestRun ? <>
                      <div className="checkline plainw"><span>Run</span><b>{snapshot.latestRun.number}</b></div>
                      <div className="checkline plainw"><span>Status</span>{chip(snapshot.latestRun.status)}</div>
                      <div className="checkline plainw"><span>Recorded issues</span><b>{snapshot.latestRun.issues}</b></div>
                      <div className="checkline plainw"><span>Created</span><span>{date(snapshot.latestRun.createdAt)}</span></div>
                    </> : <p className="hint">No reconciliation run has been recorded.</p>}
                  </div>
                </section>
                <section className="card" aria-label="Current finance close">
                  <div className="pad">
                    <div className="sectionlbl">LATEST FINANCE CLOSE</div>
                    {snapshot.close ? <>
                      <div className="checkline plainw"><span>Close</span><b>{snapshot.close.number}</b></div>
                      <div className="checkline plainw"><span>Period</span><span>{date(snapshot.close.start)} – {date(snapshot.close.end)}</span></div>
                      <div className="checkline plainw"><span>Status</span>{chip(snapshot.close.status)}</div>
                      <div className="checkline plainw"><span>Recorded total</span><b>{money(snapshot.close.total)}</b></div>
                    </> : <p className="hint">No finance close has been recorded.</p>}
                  </div>
                </section>
              </div>

              <section className="card" style={{ marginTop: 14 }}>
                <div className="pad">
                  <div className="sectionlbl">PROGRAM TOTALS · LATEST CLOSED PERIOD</div>
                  {snapshot.programTotals.length ? <div style={{ overflowX: "auto" }}><table className="tbl" aria-label="HPay program totals">
                    <thead><tr><th>Program</th><th>Gross</th><th>Fees</th><th>Deductions</th><th>Net</th><th>Paid</th><th>Unpaid</th></tr></thead>
                    <tbody>{snapshot.programTotals.map((row) => <tr key={row.program}><td><b>{row.program}</b></td><td>{money(row.gross)}</td><td>{money(row.fees)}</td><td>{money(row.deductions)}</td><td>{money(row.net)}</td><td>{money(row.paid)}</td><td>{money(row.unpaid)}</td></tr>)}</tbody>
                  </table></div> : <p className="hint">No closed-period program totals are available.</p>}
                </div>
              </section>

              <section className="card" style={{ marginTop: 14 }} aria-label="Recorded financial operations">
                <div className="pad">
                  <div className="sectionlbl">RECORDED FINANCIAL OPERATIONS</div>
                  <p className="hint">Aggregate records only. This view does not create, approve, reconcile, refund, or pay anything.</p>
                  <div style={{ marginBottom: 18 }}>
                    <b>HPay ledger entries</b>
                    {!snapshot.operationalRecords.ledger.available ? <p className="hint">Not available to this runtime role.</p>
                      : snapshot.operationalRecords.ledger.rows.length ? <div style={{ overflowX: "auto" }}><table className="tbl" aria-label="HPay ledger aggregates"><thead><tr><th>Direction</th><th>Event</th><th>Status</th><th>Currency</th><th>Entries</th><th>Recorded total</th></tr></thead><tbody>
                        {snapshot.operationalRecords.ledger.rows.map((row, index) => <tr key={`${row.direction}:${row.eventType}:${row.status}:${row.currency}:${index}`}><td>{chip(row.direction)}</td><td>{row.eventType}</td><td>{chip(row.status)}</td><td>{row.currency}</td><td>{row.records}</td><td>{money(row.amount, row.currency)}</td></tr>)}
                      </tbody></table></div> : <p className="hint">No HPay ledger entries are available.</p>}
                  </div>
                  <div style={{ marginBottom: 18 }}>
                    <b>Payment intents</b>
                    {!snapshot.operationalRecords.paymentIntents.available ? <p className="hint">Not available to this runtime role.</p>
                      : snapshot.operationalRecords.paymentIntents.rows.length ? <div style={{ overflowX: "auto" }}><table className="tbl" aria-label="Payment intent aggregates"><thead><tr><th>Module</th><th>Source</th><th>Status</th><th>Currency</th><th>Intents</th><th>Recorded total</th></tr></thead><tbody>
                        {snapshot.operationalRecords.paymentIntents.rows.map((row, index) => <tr key={`${row.module}:${row.source}:${row.status}:${row.currency}:${index}`}><td>{row.module}</td><td>{chip(row.source)}</td><td>{chip(row.status)}</td><td>{row.currency}</td><td>{row.records}</td><td>{money(row.amount, row.currency)}</td></tr>)}
                      </tbody></table></div> : <p className="hint">No payment intents are available.</p>}
                  </div>
                  <div className="split" style={{ marginBottom: 18 }}>
                    <div><b>Commerce payment transactions</b>
                      {!snapshot.operationalRecords.transactions.available ? <p className="hint">Not available to this runtime role.</p>
                        : snapshot.operationalRecords.transactions.rows.length ? <div style={{ overflowX: "auto" }}><table className="tbl" aria-label="Commerce payment transaction aggregates"><thead><tr><th>Status</th><th>Currency</th><th>Transactions</th><th>Recorded total</th></tr></thead><tbody>
                          {snapshot.operationalRecords.transactions.rows.map((row, index) => <tr key={`${row.status}:${row.currency}:${index}`}><td>{chip(row.status)}</td><td>{row.currency}</td><td>{row.records}</td><td>{money(row.amount, row.currency)}</td></tr>)}
                        </tbody></table></div> : <p className="hint">No commerce payment transactions are available.</p>}
                    </div>
                    <div><b>HPay refund records</b>
                      {!snapshot.operationalRecords.walletRefunds.available ? <p className="hint">Not available to this runtime role.</p>
                        : snapshot.operationalRecords.walletRefunds.rows.length ? <div style={{ overflowX: "auto" }}><table className="tbl" aria-label="HPay refund record counts"><thead><tr><th>Status</th><th>Records</th></tr></thead><tbody>
                          {snapshot.operationalRecords.walletRefunds.rows.map((row, index) => <tr key={`${row.status}:${index}`}><td>{chip(row.status)}</td><td>{row.records}</td></tr>)}
                        </tbody></table></div> : <p className="hint">No HPay refund records are available.</p>}
                    </div>
                    <div><b>Wallet transfers</b>
                      {!snapshot.operationalRecords.transfers.available ? <p className="hint">Not available to this runtime role.</p>
                        : snapshot.operationalRecords.transfers.rows.length ? <div style={{ overflowX: "auto" }}><table className="tbl" aria-label="Wallet transfer aggregates"><thead><tr><th>Status</th><th>Currency</th><th>Transfers</th><th>Recorded total</th></tr></thead><tbody>
                          {snapshot.operationalRecords.transfers.rows.map((row, index) => <tr key={`${row.status}:${row.currency}:${index}`}><td>{chip(row.status)}</td><td>{row.currency}</td><td>{row.records}</td><td>{money(row.amount, row.currency)}</td></tr>)}
                        </tbody></table></div> : <p className="hint">No wallet transfers are available.</p>}
                    </div>
                  </div>
                  <div className="split">
                    <div>
                      <b>Refund records</b>
                      {!snapshot.operationalRecords.refunds.available ? <p className="hint">Not available to this runtime role.</p>
                        : snapshot.operationalRecords.refunds.rows.length ? <div style={{ overflowX: "auto" }}><table className="tbl" aria-label="Refund record aggregates"><thead><tr><th>Status</th><th>Currency</th><th>Records</th><th>Recorded amount</th></tr></thead><tbody>
                          {snapshot.operationalRecords.refunds.rows.map((row, index) => <tr key={`${row.status}:${row.currency}:${index}`}><td>{chip(row.status)}</td><td>{row.currency}</td><td>{row.records}</td><td>{money(row.amount, row.currency)}</td></tr>)}
                        </tbody></table></div> : <p className="hint">No refund records are available.</p>}
                    </div>
                    <div>
                      <b>Payout batch records</b>
                      {!snapshot.operationalRecords.payoutBatches.available ? <p className="hint">Not available to this runtime role.</p>
                        : snapshot.operationalRecords.payoutBatches.rows.length ? <div style={{ overflowX: "auto" }}><table className="tbl" aria-label="Payout batch aggregates"><thead><tr><th>Status</th><th>Batches</th><th>Settlements</th><th>Recorded payout</th></tr></thead><tbody>
                          {snapshot.operationalRecords.payoutBatches.rows.map((row, index) => <tr key={`${row.status}:${index}`}><td>{chip(row.status)}</td><td>{row.batches}</td><td>{row.settlements}</td><td>{money(row.payout)}</td></tr>)}
                        </tbody></table></div> : <p className="hint">No payout batches are available.</p>}
                    </div>
                  </div>
                  <div style={{ marginTop: 16 }}>
                    <b>Creator tips</b>
                    {!snapshot.operationalRecords.tips.available ? <p className="hint">Not available to this runtime role.</p>
                      : snapshot.operationalRecords.tips.rows.length ? <div style={{ overflowX: "auto" }}><table className="tbl" aria-label="Creator tip aggregates"><thead><tr><th>Source</th><th>Status</th><th>Currency</th><th>Records</th><th>Recorded amount</th></tr></thead><tbody>
                        {snapshot.operationalRecords.tips.rows.map((row, index) => <tr key={`${row.source}:${row.status}:${row.currency}:${index}`}><td>{row.source === "space" ? "Spaces" : "Posts"}</td><td>{chip(row.status)}</td><td>{row.currency}</td><td>{row.records}</td><td>{money(row.amount, row.currency)}</td></tr>)}
                      </tbody></table></div> : <p className="hint">No tip records are available.</p>}
                  </div>
                </div>
              </section>

              <section className="card" style={{ marginTop: 14 }} aria-label="Commission rule">
                <div className="pad">
                  <div className="sectionlbl">DEFAULT COMMISSION RULE · READ ONLY</div>
                  {!snapshot.operationalRecords.commissionRule.available ? <p className="hint">Commission configuration is not available to this runtime role.</p>
                    : snapshot.operationalRecords.commissionRule.current ? <>
                      <div className="checkline plainw"><span>Rule</span><b>{snapshot.operationalRecords.commissionRule.current.name}</b></div>
                      <div className="checkline plainw"><span>Commission</span><b>{snapshot.operationalRecords.commissionRule.current.type} · {snapshot.operationalRecords.commissionRule.current.value}</b></div>
                      <div className="checkline plainw"><span>Settlement hold</span><b>{snapshot.operationalRecords.commissionRule.current.settlementHoldDays} days</b></div>
                      <div className="checkline plainw"><span>Gateway fees / tax withholding</span><b>{snapshot.operationalRecords.commissionRule.current.gatewayFeePercent}% + {money(snapshot.operationalRecords.commissionRule.current.gatewayFeeFlat)} · {snapshot.operationalRecords.commissionRule.current.taxWithholdingPercent}%</b></div>
                      <div className="checkline plainw"><span>Active</span>{chip(snapshot.operationalRecords.commissionRule.current.active ? "ACTIVE" : "INACTIVE")}</div>
                    </> : <p className="hint">No default commission rule is recorded.</p>}
                </div>
              </section>

              <div className="split" style={{ marginTop: 14 }}>
                <section className="card"><div className="pad">
                  <div className="sectionlbl">RECENT RECONCILIATIONS</div>
                  {snapshot.recentRuns.length ? <div style={{ overflowX: "auto" }}><table className="tbl" aria-label="Recent reconciliation runs"><thead><tr><th>Run</th><th>Status</th><th>Issues</th><th>Date</th></tr></thead><tbody>
                    {snapshot.recentRuns.map((row, index) => <tr key={`${row.number}:${index}`}><td>{row.number}</td><td>{chip(row.status)}</td><td>{row.issues}</td><td>{date(row.createdAt)}</td></tr>)}
                  </tbody></table></div> : <p className="hint">No reconciliation history is available.</p>}
                </div></section>
                <section className="card"><div className="pad">
                  <div className="sectionlbl">EXCEPTION STATUS</div>
                  <div className="checkline plainw"><span>Open</span><b>{snapshot.exceptionSummary.open}</b></div>
                  <div className="checkline plainw"><span>Acknowledged</span><b>{snapshot.exceptionSummary.acknowledged}</b></div>
                  <div className="checkline plainw"><span>In review</span><b>{snapshot.exceptionSummary.inReview}</b></div>
                  <div className="checkline plainw"><span>Resolved</span><b>{snapshot.exceptionSummary.resolved}</b></div>
                  <p className="hint" style={{ marginBottom: 0 }}>Entity references, account identifiers, resolution notes, and payment details are omitted from this summary.</p>
                </div></section>
              </div>
              <section className="card" style={{ marginTop: 14 }} aria-label="Read-only reconciliation exception review" data-testid="hpay-exception-review">
                <div className="pad">
                  <div className="sectionlbl">EXCEPTION REVIEW · READ ONLY</div>
                  <p className="hint">Status and category only. Account, payment, entity-reference, amount and resolution-note fields are not exposed. This screen cannot change exception state.</p>
                  {exceptionsError ? <p className="statebody" role="alert">{exceptionsError}</p>
                    : exceptionsLoading ? <p className="hint" role="status">Loading exception review…</p>
                      : exceptions.length ? <div style={{ overflowX: "auto" }}><table className="tbl" aria-label="Read-only HPay reconciliation exceptions">
                        <thead><tr><th>Run</th><th>Program</th><th>Issue type</th><th>Severity</th><th>Status</th><th>Recorded</th></tr></thead>
                        <tbody>{exceptions.map((item, index) => <tr key={`${item.run}:${item.issue_type}:${index}`}>
                          <td>{item.run}</td><td>{item.program}</td><td>{item.issue_type}</td><td>{chip(item.severity)}</td><td>{chip(item.status)}</td><td>{date(item.created_at)}</td>
                        </tr>)}</tbody>
                      </table></div> : <p className="hint">No reconciliation exceptions are available in the last 30 days.</p>}
                </div>
              </section>
            </>
          )}
    </>
  );
}
