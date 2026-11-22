import React, { useState } from "react";
import { EmptyState, PageHead, stateView, useLive } from "../core.jsx";

const windows = [1, 7, 30, 90];

export default function NotificationActivity() {
  const [days, setDays] = useState(7);
  const result = useLive(`/api/admin/notifications/summary?days=${days}`);
  const blocked = stateView(result, { what: "notification activity", need: "platform.config.read" });
  const groups = result.kind === "ok" && Array.isArray(result.data?.groups) ? result.data.groups : [];
  const summary = result.data?.summary || { total: 0, unread: 0, read: 0 };
  return <>
    <PageHead kicker="ADM-018 · PLATFORM OPERATIONS" title="Notification activity">
      <button className="btn" type="button" onClick={result.reload}>Refresh</button>
    </PageHead>
    <div className="card" data-testid="notification-activity-contract" style={{ marginBottom: 14 }}><div className="pad">
      <b>In-app notification aggregates only</b>
      <p className="hint" style={{ marginBottom: 0 }}>This view groups existing HOWDI in-app notification counts. It does not expose recipients, titles, message bodies or references. The current source has no provider delivery status or notification-template contract, so this is not delivery confirmation or template management.</p>
    </div></div>
    <div className="card" style={{ marginBottom: 14 }}><div className="pad">
      <div className="row" style={{ alignItems: "end", gap: 18, flexWrap: "wrap" }}>
        <label className="fieldlbl" htmlFor="notification-window" style={{ margin: 0, minWidth: 180 }}>Time window
          <select id="notification-window" className="input" value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {windows.map((value) => <option value={value} key={value}>{value === 1 ? "24 hours" : `${value} days`}</option>)}
          </select>
        </label>
        <span className="chip neutral">{summary.total || 0} total</span>
        <span className="chip hold">{summary.unread || 0} unread</span>
        <span className="chip ok">{summary.read || 0} read</span>
      </div>
    </div></div>
    {blocked || (groups.length ? <div className="card"><div className="pad" style={{ overflowX: "auto" }}><table className="tbl stackm" aria-label="Notification activity by module and type">
      <thead><tr><th>Module</th><th>Type</th><th>State</th><th>Count</th></tr></thead>
      <tbody>{groups.map((item, index) => <tr key={`${item.module}:${item.type}:${item.is_read}:${index}`}>
        <td data-l="Module"><b>{item.module}</b></td><td data-l="Type">{item.type}</td>
        <td data-l="State"><span className={item.is_read ? "chip ok" : "chip hold"}>{item.is_read ? "Read" : "Unread"}</span></td>
        <td data-l="Count">{item.count}</td>
      </tr>)}</tbody>
    </table></div></div> : result.kind === "ok" ? <EmptyState what="in-app notification records" hint="No matching activity was recorded in this window." /> : null)}
  </>;
}
