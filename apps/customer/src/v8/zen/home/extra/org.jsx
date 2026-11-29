// Zen V2 — Home module: ORGANISATION screens (Organisation OS, batch 1). NEW ZEN V2 PROPOSALS — composed from the Atlas titles with the
// Zen V2 kit; no approved frame exists, so each screen is labelled "Proposal" until the final visual acceptance.
//   OAD002  Members & roles          (Atlas OAD-002)  GET /api/v8/org/members          members.view
//   ORG009  Membership requests      (Atlas ORG-009)  GET /api/v8/org/members          people invited and not yet active; requests/approval are not available yet
//   ORG010  Role assignment          (Atlas ORG-010)  GET /api/v8/org/members + /roles who holds which role; changing a role is not available yet
//   ORG011  Permission matrix        (Atlas ORG-011)  GET /api/v8/org/roles            roles x capabilities, read-only
//   ORG017  Audit activity           (Atlas ORG-017)  GET /api/v8/org/audit            audit.view; tamper-evident chain status
//   OAD006  Organisation audit       (Atlas OAD-006)  same data, administration framing
//   ORG006  Branch setup             (Atlas ORG-006)  no branch records exist yet: honest pending state
//   ORG007  Department setup         (Atlas ORG-007)  no department records exist yet: honest pending state
//   ORG008  Team invitations         (Atlas ORG-008)  GET /api/v8/org/members  invited people; sending invitations is not available yet
//   OAD004  Billing & plan           (Atlas OAD-004)  no billing records; nothing is charged or activated
//   OAD005  Org reports              (Atlas OAD-005)  counts computed from members and the audit chain
//   OAD008  Org settings             (Atlas OAD-008)  read-only: name, kind, your role
//   OAD001  Org dashboard            (Atlas OAD-001)  members and audit counts; links to every organisation screen
//   OAD003  Branch manager           (Atlas OAD-003)  pending: no branch records
//   OAD007  Data export              (Atlas OAD-007)  pending: no export exists; nothing is generated or downloaded
//   ORG001  Organization discovery   (Atlas ORG-001)  GET /api/v8/org/spaces  the organisations you belong to; finding others is not available
//   ORG013  Organization directory   (Atlas ORG-013)  same list, directory framing
//   ORG014  Service catalog / ORG015 Operating hours / ORG016 Subscription and billing / ORG018 Closure and offboarding: pending states
// ORG-012 Workspace switch is G24 (clear match). Every call carries X-HOWDI-Space as a selector only; the server re-checks membership,
// role and capability. Nothing here changes data, and nothing is shown that the server did not return.
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZLink, ZNote, ZPill, ZSection } from "../../ZenKit.jsx";
import { Page, Head, Skel, signedIn, lsGet } from "../homeShared.jsx";
import { useScopedFlag, useScopedState } from "../../../connect/connect-scoped-state.mjs";
import { accountScopeOf, accountSettle, orgGuard, orgLive, orgScopeOf, orgSettle } from "./accountScope.mjs";
import { OrgAccountScope, orgAccountScopeValue } from "./orgAccountContext.js";

export const human = (s) => { const t = String(s || "").toLowerCase().replace(/[._]/g, " ").trim(); return t ? t[0].toUpperCase() + t.slice(1) : ""; };
export const when = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""; };
const STATUS = { active: "Active", invited: "Invited", suspended: "Paused" };

const GET_IDLE = { status: "idle", data: null, error: null };

// Liveness fence for one organisation screen: the mounted instance, the account boundary and the organisation the
// picker has selected right now. `scope` is the key its private state is stamped with; `live()` and `guard()` are the
// read and write fences. Outside Frame (untracked) the fence falls back to the screen's own organisation, so nothing
// can be written without a selected organisation either way.
export function useOrgFence(ctx, org) {
  const tracked = useContext(OrgAccountScope);
  const sel = useRef({ picker: null, org: null });
  sel.current = { picker: tracked && typeof tracked === "object" ? tracked.currentOrg : null, org };
  const currentOrg = useCallback(() => (sel.current.picker ? sel.current.picker() : sel.current.org), []);
  const live = useCallback(() => orgLive(ctx, org, currentOrg), [ctx, org, currentOrg]);
  const guard = useCallback(() => orgGuard(ctx, org, currentOrg), [ctx, org, currentOrg]);
  return { scope: orgScopeOf(ctx, org), currentOrg, live, guard };
}

