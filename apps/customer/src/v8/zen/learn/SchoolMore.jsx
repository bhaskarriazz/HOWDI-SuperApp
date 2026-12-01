// School domain tools reuse the current School API and its tenant/role checks.
// Existing records drive connected screens; unsupported workflow families retain precise unavailable states.
import { useEffect, useRef, useState } from "react";
import { ZI, ZCard, ZNote, ZList, ZRow, ZSection, ZPill, ZBtn, ZField, ZInput, ZChips, ZArea } from "../ZenKit.jsx";
import { S, Empty } from "./shared.jsx";
import { SchoolGate, useSchool, useAsk, reason, useStudentPages } from "./SchoolShared.jsx";
import { isHomeworkCode, parseHomeworkCreateReceipt, parseHomeworkReviewReceipt, parseHomeworkSubmissions, parseHomeworkSubmitReceipt } from "./schoolHomework.mjs";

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
  return <SchoolGate id={id} title={title} s={s} ctx={ctx} back={back} onBack={back} go={go} proposal>{({ api, space, current }) => children(api, space, current)}</SchoolGate>;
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
  return <>
    <Rows st={st}>{(d) => <>
      {d.classes?.length ? <><ZNote kind="shield" icon={ZI.info}>Year {d.year}. Student counts only; no names.</ZNote>{d.classes.map((c) => <ZSection key={c.label} title={c.label}><ZList>{c.sections.length ? c.sections.map((x) => <ZRow key={x.name} icon={ZI.users} title={`Section ${x.name}`} sub={`${x.students} students`} />) : <ZRow title="No sections yet" />}</ZList></ZSection>)}</> : <ZCard><p>No classes have been set up yet.</p></ZCard>}
      <Make title="Add a class" ok="Class added." done={st.reload} send={(v) => api.createClass({ label: v.label.trim(), sort_order: v.sort_order ? Number(v.sort_order) : undefined })}
        fields={[{ k: "label", label: "Class name", ph: "Class 6", max: 40 }, { k: "sort_order", label: "Order (optional)", type: "number", opt: true, max: 3 }]} />
      {d.classes?.length > 0 && <Make title="Add a section" ok="Section added." done={st.reload} send={(v) => api.createSection({ class: v.class.trim(), name: v.name.trim() })}
        fields={[{ k: "class", label: "Class name (as listed above)", ph: d.classes[0].label, max: 40 }, { k: "name", label: "Section", ph: "A", max: 8 }]} />}
    </>}</Rows>
  </>;
}
export const EDU006 = (p) => <Screen id="EDU006" title="Class and section setup" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Classes api={api} />}</Screen>;

function Subjects({ api }) {
  const st = useAsk(() => api.subjects(), [api]);
  return <Rows st={st}>{(d) => <>
    {d.subjects?.length ? <><ZNote kind="info" icon={ZI.info}>Subjects for {d.year}. Courses for sale aren't available yet.</ZNote><ZList>{d.subjects.map((x) => <ZRow key={x.code} icon={ZI.book} title={x.name} sub={x.code} />)}</ZList></> : <ZCard><p>No subjects have been set up yet.</p></ZCard>}
    <Make title="Add a subject" ok="Subject added." done={st.reload} send={(v) => api.createSubject({ code: v.code.trim(), name: v.name.trim() })}
      fields={[{ k: "code", label: "Code", ph: "MATH", max: 16 }, { k: "name", label: "Name", ph: "Mathematics" }]} /></>}</Rows>;
}
export const EDU005 = (p) => <Screen id="EDU005" title="School subject catalogue" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Subjects api={api} />}</Screen>;

