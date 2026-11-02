// A4 states — Move: R07 No autos nearby · R08 Trip receipt (approved Zen V2 amendments, built from the frames).
// Real data and actions through the existing Rides preview API (see moveCore.jsx): GET /api/v8/rides · POST /quote · POST /bookings · POST /:code/cancel · POST /:code/support.
// Fares are fixed paise amounts (base + optional scheduled + service); the pilot has no distance, duration or start/end times, so none are shown.
import { useEffect, useState } from "react";
import { ZI, ZBtn, ZCard, ZChips, ZNote, ZSheet, ZField, ZInput, ZArea, ZMap, ZPill } from "../ZenKit.jsx";
import { ZrTop, ZrSafe, ZrPrev, ZrHead, ZrHelp, ZrGetHelp, ZrEmpty, ZG, useCountdown, useOnline, ZrOffline, mmss, fmtClock, fmtDate, isSameDayIST } from "../zr/zrKit.jsx";
import { Screen, useMove, useRide, usePoll, rup, shortPlace, VEH_ICON, payLabel } from "./moveCore.jsx";

const Wrap = ({ children }) => <div className="zr zr-body" style={{ display: "contents" }}>{children}</div>;
const dayTime = (v) => { const c = fmtClock(v); if (!c) return ""; return isSameDayIST(Date.parse(v)) ? `Today · ${c}` : `${fmtDate(v, { weekday: "short", day: "numeric", month: "short" })} · ${c}`; };
const NOUN = { Auto: "autos", Cab: "cabs", Bike: "bikes" };
const NoRide = ({ id, title, text, home, back }) => <Screen id={id} title={title} onBack={back}>{() => <Wrap><ZrEmpty icon={ZG.truck} title="No ride here" action="Back to Move" onAction={home}>{text}</ZrEmpty></Wrap>}</Screen>;
const pad2 = (n) => String(n).padStart(2, "0");
const localInput = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };

