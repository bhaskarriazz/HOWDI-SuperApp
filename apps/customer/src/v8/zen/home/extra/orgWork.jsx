// Zen V2 — Organisation OS: screens now connected to the structure / HR / employee-workspace routes (org-hr.cjs, migration 0007).
//   ORG006 Branch setup (and OAD003 Branch manager)  GET/POST /api/v8/org/branches, /branches/close     structure.view / structure.manage
//   ORG007 Department setup                          GET/POST /api/v8/org/departments                  structure.view / structure.manage
//   HRM009 Employee directory                        GET/POST /api/v8/org/employees                    hr.view / hr.manage (active members only)
//   HRM011 Attendance and leave                      GET /leave/review, /attendance/day; POST /leave/decide   hr.view / hr.manage
//   EMP002 Punch in / out, EMP003 My attendance      POST /attendance/punch; GET /attendance          self.work (your own)
//   EMP004 Apply leave, EMP005 Leave status          POST /leave, /leave/cancel; GET /leave           self.work (your own)
// Proposals awaiting final visual acceptance. The server decides who may do what and its refusal is shown in words; nothing is shown as
// done unless the server said so. No payroll, payslips or money.
import { useContext, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZList, ZNote, ZPill, ZRow, ZSection } from "../../ZenKit.jsx";
import { Frame, Read, useGet, useOrgFence, send, say, human, when } from "./org.jsx";
import { useScopedFlag, useScopedState } from "../../../connect/connect-scoped-state.mjs";
import { orgGuard, orgSettle } from "./accountScope.mjs";
import { OrgAccountScope, orgScopeKeyOf } from "./orgAccountContext.js";

export const LIVE = new Set(["ORG006", "OAD003", "ORG007", "HRM009", "HRM011", "EMP002", "EMP003", "EMP004", "EMP005"]);
const day = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""; };
const time = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : ""; };

const NO_FIELDS = {};

export function Make({ title, fields, run, ok, done }) {
  const tracked = useContext(OrgAccountScope);
  const scope = orgScopeKeyOf(tracked);
  const [v, setV] = useScopedState(scope, NO_FIELDS); const [busy, setBusy] = useScopedFlag(scope); const [msg, setMsg] = useScopedState(scope, null);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try { orgGuard(tracked.ctx, tracked.org, tracked.currentOrg); await orgSettle(tracked.ctx, tracked.org, tracked.currentOrg, run(v)); setV({}); setMsg({ ok: true, t: ok }); done(); } catch (er) { setMsg({ ok: false, t: say(er) }); }
    setBusy(false);
  };
  return <ZCard><form onSubmit={submit} style={{ display: "grid", gap: 10 }}><b>{title}</b>
    {fields.map((f) => <ZField key={f.k} label={f.label}>{f.options
      ? <select className="zk-input" value={v[f.k] || f.options[0][0]} onChange={(e) => setV({ ...v, [f.k]: e.target.value })}>{f.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      : <ZInput type={f.type || "text"} value={v[f.k] || ""} maxLength={f.max || 80} placeholder={f.ph || ""} onChange={(e) => setV({ ...v, [f.k]: e.target.value })} />}</ZField>)}
    <ZBtn type="submit" disabled={busy || fields.some((f) => !f.opt && !f.options && !String(v[f.k] || "").trim())}>{busy ? "Saving…" : "Save"}</ZBtn>
    {msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.t}</span></ZNote>}</form></ZCard>;
}
export function useDo(space, ctx, reload) {
  const { scope, currentOrg, guard } = useOrgFence(ctx, space.code);
  const [msg, setMsg] = useScopedState(scope, null);
  const run = async (path, body, okText = "Done.") => { setMsg(null); try { guard(); await orgSettle(ctx, space.code, currentOrg, send(ctx, space.code, path, body)); setMsg({ ok: true, t: okText }); reload(); } catch (e) { setMsg({ ok: false, t: say(e) }); } };
  return [run, msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.t}</span></ZNote>];
}

