import React, { useLayoutEffect, useRef, useState } from "react";
import { adminSessionBoundary, call, holds } from "../live.js";
import { EmptyState, PageHead, stateView, useLive } from "../core.jsx";

const human = (v) => String(v || "—").replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const STATES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];
const NEXT = { OPEN: ["IN_PROGRESS"], IN_PROGRESS: ["OPEN", "RESOLVED"], RESOLVED: ["OPEN", "CLOSED"], CLOSED: [] };

function EventLabel({ event }) {
  const names = { CLAIMED: "claimed this case", RELEASED: "released this case", STATUS_CHANGED: `changed status ${event.from_status} → ${event.to_status}`, NOTE_ADDED: "added an internal note", ESCALATION_RECORDED: "recorded an escalation" };
  return <article className="card pad" data-testid="case-event"><b>{event.actor_staff_code || "Staff"}</b> {names[event.action] || human(event.action)}<div className="hint">{event.created_at ? new Date(event.created_at).toLocaleString() : "—"}</div>{event.note && <p>{event.note}</p>}</article>;
}

const CASE_PATH = "/api/admin/support-cases";
const ACTION_EVENTS = { claim: "CLAIMED", release: "RELEASED", status: "STATUS_CHANGED", note: "NOTE_ADDED", escalate: "ESCALATION_RECORDED" };
const textFields = (item, fields) => fields.every((field) => item[field] == null || typeof item[field] === "string");
const caseId = (value) => typeof value === "string" && /^\d{1,18}$/.test(value);
const caseRow = (item) => item && caseId(item.case_id) && typeof item.status === "string" &&
  textFields(item, ["module", "subject", "reference_type", "reference_id", "priority", "assigned_staff_code", "sla_due_at", "internal_notes"]);

function checkedRead(state, check) {
  if (state.kind !== "ok" || check(state.data)) return state;
  return { kind: "error", message: "The Admin service returned an unexpected case response." };
}

function CaseReadState({ state, what }) {
  return <>
    {stateView(state, { what, need: "support.case.read" })}
    {["error", "unavailable", "invalid"].includes(state.kind) && <button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={state.reload}>Retry {what}</button>}
  </>;
}

function CaseMessage({ message }) {
  return message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "hint" : "chip danger"} data-testid="case-message">{message.text}</p>;
}

// A delayed response belongs only to the form and staff session that sent it.
function useCaseWrite(reload) {
  const mounted = useRef(false);
  const pending = useRef(false);
  const origin = adminSessionBoundary();
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [message, setMessage] = useState(null);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const current = () => mounted.current && origin != null && origin === adminSessionBoundary();

  const run = async (send, confirmed, success) => {
    if (!current() || pending.current || denied) return null;
    pending.current = true;
    setBusy(true);
    setMessage(null);
    const result = await send();
    if (!current()) return null;
    pending.current = false;
    setBusy(false);
    if (result.ok && confirmed(result.data)) {
      setMessage({ ok: true, text: success });
      reload();
      return result.data;
    }
    if (result.kind === "denied") setDenied(true);
    const uncertain = result.ok || result.kind === "unavailable";
    if (uncertain || result.status === 409 || result.status === 404) reload();
    setMessage({
      ok: false,
      text: uncertain ? "The case change could not be confirmed. Check the refreshed case before trying again."
        : result.message || "The case change was rejected.",
    });
    return null;
  };
  return { busy, denied, message, run, clear: () => setMessage(null) };
}

