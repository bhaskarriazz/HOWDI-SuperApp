// MOVE rider screens: M01 Home · M02 Choose · M07 Send items · M08 Unavailable
import { useEffect, useRef, useState } from "react";
import { ZI, ZSeg, ZSearch, ZList, ZRow, ZCard, ZBtn, ZLink, ZNote, ZSheet, ZRadio, ZInput, ZField, ZChips, ZPreviewBanner, ZPill, useZen } from "../ZenKit.jsx";
import { groupCustomerRides, recentDestinations, savedAddressText } from "../../move/rideHome.mjs";
import { mapAddressesToPlaces } from "../../move/movePlaces.mjs";
import { Screen, RouteMap, MoveMap, useMove, BASE, rup, shortPlace, PREVIEW_MSG, VEH_ICON, VEH_SUB, payLabel } from "./moveCore.jsx";

const approvedApp = (data) => (data?.applications || []).find((a) => a.state === "approved");

export function M01({ go, say, ctx }) {
  const { config, data, draft, setDraft } = useMove();
  const [dest, setDest] = useState(""); const [sheet, setSheet] = useState(false); const [pk, setPk] = useState(draft.pickup);
  const [places, setPlaces] = useState({ items: [], loading: true, error: "" });
  useEffect(() => { let off = false; if (!ctx.user) return undefined;
    ctx.api("/api/addresses/me").then((j) => !off && setPlaces({ items: mapAddressesToPlaces(j), loading: false, error: "" })).catch((e) => !off && setPlaces({ items: [], loading: false, error: e?.message || "Saved addresses could not be loaded." }));
    return () => { off = true; }; }, [ctx.user]); // eslint-disable-line react-hooks/exhaustive-deps
  const zone = config?.zone || "your area";
  const pickup = draft.pickup || `Current location · ${zone}`;
  const first = String(ctx.user?.name || ctx.user?.username || "").trim().split(/\s+/)[0];
  const choose = (addr) => { const a = String(addr || "").trim(); if (a.length < 4) { say("Enter a destination of at least 4 characters."); return; } setDraft({ destination: a }); go("M02"); };
  const find = (re) => places.items.find((p) => re.test(p.name));
  const quick = [["Home", ZI.home, find(/home/i)], ["Work", ZI.briefcase, find(/work|office/i)]];
  const other = places.items.find((p) => !/home|work|office/i.test(p.name));
  if (other) quick.push([other.name, ZI.pin, other]);
  const groups = groupCustomerRides(data?.rides || []); const cur = groups.current[0];
  const recents = recentDestinations(data?.rides || []);
  const women = (config?.modes || []).find((m) => m.name === "Women Special");
  const noService = config && !(config.modes || []).some((m) => m.enabled);
  const app = approvedApp(data);
  return <Screen id="M01" kicker={`MOVE · ${zone.toUpperCase()}`} title={first ? `Hi ${first}` : "Hi there"} right={<ZSeg className="zmv-seg" value="ride" items={[["ride", "Ride"], ["send", "Send items"]]} onChange={(k) => k === "send" && go("M07")} />}>{() => <>
    {noService && <ZCard className="zmv-empty"><h2>Rides aren’t open for booking right now</h2><p>No vehicle class is enabled in {zone} at the moment.</p><ZBtn kind="sec" full={false} onClick={() => go("M08")}>See availability</ZBtn></ZCard>}
    {cur && <ZCard onClick={() => go(cur.state === "in_trip" ? "M04" : "M03", { code: cur.code })}><div className="zmv-ttl"><span className="zk-ric tile">{ZI.car}</span><span className="zk-rt"><b>{groups.current.length > 1 ? `${groups.current.length} current rides` : "Current ride"}</b><small>{cur.quote?.vehicle_class} · {String(cur.state).replace("_", " ")} · View</small></span><span className="zk-rch">{ZI.chev}</span></div></ZCard>}
    <MoveMap label="Map preview"><i className="zmv-dot" style={{ left: "50%", top: "50%" }} /><button type="button" className="zmv-mappill" style={{ left: 12, bottom: 12 }} onClick={() => { setPk(draft.pickup); setSheet(true); }} aria-label="Change pickup"><i />{pickup}</button></MoveMap>
    <ZSearch value={dest} onChange={setDest} onSubmit={choose} placeholder="Where to?" />
    <div className="zmv-quick">{quick.map(([label, ic, p]) => <button key={label} type="button" onClick={() => (p ? choose(savedAddressText(p)) : ctx.openAccount?.("addresses"))}>{ic}{label}</button>)}</div>
    {places.error && <ZNote kind="err">{places.error}</ZNote>}
    {recents.length ? <ZList>{recents.map((r) => <ZRow key={r.address} icon={ZI.clock} title={shortPlace(r.address, 40)} sub={r.address.includes(",") ? r.address.split(",").slice(1).join(",").trim() : undefined} chev onClick={() => choose(r.address)} />)}</ZList>
      : <ZNote>Your recent destinations will appear here after your first ride.</ZNote>}
    <div className="zmv-ws"><span className="t">{ZI.shield}</span><span><b>Women Special</b><small>{women?.enabled ? "Women drivers, women riders." : "Not available in this pilot yet."}</small></span></div>
    <ZLink onClick={() => go(app ? "M10" : "M09")}>Drive with HOWDI {ZI.chev}</ZLink>
    {sheet && <ZSheet title="Pickup point" sub="Pickup is a meeting-point text — live GPS isn’t connected in Preview." onClose={() => setSheet(false)}>
      <ZField label="Pickup meeting point"><ZInput value={pk} onChange={(e) => setPk(e.target.value)} placeholder={`Current location · ${zone}`} maxLength={120} /></ZField>
      <ZBtn onClick={() => { setDraft({ pickup: pk.trim() }); setSheet(false); }}>Save pickup</ZBtn></ZSheet>}
  </>}</Screen>;
}

