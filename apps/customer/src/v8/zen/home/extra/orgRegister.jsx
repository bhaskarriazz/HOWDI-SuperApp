// Organisation registration and verification (ORG001 section).
// Apply: organisation details (name, type, registration, address), your position, an authority declaration and a fresh code
// to your own phone (verified contact). Then add evidence of authority (PDF/JPG/PNG/WEBP, up to 4 MB, never changed afterwards).
// HOWDI reviews it: the applicant sees the decision and the reason in plain words (never the reviewer's identity). After a
// correction request the applicant updates the details, adds documents, verifies the phone again and resubmits. A rejection is
// final for that application; a new application is possible. Nothing here grants a role: the verified representative becomes
// Owner only at handover. Reads and writes use the SHARED lifecycle; writes are never replayed automatically.
import { useEffect, useState } from "react";
import { ZBtn, ZCard, ZField, ZInput, ZList, ZNote, ZRow, ZSection, ZI } from "../../ZenKit.jsx";
import { useLifecycle } from "../../../lifecycle/useLifecycle.js";
import { LifecycleStatus } from "../../../lifecycle/LifecycleStatus.jsx";
import { jsonWrite, writeStatusView } from "../../../../components/onboardingWrite.js";

const KIND_LABEL = { store: "Store or shop", school: "School", college: "College", startup: "Startup", other: "Other organisation" };
const STATUS_LABEL = {
  applied: "Submitted · waiting for review", under_verification: "Being reviewed", correction_requested: "Changes requested",
  approved: "Approved · being set up", provisioned: "Being set up", handed_over: "Ready to open", active: "Active",
  rejected: "Not approved", suspended: "Suspended", closing: "Closing", closed: "Closed",
};
const REP_LABEL = { pending: "Your representative declaration is waiting for verification", verified: "You are the verified representative", rejected: "Representative declaration not verified" };
const REG_TYPES = [["gstin", "GSTIN"], ["cin", "Company (CIN)"], ["llpin", "LLP (LLPIN)"], ["udyam", "Udyam registration"], ["shop_establishment", "Shop & establishment licence"], ["society", "Registered society"], ["trust", "Registered trust"], ["school_udise", "School UDISE code"], ["other", "Other registration"], ["not_registered", "Not registered"]];
const EVIDENCE_TYPES = [["registration_certificate", "Registration certificate"], ["authorisation_letter", "Authorisation letter"], ["board_resolution", "Board resolution"], ["partnership_deed", "Partnership deed"], ["trust_deed", "Trust deed"], ["gst_certificate", "GST certificate"], ["other", "Other document"]];
const EMPTY = { legal_name: "", registration_type: "gstin", registration_number: "", address_line: "", city: "", state: "", pincode: "" };
const selectStyle = { width: "100%", minHeight: 44, borderRadius: 12, border: "1px solid var(--z-line, #dbe6ff)", background: "var(--z-card, #fff)", color: "inherit", padding: "0 10px", font: "inherit" };

const useWrite = () => useLifecycle({ kind: "write", method: "POST", signedIn: true });
const post = (ctx, path, body, signal) => jsonWrite(`${ctx.apiBase || ""}${path}`, { method: "POST", headers: ctx.headers ? ctx.headers() : {}, body }, signal);
const detailsOk = (d) => d.legal_name.trim().length >= 2 && (d.registration_type === "not_registered" || /^[A-Za-z0-9/-]{3,40}$/.test(d.registration_number.trim())) && d.address_line.trim().length >= 3 && d.city.trim().length >= 2 && d.state.trim().length >= 2 && /^[1-9][0-9]{5}$/.test(d.pincode);

