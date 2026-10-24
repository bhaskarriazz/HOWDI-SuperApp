import React, { useState } from "react";
import { useLive, PageHead, stateView, EmptyState, IconLock } from "../core.jsx";
import { call } from "../live.js";

// HOWDI Admin — Reviewer identities (staff.grant). Managers record each reviewer's verified identity and approve, reject or release the
// link to the HOWDI account that person uses. The server enforces every rule: nobody acts on themselves; the manager who verified an
// identity cannot approve that person's link; relinks wait the cooling period; all of it is kept in append-only history.
const METHOD = { in_person: "Checked in person", document_check: "Checked an identity document", hr_record: "Matched the HR record" };
const REASON = { account_lost: "Account lost", account_closed: "Account closed", linked_in_error: "Linked in error", staff_offboarding: "Staff offboarding", security_concern: "Security concern" };
const dt = (t) => (t ? new Date(t).toLocaleString() : "—");
const LINK = { pending_approval: ["hold", "Waiting for approval"], active: ["ok", "Active"] };

function Row({ s, methods, reasons, canApprove, onDone }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ phone: "", legal_name: "", method: methods[0] });
  const [reason, setReason] = useState(reasons[0]);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(null);
  const run = async (path, body, ok) => {
    setBusy(true); setMsg(null);
    const r = await call(path, { method: "POST", body });
    setBusy(false);
    if (r.ok) { setMsg({ t: ok }); setOpen(false); onDone(); } else setMsg({ bad: true, t: r.message || "That didn't go through." });
  };
  const id = `rid-${s.staff_code}`;
  const cooling = s.link && s.link.status === "active" && new Date(s.link.effective_at).getTime() > Date.now();
  return (
    <div className="card" data-testid={`staff-${s.staff_code}`}><div className="pad" style={{ display: "grid", gap: 10 }}>
      <div className="row spread" style={{ flexWrap: "wrap", gap: 8 }}>
        <div style={{ minWidth: 0 }}><b>{s.name}</b> <span className="hint">{s.staff_code}{s.you ? " · you" : ""}</span></div>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <span className={"chip " + (s.identity ? "ok orgrev-ok" : "neutral")}>{s.identity ? "Identity verified" : "Identity not verified"}</span>
          {s.link ? <span className={"chip " + (cooling ? "hold" : LINK[s.link.status][0] + (s.link.status === "active" ? " orgrev-ok" : ""))}>{cooling ? "Linked · waiting period" : LINK[s.link.status][1]}</span> : <span className="chip neutral">No linked account</span>}
        </div>
      </div>
      {s.identity && <p className="hint" style={{ margin: 0 }}>{s.identity.legal_name} · phone {s.identity.phone} · {METHOD[s.identity.method] || s.identity.method} by {s.identity.verified_by} on {dt(s.identity.verified_at)}</p>}
      {s.link && <p className="hint" style={{ margin: 0 }}>HOWDI account {s.link.handle ? "@" + s.link.handle : "(no handle)"} · requested {dt(s.link.requested_at)}{s.link.approved_by ? ` · approved by ${s.link.approved_by} on ${dt(s.link.approved_at)}` : ""}{cooling ? ` · decides from ${dt(s.link.effective_at)}` : ""}{s.releases ? ` · ${s.releases} earlier link${s.releases === 1 ? "" : "s"} on record` : ""}</p>}
      {s.you ? <p className="hint" style={{ margin: 0 }}><IconLock width="13" height="13" /> Another authorised staff member must act on your own identity and link.</p> : (
        <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          <button className="btn sm" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>{s.identity ? "Update verified identity" : "Verify identity"}</button>
          {s.link && s.link.status === "pending_approval" && <>
            {canApprove ? <button className="btn sm primary" disabled={busy} onClick={() => run(`/api/admin/reviewer/links/${s.staff_code}/approve`, {}, "Link approved.")}>Approve link</button>
              : <span className="hint">Approval needs the reviewer-identity approval permission.</span>}
            <select className="input" aria-label={`Reason for ${s.name}`} style={{ width: "auto", height: 36 }} value={reason} onChange={(e) => setReason(e.target.value)}>{reasons.map((r) => <option key={r} value={r}>{REASON[r] || r}</option>)}</select>
            <button className="btn sm danger orgrev-danger" disabled={busy} onClick={() => run(`/api/admin/reviewer/links/${s.staff_code}/reject`, { reason }, "Link rejected.")}>Reject link</button>
          </>}
          {s.link && s.link.status === "active" && <>
            <select className="input" aria-label={`Reason for releasing ${s.name}'s link`} style={{ width: "auto", height: 36 }} value={reason} onChange={(e) => setReason(e.target.value)}>{reasons.map((r) => <option key={r} value={r}>{REASON[r] || r}</option>)}</select>
            <button className="btn sm danger orgrev-danger" disabled={busy} onClick={() => run(`/api/admin/reviewer/links/${s.staff_code}/release`, { reason }, "Link released.")}>Release link</button>
          </>}
        </div>
      )}
      {open && !s.you && (
        <form id={id} className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); run(`/api/admin/reviewer/identities/${s.staff_code}`, f, "Identity recorded."); }}>
          <p className="hint" style={{ margin: 0 }}>Record only what you checked yourself, outside HOWDI. Changing a verified phone stops this person's decisions until their link matches it.</p>
          <label className="fieldlbl" htmlFor={`${id}-n`}>Legal name</label>
          <input id={`${id}-n`} className="input" autoComplete="off" value={f.legal_name} onChange={(e) => setF({ ...f, legal_name: e.target.value })} />
          <label className="fieldlbl" htmlFor={`${id}-p`}>Verified phone number</label>
          <input id={`${id}-p`} className="input" inputMode="numeric" autoComplete="off" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} placeholder="10-digit mobile number" />
          <label className="fieldlbl" htmlFor={`${id}-m`}>How you verified it</label>
          <select id={`${id}-m`} className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{methods.map((m) => <option key={m} value={m}>{METHOD[m] || m}</option>)}</select>
          <div className="row" style={{ gap: 8 }}><button className="btn primary" type="submit" disabled={busy || f.phone.length !== 10 || f.legal_name.trim().length < 2}>Record verified identity</button></div>
        </form>
      )}
      {msg && <p role={msg.bad ? "alert" : "status"} className={"chip " + (msg.bad ? "danger" : "ok orgrev-ok")} style={{ margin: 0, justifySelf: "start" }}>{msg.t}</p>}
    </div></div>
  );
}

