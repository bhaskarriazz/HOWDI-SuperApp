// Zen V2 — Organisation OS, Batch 16: ORG001 (your organisations, invitations you can accept or decline, ask to join by code), ORG009 (invitations sent and join requests to decide),
// ORG010 (change a member's role), CRM013 (territories, sellers, routing), CRM014 (sales targets with live progress). Connected to org-membership.cjs (0016) and org-crm2.cjs (0017).
// CRM015 commissions stays "not available": no commission, incentive or payout exists pending approved financial rules. The server decides who may do what and its refusal is shown in words.
import { useEffect, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZList, ZNote, ZPill, ZRow, ZSection } from "../../ZenKit.jsx";
import { Page, Head, signedIn } from "../homeShared.jsx";
import { Read, useGet, send, say, human, when } from "./org.jsx";
import { Make, useDo, frame as rawFrame } from "./orgWork.jsx";
import { scoped, accountKey } from "./orgScope.jsx";
import { RegisterOrganisation } from "./orgRegister.jsx";
// Every screen here is remounted when the account or organisation changes (orgScope.jsx).
const frame = (id, title, Body) => rawFrame(id, title, scoped(Body));

export const LIVE = new Set(["ORG001", "ORG009", "ORG010", "CRM013", "CRM014"]);
const O = "/api/v8/org", X = O + "/crm2";
const Link = ({ onClick, children }) => <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={onClick}>{children}</button>;
const Empty = ({ t }) => <ZCard><p>{t}</p></ZCard>;
const rupees = (p) => "₹" + (Number(p) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const post = (ctx, path, body) => ctx.api(path, { method: "POST", body });

// ------------------------------------------------------------ ORG001: mine + invitations + ask to join
function Discovery({ id, title, back, go, ctx }) {
  const user = signedIn(ctx); const [tick, setTick] = useState(0); const [d, setD] = useState({ status: user ? "loading" : "idle" }); const [msg, setMsg] = useState(null); const [code, setCode] = useState(""); const [note, setNote] = useState("");
  useEffect(() => { if (!user) return undefined; let live = true;
    Promise.all([ctx.api(O + "/spaces"), ctx.api(O + "/invitations"), ctx.api(O + "/join/mine")]).then(([s, i, j]) => live && setD({ status: "ready", spaces: s.spaces || [], inv: i.invitations || [], req: j.requests || [] }), () => live && setD({ status: "error" }));
    return () => { live = false; }; }, [ctx, user, tick]);
  const act = async (path, body, ok) => { setMsg(null); try { await post(ctx, path, body); setMsg({ ok: true, t: ok }); setTick((n) => n + 1); } catch (e) { setMsg({ ok: false, t: say(e) }); } };
  return <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>Proposal</ZPill>} />
    {!user && <ZCard><p>Sign in to see your organisations and invitations.</p><ZBtn onClick={() => ctx.requireLogin()}>Sign in</ZBtn></ZCard>}
    {user && d.status === "loading" && <ZCard><p>Loading…</p></ZCard>}
    {user && d.status === "error" && <ZNote kind="err" icon={ZI.alert}><span>Your organisations didn't load.</span></ZNote>}
    {user && d.status === "ready" && <>
      <ZSection title="Your organisations">{d.spaces.length ? <ZList>{d.spaces.map((s) => <ZRow key={s.code + s.role} icon={ZI.store} title={s.name} sub={`${human(s.kind)} · ${s.role_label || human(s.role)}`} chev onClick={() => go("OAD001", { space: s.code })} />)}</ZList> : <Empty t="You don't belong to an organisation yet." />}</ZSection>
      {d.inv.length > 0 && <ZSection title="Invitations for you"><ZList>{d.inv.map((i) => <ZRow key={i.space + i.role} icon={ZI.users} title={i.name} sub={`${human(i.kind)} · invited as ${i.role_label || human(i.role)}`}
        right={<span><Link onClick={() => act(O + "/invitations/accept", { space: i.space, role: i.role }, "You joined " + i.name + ".")}>Accept</Link><Link onClick={() => act(O + "/invitations/decline", { space: i.space, role: i.role }, "Invitation declined.")}>Decline</Link></span>} />)}</ZList></ZSection>}
      <ZSection title="Ask to join an organisation"><ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); act(O + "/join", { space: code.trim().toUpperCase(), message: note.trim() || undefined }, "Request sent. The organisation's owner will decide."); setCode(""); setNote(""); }}>
        <ZField label="Organisation code (looks like ORG-ABC234)"><ZInput value={code} maxLength={10} onChange={(e) => setCode(e.target.value)} /></ZField><ZField label="A short message (optional)"><ZInput value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></ZField>
        <ZBtn type="submit" disabled={!code.trim()}>Send request</ZBtn></form></ZCard></ZSection>
      {d.req.length > 0 && <ZSection title="Your requests"><ZList>{d.req.map((r) => <ZRow key={r.id} icon={ZI.doc} title={r.space || "Organisation"} sub={`${human(r.status)}${r.role_given ? " as " + human(r.role_given) : ""} · ${when(r.created_at)}`} right={r.status === "pending" ? <Link onClick={() => act(O + "/join/withdraw", { id: r.id }, "Request withdrawn.")}>Withdraw</Link> : null} />)}</ZList></ZSection>}
      {msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.t}</span></ZNote>}
      <ZNote kind="info"><span>You can only join by an exact organisation code or an invitation. Nobody can add you without your accepting.</span></ZNote>
      <RegisterOrganisation ctx={ctx} onChanged={() => setTick((n) => n + 1)} /></>}
    <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>New Zen V2 proposal — awaiting final visual acceptance.</p></Page>;
}
// Account-level: remounted when the account changes, so another account's list, message or typed code never shows.
const ORG001 = (p) => <Discovery id="ORG001" title="Organization discovery" key={accountKey(p.ctx)} {...p} />;