export function useGet(path, space, deps) {
  const ctx = deps.ctx;
  const { scope, currentOrg } = useOrgFence(ctx, space);
  const [st, setSt] = useScopedState(scope, GET_IDLE);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!space || !scope) return undefined;
    let live = true; setSt({ status: "loading", data: null, error: null });
    orgSettle(ctx, space, currentOrg, Promise.resolve().then(() => ctx.api(path, { headers: { "X-HOWDI-Space": space } }))).then((data) => live && setSt({ status: "ready", data, error: null }), (error) => live && setSt({ status: "error", data: null, error }));
    return () => { live = false; };
  }, [path, space, tick, ctx, scope, setSt, currentOrg]);
  return [st, () => setTick((n) => n + 1)];
}

// Which organisation: the one chosen on G24 (device-local), else the only one, else a picker.
const SP_IDLE = { status: "idle", spaces: [] };

function useSpace(ctx, params) {
  const user = signedIn(ctx); const scope = accountScopeOf(ctx);
  const [sp, setSp] = useScopedState(scope, SP_IDLE);
  const [code, setCode] = useScopedState(scope, params?.space || null);
  useEffect(() => {
    if (!user) return undefined; let live = true; setSp({ status: "loading", spaces: [] });
    accountSettle(ctx, Promise.resolve().then(() => ctx.api("/api/v8/org/spaces"))).then((d) => { if (!live) return; const spaces = Array.isArray(d?.spaces) ? d.spaces : []; setSp({ status: "ready", spaces }); setCode((c) => c || (() => { const g = lsGet("howdi.zen.space", "personal"); const pick = g && g !== "personal" && spaces.some((s) => s.code === g.code) ? g.code : spaces.length === 1 ? spaces[0].code : null; return pick; })()); },
      (e) => live && setSp({ status: e?.status === 404 || e?.status === 501 || e?.status === 503 ? "none" : "error", spaces: [] }));
    return () => { live = false; };
  }, [ctx, user, scope, setSp, setCode]);
  const space = sp.spaces.find((s) => s.code === code) || null;
  const codeRef = useRef(code); codeRef.current = code;
  return { user, sp, space, code, codeRef, setCode };
}

export function Frame({ id, title, ctx, params, back, children, proposal = "Proposal", footer = "New Zen V2 proposal — awaiting final visual acceptance." }) {
  const S = useSpace(ctx, params);
  const picker = S.sp.spaces.length > 1 && (
    <div className="zh-chips" role="group" aria-label="Organisation">{S.sp.spaces.map((s) => <button key={s.code} type="button" className={`zh-chip${S.code === s.code ? " on" : ""}`} aria-pressed={S.code === s.code} onClick={() => S.setCode(s.code)}>{s.name}</button>)}</div>
  );
  let body;
  if (!S.user) body = <div className="zh-center"><div className="zh-ico-c">{ZI.lock}</div><h2>Sign in to see your organisation</h2><p>It only shows organisations you belong to.</p><button type="button" className="zk-btn" onClick={() => ctx.requireLogin()}>Sign in</button></div>;
  else if (S.sp.status === "loading") body = <div className="zk-card zk-list" aria-hidden="true"><div className="zk-row"><Skel w={40} h={40} r={13} /><Skel w="60%" /></div><div className="zk-row"><Skel w={40} h={40} r={13} /><Skel w="50%" /></div></div>;
  else if (S.sp.status === "error") body = <ZNote kind="err" icon={ZI.alert}><span>Your organisations didn't load. <ZLink onClick={() => window.location.reload()}>Try again</ZLink></span></ZNote>;
  else if (S.sp.status === "none" || !S.sp.spaces.length) body = <ZCard><p>You don't belong to an organisation yet. Organisations you join or create appear here.</p></ZCard>;
  else if (!S.space) body = <ZNote kind="info"><span>Choose an organisation above.</span></ZNote>;
  else body = <OrgAccountScope.Provider value={orgAccountScopeValue(ctx, S.space.code, () => S.codeRef.current, orgScopeOf(ctx, S.space.code))}>{children(S.space)}</OrgAccountScope.Provider>;
  return <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>{proposal}</ZPill>} />{picker}{body}
    <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>{footer}</p></Page>;
}