export default function Cases({ grants = [], search = "" }) {
  const [status, setStatus] = useState("OPEN");
  const [selected, setSelected] = useState(null);
  const [creating, setCreating] = useState(false);
  const [newCase, setNewCase] = useState({ module: "PLATFORM", subject: "", referenceType: "", referenceId: "" });
  const writable = holds(grants, "support.case.update");
  const queue = useLive(`${CASE_PATH}${status ? `?status=${encodeURIComponent(status)}` : ""}`);
  const queueState = { ...checkedRead(queue, (data) => Number.isSafeInteger(data?.count) && data.count >= 0 &&
    Array.isArray(data.cases) && data.cases.every(caseRow)), reload: queue.reload };
  const create = useCaseWrite(queue.reload);
  const query = search.trim().toLowerCase();
  const rows = queueState.kind === "ok" ? queueState.data.cases.filter((item) =>
    !query || item.case_id.includes(query) || item.reference_id?.toLowerCase().includes(query)) : [];

  const createCase = async (event) => {
    event.preventDefault();
    if (!writable || !newCase.subject.trim()) return;
    const result = await create.run(
      () => call("/api/admin/support-cases", { method: "POST", body: newCase }),
      (data) => data.status === "success" && caseId(data.case_id) && data.case_status === "OPEN",
      "Case created and recorded in the audit history.",
    );
    if (!result) return;
    setCreating(false);
    setNewCase({ module: "PLATFORM", subject: "", referenceType: "", referenceId: "" });
    setSelected(result.case_id);
    setStatus("OPEN");
  };

  return <><PageHead kicker="ADMIN · SUPPORT OPERATIONS" title="Cases & Support">{writable && !create.denied && <button type="button" className="btn primary sm" disabled={create.busy} onClick={() => { create.clear(); setCreating((value) => !value); }}>{creating ? "Cancel new case" : "New case"}</button>}</PageHead>
    {creating && writable && !create.denied && <form className="card pad" onSubmit={createCase} data-testid="create-case-form" style={{ marginBottom: 14 }}>
      <label className="fieldlbl" htmlFor="case-module">Module</label><select id="case-module" className="input" value={newCase.module} onChange={(e) => setNewCase({ ...newCase, module: e.target.value })}>{["PLATFORM", "CONNECT", "SHOP", "WORKS", "LEARN", "MOVE"].map((item) => <option key={item} value={item}>{human(item)}</option>)}</select>
      <label className="fieldlbl" htmlFor="case-subject">Subject</label><input id="case-subject" className="input" maxLength="220" required value={newCase.subject} onChange={(e) => setNewCase({ ...newCase, subject: e.target.value })} />
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}><div style={{ flex: "1 1 180px" }}><label className="fieldlbl" htmlFor="case-reference-type">Reference type (optional)</label><input id="case-reference-type" className="input" maxLength="50" value={newCase.referenceType} onChange={(e) => setNewCase({ ...newCase, referenceType: e.target.value })} /></div><div style={{ flex: "1 1 180px" }}><label className="fieldlbl" htmlFor="case-reference-id">Reference (optional)</label><input id="case-reference-id" className="input" maxLength="180" value={newCase.referenceId} onChange={(e) => setNewCase({ ...newCase, referenceId: e.target.value })} /></div></div>
      <p className="hint">Do not enter a customer’s internal HOWDI identifier. Case creation is audited; the requester identity is not set from this form.</p><button className="btn primary sm" type="submit" disabled={create.busy || !newCase.subject.trim()}>Create case</button>
    </form>}
    <CaseMessage message={create.message} />
    <div className="tabs" role="tablist" aria-label="Support case status">
      {[...STATES, "ALL"].map((value) => <button key={value} className={`tab${(value === "ALL" ? status === "" : status === value) ? " active" : ""}`} role="tab" aria-selected={value === "ALL" ? status === "" : status === value} onClick={() => setStatus(value === "ALL" ? "" : value)}>{human(value)}</button>)}
    </div>
    {queueState.kind === "ok" ? <>
      <p className="hint" data-testid="case-count">{queueState.data.count} cases · showing {rows.length}{query ? " matching loaded cases" : ""}</p>
      {!rows.length ? <EmptyState what={query ? "matching loaded cases" : "support cases"} hint={query ? "Search uses only the cases loaded for this status." : undefined} /> : <div className="card" style={{ overflowX: "auto" }}><table className="tbl stackm" aria-label="Support case queue"><thead><tr><th>Case</th><th>Module</th><th>Subject</th><th>Priority</th><th>Status</th><th>Owner</th></tr></thead><tbody>
        {rows.map((item) => <tr key={item.case_id} data-testid="case-row"><td data-l="Case"><button type="button" className="btn sm" aria-pressed={selected === item.case_id} onClick={() => { create.clear(); setSelected(item.case_id); }}>{item.case_id}</button></td><td data-l="Module">{human(item.module)}</td><td data-l="Subject">{item.subject || item.reference_type || "Support case"}</td><td data-l="Priority">{human(item.priority)}</td><td data-l="Status">{human(item.status)}</td><td data-l="Owner">{item.assigned_staff_code || "Unassigned"}</td></tr>)}
      </tbody></table></div>}
    </> : <CaseReadState state={queueState} what="support cases" />}
    {selected && queueState.kind !== "denied" && <CaseDetails key={selected} selected={selected} writable={writable && !create.denied} reloadQueue={queue.reload} close={() => setSelected(null)} />}
  </>;
}

