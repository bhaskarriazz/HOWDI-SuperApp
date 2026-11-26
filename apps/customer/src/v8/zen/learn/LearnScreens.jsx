import ContentReport from "../ContentReport.jsx";
import { moduleSessionReady } from "../sessionRequest.mjs";
// Learn screens L01–L08 (real data from /api/v8/learn/*; passport is built from the learner's own courses/certificates).
import { useEffect, useRef, useState } from "react";
import { ZI, ZSection, ZCard, ZRow, ZList, ZChips, ZPill, ZPreview, ZPreviewBanner, ZBtn, ZLink, ZHero, ZProgress, ZNote, ZCheck, ZArea, ZAvatar, ZSheet, ZInput } from "../ZenKit.jsx";
import { materialsOf, teacherHandle, questionBody, sendErrorText, sendQuestion, MAX_Q } from "./askTeacher.mjs";
import { passportView } from "./passport.mjs";
import { courseResume } from "./courseResume.mjs";
import { passportFile, certificateFile, shareLearningFile, downloadLearningFile } from "./learningShare.mjs";
import { S, useLoad, Loading, Empty, ErrBox, SignIn, day, who, NOT_LIVE, Missing, writeMessage } from "./shared.jsx";

const needsAuth = (r, ctx) => !ctx.user || r.status === 401;

// ---- L01 Learn home ----------------------------------------------------------------------------------------------------------------------
export function L01({ go, ctx, say }) {
  const [cat, setCat] = useState("");
  const [query, setQuery] = useState("");
  const me = useLoad(() => (ctx.user ? ctx.api("/api/v8/learn/me") : { active: [], completed: [] }), [ctx.user]);
  const cur = me.data?.active?.[0];
  const det = useLoad(() => (cur ? ctx.api(`/api/v8/learn/courses/${cur.public_key}`) : null), [cur?.public_key]);
  const cs = useLoad(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim().slice(0, 60));
    if (cat) params.set("category", cat);
    const search = params.toString();
    return ctx.api(`/api/v8/learn/courses${search ? `?${search}` : ""}`);
  }, [cat, query]);
  const course = det.data?.course; const lessons = course ? course.modules.flatMap((m) => m.lessons) : [];
  const nextIdx = course ? lessons.findIndex((l) => l.public_key === course.next_lesson) : -1; const next = nextIdx >= 0 ? lessons[nextIdx] : null;
  const free = (cs.data?.items || []).filter((c) => c.free);
  return (
    <S id="L01" kicker="LEARN & EARN" title="Learn free. Make at home.">
      {me.loading ? <Loading rows={1} /> : cur ? <>
        <ZCard onClick={() => go("L04", { code: cur.public_key })} aria-label={`Continue ${cur.title}`}>
          <span className="zl-cont"><span className="zk-ric tile">{ZI.book}</span><span className="zk-rt"><small className="k">CONTINUE</small><b>{cur.title}</b><ZProgress pct={cur.progress} /></span><em>{cur.progress}% · {cur.lessons} lessons</em><span className="zk-rch">{ZI.chev}</span></span>
        </ZCard>
        {next && <ZHero kick="TODAY'S NEXT STEP" title={next.title} sub={`From Lesson ${nextIdx + 1} · ${next.minutes} min`} action="Start" onAction={() => go("L03", { code: next.public_key })} />}
      </> : me.err && !needsAuth(me, ctx) ? <ErrBox r={me} onRetry={me.reload} /> : !ctx.user ? <ZHero kick="START HERE" title="Pick a free course and learn at your pace" sub="Sign in to save your progress" action="Sign in" onAction={() => ctx.requireLogin?.()} />
        : <ZHero kick="START HERE" title="Pick your first course" sub="Free, short, practical lessons" action="Browse" onAction={() => document.querySelector('[data-testid="L01"] .zk-chips')?.scrollIntoView({ behavior: "smooth" })} />}
      <ZCard><label className="zl-muted" htmlFor="learn-course-search">Find a course</label><ZInput id="learn-course-search" type="search" value={query} maxLength={60} onChange={(e) => setQuery(e.target.value)} placeholder="Search by course title" /></ZCard>
      {cs.data?.categories?.length > 0 && <ZChips items={[["", "All"], ...cs.data.categories.map((c) => [c, c])]} value={cat} onChange={setCat} />}
      <ZSection title="Free courses" action="Find my learning path" onAction={() => go("L02")}>
        {cs.loading && !cs.data ? <Loading rows={2} /> : cs.err ? <ErrBox r={cs} onRetry={cs.reload} /> : !free.length ? <Empty icon={ZI.book} title="No free courses here yet" text={cat ? "Try another category." : "Teachers are adding courses. Check back soon."} />
          : <ZList>{free.map((c) => <ZRow key={c.public_key} icon={c.category?.toLowerCase().includes("tailor") ? ZI.tool : ZI.book} title={c.title} sub={`${who(c)} · ${c.level} · ${c.lessons} lessons`} right={<ZPill>Free</ZPill>} onClick={() => go("L04", { code: c.public_key })} />)}</ZList>}
      </ZSection>
      <ZSection title="More from Learn">
        <ZList>
          <ZRow icon={ZI.book} title="Teacher workspace" sub="Courses, learner work and questions" chev onClick={() => go("LNT01")} />
          <ZRow icon={ZI.award} title="Skill Passport" sub="Your skills and certificates" chev onClick={() => go("L06")} />
          <ZRow icon={ZI.play} title="Live class" sub="Ask questions live" right={<ZPreview />} chev onClick={() => go("L09")} />
          <ZRow icon={ZI.cap} title="Campus & school" sub="Timetable, attendance, school console" right={<ZPreview />} chev onClick={() => go("CAHUB")} />
        </ZList>
      </ZSection>
    </S>
  );
}

