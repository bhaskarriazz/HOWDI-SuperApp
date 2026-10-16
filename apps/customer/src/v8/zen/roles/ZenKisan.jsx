// Kisan K01–K04. No kisan backend (mandi prices, machinery booking, voice lessons): all figures are SAMPLE data in Preview-labelled cards,
// bookings / listings / playback are honest previews and never claim success.
import { useState } from "react";
import { S, PreviewTag, ZPreviewBanner, PREVIEW_MSG, SecH, RoleChip, userName, RI, rupee } from "./rolesShared.jsx";
import { ZI, ZCard, ZList, ZRow, ZBtn, ZChips, ZSeg, ZField, ZInput, ZNote, ZProgress } from "../ZenKit.jsx";

const MANDI = {
  Cotton: [["Sample mandi A", "Your mandi · 4 km", 7150, 50], ["Sample mandi B", "46 km", 7210, -30], ["Sample mandi C", "62 km", 7080, 20]],
  Paddy: [["Sample mandi A", "Your mandi · 4 km", 2203, 12], ["Sample mandi B", "46 km", 2190, -8], ["Sample mandi C", "62 km", 2215, 5]],
  Maize: [["Sample mandi A", "Your mandi · 4 km", 2090, 10], ["Sample mandi B", "46 km", 2110, 15], ["Sample mandi C", "62 km", 2075, -5]],
  Chilli: [["Sample mandi A", "Your mandi · 4 km", 16800, 200], ["Sample mandi B", "46 km", 17100, -150], ["Sample mandi C", "62 km", 16650, 90]],
};

export function K01({ go, say, ctx }) {
  const nm = userName(ctx).split(/\s+/)[0];
  return <S id="K01" title={nm ? `Namaskaram, ${nm}` : "Namaskaram"}>
    <RoleChip icon={ZI.nav} label="Kisan role" ctx={ctx} say={say} />
    <ZPreviewBanner>Kisan tools aren't connected yet. Sample figures are marked Preview.</ZPreviewBanner>
    <button type="button" className="zk-btn pri full" style={{ minHeight: 56 }} onClick={() => say("Voice — preview, not connected yet")}>{ZI.mic}Speak in Telugu</button>
    <ZCard><div style={{ display: "flex", justifyContent: "space-between" }}><span className="kick">CROP CALENDAR</span><PreviewTag>Preview · sample</PreviewTag></div><b style={{ fontSize: 20, display: "block", margin: "6px 0 10px" }}>Cotton — boll stage</b><ZProgress pct={70} />
      <div className="zk-row" style={{ padding: "12px 0 0", border: 0 }}><span style={{ color: "var(--z-muted)", display: "grid" }}>{ZI.calendar}</span><span className="zk-rt"><b>Next: Spray neem oil Thursday</b></span><span className="muted">2 acres</span></div></ZCard>
    <ZCard onClick={() => go("K02")}><div style={{ display: "flex", justifyContent: "space-between" }}><span className="kick">MANDI TODAY</span><span style={{ display: "flex", gap: 8, alignItems: "center" }}><PreviewTag>Sample</PreviewTag><span className="zk-link">All prices</span></span></div>
      <div className="stat-cols" style={{ marginTop: 10 }}><div><small>Cotton · sample mandi</small><b>₹7,150<span>/q</span></b></div><div><small>Paddy · sample mandi</small><b>₹2,203<span>/q</span></b></div></div></ZCard>
    <h2 style={{ fontSize: 20, fontWeight: 800 }}>Book quickly</h2>
    <div className="quick3">{[["Tractor", RI.tractor], ["Labour", ZI.users], ["Transport", RI.truck]].map(([t, ic]) => <button key={t} onClick={() => go("K03", { tab: t })}>{ic}{t}</button>)}</div>
    <ZList><ZRow icon={RI.headph} title="Pink bollworm — early signs" sub="Voice lesson · Telugu · 6 min" chev onClick={() => go("K04")} /><ZRow icon={ZI.users} title="Your FPO circle" sub="Farmer groups in Connect" chev onClick={() => ctx.openArea?.("connect")} /></ZList>
  </S>;
}

