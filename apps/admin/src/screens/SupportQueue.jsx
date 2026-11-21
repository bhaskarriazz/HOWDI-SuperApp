import React from "react";
import { EmptyState, PageHead, stateView, useLive, when } from "../core.jsx";

export default function SupportQueue({ search = "" }) {
  const state = useLive("/api/admin/v165c/support");
  const result = state.kind === "ok" && !Array.isArray(state.data?.items) ? { kind: "error" } : state;
  const blocked = stateView(result, { what: "support queue", need: "support.case.read" });
  const query = search.trim().toLowerCase();
  const rows = (state.kind === "ok" && Array.isArray(state.data?.items) ? state.data.items : []).filter((item) =>
    !query || [item.module, item.subject, item.priority, item.status]
      .some((value) => String(value || "").toLowerCase().includes(query)));

  return <>
    <PageHead kicker="ADMIN · SUPPORT" title="Support queue">
      <button className="btn" type="button" onClick={state.reload}>Refresh</button>
    </PageHead>
    <div className="card" data-testid="support-queue-read-only" style={{ marginBottom: 14 }}><div className="pad">
      <b>Read only</b>
      <p className="hint" style={{ marginBottom: 0 }}>This is the existing HOWDI Admin operations queue, not a customer message inbox. Access is audited. Customer and database identifiers, references and internal notes are omitted; no case state can be changed here.</p>
    </div></div>
    {blocked || (rows.length ? <div className="card"><div className="pad" style={{ overflowX: "auto" }}><table className="tbl stackm" aria-label="Support queue">
      <thead><tr><th>Module</th><th>Subject</th><th>Priority</th><th>Status</th><th>SLA due</th><th>Created</th><th>Updated</th></tr></thead>
      <tbody>{rows.map((item, index) => <tr key={`${item.created_at || "row"}-${index}`}>
        <td data-l="Module"><b>{item.module}</b></td>
        <td data-l="Subject">{item.subject}</td>
        <td data-l="Priority">{item.priority}</td>
        <td data-l="Status"><span className={item.status === "OPEN" ? "chip hold" : "chip neutral"}>{item.status.replace(/_/g, " ")}</span></td>
        <td data-l="SLA due">{when(item.sla_due_at)}</td>
        <td data-l="Created">{when(item.created_at)}</td>
        <td data-l="Updated">{when(item.updated_at)}</td>
      </tr>)}</tbody>
    </table></div></div> : <EmptyState what={query ? "matching support requests" : "support requests"} />)}
  </>;
}
