import React, { useState } from "react";
import { EmptyState, PageHead, stateView, useLive, when } from "../core.jsx";
import { call, holds } from "../live.js";

const QUEUE_PATH = "/api/admin/v165c/feature-flags/change-requests";
const MONEY_CONTROL = /(?:hpay|payment|checkout|subscription|boost|payout|settlement|wallet|refund|disbursement|billing|invoice|commission|revenue|earning|entitlement|premium|paid|purchase|tip|charge|money|finance|pricing)/i;
const APPROVABLE_MODULES = new Set(["CONNECT", "MY_HOWDI"]);

const moduleNames = {
  CONNECT: "Connect",
  SHOP: "Shop",
  WORKS: "Work",
  LEARN: "Learn",
  HPAY: "HPay",
  MY_HOWDI: "My HOWDI",
};

function RegistryTable({ rows, type, canRequest, onRequest, busy }) {
  if (!rows.length) return <EmptyState what={type === "module" ? "module control records" : "feature flag records"} />;
  if (type === "module") return <div style={{ overflowX: "auto" }}><table className="tbl stackm" aria-label="Module control records">
    <thead><tr><th>Module</th><th>Enabled record</th><th>Maintenance record</th><th>Message</th><th>Last recorded</th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.module}>
      <td data-l="Module"><b>{moduleNames[row.module] || row.module}</b></td>
      <td data-l="Enabled record"><span className={row.enabled ? "chip neutral" : "chip hold"}>{row.enabled ? "Enabled" : "Disabled"}</span></td>
      <td data-l="Maintenance record">{row.maintenance_mode ? "On" : "Off"}</td>
      <td data-l="Message">{row.maintenance_message || "—"}</td>
      <td data-l="Last recorded">{when(row.updated_at)}</td>
    </tr>)}</tbody>
  </table></div>;
  return <div style={{ overflowX: "auto" }}><table className="tbl stackm" aria-label="Feature flag records">
    <thead><tr><th>Flag key</th><th>Module</th><th>Enabled record</th><th>Saved rollout</th><th>Kill-switch record</th><th>Last recorded</th>{canRequest && <th>Independent review</th>}</tr></thead>
    <tbody>{rows.map((row) => <tr key={row.flag_key}>
      <td data-l="Flag key"><code>{row.flag_key}</code></td><td data-l="Module">{moduleNames[row.module] || row.module}</td>
      <td data-l="Enabled record"><span className={row.enabled ? "chip neutral" : "chip hold"}>{row.enabled ? "Enabled" : "Disabled"}</span></td>
      <td data-l="Saved rollout">{row.rollout_percentage == null ? "Not configured" : `${row.rollout_percentage}%`}</td>
      <td data-l="Kill-switch record">{row.kill_switch == null ? "Not configured" : row.kill_switch ? "On" : "Off"}</td>
      <td data-l="Last recorded">{when(row.updated_at)}</td>
      {canRequest && <td data-l="Independent review">{APPROVABLE_MODULES.has(String(row.module).toUpperCase()) && !MONEY_CONTROL.test(row.flag_key)
        ? <button className="btn" type="button" disabled={busy} onClick={() => onRequest(row)}>{row.enabled ? "Request disable" : "Request enable"}</button>
        : <span className="chip hold">Outside approved scope</span>}</td>}
    </tr>)}</tbody>
  </table></div>;
}

