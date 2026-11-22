import React, { useMemo, useState } from "react";
import { EmptyState, PageHead, stateView, useLive, when } from "../core.jsx";

const FILTERS = [
  ["ALL", "All closure states"],
  ["DELETION_PENDING", "Deletion requested"],
  ["DEACTIVATED", "Deactivated"],
];

const label = (value) => String(value || "Unknown").replaceAll("_", " ").toLowerCase()
  .replace(/(^|\s)\S/g, (match) => match.toUpperCase());

function ObligationSummary({ value }) {
  if (!value) return <span className="chip hold">Not confirmed</span>;
  const total = value.items?.reduce((sum, item) => sum + Number(item.count || 0), 0) || 0;
  const unresolved = (value.unconfirmed?.length || 0) + (value.retention?.unapproved_count || 0);
  if (total + unresolved > 0) return <span className="chip hold">{total + unresolved} checks need review</span>;
  if (value.final_deletion_blocked === true) return <span className="chip hold">Final deletion disabled</span>;
  return <span className="chip neutral">No reported blockers</span>;
}

export default function AccountLifecycle({ search = "" }) {
  const [filter, setFilter] = useState("ALL");
  const path = `/api/admin/users/lifecycle?status=${encodeURIComponent(filter)}`;
  const state = useLive(path);
  const result = state.kind === "ok" && (!Array.isArray(state.data?.records) || state.data?.final_deletion_actions_enabled !== false)
    ? { kind: "error", message: "The lifecycle service returned an unexpected response." } : state;
  const blocked = stateView(result, { what: "account lifecycle records", need: "users.read.masked" });
  const query = search.trim().toLowerCase();
  const rows = useMemo(() => (state.kind === "ok" && Array.isArray(state.data?.records) ? state.data.records : []).filter((record) =>
    !query || [record.display_name, record.public_handle, record.account_status, record.latest_action]
      .some((value) => String(value || "").toLowerCase().includes(query))), [state.kind, state.data, query]);

  return <>
    <PageHead kicker="ADMIN · ACCOUNT SECURITY" title="Account lifecycle">
      <button className="btn" type="button" onClick={state.reload}>Refresh</button>
    </PageHead>
    <section className="card" data-testid="account-lifecycle-read-only" style={{ marginBottom: 14 }}>
      <div className="pad">
        <b>Review only</b>
        <p className="hint" style={{ marginBottom: 0 }}>
          Shows account deactivation and customer-submitted deletion requests. This screen cannot reactivate accounts, finalize deletion, or change retention rules. Customers may cancel an eligible request through verified recovery; permanent deletion stays blocked until retention and outstanding-obligation checks are approved.
        </p>
      </div>
    </section>
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="pad row" style={{ flexWrap: "wrap", gap: 10 }}>
        <label className="fieldlbl" htmlFor="account-lifecycle-filter">Status</label>
        <select id="account-lifecycle-filter" className="input" value={filter} onChange={(event) => setFilter(event.target.value)} style={{ width: "auto" }}>
          {FILTERS.map(([value, text]) => <option value={value} key={value}>{text}</option>)}
        </select>
        <span className="hint" role="status">{state.kind === "ok" ? `${rows.length} shown` : ""}</span>
      </div>
    </div>
    {blocked || (rows.length ? <div className="card"><div className="pad" style={{ overflowX: "auto" }}>
      <table className="tbl stackm" aria-label="Account lifecycle records">
        <thead><tr><th>Account</th><th>State</th><th>Latest lifecycle event</th><th>Recovery window</th><th>Obligations</th></tr></thead>
        <tbody>{rows.map((record, index) => <tr key={record.account_ref || `${record.account_status}:${index}`}>
          <td data-l="Account"><b>{record.public_handle || record.display_name || "HOWDI account"}</b>{record.public_handle && record.display_name ? <div className="hint">{record.display_name}</div> : null}</td>
          <td data-l="State"><span className={`chip ${record.account_status === "DELETION_PENDING" ? "hold" : "neutral"}`}>{label(record.account_status)}</span></td>
          <td data-l="Latest event">{record.latest_action ? label(record.latest_action) : "No lifecycle event recorded"}<div className="hint">{when(record.requested_at)}</div></td>
          <td data-l="Recovery window">{record.window_ends_at ? when(record.window_ends_at) : "No active window recorded"}</td>
          <td data-l="Obligations"><ObligationSummary value={record.obligations} /></td>
        </tr>)}</tbody>
      </table>
    </div></div> : !blocked ? <EmptyState what={query ? "matching lifecycle records" : "deactivated accounts or deletion requests"} hint="No matching closure records were returned by the Admin service." /> : null)}
  </>;
}