// Shows one read: loading, "your role can't see this", failure with retry, or the ready view.
export function Read({ st, retry, what, children }) {
  if (st.status === "idle" || st.status === "loading") return <div className="zk-card zk-list" aria-hidden="true">{[0, 1, 2].map((i) => <div key={i} className="zk-row"><Skel w={40} h={40} r={13} /><Skel w="55%" /></div>)}</div>;
  if (st.status === "error") {
    if (st.error?.status === 403) return <ZNote kind="info" icon={ZI.lock}><span>Your role here doesn't include {what}.</span></ZNote>;
    return <ZNote kind="err" icon={ZI.alert}><span>{what[0].toUpperCase() + what.slice(1)} didn't load. <ZLink onClick={retry}>Try again</ZLink></span></ZNote>;
  }
  return children(st.data);
}

export const say = (e) => (e && e.message) || "That didn't work. Please try again.";
export const send = (ctx, space, path, body) => ctx.api(path, { method: "POST", headers: { "X-HOWDI-Space": space }, body });
// Rows. With `act`, a member that has a public @handle gets the actions that make sense for their status; the server decides who may use them.
export function MemberRows({ members, act }) {
  const next = { active: [["suspended", "Pause"], ["ended", "End"]], suspended: [["active", "Resume"], ["ended", "End"]], invited: [["ended", "Cancel invitation"]] };
  return <div className="zk-card zk-list">{members.map((m, i) => (
    <div key={i} className="zk-row" data-testid="org-member" style={{ flexWrap: "wrap" }}><span className="zk-ric tile">{ZI.users}</span>
      <span className="zk-rt"><b>{m.handle || "A member"}</b><small>{m.role_label || human(m.role)}</small></span>
      {m.status !== "active" && <ZPill>{STATUS[m.status] || human(m.status)}</ZPill>}
      {act && m.handle && (next[m.status] || []).map(([to, label]) => <button key={to} type="button" className="zk-link" style={{ marginLeft: 10 }} onClick={() => act(m, to)}>{label}</button>)}</div>))}</div>;
}

// Invite by @handle into a role of this organisation's kind. Nothing is shown as done unless the server said so.
function InviteForm({ space, ctx, onDone }) {
  const [roles] = useGet("/api/v8/org/roles", space.code, { ctx });
  const { scope, currentOrg, guard } = useOrgFence(ctx, space.code);
  const [h, setH] = useScopedState(scope, ""); const [role, setRole] = useScopedState(scope, ""); const [busy, setBusy] = useScopedFlag(scope); const [msg, setMsg] = useScopedState(scope, null);
  const list = roles.data?.roles || []; const pick = role || list.find((r) => r.code !== "owner")?.code || "";
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try { guard(); await orgSettle(ctx, space.code, currentOrg, send(ctx, space.code, "/api/v8/org/members", { handle: h.trim(), role: pick })); setH(""); setMsg({ ok: true, t: "Invitation recorded. The person still has to accept it." }); onDone(); }
    catch (er) { setMsg({ ok: false, t: say(er) }); }
    setBusy(false);
  };
  return <ZCard><form onSubmit={submit} style={{ display: "grid", gap: 10 }}><b>Invite someone</b>
    <ZField label="Their HOWDI @handle"><ZInput value={h} maxLength={41} placeholder="@name" onChange={(e) => setH(e.target.value)} /></ZField>
    <ZField label="Role"><select className="zk-input" value={pick} onChange={(e) => setRole(e.target.value)}>{list.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}</select></ZField>
    <ZBtn type="submit" disabled={busy || h.trim().length < 2 || !pick}>{busy ? "Sending…" : "Invite"}</ZBtn>
    {msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.t}</span></ZNote>}</form></ZCard>;
}
function useActions(space, ctx, reload) {
  const { scope, currentOrg, guard } = useOrgFence(ctx, space.code);
  const [msg, setMsg] = useScopedState(scope, null);
  const act = async (m, to) => {
    setMsg(null);
    try { guard(); await orgSettle(ctx, space.code, currentOrg, send(ctx, space.code, "/api/v8/org/members/status", { handle: m.handle, role: m.role, to })); setMsg({ ok: true, t: "Done." }); reload(); }
    catch (er) { setMsg({ ok: false, t: say(er) }); }
  };
  return [act, msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.t}</span></ZNote>];
}

