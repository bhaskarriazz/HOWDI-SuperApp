import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLive, PageHead, stateView, EmptyState, Loading, ErrorState, IconLock, href } from "../core.jsx";
import { adminSessionBoundary, call, callBlob } from "../live.js";

// HOWDI Admin — Organisation review (Organisation OS, Admin API v1).
// Queue -> application (details, representative, evidence, history) -> four checks -> decision.
// The server decides everything: roles (reviewer / supervisor / auditor from staff grants), reviewer independence (no
// self-approval; fail closed), approval requirements, controlled reason codes and the audit trail. These controls only
// offer what the server lists in `actions`; a refusal from the server is always shown as it is.
const QUEUES = [["applied", "Submitted"], ["under_verification", "Being reviewed"], ["correction_requested", "Changes requested"]];
const STATUS = { applied: "Submitted", under_verification: "Being reviewed", correction_requested: "Changes requested", approved: "Approved", rejected: "Rejected", provisioned: "Provisioned", handed_over: "Handed over", active: "Active", suspended: "Suspended", closing: "Closing", closed: "Closed" };
const ACTION_LABEL = { under_verification: "Start review", approved: "Approve", correction_requested: "Request corrections", rejected: "Reject", provisioned: "Mark provisioned", handed_over: "Hand over", active: "Activate", suspended: "Suspend", closing: "Start closing", closed: "Close" };
const REASON_LABEL = {
  review_started: "Review started", correction_received: "Corrections received", documents_incomplete: "Documents incomplete", documents_unreadable: "Documents unreadable",
  details_mismatch: "Details don't match the documents", documents_verified: "Details and documents verified", ineligible_business: "Not eligible", documents_invalid: "Documents not acceptable",
  duplicate_application: "Duplicate application", applicant_withdrew: "Applicant withdrew", workspace_provisioned: "Workspace provisioned", handover_completed: "Handover completed",
  activation_confirmed: "Activation confirmed", suspension_resolved: "Suspension resolved", policy_violation: "Policy violation", owner_request: "Owner request", security_concern: "Security concern",
  inactivity: "Inactivity", closure_completed: "Closure completed",
};
const CHECKS = [["details_ok", "Organisation details", "Name, type, registration and address match the documents"], ["identity_ok", "Representative identity", "The HOWDI account and position are credible for this organisation"], ["contact_ok", "Verified contact", "The representative verified their phone for this application"], ["authority_ok", "Authority to represent", "The evidence shows this person may act for the organisation"]];
const REG = { gstin: "GSTIN", cin: "Company (CIN)", llpin: "LLP (LLPIN)", udyam: "Udyam", shop_establishment: "Shop & establishment", society: "Society", trust: "Trust", school_udise: "School UDISE", other: "Other", not_registered: "Not registered" };
const EVT = { registration_certificate: "Registration certificate", authorisation_letter: "Authorisation letter", board_resolution: "Board resolution", partnership_deed: "Partnership deed", trust_deed: "Trust deed", gst_certificate: "GST certificate", other: "Other document" };
const AUDIT_LABEL = { "tenant.applied": "Application submitted", "tenant.transition": "Status changed", "tenant.read": "Record viewed", "audit.read": "Audit trail viewed",
  "evidence.read": "Document opened", "evidence.added": "Document added", "tenant.resubmitted": "Application resubmitted", "evidence.blocked": "Document access refused", "review.blocked": "Decision refused (independence check)", "review.declared": "Conflict-of-interest declaration confirmed",
  "membership.invited": "Member invited", "membership.status_changed": "Membership changed", "membership.created": "Member added" };
const CONFLICT_LABEL = { reviewer_not_linked: "reviewer not linked", reviewer_identity_unavailable: "identity could not be checked", reviewer_link_cooling: "link in waiting period",
  reviewer_is_applicant: "reviewer is the applicant", reviewer_is_representative: "reviewer is the representative", reviewer_is_member: "reviewer is or was a member", reviewer_link_pending: "link awaiting approval", reviewer_identity_unverified: "identity not verified by a manager", reviewer_identity_mismatch: "linked account does not match the verified identity" };