// ---- L02 Find my learning path -----------------------------------------------------------------------------------------------------------
export function L02({ go, back, ctx, say }) {
  const owner = String(ctx.user?.public_username || "").trim().toLowerCase();
  const key = owner ? `howdi.learn.path-choice.v1:${owner}` : null;
  const saved = () => { try { return key ? JSON.parse(localStorage.getItem(key) || "null") : null; } catch { return null; } };
  const initial = saved();
  const [goal, setGoal] = useState(initial?.goal === "hobby" ? "hobby" : "home");
  const [time, setTime] = useState(["15", "30", "60"].includes(initial?.time) ? initial.time : "30");
  const [lang, setLang] = useState(["te", "hi", "en"].includes(initial?.lang) ? initial.lang : "te");
  const courses = useLoad(() => ctx.api("/api/v8/learn/courses"), [ctx]);
  const languages = { te: "Telugu", hi: "Hindi", en: "English" };
  const priorities = goal === "home" ? ["Business & Selling", "Crochet & Handmade", "Tailoring & Textiles", "Cooking", "Digital skills"] : ["Crochet & Handmade", "Tailoring & Textiles", "Cooking", "Languages", "Wellness"];
  const matches = (courses.data?.items || []).filter(c => c.free && String(c.language || "").toLowerCase() === languages[lang].toLowerCase())
    .sort((a, b) => {
      const rank = c => { const i = priorities.indexOf(c.category); return (i < 0 ? priorities.length : i) * 2 + (c.level === "beginner" ? 0 : 1); };
      return rank(a) - rank(b);
    }).slice(0, 4);
  const start = (course) => {
    if (!moduleSessionReady(ctx)) return;
    if (key) { try { localStorage.setItem(key, JSON.stringify({ goal, time, lang })); } catch { say("The course will open, but this browser could not save your choices."); } }
    go("L04", { code: course.public_key });
  };
  const Q = ({ n, label, items, value, onChange }) => <div className="zl-q"><b>{n} · {label}</b><ZChips items={items} value={value} onChange={onChange} /></div>;
  return (
    <S id="L02" title="Find my learning path" onBack={back}>
      <ZCard>
        <Q n="1" label="What is your goal?" items={[["home", "Earn from home"], ["hobby", "A new hobby"]]} value={goal} onChange={setGoal} />
        <Q n="2" label="How much time do you have?" items={[["15", "15 min"], ["30", "30 min a day"], ["60", "1 hour"]]} value={time} onChange={setTime} />
        <Q n="3" label="Which language?" items={[["te", "Telugu"], ["hi", "Hindi"], ["en", "English"]]} value={lang} onChange={setLang} />
      </ZCard>
      <ZSection title="Your Skill Journey">
        <p className="zl-muted">Free catalogue courses matched to your language and preferred categories. Plan for {time} minutes a day; this is not an adaptive curriculum.</p>
        {courses.loading ? <Loading rows={2} /> : courses.err ? <ErrBox r={courses} onRetry={courses.reload} /> : !matches.length ? <Empty icon={ZI.book} title={`No free ${languages[lang]} courses yet`} text="Choose another language to see available courses." /> :
          <ZCard><ol className="zl-jn">{matches.map((course, i) => <li key={course.public_key}><i>{i + 1}</i><span><b>{course.title}</b><small>{course.category} · {course.level} · {course.lessons} lessons</small><ZLink onClick={() => start(course)}>Open course</ZLink></span><em>{course.minutes > 0 ? `About ${Math.ceil(course.minutes / Number(time))} days` : "At your pace"}</em></li>)}</ol></ZCard>}
      </ZSection>
      <ZNote kind="info">{key ? "Your choices are saved for this account on this device when you open a course. They are not synced to your account on other devices." : "These choices stay on this screen. Sign in with your HOWDI account to save them on this device."} Course enrolment and progress are saved by HOWDI when you join.</ZNote>
      <ZBtn disabled={!matches.length || courses.loading} onClick={() => matches[0] && start(matches[0])}>Start path</ZBtn>
    </S>
  );
}

