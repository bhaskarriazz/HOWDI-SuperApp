// NEW PROPOSAL (no Atlas screen id; HOT001 and HOT008 stay unbuilt) — "Book a room or table": a signed-in customer enters a property's exact code, sees only branches whose manager switched
// online bookings ON, books a room or a table with explicit consent, and sees / cancels their own bookings. No payment is taken and nothing is listed publicly.
// Routes: GET /api/v8/org/guest/property|rooms|table-slots|bookings, POST /guest/rooms/book|tables/book|rooms/cancel|tables/cancel (backend/org/org-guest.cjs).
import { useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZNote, ZPill, ZChips } from "../../ZenKit.jsx";
import { Page, Head, signedIn } from "../homeShared.jsx";

const G = "/api/v8/org/guest";
const qs = (o) => "?" + new URLSearchParams(Object.fromEntries(Object.entries(o).filter(([, v]) => v !== "" && v != null))).toString();
const msg = (e) => (e && e.message) || "That didn't work. Please try again.";
const rs = (p) => "₹" + (Number(p) / 100).toLocaleString("en-IN");
const Foot = () => <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>New Zen V2 proposal — awaiting final visual acceptance.</p>;
const tmr = (n) => new Date(Date.now() + 330 * 60000 + n * 86400000).toISOString().slice(0, 10);