export default function PlatformControls({ grants = [] }) {
  const modules = useLive("/api/admin/v165c/module-controls");
  const flags = useLive("/api/admin/v165c/feature-flags");
  const canRequest = holds(grants, "platform.config.write");
  const canApprove = holds(grants, "platform.config.approve");
  const approvals = useLive(canApprove ? QUEUE_PATH : null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [notes, setNotes] = useState({});
  const moduleResult = modules.kind === "ok" && !Array.isArray(modules.data?.controls) ? { kind: "error" } : modules;
  const flagResult = flags.kind === "ok" && !Array.isArray(flags.data?.flags) ? { kind: "error" } : flags;
  const moduleState = stateView(moduleResult, { what: "module controls", need: "platform.config.read" });
  const flagState = stateView(flagResult, { what: "feature flags", need: "platform.config.read" });
  const approvalResult = approvals.kind === "ok" && !Array.isArray(approvals.data?.approvals) ? { kind: "error" } : approvals;
  const approvalState = canApprove ? stateView(approvalResult, { what: "pending approvals", need: "platform.config.approve" }) : null;
  async function requestChange(row) {
    setBusy(true); setMessage("");
    const result = await call(`/api/admin/v165c/feature-flags/${encodeURIComponent(row.flag_key)}/change-requests`, {
      method: "POST", body: { patch: { enabled: !row.enabled } },
    });
    setBusy(false);
    if (!result.ok) { setMessage(result.message || "The change request was not saved."); return; }
    setMessage("Change request recorded. It needs a different authorized staff member to review it.");
    approvals.reload();
  }
  async function decide(approval, decision) {
    const note = String(notes[approval.id] || "").trim();
    if (note.length < 3) { setMessage("Enter a brief review note before deciding."); return; }
    setBusy(true); setMessage("");
    const result = await call(`${QUEUE_PATH}/${encodeURIComponent(approval.id)}/decision`, { method: "POST", body: { decision, note } });
    setBusy(false);
    if (!result.ok) { setMessage(result.message || "The approval decision was not completed."); return; }
    setMessage(decision === "approve" ? "Approved configuration record saved." : "Change request rejected.");
    approvals.reload(); flags.reload();
  }
  return <>
    <PageHead kicker="ADMIN · PLATFORM CONFIG" title="Feature controls">
      <button className="btn" type="button" onClick={() => { modules.reload(); flags.reload(); approvals.reload(); }}>Refresh</button>
    </PageHead>
    <div className="card" data-testid="platform-controls-saved-config" style={{ marginBottom: 14 }}><div className="pad">
      <b>Saved configuration records</b>
      <p className="hint" style={{ marginBottom: 0 }}>The screen shows saved records only. An approved change updates this registry; application runtime bindings have not been verified, so this is not proof that a feature was activated or disabled. HPay and money-related controls remain held. Other configuration payloads and internal actor identifiers are not exposed.</p>
    </div></div>
    {message && <div className="card" role="status" style={{ marginBottom: 14 }}><div className="pad">{message}</div></div>}
    {canApprove && <section className="card" style={{ marginBottom: 14 }}><div className="pad">
      <div className="sectionlbl">PENDING INDEPENDENT REVIEWS</div>
      {approvalState || (!approvals.data.approvals.length ? <EmptyState what="pending feature-flag approvals" /> : approvals.data.approvals.map((item) => <article key={item.id} className="card" style={{ margin: "10px 0", padding: 12 }}>
        {item.integrity !== "valid" ? <p className="chip danger">Approval {item.id} failed integrity validation and cannot be reviewed.</p> : <>
          <b>{item.flag_key}</b> <span className="chip soft">{item.module}</span>
          <p className="hint">Request by {item.requester}; enabled record would be {item.patch.enabled ? "on" : "off"}. Expires {when(item.expires_at)}.</p>
          <label className="field"><span>Review note</span><input value={notes[item.id] || ""} maxLength={300} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} /></label>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button className="btn primary" type="button" disabled={busy || String(notes[item.id] || "").trim().length < 3} onClick={() => decide(item, "approve")}>Approve saved change</button>
            <button className="btn" type="button" disabled={busy || String(notes[item.id] || "").trim().length < 3} onClick={() => decide(item, "reject")}>Reject</button>
          </div>
        </>}
      </article>))}
    </div></section>}
    <div className="split">
      <section className="card"><div className="pad">
        <div className="sectionlbl">MODULE CONTROL RECORDS</div>
        {moduleState || <RegistryTable rows={modules.data.controls} type="module" />}
      </div></section>
      <section className="card"><div className="pad">
        <div className="sectionlbl">FEATURE FLAG RECORDS</div>
        {flagState || <RegistryTable rows={flags.data.flags} type="flag" canRequest={canRequest} onRequest={requestChange} busy={busy} />}
        {canRequest && <p className="hint">Requests can change only the saved enabled record. A distinct platform approver is required; self-approval is refused. Runtime behavior is not verified by this registry.</p>}
      </div></section>
    </div>
  </>;
}