export function OAD002({ back, go, ctx, params }) {
  return <Frame id="OAD002" title="Members & roles" ctx={ctx} params={params} back={back}>{(space) => <Members space={space} ctx={ctx} go={go} />}</Frame>;
}
function Members({ space, ctx, go }) {
  const [st, retry] = useGet("/api/v8/org/members", space.code, { ctx });
  const [act, actMsg] = useActions(space, ctx, retry);
  return <>
    <ZNote kind="shield"><span>You are {space.role_label || human(space.role)} in {space.name}. Phone numbers and addresses are never listed.</span></ZNote>
    <ZSection title="People">
      <Read st={st} retry={retry} what="the member list">{(d) => d.members?.length ? <MemberRows members={d.members} act={act} /> : <ZCard><p>No members to show.</p></ZCard>}</Read>
    </ZSection>{actMsg}
    <InviteForm space={space} ctx={ctx} onDone={retry} />
    <div className="zk-card zk-list">
      <button type="button" className="zk-row" onClick={() => go("ORG009", { space: space.code })}><span className="zk-ric tile">{ZI.users}</span><span className="zk-rt"><b>Membership requests</b><small>People invited and not yet active</small></span><span className="zk-rch">{ZI.chev}</span></button>
      <button type="button" className="zk-row" onClick={() => go("ORG011", { space: space.code })}><span className="zk-ric tile">{ZI.shield}</span><span className="zk-rt"><b>Permission matrix</b><small>What each role can do</small></span><span className="zk-rch">{ZI.chev}</span></button>
      <button type="button" className="zk-row" onClick={() => go("ORG017", { space: space.code })}><span className="zk-ric tile">{ZI.doc}</span><span className="zk-rt"><b>Audit activity</b><small>Who changed what</small></span><span className="zk-rch">{ZI.chev}</span></button>
    </div>
    <div className="zk-card zk-list">{[['ORG008', 'Team invitations', 'Who has been invited', ZI.users], ['ORG006', 'Branch setup', 'Branches', ZI.store], ['ORG007', 'Department setup', 'Departments', ZI.users], ['OAD005', 'Org reports', 'Counts from your member list', ZI.doc], ['OAD004', 'Billing & plan', 'Plan and billing', ZI.wallet], ['OAD008', 'Org settings', 'Name, type and your role', ZI.shield]].map(([id, t, sub, ic]) => (
      <button key={id} type="button" className="zk-row" onClick={() => go(id, { space: space.code })}><span className="zk-ric tile">{ic}</span><span className="zk-rt"><b>{t}</b><small>{sub}</small></span><span className="zk-rch">{ZI.chev}</span></button>))}</div>
    <ZNote kind="info"><span>Changing someone's role isn't available yet. Only the invited person can accept an invitation.</span></ZNote>
  </>;
}

