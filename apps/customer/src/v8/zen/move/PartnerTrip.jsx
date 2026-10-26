// MOVE partner screens: M11 Driver trip · M12 Earnings
import { useRef, useState } from "react";
import { ZI, ZSection, ZList, ZRow, ZCard, ZBtn, ZNote, ZCheck, ZAvatar, ZBar, ZPreview, ZPreviewBanner, ZLink } from "../ZenKit.jsx";
import { driverTripTitle } from "../../move/driverMove.mjs";
import { summarise, completedDriverRides } from "../../move/driverEarnings.mjs";
import { Screen, RouteMap, useMove, usePoll, rup, shortPlace, PREVIEW_MSG, SAFETY_MSG } from "./moveCore.jsx";

export function M11({ go, back, say, params }) {
  const { data, act, refresh } = useMove(); usePoll(6000);
  const rides = (data?.rides || []).filter((r) => r.side === "driver");
  const r = (params?.code && rides.find((x) => x.code === params.code)) || (!params?.code && rides.find((x) => ["accepted", "in_trip"].includes(x.state))) || null;
  const [pin, setPin] = useState(["", "", "", ""]); const refs = [useRef(), useRef(), useRef(), useRef()];
  const [agree, setAgree] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const run = async (path, body, okMsg) => { setBusy(true); setErr(""); const x = await act(`/${r.code}/${path}`, body); setBusy(false); if (!x.ok) { setErr(x.error); return false; } await refresh(true); if (okMsg) say(okMsg); return true; };
  if (!r) return <Screen id="M11" title="Driver trip" onBack={back}>{() => <ZCard className="zmv-empty"><h2>No active trip</h2><p>Accept a ride offer on your driver desk to start a trip.</p><ZBtn full={false} onClick={() => go("M10")}>Driver desk</ZBtn></ZCard>}</Screen>;
  const setDigit = (i, v) => { const d = v.replace(/\D/g, "").slice(-1); setPin((p) => p.map((x, j) => (j === i ? d : x))); if (d && i < 3) refs[i + 1].current?.focus(); };
  const code = pin.join(""); const rider = r.customer ? `@${r.customer}` : "Rider";
  const revealed = r.driver_consent && r.pickup;
  return <Screen id="M11" bare needsData={false}>{() => <>
    <div className="zmv-bleed"><RouteMap tall from="" to={revealed ? r.pickup : ""} />
      <button type="button" className="zmv-ob" aria-label="Back" onClick={back}>{ZI.back}</button>
      <button type="button" className="zmv-sosb zmv-tr" onClick={() => say(SAFETY_MSG)}>{ZI.alert}SOS</button></div>
    <div className="zmv-sheetc">
      <div className="zmv-who"><ZAvatar name={rider} size={48} /><span className="n"><span className="zmv-kick">{driverTripTitle(r).toUpperCase()}</span><b>{rider}</b><small>Number hidden · calls aren’t connected in Preview</small></span>
        <button type="button" className="zk-ib" aria-label="Call rider" onClick={() => say(PREVIEW_MSG)}>{ZI.phone}</button></div>
      {err && <ZNote kind="err">{err}</ZNote>}
      {r.state === "accepted" && !r.driver_consent && <ZCard><b>Confirm what you share</b><ul className="zmv-fine" style={{ margin: "8px 0", paddingLeft: 18 }}>{(r.consent_fields || []).map((f) => <li key={f}>{String(f).replaceAll("_", " ")}</li>)}</ul><div style={{ margin: "10px 0" }}><ZCheck checked={agree} onChange={setAgree}>I affirm these fields for this ride.</ZCheck></div><ZBtn disabled={!agree || busy} onClick={() => run("consent", { fields: r.consent_fields })}>Confirm</ZBtn></ZCard>}
      {r.state === "accepted" && r.driver_consent && !r.plate && <ZNote>Waiting for the rider to confirm. Pickup details and PIN entry unlock after that.</ZNote>}
      {r.state === "accepted" && r.plate && <ZCard><b>Enter rider’s PIN to start</b>
        <div className="zmv-pin" style={{ margin: "12px 0" }}>{pin.map((d, i) => <input key={i} ref={refs[i]} inputMode="numeric" maxLength={1} aria-label={`PIN digit ${i + 1}`} value={d} onChange={(e) => setDigit(i, e.target.value)} onKeyDown={(e) => e.key === "Backspace" && !d && i > 0 && refs[i - 1].current?.focus()} />)}</div>
        <p className="zmv-fine">Ask {rider} for the PIN once they are inside the vehicle.</p></ZCard>}
      {r.state === "in_trip" && <ZNote kind="shield">Pickup PIN verified. Trip is active — live route guidance isn’t connected in Preview.</ZNote>}
      {r.state === "completed" && <ZNote kind="info">Trip completed · settlement {String(r.payout_state || "pending").replaceAll("_", " ")}.</ZNote>}
      {revealed && <ZCard><div className="zk-kv"><div><span>Pickup</span><b>{r.pickup}</b></div>{r.destination && <div><span>Destination</span><b>{shortPlace(r.destination, 32)}</b></div>}<div><span>Fare</span><b>{rup(r.quote?.fare?.total)}</b></div></div></ZCard>}
      {r.state === "completed" && r.quote?.payment === "cash" && !["paid", "refunded"].includes(r.payment_state) && <ZBtn disabled={busy} onClick={() => run("cash", {}, "Test cash receipt recorded.")}>Mark test cash received</ZBtn>}
      <div className="grid2"><ZBtn kind="sec" icon={ZI.nav} onClick={() => say("Use your own navigation app — HOWDI doesn’t provide route guidance in this pilot.")}>Navigate</ZBtn>
        {r.state === "accepted" ? <ZBtn disabled={busy || code.length < 4 || !r.plate} onClick={async () => { if (await run("start", { pin: code })) setPin(["", "", "", ""]); }}>Start trip</ZBtn>
          : r.state === "in_trip" ? <ZBtn disabled={busy} onClick={() => run("complete", {}, "Trip completed.")}>Complete trip</ZBtn>
          : <ZBtn onClick={() => go("M10")}>Driver desk</ZBtn>}</div>
    </div></>}</Screen>;
}

