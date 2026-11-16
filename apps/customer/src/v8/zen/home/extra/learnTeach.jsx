// Zen V2 — Learn teacher tools: TCH004 Course builder, TCH005 Lesson editor, TCH006 Quiz builder, TCH007 Batch & schedule, TCH012 Doubts inbox.
// Connected to /api/v8/learn/teach/* (backend/learn-teach-v8.cjs on the existing V8 Learn module). Only approved Teachers can use them; the server decides and its refusal is shown in words.
// Courses are free-only here (price changes and paid courses wait for payment rules); nothing here publishes beyond the existing course publish switch, and no payment or payout is touched.
import { useEffect, useRef, useState } from "react";
import { ZI, ZBtn, ZCard, ZChips, ZField, ZInput, ZArea, ZList, ZNote, ZPill, ZRow, ZSection } from "../../ZenKit.jsx";
import { Page, Head, signedIn } from "../homeShared.jsx";

import { moduleSessionReady } from "../../sessionRequest.mjs";

const T = "/api/v8/learn/teach";
const say = (e) => (e && e.message) || "That didn't work. Please try again.";
const Foot = () => <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>New Zen V2 proposal — awaiting final visual acceptance.</p>;
const Link = ({ onClick, children, disabled }) => <button disabled={disabled} type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={onClick}>{children}</button>;
const post = (ctx, path, body) => ctx.api(path, { method: "POST", body: body || {} });
function useGet(ctx, path, on = true) {
  const [st, setSt] = useState({ status: on ? "loading" : "idle", data: null, code: null }); const [n, setN] = useState(0);
  useEffect(() => { if (!on || !path) return undefined; let live = true; setSt((s) => ({ ...s, status: "loading" }));
    ctx.api(path).then((d) => live && moduleSessionReady(ctx) && setSt({ status: "ready", data: d, code: null }), (e) => live && moduleSessionReady(ctx) && setSt({ status: "error", data: null, code: e?.code || e?.status, msg: say(e) }));
    return () => { live = false; }; }, [ctx, path, on, n]);
  return [st, () => setN((x) => x + 1)];
}
// Signed-in gate + teacher-role message. children(ctx) renders only when signed in.
function Shell({ id, title, ctx, back, children }) {
  const user = signedIn(ctx);
  return <Page id={id} bare><Head title={title} onBack={back} pill={<ZPill>Proposal</ZPill>} />
    {!user ? <ZCard><p>Sign in to use teacher tools.</p><ZBtn onClick={() => ctx.requireLogin()}>Sign in</ZBtn></ZCard> : children}
    <Foot /></Page>;
}
function Load({ st, retry, children }) {
  if (st.status === "loading") return <ZCard><p>Loading…</p></ZCard>;
  if (st.status === "error") return <ZNote kind="err" icon={ZI.alert}><span>{st.code === "TEACHER_ROLE_REQUIRED" ? "Apply as a Teacher first. HOWDI approves each teacher." : st.msg}{" "}<Link onClick={retry}>Try again</Link></span></ZNote>;
  return st.status === "ready" ? children(st.data) : null;
}
function Msg({ m }) { return m ? <ZNote kind={m.ok ? "info" : "err"} icon={m.ok ? undefined : ZI.alert}><span>{m.t}</span></ZNote> : null; }
// run an action, show the server's words, then reload
function useAct(ctx, after) {
  const [m, setM] = useState(null), [busy, setBusy] = useState(false);
  const lock = useRef(false), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const current = () => live.current && moduleSessionReady(ctx);
  const run = async (path, body, okText) => {
    if (lock.current || !current()) return null;
    lock.current = true; setBusy(true); setM(null);
    try {
      const r = await post(ctx, path, body);
      if (!current()) return null;
      setM({ ok: true, t: okText || "Done." }); after && after(r); return r;
    } catch (e) {
      if (current()) setM({ ok: false, t: e?.sent ? "The result is unconfirmed. Check your saved records before retrying." : say(e) });
      return null;
    } finally { lock.current = false; if (current()) setBusy(false); }
  };
  return [run, m, busy];
}
function CoursePick({ ctx, value, onChange, children }) {
  const [st, retry] = useGet(ctx, T);
  return <Load st={st} retry={retry}>{(d) => d.items.length ? <>
    <ZChips items={d.items.map((c) => [c.public_key, c.title])} value={value} onChange={onChange} scroll />{value && children(value, d)}</> : <ZCard><p>You have no courses yet. Create one in Course builder first.</p></ZCard>}</Load>;
}