function CaseDetails({ selected, writable, reloadQueue, close }) {
  const [note, setNote] = useState("");
  const path = `${CASE_PATH}/${selected}`;
  const detail = useLive(path);
  const read = { ...checkedRead(detail, (data) => caseRow(data?.item) && data.item.case_id === selected &&
    typeof data.item.assigned_to_me === "boolean" && Array.isArray(data.events) &&
    data.events.every((event) => event && typeof event.action === "string" &&
      textFields(event, ["actor_staff_code", "from_status", "to_status", "note", "created_at"]))), reload: detail.reload };
  const action = useCaseWrite(() => { detail.reload(); reloadQueue(); });
  const item = read.kind === "ok" ? read.data.item : null;
  const status = item?.status;
  const canUpdate = writable && !action.denied && STATES.includes(status);
  const owner = canUpdate && item.assigned_to_me;
  const claim = canUpdate && !item.assigned_to_me && !item.assigned_staff_code && status !== "CLOSED";
  const nextStates = owner ? NEXT[status] : [];
  const noteText = note.trim();

  const act = async (kind, extra = {}) => {
    const allowed = kind === "claim" ? claim : owner && (
      kind === "release" || (kind === "status" && nextStates.includes(extra.status)) ||
      (kind === "note" && noteText.length > 0) || (kind === "escalate" && noteText.length >= 5)
    );
    if (!allowed) return;
    const updated = await action.run(
      () => call(path, { method: "PATCH", body: { action: kind, ...extra } }),
      (data) => data.status === "success" && data.case_id === selected && data.action === ACTION_EVENTS[kind] &&
        STATES.includes(data.case_status) && (kind !== "status" || data.case_status === extra.status) &&
        data.assigned_to_me === (kind !== "release"),
      kind === "escalate" ? "Escalation recorded in the case history." : "Case update saved and audited.",
    );
    if (updated && (kind === "note" || kind === "escalate")) setNote("");
  };

  return <section className="card pad" aria-label="Support case details" data-testid="case-detail" style={{ marginTop: 18 }}>
    <div className="row spread"><div><div className="kicker">CASE {selected}</div><h2 className="opsection">{item?.subject || "Support case"}</h2></div><button type="button" className="btn sm" onClick={close}>Close details</button></div>
    <CaseMessage message={action.message} />
    {item ? <>
      <p className="hint">{human(item.module)} · {human(item.reference_type)} {item.reference_id || ""} · Priority {human(item.priority)} · SLA {item.sla_due_at ? new Date(item.sla_due_at).toLocaleString() : "not set"}</p>
      <p><b>Status:</b> {human(item.status)} · <b>Owner:</b> {item.assigned_staff_code || "Unassigned"}</p>
      {item.internal_notes && <div className="card pad"><b>Internal notes</b><p style={{ whiteSpace: "pre-wrap" }}>{item.internal_notes}</p><p className="hint">Visible to authorized Admin staff only.</p></div>}
      {(claim || owner) && <div className="btnrow" style={{ marginTop: 12 }}>
        {claim && <button type="button" className="btn primary sm" disabled={action.busy} onClick={() => act("claim")}>Claim case</button>}
        {owner && <button type="button" className="btn sm" disabled={action.busy} onClick={() => act("release")}>Release case</button>}
        {nextStates.map((next) => <button key={next} type="button" className="btn sm" disabled={action.busy} onClick={() => act("status", { status: next })}>Set {human(next)}</button>)}
      </div>}
      {owner && <div className="card pad" style={{ marginTop: 14 }}><label className="fieldlbl" htmlFor="case-note">Internal note</label><textarea id="case-note" className="input" rows="3" maxLength="1000" value={note} disabled={action.busy} onChange={(e) => setNote(e.target.value)} /><button type="button" className="btn sm" disabled={action.busy || !noteText} onClick={() => act("note", { note: noteText })}>Add internal note</button>
        <button type="button" className="btn sm" disabled={action.busy || noteText.length < 5} onClick={() => act("escalate", { note: noteText })}>Record escalation</button><p className="hint">Escalation is recorded in the case history with its reason; this action does not change financial or service-provider operations.</p></div>}
      <h3 className="opsection" style={{ marginTop: 18 }}>Case history</h3>
      {read.data.events.length ? <div className="opslist">{read.data.events.map((event, i) => <EventLabel key={`${event.action}-${event.created_at}-${i}`} event={event} />)}</div> : <EmptyState what="case history events" />}
    </> : <CaseReadState state={read} what="case details" />}
  </section>;
}
