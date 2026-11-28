// School domain tools reuse the current School API and its tenant/role checks.
// Existing records drive connected screens; unsupported workflow families retain precise unavailable states.
import { useRef, useState } from "react";
import { ZI, ZCard, ZNote, ZList, ZRow, ZSection, ZPill, ZBtn, ZField, ZInput, ZChips, ZArea } from "../ZenKit.jsx";
import { S, Empty } from "./shared.jsx";
import { SchoolGate, useSchool, useAsk, reason, useStudentPages } from "./SchoolShared.jsx";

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
  ENR005: "Consent for a linked child's school updates is managed by the guardian in School today. Consent for a new admission is not collected here.",
  ENR006: "Inviting a minor to an account isn't available here yet. Student invitations stay with the school console.",
};

const CERT_TABS = [["request", "Request"], ["requirements", "Documents"], ["review", "Review"], ["issued", "Issued copy"], ["history", "History"]];
function CertificateDesk({ current }) {
  const [tab, setTab] = useState("request");
  const [kind, setKind] = useState("bonafide");
  const [admission, setAdmission] = useState("");
  const [reasonText, setReasonText] = useState("");
  const [preview, setPreview] = useState(false);
  const label = kind === "bonafide" ? "Bonafide / study certificate" : "Transfer / leaving certificate";
  const nav = <div className="zk-chips scroll" role="group" aria-label="School certificate sections">{CERT_TABS.map(([key, title]) => <button key={key} type="button" aria-pressed={tab === key} className={tab === key ? "on" : ""} onClick={() => { setTab(key); setPreview(false); }}>{title}</button>)}</div>;
  let body;
  if (tab === "request") body = <>
    <ZNote kind="shield" icon={ZI.info}>School-issued documents are separate from HOWDI Learn course certificates and academic report cards. Choose a type to preview the request fields.</ZNote>
    <ZCard><form onSubmit={(e) => { e.preventDefault(); setPreview(true); }} style={{ display: "grid", gap: 10 }}>
      <b>Request a school certificate</b>
      <ZField label="Certificate type"><select className="zk-input" value={kind} onChange={(e) => { setKind(e.target.value); setPreview(false); }}><option value="bonafide">Bonafide / study certificate</option><option value="transfer">Transfer / leaving certificate</option></select></ZField>
      <ZField label="Student admission number"><ZInput value={admission} maxLength={32} onChange={(e) => { setAdmission(e.target.value); setPreview(false); }} autoComplete="off" /></ZField>
      {kind === "transfer" && <ZField label="Reason for leaving (optional)"><textarea className="zk-input" rows={3} maxLength={500} value={reasonText} onChange={(e) => { setReasonText(e.target.value); setPreview(false); }} /></ZField>}
      <ZNote kind="info">Preview text stays in this screen only. It is not stored or sent.</ZNote>
      <ZBtn type="submit" kind="sec" disabled={!admission.trim()}>Preview request</ZBtn>
      {preview && <div aria-live="polite"><ZCard><div className="zk-rt"><b>{label}</b><small>{current?.name || "Selected school"} · admission {admission.trim()}</small>{kind === "transfer" && reasonText.trim() && <small>Reason: {reasonText.trim()}</small>}</div></ZCard><ZNote kind="err" icon={ZI.lock}>Request submission is unavailable. The school certificate API is not connected, so this request has not been filed.</ZNote><ZBtn type="button" disabled>Submit request</ZBtn></div>}
    </form></ZCard>
  </>;
  else if (tab === "requirements") body = <><ZSection title="Document verification"><ZCard><b>{label}</b><p>No school document checklist or verification result was returned. Ask the school office which records are required; this screen cannot determine missing documents.</p><ZPill>Not checked</ZPill></ZCard></ZSection><ZNote kind="info">Student records and uploaded documents are not read by this preview.</ZNote></>;
  else if (tab === "review") body = <><ZSection title="Approver review"><ZCard><b>No request queue connected</b><p>Eligibility, approver assignment, approve/reject decisions and review notes require the school's certificate service. No requests are shown here.</p><ZBtn type="button" disabled>Approve request</ZBtn></ZCard></ZSection><ZNote kind="shield">Only a school-authorized approver may issue or reject a certificate. This screen has no approval action.</ZNote></>;
  else if (tab === "issued") body = <><ZSection title="Verified document"><ZCard><b>No issued school certificate loaded</b><p>A verified preview and authorized download will appear only after the school service returns an issued certificate and confirms permission.</p><ZBtn type="button" disabled>Download verified certificate</ZBtn></ZCard></ZSection><ZNote kind="info">This does not affect certificates issued for completed HOWDI Learn courses.</ZNote></>;
  else body = <><ZSection title="Issue and revocation history"><ZCard><b>History unavailable</b><p>Issuance, rejection, revocation and reissue history has not been loaded from a school service.</p></ZCard></ZSection><ZNote kind="info">No certificate status or event is inferred from this empty state.</ZNote></>;
  return <>{nav}<h2 style={{ fontSize: 18 }}>{CERT_TABS.find(([key]) => key === tab)?.[1]}</h2>{body}</>;
}