// ------------------------------------------------------------ TCH004 Course builder
function Builder({ ctx }) {
  const [st, retry] = useGet(ctx, T); const [pick, setPick] = useState(null); const [form, setForm] = useState({ title: "", category: "", level: "beginner", first: "", body: "" }); const [run, m, busy] = useAct(ctx, () => { retry(); });
  return <Load st={st} retry={retry}>{(d) => <>
    {d.items.length ? <ZSection title="Your courses"><ZList>{d.items.map((c) => <ZRow key={c.public_key} icon={ZI.book} title={c.title} sub={`${c.status === "published" ? "Published" : "Draft"} · ${c.completed ?? 0} completed`} chev onClick={() => setPick(c.public_key)} />)}</ZList></ZSection> : <ZCard><p>No courses yet.</p></ZCard>}
    {pick && <Edit key={pick} ctx={ctx} code={pick} cats={d.categories} levels={d.levels} reload={retry} close={() => setPick(null)} />}
    <ZSection title="New free course"><ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={async (e) => { e.preventDefault(); const r = await run(T + "/courses", { title: form.title, category: form.category || d.categories[0], level: form.level, price: 0, lessons: [{ title: form.first, body: form.body, minutes: 5 }] }, "Course created as a draft."); if (r) setForm({ title: "", category: "", level: "beginner", first: "", body: "" }); }}>
      <ZField label="Course title"><ZInput disabled={busy} value={form.title} maxLength={120} onChange={(e) => setForm({ ...form, title: e.target.value })} /></ZField>
      <ZField label="Category"><select disabled={busy} className="zk-input" value={form.category || d.categories[0]} onChange={(e) => setForm({ ...form, category: e.target.value })}>{d.categories.map((c) => <option key={c}>{c}</option>)}</select></ZField>
      <ZField label="Level"><select disabled={busy} className="zk-input" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>{d.levels.map((c) => <option key={c}>{c}</option>)}</select></ZField>
      <ZField label="First lesson title"><ZInput disabled={busy} value={form.first} maxLength={120} onChange={(e) => setForm({ ...form, first: e.target.value })} /></ZField>
      <ZField label="First lesson text"><ZArea disabled={busy} value={form.body} maxLength={8000} onChange={(e) => setForm({ ...form, body: e.target.value })} /></ZField>
      <ZBtn type="submit" disabled={busy || !form.title.trim() || !form.first.trim() || !form.body.trim()}>Create draft</ZBtn></form></ZCard></ZSection>
    <Msg m={m} /><ZNote kind="info"><span>Courses are free for now. Prices and paid courses wait for payment rules. Publishing is the existing publish switch on each course.</span></ZNote></>}</Load>;
}
function Edit({ ctx, code, cats, levels, reload, close }) {
  const [st, retry] = useGet(ctx, `${T}/courses/${code}/outline`); const [f, setF] = useState(null); const [run, m, busy] = useAct(ctx, () => { retry(); reload(); });
  useEffect(() => { if (st.data && !f) { const c = st.data.course; setF({ title: c.title, tagline: c.tagline, description: c.description, category: c.category, level: c.level, language: c.language || "English" }); } }, [st, f]);
  return <Load st={st} retry={retry}>{(d) => f && <ZSection title={`Edit: ${d.course.title}`}><ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); run(`${T}/courses/${code}/edit`, f, "Course saved."); }}>
    <ZField label="Title"><ZInput disabled={busy} value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} /></ZField>
    <ZField label="One-line summary"><ZInput disabled={busy} value={f.tagline} maxLength={200} onChange={(e) => setF({ ...f, tagline: e.target.value })} /></ZField>
    <ZField label="Description"><ZArea disabled={busy} value={f.description} maxLength={2000} onChange={(e) => setF({ ...f, description: e.target.value })} /></ZField>
    <ZField label="Category"><select disabled={busy} className="zk-input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{cats.map((c) => <option key={c}>{c}</option>)}</select></ZField>
    <ZField label="Level"><select disabled={busy} className="zk-input" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}>{levels.map((c) => <option key={c}>{c}</option>)}</select></ZField>
    <ZField label="Language"><ZInput disabled={busy} value={f.language} maxLength={40} onChange={(e) => setF({ ...f, language: e.target.value })} /></ZField>
    <ZBtn type="submit" disabled={busy}>Save changes</ZBtn><ZBtn kind="sec" type="button" disabled={busy} onClick={() => run(`${T}/courses/${code}/${d.course.status === "published" ? "unpublish" : "publish"}`, {}, d.course.status === "published" ? "Course is now a draft." : "Course published to learners.")}>{d.course.status === "published" ? "Unpublish" : "Publish"}</ZBtn><ZBtn kind="sec" type="button" disabled={busy} onClick={close}>Close</ZBtn></form></ZCard><Msg m={m} />
    <ZList>{d.lessons.map((l) => <ZRow key={l.public_key} icon={ZI.doc} title={`${l.number}. ${l.title}`} sub={`${l.minutes} min`} />)}</ZList></ZSection>}</Load>;
}
export const TCH004 = ({ back, ctx }) => <Shell id="TCH004" title="Course builder" ctx={ctx} back={back}><Builder ctx={ctx} /></Shell>;

