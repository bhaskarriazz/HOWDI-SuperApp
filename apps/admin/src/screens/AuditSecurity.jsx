import React from "react";
import { EmptyState, Loading, PageHead, stateView, when } from "../core.jsx";
import { holds } from "../live.js";
import { useScopedQueue } from "../shop-learn/useScopedQueue.jsx";

function AuditEvents({ events, search }) {
  const query = search.trim().toLowerCase();
  const results = events.filter((event) => !query || [event.action, event.entity_type, event.method].some((value) => String(value || "").toLowerCase().includes(query)));
  if (!results.length) return <EmptyState what={query ? "matching audit events" : "audit events"} />;
  return <div><table className="tbl stackm">
    <thead><tr><th>Time</th><th>Action</th><th>Type</th></tr></thead>
    <tbody>{results.map((event, index) => <tr key={`${event.created_at || "unknown"}:${index}`}>
      <td data-l="Time">{when(event.created_at)}</td><td data-l="Action">{event.action}</td><td data-l="Type">{event.entity_type || event.method || "—"}</td>
    </tr>)}</tbody>
  </table></div>;
}

function AuditPanel({ createClient, path, permission, name, valid, children }) {
  const queue = useScopedQueue(path, createClient);
  const result = queue.kind === "ok" && !valid(queue.data) ? { kind: "error" } : { ...queue, message: undefined };
  const state = queue.kind === "ok" && !queue.client?.current()
    ? <Loading what={name.toLowerCase()} />
    : stateView(result, { what: name.toLowerCase(), need: permission });
  return <section aria-label={name} className="card"><div className="pad">
    <div className="sectionlbl">{name.toUpperCase()}</div>
    <div className="btnrow"><button className="btn sm" onClick={queue.reload}>Refresh {name.toLowerCase()}</button></div>
    {state || children(queue.data)}
  </div></section>;
}

function SessionSecurity({ data, search }) {
  return <>
    <h2>Active staff sessions</h2>
    {data.active_sessions.length ? <div><table className="tbl stackm">
      <thead><tr><th>Session</th><th>Started</th><th>Last active</th><th>Expires</th></tr></thead>
      <tbody>{data.active_sessions.map((session) => <tr key={session.id}>
        <td>{session.is_current ? "Current session" : "Other session"}</td>
        <td data-l="Started">{when(session.created_at)}</td><td data-l="Last active">{when(session.last_seen_at)}</td><td data-l="Expires">{when(session.expires_at)}</td>
      </tr>)}</tbody>
    </table></div> : <EmptyState what="active sessions" />}
    <h2>Recent activity for this account</h2>
    <AuditEvents events={data.recent_audit} search={search} />
  </>;
}

export default function AuditSecurity({ createClient, grants, search = "" }) {
  return <>
    <PageHead kicker="ADMIN · AUDIT" title="Audit & Security" />
    {holds(grants, "audit.read") && <AuditPanel createClient={createClient} path="/api/admin/v165c/audit" permission="audit.read" name="Platform audit" valid={(data) => Array.isArray(data?.audit)}>
      {(data) => <AuditEvents events={data.audit} search={search} />}
    </AuditPanel>}
    {holds(grants, "learn.read") && <AuditPanel createClient={createClient} path="/api/admin/learn-earn/security-status" permission="learn.read" name="Own session security" valid={(data) => Array.isArray(data?.active_sessions) && Array.isArray(data.recent_audit)}>
      {(data) => <SessionSecurity data={data} search={search} />}
    </AuditPanel>}
  </>;
}
