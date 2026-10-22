// Zen V2 — School OS: the 25 remaining Atlas proposals (EDU/ENR/STU/INS). NEW ZEN V2 PROPOSALS composed from the Atlas titles; awaiting final
// visual acceptance. Real where the School backend already answers (academic years, classes & sections, subjects, student records);
// every other screen is an honest "not available yet" state. Nothing here saves, sends, charges or invents a record. Student records are
// shown only as the server returns them (admission number, name, class, status) and only to roles the server allows.
import { ZI, ZCard, ZNote, ZList, ZRow, ZSection, ZPill } from "../ZenKit.jsx";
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

export const EDU004 = (p) => <Live id="EDU004" title="Academic year setup" ctx={p.ctx} back={p.back} go={p.go} call={(a) => a.years()} none="No academic year has been set up yet."
  render={(d) => d.years?.length ? <><ZList>{d.years.map((y) => <ZRow key={y.name} icon={ZI.calendar} title={y.name} sub={`${D(y.starts_on)} – ${D(y.ends_on)}`} right={<ZPill>{human(y.status)}</ZPill>} />)}</ZList><ZNote kind="info" icon={ZI.info}>Creating a year from this screen isn't available yet. Years are shown exactly as the school has set them.</ZNote></> : null} />;
export const EDU006 = (p) => <Live id="EDU006" title="Class and section setup" ctx={p.ctx} back={p.back} go={p.go} call={(a) => a.classes()} none="No classes have been set up yet."
  render={(d) => d.classes?.length ? <><ZNote kind="shield" icon={ZI.info}>Year {d.year}. Student counts only; no names.</ZNote>{d.classes.map((c) => <ZSection key={c.label} title={c.label}><ZList>{c.sections.length ? c.sections.map((x) => <ZRow key={x.name} icon={ZI.users} title={`Section ${x.name}`} sub={`${x.students} students`} />) : <ZRow title="No sections yet" />}</ZList></ZSection>)}</> : null} />;
export const EDU005 = (p) => <Live id="EDU005" title="Course catalog" ctx={p.ctx} back={p.back} go={p.go} call={(a) => a.subjects()} none="No subjects have been set up yet."
  render={(d) => d.subjects?.length ? <><ZNote kind="info" icon={ZI.info}>Subjects for {d.year}. Courses for sale aren't available yet.</ZNote><ZList>{d.subjects.map((x) => <ZRow key={x.code} icon={ZI.book} title={x.name} sub={x.code} />)}</ZList></> : null} />;
export const INS007 = (p) => <Live id="INS007" title="Student records" ctx={p.ctx} back={p.back} go={p.go} call={(a) => a.students()} none="No students have been added yet."
  render={(d) => d.students?.length ? <><ZNote kind="shield" icon={ZI.info}>Only admission number, name, class and status are shown. Contact details and guardian information stay in each student's record.</ZNote><ZList>{d.students.map((x) => <ZRow key={x.admission_no} icon={ZI.users} title={x.name} sub={`${x.admission_no} · ${x.class || "No class"}${x.section ? ` ${x.section}` : ""}`} right={<ZPill>{human(x.status)}</ZPill>} />)}</ZList>{d.next_cursor && <ZNote kind="info" icon={ZI.info}>Showing the first page of students.</ZNote>}</> : null} />;

const REAL = { EDU004, EDU006, EDU005, INS007 };
export const SCREENS = {};
for (const g of Object.values(GROUPS)) for (const [id, t] of g) SCREENS[id] = REAL[id] || pend(id, t);

export function SCX00({ go, back }) {
  return <S id="SCX00" title="More school screens" sub="Proposals" onBack={back}>
    <ZNote kind="info" icon={ZI.info}>New Zen V2 proposals, awaiting final visual acceptance. Screens marked Live read the school's real records; the rest say plainly that they aren't available yet.</ZNote>
    {Object.entries(GROUPS).map(([k, list]) => <ZSection key={k} title={GROUP_TITLE[k]}><ZList>{list.map(([id, t]) => <ZRow key={id} icon={ZI.cap} title={t} sub={REAL[id] ? "Live" : "Not available yet"} chev onClick={() => go(id)} />)}</ZList></ZSection>)}
  </S>;
}
SCREENS.SCX00 = SCX00;
