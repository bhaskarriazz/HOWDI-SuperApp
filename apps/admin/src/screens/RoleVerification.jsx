import React, { useEffect, useMemo, useRef, useState } from "react";
import { useScopedQueue } from "../shop-learn/useScopedQueue.jsx";
import { EmptyState, ErrorState, IconLock, Loading, PageHead, Denied, Unavailable, href } from "../core.jsx";
import {
  ROLE_APPLICATION_ROLES,
  ROLE_APPLICATION_STATES,
  buildRoleQueuePath,
  filterRoleApplications,
  expectedApplicationStatus,
  validDecisionReason,
} from "./role-queue.mjs";

const labelForDecision = { approve: "approve", reject: "reject", request_info: "request corrections" };
const statusLabels = Object.fromEntries(ROLE_APPLICATION_STATES.map(({ id, label }) => [id, label]));
const statusTone = (status) => status === "approved" ? "ok" : status === "rejected" ? "danger" : status === "info_requested" ? "hold" : "soft";

export default function RoleVerification({ createClient, params = {} }) {
  const status = ROLE_APPLICATION_STATES.some(({ id }) => id === params.status) ? params.status : "submitted";
  const role = ROLE_APPLICATION_ROLES.some(({ id }) => id === params.role) ? params.role : "";
  const path = buildRoleQueuePath({ status, role });
  const st = useScopedQueue(path, createClient);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("oldest");
  const [selectedKey, setSelectedKey] = useState(null);
  const [reason, setReason] = useState("");
  const [pendingDecision, setPendingDecision] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const submitLock = useRef(false);

  useEffect(() => {
    setQuery("");
    setSelectedKey(null);
    setReason("");
    setPendingDecision(null);
    setMessage(null);
  }, [status, role]);

  const responseValid = st.kind !== "ok" || (
    st.data && st.data.status === status && Array.isArray(st.data.items) &&
    st.data.counts && typeof st.data.counts === "object" && !Array.isArray(st.data.counts)
  );
  const result = st.kind === "ok" && !responseValid ? { kind: "error", message: "The Admin service returned an unexpected role-application queue." } : st;
  const serverItems = result.kind === "ok" ? result.data.items : [];
  const filtered = useMemo(() => filterRoleApplications(serverItems, { role, query, sort }), [serverItems, role, query, sort]);
  const current = filtered.find((application) => application.public_key === selectedKey) || filtered[0] || null;
  const head = <PageHead kicker="ROLES · APPLICATION QUEUE" title="Role applications" />;
  const counts = result.kind === "ok" ? result.data.counts : {};

  const setQueue = (nextStatus, nextRole = role) => {
    const next = { ...params, status: nextStatus };
    if (nextRole) next.role = nextRole;
    else delete next.role;
    window.location.hash = href("roles", next).slice(1);
  };

  const chooseDecision = (decision) => {
    if (!current || busy || !st.client?.current()) return;
    if (!validDecisionReason(decision, reason)) {
      setMessage({ bad: true, text: "Add at least five characters of reason text before requesting corrections or rejecting." });
      return;
    }
    setMessage(null);
    setPendingDecision(decision);
  };

  const confirmDecision = async () => {
    if (!current || !pendingDecision || submitLock.current || !st.client?.current()) return;
    submitLock.current = true;
    setBusy(true);
    setMessage(null);
    const decision = pendingDecision;
    const response = await st.client.call(`/api/admin/v8/roles/applications/${encodeURIComponent(current.public_key)}/decide`, {
      method: "POST",
      body: { decision, reason: reason.trim() },
    });
    submitLock.current = false;
    if (!st.client.current()) return;
    setBusy(false);
    if (response.ok) {
      const expected = expectedApplicationStatus(decision);
      if (response.data?.application?.status !== expected) {
        setMessage({ bad: true, text: "The Admin service did not confirm the requested status. The queue is being refreshed before any further action." });
        setPendingDecision(null);
        st.reload();
        return;
      }
      setReason("");
      setSelectedKey(null);
      setPendingDecision(null);
      setMessage({ text: `The server confirmed this application is ${statusLabels[expected]}. The queue is refreshed from the server.` });
      st.reload();
      return;
    }
    setPendingDecision(null);
    setMessage({ bad: true, text: response.kind === "denied" ? "You don't have permission to decide role applications." : response.kind === "expired" ? "Your staff session ended. Sign in again before reviewing this application." : response.message || "The decision wasn't recorded. Refresh and check the current application status." });
  };

  let content;
  if (result.kind === "loading") content = <Loading what="role applications" />;
  else if (result.kind === "denied") content = <Denied need="roles.review" why="The Admin service refused access to this role-application queue." />;
  else if (result.kind === "expired") content = <Unavailable what="Role application access" detail="Your staff session has ended. Sign in again to continue reviewing applications." />;
  else if (result.kind === "unavailable") content = <><Unavailable what="Role application queue" detail={result.message || "The Admin service could not be reached. No application changes were made."} /><button className="btn" type="button" onClick={st.reload}>Retry</button></>;
  else if (result.kind !== "ok") content = <><ErrorState what="role applications" message={result.message || "The queue response was invalid."} /><button className="btn" type="button" onClick={st.reload}>Retry</button></>;
  else {
    const countFor = (id) => Number.isSafeInteger(Number(counts[id])) && Number(counts[id]) >= 0 ? Number(counts[id]) : "—";
    content = <>
      <nav className="tabs role-status-tabs" aria-label="Application status queues">
        {ROLE_APPLICATION_STATES.map(({ id, label }) => (
          <a key={id} aria-current={status === id ? "page" : undefined} className={"tab" + (status === id ? " active" : "")} href={href("roles", { ...params, status: id })}>
            {label} <span aria-label={`${countFor(id)} applications`}>{countFor(id)}</span>
          </a>
        ))}
      </nav>
      {message && <p role={message.bad ? "alert" : "status"} aria-live={message.bad ? "assertive" : "polite"} className={"chip " + (message.bad ? "danger" : "ok")} style={{ margin: "0 0 14px" }}>{message.text}</p>}
      <div className="row role-queue-controls" style={{ marginBottom: 14, alignItems: "end" }}>
        <label className="flabel" style={{ margin: 0, flex: "1 1 220px" }}>
          Search loaded results
          <input className="input" type="search" maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Applicant or public application reference" aria-label="Search loaded role applications" />
        </label>
        <label className="flabel" style={{ margin: 0, flex: "1 1 180px" }}>
          Application role
          <select className="input" value={role} aria-label="Filter by application role" onChange={(event) => setQueue(status, event.target.value)}>
            <option value="">All supported roles</option>
            {ROLE_APPLICATION_ROLES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="flabel" style={{ margin: 0, flex: "0 1 170px" }}>
          Sort loaded results
          <select className="input" value={sort} aria-label="Sort loaded role applications" onChange={(event) => setSort(event.target.value)}>
            <option value="oldest">Oldest submission first</option>
            <option value="newest">Newest submission first</option>
          </select>
        </label>
        <button className="btn" type="button" onClick={st.reload}>Refresh queue</button>
      </div>
      <p className="hint" style={{ marginTop: 0 }}>
        The current Admin contract returns at most 100 records per queue and supports Teacher, Institute/College and Startup applications. Search and sorting apply to those loaded records. Assigned, Active, Suspended and Expired queues are not exposed by this endpoint.
      </p>
      {filtered.length === 0 ? <EmptyState what={query || role ? "matching applications" : `${statusLabels[status].toLowerCase()} applications`} hint={query || role ? "Clear the search or role filter, or choose another status." : "Nothing is waiting in this server-confirmed queue."} /> : (
        <div className="split roles role-queue-layout">
          <div className="card caselist" role="group" aria-label={`${statusLabels[status]} applications`}>
            {filtered.map((application) => {
              const name = (application.applicant && (application.applicant.legal_name || application.applicant.display_name)) || "Applicant";
              const selected = current?.public_key === application.public_key;
              return <button key={application.public_key} type="button" className={"casecard" + (selected ? " sel" : "")} style={{ display: "flex", alignItems: "center", gap: 14 }} aria-label={`Review application ${application.public_key}`} aria-current={selected ? "true" : undefined} onClick={() => { setSelectedKey(application.public_key); setReason(""); setPendingDecision(null); setMessage(null); }}>
                <span className="avatar" style={{ width: 40, height: 40, fontSize: 14 }} aria-hidden="true">{String(name || "?")[0]}</span>
                <span style={{ flex: 1, minWidth: 0 }}><span className="ct" style={{ display: "block", margin: 0 }}>{name}</span><span className="cp" style={{ display: "block" }}>{application.label}</span><span className={`chip ${statusTone(application.status)}`}>{statusLabels[application.status] || application.status}</span></span>
                <span className="cp">{application.submitted_at ? new Date(application.submitted_at).toLocaleDateString() : ""}</span>
              </button>;
            })}
          </div>
          {current && <div className="card"><div className="pad">
            <div className="row spread" style={{ alignItems: "flex-start" }}>
              <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>{(current.applicant && (current.applicant.legal_name || current.applicant.display_name)) || "Applicant"} · {current.label}</h2>
                <div style={{ color: "var(--ink-2)", fontSize: 13.5, marginTop: 6 }}>{current.public_key}</div>
              </div>
              <span className={`chip ${statusTone(current.status)}`}>{statusLabels[current.status] || current.status}</span>
            </div>
            <div className="twocol" style={{ marginTop: 22 }}>
              <div>
                <div className="sectionlbl">APPLICATION DETAILS</div>
                {Object.entries(current.fields || {}).length === 0 ? <p className="hint">No application fields were returned.</p> : Object.entries(current.fields || {}).map(([key, value]) => <div className="checkline plainw" key={key}><span>{key.replace(/_/g, " ")}</span><span style={{ textAlign: "right", maxWidth: "60%", overflowWrap: "anywhere" }}>{String(value)}</span></div>)}
                <div className="notebox"><IconLock width="15" height="15" /><span>Contact details remain hidden by the server unless the review contract authorizes them.</span></div>
                <p className="hint">This role-application API does not return document attachments. Document review remains unavailable here.</p>
              </div>
              <div>
                <div className="sectionlbl">REQUIRED FIELDS</div>
                {(current.missing || []).length === 0 ? <div className="checkline"><span>Required fields</span><span className="cres pass">Complete</span></div> : current.missing.map((field) => <div className="checkline" key={field}><span>{String(field).replace(/_/g, " ")}</span><span className="cres fail">Missing</span></div>)}
                <div className="sectionlbl" style={{ marginTop: 16 }}>AUDIT TIMELINE</div>
                {(current.history || []).length === 0 ? <p className="hint">No review events were returned.</p> : current.history.map((event, index) => <div className="checkline plainw" key={`${event.at || "event"}-${index}`}><span>{event.actor} · {event.action}{event.reason ? ` · ${event.reason}` : ""}</span><span className="hint">{event.at ? new Date(event.at).toLocaleString() : ""}</span></div>)}
              </div>
            </div>
            {status === "submitted" && <>
              <hr className="sep" />
              <label className="fieldlbl" htmlFor="rv-reason" style={{ marginTop: 0 }}>Reason text (required for corrections or rejection)</label>
              {Array.isArray(current.reject_templates) && current.reject_templates.length > 0 && <label className="flabel" htmlFor="rv-template">Suggested reason from the server
                <select id="rv-template" className="input" value="" onChange={(event) => { if (event.target.value) setReason(event.target.value); }}>
                  <option value="">Choose a server-provided suggestion</option>
                  {current.reject_templates.map((template) => <option key={template} value={template}>{template}</option>)}
                </select>
              </label>}
              <div className="row" style={{ flexWrap: "wrap" }}>
                <input id="rv-reason" className="input" style={{ flex: "1 1 220px", width: "auto", height: 44 }} maxLength={600} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Describe what needs attention" aria-describedby="rv-reason-help" />
                <button className="btn" type="button" disabled={busy} onClick={() => chooseDecision("request_info")}>Request corrections</button>
                <button className="btn danger" type="button" disabled={busy} onClick={() => chooseDecision("reject")}>Reject</button>
                <button className="btn primary" type="button" disabled={busy} onClick={() => chooseDecision("approve")}>Approve</button>
              </div>
              <p id="rv-reason-help" className="auditline">The API records free-text reasons and the server-provided timeline. It has no structured reason-code field. Approval, role grants and workspace access remain server-controlled.</p>
              {pendingDecision && <div className="notebox" role="group" aria-label="Confirm application decision" style={{ marginTop: 14 }}>
                <div style={{ flex: 1, minWidth: 200 }}><b>Confirm {labelForDecision[pendingDecision]}?</b><div className="hint">This sends the selected decision to the Admin API. The status shown after confirmation comes from its response.</div></div>
                <button className="btn" type="button" disabled={busy} onClick={() => setPendingDecision(null)}>Cancel</button>
                <button className={"btn " + (pendingDecision === "reject" ? "danger" : "primary")} type="button" disabled={busy} onClick={confirmDecision}>{busy ? "Sending…" : `Confirm ${labelForDecision[pendingDecision]}`}</button>
              </div>}
            </>}
          </div></div>}
        </div>
      )}
    </>;
  }

  return <>{head}{content}</>;
}
