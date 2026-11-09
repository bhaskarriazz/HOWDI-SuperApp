// Zen V2 — WBD-007 Theme developer studio: creator theme submissions (Q-012-A6). Server-backed through themeSubmissionApi.mjs to the
// Organisation Website Studio theme-submission routes (Codex backend 9d60474). A submission is a text description with a rights
// declaration. Nothing is uploaded, published, priced, sold or approved here, and HOWDI has not verified any rights claim.
// Nothing is written to browser storage. The whole workspace is keyed by account + organisation, so switching either discards the
// list, the open form and any unconfirmed request key. If the routes are not on the server the screen says so and offers no form:
// it never shows a submission as saved unless the server answered that it was.
import { useEffect, useRef, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZArea, ZList, ZRow, ZNote, ZSection, ZPill, ZChips, ZCheck, useDirtyGuard } from "../ZenKit.jsx";
import { Page, Head, Skel } from "../home/homeShared.jsx";
import { CATEGORY_LABELS } from "./siteStudioView.mjs";
import { useStudioSpace, OrgPicker, SignInGate, when } from "./SiteStudio.jsx";
import { PENDING_VISUAL } from "./extModel.mjs";
import * as T from "./themeSubmissionApi.mjs";

const PROPOSALS = [["EXT-0019", "Creator registration"], ["EXT-0021", "Theme upload validation"], ["EXT-0022", "Schema linter"], ["EXT-0023", "Licence declaration"], ["EXT-0027", "Release notes"], ["EXT-0028", "Buyer support"]];
const FieldError = ({ id, text }) => (text ? <small id={id} role="alert" style={{ color: "var(--z-rtext)" }}>{text}</small> : null);
// A labelled field whose hint and error sit OUTSIDE the <label>, so they describe the control (aria-describedby) without becoming part of its name.
function F({ label, id, error, hint, children }) {
  const describedBy = [hint ? `${id}-hint` : "", error ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;
  return <div className="zk-field"><ZField label={label}>{children({ "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}</ZField>
    {hint && <small className="zk-fh" id={`${id}-hint`}>{hint}</small>}<FieldError id={`${id}-err`} text={error} /></div>;
}
const oneLine = (v) => v.replace(/[\r\n]+/g, " ");

// ---------------------------------------------------------------- the form (new submission or a revision of the latest record)
function SubmissionForm({ api, space, base, onDone, onCancel, setDirty }) {
  const [form, setForm] = useState(() => (base ? T.formFromSubmission(base) : T.emptyThemeForm()));
  const [tried, setTried] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const pending = useRef(null); // { fingerprint, key } of an attempt the server has not confirmed: a retry of the same details reuses the key
  const sending = useRef(false); const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setDirty(true); setError(""); };
  const errors = tried ? T.validateThemeForm(form) : {};
  const licensed = form.licenseBasis === "licensed";
  const submit = async (e) => {
    e.preventDefault(); setTried(true); setError("");
    if (Object.keys(T.validateThemeForm(form)).length || sending.current) return;
    sending.current = true; setBusy(true);
    const p = T.requestKeyFor(pending.current, T.submissionFingerprint(form, base ? base.code : "")); pending.current = p;
    try {
      const r = base ? await T.apiReviseSubmission(api, space, base.code, form, p.key) : await T.apiCreateSubmission(api, space, form, p.key);
      pending.current = null;
      if (!alive.current) return;
      if (!r.submission) { setError("The server answered in a way this screen does not understand, so nothing is shown as saved. Reload your submissions to check."); return; }
      setDirty(false);
      onDone(r.idempotent ? "That was already recorded. Nothing was sent twice." : base ? `Revision ${r.submission.revision} submitted. It is waiting for review.` : "Submitted. It is waiting for review.");
    } catch (err) {
      if (err && err.code === "IDEMPOTENCY_KEY_REUSED") pending.current = null;
      if (alive.current) setError(T.themeMessageFor(err));
    } finally { sending.current = false; if (alive.current) setBusy(false); }
  };
  const count = form.summary.trim().length;
  return (
    <ZCard>
      <form onSubmit={submit} noValidate style={{ display: "grid", gap: 12 }} aria-label={base ? "Revise theme submission" : "New theme submission"}>
        <b>{base ? `Revise “${base.name}” (revision ${base.revision + 1})` : "Describe your theme"}</b>
        {base && <ZNote kind="info"><span>A revision is added as a new record. Earlier revisions stay in the history and are not changed.</span></ZNote>}
        <F label="Theme name" id="ts-name" error={errors.name}>{(aria) => <ZInput value={form.name} maxLength={T.THEME_NAME_MAX} {...aria} onChange={(e) => set("name", e.target.value)} />}</F>
        <F label="Category" id="ts-cat" error={errors.category}>{(aria) => <select className="zk-input" aria-label="Category" value={form.category} {...aria} onChange={(e) => set("category", e.target.value)}>
          <option value="">Choose a category</option>{T.THEME_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c] || c}</option>)}</select>}</F>
        <F label="Short description" id="ts-sum" error={errors.summary} hint={`${count} of ${T.THEME_SUMMARY_MAX} characters · at least ${T.THEME_SUMMARY_MIN} · plain text on one line`}>
          {(aria) => <ZArea value={form.summary} maxLength={T.THEME_SUMMARY_MAX} {...aria} onChange={(e) => set("summary", oneLine(e.target.value))} />}</F>
        <div className="zk-field"><span className="zk-fl" id="ts-basis">Whose work is this?</span>
          <div aria-labelledby="ts-basis"><ZChips items={Object.entries(T.LICENCE_LABELS)} value={form.licenseBasis} onChange={(v) => set("licenseBasis", v)} /></div><FieldError id="ts-basis-err" text={errors.licenseBasis} /></div>
        <F label={licensed ? "Rights holder" : "Rights holder (optional)"} id="ts-holder" error={errors.rightsHolder}>{(aria) => <ZInput value={form.rightsHolder} maxLength={T.THEME_HOLDER_MAX} {...aria} onChange={(e) => set("rightsHolder", e.target.value)} />}</F>
        <F label={licensed ? "Licence or source address (https://)" : "Source address (optional, https://)"} id="ts-src" error={errors.sourceReference}>
          {(aria) => <ZInput value={form.sourceReference} maxLength={T.THEME_SOURCE_MAX} inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="https://" {...aria} onChange={(e) => set("sourceReference", e.target.value)} />}</F>
        <div><ZCheck checked={form.rightsDeclaration} onChange={(v) => set("rightsDeclaration", v === true || (v && v.target ? v.target.checked : Boolean(v)))}>I confirm that I have the rights to submit these design materials.</ZCheck><FieldError id="ts-decl-err" text={errors.rightsDeclaration} /></div>
        {tried && Object.keys(errors).length > 0 && <ZNote kind="err" icon={ZI.alert}><span role="alert">Check the marked fields. Nothing was sent.</span></ZNote>}
        {error && <ZNote kind="err" icon={ZI.alert}><span role="alert">{error}</span></ZNote>}
        <span style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <ZBtn type="submit" full={false} disabled={busy}>{busy ? "Sending…" : base ? "Submit revision" : "Submit for review"}</ZBtn>
          <ZBtn kind="sec" full={false} disabled={busy} onClick={onCancel}>Cancel</ZBtn>
        </span>
      </form>
    </ZCard>
  );
}

