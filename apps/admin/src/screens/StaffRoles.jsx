// ARV-014 Staff admin roles (NEW ZEN-CONSISTENT PROPOSAL, awaiting final visual acceptance). Uses the existing staff API (backend/admin-staff.cjs): list, invite from a role template,
// suspend / reactivate / revoke, and each person's grants. Every rule (no self-change, no granting what you do not hold, founder protection, money actions refused) is enforced by the server;
// this screen only shows the server's answer. Capabilities are granted explicitly, never implied by a role label.
import React, { useState } from "react";
import { useLive, PageHead, stateView, EmptyState, useAct, Msg, when } from "../core.jsx";
import { call } from "../live.js";

const ROLES = ["super_admin", "operations", "support", "reviewer", "finance", "founder"];
export default function StaffRoles() {
  const st = useLive("/api/admin/staff"); const act = useAct(st.reload);
  const [f, setF] = useState({ email: "", display_name: "", role: "support", organization_id: "" }); const [token, setToken] = useState(""); const [open, setOpen] = useState(null); const [grants, setGrants] = useState([]); const [gmsg, setGmsg] = useState("");
  const head = <PageHead kicker="ARV-014 · PROPOSAL" title="Staff admin roles" />;
  const sv = stateView(st, { what: "Staff", need: "staff.read" }); if (sv) return <>{head}{sv}</>;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const invite = async () => { setToken(""); const body = { email: f.email.trim(), display_name: f.display_name.trim(), role: f.role, ...(f.organization_id.trim() ? { organization_id: Number(f.organization_id) } : {}) };
    const r = await act.run("/api/admin/staff", { method: "POST", body }, "Invited. Give the activation token to the person over a trusted channel."); if (r.ok) { setToken(r.data.activation_token); setF({ ...f, email: "", display_name: "" }); } };
  const show = async (s) => { setOpen(s.id); setGmsg(""); const r = await call(`/api/admin/staff/${s.id}/grants`); if (r.ok) setGrants(r.data.grants || []); else { setGrants([]); setGmsg(r.message || "Not available."); } };
  const revokeGrant = async (s, g) => { const r = await act.run(`/api/admin/staff/${s.id}/grants/${g.id}/revoke`, { method: "POST", body: {} }, "Permission removed."); if (r.ok) show(s); };
  const staff = st.data.staff || [];
  return <>{head}<p className="hint">Roles are starting templates only. What a person can do is the list of explicit permissions below, and the server checks it on every request. Money permissions cannot be granted while money actions are off.</p>
    <div className="split"><div className="card"><div className="pad"><div className="sectionlbl">INVITE</div>
      <label className="fieldlbl" htmlFor="st-e">Email</label><input id="st-e" className="input" value={f.email} onChange={(e) => set("email", e.target.value)} />
      <label className="fieldlbl" htmlFor="st-n">Display name</label><input id="st-n" className="input" value={f.display_name} onChange={(e) => set("display_name", e.target.value)} />
      <label className="fieldlbl" htmlFor="st-r">Role template</label><select id="st-r" className="input" value={f.role} onChange={(e) => set("role", e.target.value)}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
      <label className="fieldlbl" htmlFor="st-o">Organisation id (organisation-bound roles only)</label><input id="st-o" className="input" value={f.organization_id} onChange={(e) => set("organization_id", e.target.value.replace(/\D/g, ""))} />
      <div className="btnrow" style={{ marginTop: 10 }}><button className="btn primary" disabled={act.busy || !f.email.trim() || !f.display_name.trim()} onClick={invite}>Invite</button></div><Msg m={act.msg} />
      {token && <p role="status" data-testid="st-token">Activation token (shown once): <code>{token}</code></p>}</div></div>
    <div className="card"><div className="pad"><div className="sectionlbl">STAFF</div>
      {!staff.length ? <EmptyState what="staff" hint="No staff identities yet." /> : <ul className="audit plain" aria-label="Staff">{staff.map((s) => <li key={s.id}>{s.staff_code} · {s.display_name} · {s.role} · <span className="chip soft">{s.status}</span>{s.organization_id ? ` · org ${s.organization_id}` : ""}{" "}
        <button className="btn" onClick={() => show(s)}>Permissions</button>{" "}
        {s.status === "active" && <button className="btn" disabled={act.busy} onClick={() => act.run(`/api/admin/staff/${s.id}/suspend`, { method: "POST", body: {} }, "Suspended. Their sessions were ended.")}>Suspend</button>}
        {s.status === "suspended" && <button className="btn" disabled={act.busy} onClick={() => act.run(`/api/admin/staff/${s.id}/reactivate`, { method: "POST", body: {} }, "Reactivated.")}>Reactivate</button>}
        {["active", "suspended", "invited"].includes(s.status) && <button className="btn" disabled={act.busy} title="Final: a revoked identity is never restored" onClick={() => { if (window.confirm(`Revoke ${s.display_name}? This is final.`)) act.run(`/api/admin/staff/${s.id}/revoke`, { method: "POST", body: {} }, "Revoked."); }}>Revoke</button>}</li>)}</ul>}
      {open && <div data-testid="st-grants"><div className="sectionlbl">PERMISSIONS</div>{gmsg && <p role="status">{gmsg}</p>}
        {!grants.filter((g) => !g.revoked_at).length ? <p className="dim">No active permissions.</p> : <ul className="audit plain">{grants.filter((g) => !g.revoked_at).map((g) => <li key={g.id}>{g.action} · {g.organization_id ? `org ${g.organization_id}` : "platform"} · since {when(g.granted_at)} <button className="btn" disabled={act.busy} onClick={() => revokeGrant(staff.find((x) => x.id === open), g)}>Remove</button></li>)}</ul>}</div>}
    </div></div></div></>;
}
