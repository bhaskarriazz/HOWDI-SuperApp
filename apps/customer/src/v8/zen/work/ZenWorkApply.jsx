// Zen V2 Work — TA01 Teacher application (profile draft and submission for HOWDI review).
// Real data: GET /api/teacher/portal (your profile and the teaching modes), PUT /api/teacher/profile (save draft), POST /api/teacher/profile/submit.
// The identity check (KYC) is a separate step and is not started from this screen. Submitting only happens on an explicit tap.
import { useEffect, useState } from "react";
import { ZCard, ZBtn, ZNote, ZField, ZInput, ZArea, ZChips, ZPill, ZSection, ZList, ZRow, ZLink, useDirtyGuard } from "../ZenKit.jsx";
import { Scr, useLoad, Skeleton, ErrorCard, SignIn, ZI, errMsg } from "./work-shared.jsx";

const PORTAL = "/api/teacher/portal";
const splitList = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
const words = (s) => { const t = String(s || "").replace(/_/g, " ").trim().toLowerCase(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : ""; };
const EMPTY = { display_name: "", headline: "", bio: "", languages: "", skills: "", specializations: "", experience_years: "0", city: "", state: "", teaching_modes: [], demo_video_url: "" };
const fromTeacher = (t) => (t ? {
  display_name: t.display_name || "", headline: t.headline || "", bio: t.bio || "",
  languages: (t.languages || []).join(", "), skills: (t.skills || []).join(", "), specializations: (t.specializations || []).join(", "),
  experience_years: String(t.experience_years ?? 0), city: t.city || "", state: t.state || "",
  teaching_modes: Array.isArray(t.teaching_modes) ? t.teaching_modes : [], demo_video_url: t.demo_video_url || "",
} : EMPTY);
const toBody = (f) => ({
  display_name: f.display_name.trim(), headline: f.headline.trim(), bio: f.bio.trim(),
  languages: splitList(f.languages), skills: splitList(f.skills), specializations: splitList(f.specializations),
  experience_years: Math.max(0, Number(f.experience_years) || 0), city: f.city.trim(), state: f.state.trim(),
  teaching_modes: f.teaching_modes, demo_video_url: f.demo_video_url.trim(),
});

export function TA01({ back, ctx, say }) {
  const P = useLoad(() => ctx.api(PORTAL), [ctx.user?.id], { enabled: Boolean(ctx.user) });
  const teacher = P.data?.teacher || null;
  const modes = Array.isArray(P.data?.modes) ? P.data.modes : [];
  const [form, setForm] = useState(null); const [base, setBase] = useState(null);
  const [busy, setBusy] = useState(""); const [err, setErr] = useState(""); const [done, setDone] = useState(false);
  // The form starts from the saved profile once it has loaded (kept as the baseline for the dirty check).
  useEffect(() => { if (P.status === "ready" && form === null) { const f = fromTeacher(teacher); setForm(f); setBase(f); } }, [P.status, form, teacher]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = Boolean(form && base && JSON.stringify(form) !== JSON.stringify(base));
  useDirtyGuard(dirty);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const toggleMode = (code) => set("teaching_modes", form.teaching_modes.includes(code) ? form.teaching_modes.filter((c) => c !== code) : [...form.teaching_modes, code]);

  const saveDraft = async () => {
    setErr(""); setBusy("save");
    try { await ctx.api("/api/teacher/profile", { method: "PUT", body: toBody(form) }); setBase(form); say("Draft saved"); return true; }
    catch (e) { setErr(errMsg(e)); return false; }
    finally { setBusy(""); }
  };
  const submit = async () => {
    if (dirty && !(await saveDraft())) return;
    setErr(""); setBusy("submit");
    try { await ctx.api("/api/teacher/profile/submit", { method: "POST", body: {} }); setDone(true); P.reload(); say("Application sent to HOWDI for review"); }
    catch (e) { setErr(errMsg(e)); }
    finally { setBusy(""); }
  };

  if (!ctx.user) return <Scr id="TA01" title="Apply to teach" onBack={back}><SignIn ctx={ctx} what="Sign in to apply as a teacher." /></Scr>;
  if (P.status === "error") return <Scr id="TA01" title="Apply to teach" onBack={back}><ErrorCard message={P.error} onRetry={P.reload} title="Your application didn't load" /></Scr>;
  if (P.status !== "ready" || !form) return <Scr id="TA01" title="Apply to teach" onBack={back}><Skeleton h={160} /><Skeleton h={120} /></Scr>;

  const status = words(teacher?.application_status) || "Not started";
  const submitted = /SUBMITTED|PENDING|REVIEW/i.test(String(teacher?.application_status || "")) && !dirty;
  return (
    <Scr id="TA01" title="Apply to teach" sub="Tell HOWDI about your teaching" onBack={back}>
      <ZSection title="Application">
        <ZList>
          <ZRow icon={ZI.cap} title="Status" right={<ZPill>{status}</ZPill>} />
        </ZList>
        {done || submitted ? <ZNote kind="info" icon={ZI.info}>Your application is with HOWDI for review. You'll be told the result in your notifications.</ZNote> : null}
      </ZSection>
      <ZSection title="About you">
        <ZField label="Display name"><ZInput value={form.display_name} onChange={(e) => set("display_name", e.target.value)} placeholder="How learners will see you" /></ZField>
        <ZField label="Headline"><ZInput value={form.headline} onChange={(e) => set("headline", e.target.value)} placeholder="For example: Crochet teacher, 8 years" /></ZField>
        <ZField label="Bio"><ZArea value={form.bio} onChange={(e) => set("bio", e.target.value)} /></ZField>
        <ZField label="Languages you teach in" hint="Separate with commas"><ZInput value={form.languages} onChange={(e) => set("languages", e.target.value)} /></ZField>
        <ZField label="Skills" hint="Separate with commas"><ZInput value={form.skills} onChange={(e) => set("skills", e.target.value)} /></ZField>
        <ZField label="Specialisations (optional)" hint="Separate with commas"><ZInput value={form.specializations} onChange={(e) => set("specializations", e.target.value)} /></ZField>
        <ZField label="Years of experience"><ZInput inputMode="numeric" value={form.experience_years} onChange={(e) => set("experience_years", e.target.value.replace(/\D/g, "").slice(0, 2))} /></ZField>
        <ZField label="City"><ZInput value={form.city} onChange={(e) => set("city", e.target.value)} /></ZField>
        <ZField label="State"><ZInput value={form.state} onChange={(e) => set("state", e.target.value)} /></ZField>
        <ZField label="Demo video link (optional)"><ZInput type="url" value={form.demo_video_url} onChange={(e) => set("demo_video_url", e.target.value)} placeholder="https://" /></ZField>
      </ZSection>
      {modes.length > 0 && <ZSection title="How you teach">
        <ZChips multi items={modes.map((m) => [m.code, m.name || words(m.code)])} value={form.teaching_modes} onChange={toggleMode} />
      </ZSection>}
      <ZNote kind="info" icon={ZI.lock}>Identity verification is a separate step and isn't part of this application yet.</ZNote>
      {err && <ZNote kind="err" icon={ZI.alert}>{err}</ZNote>}
      <div style={{ display: "grid", gap: 10 }}>
        <ZBtn disabled={!dirty || Boolean(busy)} onClick={saveDraft}>{busy === "save" ? "Saving…" : "Save draft"}</ZBtn>
        <ZBtn kind="sec" disabled={Boolean(busy) || submitted} onClick={submit}>{busy === "submit" ? "Sending…" : submitted ? "Already submitted" : "Submit for review"}</ZBtn>
      </div>
    </Scr>
  );
}