function Homework({ api }) {
  const directory = useAsk(() => homeworkDirectory(api), [api.space]);
  const access = useAsk(() => api.roles(), [api.space]);
  const [pick, setPick] = useState(null);
  const [created, setCreated] = useState(null);
  const currentCreated = created?.space === api.space ? created : null;
  useEffect(() => { setCreated(null); setPick(null); }, [api.space]);
  const capabilities = new Set(access.data?.effective_capabilities || []);
  const canManage = capabilities.has("homework.manage");
  const canView = capabilities.has("homework.view");
  const choices = canManage ? (directory.data?.mine?.classes || []).map((row) => ({
    value: `${row.year}|${row.class}|${row.section}`, year: row.year, class: row.class, section: row.section,
    label: `${row.class} ${row.section}${(directory.data?.mine?.classes || []).some((other) => other.year !== row.year && other.class === row.class && other.section === row.section) ? ` · ${row.year}` : ""}`,
  })) : (directory.data?.catalog?.classes || []).flatMap((c) => (c.sections || []).map((x) => ({
    value: `${directory.data.catalog.year}|${c.label}|${x.name}`, year: directory.data.catalog.year, class: c.label, section: x.name, label: `${c.label} ${x.name}`,
  })));
  const cur = choices.some((row) => row.value === pick) ? pick : choices[0]?.value || null;
  const selected = choices.find((row) => row.value === cur) || null;
  const year = selected?.year, klass = selected?.class, section = selected?.section;
  const sb = useAsk(() => api.subjects(year), [api.space, year], { enabled: Boolean(year && capabilities.has("members.view")) });
  const hw = useAsk(() => api.homework({ year, class: klass, section }), [api.space, cur], { enabled: Boolean(cur && canView) });
  const ownSubjects = (directory.data?.mine?.subjects || []).filter((row) => row.class === klass && row.section === section).map((row) => row.subject);
  const subjectCodes = sb.data?.subjects?.length ? sb.data.subjects.map((row) => row.code) : [...new Set(ownSubjects)];
  if (directory.loading || access.loading || sb.loading) return <Rows st={{ loading: true }}>{() => null}</Rows>;
  if (directory.err) return <><ZNote kind="err" icon={ZI.alert}>{reason(directory.err)}</ZNote><ZBtn kind="sec" onClick={directory.reload}>Try again</ZBtn></>;
  if (access.err) return <><ZNote kind="err" icon={ZI.alert}>Homework permissions could not be confirmed. {reason(access.err)}</ZNote><ZBtn kind="sec" onClick={access.reload}>Retry permissions</ZBtn></>;
  if (!choices.length) return <ZCard><p>{canManage ? "No class or section is assigned to your account." : canView ? "No class or section is available." : "Your school role does not include homework access."}</p></ZCard>;
  return <>
    <ZChips items={choices.map((row) => [row.value, row.label])} value={cur} onChange={setPick} scroll />
    {canView ? <Rows st={hw}>{(d) => (d.homework?.length
      ? <ZList>{d.homework.map((h) => <ZRow key={h.code} icon={ZI.book} title={h.title} sub={`${h.code} · ${h.subject_name || h.subject} · due ${D(h.due_on)}`} />)}</ZList>
      : <ZCard><p>No homework set for this section.</p></ZCard>)}</Rows>
      : <ZNote kind="info" icon={ZI.info}>Your role can set and review work for assigned sections. This endpoint only lists homework for roles with homework.view; a new homework code is shown after it is created.</ZNote>}
    {canManage ? <HWCODE api={api} initialCode={currentCreated?.code} /> : null}
    {canManage ? <HomeworkCreate api={api} year={year} klass={klass} section={section} subjectCodes={subjectCodes} onCreated={(out) => { setCreated({ ...out, space: api.space }); if (canView) hw.reload(); }} /> : null}
  </>;
}

async function homeworkDirectory(api) {
  let catalog = null;
  try { catalog = await api.classes(); } catch (e) { if (e.status !== 403) throw e; }
  const mine = await api.myClasses();
  return { catalog, mine };
}