function TransportDesk({ current }) {
  const [tab, setTab] = useState("request");
  const [kind, setKind] = useState("pickup");
  const [admission, setAdmission] = useState("");
  const [preview, setPreview] = useState(false);
  const sections = [["request", "Request"], ["roster", "Roster & routes"], ["safety", "Safety"]];
  const nav = <div className="zk-chips scroll" role="group" aria-label="School transport sections">{sections.map(([key, title]) => <button key={key} type="button" aria-pressed={tab === key} className={tab === key ? "on" : ""} onClick={() => { setTab(key); setPreview(false); }}>{title}</button>)}</div>;
  let body;
  if (tab === "request") body = <><ZNote kind="shield" icon={ZI.info}>Transport is managed by the selected school. This screen does not request device location or contact a driver.</ZNote><ZCard><form onSubmit={(e) => { e.preventDefault(); setPreview(true); }} style={{ display: "grid", gap: 10 }}>
    <b>Preview a transport request</b><ZField label="Request type"><select className="zk-input" value={kind} onChange={(e) => { setKind(e.target.value); setPreview(false); }}><option value="pickup">Request transport information</option><option value="change">Request a route change</option><option value="withdraw">Request to stop transport</option></select></ZField>
    <ZField label="Student admission number"><ZInput value={admission} maxLength={32} autoComplete="off" onChange={(e) => { setAdmission(e.target.value); setPreview(false); }} /></ZField>
    <ZNote kind="info">The request preview is temporary and is not stored or sent.</ZNote><ZBtn type="submit" kind="sec" disabled={!admission.trim()}>Preview request</ZBtn>
    {preview && <div aria-live="polite"><ZCard><div className="zk-rt"><b>{kind === "pickup" ? "Transport information" : kind === "change" ? "Route change" : "Stop transport"}</b><small>{current?.name || "Selected school"} · admission {admission.trim()}</small></div></ZCard><ZNote kind="err" icon={ZI.lock}>Transport requests are unavailable. No request was submitted and no route or vehicle was changed.</ZNote><ZBtn type="button" disabled>Submit request</ZBtn></div>}
  </form></ZCard></>;
  else if (tab === "roster") body = <><ZSection title="School transport roster"><ZCard><b>No route or vehicle data loaded</b><p>Route assignments, pickup points, vehicle details and authorized transport staff will appear only after the school's transport service returns them.</p></ZCard></ZSection><ZNote kind="info">No student location, driver contact or vehicle position is available in this screen.</ZNote></>;
  else body = <><ZSection title="Safety & permissions"><ZCard><b>School-managed transport</b><p>Guardian consent, approved pickup contacts, dispatch, trip status and incident reporting are not connected here. Confirm arrangements directly with the school.</p><ZBtn type="button" disabled>Report a transport incident</ZBtn></ZCard></ZSection><ZNote kind="shield">No live tracking, emergency dispatch or location sharing is performed.</ZNote></>;
  return <>{nav}<h2 style={{ fontSize: 18 }}>{sections.find(([key]) => key === tab)?.[1]}</h2>{body}</>;
}

function Pending({ id, title, why, s, ctx, back, go, next }) {
  return <SchoolGate id={id} title={title} s={s} ctx={ctx} back={back} onBack={back} go={go} proposal>{({ current }) => <>
    <ZCard><div className="zk-rt"><b>{title}</b><small>{current?.name}</small></div></ZCard>
    <ZNote kind="info" icon={ZI.info}>{why}</ZNote>
    {next && <ZBtn kind="sec" onClick={() => go(next.id)}>{next.label}</ZBtn>}
  </>}</SchoolGate>;
}
// Several old feature codes describe workflows that now live in the delivered school console.
// Route people into those authoritative records instead of leaving a duplicate dead end here.
const NEXT = {
  ENR001: { id: "CA05", label: "Open admissions" },
  ENR003: { id: "CA05", label: "Record another application" },
  ENR005: { id: "CA07", label: "Open guardian sharing permissions" },
  ENR006: { id: "SC01", label: "Manage student invitations" },
  ENR008: { id: "CA05", label: "Record or review enrollment" },
  ENR009: { id: "CA05", label: "Record an office application" },
  ENR014: { id: "CA09", label: "Open class and batch setup" },
  INS005: { id: "SC02", label: "Open attendance" },
};
const WHY_LIVE = {
  ENR001: "Application and enrollment records are handled in Admissions. The school office can record an application there and move it through the server-authorized review states.",
  ENR003: "The school can record another child through Admissions. Automatic sibling matching and shared-family enrollment are not available yet.",
  ENR008: "The supported enrollment record is managed through Admissions. Hybrid delivery details are not stored separately yet.",
  ENR009: "The school office can record paper, phone, or in-person applications in Admissions. A public application form is not available yet.",
  ENR014: "Batch placement uses the institution's existing class, section, and batch records. Open setup to manage those records.",
  INS005: "Attendance entry and review are available in the school's attendance screen.",
};
const pend = (id, title) => function P({ ctx, back, go }) { const s = useSchool(ctx); return <Pending id={id} title={title} why={WHY_LIVE[id] || WHY[id] || WHY.generic} s={s} ctx={ctx} back={back} go={go} next={NEXT[id]} />; };

