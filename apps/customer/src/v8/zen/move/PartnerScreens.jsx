// MOVE partner screens: M09 Become a partner · M10 Driver desk
import { useState } from "react";
import { ZI, ZSteps, ZSection, ZList, ZRow, ZCard, ZBtn, ZNote, ZSheet, ZField, ZInput, ZArea, ZChips, ZCheck, ZToggle, ZLink, useZen } from "../ZenKit.jsx";
import { driverAvailability, driverOfferStatus } from "../../move/driverMove.mjs";
import { emergencyCallHref, shareMoveStatus } from "./moveActivity.mjs";
import { Screen, useMove, usePoll, useTick, rup, PREVIEW_MSG } from "./moveCore.jsx";
import { moduleSessionKey } from "../sessionRequest.mjs";

const DOCS = [
  ["Driving licence", "licence"],
  ["RC (registration)", "registration"],
  ["Commercial vehicle permit", "permit"],
  ["Vehicle insurance", "insurance"],
  ["Vehicle fitness & safety", "safety"],
  ["Driver photo / ID", "identity"],
  ["Bank for payouts (preview)", null],
];
const EDITABLE = ["draft", "info_requested", "rejected", "expired"];
const localInput = (v) => (Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v) - new Date(v).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : v || "");
const formOf = (a) => Object.fromEntries(Object.entries(a?.details || {}).map(([k, v]) => [k, k.endsWith("_until") ? localInput(v) : v]));
const toBase64 = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });

export function M09(props) {
  const { ctx } = useMove();
  // The vehicle form is private application data. Remount it across both account
  // and session changes so an open sheet or unsaved plate cannot carry to another user.
  const scope = `${moduleSessionKey(ctx)}:${ctx?.user?.id ?? "guest"}`;
  return <M09Application key={scope} {...props} />;
}