function HomeworkCreate({ api, year, klass, section, subjectCodes, onCreated }) {
  const empty = { subject: "", title: "", details: "", due_on: "" };
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [uncertain, setUncertain] = useState(null);
  const busyRef = useRef(false);
  const normalized = { subject: form.subject.trim().toUpperCase(), title: form.title.trim().replace(/\s+/g, " "),
    details: form.details.trim(), due_on: form.due_on };
  const signature = JSON.stringify({ year, class: klass, section, ...normalized });
  const valid = /^[A-Z][A-Z0-9_]{0,15}$/.test(normalized.subject) && normalized.title.length >= 2 && normalized.title.length <= 120
    && normalized.details.length <= 2000 && /^\d{4}-\d{2}-\d{2}$/.test(normalized.due_on) && !busy && uncertain !== signature;
  const create = async (event) => {
    event.preventDefault();
    if (!valid || busyRef.current) return;
    busyRef.current = true; setBusy(true); setMsg(null);
    const expected = { year, class: klass, section, ...normalized };
    try {
      const receipt = parseHomeworkCreateReceipt(await api.setHomework(expected), expected);
      setForm(empty); setUncertain(null); setMsg({ ok: true, text: `Homework set. Code: ${receipt.code}` }); onCreated(receipt);
    } catch (error) {
      const ambiguous = !error?.status || error.status >= 500 || error.code === "INVALID_RESPONSE";
      if (ambiguous) setUncertain(signature);
      setMsg({ ok: false, text: ambiguous
        ? "HOWDI may have saved this homework, but its response did not confirm the code. Check before trying the same details again."
        : reason(error) });
    } finally { busyRef.current = false; setBusy(false); }
  };
  const update = (key, value) => { const next = { ...form, [key]: value }; setForm(next); if (uncertain && JSON.stringify({ year, class: klass, section, subject: next.subject.trim().toUpperCase(), title: next.title.trim().replace(/\s+/g, " "), details: next.details.trim(), due_on: next.due_on }) !== uncertain) setUncertain(null); };
  return <ZCard><form onSubmit={create} style={{ display: "grid", gap: 10 }}>
    <b>Set homework for {klass} {section} · {year}</b>
    <ZField label={`Subject code${subjectCodes.length ? ` (${subjectCodes.join(", ")})` : " (enter an existing code you teach)"}`}><ZInput disabled={busy} value={form.subject} maxLength={16} onChange={(e) => update("subject", e.target.value)} /></ZField>
    <ZField label="Title"><ZInput disabled={busy} value={form.title} maxLength={120} onChange={(e) => update("title", e.target.value)} /></ZField>
    <ZField label="Details (optional)"><ZArea disabled={busy} value={form.details} maxLength={2000} rows={3} onChange={(e) => update("details", e.target.value)} /></ZField>
    <ZField label="Due on"><ZInput disabled={busy} type="date" value={form.due_on} onChange={(e) => update("due_on", e.target.value)} /></ZField>
    <ZBtn type="submit" disabled={!valid}>{busy ? "Saving…" : "Set homework"}</ZBtn>
    {msg ? <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? ZI.check : ZI.alert}>{msg.text}</ZNote> : null}
  </form></ZCard>;
}