// ---- R07 · No autos nearby ------------------------------------------------------------------------------------------------------------------
export function R07({ go, back, replace, home, ctx, params }) {
  const { act, refresh, config, setDraft } = useMove(); usePoll(8000);
  const online = useOnline();
  const r = useRide(params, "customer", (x) => (x.state === "requested" && x.quote?.mode === "instant") || (x.state === "expired" && x.quote?.mode === "instant"), ["requested", "expired"], "R07", replace);
  const [cd, startCd] = useCountdown(); const [busy, setBusy] = useState(""); const [err, setErr] = useState(""); const [note, setNote] = useState("");
  const [fares, setFares] = useState({}); const [ask, setAsk] = useState(null); // ask: {kind:"switch", name} | {kind:"cancel"}
  const [sched, setSched] = useState(false); const [at, setAt] = useState(""); const [sq, setSq] = useState(null); const [sbusy, setSbusy] = useState(false); const [serr, setSerr] = useState("");
  const code = r?.code; const state = r?.state; const waiting = state === "requested" && r?.matching !== "no_eligible_driver";
  useEffect(() => { startCd(60); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (code && waiting) replace("M03", { code }); }, [code, waiting]); // eslint-disable-line react-hooks/exhaustive-deps — a driver appeared: back to the live ride
  const cls = r?.quote?.vehicle_class || "Auto";
  const others = (config?.modes || []).filter((m) => m.enabled && m.name !== cls);
  const otherKey = others.map((m) => m.name).join("|");
  useEffect(() => { // real fares for the other open vehicle classes (same quote call as the booking screen)
    if (!code || !config) return undefined; let off = false;
    Promise.all(others.map(async (m) => { const q = await act("/quote", { mode: "instant", zone: config.zone, pickup: r.pickup, destination: r.destination, vehicle_class: m.name, accessibility: r.quote?.accessibility || "none", payment: r.quote?.payment || "hpay_test" }); return [m.name, q.ok ? { q: q.json } : { error: q.error }]; }))
      .then((rows) => { if (!off) setFares(Object.fromEntries(rows)); });
    return () => { off = true; }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, otherKey, Boolean(config)]);
  if (!r) return <NoRide id="R07" title="Ride update" back={back} home={home} text="You have no ride that is waiting for a driver." />;
  const live = state === "requested"; const fare = rup(r.quote?.fare?.total); const noun = NOUN[cls] || `${cls} rides`;
  const bookAgain = async () => { // a new instant request, same class / places / payment (only after the earlier one ended)
    const q = await act("/quote", { mode: "instant", zone: config.zone, pickup: r.pickup, destination: r.destination, vehicle_class: cls, accessibility: r.quote?.accessibility || "none", payment: r.quote?.payment || "hpay_test" });
    if (!q.ok) return q; const b = await act("/bookings", { quote_code: q.json.code, request_key: crypto.randomUUID() });
    if (b.ok) { await refresh(true); replace("M03", { code: b.json?.ride?.code }); } return b;
  };
  const tryAgain = async () => {
    if (cd > 0 || busy) return; setBusy("retry"); setErr(""); setNote("");
    if (live) { await refresh(true); setNote("Still no autos nearby. We'll keep looking while this request is open."); startCd(60); }
    else { const b = await bookAgain(); if (!b.ok) { setErr(b.error); startCd(60); } }
    setBusy("");
  };
  const cancel = async () => { setBusy("cancel"); setErr(""); const x = await act(`/${r.code}/cancel`, { reason: "Cancelled by rider", confirm: true }); setBusy(""); setAsk(null); if (!x.ok) setErr(x.error); else await refresh(true); };
  const switchTo = async (name) => {
    setBusy("switch"); setErr("");
    if (live) { const x = await act(`/${r.code}/cancel`, { reason: `Switched to ${name}`, confirm: true }); if (!x.ok) { setBusy(""); setAsk(null); setErr(x.error); return; } }
    setDraft({ pickup: r.pickup, destination: r.destination, vehicle: name, payment: r.quote?.payment || "hpay_test" });
    setBusy(""); setAsk(null); replace("M02"); refresh(true);
  };
  const seeFare = async () => {
    setSbusy(true); setSerr(""); setSq(null);
    const x = await act("/quote", { mode: "scheduled", scheduled_at: new Date(at).toISOString(), zone: config.zone, pickup: r.pickup, destination: r.destination, vehicle_class: cls, accessibility: r.quote?.accessibility || "none", payment: r.quote?.payment || "hpay_test" });
    setSbusy(false); if (x.ok) setSq(x.json); else setSerr(x.error);
  };
  const bookLater = async () => {
    setSbusy(true); setSerr("");
    const b = await act("/bookings", { quote_code: sq.code, request_key: crypto.randomUUID() });
    if (!b.ok) { setSbusy(false); setSerr(b.error); return; }
    if (live) await act(`/${r.code}/cancel`, { reason: "Rescheduled for later", confirm: true }); // the new booking exists; close the instant request
    await refresh(true); setSbusy(false); setSched(false); replace("M03", { code: b.json?.ride?.code });
  };
  const minMs = Date.now() + 31 * 60000, maxMs = Date.now() + 7 * 864e5 - 60000;
  const atOk = at && Date.parse(at) >= minMs - 60000 && Date.parse(at) <= maxMs;
  return (
    <Screen id="R07" title="Ride update" onBack={back}>{() => <Wrap>
      {!online && <ZrOffline />}
      <ZCard className="zr-card"><ZrTop icon={ZI.pin} title={`No ${noun} nearby right now`}>
        <p>It's busy around {shortPlace(r.pickup, 30)}. {cls} · {fare} to {shortPlace(r.destination, 30)}.</p>
        <ZrSafe>You were not charged.</ZrSafe></ZrTop></ZCard>
      {err && <ZNote kind="err">{err}</ZNote>}
      {note && <ZNote kind="info">{note}</ZNote>}
      <ZBtn className="zr-cdbtn" disabled={Boolean(busy)} aria-disabled={cd > 0 || Boolean(busy)} onClick={tryAgain}>{busy === "retry" ? "Checking…" : cd > 0 ? <>Try again in 1 min<span className="zr-cd" role="timer" aria-label={`${cd} seconds left`}>{mmss(cd)}</span></> : "Try again"}</ZBtn>
      <ZrHead title="Other ways to go" />
      <div className="zk-card zk-list zr-list">
        {others.map((m) => { const f = fares[m.name]; return <button key={m.name} type="button" className="zr-link-row" onClick={() => setAsk({ kind: "switch", name: m.name })}>
          <span className="zk-ric tile">{VEH_ICON[m.name] || ZI.car}</span><span className="zk-rt"><b>Try {m.name}</b><small>{f?.error ? "Fare unavailable right now" : f?.q ? "Fare is fixed — no surprises" : "Checking the fare…"}</small></span>{f?.q && <span className="zk-rr">{rup(f.q.fare?.total)}</span>}</button>; })}
        <button type="button" className="zr-link-row" onClick={() => { setSched(true); setSq(null); setSerr(""); }}><span className="zk-ric tile">{ZI.calendar}</span><span className="zk-rt"><b>Schedule for later</b><small>Pick a time, we'll book ahead</small></span><span className="zk-rch">{ZI.chev}</span></button>
      </div>
      <ZrHelp>{live && <><button type="button" className="zk-link" onClick={() => setAsk({ kind: "cancel" })}>Cancel request</button> · </>}<ZrGetHelp ctx={ctx} /></ZrHelp>
      {ask?.kind === "switch" && <ZSheet title={`Switch to ${ask.name}?`} sub={live ? `We'll cancel this ${cls} request first. It's free. Then you'll see the ${ask.name} fare and can book it.` : `You'll see the ${ask.name} fare next and can book it.`} onClose={() => setAsk(null)}>
        <div className="zr-actions"><ZBtn disabled={busy === "switch"} onClick={() => switchTo(ask.name)}>{busy === "switch" ? "Switching…" : `Switch to ${ask.name}`}</ZBtn><ZBtn kind="sec" onClick={() => setAsk(null)}>Keep waiting</ZBtn></div></ZSheet>}
      {ask?.kind === "cancel" && <ZSheet title="Cancel this request?" sub="It's free. You won't be charged." onClose={() => setAsk(null)}>
        <div className="zr-actions"><ZBtn kind="danger" disabled={busy === "cancel"} onClick={cancel}>{busy === "cancel" ? "Cancelling…" : "Cancel request"}</ZBtn><ZBtn kind="sec" onClick={() => setAsk(null)}>Keep waiting</ZBtn></div></ZSheet>}
      {sched && <ZSheet title="Schedule for later" sub="Pick a pickup time between 30 minutes and 7 days from now. The fare is fixed." onClose={() => setSched(false)}>
        <ZField label="Pickup time"><ZInput type="datetime-local" value={at} min={localInput(minMs)} max={localInput(maxMs)} onChange={(e) => { setAt(e.target.value); setSq(null); }} /></ZField>
        {serr && <ZNote kind="err">{serr}</ZNote>}
        {sq && <ZCard className="zr-card"><div className="zr-kv"><div><span>{cls} · {dayTime(sq.scheduled_at)}</span><b>{rup(sq.fare?.total)}</b></div></div><p className="zr-meta">{sq.cancellation}</p></ZCard>}
        <div className="zr-actions">{sq ? <ZBtn disabled={sbusy} onClick={bookLater}>{sbusy ? "Booking…" : `Book for later · ${rup(sq.fare?.total)}`}</ZBtn> : <ZBtn disabled={!atOk || sbusy} onClick={seeFare}>{sbusy ? "Checking…" : "See the fare"}</ZBtn>}<ZBtn kind="sec" onClick={() => setSched(false)}>Not now</ZBtn></div>
        {live && sq && <p className="zr-meta">Booking this closes your current request.</p>}
      </ZSheet>}
    </Wrap>}</Screen>
  );
}