const auditText = (e) => { const d = e.detail || {}; const x = AUDIT_LABEL[e.action] || (e.action.charAt(0).toUpperCase() + e.action.slice(1)).replace(/[._]/g, " ");
  if (e.action === "tenant.transition" && d.to) return `${x}: ${STATUS[d.from] || d.from || "—"} → ${STATUS[d.to] || d.to}`;
  if (d.conflict_code) return `${x} · ${CONFLICT_LABEL[d.conflict_code] || d.conflict_code.replace(/_/g, " ")}`; return x; };
const human = (v) => String(v || "").replace(/_/g, " ");
const dt = (t) => (t ? new Date(t).toLocaleString() : "—");
const idemKey = () => "adm-" + Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => b.toString(16).padStart(2, "0")).join("");

function Line({ k, v }) { return <div className="checkline plainw"><span>{k}</span><span style={{ textAlign: "right", maxWidth: "62%", overflowWrap: "anywhere" }}>{v || "—"}</span></div>; }

// Reviewer independence: the reviewer links their own HOWDI customer account (code to that account's phone).
function ReviewerLink() {
  const st = useLive("/api/admin/reviewer/link");
  const [phone, setPhone] = useState(""); const [code, setCode] = useState(""); const [sent, setSent] = useState(false); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(null);
  if (st.kind === "loading") return null;
  if (st.kind !== "ok") return <div className="notebox" role="status" data-testid="link-unavailable"><IconLock width="15" height="15" /><span>Your reviewer independence couldn't be checked. Decisions stay blocked until it can.</span></div>;
  const run = async (path, opts, ok) => { setBusy(true); setMsg(null); const r = await call(path, opts); setBusy(false); if (r.ok) { ok && ok(r); st.reload(); } else setMsg({ bad: true, t: r.message || "That didn't go through." }); return r; };
  const who = st.data.handle ? ` @${st.data.handle}` : "";
  const note = (id, text) => <div className="notebox" role="status" data-testid={id}><IconLock width="15" height="15" /><span>{text}</span></div>;
  if (!st.data.linked && !st.data.identity_verified) return note("identity-required", "A manager must verify your identity before you can link your HOWDI account and review applications. Until then you see the queue only.");
  if (st.data.link_status === "pending_approval") return note("link-pending", `Your HOWDI account${who} is linked and waiting for approval by another authorised staff member. Until then you see the queue only.`);
  if (st.data.linked && st.data.state === "identity_mismatch") return note("link-mismatch", "Your linked HOWDI account no longer matches your verified identity. Decisions and documents are blocked until a manager reviews it.");
  if (st.data.linked && st.data.state === "identity_unverified") return note("identity-required", "Your identity has not been verified by a manager, so decisions and documents stay blocked.");
  if (st.data.linked && !st.data.effective) return note("link-cooling", `Your HOWDI account${who} is linked but still in its waiting period (until ${dt(st.data.effective_at)}). Until then you see the queue only.`);
  if (st.data.linked) {
    return <div className="notebox" data-testid="link-ok"><IconLock width="15" height="15" /><span>Your HOWDI account{st.data.handle ? ` @${st.data.handle}` : ""} is linked. You can't decide applications you are tied to. Only another authorised staff member can change this link; every link stays on record.</span></div>;
  }
  return (
    <div className="card" data-testid="link-required" style={{ marginBottom: 14 }}><div className="pad">
      <span className="chip hold">Link required</span>
      <div className="statetitle" style={{ marginTop: 8 }}>Link your HOWDI account before reviewing</div>
      <p className="hint">HOWDI checks every decision for conflicts of interest. Enter the phone number your manager verified ({st.data.verified_phone}); we'll send a code to the HOWDI account with that number. Another authorised staff member then approves the link. Until then you see the queue only: no application details, no documents and no decisions.</p>
      <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
        <input className="input" id="link-phone" aria-label="Your verified phone number" autoComplete="tel-national" inputMode="numeric" style={{ flex: "1 1 180px", width: "auto", height: 44 }} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="10-digit mobile number" />
        <button className="btn" style={{ height: 44 }} disabled={busy || phone.length !== 10} onClick={() => run("/api/admin/reviewer/link/request", { method: "POST", body: { phone } }, () => setSent(true))}>Send code</button>
        {sent && <><input className="input" aria-label="Code sent to that phone" autoComplete="one-time-code" inputMode="numeric" style={{ flex: "0 1 120px", width: "auto", height: 44 }} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Code" />
          <button className="btn primary" style={{ height: 44 }} disabled={busy || code.length !== 4} onClick={() => run("/api/admin/reviewer/link/verify", { method: "POST", body: { code } }, () => { setSent(false); setCode(""); })}>Link account</button></>}
      </div>
      {sent && !msg && <p role="status" className="hint" style={{ marginTop: 10 }}>If that number has a HOWDI account that can be linked, a code was sent to it.</p>}
      {msg && <p role="alert" className="chip danger" style={{ marginTop: 10 }}>{msg.t}</p>}
    </div></div>
  );
}