// ------------------------------------------------------------ TCH005 Lesson editor
function Lessons({ ctx }) {
  const [course, setCourse] = useState(null);
  return <CoursePick ctx={ctx} value={course} onChange={setCourse}>{(c) => <LessonBody key={c} ctx={ctx} course={c} />}</CoursePick>;
}
function LessonBody({ ctx, course }) {
  const [st, retry] = useGet(ctx, `${T}/courses/${course}/outline`); const [run, m, busy] = useAct(ctx, retry); const [sel, setSel] = useState(null); const [nl, setNl] = useState({ title: "", body: "", minutes: "5" });
  return <Load st={st} retry={retry}>{(d) => { const codes = d.lessons.map((l) => l.public_key); const move = (i, dir) => { const o = [...codes]; const j = i + dir; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; run(`${T}/courses/${course}/lessons/order`, { order: o }, "Order saved."); };
    return <>
      <ZList>{d.lessons.map((l, i) => <ZRow key={l.public_key} icon={ZI.doc} title={`${l.number}. ${l.title}`} sub={`${l.minutes} min${l.preview ? " · free preview" : ""}`} right={<span><Link disabled={busy} onClick={() => move(i, -1)}>Up</Link><Link disabled={busy} onClick={() => move(i, 1)}>Down</Link><Link disabled={busy} onClick={() => setSel(l.public_key)}>Edit</Link><Link disabled={busy} onClick={() => run(`${T}/lessons/${l.public_key}/remove`, {}, "Lesson removed.")}>Remove</Link></span>} />)}</ZList>
      {sel && <LessonForm key={sel} ctx={ctx} lsn={sel} done={() => { setSel(null); retry(); }} />}
      <ZSection title="Add a lesson"><ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={async (e) => { e.preventDefault(); const r = await run(`${T}/courses/${course}/lessons`, { title: nl.title, body: nl.body, minutes: Number(nl.minutes) }, "Lesson added."); if (r) setNl({ title: "", body: "", minutes: "5" }); }}>
        <ZField label="Title"><ZInput disabled={busy} value={nl.title} maxLength={120} onChange={(e) => setNl({ ...nl, title: e.target.value })} /></ZField><ZField label="Lesson text"><ZArea disabled={busy} value={nl.body} maxLength={8000} onChange={(e) => setNl({ ...nl, body: e.target.value })} /></ZField>
        <ZField label="Minutes"><ZInput disabled={busy} type="number" min="1" max="240" value={nl.minutes} onChange={(e) => setNl({ ...nl, minutes: e.target.value })} /></ZField><ZBtn type="submit" disabled={busy || !nl.title.trim() || !nl.body.trim()}>Add lesson</ZBtn></form></ZCard></ZSection><Msg m={m} /></>; }}</Load>;
}
function LessonForm({ ctx, lsn, done }) {
  const [st, retry] = useGet(ctx, `/api/v8/learn/lessons/${lsn}`); const [f, setF] = useState(null); const [run, m, busy] = useAct(ctx, done);
  useEffect(() => { if (st.data && !f) { const l = st.data.lesson; setF({ title: l.title, body: l.body || "", minutes: String(l.minutes || 5), tip: l.tip || "", practice: l.practice || "" }); } }, [st, f]);
  if (!f) return <Load st={st} retry={retry}>{() => <ZCard><p>Loading…</p></ZCard>}</Load>;
  return <ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); run(`${T}/lessons/${lsn}/edit`, { title: f.title, body: f.body, minutes: Number(f.minutes), tip: f.tip, practice: f.practice }, "Lesson saved."); }}>
    <ZField label="Title"><ZInput disabled={busy} value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} /></ZField><ZField label="Lesson text"><ZArea disabled={busy} value={f.body} maxLength={8000} onChange={(e) => setF({ ...f, body: e.target.value })} /></ZField>
    <ZField label="Minutes"><ZInput disabled={busy} type="number" min="1" max="240" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></ZField><ZField label="Tip (optional)"><ZInput disabled={busy} value={f.tip} maxLength={300} onChange={(e) => setF({ ...f, tip: e.target.value })} /></ZField>
    <ZField label="Practice task (optional)"><ZInput disabled={busy} value={f.practice} maxLength={600} onChange={(e) => setF({ ...f, practice: e.target.value })} /></ZField><ZBtn type="submit" disabled={busy}>Save lesson</ZBtn><Msg m={m} /></form></ZCard>;
}
export const TCH005 = ({ back, ctx }) => <Shell id="TCH005" title="Lesson editor" ctx={ctx} back={back}><Lessons ctx={ctx} /></Shell>;