export function M02({ go, replace, back, ctx }) {
  const { config, draft, setDraft, act, refresh } = useMove();
  const [quotes, setQuotes] = useState({}); const [loading, setLoading] = useState(true); const [payOpen, setPayOpen] = useState(false);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [nonce, setNonce] = useState(0);
  const key = useRef(crypto.randomUUID());
  const zone = config?.zone || ""; const pickup = draft.pickup || `Current location · ${zone}`;
  const modes = config?.modes || [];
  useEffect(() => {
    if (!config || !draft.destination) return undefined; let off = false; setLoading(true); setErr(""); key.current = crypto.randomUUID();
    Promise.all(modes.filter((m) => m.enabled).map(async (m) => {
      const r = await act("/quote", { mode: "instant", zone: config.zone, pickup, destination: draft.destination, vehicle_class: m.name, accessibility: "none", payment: draft.payment });
      return [m.name, r.ok ? { q: r.json } : { error: r.error }];
    })).then((rows) => { if (off) return; const o = Object.fromEntries(rows); setQuotes(o);
      const okNames = Object.keys(o).filter((k) => o[k].q); if (okNames.length && !okNames.includes(draft.vehicle)) setDraft({ vehicle: okNames[0] }); setLoading(false); });
    return () => { off = true; };
  }, [config, draft.destination, draft.payment, pickup, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const sel = quotes[draft.vehicle]; const q = sel?.q;
  const book = async () => {
    if (!q || busy) return; setErr("");
    if (Date.parse(q.expires_at) <= Date.now()) { setNonce((n) => n + 1); setErr("That fare expired — fares refreshed. Review and book again."); return; }
    setBusy(true); const r = await act("/bookings", { quote_code: q.code, request_key: key.current }); setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    await refresh(true); replace("M03", { code: r.json?.ride?.code });
  };
  if (!draft.destination) return <Screen id="M02" title="Choose a ride" onBack={back} needsData={false}>{() => <ZCard className="zmv-empty"><h2>Where to?</h2><p>Pick a destination first.</p><ZBtn full={false} onClick={back}>Back to Move</ZBtn></ZCard>}</Screen>;
  return <Screen id="M02" title={`To ${shortPlace(draft.destination, 28)}`} onBack={back}>{() => <>
    <RouteMap from={pickup} to={draft.destination} />
    <ZCard pad={false} className="zmv-vl" aria-busy={loading}>{modes.map((m) => { const s = quotes[m.name]; const on = draft.vehicle === m.name;
      return <button key={m.name} type="button" disabled={!m.enabled || !s?.q} aria-pressed={on} className={`zmv-vo${on ? " on" : ""}`} onClick={() => setDraft({ vehicle: m.name })}>
        <span className="ic">{VEH_ICON[m.name] || ZI.car}</span><span className="tx"><b>{m.name}</b><small>{m.enabled ? (s?.error ? "Fare unavailable" : VEH_SUB[m.name] || "") : "Unavailable in this pilot"}</small></span>
        <span className="pr">{m.enabled ? (loading ? "…" : s?.q ? rup(s.q.fare?.total) : "—") : "—"}</span></button>; })}
      {!modes.length && <p className="zmv-fine" style={{ padding: 12 }}>No vehicle classes are configured.</p>}</ZCard>
    <div className="zmv-fixrow"><span>{ZI.lock}Fare is fixed — no surge surprises</span><button type="button" className="zmv-paychip" onClick={() => setPayOpen(true)}>{ZI.card}{draft.payment === "cash" ? "Cash" : "HPay"}{ZI.down}</button></div>
    {sel?.error && <ZNote kind="err">{sel.error}</ZNote>}{err && <ZNote kind="err">{err}</ZNote>}
    {q && <p className="zmv-fine">{q.cancellation} Quote expires {new Date(q.expires_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}.</p>}
    <ZBtn disabled={!q || busy || loading} onClick={book}>{busy ? "Booking…" : q ? `Book ${draft.vehicle} · ${rup(q.fare?.total)}` : loading ? "Checking fares…" : "No fare available"}</ZBtn>
    {payOpen && <ZSheet title="Payment" sub="Payment is checked again with the server for this fare." onClose={() => setPayOpen(false)}>
      <ZRadio value={draft.payment} onChange={(v) => { setDraft({ payment: v }); setPayOpen(false); }} items={[["hpay_test", "HPay Test", "Preview — no real charge, nothing is debited"], ["cash", "Cash", "Pay the driver at the end · test collection"]]} />
      <ZNote kind="lock">HPay is preview-only: no wallet debit or real payment happens. Selected: {payLabel(draft.payment)}.</ZNote></ZSheet>}
  </>}</Screen>;
}

export function M07({ go, back, say, ctx }) {
  const { config, draft } = useMove();
  const [to, setTo] = useState(""); const [kind, setKind] = useState("parcel"); const [rcv, setRcv] = useState("");
  const pickup = draft.pickup || `Current location${config?.zone ? ` · ${config.zone}` : ""}`;
  return <Screen id="M07" title="Send items" onBack={back} needsData={false}>{() => <>
    <ZPreviewBanner>Preview — Send items isn’t open in this pilot yet. Nothing here is requested, priced or charged.</ZPreviewBanner>
    <ZCard pad={false}><ZRow tile={false} icon={<i className="zmv-dot" style={{ position: "static", transform: "none" }} />} title={pickup} sub="From" /><div style={{ borderTop: "1px solid var(--z-line)", padding: "10px 14px 12px" }}><ZField label="To"><ZInput value={to} onChange={(e) => setTo(e.target.value)} placeholder="Drop address or landmark" maxLength={120} /></ZField></div></ZCard>
    <h2 className="zmv-h3">What are you sending?</h2>
    <ZChips value={kind} onChange={setKind} items={[["docs", "Documents"], ["food", "Food"], ["parcel", "Parcel up to 10 kg"]]} />
    <ZCard><ZField label="Receiver name" hint="They’ll get a delivery PIN. No phone numbers are shared."><ZInput value={rcv} onChange={(e) => setRcv(e.target.value)} placeholder="Receiver’s name" maxLength={60} /></ZField>
      <div className="zk-row" style={{ padding: "14px 0 0", borderTop: "1px solid var(--z-line)", marginTop: 12, borderBottom: 0 }}><span className="zk-ric tile" style={{ width: 64, height: 64, fontSize: 11, textAlign: "center", fontWeight: 800 }}>[Photo — {kind === "docs" ? "docs" : kind}]</span><span className="zk-rt"><b>Photo of item</b><small>Rider checks it at pickup</small></span><button type="button" className="zk-btn sec" style={{ minHeight: 40, padding: "8px 16px" }} onClick={() => say(PREVIEW_MSG)}>Add</button></div></ZCard>
    <div className="zmv-fixrow"><span>{ZI.lock}Fixed fare · Bike delivery</span><b>Shown when live</b></div>
    <ZBtn onClick={() => say(PREVIEW_MSG)}>Book · fare shown when live</ZBtn>
    <ZLink onClick={() => go("M08")}>Why isn’t this open? {ZI.chev}</ZLink>
  </>}</Screen>;
}

export function M08({ back, say, ctx }) {
  const { config } = useMove(); const z = useZen();
  const zone = config?.zone || "your area";
  return <Screen id="M08" kicker="MOVE" title="Rides & Send items" needsData={false}>{() => <>
    <ZPill className="zmv-zonepill">{ZI.pin} {zone}</ZPill>
    <ZCard><MoveMap label="Map preview"><span className="zmv-mappill" style={{ left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: 64, height: 64, borderRadius: "50%", justifyContent: "center", color: "var(--z-cobalt)" }}>{ZI.clock}</span></MoveMap>
      <div style={{ textAlign: "center", padding: "14px 4px 4px" }}><h2 className="zmv-h3" style={{ fontSize: 21 }}>Move is coming to {zone} soon</h2><p className="zmv-fine" style={{ fontSize: 14, marginTop: 8 }}>Rides and Send items are not open in your area yet. We’ll tell you the day they start.</p></div></ZCard>
    <ZBtn icon={ZI.bell} onClick={() => say(PREVIEW_MSG + " — alerts can’t be saved yet")}>Notify me</ZBtn>
    <ZLink style={{ textAlign: "center" }} onClick={() => ctx.openArea?.("work")}>Use Work for local transport help {ZI.chev}</ZLink>
    {z.depth > 1 && <ZLink onClick={back}>Back</ZLink>}
  </>}</Screen>;
}
