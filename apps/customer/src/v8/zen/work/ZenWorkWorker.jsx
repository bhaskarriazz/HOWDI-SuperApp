// Zen V2 Work — worker side: W09 Become a worker (skills step) · W10 Worker desk · W11 Job card · W12 Earnings & payouts.
// Real data: /application (GET/PUT), /worker/me, /worker/status, /worker/jobs, /bookings/{code} actions (accept/decline/stage/pin/complete), /worker/earnings.
// Real reschedule requests on W11 (accept/decline via /bookings/{code}/reschedule/*).
// Preview-only: sending a quote (no API), SOS (no API — shows 112 guidance), payout request & statements (HPay HOLD), ID/training/go-live steps (continue in full application).
import { useEffect, useMemo, useRef, useState } from "react";
import { ZSteps, ZChips, ZCard, ZRow, ZList, ZBtn, ZLink, ZNote, ZSheet, ZInput, ZToggle, ZKeyVal, ZPreview, ZPreviewBanner, ZPill, ZSection, ZCheck, ZField, ZArea, ZPhoto, useDirtyGuard } from "../ZenKit.jsx";
import * as B from "./bookLogic.mjs";
import { API, Scr, useLoad, Skeleton, ErrorCard, EmptyCard, SignIn, ChatSheet, ZI, when, hhmm, rupee, wname, first, errMsg, fetchBooking, postBooking, STATE_TEXT } from "./work-shared.jsx";
import { ZAvatar } from "../ZenKit.jsx";
import { moduleSessionKey, moduleSessionReady, sessionRequests } from "../sessionRequest.mjs";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const toMin = (s) => { const [h, m] = String(s).split(":").map(Number); return h * 60 + (m || 0); };
const h12 = (m) => { const h = Math.floor(m / 60), mi = m % 60; return `${h % 12 || 12}${mi ? `:${String(mi).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
// The server reports what is still missing with machine keys; show them as people would say them.
const MISSING_LABEL = { age: "age confirmation", id_details: "ID type and last 4 digits", id_photo: "ID photo", selfie: "selfie", services: "skills", price: "starting price", hours: "working hours", declaration: "declaration" };
function hoursSummary(hours) {
  const on = hours.filter((h) => h.on); if (!on.length) return "No working days set";
  const days = on.map((h) => h.weekday); const mon = [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d));
  const same = on.every((h) => h.start === on[0].start && h.end === on[0].end);
  return `${mon.length === 6 && !days.includes(0) ? "Mon–Sat" : mon.map((d) => DAYS[d]).join(", ")} · ${same ? `${h12(toMin(on[0].start))}–${h12(toMin(on[0].end))}` : "custom hours"}`;
}

// ------------------------------------------------------------------------------------------------------------------------------------ W09
export function W09(props) {
  const { ctx } = props;
  // Worker applications contain identity and verification details. Remount the form on every
  // account/session boundary, and fence both the initial read and subsequent writes against the
  // live authenticated session. This keeps an in-flight response from account A out of account B.
  const scope = `${moduleSessionKey(ctx)}:${ctx?.user?.id ?? "guest"}`;
  const ready = moduleSessionReady(ctx);
  const scopedCtx = useMemo(() => (ctx?.user && ready ? sessionRequests(ctx) : ctx), [ctx, ready]);
  if (ctx?.user && !ready) return <Scr id="W09" title="Become a worker" onBack={props.back}>
    <EmptyCard title="Your session needs attention" action="Sign in again" onAction={() => ctx.requireLogin?.()}>
      Your worker application is hidden until HOWDI confirms your current session.
    </EmptyCard>
  </Scr>;
  return <WorkerApplication key={scope} {...props} ctx={scopedCtx} />;
}

function WorkerApplication({ go, back, ctx, say, setDirty }) {
  const L = useLoad(() => ctx.api(`${API}/application`), [ctx.user?.id], { enabled: Boolean(ctx.user) });
  const [f, setF] = useState(null);
  const [sheet, setSheet] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [step, setStep] = useState(1); const [docs, setDocs] = useState({});
  useDirtyGuard(f !== null); // R3-B R8: edits since the last save
  const d = L.data; const a = d?.application;
  const form = useMemo(() => (d ? { name: a?.name || d.prefill?.name || "", age_confirmed: a?.age_confirmed || false, city: a?.city || "", pincode: a?.pin_code || "", radius_km: a?.radius_km || 5, languages: a?.languages || [], id_type: a?.id_type || "", id_last4: a?.id_last4 || "", services: a?.services || [],
    experience_years: a?.experience_years ?? "", price: a?.price ?? "", bio: a?.bio || "", hours: DAYS.map((_, i) => { const h = (a?.hours || []).find((x) => x.weekday === i); return { weekday: i, on: Boolean(h) || (!a?.hours?.length && i >= 1 && i <= 6), start: hm(h ? h.start_min : 540), end: hm(h ? h.end_min : 1080) }; }), declaration: a?.consent || false } : null), [d]); // eslint-disable-line
  const cur = f || form; const set = (k, v) => { setErr(""); setF({ ...(f || form), [k]: v }); };
  if (!ctx.user) return <Scr id="W09" title="Become a worker" onBack={back}><SignIn ctx={ctx} what="Sign in to apply as a worker." /></Scr>;
  if (L.status === "loading") return <Scr id="W09" title="Become a worker" onBack={back}><Skeleton h={50} /><Skeleton h={160} /></Scr>;
  if (L.status === "error") return <Scr id="W09" title="Become a worker" onBack={back}><ErrorCard title="Couldn't load your application" message={L.error} onRetry={L.reload} /></Scr>;
  if (d.already_worker || a?.status === "approved") return <Scr id="W09" title="Become a worker" onBack={back}><EmptyCard title="You're a verified HOWDI worker" action="Open worker desk" onAction={() => go("W10")}>Go online to start receiving job requests.</EmptyCard></Scr>;
  if (!d.handle) return <Scr id="W09" title="Become a worker" onBack={back}><EmptyCard title="Choose your @username first" action="Open my profile" onAction={() => ctx.openAccount?.("profile")}>Customers see your @username — never your phone number. Set it in your profile, then come back.</EmptyCard></Scr>;
  const locked = a?.status === "submitted";
  const body = () => ({ name: cur.name, age_confirmed: cur.age_confirmed, city: cur.city, pincode: cur.pincode, radius_km: Number(cur.radius_km), languages: cur.languages, id_type: cur.id_type || undefined, id_last4: cur.id_last4, services: cur.services,
    experience_years: cur.experience_years === "" ? undefined : Number(cur.experience_years), price: cur.price === "" ? undefined : Number(cur.price), bio: cur.bio, hours: cur.hours.filter((h) => h.on).map((h) => ({ weekday: h.weekday, start_min: toMin(h.start), end_min: toMin(h.end) })), declaration: cur.declaration });
  const cont = async () => {
    if (!cur.services.length) { setErr("Pick at least one skill."); return; }
    setBusy(true); setErr("");
    try { await ctx.api(`${API}/application`, { method: "PUT", body: body() }); say("Skills saved"); setDirty?.(false); setF(null); setStep(2); L.reload(true); } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  };
  // NO APPROVED FRAME for the steps after Skills (ID, Review & submit): Zen-consistent proposal, founder visual approval pending.
  const upload = (kind) => (e) => { const file = e.target.files?.[0]; if (!file) return; if (file.size > 5 * 1024 * 1024) { setErr("Photo must be under 5 MB."); return; }
    const rd = new FileReader(); rd.onload = async () => { setBusy(true); setErr(""); try { await ctx.api(`${API}/application/document`, { method: "POST", body: { kind, imageData: rd.result } }); setDocs((x) => ({ ...x, [kind]: true })); say(kind === "id" ? "ID photo uploaded" : "Selfie uploaded"); L.reload(true); } catch (x) { setErr(errMsg(x)); } setBusy(false); }; rd.readAsDataURL(file); };
  const saveId = async () => { if (!cur.id_type || !/^\d{4}$/.test(cur.id_last4)) { setErr("Choose the ID type and enter its last 4 digits."); return; } if (!cur.age_confirmed) { setErr("Confirm that you are 18 or older."); return; }
    setBusy(true); setErr(""); try { await ctx.api(`${API}/application`, { method: "PUT", body: body() }); setDirty?.(false); setF(null); setStep(3); L.reload(true); } catch (e) { setErr(errMsg(e)); } setBusy(false); };
  const submit = async () => { if (!cur.declaration) { setErr("Tick the declaration to submit."); return; } if (cur.price === "" || Number(cur.price) < 50) { setErr("Set your starting price (₹50 or more)."); return; }
    setBusy(true); setErr(""); try { await ctx.api(`${API}/application`, { method: "PUT", body: body() }); await ctx.api(`${API}/application/submit`, { method: "POST" }); setDirty?.(false); setF(null); say("Sent to HOWDI for review"); L.reload(true); } catch (e) { setErr(errMsg(e)); } setBusy(false); };
  // What the server said was missing, minus what the person has already filled in on this screen (price, declaration) but not yet saved.
  const stillNeeded = (a?.missing || []).filter((m) => !(m === "price" && Number(cur.price) >= 50) && !(m === "declaration" && cur.declaration) && !(m === "age" && cur.age_confirmed));
  const hasDoc = (k) => docs[k] || Boolean(k === "id" ? a?.has_id_photo : a?.has_selfie);
  const toggleSvc = (code) => set("services", cur.services.includes(code) ? cur.services.filter((x) => x !== code) : cur.services.length < 5 ? [...cur.services, code] : cur.services);
  return (
    <Scr id="W09" title="Become a worker" onBack={back}>
      <ZSteps steps={["Skills", "ID", "Review", "Training", "Go live"]} current={locked ? 3 : step} />
      {locked && <ZNote kind="info">Your application is with HOWDI. We'll notify you — usually within 2 working days. Training and going live follow approval.</ZNote>}
      {a?.note && !locked && <ZNote kind="info"><b>HOWDI said:</b> {a.note}</ZNote>}
      {!locked && step === 2 && <>
        <h2 className="zw-h">Identity</h2>
        <ZCard><div className="zw" style={{ gap: 12 }}>
          <label className="zk-field"><span className="zk-fl">Your name (as on your ID)</span><ZInput value={cur.name} maxLength={80} onChange={(e) => set("name", e.target.value)} /></label>
          <ZChips items={(d.options?.id_types || []).map((t) => [t.key, t.label])} value={cur.id_type} onChange={(v) => set("id_type", v)} />
          <label className="zk-field"><span className="zk-fl">Last 4 digits of the ID</span><ZInput inputMode="numeric" maxLength={4} value={cur.id_last4} onChange={(e) => set("id_last4", e.target.value.replace(/\D/g, "").slice(0, 4))} /><small className="zk-fh">Only the last 4 digits are stored.</small></label>
          <div className="zw-two">{[["id", "ID photo"], ["selfie", "Selfie"]].map(([k, l]) => <label key={k} className={`zw-up${hasDoc(k) ? " on" : ""}`}>{hasDoc(k) ? ZI.check : ZI.camera}<span>{hasDoc(k) ? `${l} added` : `Add ${l.toLowerCase()}`}</span><input type="file" accept="image/*" capture={k === "selfie" ? "user" : "environment"} aria-label={l} onChange={upload(k)} /></label>)}</div>
          <ZCheck checked={cur.age_confirmed} onChange={(v) => set("age_confirmed", v)}>I am 18 or older.</ZCheck>
        </div></ZCard>
        <ZNote kind="lock">Your ID is seen only by HOWDI verification. Customers see your @username and rating, never your documents or number.</ZNote>
        {err && <ZNote kind="err">{err}</ZNote>}
        <ZBtn disabled={busy} onClick={saveId}>{busy ? "Saving…" : "Continue"}</ZBtn>
        <ZBtn kind="ghost" disabled={busy} onClick={() => setStep(1)}>Back to skills</ZBtn>
      </>}
      {!locked && step === 3 && <>
        <h2 className="zw-h">Review &amp; submit</h2>
        <ZCard><div className="zw" style={{ gap: 12 }}>
          <label className="zk-field"><span className="zk-fl">Starting price per visit (₹)</span><ZInput inputMode="numeric" value={cur.price} onChange={(e) => set("price", e.target.value.replace(/\D/g, "").slice(0, 5))} placeholder="e.g. 149" /><small className="zk-fh">Customers see this as “from ₹…”. You can change it later.</small></label>
          <label className="zk-field"><span className="zk-fl">About you (optional)</span><ZInput value={cur.bio} maxLength={300} onChange={(e) => set("bio", e.target.value)} placeholder="e.g. 6 years of plumbing work in Hanamkonda" /></label>
          <ZKeyVal rows={[["Skills", (d.options?.services || []).filter((x) => cur.services.includes(x.code)).map((x) => x.name).join(", ") || "—"], ["Area", cur.city ? `${cur.city} · ${cur.radius_km} km` : "—"], ["Hours", hoursSummary(cur.hours)], ["ID", cur.id_type ? `${cur.id_type} ····${cur.id_last4}` : "—"], ["Photos", `${hasDoc("id") ? "ID" : "no ID"} · ${hasDoc("selfie") ? "selfie" : "no selfie"}`]]} />
          <ZCheck checked={cur.declaration} onChange={(v) => set("declaration", v)}>I confirm these details are true and I may be asked for proof.</ZCheck>
        </div></ZCard>
        {stillNeeded.length > 0 && <ZNote kind="info">Still needed: {stillNeeded.map((m) => MISSING_LABEL[m] || String(m).replace(/_/g, " ")).join(", ")}.</ZNote>}
        {err && <ZNote kind="err">{err}</ZNote>}
        <ZBtn disabled={busy} onClick={submit}>{busy ? "Sending…" : "Submit for verification"}</ZBtn>
        <ZBtn kind="ghost" disabled={busy} onClick={() => setStep(2)}>Back</ZBtn>
      </>}
      {(locked || step === 1) && <>
      <h2 className="zw-h">Your skills</h2>
      <ZChips multi value={cur.services} onChange={toggleSvc} items={(d.options?.services || []).map((s) => [s.code, s.name])} />
      <ZList><ZRow icon={ZI.pin} title="Service area" sub={cur.city ? `${cur.city}${cur.pincode ? ` ${cur.pincode}` : ""}` : "Add your city"} right={<button type="button" className="zw-mini sm" onClick={() => setSheet("area")}>Edit</button>} /><ZRow icon={ZI.clock} title="Hours" sub={hoursSummary(cur.hours)} right={<button type="button" className="zw-mini sm" onClick={() => setSheet("hours")}>Edit</button>} /></ZList>
      <ZNote kind="info" icon={ZI.cap}>Students and job-seekers can work part-time.</ZNote>
      {err && <ZNote kind="err">{err}</ZNote>}
      <ZBtn disabled={busy || locked} onClick={cont}>{busy ? "Saving…" : "Continue"}</ZBtn>
      </>}
      {sheet === "area" && <ZSheet title="Service area" onClose={() => setSheet("")}>
        <label className="zk-field"><span className="zk-fl">City</span><ZInput value={cur.city} maxLength={60} onChange={(e) => set("city", e.target.value)} placeholder="e.g. Hanamkonda" /></label>
        <label className="zk-field"><span className="zk-fl">PIN code</span><ZInput inputMode="numeric" value={cur.pincode} onChange={(e) => set("pincode", e.target.value.replace(/\D/g, "").slice(0, 6))} /></label>
        <label className="zk-field"><span className="zk-fl">How far will you travel? {cur.radius_km} km</span><input type="range" min={1} max={30} value={cur.radius_km} onChange={(e) => set("radius_km", e.target.value)} /></label>
        <ZBtn onClick={() => setSheet("")}>Done</ZBtn></ZSheet>}
      {sheet === "hours" && <ZSheet title="Working hours" sub="Customers book 1-hour slots inside these hours (India time)." onClose={() => setSheet("")}>
        {cur.hours.map((h) => <div key={h.weekday} className="zw-row2"><div className="rowf"><ZToggle on={h.on} label={`${DAYS[h.weekday]} working`} onChange={(on) => set("hours", cur.hours.map((x) => (x.weekday === h.weekday ? { ...x, on } : x)))} /><b style={{ width: 36 }}>{DAYS[h.weekday]}</b></div>
          {h.on ? <span className="zw-hr"><input type="time" aria-label={`${DAYS[h.weekday]} start`} value={h.start} onChange={(e) => set("hours", cur.hours.map((x) => (x.weekday === h.weekday ? { ...x, start: e.target.value } : x)))} />to<input type="time" aria-label={`${DAYS[h.weekday]} end`} value={h.end} onChange={(e) => set("hours", cur.hours.map((x) => (x.weekday === h.weekday ? { ...x, end: e.target.value } : x)))} /></span> : <small style={{ color: "var(--z-muted)" }}>Day off</small>}</div>)}
        <ZBtn onClick={() => setSheet("")}>Done</ZBtn></ZSheet>}
    </Scr>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ W10
const dayKey = (d) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export function W10(props) {
  return <W10Desk key={props.ctx.user?.id ?? "signed-out"} {...props} />;
}

function W10Desk({ go, back, ctx, say }) {
  const me = useLoad(() => ctx.api(`${API}/worker/me`), [ctx.user?.id], { enabled: Boolean(ctx.user) });
  const offers = useLoad(() => ctx.api(`${API}/worker/jobs?tab=offers`).then((j) => j.items || []), [ctx.user?.id], { enabled: Boolean(me.data?.worker), poll: 8000 });
  const active = useLoad(() => ctx.api(`${API}/worker/jobs?tab=active`).then((j) => j.items || []), [ctx.user?.id], { enabled: Boolean(me.data?.worker), poll: 8000 });
  const hoursLoad = useLoad(() => ctx.api(`${API}/worker/hours`), [ctx.user?.id], { enabled: Boolean(me.data?.worker) });

  const [pres, setPres] = useState(null);
  const [day, setDay] = useState(null);
  const [busy, setBusy] = useState("");
  const [sheet, setSheet] = useState(null);
  const [hoursForm, setHoursForm] = useState(null);
  const [savingHours, setSavingHours] = useState(false);

  const alive = useRef(false); const statusRevision = useRef(0); const confirmedPresence = useRef(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(Date.now() + i * 864e5); return { k: dayKey(d), dow: d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short" }), n: d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric" }) }; }), []);
  if (!ctx.user) return <Scr id="W10" title="Worker desk" onBack={back}><SignIn ctx={ctx} /></Scr>;
  if (me.status === "loading") return <Scr id="W10" title="Worker desk" onBack={back}><Skeleton h={70} /><Skeleton h={200} /></Scr>;
  if (me.status === "error") return <Scr id="W10" title="Worker desk" onBack={back}><ErrorCard title="Couldn't load your desk" message={me.error} onRetry={me.reload} /></Scr>;
  const w = me.data.worker;
  if (!w) return <Scr id="W10" title="Worker desk" onBack={back}><EmptyCard title="You're not a HOWDI worker yet" action="Become a worker" onAction={() => go("W09")}>Apply to offer your services. HOWDI verifies your identity and skills first.</EmptyCard></Scr>;
  const online = (pres ?? w.presence) === "online"; const e = me.data.earnings || {};
  const toggle = async (on) => {
    const s = on ? "online" : "offline"; const revision = ++statusRevision.current;
    setPres(s);
    try {
      await ctx.api(`${API}/worker/status`, { method: "POST", body: { status: s } });
      if (!alive.current || revision !== statusRevision.current) return;
      confirmedPresence.current = s; say(on ? "You're online" : "You're offline");
    } catch (x) {
      if (!alive.current || revision !== statusRevision.current) return;
      setPres(confirmedPresence.current ?? w.presence); say(errMsg(x));
    }
  };
  const filt = (arr) => (day ? arr.filter((b) => dayKey(b.starts_at) === day) : arr);
  const act = async (b, sub, body, msg) => { setBusy(b.public_key); try { await postBooking(ctx, b.public_key, sub, body); say(msg); offers.reload(true); active.reload(true); } catch (x) { say(errMsg(x)); } setBusy(""); };
  const o = filt(offers.data || []); const ac = filt(active.data || []);

  // PUT replaces the worker's whole weekly schedule. Never open or save the
  // editor from defaults when the authoritative GET failed or returned a bad DTO.
  const hoursReady = hoursLoad.status === "ready"
    && Array.isArray(hoursLoad.data?.hours)
    && Array.isArray(hoursLoad.data?.timeoff);
  const hoursUnavailable = hoursLoad.status === "error"
    || (hoursLoad.status === "ready" && !hoursReady);
  const openHours = () => {
    if (!hoursReady) return;
    const raw = hoursLoad.data.hours;
    const form = [1, 2, 3, 4, 5, 6, 0].map((d) => {
      const h = raw.find((x) => x.weekday === d && x.end_min > x.start_min);
      return {
        weekday: d,
        on: Boolean(h),
        start: h ? hm(h.start_min) : "09:00",
        end: h ? hm(h.end_min) : "18:00",
      };
    });
    setHoursForm(form);
    setSheet("hours");
  };

  const saveHours = async () => {
    if (!hoursReady || !Array.isArray(hoursForm)) return;
    setSavingHours(true);
    try {
      const payload = {
        hours: (hoursForm || []).filter((h) => h.on).map((h) => ({ weekday: h.weekday, start_min: toMin(h.start), end_min: toMin(h.end) })),
        timeoff: hoursLoad.data.timeoff,
      };
      await ctx.api(`${API}/worker/hours`, { method: "PUT", body: payload });
      say("Working hours saved.");
      setSheet(null);
      hoursLoad.reload(true);
    } catch (x) {
      say(errMsg(x));
    } finally {
      setSavingHours(false);
    }
  };

  const currentHours = hoursLoad.data?.hours || [];
  const hoursText = hoursLoad.status === "loading" ? "Loading saved hours…"
    : hoursUnavailable ? "Saved hours unavailable — retry to edit"
    : !hoursReady ? "Saved hours couldn’t be verified"
    : currentHours.length
    ? hoursSummary(currentHours.map((h) => ({ weekday: h.weekday, on: h.end_min > h.start_min, start: hm(h.start_min), end: hm(h.end_min) })))
    : "No working days set";

  return (
    <Scr id="W10" title="Worker desk" onBack={back} right={<small style={{ color: "var(--z-muted)", fontWeight: 600, fontSize: 13 }}>{wname(w)} · {w.service}</small>}>
      <ZCard><div className="zw-row2"><div className="zk-rt"><b style={{ fontSize: 16 }}>{online ? "Online" : "Offline"}</b><small>{online ? `Customers near ${w.city || "you"} can book you` : "Customers can't book you right now"}</small></div><ZToggle on={online} label="Online" onChange={toggle} /></div></ZCard>
      {!w.live && <ZNote kind="info">Verification is pending — you'll receive offers once HOWDI approves you.</ZNote>}

      <ZCard>
        <div className="zw-row2">
          <div className="zk-rt">
            <b style={{ fontSize: 15 }}>Working hours & slots</b>
            <small style={{ color: "var(--z-muted)" }}>{hoursText}</small>
          </div>
          <button type="button" className="zk-btn sec zmv-btn-sm" style={{ minHeight: 34, padding: "6px 14px", fontSize: 13 }} disabled={!hoursReady} onClick={openHours}>Edit hours</button>
        </div>
      </ZCard>
      {hoursUnavailable && <ZNote kind="err">Your saved working hours couldn’t be loaded. Editing is locked so this screen can’t replace them with defaults. <button type="button" className="zk-link" onClick={() => hoursLoad.reload()}>Try again</button></ZNote>}

      <div className="zw-days" role="group" aria-label="Day">{days.map((x, i) => <button key={x.k} type="button" aria-pressed={(day || days[0].k) === x.k} className={`zw-day${(day || days[0].k) === x.k ? " on" : ""}`} onClick={() => setDay(x.k)}><small>{x.dow}</small><b>{x.n}</b></button>)}</div>
      {day && <ZLink onClick={() => setDay(null)}>Show all days</ZLink>}

      <div className="zw-row2"><h2 className="zw-h" style={{ marginTop: 0 }}>New job offers ({o.length})</h2><small style={{ color: "var(--z-muted)", fontSize: 12.5 }}>Address shown after you accept</small></div>
      {offers.status === "loading" && <Skeleton h={120} />}
      {offers.status === "error" && <ErrorCard title="Offers didn't load" message={offers.error} onRetry={offers.reload} />}
      {offers.status === "ready" && !o.length && <EmptyCard title="No job offers right now">{online ? "New requests appear here. You have 30 minutes to reply to each." : "Go online so customers can book your open slots."}</EmptyCard>}
      {o.length > 0 && <ZCard pad={false}>{o.map((b) => <div className="zw-offer" key={b.public_key}>
        <button type="button" className="top" onClick={() => go("W11", { code: b.public_key })}><span className="zk-ric tile">{ZI.tool}</span><span className="zk-rt"><b>{b.summary || b.service} · {b.area}</b><small>{when(b.starts_at)}{b.distance_km != null ? ` · ${b.distance_km} km` : ""}</small></span><span className="zk-money" style={{ fontSize: 16 }}>{rupee(b.payment?.method === "hpay" ? b.worker_net ?? b.amount : b.amount)}</span></button>
        <div className="zw-two"><ZBtn kind="sec" className="zw-decl" disabled={busy === b.public_key} onClick={() => act(b, "decline", { reason: "Not available" }, "Declined")}>Decline</ZBtn><ZBtn disabled={busy === b.public_key} onClick={() => act(b, "accept", {}, "Accepted — waiting for the customer to confirm")}>Accept</ZBtn></div></div>)}</ZCard>}

      <button type="button" className="zk-teal" onClick={() => go("W12")}><span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}><b style={{ fontSize: 14, flex: "none" }}>Today's earnings</b><span>{e.jobs_done != null ? `${e.jobs_done} jobs done` : "Tap for payouts"}</span></span><b style={{ fontSize: 26, flex: "none" }}>{rupee(e.today)}</b>{ZI.chev}</button>

      {ac.length > 0 && <><h2 className="zw-h zw-h-sm" style={{ marginTop: 0 }}>Active jobs ({ac.length})</h2><ZList>{ac.map((b) => <ZRow key={b.public_key} icon={ZI.tool} title={`${b.service} · ${b.area}`} sub={`${when(b.starts_at)} · ${STATE_TEXT[b.state] || b.state}`} right={rupee(b.worker_net ?? b.amount)} onClick={() => go("W11", { code: b.public_key })} chev />)}</ZList></>}

      <ZSection title="Work portfolio">
        <ZCard>
          <div style={{ display: "grid", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <b style={{ fontSize: 14 }}>Showcase your work</b>
              <span className="zk-chip" style={{ fontSize: 11, background: "var(--z-line)", padding: "2px 8px", borderRadius: 4, color: "var(--z-muted)", fontWeight: 600 }}>Coming soon</span>
            </div>
            <small style={{ color: "var(--z-muted)", lineHeight: 1.5 }}>
              Photo portfolio uploads are pending verified media storage allocation. Completed jobs and verified ratings are currently displayed on your public profile.
            </small>
          </div>
        </ZCard>
      </ZSection>

      {sheet === "hours" && (
        <ZSheet title="Set working hours" sub="Customers can only book you during open slots." onClose={() => setSheet(null)}>
          <div className="zw" style={{ gap: 12 }}>
            {(hoursForm || []).map((h, i) => (
              <div key={h.weekday} className="zw-row2" style={{ padding: "6px 0", borderBottom: "1px solid var(--z-line)" }}>
                <div style={{ width: 60 }}>
                  <b>{DAYS[h.weekday]}</b>
                </div>
                <ZToggle on={h.on} label={DAYS[h.weekday]} onChange={(on) => {
                  const next = [...hoursForm];
                  next[i].on = on;
                  setHoursForm(next);
                }} />
                {h.on && (
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input type="time" className="zk-input" style={{ width: 88, padding: "4px 6px", fontSize: 13 }} value={h.start} onChange={(e) => {
                      const next = [...hoursForm]; next[i].start = e.target.value; setHoursForm(next);
                    }} />
                    <span>–</span>
                    <input type="time" className="zk-input" style={{ width: 88, padding: "4px 6px", fontSize: 13 }} value={h.end} onChange={(e) => {
                      const next = [...hoursForm]; next[i].end = e.target.value; setHoursForm(next);
                    }} />
                  </div>
                )}
              </div>
            ))}
            <ZBtn disabled={savingHours || !hoursReady || !hoursForm} onClick={saveHours}>{savingHours ? "Saving…" : "Save working hours"}</ZBtn>
          </div>
        </ZSheet>
      )}
    </Scr>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ W11
export function W11({ go, back, ctx, say, params }) {
  const code = params.code; const L = useLoad(() => fetchBooking(ctx, code), [code], { enabled: Boolean(code && ctx.user), poll: 6000 });
  const [pin, setPin] = useState(["", "", "", ""]); const [pinErr, setPinErr] = useState(""); const [busy, setBusy] = useState(false); const [chat, setChat] = useState(false); const [sos, setSos] = useState(false);
  if (!ctx.user) return <Scr id="W11" title="Job card" onBack={back}><SignIn ctx={ctx} /></Scr>;
  if (!code) return <Scr id="W11" title="Job card" onBack={back}><EmptyCard title="No job selected" action="Open worker desk" onAction={() => go("W10")}>Open a job from your desk to see its card.</EmptyCard></Scr>;
  if (L.status === "loading") return <Scr id="W11" title="Job card" onBack={back}><Skeleton h={150} /><Skeleton h={90} /></Scr>;
  if (L.status === "error") return <Scr id="W11" title="Job card" onBack={back}><ErrorCard title="Couldn't load this job" message={L.error} onRetry={L.reload} /></Scr>;
  const b = L.data; const cn = b.customer?.name || (b.customer?.handle ? `@${b.customer.handle}` : "HOWDI customer"); const hidden = b.private?.hidden;
  const run = async (sub, body, msg) => { setBusy(true); setPinErr(""); try { await postBooking(ctx, code, sub, body); say(msg); await L.reload(true); setPin(["", "", "", ""]); } catch (e) { if (sub === "pin") { setPinErr(errMsg(e)); setPin(["", "", "", ""]); } else { say(errMsg(e)); if (String(sub).startsWith("reschedule")) await L.reload(true); } } setBusy(false); };
  const pinStr = pin.join(""); const arrived = b.state === "arrived";
  const primary = { requested: ["Accept job", () => run("accept", {}, "Accepted — waiting for the customer to confirm")], confirmed: ["I'm on the way", () => run("stage", { stage: "en_route" }, "Customer told you're on the way")], en_route: ["I've arrived", () => run("stage", { stage: "arrived" }, "Customer told you've arrived")],
    arrived: ["Start job", () => run("pin", { pin: pinStr }, "PIN verified — job started"), pinStr.length !== 4], in_progress: ["Mark job done", () => run("complete", {}, "Marked as done")] }[b.state];
  const waitMsg = { accepted: "Waiting for the customer to confirm", completed: "Waiting for the customer to confirm" }[b.state];
  const setDigit = (i, v) => { const c = v.replace(/\D/g, "").slice(-1); const n = [...pin]; n[i] = c; setPin(n); setPinErr(""); if (c && i < 3) document.getElementById(`zw-pin-${i + 1}`)?.focus(); };
  return (
    <Scr id="W11" title="Job card" onBack={back} right={<button type="button" className="zw-sos" aria-label="SOS" onClick={() => setSos(true)}>{ZI.shield}SOS</button>}>
      <ZList><ZRow avatar={<ZAvatar name={cn} size={40} />} title={cn} sub={`Number hidden · ${when(b.starts_at)}`} right={b.chat_open ? <button type="button" className="zw-rmini" aria-label="Chat" onClick={() => setChat(true)}>{ZI.msg}</button> : null} />
        {/* A1 W11: a booking with no area must never print a literal "undefined" — the segment is omitted instead. */}
        <ZRow icon={ZI.pin} title={hidden ? "Address hidden" : b.private?.location || b.area || "Address"} sub={hidden ? (b.state === "requested" ? "Shown after you accept and the customer confirms" : "Waiting for the customer to share it") : `Shown because you accepted${b.area ? ` · ${b.area}` : ""}`} /></ZList>
      <ZCard><div className="zw-notes"><div className="zk-rt" style={{ flex: 1 }}><span className="k">JOB NOTES</span><b style={{ fontSize: 15.5, fontWeight: 600 }}>{b.summary || "No notes added."}</b><small>You earn {rupee(b.worker_net ?? b.amount)}{b.payment?.method === "hpay" ? " · HPay" : " · customer pays you directly"}</small></div></div></ZCard>
      <h2 className="zw-h">Enter customer's Job PIN</h2>
      <div className="zw-pinbox">{pin.map((c, i) => <input key={i} id={`zw-pin-${i}`} inputMode="numeric" autoComplete="one-time-code" aria-label={`PIN digit ${i + 1}`} disabled={!arrived || Boolean(b.pin_entry?.locked_until)} value={c} onChange={(e) => setDigit(i, e.target.value)} />)}</div>
      {pinErr ? <ZNote kind="err">{pinErr}</ZNote> : <small style={{ color: "var(--z-muted)", fontSize: 12.5 }}>{arrived ? `Ask ${first(cn)} for the PIN at the door. The job starts once it matches.${b.pin_entry?.tries_left != null ? ` ${b.pin_entry.tries_left} tries left.` : ""}` : `Ask ${first(cn)} for the PIN at the door once you arrive. The job starts once it matches.`}</small>}
      {(() => { const rc = B.workerRescheduleCard(b.reschedule, Date.now()); if (!rc) return null; const can = (b.actions || []).includes("accept_reschedule");
        return <ZCard><div className="zw" style={{ gap: 10 }} data-testid="W11-resched">
          <b className="zw-b15">{first(cn)} asked to move this job</b>
          <ZKeyVal rows={[["Now", rc.original], ["Asked for", rc.proposed]]} />
          {rc.reason && <small style={{ color: "var(--z-muted)" }}>“{rc.reason}”</small>}
          <small style={{ color: "var(--z-muted)" }}>{rc.expiry} The booking stays at the current time until you accept.</small>
          {can && !rc.expired && <><ZBtn disabled={busy} onClick={() => run("reschedule/accept", {}, "Accepted — the booking time was changed")}>Accept new time</ZBtn>
            <ZBtn kind="sec" disabled={busy} onClick={() => run("reschedule/decline", { reason: "" }, "Declined — the booking stays as it is")}>Decline</ZBtn></>}
        </div></ZCard>; })()}
      {primary ? <ZBtn disabled={busy || primary[2]} onClick={primary[1]}>{primary[0]}</ZBtn> : waitMsg ? <ZNote kind="info">{waitMsg}</ZNote> : <ZBtn kind="sec" onClick={back}>Back to desk</ZBtn>}
      {b.state === "requested" && <ZLink onClick={() => run("decline", { reason: "Not available" }, "Declined")}>Decline this request</ZLink>}
      {["arrived", "in_progress"].includes(b.state) && <ZBtn kind="sec" onClick={() => say("Preview — sending quotes isn't connected yet")}>Send quote</ZBtn>}
      {chat && <ChatSheet ctx={ctx} code={code} onClose={() => setChat(false)} />}
      {sos && <ZSheet title="SOS" sub="In-app SOS isn't connected in this build." onClose={() => setSos(false)}><ZNote kind="err" icon={ZI.alert}>If you feel unsafe, leave and call emergency services now.</ZNote><a className="zk-btn pri full" href="tel:112" style={{ textDecoration: "none" }}>{ZI.phone}Call 112</a><ZBtn kind="ghost" onClick={() => setSos(false)}>Close</ZBtn></ZSheet>}
    </Scr>
  );
}

// ------------------------------------------------------------------------------------------------------------------------------------ W12
// This week = the last 7 days (today-6 … today, IST). Earned = closed jobs in that window: HPay jobs credit `worker_net` (ledger), direct-pay jobs are
// paid by the customer in cash (full amount). Recent jobs come from GET /worker/jobs?tab=history (closed bookings, newest first).
const istDate = (iso) => new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
const earnedOf = (b) => Number((b.payment?.method === "hpay" ? b.worker_net ?? b.amount : b.amount) || 0);
export function W12({ go, back, ctx, say }) {
  const L = useLoad(() => ctx.api(`${API}/worker/earnings`), [ctx.user?.id], { enabled: Boolean(ctx.user) });
  const H = useLoad(() => ctx.api(`${API}/worker/jobs?tab=history`).then((j) => (j.items || []).filter((b) => b.state === "closed")), [ctx.user?.id], { enabled: Boolean(ctx.user) && L.status === "ready" });
  if (!ctx.user) return <Scr id="W12" title="Earnings & payouts" onBack={back}><SignIn ctx={ctx} /></Scr>;
  if (L.status === "loading") return <Scr id="W12" title="Earnings & payouts" onBack={back}><Skeleton h={120} /><Skeleton h={160} /></Scr>;
  if (L.status === "error") return <Scr id="W12" title="Earnings & payouts" onBack={back}><ErrorCard title="Earnings didn't load" message={L.error} onRetry={L.reload} />{L.code === 403 || /worker/i.test(L.error) ? <ZBtn kind="sec" onClick={() => go("W09")}>Become a worker</ZBtn> : null}</Scr>;
  const s = L.data.summary || {}; const now = Date.now(); const from = now - 6 * 864e5;
  const hist = H.data || []; const wk = hist.filter((b) => Date.parse(b.starts_at) >= from - 864e5 && Date.parse(b.starts_at) <= now + 864e5 && new Date(b.starts_at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) >= new Date(from).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
  const total = wk.reduce((t, b) => t + earnedOf(b), 0); const me = first(ctx.user?.name || ctx.user?.full_name || ctx.user?.display_name || "");
  const recent = hist.slice(0, 5);
  const dayOf = (iso) => { const d = new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); return d === new Date(now).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) ? "Today" : new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short" }); };
  const cust = (b) => first(b.customer?.name || "") || "customer";
  return (
    <Scr id="W12" title="Earnings & payouts" onBack={back}>
      <div className="zk-teal" style={{ flexDirection: "column", alignItems: "flex-start", gap: 4, padding: 18, borderRadius: 20 }}><small>THIS WEEK · {istDate(from).toUpperCase().replace(/ \w+$/, "")}–{istDate(now).toUpperCase()}</small><b style={{ fontSize: 34, flex: "none" }}>{H.status === "ready" ? rupee(total) : "…"}</b><span>{H.status === "ready" ? `${wk.length} job${wk.length === 1 ? "" : "s"}${me ? ` · ${me}` : ""}` : H.status === "error" ? "Jobs didn't load" : "Counting your jobs…"}</span></div>
      <ZSection title="Recent jobs" action="Statements" onAction={() => say("Preview — statements aren't connected yet")}>
        {H.status === "loading" && <Skeleton h={120} />}
        {H.status === "error" && <ErrorCard title="Jobs didn't load" message={H.error} onRetry={H.reload} />}
        {H.status === "ready" && (recent.length ? <ZList>{recent.map((b) => <ZRow key={b.public_key} title={`${b.service} · ${cust(b)}`} sub={`${dayOf(b.starts_at)} · ${b.area || ""}`} right={<b style={{ fontSize: 16 }}>{rupee(earnedOf(b))}</b>} onClick={() => go("W11", { code: b.public_key })} />)}</ZList> : <EmptyCard title="No finished jobs yet">Your completed jobs will show here.</EmptyCard>)}
      </ZSection>
      <ZCard><div className="zw" style={{ gap: 12 }}>
        <ZRow icon={ZI.wallet} title="Payout account" sub={L.data.sandbox ? "No bank linked yet · test wallet, not payable" : "No bank linked yet"} right={L.data.sandbox ? <ZPreview>Test {rupee(s.available)}</ZPreview> : <b style={{ fontSize: 15 }}>{rupee(s.available)}</b>} />{/* the server's preview wallet is a sandbox balance, not earnings — never show it as available money */}
        <ZKeyVal rows={[["Pending settlement", rupee(s.pending)], ["Paid to you directly", rupee(s.paid_directly)]]} />
        <ZBtn disabled aria-disabled="true">Request payout</ZBtn><small className="zw-fine">Payouts are off: the payment gateway is not connected yet. Nothing can be transferred.</small></div></ZCard>
    </Scr>
  );
}