// ---------------------------------------------------------------- one series: details, history, revise, withdraw
function SeriesCard({ api, space, group, busy, onRevise, onWithdraw }) {
  const s = group.latest; const [open, setOpen] = useState(false); const [confirm, setConfirm] = useState(false);
  const [hist, setHist] = useState({ status: "idle", rows: [], error: "" });
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const loadHistory = () => { setHist({ status: "loading", rows: [], error: "" });
    T.apiListSubmissionVersions(api, space, s.code).then((rows) => { if (alive.current) setHist({ status: "ready", rows: rows.map(T.parseSubmission).filter(Boolean), error: "" }); },
      (err) => { if (alive.current) setHist({ status: "error", rows: [], error: T.themeMessageFor(err) }); }); };
  useEffect(() => { if (open) loadHistory(); }, [s.code]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ZCard>
      <div className="zk-rt"><b>{s.name}</b><small>{CATEGORY_LABELS[s.category] || s.category} · revision {s.revision}{group.revisions > 1 ? ` of ${group.revisions}` : ""} · {when(s.createdAt)}</small></div>
      <p><ZPill>{T.stateLabel(group)}</ZPill></p>
      <span style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <ZBtn kind="sec" full={false} aria-expanded={open} onClick={() => { const n = !open; setOpen(n); if (n) loadHistory(); }}>{open ? "Hide details" : "Details"}</ZBtn>
        {!group.withdrawn && <ZBtn kind="sec" full={false} disabled={busy} onClick={() => onRevise(s)}>Revise</ZBtn>}
        {!group.withdrawn && !confirm && <ZBtn kind="sec" full={false} disabled={busy} onClick={() => setConfirm(true)}>Withdraw</ZBtn>}
      </span>
      {confirm && !group.withdrawn && <ZNote kind="err" icon={ZI.alert}><span>Withdraw “{s.name}”? This cannot be undone, and a withdrawn theme cannot be revised. The history is kept.{" "}
        <ZBtn kind="sec" full={false} disabled={busy} onClick={() => { setConfirm(false); onWithdraw(s); }}>Withdraw this theme</ZBtn>{" "}<ZBtn kind="sec" full={false} disabled={busy} onClick={() => setConfirm(false)}>Keep it</ZBtn></span></ZNote>}
      {open && <>
        <p>{s.summary}</p>
        <p><small><b>Ownership:</b> {T.LICENCE_LABELS[s.basis] || "not stated"}{s.holder ? ` · rights holder: ${s.holder}` : ""}{s.source ? ` · source: ${s.source}` : ""}</small></p>
        <p><small><b>Rights check:</b> {s.verified ? "checked by HOWDI" : "declared by you, not verified by HOWDI"} · <b>Price:</b> {s.free ? "free, no payment" : "not shown here"} · <b>Reference:</b> {s.code}</small></p>
        {hist.status === "loading" && <Skel h={40} />}
        {hist.status === "error" && <p role="alert">{hist.error} <ZBtn kind="sec" full={false} onClick={loadHistory}>Try again</ZBtn></p>}
        {hist.status === "ready" && <ZSection title="History"><ZList>{hist.rows.map((v) => <ZRow key={v.code} icon={ZI.doc} title={`Revision ${v.revision} · ${v.name}`} sub={`${when(v.createdAt)} · ${v.code}`} />)}</ZList></ZSection>}
      </>}
    </ZCard>
  );
}

