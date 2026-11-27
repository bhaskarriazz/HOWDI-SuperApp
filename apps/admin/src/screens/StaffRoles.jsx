// ARV-014 Staff admin roles (NEW ZEN-CONSISTENT PROPOSAL, awaiting final visual acceptance). Uses the existing staff API (backend/admin-staff.cjs): list, invite,
// suspend / reactivate / revoke, and each person's grants. Every rule (no self-change, no granting what you do not hold, founder protection, money actions refused)
// is enforced by the server; this screen only shows the server's answer.
// ADM-UI-S22-01 (S2.2 explicit grants): a role is a label and a REFERENCE set only. Nothing is granted automatically. The invite sends the exact list of
// permissions ticked below (at most 40, each with an explicit scope), and the list only ever offers what the signed-in person holds themself.
import React, { useEffect, useMemo, useState } from "react";
import { useLive, PageHead, stateView, EmptyState, useAct, Msg, when } from "../core.jsx";
import { adminSessionBoundary, call, holds } from "../live.js";

const ROLES = ["super_admin", "operations", "support", "reviewer", "finance", "founder"];
export const MAX_GRANTS = 40;
const NO_GRANTS = [];
const STAFF_LIFECYCLE_STATES = {
  suspend: ["active"],
  reactivate: ["suspended"],
  revoke: ["active", "suspended", "invited"],
};

function staffGrantInScope(grants, action, organizationId) {
  if (organizationId === null) return holds(grants, action);
  if (!/^[1-9]\d*$/.test(String(organizationId))) return false;
  return holds(grants, action) || grants.some((grant) => grant.action === action && grant.scope === `org:${organizationId}`);
}

export function canInviteStaff(grants, me, role, organizationId) {
  if (!me?.staff_code || !ROLES.includes(role)) return false;
  const platform = role === "founder" || role === "super_admin";
  if (platform ? organizationId !== null : !Number.isSafeInteger(organizationId) || organizationId <= 0) return false;
  if (!staffGrantInScope(grants, "staff.invite", organizationId) || !staffGrantInScope(grants, "staff.grant", organizationId)) return false;
  if (role === "founder") return me.role === "founder";
  return !platform || holds(grants, "staff.grant.global");
}

export function canChangeStaffLifecycle(grants, me, target, action) {
  if (!me?.staff_code || !target?.staff_code || me.staff_code === target.staff_code) return false;
  if (target.role === "founder" && !holds(grants, "staff.manage.founder")) return false;
  return Boolean(STAFF_LIFECYCLE_STATES[action]?.includes(target.status) && staffGrantInScope(grants, `staff.${action}`, target.organization_id));
}

export function canChangeStaffGrant(grants, me, target, organizationId) {
  if (!me?.staff_code || !target?.staff_code || me.staff_code === target.staff_code || !["active", "invited"].includes(target.status)) return false;
  return staffGrantInScope(grants, "staff.grant", organizationId) && (organizationId != null || holds(grants, "staff.grant.global"));
}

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
    if (!Number.isSafeInteger(org) || org <= 0) continue;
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