function DetailsFields({ d, set, disabled }) {
  const f = (k) => (e) => set({ ...d, [k]: e.target.value });
  return <>
    <ZField label="Registered (legal) name"><ZInput value={d.legal_name} maxLength={160} onChange={f("legal_name")} disabled={disabled} /></ZField>
    <ZField label="Registration type"><select style={selectStyle} value={d.registration_type} onChange={f("registration_type")} disabled={disabled}>{REG_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></ZField>
    {d.registration_type !== "not_registered" && <ZField label="Registration number"><ZInput value={d.registration_number} maxLength={40} onChange={f("registration_number")} disabled={disabled} autoCapitalize="characters" /></ZField>}
    <ZField label="Address"><ZInput value={d.address_line} maxLength={200} onChange={f("address_line")} disabled={disabled} autoComplete="street-address" /></ZField>
    <ZField label="City"><ZInput value={d.city} maxLength={80} onChange={f("city")} disabled={disabled} autoComplete="address-level2" /></ZField>
    <ZField label="State"><ZInput value={d.state} maxLength={80} onChange={f("state")} disabled={disabled} autoComplete="address-level1" /></ZField>
    <ZField label="PIN code"><ZInput value={d.pincode} inputMode="numeric" maxLength={6} onChange={(e) => set({ ...d, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })} disabled={disabled} autoComplete="postal-code" /></ZField>
  </>;
}

// A fresh code to the applicant's own phone (verified contact). Shown inline; never sent anywhere else.
function ContactCode({ ctx, code, setCode, disabled }) {
  const life = useWrite(); const [sent, setSent] = useState(false);
  const view = writeStatusView(life);
  const send = async () => { const r = await life.run((s) => post(ctx, "/api/v8/org/applications/contact-code", {}, s)); if (r?.ok) setSent(true); };
  return <div style={{ display: "grid", gap: 6 }}>
    <ZBtn kind="sec" type="button" onClick={send} disabled={disabled || life.phase === "loading"}>{sent ? "Send a new code" : "Send a code to my phone"}</ZBtn>
    {sent && <ZField label="Code from your phone (4 digits)"><ZInput inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))} disabled={disabled} /></ZField>}
    {view.state && <LifecycleStatus state={view.state} text={view.text} variant="inline" method="POST" onRetry={send} />}
  </div>;
}

