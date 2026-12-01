// Zen V2 — Connect: Events (EVT001 discovery by code and "my events", EVT002 create, EVT003 organisation events + register, EVT005 invitations, EVT006 guest check-in, EVT007 organiser dashboard)
// and Community (CIV006 board with posts and polls, CIV007 volunteering, CIV010 moderation). Connected to backend/org/org-events.cjs and org-community.cjs (migration 0020).
// Free registration only: no tickets, prices, payments or payouts. Events are never listed publicly: members see their organisation's events; anyone with an event's exact code can join a
// "code" event; invited people see their invitation. Students and guardians never see these (the server gives them no access). CIV008 public events and CIV009 stay "not available".
import { useEffect, useRef, useState } from "react";
import { ZI, ZBtn, ZCard, ZChips, ZField, ZInput, ZList, ZNote, ZPill, ZRow, ZSection } from "../../ZenKit.jsx";
import { Page, Head, signedIn } from "../homeShared.jsx";
import { Read, useGet, send, say, human, when } from "./org.jsx";
import { Make, useDo, frame } from "./orgWork.jsx";
import { useScopedState } from "../../../connect/connect-scoped-state.mjs";
import { accountLive, accountScopeOf, accountSettle, orgScopeOf, requestSeq } from "./accountScope.mjs";

const O = "/api/v8/org", E = O + "/events", C = O + "/community";
const MINE_IDLE = { status: "idle" };
const Link = ({ onClick, children }) => <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={onClick}>{children}</button>;
const Empty = ({ t }) => <ZCard><p>{t}</p></ZCard>;
const ist = (v) => new Date(`${v}:00+05:30`).toISOString(); // a datetime-local value is India time
const parseIst = (v) => {
  const s = typeof v === "string" ? v.trim() : "";
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (!m) return null;
  const iso = m[6] ? `${s}+05:30` : `${s}:00+05:30`;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const check = new Date(ms + 198e5).toISOString().slice(0, m[6] ? 19 : 16);
  return check === s ? new Date(ms).toISOString() : null;
};

const validateEventInput = (v, { emptyCapacity }) => {
  const starts_at = parseIst(v?.s);
  if (!starts_at) return { error: "Enter a valid start date and time." };
  const ends_at = parseIst(v?.e);
  if (!ends_at) return { error: "Enter a valid end date and time." };
  if (Date.parse(ends_at) <= Date.parse(starts_at)) return { error: "The event must end after it starts." };
  const rawCap = v?.c == null ? "" : String(v.c).trim();
  let capacity = emptyCapacity;
  if (rawCap !== "") {
    const n = Number(rawCap);
    if (!Number.isInteger(n) || n < 1 || n > 5000) return { error: "Check the capacity (1 to 5,000, or leave it empty)." };
    capacity = n;
  }
  return { starts_at, ends_at, capacity };
};
const post = (ctx, path, body) => ctx.api(path, { method: "POST", body });
const STATUS = { registered: "Going", waitlisted: "On the waitlist", invited: "Invited", cancelled: "Cancelled", declined: "Declined", checked_in: "Checked in", draft: "Draft", open: "Open", closed: "Closed" };
const st = (s) => STATUS[s] || human(s);