export function ORG009({ back, ctx, params }) {
  return <Frame id="ORG009" title="Membership requests" ctx={ctx} params={params} back={back}>{(space) => <Requests space={space} ctx={ctx} />}</Frame>;
}
function Requests({ space, ctx }) {
  const [st, retry] = useGet("/api/v8/org/members", space.code, { ctx });
  return <>
    <Read st={st} retry={retry} what="membership requests">{(d) => {
      const pending = (d.members || []).filter((m) => m.status === "invited");
      return <>
        {pending.length ? <ZSection title={`Waiting to join · ${pending.length}`}><MemberRows members={pending} /></ZSection> : <ZCard><p>No one is waiting to join {space.name}.</p></ZCard>}
        <ZNote kind="info"><span>These are people the organisation has invited. Requests from other people to join, and approving or declining them, aren't available yet.</span></ZNote>
      </>;
    }}</Read>
  </>;
}

export function ORG010({ back, ctx, params }) {
  return <Frame id="ORG010" title="Role assignment" ctx={ctx} params={params} back={back}>{(space) => <Assign space={space} ctx={ctx} />}</Frame>;
}
function Assign({ space, ctx }) {
  const [st, retry] = useGet("/api/v8/org/members", space.code, { ctx });
  return <Read st={st} retry={retry} what="roles">{(d) => {
    const by = {}; for (const m of d.members || []) { (by[m.role_label || human(m.role)] ||= []).push(m); }
    return <>
      {Object.keys(by).length ? Object.entries(by).map(([role, ms]) => <ZSection key={role} title={`${role} · ${ms.length}`}><MemberRows members={ms} /></ZSection>) : <ZCard><p>No members to show.</p></ZCard>}
      <ZNote kind="info"><span>Changing someone's role isn't available in the app yet. Roles are shown exactly as the organisation has set them.</span></ZNote>
    </>;
  }}</Read>;
}

export function ORG011({ back, ctx, params }) {
  return <Frame id="ORG011" title="Permission matrix" ctx={ctx} params={params} back={back}>{(space) => <Matrix space={space} ctx={ctx} />}</Frame>;
}
function Matrix({ space, ctx }) {
  const [st, retry] = useGet("/api/v8/org/roles", space.code, { ctx });
  return <Read st={st} retry={retry} what="the permission matrix">{(d) => <>
    <div className="zk-card" style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }} data-testid="org-matrix">
      <thead><tr><th style={{ textAlign: "left", padding: 10 }}>Can…</th>{d.roles.map((r) => <th key={r.code} style={{ padding: 10 }}>{r.label}</th>)}</tr></thead>
      <tbody>{d.capabilities.map((c) => <tr key={c.code}><td style={{ padding: 10 }}>{c.description}</td>
        {d.roles.map((r) => { const on = r.capabilities.includes(c.code); return <td key={r.code} style={{ textAlign: "center", padding: 10 }} aria-label={`${r.label}: ${on ? "yes" : "no"}`}>{on ? "✓" : "—"}</td>; })}</tr>)}</tbody>
    </table></div>
    <ZNote kind="shield"><span>This is read-only. Permissions are checked on the server every time, whatever this screen shows.</span></ZNote>
  </>}</Read>;
}

const ACTION = { "membership.invited": "invited someone", "membership.status_changed": "changed a membership" };
const actText = (a) => ACTION[a] || human(a);
function AuditList({ space, ctx }) {
  const [st, retry] = useGet("/api/v8/org/audit", space.code, { ctx });
  return <Read st={st} retry={retry} what="audit activity">{(d) => <>
    <ZNote kind={d.chain.ok ? "shield" : "err"} icon={d.chain.ok ? undefined : ZI.alert}><span>{d.chain.ok ? `The record is intact: ${d.chain.count} events checked and none altered.` : "This record failed its integrity check. Report this to HOWDI."}</span></ZNote>
    {d.events.length ? <div className="zk-card zk-list">{d.events.map((e) => (
      <div key={e.seq} className="zk-row" data-testid="org-audit-row"><span className="zk-ric tile">{ZI.doc}</span>
        <span className="zk-rt"><b>{e.by} {actText(e.action)}</b><small>{when(e.at)}{e.role ? ` · ${human(e.role)}` : ""}</small></span></div>))}</div>
      : <ZCard><p>Nothing has been recorded yet.</p></ZCard>}
    {d.more && <ZNote kind="info"><span>Showing the newest events.</span></ZNote>}
  </>}</Read>;
}
export function ORG017({ back, ctx, params }) {
  return <Frame id="ORG017" title="Audit activity" ctx={ctx} params={params} back={back}>{(space) => <AuditList space={space} ctx={ctx} />}</Frame>;
}
export function OAD006({ back, ctx, params }) {
  return <Frame id="OAD006" title="Organisation audit" ctx={ctx} params={params} back={back}>{(space) => <AuditList space={space} ctx={ctx} />}</Frame>;
}