// ---- L03 Lesson --------------------------------------------------------------------------------------------------------------------------
export function L03({ go, back, replace, ctx, say, params, prevId }) {
  const code = params.code; const [checks, setChecks] = useState({});
  useEffect(() => { setChecks({}); }, [code]); // R3-B: a new lesson starts with its own (empty) step checks
  const toCourse = (cc) => (prevId === "L04" ? back() : replace("L04", { code: cc })); // R3-B R10: no L04↔L03 loop
  const [busy, setBusy] = useState(false); const [play, setPlay] = useState(false);
  const [ask, setAsk] = useState(null); // null | { text, state: "idle"|"sending"|"sent"|"error", err }
  const r = useLoad(() => (code ? ctx.api(`/api/v8/learn/lessons/${code}`) : null), [code]);
  const l = r.data?.lesson; const cc = useLoad(() => (l ? ctx.api(`/api/v8/learn/courses/${l.course.public_key}`) : null), [l?.course?.public_key]);
  if (!code) return <Missing id="L03" back={back} what="Lesson" />;
  const teacher = cc.data?.course ? who(cc.data.course).replace(/^@/, "") : "your teacher";
  const handle = teacherHandle(cc.data?.course);
  const sendAsk = async () => {
    const body = questionBody(ask.text, l, cc.data?.course); if (!body || ask.state === "sending") return;
    setAsk((a) => ({ ...a, state: "sending" }));
    try { await sendQuestion(ctx.api, handle, body); setAsk((a) => ({ ...a, state: "sent" })); }
    catch (e) { setAsk((a) => ({ ...a, state: "error", err: sendErrorText(e) })); }
  };
  const steps = l ? String(l.body || "").split(/\n+/).map((t) => t.trim()).filter(Boolean) : [];
  const finish = async () => {
    if (!l.can_complete) { toCourse(l.course.public_key); return; }
    setBusy(true);
    try {
      let out = { completed: false }; if (!l.done) out = await ctx.api(`/api/v8/learn/lessons/${code}/complete`, { method: "POST" });
      if (out.completed) { replace("R12", { code: l.course.public_key, certificate: out.certificate || null }); return; } // approved R12 "Well done" (certificate from the server, if the course issues one)
      if (l.next) replace("L03", { code: l.next }); else toCourse(l.course.public_key);
    } catch (e) { say(writeMessage(e, { signedIn: !!ctx.user })); } finally { setBusy(false); }
  };
  return (
    <S id="L03" title={l ? `Lesson ${l.number} · ${l.title}` : "Lesson"} sub={l ? `${l.number} of ${l.of} · ${l.minutes} min` : undefined} onBack={back}>
      {r.loading ? <Loading rows={3} /> : r.err ? (needsAuth(r, ctx) && !ctx.user ? <SignIn ctx={ctx} /> : <ErrBox r={r} onRetry={r.reload} />) : <>
        {l.media ? (/youtu/.test(l.media) ? <a className="zl-video" href={l.media} target="_blank" rel="noreferrer noopener"><span className="pl">{ZI.play}</span><span className="cap"><span>Watch the video</span></span></a>
          : play ? <div className="zl-video"><video src={l.media} controls autoPlay playsInline onError={() => go("R11", { code, reason: "The video stopped loading." })} /></div> : <button type="button" className="zl-video" aria-label="Play video" onClick={() => setPlay(true)}><span className="pl">{ZI.play}</span><span className="cap"><span>{l.title}</span><span>{l.minutes}:00</span></span></button>) : <button type="button" className="zl-video" aria-label="Play video (preview)" onClick={() => say("Preview — no video for this lesson yet")}><span className="pl">{ZI.play}</span><span className="cap"><span>[Video — {l.title}]</span><span>{l.minutes}:00</span></span></button>}
        <ZCard pad={false} className="zl-steps"><h2>Steps</h2>
          {steps.map((s, i) => <div key={i} className="zl-step"><ZCheck checked={!!checks[i] || l.done} onChange={(v) => setChecks((c) => ({ ...c, [i]: v }))}>{s}</ZCheck></div>)}
        </ZCard>
        {l.tip && <ZNote kind="info" icon={ZI.spark}><b>Tip:</b> {l.tip}</ZNote>}
        {l.practice && <ZCard><b>Practice</b><p className="zl-muted" style={{ marginTop: 4 }}>{l.practice}</p><ZLink onClick={() => go("L05", { lesson: code, course: l.course.public_key, title: l.title, teacher })}>Show your work</ZLink></ZCard>}
        {materialsOf(cc.data?.course).length > 0 && <ZCard pad={false} className="zl-steps" data-testid="L03-materials"><h2>Materials</h2>
          {materialsOf(cc.data?.course).map((m) => <div key={m} className="zl-mat"><span>{m}</span></div>)}
        </ZCard>}
        {!l.can_complete && <ZNote kind="lock">Free preview. Join the course to track progress and earn the certificate.</ZNote>}
        <div className="zl-two2"><ZBtn kind="sec" data-testid="L03-ask" onClick={() => { if (!ctx.user) return ctx.requireLogin?.(); if (!handle) return go("LNX01", { code: l.course.public_key, tab: "doubts" }); setAsk({ text: "", state: "idle" }); }}>Ask {teacher}</ZBtn><ZBtn disabled={busy} onClick={finish}>{l.can_complete ? "I tried it — next" : "Join to continue"}</ZBtn></div>
      </>}
      {ask && (
        <ZSheet title={`Ask ${teacher}`} sub="Sent as a message in Connect. Only you and the teacher can read it." onClose={() => ask.state !== "sending" && setAsk(null)}>
          <div className="zv-sheetbody" data-testid="L03-ask-sheet">
            {ask.state === "sent" ? <><ZNote icon={ZI.check}>Sent to @{handle}. Their reply will show up in your Connect messages.</ZNote><ZBtn onClick={() => ctx.openArea("connect", "messages")}>Open messages</ZBtn><ZBtn kind="sec" onClick={() => setAsk(null)}>Done</ZBtn></>
              : <><ZArea rows={4} maxLength={MAX_Q} aria-label="Your question" value={ask.text} onChange={(e) => setAsk((a) => ({ ...a, text: e.target.value, state: a.state === "error" ? "idle" : a.state }))} placeholder="What would you like to ask?" />
                {ask.state === "error" && <ZNote kind="err" icon={ZI.alert}>{ask.err}</ZNote>}
                <ZBtn onClick={sendAsk} disabled={!ask.text.trim() || ask.state === "sending"}>{ask.state === "sending" ? "Sending…" : "Send"}</ZBtn></>}
          </div>
        </ZSheet>)}
    </S>
  );
}

