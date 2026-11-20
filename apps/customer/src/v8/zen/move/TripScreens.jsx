// MOVE rider trip screens: M03 Assigned · M04 On trip · M05 Pay/rate · M06 Cancel / re-search
import { useEffect, useState } from "react";
import { ZI, ZCard, ZBtn, ZLink, ZNote, ZKeyVal, ZChips, ZPill, ZPreview, ZCheck, ZAvatar, ZProgress, ZSheet, ZField, ZArea, useZen } from "../ZenKit.jsx";
import { emergencyCallHref, shareMoveStatus } from "./moveActivity.mjs";
import { Screen, RouteMap, MoveProgress, PinBoxes, useMove, useRide, usePoll, useTick, rup, shortPlace, PREVIEW_MSG, SAFETY_MSG, payLabel } from "./moveCore.jsx";

const when = (v) => new Date(v).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" });
const NoRide = ({ id, title, go, back, text }) => <Screen id={id} title={title} onBack={back}>{() => <ZCard className="zmv-empty"><h2>No ride here</h2><p>{text}</p><NoRideBook /></ZCard>}</Screen>;
// R3-B R10: "Book a ride" returns to the Move root (home) — it never pushes a second M01.
const NoRideBook = () => { const z = useZen(); return <ZBtn full={false} onClick={() => z.home()}>Book a ride</ZBtn>; };
const Offer = ({ until }) => { const n = useTick(); const s = Math.max(0, Math.ceil((Date.parse(until) - n) / 1000)); return <small role="timer">{s ? `Offer open for ${s}s` : "Offer window ended — refreshing confirmed status…"}</small>; };

export function M03({ go, back, replace, say, params }) {
  const { act, refresh } = useMove(); usePoll(8000);
  const r = useRide(params, "customer", (x) => ["requested", "accepted"].includes(x.state), ["requested", "accepted"], "M03", replace);
  const [agree, setAgree] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  useEffect(() => { if (r?.state === "requested" && r.quote?.mode === "instant" && r.matching === "no_eligible_driver") replace("R07", { code: r.code }); }, [r?.code, r?.state, r?.matching]); // eslint-disable-line react-hooks/exhaustive-deps — nobody to offer the ride to: the approved "No autos nearby" screen
  if (!r) return <NoRide id="M03" title="Driver on the way" go={go} back={back} text="You have no ride waiting for a driver." />;
  const consent = async () => { setBusy(true); setErr(""); const x = await act(`/${r.code}/consent`, { fields: r.consent_fields }); setBusy(false); if (!x.ok) setErr(x.error); else refresh(true); };
  const finding = r.state === "requested";
  return <Screen id="M03" title={finding ? (r.matching === "no_eligible_driver" ? "No driver yet" : "Finding your driver") : "Driver on the way"} onBack={back}>{() => <>
    <RouteMap from={r.pickup} to={r.destination} dotted pill={finding ? "Matching in progress" : "Live ETA isn’t connected yet"} pillPos="tr" />
    {finding ? <ZCard><div className="zmv-who"><ZAvatar name="?" size={48} /><span className="n"><b>{r.matching === "no_eligible_driver" ? "No eligible driver right now" : "Waiting for a driver to accept"}</b><small>{r.quote?.vehicle_class} · {rup(r.quote?.fare?.total)}</small></span></div>
      <p className="zmv-fine" style={{ marginTop: 10 }}>{r.matching === "no_eligible_driver" ? "No eligible driver is available for this class and area. We won’t switch your vehicle class — you can wait or cancel." : "No driver has accepted yet. You can wait or cancel."}</p>{r.offer_expires_at && <Offer until={r.offer_expires_at} />}
      <ZBtn kind="sec" style={{ marginTop: 12 }} onClick={() => refresh(true)}>Refresh status</ZBtn></ZCard>
    : <ZCard><div className="zmv-who"><ZAvatar name={r.driver || "D"} size={48} /><span className="n"><b>{r.driver ? `@${r.driver}` : "Your driver"}</b><small>{[r.quote?.vehicle_class, r.plate].filter(Boolean).join(" · ") || "Plate shown after you both confirm"}</small></span></div>
      <div className="grid2" style={{ marginTop: 12 }}><ZBtn kind="sec" icon={ZI.phone} onClick={() => say(PREVIEW_MSG)}>Call</ZBtn><ZBtn kind="sec" icon={ZI.msg} onClick={() => say(PREVIEW_MSG)}>Message</ZBtn></div>
      <p className="zmv-fine" style={{ marginTop: 10 }}>Your number stays hidden. Calls and messages aren’t connected in Preview.</p></ZCard>}
    {err && <ZNote kind="err">{err}</ZNote>}
    {r.state === "accepted" && !r.customer_consent && <ZCard><b>Confirm what you share</b><ul className="zmv-fine" style={{ margin: "8px 0", paddingLeft: 18 }}>{(r.consent_fields || []).map((f) => <li key={f}>{String(f).replaceAll("_", " ")}</li>)}</ul><p className="zmv-fine">Shared only with your driver for this ride. Phones stay private.</p><div style={{ margin: "10px 0" }}><ZCheck checked={agree} onChange={setAgree}>I affirm these fields for this ride.</ZCheck></div><ZBtn disabled={!agree || busy} onClick={consent}>{busy ? "Confirming…" : "Confirm and show my PIN"}</ZBtn></ZCard>}
    {r.state === "accepted" && r.customer_consent && !r.pin && <ZNote>Waiting for your driver to confirm. Plate and PIN appear once you both have.</ZNote>}
    {r.pin && <ZCard className="zmv-pincard"><span className="zmv-kick">PICKUP PIN</span><div style={{ margin: "10px 0" }}><PinBoxes value={r.pin} /></div><b style={{ fontSize: 14 }}>Check the plate, then share only inside the vehicle</b>{r.pin_expires_at && <p className="zmv-fine" style={{ marginTop: 4 }}>Expires {when(r.pin_expires_at)}</p>}</ZCard>}
    <ZLink onClick={() => go("M06", { code: r.code })}>Cancel ride</ZLink>
  </>}</Screen>;
}

