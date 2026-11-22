import React, { useState } from "react";
import { EmptyState, href, PageHead, stateView, useLive, when } from "../core.jsx";
import { holds } from "../live.js";

const severities = ["ALL", "CRITICAL", "HIGH", "MEDIUM", "NORMAL", "LOW"];
const windows = [24, 72, 168, 720];

function labelSeverity(value) {
  return String(value || "OTHER").replaceAll("_", " ");
}

export default function RuntimeIncidents({ grants = [] }) {
  const [severity, setSeverity] = useState("ALL");
  const [hours, setHours] = useState(72);
  const params = new URLSearchParams({ severity, hours: String(hours), limit: "100" });
  const result = useLive(`/api/admin/runtime-incidents?${params.toString()}`);
  const blocked = stateView(result, { what: "runtime incidents", need: "audit.read" });
  const rows = result.kind === "ok" && Array.isArray(result.data?.incidents) ? result.data.incidents : [];
  const counts = result.data?.counts || { total: 0, high: 0, critical: 0 };
  const canOpenResponseCase = holds(grants, "support.case.read") && holds(grants, "support.case.update");

  return <>
    <PageHead kicker="ADM-022 · PLATFORM OPERATIONS" title="Runtime incidents">
      <button className="btn" type="button" onClick={result.reload}>Refresh</button>
    </PageHead>
    <div className="card" data-testid="runtime-incidents-read-only" style={{ marginBottom: 14 }}><div className="pad">
      <b>Restricted event feed</b>
      <p className="hint" style={{ marginBottom: 0 }}>This view shows redacted runtime event summaries only. Message bodies, metadata, request identifiers and account identifiers are withheld. Events are immutable records; acknowledgement, assignment and resolution require a separate approved case lifecycle.</p>
    </div></div>
    <div className="card" style={{ marginBottom: 14 }}><div className="pad">
      <div className="row" style={{ alignItems: "end", gap: 18 }}>
        <label className="fieldlbl" htmlFor="runtime-incident-severity" style={{ margin: 0, minWidth: 180 }}>Severity
          <select id="runtime-incident-severity" className="input" aria-label="Filter runtime incidents by severity" value={severity} onChange={(event) => setSeverity(event.target.value)}>
            {severities.map((value) => <option key={value} value={value}>{labelSeverity(value)}</option>)}
          </select>
        </label>
        <label className="fieldlbl" htmlFor="runtime-incident-hours" style={{ margin: 0, minWidth: 180 }}>Time window
          <select id="runtime-incident-hours" className="input" aria-label="Filter runtime incidents by time window" value={hours} onChange={(event) => setHours(Number(event.target.value))}>
            {windows.map((value) => <option key={value} value={value}>{value === 24 ? "24 hours" : value === 72 ? "72 hours" : value === 168 ? "7 days" : "30 days"}</option>)}
          </select>
        </label>
        <div aria-live="polite" className="row">
          <span className="chip neutral">{counts.total || 0} events</span>
          <span className="chip hold">{counts.high || 0} high</span>
          <span className="chip danger">{counts.critical || 0} critical</span>
        </div>
      </div>
    </div></div>
    {blocked || (rows.length ? <div className="card"><div className="pad" style={{ overflowX: "auto" }}><table className="tbl stackm" aria-label="Runtime incident events">
      <thead><tr><th>Event</th><th>Severity</th><th>Route</th><th>Method</th><th>Occurred</th>{canOpenResponseCase && <th>Response</th>}</tr></thead>
      <tbody>{rows.map((item, index) => <tr key={`${item.incident_ref || item.occurred_at || "event"}:${index}`}>
        <td data-l="Event"><b>{labelSeverity(item.event_type)}</b></td>
        <td data-l="Severity"><span className={item.severity === "CRITICAL" ? "chip danger" : item.severity === "HIGH" ? "chip hold" : "chip neutral"}>{labelSeverity(item.severity)}</span></td>
        <td data-l="Route"><code>{item.route || "—"}</code></td>
        <td data-l="Method">{item.method || "—"}</td>
        <td data-l="Occurred">{when(item.occurred_at)}</td>
        {canOpenResponseCase && item.incident_ref && <td data-l="Response"><a className="btn sm" href={href("x/support-cases", { incident_ref: item.incident_ref, event_type: item.event_type })}>Open response case</a></td>}
      </tr>)}</tbody>
    </table></div></div> : result.kind === "ok" ? <EmptyState what="runtime incidents" hint="No matching events were recorded in this time window." /> : null)}
  </>;
}
