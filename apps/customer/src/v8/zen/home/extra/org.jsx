// Zen V2 — Home module: ORGANISATION screens (Organisation OS, batch 1). NEW ZEN V2 PROPOSALS — composed from the Atlas titles with the
// Zen V2 kit; no approved frame exists, so each screen is labelled "Proposal" until the final visual acceptance.
//   OAD002  Members & roles          (Atlas OAD-002)  GET /api/v8/org/members          members.view
//   ORG009  Membership requests      (Atlas ORG-009)  GET /api/v8/org/members          people invited and not yet active; requests/approval are not available yet
//   ORG010  Role assignment          (Atlas ORG-010)  GET /api/v8/org/members + /roles who holds which role; changing a role is not available yet
//   ORG011  Permission matrix        (Atlas ORG-011)  GET /api/v8/org/roles            roles x capabilities, read-only
//   ORG017  Audit activity           (Atlas ORG-017)  GET /api/v8/org/audit            audit.view; tamper-evident chain status
//   OAD006  Organisation audit       (Atlas OAD-006)  same data, administration framing
// ORG-012 Workspace switch is G24 (clear match). Every call carries X-HOWDI-Space as a selector only; the server re-checks membership,
// role and capability. Nothing here changes data, and nothing is shown that the server did not return.
import { useEffect, useRef, useState } from "react";
import { ZI, ZCard, ZLink, ZNote, ZPill, ZSection } from "../../ZenKit.jsx";
import { Page, Head, Skel, signedIn, lsGet } from "../homeShared.jsx";

const human = (s) => { const t = String(s || "").toLowerCase().replace(/[._]/g, " ").trim(); return t ? t[0].toUpperCase() + t.slice(1) : ""; };
const when = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""; };
const STATUS = { active: "Active", invited: "Invited", suspended: "Paused" };

function useGet(path, space, deps) {
  const [st, setSt] = useState({ status: "idle", data: null, error: null });
  const [tick, setTick] = useState(0);
  const ref = useRef(null); ref.current = { path, space };
  useEffect(() => {
    if (!space) return undefined;
    let live = true; setSt({ status: "loading", data: null, error: null });
    deps.ctx.api(path, { headers: { "X-HOWDI-Space": space } }).then((data) => live && setSt({ status: "ready", data, error: null }), (error) => live && setSt({ status: "error", data: null, error }));
    return () => { live = false; };
  }, [path, space, tick, deps.ctx]); // eslint-disable-line react-hooks/exhaustive-deps
  return [st, () => setTick((n) => n + 1)];
}

// Which organisation: the one chosen on G24 (device-local), else the only one, else a picker.
function useSpace(ctx, params) {
  const user = signedIn(ctx);
  const [sp, setSp] = useState({ status: user ? "loading" : "idle", spaces: [] });
  const [code, setCode] = useState(params?.space || null);
  useEffect(() => {
    if (!user) return undefined; let live = true;
    ctx.api("/api/v8/org/spaces").then((d) => { if (!live) return; const spaces = Array.isArray(d?.spaces) ? d.spaces : []; setSp({ status: "ready", spaces }); setCode((c) => c || (() => { const g = lsGet("howdi.zen.space", "personal"); const pick = g && g !== "personal" && spaces.some((s) => s.code === g.code) ? g.code : spaces.length === 1 ? spaces[0].code : null; return pick; })()); },
      (e) => live && setSp({ status: e?.status === 404 || e?.status === 501 || e?.status === 503 ? "none" : "error", spaces: [] }));
    return () => { live = false; };
  }, [ctx, user]);
  const space = sp.spaces.find((s) => s.code === code) || null;
  return { user, sp, space, code, setCode };
}

function Frame({ id, title, ctx, params, back, children }) {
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
  else body = children(S.space);
  return <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>Proposal</ZPill>} />{picker}{body}
    <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>New Zen V2 proposal — awaiting final visual acceptance.</p></Page>;
}

// Shows one read: loading, "your role can't see this", failure with retry, or the ready view.
function Read({ st, retry, what, children }) {
  if (st.status === "idle" || st.status === "loading") return <div className="zk-card zk-list" aria-hidden="true">{[0, 1, 2].map((i) => <div key={i} className="zk-row"><Skel w={40} h={40} r={13} /><Skel w="55%" /></div>)}</div>;
  if (st.status === "error") {
    if (st.error?.status === 403) return <ZNote kind="info" icon={ZI.lock}><span>Your role here doesn't include {what}.</span></ZNote>;
    return <ZNote kind="err" icon={ZI.alert}><span>{what[0].toUpperCase() + what.slice(1)} didn't load. <ZLink onClick={retry}>Try again</ZLink></span></ZNote>;
  }
  return children(st.data);
}

function MemberRows({ members }) {
  return <div className="zk-card zk-list">{members.map((m, i) => (
    <div key={i} className="zk-row" data-testid="org-member"><span className="zk-ric tile">{ZI.users}</span>
      <span className="zk-rt"><b>{m.handle || "A member"}</b><small>{m.role_label || human(m.role)}</small></span>
      {m.status !== "active" && <ZPill>{STATUS[m.status] || human(m.status)}</ZPill>}</div>))}</div>;
}

export function OAD002({ back, go, ctx, params }) {
  return <Frame id="OAD002" title="Members & roles" ctx={ctx} params={params} back={back}>{(space) => <Members space={space} ctx={ctx} go={go} />}</Frame>;
}
function Members({ space, ctx, go }) {
  const [st, retry] = useGet("/api/v8/org/members", space.code, { ctx });
  return <>
    <ZNote kind="shield"><span>You are {space.role_label || human(space.role)} in {space.name}. Phone numbers and addresses are never listed.</span></ZNote>
    <ZSection title="People">
      <Read st={st} retry={retry} what="the member list">{(d) => d.members?.length ? <MemberRows members={d.members} /> : <ZCard><p>No members to show.</p></ZCard>}</Read>
    </ZSection>
    <div className="zk-card zk-list">
      <button type="button" className="zk-row" onClick={() => go("ORG009", { space: space.code })}><span className="zk-ric tile">{ZI.users}</span><span className="zk-rt"><b>Membership requests</b><small>People invited and not yet active</small></span><span className="zk-rch">{ZI.chev}</span></button>
      <button type="button" className="zk-row" onClick={() => go("ORG011", { space: space.code })}><span className="zk-ric tile">{ZI.shield}</span><span className="zk-rt"><b>Permission matrix</b><small>What each role can do</small></span><span className="zk-rch">{ZI.chev}</span></button>
      <button type="button" className="zk-row" onClick={() => go("ORG017", { space: space.code })}><span className="zk-ric tile">{ZI.doc}</span><span className="zk-rt"><b>Audit activity</b><small>Who changed what</small></span><span className="zk-rch">{ZI.chev}</span></button>
    </div>
    <ZNote kind="info"><span>Inviting people and changing roles isn't available in the app yet.</span></ZNote>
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

export const SCREENS = { OAD002, ORG009, ORG010, ORG011, ORG017, OAD006 };