export function M04({ go, back, replace, say, params }) {
  const { refresh } = useMove(); usePoll(8000);
  const r = useRide(params, "customer", (x) => x.state === "in_trip", ["in_trip"], "M04", replace);
  const shareStatus = async () => {
    try {
      const result = await shareMoveStatus({
        title: "HOWDI ride update",
        text: "My HOWDI ride is in progress. Live location sharing is not available in this preview.",
        share: globalThis.navigator?.share?.bind(globalThis.navigator),
        writeText: globalThis.navigator?.clipboard?.writeText?.bind(globalThis.navigator.clipboard),
      });
      say(result === "shared" ? "Ride status shared." : result === "copied" ? "Ride status copied." : "Status sharing is unavailable in this browser.");
    } catch (error) {
      if (error?.name !== "AbortError") say(error?.message || "Ride status could not be shared.");
    }
  };
  if (!r) return <NoRide id="M04" title="On your trip" go={go} back={back} text="You have no trip in progress." />;
  return <Screen id="M04" bare dark={false} title="On your trip" needsData={false}>{() => <>
    <div className="zmv-bleed"><RouteMap tall from={r.pickup} to={r.destination} />
      <button type="button" className="zmv-ob" aria-label="Back" onClick={back}>{ZI.back}</button>
      <span className="zmv-mappill on zmv-tr"><i />On trip · PIN verified</span></div>
    <div className="zmv-sheetc">
      <div><span className="zmv-kick">ON TRIP</span><h1 style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.2, marginTop: 4 }}>To {shortPlace(r.destination, 34)}</h1><p className="zmv-fine" style={{ marginTop: 4 }}>Live tracking and arrival time aren’t connected in Preview.</p></div>
      <div className="grid2"><ZBtn kind="sec" icon={ZI.share} onClick={shareStatus}>Share status</ZBtn><ZBtn kind="danger" icon={ZI.alert} aria-label="Call emergency services at 112" onClick={() => { const href = emergencyCallHref("112"); if (href && typeof window !== "undefined") window.location.href = href; }}>SOS</ZBtn></div>
      <ZCard><ZKeyVal rows={[["Driver", [r.driver && `@${r.driver}`, r.plate].filter(Boolean).join(" · ") || "—"], ["From", shortPlace(r.pickup, 30) || "—"], [`Fixed fare · ${payLabel(r.quote?.payment)}`, rup(r.quote?.fare?.total)]]} /></ZCard>
      <ZBtn onClick={async () => { await refresh(true); say("Your driver completes the trip — this updates when they do."); }}>I’ve arrived</ZBtn>
    </div></>}</Screen>;
}