// A setup area whose records don't exist on the server yet: says so, shows what the organisation is, invents nothing.
function Pending({ space, title, why, children }) {
  return <>
    <ZCard><div className="zk-rt"><b>{title}</b><small>{space.name}</small></div></ZCard>
    <ZNote kind="info" icon={ZI.alert}><span>{why}</span></ZNote>{children}
  </>;
}
const KIND = { store: "Store", school: "School", college: "College", startup: "Startup", other: "Organisation" };
const Pend = (id, title, why) => function P({ back, ctx, params }) {
  return <Frame id={id} title={title} ctx={ctx} params={params} back={back}>{(space) => <Pending space={space} title={title} why={why} />}</Frame>;
};
export const ORG006 = Pend("ORG006", "Branch setup", "Branches can't be set up in the app yet. When they can, they'll be listed and managed here. Nothing has been created for this organisation.");
export const ORG007 = Pend("ORG007", "Department setup", "Departments can't be set up in the app yet. Nothing has been created for this organisation.");
export const OAD004 = Pend("OAD004", "Billing & plan", "Plans and billing aren't switched on. Nothing is charged, and no plan is active on this organisation through the app.");

export function ORG008({ back, ctx, params }) {
  return <Frame id="ORG008" title="Team invitations" ctx={ctx} params={params} back={back}>{(space) => <Invites space={space} ctx={ctx} />}</Frame>;
}
function Invites({ space, ctx }) {
  const [st, retry] = useGet("/api/v8/org/members", space.code, { ctx });
  const [act, actMsg] = useActions(space, ctx, retry);
  return <Read st={st} retry={retry} what="invitations">{(d) => {
    const inv = (d.members || []).filter((m) => m.status === "invited");
    return <>
      {inv.length ? <ZSection title={`Invited · ${inv.length}`}><MemberRows members={inv} act={act} /></ZSection> : <ZCard><p>No invitations are waiting.</p></ZCard>}{actMsg}
      <InviteForm space={space} ctx={ctx} onDone={retry} />
      <ZNote kind="info"><span>An invitation stays pending until the invited person accepts it. Accepting isn't available in the app yet.</span></ZNote>
    </>;
  }}</Read>;
}

export function OAD005({ back, ctx, params }) {
  return <Frame id="OAD005" title="Org reports" ctx={ctx} params={params} back={back}>{(space) => <Reports space={space} ctx={ctx} />}</Frame>;
}
function Reports({ space, ctx }) {
  const [m, retryM] = useGet("/api/v8/org/members", space.code, { ctx });
  const [a] = useGet("/api/v8/org/audit?limit=1", space.code, { ctx });
  return <Read st={m} retry={retryM} what="reports">{(d) => {
    const ms = d.members || []; const n = (f) => ms.filter(f).length; const roles = {};
    for (const x of ms) { const k = x.role_label || human(x.role); roles[k] = (roles[k] || 0) + 1; }
    return <>
      <div className="zk-card zk-list" data-testid="org-report">
        <div className="zk-row"><span className="zk-rt"><b>{n((x) => x.status === "active")}</b><small>Active members</small></span></div>
        <div className="zk-row"><span className="zk-rt"><b>{n((x) => x.status === "invited")}</b><small>Invited, not yet active</small></span></div>
        <div className="zk-row"><span className="zk-rt"><b>{n((x) => x.status === "suspended")}</b><small>Paused</small></span></div>
        {a.status === "ready" && <div className="zk-row"><span className="zk-rt"><b>{a.data.chain.count}</b><small>Recorded changes</small></span></div>}
      </div>
      <ZSection title="By role"><div className="zk-card zk-list">{Object.entries(roles).map(([r, c]) => <div key={r} className="zk-row"><span className="zk-rt"><b>{r}</b></span><ZPill>{c}</ZPill></div>)}</div></ZSection>
      <ZNote kind="info"><span>Counts come from your organisation's member list. Sales, attendance and other business reports aren't available yet.</span></ZNote>
    </>;
  }}</Read>;
}