export default function StaffRoles({ grants: mine = NO_GRANTS, me }) {
  const st = useLive("/api/admin/staff"); const act = useAct(st.reload);
  const [f, setF] = useState({ email: "", display_name: "", role: "support", organization_id: "" }); const [token, setToken] = useState("");
  const [scope] = useState(() => createStaffGrantPanelScope(adminSessionBoundary));
  const [panel, setPanel] = useState(null);
  const [catalogue, setCatalogue] = useState(null); const [picked, setPicked] = useState([]);
  const [addAction, setAddAction] = useState("");
  const canReadCatalogue = holds(mine, "staff.read");
  useEffect(() => () => scope.dispose(), [scope]);
  useEffect(() => {
    if (!canReadCatalogue) { setCatalogue(null); return undefined; }
    const boundary = adminSessionBoundary();
    let current = true;
    call("/api/admin/authz/catalogue").then((r) => {
      if (!current || boundary !== adminSessionBoundary()) return;
      const ready = r.ok && Array.isArray(r.data?.actions) && r.data?.roles && typeof r.data.roles === "object";
      setCatalogue(ready ? r.data : { actions: [], roles: {}, money_enabled: false, unavailable: true });
    });
    return () => { current = false; };
  }, [canReadCatalogue]);
  const roleDefinition = catalogue?.roles[f.role];
  const isGlobalRole = roleDefinition?.global === true;
  const org = isGlobalRole ? null : Number(f.organization_id);
  const orgMissing = !isGlobalRole && (!Number.isSafeInteger(org) || org <= 0);
  const inviteAllowed = canReadCatalogue && roleDefinition && !orgMissing && canInviteStaff(mine, me, f.role, org);
  const candidates = useMemo(() => inviteAllowed ? candidateGrants({ catalogue, mine, role: f.role, organizationId: f.organization_id }) : [], [inviteAllowed, catalogue, mine, f.role, f.organization_id]);
  // Nothing is pre-ticked: every permission is a deliberate choice (founder direction, S2.2). When the role or organisation changes, the
  // list starts empty again; a tick that is no longer offered is dropped. The reference set is applied only when the person asks for it.
  useEffect(() => { setPicked([]); }, [f.role, f.organization_id]);
  useEffect(() => { setPicked((p) => p.filter((a) => candidates.some((c) => c.action === a))); }, [candidates]);
  const head = <PageHead kicker="ARV-014 · PROPOSAL" title="Staff admin roles" />;
  const sv = stateView(st, { what: "Staff", need: "staff.read" }); if (sv) return <>{head}{sv}</>;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const setRole = (role) => {
    setPicked([]);
    setF((state) => ({ ...state, role, organization_id: catalogue?.roles[role]?.global ? "" : state.organization_id }));
  };
  const toggle = (a) => setPicked((p) => (p.includes(a) ? p.filter((x) => x !== a) : p.length >= MAX_GRANTS ? p : [...p, a]));
  const invite = async () => {
    if (!inviteAllowed || act.busy || !f.email.trim() || !f.display_name.trim() || !picked.length || picked.some((action) => !candidates.some((candidate) => candidate.action === action))) return;
    setToken("");
    const body = { email: f.email.trim(), display_name: f.display_name.trim(), role: f.role, ...(isGlobalRole ? {} : { organization_id: org }),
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
    if (!staffGrantInScope(mine, "staff.read", s.organization_id)) return;
    const selection = scope.select(s.id);
    if (!selection) return;
    setAddAction("");
    void loadGrants(selection);
  };
  const revokeGrant = async (selection, s, g) => {
    if (!canChangeStaffGrant(mine, me, s, g.organization_id) || !scope.beginWrite(selection, s.id)) return;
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
    if (!addable.some((candidate) => candidate.action === addAction) || !scope.beginWrite(selection, s.id)) return;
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
  const addable = person && canReadCatalogue && canChangeStaffGrant(mine, me, person, person.organization_id) && !currentPanel.loading && !currentPanel.message
    ? candidateGrants({ catalogue, mine, role: person.role, organizationId: person.organization_id }).filter((c) => !grants.some((g) => !g.revoked_at && g.action === c.action && String(g.organization_id) === String(c.organization_id))) : [];
  const showInvite = canReadCatalogue && me?.staff_code && mine.some((grant) => grant.action === "staff.invite" && (
    grant.scope === "global" ? mine.some((entry) => entry.action === "staff.grant") :
      (grant.scope?.startsWith("org:") && staffGrantInScope(mine, "staff.grant", grant.scope.slice(4)))
  ));
  return <>{head}<p className="hint">A role is a label and a reference set only; nothing is granted by it. What a person can do is exactly the list of explicit permissions chosen here, each one held by you in that scope, and the server checks every request. Money permissions cannot be granted while money actions are off.</p>
    <div className="split"><div className="card"><div className="pad"><div className="sectionlbl">INVITE</div>
      {!showInvite ? <p className="dim">Staff invitations require the platform permission catalogue and scoped invitation and grant permissions.</p> : <>
      <label className="fieldlbl" htmlFor="st-e">Email</label><input id="st-e" className="input" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} />
      <label className="fieldlbl" htmlFor="st-n">Display name</label><input id="st-n" className="input" value={f.display_name} onChange={(e) => set("display_name", e.target.value)} />
      <label className="fieldlbl" htmlFor="st-r">Role (reference set)</label><select id="st-r" className="input" value={f.role} onChange={(e) => setRole(e.target.value)}>{ROLES.map((r) => <option key={r} disabled={r === "founder" && !canInviteStaff(mine, me, r, null)}>{r}</option>)}</select>
      {!isGlobalRole && <><label className="fieldlbl" htmlFor="st-o">Organisation id (this role is bound to one organisation)</label><input id="st-o" className="input" value={f.organization_id} onChange={(e) => set("organization_id", e.target.value.replace(/\D/g, ""))} /></>}
      <div className="sectionlbl" style={{ marginTop: 14 }}>PERMISSIONS TO CONFER <span className="dim" data-testid="st-count">{picked.length} of {MAX_GRANTS}</span></div>
      {catalogue && catalogue.unavailable && <p className="dim">The permission catalogue could not be loaded; invitations need it.</p>}
      {catalogue && !catalogue.unavailable && orgMissing && <p className="dim">Enter the organisation id to see which permissions you can confer for it.</p>}
      {roleDefinition && !orgMissing && !inviteAllowed && <p className="dim">You don’t have invitation and grant permissions for this role and scope.</p>}
      {inviteAllowed && !candidates.length && <p className="dim">You hold no permission that this role can receive in this scope, so you cannot invite for it.</p>}
      {candidates.length > 0 && <>
        <div className="btnrow"><button type="button" className="btn" data-testid="st-tick-reference" style={{ whiteSpace: "normal" }} title={`The ${f.role} reference set, limited to the permissions you hold yourself`} onClick={() => setPicked(referenceSelection({ catalogue, candidates, role: f.role }))}>Tick the {referenceSelection({ catalogue, candidates, role: f.role }).length} reference permissions</button>
          <button type="button" className="btn" onClick={() => setPicked([])}>Clear</button></div>
        <ul className="audit plain mx" data-testid="st-picker" aria-label="Permissions to confer">{candidates.map((c) => <li key={c.action}><label><input type="checkbox" checked={picked.includes(c.action)} disabled={!picked.includes(c.action) && picked.length >= MAX_GRANTS} onChange={() => toggle(c.action)} /> {c.action} <span className="dim">· {c.organization_id == null ? "platform" : `org ${c.organization_id}`}</span></label></li>)}</ul>
      </>}
      {f.role === "founder" && <p className="dim">A second Founder can only be invited by an active Founder with a fresh authenticator step, holding platform-level staff.invite and staff.grant; at least one permission must be chosen.</p>}
      {inviteAllowed && <div className="btnrow" style={{ marginTop: 10 }}><button className="btn primary" disabled={act.busy || !f.email.trim() || !f.display_name.trim() || !picked.length} onClick={invite}>Invite with {picked.length} permission{picked.length === 1 ? "" : "s"}</button></div>}
      {token && <p role="status" data-testid="st-token">Activation token (shown once): <code>{token}</code></p>}</>}
      <Msg m={act.msg} /></div></div>
    <div className="card"><div className="pad"><div className="sectionlbl">STAFF</div>
      {!staff.length ? <EmptyState what="staff" hint="No staff identities yet." /> : <ul className="audit plain" aria-label="Staff">{staff.map((s) => <li key={s.id}>{s.staff_code} · {s.display_name} · {s.role} · <span className="chip soft">{s.status}</span>{s.organization_id ? ` · org ${s.organization_id}` : ""}{" "}
        {staffGrantInScope(mine, "staff.read", s.organization_id) && <button className="btn" onClick={() => show(s)}>Permissions</button>}{" "}
        {canChangeStaffLifecycle(mine, me, s, "suspend") && <button className="btn" disabled={act.busy} onClick={() => act.run(`/api/admin/staff/${s.id}/suspend`, { method: "POST", body: {} }, "Suspended. Their sessions were ended.")}>Suspend</button>}
        {canChangeStaffLifecycle(mine, me, s, "reactivate") && <button className="btn" disabled={act.busy} onClick={() => act.run(`/api/admin/staff/${s.id}/reactivate`, { method: "POST", body: {} }, "Reactivated.")}>Reactivate</button>}
        {canChangeStaffLifecycle(mine, me, s, "revoke") && <button className="btn" disabled={act.busy} title="Final: a revoked identity is never restored" onClick={() => { if (window.confirm(`Revoke ${s.display_name}? This is final.`)) act.run(`/api/admin/staff/${s.id}/revoke`, { method: "POST", body: {} }, "Revoked."); }}>Revoke</button>}</li>)}</ul>}
      {person && <div data-testid="st-grants"><div className="sectionlbl">PERMISSIONS · {person.staff_code}</div>
        {currentPanel.loading ? <p role="status" className="dim">Loading permissions…</p>
          : currentPanel.message ? <p role="status">{currentPanel.message}</p>
            : !grants.some((g) => !g.revoked_at) ? <p className="dim">No active permissions.</p>
              : <ul className="audit plain">{grants.filter((g) => !g.revoked_at).map((g) => <li key={g.id}>{g.action} · {g.organization_id ? `org ${g.organization_id}` : "platform"} · since {when(g.granted_at)} {canChangeStaffGrant(mine, me, person, g.organization_id) && <button className="btn" disabled={act.busy} onClick={() => revokeGrant(currentPanel.selection, person, g)}>Remove</button>}</li>)}</ul>}
        {["active", "invited"].includes(person.status) && addable.length > 0 && <div className="btnrow" style={{ marginTop: 10 }} data-testid="st-add-grant">
          <label className="fieldlbl" htmlFor="st-add">Add a permission you hold ({person.organization_id ? `org ${person.organization_id}` : "platform"})</label>
          <select id="st-add" className="input" value={addAction} onChange={(e) => setAddAction(e.target.value)}><option value="">Choose…</option>{addable.map((c) => <option key={c.action} value={c.action}>{c.action}</option>)}</select>
          <button className="btn" disabled={act.busy || !addAction} onClick={() => addGrant(currentPanel.selection, person)}>Add</button></div>}
      </div>}
    </div></div></div></>;
}
