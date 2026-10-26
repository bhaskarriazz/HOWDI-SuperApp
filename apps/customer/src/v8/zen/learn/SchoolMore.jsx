// Zen V2 — School OS: the 25 remaining Atlas proposals (EDU/ENR/STU/INS). NEW ZEN V2 PROPOSALS composed from the Atlas titles; awaiting final
// visual acceptance. Real where the School backend already answers (academic years, classes & sections, subjects, student records);
// EDU004/005/006 can now create years, classes, sections and subjects (EDU006 also assigns, changes and removes class and subject
// teachers — Founder visual amendment approved with corrections 2026-10-26), and EDU016 sets and lists homework, all through the School routes
// (role and tenant are enforced by the server). Every other screen is an honest "not available yet" state. Nothing here saves, sends, charges or invents a record. Student records are
// shown only as the server returns them (admission number, name, class, status) and only to roles the server allows.
import { useEffect, useRef, useState } from "react";
import { ZI, ZCard, ZNote, ZList, ZRow, ZSection, ZPill, ZBtn, ZField, ZInput, ZChips, ZArea, ZLink, ZSheet } from "../ZenKit.jsx";
import { NOT_ASSIGNED, assignErrorText, checkAssign, classTeacherBody, classTeacherText, groupAssignments, subjectTeacherBody } from "./eduAssign.js";
import { S, Empty } from "./shared.jsx";
import { SchoolGate, useSchool, useAsk, reason } from "./SchoolShared.jsx";

const D = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : ""; };
const human = (s) => { const t = String(s || "").replace(/_/g, " ").trim(); return t ? t[0].toUpperCase() + t.slice(1) : ""; };

const GROUPS = {
  EDU: [["EDU001", "Institute landing"], ["EDU004", "Academic year setup"], ["EDU005", "Course catalog"], ["EDU006", "Class and section setup"], ["EDU016", "Homework and assignments"], ["EDU018", "Report cards"], ["EDU020", "Transfer certificate and exit"]],
  ENR: [["ENR001", "Enrollment type selection"], ["ENR003", "Sibling enrollment"], ["ENR005", "Guardian consent"], ["ENR006", "Minor account invitation"], ["ENR008", "Hybrid enrollment"], ["ENR009", "Offline enrollment"], ["ENR011", "Scholarship and discount"], ["ENR013", "Document submission"], ["ENR014", "Batch assignment"], ["ENR016", "Doubt resolution"], ["ENR018", "Cancellation and refund request"]],
  STU: [["STU002", "Assignment submission"], ["STU007", "Library / resources"]],
  INS: [["INS003", "Timetable builder"], ["INS005", "Staff attendance"], ["INS006", "Transport"], ["INS007", "Student records"], ["INS008", "Reports"]],
};
const GROUP_TITLE = { EDU: "Institute", ENR: "Enrollment", STU: "Student tools", INS: "Institute operations" };
const WHY = {
  generic: "This isn't available in the app yet. Nothing has been created, saved or sent for this school.",
  ENR011: "Scholarships and discounts aren't available yet. Nothing is applied, and no money moves in HOWDI.",
  ENR018: "Cancellation and refund requests aren't available yet. Nothing is cancelled or refunded, and no money moves in HOWDI.",
  ENR013: "Document submission isn't available yet. No documents are collected or stored for this school.",
  ENR005: "Guardian consent for new enrollments isn't available here yet. Consent for existing students is handled from the student's record.",
  ENR006: "Inviting a minor to an account isn't available here yet. Student invitations stay with the school console.",
};

function Pending({ id, title, why, s, ctx, back, go }) {
  return <SchoolGate id={id} title={title} s={s} ctx={ctx} back={back} onBack={back} go={go} proposal>{({ current }) => <>
    <ZCard><div className="zk-rt"><b>{title}</b><small>{current?.name}</small></div></ZCard>
    <ZNote kind="info" icon={ZI.info}>{why}</ZNote>
  </>}</SchoolGate>;
}
const pend = (id, title) => function P({ ctx, back, go }) { const s = useSchool(ctx); return <Pending id={id} title={title} why={WHY[id] || WHY.generic} s={s} ctx={ctx} back={back} go={go} />; };

function Rows({ st, what, children }) {
  if (st.loading) return <div className="zk-card zk-list" aria-hidden="true"><div className="zk-row">…</div></div>;
  if (st.err) return <ZNote kind="err" icon={ZI.alert}>{reason(st.err)}</ZNote>;
  return children(st.data);
}

