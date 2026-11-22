import React from "react";
import { EmptyState, PageHead, stateView, useLive } from "../core.jsx";

const title = (value) => String(value || "unknown").replace(/_/g, " ");
function Metrics({ rows }) {
  return <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10 }}>
    {rows.map(([label, value]) => <div className="card" key={label}><div className="pad"><div className="sectionlbl">{label}</div><div style={{ fontSize: 24, fontWeight: 700 }}>{value}</div></div></div>)}
  </div>;
}

export default function MoveOversight() {
  const state = useLive("/api/admin/v8/rides/oversight");
  const result = state.kind === "ok" && !state.data?.overview ? { kind: "error" } : state;
  const blocked = stateView(result, { what: "Move preview oversight", need: "rides.read" });
  const data = state.data?.overview;
  return <>
    <PageHead kicker="ADMIN · MOVE PREVIEW" title="Move oversight">
      <button className="btn" type="button" onClick={state.reload}>Refresh</button>
    </PageHead>
    <div className="card" data-testid="move-oversight-read-only" style={{ marginBottom: 14 }}><div className="pad">
      <b>Read-only preview totals</b>
      <p className="hint" style={{ marginBottom: 0 }}>Production transport remains closed. This view contains aggregate counts only; it does not show trips, people, precise locations, fares or payout records and cannot change pilot settings.</p>
    </div></div>
    {blocked || (data ? <>
      <Metrics rows={[["Total preview records", data.rides.total], ["Waiting", data.rides.requested], ["Accepted", data.rides.accepted], ["In trip", data.rides.in_trip], ["Completed", data.rides.completed], ["Cancelled", data.rides.cancelled], ["Expired", data.rides.expired]]} />
      <div className="split" style={{ marginTop: 14 }}>
        <section className="card"><div className="pad"><div className="sectionlbl">APPLICATIONS</div>
          {Object.keys(data.applications).length ? <ul className="audit plain">{Object.entries(data.applications).map(([status, count]) => <li key={status}>{title(status)} <b>{count}</b></li>)}</ul> : <EmptyState what="applications" />}
        </div></section>
        <section className="card"><div className="pad"><div className="sectionlbl">SUPPORT CASES</div>
          <ul className="audit plain"><li>Open <b>{data.cases.open}</b></li><li>Closed <b>{data.cases.closed}</b></li></ul>
        </div></section>
      </div>
      <section className="card" style={{ marginTop: 14 }}><div className="pad"><div className="sectionlbl">PREVIEW CLASS GATES</div>
        {data.zone_classes.length ? <div style={{ overflowX: "auto" }}><table className="tbl stackm" aria-label="Move preview class gates"><thead><tr><th>Class</th><th>Preview zone rows</th><th>Gate state</th></tr></thead><tbody>
          {data.zone_classes.map((row) => <tr key={`${row.vehicle_class}:${row.paused}`}><td data-l="Class">{row.vehicle_class}</td><td data-l="Preview zone rows">{row.total}</td><td data-l="Gate state">{row.paused ? "Paused" : "Not paused"}</td></tr>)}
        </tbody></table></div> : <EmptyState what="class gate records" />}
      </div></section>
      <p className="hint">Production gate: <b>{data.production_gate}</b> · Financial operations: <b>{data.financial_operations ? "enabled" : "off"}</b></p>
    </> : null)}
  </>;
}