// ---------------------------------------------------------------- the workspace for one account + organisation (remounted when either changes)
function Workspace({ api, space, go }) {
  const [list, setList] = useState({ status: "loading", groups: [], error: "" });
  const [tick, setTick] = useState(0); const [mode, setMode] = useState(null); // null | { base: submission | null }
  const [note, setNote] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [dirty, setDirty] = useState(false);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useDirtyGuard(Boolean(mode) && dirty);
  useEffect(() => {
    let live = true; setList((l) => ({ ...l, status: l.status === "ready" ? "ready" : "loading", error: "" }));
    T.apiListSubmissions(api, space).then((rows) => { if (live) setList({ status: "ready", groups: T.groupSeries(rows), error: "" }); },
      (err) => { if (live) setList({ status: T.notInstalled(err) ? "unavailable" : err && err.status === 403 ? "denied" : "error", groups: [], error: T.themeMessageFor(err) }); });
    return () => { live = false; };
  }, [api, space, tick]);
  const reload = () => setTick((n) => n + 1);
  const withdraw = async (s) => {
    if (busy) return; setBusy(true); setError(""); setNote("");
    try { await T.apiWithdrawSubmission(api, space, s.code); if (alive.current) { setNote(`“${s.name}” was withdrawn. Its history is kept.`); reload(); } }
    catch (err) { if (alive.current) { setError(T.themeMessageFor(err)); if (err && err.code === "ALREADY_WITHDRAWN") reload(); } }
    finally { if (alive.current) setBusy(false); }
  };
  const closeForm = () => { setMode(null); setDirty(false); };
  const usable = list.status === "ready";
  return <>
    <ZNote kind="shield"><span>A submission is a written description of your theme and a rights declaration. No theme file is uploaded. Nothing is published, listed, sold or paid for here, and HOWDI has not checked the rights you declare. Review is done separately by HOWDI staff and its outcome is not shown in this app yet.</span></ZNote>
    {note && <ZNote kind="info"><span role="status">{note}</span></ZNote>}
    {error && <ZNote kind="err" icon={ZI.alert}><span role="alert">{error}</span></ZNote>}
    {list.status === "loading" && <Skel h={120} />}
    {list.status === "unavailable" && <ZNote kind="err" icon={ZI.alert}><span role="alert">Theme submission is not available on this server yet. Nothing can be sent or saved from this screen.</span></ZNote>}
    {list.status === "denied" && <ZNote kind="info" icon={ZI.lock}><span role="alert">Your role in this organisation does not include website work, so theme submissions are not shown.</span></ZNote>}
    {list.status === "error" && <ZCard><p role="alert">{list.error}</p><ZBtn kind="sec" full={false} onClick={reload}>Try again</ZBtn></ZCard>}
    {usable && !mode && <ZBtn full={false} onClick={() => { setNote(""); setError(""); setMode({ base: null }); }}>New theme submission</ZBtn>}
    {usable && mode && <SubmissionForm key={mode.base ? mode.base.code : "new"} api={api} space={space} base={mode.base} setDirty={setDirty} onCancel={closeForm}
      onDone={(text) => { closeForm(); setNote(text); setError(""); reload(); }} />}
    {usable && <ZSection title={`Your submissions · ${list.groups.length}`}>
      {list.groups.length ? list.groups.map((g) => <SeriesCard key={g.series} api={api} space={space} group={g} busy={busy || Boolean(mode)}
        onRevise={(s) => { setNote(""); setError(""); setMode({ base: s }); }} onWithdraw={withdraw} />) : <ZCard><p>You have not submitted a theme in this organisation yet.</p></ZCard>}
      <p><small>Only your own submissions in this organisation are listed.</small></p>
    </ZSection>}
    <ZSection title="Creator tool proposals">
      <ZNote kind="info"><span>These are proposals. Creator registration, theme file upload and buyer support are not connected yet.</span></ZNote>
      <ZList>{PROPOSALS.map(([id, t]) => <ZRow key={id} icon={ZI.doc} title={t} sub={id} right={<ZBtn kind="sec" full={false} onClick={() => go(id, {})}>Open</ZBtn>} />)}</ZList>
    </ZSection>
  </>;
}