function Rows({ st, what, children }) {
  if (st.loading) return <div className="zk-card zk-list" aria-hidden="true"><div className="zk-row">…</div></div>;
  if (st.err) return <><ZNote kind="err" icon={ZI.alert}>{reason(st.err)}</ZNote>{st.reload && <ZBtn kind="sec" onClick={st.reload}>Try again</ZBtn>}</>;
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
function Make({ title, fields, send, done, ok, validate, disabled = false }) {
  const [v, setV] = useState({}); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(null);
  const saving = useRef(false);
  const missing = fields.some((f) => !f.opt && !String(v[f.k] || "").trim());
  const submit = async (e) => {
    e.preventDefault();
    if (saving.current || disabled || missing) return;
    const invalid = validate?.(v);
    if (invalid) { setMsg({ ok: false, t: invalid }); return; }
    saving.current = true;
    setBusy(true); setMsg(null);
    try { await send(v); setV({}); setMsg({ ok: true, t: ok }); done(); }
    catch (er) { setMsg({ ok: false, t: reason(er) }); }
    finally { saving.current = false; setBusy(false); }
  };
  return <ZCard><form onSubmit={submit} style={{ display: "grid", gap: 10 }}><b>{title}</b>
    {fields.map((f) => {
      const value = v[f.k] || "";
      const change = (event) => {
        const entered = event.target.value;
        setV((previous) => ({ ...previous, [f.k]: f.uppercase ? entered.toUpperCase() : entered }));
      };
      return <ZField key={f.k} label={f.label}>{f.options
        ? <select className="zk-input" value={value} disabled={busy || disabled} onChange={change}><option value="">Choose class</option>
          {f.options.map((option) => <option key={option} value={option}>{option}</option>)}</select>
        : <ZInput type={f.type || "text"} value={value} maxLength={f.max || 60} placeholder={f.ph || ""} disabled={busy || disabled} onChange={change} />}</ZField>;
    })}
    <ZBtn type="submit" disabled={busy || disabled || missing}>{busy ? "Saving…" : "Save"}</ZBtn>
    {msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? ZI.info : ZI.alert}>{msg.t}</ZNote>}</form></ZCard>;
}
function Screen({ id, title, ctx, back, go, children }) {
  const s = useSchool(ctx);
  return <SchoolGate id={id} title={title} s={s} ctx={ctx} back={back} onBack={back} go={go} proposal>{({ api, space, current }) => children(api, space, current)}</SchoolGate>;
}

function Years({ api }) {
  const st = useAsk(() => api.years(), [api]);
  const [busy, setBusy] = useState(""); const [err, setErr] = useState(null);
  const activating = useRef(false);
  const activate = async (name, previous) => {
    if (activating.current) return;
    if (previous && !window.confirm(`Make ${name} active and permanently close ${previous}?`)) return;
    activating.current = true;
    setBusy(name); setErr(null);
    try { await api.activateYear(name); st.reload(); }
    catch (error) { setErr(reason(error)); }
    finally { activating.current = false; setBusy(""); }
  };
  return <>
    <Rows st={st}>{(d) => d.years?.length ? <ZList>{d.years.map((y) => <ZRow key={y.name} icon={ZI.calendar} title={y.name} sub={`${D(y.starts_on)} – ${D(y.ends_on)}`}
      right={y.status === "planned" ? <ZBtn full={false} kind="sec" disabled={Boolean(busy)} onClick={() => activate(y.name, d.years.find(({ status }) => status === "active")?.name)}>{busy === y.name ? "Activating…" : "Make active"}</ZBtn> : <ZPill>{human(y.status)}</ZPill>} />)}</ZList> : <ZCard><p>No academic year has been set up yet.</p></ZCard>}</Rows>
    {err && <ZNote kind="err" icon={ZI.alert}>{err}</ZNote>}
    <Make title="Add an academic year" ok="Year added." done={st.reload} send={(v) => api.createYear({ name: v.name.trim(), starts_on: v.starts_on, ends_on: v.ends_on })}
      validate={({ name, starts_on, ends_on }) => {
        if (!/^[0-9]{4}(-[0-9]{2,4})?$/.test(name.trim())) return "Use a year name like 2026 or 2026-27.";
        if (ends_on <= starts_on) return "The year must end after it starts.";
        return null;
      }}
      fields={[{ k: "name", label: "Name", ph: "2026-27", max: 20 }, { k: "starts_on", label: "Starts on", type: "date" }, { k: "ends_on", label: "Ends on", type: "date" }]} />
    <ZNote kind="info" icon={ZI.info}>Only one year is active at a time. Making a year active closes the previous one for good.</ZNote>
  </>;
}
export const EDU004 = (p) => <Screen id="EDU004" title="Academic year setup" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Years api={api} />}</Screen>;