// ------------------------------------------------------------ TCH006 Quiz builder
function Quizzes({ ctx }) {
  const [course, setCourse] = useState(null);
  return <CoursePick ctx={ctx} value={course} onChange={setCourse}>{(c) => <QuizList key={c} ctx={ctx} course={c} />}</CoursePick>;
}
function QuizList({ ctx, course }) {
  const [st, retry] = useGet(ctx, `${T}/courses/${course}/quizzes`); const [sel, setSel] = useState(null); const [title, setTitle] = useState(""); const [pass, setPass] = useState("60"); const [run, m, busy] = useAct(ctx, retry);
  return <Load st={st} retry={retry}>{(d) => <>
    {d.quizzes.length ? <ZList>{d.quizzes.map((z) => <ZRow key={z.public_key} icon={ZI.doc} title={z.title} sub={`${z.status === "ready" ? "Ready for learners" : "Draft"} · ${z.questions} questions · pass ${z.pass_percent}%`} chev onClick={() => setSel(z.public_key)} />)}</ZList> : <ZCard><p>No quizzes yet.</p></ZCard>}
    {sel && <QuizEdit key={sel} ctx={ctx} qz={sel} reload={retry} />}
    <ZSection title="New quiz"><ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={async (e) => { e.preventDefault(); const r = await run(`${T}/courses/${course}/quizzes`, { title, pass_percent: Number(pass) }, "Quiz created as a draft."); if (r) { setTitle(""); setSel(r.quiz.public_key); } }}>
      <ZField label="Quiz title"><ZInput disabled={busy} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></ZField><ZField label="Pass mark (%)"><ZInput disabled={busy} type="number" min="1" max="100" value={pass} onChange={(e) => setPass(e.target.value)} /></ZField><ZBtn type="submit" disabled={busy || !title.trim()}>Create quiz</ZBtn></form></ZCard></ZSection><Msg m={m} /></>}</Load>;
}
function QuizEdit({ ctx, qz, reload }) {
  const [st, retry] = useGet(ctx, `${T}/quizzes/${qz}`); const [run, m, busy] = useAct(ctx, () => { retry(); reload(); }); const blank = { prompt: "", a: "", b: "", c: "", correct: "0" }; const [q, setQ] = useState(blank);
  return <Load st={st} retry={retry}>{(d) => { const z = d.quiz; const draft = z.status === "draft";
    return <ZSection title={z.title}><ZList>{z.questions.map((x) => <ZRow key={x.position} icon={ZI.doc} title={`${x.position}. ${x.prompt}`} sub={x.options.map((o, i) => (i === x.correct ? `✔ ${o}` : o)).join(" · ")} right={draft ? <Link disabled={busy} onClick={() => run(`${T}/quizzes/${qz}/questions/remove`, { position: x.position }, "Question removed.")}>Remove</Link> : null} />)}</ZList>
      {draft ? <ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={async (e) => { e.preventDefault(); const options = [q.a, q.b, q.c].map((s) => s.trim()).filter(Boolean); const r = await run(`${T}/quizzes/${qz}/questions`, { prompt: q.prompt, options, correct: Number(q.correct) }, "Question added."); if (r) setQ(blank); }}>
        <ZField label="Question"><ZInput disabled={busy} value={q.prompt} maxLength={400} onChange={(e) => setQ({ ...q, prompt: e.target.value })} /></ZField>
        {["a", "b", "c"].map((k, i) => <ZField key={k} label={`Option ${i + 1}${k === "c" ? " (optional)" : ""}`}><ZInput disabled={busy} value={q[k]} maxLength={120} onChange={(e) => setQ({ ...q, [k]: e.target.value })} /></ZField>)}
        <ZField label="Correct option"><select disabled={busy} className="zk-input" value={q.correct} onChange={(e) => setQ({ ...q, correct: e.target.value })}><option value="0">Option 1</option><option value="1">Option 2</option><option value="2">Option 3</option></select></ZField>
        <ZBtn type="submit" disabled={busy || !q.prompt.trim() || !q.a.trim() || !q.b.trim()}>Add question</ZBtn></form></ZCard> : null}
      <ZBtn kind="sec" disabled={busy} onClick={() => run(`${T}/quizzes/${qz}/${draft ? "ready" : "draft"}`, {}, draft ? "Quiz is ready: enrolled learners can take it." : "Quiz is back to draft.")}>{draft ? "Mark ready for learners" : "Back to draft to edit"}</ZBtn><Msg m={m} /></ZSection>; }}</Load>;
}
export const TCH006 = ({ back, ctx }) => <Shell id="TCH006" title="Quiz builder" ctx={ctx} back={back}><Quizzes ctx={ctx} /></Shell>;

