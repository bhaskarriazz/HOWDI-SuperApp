import React, { useRef, useState } from "react";
import { EmptyState, href, Loading, Msg, PageHead, stateView, when } from "../core.jsx";
import { holds } from "../live.js";
import { useScopedQueue } from "../shop-learn/useScopedQueue.jsx";

const path = "/api/admin/moderation";
const permission = "moderation.read";
const statuses = { OPEN: "Open", IN_REVIEW: "In review", ESCALATED: "Escalated", RESOLVED: "Resolved" };
const outcomes = { dismiss: "Dismissed", confirmed: "Confirmed" };
const reportCode = /^MOD-\d{1,15}$/;

function readState(queue, what, valid) {
  if (queue.kind === "ok" && !queue.client?.current()) return <Loading what={what} />;
  const state = queue.kind === "ok" && !valid(queue.data) ? { kind: "error" } : queue;
  return stateView(state, { what, need: permission });
}

function ReportQueue({ createClient, status, mine, report, onSelect }) {
  const query = new URLSearchParams({ limit: "50", ...(status ? { status } : {}), ...(mine ? { mine: "1" } : {}) });
  const queue = useScopedQueue(`${path}/reports?${query}`, createClient);
  const blocked = readState(queue, "moderation reports", (data) => Array.isArray(data?.items));
  return <>
    <div className="btnrow"><button className="btn sm" onClick={queue.reload}>Refresh reports</button></div>
    {blocked || (queue.data.items.length ? <div>
      <table className="tbl stackm">
        <thead><tr><th>Report</th><th>Reason</th><th>Status</th><th>Reported</th></tr></thead>
        <tbody>{queue.data.items.map((item) => <tr key={item.code}>
          <td><button className="btn sm" aria-current={report === item.code ? "true" : undefined} onClick={() => onSelect(item.code)}>{item.code}</button></td>
          <td data-l="Reason">{item.reason}</td><td data-l="Status">{statuses[item.status]}</td><td data-l="Reported">{when(item.reported_at)}</td>
        </tr>)}</tbody>
      </table>
      {queue.data.next_before && <p className="hint">Showing up to 50 reports. Filter the queue or open a report by code.</p>}
    </div> : <EmptyState what="matching reports" />)}
  </>;
}