function Live({ id, title, call, render, none, ctx, back, go }) {
  const s = useSchool(ctx);
  return <SchoolGate id={id} title={title} s={s} ctx={ctx} back={back} onBack={back} go={go} proposal>{({ api }) => <LiveBody api={api} call={call} render={render} none={none} />}</SchoolGate>;
}
function LiveBody({ api, call, render, none }) {
  const st = useAsk(() => call(api), [api]);
  return <Rows st={st}>{(d) => render(d) || <ZCard><p>{none}</p></ZCard>}</Rows>;
}


// A small create form. The server decides who may do this; its refusal is shown in words. Nothing is shown as saved unless the server said so.
function Make({ title, fields, send, done, ok }) {
  const [v, setV] = useState({}); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(null);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try { await send(v); setV({}); setMsg({ ok: true, t: ok }); done(); } catch (er) { setMsg({ ok: false, t: reason(er) }); }
    setBusy(false);
  };
  return <ZCard><form onSubmit={submit} style={{ display: "grid", gap: 10 }}><b>{title}</b>
    {fields.map((f) => <ZField key={f.k} label={f.label}><ZInput type={f.type || "text"} value={v[f.k] || ""} maxLength={f.max || 60} placeholder={f.ph || ""} onChange={(e) => setV({ ...v, [f.k]: e.target.value })} /></ZField>)}
    <ZBtn type="submit" disabled={busy || fields.some((f) => !f.opt && !String(v[f.k] || "").trim())}>{busy ? "Saving…" : "Save"}</ZBtn>
    {msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? ZI.info : ZI.alert}>{msg.t}</ZNote>}</form></ZCard>;
}
function Screen({ id, title, ctx, back, go, children }) {
  const s = useSchool(ctx);
  return <SchoolGate id={id} title={title} s={s} ctx={ctx} back={back} onBack={back} go={go} proposal>{({ api }) => children(api)}</SchoolGate>;
}

function Years({ api }) {
  const st = useAsk(() => api.years(), [api]);
  const [busy, setBusy] = useState(""); const [err, setErr] = useState(null);
  const activate = async (n) => { setBusy(n); setErr(null); try { await api.activateYear(n); st.reload(); } catch (e) { setErr(reason(e)); } setBusy(""); };
  return <>
    <Rows st={st}>{(d) => d.years?.length ? <ZList>{d.years.map((y) => <ZRow key={y.name} icon={ZI.calendar} title={y.name} sub={`${D(y.starts_on)} – ${D(y.ends_on)}`}
      right={y.status === "planned" ? <ZBtn full={false} kind="sec" disabled={busy === y.name} onClick={() => activate(y.name)}>Make active</ZBtn> : <ZPill>{human(y.status)}</ZPill>} />)}</ZList> : <ZCard><p>No academic year has been set up yet.</p></ZCard>}</Rows>
    {err && <ZNote kind="err" icon={ZI.alert}>{err}</ZNote>}
    <Make title="Add an academic year" ok="Year added." done={st.reload} send={(v) => api.createYear({ name: v.name.trim(), starts_on: v.starts_on, ends_on: v.ends_on })}
      fields={[{ k: "name", label: "Name", ph: "2026-27", max: 20 }, { k: "starts_on", label: "Starts on", type: "date" }, { k: "ends_on", label: "Ends on", type: "date" }]} />
    <ZNote kind="info" icon={ZI.info}>Only one year is active at a time. Making a year active closes the previous one for good.</ZNote>
  </>;
}
export const EDU004 = (p) => <Screen id="EDU004" title="Academic year setup" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Years api={api} />}</Screen>;