// ------------------------------------------------------------ TCH007 Batch & schedule
const DAYN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function Batches({ ctx }) {
  const [st, retry] = useGet(ctx, T + "/batches"); const [crs] = useGet(ctx, T); const [sel, setSel] = useState(null); const [run, m, busy] = useAct(ctx, retry);
  const [f, setF] = useState({ course: "", title: "", capacity: "10", days: [], start_date: "", end_date: "", start_time: "18:00", minutes: "60" });
  const NEXT = { draft: [["open", "Open for learners"], ["cancelled", "Cancel"]], open: [["paused", "Pause"], ["completed", "Mark completed"], ["cancelled", "Cancel"]], paused: [["open", "Reopen"], ["completed", "Mark completed"], ["cancelled", "Cancel"]], completed: [], cancelled: [] };
  const courses = crs.data?.items || [];
  return <Load st={st} retry={retry}>{(d) => <>
    {d.batches.length ? <ZList>{d.batches.map((b) => <ZRow key={b.public_key} icon={ZI.users} title={`${b.title} · ${b.course.title}`} sub={`${b.status} · ${b.days.map((x) => DAYN[x]).join(", ")} ${b.start_time} · ${b.minutes} min · from ${b.start_date} · ${b.enrolled}/${b.capacity}${b.waitlisted ? ` (+${b.waitlisted} waiting)` : ""}`}
      right={<span><Link onClick={() => setSel(sel === b.public_key ? null : b.public_key)}>Learners</Link>{NEXT[b.status].map(([to, l]) => <Link key={to} disabled={busy} onClick={() => run(`${T}/batches/${b.public_key}/status`, { to }, "Batch updated.")}>{l}</Link>)}</span>} />)}</ZList> : <ZCard><p>No batches yet.</p></ZCard>}
    {sel && <Members ctx={ctx} code={sel} />}
    <ZSection title="Schedule a batch"><ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={async (e) => { e.preventDefault(); const r = await run(T + "/batches", { course: f.course || courses[0]?.public_key, title: f.title, capacity: Number(f.capacity), days: f.days, start_date: f.start_date, end_date: f.end_date || undefined, start_time: f.start_time, minutes: Number(f.minutes) }, "Batch created as a draft."); if (r) setF({ ...f, title: "" }); }}>
      <ZField label="Course"><select disabled={busy} className="zk-input" value={f.course || courses[0]?.public_key || ""} onChange={(e) => setF({ ...f, course: e.target.value })}>{courses.map((c) => <option key={c.public_key} value={c.public_key}>{c.title}</option>)}</select></ZField>
      <ZField label="Batch name"><ZInput disabled={busy} value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} /></ZField>
      <ZField label="Seats (2 to 100)"><ZInput disabled={busy} type="number" min="2" max="100" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} /></ZField>
      <ZField label="Days"><div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{DAYN.map((n, i) => <label key={n}><input type="checkbox" disabled={busy} checked={f.days.includes(i)} onChange={() => setF({ ...f, days: f.days.includes(i) ? f.days.filter((x) => x !== i) : [...f.days, i] })} /> {n}</label>)}</div></ZField>
      <ZField label="Starts on"><ZInput disabled={busy} type="date" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></ZField><ZField label="Ends on (optional)"><ZInput disabled={busy} type="date" value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} /></ZField>
      <ZField label="Start time (India)"><ZInput disabled={busy} type="time" value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} /></ZField><ZField label="Class length (minutes)"><ZInput disabled={busy} type="number" min="15" max="240" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></ZField>
      <ZBtn type="submit" disabled={busy || !f.title.trim() || !f.days.length || !f.start_date || !courses.length}>Create batch</ZBtn></form></ZCard></ZSection><Msg m={m} />
    <ZNote kind="info"><span>A batch opens only for a published course. Learners already enrolled in the course can join; extra learners wait in line. No fee is taken.</span></ZNote></>}</Load>;
}
function Members({ ctx, code }) {
  const [st, retry] = useGet(ctx, `${T}/batches/${code}`);
  return <Load st={st} retry={retry}>{(d) => d.batch.members.length ? <ZList>{d.batch.members.map((m, i) => <ZRow key={i} icon={ZI.users} title={m.learner?.display_name || "Learner"} sub={`${m.status}${m.learner?.public_username ? " · @" + m.learner.public_username : ""}`} />)}</ZList> : <ZCard><p>No learners have joined this batch yet.</p></ZCard>}</Load>;
}
export const TCH007 = ({ back, ctx }) => <Shell id="TCH007" title="Batch & schedule" ctx={ctx} back={back}><Batches ctx={ctx} /></Shell>;

