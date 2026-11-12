import React, { useState } from "react";
import { useLive, PageHead, stateView, EmptyState, IconLock } from "../core.jsx";
import {useScopedQueue} from "../shop-learn/useScopedQueue.jsx";

export default function RoleVerification({createClient}) {
  const [tab, setTab] = useState("all");
  const [sel, setSel] = useState(null);
  const st = useScopedQueue("/api/admin/v8/roles/applications?status=submitted",createClient);
  const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(null);
  const head = <PageHead kicker="ROLES · VERIFICATION QUEUE" title="Role verification" />;
  const sv = stateView(st, { what: "role applications", need: "roles.review" });
  if (sv) return <>{head}{sv}</>;
  const items = st.data.items || [];
  const roles = [...new Map(items.map((a) => [a.role, a.label])).entries()];
  const list = items.filter((a) => tab === "all" || a.role === tab);
  const cur = list.find((a) => a.public_key === sel) || list[0];
  const decide = async (decision) => {
    if (decision !== "approve" && reason.trim().length < 5) { setMsg({ bad: true, t: "Give the applicant a clear reason (at least 5 characters)." }); return; }
    if (!st.client?.current() || busy) return;
    setBusy(true); setMsg(null);
    const r = await st.client.call(`/api/admin/v8/roles/applications/${cur.public_key}/decide`, { method: "POST", body: { decision, reason: reason.trim() } });
    if (!st.client.current()) return;
    setBusy(false);
    if (r.ok) { setReason(""); setSel(null); setMsg({ t: "Decision recorded: " + decision.replace("_", " ") + "." }); st.reload(); }
    else setMsg({ bad: true, t: r.kind === "denied" ? "You don't have permission to decide role applications." : r.kind === "expired" ? "Your session ended." : r.message || "The decision wasn't recorded." });
  };
  return (
    <>
      {head}
      <div className="tabs" role="tablist" aria-label="Role types">
        <button role="tab" aria-selected={tab === "all"} className={"tab" + (tab === "all" ? " active" : "")} onClick={() => { setTab("all"); setSel(null); }}>All · {items.length}</button>
        {roles.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={"tab" + (tab === id ? " active" : "")} onClick={() => { setTab(id); setSel(null); }}>{label} · {items.filter((a) => a.role === id).length}</button>
        ))}
      </div>
      {msg && <p role={msg.bad ? "alert" : "status"} className={"chip " + (msg.bad ? "danger" : "ok")} style={{ margin: "0 0 14px" }}>{msg.t}</p>}
      {list.length === 0 ? <EmptyState what="role applications" hint="Nothing waiting for review." /> : (
        <div className="split roles">
          <div className="card caselist" role="group" aria-label="Applications">
            {list.map((a) => {
              const nm = (a.applicant && (a.applicant.legal_name || a.applicant.display_name)) || "Applicant";
              return (
                <button key={a.public_key} className={"casecard" + (cur && cur.public_key === a.public_key ? " sel" : "")} aria-label={"Review application " + a.public_key}
                  aria-current={cur && cur.public_key === a.public_key ? "true" : undefined} style={{ display: "flex", alignItems: "center", gap: 14 }}
                  onClick={() => { setSel(a.public_key); setReason(""); setMsg(null); }}>
                  <span className="avatar" style={{ width: 40, height: 40, fontSize: 14 }} aria-hidden="true">{nm[0]}</span>
                  <span style={{ flex: 1, minWidth: 0 }}><span className="ct" style={{ display: "block", margin: 0 }}>{nm}</span><span className="cp" style={{ display: "block" }}>{a.label}</span></span>
                  <span className="cp">{a.submitted_at ? new Date(a.submitted_at).toLocaleDateString() : ""}</span>
                </button>
              );
            })}
          </div>
          {cur && (
            <div className="card"><div className="pad">
              <div className="row spread" style={{ alignItems: "flex-start" }}>
                <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                  <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>{(cur.applicant && (cur.applicant.legal_name || cur.applicant.display_name)) || "Applicant"} · {cur.label}</h2>
                  <div style={{ color: "var(--ink-2)", fontSize: 13.5, marginTop: 6 }}>{cur.public_key}</div>
                </div>
                <span className="chip soft" style={{ fontSize: 12.5, padding: "6px 14px" }}>Phone hidden</span>
              </div>
              <div className="twocol" style={{ marginTop: 22 }}>
                <div>
                  <div className="sectionlbl">APPLICATION</div>
                  {Object.entries(cur.fields || {}).map(([k, v]) => (<div className="checkline plainw" key={k}><span>{k.replace(/_/g, " ")}</span><span style={{ textAlign: "right", maxWidth: "60%", overflowWrap: "anywhere" }}>{String(v)}</span></div>))}
                  <div className="notebox"><IconLock width="15" height="15" /><span>Identity details stay hidden unless a decision needs them.</span></div>
                </div>
                <div>
                  <div className="sectionlbl">CHECKS</div>
                  {(cur.missing || []).length === 0 ? <div className="checkline"><span>Required fields</span><span className="cres pass">Complete</span></div>
                    : cur.missing.map((m) => <div className="checkline" key={m}><span>{String(m).replace(/_/g, " ")}</span><span className="cres fail">Missing</span></div>)}
                  <div className="sectionlbl" style={{ marginTop: 16 }}>HISTORY</div>
                  {(cur.history || []).length === 0 ? <p className="hint">No events yet.</p> : cur.history.map((h, i) => <div className="checkline plainw" key={i}><span>{h.actor} · {h.action}</span><span className="hint">{h.at ? new Date(h.at).toLocaleString() : ""}</span></div>)}
                </div>
              </div>
              <hr className="sep" />
              <label className="fieldlbl" htmlFor="rv-reason" style={{ marginTop: 0 }}>Reason (required to reject or ask for more)</label>
              <div className="row" style={{ flexWrap: "wrap" }}>
                <input id="rv-reason" className="input" style={{ flex: "1 1 220px", width: "auto", height: 44 }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Document unreadable" />
                <button className="btn" style={{ height: 44 }} disabled={busy} onClick={() => decide("request_info")}>Ask for info</button>
                <button className="btn danger" style={{ height: 44, flex: "0 0 130px" }} disabled={busy} onClick={() => decide("reject")}>Reject</button>
                <button className="btn primary" style={{ height: 44, flex: "0 0 130px" }} disabled={busy} onClick={() => decide("approve")}>Approve</button>
              </div>
              <p className="auditline">Your name, role and the time are written to the audit trail by the server.</p>
            </div></div>
          )}
        </div>
      )}
    </>
  );
}