// ---- R08 · Trip receipt ---------------------------------------------------------------------------------------------------------------------
const CASES = [["support", "Something else"], ["lost_item", "Lost item"], ["incident", "Safety issue"], ["fee_review", "Fare question"]];
export function R08({ go, back, replace, home, ctx, say, params }) {
  const { act, setDraft } = useMove();
  const r = useRide(params, "customer", (x) => x.state === "completed", ["completed"], "R08", replace);
  const [open, setOpen] = useState(false); const [kind, setKind] = useState("support"); const [why, setWhy] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [opened, setOpened] = useState("");
  if (!r) return <NoRide id="R08" title="Trip receipt" back={back} home={home} text="You have no completed trip yet. Your receipt appears here after a trip ends." />;
  const f = r.quote?.fare || {}; const paid = r.payment_state === "paid"; const cash = r.quote?.payment === "cash";
  const from = shortPlace(r.pickup, 28); const to = shortPlace(r.destination, 28);
  const rows = [["Base fare", f.base], ...(Number(f.scheduled) > 0 ? [["Scheduled booking", f.scheduled]] : []), ["Service fee", f.service]].filter(([, v]) => v != null);
  const driver = [r.driver ? `Driver @${r.driver}` : "", [r.quote?.vehicle_class, r.plate && String(r.plate).replace(/ /g, "\u00A0")].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
  const again = () => { setDraft({ pickup: r.pickup, destination: r.destination, vehicle: r.quote?.vehicle_class, payment: r.quote?.payment || "hpay_test" }); go("M02"); };
  const download = () => { // a plain-text receipt built from the real ride record (no invented fields)
    const lines = ["HOWDI trip receipt", `Trip ${r.code}`, `Rider @${r.customer}`, ...(driver ? [driver] : []), `From: ${r.pickup}`, `To: ${r.destination}`, `${r.quote?.mode === "scheduled" ? "Pickup" : "Requested"}: ${dayTime(r.quote?.scheduled_at)}`, "",
      ...rows.map(([k, v]) => `${k}: ${rup(v)}`), `Total: ${rup(f.total)}`, `Payment: ${payLabel(r.quote?.payment)} · ${paid ? "paid" : String(r.payment_state || "pending").replaceAll("_", " ")}`];
    if (!cash) lines.push("HPay Test is a preview: no real money moved.");
    if (f.basis) lines.push(`Fare basis: ${f.basis}.`);
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain" })); a.download = `howdi-trip-receipt-${r.code}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  };
  const report = async () => {
    if (why.trim().length < 3) { setErr("Tell us what happened, in a few words."); return; }
    setBusy(true); setErr(""); const x = await act(`/${r.code}/support`, { kind, reason: why.trim() }); setBusy(false);
    if (x.ok) setOpened(x.json?.case || "opened"); else setErr(x.error);
  };
  return (
    <Screen id="R08" title="Trip receipt" onBack={back}>{() => <Wrap>
      <ZCard className="zr-card">
        <ZMap className="zr-map" label={`Route from ${from} to ${to}`}><svg className="zr-route" viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden="true"><path d="M40 170C120 150 150 80 220 110S330 70 360 40" /></svg><i className="zr-a" style={{ left: "10%", top: "77%" }} /><i className="zr-b" style={{ left: "90%", top: "18%" }} /></ZMap>
        <ZrTop icon={ZI.check} title="Trip complete"><p className="zr-ink">{from} → {to}</p><p className="zr-meta">{dayTime(r.quote?.scheduled_at)}{driver ? <><br />{driver}</> : null}</p></ZrTop>
      </ZCard>
      <ZCard className="zr-card"><div className="zr-kv">{rows.map(([k, v]) => <div key={k}><span>{k}</span><b>{rup(v)}</b></div>)}<div className="t"><span>Total</span><b>{rup(f.total)}</b></div></div>
        <div className="zr-pills">{paid ? <span className="zr-pill-ok">{cash ? "Paid in cash" : "Paid via HPay"}</span> : <ZPill>Payment {String(r.payment_state || "pending").replaceAll("_", " ")}</ZPill>}{!cash && <ZrPrev>Preview — payments not live</ZrPrev>}</div>
        <p className="zr-meta">Fixed fare — this pilot doesn't charge by distance or time.</p></ZCard>
      <div className="zr-actions"><ZBtn onClick={again}>Book again</ZBtn><ZBtn kind="sec" icon={ZI.download} onClick={download}>Download receipt</ZBtn></div>
      <ZrHelp><button type="button" className="zk-link" onClick={() => { setOpen(true); setOpened(""); setErr(""); }}>Report an issue with this trip</button></ZrHelp>
      {open && <ZSheet title="Report an issue" sub="Staff review every report. No fee is charged automatically." onClose={() => setOpen(false)}>
        {opened ? <><ZNote kind="info">{opened === "opened" ? "Your report was sent for staff review." : `Report ${opened} was sent for staff review.`} If you are in danger, call 112.</ZNote><ZBtn onClick={() => setOpen(false)}>Done</ZBtn></> : <>
          <ZChips items={CASES} value={kind} onChange={setKind} />
          <ZField label="What happened?"><ZArea value={why} maxLength={280} onChange={(e) => setWhy(e.target.value)} placeholder="A few words are enough" /></ZField>
          {err && <ZNote kind="err">{err}</ZNote>}
          <div className="zr-actions"><ZBtn disabled={busy} onClick={report}>{busy ? "Sending…" : "Send report"}</ZBtn><ZBtn kind="sec" onClick={() => setOpen(false)}>Not now</ZBtn></div></>}
      </ZSheet>}
    </Wrap>}</Screen>
  );
}

export const SCREENS = { R07, R08 };