// ------------------------------------------------------------ TCH012 Doubts inbox
function Doubts({ ctx }) {
  const [tab, setTab] = useState("open"); const [st, retry] = useGet(ctx, `${T}/doubts?status=${tab}`); const [sel, setSel] = useState(null);
  return <><ZChips items={[["open", "Waiting"], ["answered", "Answered"], ["closed", "Closed"]]} value={tab} onChange={(t) => { setTab(t); setSel(null); }} />
    <Load st={st} retry={retry}>{(d) => d.doubts.length ? <ZList>{d.doubts.map((x) => <ZRow key={x.public_key} icon={ZI.users} title={x.question} sub={`${x.learner?.display_name || "Learner"} · ${x.course.title}${x.lesson ? " · " + x.lesson : ""}`} chev onClick={() => setSel(x.public_key)} />)}</ZList> : <ZCard><p>{tab === "open" ? "No doubts are waiting for you." : "Nothing here."}</p></ZCard>}</Load>
    {sel && <Thread key={sel} ctx={ctx} code={sel} reload={retry} />}</>;
}
function Thread({ ctx, code, reload }) {
  const [st, retry] = useGet(ctx, `${T}/doubts/${code}`); const [txt, setTxt] = useState(""); const [run, m, busy] = useAct(ctx, () => { retry(); reload(); });
  return <Load st={st} retry={retry}>{(d) => <ZSection title="Conversation"><ZCard><p><b>Learner:</b> {d.doubt.question}</p>{d.doubt.thread.map((t, i) => <p key={i}><b>{t.from === "teacher" ? "You" : "Learner"}:</b> {t.body}</p>)}</ZCard>
    {d.doubt.status !== "closed" && <ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={async (e) => { e.preventDefault(); const r = await run(`${T}/doubts/${code}/reply`, { body: txt }, "Reply sent."); if (r) setTxt(""); }}><ZField label="Your reply"><ZArea disabled={busy} value={txt} maxLength={2000} onChange={(e) => setTxt(e.target.value)} /></ZField><ZBtn type="submit" disabled={busy || !txt.trim()}>Send reply</ZBtn><ZBtn kind="sec" type="button" disabled={busy} onClick={() => run(`${T}/doubts/${code}/close`, {}, "Closed.")}>Close this doubt</ZBtn></form></ZCard>}<Msg m={m} /></ZSection>}</Load>;
}
export const TCH012 = ({ back, ctx }) => <Shell id="TCH012" title="Doubts inbox" ctx={ctx} back={back}><Doubts ctx={ctx} /></Shell>;