export function OAD008({ back, ctx, params }) {
  return <Frame id="OAD008" title="Org settings" ctx={ctx} params={params} back={back}>{(space) => <>
    <div className="zk-card zk-list" data-testid="org-settings">
      <div className="zk-row"><span className="zk-rt"><b>{space.name}</b><small>Organisation name</small></span></div>
      <div className="zk-row"><span className="zk-rt"><b>{KIND[space.kind] || human(space.kind)}</b><small>Type</small></span></div>
      <div className="zk-row"><span className="zk-rt"><b>{space.code}</b><small>Organisation code</small></span></div>
      <div className="zk-row"><span className="zk-rt"><b>{space.role_label || human(space.role)}</b><small>Your role</small></span></div>
    </div>
    <ZNote kind="info"><span>Editing organisation details isn't available in the app yet. Ask HOWDI support to change the name or type.</span></ZNote>
  </>}</Frame>;
}

export const OAD007 = Pend("OAD007", "Data export", "Exporting organisation data isn't available yet. No file has been prepared and nothing is downloaded.");
export const ORG014 = Pend("ORG014", "Service catalog", "A service catalog can't be set up in the app yet. Nothing is listed for this organisation.");
export const ORG015 = Pend("ORG015", "Operating hours", "Operating hours can't be set in the app yet. No hours are shown to customers.");
export const ORG016 = Pend("ORG016", "Subscription and billing", "Subscriptions and billing aren't switched on. Nothing is charged, and no plan is active through the app.");
export const ORG018 = Pend("ORG018", "Organization closure and offboarding", "Closing an organisation isn't available in the app. It is done with HOWDI after verification, so nothing here can close or remove your organisation.");

