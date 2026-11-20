// Zen Work — TA01 Teacher application ({ kind: "teacher" }). Replaces the legacy Learn page "apply/teacher".
// NO APPROVED FRAME — Zen-consistent proposal, founder visual approval pending (built only from kit pieces; same step pattern as W09).
// Real data: GET / PUT /api/v8/roles/teacher/application and POST …/application/submit (the endpoint the legacy page used).
// Not collected in the app: photo ID and certificates (no upload endpoint for teachers) — the Proof step says so plainly.
import { useMemo, useState } from "react";
import { ZSteps, ZChips, ZCard, ZBtn, ZNote, ZField, ZInput, ZArea, ZCheck, ZKeyVal, ZPill, useDirtyGuard, ZI } from "../ZenKit.jsx";
import { Scr, useLoad, Skeleton, ErrorCard, EmptyCard, SignIn, errMsg, IST } from "./work-shared.jsx";

const URL_ = "/api/v8/roles/teacher/application";
const STEPS = ["About you", "Subjects", "Proof", "Submit"];
const DECL = "I confirm these details are true and I may be asked for proof.";
const day = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? d.toLocaleDateString("en-IN", { timeZone: IST, day: "numeric", month: "short", year: "numeric" }) : ""; };
const experienceOk = (v) => /^\d{1,2}$/.test(String(v || "").trim());
const filled = (v) => String(v || "").trim().length > 0;
// What must be filled to leave each step (the server asks for skill, experience_years, languages, bio and the declaration).
const stepOk = (i, c) => (i === 0 ? experienceOk(c.experience_years) && filled(c.languages) && filled(c.bio) : i === 1 ? filled(c.skill) : i === 2 ? true : experienceOk(c.experience_years) && filled(c.languages) && filled(c.bio) && filled(c.skill) && c.declaration);