// ------------------------------------------------------------ TCHWK1 Learner work (practice evidence review)
const WS = { SUBMITTED: "Waiting", UNDER_REVIEW: "Waiting", CHANGES_REQUIRED: "Changes asked", APPROVED: "Approved", REJECTED: "Declined" };
function WorkItem({ ctx, w, reload }) {
  const [fb, setFb] = useState(""); const [score, setScore] = useState(""); const [url, setUrl] = useState(""); const [run, m, busy] = useAct(ctx, reload);
  const active = useRef(true), download = useRef(null), fileUrl = useRef("");
  const [opening, setOpening] = useState(false), [mime, setMime] = useState("");
  useEffect(() => {
    active.current = true;
    const clear = () => { download.current?.abort(); download.current = null; if (fileUrl.current) URL.revokeObjectURL(fileUrl.current); fileUrl.current = ""; };
    const timer = setInterval(() => { if (!moduleSessionReady(ctx)) { clear(); if (active.current) { setUrl(""); setOpening(false); } } }, 100);
    return () => { active.current = false; clearInterval(timer); clear(); };
  }, [ctx]);
  const open = async () => {
    if (!active.current || !moduleSessionReady(ctx) || download.current) return;
    const ctl = new AbortController(); download.current = ctl; setOpening(true);
    const current = () => active.current && download.current === ctl && !ctl.signal.aborted && moduleSessionReady(ctx);
    try {
      // The authority check precedes reading LIVE headers, with no await before dispatch.
      if (!current()) return;
      const r = await fetch(`${ctx.apiBase || ""}${T}/work/file?ref=${encodeURIComponent(w.ref)}`, { headers: ctx.headers(), signal: ctl.signal });
      if (!current()) return;
      if (!r.ok) throw new Error("Unavailable");
      const blob = await r.blob();
      if (!current()) return;
      if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(blob.type) || !blob.size || blob.size > 4 * 1024 * 1024) throw new Error("Invalid evidence file");
      if (fileUrl.current) URL.revokeObjectURL(fileUrl.current);
      fileUrl.current = URL.createObjectURL(blob); setMime(blob.type); setUrl(fileUrl.current);
    } catch { if (current()) setUrl("err"); }
    finally { if (download.current === ctl) { download.current = null; if (active.current) setOpening(false); } }
  };
  const decide = (decision) => run(`${T}/work/review`, { ref: w.ref, decision, feedback: fb.trim(), score: score === "" ? null : Number(score) }, decision === "APPROVED" ? "Approved. It now counts toward the learner's Skill Passport." : "Sent to the learner.");
  return <ZCard><b>{w.lesson.title}</b> <ZPill>{WS[w.status] || w.status}</ZPill>
    <p className="zl-muted">{w.learner?.display_name || "Learner"}</p>{w.note && <p>{w.note}</p>}
    {w.has_file && (url === "err" ? <><p>Couldn't open the file.</p><ZBtn kind="sec" disabled={opening} onClick={open}>Try file again</ZBtn></> : url ? (mime === "application/pdf" ? <a href={url} target="_blank" rel="noreferrer noopener">Open PDF</a> : <img src={url} alt="Learner's work" style={{ maxWidth: "100%", borderRadius: 12 }} />) : <ZBtn kind="sec" disabled={opening} onClick={open}>{opening ? "Opening…" : "Open "} {w.file_name || "file"}</ZBtn>)}
    <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
      <ZField label="Feedback to the learner"><ZArea disabled={busy} rows={3} value={fb} maxLength={800} onChange={(e) => setFb(e.target.value)} /></ZField>
      <ZField label="Score (0–100, optional)"><ZInput disabled={busy} inputMode="numeric" value={score} onChange={(e) => setScore(e.target.value.replace(/\D/g, "").slice(0, 3))} /></ZField>
      <Msg m={m} />
      <ZBtn disabled={busy} onClick={() => decide("APPROVED")}>Approve</ZBtn>
      <ZBtn kind="sec" disabled={busy || fb.trim().length < 3} onClick={() => decide("CHANGES_REQUIRED")}>Ask for changes</ZBtn>
      <ZBtn kind="sec" disabled={busy || fb.trim().length < 3} onClick={() => decide("REJECTED")}>Decline</ZBtn></div></ZCard>;
}
function LearnerWork({ ctx }) {
  const [c, setC] = useState("");
  return <CoursePick ctx={ctx} value={c} onChange={setC}>{(code) => <WorkList key={code} ctx={ctx} code={code} />}</CoursePick>;
}
function WorkList({ ctx, code }) {
  const [st, retry] = useGet(ctx, `${T}/courses/${code}/work`);
  return <Load st={st} retry={retry}>{(d) => d.work.length ? d.work.map((w) => <WorkItem key={w.ref} ctx={ctx} w={w} reload={retry} />) : <ZCard><p>No learner work yet.</p></ZCard>}</Load>;
}
export const TCHWK1 = ({ back, ctx }) => <Shell id="TCHWK1" title="Learner work" ctx={ctx} back={back}><LearnerWork ctx={ctx} /></Shell>;
export const TEACH = { TCH004, TCH005, TCH006, TCH007, TCH012, TCHWK1 };