function Classes({ api }) {
  const st = useAsk(() => api.classes(), [api]);
  const catalogue = st.data;
  return <>
    <Rows st={st}>{(d) => d.classes?.length ? <><ZNote kind="shield" icon={ZI.info}>Year {d.year}. Student counts only; no names.</ZNote>{d.classes.map((c) => <ZSection key={c.label} title={c.label}><ZList>{c.sections.length ? c.sections.map((x) => <ZRow key={x.name} icon={ZI.users} title={`Section ${x.name}`} sub={`${x.students} students`} />) : <ZRow title="No sections yet" />}</ZList></ZSection>)}</> : <ZCard><p>No classes have been set up yet.</p></ZCard>}</Rows>
    {catalogue?.year && <>
      <Make key={`class:${catalogue.year}`} title="Add a class" ok="Class added." disabled={st.loading} done={st.reload} send={(v) => api.createClass({ year: catalogue.year, label: v.label.trim(), sort_order: v.sort_order ? Number(v.sort_order) : undefined })}
        validate={({ sort_order }) => sort_order && (!Number.isInteger(Number(sort_order)) || Number(sort_order) < 0 || Number(sort_order) > 999) ? "Order must be a whole number from 0 to 999." : null}
        fields={[{ k: "label", label: "Class name", ph: "Class 6", max: 40 }, { k: "sort_order", label: "Order (optional)", type: "number", opt: true, max: 3 }]} />
      {catalogue.classes?.length > 0 && <Make key={`section:${catalogue.year}`} title="Add a section" ok="Section added." disabled={st.loading} done={st.reload} send={(v) => api.createSection({ year: catalogue.year, class: v.class, name: v.name.trim() })}
        validate={(v) => {
          if (!catalogue.classes.some(({ label }) => label === v.class)) return "Choose a class from this academic year.";
          if (!/^[A-Z0-9]{1,8}$/.test(v.name.trim())) return "Use 1–8 letters or digits for the section.";
          return null;
        }}
        fields={[{ k: "class", label: "Class name (as listed above)", options: catalogue.classes.map(({ label }) => label) }, { k: "name", label: "Section", ph: "A", max: 8, uppercase: true }]} />}
    </>}
  </>;
}
export const EDU006 = (p) => <Screen id="EDU006" title="Class and section setup" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Classes api={api} />}</Screen>;

function Subjects({ api }) {
  const st = useAsk(() => api.subjects(), [api]);
  const year = st.data?.year;
  return <>
    <Rows st={st}>{(d) => d.subjects?.length ? <><ZNote kind="info" icon={ZI.info}>Subjects for {d.year}. Courses for sale aren't available yet.</ZNote><ZList>{d.subjects.map((x) => <ZRow key={x.code} icon={ZI.book} title={x.name} sub={x.code} />)}</ZList></> : <ZCard><p>No subjects have been set up yet.</p></ZCard>}</Rows>
    {year && <Make key={year} title="Add a subject" ok="Subject added." disabled={st.loading} done={st.reload} send={(v) => api.createSubject({ year, code: v.code.trim(), name: v.name.trim() })}
      validate={({ code, name }) => {
        if (!/^[A-Z][A-Z0-9_]{0,15}$/.test(code.trim())) return "Start the subject code with a letter. Use only letters, digits or underscores.";
        if (name.trim().length < 2) return "Enter at least two characters for the subject name.";
        return null;
      }}
      fields={[{ k: "code", label: "Code", ph: "MATH", max: 16, uppercase: true }, { k: "name", label: "Name", ph: "Mathematics" }]} />}
  </>;
}
export const EDU005 = (p) => <Screen id="EDU005" title="School subject catalogue" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Subjects api={api} />}</Screen>;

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

