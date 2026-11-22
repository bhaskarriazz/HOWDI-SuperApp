// ARV-014 Staff admin roles (NEW ZEN-CONSISTENT PROPOSAL, awaiting final visual acceptance). Uses the existing staff API (backend/admin-staff.cjs): list, invite,
// suspend / reactivate / revoke, and each person's grants. Every rule (no self-change, no granting what you do not hold, founder protection, money actions refused)
// is enforced by the server; this screen only shows the server's answer.
// ADM-UI-S22-01 (S2.2 explicit grants): a role is a label and a REFERENCE set only. Nothing is granted automatically. The invite sends the exact list of
// permissions ticked below (at most 40, each with an explicit scope), and the list only ever offers what the signed-in person holds themself.
import React, { useEffect, useMemo, useState } from "react";
import { useLive, PageHead, stateView, EmptyState, useAct, Msg, when } from "../core.jsx";
import { adminSessionBoundary, call } from "../live.js";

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

export function createStaffGrantPanelScope(boundary) {
  let selected = null;
  let reading = null;
  let writing = null;
  const isSelected = (selection) => Boolean(selection && selected === selection && boundary() === selection.session);
  return {
    select(staffId) {
      const session = boundary();
      selected = session == null ? null : { staffId, session };
      reading = null;
      return selected;
    },
    beginRead(selection) {
      if (!isSelected(selection)) return null;
      reading = {};
      return reading;
    },
    acceptsRead(selection, read) { return Boolean(read && reading === read && isSelected(selection)); },
    beginWrite(selection, staffId) {
      if (!isSelected(selection) || staffId !== selection.staffId || writing?.session === selection.session) return false;
      writing = selection;
      return true;
    },
    finishWrite(selection) {
      if (writing !== selection) return null;
      writing = null;
      return isSelected(selected) && selected.staffId === selection.staffId && selected.session === selection.session ? selected : null;
    },
    dispose() { selected = null; reading = null; writing = null; },
  };
}

const ACCESS_EVENT_LABEL = {
  STAFF_INVITED: "Staff invited", SECOND_FOUNDER_INVITED: "Founder invited", STAFF_ACTIVATED: "Staff activated",
  FOUNDER_ACCEPTED: "Founder invitation accepted", STAFF_SUSPENDED: "Staff suspended", STAFF_REACTIVATED: "Staff reactivated",
  STAFF_REVOKED: "Staff access revoked", STAFF_MFA_RESET: "Staff MFA reset", GRANT_ADDED: "Permission added", GRANT_REVOKED: "Permission removed",
};