function Classes({ api }) {
  const st = useAsk(() => api.classes(), [api]);
  const sb = useAsk(() => api.subjects(), [api]);
  const tt = useAsk(() => api.subjectTeachers(), [api]);
  const [edit, setEdit] = useState(null); // { kind: "class" | "subject", values, n } — "Change" prefills the matching form
  const [drop, setDrop] = useState(null); // the assignment awaiting "Remove" confirmation
  const [note, setNote] = useState(null);
  const reload = () => { st.reload(); tt.reload(); };
  const change = (kind, values) => setEdit((e) => ({ kind, values, n: (e?.n || 0) + 1 }));
  return <>
    <Rows st={st}>{(d) => <>
      {d.classes?.length ? <><ZNote kind="shield" icon={ZI.info}>Year {d.year}. Student counts only; no names.</ZNote>{d.classes.map((c) => <ZSection key={c.label} title={c.label}><ZList>{c.sections.length ? c.sections.map((x) => <ZRow key={x.name} icon={ZI.users} title={`Section ${x.name}`} sub={`${x.students} students · ${classTeacherText(x.class_teacher)}`}
        right={<RowActions what={`class teacher for ${c.label} section ${x.name}`} assigned={!!x.class_teacher}
          onChange={() => change("class", { class: c.label, section: x.name, teacher: x.class_teacher || "" })}
          onRemove={() => setDrop({ kind: "class", class: c.label, section: x.name, teacher: x.class_teacher })} />} />) : <ZRow title="No sections yet" />}</ZList></ZSection>)}</> : <ZCard><p>No classes have been set up yet.</p></ZCard>}
      {d.classes?.length > 0 && <SubjectTeachers tt={tt} sb={sb} onChange={(a) => change("subject", { class: a.class, section: a.section, subject: a.subject, teacher: a.teacher || "" })} onRemove={(a) => setDrop({ kind: "subject", ...a })} />}
      {note && <ZNote kind="info" icon={ZI.info}><span role="status">{note}</span></ZNote>}
      <Make title="Add a class" ok="Class added." done={st.reload} send={(v) => api.createClass({ label: v.label.trim(), sort_order: v.sort_order ? Number(v.sort_order) : undefined })}
        fields={[{ k: "label", label: "Class name", ph: "Class 6", max: 40 }, { k: "sort_order", label: "Order (optional)", type: "number", opt: true, max: 3 }]} />
      {d.classes?.length > 0 && <Make title="Add a section" ok="Section added." done={st.reload} send={(v) => api.createSection({ class: v.class.trim(), name: v.name.trim() })}
        fields={[{ k: "class", label: "Class name (as listed above)", ph: d.classes[0].label, max: 40 }, { k: "name", label: "Section", ph: "A", max: 8 }]} />}
      {d.classes?.length > 0 && <>
        <AssignForm key={`c${edit?.kind === "class" ? edit.n : 0}`} kind="class" api={api} classes={d.classes} prefill={edit?.kind === "class" ? edit : null} done={(t) => { setNote(t); reload(); }} />
        <AssignForm key={`s${edit?.kind === "subject" ? edit.n : 0}`} kind="subject" api={api} classes={d.classes} subjects={sb.data?.subjects || []} prefill={edit?.kind === "subject" ? edit : null} done={(t) => { setNote(t); reload(); }} />
        <ZNote kind="info" icon={ZI.info}>The teacher must already be a member of this school. They see these classes in their own tools once assigned.</ZNote>
      </>}
    </>}</Rows>
    {drop && <RemoveSheet api={api} a={drop} onClose={() => setDrop(null)} done={(t) => { setDrop(null); setNote(t); reload(); }} />}
  </>;
}

// "Change" and "Remove" on an assignment row. Shown to anyone who can see the list; the server decides whether the change is allowed.
function RowActions({ what, assigned, onChange, onRemove }) {
  return <span style={{ display: "inline-flex", gap: 12 }}>
    <ZLink onClick={onChange} aria-label={`${assigned ? "Change" : "Assign"} ${what}`}>{assigned ? "Change" : "Assign"}</ZLink>
    {assigned && <ZLink onClick={onRemove} aria-label={`Remove ${what}`}>Remove</ZLink>}
  </span>;
}

function SubjectTeachers({ tt, sb, onChange, onRemove }) {
  return <ZSection title="Subject teachers"><Rows st={tt}>{(d) => {
    const groups = groupAssignments(d.assignments || [], sb.data?.subjects || []);
    return groups.length ? groups.map((g) => <ZList key={g.key}><ZRow title={g.key} />{g.rows.map((a) => <ZRow key={a.subject} icon={ZI.book} title={`${a.name} (${a.subject})`} sub={a.teacher || NOT_ASSIGNED}
      right={<RowActions what={`${a.subject} teacher for ${g.class} section ${g.section}`} assigned={!!a.teacher} onChange={() => onChange(a)} onRemove={() => onRemove(a)} />} />)}</ZList>)
      : <ZCard><p>No subject teachers are assigned yet.</p></ZCard>;
  }}</Rows></ZSection>;
}

