// HOWDI Zen v2 — agricultural FIELD SERVICES (Work-owned per FD-A1) + farm transport proposals (Move-owned).
//   K03  = IMPLEMENTATION of the founder-approved machinery foundation (same layout as roles/ZenKisan.jsx K03; booking stays closed).
//   AG00–AG09 = NEW PROPOSALS for founder visual approval. They are NOT approved screens, are NOT registered in the shell, and every
//   one carries the "NEW PROPOSAL" ribbon. No network calls anywhere: no field-service backend exists (see docs/work/agri/).
import { createContext, useContext, useState } from "react";
import { ZenModule, ZCard, ZList, ZRow, ZBtn, ZChips, ZSeg, ZField, ZInput, ZArea, ZNote, ZKeyVal, ZRadio, ZToggle, ZPill, ZPage, ZI, ZPreviewBanner, useDirtyGuard } from "../../ZenKit.jsx";
import { RI, rupee } from "../../roles/rolesShared.jsx";
import { BOOKING_OPEN, UNAVAILABLE, SERVICES, BASES, CROPS, service, basesFor, unitFor, plural, emptyDraft, validate, summary, sampleEstimate } from "./fieldModel.mjs";
import "./zen-field.css";

const DraftCtx = createContext(null); const useDraft = () => useContext(DraftCtx);
function Scr({ id, children, ...p }) { return <ZPage {...p}><div className="zf" data-testid={id}>{children}</div></ZPage>; }
// Every proposal screen starts with this. Test-enforced.
const Proposal = ({ id, owner }) => <div className="zf-prop" role="note" data-proposal={id}><b>NEW PROPOSAL</b><span>Awaiting founder visual approval · not part of the approved app · {owner} · nothing is saved or sent</span></div>;
const Sample = () => <span className="zf-sample">SAMPLE</span>;
const Err = ({ m }) => (m ? <small className="zf-err" role="alert">{m}</small> : null);
const pad2 = (n) => String(n).padStart(2, "0");
const whenDefault = () => { const d = new Date(Date.now() + 86400e3); d.setHours(7, 0, 0, 0); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T07:00`; };
const whenLabel = (v) => { const d = new Date(v); if (!v || isNaN(d)) return "Pick a time"; const day = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }); const h24 = d.getHours(), m = d.getMinutes(), h = h24 % 12 || 12; return `${day} · ${h}${m ? ":" + pad2(m) : ""} ${h24 >= 12 ? "pm" : "am"}`; };

// ---------------------------------------------------------------- K03 (approved foundation, implemented)
const FARM = {
  Tractor: { unit: "hr", items: [["Sample tractor A", "Rotavator · sample owner", 900, "2.1 km"], ["Sample tractor B", "Cultivator · sample owner", 850, "3.4 km"], ["Sample tractor C", "Plough · sample owner", 1000, "5.0 km"]] },
  Labour: { unit: "day", items: [["Field team (4)", "Picking and weeding · sample", 1600, "1.8 km"], ["Spray crew (2)", "Pesticide spraying · sample", 1200, "2.9 km"]] },
  Transport: { unit: "trip", items: [["Pickup van", "Up to 1.5 tonne · sample", 1800, "3.0 km"], ["Mini truck", "Up to 4 tonne · sample", 3200, "4.2 km"]] },
};
const HANDLER = { Tractor: "Work", Labour: "Work", Transport: "Move" };
export function K03({ back, say, params }) {
  const [tab, setTab] = useState(FARM[params?.tab] ? params.tab : "Tractor"); const f = FARM[tab]; const [sel, setSel] = useState(0); const [n, setN] = useState(3); const [when, setWhen] = useState(whenDefault);
  const it = f.items[sel] || f.items[0]; const est = sampleEstimate(it[2], n); const past = Date.parse(when) < Date.now() - 60000; const lbl = f.unit === "hr" ? "hrs" : f.unit === "day" ? "days" : "trips";
  return <Scr id="K03" title="Book for the field" sub="Near your field · sample listings" onBack={back}>
    <ZPreviewBanner>Machinery booking isn't connected yet — owners and rates are samples.</ZPreviewBanner>
    <ZSeg items={Object.keys(FARM).map((k) => [k, k])} value={tab} onChange={(k) => { setTab(k); setSel(0); }} />
    {f.items.map((x, i) => <button key={x[0]} type="button" className="zk-card zf-listing" aria-pressed={sel === i} onClick={() => setSel(i)}><span className="zk-ric tile">{RI.tractor}</span><span className="zk-rt"><b>{x[0]} <Sample /></b><small>{x[1]}</small></span><span className="zf-rate"><b>{rupee(x[2])}</b><small>/{f.unit} · {x[3]}</small></span></button>)}
    <ZCard pad={false}><div className="zk-row"><span className="zf-ic">{ZI.calendar}</span><span className="zk-rt"><b>Date</b></span><label className="k3-chip">{whenLabel(when)}<input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Date and time" /></label></div>
      <div className="zk-row" style={{ borderBottom: 0 }}><span className="zf-ic">{ZI.clock}</span><span className="zk-rt"><b>{f.unit === "hr" ? "Hours" : f.unit === "day" ? "Days" : "Trips"}</b></span><span className="stepper"><button aria-label="Less" onClick={() => setN(Math.max(1, n - 1))}>{ZI.minus}</button><b>{n}</b><button aria-label="More" onClick={() => setN(Math.min(365, n + 1))}>{ZI.plus}</button></span></div></ZCard>
    {past && <ZNote kind="warn" icon={ZI.clock}>That time has passed. Pick a later time.</ZNote>}
    <ZNote icon={ZI.shield}><span><b className="zf-h">Pay after work — verified owners</b>Sample estimate {rupee(est)} for {n} {lbl}. Real owners and rates appear only when this is connected. You confirm the final amount before paying.</span></ZNote>
    <ZNote kind="info">{HANDLER[tab]} will handle this {tab === "Transport" ? "once connected" : "once it is connected"}.</ZNote>
    <ZBtn onClick={() => say(UNAVAILABLE)} disabled={past} data-open={String(BOOKING_OPEN)}>Book {tab.toLowerCase()}</ZBtn>
  </Scr>;
}

// ---------------------------------------------------------------- shared proposal chrome
function Flow({ id, step, steps, title, sub, owner, back, children, foot }) {
  return <Scr id={id} title={title} sub={sub} onBack={back}><Proposal id={id} owner={owner} />{steps && <div className="zf-steps" aria-label="Steps">{steps.map((s, i) => <i key={s} className={i === step ? "cur" : i < step ? "done" : ""}>{s}</i>)}</div>}{children}{foot}</Scr>;
}
const STEPS = ["Service", "Field", "When", "Review"];

// AG01 — what do you need (Work)
function AG01({ go, back }) {
  const { d, set } = useDraft(); const work = SERVICES.filter((s) => s.owner === "work");
  return <Flow id="AG01" step={0} steps={STEPS} title="What do you need?" sub="Field services" owner="Work" back={back}
    foot={<><ZBtn disabled={!d.service} onClick={() => go("AG02")}>Continue</ZBtn><ZNote kind="info">Moving crops or machines is handled by Move.</ZNote><ZList><ZRow icon={RI.truck} title="Crop transport" sub="Move · from field to mandi or storage" chev onClick={() => go("AG08")} /><ZRow icon={RI.tractor} title="Machine transport" sub="Move · carry a tractor or implement" chev onClick={() => go("AG09")} /></ZList></>}>
    <ZChips items={work.map((s) => [s.id, s.label])} value={d.service} onChange={(v) => set({ service: v, basis: "" })} />
    {d.service && <ZNote icon={ZI.shield}>{["operator", "labour"].includes(d.service) ? "People are booked through Work. Each person or team is verified before they can take jobs." : "Machines are booked through Work. Each owner is verified before they can take jobs."}</ZNote>}
  </Flow>;
}
// AG02 — field & plot
function AG02({ go, back }) {
  const { d, set } = useDraft(); const [tried, setTried] = useState(false); const v = validate({ ...d, basis: d.basis || "hour", start: "2099-01-01T00:00", qty: 1 }); const e = v.errors;
  useDirtyGuard(Boolean(d.village || d.acres));
  return <Flow id="AG02" step={1} steps={STEPS} title="Your field" sub={service(d.service)?.label || "Field services"} owner="Work" back={back}
    foot={<ZBtn onClick={() => { setTried(true); if (!e.village) go("AG03"); }}>Continue</ZBtn>}>
    <ZField label="Village or landmark"><ZInput value={d.village} maxLength={80} onChange={(x) => set({ village: x.target.value })} placeholder="e.g. near the temple, Jangaon" /></ZField>{tried && <Err m={e.village} />}
    <ZField label="Plot size (acres)" hint="Needed for per-acre jobs"><ZInput inputMode="decimal" value={d.acres} onChange={(x) => set({ acres: x.target.value.replace(/[^0-9.]/g, "") })} placeholder="e.g. 4" /></ZField>
    <ZField label="Crop"><ZChips scroll items={CROPS} value={d.crop} onChange={(c) => set({ crop: c })} /></ZField>
    <ZNote icon={ZI.shield}>Your exact location is shared only after an owner accepts and you both agree.</ZNote>
  </Flow>;
}
// AG03 — how to book / when
function AG03({ go, back }) {
  const { d, set } = useDraft(); const [tried, setTried] = useState(false); const s = service(d.service); const bases = basesFor(d.service); const v = validate(d); const e = v.errors; const u = unitFor(d.service, d.basis);
  useDirtyGuard(Boolean(d.basis));
  return <Flow id="AG03" step={2} steps={STEPS} title="How do you want to book?" sub={s?.label || "Field services"} owner="Work" back={back}
    foot={<ZBtn onClick={() => { setTried(true); if (v.ok) go("AG04"); }}>Review request</ZBtn>}>
    <ZRadio items={bases.map((b) => [b, BASES[b].label, BASES[b].plain])} value={d.basis} onChange={(b) => set({ basis: b, qty: 1 })} />{tried && <Err m={e.basis} />}
    {d.basis && <ZCard pad={false}><div className="zk-row"><span className="zf-ic">{ZI.clock}</span><span className="zk-rt"><b>{u ? u[0].toUpperCase() + u.slice(1) + "s" : "How many"}</b></span><span className="stepper"><button aria-label="Less" onClick={() => set({ qty: Math.max(1, Number(d.qty) - 1) })}>{ZI.minus}</button><b>{d.qty}</b><button aria-label="More" onClick={() => set({ qty: Math.min(365, Number(d.qty) + 1) })}>{ZI.plus}</button></span></div></ZCard>}
    {tried && <Err m={e.qty} />}
    {d.basis === "work" && s?.work === "acre" && <ZNote kind="info">Priced per acre — plot size {d.acres ? `${d.acres} acres` : "is needed"}.</ZNote>}{tried && <Err m={e.acres} />}
    {d.basis && <ZField label={d.basis === "season" ? "Earliest start" : "Start"}><label className="k3-chip zf-when">{whenLabel(d.start)}<input type="datetime-local" value={d.start} onChange={(x) => set({ start: x.target.value })} aria-label="Start date and time" /></label></ZField>}{tried && <Err m={e.start} />}
    {d.basis === "season" && <ZField label="Last day you can use it"><label className="k3-chip zf-when">{whenLabel(d.seasonEnd)}<input type="datetime-local" value={d.seasonEnd} onChange={(x) => set({ seasonEnd: x.target.value })} aria-label="Last day" /></label></ZField>}{tried && <Err m={e.seasonEnd} />}
  </Flow>;
}
// AG04 — review (never sendable while BOOKING_OPEN is false)
function AG04({ go, back, say }) {
  const { d } = useDraft(); const rows = summary(d);
  return <Flow id="AG04" step={3} steps={STEPS} title="Review your request" sub="Nothing is sent yet" owner="Work" back={back}
    foot={<><ZBtn disabled={!BOOKING_OPEN} onClick={() => say(UNAVAILABLE)}>Send request</ZBtn><ZLinkBtn onClick={() => go("AG05")}>See what you would see next</ZLinkBtn></>}>
    <ZKeyVal rows={rows} /><ZPreviewBanner>Requests can't be sent yet. There are no connected owners, so no price, time or availability is shown.</ZPreviewBanner>
  </Flow>;
}
const ZLinkBtn = ({ children, onClick }) => <button type="button" className="zk-link" onClick={onClick}>{children}</button>;
// AG05 — honest request states
const STATES = [
  ["none", "No owner found", "We couldn't find a verified owner for this job yet.", "Try another day, a different service, or ask for a call-back later."],
  ["declined", "Owner declined", "The owner can't take this job.", "Your request was not charged. You can send it to another owner."],
  ["expired", "No reply in time", "Nobody answered before the request closed.", "Nothing was charged. You can try again."],
  ["closed", "Service not open", "This service isn't open in your area yet.", "We'll tell you here when it opens. Nothing was sent."],
];
function AG05({ back }) {
  const [k, setK] = useState("none"); const s = STATES.find((x) => x[0] === k);
  return <Flow id="AG05" title="Request status" sub="Proposed states" owner="Work" back={back}>
    <ZSeg items={STATES.map((x) => [x[0], x[1].split(" ").slice(0, 2).join(" ")])} value={k} onChange={setK} />
    <ZCard><div className="zf-state"><b>{s[1]}</b><p>{s[2]}</p><small>{s[3]}</small></div></ZCard><ZNote kind="info">These are the only states this proposal shows. It never shows an arrival time or a price.</ZNote>
  </Flow>;
}
// AG06 — owner/provider machine registration
const IMPL = ["Rotavator", "Cultivator", "Plough", "Sprayer", "Seed drill", "Trailer"];
function AG06({ back, say }) {
  const [m, setM] = useState({ type: "tractor", reg: "", impl: [], radius: "10" }); const docs = [["RC (registration)", "Registration certificate"], ["Insurance", "Valid insurance"], ["Fitness", "Fitness certificate"], ["Owner ID", "Photo ID"]];
  useDirtyGuard(Boolean(m.reg));
  return <Flow id="AG06" title="List your machine" sub="Owner join" owner="Work" back={back} foot={<ZBtn disabled onClick={() => say(UNAVAILABLE)}>Submit for verification</ZBtn>}>
    <ZField label="Machine"><ZChips scroll items={SERVICES.filter((s) => ["tractor", "rotavator", "harvester", "sprayer", "drone"].includes(s.id)).map((s) => [s.id, s.label])} value={m.type} onChange={(v) => setM({ ...m, type: v })} /></ZField>
    <ZField label="Registration number"><ZInput value={m.reg} maxLength={20} onChange={(x) => setM({ ...m, reg: x.target.value.toUpperCase() })} placeholder="e.g. TS09AB1234" /></ZField>
    <ZField label="Implements you can bring"><ZChips scroll multi items={IMPL} value={m.impl} onChange={(i) => setM({ ...m, impl: m.impl.includes(i) ? m.impl.filter((x) => x !== i) : [...m.impl, i] })} /></ZField>
    <ZField label="How far will you travel (km)"><ZInput inputMode="numeric" value={m.radius} onChange={(x) => setM({ ...m, radius: x.target.value.replace(/\D/g, "").slice(0, 3) })} /></ZField>
    <ZList>{docs.map(([t, s]) => <ZRow key={t} title={t} sub={s} right={<ZPill>Not connected</ZPill>} />)}</ZList>
    <ZNote icon={ZI.shield}>Staff check every document before a machine can take jobs. Until then it is not listed.</ZNote>
  </Flow>;
}
// AG07 — labour / operator team
const TASKS = ["Weeding", "Picking", "Sowing", "Spraying", "Harvesting", "Loading"];
function AG07({ back, say }) {
  const [t, setT] = useState({ kind: "labour", size: 4, days: 3, tasks: ["Weeding"] }); const days = Array.from({ length: Math.min(t.days, 5) }, (_, i) => i + 1);
  return <Flow id="AG07" title="Book workers" sub="Labour & operators" owner="Work" back={back} foot={<ZBtn disabled onClick={() => say(UNAVAILABLE)}>Request workers</ZBtn>}>
    <ZSeg items={[["labour", "Farm labour"], ["operator", "Machine operator"]]} value={t.kind} onChange={(k) => setT({ ...t, kind: k })} />
    <ZCard pad={false}><div className="zk-row"><span className="zk-rt"><b>{t.kind === "labour" ? "Team size" : "Operators"}</b></span><span className="stepper"><button aria-label="Fewer" onClick={() => setT({ ...t, size: Math.max(1, t.size - 1) })}>{ZI.minus}</button><b>{t.size}</b><button aria-label="More" onClick={() => setT({ ...t, size: Math.min(50, t.size + 1) })}>{ZI.plus}</button></span></div>
      <div className="zk-row" style={{ borderBottom: 0 }}><span className="zk-rt"><b>Days</b></span><span className="stepper"><button aria-label="Fewer days" onClick={() => setT({ ...t, days: Math.max(1, t.days - 1) })}>{ZI.minus}</button><b>{t.days}</b><button aria-label="More days" onClick={() => setT({ ...t, days: Math.min(60, t.days + 1) })}>{ZI.plus}</button></span></div></ZCard>
    <ZField label="Work"><ZChips scroll multi items={TASKS} value={t.tasks} onChange={(k) => setT({ ...t, tasks: t.tasks.includes(k) ? t.tasks.filter((x) => x !== k) : [...t.tasks, k] })} /></ZField>
    <ZField label="Attendance (shown during the job)"><div className="zf-days">{days.map((n) => <span key={n}><b>Day {n}</b><small>Check-in appears here</small></span>)}{t.days > 5 && <span><b>+{t.days - 5} more</b></span>}</div></ZField>
    <ZNote kind="info">{plural(t.size, t.kind === "labour" ? "worker" : "operator")} for {plural(t.days, "day")}. Wages are agreed with the team lead and you approve them at the end of each day.</ZNote>
  </Flow>;
}
// AG08 / AG09 — Move-owned transport proposals
const VEH = [["van", "Pickup van", "Sample: up to 1.5 tonne"], ["mini", "Mini truck", "Sample: up to 4 tonne"], ["truck", "Truck", "Capacity set by owner"]];
function AG08({ back, say }) {
  const [c, setC] = useState({ crop: "Paddy", qty: "", unit: "quintal", from: "", to: "", veh: "van", cold: false });
  useDirtyGuard(Boolean(c.from || c.to || c.qty));
  return <Flow id="AG08" title="Send crops" sub="Crop transport" owner="Move" back={back} foot={<ZBtn disabled onClick={() => say(UNAVAILABLE)}>Request pickup</ZBtn>}>
    <ZField label="Crop"><ZChips scroll items={CROPS} value={c.crop} onChange={(k) => setC({ ...c, crop: k })} /></ZField>
    <ZField label="How much"><div className="zf-two"><ZInput inputMode="decimal" value={c.qty} onChange={(x) => setC({ ...c, qty: x.target.value.replace(/[^0-9.]/g, "") })} placeholder="e.g. 20" /><ZChips items={[["quintal", "Quintal"], ["bags", "Bags"]]} value={c.unit} onChange={(u) => setC({ ...c, unit: u })} /></div></ZField>
    <ZField label="Pick up from"><ZInput value={c.from} maxLength={80} onChange={(x) => setC({ ...c, from: x.target.value })} placeholder="Village or field" /></ZField>
    <ZField label="Take to"><ZInput value={c.to} maxLength={80} onChange={(x) => setC({ ...c, to: x.target.value })} placeholder="Mandi, storage or buyer" /></ZField>
    <ZRadio items={VEH.map(([k, l, s]) => [k, l, s])} value={c.veh} onChange={(k) => setC({ ...c, veh: k })} />
    <ZCard pad={false}><div className="zk-row" style={{ borderBottom: 0 }}><span className="zk-rt"><b>Cold chain</b><small>Not available yet</small></span><ZToggle on={false} disabled label="Cold chain" /></div></ZCard>
    <ZNote icon={ZI.shield}>On delivery the receiver confirms the weight and signs off. Problems go to support as a trip issue.</ZNote>
  </Flow>;
}
function AG09({ back, say }) {
  const [c, setC] = useState({ kind: "tractor", weight: "", from: "", to: "", load: "owner" });
  useDirtyGuard(Boolean(c.from || c.to));
  return <Flow id="AG09" title="Move a machine" sub="Machine transport" owner="Move" back={back} foot={<ZBtn disabled onClick={() => say(UNAVAILABLE)}>Request transport</ZBtn>}>
    <ZNote kind="info">This is for carrying a machine from one place to another. To hire a machine to work in your field, go back to field services.</ZNote>
    <ZField label="Machine"><ZChips scroll items={[["tractor", "Tractor"], ["harvester", "Harvester"], ["implement", "Implement"], ["other", "Other"]]} value={c.kind} onChange={(k) => setC({ ...c, kind: k })} /></ZField>
    <ZField label="Approximate weight (kg)" hint="Used only to match a suitable vehicle"><ZInput inputMode="numeric" value={c.weight} onChange={(x) => setC({ ...c, weight: x.target.value.replace(/\D/g, "").slice(0, 6) })} /></ZField>
    <ZField label="Pick up from"><ZInput value={c.from} maxLength={80} onChange={(x) => setC({ ...c, from: x.target.value })} /></ZField>
    <ZField label="Take to"><ZInput value={c.to} maxLength={80} onChange={(x) => setC({ ...c, to: x.target.value })} /></ZField>
    <ZField label="Who loads it"><ZChips items={[["owner", "I will"], ["driver", "Driver helps"], ["ramp", "Needs a ramp"]]} value={c.load} onChange={(k) => setC({ ...c, load: k })} /></ZField>
    <ZNote icon={ZI.shield}>Oversize loads need a suitable vehicle and permitted route. Staff confirm this before any job is offered.</ZNote>
  </Flow>;
}
// AG00 — proposal index (review entry; not an app screen)
function AG00({ go }) {
  return <Scr id="AG00" title="Field services — proposals" sub="For founder visual review"><Proposal id="AG00" owner="Work + Move" />
    <ZList><ZRow icon={RI.tractor} title="K03 · Book for the field" sub="APPROVED foundation · implemented" chev onClick={() => go("K03")} /></ZList>
    <ZList>{[["AG01", "What do you need?"], ["AG02", "Your field"], ["AG03", "How do you want to book?"], ["AG04", "Review your request"], ["AG05", "Request status"], ["AG06", "List your machine"], ["AG07", "Book workers"], ["AG08", "Send crops (Move)"], ["AG09", "Move a machine (Move)"]].map(([id, t]) => <ZRow key={id} title={`${id} · ${t}`} sub="NEW PROPOSAL" chev onClick={() => go(id)} />)}</ZList></Scr>;
}

export const FIELD_SCREENS = { AG00, K03, AG01, AG02, AG03, AG04, AG05, AG06, AG07, AG08, AG09 };
export default function ZenField({ ctx, seed }) {
  const [d, setD] = useState(() => ({ ...emptyDraft(), ...(seed || {}) })); const set = (p) => setD((x) => ({ ...x, ...p }));
  return <DraftCtx.Provider value={{ d, set }}><ZenModule area="field" initial="AG00" ctx={ctx} screens={FIELD_SCREENS} /></DraftCtx.Provider>;
}