// ------------------------------------------------------------ EVT001: my events, invitations, find by code (no organisation needed)
function Discover({ id, title, back, ctx }) {
  const user = signedIn(ctx); const scope = accountScopeOf(ctx);
  const [n, setN] = useState(0); const [d, setD] = useScopedState(scope, MINE_IDLE); const [code, setCode] = useScopedState(scope, ""); const [found, setFound] = useScopedState(scope, null); const [msg, setMsg] = useScopedState(scope, null);
  const lookSeq = useRef(null); if (!lookSeq.current) lookSeq.current = requestSeq();
  useEffect(() => { lookSeq.current.next(); }, [scope]);
  useEffect(() => { if (!user) return undefined; let live = true; setD({ status: "loading" }); accountSettle(ctx, () => ctx.api(E + "/mine"), () => live).then((r) => live && setD({ status: "ready", rows: r?.rows || [] }), () => live && setD({ status: "error" })); return () => { live = false; }; }, [ctx, user, n, setD]);
  const act = async (path, body, ok) => { if (!accountLive(ctx)) return; setMsg(null); try { await accountSettle(ctx, post(ctx, path, body)); setMsg({ ok: true, t: ok }); setN((x) => x + 1); if (found) look(found.code, { keepMessage: true }); } catch (e) { setMsg({ ok: false, t: say(e) }); } };
  const look = async (c, opt) => { if (!accountLive(ctx)) return; const token = lookSeq.current.next(); if (!opt?.keepMessage) setMsg(null); try { const r = await accountSettle(ctx, ctx.api(`${E}/lookup?code=${encodeURIComponent(c.trim().toUpperCase())}`)); if (!lookSeq.current.current(token)) return; setFound(r?.item || null); } catch (e) { if (!lookSeq.current.current(token)) return; setFound(null); setMsg({ ok: false, t: say(e) }); } };
  return <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>Proposal</ZPill>} />
    {!user ? <ZCard><p>Sign in to see your events.</p><ZBtn onClick={() => ctx.requireLogin()}>Sign in</ZBtn></ZCard> : <>
      {d.status === "error" && <ZNote kind="err" icon={ZI.alert}><span>Your events didn't load.</span></ZNote>}
      {d.status === "ready" && <ZSection title="Your events and invitations">{d.rows.length ? <ZList>{d.rows.map((r) => <ZRow key={r.code} icon={ZI.calendar} title={r.title} sub={`${st(r.status)} · ${r.organisation} · ${when(r.starts_at)}${r.venue ? " · " + r.venue : ""}`}
        right={r.status === "invited" ? <span><Link onClick={() => act(E + "/respond", { code: r.code, accept: true }, "You're in. If the event is full you're on the waitlist.")}>Accept</Link><Link onClick={() => act(E + "/respond", { code: r.code, accept: false }, "Invitation declined.")}>Decline</Link></span>
          : ["registered", "waitlisted"].includes(r.status) ? <Link onClick={() => act(E + "/leave", { code: r.code }, "Registration cancelled.")}>Cancel</Link> : null} />)}</ZList> : <Empty t="Nothing yet. Events you join or are invited to appear here." />}</ZSection>}
      <ZSection title="Find an event by its code"><ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); look(code); }}><ZField label="Event code (looks like EVT-ABC234)"><ZInput value={code} maxLength={10} onChange={(e) => setCode(e.target.value)} /></ZField><ZBtn type="submit" disabled={!code.trim()}>Look up</ZBtn></form></ZCard>
        {found && <ZCard><b>{found.title}</b><p>{found.organisation} · {when(found.starts_at)} – {when(found.ends_at)}{found.venue ? " · " + found.venue : ""}</p>{found.details && <p>{found.details}</p>}<p>{found.going} going{found.capacity ? ` of ${found.capacity}` : ""}</p>
          {["registered", "waitlisted", "checked_in"].includes(found.my_status) ? <ZPill>{st(found.my_status)}</ZPill> : <ZBtn onClick={() => act(E + "/join", { code: found.code }, "Registered. It's free; there's nothing to pay.")}>Register (free)</ZBtn>}</ZCard>}</ZSection>
      {msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.t}</span></ZNote>}
      <ZNote kind="info"><span>Events are free to join. There are no tickets or payments, and events are never listed publicly.</span></ZNote></>}
    <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>New Zen V2 proposal — awaiting final visual acceptance.</p></Page>;
}
const EVT001 = (p) => <Discover id="EVT001" title="Event discovery" {...p} />;