export function M05({ go, back, home, replace, say, params }) {
  const { act, refresh } = useMove();
  const r = useRide(params, "customer", (x) => x.state === "completed", ["completed"], "M05", replace);
  const [tip, setTip] = useState("0"); const [stars, setStars] = useState(5); const [touched, setTouched] = useState(false); const [tags, setTags] = useState([]); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  if (!r) return <NoRide id="M05" title="Trip complete" go={go} back={back} text="You have no completed trip to rate." />;
  const paid = r.payment_state === "paid";
  const done = async () => { setErr(""); if (touched) { setBusy(true); const x = await act(`/${r.code}/rating`, { stars }); setBusy(false); if (!x.ok) { setErr(x.error); return; } } await refresh(true); home(); };
  const first = r.driver ? `@${r.driver}` : "your driver";
  return <Screen id="M05" kicker="TRIP COMPLETE" title="You’ve arrived">{() => <>
    <ZCard><p style={{ fontSize: 13.5, color: "var(--z-muted)" }}>{r.quote?.vehicle_class}{r.driver ? ` with @${r.driver}` : ""} to {shortPlace(r.destination, 30)}</p>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, margin: "6px 0 10px" }}><span className="zmv-big">{rup(r.quote?.fare?.total)}</span><small style={{ fontWeight: 600 }}>Fare unchanged — as quoted</small></div>
      <div className="zk-chips"><ZPill kind={paid ? "ok" : "warn"}>{paid ? `✓ Paid · ${payLabel(r.quote?.payment)}` : `Payment ${String(r.payment_state || "pending").replaceAll("_", " ")}`}</ZPill>{r.quote?.payment !== "cash" && <ZPreview>Preview — payments not live</ZPreview>}</div>
      {!paid && r.quote?.payment === "cash" && <p className="zmv-fine" style={{ marginTop: 8 }}>Pay your driver in cash. They confirm receipt.</p>}</ZCard>
    <h2 className="zmv-h3">Add a tip for {first}</h2>
    <ZChips value={tip} onChange={(v) => { setTip(v); if (v !== "0") say("Preview — tips aren’t live yet; nothing is charged."); }} items={[["0", "₹0"], ["10", "₹10"], ["20", "₹20"]]} />
    <p className="zmv-fine">Tips go fully to the driver. Preview: tips aren’t connected yet, so nothing is sent.</p>
    <h2 className="zmv-h3">Rate your ride</h2>
    <div className="zmv-stars" role="radiogroup" aria-label="Rating">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} className={n <= stars ? "on" : ""} onClick={() => { setStars(n); setTouched(true); }}>{ZI.star}</button>)}</div>
    <ZChips multi value={tags} onChange={(k) => setTags((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]))} items={["Safe driving", "On time", `Clean ${String(r.quote?.vehicle_class || "ride").toLowerCase()}`, "Polite"]} />
    {err && <ZNote kind="err">{err}</ZNote>}
    <ZBtn disabled={busy} onClick={done}>{busy ? "Saving…" : "Done"}</ZBtn>
    <ZLink onClick={() => go("R08", { code: r.code })}>Trip receipt</ZLink>
  </>}</Screen>;
}

