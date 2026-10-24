// Organisation registration (ORG001 section). A signed-in person applies for an organisation and declares that they represent it.
// Backend: POST /api/v8/org/applications (applicant = the session; the body never names a person), GET /api/v8/org/applications.
// The declaration stays "waiting for verification" until a HOWDI admin approves the application; only then, at handover, does this
// person become the organisation's first Owner. Nothing here grants a role. Reads and the submit use the shared lifecycle;
// the submit is never replayed automatically, and an unknown result is shown as "could not confirm".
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

export function RegisterOrganisation({ ctx, onChanged }) {
  const headers = () => (ctx.headers ? ctx.headers() : {});
  const listLife = useLifecycle({ kind: "read", method: "GET", signedIn: true });
  const applyLife = useLifecycle({ kind: "write", method: "POST", signedIn: true });
  const [kind, setKind] = useState("store");
  const [name, setName] = useState("");
  const [position, setPosition] = useState("");
  const [declared, setDeclared] = useState(false);
  const [done, setDone] = useState(null);

  const load = () => listLife.run(async (signal) => {
    try {
      const r = await fetch(`${ctx.apiBase || ""}/api/v8/org/applications`, { headers: headers(), signal });
      const json = await r.json().catch(() => ({}));
      return { ok: r.ok, status: r.status, json };
    } catch (e) { return { ok: false, status: 0, aborted: e?.name === "AbortError", json: {} }; }
  });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const data = listLife.phase === "done" && listLife.result?.ok ? listLife.result.json : null;
  const kinds = data?.kinds?.length ? data.kinds : ["store"];
  const apps = data?.applications || [];
  const listKey = listLife.phase === "failed" ? listLife.key : (listLife.phase === "loading" && listLife.stage === "slow" ? "slow" : null);
  // Organisation features not switched on for this deployment: say so plainly instead of an error.
  const notReady = listLife.phase === "failed" && (listLife.result?.status === 503 || listLife.result?.status === 404);

  const valid = name.trim().length >= 2 && position.trim().length >= 2 && declared && kinds.includes(kind);
  const submit = async (e) => {
    e.preventDefault();
    if (!valid || applyLife.phase === "loading") return;
    setDone(null);
    const res = await applyLife.run((signal) => jsonWrite(`${ctx.apiBase || ""}/api/v8/org/applications`,
      { method: "POST", headers: headers(), body: { kind, name: name.trim(), position_title: position.trim(), authority_declared: true } }, signal));
    if (res?.ok) {
      setDone(res.json?.application || {});
      setName(""); setPosition(""); setDeclared(false);
      load(); onChanged?.();
    }
  };
  const view = writeStatusView(applyLife);
  const busy = applyLife.phase === "loading";

  if (notReady) {
    return <ZSection title="Register an organisation"><ZNote kind="info"><span>Organisation registration isn't available here yet.</span></ZNote></ZSection>;
  }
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
          <ZField label="Your position in the organisation (for example Owner, Proprietor, Principal)"><ZInput value={position} maxLength={80} onChange={(e) => setPosition(e.target.value)} disabled={busy} autoComplete="organization-title" /></ZField>
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} disabled={busy} style={{ marginTop: 3 }} />
            <span>I am authorised to represent this organisation. HOWDI will verify this before the organisation is opened.</span>
          </label>
          <ZBtn type="submit" disabled={!valid || busy}>{busy ? "Submitting…" : "Submit application"}</ZBtn>
          {view.state && <LifecycleStatus state={view.state} text={view.text} variant="inline" method="POST" onRetry={() => submit({ preventDefault() {} })} />}
          {done && <ZNote kind="info"><span role="status">Application submitted{done.code ? ` (${done.code})` : ""}. We'll review it; you'll become its owner once it is approved and opened.</span></ZNote>}
        </form>
      </ZCard>
    </ZSection>
    <ZSection title="Your applications">
      {listKey && !notReady && <LifecycleStatus state={listKey} variant="card" method="GET" onRetry={listLife.retry} />}
      {data && (apps.length ? <ZList>{apps.map((a) => <ZRow key={a.code} icon={ZI.doc} title={a.name}
        sub={`${KIND_LABEL[a.kind] || a.kind} · ${a.code} · ${STATUS_LABEL[a.status] || a.status}${a.representative ? " · " + (REP_LABEL[a.representative.verification_status] || "") : ""}`} />)}</ZList>
        : <ZCard><p>You haven't applied for an organisation yet.</p></ZCard>)}
    </ZSection>
  </>;
}