function Submissions({ api, code }) {
  const st = useAsk(async () => parseHomeworkSubmissions(await api.submissions(code), code), [api.space, code]);
  const [msg, setMsg] = useState(null), [busy, setBusy] = useState(false), [returning, setReturning] = useState(null), [feedback, setFeedback] = useState("");
  const busyRef = useRef(false);
  const rv = async (adm, decision, note = "") => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setMsg(null);
    try { parseHomeworkReviewReceipt(await api.reviewHomework(code, { student: adm, decision, feedback: note.trim() }), code, adm, decision); setMsg({ ok: true, t: "Saved." }); st.reload(); }
    catch (e) { setMsg({ ok: false, t: e.code === "INVALID_RESPONSE" ? "The review response did not confirm the change. Submissions were refreshed; check the latest status before trying again." : `${reason(e)} Submissions were refreshed; check the latest status before trying again.` }); st.reload(); }
    finally { setReturning(null); setFeedback(""); busyRef.current = false; setBusy(false); }
  };
  return <Rows st={st}>{(d) => <><ZCard><p>{d.title} · {d.submitted} of {d.students} submitted</p><small>Due {D(d.due_on)}</small></ZCard>{msg && <ZNote kind={msg.ok ? "info" : "err"}>{msg.t}</ZNote>}
    <ZList>{d.submissions.map((r) => <ZRow key={r.admission_no} icon={ZI.book} title={r.name}
      sub={<><span>{human(r.status)}{r.late ? " · late" : ""}</span>{r.body != null ? <span style={{ display: "block", whiteSpace: "pre-wrap", overflowWrap: "anywhere", marginTop: 5 }}><b>Student work:</b> {r.body}</span> : null}
        {r.feedback ? <span style={{ display: "block", whiteSpace: "pre-wrap", overflowWrap: "anywhere", marginTop: 5 }}><b>{r.status === "submitted" ? "Previous teacher feedback:" : "Teacher feedback:"}</b> {r.feedback}</span> : null}</>}
      right={r.status === "submitted" ? <span><button type="button" className="zk-link" disabled={busy} onClick={() => rv(r.admission_no, "reviewed")}>Mark reviewed</button>
        <button type="button" className="zk-link" style={{ marginLeft: 6 }} disabled={busy} onClick={() => { setReturning({ admission_no: r.admission_no, name: r.name }); setFeedback(""); }}>Return</button></span> : null} />)}</ZList>
    {returning ? <ZCard><ZField label={`What should ${returning.name} fix?`}><ZArea rows={3} maxLength={500} value={feedback} disabled={busy} onChange={(e) => setFeedback(e.target.value)} /></ZField>
      <div className="zl-two2"><ZBtn kind="sec" disabled={busy} onClick={() => { setReturning(null); setFeedback(""); }}>Cancel</ZBtn><ZBtn disabled={busy || !feedback.trim()} onClick={() => rv(returning.admission_no, "returned", feedback)}>Return for correction</ZBtn></div>
    </ZCard> : null}</>}</Rows>;
}
const HWCODE = ({ api, initialCode }) => { const [c, setC] = useState(initialCode || ""); const [go, setGo] = useState(null);
  useEffect(() => { if (initialCode) { setC(initialCode); setGo(initialCode); } }, [initialCode]);
  return <><ZCard><form onSubmit={(e) => { e.preventDefault(); const code = c.trim().toUpperCase(); if (isHomeworkCode(code)) setGo(code); }} style={{ display: "grid", gap: 8 }}><ZField label="Homework code (HW-XXXXXX)"><ZInput aria-label="Homework code" value={c} onChange={(e) => setC(e.target.value)} maxLength={12} /></ZField><ZBtn type="submit" disabled={!isHomeworkCode(c.trim().toUpperCase())}>See submissions</ZBtn></form></ZCard>{go && <Submissions key={go} api={api} code={go} />}</>; };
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
    <form style={{ display: "grid", gap: 8 }} onSubmit={async (e) => { e.preventDefault(); const code = c.trim().toUpperCase(); if (busy || !isHomeworkCode(code)) return; setMsg(null); setBusy(true); try { const r = parseHomeworkSubmitReceipt(await api.submitHomework(code, { body: t.trim() }), code); setMsg({ ok: true, t: r.late ? "Submitted (late)." : "Submitted successfully." }); setT(""); if (back) setTimeout(back, 1200); } catch (er) { setMsg({ ok: false, t: er.code === "INVALID_RESPONSE" ? "HOWDI did not confirm the submission. Check today’s homework before trying again; the request was not replayed." : reason(er) }); } finally { setBusy(false); } }}>
    <ZField label="Homework code (HW-XXXXXX)"><ZInput value={c} onChange={(e) => setC(e.target.value)} maxLength={12} placeholder="e.g. HW-ABC123" /></ZField>
    <ZField label="Your answer or submission notes"><ZInput value={t} onChange={(e) => setT(e.target.value)} maxLength={2000} placeholder="Type your answer or paste link to completed assignment" /></ZField>
    <ZBtn type="submit" disabled={busy || !isHomeworkCode(c.trim().toUpperCase()) || !t.trim()}>{busy ? "Submitting…" : "Submit"}</ZBtn>{msg && <ZNote kind={msg.ok ? "info" : "err"}>{msg.t}</ZNote>}</form></ZCard>;
}
export const STU002 = (p) => <Screen id="STU002" title="Assignment submission" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Submit api={api} params={p.params} back={p.back} />}</Screen>;
function Reports({ api }) {
  const [k, setK] = useState("attendance"); const st = useAsk(() => api.report(k), [api, k]);
  return <><ZChips items={[["attendance", "Attendance"], ["marks", "Marks"], ["fees", "Fees"]]} value={k} onChange={setK} /><Rows st={st}>{(d) => <Data d={d} />}</Rows>{k === "fees" && <ZNote kind="info" icon={ZI.info}>Fee records only. The payment gateway isn't connected, so no money moves in HOWDI.</ZNote>}</>;
}
// ---- INS003 Timetable builder — actual section catalogue and structured weekly periods ------------------------------------------------
const DAYN = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const classSections = d => (d?.classes || []).flatMap(c => Array.isArray(c.sections)
  ? c.sections.map(x => [`${c.label}|${x.name}`, `${c.label} ${x.name}`])
  : c.class && c.section ? [[`${c.class}|${c.section}`, `${c.class} ${c.section}`]] : []);
async function scopedClasses(api) {
  try { return await api.classes(); }
  catch (e) { if (e.status !== 403) throw e; return api.myClasses(); }
}
function Timetable({ api, params }) {
  const cl = useAsk(() => scopedClasses(api), [api.space]);
  const access = useAsk(() => api.roles(), [api.space]);
  const [pick, setPick] = useState(null);
  const flat = classSections(cl.data);
  const requested = params?.class && params?.section ? `${params.class}|${params.section}` : null;
  const cur = [pick, requested].find(v => flat.some(x => x[0] === v)) || flat[0]?.[0] || null;
  const [klass, section] = cur ? cur.split("|") : [];
  const tt = useAsk(() => api.timetable({ class: klass, section }), [api.space, cur], { enabled: Boolean(cur) });
  const canEdit = (access.data?.roles || []).some(r => (access.data.you || []).includes(r.code) && r.capabilities?.includes("school.structure"));
  if (cl.loading) return <Rows st={{ loading: true }}>{() => null}</Rows>;
  if (cl.err) return <ZNote kind="err" icon={ZI.alert}>{reason(cl.err)}</ZNote>;
  if (!flat.length) return <ZCard><p>No class / section is available to your school role.</p></ZCard>;
  return <><ZChips items={flat} value={cur} onChange={setPick} scroll />
    <Rows st={tt}>{d => <TTEdit key={cur} api={api} klass={klass} section={section} slots={d.slots || []} reload={tt.reload} canEdit={canEdit} />}</Rows>
    {access.err && access.err.status !== 403 && <ZNote kind="err">Could not confirm timetable editing permission. {reason(access.err)} <button className="zk-link" type="button" onClick={access.reload}>Retry</button></ZNote>}</>;
}
function TTEdit({ api, klass, section, slots, reload, canEdit }) {
  const [rows, setRows] = useState(() => slots.map(x => ({ weekday: Number(x.weekday), period: Number(x.period), starts_at: x.starts_at, ends_at: x.ends_at, subject: x.subject, room: x.room || "" })));
  const [msg, setMsg] = useState(null), [busy, setBusy] = useState(false);
  const sb = useAsk(() => api.subjects(), [api.space], { enabled: canEdit });
  const change = (i, patch) => setRows(r => r.map((x, n) => n === i ? { ...x, ...patch } : x));
  const save = async () => {
    if (busy || !canEdit) return;
    setMsg(null);
    const seen = new Set();
    for (const r of rows) {
      const key = `${r.weekday}:${r.period}`;
      if (seen.has(key)) return setMsg({ ok: false, t: "Choose each period once per day." });
      seen.add(key);
      if (!r.subject || !r.starts_at || !r.ends_at || r.ends_at <= r.starts_at) return setMsg({ ok: false, t: "Choose a subject and an end time after the start time for every period." });
    }
    if (!rows.length && !window.confirm("Remove every timetable period for this class and section?")) return;
    setBusy(true);
    try { const r = await api.setTimetable({ class: klass, section, slots: rows }); setMsg({ ok: true, t: `Timetable saved (${r.periods} periods).` }); reload?.(); }
    catch (e) { setMsg({ ok: false, t: reason(e) }); }
    finally { setBusy(false); }
  };
  return <>
    {slots.length ? <ZList>{DAYN.slice(1).map((n, i) => { const day = slots.filter(x => x.weekday === i + 1); return day.length ? <ZRow key={n} icon={ZI.calendar} title={n} sub={day.map(x => `${x.period}: ${x.starts_at} ${x.subject_name}`).join(" · ")} /> : null; })}</ZList> : <ZCard><p>No timetable has been set for this section.</p></ZCard>}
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
    {msg && <ZNote kind={msg.ok ? "info" : "err"}>{msg.t}</ZNote>}
  </>;
}
export const INS003 = p => <Screen id="INS003" title="Timetable builder" ctx={p.ctx} back={p.back} go={p.go}>{api => <Timetable api={api} params={p.params} />}</Screen>;

// ---- STU007 Study notes (real: GET|POST /api/v8/school/notes + /notes/:code/withdraw; the section's own teachers publish, students read them on Today / Exam notes) ----
function Notes({ api }) {
  const cl = useAsk(() => scopedClasses(api), [api.space]);
  const [pick, setPick] = useState(null), [withdrawn, setWithdrawn] = useState(null), [busy, setBusy] = useState("");
  const flat = classSections(cl.data), cur = flat.some(x => x[0] === pick) ? pick : flat[0]?.[0] || null;
  const [klass, section] = cur ? cur.split("|") : [];
  const ns = useAsk(() => api.notes({ class: klass, section }), [api.space, cur], { enabled: Boolean(cur) });
  const subjects = useAsk(async () => {
    try { return (await api.subjects()).subjects || []; }
    catch (e) { if (e.status !== 403) throw e; return (await api.myClasses()).subjects?.filter(x => x.class === klass && x.section === section).map(x => ({ code: x.subject, name: x.subject })) || []; }
  }, [api.space, cur], { enabled: Boolean(cur) });
  const withdraw = async code => {
    if (busy) return; setBusy(code); setWithdrawn(null);
    try { await api.withdrawNote(code); setWithdrawn({ ok: true, t: "Your note was withdrawn." }); ns.reload(); }
    catch (e) { setWithdrawn({ ok: false, t: reason(e) }); }
    finally { setBusy(""); }
  };
  if (cl.loading) return <Rows st={cl}>{() => null}</Rows>;
  if (cl.err) return <ZNote kind="err" icon={ZI.alert}>{reason(cl.err)}</ZNote>;
  if (!flat.length) return <ZCard><p>No classes are available. Students read published notes on their Today screen.</p></ZCard>;
  return <><ZChips items={flat} value={cur} onChange={v => { setPick(v); setWithdrawn(null); }} scroll />
    {withdrawn && <ZNote kind={withdrawn.ok ? "info" : "err"}>{withdrawn.t}</ZNote>}
    <Rows st={ns}>{d => d.notes?.length ? <ZList>{d.notes.map(n => <ZRow key={n.code} icon={ZI.doc} title={n.title} sub={<>{n.body && <span style={{ display: "block", whiteSpace: "pre-wrap" }}>{n.body}</span>}{n.subject_name}{n.kind === "exam" ? " · exam prep" : ""}</>}
      right={<button type="button" className="zk-link" disabled={Boolean(busy)} onClick={() => withdraw(n.code)}>{busy === n.code ? "Withdrawing…" : "Withdraw"}</button>} />)}</ZList> : <ZCard><p>No notes published for this section.</p></ZCard>}</Rows>
    <NoteForm key={cur} api={api} klass={klass} section={section} subjects={subjects} onSaved={ns.reload} />
    <ZNote kind="info">Only the note's author can withdraw it. Only an assigned teacher can publish for this section.</ZNote>
  </>;
}
function NoteForm({ api, klass, section, subjects, onSaved }) {
  const [form, setForm] = useState({ subject: "", title: "", body: "", kind: "notes" });
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(null);
  const change = patch => setForm(f => ({ ...f, ...patch }));
  const save = async e => {
    e.preventDefault(); if (busy) return; setBusy(true); setMessage(null);
    try { await api.createNote({ ...form, class: klass, section, title: form.title.trim(), body: form.body.trim() }); setForm(f => ({ ...f, title: "", body: "" })); setMessage({ ok: true, t: "Notes published to the class." }); onSaved(); }
    catch (error) { setMessage({ ok: false, t: reason(error) }); }
    finally { setBusy(false); }
  };
  return <ZCard><form onSubmit={save} style={{ display: "grid", gap: 10 }}><b>Publish notes for {klass} {section}</b>
    {subjects.err && <ZNote kind="err">{reason(subjects.err)} <button type="button" className="zk-link" onClick={subjects.reload}>Retry subjects</button></ZNote>}
    <ZField label="Subject"><select className="zk-input" value={form.subject} disabled={busy || subjects.loading} onChange={e => change({ subject: e.target.value })}><option value="">Choose subject</option>{(subjects.data || []).map(x => <option key={x.code} value={x.code}>{x.name}</option>)}</select></ZField>
    <ZField label="Title"><ZInput value={form.title} maxLength={120} disabled={busy} onChange={e => change({ title: e.target.value })} /></ZField>
    <ZField label="Notes"><ZArea value={form.body} maxLength={4000} rows={5} disabled={busy} onChange={e => change({ body: e.target.value })} /></ZField>
    <ZField label="Type"><select className="zk-input" value={form.kind} disabled={busy} onChange={e => change({ kind: e.target.value })}><option value="notes">Study notes</option><option value="exam">Exam preparation</option></select></ZField>
    {message && <ZNote kind={message.ok ? "info" : "err"}>{message.t}</ZNote>}
    <ZBtn type="submit" disabled={busy || !form.subject || form.title.trim().length < 2 || !form.body.trim()}>{busy ? "Publishing…" : "Publish notes"}</ZBtn>
  </form></ZCard>;
}
export const STU007 = (p) => <Screen id="STU007" title="Study notes and exam prep" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Notes api={api} />}</Screen>;