export function M06({ go, back, replace, home, say, params }) {
  const { act, refresh } = useMove(); usePoll(8000);
  const r = useRide(params, "customer", (x) => ["requested", "accepted", "cancelled", "expired"].includes(x.state), ["requested", "accepted", "cancelled", "expired"], "M06", replace);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [help, setHelp] = useState(false); const [kind, setKind] = useState("support"); const [why, setWhy] = useState(""); const [sent, setSent] = useState(""); const [herr, setHerr] = useState("");
  // Opens a real support case for staff review (POST /api/v8/rides/{code}/support). No chat, call, SOS or live sharing is involved.
  const sendHelp = async () => { if (why.trim().length < 3) { setHerr("Tell us what happened, in a few words."); return; } setBusy(true); setHerr(""); const x = await act(`/${r.code}/support`, { kind, reason: why.trim() }); setBusy(false); if (x.ok) setSent(x.json?.case || "opened"); else setHerr(x.error); };
  useEffect(() => { if (r?.state === "expired" && r.quote?.mode === "instant") replace("R07", { code: r.code }); }, [r?.code, r?.state]); // eslint-disable-line react-hooks/exhaustive-deps — no driver took an instant request: the approved "No autos nearby" screen
  if (!r) return <NoRide id="M06" title="Ride update" go={go} back={back} text="You have no ride to update." />;
  const live = ["requested", "accepted"].includes(r.state);
  const cancel = async () => { setBusy(true); setErr(""); const x = await act(`/${r.code}/cancel`, { reason: "Cancelled by rider", confirm: true }); setBusy(false); if (!x.ok) setErr(x.error); else refresh(true); };
  const vehicle = [r.quote?.vehicle_class, r.plate].filter(Boolean).join(" · ");
  return <Screen id="M06" title="Ride update" onBack={back}>{() => <>
    <ZCard><div className="zmv-who"><ZAvatar name={r.driver || "H"} size={48} /><span className="n"><b>{live ? (r.driver ? `@${r.driver}` : "Ride requested") : r.state === "expired" ? "Request expired" : "Ride cancelled"}</b><small>{vehicle || r.code}{r.quote?.scheduled_at ? ` · ${when(r.quote.scheduled_at)}` : ""}</small></span></div></ZCard>
    <div className="zmv-upd"><span className="ic">{live ? ZI.refresh : ZI.check}</span>
      <h2>{live ? (r.state === "requested" ? "Finding a driver" : "Driver assigned") : r.state === "expired" ? "No driver accepted in time" : "This ride was cancelled"}</h2>
      <p>{live ? `Same fare, no charge to you. ${r.quote?.vehicle_class} · ${rup(r.quote?.fare?.total)} to ${shortPlace(r.destination, 30)}.` : `No charge was made. ${r.reason || ""}`}</p>
      {live && <><MoveProgress label="Driver search progress" pct={r.state === "requested" ? 40 : 80} /><small className="zmv-fine">{r.matching === "no_eligible_driver" ? "No eligible driver right now — you can keep waiting." : "Checking for the best driver — status refreshes automatically."}</small></>}</div>
    {err && <ZNote kind="err">{err}</ZNote>}
    {live ? <><ZBtn onClick={() => { refresh(true); back(); }}>Keep searching</ZBtn><ZBtn kind="sec" disabled={busy} onClick={cancel}>{busy ? "Cancelling…" : "Cancel without fee"}</ZBtn></>
      : <><ZBtn onClick={home}>Book another ride</ZBtn><ZBtn kind="sec" onClick={home}>Done</ZBtn></>}
    <ZNote kind="shield">You’re never charged when a ride is cancelled before pickup. Your PIN is new for every driver. <button type="button" className="zk-link" onClick={() => { setHelp(true); setSent(""); setHerr(""); }}>Get help</button></ZNote>
    {help && <ZSheet title="Get help with this ride" sub="Staff review every report. No fee is charged automatically." onClose={() => setHelp(false)}>
      {sent ? <><ZNote kind="info">{sent === "opened" ? "Your report was sent for staff review." : `Report ${sent} was sent for staff review.`} If you are in danger, call 112.</ZNote><ZBtn onClick={() => setHelp(false)}>Done</ZBtn></> : <>
        <ZChips items={[["support", "Something else"], ["incident", "Safety issue"], ["fee_review", "Fare question"]]} value={kind} onChange={setKind} />
        <ZField label="What happened?"><ZArea value={why} maxLength={280} onChange={(e) => setWhy(e.target.value)} placeholder="A few words are enough" /></ZField>
        {herr && <ZNote kind="err">{herr}</ZNote>}
        <ZBtn disabled={busy} onClick={sendHelp}>{busy ? "Sending…" : "Send report"}</ZBtn></>}
    </ZSheet>}
  </>}</Screen>;
}