export default function ReviewerIdentities() {
  const st = useLive("/api/admin/reviewer/links");
  const [q, setQ] = useState(""); const [more, setMore] = useState(false);
  const head = <PageHead kicker="ORGANISATIONS · REVIEWER INDEPENDENCE" title="Reviewer identities" />;
  if (st.kind !== "ok") return <>{head}{stateView(st, { what: "reviewer identities", need: "staff.grant" })}</>;
  const staff = st.data.staff || [];
  const pending = staff.filter((s) => s.link && s.link.status === "pending_approval");
  const needle = q.trim().toLowerCase();
  const rest = staff.filter((s) => !(s.link && s.link.status === "pending_approval")).filter((s) => !needle || s.staff_code.toLowerCase().includes(needle) || String(s.name || "").toLowerCase().includes(needle));
  const shown = more || needle ? rest : rest.slice(0, 20);
  return (
    <>
      {head}
      <div className="notebox" style={{ marginBottom: 14 }}><IconLock width="15" height="15" /><span>A reviewer can decide Organisation applications only after a manager verifies their identity, they prove their HOWDI account with that phone, and an independently authorised supervisor approves the link (never the person or their identity verifier). A relink after a release needs a fresh identity verification and a new approval, and counts only after {st.data.cooling_days} calendar days. Every step is kept on record.</span></div>
      <div className="sectionlbl" role="heading" aria-level="2">WAITING FOR APPROVAL ({pending.length})</div>
      <div className="stack" style={{ gap: 10, marginBottom: 18 }} data-testid="pending-links">
        {pending.length ? pending.map((s) => <Row key={s.staff_code} s={s} methods={st.data.methods} reasons={st.data.reasons} canApprove={!!st.data.can_approve} onDone={st.reload} />) : <EmptyState what="links waiting for approval" hint="New links appear here after the reviewer proves their account." />}
      </div>
      <div className="sectionlbl" role="heading" aria-level="2">ALL ACTIVE STAFF</div>
      <label className="sr-only" htmlFor="rid-search">Find a staff member by name or staff code</label>
      <input id="rid-search" className="input" style={{ marginBottom: 10, maxWidth: 420 }} placeholder="Find by name or staff code" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      <p className="hint" role="status" style={{ margin: "0 0 10px" }}>{needle ? `${rest.length} match${rest.length === 1 ? "" : "es"}` : `Showing ${shown.length} of ${rest.length}`}</p>
      <div className="stack" style={{ gap: 10 }}>{shown.map((s) => <Row key={s.staff_code} s={s} methods={st.data.methods} reasons={st.data.reasons} canApprove={!!st.data.can_approve} onDone={st.reload} />)}</div>
      {!needle && !more && rest.length > shown.length && <button className="btn" style={{ marginTop: 12 }} onClick={() => setMore(true)}>Show all {rest.length}</button>}
    </>
  );
}