export default function StaffRoles() {
  const st = useLive("/api/admin/staff"); const act = useAct(st.reload);
  const [f, setF] = useState({ email: "", display_name: "", role: "support", organization_id: "" }); const [token, setToken] = useState("");
  const [scope] = useState(() => createStaffGrantPanelScope(adminSessionBoundary));
  const [panel, setPanel] = useState(null);
  const [catalogue, setCatalogue] = useState(null); const [mine, setMine] = useState(null); const [picked, setPicked] = useState([]);
  const [addAction, setAddAction] = useState("");
  const canReadAccessAudit = Array.isArray(mine) && ["staff.read", "audit.read"].every((action) => mine.some((grant) => grant.action === action && grant.scope === "global"));
  const accessAudit = useLive(canReadAccessAudit ? "/api/admin/staff/access-audit?days=30" : null);
  useEffect(() => () => scope.dispose(), [scope]);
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
  const loadGrants = async (selection) => {
    const read = scope.beginRead(selection);
    if (!read) return;
    setPanel({ selection, grants: [], loading: true, message: "" });
    const result = await call(`/api/admin/staff/${selection.staffId}/grants`);
    if (!scope.acceptsRead(selection, read)) return;
    const ready = result.ok && Array.isArray(result.data?.grants);
    setPanel({ selection, grants: ready ? result.data.grants : [], loading: false, message: ready ? "" : result.message || "Permissions are unavailable." });
  };
  const show = (s) => {
    const selection = scope.select(s.id);
    if (!selection) return;
    setAddAction("");
    void loadGrants(selection);
  };
  const revokeGrant = async (selection, s, g) => {
    if (!scope.beginWrite(selection, s.id)) return;
    let result;
    let current;
    try {
      result = await act.run(`/api/admin/staff/${s.id}/grants/${g.id}/revoke`, { method: "POST", body: {} }, `Permission removed from ${s.staff_code}.`);
    } finally {
      current = scope.finishWrite(selection);
    }
    if (result.ok && current) await loadGrants(current);
  };
  const addGrant = async (selection, s) => {
    if (!addAction || !scope.beginWrite(selection, s.id)) return;
    const body = { action: addAction, organization_id: s.organization_id == null ? null : Number(s.organization_id) };
    let result;
    let current;
    try {
      result = await act.run(`/api/admin/staff/${s.id}/grants`, { method: "POST", body }, `Permission added to ${s.staff_code}.`);
    } finally {
      current = scope.finishWrite(selection);
    }
    if (result.ok && current) { setAddAction(""); await loadGrants(current); }
  };
  const staff = st.data.staff || [];
  const currentPanel = panel?.selection.session === adminSessionBoundary() ? panel : null;
  const person = currentPanel ? staff.find((x) => x.id === currentPanel.selection.staffId) : null;
  const grants = currentPanel?.grants || [];
  const addable = person && !currentPanel.loading && !currentPanel.message ? candidateGrants({ catalogue, mine, role: person.role, organizationId: person.organization_id }).filter((c) => !grants.some((g) => !g.revoked_at && g.action === c.action)) : [];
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
      {person && <div data-testid="st-grants"><div className="sectionlbl">PERMISSIONS · {person.staff_code}</div>
        {currentPanel.loading ? <p role="status" className="dim">Loading permissions…</p>
          : currentPanel.message ? <p role="status">{currentPanel.message}</p>
            : !grants.some((g) => !g.revoked_at) ? <p className="dim">No active permissions.</p>
              : <ul className="audit plain">{grants.filter((g) => !g.revoked_at).map((g) => <li key={g.id}>{g.action} · {g.organization_id ? `org ${g.organization_id}` : "platform"} · since {when(g.granted_at)} <button className="btn" disabled={act.busy} onClick={() => revokeGrant(currentPanel.selection, person, g)}>Remove</button></li>)}</ul>}
        {["active", "invited"].includes(person.status) && addable.length > 0 && <div className="btnrow" style={{ marginTop: 10 }} data-testid="st-add-grant">
          <label className="fieldlbl" htmlFor="st-add">Add a permission you hold ({person.organization_id ? `org ${person.organization_id}` : "platform"})</label>
          <select id="st-add" className="input" value={addAction} onChange={(e) => setAddAction(e.target.value)}><option value="">Choose…</option>{addable.map((c) => <option key={c.action} value={c.action}>{c.action}</option>)}</select>
          <button className="btn" disabled={act.busy || !addAction} onClick={() => addGrant(currentPanel.selection, person)}>Add</button></div>}
      </div>}
    </div></div></div>
    {canReadAccessAudit && <section className="card" style={{ marginTop: 14 }} data-testid="staff-access-audit">
      <div className="pad"><div className="sectionlbl">STAFF ACCESS AUDIT · LAST 30 DAYS</div>
        <p className="hint">Recent staff invitations, status changes and permission grants or removals. Contact details, session references, IP addresses and raw audit metadata are not displayed.</p>
        {accessAudit.kind === "loading" ? <p role="status" className="dim">Loading staff access history…</p>
          : accessAudit.kind !== "ok" ? <p role="alert" className="dim">Staff access history is unavailable; no audit details were returned.</p>
            : !accessAudit.data.events?.length ? <EmptyState what="staff access changes in the selected period" />
              : <div style={{ overflowX: "auto" }}><table className="tbl stackm" aria-label="Staff access audit events">
                <thead><tr><th>Time</th><th>Change</th><th>Actor</th><th>Staff</th><th>Permission scope</th></tr></thead>
                <tbody>{accessAudit.data.events.map((event, index) => <tr key={`${event.occurred_at || "unknown"}:${event.action}:${index}`}>
                  <td data-l="Time">{when(event.occurred_at)}</td>
                  <td data-l="Change">{ACCESS_EVENT_LABEL[event.action] || "Staff access change"}{event.role && <div className="hint">Role: {event.role}</div>}</td>
                  <td data-l="Actor">{event.actor_staff_code || "Unavailable identity"}</td>
                  <td data-l="Staff">{event.target_staff_code || "—"}</td>
                  <td data-l="Permission scope">{event.permission ? `${event.permission} · ${event.scope}` : "—"}</td>
                </tr>)}</tbody>
              </table><p className="hint">At most 100 events are returned.</p></div>}
        {accessAudit.kind === "ok" && <button className="btn" type="button" onClick={accessAudit.reload}>Refresh access history</button>}
      </div>
    </section>}
  </>;
}