function EvidenceViewer({ code, ev, onClose }) {
  const [st, setSt] = useState({ kind: "loading" });
  const headRef = useRef(null);
  useEffect(() => { headRef.current && headRef.current.focus(); }, []);
  useEffect(() => {
    let url = null; let live = true;
    callBlob(`/api/admin/v1/org/tenants/${code}/evidence/${ev.ref}`).then((r) => {
      if (!live) return;
      if (!r.ok) { setSt({ kind: r.kind, message: r.message }); return; }
      url = URL.createObjectURL(r.blob); setSt({ kind: "ok", url, type: r.type });
    });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [code, ev.ref]);
  return (
    <section className="card" id={`ev-${ev.ref}`} aria-label={`Document: ${ev.file_name}`} data-testid="evidence-viewer" style={{ marginTop: 12 }}><div className="pad">
      <div className="row spread"><b ref={headRef} tabIndex={-1} style={{ outlineOffset: 3 }}>{EVT[ev.evidence_type] || human(ev.evidence_type)} · {ev.file_name}</b><button className="btn sm" onClick={onClose}>Close document</button></div>
      <p className="hint">{ev.description} · added {dt(ev.added_at)} · SHA-256 {String(ev.sha256 || "").slice(0, 12)}… · opening is recorded in the audit trail.</p>
      {st.kind === "loading" && <Loading what="document" />}
      {st.kind === "denied" && <p role="alert" className="chip danger">Only reviewers and supervisors can open documents.</p>}
      {st.kind === "expired" && <p role="alert" className="chip danger">Your session ended. Sign in again to open documents.</p>}
      {st.kind !== "loading" && st.kind !== "ok" && st.kind !== "denied" && st.kind !== "expired" && <p role="alert" className="chip danger">{st.message || "The document couldn't be opened."}</p>}
      {st.kind === "ok" && (String(st.type).startsWith("image/")
        ? <img src={st.url} alt={`${EVT[ev.evidence_type] || "Document"}: ${ev.description}`} style={{ maxWidth: "100%", borderRadius: 10, border: "1px solid var(--line)" }} />
        : <iframe title={`${EVT[ev.evidence_type] || "Document"}: ${ev.file_name}`} src={st.url} style={{ width: "100%", height: 560, border: "1px solid var(--line)", borderRadius: 10, background: "#fff" }} />)}
    </div></section>
  );
}

function Detail({ code, sessionBoundary, onDecided }) {
  const st = useLive(`/api/admin/v1/org/tenants/${code}`);
  const [checks, setChecks] = useState({}); const [declared, setDeclared] = useState(false); const [reasons, setReasons] = useState({}); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(null); const [open, setOpen] = useState(null);
  const decisionPending = useRef(false);
  const mounted = useRef(false);
  const hash = window.location.hash;
  const sameStaffSession = () => mounted.current && sessionBoundary !== null && sessionBoundary === adminSessionBoundary();
  const stillReviewing = () => sameStaffSession() && window.location.hash === hash;
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  // The audit trail is requested and the server decides; a refusal falls back to the lifecycle history.
  const audit = useLive(st.kind === "ok" ? `/api/admin/v1/org/tenants/${code}/audit` : null);
  const canAudit = audit.kind === "ok";
  const openers = useRef({});
  const closeDoc = () => { const r = open && open.ref; setOpen(null); setTimeout(() => openers.current[r] && openers.current[r].focus(), 0); };
  if (st.kind === "loading") return <Loading what="application" />;
  if (st.kind !== "ok") return stateView(st, { what: "this application", need: "verification.review" }) || <ErrorState what="this application" />;
  const restricted = !!(st.data.application && st.data.application.restricted);
  const { tenant, application: app, viewer = {}, actions = [], history = [] } = st.data;
  const allChecked = CHECKS.every(([k]) => checks[k]);
  const doneCount = CHECKS.filter(([k]) => checks[k]).length;
  const decl = st.data.declaration;
  const needsDecl = (to) => !!(decl && (decl.required_for || ["approved"]).includes(to));
  // Why a decision is blocked right now (null when it may be sent). The server enforces the same rules.
  const blockedWhy = (to) => (to === "approved" && !allChecked ? (needsDecl(to) && !declared ? "Complete all four checks and confirm the declaration to approve." : "Complete all four checks to approve.")
    : needsDecl(to) && !declared ? "Confirm the conflict-of-interest declaration first." : null);
  const decide = async (a) => {
    if (decisionPending.current || !stillReviewing()) return;
    const reason = reasons[a.to] || a.reason_codes[0];
    if (blockedWhy(a.to)) { setMsg({ bad: true, t: blockedWhy(a.to) }); return; }
    decisionPending.current = true;
    setBusy(true); setMsg(null);
    let r;
    try {
      r = await call(`/api/admin/v1/org/tenants/${code}/transitions`, { method: "POST", headers: { "idempotency-key": idemKey() }, body: { to: a.to, reason_code: reason, expected_status: tenant.status, ...(a.to === "approved" ? { checks } : {}), ...(needsDecl(a.to) ? { declaration: { no_conflict: true, version: decl.version } } : {}) } });
    } finally {
      decisionPending.current = false;
      if (sameStaffSession()) setBusy(false);
    }
    // A submitted transition can settle on the server after the reviewer moves to another case.
    if (!stillReviewing()) return;
    if (r.ok) { setMsg({ t: `${ACTION_LABEL[a.to] || human(a.to)}: recorded.` }); setChecks({}); setDeclared(false); st.reload(); audit.reload && audit.reload(); onDecided && onDecided(a.to); }
    else setMsg({ bad: true, t: r.kind === "denied" ? "Your role can't make this decision. The attempt was logged." : r.kind === "expired" ? "Your session ended." : r.message || "The decision wasn't recorded." });
  };
  const rep = app && !restricted ? app.representative : null; const det = app && !restricted ? app.details : null;
  const lastReview = app && !restricted && app.reviews.length ? app.reviews[app.reviews.length - 1] : null;
  return (
    <div className="card" data-testid="org-detail"><div className="pad">
      <div className="row spread" style={{ alignItems: "flex-start" }}>
        <div style={{ flex: "1 1 240px", minWidth: 0 }}>
          <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>{tenant.name}</h2>
          <div style={{ color: "var(--ink-2)", fontSize: 13.5, marginTop: 6 }}>{tenant.code} · {human(tenant.kind)} · applied {dt(tenant.created_at)}</div>
        </div>
        <span className="chip soft" style={{ fontSize: 12.5, padding: "6px 14px" }}>{STATUS[tenant.status] || human(tenant.status)}{det && det.revision > 1 ? ` · revision ${det.revision}` : ""}</span>
      </div>
      {!viewer.independent && <div className="notebox" role="alert" data-testid="conflict" style={{ marginTop: 14 }}><IconLock width="15" height="15" /><span>{viewer.message || "Your independence for this application couldn't be established, so you can't decide it."}</span></div>}
      {tenant.status === "correction_requested" && <div className="notebox" style={{ marginTop: 14 }} data-testid="awaiting-applicant"><span>Waiting for the applicant to correct and resubmit{lastReview ? ` (requested ${dt(lastReview.decided_at)}: ${REASON_LABEL[lastReview.reason_code] || human(lastReview.reason_code)})` : ""}.</span></div>}
      {det && det.revision > 1 && tenant.status === "applied" && <div className="notebox" style={{ marginTop: 14 }} data-testid="resubmitted"><span>Resubmitted by the applicant (revision {det.revision}) after a correction request.</span></div>}
      {restricted ? <div className="notebox" style={{ marginTop: 14 }} data-testid="restricted"><IconLock width="15" height="15" /><span>Application details, the representative and documents are shown only to reviewers with a linked, active HOWDI account.</span></div>
      : !app ? <p className="hint" style={{ marginTop: 16 }}>This organisation has no verification record (created before verification was introduced).</p> : (
        <div className="twocol" style={{ marginTop: 22 }}>
          <div>
            <div className="sectionlbl" role="heading" aria-level="3">ORGANISATION</div>
            {det ? <>
              <Line k="Registered name" v={det.legal_name} /><Line k="Category" v={human(tenant.kind)} />
              <Line k="Registration" v={`${REG[det.registration_type] || human(det.registration_type)}${det.registration_number ? " · " + det.registration_number : ""}`} />
              <Line k="Address" v={`${det.address_line}, ${det.city}, ${det.state} ${det.pincode}`} />
            </> : <p className="hint">No details submitted.</p>}
            <div className="sectionlbl" role="heading" aria-level="3" style={{ marginTop: 16 }}>REPRESENTATIVE</div>
            {rep ? <>
              <Line k="HOWDI account" v={rep.handle ? "@" + rep.handle : "Handle not set"} /><Line k="Position" v={rep.position_title} />
              <Line k="Contact" v={rep.contact_verified_at ? `Phone verified ${dt(rep.contact_verified_at)}` : "Not verified"} />
              <Line k="Declared" v={dt(rep.declared_at)} /><Line k="Verification" v={human(rep.verification_status)} />
              <div className="notebox"><IconLock width="15" height="15" /><span>Phone number and e-mail stay hidden. Contact verification is a fresh code to the representative's own phone.</span></div>
            </> : <p className="hint">No representative declared.</p>}
            <div className="sectionlbl" role="heading" aria-level="3" style={{ marginTop: 16 }}>EVIDENCE OF AUTHORITY</div>
            {app.evidence.length === 0 ? <p className="hint" data-testid="no-evidence">No documents yet. Approval needs at least one.</p> : app.evidence.map((e) => (
              <div className="checkline plainw" key={e.ref}><span>{EVT[e.evidence_type] || human(e.evidence_type)} · {e.description}<br /><span className="hint">{e.file_name} · {Math.ceil((e.file_size || 0) / 1024)} KB · revision {e.revision}</span></span>
                <button className="btn sm" ref={(el) => { openers.current[e.ref] = el; }} aria-label={`${open && open.ref === e.ref ? "Hide" : "Open"} ${e.file_name}`} aria-expanded={!!(open && open.ref === e.ref)} aria-controls={open && open.ref === e.ref ? `ev-${e.ref}` : undefined}
                  onClick={() => (open && open.ref === e.ref ? closeDoc() : setOpen(e))}>{open && open.ref === e.ref ? "Hide" : "Open"}</button></div>
            ))}
            {open && <EvidenceViewer code={code} ev={open} onClose={closeDoc} />}
          </div>
          <div>
            <div className="sectionlbl" role="heading" aria-level="3">VERIFICATION CHECKS</div>
            <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }} disabled={!viewer.independent} aria-describedby="checks-progress">
              <legend className="sr-only">Mandatory verification checks</legend>
              {CHECKS.map(([k, label, hint]) => (
                <label className="checkline" key={k} style={{ cursor: viewer.independent ? "pointer" : "default", alignItems: "flex-start" }}>
                  <span><b style={{ fontWeight: 600 }}>{label}</b><br /><span className="hint" id={`chk-${k}`}>{hint}</span></span>
                  <input type="checkbox" aria-label={label} aria-describedby={`chk-${k}`} checked={!!checks[k]} onChange={(e) => setChecks({ ...checks, [k]: e.target.checked })} />
                </label>
              ))}
            </fieldset>
            <p className="hint" id="checks-progress" role="status" aria-live="polite" data-testid="checks-progress">{doneCount} of {CHECKS.length} checks complete{viewer.independent ? "" : " · checks are locked for you"}</p>
            <div className="sectionlbl" role="heading" aria-level="3" style={{ marginTop: 16 }}>DECISION HISTORY</div>
            {app.reviews.length === 0 ? <p className="hint">No decisions yet.</p> : app.reviews.map((r, i) => (
              <div className="checkline plainw" key={i}><span>{ACTION_LABEL[r.decision] || human(r.decision)} · {REASON_LABEL[r.reason_code] || human(r.reason_code)}<br /><span className="hint">{r.reviewer} · revision {r.revision}{r.decision === "approved" ? " · all checks recorded" : ""}</span></span><span className="hint">{dt(r.decided_at)}</span></div>
            ))}
          </div>
        </div>
      )}
      <hr className="sep" />
      {actions.length === 0 ? <p className="hint" data-testid="no-actions">{!viewer.independent ? "No decision is offered to you for this application (see the notice above)." : viewer.roles && viewer.roles.length ? "No decision is available to your role at this stage." : "You have no organisation review role."}</p> : (
        <div className="stack" style={{ gap: 10 }} data-testid="org-actions">
          {actions.some((a) => needsDecl(a.to)) && (
            <label className="checkline" style={{ cursor: "pointer", alignItems: "flex-start" }} data-testid="coi-declaration">
              <span><b style={{ fontWeight: 600 }}>Conflict-of-interest declaration</b> <span className="hint">· required to approve, reject or request corrections</span><br /><span className="hint" id="coi-text">{decl.text}</span></span>
              <input type="checkbox" aria-label="I confirm the conflict-of-interest declaration" aria-describedby="coi-text" checked={declared} onChange={(e) => setDeclared(e.target.checked)} />
            </label>
          )}
          {actions.map((a) => (
            <div className="row" key={a.to} style={{ flexWrap: "wrap", gap: 8 }}>
              {a.reason_codes.length > 1 && <select className="input" aria-label={`Reason for ${ACTION_LABEL[a.to] || a.to}`} style={{ flex: "1 1 220px", width: "auto", height: 44 }} value={reasons[a.to] || a.reason_codes[0]} onChange={(e) => setReasons({ ...reasons, [a.to]: e.target.value })} disabled={!viewer.independent || busy}>
                {a.reason_codes.map((c) => <option key={c} value={c}>{REASON_LABEL[c] || human(c)}</option>)}</select>}
              {/* aria-disabled keeps the button focusable so its reason is announced; the click is ignored while blocked. */}
              <button className={"btn" + (a.to === "approved" ? " primary" : a.to === "rejected" ? " danger orgrev-danger" : "")} style={{ height: 44, minWidth: 160, ...(busy || blockedWhy(a.to) ? { opacity: 0.55, cursor: "not-allowed" } : {}) }}
                aria-disabled={busy || blockedWhy(a.to) ? "true" : undefined} aria-describedby={blockedWhy(a.to) ? `why-${a.to}` : undefined}
                onClick={() => { if (busy || blockedWhy(a.to)) return; decide(a); }}>{ACTION_LABEL[a.to] || human(a.to)}</button>
              {blockedWhy(a.to) && <span className="hint" id={`why-${a.to}`}>{blockedWhy(a.to)}</span>}
            </div>
          ))}
        </div>
      )}
      {msg && <p role={msg.bad ? "alert" : "status"} aria-live={msg.bad ? "assertive" : "polite"} className={"chip " + (msg.bad ? "danger" : "ok orgrev-ok")} style={{ marginTop: 12 }} data-testid={msg.bad ? "act-error" : "act-ok"}>{msg.t}</p>}
      <p className="auditline">The server records your staff name, the decision, the reason, the checks and the time in a tamper-evident audit trail.</p>
      <div className="sectionlbl" role="heading" aria-level="3" style={{ marginTop: 18 }}>AUDIT TIMELINE</div>
      {canAudit && audit.kind === "ok" ? (audit.data.events || []).length === 0 ? <p className="hint">No events.</p> : <div data-testid="audit-timeline">
        <p className="hint">Chain {audit.data.verification && audit.data.verification.ok ? "verified" : "NOT verified"} · {audit.data.verification ? audit.data.verification.count : 0} events</p>
        {audit.data.events.map((e) => <div className="checkline plainw" key={e.seq}><span>{auditText(e)} · {e.actor ? (e.actor.kind === "howdi_admin" ? e.actor.name : e.actor.kind === "member" ? (e.actor.handle ? "@" + e.actor.handle : "member") : "system") : ""}</span><span className="hint">{dt(e.at)}</span></div>)}
      </div> : audit.kind === "loading" ? <Loading what="audit timeline" /> : (
        <div data-testid="history-fallback">
          <p className="hint">{audit.kind === "denied" ? "The full audit trail needs a supervisor or auditor role." : "The audit trail couldn't be loaded."} Lifecycle history:</p>
          {history.map((h) => <div className="checkline plainw" key={h.seq}><span>{STATUS[h.to] || human(h.to)}{h.reason_code ? " · " + (REASON_LABEL[h.reason_code] || human(h.reason_code)) : ""}</span><span className="hint">{h.by} · {dt(h.at)}</span></div>)}
        </div>
      )}
    </div></div>
  );
}

