import React, { useEffect, useMemo, useState } from "react";
import { useScopedQueue } from "../shop-learn/useScopedQueue.jsx";
import { PageHead, EmptyState, IconLock, stateView } from "../core.jsx";
import { confirmedRoleDecision, pageRoleApplications, parseRoleApplicationQueue, roleQueuePath, ROLE_REVIEW_ROLES, ROLE_REVIEW_STATUSES } from "../role-review-contract.mjs";

const PAGE_SIZE = 10;
const ACTIONS = [
  ["approve", "Approve"],
  ["request_info", "Ask for information"],
  ["reject", "Reject"],
];
const date = (value, withTime = false) => {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleString(undefined, withTime ? {} : { dateStyle: "medium" });
};
const applicantName = (application) => application?.applicant?.legal_name || application?.applicant?.display_name || "Applicant";

function QueueFailure({ state, onRetry }) {
  if (state.kind === "expired") {
    return <div className="card stategrid" role="alert"><div><span className="chip danger">Session expired</span><div className="statetitle">Sign in again to review applications</div><div className="statebody">Your staff session ended. No review action was sent. Reopen this screen after signing in.</div></div></div>;
  }
  const view = stateView(state, { what: "role applications", need: "roles.review" });
  return <>{view}<button className="btn" style={{ minHeight: 44, marginTop: 12 }} disabled={state.kind === "loading"} onClick={onRetry}>Retry queue</button></>;
}

