import React, { useState } from "react";
import { EmptyState, ErrorState, Loading, PageHead, useLive } from "../core.jsx";

const PAGE_SIZE = 50;
const dateLabel = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
};
const label = (value) => String(value || "—").replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

export default function AuditActivity() {
  const [offset, setOffset] = useState(0);
  const state = useLive(`/api/admin/security/activity?limit=${PAGE_SIZE}&offset=${offset}`);
  return <>
    <PageHead kicker="ADMIN · SECURITY" title="Audit & Security Activity" />
    <p className="hint">Platform-level staff activity only. Tenant-scoped records, raw metadata, IP addresses, session tokens and database identifiers are excluded.</p>
    {state.kind === "loading" && <Loading what="security activity" />}
    {(state.kind === "error" || state.kind === "unavailable") && <ErrorState what="security activity" message={state.message} />}
    {state.kind === "ok" && <>
      <p className="hint" aria-live="polite">{state.data.count} visible events · showing {state.data.events.length} · platform scope</p>
      {!state.data.events.length ? <EmptyState what="platform security events" /> : <div className="card" style={{ overflowX: "auto" }}>
        <table className="tbl stackm" aria-label="Admin audit and security activity">
          <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>Outcome</th></tr></thead>
          <tbody>{state.data.events.map((event, index) => <tr key={`${event.at}-${event.action}-${index}`} data-testid="audit-event">
            <td data-l="Time">{dateLabel(event.at)}</td><td data-l="Actor">{event.actor || "—"}</td><td data-l="Action">{label(event.action)}</td>
            <td data-l="Target">{event.target || "—"}</td><td data-l="Outcome"><span className={`chip ${event.outcome === "FAILED" || event.outcome === "DENIED" ? "danger" : "neutral"}`}>{label(event.outcome)}</span></td>
          </tr>)}</tbody>
        </table>
      </div>}
      <div className="btnrow" style={{ marginTop: 12 }}>
        <button className="btn sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Previous</button>
        <button className="btn sm" disabled={offset + state.data.events.length >= state.data.count} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</button>
      </div>
    </>}
  </>;
}
