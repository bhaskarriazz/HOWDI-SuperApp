import React from "react";
import { EmptyState, PageHead, stateView, useLive, when } from "../core.jsx";

const display = (value) => String(value || "Unknown").replace(/_/g, " ");

export default function LearningIncidents({ search = "" }) {
  const state = useLive("/api/admin/learn-earn/incidents");
  const result = state.kind === "ok" && !Array.isArray(state.data?.items) ? { kind: "error" } : state;
  const blocked = stateView(result, { what: "learning incidents", need: "support.case.read" });
  const query = search.trim().toLowerCase();
  const rows = (state.kind === "ok" && Array.isArray(state.data?.items) ? state.data.items : []).filter((item) =>
    !query || [item.case_ref, item.incident_type, item.severity, item.responsible_party, item.status, item.reason]
      .some((value) => String(value || "").toLowerCase().includes(query)));

  return <>
    <PageHead kicker="ADMIN · LEARN" title="Learning incidents">
      <button className="btn" type="button" onClick={state.reload}>Refresh</button>
    </PageHead>
    <div className="card" data-testid="learning-incidents-read-only" style={{ marginBottom: 14 }}><div className="pad">
      <b>Read only</b>
      <p className="hint" style={{ marginBottom: 0 }}>Staff access is audited. Customer, teacher, booking and database identifiers are omitted. This view does not change incident status.</p>
    </div></div>
    {blocked || (rows.length ? <div className="card"><div className="pad" style={{ overflowX: "auto" }}><table className="tbl stackm" aria-label="Learning incidents">
      <thead><tr><th>Case</th><th>Issue</th><th>Severity</th><th>Responsible</th><th>Status</th><th>Reported</th><th>Reason</th><th>Resolution</th></tr></thead>
      <tbody>{rows.map((item) => <tr key={item.case_ref}>
        <td data-l="Case"><b>{item.case_ref}</b></td>
        <td data-l="Issue">{item.incident_type}</td>
        <td data-l="Severity"><span className={item.severity === "HIGH" || item.severity === "CRITICAL" ? "chip danger" : "chip neutral"}>{display(item.severity)}</span></td>
        <td data-l="Responsible">{display(item.responsible_party)}</td>
        <td data-l="Status">{display(item.status)}</td>
        <td data-l="Reported">{when(item.created_at)}</td>
        <td data-l="Reason">{item.reason || "—"}</td>
        <td data-l="Resolution">{item.resolution || "—"}</td>
      </tr>)}</tbody>
    </table></div></div> : <EmptyState what={query ? "matching incidents" : "learning incidents"} />)}
  </>;
}