// ---- L04 Course --------------------------------------------------------------------------------------------------------------------------
export function L04({ go, back, ctx, say, params }) {
  const code = params.code; const [all, setAll] = useState(false); const [busy, setBusy] = useState(false);
  const r = useLoad(() => (code ? ctx.api(`/api/v8/learn/courses/${code}`) : null), [code]);
  if (!code) return <Missing id="L04" back={back} what="Course" />;
  const c = r.data?.course; const lessons = c ? c.modules.flatMap((m) => m.lessons) : []; const shown = all ? lessons : lessons.slice(0, 6);
  const resume = courseResume(c, lessons);
  const join = async () => { if (!ctx.user) { ctx.requireLogin?.(); return; } if (!c.free) { say("Paid enrolment needs the configured test-payment service and a confirmed course entitlement. You can still join free courses."); return; }
    setBusy(true); try { await ctx.api(`/api/v8/learn/courses/${code}/enroll`, { method: "POST", body: { idem_key: (crypto.randomUUID?.() || String(Date.now())) } }); say("You've joined the course"); r.reload(); } catch (e) { say(writeMessage(e, { signedIn: !!ctx.user })); } finally { setBusy(false); } };
  return (
    <S id="L04" title={c?.title || "Course"} onBack={back}>
      {r.loading ? <Loading rows={3} /> : r.err ? <ErrBox r={r} onRetry={r.reload} /> : <>
        <ZCard>
          <ZRow avatar={<ZAvatar name={who(c).replace("@", "")} size={40} />} title={`with ${who(c).replace("@", "")}`} sub={`${c.category} · ${c.language}`} right={`${c.learners} learner${c.learners === 1 ? "" : "s"}`} />
          {c.outcomes?.length > 0 && <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--z-line)" }}><p className="zl-muted" style={{ marginBottom: 8 }}>You'll make</p><div className="zk-chips">{c.outcomes.slice(0, 4).map((o) => <span key={o} className="zk-pill" style={{ padding: "8px 14px", fontSize: 13 }}>{o}</span>)}</div></div>}
        </ZCard>
        <ZCard pad={false}><div style={{ padding: "14px 14px 4px", display: "flex", justifyContent: "space-between" }}><b>Lessons</b>{c.enrolled && <span className="zl-muted">{c.done_count} of {c.lessons} done</span>}</div>
          {shown.map((l, i) => { const now = resume?.kind === "lesson" && l.public_key === resume.key; return (
            <button key={l.public_key} type="button" disabled={l.locked} className="zk-row" style={now ? { background: "var(--z-soft)", margin: "0 6px", width: "calc(100% - 12px)", borderRadius: 12, borderBottom: 0 } : { borderBottom: 0 }} onClick={() => go("L03", { code: l.public_key })}>
              <span style={{ width: 22, display: "grid", color: "var(--z-cobalt)" }}>{l.done ? ZI.check : now ? ZI.play : l.locked ? ZI.lock : <i className="zk-dot" style={{ width: 20, height: 20 }} />}</span>
              <span className="zk-rt"><b style={{ fontWeight: 600, color: l.done ? "var(--z-muted)" : undefined }}>{i + 1} · {l.title}</b></span><span className="zk-rr" style={{ fontWeight: now ? 800 : 500, color: now ? "var(--z-cobalt)" : "var(--z-muted)" }}>{now ? "Now" : `${l.minutes} min`}</span></button>); })}
          {!all && lessons.length > 6 && <button type="button" className="zk-link" style={{ padding: "8px 14px 14px" }} onClick={() => setAll(true)}>+{lessons.length - 6} more</button>}
        </ZCard>
        <ContentReport ctx={ctx} entityType="COURSE" entityId={code} label="course" />
        {c.free && <ZNote kind="shield">Free forever — no fees, no lock-in, selling is your choice</ZNote>}
        {c.enrolled && !c.is_mine && <ZRow icon={ZI.book} title="Practice, batches and doubts" sub="Quizzes, join a batch, ask your teacher" chev onClick={() => go("LNX01", { code })} className="zk-card" />}
        {c.enrolled && <ZRow icon={ZI.doc} title="Enrollment confirmation" sub="Official course enrollment confirmation PDF" chev onClick={async () => {
          try {
            const url = `${ctx.apiBase || ""}/api/v8/learn/courses/${encodeURIComponent(code)}/enrollment-confirmation.pdf`;
            const res = await fetch(url, { cache: "no-store", credentials: "include", headers: ctx.headers ? ctx.headers() : {} });
            if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.message || "Enrollment confirmation PDF unavailable"); }
            const blob = await res.blob();
            const href = URL.createObjectURL(blob);
            const a = document.createElement("a"); a.href = href; a.download = `HOWDI-Enrollment-${code}.pdf`; a.click();
            setTimeout(() => URL.revokeObjectURL(href), 15000);
          } catch (e) { say(e.message || "Failed to download enrollment confirmation"); }
        }} className="zk-card" />}
        {c.certificate ? <ZRow icon={ZI.award} title={`Certificate ${c.certificate.code}`} sub="Course completed" chev onClick={() => go("L08", { code: c.certificate.code })} className="zk-card" />
          : c.enrolled ? (resume?.kind === "lesson" ? <ZBtn onClick={() => go("L03", { code: resume.key })}>{resume.label}</ZBtn>
            : resume?.kind === "completion" ? <ZBtn onClick={() => go("R12", { code, certificate: null })}>View course completion</ZBtn>
              : <ZNote kind="info">No lesson is available to continue yet.</ZNote>)
            : c.is_mine ? <ZNote kind="info">This is your course.</ZNote>
              : c.free ? <ZBtn disabled={busy} onClick={join}>Join free</ZBtn>
                : <><ZBtn disabled={busy} onClick={join}>Paid course · preview only</ZBtn><ZNote kind="lock">Listed price ₹{Number(c.price).toLocaleString("en-IN")}. Paid enrolment is unavailable while payment is disabled; access appears only after the service confirms an active course entitlement.</ZNote></>}
      </>}
    </S>
  );
}