function StudentRecords({ api }) {
  const page = useStudentPages(api);
  const [selected, setSelected] = useState(null);
  return <><Rows st={page}>{d => <>
    <ZNote kind="shield" icon={ZI.info}>Only admission number, name, class and status appear in the roster. Open a record for guardian names and link status; no guardian contact details are shown.</ZNote>
    {d.students?.length ? <ZList>{d.students.map(x => <ZRow key={x.admission_no} icon={ZI.users} title={x.name} sub={`${x.admission_no} · ${x.class || "No class"}${x.section ? ` ${x.section}` : ""}`} right={<ZPill>{human(x.status)}</ZPill>} chev onClick={() => setSelected(selected === x.admission_no ? null : x.admission_no)} />)}</ZList> : <ZCard><p>No students on this page.</p></ZCard>}
    {selected && <StudentRecord api={api} admissionNo={selected} close={() => setSelected(null)} />}
  </>}</Rows><p className="zl-muted">Page {page.pageNumber}</p><div className="zl-two2"><ZBtn kind="sec" disabled={!page.canPrev} onClick={page.previous}>Previous page</ZBtn><ZBtn kind="sec" disabled={!page.canNext} onClick={page.next}>Next page</ZBtn></div></>;
}
function StudentRecord({ api, admissionNo, close }) {
  const st = useAsk(() => api.student(admissionNo), [api.space, admissionNo]);
  return <Rows st={st}>{d => <ZCard><div className="zk-rt"><b>{d.name}</b><small>{d.admission_no} · {d.class || "No class"}{d.section ? ` ${d.section}` : ""} · {human(d.status)}</small></div>
    <ZSection title="Guardian links">{d.guardians?.length ? <ZList>{d.guardians.map(g => <ZRow key={g.code} icon={ZI.users} title={g.name} sub={`${human(g.relation)} · ${human(g.status)}`} />)}</ZList> : <ZCard><p>No guardian links are recorded.</p></ZCard>}</ZSection>
    <ZNote kind="shield" icon={ZI.info}>This record came from the selected school. Guardian link status is shown without contact details or invitation codes.</ZNote>
    <ZBtn kind="sec" onClick={close}>Close student record</ZBtn>
  </ZCard>}</Rows>;
}
export const INS007 = p => <Screen id="INS007" title="Student records" ctx={p.ctx} back={p.back} go={p.go}>{api => <StudentRecords api={api} />}</Screen>;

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
function Submit({ api, params, back }) {
  const [c, setC] = useState(params?.code || ""); const [t, setT] = useState(""); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false);
  return <ZCard>
    {params?.title && <p style={{ margin: "0 0 8px 0", color: "var(--z-muted)", fontSize: 13 }}>For: <b>{params.subject ? `${params.subject} · ` : ""}{params.title}</b></p>}
    <form style={{ display: "grid", gap: 8 }} onSubmit={async (e) => { e.preventDefault(); setMsg(null); setBusy(true); try { const r = await api.submitHomework(c.trim().toUpperCase(), { body: t.trim() }); setMsg({ ok: true, t: r.late ? "Submitted (late)." : "Submitted successfully." }); setT(""); if (back) setTimeout(back, 1200); } catch (er) { setMsg({ ok: false, t: reason(er) }); } finally { setBusy(false); } }}>
    <ZField label="Homework code (HW-XXXXXX)"><ZInput value={c} onChange={(e) => setC(e.target.value)} maxLength={12} placeholder="e.g. HW-ABC123" /></ZField>
    <ZField label="Your answer or submission notes"><ZInput value={t} onChange={(e) => setT(e.target.value)} maxLength={4000} placeholder="Type your answer or paste link to completed assignment" /></ZField>
    <ZBtn type="submit" disabled={busy || !c.trim() || !t.trim()}>{busy ? "Submitting…" : "Submit"}</ZBtn>{msg && <ZNote kind={msg.ok ? "info" : "err"}>{msg.t}</ZNote>}</form></ZCard>;
}
export const STU002 = (p) => <Screen id="STU002" title="Assignment submission" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Submit api={api} params={p.params} back={p.back} />}</Screen>;
function Reports({ api }) {
  const [kind, setKind] = useState("attendance");
  const [dates, setDates] = useState({ from: "", to: "" });
  const [applied, setApplied] = useState(dates);
  const [error, setError] = useState("");
  const apply = (event) => {
    event.preventDefault();
    if (dates.from && dates.to && dates.to < dates.from) {
      setError("The end date cannot be before the start date.");
      return;
    }
    setError("");
    setApplied(dates);
  };
  const clear = () => {
    const empty = { from: "", to: "" };
    setDates(empty); setApplied(empty); setError("");
  };
  return <>
    <div className="zl-school-report-grid">
    <section className="zl-school-report-filters" aria-label="Report filters">
    <ZChips items={[["attendance", "Attendance"], ["marks", "Marks"], ["fees", "Fees"]]} value={kind} onChange={setKind} />
    {kind === "attendance" && <ZCard><form onSubmit={apply} style={{ display: "grid", gap: 10 }}>
      <div className="zl-two2">
        <ZField label="From date"><ZInput type="date" value={dates.from} onChange={(event) => setDates({ ...dates, from: event.target.value })} /></ZField>
        <ZField label="To date"><ZInput type="date" value={dates.to} onChange={(event) => setDates({ ...dates, to: event.target.value })} /></ZField>
      </div>
      <div className="zl-two2"><ZBtn type="submit">Apply date range</ZBtn><ZBtn kind="sec" onClick={clear}>Clear dates</ZBtn></div>
      {error && <ZNote kind="err">{error}</ZNote>}
    </form></ZCard>}
    </section>
    <section className="zl-school-report-results" aria-label={`${kind} report results`}>
    <ReportResult key={kind === "attendance" ? JSON.stringify([kind, applied]) : kind} api={api} kind={kind} dates={applied} />
    </section>
    </div>
    {kind === "fees" && <ZNote kind="info" icon={ZI.info}>Fee records only. The payment gateway isn't connected, so no money moves in HOWDI.</ZNote>}
  </>;
}

function ReportResult({ api, kind, dates }) {
  const st = useAsk(() => api.report(kind, kind === "attendance" ? dates : undefined), [api, kind, dates]);
  return <Rows st={st}>{(data) => {
    if (kind === "attendance" && Array.isArray(data?.sections) && !data.sections.some(({ marked }) => Number(marked) > 0)) {
      return <ZCard><p>{dates.from || dates.to ? "No attendance was recorded for this date range." : "No attendance was recorded."}</p></ZCard>;
    }
    return <Data d={data} />;
  }}</Rows>;
}
// ---- INS003 Timetable builder — actual section catalogue and structured weekly periods ------------------------------------------------
const DAYN = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const classSections = (data) => (data?.classes || []).flatMap((entry) => Array.isArray(entry.sections)
  ? entry.sections.map(({ name }) => ({ year: data.year, class: entry.label, section: name }))
  : entry.class && entry.section ? [{ year: entry.year, class: entry.class, section: entry.section }] : []);
const sectionKey = ({ year, class: klass, section }) => JSON.stringify([year, klass, section]);
const sectionChips = (choices, catalogueYear) => choices.map((scope) => [
  sectionKey(scope), `${scope.class} ${scope.section}${!catalogueYear && scope.year ? ` · ${scope.year}` : ""}`,
]);
async function scopedClasses(api) {
  try { return await api.classes(); }
  catch (e) { if (e.status !== 403) throw e; return api.myClasses(); }
}
function Timetable({ api, params }) {
  const cl = useAsk(() => scopedClasses(api), [api]);
  const access = useAsk(() => api.roles(), [api]);
  const [pick, setPick] = useState(null);
  const [saving, setSaving] = useState(false);
  const choices = classSections(cl.data);
  const selected = choices.find((scope) => sectionKey(scope) === pick) || choices.find((scope) =>
    scope.class === params?.class && scope.section === params?.section && (!params?.year || scope.year === params.year)) || choices[0];
  const capabilities = access.data?.effective_capabilities;
  const canEdit = !access.loading && !access.err && (Array.isArray(capabilities)
    ? capabilities.includes("school.structure")
    : (access.data?.roles || []).some((role) => (access.data.you || []).includes(role.code) && role.capabilities?.includes("school.structure")));
  return <Rows st={cl}>{() => selected ? <>
    <fieldset disabled={saving} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}><ZChips items={sectionChips(choices, cl.data.year)} value={sectionKey(selected)} onChange={setPick} scroll /></fieldset>
    <TimetableSection key={sectionKey(selected)} api={api} scope={selected} canEdit={canEdit} onSaving={setSaving} />
    {access.err && access.err.status !== 403 && <ZNote kind="err">Could not confirm timetable editing permission. {reason(access.err)} <button className="zk-link" type="button" onClick={access.reload}>Retry</button></ZNote>}
  </> : <ZCard><p>No class / section is available to your school role.</p></ZCard>}</Rows>;
}