// The two assignment forms. Assigning to a section or subject that already has a teacher REPLACES that teacher (the server upserts).
// Fields are checked against the classes / subjects the server listed; the server re-checks everything, including membership and role.
function AssignForm({ kind, api, classes, subjects, prefill, done }) {
  const isSubject = kind === "subject";
  const [v, setV] = useState(() => ({ class: "", section: "", subject: "", teacher: "", ...(prefill?.values || {}) }));
  const [tried, setTried] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  const errors = checkAssign(v, { classes, subjects: isSubject ? subjects : null });
  const shown = tried ? errors : {};
  const id = `edu006-${kind}`;
  const set = (k) => (e) => { setV({ ...v, [k]: e.target.value }); setErr(null); };
  const ref = useRef(null);
  // "Change" remounts this form with the row's values (new key): bring it into view once and put the cursor on the teacher field.
  useEffect(() => { if (prefill && ref.current) { ref.current.scrollIntoView?.({ block: "center" }); ref.current.querySelector(`#${id}-teacher`)?.focus(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async (e) => {
    e.preventDefault(); setTried(true); setErr(null);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      const r = isSubject ? await api.assignSubject(subjectTeacherBody(v)) : await api.setClassTeacher(classTeacherBody(v));
      setV({ class: "", section: "", subject: "", teacher: "" }); setTried(false);
      done(isSubject ? `${r.teacher} now teaches ${r.subject} in ${r.class} · Section ${r.section}.` : `${r.teacher} is now class teacher of ${r.class} · Section ${r.section}.`);
    } catch (er) { setErr(assignErrorText(er, reason)); }
    setBusy(false);
  };
  const field = (k, label, ph, max) => <ZField label={label} hint={shown[k]}>
    <ZInput id={`${id}-${k}`} value={v[k]} maxLength={max} placeholder={ph} disabled={busy} aria-invalid={shown[k] ? true : undefined} onChange={set(k)} /></ZField>;
  return <ZCard><form ref={ref} onSubmit={submit} noValidate style={{ display: "grid", gap: 10 }} data-testid={`${id}-form`} aria-label={isSubject ? "Assign a subject teacher" : "Assign a class teacher"}>
    <b>{isSubject ? "Assign a subject teacher" : "Assign a class teacher"}</b>
    {field("class", isSubject ? "Class" : "Class (as listed above)", classes[0]?.label || "Class 8", 40)}
    {field("section", "Section", "A", 8)}
    {isSubject && field("subject", `Subject code${subjects.length ? ` (${subjects.map((s) => s.code).join(", ")})` : ""}`, "", 16)}
    {field("teacher", "Teacher's @handle", "@name", 41)}
    <ZBtn type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</ZBtn>
    {err && <ZNote kind="err" icon={ZI.alert}>{err}</ZNote>}</form></ZCard>;
}

// Removal always asks first, and the list changes only after the server confirms.
function RemoveSheet({ api, a, onClose, done }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  const where = `${a.class} · Section ${a.section}`;
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      if (a.kind === "class") await api.setClassTeacher(classTeacherBody(a, { remove: true }));
      else await api.assignSubject(subjectTeacherBody(a, { remove: true }));
      done(a.kind === "class" ? `${a.teacher} is no longer class teacher of ${where}.` : `${a.teacher} no longer teaches ${a.subject} in ${where}.`);
    } catch (e) { setErr(assignErrorText(e, reason)); setBusy(false); }
  };
  return <ZSheet title={a.kind === "class" ? "Remove class teacher?" : "Remove subject teacher?"}
    sub={a.kind === "class" ? `${a.teacher} will no longer be class teacher of ${where}.` : `${a.teacher} will no longer teach ${a.subject} in ${where}.`} onClose={busy ? () => {} : onClose}>
    <div className="zk-confirm" data-testid="edu006-remove"><ZBtn kind="sec" disabled={busy} onClick={onClose}>Keep</ZBtn><ZBtn kind="danger" disabled={busy} onClick={go}>{busy ? "Removing…" : "Remove"}</ZBtn></div>
    {err && <ZNote kind="err" icon={ZI.alert}>{err}</ZNote>}
  </ZSheet>;
}
export const EDU006 = (p) => <Screen id="EDU006" title="Class and section setup" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Classes api={api} />}</Screen>;

function Subjects({ api }) {
  const st = useAsk(() => api.subjects(), [api]);
  return <Rows st={st}>{(d) => <>
    {d.subjects?.length ? <><ZNote kind="info" icon={ZI.info}>Subjects for {d.year}. Courses for sale aren't available yet.</ZNote><ZList>{d.subjects.map((x) => <ZRow key={x.code} icon={ZI.book} title={x.name} sub={x.code} />)}</ZList></> : <ZCard><p>No subjects have been set up yet.</p></ZCard>}
    <Make title="Add a subject" ok="Subject added." done={st.reload} send={(v) => api.createSubject({ code: v.code.trim(), name: v.name.trim() })}
      fields={[{ k: "code", label: "Code", ph: "MATH", max: 16 }, { k: "name", label: "Name", ph: "Mathematics" }]} /></>}</Rows>;
}
export const EDU005 = (p) => <Screen id="EDU005" title="Course catalog" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Subjects api={api} />}</Screen>;

