// ARV-014 Staff admin roles (NEW ZEN-CONSISTENT PROPOSAL, awaiting final visual acceptance). Uses the existing staff API (backend/admin-staff.cjs): list, invite,
// suspend / reactivate / revoke, and each person's grants. Every rule (no self-change, no granting what you do not hold, founder protection, money actions refused)
// is enforced by the server; this screen only shows the server's answer.
// ADM-UI-S22-01 (S2.2 explicit grants): a role is a label and a REFERENCE set only. Nothing is granted automatically. The invite sends the exact list of
// permissions ticked below (at most 40, each with an explicit scope), and the list only ever offers what the signed-in person holds themself.
import React, { useEffect, useMemo, useState } from "react";
import { useLive, PageHead, stateView, EmptyState, useAct, Msg, when } from "../core.jsx";
import { call } from "../live.js";

const ROLES = ["super_admin", "operations", "support", "reviewer", "finance", "founder"];
export const MAX_GRANTS = 40;

// Which of the signed-in person's own grants may be offered for a target role and organisation.
// A global role (founder, super_admin) takes platform-scope permissions, which the person must hold globally.
// An organisation-bound role takes permissions scoped to that organisation, which the person must hold for it or globally; platform-only actions are left out.
// Money actions are left out while money is disabled (the server refuses them anyway).
export function candidateGrants({ catalogue, mine, role, organizationId }) {
  if (!catalogue || !mine) return [];
  const roleDef = catalogue.roles[role]; if (!roleDef) return [];
  const org = organizationId == null || organizationId === "" ? null : Number(organizationId);
  const byAction = new Map(catalogue.actions.map((a) => [a.action, a]));
  const out = [];
  for (const def of catalogue.actions) {
    if (def.money && !catalogue.money_enabled) continue;
    if (roleDef.global) { if (mine.some((g) => g.action === def.action && g.scope === "global")) out.push({ action: def.action, organization_id: null }); continue; }
    if (def.global_only) continue;
    if (org === null) continue;
    if (mine.some((g) => g.action === def.action && (g.scope === "global" || g.scope === `org:${org}`))) out.push({ action: def.action, organization_id: org });
  }
  return out.filter((c) => byAction.has(c.action));
}
// The role's reference set, limited to what can actually be offered and to the request cap. Applied only when the person presses the button for it; never by default.
export function referenceSelection({ catalogue, candidates, role }) {
  const ref = new Set(((catalogue && catalogue.roles[role]) || { reference_actions: [] }).reference_actions);
  return candidates.filter((c) => ref.has(c.action)).slice(0, MAX_GRANTS).map((c) => c.action);
}