function TimetableSection({ api, scope, canEdit, onSaving }) {
  const tt = useAsk(() => api.timetable(scope), [api, scope.year, scope.class, scope.section]);
  const [message, setMessage] = useState(null);
  return <>
    <Rows st={tt}>{(data) => <TTEdit api={api} scope={scope} slots={data.slots || []} reload={tt.reload} canEdit={canEdit} onSaving={onSaving} onMessage={setMessage} />}</Rows>
    {message && <ZNote kind={message.ok ? "info" : "err"}>{message.t}</ZNote>}
  </>;
}
function TTEdit({ api, scope, slots, reload, canEdit, onSaving, onMessage }) {
  const [rows, setRows] = useState(() => slots.map(x => ({ weekday: Number(x.weekday), period: Number(x.period), starts_at: x.starts_at, ends_at: x.ends_at, subject: x.subject, room: x.room || "" })));
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const sb = useAsk(() => api.subjects(scope.year), [api, scope.year], { enabled: canEdit });
  const change = (i, patch) => setRows(r => r.map((x, n) => n === i ? { ...x, ...patch } : x));
  const save = async () => {
    if (saving.current || !canEdit || sb.loading || sb.err) return;
    onMessage(null);
    const seen = new Set();
    for (const r of rows) {
      const key = `${r.weekday}:${r.period}`;
      if (seen.has(key)) return onMessage({ ok: false, t: "Choose each period once per day." });
      seen.add(key);
      if (!sb.data?.subjects?.some(({ code }) => code === r.subject) || !r.starts_at || !r.ends_at || r.ends_at <= r.starts_at) {
        return onMessage({ ok: false, t: "Choose a subject and an end time after the start time for every period." });
      }
    }
    if (!rows.length && !window.confirm("Remove every timetable period for this class and section?")) return;
    saving.current = true;
    setBusy(true); onSaving(true);
    try {
      const result = await api.setTimetable({ ...scope, slots: rows });
      onMessage({ ok: true, t: `Timetable saved (${result.periods} periods).` });
      reload();
    } catch (error) { onMessage({ ok: false, t: reason(error) }); }
    finally { saving.current = false; setBusy(false); onSaving(false); }
  };
  return <div className="zl-school-timetable-grid">
    <section className="zl-school-timetable-current" aria-label="Current weekly timetable">
      {slots.length ? <ZList>{DAYN.slice(1).map((n, i) => { const day = slots.filter(x => x.weekday === i + 1); return day.length ? <ZRow key={n} icon={ZI.calendar} title={n} sub={day.map(x => `${x.period}: ${x.starts_at} ${x.subject_name}`).join(" · ")} /> : null; })}</ZList> : <ZCard><p>No timetable has been set for this section.</p></ZCard>}
    </section>
    <section className="zl-school-timetable-editor" aria-label="Edit weekly timetable">
    {!canEdit ? <ZNote kind="info">Your timetable is read-only. School staff with structure access can edit it.</ZNote> : <ZCard>
      <b>Edit weekly timetable</b>
      {sb.loading ? <p>Loading subjects…</p> : sb.err ? <ZNote kind="err">{reason(sb.err)} <button type="button" className="zk-link" onClick={sb.reload}>Retry subjects</button></ZNote> : <>
        {rows.map((r, i) => <fieldset key={i} disabled={busy} style={{ display: "grid", gap: 10, border: "1px solid var(--z-line)", borderRadius: 12, padding: 12, margin: "12px 0", minWidth: 0 }}>
          <legend>Period {i + 1}</legend><div className="zl-two2">
          <ZField label="Day"><select className="zk-input" value={r.weekday} onChange={e => change(i, { weekday: Number(e.target.value) })}>{DAYN.slice(1).map((n, j) => <option key={n} value={j + 1}>{n}</option>)}</select></ZField>
          <ZField label="Period"><select className="zk-input" value={r.period} onChange={e => change(i, { period: Number(e.target.value) })}>{Array.from({ length: 12 }, (_, n) => <option key={n} value={n + 1}>{n + 1}</option>)}</select></ZField></div>
          <div className="zl-two2"><ZField label="Starts"><ZInput type="time" value={r.starts_at} onChange={e => change(i, { starts_at: e.target.value })} /></ZField><ZField label="Ends"><ZInput type="time" value={r.ends_at} onChange={e => change(i, { ends_at: e.target.value })} /></ZField></div>
          <ZField label="Subject"><select className="zk-input" value={r.subject} onChange={e => change(i, { subject: e.target.value })}><option value="">Choose subject</option>{(sb.data?.subjects || []).map(x => <option key={x.code} value={x.code}>{x.name}</option>)}</select></ZField>
          <ZField label="Room (optional)"><ZInput maxLength={20} value={r.room} onChange={e => change(i, { room: e.target.value })} /></ZField>
          <ZBtn kind="sec" onClick={() => setRows(x => x.filter((_, n) => n !== i))}>Remove period</ZBtn>
        </fieldset>)}
        <ZBtn kind="sec" disabled={busy || rows.length >= 72} onClick={() => setRows(r => [...r, { weekday: 1, period: 1, starts_at: "", ends_at: "", subject: "", room: "" }])}>Add period</ZBtn>
        <p className="zl-muted">Saving replaces this section's whole week. Subjects must already be assigned to the section. The server checks overlaps and permissions.</p>
        <ZBtn disabled={busy || Boolean(sb.err)} onClick={save}>{busy ? "Saving…" : "Save timetable"}</ZBtn>
      </>}
    </ZCard>}
    </section>
  </div>;
}
export const INS003 = p => <Screen id="INS003" title="Timetable builder" ctx={p.ctx} back={p.back} go={p.go}>{api => <Timetable api={api} params={p.params} />}</Screen>;