// ---- L05 Show your work (real: POST /api/v8/learn/courses/{CRS}/work; the teacher reviews, nothing is verified automatically) --------------
const MAXB = 3 * 1024 * 1024;
const readUrl = (f, signal) => new Promise((ok, no) => {
  const reader = new FileReader();
  const aborted = () => { reader.abort(); no(new DOMException("Reading cancelled", "AbortError")); };
  const done = (fn, value) => { signal.removeEventListener("abort", aborted); fn(value); };
  reader.onload = () => done(ok, reader.result);
  reader.onerror = () => done(no, reader.error || new Error("Unable to read this file."));
  reader.onabort = () => done(no, new DOMException("Reading cancelled", "AbortError"));
  if (signal.aborted) return aborted();
  signal.addEventListener("abort", aborted, { once: true });
  reader.readAsDataURL(f);
});
const WSTATE = { SUBMITTED: "Sent — waiting for your teacher", UNDER_REVIEW: "Your teacher is looking at it", CHANGES_REQUIRED: "Your teacher asked for changes", APPROVED: "Approved by your teacher", REJECTED: "Not accepted" };
export function L05({ back, say, params, ctx }) {
  const course = params.course || params.code; const t = params.teacher || "your teacher";
  const r = useLoad(() => (ctx.user && course ? ctx.api(`/api/v8/learn/courses/${course}/work`) : null), [ctx.user, course]);
  const tasks = r.data?.tasks || []; const [pick, setPick] = useState(params.lesson || ""); const task = tasks.find((x) => x.lesson.public_key === pick) || tasks[0];
  const scope = `${course}:${task?.lesson.public_key || ""}`;
  const [draft, setDraft] = useState({ scope: "", file: null, note: "" });
  const file = draft.scope === scope ? draft.file : null; const note = draft.scope === scope ? draft.note : "";
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const active = useRef(true), pending = useRef(null), currentScope = useRef(scope); currentScope.current = scope;
  useEffect(() => { active.current = true; return () => { active.current = false; pending.current?.abort(); pending.current = null; }; }, []);
  const updateDraft = (patch) => setDraft((d) => ({ ...(d.scope === scope ? d : { scope, file: null, note: "" }), ...patch }));
  const chooseTask = (lesson) => {
    if (pending.current || lesson === task?.lesson.public_key) return;
    setPick(lesson); setDraft({ scope: `${course}:${lesson}`, file: null, note: "" }); setErr("");
  };
  const add = (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f || pending.current) return; if (f.size > MAXB) { setErr("Choose a file under 3 MB."); return; } setErr(""); updateDraft({ file: f }); };
  const send = async () => {
    if (pending.current || !task?.lesson_done || task.submission?.status === "APPROVED" || (!file && note.trim().length < 3) || !moduleSessionReady(ctx)) return;
    const ctl = new AbortController(); pending.current = ctl;
    const current = () => active.current && pending.current === ctl && !ctl.signal.aborted && currentScope.current === scope && moduleSessionReady(ctx);
    setBusy(true); setErr("");
    try {
      const body = { lesson: task.lesson.public_key, note: note.trim() };
      if (file) body.file = { name: file.name, dataUrl: await readUrl(file, ctl.signal) };
      // FileReader may finish after navigation or an account/session change. Never dispatch that retained draft.
      if (!current()) return;
      await ctx.api(`/api/v8/learn/courses/${course}/work`, { method: "POST", body });
      if (!current()) return;
      setDraft({ scope, file: null, note: "" }); say("Sent to " + t + ". They decide if it counts."); r.reload();
    } catch (e) { if (current()) setErr(writeMessage(e, { signedIn: !!ctx.user })); }
    finally { if (pending.current === ctl) { pending.current = null; if (active.current) setBusy(false); } }
  };
  const sub = task?.submission; const locked = sub?.status === "APPROVED";
  return (
    <S id="L05" title="Show your work" onBack={back}>
      {!ctx.user ? <SignIn ctx={ctx} /> : !course ? <Empty icon={ZI.photo} title="Open this from a lesson" text="Pick the lesson you practised, then choose Show your work." /> : r.loading ? <Loading rows={3} /> : r.err ? <ErrBox r={r} onRetry={r.reload} /> : !task ? <Empty icon={ZI.photo} title="No practice tasks" text="This course has no practice task to share yet." /> : <>
        {tasks.length > 1 && <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }} aria-label="Practice lesson"><ZChips value={task.lesson.public_key} onChange={chooseTask} items={tasks.map((x) => [x.lesson.public_key, x.lesson.title])} /></fieldset>}
        <ZCard><b>{task.lesson.title}</b><p className="zl-muted" style={{ marginTop: 4 }}>{task.task}</p></ZCard>
        {sub && <ZNote kind={sub.status === "APPROVED" ? "ok" : sub.status === "CHANGES_REQUIRED" || sub.status === "REJECTED" ? "warn" : "info"}><b>{WSTATE[sub.status] || sub.status}</b>{sub.feedback ? <span> — {sub.feedback}</span> : null}{sub.status === "APPROVED" && sub.score != null ? <span> · Score {sub.score}</span> : null}</ZNote>}
        {!task.lesson_done ? <ZNote kind="info">Finish this lesson first, then you can share your work.</ZNote> : locked ? null : <>
          <label className="zl-ph add">{ZI.camera}<span>{file ? file.name : "Add a photo or PDF"}</span><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" aria-label="Add photo or PDF" disabled={busy} onChange={add} /></label>
          <label className="zk-field"><span className="zl-muted" style={{ fontWeight: 600 }}>Note to {t}</span><ZArea rows={4} value={note} maxLength={1000} disabled={busy} onChange={(e) => updateDraft({ note: e.target.value })} placeholder="How did it go?" /></label>
          {err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}
          <ZBtn disabled={busy || (!file && note.trim().length < 3)} onClick={send}>{busy ? "Sending…" : sub ? "Send again" : `Send to ${t}`}</ZBtn></>}
        <p className="zl-muted rowf" style={{ gap: 8 }}>{ZI.lock} Only {t} sees your photo and note. Sending doesn't add it to your Skill Passport — your teacher decides.</p>
      </>}
    </S>
  );
}

