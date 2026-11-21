import React from "react";
import { EmptyState, PageHead, stateView, useLive } from "../core.jsx";

const label = (value) => String(value || "unknown").replace(/_/g, " ");
function StatusList({ title, rows }) {
  const entries = Object.entries(rows || {});
  return <section className="card"><div className="pad"><div className="sectionlbl">{title}</div>
    {entries.length ? <ul className="audit plain">{entries.map(([status, total]) => <li key={status}>{label(status)} <b>{total}</b></li>)}</ul> : <EmptyState what="records" />}
  </div></section>;
}

export default function WorksOversight() {
  const state = useLive("/api/admin/v8/works/oversight");
  const result = state.kind === "ok" && !state.data?.overview ? { kind: "error" } : state;
  const blocked = stateView(result, { what: "Works preview oversight", need: "works.read" });
  const data = state.data?.overview;
  return <>
    <PageHead kicker="ADMIN · WORKS PREVIEW" title="Works oversight">
      <button className="btn" type="button" onClick={state.reload}>Refresh</button>
    </PageHead>
    <div className="card" data-testid="works-oversight-read-only" style={{ marginBottom: 14 }}><div className="pad">
      <b>Read-only preview counts</b>
      <p className="hint" style={{ marginBottom: 0 }}>This view is available only when the Works preview sandbox is enabled on a disposable preview database. It shows grouped statuses only; it does not expose people, booking details, location, budgets or payment data.</p>
    </div></div>
    {blocked || (data ? <>
      <div className="split"><StatusList title="WORK REQUESTS" rows={data.work_orders} /><StatusList title="CASES" rows={data.cases} /></div>
      <p className="hint">Production gate: <b>{data.production_gate}</b> · Money: <b>{data.money_disabled ? "disabled" : "not verified"}</b></p>
    </> : null)}
  </>;
}
