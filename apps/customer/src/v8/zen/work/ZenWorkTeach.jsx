// Zen V2 Workplace + Teach: WP01 Workplace home (Employee) · T01 Teach today · T02 Class · T03 Give feedback · T04 Teaching earnings.
// Real data (T01/T02/T04): GET /api/v8/learn/teach (my courses, learners, completed, earned) and GET /api/v8/learn/teach/courses/{CRS} (learners + progress).
// Preview-only: WP01 (no Workplace API), T01 today's schedule + grading queue, T02 assignment card, T03 feedback (no submissions/grading API), payout statement (HPay HOLD).
import { useState, useEffect } from "react";
import { ZCard, ZRow, ZList, ZPill, ZBtn, ZLink, ZNote, ZSection, ZPreview, ZPreviewBanner, ZPhoto, ZArea, ZProgress, ZAvatar, ZChips } from "../ZenKit.jsx";
import { Scr, useLoad, Skeleton, ErrorCard, EmptyCard, SignIn, ZI, rupee, first } from "./work-shared.jsx";

const TEACH = "/api/v8/learn/teach";
const teachLoad = (ctx) => ctx.api(TEACH).then((j) => j.items || []);
const NOT_TEACHER = (L) => L.status === "error" && (L.code === 403 || /teacher/i.test(L.error));
const teacherGate = (ctx, L, id, title, back, go) => {
  if (!ctx.user) return <Scr id={id} title={title} onBack={back}><SignIn ctx={ctx} what="Sign in to open your teacher workspace." /></Scr>;
  if (NOT_TEACHER(L)) return <Scr id={id} title={title} onBack={back}><EmptyCard title="Teach on HOWDI" action="Apply as a teacher" onAction={() => go("TA01", { kind: "teacher" })}>Apply as a Teacher. HOWDI checks your skill and experience first. Then you can teach here.</EmptyCard></Scr>;
  if (L.status === "loading") return <Scr id={id} title={title} onBack={back}><Skeleton h={120} /><Skeleton h={100} /></Scr>;
  if (L.status === "error") return <Scr id={id} title={title} onBack={back}><ErrorCard message={L.error} onRetry={L.reload} /></Scr>;
  return null;
};
const nm = (x) => x?.display_name || (x?.public_username ? `@${x.public_username}` : "Learner");
const darkPrev = { background: "transparent", border: "1px dashed #9DB4F5", color: "#C9D5F0", borderRadius: 999, padding: "2px 8px", fontSize: 11, fontWeight: 800 };

