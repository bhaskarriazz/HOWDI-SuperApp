// Zen V2 — Organisation OS: Hospitality (HOT002–HOT007, HOT009–HOT014) connected to org-hospitality.cjs (migration 0012), GET/POST /api/v8/org/hospitality/*.
//   HOT002 property & rooms · HOT003 availability · HOT004 reservations · HOT005 check-in · HOT006 check-out · HOT007 hotel bill record
//   HOT009 menu & table booking · HOT010 dine-in ordering · HOT011 takeaway ordering · HOT012 restaurant bill record · HOT013 kitchen dashboard · HOT014 operator dashboard
// Not built, so they stay "not available": HOT001 and HOT008 (public discovery needs a public listing and consent contract; nothing is published). Bills are records
// that staff finalise or void; no payment, refund, settlement or external booking channel exists. The server decides who may do what and its refusal is shown in words.
import { useState } from "react";
import { ZI, ZBtn, ZCard, ZChips, ZField, ZInput, ZList, ZNote, ZPill, ZRow, ZSection } from "../../ZenKit.jsx";
import { Read, useGet, send, say, human, when } from "./org.jsx";
import { Make, useDo, frame } from "./orgWork.jsx";

export const LIVE = new Set(["HOT002", "HOT003", "HOT004", "HOT005", "HOT006", "HOT007", "HOT009", "HOT010", "HOT011", "HOT012", "HOT013", "HOT014"]);
const H = "/api/v8/org/hospitality";
const rupees = (p) => (p == null ? "" : "₹" + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: p % 100 ? 2 : 0 }));
const toPaise = (s) => { const n = Number(String(s || "0").replace(/[^\d.]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : 0; };
const None = ({ t }) => <ZCard><p>{t}</p></ZCard>;
const NoPay = () => <ZNote kind="info"><span>Bills here are records. No payment is collected and no refund or settlement happens.</span></ZNote>;
const hm = (iso) => when(iso);
const parseLines = (s) => String(s || "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const m = /^(\S+)\s*[x×,:\s]\s*(\d+)$/i.exec(l); return m ? { code: m[1], qty: Number(m[2]) } : { code: l, qty: NaN }; });

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]; const TM = /^([01]\d|2[0-3]):[0-5]\d$/;
// Restaurant opening hours and booking-slot rules (POST /hospitality/hours). Customers can only book start times these hours allow; a day left blank is closed; existing bookings are never changed.
function Hours({ space, ctx, branches }) {
  const [b, setB] = useState(branches[0]?.branch || ""); const [st, retry] = useGet(H + "/hours?branch=" + encodeURIComponent(b), space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <ZSection title="Restaurant hours and booking slots">{!branches.length ? <None t="Switch a branch's restaurant on first." /> : <>
    {branches.length > 1 && <ZChips items={branches.map((x) => [x.branch, x.name])} value={b} onChange={setB} />}
    <Read st={st} retry={retry} what="hours">{(d) => <HoursForm key={b + JSON.stringify(d.item || d)} d={d.item || d} b={b} run={run} note={note} />}</Read></>}</ZSection>;
}
function HoursForm({ d, b, run, note }) {
  const [len, setLen] = useState(String(d.slot_minutes)); const [step, setStep] = useState(String(d.slot_step)); const [days, setDays] = useState(d.days.map((x) => [x.opens || "", x.closes || ""]));
  const bad = days.some(([o, c]) => (o || c) && !(TM.test(o) && TM.test(c) && c > o)) || !(Number(len) >= 30 && Number(len) <= 240);
  const set = (i, j, v) => setDays((a) => a.map((r, k) => (k === i ? r.map((x, m) => (m === j ? v.replace(/[^\d:]/g, "").slice(0, 5) : x)) : r)));
  return <ZCard>{!d.configured && <ZNote kind="info"><span>No hours yet — customers see no online table times until you save them.</span></ZNote>}
    <ZField label="Booking length (minutes, 30–240)"><ZInput inputMode="numeric" value={len} onChange={(e) => setLen(e.target.value.replace(/\D/g, "").slice(0, 3))} /></ZField>
    <ZChips items={[["15", "Every 15 min"], ["30", "Every 30 min"], ["60", "Every hour"]]} value={step} onChange={setStep} />
    {DAYS.map((n, i) => <div key={n} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, alignItems: "end" }}><b>{n}</b>
      <ZField label="Opens"><ZInput value={days[i][0]} placeholder="closed" onChange={(e) => set(i, 0, e.target.value)} /></ZField><ZField label="Closes"><ZInput value={days[i][1]} placeholder="closed" onChange={(e) => set(i, 1, e.target.value)} /></ZField></div>)}
    <p className="zl-muted">Use 24-hour times like 12:00 and 22:30. Closing must be after opening on the same day. Existing bookings are not changed.</p>
    {note}<ZBtn disabled={bad} onClick={() => run(H + "/hours", { branch: b, slot_minutes: Number(len), slot_step: Number(step), days: days.map(([o, c], i) => ({ weekday: i, opens: o || null, closes: c || null })) }, "Hours saved.")}>Save hours</ZBtn></ZCard>;
}

function Property({ space, ctx }) {
  const [st, retry] = useGet(H + "/settings", space.code, { ctx }); const [rt, retryT] = useGet(H + "/room-types", space.code, { ctx }); const [rm, retryR] = useGet(H + "/rooms", space.code, { ctx }); const [run, note] = useDo(space, ctx, () => { retry(); retryT(); retryR(); });
  const flip = (b, k) => run(H + "/settings", { branch: b.branch, hotel: b.hotel, restaurant: b.restaurant, online_bookings: b.online_bookings, [k]: !b[k] }, "Saved.");
  return <><Read st={st} retry={retry} what="properties">{(d) => d.rows.length ? <ZList>{d.rows.map((b) => <ZRow key={b.branch} icon={ZI.store} title={`${b.name} (${b.branch})`} sub={`Hotel ${b.hotel ? "on" : "off"} · restaurant ${b.restaurant ? "on" : "off"} · online bookings ${b.online_bookings ? "on" : "off"}`}
    right={<span><button type="button" className="zk-link" onClick={() => flip(b, "hotel")}>Hotel</button> <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => flip(b, "restaurant")}>Restaurant</button> <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => flip(b, "online_bookings")}>Online bookings</button></span>} />)}</ZList> : <None t="Add a branch first; each branch is a property." />}</Read>{note}
    <ZSection title="Room types"><Read st={rt} retry={retryT} what="room types">{(d) => d.rows.length ? <ZList>{d.rows.map((t) => <ZRow key={t.branch + t.code} icon={ZI.doc} title={`${t.name} (${t.code})`} sub={`${t.branch} · sleeps ${t.capacity} · ${t.rooms} room${t.rooms === 1 ? "" : "s"}`} right={<b>{rupees(t.rate_paise)}</b>} />)}</ZList> : <None t="No room types yet." />}</Read></ZSection>
    <Make title="Add a room type" ok="Room type added." done={retryT} run={(v) => send(ctx, space.code, H + "/room-types", { branch: v.branch.trim(), code: v.code.trim(), name: v.name.trim(), capacity: Number(v.cap), rate_paise: toPaise(v.rate) })} fields={[{ k: "branch", label: "Branch code", max: 16 }, { k: "code", label: "Type code", max: 16, ph: "DLX" }, { k: "name", label: "Name", max: 60 }, { k: "cap", label: "Sleeps", max: 2 }, { k: "rate", label: "Rate per night, ₹", max: 10 }]} />
    <ZSection title="Rooms"><Read st={rm} retry={retryR} what="rooms">{(d) => d.rows.length ? <ZList>{d.rows.map((r) => <ZRow key={r.branch + r.number} icon={ZI.store} title={`Room ${r.number}`} sub={`${r.branch} · ${r.type}${r.occupied_by_reservation ? " · occupied" : ""}`}
      right={<button type="button" className="zk-link" onClick={() => run(H + "/rooms/status", { branch: r.branch, number: r.number, status: r.status === "active" ? "out_of_service" : "active" }, "Saved.")}>{r.status === "active" ? "Take out of service" : "Back in service"}</button>} />)}</ZList> : <None t="No rooms yet." />}</Read></ZSection>
    <Make title="Add a room" ok="Room added." done={retryR} run={(v) => send(ctx, space.code, H + "/rooms", { branch: v.branch.trim(), type: v.type.trim(), number: v.number.trim() })} fields={[{ k: "branch", label: "Branch code", max: 16 }, { k: "type", label: "Room type code", max: 16 }, { k: "number", label: "Room number", max: 10 }]} />
    <Read st={st} retry={retry} what="hours">{(d) => <Hours space={space} ctx={ctx} branches={d.rows.filter((x) => x.restaurant)} />}</Read>
    <ZNote kind="info"><span>Nothing is published to travellers. Public listing isn't built yet.</span></ZNote></>;
}
function Availability({ space, ctx }) {
  const [v, setV] = useState({}); const [q, setQ] = useState(null);
  const [st] = useGet(q ? `${H}/availability?branch=${q.b}&from=${q.f}&to=${q.t}` : null, q ? space.code : null, { ctx });
  return <><ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); setQ({ b: v.branch.trim().toUpperCase(), f: v.from, t: v.to }); }}><ZField label="Branch code"><ZInput value={v.branch || ""} maxLength={16} onChange={(e) => setV({ ...v, branch: e.target.value })} /></ZField>
    <ZField label="Arrival"><ZInput type="date" value={v.from || ""} onChange={(e) => setV({ ...v, from: e.target.value })} /></ZField><ZField label="Departure"><ZInput type="date" value={v.to || ""} onChange={(e) => setV({ ...v, to: e.target.value })} /></ZField><ZBtn type="submit" disabled={!v.branch || !v.from || !v.to}>Check</ZBtn></form></ZCard>
    {q && <Read st={st} retry={() => {}} what="availability">{(d) => d.rows.length ? <ZList>{d.rows.map((t) => <ZRow key={t.type} icon={ZI.store} title={`${t.name} (${t.type})`} sub={`Sleeps ${t.capacity} · ${rupees(t.rate_paise)} per night`} right={<b>{t.free} of {t.rooms} free</b>} />)}</ZList> : <None t="No room types here." />}</Read>}</>;
}
function Reservations({ space, ctx }) {
  const [st, retry] = useGet(H + "/reservations?status=booked", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={st} retry={retry} what="reservations">{(d) => d.rows.length ? <ZList>{d.rows.map((r) => <ZRow key={r.code} icon={ZI.calendar} title={`${r.guest_name} · Room ${r.room}`} sub={`${r.code} · ${r.check_in} → ${r.check_out} · ${r.nights} night${r.nights === 1 ? "" : "s"}`}
    right={<span><button type="button" className="zk-link" onClick={() => run(H + "/reservations/cancel", { number: r.code }, "Cancelled.")}>Cancel</button> <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => run(H + "/reservations/no-show", { number: r.code }, "Marked no-show.")}>No-show</button></span>} />)}</ZList> : <None t="No upcoming reservations." />}</Read>{note}
    <Make title="Reserve a room" ok="Reserved. A room was assigned." done={retry} run={(v) => send(ctx, space.code, H + "/reservations", { branch: v.branch.trim(), type: v.type.trim(), guest: v.guest.trim(), from: v.from, to: v.to, guests: Number(v.guests) || 1, note: (v.note || "").trim() || undefined })}
      fields={[{ k: "branch", label: "Branch code", max: 16 }, { k: "type", label: "Room type code", max: 16 }, { k: "guest", label: "Guest code (from Sales customers)", max: 16, ph: "C1" }, { k: "from", label: "Arrival", type: "date" }, { k: "to", label: "Departure", type: "date" }, { k: "guests", label: "Guests", opt: true, max: 2 }, { k: "note", label: "Note (optional)", opt: true, max: 200 }]} />
    <ZNote kind="shield"><span>Guests are your organisation's customer records; nothing links to a HOWDI account. A room is never double-booked.</span></ZNote></>;
}
const Stay = (status, label, path, done) => function S({ space, ctx }) {
  const [st, retry] = useGet(`${H}/reservations?status=${status}`, space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={st} retry={retry} what="stays">{(d) => d.rows.length ? <ZList>{d.rows.map((r) => <ZRow key={r.code} icon={ZI.users} title={`${r.guest_name} · Room ${r.room}`} sub={`${r.code} · ${r.check_in} → ${r.check_out}`} right={<button type="button" className="zk-link" onClick={() => run(H + path, { number: r.code }, done)}>{label}</button>} />)}</ZList> : <None t={status === "booked" ? "Nobody is waiting to check in." : "Nobody is in the house."} />}</Read>{note}
    {status === "booked" && <ZNote kind="info"><span>Check-in works from the arrival date until the day before departure. ID capture isn't built yet.</span></ZNote>}
    {status === "checked_in" && <ZNote kind="info"><span>Checking out opens a bill record for the stay. Nothing is charged.</span></ZNote>}</>;
};
function Bills({ space, ctx, kind }) {
  const [st, retry] = useGet(H + "/bills", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry); const [open, setOpen] = useState(null); const [b, setB] = useState(null);
  const show = async (c) => { setOpen(c); try { setB((await ctx.api(`${H}/bill?code=${c}`, { headers: { "X-HOWDI-Space": space.code } })).item); } catch { setB(null); } };
  const act = async (path, body, t) => { await run(H + path, body, t); if (open) show(open); };
  return <><Read st={st} retry={retry} what="bills">{(d) => { const r = d.rows.filter((x) => x.kind === kind); return r.length ? <ZList>{r.map((x) => <ZRow key={x.code} icon={ZI.doc} title={`${x.code} · ${rupees(x.total_paise)}`} sub={`${human(x.status)} · ${when(x.created_at)}`} right={<button type="button" className="zk-link" onClick={() => show(x.code)}>Open</button>} />)}</ZList> : <None t="No bills yet." />; }}</Read>
    {b && <ZCard><div className="zk-rt"><b>{b.code} · {human(b.status)}</b><small>For {b.for}</small></div>{b.lines.map((l, i) => <div key={i} className="zk-rt"><span>{l.description} × {l.qty}</span><small>{rupees(l.line_paise)}</small></div>)}<div className="zk-rt"><b>Total {rupees(b.total_paise)}</b></div>
      {b.status === "open" && <div style={{ display: "flex", gap: 10 }}><button type="button" className="zk-link" onClick={() => { const d = window.prompt("Charge description"); const a = d && window.prompt("Amount in ₹"); if (d && a) act("/bills/charge", { code: b.code, description: d, unit_paise: toPaise(a) }, "Charge added."); }}>Add charge</button>
        <button type="button" className="zk-link" onClick={() => act("/bills/finalise", { code: b.code }, "Bill finalised.")}>Finalise</button></div>}
      {b.status !== "void" && <button type="button" className="zk-link" onClick={() => { const r = window.prompt("Why is this bill being voided?"); if (r && r.trim().length > 2) act("/bills/void", { code: b.code, reason: r.trim() }, "Bill voided."); }}>Void</button>}</ZCard>}{note}
    {kind === "restaurant" ? <Make title="Bill a served or collected order" ok="Bill record created." done={retry} run={(v) => send(ctx, space.code, H + "/bills/order", { number: v.number.trim() })} fields={[{ k: "number", label: "Order number", max: 16, ph: "HO3" }]} />
      : <Make title="Create a bill after check-out (if voided)" ok="Bill record created." done={retry} run={(v) => send(ctx, space.code, H + "/bills/room", { number: v.number.trim() })} fields={[{ k: "number", label: "Reservation number", max: 16, ph: "RV3" }]} />}<NoPay /></>;
}
function MenuTables({ space, ctx }) {
  const [m, retryM] = useGet(H + "/menu", space.code, { ctx }); const [t, retryT] = useGet(H + "/tables", space.code, { ctx }); const [tb, retryB] = useGet(H + "/table-bookings", space.code, { ctx }); const [run, note] = useDo(space, ctx, () => { retryM(); retryT(); retryB(); });
  return <><ZSection title="Menu"><Read st={m} retry={retryM} what="the menu">{(d) => d.rows.length ? <ZList>{d.rows.map((x) => <ZRow key={x.branch + x.code} icon={ZI.doc} title={`${x.name} (${x.code})`} sub={`${x.branch} · ${x.section}`} right={<span>{rupees(x.price_paise)} <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => run(H + "/menu/availability", { branch: x.branch, code: x.code, available: !x.available }, "Saved.")}>{x.available ? "Mark sold out" : "Back on"}</button></span>} />)}</ZList> : <None t="No menu items yet." />}</Read></ZSection>
    <Make title="Add a menu item" ok="Menu item added." done={retryM} run={(v) => send(ctx, space.code, H + "/menu", { branch: v.branch.trim(), code: v.code.trim(), name: v.name.trim(), section: (v.section || "").trim() || undefined, price_paise: toPaise(v.price) })} fields={[{ k: "branch", label: "Branch code", max: 16 }, { k: "code", label: "Item code", max: 16 }, { k: "name", label: "Name", max: 80 }, { k: "section", label: "Section (optional)", opt: true, max: 40 }, { k: "price", label: "Price, ₹", max: 10 }]} />
    <ZSection title="Tables"><Read st={t} retry={retryT} what="tables">{(d) => d.rows.length ? <ZList>{d.rows.map((x) => <ZRow key={x.branch + x.code} icon={ZI.store} title={`Table ${x.code}`} sub={`${x.branch} · ${x.seats} seats`} right={x.occupied ? <ZPill>Occupied</ZPill> : null} />)}</ZList> : <None t="No tables yet." />}</Read></ZSection>
    <Make title="Add a table" ok="Table added." done={retryT} run={(v) => send(ctx, space.code, H + "/tables", { branch: v.branch.trim(), code: v.code.trim(), seats: Number(v.seats) })} fields={[{ k: "branch", label: "Branch code", max: 16 }, { k: "code", label: "Table code", max: 10 }, { k: "seats", label: "Seats", max: 2 }]} />
    <ZSection title="Today's table bookings"><Read st={tb} retry={retryB} what="table bookings">{(d) => d.rows.length ? <ZList>{d.rows.map((x) => <ZRow key={x.code} icon={ZI.calendar} title={`Table ${x.table} · ${x.party} guests`} sub={`${x.code} · ${hm(x.starts_at)} · ${human(x.status)}${x.guest_name ? " · " + x.guest_name : ""}`}
      right={<span>{x.status === "booked" && <><button type="button" className="zk-link" onClick={() => run(H + "/table-bookings/seat", { number: x.code }, "Seated.")}>Seat</button> <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => run(H + "/table-bookings/cancel", { number: x.code }, "Cancelled.")}>Cancel</button> <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => run(H + "/table-bookings/no-show", { number: x.code }, "Marked no-show.")}>No-show</button></>}
        {x.status === "seated" && <button type="button" className="zk-link" onClick={() => run(H + "/table-bookings/complete", { number: x.code }, "Completed.")}>Done</button>}</span>} />)}</ZList> : <None t="No bookings today." />}</Read></ZSection>{note}
    <Make title="Book a table" ok="Table booked." done={retryB} run={(v) => send(ctx, space.code, H + "/table-bookings", { branch: v.branch.trim(), table: v.table.trim(), party: Number(v.party), starts_at: `${v.at}:00+05:30`, minutes: Number(v.mins) || 90, guest: (v.guest || "").trim() || undefined })}
      fields={[{ k: "branch", label: "Branch code", max: 16 }, { k: "table", label: "Table code", max: 10 }, { k: "party", label: "Party size", max: 2 }, { k: "at", label: "Date and time (India)", type: "datetime-local" }, { k: "mins", label: "Minutes (optional)", opt: true, max: 3, ph: "90" }, { k: "guest", label: "Guest code (optional)", opt: true, max: 16 }]} /></>;
}
const OrderForm = (kind) => function F({ space, ctx }) {
  const [v, setV] = useState({}); const [msg, setMsg] = useState(null); const set = (k, x) => setV({ ...v, [k]: x });
  const go = async () => { setMsg(null); const lines = parseLines(v.lines); if (lines.some((l) => !Number.isInteger(l.qty))) return setMsg({ ok: false, t: "Write each line as CODE quantity, e.g. DOSA 2." });
    try { const r = await send(ctx, space.code, H + "/orders", { kind, branch: v.branch.trim(), table: kind === "dine_in" ? v.table.trim() : undefined, pickup_name: kind === "takeaway" ? (v.name || "").trim() || undefined : undefined, guest: (v.guest || "").trim() || undefined, note: (v.note || "").trim() || undefined, lines }); setMsg({ ok: true, t: `Order ${r.item.code} sent to the kitchen, ${rupees(r.item.total_paise)}. Nothing has been paid.` }); setV({}); } catch (e) { setMsg({ ok: false, t: say(e) }); } };
  const F = (k, label, max = 40) => <ZField label={label}><ZInput value={v[k] || ""} maxLength={max} onChange={(e) => set(k, e.target.value)} /></ZField>;
  return <><ZCard><div style={{ display: "grid", gap: 8 }}><b>{kind === "dine_in" ? "Dine-in order" : "Takeaway order"}</b>{F("branch", "Branch code", 16)}{kind === "dine_in" ? F("table", "Table code", 10) : F("name", "Pickup name", 60)}{F("guest", "Guest code (optional)", 16)}
    <ZField label="Items, one per line: CODE quantity"><textarea className="zk-input" rows={4} value={v.lines || ""} onChange={(e) => set("lines", e.target.value)} /></ZField>{F("note", "Note (optional)", 200)}
    <ZBtn onClick={go} disabled={!v.branch || !v.lines || (kind === "dine_in" ? !v.table : !v.name && !v.guest)}>Send to kitchen</ZBtn>{msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.t}</span></ZNote>}</div></ZCard><NoPay /></>;
};
function Kitchen({ space, ctx }) {
  const [st, retry] = useGet(H + "/orders", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={st} retry={retry} what="orders">{(d) => { const r = d.rows.filter((o) => ["placed", "preparing", "ready"].includes(o.status)).reverse(); return r.length ? <ZList>{r.map((o) => <ZRow key={o.code} icon={ZI.doc} title={`${o.code} · ${o.kind === "dine_in" ? "Table " + o.table : o.kind === "room_service" ? "Room service" : "Takeaway " + (o.pickup_name || "")}`} sub={`${o.items} · ${human(o.status)}`}
    right={<span>{o.status === "placed" && <><button type="button" className="zk-link" onClick={() => run(H + "/orders/start", { number: o.code }, "Preparing.")}>Start</button> <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => { const x = window.prompt("Why is this order being cancelled?"); if (x && x.trim().length > 2) run(H + "/orders/cancel", { number: o.code, reason: x.trim() }, "Cancelled."); }}>Cancel</button></>}
      {o.status === "preparing" && <button type="button" className="zk-link" onClick={() => run(H + "/orders/ready", { number: o.code }, "Ready.")}>Ready</button>}
      {o.status === "ready" && (o.kind !== "takeaway" ? <button type="button" className="zk-link" onClick={() => run(H + "/orders/serve", { number: o.code }, "Served.")}>Served</button> : <button type="button" className="zk-link" onClick={() => run(H + "/orders/collect", { number: o.code }, "Collected.")}>Collected</button>)}</span>} />)}</ZList> : <None t="No open orders." />; }}</Read>{note}</>;
}
function Dashboard({ space, ctx, go }) {
  const [st, retry] = useGet(H + "/dashboard", space.code, { ctx });
  return <><Read st={st} retry={retry} what="the dashboard">{(d) => { const x = d.item; return <ZCard><div className="zk-rt"><span>Arrivals today</span><small>{x.arrivals}</small></div><div className="zk-rt"><span>Departures today</span><small>{x.departures}</small></div><div className="zk-rt"><span>In house</span><small>{x.in_house}</small></div>
    <div className="zk-rt"><span>Rooms</span><small>{x.rooms.total} ({x.rooms.out_of_service} out of service)</small></div><div className="zk-rt"><span>Kitchen</span><small>{x.orders.map((o) => `${o.n} ${o.status}`).join(" · ") || "no open orders"}</small></div>
    <div className="zk-rt"><span>Table bookings today</span><small>{x.table_bookings_today}</small></div><div className="zk-rt"><span>Open bills</span><small>{x.open_bills}</small></div></ZCard>; }}</Read>
    <ZSection title="Open"><ZList>{[["HOT002", "Property & rooms"], ["HOT003", "Room availability"], ["HOT004", "Reservations"], ["HOT005", "Check-in"], ["HOT006", "Check-out"], ["HOT007", "Hotel bills"], ["HOT009", "Menu & tables"], ["HOT010", "Dine-in order"], ["HOT011", "Takeaway order"], ["HOT012", "Restaurant bills"], ["HOT013", "Kitchen"]].map(([id, t]) => <ZRow key={id} icon={ZI.doc} title={t} onClick={() => go(id, { space: space.code })} />)}</ZList></ZSection></>;
}

export const HOSPITALITY_WORK = {
  HOT002: frame("HOT002", "Hotel property detail", Property), HOT003: frame("HOT003", "Room availability", Availability), HOT004: frame("HOT004", "Room reservation", Reservations),
  HOT005: frame("HOT005", "Guest check-in", Stay("booked", "Check in", "/reservations/check-in", "Checked in.")), HOT006: frame("HOT006", "Guest check-out", Stay("checked_in", "Check out", "/reservations/check-out", "Checked out. A bill record was opened.")),
  HOT007: frame("HOT007", "Hotel bill and invoice", (p) => <Bills {...p} kind="room" />), HOT009: frame("HOT009", "Menu and table booking", MenuTables), HOT010: frame("HOT010", "Dine-in ordering", OrderForm("dine_in")),
  HOT011: frame("HOT011", "Takeaway ordering", OrderForm("takeaway")), HOT012: frame("HOT012", "Restaurant bill", (p) => <Bills {...p} kind="restaurant" />), HOT013: frame("HOT013", "Kitchen order dashboard", Kitchen), HOT014: frame("HOT014", "Hospitality operator dashboard", Dashboard),
};