// Your organisations (the only organisations the server will tell you about). Discovering other organisations has no backend yet.
function Mine({ id, title, back, ctx, go }) {
  const user = signedIn(ctx); const scope = accountScopeOf(ctx);
  const [sp, setSp] = useScopedState(scope, SP_IDLE);
  useEffect(() => {
    if (!user) return undefined; let live = true; setSp({ status: "loading", spaces: [] });
    accountSettle(ctx, Promise.resolve().then(() => ctx.api("/api/v8/org/spaces"))).then((d) => live && setSp({ status: "ready", spaces: Array.isArray(d?.spaces) ? d.spaces : [] }), (e) => live && setSp({ status: e?.status === 404 || e?.status === 501 || e?.status === 503 ? "ready" : "error", spaces: [] }));
    return () => { live = false; };
  }, [ctx, user, scope, setSp]);
  return <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>Proposal</ZPill>} />
    {!user && <div className="zh-center"><div className="zh-ico-c">{ZI.lock}</div><h2>Sign in to see your organisations</h2><button type="button" className="zk-btn" onClick={() => ctx.requireLogin()}>Sign in</button></div>}
    {user && sp.status === "loading" && <div className="zk-card zk-list" aria-hidden="true"><div className="zk-row"><Skel w={40} h={40} r={13} /><Skel w="60%" /></div></div>}
    {user && sp.status === "error" && <ZNote kind="err" icon={ZI.alert}><span>Your organisations didn't load. <ZLink onClick={() => window.location.reload()}>Try again</ZLink></span></ZNote>}
    {user && sp.status === "ready" && (sp.spaces.length ? <div className="zk-card zk-list" data-testid="org-mine">{sp.spaces.map((s) => (
      <button key={s.code + s.role} type="button" className="zk-row" onClick={() => go("OAD001", { space: s.code })}><span className="zk-ric tile">{ZI.store}</span><span className="zk-rt"><b>{s.name}</b><small>{KIND[s.kind] || human(s.kind)} · {s.role_label || human(s.role)}</small></span><span className="zk-rch">{ZI.chev}</span></button>))}</div>
      : <ZCard><p>You don't belong to an organisation yet.</p></ZCard>)}
    {user && sp.status === "ready" && <ZNote kind="info"><span>Searching for other organisations isn't available yet. This list shows only the organisations you belong to.</span></ZNote>}
    <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>New Zen V2 proposal — awaiting final visual acceptance.</p></Page>;
}
export const ORG001 = (p) => <Mine id="ORG001" title="Organization discovery" {...p} />;
export const ORG013 = (p) => <Mine id="ORG013" title="Organization directory" {...p} />;

export function OAD001({ back, go, ctx, params }) {
  return <Frame id="OAD001" title="Org dashboard" ctx={ctx} params={params} back={back}>{(space) => <Dash space={space} ctx={ctx} go={go} />}</Frame>;
}
function Dash({ space, ctx, go }) {
  const [m, retryM] = useGet("/api/v8/org/members", space.code, { ctx });
  const [a] = useGet("/api/v8/org/audit?limit=3", space.code, { ctx });
  const tools = [["OAD002", "Members & roles", ZI.users], ["ORG008", "Team invitations", ZI.users], ["ORG011", "Permission matrix", ZI.shield], ["OAD005", "Org reports", ZI.doc], ["ORG017", "Audit activity", ZI.doc], ["OAD003", "Branch manager", ZI.store], ["ORG014", "Service catalog", ZI.store], ["ORG015", "Operating hours", ZI.clock || ZI.doc], ["ORG016", "Subscription and billing", ZI.wallet], ["OAD007", "Data export", ZI.doc], ["OAD008", "Org settings", ZI.shield], ["CFG001", "Setup Studio", ZI.doc], ["CRM001", "Sales workspace", ZI.users], ["HRM001", "HR dashboard", ZI.users], ["EMP001", "Employee home", ZI.users], ["POS001", "Counter select", ZI.store], ["STR001", "Branches", ZI.store], ["GRO002", "Grocery", ZI.store], ["HOT001", "Hospitality", ZI.store], ["MED001", "Pharmacy", ZI.store], ["WEB002", "Website management", ZI.store], ["WBD002", "Website builder", ZI.store],  ["ORG018", "Closure and offboarding", ZI.alert]];
  return <>
    <ZCard><div className="zk-rt"><b>{space.name}</b><small>{KIND[space.kind] || human(space.kind)} · you are {space.role_label || human(space.role)}</small></div></ZCard>
    <Read st={m} retry={retryM} what="the member list">{(d) => { const ms = d.members || []; const n = (s) => ms.filter((x) => x.status === s).length;
      return <div className="zk-card zk-list" data-testid="org-dash"><div className="zk-row"><span className="zk-rt"><b>{n("active")}</b><small>Active members</small></span></div><div className="zk-row"><span className="zk-rt"><b>{n("invited")}</b><small>Invited</small></span></div></div>; }}</Read>
    {a.status === "ready" && a.data.events.length > 0 && <ZSection title="Latest activity"><div className="zk-card zk-list">{a.data.events.map((e) => <div key={e.seq} className="zk-row"><span className="zk-rt"><b>{e.by} {actText(e.action)}</b><small>{when(e.at)}</small></span></div>)}</div></ZSection>}
    <ZSection title="Manage"><div className="zk-card zk-list">{tools.map(([id, t, ic]) => <button key={id} type="button" className="zk-row" onClick={() => go(id, { space: space.code })}><span className="zk-ric tile">{ic}</span><span className="zk-rt"><b>{t}</b></span><span className="zk-rch">{ZI.chev}</span></button>)}</div></ZSection>
  </>;
}

export const SCREENS = { OAD002, ORG009, ORG010, ORG011, ORG017, OAD006, ORG008, OAD004, OAD005, OAD008, OAD001, OAD007, ORG001, ORG013, ORG014, ORG015, ORG016, ORG018 };