// ------------------------------------------------------------------------------------------------------------------------------------ WP01 (preview)
export function WP01({ go, ctx, say }) {
  const sayP = () => say("Preview — Workplace isn't connected yet");
  return (
    <Scr id="WP01" bare title="Workplace">
      <div className="zw-row2" style={{ paddingTop: 4 }}><span className="zk-pill" style={{ padding: "9px 14px", fontSize: 13, background: "var(--z-soft)" }}>{ZI.doc}Employee</span><ZLink onClick={() => (ctx.hasExit ? ctx.exit() : ctx.openZen ? ctx.openZen("home", "G07") : ctx.openArea?.("roles"))}>Switch role ⇄</ZLink></div>
      <ZPreviewBanner>Preview — Workplace isn't connected yet. Everything below is sample content, not your data.</ZPreviewBanner>
      <div><span className="zk-kick">PEOPLE TODAY · KAKATIYA WEAVES, WARANGAL</span><h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-.02em", lineHeight: 1.15 }}>Good morning, Divya</h1></div>
      <ZCard><div className="zw" style={{ gap: 12 }}>
        <div className="zw-row2"><div><span className="zk-kick" style={{ marginBottom: 2 }}>LEAVE BALANCE</span><div style={{ fontSize: 30, fontWeight: 800 }}>12 days</div><small style={{ color: "var(--z-muted)" }}>Casual 8 · Sick 4</small></div><ZBtn full={false} onClick={sayP}>Apply leave</ZBtn></div>
        <div className="rowf" style={{ borderTop: "1px solid var(--z-line)", paddingTop: 12 }}><span className="zw-avs"><ZAvatar name="RK" size={32} /><ZAvatar name="SM" size={32} /></span><div className="zk-rt"><b>Your team · 2 away today</b><small>Rahul on leave · Swathi working from home</small></div></div>
      </div></ZCard>
      <ZSection title="Internal gigs" action="See all" onAction={sayP}>
        <ZList><ZRow icon={ZI.camera} title="Catalogue photo shoot" sub="Design team · 2 days · Next week" chev onClick={sayP} /><ZRow icon={ZI.doc} title="Telugu product descriptions" sub="Online store · 4 hours a week" chev onClick={sayP} /></ZList>
      </ZSection>
      <div className="zw-dark" style={{ display: "block" }}><small className="k">RECOGNITION</small><b style={{ fontSize: 17, lineHeight: 1.35 }}>Ravi thanked you for the Dasara stock count: "Calm under pressure."</b></div>
      <ZList><ZRow icon={ZI.lock} title="Raise a concern" sub="Confidential · only HR sees it" chev onClick={sayP} /></ZList>
    </Scr>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ T01
export function T01({ go, ctx, say, params = {}, back, depth }) {
  // R3 T-N4 / R3-B R5: contextual Back when T01 was opened from another module with a return target (Learn L07 "Teach others",
  // My roles G07/G09); it returns to that exact screen. Entered directly (no return target) T01 keeps its approved root head.
  const fromL07 = depth === 1 && ctx.hasExit;
  useEffect(() => {
    const tab = params?.tab || "courses";
    if (ctx?.openZen) {
      ctx.openZen("learn", "LNT01", { ...params, tab });
    }
  }, [ctx, params]);
  const L = useLoad(() => teachLoad(ctx), [ctx.user?.id], { enabled: Boolean(ctx.user) });
  const gate = teacherGate(ctx, L, "T01", "Teacher workspace", fromL07 ? back : undefined, go); if (gate) return gate;
  const items = L.data; const earned = items.reduce((t, c) => t + Number(c.earned || 0), 0); const nameStr = first(ctx.user?.name || ctx.user?.display_name || ctx.user?.full_name);
  const today = new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });
  const P = (t) => () => say(`Preview — ${t} isn't connected yet`);
  return (
    <Scr id="T01" kicker="TEACHER WORKSPACE" title={nameStr ? `Today, ${nameStr}` : "Today"} rootBack={fromL07 ? back : undefined}>
      {/* A1 T01: "Today's classes" time-row list per the approved proof. Class timings have no API yet, so the slot times are
          synthetic and the section is labelled Preview; each row is a real course and still opens T02. */}
      <div className="zw-row2"><h2 className="zw-h" style={{ marginTop: 0 }}>Today's classes</h2><span className="rowf" style={{ gap: 8 }}><ZPreview /><small style={{ color: "var(--z-muted)" }}>{today}</small></span></div>
      {items.length ? <ZList>{items.map((c, i) => <ZRow key={c.public_key} icon={<span style={{ display: "flex", flexDirection: "column", alignItems: "center", lineHeight: 1.1 }}><b style={{ fontSize: 14 }}>{["11:00", "5:30", "7:00"][i % 3]}</b><small style={{ fontSize: 10.5, color: "var(--z-muted)" }}>{i % 3 ? "PM" : "AM"}</small></span>} title={c.title} sub={i % 2 ? "Live doubts class" : "Lesson 4 · The magic ring"} chev onClick={() => (ctx?.openZen ? ctx.openZen("learn", "LNT02", { code: c.public_key }) : go("T02", { course: c.public_key }))} />)}</ZList> : <EmptyCard title="No classes today" action="New lesson" onAction={P("creating lessons here")}>Class timings aren't tracked yet. Create a course to start teaching.</EmptyCard>}
      <div className="zw-dark"><div><small className="k">GRADING QUEUE <span style={darkPrev}>Preview</span></small><b>5 submissions to review</b><span className="s">Sample — grading isn't connected yet</span></div><button type="button" onClick={() => (ctx?.openZen ? ctx.openZen("learn", "LNT01", { tab: "work" }) : go("T03"))}>Review</button></div>
      <div className="zw-acts3">{[["New lesson", ZI.plus, "creating lessons here"], ["Go live", ZI.camera, "going live"], ["Message class", ZI.msg, "class messages"]].map(([l, ic, w]) => <button key={l} type="button" onClick={P(w)}><i>{ic}</i>{l}</button>)}</div>
      <button type="button" className="zk-teal" onClick={() => go("T04")}><span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}><b style={{ fontSize: 14, flex: "none" }}>Earned from courses</b><span>All time · teaching</span></span><b style={{ fontSize: 26, flex: "none" }}>{rupee(earned)}</b>{ZI.chev}</button>
    </Scr>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ T02
export function T02({ go, back, ctx, say, params = {} }) {
  const code = params?.course || params?.code;
  useEffect(() => {
    if (ctx?.openZen) {
      if (code) ctx.openZen("learn", "LNT02", { code });
      else ctx.openZen("learn", "LNT01", { tab: "courses" });
    }
  }, [code, ctx]);
  const [all, setAll] = useState(false);
  const L = useLoad(() => ctx.api(`${TEACH}/courses/${code}`), [code], { enabled: Boolean(code && ctx.user) });
  if (!code) return <Scr id="T02" title="Class" onBack={back}><EmptyCard title="No class selected" action="Back to Today" onAction={back}>Open a course from your teacher workspace.</EmptyCard></Scr>;
  const gate = teacherGate(ctx, L, "T02", "Class", back, go); if (gate) return gate;
  const { course: c, learners } = L.data; const shown = all ? learners : learners.slice(0, 4);
  return (
    <Scr id="T02" title={c.title} sub={`${learners.length} learner${learners.length === 1 ? "" : "s"} · ${c.lessons ?? 0} lessons · ${c.status === "published" ? "Published" : "Draft"}`} onBack={back}>
      <ZCard onClick={() => (ctx?.openZen ? ctx.openZen("learn", "LNT01", { tab: "work" }) : go("T03"))}><div className="zw" style={{ gap: 8 }}><div className="rowf"><span className="zk-ric tile">{ZI.doc}</span><div className="zk-rt"><b>Magic ring — due Friday</b><small>12/18 submitted</small></div><ZPreview /></div><ZProgress pct={67} /></div></ZCard>
      <ZSection title="Learners" action={learners.length > 4 ? (all ? "Show fewer" : `See all ${learners.length}`) : undefined} onAction={() => setAll(!all)}>
        {learners.length ? <ZList>{shown.map((x, i) => <div className="zw-lr" key={i}><ZAvatar name={nm(x.learner)} src={x.learner?.avatar_url} size={40} /><div className="zk-rt"><b>{nm(x.learner)}</b><small>{x.completed ? "Completed" : `${x.progress}% complete`}</small></div><ZProgress pct={x.completed ? 100 : x.progress} /></div>)}</ZList> : <EmptyCard title="No learners yet">{c.status === "published" ? "Learners appear here once they join." : "Publish this course so learners can join."}</EmptyCard>}
      </ZSection>
      <ZBtn icon={ZI.msg} onClick={() => say("Preview — class messages aren't connected yet")}>Message class</ZBtn>
    </Scr>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ T03 (preview)
export function T03({ back, say, ctx, params = {} }) {
  useEffect(() => {
    if (ctx?.openZen) {
      ctx.openZen("learn", "LNT01", { ...params, tab: "work" });
    }
  }, [ctx, params]);
  const [g, setG] = useState({ Tension: "Good", Shape: "Good", Finish: "Needs work" }); const [t, setT] = useState("Lovely tension! Tighten the last round before you pull the tail.");
  return (
    <Scr id="T03" title="Give feedback" onBack={back} right={<ZPreview />}>
      <ZPreviewBanner>Preview — learner submissions and feedback aren't connected yet. Sample content; nothing is sent.</ZPreviewBanner>
      <ZCard><div className="rowf" style={{ alignItems: "flex-start" }}><div style={{ width: 96, flex: "none" }}><ZPhoto label="Photo — Asha's rings" ratio="1/1" /></div><div className="zk-rt"><b style={{ fontSize: 17 }}>Asha</b><b style={{ fontSize: 14 }}>Magic ring · Lesson 4</b><small>Sent today, 9:40 am · 2 photos</small><small>"The third ring came out loose."</small></div></div></ZCard>
      <ZList>{Object.keys(g).map((k) => <div className="zw-gr" key={k}>{k}<span className="zw-seg2">{["Good", "Needs work"].map((o) => <button key={o} type="button" className={g[k] === o ? "on" : ""} aria-pressed={g[k] === o} onClick={() => setG({ ...g, [k]: o })}>{o}</button>)}</span></div>)}</ZList>
      <div className="zw-row2"><b style={{ color: "var(--z-muted)", fontSize: 13.5 }}>Feedback for Asha</b><button type="button" className="zk-btn sec" style={{ minHeight: 40, padding: "8px 14px", fontSize: 13 }} onClick={() => say("Preview — voice notes aren't connected yet")}>{ZI.mic}Voice note</button></div>
      <ZArea rows={3} value={t} onChange={(e) => setT(e.target.value)} aria-label="Feedback" />
      <ZBtn onClick={() => say("Preview — feedback isn't connected yet. Nothing was sent.")}>Send feedback</ZBtn>
    </Scr>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ T04
export function T04({ go, back, ctx, say }) {
  const L = useLoad(() => teachLoad(ctx), [ctx.user?.id], { enabled: Boolean(ctx.user) });
  const gate = teacherGate(ctx, L, "T04", "Teaching earnings", back, go); if (gate) return gate;
  const items = L.data; const total = items.reduce((t, c) => t + Number(c.earned || 0), 0);
  return (
    <Scr id="T04" title="Teaching earnings" onBack={back}>
      <div className="zk-teal" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6, padding: 18, borderRadius: 20 }}><small style={{ fontSize: 14, letterSpacing: 0 }}>Earned from your courses</small><b style={{ fontSize: 36, flex: "none" }}>{rupee(total)}</b><span>{total ? "Paid by learners through HPay course payments, across all your courses." : "Nothing paid yet — this grows as learners pay for your courses."}</span></div>
      {/* A6: honest breakdown — one row per real course with its lifetime HPay course payments (no stream split exists in the API). */}
      <ZSection title="Breakdown">
        {items.length ? <ZList>{items.map((c) => <ZRow key={c.public_key} icon={ZI.book} title={c.title} sub={`${c.learners ?? 0} learner${c.learners === 1 ? "" : "s"}${c.status === "published" ? "" : " · draft"}`} right={<b style={{ fontSize: 16 }}>{rupee(c.earned)}</b>} onClick={() => go("T02", { course: c.public_key })} />)}</ZList> : <EmptyCard title="No courses yet">Earnings appear here once learners pay for your courses.</EmptyCard>}
      </ZSection>
      <ZBtn onClick={() => say("Preview — payout statements aren't connected yet")}>View payout statement</ZBtn>
      <div className="rowf"><ZPill>Preview</ZPill><small style={{ color: "var(--z-muted)" }}>Subscriptions &amp; payout statement — preview</small></div>
    </Scr>
  );
}