export default function RoleVerification({ createClient }) {
  const [status, setStatus] = useState("submitted");
  const [role, setRole] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("oldest");
  const [page, setPage] = useState(1);
  const [selectedRef, setSelectedRef] = useState(null);
  const [detailVersion, setDetailVersion] = useState(0);
  const [detail, setDetail] = useState({ kind: "idle" });
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  let path = "/api/admin/v8/roles/applications?status=submitted";
  let pathError = null;
  try { path = roleQueuePath({ status, role }); } catch (error) { pathError = error.message; }
  const st = useScopedQueue(path, createClient);
  const queueState = !createClient ? { kind: "unavailable", message: "The Admin API client is not configured for this screen." } : st;

  useEffect(() => {
    setPage(1);
    setSelectedRef(null);
    setConfirming(null);
    setReason("");
    setNotice(null);
  }, [path]);

  let sourceItems = [];
  let responseError = pathError;
  if (!responseError && queueState.kind === "ok") {
    try { sourceItems = parseRoleApplicationQueue(queueState.data); }
    catch (error) { responseError = error.message; }
  }

  const queueView = useMemo(() => pageRoleApplications(sourceItems, { query, sort, page, pageSize: PAGE_SIZE }), [sourceItems, query, sort, page]);
  const currentPage = Math.min(page, queueView.pageCount);
  const pageItems = queueView.items;
  const currentRef = selectedRef || pageItems[0]?.public_key || null;

  useEffect(() => {
    if (!currentRef || queueState.kind !== "ok") {
      setDetail({ kind: "idle" });
      return undefined;
    }
    const client = st.client;
    if (!client?.current()) {
      setDetail({ kind: "loading" });
      return undefined;
    }
    let active = true;
    setDetail({ kind: "loading" });
    client.call(`/api/admin/v8/roles/applications/${encodeURIComponent(currentRef)}`).then((result) => {
      if (!active || !client.current()) return;
      const application = result.data?.application;
      if (result.ok && application?.public_key === currentRef) setDetail({ kind: "ok", data: application });
      else if (result.ok) setDetail({ kind: "invalid", message: "The detail response did not match the selected public application reference." });
      else setDetail({ kind: result.kind || "error", message: result.message, code: result.code });
    });
    return () => { active = false; };
  }, [currentRef, queueState.kind, st.client, detailVersion]);

  const selected = detail.kind === "ok" ? detail.data : null;
  const head = <PageHead kicker="ROLES · VERIFICATION QUEUE" title="Role verification">
    <button className="btn" style={{ minHeight: 44 }} disabled={queueState.kind === "loading" || !createClient} onClick={() => { setNotice(null); setDetailVersion((value) => value + 1); st.reload(); }}>Refresh status</button>
  </PageHead>;

  const runDecision = async () => {
    if (!selected || !confirming || busy || !st.client?.current()) return;
    const cleanReason = reason.trim();
    if (confirming !== "approve" && (cleanReason.length < 5 || cleanReason.length > 600)) {
      setNotice({ bad: true, text: "Enter a clear reason between 5 and 600 characters." });
      return;
    }
    if (cleanReason.length > 600) {
      setNotice({ bad: true, text: "The reason must be no longer than 600 characters." });
      return;
    }
    const reference = selected.public_key;
    const action = confirming;
    const client = st.client;
    setBusy(true);
    setNotice(null);
    const result = await client.call(`/api/admin/v8/roles/applications/${encodeURIComponent(reference)}/decide`, {
      method: "POST",
      body: { decision: action, reason: cleanReason },
    });
    if (!client.current()) return;
    setBusy(false);
    if (result.ok) {
      const updated = confirmedRoleDecision(result.data, reference, action);
      if (!updated) {
        setNotice({ bad: true, text: "The server response did not confirm the application state and audit event. Refresh before taking another action." });
        setDetailVersion((value) => value + 1);
        st.reload();
      } else {
        setDetail({ kind: "ok", data: updated });
        setReason("");
        setConfirming(null);
        setNotice({
          text: `Server recorded ${action === "request_info" ? "an information request" : action === "approve" ? "approval" : "rejection"}. Role activation is not verified by this response.`,
        });
        st.reload();
      }
      return;
    }
    const text = result.kind === "denied" ? "You don't have permission to decide role applications."
      : result.kind === "expired" ? "Your staff session ended. No decision was recorded. Sign in again."
        : result.code === "INVALID_STATE" || result.status === 409 ? "This application changed or is no longer reviewable. Refresh its status before retrying."
          : result.kind === "unavailable" ? "The decision service is unavailable. No successful decision was confirmed; retry after refreshing."
            : result.message || "The decision wasn't recorded.";
    setNotice({ bad: true, text });
  };

  const refreshDetail = () => { setNotice(null); setDetailVersion((value) => value + 1); };
  const detailFailure = detail.kind === "expired"
    ? <div className="card stategrid" role="alert"><div><span className="chip danger">Session expired</span><div className="statetitle">Sign in again to view this application</div><div className="statebody">The detail request ended with the staff session. No review action was sent.</div></div></div>
    : detail.kind === "denied"
      ? <div className="card stategrid" role="alert"><div><span className="chip danger">Access denied</span><div className="statetitle">You cannot view this application</div><div className="statebody">The server refused the detail request. No application fields are displayed.</div></div></div>
      : detail.kind === "unavailable"
        ? <div className="card stategrid" role="status"><div><span className="chip neutral">Unavailable</span><div className="statetitle">Application details are temporarily unavailable</div><div className="statebody">{detail.message || "The Admin service could not be reached. No details are guessed."}</div><button className="btn" style={{ minHeight: 44, marginTop: 12 }} onClick={refreshDetail}>Retry details</button></div></div>
        : detail.kind === "invalid" || detail.kind === "error"
          ? <div className="card stategrid" role="alert"><div><span className="chip danger">Could not load details</span><div className="statetitle">Refresh the application record</div><div className="statebody">{detail.message || "The server response was not usable."}</div><button className="btn" style={{ minHeight: 44, marginTop: 12 }} onClick={refreshDetail}>Retry details</button></div></div>
          : <div className="card stategrid" role="status"><div><div className="spinner" style={{ margin: "0 auto" }} aria-hidden="true" /><div className="statetitle">Loading application details…</div></div></div>;

  return <>
    {head}
    {queueState.kind !== "ok" || responseError ? <QueueFailure state={responseError ? { kind: "error", message: responseError } : queueState} onRetry={() => st.reload()} /> : <>
      <div className="tabs" role="tablist" aria-label="Application status queues">
        {ROLE_REVIEW_STATUSES.map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={status === value} className={`tab${status === value ? " active" : ""}`} onClick={() => { setStatus(value); setPage(1); setSelectedRef(null); }}>{label} · {Number(queueState.data?.counts?.[value]) || 0}</button>)}
      </div>
      <div className="row" style={{ flexWrap: "wrap", alignItems: "end", gap: 10, margin: "0 0 14px" }}>
        <div style={{ flex: "2 1 230px", minWidth: 180 }}>
          <label className="fieldlbl" htmlFor="rv-search">Search this queue</label>
          <input id="rv-search" className="input" type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); setSelectedRef(null); }} placeholder="Public reference, applicant or detail" />
        </div>
        <div style={{ flex: "1 1 170px", minWidth: 150 }}>
          <label className="fieldlbl" htmlFor="rv-role">Role</label>
          <select id="rv-role" className="input" value={role} onChange={(event) => { setRole(event.target.value); setPage(1); setSelectedRef(null); }}>
            <option value="all">All roles</option>
            {ROLE_REVIEW_ROLES.map(([value, label]) => <option key={value} value={value}>{sourceItems.find((item) => item.role === value)?.label || label}</option>)}
          </select>
        </div>
        <div style={{ flex: "1 1 170px", minWidth: 150 }}>
          <label className="fieldlbl" htmlFor="rv-sort">Sort by</label>
          <select id="rv-sort" className="input" value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); setSelectedRef(null); }}>
            <option value="oldest">Oldest submitted</option>
            <option value="newest">Newest submitted</option>
            <option value="name">Applicant name</option>
          </select>
        </div>
      </div>

      {notice && <p role={notice.bad ? "alert" : "status"} className={`chip ${notice.bad ? "danger" : "ok"}`} style={{ margin: "0 0 14px", whiteSpace: "normal" }}>{notice.text}</p>}
      {sourceItems.length >= 100 && <p className="hint" role="note">This API response is capped at 100 applications. Search, sorting and page controls apply to the returned snapshot; server-side continuation is not available on this endpoint.</p>}
      {queueView.total === 0 ? <EmptyState what={query ? "matching applications" : "applications in this queue"} hint={query ? "Try a different search term or role." : status === "submitted" ? "Nothing waiting for review." : "No applications were returned for this status."} /> : <>
        <div className="split roles">
          <div className="card caselist" role="group" aria-label="Role applications">
            {pageItems.map((application) => {
              const name = applicantName(application);
              const active = currentRef === application.public_key;
              return <button key={application.public_key} type="button" aria-current={active ? "true" : undefined} className={`casecard${active ? " sel" : ""}`} aria-label={`Review application ${application.public_key} for ${name}`} style={{ display: "flex", alignItems: "center", gap: 14 }} onClick={() => { setSelectedRef(application.public_key); setNotice(null); setReason(""); setConfirming(null); }}>
                <span className="avatar" style={{ width: 40, height: 40, fontSize: 14 }} aria-hidden="true">{name[0] || "?"}</span>
                <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}><span className="ct" style={{ display: "block", margin: 0 }}>{name}</span><span className="cp" style={{ display: "block" }}>{application.label} · {application.public_key}</span></span>
                <span className="cp">{date(application.submitted_at)}</span>
              </button>;
            })}
            <div className="row spread" style={{ padding: 12, flexWrap: "wrap" }}>
              <span className="hint" aria-live="polite">Showing {Math.min((currentPage - 1) * PAGE_SIZE + 1, queueView.total)}–{Math.min(currentPage * PAGE_SIZE, queueView.total)} of {queueView.total}</span>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn" type="button" style={{ minHeight: 40 }} disabled={currentPage <= 1} onClick={() => { setPage(currentPage - 1); setSelectedRef(null); }}>Previous</button>
                <span className="hint" aria-label={`Page ${currentPage} of ${queueView.pageCount}`}>{currentPage} / {queueView.pageCount}</span>
                <button className="btn" type="button" style={{ minHeight: 40 }} disabled={currentPage >= queueView.pageCount} onClick={() => { setPage(currentPage + 1); setSelectedRef(null); }}>Next</button>
              </div>
            </div>
          </div>

          {detail.kind !== "ok" ? detailFailure : <div className="card"><div className="pad">
            <div className="row spread" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0, overflowWrap: "anywhere" }}>{applicantName(selected)} · {selected.label}</h2>
                <div style={{ color: "var(--ink-2)", fontSize: 13.5, marginTop: 6 }} aria-label="Public application reference">{selected.public_key}</div>
                <div className="chip soft" style={{ display: "inline-flex", marginTop: 8, textTransform: "capitalize" }}>{String(selected.status || "unknown").replace(/_/g, " ")}</div>
              </div>
              <button className="btn" type="button" style={{ minHeight: 44 }} onClick={refreshDetail}>Refresh status</button>
            </div>
            {selected.status === "approved" && <p className="notebox" role="status" style={{ marginTop: 14 }}>The application is approved. This response does not independently confirm an active role grant or workspace access.</p>}
            <div className="twocol" style={{ marginTop: 22 }}>
              <div>
                <div className="sectionlbl">APPLICATION</div>
                {Object.entries(selected.fields || {}).map(([key, value]) => <div className="checkline plainw" key={key}><span>{key.replace(/_/g, " ")}</span><span style={{ textAlign: "right", maxWidth: "60%", overflowWrap: "anywhere" }}>{String(value)}</span></div>)}
                <div className="notebox"><IconLock width="15" height="15" /><span>Applicant identity details are limited by the Admin API projection.</span></div>
              </div>
              <div>
                <div className="sectionlbl">CHECKS</div>
                {(selected.missing || []).length === 0 ? <div className="checkline"><span>Required fields</span><span className="cres pass">Complete</span></div>
                  : selected.missing.map((field) => <div className="checkline" key={field}><span>{String(field).replace(/_/g, " ")}</span><span className="cres fail">Missing</span></div>)}
                <div className="sectionlbl" style={{ marginTop: 16 }}>AUDIT HISTORY</div>
                {(selected.history || []).length === 0 ? <p className="hint">No audit events were returned.</p> : selected.history.map((event, index) => <div className="checkline plainw" key={`${event.at || "event"}-${index}`}><span>{event.actor || "HOWDI"} · {String(event.action || "event").replace(/_/g, " ")}{event.reason ? <><br /><span className="hint">{event.reason}</span></> : null}</span><span className="hint">{date(event.at, true)}</span></div>)}
              </div>
            </div>

            {selected.status === "submitted" ? <>
              <hr className="sep" />
              <label className="fieldlbl" htmlFor="rv-reason">Decision reason {confirming === "approve" ? "(optional; up to 600 characters)" : "(at least 5 characters, up to 600)"}</label>
              <textarea id="rv-reason" className="input" rows={3} maxLength={600} disabled={busy} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Add a concise, applicant-visible reason" style={{ height: "auto", minHeight: 88 }} />
              <div className="row" style={{ flexWrap: "wrap", marginTop: 14 }}>
                {ACTIONS.map(([action, label]) => <button key={action} type="button" className={`btn${action === "approve" ? " primary" : action === "reject" ? " danger" : ""}`} style={{ minHeight: 44 }} disabled={busy || Boolean(confirming)} onClick={() => { setConfirming(action); setNotice(null); }}>{label}</button>)}
              </div>
              {confirming && <div className="notebox" role="group" aria-label="Confirm review decision" style={{ display: "block", marginTop: 14 }}>
                <strong>Confirm {confirming === "request_info" ? "request for information" : confirming}?</strong>
                <p className="hint" style={{ margin: "6px 0 12px" }}>{confirming === "approve" ? "The server will record the application decision. Role activation will remain unverified unless a separate active-grant response is returned." : "The reason will be included in the applicant-visible review history."}</p>
                <div className="row" style={{ flexWrap: "wrap" }}>
                  <button type="button" className="btn primary" style={{ minHeight: 44 }} disabled={busy || (confirming !== "approve" && reason.trim().length < 5) || reason.trim().length > 600} onClick={runDecision}>{busy ? "Sending…" : "Confirm decision"}</button>
                  <button type="button" className="btn" style={{ minHeight: 44 }} disabled={busy} onClick={() => setConfirming(null)}>Cancel</button>
                </div>
              </div>}
              <p className="auditline">The server records the acting staff identity, decision and time. This screen displays the returned audit event.</p>
              <p className="hint">Suspension is not an application decision in this API. No Suspend action is offered without an active-role suspension contract.</p>
            </> : <p className="auditline">This application is read-only in the selected status queue. The API accepts review decisions only for submitted applications.</p>}
          </div></div>}
        </div>
      </>}
    </>}
  </>;
}