// ---- L06 Skill Passport (built from the learner's real courses/certificates) -------------------------------------------------------------
export function L06({ go, back, home, ctx, say }) {
  const [sharing, setSharing] = useState(false); const [shareBusy, setShareBusy] = useState(false); const [shareError, setShareError] = useState("");
  const r = useLoad(() => (ctx.user ? ctx.api("/api/v8/learn/me") : null), [ctx.user]); const cr = useLoad(() => (ctx.user ? ctx.api("/api/v8/learn/certificates") : null), [ctx.user]); const u = ctx.user || {};
  const name = u.display_name || u.name || u.public_username || "Learner";
  const V = passportView(r.data, cr.data); const reload = () => { r.reload?.(); cr.reload?.(); };
  return (
    <S id="L06" title="Skill Passport" onBack={back}>
      {!ctx.user ? <SignIn ctx={ctx} /> : r.loading || cr.loading ? <Loading rows={3} /> : r.err || cr.err ? <ErrBox r={r.err ? r : cr} onRetry={reload} /> : <>
        <ZCard><ZRow avatar={<ZAvatar name={name} size={40} />} title={name} sub={u.public_username ? `@${u.public_username} · Learning on HOWDI` : "Learning on HOWDI"} right={u.verified ? <ZPill>Verified</ZPill> : null} tile={false} /></ZCard>
        <ZSection title="Skills earned">
          {V.empty ? <Empty icon={ZI.award} title="No skills yet" text="Finish a course and its skill appears here." action="Browse courses" onAction={home} />
            : <div className="zl-sk-scroll">{V.skills.map((c) => <div key={c.number} className="zl-sk"><span className="c">{ZI.check}</span><b>{c.course}</b><small>Earned</small></div>)}
              {V.inProgress.map((c) => <div key={c.public_key} className="zl-sk"><span className="c p">{ZI.clock}</span><b>{c.title}</b><ZProgress pct={c.progress} /><small>In progress</small></div>)}</div>}
        </ZSection>
        <ZSection title="Certificates">
          {!V.certificates.length ? <ZCard><p className="zl-muted">No certificates yet — finish every lesson in a course to earn one.</p></ZCard>
            : <ZList>{V.certificates.map((c) => <ZRow key={c.number} icon={ZI.award} title={c.course} sub={`No. ${c.number}${c.status === "valid" ? "" : " · Revoked"}`} chev onClick={() => go("L08", { code: c.number })} />)}</ZList>}
        </ZSection>
        <ZTealLink onClick={() => go("L07")} />
        <ZBtn icon={ZI.share} onClick={() => { setShareError(""); setSharing(true); }}>Share passport</ZBtn>
        {sharing && <ZSheet title="Share your Skill Passport" onClose={() => !shareBusy && setSharing(false)}>
          <ZNote kind="info">This file includes your display name, public username, valid certificates and course progress shown above. Only the recipient you choose receives the copy. No public link or verification page is created.</ZNote>
          {shareError && <ZNote kind="err">{shareError}</ZNote>}
          <ZBtn disabled={shareBusy} onClick={async () => { if (!moduleSessionReady(ctx) || shareBusy) return; setShareBusy(true); setShareError(""); try { const message = await shareLearningFile(passportFile(u, V), "HOWDI Skill Passport"); if (moduleSessionReady(ctx)) { say(message); setSharing(false); } } catch (error) { if (error.name !== "AbortError" && moduleSessionReady(ctx)) setShareError(error.message || "Unable to share. Download a copy instead."); } finally { setShareBusy(false); } }}>Choose where to share</ZBtn>
          <ZBtn kind="sec" disabled={shareBusy} onClick={async () => {
            if (!moduleSessionReady(ctx)) return;
            try {
              const url = `${ctx.apiBase || ""}/api/v8/me/skills/verified/passport.pdf`;
              const res = await fetch(url, { cache: "no-store", credentials: "include", headers: ctx.headers ? ctx.headers() : {} });
              if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.message || "Skill Passport PDF unavailable"); }
              const blob = await res.blob();
              const href = URL.createObjectURL(blob);
              const a = document.createElement("a"); a.href = href; a.download = "HOWDI-Skill-Passport.pdf"; a.click();
              setTimeout(() => URL.revokeObjectURL(href), 15000);
            } catch (e) {
              if (moduleSessionReady(ctx)) downloadLearningFile(passportFile(u, V));
            }
          }}>Download private copy (PDF)</ZBtn>
          <ZBtn kind="ghost" disabled={shareBusy} onClick={() => setSharing(false)}>Cancel</ZBtn>
        </ZSheet>}
      </>}
    </S>
  );
}
const ZTealLink = ({ onClick }) => <button type="button" className="zk-teal" style={{ background: "var(--z-soft)", color: "var(--z-ink)" }} onClick={onClick}><span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}><b style={{ fontSize: 15, flex: "none" }}>Want to earn from your skill?</b><span style={{ color: "var(--z-cobalt)", fontWeight: 800, fontSize: 13 }}>Only if you want</span></span>{ZI.chev}</button>;