function Homework({ api }) {
  const cl = useAsk(() => api.classes(), [api]); const sb = useAsk(() => api.subjects(), [api]);
  const [pick, setPick] = useState(null);
  const flat = (cl.data?.classes || []).flatMap((c) => c.sections.map((x) => [`${c.label}|${x.name}`, `${c.label} ${x.name}`]));
  const cur = pick || flat[0]?.[0] || null; const [klass, section] = cur ? cur.split("|") : [];
  const hw = useAsk(() => api.homework({ class: klass, section }), [api, cur], { enabled: Boolean(cur) });
  if (cl.loading || sb.loading) return <Rows st={{ loading: true }}>{() => null}</Rows>;
  if (cl.err) return <ZNote kind="err" icon={ZI.alert}>{reason(cl.err)}</ZNote>;
  if (!flat.length) return <ZCard><p>Set up a class and section first (Class and section setup).</p></ZCard>;
  return <>
    <ZChips items={flat} value={cur} onChange={setPick} scroll />
    <Rows st={hw}>{(d) => d.homework?.length ? <ZList>{d.homework.map((h, i) => <ZRow key={i} icon={ZI.book} title={h.title} sub={`${h.code ? h.code + " · " : ""}${h.subject_name || h.subject} · due ${D(h.due_on)}`} />)}</ZList> : <ZCard><p>No homework set for this section.</p></ZCard>}</Rows>
    <HWCODE api={api} />
    <Make title={`Set homework for ${klass} ${section}`} ok="Homework set." done={hw.reload} send={(v) => api.setHomework({ class: klass, section, subject: v.subject.trim(), title: v.title.trim(), details: (v.details || "").trim(), due_on: v.due_on })}
      fields={[{ k: "subject", label: `Subject code${sb.data?.subjects?.length ? ` (${sb.data.subjects.map((x) => x.code).join(", ")})` : ""}`, max: 16 }, { k: "title", label: "Title", max: 120 }, { k: "details", label: "Details (optional)", opt: true, max: 2000 }, { k: "due_on", label: "Due on", type: "date" }]} />
  </>;
}
function Submissions({ api, code }) {
  const st = useAsk(() => api.submissions(code), [api, code]); const [msg, setMsg] = useState(null);
  const rv = async (adm, decision, feedback) => { setMsg(null); try { await api.reviewHomework(code, { student: adm, decision, feedback }); st.reload?.(); setMsg({ ok: true, t: "Saved." }); } catch (e) { setMsg({ ok: false, t: reason(e) }); } };
  return <Rows st={st}>{(d) => <><ZCard><p>{d.title} · {d.submitted} of {d.students} submitted</p></ZCard>{msg && <ZNote kind={msg.ok ? "info" : "err"}>{msg.t}</ZNote>}
    <ZList>{(d.rows || d.submissions || []).map((r, i) => <ZRow key={i} icon={ZI.book} title={r.name || r.admission_no} sub={`${r.status ? human(r.status) : "Not submitted"}${r.late ? " · late" : ""}`}
      right={r.status === "submitted" ? <span><button type="button" className="zk-link" onClick={() => rv(r.admission_no, "reviewed")}>Mark reviewed</button><button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => { const f = window.prompt("What should the student fix?"); if (f) rv(r.admission_no, "returned", f); }}>Return</button></span> : null} />)}</ZList></>}</Rows>;
}
const HWCODE = ({ api }) => { const [c, setC] = useState(""); const [go, setGo] = useState(null); return <><ZCard><form onSubmit={(e) => { e.preventDefault(); setGo(c.trim().toUpperCase()); }} style={{ display: "grid", gap: 8 }}><ZField label="Homework code (HW-XXXXXX)"><ZInput value={c} onChange={(e) => setC(e.target.value)} maxLength={12} /></ZField><ZBtn type="submit" disabled={!c.trim()}>See submissions</ZBtn></form></ZCard>{go && <Submissions api={api} code={go} />}</>; };
export const EDU016 = (p) => <Screen id="EDU016" title="Homework and assignments" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Homework api={api} />}</Screen>;