export default function StaffRoles() {
  const st = useLive("/api/admin/staff"); const act = useAct(st.reload);
  const [f, setF] = useState({ email: "", display_name: "", role: "support", organization_id: "" }); const [token, setToken] = useState(""); const [open, setOpen] = useState(null); const [grants, setGrants] = useState([]); const [gmsg, setGmsg] = useState("");
  const [catalogue, setCatalogue] = useState(null); const [mine, setMine] = useState(null); const [picked, setPicked] = useState([]);
  const [addAction, setAddAction] = useState("");
  useEffect(() => { (async () => {
    const [c, w] = await Promise.all([call("/api/admin/authz/catalogue"), call("/api/admin/authz/whoami")]);
    setCatalogue(c.ok ? c.data : { actions: [], roles: {}, money_enabled: false, unavailable: true }); setMine(w.ok ? w.data.grants || [] : []);
  })(); }, []);
  const candidates = useMemo(() => candidateGrants({ catalogue, mine, role: f.role, organizationId: f.organization_id }), [catalogue, mine, f.role, f.organization_id]);
  // Nothing is pre-ticked: every permission is a deliberate choice (founder direction, S2.2). When the role or organisation changes, the
  // list starts empty again; a tick that is no longer offered is dropped. The reference set is applied only when the person asks for it.
  useEffect(() => { setPicked([]); }, [f.role, f.organization_id]);
  useEffect(() => { setPicked((p) => p.filter((a) => candidates.some((c) => c.action === a))); }, [candidates]);
  const head = <PageHead kicker="ARV-014 · PROPOSAL" title="Staff admin roles" />;
  const sv = stateView(st, { what: "Staff", need: "staff.read" }); if (sv) return <>{head}{sv}</>;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v })); const setRole = (r) => set("role", r);
  const toggle = (a) => setPicked((p) => (p.includes(a) ? p.filter((x) => x !== a) : p.length >= MAX_GRANTS ? p : [...p, a]));
  const isGlobalRole = Boolean(catalogue && catalogue.roles[f.role] && catalogue.roles[f.role].global);
  const orgMissing = !isGlobalRole && !f.organization_id.trim();
  const invite = async () => { setToken("");
    const body = { email: f.email.trim(), display_name: f.display_name.trim(), role: f.role, ...(f.organization_id.trim() ? { organization_id: Number(f.organization_id) } : {}),
      grants: picked.map((a) => ({ action: a, organization_id: isGlobalRole ? null : Number(f.organization_id) })) };
    const r = await act.run("/api/admin/staff", { method: "POST", body }, `Invited with ${picked.length} explicit permission${picked.length === 1 ? "" : "s"}. Give the activation token to the person over a trusted channel.`);
    if (r.ok) { setToken(r.data.activation_token); setF({ ...f, email: "", display_name: "" }); } };
  const show = async (s) => { setOpen(s.id); setGmsg(""); setAddAction(""); const r = await call(`/api/admin/staff/${s.id}/grants`); if (r.ok) setGrants(r.data.grants || []); else { setGrants([]); setGmsg(r.message || "Not available."); } };
  const revokeGrant = async (s, g) => { const r = await act.run(`/api/admin/staff/${s.id}/grants/${g.id}/revoke`, { method: "POST", body: {} }, "Permission removed."); if (r.ok) show(s); };
  const addGrant = async (s) => { if (!addAction) return; const body = { action: addAction, organization_id: s.organization_id == null ? null : Number(s.organization_id) };
    const r = await act.run(`/api/admin/staff/${s.id}/grants`, { method: "POST", body }, "Permission added."); if (r.ok) { setAddAction(""); show(s); } };
  const staff = st.data.staff || [];
  const person = open ? staff.find((x) => x.id === open) : null;
  const addable = person ? candidateGrants({ catalogue, mine, role: person.role, organizationId: person.organization_id }).filter((c) => !grants.some((g) => !g.revoked_at && g.action === c.action)) : [];
  return <>{head}<p className="hint">A role is a label and a reference set only; nothing is granted by it. What a person can do is exactly the list of explicit permissions chosen here, each one held by you in that scope, and the server checks every request. Money permissions cannot be granted while money actions are off.</p>
    <div className="split"><div className="card"><div className="pad"><div className="sectionlbl">INVITE</div>
      <label className="fieldlbl" htmlFor="st-e">Email</label><input id="st-e" className="input" value={f.email} onChange={(e) => set("email", e.target.value)} />
      <label className="fieldlbl" htmlFor="st-n">Display name</label><input id="st-n" className="input" value={f.display_name} onChange={(e) => set("display_name", e.target.value)} />
      <label className="fieldlbl" htmlFor="st-r">Role (reference set)</label><select id="st-r" className="input" value={f.role} onChange={(e) => setRole(e.target.value)}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
      {!isGlobalRole && <><label className="fieldlbl" htmlFor="st-o">Organisation id (this role is bound to one organisation)</label><input id="st-o" className="input" value={f.organization_id} onChange={(e) => set("organization_id", e.target.value.replace(/\D/g, ""))} /></>}
      <div className="sectionlbl" style={{ marginTop: 14 }}>PERMISSIONS TO CONFER <span className="dim" data-testid="st-count">{picked.length} of {MAX_GRANTS}</span></div>
      {catalogue && catalogue.unavailable && <p className="dim">The permission catalogue could not be loaded; invitations need it.</p>}
      {catalogue && !catalogue.unavailable && orgMissing && <p className="dim">Enter the organisation id to see which permissions you can confer for it.</p>}
      {catalogue && !catalogue.unavailable && !orgMissing && !candidates.length && <p className="dim">You hold no permission that this role can receive in this scope, so you cannot invite for it.</p>}
      {candidates.length > 0 && <>
        <div className="btnrow"><button type="button" className="btn" data-testid="st-tick-reference" style={{ whiteSpace: "normal" }} title={`The ${f.role} reference set, limited to the permissions you hold yourself`} onClick={() => setPicked(referenceSelection({ catalogue, candidates, role: f.role }))}>Tick the {referenceSelection({ catalogue, candidates, role: f.role }).length} reference permissions</button>
          <button type="button" className="btn" onClick={() => setPicked([])}>Clear</button></div>
        <ul className="audit plain mx" data-testid="st-picker" aria-label="Permissions to confer">{candidates.map((c) => <li key={c.action}><label><input type="checkbox" checked={picked.includes(c.action)} disabled={!picked.includes(c.action) && picked.length >= MAX_GRANTS} onChange={() => toggle(c.action)} /> {c.action} <span className="dim">· {c.organization_id == null ? "platform" : `org ${c.organization_id}`}</span></label></li>)}</ul>
      </>}
      {f.role === "founder" && <p className="dim">A second Founder can only be invited by an active Founder with a fresh authenticator step, holding platform-level staff.invite and staff.grant; at least one permission must be chosen.</p>}
      <div className="btnrow" style={{ marginTop: 10 }}><button className="btn primary" disabled={act.busy || !f.email.trim() || !f.display_name.trim() || !picked.length} onClick={invite}>Invite with {picked.length} permission{picked.length === 1 ? "" : "s"}</button></div><Msg m={act.msg} />
      {token && <p role="status" data-testid="st-token">Activation token (shown once): <code>{token}</code></p>}</div></div>
    <div className="card"><div className="pad"><div className="sectionlbl">STAFF</div>
      {!staff.length ? <EmptyState what="staff" hint="No staff identities yet." /> : <ul className="audit plain" aria-label="Staff">{staff.map((s) => <li key={s.id}>{s.staff_code} · {s.display_name} · {s.role} · <span className="chip soft">{s.status}</span>{s.organization_id ? ` · org ${s.organization_id}` : ""}{" "}
        <button className="btn" onClick={() => show(s)}>Permissions</button>{" "}
        {s.status === "active" && <button className="btn" disabled={act.busy} onClick={() => act.run(`/api/admin/staff/${s.id}/suspend`, { method: "POST", body: {} }, "Suspended. Their sessions were ended.")}>Suspend</button>}
        {s.status === "suspended" && <button className="btn" disabled={act.busy} onClick={() => act.run(`/api/admin/staff/${s.id}/reactivate`, { method: "POST", body: {} }, "Reactivated.")}>Reactivate</button>}
        {["active", "suspended", "invited"].includes(s.status) && <button className="btn" disabled={act.busy} title="Final: a revoked identity is never restored" onClick={() => { if (window.confirm(`Revoke ${s.display_name}? This is final.`)) act.run(`/api/admin/staff/${s.id}/revoke`, { method: "POST", body: {} }, "Revoked."); }}>Revoke</button>}</li>)}</ul>}
      {person && <div data-testid="st-grants"><div className="sectionlbl">PERMISSIONS · {person.staff_code}</div>{gmsg && <p role="status">{gmsg}</p>}
        {!grants.filter((g) => !g.revoked_at).length ? <p className="dim">No active permissions.</p> : <ul className="audit plain">{grants.filter((g) => !g.revoked_at).map((g) => <li key={g.id}>{g.action} · {g.organization_id ? `org ${g.organization_id}` : "platform"} · since {when(g.granted_at)} <button className="btn" disabled={act.busy} onClick={() => revokeGrant(person, g)}>Remove</button></li>)}</ul>}
        {["active", "invited"].includes(person.status) && addable.length > 0 && <div className="btnrow" style={{ marginTop: 10 }} data-testid="st-add-grant">
          <label className="fieldlbl" htmlFor="st-add">Add a permission you hold ({person.organization_id ? `org ${person.organization_id}` : "platform"})</label>
          <select id="st-add" className="input" value={addAction} onChange={(e) => setAddAction(e.target.value)}><option value="">Choose…</option>{addable.map((c) => <option key={c.action} value={c.action}>{c.action}</option>)}</select>
          <button className="btn" disabled={act.busy || !addAction} onClick={() => addGrant(person)}>Add</button></div>}
      </div>}
    </div></div></div></>;
}