function ReportDetail({ createClient, code, grants, me, refreshQueue }) {
  const detail = useScopedQueue(`${path}/reports/${code}`, createClient);
  const lock = useRef(false);
  const refreshFrom = useRef(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [staffCode, setStaffCode] = useState("");
  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState("");
  const [stepUp, setStepUp] = useState(false);
  const [authenticatorCode, setAuthenticatorCode] = useState("");
  const blocked = readState(detail, "report details", (data) => data?.report?.code === code && Array.isArray(data.timeline));
  if (blocked) return <>{blocked}<button className="btn sm" onClick={detail.reload}>Refresh report</button><Msg m={msg} /></>;

  const { report, evidence, timeline } = detail.data;
  const staff = me?.staff_code;
  const isAssigned = Boolean(staff && report.assigned_to?.staff_code === staff);
  const canManage = Boolean(staff && holds(grants, "moderation.manage"));
  const canAssign = Boolean(staff && holds(grants, "moderation.assign"));
  const isOpen = report.status === "OPEN" || report.status === "ESCALATED";
  const isReview = report.status === "IN_REVIEW";
  const canClaim = canManage && isOpen && !report.assigned_to && report.escalated_by?.staff_code !== staff;
  const canRelease = canManage && isReview && (isAssigned || canAssign);
  const canEscalate = canManage && isReview && isAssigned && !report.escalated_by;
  const canDecide = canManage && isReview && isAssigned;
  const canReassign = canAssign && (isOpen || isReview);
  const actionDisabled = busy || stepUp || refreshFrom.current === detail.client;

  async function submit(action, body, success) {
    const client = detail.client;
    if (lock.current || actionDisabled || !client?.current()) return;
    lock.current = true;
    setBusy(true);
    setMsg(null);
    const response = await client.call(`${path}/reports/${code}/${action}`, { method: "POST", body });
    if (!client.current()) {
      lock.current = false;
      setBusy(false);
      return;
    }
    if (response.code === "STEP_UP_REQUIRED") {
      setStepUp(true);
    } else {
      refreshFrom.current = client;
      detail.reload();
      refreshQueue();
    }
    if (response.ok && response.data?.report?.code === code) {
      setMsg({ tone: "ok", text: success });
      setStaffCode("");
      setNote("");
      setOutcome("");
    } else if (response.kind === "invalid" || response.kind === "denied") {
      setMsg({ tone: "bad", text: response.message || "The server declined this action." });
    } else {
      setMsg({ tone: "bad", text: "The result could not be confirmed. Review the refreshed report before retrying." });
    }
    lock.current = false;
    setBusy(false);
  }

  async function verifyAuthenticator(event) {
    event.preventDefault();
    const client = detail.client;
    if (lock.current || !client?.current() || !/^\d{6}$/.test(authenticatorCode)) return;
    lock.current = true;
    setBusy(true);
    setMsg(null);
    const verification = client.call("/api/admin/staff/me/step-up", { method: "POST", body: { code: authenticatorCode } });
    setAuthenticatorCode("");
    const response = await verification;
    if (client.current()) {
      if (response.ok && response.data?.status === "success") {
        setStepUp(false);
        setMsg({ tone: "ok", text: "Authenticator verified. Choose the report action to continue." });
      } else {
        setMsg({ tone: "bad", text: "Authenticator verification failed. Use a fresh code and try again." });
      }
    }
    lock.current = false;
    setBusy(false);
  }

  return <div className="card"><div className="pad">
    <div className="sectionlbl">REPORT DETAILS</div>
    <h2>{report.code} <span className="chip neutral">{statuses[report.status]}</span></h2>
    <p>{report.entity_type} · {report.reason} · {when(report.reported_at)}</p>
    {report.details && <p>{report.details}</p>}
    <p className="hint">Reporter {report.reporter} · Similar open reports {report.similar_open}</p>
    {report.assigned_to && <p>Assigned to {report.assigned_to.name} ({report.assigned_to.staff_code})</p>}
    {report.outcome && <p>{outcomes[report.outcome]}{report.outcome_note && ` · ${report.outcome_note}`}</p>}
    <div className="sectionlbl">CAPTURED EVIDENCE</div>
    {evidence ? <>
      <p className="hint">Captured {when(report.evidence_captured_at)} · Reports on this target {evidence.reports_against_target}</p>
      {evidence.target?.handle && <p>@{evidence.target.handle.replace(/^@/, "")}</p>}
      {evidence.content?.text && <blockquote>{evidence.content.text}</blockquote>}
    </> : <p className="hint">Evidence is captured when a moderator takes the report.</p>}
    <div className="sectionlbl">TIMELINE</div>
    {timeline.length ? <ul className="audit plain">{timeline.map((event, index) => <li key={index}>
      {when(event.at)} · {event.by} · {event.action}{event.to && ` · ${statuses[event.to]}`}{event.note && ` · ${event.note}`}
    </li>)}</ul> : <p className="hint">No moderation actions recorded.</p>}
    {(canReassign || canRelease || canEscalate || canDecide || canClaim) && <>
      <hr className="sep" />
      <div className="sectionlbl">MODERATION ACTIONS</div>
      {(canReassign || canRelease || canEscalate || canDecide) && <>
        <label className="fieldlbl" htmlFor="moderation-note">Review note</label>
        <textarea className="input" id="moderation-note" rows={3} maxLength={canDecide ? 500 : 300} value={note} disabled={busy} onChange={(event) => setNote(event.target.value)} />
      </>}
      {canReassign && <>
        <label className="fieldlbl" htmlFor="moderation-assignee">Assignee staff code</label>
        <input className="input" id="moderation-assignee" maxLength={20} value={staffCode} disabled={busy} onChange={(event) => setStaffCode(event.target.value)} />
      </>}
      {canDecide && <>
        <label className="fieldlbl" htmlFor="moderation-outcome">Outcome</label>
        <select className="input" id="moderation-outcome" value={outcome} disabled={busy} onChange={(event) => setOutcome(event.target.value)}>
          <option value="">Choose an outcome</option><option value="dismiss">Dismiss</option><option value="confirmed">Confirm report</option>
        </select>
      </>}
      <div className="btnrow">
        {canClaim && <button className="btn primary" disabled={actionDisabled} onClick={() => submit("claim", {}, "Report claimed.")}>Claim report</button>}
        {canReassign && <button className="btn" disabled={actionDisabled || !staffCode.trim()} onClick={() => submit("assign", { staff_code: staffCode.trim(), note: note.trim().slice(0, 300) }, "Report assigned.")}>Assign</button>}
        {canRelease && <button className="btn" disabled={actionDisabled} onClick={() => submit("release", { note: note.trim().slice(0, 300) }, "Report released.")}>Release</button>}
        {canEscalate && <button className="btn" disabled={actionDisabled || note.trim().length < 10} onClick={() => submit("escalate", { note: note.trim().slice(0, 300) }, "Report escalated.")}>Escalate</button>}
        {canDecide && <button className="btn primary" disabled={actionDisabled || !outcome || (outcome === "confirmed" && note.trim().length < 10)} onClick={() => submit("decide", { outcome, note: note.trim() }, "Decision recorded.")}>Record decision</button>}
      </div>
      {canDecide && <p className="hint">Recording a decision closes this report. A confirmed report requires a note of at least 10 characters.</p>}
      {stepUp && <form onSubmit={verifyAuthenticator}>
        <label className="fieldlbl" htmlFor="moderation-authenticator">Authenticator code</label>
        <input id="moderation-authenticator" className="input" type="password" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={authenticatorCode} disabled={busy} onChange={(event) => setAuthenticatorCode(event.target.value)} />
        <button className="btn" disabled={busy || !/^\d{6}$/.test(authenticatorCode)}>Confirm authenticator</button>
      </form>}
    </>}
    <Msg m={msg} />
  </div></div>;
}

export default function ConnectSafety({ createClient, grants, me, params }) {
  const summary = useScopedQueue(`${path}/summary`, createClient);
  const [status, setStatus] = useState("");
  const [mine, setMine] = useState(false);
  const [lookup, setLookup] = useState("");
  const [version, setVersion] = useState(0);
  const code = reportCode.test(params.report || "") ? params.report : null;
  const theme = params.theme === "dark" ? { theme: "dark" } : {};
  const select = (report) => { window.location.hash = href("x/connect", { ...theme, report }); };
  const refreshQueue = () => { setVersion((value) => value + 1); summary.reload(); };
  const blocked = readState(summary, "moderation summary", (data) => data?.counts && Object.keys(statuses).every((key) => Number.isInteger(data.counts[key])));

  return <>
    <PageHead kicker="ADMIN · CONNECT" title="Connect Safety" />
    {blocked || <div className="btnrow" aria-label="Moderation summary">
      {Object.entries(statuses).map(([key, label]) => <button className="btn sm" key={key} aria-pressed={status === key} onClick={() => setStatus((current) => current === key ? "" : key)}>{label} · {summary.data.counts[key]}</button>)}
    </div>}
    <div className="split">
      <div className="card"><div className="pad">
        <div className="sectionlbl">REPORT QUEUE</div>
        <label className="checkline"><span>Assigned to me</span><input type="checkbox" checked={mine} onChange={(event) => setMine(event.target.checked)} /></label>
        <form onSubmit={(event) => { event.preventDefault(); if (reportCode.test(lookup.trim().toUpperCase())) select(lookup.trim().toUpperCase()); }}>
          <label className="fieldlbl" htmlFor="moderation-lookup">Report code</label>
          <input className="input" id="moderation-lookup" value={lookup} maxLength={19} onChange={(event) => setLookup(event.target.value)} placeholder="MOD-123" />
          <div className="btnrow"><button className="btn sm" disabled={!reportCode.test(lookup.trim().toUpperCase())}>Open report</button></div>
        </form>
        <ReportQueue key={`${status}:${mine}:${version}`} createClient={createClient} status={status} mine={mine} report={code} onSelect={select} />
      </div></div>
      {code ? <ReportDetail key={code} createClient={createClient} code={code} grants={grants} me={me} refreshQueue={refreshQueue} /> : <EmptyState what="report selected" hint="Select a report to review its details and timeline." />}
    </div>
  </>;
}