// ---- STU007 Study notes (real: GET|POST /api/v8/school/notes + /notes/:code/withdraw; the section's own teachers publish, students read them on Today / Exam notes) ----
function Notes({ api }) {
  const cl = useAsk(() => scopedClasses(api), [api]);
  const [pick, setPick] = useState(null);
  const choices = classSections(cl.data);
  const selected = choices.find((scope) => sectionKey(scope) === pick) || choices[0];
  return <Rows st={cl}>{() => selected ? <>
    <ZChips items={sectionChips(choices, cl.data.year)} value={sectionKey(selected)} onChange={setPick} scroll />
    <SectionNotes key={sectionKey(selected)} api={api} scope={selected} />
  </> : <ZCard><p>No classes are available. Students read published notes on their Today screen.</p></ZCard>}</Rows>;
}

function SectionNotes({ api, scope }) {
  const [withdrawn, setWithdrawn] = useState(null), [busy, setBusy] = useState("");
  const ns = useAsk(() => api.notes(scope), [api, scope.year, scope.class, scope.section]);
  const subjects = useAsk(async () => {
    try { return (await api.subjects(scope.year)).subjects || []; }
    catch (error) {
      if (error.status !== 403) throw error;
      const { classes = [], subjects: assigned = [] } = await api.myClasses();
      const sameSection = (entry) => entry.class === scope.class && entry.section === scope.section;
      // Older assignment rows identify only class and section. They cannot identify
      // the correct subject catalogue when those names repeat across academic years.
      if (classes.filter(sameSection).length !== 1) return [];
      return assigned.filter(sameSection).map(({ subject }) => ({ code: subject, name: subject }));
    }
  }, [api, scope.year, scope.class, scope.section]);
  const withdraw = async code => {
    if (busy) return; setBusy(code); setWithdrawn(null);
    try { await api.withdrawNote(code); setWithdrawn({ ok: true, t: "Your note was withdrawn." }); ns.reload(); }
    catch (e) { setWithdrawn({ ok: false, t: reason(e) }); }
    finally { setBusy(""); }
  };
  return <>
    {withdrawn && <ZNote kind={withdrawn.ok ? "info" : "err"}>{withdrawn.t}</ZNote>}
    <Rows st={ns}>{d => d.notes?.length ? <ZList>{d.notes.map(n => <ZRow key={n.code} icon={ZI.doc} title={n.title} sub={<>{n.body && <span style={{ display: "block", whiteSpace: "pre-wrap" }}>{n.body}</span>}{n.subject_name}{n.kind === "exam" ? " · exam prep" : ""}</>}
      right={<button type="button" className="zk-link" disabled={Boolean(busy)} onClick={() => withdraw(n.code)}>{busy === n.code ? "Withdrawing…" : "Withdraw"}</button>} />)}</ZList> : <ZCard><p>No notes published for this section.</p></ZCard>}</Rows>
    <NoteForm api={api} scope={scope} subjects={subjects} onSaved={ns.reload} />
    <ZNote kind="info">Only the note's author can withdraw it. Only an assigned teacher can publish for this section.</ZNote>
  </>;
}
function NoteForm({ api, scope, subjects, onSaved }) {
  const [form, setForm] = useState({ subject: "", title: "", body: "", kind: "notes" });
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(null);
  const publishing = useRef(false);
  const available = subjects.data || [];
  const valid = !subjects.loading && !subjects.err && available.some(({ code }) => code === form.subject)
    && form.title.trim().length >= 2 && Boolean(form.body.trim());
  const change = patch => setForm(f => ({ ...f, ...patch }));
  const save = async e => {
    e.preventDefault();
    if (publishing.current || !valid) return;
    publishing.current = true; setBusy(true); setMessage(null);
    try { await api.createNote({ ...form, ...scope, title: form.title.trim(), body: form.body.trim() }); setForm(f => ({ ...f, title: "", body: "" })); setMessage({ ok: true, t: "Notes published to the class." }); onSaved(); }
    catch (error) { setMessage({ ok: false, t: reason(error) }); }
    finally { publishing.current = false; setBusy(false); }
  };
  return <ZCard><form onSubmit={save} style={{ display: "grid", gap: 10 }}><b>Publish notes for {scope.class} {scope.section}</b>
    {subjects.err && <ZNote kind="err">{reason(subjects.err)} <button type="button" className="zk-link" onClick={subjects.reload}>Retry subjects</button></ZNote>}
    {!subjects.loading && !subjects.err && available.length === 0 && <ZNote kind="info">No subjects are available to publish notes for this section of the academic year.</ZNote>}
    <ZField label="Subject"><select className="zk-input" value={form.subject} disabled={busy || subjects.loading || Boolean(subjects.err) || !available.length} onChange={e => change({ subject: e.target.value })}><option value="">Choose subject</option>{available.map(x => <option key={x.code} value={x.code}>{x.name}</option>)}</select></ZField>
    <ZField label="Title"><ZInput value={form.title} maxLength={120} disabled={busy} onChange={e => change({ title: e.target.value })} /></ZField>
    <ZField label="Notes"><ZArea value={form.body} maxLength={4000} rows={5} disabled={busy} onChange={e => change({ body: e.target.value })} /></ZField>
    <ZField label="Type"><select className="zk-input" value={form.kind} disabled={busy} onChange={e => change({ kind: e.target.value })}><option value="notes">Study notes</option><option value="exam">Exam preparation</option></select></ZField>
    {message && <ZNote kind={message.ok ? "info" : "err"}>{message.t}</ZNote>}
    <ZBtn type="submit" disabled={busy || !valid}>{busy ? "Publishing…" : "Publish notes"}</ZBtn>
  </form></ZCard>;
}
export const STU007 = (p) => <Screen id="STU007" title="Study notes and exam prep" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Notes api={api} />}</Screen>;