export const INS007 = (p) => <Live id="INS007" title="Student records" ctx={p.ctx} back={p.back} go={p.go} call={(a) => a.students()} none="No students have been added yet."
  render={(d) => d.students?.length ? <><ZNote kind="shield" icon={ZI.info}>Only admission number, name, class and status are shown. Contact details and guardian information stay in each student's record.</ZNote><ZList>{d.students.map((x) => <ZRow key={x.admission_no} icon={ZI.users} title={x.name} sub={`${x.admission_no} · ${x.class || "No class"}${x.section ? ` ${x.section}` : ""}`} right={<ZPill>{human(x.status)}</ZPill>} />)}</ZList>{d.next_cursor && <ZNote kind="info" icon={ZI.info}>Showing the first page of students.</ZNote>}</> : null} />;

// Generic, honest viewers for report data: shows exactly what the server computed.
const label = (k) => human(k);
function Data({ d }) {
  if (d == null) return null;
  const scalars = Object.entries(d).filter(([, v]) => v == null || typeof v !== "object");
  const lists = Object.entries(d).filter(([, v]) => Array.isArray(v));
  const objs = Object.entries(d).filter(([, v]) => v && typeof v === "object" && !Array.isArray(v));
  const line = (o) => Object.entries(o).filter(([, v]) => v == null || typeof v !== "object").map(([k, v]) => `${label(k)}: ${v ?? "—"}`).join(" · ");
  return <>{scalars.length > 0 && <ZCard>{scalars.map(([k, v]) => <p key={k}>{label(k)}: {String(v ?? "—")}</p>)}</ZCard>}
    {objs.map(([k, v]) => <ZSection key={k} title={label(k)}><ZCard>{Object.entries(v).map(([a, b]) => <p key={a}>{label(a)}: {typeof b === "object" ? JSON.stringify(b) : String(b)}</p>)}</ZCard></ZSection>)}
    {lists.map(([k, v]) => <ZSection key={k} title={label(k)}>{v.length ? <ZList>{v.map((r, i) => <ZRow key={i} icon={ZI.doc} title={typeof r === "object" ? (r.name || r.subject || r.admission_no || r.section || r.term || `#${i + 1}`) : String(r)} sub={typeof r === "object" ? line(r) : ""} />)}</ZList> : <ZCard><p>Nothing recorded yet.</p></ZCard>}</ZSection>)}</>;
}
function ReportCard({ api }) {
  const [adm, setAdm] = useState(""); const [q, setQ] = useState(null); const [kids, setKids] = useState(null);
  const mine = useAsk(() => api.myReportCard(), [api]); const ch = useAsk(() => api.myChildren(), [api]);
  const staff = useAsk(() => api.reportCard(q), [api, q], { enabled: Boolean(q) });
  return <>
    {!mine.err && !mine.loading && mine.data && <ZSection title="Your report card"><Data d={mine.data} /></ZSection>}
    {ch.data?.children?.length > 0 && <ZSection title="Your children">{ch.data.children.map((c) => <ZRow key={c.code} icon={ZI.users} title={c.name || c.code} chev onClick={() => setKids(c.code)} />)}{kids && <ChildCard api={api} code={kids} />}</ZSection>}
    <ZSection title="Staff: look up a student"><ZCard><form onSubmit={(e) => { e.preventDefault(); setQ(adm.trim()); }} style={{ display: "grid", gap: 8 }}><ZField label="Admission number"><ZInput value={adm} onChange={(e) => setAdm(e.target.value)} maxLength={24} /></ZField><ZBtn type="submit" disabled={!adm.trim()}>Open report card</ZBtn></form></ZCard>
      {q && (staff.loading ? <ZCard><p>Loading…</p></ZCard> : staff.err ? <ZNote kind="err" icon={ZI.alert}>{reason(staff.err)}</ZNote> : <Data d={staff.data} />)}</ZSection>
    <ZNote kind="info" icon={ZI.info}>Built only from approved marks that exist. Where marks are missing, nothing is estimated. Grading scales aren't configured.</ZNote></>;
}
function ChildCard({ api, code }) { const st = useAsk(() => api.childReportCard(code), [api, code]); return <Rows st={st}>{(d) => <Data d={d} />}</Rows>; }
export const EDU018 = (p) => <Screen id="EDU018" title="Report cards" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <ReportCard api={api} />}</Screen>;
function Submit({ api }) {
  const [c, setC] = useState(""); const [t, setT] = useState(""); const [msg, setMsg] = useState(null);
  return <ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={async (e) => { e.preventDefault(); setMsg(null); try { const r = await api.submitHomework(c.trim().toUpperCase(), { body: t.trim() }); setMsg({ ok: true, t: r.late ? "Submitted (late)." : "Submitted." }); setT(""); } catch (er) { setMsg({ ok: false, t: reason(er) }); } }}>
    <ZField label="Homework code (HW-XXXXXX)"><ZInput value={c} onChange={(e) => setC(e.target.value)} maxLength={12} /></ZField><ZField label="Your answer"><ZInput value={t} onChange={(e) => setT(e.target.value)} maxLength={4000} /></ZField>
    <ZBtn type="submit" disabled={!c.trim() || !t.trim()}>Submit</ZBtn>{msg && <ZNote kind={msg.ok ? "info" : "err"}>{msg.t}</ZNote>}</form></ZCard>;
}
export const STU002 = (p) => <Screen id="STU002" title="Assignment submission" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Submit api={api} />}</Screen>;
function Reports({ api }) {
  const [k, setK] = useState("attendance"); const st = useAsk(() => api.report(k), [api, k]);
  return <><ZChips items={[["attendance", "Attendance"], ["marks", "Marks"], ["fees", "Fees"]]} value={k} onChange={setK} /><Rows st={st}>{(d) => <Data d={d} />}</Rows>{k === "fees" && <ZNote kind="info" icon={ZI.info}>Fee records only. The payment gateway isn't connected, so no money moves in HOWDI.</ZNote>}</>;
}
// ---- INS003 Timetable builder (real: GET|POST /api/v8/school/timetable; school staff with the structure permission set it, teachers and students only read) ----
const DAYN = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const ttText = (slots) => slots.map((x) => `${DAYN[x.weekday]} ${x.period} ${x.starts_at}-${x.ends_at} ${x.subject}${x.room ? " " + x.room : ""}`).join("\n");
function ttParse(text) {
  const out = [];
  for (const [i, raw] of text.split("\n").map((l) => l.trim()).filter(Boolean).entries()) {
    const m = /^(Mon|Tue|Wed|Thu|Fri|Sat)\s+(\d{1,2})\s+(\d{2}:\d{2})-(\d{2}:\d{2})\s+([A-Za-z0-9_-]+)(?:\s+(.{1,20}))?$/i.exec(raw);
    if (!m) throw new Error(`Line ${i + 1} should look like: Mon 1 09:00-09:45 MATH R8`);
    out.push({ weekday: DAYN.indexOf(m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()), period: Number(m[2]), starts_at: m[3], ends_at: m[4], subject: m[5].toUpperCase(), room: m[6] || "" });
  }
  return out;
}
function Timetable({ api }) {
  const cl = useAsk(() => api.classes(), [api]); const [pick, setPick] = useState(null);
  const flat = (cl.data?.classes || []).flatMap((c) => c.sections.map((x) => [`${c.label}|${x.name}`, `${c.label} ${x.name}`]));
  const cur = pick || flat[0]?.[0] || null; const [klass, section] = cur ? cur.split("|") : [];
  const tt = useAsk(() => api.timetable({ class: klass, section }), [api, cur], { enabled: Boolean(cur) });
  if (cl.loading) return <Rows st={{ loading: true }}>{() => null}</Rows>;
  if (cl.err) return <ZNote kind="err" icon={ZI.alert}>{reason(cl.err)}</ZNote>;
  if (!flat.length) return <ZCard><p>Set up a class and section first (Class and section setup).</p></ZCard>;
  return <><ZChips items={flat} value={cur} onChange={setPick} scroll />
    <Rows st={tt}>{(d) => <TTEdit key={cur + (d.slots || []).length} api={api} klass={klass} section={section} slots={d.slots || []} reload={tt.reload} />}</Rows></>;
}
function TTEdit({ api, klass, section, slots, reload }) {
  const [t, setT] = useState(ttText(slots)); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); setMsg(null); try { const r = await api.setTimetable({ class: klass, section, slots: ttParse(t) }); setMsg({ ok: true, t: `Timetable saved (${r.periods} periods).` }); reload?.(); } catch (e) { setMsg({ ok: false, t: e.status ? reason(e) : e.message }); } setBusy(false); };
  return <>
    {slots.length ? <ZList>{DAYN.slice(1).map((n, i) => { const day = slots.filter((x) => x.weekday === i + 1); return day.length ? <ZRow key={n} icon={ZI.calendar} title={n} sub={day.map((x) => `${x.period}: ${x.starts_at} ${x.subject_name}`).join(" · ")} /> : null; })}</ZList> : <ZCard><p>No timetable has been set for this section.</p></ZCard>}
    <ZCard><ZField label="Edit timetable (one period per line: Day Period Start-End SUBJECT Room)"><ZArea rows={8} value={t} onChange={(e) => setT(e.target.value)} placeholder="Mon 1 09:00-09:45 MATH R8" /></ZField>
      <p className="zl-muted">Saving replaces this section's whole week. Only school staff with structure access can save; subjects must already be taught in the section.</p>
      {msg && <ZNote kind={msg.ok ? "info" : "err"}>{msg.t}</ZNote>}<ZBtn disabled={busy} onClick={save}>Save timetable</ZBtn></ZCard></>;
}
export const INS003 = (p) => <Screen id="INS003" title="Timetable builder" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Timetable api={api} />}</Screen>;