export function TA01({ go, back, ctx, say, params }) {
  const kind = params.kind || "teacher";
  const L = useLoad(() => ctx.api(URL_), [ctx.user?.id], { enabled: Boolean(ctx.user) && kind === "teacher" });
  const [f, setF] = useState(null); const [over, setOver] = useState(null); const [step, setStep] = useState(0); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const a = over || L.data?.application || null; const form = L.data?.form;
  const editable = !a || a.editable;
  const base = useMemo(() => ({ skill: a?.fields?.skill || "", experience_years: a?.fields?.experience_years || "", languages: a?.fields?.languages || "", sample: a?.fields?.sample || "", bio: a?.fields?.bio || "", declaration: Boolean(a?.declaration) }), [a]);
  const cur = f || base; const set = (k, v) => { setF({ ...cur, [k]: v }); setErr(""); };
  useDirtyGuard(f !== null && editable); // unsaved edits since the last save

  if (kind !== "teacher") return <Scr id="TA01" title="Apply" onBack={back}><EmptyCard title="This application isn't in the app yet" action="Back" onAction={back}>Only the teacher application is available here.</EmptyCard></Scr>;
  if (!ctx.user) return <Scr id="TA01" title="Teach on HOWDI" onBack={back}><SignIn ctx={ctx} what="Sign in to apply as a teacher." /></Scr>;
  if (L.status === "loading") return <Scr id="TA01" title="Teach on HOWDI" onBack={back}><Skeleton h={40} /><Skeleton h={240} /></Scr>;
  if (L.status === "error") return <Scr id="TA01" title="Teach on HOWDI" onBack={back}><ErrorCard title="Couldn't load your application" message={L.error} onRetry={L.reload} /></Scr>;

  const save = async () => {
    if (cur.experience_years !== "" && !experienceOk(cur.experience_years)) { setErr("Experience must be in whole years (0–99)."); return null; }
    setErr("");
    try { const j = await ctx.api(URL_, { method: "PUT", body: { skill: cur.skill, experience_years: String(cur.experience_years || ""), languages: cur.languages, sample: cur.sample, bio: cur.bio, declaration: cur.declaration } }); setOver(j.application); setF(null); return j.application; }
    catch (e) { setErr(errMsg(e)); return null; }
  };
  const next = async () => { setBusy(true); const s = await save(); setBusy(false); if (s) { setStep((x) => Math.min(3, x + 1)); say("Draft saved"); } };
  const submit = async () => {
    setBusy(true); const s = await save();
    if (s) { try { const j = await ctx.api(`${URL_}/submit`, { method: "POST" }); setOver(j.application); say("Sent to HOWDI for review"); } catch (e) { setErr(errMsg(e)); } }
    setBusy(false);
  };

  const head = <ZSteps steps={STEPS} current={editable ? step : 3} />;
  // ---- read-only states: with HOWDI / approved
  if (a && a.status === "approved") return (
    <Scr id="TA01" title="Teach on HOWDI" onBack={back}>
      <ZCard><div className="rowf" style={{ alignItems: "flex-start" }}><span className="zk-ric tile">{ZI.check}</span><div className="zk-rt"><b className="zw-b15">You're approved as a teacher</b><small>This role is now active on your HOWDI account, next to your other roles.</small></div></div></ZCard>
      <ZBtn onClick={() => (ctx?.openZen ? ctx.openZen("learn", "LNT01", { tab: "courses" }) : go("T01"))}>Open teacher workspace</ZBtn>
    </Scr>);
  if (a && a.status === "submitted") return (
    <Scr id="TA01" title="Teach on HOWDI" sub="HOWDI checks every teacher before they can publish courses." onBack={back} right={<ZPill>With HOWDI</ZPill>}>
      {head}
      <ZNote kind="info" icon={ZI.clock}>Submitted {day(a.submitted_at)}. HOWDI usually reviews within 2 working days. You'll get a notification.</ZNote>
      <ZCard><ZKeyVal rows={[["Teaching", a.fields?.skill || "—"], ["Experience", a.fields?.experience_years ? `${a.fields.experience_years} years` : "—"], ["Languages", a.fields?.languages || "—"]]} /></ZCard>
      <ZNote kind="lock">You can't change the application while HOWDI is reviewing it.</ZNote>
    </Scr>);

  const last = step === 3; const ok = stepOk(step, cur); const resub = a?.status === "info_requested";
  return (
    <Scr id="TA01" title="Teach on HOWDI" sub="HOWDI checks every teacher before they can publish courses." onBack={back}>
      {head}
      {a?.note && <ZNote kind={a.status === "rejected" ? "err" : "info"}><b>HOWDI says:</b> {a.note}{a.status === "rejected" ? " You can fix this and apply again." : ""}</ZNote>}
      {step === 0 && <ZCard><div className="zw" style={{ gap: 14 }}>
        <h2 className="zw-h" style={{ marginTop: 0 }}>About you</h2>
        <ZField label="Years of experience" hint="Whole years, 0–99."><ZInput inputMode="numeric" maxLength={2} value={cur.experience_years} aria-required="true" onChange={(e) => set("experience_years", e.target.value.replace(/\D/g, ""))} /></ZField>
        <ZField label="Languages you teach in"><ZInput maxLength={80} value={cur.languages} placeholder="e.g. Telugu, English" aria-required="true" onChange={(e) => set("languages", e.target.value)} /></ZField>
        <ZField label="About you" hint="Who you are and how you teach."><ZArea rows={4} maxLength={600} value={cur.bio} aria-required="true" onChange={(e) => set("bio", e.target.value)} /></ZField>
      </div></ZCard>}
      {step === 1 && <ZCard><div className="zw" style={{ gap: 14 }}>
        <h2 className="zw-h" style={{ marginTop: 0 }}>What will you teach?</h2>
        {(form?.categories || []).length > 0 && <ZChips items={form.categories.map((c) => [c, c])} value={cur.skill} onChange={(v) => set("skill", v)} />}
        <ZField label="What you teach" hint="Pick a subject above or type your own."><ZInput maxLength={80} value={cur.skill} placeholder="e.g. Crochet" aria-required="true" onChange={(e) => set("skill", e.target.value)} /></ZField>
      </div></ZCard>}
      {step === 2 && <ZCard><div className="zw" style={{ gap: 14 }}>
        <h2 className="zw-h" style={{ marginTop: 0 }}>Show us your teaching</h2>
        <ZField label="Teaching sample (optional)" hint="A link or a short description. HOWDI uses it to check the skill."><ZArea rows={3} maxLength={300} value={cur.sample} onChange={(e) => set("sample", e.target.value)} /></ZField>
        <ZNote kind="info" icon={ZI.doc}>Photo ID and certificates can't be uploaded in the app yet. After you submit, HOWDI may ask you for proof — you'll see the request here and in your notifications.</ZNote>
      </div></ZCard>}
      {step === 3 && <ZCard><div className="zw" style={{ gap: 14 }}>
        <h2 className="zw-h" style={{ marginTop: 0 }}>Check and submit</h2>
        <ZKeyVal rows={[["Teaching", cur.skill || "—"], ["Experience", cur.experience_years !== "" ? `${cur.experience_years} years` : "—"], ["Languages", cur.languages || "—"], ["Sample", cur.sample ? "Added" : "Not added"]]} />
        <ZCheck checked={cur.declaration} onChange={(v) => set("declaration", v)}>{DECL}</ZCheck>
        <ZNote kind="lock">HOWDI usually reviews within 2 working days. Teaching stays locked until you're approved.</ZNote>
      </div></ZCard>}
      {err && <ZNote kind="err">{err}</ZNote>}
      {!last && <ZBtn disabled={busy || !ok} onClick={next}>{busy ? "Saving…" : "Save and continue"}</ZBtn>}
      {last && <ZBtn disabled={busy || !ok} onClick={submit}>{busy ? "Sending…" : resub ? "Resubmit for review" : "Submit for review"}</ZBtn>}
      {step > 0 && <ZBtn kind="ghost" disabled={busy} onClick={() => setStep((x) => Math.max(0, x - 1))}>Back</ZBtn>}
      {!ok && !busy && <small className="zw-fine">{step === 0 ? "Add your years of experience, languages and a short intro to continue." : step === 1 ? "Say what you will teach to continue." : "Tick the confirmation and complete the earlier steps to submit."}</small>}
    </Scr>
  );
}