export const INS008 = (p) => <Screen id="INS008" title="Reports" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Reports api={api} />}</Screen>;
function InstituteHome({ api, go }) {
  const overview = useAsk(() => api.overview(), [api.space]);
  return <><Rows st={overview}>{d => <ZCard><b>{d.year ? `Academic year ${d.year}` : "No active academic year"}</b><p>{d.students ?? 0} students · {d.sections ?? 0} sections · {d.staff ?? 0} staff</p></ZCard>}</Rows>
    <ZList>{[["CA09", "Academic setup", "Years, classes, sections and teacher assignments"], ["SC01", "Students", "Roster, invitations and guardian links"], ["CA05", "Admissions", "Record and review applications"], ["SC02", "Attendance", "Class attendance records"], ["EDU016", "Homework", "Assignments and submissions"], ["SC03", "Results", "Enter, review, approve and publish"], ["SC04", "Notices", "Draft and publish to permitted audiences"]].map(([id, title, sub]) => <ZRow key={id} icon={ZI.cap} title={title} sub={sub} chev onClick={() => go(id)} />)}</ZList></>;
}
export const EDU001 = p => <Screen id="EDU001" title="Institute" ctx={p.ctx} back={p.back} go={p.go}>{api => <InstituteHome api={api} go={p.go} />}</Screen>;
export const EDU020 = (p) => <Screen id="EDU020" title="School certificates & exit" ctx={p.ctx} back={p.back} go={p.go}>{(_api, space, current) => <CertificateDesk current={current} />}</Screen>;
export const INS006 = (p) => <Screen id="INS006" title="Transport" ctx={p.ctx} back={p.back} go={p.go}>{(_api, space, current) => <TransportDesk current={current} />}</Screen>;
const REAL = { EDU001, EDU004, EDU006, EDU005, EDU016, INS006, INS007, EDU018, EDU020, STU002, INS008, INS003, STU007 };
export const SCREENS = {};
for (const g of Object.values(GROUPS)) for (const [id, t] of g) SCREENS[id] = REAL[id] || pend(id, t);

export function SCX00({ go, back }) {
  return <S id="SCX00" title="More school screens" sub="Institution tools" onBack={back}>
    <ZNote kind="info" icon={ZI.info}>Open your school tools below. Connected screens use this school's records and permissions; other screens identify the specific unsupported workflow.</ZNote>
    {Object.entries(GROUPS).map(([k, list]) => <ZSection key={k} title={GROUP_TITLE[k]}><ZList>{list.map(([id, t]) => <ZRow key={id} icon={ZI.cap} title={t} sub={REAL[id] ? "Live · school records" : NEXT[id] ? `Continue in ${NEXT[id].label}` : "Not available yet"} chev onClick={() => go(id)} />)}</ZList></ZSection>)}
  </S>;
}
SCREENS.SCX00 = SCX00;