// ---- L07 Ready to sell? ------------------------------------------------------------------------------------------------------------------
export function L07({ go, back, home, ctx, say }) {
  return (
    <S id="L07" title="Ready to sell?" onBack={back}>
      <div><h2 style={{ fontSize: 18, fontWeight: 800 }}>Only if you want</h2><p className="zl-muted" style={{ fontSize: 14, marginTop: 4 }}>Your skill is yours. Pick a way to earn from it, or none at all.</p></div>
      <ZList>
        <ZRow icon={ZI.store} title="Sell with HOWDI" sub="Help with design, pricing and photos" chev onClick={() => ctx.openArea("shop")} />
        <ZRow icon={ZI.edit} title="Take custom orders" sub="Make to order, at your own pace" chev onClick={() => ctx.openArea("work")} />
        <ZRow icon={ZI.book} title="Teach others" sub="Share what you know" chev onClick={() => go("LNT01", { from: "L07", tab: "courses" })} />
      </ZList>
      <ZSection title="Nearby"><div className="rowf"><ZPreview /><small className="zl-muted">Sample events — real listings aren't connected yet</small></div>
        <ZList>
          <ZRow icon={ZI.pin} title="Makers fair (sample)" sub="Sunday stall · near you" right={<button type="button" className="zl-rbtn" onClick={() => say(NOT_LIVE)}>Details</button>} />
          <ZRow icon={ZI.calendar} title="Craft bazaar (sample)" sub="Saturday · open stalls" right={<button type="button" className="zl-rbtn" onClick={() => say(NOT_LIVE)}>Details</button>} />
        </ZList></ZSection>
      <ZNote kind="shield"><span style={{ display: "flex", justifyContent: "space-between", gap: 10, width: "100%" }}><span>You can learn forever without selling.</span><button type="button" className="zk-link" onClick={home}>Keep learning</button></span></ZNote>
    </S>
  );
}