function Branches({ space, ctx }) {
  const [st, retry] = useGet("/api/v8/org/branches", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={st} retry={retry} what="branches">{(d) => d.branches.length
    ? <ZList>{d.branches.map((b) => <ZRow key={b.code} icon={ZI.store} title={b.name} sub={b.code} right={b.status === "active" ? <button type="button" className="zk-link" onClick={() => run("/api/v8/org/branches/close", { code: b.code }, "Branch closed.")}>Close</button> : <ZPill>Closed</ZPill>} />)}</ZList>
    : <ZCard><p>No branches yet.</p></ZCard>}</Read>{note}
    <Make title="Add a branch" ok="Branch added." done={retry} run={(v) => send(ctx, space.code, "/api/v8/org/branches", { code: v.code.trim(), name: v.name.trim() })} fields={[{ k: "code", label: "Short code", ph: "MAIN", max: 16 }, { k: "name", label: "Name", ph: "Main shop" }]} /></>;
}
export const frame = (id, title, Body) => function S({ back, go, ctx, params }) { return <Frame id={id} title={title} ctx={ctx} params={params} back={back}>{(space) => <Body space={space} ctx={ctx} go={go} />}</Frame>; };

function Departments({ space, ctx }) {
  const [st, retry] = useGet("/api/v8/org/departments", space.code, { ctx });
  return <><Read st={st} retry={retry} what="departments">{(d) => d.departments.length ? <ZList>{d.departments.map((x) => <ZRow key={x.name} icon={ZI.users} title={x.name} sub={x.branch ? `Branch ${x.branch}` : "All branches"} right={x.status !== "active" ? <ZPill>Closed</ZPill> : null} />)}</ZList> : <ZCard><p>No departments yet.</p></ZCard>}</Read>
    <Make title="Add a department" ok="Department added." done={retry} run={(v) => send(ctx, space.code, "/api/v8/org/departments", { name: v.name.trim(), branch: (v.branch || "").trim() || undefined })} fields={[{ k: "name", label: "Name", ph: "Billing" }, { k: "branch", label: "Branch code (optional)", opt: true, max: 16 }]} /></>;
}

function Employees({ space, ctx }) {
  const [st, retry] = useGet("/api/v8/org/employees", space.code, { ctx });
  return <><Read st={st} retry={retry} what="the employee directory">{(d) => d.employees.length ? <ZList>{d.employees.map((e, i) => <ZRow key={i} icon={ZI.users} title={e.handle || "A member"} sub={[e.job_title, e.branch, e.department].filter(Boolean).join(" · ")} right={e.status !== "active" ? <ZPill>{human(e.status)}</ZPill> : null} />)}</ZList> : <ZCard><p>No employee records yet.</p></ZCard>}</Read>
    <Make title="Add an employee record" ok="Employee record added." done={retry} run={(v) => send(ctx, space.code, "/api/v8/org/employees", { handle: v.handle.trim(), title: v.title.trim(), branch: (v.branch || "").trim() || undefined, department: (v.department || "").trim() || undefined })}
      fields={[{ k: "handle", label: "Member's @handle", ph: "@name", max: 41 }, { k: "title", label: "Job title" }, { k: "branch", label: "Branch code (optional)", opt: true, max: 16 }, { k: "department", label: "Department (optional)", opt: true }]} />
    <ZNote kind="shield"><span>Only active members of this organisation can have a record. Pay, bank and ID details are never stored here.</span></ZNote></>;
}

function Review({ space, ctx }) {
  const [st, retry] = useGet("/api/v8/org/leave/review", space.code, { ctx }); const [at] = useGet("/api/v8/org/attendance/day", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={st} retry={retry} what="leave requests">{(d) => d.leave.length ? <ZList>{d.leave.map((l) => <ZRow key={l.code} icon={ZI.calendar} title={`${l.handle || "A member"} · ${human(l.kind)}`} sub={`${day(l.starts_on)} – ${day(l.ends_on)}${l.reason ? ` · ${l.reason}` : ""}`}
    right={l.status === "pending" ? <span><button type="button" className="zk-link" onClick={() => run("/api/v8/org/leave/decide", { code: l.code, decision: "approve" }, "Approved.")}>Approve</button> <button type="button" className="zk-link" style={{ marginLeft: 8 }} onClick={() => run("/api/v8/org/leave/decide", { code: l.code, decision: "decline" }, "Declined.")}>Decline</button></span> : <ZPill>{human(l.status)}</ZPill>} />)}</ZList> : <ZCard><p>No leave requests.</p></ZCard>}</Read>{note}
    <ZSection title="Punched in today"><Read st={at} retry={() => {}} what="today's attendance">{(d) => d.rows.length ? <ZList>{d.rows.map((r, i) => <ZRow key={i} icon={ZI.users} title={r.handle || "A member"} sub={`In ${time(r.in_at)}${r.out_at ? ` · Out ${time(r.out_at)}` : ""}`} />)}</ZList> : <ZCard><p>Nobody has punched in today.</p></ZCard>}</Read></ZSection></>;
}

function Punch({ space, ctx }) {
  const [st, retry] = useGet("/api/v8/org/attendance", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <Read st={st} retry={retry} what="your attendance">{(d) => {
    const today = d.days[0]; const todayKey = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); const isToday = today && String(today.day).slice(0, 10) === todayKey;
    return <><ZCard><div className="zk-rt"><b>{isToday ? (today.out_at ? "Done for today" : "You're punched in") : "Not punched in today"}</b><small>{isToday ? `In ${time(today.in_at)}${today.out_at ? ` · Out ${time(today.out_at)}` : ""}` : space.name}</small></div></ZCard>
      {!isToday && <ZBtn onClick={() => run("/api/v8/org/attendance/punch", { direction: "in" }, "Punched in.")}>Punch in</ZBtn>}
      {isToday && !today.out_at && <ZBtn onClick={() => run("/api/v8/org/attendance/punch", { direction: "out" }, "Punched out.")}>Punch out</ZBtn>}{note}
      <ZNote kind="info"><span>Punches record the time on HOWDI's clock, with no location.</span></ZNote></>;
  }}</Read>;
}
function MyAttendance({ space, ctx }) {
  const [st, retry] = useGet("/api/v8/org/attendance", space.code, { ctx });
  return <Read st={st} retry={retry} what="your attendance">{(d) => d.days.length ? <ZList>{d.days.map((x) => <ZRow key={x.day} icon={ZI.calendar} title={day(x.day)} sub={`In ${time(x.in_at)}${x.out_at ? ` · Out ${time(x.out_at)}` : " · not punched out"}`} />)}</ZList> : <ZCard><p>No attendance yet.</p></ZCard>}</Read>;
}
function Apply({ space, ctx }) {
  const [tick, setTick] = useState(0);
  return <><Make key={tick} title="Apply for leave" ok="Leave requested. It stays pending until someone decides it." done={() => setTick((n) => n + 1)} run={(v) => send(ctx, space.code, "/api/v8/org/leave", { kind: v.kind || "casual", starts_on: v.starts_on, ends_on: v.ends_on || v.starts_on, reason: (v.reason || "").trim() })}
    fields={[{ k: "kind", label: "Type", options: [["casual", "Casual"], ["sick", "Sick"], ["unpaid", "Unpaid"], ["other", "Other"]] }, { k: "starts_on", label: "First day", type: "date" }, { k: "ends_on", label: "Last day (optional)", type: "date", opt: true }, { k: "reason", label: "Reason (optional)", opt: true, max: 300 }]} />
    <ZNote kind="info"><span>No pay or balance is calculated here.</span></ZNote></>;
}
function Status({ space, ctx }) {
  const [st, retry] = useGet("/api/v8/org/leave", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={st} retry={retry} what="your leave">{(d) => d.leave.length ? <ZList>{d.leave.map((l) => <ZRow key={l.code} icon={ZI.calendar} title={`${human(l.kind)} · ${day(l.starts_on)} – ${day(l.ends_on)}`} sub={l.reason || ""}
    right={l.status === "pending" ? <button type="button" className="zk-link" onClick={() => run("/api/v8/org/leave/cancel", { code: l.code }, "Request cancelled.")}>Cancel</button> : <ZPill>{human(l.status)}</ZPill>} />)}</ZList> : <ZCard><p>You haven't asked for any leave.</p></ZCard>}</Read>{note}</>;
}

export const WORK = {
  ORG006: frame("ORG006", "Branch setup", Branches), OAD003: frame("OAD003", "Branch manager", Branches), ORG007: frame("ORG007", "Department setup", Departments),
  HRM009: frame("HRM009", "Employee directory", Employees), HRM011: frame("HRM011", "Attendance and leave", Review),
  EMP002: frame("EMP002", "Punch in / out", Punch), EMP003: frame("EMP003", "My attendance", MyAttendance), EMP004: frame("EMP004", "Apply leave", Apply), EMP005: frame("EMP005", "Leave status", Status),
};