export function M12({ go, back, say }) {
  const { data } = useMove();
  const trips = completedDriverRides(data?.rides);
  const sm = summarise(data?.rides);
  const sNote = [sm.settle.held && `${sm.settle.held} on hold`, sm.settle.released && `${sm.settle.released} released for review`, sm.settle.other && `${sm.settle.other} pending`].filter(Boolean).join(" · ");
  return <Screen id="M12" title="Earnings" onBack={back}>{() => <>
    <ZPreviewBanner>Preview — payouts aren’t connected. These are fares of rides you completed, not money received.</ZPreviewBanner>
    <ZCard data-testid="M12-summary"><div className="zmv-wk"><span style={{ color: "var(--z-muted)", fontSize: 13.5 }}>Last 7 days<br />{sm.weekCount} completed {sm.weekCount === 1 ? "ride" : "rides"}</span><span className="tot">{rup(sm.week)}</span></div>
      {sm.hasDated ? <div style={{ marginTop: 14 }}><ZBar values={sm.days.map((d) => d.total / 100)} labels={sm.days.map((d) => d.label)} /></div> : <p className="zmv-fine" style={{ marginTop: 10 }}>{sm.count ? "Daily bars appear once the server reports completion dates." : "No completed rides yet."}</p>}
      <p className="zmv-fine" style={{ marginTop: 8 }}>All time: {rup(sm.total)} across {sm.count} {sm.count === 1 ? "ride" : "rides"}{sNote ? ` · ${sNote}` : ""}</p></ZCard>
    <ZSection title="Payouts"><ZNote>Payouts to your bank aren’t available yet. Each ride below shows its settlement status exactly as the server reports it.</ZNote></ZSection>
    <ZSection title="Your completed rides">{trips.length ? <ZList>{trips.map((r) => <ZRow key={r.code} icon={ZI.car} title={`${r.quote?.vehicle_class} · ${r.code}`} sub={`Settlement ${String(r.payout_state || "pending").replaceAll("_", " ")} · ${String(r.payment_state || "").replaceAll("_", " ")}`} right={rup(r.quote?.fare?.total)} chev onClick={() => go("M11", { code: r.code })} />)}</ZList>
      : <ZNote>No completed rides yet. Settlement status shows here once you finish one.</ZNote>}</ZSection>
        <ZLink onClick={() => say("Preview — support chat isn’t connected yet")}>Payout question? Talk to support {ZI.chev}</ZLink>
  </>}</Screen>;
}
