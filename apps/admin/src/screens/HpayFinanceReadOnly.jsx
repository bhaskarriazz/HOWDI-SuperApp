import React, { useCallback, useEffect, useRef, useState } from "react";
import { call, adminSessionBoundary } from "../live.js";
import { EmptyState, IconLock, PageHead } from "../core.jsx";
import { buildHpayReadModel } from "./hpay-read-model.mjs";

const money = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value || 0));
const date = (value) => value ? new Date(value).toLocaleDateString() : "—";
const chip = (value) => <span className="chip neutral">{String(value || "UNKNOWN").replace(/_/g, " ")}</span>;

export default function HpayFinanceReadOnly() {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const request = useRef(0);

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

  useEffect(() => {
    load();
    return () => { request.current++; };
  }, [load]);

  return (
    <>
      <PageHead kicker="HPAY · FINANCE OVERSIGHT" title="Financial records">
        <button className="btn" type="button" onClick={load} disabled={loading}>Refresh</button>
      </PageHead>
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
            </>
          )}
    </>
  );
}