// ---- L08 Certificate ---------------------------------------------------------------------------------------------------------------------
export function L08({ back, ctx, say, params }) {
  const [sharing, setSharing] = useState(false); const [shareBusy, setShareBusy] = useState(false); const [shareError, setShareError] = useState("");
  const me = useLoad(() => (!params.code && ctx.user ? ctx.api("/api/v8/learn/certificates") : null), [params.code, ctx.user]);
  const code = params.code || me.data?.certificates?.find((c) => c.status === "valid")?.number;
  const r = useLoad(() => (code ? ctx.api(`/api/v8/learn/certificates/${code}`) : null), [code]); const c = r.data?.certificate;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  // A private, printable copy built only from the learner's own certificate record (nothing is uploaded or shared). Revoked certificates cannot be downloaded.
  const download = async () => {
    if (!c || c.status !== "valid" || !moduleSessionReady(ctx)) return;
    try {
      const url = `${ctx.apiBase || ""}/api/v8/learn/certificates/${encodeURIComponent(c.number)}/pdf`;
      const res = await fetch(url, { cache: "no-store", credentials: "include", headers: ctx.headers ? ctx.headers() : {} });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Unable to download certificate PDF");
      }
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = `howdi-certificate-${c.number}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 15000);
    } catch {
      const who = c.learner?.display_name || (c.learner ? `@${c.learner.public_username}` : "a HOWDI learner");
      const html = `<!doctype html><meta charset="utf-8"><title>Certificate ${esc(c.number)}</title><style>body{font:16px Georgia,serif;margin:0;padding:40px;background:#fff;color:#222}.c{max-width:720px;margin:auto;border:6px double #1a7f6b;padding:48px;text-align:center}h1{font-size:15px;letter-spacing:.2em;color:#1a7f6b}h2{font-size:30px;margin:24px 0}small{color:#666}</style><div class="c"><h1>HOWDI LEARN &amp; EARN</h1><small>Certificate of skill</small><h2>${esc(c.course)}</h2><p>Awarded to <b>${esc(who)}</b></p><p>Issued on ${esc(day(c.issued_at))}</p><p><small>Certificate no. ${esc(c.number)}</small></p></div>`;
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([html], { type: "text/html" })); a.download = `howdi-certificate-${c.number}.html`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    }
  };
  const share = () => { if (c?.status === "valid" && moduleSessionReady(ctx)) { setShareError(""); setSharing(true); } };
  return (
    <S id="L08" title="Certificate" onBack={back}>
      {!ctx.user ? <SignIn ctx={ctx} /> : me.loading || (code && r.loading) ? <Loading rows={2} /> : me.err || r.err ? <ErrBox r={me.err ? me : r} onRetry={() => { me.reload(); r.reload(); }} /> : !c ? <Empty icon={ZI.award} title="No certificate yet" text="Finish every lesson in a course to earn one." action="Back" onAction={back} /> : <>
        <div className="zl-cert"><div className="in">
          <div className="top"><div><small className="k">HOWDI LEARN & EARN</small><small>Certificate of skill</small></div><span className="zl-ring"><i>{ZI.check}</i></span></div>
          <h2>{c.course}</h2><p className="aw">Awarded to <b>{c.learner?.display_name || (c.learner ? `@${c.learner.public_username}` : "a HOWDI learner")}</b></p>
          <div className="meta"><dl><dt>Issued by</dt><dd>HOWDI Learn & Earn</dd><dt>Issued on</dt><dd>{day(c.issued_at)}</dd><dt>Certificate no.</dt><dd>{c.number}</dd></dl><span className="zl-qr" aria-hidden="true">{ZI.qr}</span></div>
        </div></div>
        {c.status === "valid" ? <p className="zl-muted rowf" style={{ gap: 8, fontSize: 13.5 }}>{ZI.shield}<span>Your certificate stays private unless you choose to export a copy. Public verification is switched off.</span></p> : <ZNote kind="err">This certificate has been revoked.</ZNote>}
        <div className="zl-two2"><ZBtn kind="sec" icon={ZI.download} disabled={c.status !== "valid"} onClick={download}>Download</ZBtn><ZBtn icon={ZI.share} disabled={c.status !== "valid"} onClick={share}>Share</ZBtn></div>
        {sharing && <ZSheet title="Share certificate copy" onClose={() => !shareBusy && setSharing(false)}>
          <ZNote kind="info">The copy contains your name, course, certificate number and issue date. Choose its recipient. No public verification page is created.</ZNote>
          {shareError && <ZNote kind="err">{shareError}</ZNote>}
          <ZBtn disabled={shareBusy} onClick={async () => { if (c.status !== "valid" || !moduleSessionReady(ctx) || shareBusy) return; setShareBusy(true); setShareError(""); try { const message = await shareLearningFile(certificateFile(c, day(c.issued_at)), `HOWDI certificate — ${c.course}`); if (moduleSessionReady(ctx)) { say(message); setSharing(false); } } catch (error) { if (error.name !== "AbortError" && moduleSessionReady(ctx)) setShareError(error.message || "Unable to share. Download a copy instead."); } finally { setShareBusy(false); } }}>Choose where to share</ZBtn>
          <ZBtn kind="sec" disabled={shareBusy} onClick={download}>Download printable copy</ZBtn>
          <ZBtn kind="ghost" disabled={shareBusy} onClick={() => setSharing(false)}>Cancel</ZBtn>
        </ZSheet>}
      </>}
    </S>
  );
}