export function K02({ back, say }) {
  const [crop, setCrop] = useState("Cotton"); const [qty, setQty] = useState("18"); const [price, setPrice] = useState("7200");
  return <S id="K02" title="Mandi prices" sub="Per quintal · sample prices" onBack={back}>
    <ZPreviewBanner>Live mandi prices aren't connected yet — these are sample numbers.</ZPreviewBanner>
    <ZChips scroll items={Object.keys(MANDI)} value={crop} onChange={setCrop} />
    <ZCard pad={false}>{MANDI[crop].map(([n, s, p, d]) => <div className="mandi-row" key={n}><span className="zk-rt"><b>{n}</b><small>{s}</small></span><span className="px"><b>{rupee(p)}</b><small className={d >= 0 ? "up-t" : "dn-t"}>{d >= 0 ? "▲" : "▼"} {Math.abs(d)}</small></span></div>)}</ZCard>
    <ZCard><div className="zk-sec-h"><b style={{ fontSize: 18 }}>Sell my produce</b><small className="muted">Preview of your listing</small></div>
      <div className="sell-grid" style={{ marginTop: 12 }}><ZField label="Crop"><ZInput value={crop} readOnly /></ZField><ZField label="Quantity (quintals)"><ZInput value={qty} onChange={(e) => setQty(e.target.value)} inputMode="numeric" /></ZField>
        <ZField label="Expected price (₹/q)"><ZInput value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" /></ZField>
        <ZField label="Photos"><div style={{ display: "flex", gap: 8 }}><span className="zk-photo" style={{ width: 56, aspectRatio: "1", fontSize: 11 }}>[Photo]</span><button type="button" className="addtile" style={{ width: 56, height: 56, borderRadius: 14 }} onClick={() => say("Photo upload — preview, not connected yet")} aria-label="Add photo">{ZI.plus}</button></div></ZField></div>
      <div style={{ marginTop: 14 }}><ZBtn onClick={() => say("Listing — preview, not connected yet")}>List my {crop.toLowerCase()}</ZBtn></div></ZCard>
    <ZList><ZRow icon={ZI.msg} title="Buyers interested" sub="Chat in HOWDI · numbers stay hidden" chev onClick={() => say("Buyer chat — preview, not connected yet")} /></ZList>
  </S>;
}