function EvidenceUpload({ ctx, app, onDone }) {
  const life = useWrite(); const [type, setType] = useState("authorisation_letter"); const [desc, setDesc] = useState(""); const [file, setFile] = useState(null); const [local, setLocal] = useState("");
  const view = writeStatusView(life);
  const pick = (e) => {
    setLocal(""); const f = e.target.files && e.target.files[0]; if (!f) { setFile(null); return; }
    if (f.size > 4 * 1024 * 1024) { setLocal("The file must be 4 MB or smaller."); setFile(null); return; }
    const rd = new FileReader(); rd.onload = () => setFile({ name: f.name, dataUrl: String(rd.result) }); rd.onerror = () => setLocal("That file couldn't be read."); rd.readAsDataURL(f);
  };
  const send = async () => {
    setLocal("");
    if (!file) { setLocal("Choose a file."); return; }
    if (desc.trim().length < 3) { setLocal("Say what the document shows."); return; }
    const r = await life.run((s) => post(ctx, "/api/v8/org/applications/evidence", { code: app.code, evidence_type: type, description: desc.trim(), file }, s));
    if (r?.ok) { setDesc(""); setFile(null); onDone?.(); }
  };
  return <div style={{ display: "grid", gap: 8 }} data-testid="org-evidence">
    <b>Add evidence of your authority</b>
    <ZField label="Document type"><select style={selectStyle} value={type} onChange={(e) => setType(e.target.value)}>{EVIDENCE_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></ZField>
    <ZField label="What the document shows"><ZInput value={desc} maxLength={200} onChange={(e) => setDesc(e.target.value)} /></ZField>
    <label style={{ display: "grid", gap: 4 }}><span>File (PDF, JPG, PNG or WEBP, up to 4 MB)</span><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={pick} /></label>
    <ZBtn onClick={send} disabled={life.phase === "loading"}>{life.phase === "loading" ? "Uploading…" : "Upload document"}</ZBtn>
    {local && <ZNote kind="err"><span>{local}</span></ZNote>}
    {view.state && <LifecycleStatus state={view.state} text={view.text} variant="inline" method="POST" onRetry={send} />}
  </div>;
}

function Resubmit({ ctx, app, onDone }) {
  const life = useWrite();
  const [d, setD] = useState({ ...EMPTY, ...(app.details || {}), registration_number: app.details?.registration_number || "" });
  const [position, setPosition] = useState(app.representative?.position_title || ""); const [code, setCode] = useState(""); const [local, setLocal] = useState("");
  const view = writeStatusView(life);
  const send = async () => {
    setLocal("");
    if (!detailsOk(d) || position.trim().length < 2) { setLocal("Complete the details above."); return; }
    if (code.length !== 4) { setLocal("Enter the 4-digit code from your phone."); return; }
    const r = await life.run((s) => post(ctx, "/api/v8/org/applications/resubmit", { code: app.code, details: { ...d, registration_number: d.registration_type === "not_registered" ? null : d.registration_number.trim() }, position_title: position.trim(), contact_code: code }, s));
    if (r?.ok) onDone?.();
  };
  return <div style={{ display: "grid", gap: 8 }} data-testid="org-resubmit">
    <b>Update and resubmit</b>
    <DetailsFields d={d} set={setD} disabled={life.phase === "loading"} />
    <ZField label="Your position in the organisation"><ZInput value={position} maxLength={80} onChange={(e) => setPosition(e.target.value)} /></ZField>
    <ContactCode ctx={ctx} code={code} setCode={setCode} disabled={life.phase === "loading"} />
    <ZBtn onClick={send} disabled={life.phase === "loading"}>{life.phase === "loading" ? "Resubmitting…" : "Resubmit application"}</ZBtn>
    {local && <ZNote kind="err"><span>{local}</span></ZNote>}
    {view.state && <LifecycleStatus state={view.state} text={view.text} variant="inline" method="POST" onRetry={send} />}
  </div>;
}

export function RegisterOrganisation({ ctx, onChanged }) {
  const listLife = useLifecycle({ kind: "read", method: "GET", signedIn: true });
  const applyLife = useWrite();
  const [kind, setKind] = useState("store"); const [name, setName] = useState(""); const [d, setD] = useState(EMPTY);
  const [position, setPosition] = useState(""); const [declared, setDeclared] = useState(false); const [code, setCode] = useState("");
  const [done, setDone] = useState(null); const [local, setLocal] = useState(""); const [open, setOpen] = useState(null);

  const load = () => listLife.run(async (signal) => {
    try { const r = await fetch(`${ctx.apiBase || ""}/api/v8/org/applications`, { headers: ctx.headers ? ctx.headers() : {}, signal }); return { ok: r.ok, status: r.status, json: await r.json().catch(() => ({})) }; }
    catch (e) { return { ok: false, status: 0, aborted: e?.name === "AbortError", json: {} }; }
  });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const data = listLife.phase === "done" && listLife.result?.ok ? listLife.result.json : null;
  const kinds = data?.kinds?.length ? data.kinds : ["store"];
  const apps = data?.applications || [];
  const listKey = listLife.phase === "failed" ? listLife.key : (listLife.phase === "loading" && listLife.stage === "slow" ? "slow" : null);
  const notReady = listLife.phase === "failed" && (listLife.result?.status === 503 || listLife.result?.status === 404);
  const busy = applyLife.phase === "loading";
  const valid = name.trim().length >= 2 && position.trim().length >= 2 && declared && kinds.includes(kind) && detailsOk(d) && code.length === 4;

  const submit = async (e) => {
    e.preventDefault(); setLocal("");
    if (!valid) { setLocal(code.length !== 4 ? "Verify your phone number with the 4-digit code." : "Complete every field and the declaration."); return; }
    setDone(null);
    const res = await applyLife.run((signal) => post(ctx, "/api/v8/org/applications", {
      kind, name: name.trim(), position_title: position.trim(), authority_declared: true, contact_code: code,
      details: { ...d, registration_number: d.registration_type === "not_registered" ? null : d.registration_number.trim() },
    }, signal));
    if (res?.ok) { setDone(res.json?.application || {}); setName(""); setPosition(""); setDeclared(false); setCode(""); setD(EMPTY); setOpen(res.json?.application?.code || null); load(); onChanged?.(); }
  };
  const view = writeStatusView(applyLife);

  if (notReady) return <ZSection title="Register an organisation"><ZNote kind="info"><span>Organisation registration isn't available here yet.</span></ZNote></ZSection>;
  return <>
    <ZSection title="Register an organisation">
      <ZCard>
        <form data-testid="org-register" style={{ display: "grid", gap: 10 }} onSubmit={submit} noValidate>
          <fieldset style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 6 }}>
            <legend style={{ fontWeight: 600, marginBottom: 4 }}>Type of organisation</legend>
            {kinds.map((k) => <label key={k} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="radio" name="org-kind" value={k} checked={kind === k} onChange={() => setKind(k)} disabled={busy} />{KIND_LABEL[k] || k}
            </label>)}
          </fieldset>
          <ZField label="Organisation name"><ZInput value={name} maxLength={120} onChange={(e) => setName(e.target.value)} disabled={busy} autoComplete="organization" /></ZField>
          <DetailsFields d={d} set={setD} disabled={busy} />
          <ZField label="Your position in the organisation (for example Owner, Proprietor, Principal)"><ZInput value={position} maxLength={80} onChange={(e) => setPosition(e.target.value)} disabled={busy} autoComplete="organization-title" /></ZField>
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} disabled={busy} style={{ marginTop: 3 }} />
            <span>I am authorised to represent this organisation. HOWDI will verify this before the organisation is opened.</span>
          </label>
          <ContactCode ctx={ctx} code={code} setCode={setCode} disabled={busy} />
          <ZBtn type="submit" disabled={busy}>{busy ? "Submitting…" : "Submit application"}</ZBtn>
          {local && <ZNote kind="err"><span>{local}</span></ZNote>}
          {view.state && <LifecycleStatus state={view.state} text={view.text} variant="inline" method="POST" onRetry={() => submit({ preventDefault() {} })} />}
          {done && <ZNote kind="info"><span role="status">Application submitted{done.code ? ` (${done.code})` : ""}. Next, add evidence of your authority below.</span></ZNote>}
        </form>
      </ZCard>
    </ZSection>
    <ZSection title="Your applications">
      {listKey && <LifecycleStatus state={listKey} variant="card" method="GET" onRetry={listLife.retry} />}
      {data && (apps.length ? <ZList>{apps.map((a) => <div key={a.code}>
        <ZRow icon={ZI.doc} title={a.name} chev={a.can_add_evidence || a.can_resubmit} onClick={a.can_add_evidence || a.can_resubmit ? () => setOpen(open === a.code ? null : a.code) : undefined}
          sub={`${KIND_LABEL[a.kind] || a.kind} · ${a.code} · ${STATUS_LABEL[a.status] || a.status}${a.representative ? " · " + (REP_LABEL[a.representative.verification_status] || "") : ""}`} />
        {a.decision?.reason && <ZNote icon={ZI.info}><span>{a.decision.reason}</span></ZNote>}
        {open === a.code && <ZCard><div style={{ display: "grid", gap: 12 }}>
          {a.evidence.length > 0 && <div><b>Documents</b><ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{a.evidence.map((e) => <li key={e.ref}>{e.description} · {e.file_name}</li>)}</ul></div>}
          {a.can_add_evidence && <EvidenceUpload ctx={ctx} app={a} onDone={load} />}
          {a.can_resubmit && <Resubmit ctx={ctx} app={a} onDone={() => { setOpen(null); load(); onChanged?.(); }} />}
        </div></ZCard>}
        {a.status === "rejected" && <ZNote icon={ZI.info}><span>This application is closed. You can submit a new application above.</span></ZNote>}
      </div>)}</ZList> : <ZCard><p>You haven't applied for an organisation yet.</p></ZCard>)}
    </ZSection>
  </>;
}
