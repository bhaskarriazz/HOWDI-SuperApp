import React, { useEffect, useState } from "react";
import { call, holds } from "../live.js";
import { EmptyState, ErrorState, Loading, PageHead, stateView, useLive } from "../core.jsx";
import { incidentCasePrefill } from "./incident-case-prefill.mjs";

const human = (v) => String(v || "—").replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const STATES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];
const NEXT = { OPEN: ["IN_PROGRESS"], IN_PROGRESS: ["OPEN", "RESOLVED"], RESOLVED: ["OPEN", "CLOSED"], CLOSED: [] };
const localDateTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function EventLabel({ event }) {
  const names = { CLAIMED: "claimed this case", RELEASED: "released this case", ASSIGNED: "assigned this case", PRIORITY_CHANGED: "changed urgency", SLA_CHANGED: "changed the SLA deadline", STATUS_CHANGED: `changed status ${event.from_status} → ${event.to_status}`, NOTE_ADDED: "added an internal note", ESCALATION_RECORDED: "recorded an escalation" };
  return <article className="card pad" data-testid="case-event"><b>{event.actor_staff_code || "Staff"}</b> {names[event.action] || human(event.action)}<div className="hint">{event.created_at ? new Date(event.created_at).toLocaleString() : "—"}</div>{event.note && <p>{event.note}</p>}</article>;
}