const FARM = {
  Tractor: { unit: "hr", items: [["Sample tractor A", "Rotavator · sample owner", 900, "2.1 km"], ["Sample tractor B", "Cultivator · sample owner", 850, "3.4 km"], ["Sample tractor C", "Plough · sample owner", 1000, "5.0 km"]] },
  Labour: { unit: "day", items: [["Field team (4)", "Picking and weeding · sample", 1600, "1.8 km"], ["Spray crew (2)", "Pesticide spraying · sample", 1200, "2.9 km"]] },
  Transport: { unit: "trip", items: [["Pickup van", "Up to 1.5 tonne · sample", 1800, "3.0 km"], ["Mini truck", "Up to 4 tonne · sample", 3200, "4.2 km"]] },
};
const pad2 = (n) => String(n).padStart(2, "0");
const whenDefault = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T07:00`; };
const whenLabel = (v) => { const d = new Date(v); if (!v || isNaN(d)) return "Pick a time"; const day = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }); const h24 = d.getHours(), m = d.getMinutes(), h = h24 % 12 || 12; return `${day} · ${h}${m ? ":" + pad2(m) : ""} ${h24 >= 12 ? "pm" : "am"}`; };
export function K03({ back, say, params }) {
  const [tab, setTab] = useState(FARM[params?.tab] ? params.tab : "Tractor"); const f = FARM[tab]; const [sel, setSel] = useState(0); const [n, setN] = useState(3); const [when, setWhen] = useState(whenDefault);
  const it = f.items[sel] || f.items[0]; const est = it[2] * n;
  return <S id="K03" title="Book for the field" sub="Near your field · sample listings" onBack={back}>
    <ZPreviewBanner>Machinery booking isn't connected yet — owners and rates are samples.</ZPreviewBanner>
    <ZSeg items={Object.keys(FARM).map((k) => [k, k])} value={tab} onChange={(k) => { setTab(k); setSel(0); }} />
    {f.items.map((x, i) => <button key={x[0]} type="button" className="zk-card" aria-pressed={sel === i} onClick={() => setSel(i)} style={{ display: "flex", alignItems: "center", gap: 12, borderColor: sel === i ? "var(--z-cobalt)" : undefined, borderWidth: sel === i ? 2 : 1 }}><span className="zk-ric tile">{RI.tractor}</span><span className="zk-rt"><b>{x[0]}</b><small>{x[1]}</small></span><span style={{ textAlign: "right" }}><b style={{ display: "block", fontSize: 16 }}>{rupee(x[2])}/{f.unit}</b><small className="muted">{x[3]}</small></span></button>)}
    <ZCard pad={false}><div className="zk-row"><span style={{ color: "var(--z-muted)", display: "grid" }}>{ZI.calendar}</span><span className="zk-rt"><b>Date</b></span><label className="k3-chip">{whenLabel(when)}<input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Date and time" /></label></div>
      <div className="zk-row" style={{ borderBottom: 0 }}><span style={{ color: "var(--z-muted)", display: "grid" }}>{ZI.clock}</span><span className="zk-rt"><b>{f.unit === "hr" ? "Hours" : f.unit === "day" ? "Days" : "Trips"}</b></span><span className="stepper"><button aria-label="Less" onClick={() => setN(Math.max(1, n - 1))}>{ZI.minus}</button><b>{n}</b><button aria-label="More" onClick={() => setN(n + 1)}>{ZI.plus}</button></span></div></ZCard>
    <ZNote icon={ZI.shield}><span><b style={{ display: "block", color: "var(--z-ink)", fontSize: 14 }}>Pay after work — verified owners</b>Estimate {rupee(est)} for {n} {f.unit === "hr" ? "hrs" : f.unit === "day" ? "days" : "trips"}. You confirm the final amount before paying.</span></ZNote>
    <ZBtn onClick={() => say("Booking — preview, not connected yet")}>Book {tab.toLowerCase()}</ZBtn>
  </S>;
}

export function K04({ back, say, ctx }) {
  const [play, setPlay] = useState(false); const [rate, setRate] = useState(1);
  return <S id="K04" title="Voice lesson" onBack={back}>
    <ZPreviewBanner>Voice lessons aren't connected yet — this is a sample player; no audio plays.</ZPreviewBanner>
    <div className="player"><span className="k">COTTON · TELUGU AUDIO</span><h2>Pink bollworm — early signs</h2><small>Sample lesson · 6 min</small>
      <div className="bar"><i style={{ width: "33%" }} /></div><div className="times"><span>2:10</span><span>6:45</span></div>
      <div className="ctl"><button className="play" aria-label={play ? "Pause" : "Play"} onClick={() => { setPlay(!play); say("Sample player — no audio yet"); }}>{play ? "❚❚" : ZI.play}</button><button aria-label="Replay 10 seconds" onClick={() => say("Sample player — no audio yet")}>{RI.replay}</button><button aria-label="Speed" onClick={() => setRate(rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1)}>{rate}x</button></div></div>
    <SecH t="Transcript" right={<small className="muted">English · from Telugu</small>} />
    <ZCard pad={false}><div className="transcript">{[["1:42", "Look inside the green bolls, not only the flowers."], ["2:05", "Rosette flowers — petals twisted shut — are the first sign.", 1], ["2:31", "Set one pheromone trap per acre this week."]].map(([t, x, on]) => <div key={t} className={`ln${on ? " on" : ""}`}><em>{t}</em><span>{x}</span></div>)}</div></ZCard>
    <ZBtn icon={ZI.mic} onClick={() => say("Ask an expert — preview, not connected yet")}>Ask an expert</ZBtn>
    <ZRow className="zk-card" icon={RI.headph} title={<><span className="kick" style={{ display: "block" }}>RELATED · NEXT</span>Neem oil spray — right mix</>} sub="4 min · then Pheromone traps, 5 min" chev onClick={() => say("Next lesson — preview, not connected yet")} />
  </S>;
}
