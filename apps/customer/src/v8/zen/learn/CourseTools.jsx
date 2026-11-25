// NEW PROPOSAL (not an Atlas screen id): "Course practice" for an enrolled learner — quizzes, batches and doubts, opened from L04.
// Real routes (backend/learn-teach-v8.cjs): GET /api/v8/learn/courses/{CRS}/quizzes|batches, POST /learn/quizzes/{QZ}/attempt, POST /learn/batches/{BCH}/join|leave,
// POST /learn/courses/{CRS}/doubts, GET /learn/doubts. Marking is done on the server: the quiz list never contains answers, the result and explanations come back after submitting.
import { useState } from "react";
import { ZCard, ZBtn, ZChips, ZNote, ZPill, ZArea, ZRow, ZI } from "../ZenKit.jsx";
import { S, useLoad, Loading, Empty, ErrBox, SignIn, Missing, day } from "./shared.jsx";

const errText = (e) => e?.message || "Something went wrong. Try again.";
function Quizzes({ code, ctx }) {
  const r = useLoad(() => ctx.api(`/api/v8/learn/courses/${code}/quizzes`), [code]); const [open, setOpen] = useState(null); const [step, setStep] = useState(0); const [ans, setAns] = useState([]); const [res, setRes] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  if (r.loading) return <Loading rows={2} />; if (r.err) return <ErrBox r={r} onRetry={r.reload} />;
  const qs = r.data?.quizzes || []; if (!qs.length) return <Empty icon={ZI.info} title="No quizzes yet" text="Your teacher hasn't published a quiz for this course." />;
  const z = qs.find((x) => x.public_key === open);
  const submit = async () => { setBusy(true); setErr(""); try { setRes(await ctx.api(`/api/v8/learn/quizzes/${z.public_key}/attempt`, { method: "POST", body: { answers: ans } })); r.reload(); } catch (e) { setErr(errText(e)); } setBusy(false); };
  if (z && res) return <><ZCard><b>{res.passed ? "Passed" : "Not passed yet"} · {res.score} of {res.total} ({res.percent}%)</b><p>Pass mark {res.pass_percent}%. Marked by HOWDI Learn.</p></ZCard>
    {z.questions.map((q, i) => <ZCard key={i}><b>{i + 1}. {q.prompt}</b><p>{res.review[i].correct ? "Correct" : `Not quite — the answer is “${q.options[res.review[i].answer]}”`}</p>{res.review[i].explanation && <small>{res.review[i].explanation}</small>}</ZCard>)}
    <ZBtn kind="sec" onClick={() => { setOpen(null); setRes(null); setAns([]); }}>Back to quizzes</ZBtn></>;
  if (z) {
    const question = z.questions[step];
    if (!question) return <ZNote kind="err">This quiz has no available questions. Return to Course practice and try again.</ZNote>;
    const last = step === z.questions.length - 1;
    const done = z.questions.every((_, i) => Number.isInteger(ans[i]));
    return <>
      <ZCard>
        <fieldset disabled={busy}>
          <legend>Question {step + 1} of {z.questions.length}</legend>
          <p>{question.prompt}</p>
          {question.options.map((option, index) => <label key={index} style={{ display: "block" }}>
            <input type="radio" name={`quiz-${z.public_key}-${step}`} checked={ans[step] === index}
              onChange={() => setAns((previous) => {
                const next = [...previous];
                next[step] = index;
                return next;
              })} /> {option}
          </label>)}
        </fieldset>
      </ZCard>
      {err && <ZNote kind="err" icon={ZI.alert}>{err}</ZNote>}
      {last
        ? <ZBtn disabled={!done || busy} onClick={submit}>Submit answers</ZBtn>
        : <ZBtn disabled={!Number.isInteger(ans[step]) || busy} onClick={() => setStep(step + 1)}>Next question</ZBtn>}
      {step > 0 && <ZBtn kind="sec" disabled={busy} onClick={() => setStep(step - 1)}>Previous question</ZBtn>}
      <ZBtn kind="sec" disabled={busy} onClick={() => { setOpen(null); setAns([]); setErr(""); }}>Cancel</ZBtn>
    </>;
  }
  return <>{qs.map((x) => <ZRow key={x.public_key} icon={ZI.book} title={x.title} sub={`${x.questions.length} questions · pass ${x.pass_percent}%${x.best_percent != null ? ` · best ${Math.round(x.best_percent)}%` : ""}`} chev onClick={() => { setAns([]); setErr(""); setStep(0); setOpen(x.public_key); }} className="zk-card" />)}</>;
}
function Batches({ code, ctx }) {
  const r = useLoad(() => ctx.api(`/api/v8/learn/courses/${code}/batches`), [code]); const [busy, setBusy] = useState(""); const [err, setErr] = useState("");
  if (r.loading) return <Loading rows={2} />; if (r.err) return <ErrBox r={r} onRetry={r.reload} />;
  const bs = r.data?.batches || []; if (!bs.length) return <Empty icon={ZI.info} title="No batches open" text="No batch is scheduled for this course right now." />;
  const act = async (b, what) => { setBusy(b.public_key); setErr(""); try { await ctx.api(`/api/v8/learn/batches/${b.public_key}/${what}`, { method: "POST", body: {} }); r.reload(); } catch (e) { setErr(errText(e)); } setBusy(""); };
  return <>{err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}{bs.map((b) => { const mine = b.my_status && b.my_status !== "left";
    return <ZCard key={b.public_key}><b>{b.title}</b><p>Starts {day(b.start_date)} · {b.seats_left} of {b.capacity} seats left</p>
      {mine ? <><ZPill>{b.my_status === "waitlisted" ? "On the waiting list" : "You're in"}</ZPill> <ZBtn kind="sec" disabled={busy === b.public_key} onClick={() => act(b, "leave")}>Leave batch</ZBtn></> : <ZBtn disabled={busy === b.public_key} onClick={() => act(b, "join")}>{b.seats_left ? "Join batch" : "Join waiting list"}</ZBtn>}</ZCard>; })}</>;
}
function Doubts({ code, ctx }) {
  const r = useLoad(() => ctx.api(`/api/v8/learn/doubts`), [code]); const [q, setQ] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const ask = async () => { setBusy(true); setErr(""); try { await ctx.api(`/api/v8/learn/courses/${code}/doubts`, { method: "POST", body: { question: q.trim() } }); setQ(""); r.reload(); } catch (e) { setErr(errText(e)); } setBusy(false); };
  const mine = (r.data?.doubts || []).filter((d) => d.course.public_key === code);
  return <><ZCard><b>Ask your teacher</b><ZArea value={q} maxLength={1000} placeholder="Type your doubt" onChange={(e) => setQ(e.target.value)} />{err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}<ZBtn disabled={busy || q.trim().length < 3} onClick={ask}>Send</ZBtn></ZCard>
    {r.loading ? <Loading rows={1} /> : r.err ? <ErrBox r={r} onRetry={r.reload} /> : mine.map((d) => <ZCard key={d.public_key}><b>{d.question}</b><p>{d.status === "open" ? "Waiting for your teacher" : d.status}</p>{d.replies.map((x, i) => <p key={i}><b>Teacher:</b> {x.body}</p>)}</ZCard>)}</>;
}
export function LNX01({ back, ctx, params }) {
  const code = params?.code; const [tab, setTab] = useState(["quizzes", "batches", "doubts"].includes(params?.tab) ? params.tab : "quizzes");
  if (!code) return <Missing id="LNX01" back={back} what="Course practice" />;
  return <S id="LNX01" title="Course practice" onBack={back}>
    {!ctx.user ? <SignIn ctx={ctx} /> : <><ZChips items={[["quizzes", "Quizzes"], ["batches", "Batches"], ["doubts", "Doubts"]]} value={tab} onChange={setTab} />
      {tab === "quizzes" ? <Quizzes code={code} ctx={ctx} /> : tab === "batches" ? <Batches code={code} ctx={ctx} /> : <Doubts code={code} ctx={ctx} />}</>}
    <p className="zl-muted" style={{ textAlign: "center", fontSize: 12 }}>Practice results and teacher replies are saved to your HOWDI account.</p></S>;
}