function Mine({ ctx, space, tick, bump }) {
  const [d, setD] = useState(null); const [err, setErr] = useState(""); const [k, setK] = useState(-1);
  if (k !== tick) { setK(tick); ctx.api(`${G}/bookings${qs({ space })}`).then((r) => setD(r)).catch((e) => setErr(msg(e))); }
  const cancel = async (kind, number) => { setErr(""); try { await ctx.api(`${G}/${kind}/cancel`, { method: "POST", body: { space, number } }); bump(); } catch (e) { setErr(msg(e)); } };
  const rows = [...(d?.rooms || []).map((r) => ({ ...r, t: `Room · ${r.branch} · ${r.check_in} to ${r.check_out}`, kind: "rooms" })), ...(d?.tables || []).map((r) => ({ ...r, t: `Table for ${r.party} · ${r.branch} · ${new Date(r.starts_at).toLocaleString()}`, kind: "tables" }))];
  return <>{err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}{d && !rows.length && <ZCard><p>No bookings yet.</p></ZCard>}
    {rows.map((r) => <ZCard key={r.number}><b>{r.number}</b> <ZPill>{r.status}</ZPill><p>{r.t}</p>{r.status === "booked" && <ZBtn kind="sec" onClick={() => cancel(r.kind, r.number)}>Cancel booking</ZBtn>}</ZCard>)}</>;
}
function Property({ ctx, space }) {
  const [info, setInfo] = useState(undefined); const [err, setErr] = useState(""); const [branch, setBranch] = useState(""); const [tab, setTab] = useState("room"); const [tick, setTick] = useState(0);
  const [from, setFrom] = useState(tmr(1)); const [to, setTo] = useState(tmr(2)); const [guests, setGuests] = useState("1"); const [types, setTypes] = useState(null); const [type, setType] = useState("");
  const [day, setDay] = useState(tmr(1)); const [party, setParty] = useState("2"); const [slots, setSlots] = useState(null); const [slot, setSlot] = useState("");
  const [name, setName] = useState(""); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false); const [done, setDone] = useState("");
  if (info === undefined) { setInfo(null); ctx.api(`${G}/property${qs({ space })}`).then((r) => { setInfo(r); setBranch(r.branches[0]?.code || ""); }).catch((e) => setErr(msg(e))); }
  if (err && !info) return <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>; if (!info) return null;
  const b = info.branches.find((x) => x.code === branch); const kinds = [b?.hotel && ["room", "Room"], b?.restaurant && ["table", "Table"]].filter(Boolean);
  const look = async () => { setErr(""); try { if (tab === "room") { const r = await ctx.api(`${G}/rooms${qs({ space, branch, from, to })}`); setTypes(r.rows); setType(""); } else { const r = await ctx.api(`${G}/table-slots${qs({ space, branch, day, party })}`); setSlots(r.rows); setSlot(""); } } catch (e) { setErr(msg(e)); } };
  const book = async () => { setBusy(true); setErr(""); setDone(""); try { const r = tab === "room" ? await ctx.api(`${G}/rooms/book`, { method: "POST", body: { space, branch, type, from, to, guests: Number(guests), name: name.trim() || undefined, consent: ok } })
      : await ctx.api(`${G}/tables/book`, { method: "POST", body: { space, branch, starts_at: slot, party: Number(party), name: name.trim() || undefined, consent: ok } }); setDone(`Booked: ${r.item.number}. No payment is taken here.`); setOk(false); setTick((t) => t + 1); } catch (e) { setErr(msg(e)); } setBusy(false); };
  const ready = ok && (tab === "room" ? type : slot);
  return <>
    <ZCard><b>{info.name}</b><ZField label="Branch"><select className="zk-input" value={branch} onChange={(e) => { setBranch(e.target.value); setTypes(null); setSlots(null); setTab("room"); }}>{info.branches.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select></ZField>
      {kinds.length > 1 && <ZChips items={kinds} value={tab} onChange={(v) => { setTab(v); }} />}</ZCard>
    <ZCard>{tab === "room" ? <><ZField label="Arrive"><ZInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></ZField><ZField label="Leave"><ZInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></ZField><ZField label="Guests"><ZInput value={guests} maxLength={2} onChange={(e) => setGuests(e.target.value)} /></ZField></>
      : <><ZField label="Day"><ZInput type="date" value={day} onChange={(e) => setDay(e.target.value)} /></ZField><ZField label="Party size"><ZInput value={party} maxLength={2} onChange={(e) => setParty(e.target.value)} /></ZField></>}
      <ZBtn kind="sec" onClick={look}>{tab === "room" ? "See rooms" : "See times"}</ZBtn>
      {tab === "room" && types && (types.length ? <ZChips items={types.filter((t) => t.free > 0).map((t) => [t.type, `${t.name} · ${rs(t.rate_paise)}/night · ${t.free} left`])} value={type} onChange={setType} /> : <p>No room types here.</p>)}
      {tab === "table" && slots && (slots.length ? <ZChips items={slots.map((s) => [s.starts_at, s.time])} value={slot} onChange={setSlot} /> : <p>No times free on that day. The restaurant may be closed, fully booked, or may not have published its booking hours yet.</p>)}</ZCard>
    {ready || type || slot ? <ZCard><ZField label="Name for the booking"><ZInput value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></ZField>
      <label style={{ display: "flex", gap: 8 }}><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />I agree to share my name with this property for this booking.</label>
      <ZBtn disabled={!ready || busy || !name.trim()} onClick={book}>Book</ZBtn></ZCard> : null}
    {err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}{done && <ZNote kind="info"><span>{done}</span></ZNote>}
    <b>My bookings here</b><Mine ctx={ctx} space={space} tick={tick} bump={() => setTick((t) => t + 1)} /></>;
}
export function BOOKHOS1({ back, ctx }) {
  const user = signedIn(ctx); const [code, setCode] = useState(""); const [space, setSpace] = useState(null);
  return <Page id="BOOKHOS1" bare><Head title="Book a room or table" onBack={back} pill={<ZPill>Proposal</ZPill>} />
    {!user ? <ZCard><p>Sign in to book.</p><ZBtn onClick={() => ctx.requireLogin()}>Sign in</ZBtn></ZCard> : <>
      <ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); setSpace(code.trim().toUpperCase()); }}><ZField label="Property code (ORG-ABC234)"><ZInput value={code} maxLength={10} onChange={(e) => setCode(e.target.value)} /></ZField><ZBtn type="submit" disabled={!code.trim()}>Open</ZBtn></form></ZCard>
      {space && <Property key={space} ctx={ctx} space={space} />}</>}
    <ZNote kind="info"><span>No payment is taken in the app and properties are not listed publicly: you need the property's code. The property confirms details with you itself.</span></ZNote><Foot /></Page>;
}