function M09Application({ go, back, say }) {
  const { data, act, refresh } = useMove();
  const [cls, setCls] = useState("Auto"); const [sheet, setSheet] = useState(null); const [form, setForm] = useState({}); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  return <Screen id="M09" title="Become a Move partner" onBack={back}>{() => {
    const apps = data?.applications || []; const a = apps.find((x) => x.vehicle_class === cls); const kinds = a?.document_kinds || [];
    const editable = !a || EDITABLE.includes(a.state); const approved = a?.state === "approved";
    const stat = (k) => (!k ? ["Not available yet", false] : kinds.includes(k) ? [approved ? "Verified" : a.state === "submitted" || a.state === "in_review" ? "In review" : "On file", true] : ["", false]);
    const done = DOCS.filter(([, k]) => k && kinds.includes(k)).length;
    const openDetails = () => { setForm(formOf(a)); setErr(""); setSheet("details"); };
    const saveDetails = async () => { setBusy(true); setErr(""); const iso = Object.fromEntries(["licence_until", "permit_until", "insurance_until"].map((k) => [k, form[k] ? new Date(form[k]).toISOString() : ""]));
      const r = await act("/application", { ...form, ...iso, vehicle_class: cls }, "PUT"); setBusy(false); if (!r.ok) { setErr(r.error); return; } await refresh(true); setSheet(null); say("Draft saved. Now add your documents."); };
    const upload = async (kind, file) => { if (!file) return; if (file.size > 1024 * 1024) { setErr("Choose a PNG or JPEG up to 1 MB."); return; } setBusy(true); setErr("");
      try {
        const image = await toBase64(file);
        const r = await act(`/applications/${a.code}/document`, { kind, image });
        if (!r.ok) { setErr(r.error); return; }
        await refresh(true); setSheet(null); say("Document saved (synthetic test documents only).");
      } catch {
        setErr("The selected file couldn’t be read. Choose a PNG or JPEG and try again.");
      } finally { setBusy(false); }
    };
    const cont = async () => { if (!a) { openDetails(); return; } if (approved) { go("M10"); return; }
      if (editable) { setBusy(true); const r = await act(`/applications/${a.code}/submit`, {}); setBusy(false); if (!r.ok) { setErr(r.error); return; } await refresh(true); say("Submitted for staff verification."); return; }
      say(`Verification is ${String(a.state).replaceAll("_", " ")} — staff review is in progress.`); };
    return <>
      <ZSteps steps={["Documents", "Vehicle", "Training", "Go live"]} current={approved ? 3 : 0} />
      <ZChips value={cls} onChange={setCls} items={["Auto", "Cab"]} />
      <ZSection title="Your documents" action={`${done} of 6 done`}>
        <ZList>{DOCS.map(([label, k]) => { const [s, ok] = stat(k); return <ZRow key={label} tile={false} icon={<span className={`zmv-chk${ok ? "" : " off"}`}>{ok ? ZI.check : ZI.clock}</span>} title={label}
          right={s ? <span className="zmv-state">{s}</span> : <button type="button" className="zk-btn sec" style={{ minHeight: 34, padding: "6px 16px", fontSize: 13 }} disabled={k && !editable} onClick={() => (!k ? say(PREVIEW_MSG) : !a ? (say("Save your vehicle details first."), openDetails()) : setSheet(k))}>Add</button>} />; })}</ZList></ZSection>
      {a && <ZNote kind={a.state === "rejected" ? "err" : "info"}>Status: {String(a.state).replaceAll("_", " ")} · {a.zone}.{a.reason ? ` Staff: ${a.reason}` : ""}</ZNote>}
      {err && !sheet && <ZNote kind="err">{err}</ZNote>}
      <div className="zmv-ws2"><span><b>Women Special partner</b><small>Women drivers take women riders. Not open in this pilot.</small></span><ZToggle on={false} disabled label="Women Special partner" /></div>
      {a && editable && <ZBtn kind="sec" onClick={openDetails}>Edit vehicle details</ZBtn>}
      <ZBtn disabled={busy} onClick={cont}>{busy ? "Working…" : !a ? "Continue" : approved ? "Open driver desk" : editable ? "Submit for verification" : "Continue"}</ZBtn>
      {sheet === "details" && <ZSheet title="Vehicle details" sub={`${cls} · synthetic test details only`} onClose={() => setSheet(null)}>
        {[["plate", "Plate", "text"], ["licence_until", "Licence valid until", "datetime-local"], ["permit_until", "Permit valid until", "datetime-local"], ["insurance_until", "Insurance valid until", "datetime-local"]].map(([k, l, t]) => <ZField key={k} label={l}><ZInput type={t} value={form[k] || ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></ZField>)}
        <ZCheck checked={form.age_confirmed} onChange={(v) => setForm({ ...form, age_confirmed: v })}>I am at least 18.</ZCheck>
        <ZCheck checked={form.declaration} onChange={(v) => setForm({ ...form, declaration: v })}>These documents and vehicle details are accurate for preview verification.</ZCheck>
        {err && <ZNote kind="err">{err}</ZNote>}<ZBtn disabled={busy || !editable} onClick={saveDetails}>{busy ? "Saving…" : "Save draft"}</ZBtn></ZSheet>}
      {sheet && sheet !== "details" && <ZSheet title="Add document" sub="PNG or JPEG up to 1 MB. Use synthetic test documents only." onClose={() => setSheet(null)}>
        <ZField label={DOCS.find(([, k]) => k === sheet)?.[0]}><input className="zk-input" type="file" accept="image/png,image/jpeg" disabled={busy} onChange={(e) => upload(sheet, e.target.files?.[0])} /></ZField>
        {err && <ZNote kind="err">{err}</ZNote>}</ZSheet>}
    </>; }}</Screen>;
}

export function M10({ go, back, say, ctx }) {
  const { data, act, refresh } = useMove(); usePoll(8000); const now = useTick();
  const [busy, setBusy] = useState(""); const [err, setErr] = useState(""); const z = useZen();
  const [supportOpen, setSupportOpen] = useState(false); const [supportRideCode, setSupportRideCode] = useState("");
  const [supportKind, setSupportKind] = useState("support"); const [supportReason, setSupportReason] = useState("");
  const [supportError, setSupportError] = useState(""); const [supportCase, setSupportCase] = useState("");
  const first = String(ctx.user?.name || ctx.user?.username || "").trim().split(/\s+/)[0];
  const apps = data?.applications || []; const a = apps.find((x) => x.state === "approved") || apps[0];
  const st = a ? driverAvailability(a) : null;
  const toggle = async () => { if (!st?.canToggle) return; setBusy("tog"); setErr(""); const r = await act(`/applications/${a.code}/availability`, { available: !a.available }); setBusy(""); if (!r.ok) setErr(r.error); else refresh(true); };
  const offers = (data?.offers || []).filter((o) => driverOfferStatus(o, now) === "active");
  const trips = (data?.rides || []).filter((r) => r.side === "driver");
  const live = trips.filter((r) => ["accepted", "in_trip"].includes(r.state));
  const respond = async (o, accept) => { setBusy(o.code); setErr(""); const r = await act(`/${o.code}/${accept ? "accept" : "decline"}`, {}); setBusy(""); if (!r.ok) { setErr(r.error); refresh(true); return; } await refresh(true); if (accept) go("M11", { code: o.code }); };
  const openSupport = () => {
    if (!trips.length) { say("A ride must be available on your driver desk before you can open a ride support case."); return; }
    setSupportRideCode(trips[0].code); setSupportReason(""); setSupportError(""); setSupportCase(""); setSupportOpen(true);
  };
  const sendSupport = async () => {
    const reason = supportReason.trim();
    if (reason.length < 3) { setSupportError("Tell us what happened, in a few words."); return; }
    if (!trips.some((ride) => ride.code === supportRideCode)) { setSupportError("Choose a ride on your driver desk."); return; }
    setBusy("support"); setSupportError("");
    const result = await act(`/${supportRideCode}/support`, { kind: supportKind, reason });
    setBusy("");
    if (!result.ok) { setSupportError(result.error); return; }
    setSupportCase(result.json?.case || "opened");
    setSupportReason("");
    await refresh(true);
  };
  const shareStatus = async () => {
    const text = live.some((ride) => ride.state === "in_trip")
      ? "My HOWDI ride is in progress. Live location sharing is not available in this preview."
      : live.length
        ? "A HOWDI ride is assigned to me. Live location sharing is not available in this preview."
        : "I’m using the HOWDI driver desk. Live location sharing is not available in this preview.";
    try {
      const result = await shareMoveStatus({
        title: "HOWDI ride update",
        text,
        share: globalThis.navigator?.share?.bind(globalThis.navigator),
        writeText: globalThis.navigator?.clipboard?.writeText?.bind(globalThis.navigator.clipboard),
      });
      say(result === "shared" ? "Ride status shared." : result === "copied" ? "Ride status copied." : "Status sharing is unavailable in this browser.");
    } catch (error) {
      if (error?.name !== "AbortError") say(error?.message || "Ride status could not be shared.");
    }
  };
  return <Screen id="M10" kicker={`DRIVER DESK${a ? ` · ${String(a.vehicle_class).toUpperCase()}` : ""}`} title={first ? `Hi ${first}` : "Driver desk"} rootBack={z.depth === 1 && ctx.hasExit ? back : undefined}
    right={st && <span className="zmv-online">{a.available ? "Online" : "Offline"}<ZToggle on={a.available} disabled={!st.canToggle || busy === "tog"} onChange={toggle} label="Online for rides" /></span>}>{() => <>
    {!a && <ZCard className="zmv-empty"><h2>Driver onboarding required</h2><p>Start an Auto or Cab application before going online.</p><ZBtn full={false} onClick={() => go("M09")}>Become a Move partner</ZBtn></ZCard>}
    {a && !st.canToggle && <ZNote kind="info">{st.title}. {st.detail} <button type="button" className="zk-link" onClick={() => go("M09")}>Open application</button></ZNote>}
    {a && st.canToggle && <ZNote kind="info">{st.detail}</ZNote>}
    {err && <ZNote kind="err">{err}</ZNote>}
    {a && <div className="grid2"><ZCard onClick={() => go("M12")}><small style={{ color: "var(--z-muted)" }}>Driver rides</small><div className="zmv-big" style={{ fontSize: 28 }}>{trips.length}</div></ZCard>
      <button type="button" className="zmv-teal" onClick={() => go("M12")}><small>Earned today</small><b>—</b><small>Settlement status only</small></button></div>}
    {a && (offers.length ? offers.map((o) => <div className="zmv-offer" key={o.code}>
      <div className="h"><span>NEW RIDE OFFER</span><span role="timer">{Math.max(0, Math.ceil((Date.parse(o.offer_expires_at) - now) / 1000))}s left</span></div>
      <div className="p"><i />Pickup — shown after you both confirm</div><div className="p"><i className="sq" />Destination — shown after you both confirm</div>
      <div className="f"><span>{o.quote?.zone} · {o.quote?.vehicle_class}<br />Server quote · not an earnings promise</span><b>{rup(o.quote?.fare?.total)}</b></div>
      <div className="bt"><ZBtn kind="ghost" disabled={!!busy} onClick={() => respond(o, false)}>Decline</ZBtn><ZBtn disabled={!!busy} onClick={() => respond(o, true)}>{busy === o.code ? "Working…" : "Accept"}</ZBtn></div></div>)
      : <ZCard><b>No active offers</b><p className="zmv-fine" style={{ marginTop: 4 }}>{a.available ? "You’re online. New offers appear here automatically." : "Go online to receive ride offers."}</p></ZCard>)}
    {live.length > 0 && <ZSection title="Your rides"><ZList>{live.map((r) => <ZRow key={r.code} icon={ZI.car} title={r.state === "in_trip" ? "Trip active" : "Navigate to pickup"} sub={`${r.code} · ${r.quote?.vehicle_class}`} right={rup(r.quote?.fare?.total)} chev onClick={() => go("M11", { code: r.code })} />)}</ZList></ZSection>}
    <ZSection title="Safety tools"><div className="zmv-safe"><button type="button" className="sos" aria-label="Call emergency services at 112" onClick={() => { const href = emergencyCallHref("112"); if (href && typeof window !== "undefined") window.location.href = href; }}>{ZI.alert}SOS</button><button type="button" onClick={shareStatus}>{ZI.share}Share status</button><button type="button" onClick={openSupport}>{ZI.phone}Ride support</button></div></ZSection>
    {(z.depth > 1 || ctx.hasExit) && <ZLink onClick={back}>Back</ZLink>}
    {supportOpen && <ZSheet title="Ride support" sub="A report goes to staff for review. No automatic fee or emergency dispatch is created." onClose={() => setSupportOpen(false)}>
      {supportCase ? <><ZNote kind="info">{supportCase === "opened" ? "Your report was sent for staff review." : `Report ${supportCase} was sent for staff review.`} If you are in danger, call 112.</ZNote><ZBtn onClick={() => setSupportOpen(false)}>Done</ZBtn></> : <>
        <ZField label="Ride"><select className="zk-input" value={supportRideCode} onChange={(event) => setSupportRideCode(event.target.value)}>{trips.map((ride) => <option key={ride.code} value={ride.code}>{ride.state.replaceAll("_", " ")} · {ride.code}</option>)}</select></ZField>
        <ZChips items={[["support", "Something else"], ["incident", "Safety issue"], ["fee_review", "Fare question"]]} value={supportKind} onChange={setSupportKind} />
        <ZField label="What happened?"><ZArea value={supportReason} maxLength={280} onChange={(event) => setSupportReason(event.target.value)} placeholder="A few words are enough" /></ZField>
        {supportError && <ZNote kind="err">{supportError}</ZNote>}
        <ZBtn disabled={busy === "support"} onClick={sendSupport}>{busy === "support" ? "Sending…" : "Send report"}</ZBtn>
      </>}
    </ZSheet>}
  </>}</Screen>;
}