export default function OrgReview({ params }) {
  const keep = params.theme ? { theme: params.theme } : {};
  const queue = QUEUES.some(([k]) => k === params.status) ? params.status : "applied";
  const st = useLive(`/api/admin/v1/org/applications?status=${queue}`);
  const head = <PageHead kicker="ORGANISATIONS · VERIFICATION QUEUE" title="Organisation review" />;
  const tabs = (
    <nav className="tabs" aria-label="Review queues">
      {QUEUES.map(([k, label]) => <a key={k} aria-current={queue === k ? "page" : undefined} className={"tab" + (queue === k ? " active" : "")} href={href("orgs", { ...keep, ...(k === "applied" ? {} : { status: k }) })}>{label}</a>)}
    </nav>
  );
  const items = useMemo(() => (st.kind === "ok" ? st.data.applications || [] : []), [st]);
  // The open case: the one named in the address, else the first in the queue. A case stays open after a decision even when it
  // leaves this queue, so the result of the decision stays on screen.
  const selected = params.code || (items[0] && items[0].code) || null;
  const onDecided = (to) => {
    const q = QUEUES.some(([k]) => k === to) ? to : queue;
    window.location.hash = href("orgs", { ...keep, ...(q === "applied" ? {} : { status: q }), code: selected }).slice(1);
    st.reload();
  };
  const list = st.kind === "loading" ? <Loading what="applications" />
    : st.kind !== "ok" ? (st.kind === "unavailable" ? <div className="card stategrid" role="status" data-testid="unavailable"><div><span className="chip neutral">Unavailable</span><div className="statetitle">Organisation review isn't available right now</div><div className="statebody">The organisation service could not be reached or is not switched on. Nothing is shown rather than guessing.</div></div></div>
      : stateView(st, { what: "organisation applications", need: "verification.review" }))
    : items.length === 0 ? <EmptyState what="applications in this queue" hint="Nothing is waiting here." />
    : (
      <nav className="card caselist" aria-label={`Applications: ${QUEUES.find(([k]) => k === queue)[1]}`}>
        {items.map((a) => (
          <a key={a.code} className={"casecard" + (selected === a.code ? " sel" : "")} aria-current={selected === a.code ? "true" : undefined} aria-label={`${a.name}, ${a.code}, waiting ${a.waiting_hours < 48 ? a.waiting_hours + " hours" : Math.floor(a.waiting_hours / 24) + " days"}${a.resubmitted ? ", resubmitted" : ""}`}
            href={href("orgs", { ...keep, ...(queue === "applied" ? {} : { status: queue }), code: a.code })} style={{ display: "flex", alignItems: "center", gap: 14, textDecoration: "none", color: "inherit" }}>
            <span className="avatar" style={{ width: 40, height: 40, fontSize: 14 }} aria-hidden="true">{String(a.name || "?")[0]}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="ct" style={{ display: "block", margin: 0 }}>{a.name}</span>
              <span className="cp" style={{ display: "block" }}>{a.code} · {human(a.kind)}{a.documents !== undefined ? ` · ${a.documents} document${a.documents === 1 ? "" : "s"}` : ""}</span>
              {a.resubmitted && <span className="chip ok orgrev-ok" style={{ marginTop: 4, display: "inline-block" }}>Resubmitted · revision {a.revision}</span>}
            </span>
            <span className="cp">{a.waiting_hours < 48 ? `${a.waiting_hours} h` : `${Math.floor(a.waiting_hours / 24)} d`}</span>
          </a>
        ))}
        {st.data.next_cursor && <p className="hint" style={{ padding: 12 }}>More applications are waiting; decide these first.</p>}
      </nav>
    );
  const showDetail = selected && st.kind !== "denied" && st.kind !== "expired";
  const sessionBoundary = adminSessionBoundary();
  return (
    <>
      {head}
      <ReviewerLink />
      {tabs}
      {showDetail ? <div className="split roles"><div>{list}</div><Detail key={`${selected}:${sessionBoundary}`} code={selected} sessionBoundary={sessionBoundary} onDecided={onDecided} /></div> : list}
    </>
  );
}