// ------------------------------------------------------------ ORG009: requests to decide
function Requests({ space, ctx }) {
  const [st, retry] = useGet(O + "/membership/requests", space.code, { ctx }); const [roles] = useGet(O + "/roles", space.code, { ctx }); const [mem] = useGet(O + "/members", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  const [pick, setPick] = useState({}); const options = (roles.data?.roles || []).map((r) => [r.code, r.label || human(r.code)]);
  return <><Read st={st} retry={retry} what="join requests">{(d) => <ZSection title="People asking to join">{d.rows.some((r) => r.status === "pending") ? <ZList>{d.rows.filter((r) => r.status === "pending").map((r) => <ZRow key={r.id} icon={ZI.users} title={r.requester_handle || "A HOWDI member"} sub={`${r.message || "No message"} · ${when(r.created_at)}`}
    right={<span><select className="zk-input" style={{ width: "auto" }} value={pick[r.id] || (options[0] && options[0][0]) || ""} onChange={(e) => setPick({ ...pick, [r.id]: e.target.value })}>{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <Link onClick={() => run(O + "/membership/requests/decide", { id: r.id, decision: "approve", role: pick[r.id] || options[0]?.[0] }, "Approved. They are now a member.")}>Approve</Link><Link onClick={() => run(O + "/membership/requests/decide", { id: r.id, decision: "decline" }, "Declined.")}>Decline</Link></span>} />)}</ZList> : <Empty t="No one is waiting to join." />}</ZSection>}</Read>{note}
    <Read st={mem} retry={() => {}} what="invitations">{(d) => { const inv = (d.members || []).filter((m) => m.status === "invited"); return <ZSection title={`Invited, not yet accepted · ${inv.length}`}>{inv.length ? <ZList>{inv.map((m, i) => <ZRow key={i} icon={ZI.users} title={m.handle || "A HOWDI member"} sub={`Invited as ${m.role_label || human(m.role)}. Only they can accept.`} />)}</ZList> : <Empty t="No open invitations." />}</ZSection>; }}</Read></>;
}
// ------------------------------------------------------------ ORG010: role changes
function Roles({ space, ctx }) {
  const [st, retry] = useGet(O + "/members", space.code, { ctx }); const [roles] = useGet(O + "/roles", space.code, { ctx }); const options = (roles.data?.roles || []).map((r) => [r.code, r.label || human(r.code)]);
  return <><Read st={st} retry={retry} what="members">{(d) => (d.members || []).length ? <ZList>{d.members.filter((m) => m.status !== "ended").map((m, i) => <ZRow key={i} icon={ZI.users} title={m.handle || "A HOWDI member"} sub={`${m.role_label || human(m.role)} · ${human(m.status)}`} />)}</ZList> : <Empty t="No members to show." />}</Read>
    {options.length > 0 && <Make title="Change someone's role" ok="Role changed." done={retry} run={(v) => send(ctx, space.code, O + "/membership/role", { handle: v.h.trim(), from: v.from, to: v.to })}
      fields={[{ k: "h", label: "Their @handle", max: 40, ph: "@name" }, { k: "from", label: "Current role", options }, { k: "to", label: "New role", options }]} />}
    <ZNote kind="shield"><span>Only roles that can manage members may do this. You can't change your own role, only an owner can hand out or change the owner role, and the organisation always keeps at least one owner. Each change is recorded in the audit trail.</span></ZNote></>;
}

// ------------------------------------------------------------ CRM013: territories
function Territories({ space, ctx }) {
  const [st, retry] = useGet(X + "/territories", space.code, { ctx }); const [rep, retryR] = useGet(X + "/territory-report", space.code, { ctx }); const [run, note] = useDo(space, ctx, () => { retry(); retryR(); });
  return <><Read st={st} retry={retry} what="territories">{(d) => d.rows.length ? <ZList>{d.rows.map((t) => <ZRow key={t.code} icon={ZI.store} title={`${t.name} (${t.code})`} sub={`${human(t.status)} · ${t.sellers} sellers${t.sellers_list?.length ? " (" + t.sellers_list.map((s) => s.seller_handle).join(", ") + ")" : ""} · ${t.leads} leads · ${t.won} won`}
    right={t.status === "active" ? <Link onClick={() => run(X + "/territories/close", { code: t.code }, "Territory closed.")}>Close</Link> : null} />)}</ZList> : <Empty t="No territories yet." />}</Read>{note}
    <Make title="Add a territory" ok="Territory added." done={() => { retry(); retryR(); }} run={(v) => send(ctx, space.code, X + "/territories", { name: v.name.trim(), note: (v.note || "").trim() || undefined })} fields={[{ k: "name", label: "Name", max: 60 }, { k: "note", label: "Note (optional)", max: 200, opt: true }]} />
    <Make title="Add or remove a seller" ok="Saved." done={retry} run={(v) => send(ctx, space.code, X + "/territories/seller", { code: v.c.trim().toUpperCase(), handle: v.h.trim(), active: v.a !== "remove" })} fields={[{ k: "c", label: "Territory code", max: 16 }, { k: "h", label: "Seller @handle", max: 40, ph: "@name" }, { k: "a", label: "Action", options: [["add", "Add"], ["remove", "Remove"]] }]} />
    <Make title="Put a lead in a territory (assigns the least-busy seller if unassigned)" ok="Lead routed." done={() => { retry(); retryR(); }} run={(v) => send(ctx, space.code, X + "/territories/route", { number: v.n.trim().toUpperCase(), territory: v.t.trim().toUpperCase() })} fields={[{ k: "n", label: "Lead number", max: 16 }, { k: "t", label: "Territory code", max: 16 }]} />
    <ZSection title="By territory"><Read st={rep} retry={retryR} what="the territory report">{(d) => d.rows.length ? <ZList>{d.rows.map((r) => <ZRow key={r.territory} icon={ZI.doc} title={r.name} sub={`${r.leads} leads · ${r.open} open · ${r.won} won · ${r.unassigned} unassigned · ${rupees(r.orders_paise)} confirmed orders`} />)}</ZList> : <Empty t="No leads yet." />}</Read></ZSection></>;
}
// ------------------------------------------------------------ CRM014: targets
const METRICS = [["orders_paise", "Confirmed order value (₹)"], ["leads_won", "Leads won"], ["activities", "Calls, visits and demos"]];
function Targets({ space, ctx }) {
  const [st, retry] = useGet(X + "/targets", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  const show = (t, v) => (t.metric === "orders_paise" ? rupees(v) : v);
  return <><Read st={st} retry={retry} what="targets">{(d) => d.rows.length ? <ZList>{d.rows.map((t) => <ZRow key={t.code} icon={ZI.doc} title={`${t.seller_handle || "Seller"} · ${(METRICS.find((m) => m[0] === t.metric) || [])[1] || t.metric}`}
    sub={`${show(t, t.actual)} of ${show(t, t.goal)} (${t.percent}%) · ${t.from} → ${t.to}${t.status !== "active" ? " · " + t.status : ""}`} right={t.status === "active" ? <Link onClick={() => run(X + "/targets/cancel", { code: t.code }, "Target cancelled.")}>Cancel</Link> : null} />)}</ZList> : <Empty t="No targets set." />}</Read>{note}
    <Make title="Set a target" ok="Target set." done={retry} run={(v) => send(ctx, space.code, X + "/targets", { handle: v.h.trim(), metric: v.m, goal: v.m === "orders_paise" ? Math.round(Number(v.g) * 100) : Number(v.g), from: v.f, to: v.t })} fields={[{ k: "h", label: "Seller @handle", max: 40, ph: "@name" }, { k: "m", label: "Measure", options: METRICS }, { k: "g", label: "Goal (₹ for order value, else a count)", type: "number" }, { k: "f", label: "From", type: "date" }, { k: "t", label: "To", type: "date" }]} />
    <ZNote kind="shield"><span>Progress is counted from real leads, activity and confirmed sales orders. Commissions and incentives are not available and nothing is paid out.</span></ZNote></>;
}
export const BATCH16_WORK = { ORG001, ORG009: frame("ORG009", "Membership requests", Requests), ORG010: frame("ORG010", "Role assignment", Roles), CRM013: frame("CRM013", "Territory dashboard", Territories), CRM014: frame("CRM014", "Sales targets", Targets) };