// ---- STU007 Study notes (real: GET|POST /api/v8/school/notes + /notes/:code/withdraw; the section's own teachers publish, students read them on Today / Exam notes) ----
function Notes({ api }) {
  const cl = useAsk(() => api.classes(), [api]); const sb = useAsk(() => api.subjects(), [api]); const [pick, setPick] = useState(null);
  const flat = (cl.data?.classes || []).flatMap((c) => c.sections.map((x) => [`${c.label}|${x.name}`, `${c.label} ${x.name}`]));
  const cur = pick || flat[0]?.[0] || null; const [klass, section] = cur ? cur.split("|") : [];
  const ns = useAsk(() => api.notes({ class: klass, section }), [api, cur], { enabled: Boolean(cur) });
  if (cl.loading || sb.loading) return <Rows st={{ loading: true }}>{() => null}</Rows>;
  if (cl.err) return <ZNote kind="err" icon={ZI.alert}>{reason(cl.err)}</ZNote>;
  if (!flat.length) return <ZCard><p>No classes yet. Students read published notes on their Today screen.</p></ZCard>;
  return <><ZChips items={flat} value={cur} onChange={setPick} scroll />
    <Rows st={ns}>{(d) => d.notes?.length ? <ZList>{d.notes.map((n) => <ZRow key={n.code} icon={ZI.doc} title={n.title} sub={`${n.code} · ${n.subject_name}${n.kind === "exam" ? " · exam prep" : ""}`}
      right={<button type="button" className="zk-link" onClick={async () => { try { await api.withdrawNote(n.code); ns.reload?.(); } catch { /* only the author can withdraw; the list stays as it was */ } }}>Withdraw</button>} />)}</ZList> : <ZCard><p>No notes published for this section.</p></ZCard>}</Rows>
    <Make title={`Publish notes for ${klass} ${section}`} ok="Published to the class." done={ns.reload} send={(v) => api.createNote({ class: klass, section, subject: v.subject.trim(), title: v.title.trim(), body: v.body.trim(), kind: /^exam/i.test(v.kind || "") ? "exam" : "notes" })}
      fields={[{ k: "subject", label: `Subject code${sb.data?.subjects?.length ? ` (${sb.data.subjects.map((x) => x.code).join(", ")})` : ""}`, max: 16 }, { k: "title", label: "Title", max: 120 }, { k: "body", label: "Notes", max: 4000 }, { k: "kind", label: "Type the word exam for exam prep (optional)", opt: true, max: 8 }]} />
  </>;
}
export const STU007 = (p) => <Screen id="STU007" title="Study notes and exam prep" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Notes api={api} />}</Screen>;

export const INS008 = (p) => <Screen id="INS008" title="Reports" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Reports api={api} />}</Screen>;
const REAL = { EDU004, EDU006, EDU005, EDU016, INS007, EDU018, STU002, INS008, INS003, STU007 };
export const SCREENS = {};
for (const g of Object.values(GROUPS)) for (const [id, t] of g) SCREENS[id] = REAL[id] || pend(id, t);

export function SCX00({ go, back }) {
  return <S id="SCX00" title="More school screens" sub="Proposals" onBack={back}>
    <ZNote kind="info" icon={ZI.info}>New Zen V2 proposals, awaiting final visual acceptance. Screens marked Live read the school's real records; the rest say plainly that they aren't available yet.</ZNote>
    {Object.entries(GROUPS).map(([k, list]) => <ZSection key={k} title={GROUP_TITLE[k]}><ZList>{list.map(([id, t]) => <ZRow key={id} icon={ZI.cap} title={t} sub={REAL[id] ? "Live" : "Not available yet"} chev onClick={() => go(id)} />)}</ZList></ZSection>)}
  </S>;
}
SCREENS.SCX00 = SCX00;