export default function Cases({ grants = [], me, params = {} }) {
  const incidentPrefill = incidentCasePrefill(params);
  const [status, setStatus] = useState("OPEN");
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState(null);
  const [creating, setCreating] = useState(Boolean(incidentPrefill));
  const [newCase, setNewCase] = useState(incidentPrefill || { module: "PLATFORM", subject: "", referenceType: "", referenceId: "" });
  const writable = holds(grants, "support.case.update");
  const canAssign = holds(grants, "support.case.assign");
  const [assigneeCode, setAssigneeCode] = useState("");
  const [priority, setPriority] = useState("NORMAL");
  const [slaDueAt, setSlaDueAt] = useState("");
  const queue = useLive(`/api/admin/support-cases${status ? `?status=${encodeURIComponent(status)}` : ""}`);
  const detail = useLive(selected ? `/api/admin/support-cases/${selected}` : null);
  useEffect(() => {
    if (detail.kind === "ok") {
      setAssigneeCode("");
      setPriority(detail.data.item.priority || "NORMAL");
      setSlaDueAt(localDateTime(detail.data.item.sla_due_at));
    }
  }, [selected, detail.kind, detail.data?.item?.updated_at]);

  const act = async (action, extra = {}) => {
    if (!selected || !writable) return;
    setMessage(null);
    const result = await call(`/api/admin/support-cases/${selected}`, { method: "PATCH", body: { action, ...extra } });
    if (result.ok) {
      setMessage({ ok: true, text: action === "escalate" ? "Escalation recorded in the case history." : "Case update saved and audited." });
      if (action === "note" || action === "escalate") setNote("");
      queue.reload(); detail.reload();
    } else setMessage({ ok: false, text: result.message || result.code || "Case update failed." });
  };

  const createCase = async (event) => {
    event.preventDefault(); if (!writable) return;
    setMessage(null);
    const result = await call("/api/admin/support-cases", { method: "POST", body: newCase });
    if (result.ok) {
      setMessage({ ok: true, text: "Case created and recorded in the audit history." });
      setCreating(false); setNewCase({ module: "PLATFORM", subject: "", referenceType: "", referenceId: "" });
      setSelected(result.data.case_id); setStatus("OPEN"); queue.reload();
    } else setMessage({ ok: false, text: result.message || result.code || "Case creation failed." });
  };

  return <><PageHead kicker="ADMIN · SUPPORT OPERATIONS" title="Cases & Support">{writable && <button className="btn primary sm" onClick={() => setCreating((value) => !value)}>{creating ? "Cancel new case" : "New case"}</button>}</PageHead>
    {creating && writable && <form className="card pad" onSubmit={createCase} data-testid="create-case-form" style={{ marginBottom: 14 }}>
      {incidentPrefill ? <><b>Platform runtime incident response</b><p className="hint">The case references a redacted runtime event. Event message, request metadata, account identifiers, and incident evidence are not copied into the support case.</p></>
        : <><label className="fieldlbl" htmlFor="case-module">Module</label><select id="case-module" className="input" value={newCase.module} onChange={(e) => setNewCase({ ...newCase, module: e.target.value })}>{["PLATFORM", "CONNECT", "SHOP", "WORKS", "LEARN", "MOVE"].map((item) => <option key={item} value={item}>{human(item)}</option>)}</select></>}
      <label className="fieldlbl" htmlFor="case-subject">Subject</label><input id="case-subject" className="input" maxLength="220" required value={newCase.subject} onChange={(e) => setNewCase({ ...newCase, subject: e.target.value })} />
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}><div style={{ flex: "1 1 180px" }}><label className="fieldlbl" htmlFor="case-reference-type">Reference type (optional)</label><input id="case-reference-type" className="input" maxLength="50" value={newCase.referenceType} readOnly={Boolean(incidentPrefill)} onChange={(e) => setNewCase({ ...newCase, referenceType: e.target.value })} /></div><div style={{ flex: "1 1 180px" }}><label className="fieldlbl" htmlFor="case-reference-id">Reference (optional)</label><input id="case-reference-id" className="input" maxLength="180" value={newCase.referenceId} readOnly={Boolean(incidentPrefill)} onChange={(e) => setNewCase({ ...newCase, referenceId: e.target.value })} /></div></div>
      <p className="hint">Do not enter a customer’s internal HOWDI identifier. Case creation is audited; the requester identity is not set from this form.</p><button className="btn primary sm" type="submit" disabled={!newCase.subject.trim()}>Create case</button>
    </form>}
    {message && !selected && <p role={message.ok ? "status" : "alert"} className={message.ok ? "hint" : "chip danger"}>{message.text}</p>}
    <div className="tabs" role="tablist" aria-label="Support case status">
      {[...STATES, "ALL"].map((value) => <button key={value} className={`tab${(value === "ALL" ? status === "" : status === value) ? " active" : ""}`} role="tab" aria-selected={value === "ALL" ? status === "" : status === value} onClick={() => setStatus(value === "ALL" ? "" : value)}>{human(value)}</button>)}
    </div>
    {stateView(queue, { what: "support cases", need: "support.case.read" })}
    {queue.kind === "ok" && <>
      <p className="hint" data-testid="case-count">{queue.data.count} cases · showing {queue.data.cases.length}</p>
      {!queue.data.cases.length ? <EmptyState what="support cases" /> : <div className="card" style={{ overflowX: "auto" }}><table className="tbl stackm" aria-label="Support case queue"><thead><tr><th>Case</th><th>Module</th><th>Subject</th><th>Priority</th><th>Status</th><th>Owner</th><th>SLA due</th></tr></thead><tbody>
        {queue.data.cases.map((item) => <tr key={item.case_id} data-testid="case-row"><td data-l="Case"><button className="btn sm" aria-pressed={String(selected) === item.case_id} onClick={() => { setSelected(item.case_id); setMessage(null); }}>{item.case_id}</button></td><td data-l="Module">{human(item.module)}</td><td data-l="Subject">{item.subject || item.reference_type || "Support case"}</td><td data-l="Priority">{human(item.priority)}</td><td data-l="Status">{human(item.status)}</td><td data-l="Owner">{item.assigned_staff_code || "Unassigned"}</td><td data-l="SLA due">{item.sla_due_at ? new Date(item.sla_due_at).toLocaleString() : "Not set"}</td></tr>)}
      </tbody></table></div>}
    </>}
    {selected && <section className="card pad" aria-label="Support case details" data-testid="case-detail" style={{ marginTop: 18 }}>
      {detail.kind === "loading" && <Loading what="case details" />}
      {detail.kind === "error" || detail.kind === "unavailable" ? <ErrorState what="case details" message={detail.message} /> : null}
      {detail.kind === "ok" && <>
        <div className="row spread"><div><div className="kicker">CASE {detail.data.item.case_id}</div><h2 className="opsection">{detail.data.item.subject || "Support case"}</h2></div><button className="btn sm" onClick={() => setSelected(null)}>Close details</button></div>
        <p className="hint">{human(detail.data.item.module)} · {human(detail.data.item.reference_type)} {detail.data.item.reference_id || ""} · Priority {human(detail.data.item.priority)} · SLA {detail.data.item.sla_due_at ? new Date(detail.data.item.sla_due_at).toLocaleString() : "not set"}</p>
        <p><b>Status:</b> {human(detail.data.item.status)} · <b>Owner:</b> {detail.data.item.assigned_staff_code || "Unassigned"}</p>
        {detail.data.item.internal_notes && <div className="card pad"><b>Internal notes</b><p style={{ whiteSpace: "pre-wrap" }}>{detail.data.item.internal_notes}</p><p className="hint">Visible to authorized Admin staff only.</p></div>}
        {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "hint" : "chip danger"} data-testid="case-message">{message.text}</p>}
        {writable && <div className="btnrow" style={{ marginTop: 12 }}>
          {!detail.data.item.assigned_staff_code && <button className="btn primary sm" onClick={() => act("claim")}>Claim case</button>}
          {detail.data.item.assigned_staff_code === me?.staff_code && <button className="btn sm" onClick={() => act("release")}>Release case</button>}
          {(NEXT[detail.data.item.status] || []).map((next) => <button key={next} className="btn sm" onClick={() => act("status", { status: next })}>Set {human(next)}</button>)}
        </div>}
        {writable && canAssign && detail.data.item.status !== "CLOSED" && <div className="card pad" style={{ marginTop: 14 }} data-testid="case-assignment-controls">
          <label className="fieldlbl" htmlFor="case-assignee">Assign to active support staff</label>
          <input id="case-assignee" className="input" maxLength="24" value={assigneeCode} onChange={(event) => setAssigneeCode(event.target.value.toUpperCase())} placeholder="STF-XXXXXX" />
          <button className="btn sm" disabled={!/^STF-[A-Z0-9]{6,20}$/.test(assigneeCode.trim())} onClick={() => act("assign", { staff_code: assigneeCode.trim() })}>Assign case</button>
          <p className="hint">The server verifies the selected staff member is active and has a global case-update grant.</p>
        </div>}
        {writable && (detail.data.item.assigned_to_me || canAssign) && detail.data.item.status !== "CLOSED" && <div className="card pad" style={{ marginTop: 14 }} data-testid="case-sla-priority-controls">
          <label className="fieldlbl" htmlFor="case-priority">Urgency</label>
          <select id="case-priority" className="input" value={priority} onChange={(event) => setPriority(event.target.value)}>{["LOW", "NORMAL", "HIGH", "URGENT"].map((item) => <option key={item} value={item}>{human(item)}</option>)}</select>
          <button className="btn sm" disabled={priority === detail.data.item.priority} onClick={() => act("priority", { priority })}>Save urgency</button>
          <label className="fieldlbl" htmlFor="case-sla-due">SLA deadline (local time)</label>
          <input id="case-sla-due" className="input" type="datetime-local" value={slaDueAt} onChange={(event) => setSlaDueAt(event.target.value)} />
          <div className="btnrow">
            <button className="btn sm" disabled={!slaDueAt} onClick={() => { const due = new Date(slaDueAt); if (Number.isFinite(due.getTime())) act("sla", { sla_due_at: due.toISOString() }); }}>Save SLA</button>
            {detail.data.item.sla_due_at && <button className="btn sm" onClick={() => act("sla", { sla_due_at: null })}>Clear SLA</button>}
          </div>
          <p className="hint">Deadlines must be within the next 90 days. Every urgency or SLA change is recorded in case history.</p>
        </div>}
        {writable && detail.data.item.assigned_staff_code === me?.staff_code && <>
          <div className="card pad" style={{ marginTop: 14 }}><label className="fieldlbl" htmlFor="case-note">Internal note</label><textarea id="case-note" className="input" rows="3" maxLength="1000" value={note} onChange={(e) => setNote(e.target.value)} /><button className="btn sm" disabled={!note.trim()} onClick={() => act("note", { note })}>Add internal note</button>
            <button className="btn sm" disabled={note.trim().length < 5} onClick={() => act("escalate", { note })}>Record escalation</button><p className="hint">Escalation is recorded in the case history with its reason; this action does not change financial or service-provider operations.</p></div>
        </>}
        <h3 className="opsection" style={{ marginTop: 18 }}>Case history</h3>
        {(detail.data.events || []).length ? <div className="opslist">{detail.data.events.map((event, i) => <EventLabel key={`${event.action}-${event.created_at}-${i}`} event={event} />)}</div> : <EmptyState what="case history events" />}
      </>}
    </section>}
  </>;
}