export const WBD007 = ({ back, go, params = {}, ctx = {} }) => {
  const sp = useStudioSpace(ctx, params);
  const chrome = (body) => <Page id="WBD007" bare><Head title="Theme developer studio" onBack={back} pill={<ZPill>Proposal</ZPill>} /><ZNote kind="info"><span>{PENDING_VISUAL}</span></ZNote>{body}</Page>;
  if (!sp.user) return <SignInGate ctx={ctx} back={back} id="WBD007" title="Theme developer studio" text="Sign in to submit a theme for review. Submissions are kept for your account in your organisation only." />;
  if (sp.status === "loading" || sp.status === "idle") return chrome(<Skel h={160} />);
  if (sp.status === "error") return chrome(<ZCard><p role="alert">We couldn't load your organisations. Try again later.</p></ZCard>);
  if (sp.status === "none") return chrome(<ZCard><p>You don't belong to an organisation yet. Theme submissions are made on behalf of an organisation.</p></ZCard>);
  if (!sp.space) return chrome(<OrgPicker spaces={sp.spaces} go={go} to="WBD007" params={{}} />);
  return chrome(<Workspace key={`${sp.user.id}|${sp.space}`} api={ctx.api} space={sp.space} go={go} />);
};

export const THEME_SUBMISSION_SCREENS = { WBD007 };