export const INS008 = (p) => <Screen id="INS008" title="Reports" ctx={p.ctx} back={p.back} go={p.go}>{(api) => <Reports api={api} />}</Screen>;
function InstituteHome({ api, go, ctx, space }) {
  const overview = useAsk(() => api.overview(), [api.space]);
  return <><Rows st={overview}>{d => <ZCard><b>{d.year ? `Academic year ${d.year}` : "No active academic year"}</b><p>{d.students ?? 0} students · {d.sections ?? 0} sections · {d.staff ?? 0} staff</p></ZCard>}</Rows>
    <ZList>{[["CA09", "Academic setup", "Years, classes, sections and teacher assignments"], ["SC01", "Students", "Roster, invitations and guardian links"], ["CA05", "Admissions", "Record and review applications"], ["SC02", "Attendance", "Class attendance records"], ["EDU016", "Homework", "Assignments and submissions"], ["SC03", "Results", "Enter, review, approve and publish"], ["SC04", "Notices", "Draft and publish to permitted audiences"]].map(([id, title, sub]) => <ZRow key={id} icon={ZI.cap} title={title} sub={sub} chev onClick={() => go(id)} />)}
      <ZRow icon={ZI.doc} title="Audit activity" sub="Read-only school change history" chev onClick={() => ctx.openZen?.("home", "ORG017", { space })} />
    </ZList></>;
}
export const EDU001 = p => <Screen id="EDU001" title="Institute" ctx={p.ctx} back={p.back} go={p.go}>{(api, space) => <InstituteHome api={api} go={p.go} ctx={p.ctx} space={space} />}</Screen>;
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