// ------------------------------------------------------------ EVT003: your organisation's events (register / cancel)
function Schedule({ space, ctx, code }) {
  const [s] = useGet(`${E}/sessions?code=${code}`, space.code, { ctx });
  return <Read st={s} what="the schedule">{(d) => d.rows.length ? <ZList>{d.rows.map((x) => <ZRow key={x.code} icon={ZI.calendar} title={x.title} sub={`${when(x.starts_at)} – ${when(x.ends_at)}${x.room ? " · " + x.room : ""}${x.host_note ? " · " + x.host_note : ""}`} />)}</ZList> : <Empty t="No schedule has been published for this event yet." />}</Read>;
}
// The list row is only a summary. The server's GET /events/detail returns the full record for one event: its
// description, the complete time window, seats taken, your own status, the reason an organiser cancelled it and, for an
// organiser, who runs it (@handles, never internal IDs). This panel shows exactly that and nothing invented.
function EventDetail({ space, ctx, code }) {
  const [s, retry] = useGet(`${E}/detail?code=${code}`, space.code, { ctx });
  return <Read st={s} retry={retry} what="this event">{(d) => { const x = d.item; const who = (x.organisers || []).map((o) => o.organiser_handle).filter(Boolean);
    return <><ZCard><b>{x.title} ({x.code})</b><p>{x.details || "No description was added."}</p>
      <p>{when(x.starts_at)} – {when(x.ends_at)}{x.venue ? " · " + x.venue : ""} · {st(x.status)} · {x.going}{x.capacity ? ` of ${x.capacity}` : ""} going{x.my_status ? " · you: " + st(x.my_status) : ""}</p>
      {who.length ? <p>Organised by {who.map((h) => (h.startsWith("@") ? h : `@${h}`)).join(", ")}</p> : null}</ZCard>
      {x.status === "cancelled" && x.cancel_reason ? <ZNote kind="info" icon={ZI.alert}><span>Cancelled: {x.cancel_reason}</span></ZNote> : null}</>; }}</Read>;
}
function OrgEvents({ space, ctx }) {
  const [s, retry] = useGet(E + "/list", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry); const [sch, setSch] = useScopedState(orgScopeOf(ctx, space.code), null); const [det, setDet] = useScopedState(orgScopeOf(ctx, space.code), null);
  return <><Read st={s} retry={retry} what="events">{(d) => d.rows.length ? <ZList>{d.rows.map((e) => <ZRow key={e.code} icon={ZI.calendar} title={`${e.title} (${e.code})`} sub={`${st(e.status)} · ${when(e.starts_at)}${e.venue ? " · " + e.venue : ""} · ${e.going}${e.capacity ? "/" + e.capacity : ""} going${e.my_status ? " · you: " + st(e.my_status) : ""}`}
    right={<span><Link onClick={() => setDet(det === e.code ? null : e.code)}>Details</Link><Link onClick={() => setSch(sch === e.code ? null : e.code)}>Schedule</Link>{e.status !== "open" ? null : ["registered", "waitlisted", "checked_in"].includes(e.my_status) ? (e.my_status === "checked_in" ? null : <Link onClick={() => run(E + "/cancel", { code: e.code }, "Registration cancelled.")}>Cancel</Link>) : <Link onClick={() => run(E + "/register", { code: e.code }, "Registered. It's free.")}>Register</Link>}</span>} />)}</ZList> : <Empty t="No events yet." />}</Read>{det && <EventDetail space={space} ctx={ctx} code={det} />}{sch && <Schedule space={space} ctx={ctx} code={sch} />}{note}</>;
}
// ------------------------------------------------------------ EVT002: create
// An event you run can be corrected with the backend's own POST /events/update, which tells every registered and
// invited person when the time or place changes. The server refuses a cancelled event and a capacity below the people
// already registered, and its refusal is shown in words.
const local5 = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t + 198e5).toISOString().slice(0, 16) : ""; };
function Editor({ space, ctx, e, run }) {
  const scope = orgScopeOf(ctx, space.code);
  const [v, setV] = useScopedState(scope, { t: e.title || "", v: e.venue || "", s: local5(e.starts_at), e: local5(e.ends_at), c: e.capacity ? String(e.capacity) : "", vis: e.visibility === "code" ? "code" : "members" });
  const [err, setErr] = useScopedState(scope, null);
  const submit = (x) => {
    x.preventDefault();
    const check = validateEventInput(v, { emptyCapacity: null });
    if (check.error) { setErr(check.error); return; }
    setErr(null);
    run(E + "/update", { code: e.code, title: v.t.trim(), venue: v.v.trim(), starts_at: check.starts_at, ends_at: check.ends_at, capacity: check.capacity, visibility: v.vis }, "Saved. When the time or place changes, registered and invited people are told.");
  };
  return <ZCard><form onSubmit={submit} style={{ display: "grid", gap: 10 }}><b>Edit {e.code}</b>
    <ZField label="Title"><ZInput value={v.t} maxLength={120} onChange={(x) => setV((p) => ({ ...p, t: x.target.value }))} /></ZField>
    <ZField label="Venue (optional)"><ZInput value={v.v} maxLength={160} onChange={(x) => setV((p) => ({ ...p, v: x.target.value }))} /></ZField>
    <ZField label="Starts (India time)"><ZInput type="datetime-local" value={v.s} onChange={(x) => setV((p) => ({ ...p, s: x.target.value }))} /></ZField>
    <ZField label="Ends (India time)"><ZInput type="datetime-local" value={v.e} onChange={(x) => setV((p) => ({ ...p, e: x.target.value }))} /></ZField>
    <ZField label="Seats (optional)"><ZInput type="number" value={v.c} onChange={(x) => setV((p) => ({ ...p, c: x.target.value }))} /></ZField>
    <ZField label="Who can find it"><select className="zk-input" value={v.vis} onChange={(x) => setV((p) => ({ ...p, vis: x.target.value }))}><option value="members">Members of this organisation only</option><option value="code">Members, plus anyone with the event code</option></select></ZField>
    <ZBtn type="submit" disabled={v.t.trim().length < 3 || !v.s || !v.e}>Save changes</ZBtn>
    {err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}</form></ZCard>;
}
function Create({ space, ctx }) {
  const [s, retry] = useGet(E + "/list", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry); const [ed, setEd] = useScopedState(orgScopeOf(ctx, space.code), null);
  return <><Make title="Create an event (saved as a draft)" ok="Draft created. Open it from the organiser dashboard when ready." done={retry}
    run={(v) => {
      const check = validateEventInput(v, { emptyCapacity: undefined });
      if (check.error) throw new Error(check.error);
      return send(ctx, space.code, E + "/create", { title: v.t.trim(), details: (v.d || "").trim() || undefined, venue: (v.v || "").trim() || undefined, starts_at: check.starts_at, ends_at: check.ends_at, capacity: check.capacity, visibility: v.vis });
    }}
    fields={[{ k: "t", label: "Title", max: 120 }, { k: "d", label: "Details (optional)", max: 2000, opt: true }, { k: "v", label: "Venue (optional)", max: 160, opt: true }, { k: "s", label: "Starts (India time)", type: "datetime-local" }, { k: "e", label: "Ends (India time)", type: "datetime-local" }, { k: "c", label: "Seats (optional)", type: "number", opt: true },
      { k: "vis", label: "Who can find it", options: [["members", "Members of this organisation only"], ["code", "Members, plus anyone with the event code"]] }]} />{note}
    <ZSection title="Your drafts and events"><Read st={s} retry={retry} what="events">{(d) => d.rows.some((e) => e.can_run) ? <>{<ZList>{d.rows.filter((e) => e.can_run).map((e) => <ZRow key={e.code} icon={ZI.calendar} title={`${e.title} (${e.code})`} sub={`${st(e.status)} · ${when(e.starts_at)}`} right={e.status === "cancelled" ? null : <Link onClick={() => setEd(ed === e.code ? null : e.code)}>Edit</Link>} />)}</ZList>}
      {d.rows.some((e) => e.can_run && e.code === ed) && <Editor key={`${space.code}:${ed}:${accountScopeOf(ctx)}`} space={space} ctx={ctx} e={d.rows.find((e) => e.code === ed)} run={run} />}</> : <Empty t="You aren't running any events yet." />}</Read></ZSection>
    <ZNote kind="info"><span>Only roles that can manage events may create one. Free registration only; no tickets or payments.</span></ZNote></>;
}
// ------------------------------------------------------------ pick one of the events you run
function Mine({ space, ctx, children }) {
  const [s, retry] = useGet(E + "/list", space.code, { ctx }); const [pick, setPick] = useScopedState(orgScopeOf(ctx, space.code), null);
  return <Read st={s} retry={retry} what="events">{(d) => { const mine = d.rows.filter((e) => e.can_run); if (!mine.length) return <Empty t="You aren't running any events in this organisation." />; const cur = pick || mine[0].code;
    return <><ZChips items={mine.map((e) => [e.code, e.title])} value={cur} onChange={setPick} scroll />{children(cur, mine.find((e) => e.code === cur), retry)}</>; }}</Read>;
}
// ------------------------------------------------------------ EVT005: invitations and registrations
function Invites({ space, ctx }) {
  return <Mine space={space} ctx={ctx}>{(code, e) => <InviteBody key={code} space={space} ctx={ctx} code={code} ev={e} />}</Mine>;
}
function InviteBody({ space, ctx, code, ev }) {
  const [s, retry] = useGet(`${E}/registrations?code=${code}`, space.code, { ctx });
  return <><Read st={s} retry={retry} what="registrations">{(d) => <><ZCard><p>Invited {d.item.counts.invited} · Going {d.item.counts.registered} · Waitlist {d.item.counts.waitlisted} · Declined {d.item.counts.declined || 0} · Cancelled {d.item.counts.cancelled || 0} · Checked in {d.item.counts.checked_in}{d.item.capacity ? ` · Seats ${d.item.capacity}` : ""}</p></ZCard>
    <ZList>{d.item.people.map((p, i) => <ZRow key={i} icon={ZI.users} title={p.person_handle || "A HOWDI member"} sub={`${st(p.status)} · ${when(p.at)}`} />)}</ZList></>}</Read>
    {ev && ev.status === "cancelled" ? <ZNote kind="info" icon={ZI.alert}><span>This event is cancelled. Invitations can't be sent.</span></ZNote>
      : <Make title="Invite someone by @handle" ok="Invitation sent. Only they can accept it." done={retry} run={(v) => send(ctx, space.code, E + "/invite", { code, handle: v.h.trim() })} fields={[{ k: "h", label: "Their @handle", max: 40, ph: "@name" }]} />}</>;
}
// ------------------------------------------------------------ EVT006: check-in
function Checkin({ space, ctx }) {
  return <Mine space={space} ctx={ctx}>{(code, e) => <CheckBody key={code} space={space} ctx={ctx} code={code} ev={e} />}</Mine>;
}
// The server checks guests in only for an open or closed event (POST /events/checkin refuses anything else), so the door
// shows the arrival count from the registrations payload and offers no check-in the server would refuse.
function CheckBody({ space, ctx, code, ev }) {
  const [s, retry] = useGet(`${E}/registrations?code=${code}`, space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  const can = !!ev && ["open", "closed"].includes(ev.status);
  // One press sends one check-in: a second press while the first is still being answered is ignored, so a double tap at
  // the door cannot send the same guest twice.
  const sending = useRef(false);
  const check = async (handle) => { if (sending.current) return; sending.current = true; try { await run(E + "/checkin", { code, handle }, "Checked in."); } finally { sending.current = false; } };
  return <><Read st={s} retry={retry} what="registrations">{(d) => { const rows = d.item.people.filter((p) => ["registered", "checked_in"].includes(p.status)); const x = d.item.counts;
    return <><ZCard><p>Checked in {x.checked_in} of {x.registered + x.checked_in}{x.waitlisted ? ` · Waitlist ${x.waitlisted}` : ""}</p></ZCard>
      {rows.length ? <ZList>{rows.map((p, i) => <ZRow key={i} icon={ZI.users} title={p.person_handle || "A HOWDI member"} sub={p.status === "checked_in" ? `Checked in ${when(p.checked_in_at)}` : "Registered"} right={can && p.status === "registered" && p.person_handle ? <Link onClick={() => check(p.person_handle)}>Check in</Link> : null} />)}</ZList> : <Empty t="No one has registered yet." />}</>; }}</Read>{note}
    {ev && !can ? <ZNote kind="info" icon={ZI.alert}><span>{ev.status === "cancelled" ? "This event is cancelled. Nobody can be checked in." : "Check-in opens once the event is open for registration."}</span></ZNote> : null}</>;
}
// ------------------------------------------------------------ EVT007: organiser dashboard
function Attendance({ space, ctx, code }) {
  const [s] = useGet(`${E}/attendance?code=${code}`, space.code, { ctx });
  return <Read st={s} what="attendance">{(d) => { const x = d.item; return <ZCard><b>{x.title}</b><p>Going {x.counts.registered + x.counts.checked_in} · Checked in {x.counts.checked_in} · Waitlist {x.counts.waitlisted} · Cancelled {x.counts.cancelled}{x.ended ? ` · Did not come ${x.counts.no_show}` : ""}</p>
    <p>{x.attendance_rate != null ? `Attendance ${x.attendance_rate}%` : "Attendance is worked out after the event ends."} · {x.sessions} session{x.sessions === 1 ? "" : "s"} · Volunteers: signed up {x.volunteers.signed_up || 0}, attended {x.volunteers.attended || 0}</p></ZCard>; }}</Read>;
}
function Dash({ space, ctx }) {
  const [s, retry] = useGet(E + "/report", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry); const [att, setAtt] = useScopedState(orgScopeOf(ctx, space.code), null);
  const NEXT = { draft: [["open", "Open registration"], ["cancelled", "Cancel"]], open: [["closed", "Close"], ["cancelled", "Cancel"]], closed: [["open", "Reopen"], ["cancelled", "Cancel"]], cancelled: [] };
  const ask = (code, to) => { if (to !== "cancelled") return run(E + "/status", { code, to }, "Updated."); const reason = window.prompt("Why is it cancelled? This is recorded."); if (reason) run(E + "/status", { code, to, reason }, "Event cancelled."); };
  return <><Read st={s} retry={retry} what="the events dashboard">{(d) => d.rows.length ? <ZList>{d.rows.map((e) => <ZRow key={e.code} icon={ZI.calendar} title={`${e.title} (${e.code})`} sub={`${st(e.status)} · ${when(e.starts_at)} · going ${e.registered} · checked in ${e.checked_in} · waitlist ${e.waitlisted} · invited ${e.invited}${e.capacity ? " · seats " + e.capacity : ""}`}
    right={<span><Link onClick={() => setAtt(att === e.code ? null : e.code)}>Attendance</Link>{(NEXT[e.status] || []).map(([to, l]) => <Link key={to} onClick={() => ask(e.code, to)}>{l}</Link>)}</span>} />)}</ZList> : <Empty t="No events yet." />}</Read>{att && <Attendance space={space} ctx={ctx} code={att} />}{note}
    <Make title="Add a session to an event's schedule (inside the event's times)" ok="Session added. People with a place are told the schedule changed." done={retry} run={(v) => send(ctx, space.code, E + "/sessions/add", { code: v.c.trim().toUpperCase(), title: v.t.trim(), room: (v.r || "").trim() || undefined, starts_at: ist(v.s), ends_at: ist(v.e) })}
      fields={[{ k: "c", label: "Event code", max: 10 }, { k: "t", label: "Session title", max: 120 }, { k: "r", label: "Room (optional)", max: 80, opt: true }, { k: "s", label: "Starts (India time)", type: "datetime-local" }, { k: "e", label: "Ends (India time)", type: "datetime-local" }]} />
    <Make title="Add a co-organiser (an active member)" ok="Co-organiser added." done={retry} run={(v) => send(ctx, space.code, E + "/organisers", { code: v.c.trim().toUpperCase(), handle: v.h.trim() })} fields={[{ k: "c", label: "Event code", max: 10 }, { k: "h", label: "Member @handle", max: 40, ph: "@name" }]} /></>;
}

// ------------------------------------------------------------ CIV006: board (posts and polls)
function Comments({ space, ctx, code }) {
  const [s, retry] = useGet(`${C}/comments?code=${code}`, space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  const rep = (c) => { const reason = window.prompt("What is wrong with this comment?"); if (reason) run(C + "/comments/report", { comment: c, reason }, "Reported. A moderator will look."); };
  return <ZCard><Read st={s} retry={retry} what="comments">{(d) => d.rows.length ? <ZList>{d.rows.map((c) => <ZRow key={c.code} icon={ZI.users} title={c.body} sub={`${c.author_handle || "A member"} · ${when(c.created_at)}${c.status === "hidden" ? " · hidden" : ""}`} right={c.mine ? <Link onClick={() => run(C + "/comments/remove", { comment: c.code }, "Removed.")}>Remove</Link> : <Link onClick={() => rep(c.code)}>Report</Link>} />)}</ZList> : <Empty t="No comments yet." />}</Read>{note}
    <Make title="Add a comment" ok="Comment added." done={retry} run={(v) => send(ctx, space.code, C + "/comments", { code, body: v.b.trim() })} fields={[{ k: "b", label: "Your comment", max: 500 }]} /></ZCard>;
}
function History({ space, ctx }) {
  const [s] = useGet(C + "/history", space.code, { ctx });
  return <Read st={s} what="your history">{(d) => { const x = d.item.totals; return <ZCard><p>Your posts {x.posts} · comments {x.comments} · poll votes {x.votes} · events attended {x.events_attended} · volunteer shifts attended {x.volunteer_attended}</p><p style={{ fontSize: 12, opacity: 0.7 }}>Only you can see this summary.</p></ZCard>; }}</Read>;
}
function Board({ space, ctx }) {
  const [s, retry] = useGet(C + "/posts", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry); const [cm, setCm] = useScopedState(orgScopeOf(ctx, space.code), null);
  const report = (code) => { const reason = window.prompt("What is wrong with this post?"); if (reason) run(C + "/posts/report", { code, reason }, "Reported. A moderator will look."); };
  return <><Read st={s} retry={retry} what="the board">{(d) => d.rows.length ? <ZList>{d.rows.map((p) => <ZRow key={p.code} icon={ZI.users} title={p.body} sub={`${p.author_handle || "A member"} · ${when(p.created_at)}${p.status === "hidden" ? " · hidden" : ""}${p.kind === "poll" ? (p.closed ? " · poll closed" : " · poll") : ""}`}
    right={<span><Link onClick={() => setCm(cm === p.code ? null : p.code)}>Comments</Link>{p.kind === "poll" && !p.closed && !p.my_vote && p.options.map((o) => <Link key={o.option} onClick={() => run(C + "/posts/vote", { code: p.code, option: o.option }, "Vote recorded.")}>{o.label}</Link>)}
      {p.mine ? <Link onClick={() => run(C + "/posts/remove", { code: p.code }, "Removed.")}>Remove</Link> : <Link onClick={() => report(p.code)}>Report</Link>}</span>} />)}</ZList> : <Empty t="Nothing posted yet." />}</Read>
    {s.status === "ready" && s.data.rows.filter((p) => p.kind === "poll").map((p) => <ZCard key={p.code}><b>{p.body}</b>{p.options.map((o) => <p key={o.option}>{o.label}: {o.votes}{p.my_vote === o.option ? " (your vote)" : ""}</p>)}</ZCard>)}{cm && <Comments space={space} ctx={ctx} code={cm} />}{note}
    <ZSection title="Your participation"><History space={space} ctx={ctx} /></ZSection>
    <Make title="Post to the board" ok="Posted." done={retry} run={(v) => send(ctx, space.code, C + "/posts", { kind: "post", body: v.b.trim() })} fields={[{ k: "b", label: "What would you like to say?", max: 1000 }]} />
    <Make title="Start a poll (2 to 4 options)" ok="Poll started." done={retry} run={(v) => send(ctx, space.code, C + "/posts", { kind: "poll", body: v.q.trim(), options: [v.a, v.b, v.c, v.d].map((x) => (x || "").trim()).filter(Boolean) })}
      fields={[{ k: "q", label: "Question", max: 1000 }, { k: "a", label: "Option 1", max: 80 }, { k: "b", label: "Option 2", max: 80 }, { k: "c", label: "Option 3 (optional)", max: 80, opt: true }, { k: "d", label: "Option 4 (optional)", max: 80, opt: true }]} />
    <ZNote kind="shield"><span>This board is only for members of this organisation. Votes can't be changed. Reports go to the organisation's moderators.</span></ZNote></>;
}
// ------------------------------------------------------------ CIV007: volunteering
function Volunteer({ space, ctx }) {
  const [s, retry] = useGet(C + "/volunteer", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry); const [open, setOpen] = useScopedState(orgScopeOf(ctx, space.code), null);
  return <><Read st={s} retry={retry} what="volunteer opportunities">{(d) => d.rows.length ? <ZList>{d.rows.map((o) => <ZRow key={o.code} icon={ZI.users} title={`${o.title} (${o.code})`} sub={`${st(o.status)} · ${when(o.starts_at)}${o.event ? " · for " + o.event : ""} · ${o.signed_up}/${o.slots} volunteers${o.my_status ? " · you: " + human(o.my_status) : ""}`}
    right={<span>{o.status === "open" && (o.my_status === "signed_up" ? <Link onClick={() => run(C + "/volunteer/withdraw", { code: o.code }, "You withdrew.")}>Withdraw</Link> : <Link onClick={() => run(C + "/volunteer/signup", { code: o.code }, "You're signed up.")}>Sign up</Link>)}
      <Link onClick={() => setOpen(open === o.code ? null : o.code)}>Volunteers</Link>{o.status === "open" && <Link onClick={() => run(C + "/volunteer/status", { code: o.code, to: "closed" }, "Closed.")}>Close</Link>}</span>} />)}</ZList> : <Empty t="No volunteer opportunities yet." />}</Read>
    {open && <Signups space={space} ctx={ctx} code={open} />}{note}
    <Make title="Create a volunteer opportunity" ok="Opportunity created." done={retry} run={(v) => send(ctx, space.code, C + "/volunteer", { title: v.t.trim(), details: (v.d || "").trim() || undefined, starts_at: ist(v.s), ends_at: ist(v.e), slots: Number(v.n), event: (v.ev || "").trim().toUpperCase() || undefined })}
      fields={[{ k: "ev", label: "Event code (optional, for an event you organise)", max: 10, opt: true }, { k: "t", label: "Title", max: 120 }, { k: "d", label: "Details (optional)", max: 1000, opt: true }, { k: "s", label: "Starts (India time)", type: "datetime-local" }, { k: "e", label: "Ends (India time)", type: "datetime-local" }, { k: "n", label: "Volunteers needed", type: "number" }]} />
    <ZNote kind="info"><span>Volunteering is unpaid and no rewards or hours are recorded. Only roles that run community activities can create opportunities or mark attendance.</span></ZNote></>;
}
function Signups({ space, ctx, code }) {
  const [s, retry] = useGet(`${C}/volunteer/signups?code=${code}`, space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={s} retry={retry} what="the volunteer list">{(d) => d.item.people.length ? <ZList>{d.item.people.map((p, i) => <ZRow key={i} icon={ZI.users} title={p.volunteer_handle || "A HOWDI member"} sub={human(p.status)} right={["signed_up", "attended", "no_show"].includes(p.status) && p.volunteer_handle ? <span><Link onClick={() => run(C + "/volunteer/attendance", { code, handle: p.volunteer_handle, attended: true }, "Marked attended.")}>Attended</Link><Link onClick={() => run(C + "/volunteer/attendance", { code, handle: p.volunteer_handle, attended: false }, "Marked no-show.")}>No-show</Link></span> : null} />)}</ZList> : <Empty t="No volunteers yet." />}</Read>{note}</>;
}
// ------------------------------------------------------------ CIV010: moderation
function Moderate({ space, ctx }) {
  const [s, retry] = useGet(C + "/reports", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry); const [cr, retry2] = useGet(C + "/comments/reports", space.code, { ctx }); const [hp, retryH] = useGet(C + "/posts", space.code, { ctx });
  return <><ZSection title="Reported comments"><Read st={cr} retry={retry2} what="reported comments">{(d) => d.rows.length ? <ZList>{d.rows.map((r) => <ZRow key={r.id} icon={ZI.alert} title={r.body} sub={`Reported: ${r.reason} · ${when(r.created_at)}`}
    right={<span>{[["hide", "Hide"], ["remove", "Remove"], ["dismiss", "Dismiss"]].map(([dd, l]) => <Link key={dd} onClick={async () => { await run(C + "/comments/decide", { id: r.id, decision: dd }, "Done."); retry2(); }}>{l}</Link>)}</span>} />)}</ZList> : <Empty t="No comment reports waiting." />}</Read></ZSection>
    <ZSection title="Reported posts"><Read st={s} retry={retry} what="moderation">{(d) => d.rows.length ? <ZList>{d.rows.map((r) => <ZRow key={r.id} icon={ZI.alert} title={r.body} sub={`Reported: ${r.reason} · by ${r.author_handle || "a member"} · ${when(r.created_at)}`}
    right={<span><Link onClick={() => run(C + "/reports/decide", { id: r.id, decision: "hide" }, "Post hidden.")}>Hide</Link><Link onClick={() => run(C + "/reports/decide", { id: r.id, decision: "remove" }, "Post removed.")}>Remove</Link><Link onClick={() => run(C + "/reports/decide", { id: r.id, decision: "dismiss" }, "Report dismissed.")}>Dismiss</Link></span>} />)}</ZList> : <Empty t="No reports waiting." />}</Read></ZSection>{note}
    <ZSection title="Hidden posts"><Read st={hp} retry={retryH} what="hidden posts">{(d) => { const hidden = d.rows.filter((p) => p.status === "hidden"); return hidden.length ? <ZList>{hidden.map((p) => <ZRow key={p.code} icon={ZI.alert} title={p.body} sub={`Hidden · ${p.author_handle || "a member"} · ${when(p.created_at)}`}
      right={<Link onClick={async () => { await run(C + "/posts/restore", { code: p.code }, "Post restored."); retryH(); }}>Restore</Link>} />)}</ZList> : <Empty t="No hidden posts." />; }}</Read></ZSection>
    <ZNote kind="shield"><span>Every decision is recorded in the audit trail. You can't decide a report you made yourself. Hidden posts can be restored.</span></ZNote></>;
}
export const CONNECT_EVENTS = { EVT001, EVT002: frame("EVT002", "Event creation", Create), EVT003: frame("EVT003", "Event detail", OrgEvents), EVT005: frame("EVT005", "Invitation management", Invites), EVT006: frame("EVT006", "Guest check-in", Checkin),
  EVT007: frame("EVT007", "Event organizer dashboard", Dash), CIV006: frame("CIV006", "Community poll", Board), CIV007: frame("CIV007", "Volunteer opportunity", Volunteer), CIV010: frame("CIV010", "Civic moderation", Moderate) };
