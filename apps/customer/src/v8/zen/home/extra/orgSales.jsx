// Zen V2 — Organisation OS: CRM (CRM001–CRM016) and Grocery (GRO002–GRO010) screens connected to org-crm.cjs / org-grocery.cjs (migrations 0010, 0011).
//   CRM001 workspace · CRM002 lead capture · CRM003 import · CRM004 assignment · CRM005 pipeline · CRM006 customers · CRM007 calls · CRM008 visits · CRM009 demos
//   CRM010 quotations · CRM011 sales orders · CRM012 follow-ups · CRM016 reporting      GET/POST /api/v8/org/crm/*
//   GRO002 branch ordering · GRO003 categories · GRO004 weights/units · GRO005 produce · GRO006 baskets · GRO007 slots · GRO008 place order (substitution)
//   GRO009 picking & packing · GRO010 delivery / pickup confirmation       GET/POST /api/v8/org/grocery/*
// Not built, so they stay "not available": CRM003 is paste-only (no file upload), CRM013 territory, CRM014 targets, CRM015 commission. No payment, refund or
// commission is created; delivery states are staff-recorded handovers, not a courier. The server decides who may do what and its refusal is shown in words.
import { useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZList, ZNote, ZPill, ZRow, ZSection } from "../../ZenKit.jsx";
import { Read, useGet, send, say, human, when } from "./org.jsx";
import { Make, useDo, frame } from "./orgWork.jsx";

export const LIVE = new Set(["CRM001", "CRM002", "CRM003", "CRM004", "CRM005", "CRM006", "CRM007", "CRM008", "CRM009", "CRM010", "CRM011", "CRM012", "CRM016", "GRO002", "GRO003", "GRO004", "GRO005", "GRO006", "GRO007", "GRO008", "GRO009", "GRO010"]);
const C = "/api/v8/org/crm", G = "/api/v8/org/grocery";
const rupees = (p) => (p == null ? "" : "₹" + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: p % 100 ? 2 : 0 }));
const None = ({ t }) => <ZCard><p>{t}</p></ZCard>;
const NoPay = () => <ZNote kind="info"><span>No payment is collected here and no refund or commission is created.</span></ZNote>;
const linesOf = (s) => String(s || "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const m = /^(\S+)\s*[x×,:\s]\s*(\d+)$/i.exec(l); return m ? { sku: m[1], qty: Number(m[2]) } : { sku: l, qty: NaN }; });
const STAGES = { new: ["contacted", "qualified", "lost"], contacted: ["qualified", "lost"], qualified: ["proposal", "lost"], proposal: ["qualified", "won", "lost"], won: [], lost: [] };

// ---------------------------------------------------------------- CRM
function Workspace({ space, ctx, go }) {
  const [r, retry] = useGet(C + "/report", space.code, { ctx }); const [f] = useGet(C + "/followups", space.code, { ctx });
  return <><Read st={f} retry={retry} what="your follow-ups">{(d) => <ZSection title="Follow-ups due">{d.rows.length ? <ZList>{d.rows.slice(0, 5).map((x) => <ZRow key={x.code} icon={ZI.calendar} title={`${x.name} · ${human(x.kind)}`} sub={x.due_on + (x.note ? " · " + x.note : "")} right={x.overdue ? <ZPill>Overdue</ZPill> : null} />)}</ZList> : <None t="Nothing is due." />}</ZSection>}</Read>
    {r.status === "ready" && <ZSection title="Pipeline"><ZCard>{r.data.item.stages.length ? r.data.item.stages.map((s) => <div key={s.stage} className="zk-rt"><span>{human(s.stage)}</span><small>{s.n}</small></div>) : <p>No leads yet.</p>}</ZCard></ZSection>}
    <ZSection title="Open"><ZList>{[["CRM002", "Lead capture"], ["CRM003", "Lead import"], ["CRM004", "Lead assignment"], ["CRM005", "Lead pipeline"], ["CRM006", "Customer profile"], ["CRM007", "Call activity"], ["CRM008", "Visit planning"], ["CRM009", "Product demonstration"], ["CRM010", "Quotations"], ["CRM011", "Sales orders"], ["CRM012", "Follow-ups"], ["CRM016", "Sales report"]].map(([id, t]) => <ZRow key={id} icon={ZI.doc} title={t} onClick={() => go(id, { space: space.code })} />)}</ZList></ZSection></>;
}
const Capture = ({ space, ctx }) => <Make title="Capture a lead" ok="Lead saved." done={() => {}} run={(v) => send(ctx, space.code, C + "/leads", { name: v.name.trim(), phone: (v.phone || "").trim() || undefined, source: (v.source || "").trim() || undefined })}
  fields={[{ k: "name", label: "Name", max: 100 }, { k: "phone", label: "Phone (optional)", opt: true, max: 20 }, { k: "source", label: "Source (optional)", opt: true, max: 30, ph: "walk-in" }]} />;
function Import({ space, ctx }) {
  const [t, setT] = useState(""); const [res, setRes] = useState(null); const [err, setErr] = useState(null);
  const go = async () => { setErr(null); setRes(null); const rows = t.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [name, phone] = l.split(",").map((x) => (x || "").trim()); return { name, phone: phone || undefined }; });
    try { setRes((await send(ctx, space.code, C + "/leads/import", { rows, source: "import" })).item); setT(""); } catch (e) { setErr(say(e)); } };
  return <><ZCard><div style={{ display: "grid", gap: 8 }}><b>Paste leads, one per line: name, phone</b><textarea className="zk-input" rows={8} value={t} maxLength={20000} onChange={(e) => setT(e.target.value)} /><ZBtn onClick={go} disabled={!t.trim()}>Import</ZBtn></div></ZCard>
    {res && <ZNote kind="info"><span>{res.added} added{res.skipped.length ? `, ${res.skipped.length} skipped (${res.skipped.slice(0, 3).map((s) => `row ${s.row}: ${s.why}`).join("; ")})` : ""}.</span></ZNote>}{err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}
    <ZNote kind="info"><span>Up to 200 rows at a time. File upload isn't built yet.</span></ZNote></>;
}
function Assign({ space, ctx }) {
  const [st, retry] = useGet(C + "/leads", space.code, { ctx });
  return <><Read st={st} retry={retry} what="leads">{(d) => d.rows.length ? <ZList>{d.rows.map((l) => <ZRow key={l.code} icon={ZI.users} title={`${l.name} · ${l.code}`} sub={`${human(l.stage)} · ${l.assigned_handle || "Unassigned"}`} />)}</ZList> : <None t="No leads yet." />}</Read>
    <Make title="Assign a lead" ok="Lead assigned." done={retry} run={(v) => send(ctx, space.code, C + "/leads/assign", { number: v.number.trim(), handle: v.handle.trim() })} fields={[{ k: "number", label: "Lead number", max: 16, ph: "L12" }, { k: "handle", label: "Member's @handle", max: 41 }]} /></>;
}
function Pipeline({ space, ctx }) {
  const [st, retry] = useGet(C + "/leads", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={st} retry={retry} what="the pipeline">{(d) => d.rows.length ? <ZList>{d.rows.map((l) => <ZRow key={l.code} icon={ZI.users} title={`${l.name} · ${l.code}`} sub={`${human(l.stage)}${l.assigned_handle ? " · " + l.assigned_handle : ""}${l.lost_reason ? " · " + l.lost_reason : ""}`}
    right={<span>{STAGES[l.stage].filter((s) => s !== "lost").map((s) => <button key={s} type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => run(C + "/leads/stage", { number: l.code, stage: s }, `Moved to ${s}.`)}>{human(s)}</button>)}</span>} />)}</ZList> : <None t="No leads yet." />}</Read>{note}
    <Make title="Mark a lead lost" ok="Lead marked lost." done={retry} run={(v) => send(ctx, space.code, C + "/leads/stage", { number: v.number.trim(), stage: "lost", reason: v.reason.trim() })} fields={[{ k: "number", label: "Lead number", max: 16 }, { k: "reason", label: "Reason", max: 200 }]} /></>;
}
function Customers({ space, ctx }) {
  const [st, retry] = useGet(C + "/customers", space.code, { ctx });
  return <><Read st={st} retry={retry} what="customers">{(d) => d.rows.length ? <ZList>{d.rows.map((c) => <ZRow key={c.code} icon={ZI.users} title={c.name} sub={[c.code, c.phone, c.email].filter(Boolean).join(" · ")} />)}</ZList> : <None t="No customers yet." />}</Read>
    <Make title="Add a customer" ok="Customer added." done={retry} run={(v) => send(ctx, space.code, C + "/customers", { name: v.name.trim(), phone: (v.phone || "").trim() || undefined, email: (v.email || "").trim() || undefined, note: (v.note || "").trim() || undefined })}
      fields={[{ k: "name", label: "Name", max: 100 }, { k: "phone", label: "Phone (optional)", opt: true, max: 20 }, { k: "email", label: "Email (optional)", opt: true, max: 120 }, { k: "note", label: "Note (optional)", opt: true, max: 300 }]} />
    <Make title="Turn a lead into a customer" ok="Customer record linked." done={retry} run={(v) => send(ctx, space.code, C + "/leads/convert", { number: v.number.trim() })} fields={[{ k: "number", label: "Lead number", max: 16 }]} />
    <ZNote kind="shield"><span>These are your organisation's own records. They aren't linked to anyone's HOWDI account.</span></ZNote></>;
}
function Timeline({ space, ctx }) {
  const [n, setN] = useState(""); const [q, setQ] = useState(null);
  const [st] = useGet(q ? `${C}/lead?number=${encodeURIComponent(q)}` : null, q ? space.code : null, { ctx });
  return <><ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); setQ(n.trim().toUpperCase()); }}><ZField label="Lead number"><ZInput value={n} maxLength={16} onChange={(e) => setN(e.target.value)} /></ZField><ZBtn type="submit" disabled={!n.trim()}>Show history</ZBtn></form></ZCard>
    {q && <Read st={st} retry={() => {}} what="the lead">{(d) => <><ZCard><div className="zk-rt"><b>{d.item.name} · {human(d.item.stage)}</b><small>{d.item.assigned_handle || "Unassigned"}</small></div></ZCard>
      {d.item.activities.length ? <ZList>{d.item.activities.map((a, i) => <ZRow key={i} icon={ZI.doc} title={human(a.kind)} sub={`${a.happened_on} · ${a.summary}`} />)}</ZList> : <None t="No activity yet." />}</>}</Read>}</>;
}
const Activity = (kind, title) => function A({ space, ctx }) {
  return <><Make title={title} ok="Logged." done={() => {}} run={(v) => send(ctx, space.code, C + "/leads/activity", { number: v.number.trim(), kind, summary: v.summary.trim() })} fields={[{ k: "number", label: "Lead number", max: 16 }, { k: "summary", label: "What happened", max: 300 }]} /><Timeline space={space} ctx={ctx} /></>;
};
function Followups({ space, ctx, kind }) {
  const [st, retry] = useGet(C + "/followups", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  const rows = (d) => d.rows.filter((x) => !kind || x.kind === kind);
  return <><Read st={st} retry={retry} what="follow-ups">{(d) => rows(d).length ? <ZList>{rows(d).map((x) => <ZRow key={x.code} icon={ZI.calendar} title={`${x.name} · ${human(x.kind)}`} sub={`${x.due_on}${x.note ? " · " + x.note : ""}${x.assigned_handle ? " · " + x.assigned_handle : ""}`}
    right={<span>{x.overdue && <ZPill>Overdue</ZPill>} <button type="button" className="zk-link" onClick={() => run(C + "/followups/close", { code: x.code }, "Marked done.")}>Done</button> <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => run(C + "/followups/close", { code: x.code, cancel: true }, "Cancelled.")}>Cancel</button></span>} />)}</ZList> : <None t="Nothing scheduled." />}</Read>{note}
    <Make title="Schedule one" ok="Scheduled." done={retry} run={(v) => send(ctx, space.code, C + "/followups", { number: v.number.trim(), due_on: v.due, kind: kind || v.kind || "call", note: (v.note || "").trim() || undefined })}
      fields={[{ k: "number", label: "Lead number", max: 16 }, { k: "due", label: "Due on", type: "date" }, ...(kind ? [] : [{ k: "kind", label: "Type", options: [["call", "Call"], ["visit", "Visit"], ["demo", "Demo"], ["other", "Other"]] }]), { k: "note", label: "Note (optional)", opt: true, max: 200 }]} /></>;
}
function Quotes({ space, ctx }) {
  const [st, retry] = useGet(C + "/quotes", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={st} retry={retry} what="quotations">{(d) => d.rows.length ? <ZList>{d.rows.map((x) => <ZRow key={x.code} icon={ZI.doc} title={`${x.code} · ${x.name}`} sub={`${human(x.status)} · ${rupees(x.total_paise)}`}
    right={<span>{x.status === "draft" && <button type="button" className="zk-link" onClick={() => run(C + "/quotes/status", { code: x.code, status: "sent" }, "Marked sent.")}>Sent</button>}{x.status === "sent" && <><button type="button" className="zk-link" onClick={() => run(C + "/quotes/status", { code: x.code, status: "accepted" }, "Marked accepted.")}>Accepted</button> <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => run(C + "/quotes/status", { code: x.code, status: "rejected" }, "Marked rejected.")}>Rejected</button></>}</span>} />)}</ZList> : <None t="No quotations yet." />}</Read>{note}
    <QuoteForm space={space} ctx={ctx} done={retry} /><NoPay /></>;
}
function QuoteForm({ space, ctx, done }) {
  const [n, setN] = useState(""); const [t, setT] = useState(""); const [msg, setMsg] = useState(null);
  const go = async () => { setMsg(null); const lines = linesOf(t); if (lines.some((l) => !Number.isInteger(l.qty))) return setMsg({ ok: false, t: "Write each line as SKU quantity, e.g. WIDGET 4." });
    try { const r = await send(ctx, space.code, C + "/quotes", { number: n.trim(), lines }); setMsg({ ok: true, t: `Quotation ${r.item.code} drafted, ${rupees(r.item.total_paise)} at today's catalogue prices.` }); setT(""); done(); } catch (e) { setMsg({ ok: false, t: say(e) }); } };
  return <ZCard><div style={{ display: "grid", gap: 8 }}><b>Draft a quotation</b><ZField label="Lead number"><ZInput value={n} maxLength={16} onChange={(e) => setN(e.target.value)} /></ZField><ZField label="Items, one per line: SKU quantity"><textarea className="zk-input" rows={4} value={t} onChange={(e) => setT(e.target.value)} /></ZField><ZBtn onClick={go} disabled={!n.trim() || !t.trim()}>Create</ZBtn>
    {msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.t}</span></ZNote>}</div></ZCard>;
}
function Orders({ space, ctx }) {
  const [q, retryQ] = useGet(C + "/quotes", space.code, { ctx }); const [o, retry] = useGet(C + "/orders", space.code, { ctx }); const [run, note] = useDo(space, ctx, () => { retry(); retryQ(); });
  return <><ZSection title="Accepted quotations"><Read st={q} retry={retryQ} what="quotations">{(d) => { const a = d.rows.filter((x) => x.status === "accepted"); return a.length ? <ZList>{a.map((x) => <ZRow key={x.code} icon={ZI.doc} title={`${x.code} · ${x.name}`} sub={rupees(x.total_paise)} right={<button type="button" className="zk-link" onClick={() => run(C + "/orders", { code: x.code }, "Sales order confirmed.")}>Confirm order</button>} />)}</ZList> : <None t="No accepted quotations are waiting." />; }}</Read></ZSection>{note}
    <ZSection title="Sales orders"><Read st={o} retry={retry} what="sales orders">{(d) => d.rows.length ? <ZList>{d.rows.map((x) => <ZRow key={x.code} icon={ZI.doc} title={`${x.code} · ${x.name}`} sub={`${human(x.status)} · ${rupees(x.total_paise)} · from ${x.quote}`} right={x.status === "confirmed" ? <button type="button" className="zk-link" onClick={() => run(C + "/orders/cancel", { code: x.code }, "Order cancelled.")}>Cancel</button> : null} />)}</ZList> : <None t="No sales orders yet." />}</Read></ZSection><NoPay /></>;
}
function Report({ space, ctx }) {
  const [st, retry] = useGet(C + "/report", space.code, { ctx });
  return <Read st={st} retry={retry} what="the sales report">{(d) => { const r = d.item; return <><ZSection title="Leads by stage"><ZCard>{r.stages.length ? r.stages.map((s) => <div key={s.stage} className="zk-rt"><span>{human(s.stage)}</span><small>{s.n}</small></div>) : <p>No leads yet.</p>}</ZCard></ZSection>
    <ZSection title="By seller"><ZCard>{r.by_seller.map((s, i) => <div key={i} className="zk-rt"><span>{s.assigned_handle || "Unassigned"}</span><small>{s.leads} leads · {s.won} won</small></div>)}</ZCard></ZSection>
    <ZSection title="This period"><ZCard><div className="zk-rt"><span>Open follow-ups</span><small>{r.followups_open.n} ({r.followups_open.overdue} overdue)</small></div><div className="zk-rt"><span>Quotations</span><small>{r.quotes.map((x) => `${x.n} ${x.status}`).join(" · ") || "none"}</small></div>
      <div className="zk-rt"><span>Confirmed sales orders</span><small>{r.orders.n} · {rupees(r.orders.total_paise)}</small></div><div className="zk-rt"><span>Activity, last 30 days</span><small>{r.activities_30d.map((x) => `${x.n} ${x.kind}`).join(" · ") || "none"}</small></div></ZCard></ZSection>
    <ZNote kind="info"><span>Targets, territories and commission aren't built yet, so none are shown.</span></ZNote></>; }}</Read>;
}

// ---------------------------------------------------------------- Grocery
function Config({ space, ctx, go }) {
  const [st, retry] = useGet(G + "/config", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  const flip = (b, k) => run(G + "/config", { branch: b.branch, accepts_orders: b.accepts_orders, delivery: b.delivery, pickup: b.pickup, [k]: !b[k] }, "Saved.");
  return <><Read st={st} retry={retry} what="branches">{(d) => d.rows.length ? <ZList>{d.rows.map((b) => <ZRow key={b.branch} icon={ZI.store} title={`${b.name} (${b.branch})`} sub={`Orders ${b.accepts_orders ? "on" : "off"} · delivery ${b.delivery ? "on" : "off"} · pickup ${b.pickup ? "on" : "off"}`}
    right={<span><button type="button" className="zk-link" onClick={() => flip(b, "accepts_orders")}>{b.accepts_orders ? "Stop orders" : "Take orders"}</button> <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => flip(b, "delivery")}>Delivery</button> <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={() => flip(b, "pickup")}>Pickup</button></span>} />)}</ZList> : <None t="Add a branch first." />}</Read>{note}
    <ZSection title="Grocery screens"><ZList>{[["GRO003", "Categories"], ["GRO004", "Weight and unit"], ["GRO005", "Fresh produce"], ["GRO006", "Repeat basket"], ["GRO007", "Delivery slots"], ["GRO008", "Place an order"], ["GRO009", "Picking and packing"], ["GRO010", "Delivery or pickup"]].map(([id, t]) => <ZRow key={id} icon={ZI.doc} title={t} onClick={() => go(id, { space: space.code })} />)}</ZList></ZSection>
    <ZNote kind="info"><span>Every branch starts with orders off. Turning it on only lets staff record orders; nothing is paid or dispatched automatically.</span></ZNote></>;
}
function Categories({ space, ctx }) {
  const [st, retry] = useGet(G + "/categories", space.code, { ctx });
  return <><Read st={st} retry={retry} what="categories">{(d) => d.rows.length ? <ZList>{d.rows.map((c) => <ZRow key={c.code} icon={ZI.store} title={c.name} sub={`${c.code} · ${c.items} item${c.items === 1 ? "" : "s"}`} />)}</ZList> : <None t="No categories yet." />}</Read>
    <Make title="Add a category" ok="Category added." done={retry} run={(v) => send(ctx, space.code, G + "/categories", { code: v.code.trim(), name: v.name.trim() })} fields={[{ k: "code", label: "Short code", max: 16, ph: "VEG" }, { k: "name", label: "Name", max: 60 }]} /></>;
}
const Detail = ({ space, ctx }) => <><Make title="Set weight, unit and produce details" ok="Saved." done={() => {}} run={(v) => send(ctx, space.code, G + "/detail", { sku: v.sku.trim(), category: (v.category || "").trim() || undefined, sell_by: v.sell || "unit", weight_step_g: Number(v.step) || undefined, origin: (v.origin || "").trim() || undefined, shelf_life_days: v.shelf ? Number(v.shelf) : undefined, organic: v.organic === "yes", substitutable: v.sub !== "no" })}
  fields={[{ k: "sku", label: "Item SKU", max: 32 }, { k: "category", label: "Category code (optional)", opt: true, max: 16 }, { k: "sell", label: "Sold by", options: [["unit", "Unit (pieces)"], ["weight", "Weight (price is per kg, quantity in grams)"]] }, { k: "step", label: "Weight step in grams (optional)", opt: true, max: 5, ph: "250" },
    { k: "origin", label: "Origin (optional)", opt: true, max: 60 }, { k: "shelf", label: "Shelf life in days (optional)", opt: true, max: 4 }, { k: "organic", label: "Organic?", options: [["no", "No"], ["yes", "Yes"]] }, { k: "sub", label: "Can be substituted?", options: [["yes", "Yes"], ["no", "No"]] }]} />
  <ZNote kind="info"><span>The item must already exist in Store Operations; stock and price are managed there.</span></ZNote></>;
function Produce({ space, ctx }) {
  const [st, retry] = useGet(G + "/catalog", space.code, { ctx });
  return <Read st={st} retry={retry} what="the catalogue">{(d) => d.rows.length ? <ZList>{d.rows.map((x) => <ZRow key={x.sku} icon={ZI.store} title={x.name} sub={[x.sku, x.category, x.origin, x.shelf_life_days != null ? `${x.shelf_life_days} days shelf life` : null, x.organic ? "Organic" : null].filter(Boolean).join(" · ")}
    right={<span>{rupees(x.price_paise)}{x.sell_by === "weight" ? "/kg" : ""} · {x.on_hand}{x.sell_by === "weight" ? " g" : ""}</span>} />)}</ZList> : <None t="No items yet. Add them in Store Operations." />}</Read>;
}
function Baskets({ space, ctx }) {
  const [c, setC] = useState(""); const [q, setQ] = useState(null);
  const [st, retry] = useGet(q ? `${G}/baskets?customer=${encodeURIComponent(q)}` : null, q ? space.code : null, { ctx });
  return <><ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); setQ(c.trim().toUpperCase()); }}><ZField label="Customer code"><ZInput value={c} maxLength={16} onChange={(e) => setC(e.target.value)} placeholder="C1" /></ZField><ZBtn type="submit" disabled={!c.trim()}>Show baskets</ZBtn></form></ZCard>
    {q && <><Read st={st} retry={retry} what="baskets">{(d) => d.rows.length ? d.rows.map((b) => <ZCard key={b.name}><b>{b.name}</b>{b.lines.map((l) => <div key={l.sku} className="zk-rt"><span>{l.name}</span><small>{l.qty}</small></div>)}</ZCard>) : <None t="This customer has no saved baskets." />}</Read>
      <Make title="Add to a basket (quantity 0 removes)" ok="Basket saved." done={retry} run={(v) => send(ctx, space.code, G + "/baskets", { customer: q, name: v.name.trim(), sku: v.sku.trim(), qty: Number(v.qty) })} fields={[{ k: "name", label: "Basket name", max: 60, ph: "Weekly" }, { k: "sku", label: "Item SKU", max: 32 }, { k: "qty", label: "Quantity (grams for weight items)", max: 7 }]} /></>}
    <ZNote kind="shield"><span>Customers are your organisation's CRM records, added in Sales.</span></ZNote></>;
}
function Slots({ space, ctx }) {
  const [st, retry] = useGet(G + "/slots", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={st} retry={retry} what="slots">{(d) => d.rows.length ? <ZList>{d.rows.map((s) => <ZRow key={s.slot} icon={ZI.calendar} title={`${s.day} · ${s.starts_at}–${s.ends_at}`} sub={`${s.branch} · ${human(s.mode)} · ${s.booked}/${s.capacity} booked · slot ${s.slot}`} right={s.status === "open" ? <button type="button" className="zk-link" onClick={() => run(G + "/slots/close", { slot: s.slot }, "Slot closed.")}>Close</button> : <ZPill>Closed</ZPill>} />)}</ZList> : <None t="No upcoming slots." />}</Read>{note}
    <Make title="Add a slot" ok="Slot added." done={retry} run={(v) => send(ctx, space.code, G + "/slots", { branch: v.branch.trim(), day: v.day, starts_at: v.from, ends_at: v.to, mode: v.mode || "delivery", capacity: Number(v.cap) })}
      fields={[{ k: "branch", label: "Branch code", max: 16 }, { k: "day", label: "Day", type: "date" }, { k: "from", label: "From (HH:MM)", max: 5, ph: "10:00" }, { k: "to", label: "To (HH:MM)", max: 5, ph: "12:00" }, { k: "mode", label: "Type", options: [["delivery", "Delivery"], ["pickup", "Pickup"]] }, { k: "cap", label: "Orders it can take", max: 4 }]} /></>;
}
function Place({ space, ctx }) {
  const [v, setV] = useState({ sub: "none" }); const [msg, setMsg] = useState(null); const set = (k, x) => setV({ ...v, [k]: x });
  const go = async () => { setMsg(null); const lines = v.basket ? undefined : linesOf(v.lines); if (lines && lines.some((l) => !Number.isInteger(l.qty))) return setMsg({ ok: false, t: "Write each line as SKU quantity." });
    try { const r = await send(ctx, space.code, G + "/orders", { customer: v.customer.trim(), branch: v.branch.trim(), slot: Number(v.slot), substitution: v.sub, note: (v.note || "").trim() || undefined, basket: (v.basket || "").trim() || undefined, lines }); setMsg({ ok: true, t: `Order ${r.item.code} placed, ${rupees(r.item.total_paise)}. Nothing has been paid.` }); setV({ sub: "none" }); } catch (e) { setMsg({ ok: false, t: say(e) }); } };
  const T = (k, label, extra) => <ZField label={label}><ZInput value={v[k] || ""} maxLength={extra || 40} onChange={(e) => set(k, e.target.value)} /></ZField>;
  return <><ZCard><div style={{ display: "grid", gap: 8 }}><b>Place an order for a customer</b>{T("customer", "Customer code")}{T("branch", "Branch code")}{T("slot", "Slot number (from Delivery slots)", 8)}
    <ZField label="If something is out of stock"><select className="zk-input" value={v.sub} onChange={(e) => set("sub", e.target.value)}><option value="none">No substitutions</option><option value="allow">Substitute a similar item</option><option value="call">Call me first</option></select></ZField>
    {T("basket", "Repeat basket name (optional, replaces the items below)", 60)}<ZField label="Items, one per line: SKU quantity (grams for weight items)"><textarea className="zk-input" rows={4} value={v.lines || ""} onChange={(e) => set("lines", e.target.value)} /></ZField>{T("note", "Note (optional)", 200)}
    <ZBtn onClick={go} disabled={!v.customer || !v.branch || !v.slot || (!v.basket && !v.lines)}>Place order</ZBtn>{msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.t}</span></ZNote>}</div></ZCard><NoPay /></>;
}
function OrderCard({ o, run, ctx, space }) {
  const [full, setFull] = useState(null); const [catalog, setCatalog] = useState([]); const [pq, setPq] = useState({}); const [sub, setSub] = useState({});
  const load = async () => { try {
    const item = (await ctx.api(`${G}/order?number=${encodeURIComponent(o.code)}`, { headers: { "X-HOWDI-Space": space.code } })).item;
    setFull(item);
    if (item?.lines?.some(l => l.substitute_sku) && o.branch) {
      try { const goods = await ctx.api(`${G}/catalog?branch=${encodeURIComponent(o.branch)}`, { headers: { "X-HOWDI-Space": space.code } }); setCatalog(goods.rows || []); }
      catch { setCatalog([]); }
    } else setCatalog([]);
  } catch { setFull(null); } };
  const act = async (path, body, t) => { await run(G + path, { number: o.code, ...body }, t); load(); };
  const L = full;
  return <ZCard><div className="zk-rt"><b>{o.code} · {o.customer}</b><small>{human(o.status)} · {human(o.mode)} · {o.day} {o.starts_at}{o.picker_handle ? " · picker " + o.picker_handle : ""}</small></div>
    <button type="button" className="zk-link" onClick={load}>{L ? "Refresh" : "Show lines"}</button>
    {L && <>{L.lines.map((l) => { const replacement = l.substitute_sku ? catalog.find(x => x.sku === l.substitute_sku) : null; return <div key={l.position} className="zk-rt"><span>{l.position}. {l.name} × {l.qty}{l.unit === "g" ? " g" : ""}</span><small>{human(l.line_status)}{l.picked_qty != null ? ` · picked ${l.picked_qty}` : ""}{l.substitute_sku ? ` · substitute ${replacement?.name || l.substitute_sku} (${l.substitute_sku})` : ""}</small>
      {o.status === "picking" && <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}><input className="zk-input" style={{ width: 70 }} inputMode="numeric" placeholder="qty" value={pq[l.position] || ""} onChange={(e) => setPq({ ...pq, [l.position]: e.target.value.replace(/\D/g, "") })} />
        <button type="button" className="zk-link" onClick={() => act("/orders/pick", { position: l.position, picked_qty: Number(pq[l.position] ?? l.qty) }, "Line updated.")}>Picked</button>
        <input className="zk-input" style={{ width: 90 }} placeholder="substitute SKU" value={sub[l.position] || ""} onChange={(e) => setSub({ ...sub, [l.position]: e.target.value })} />
        <button type="button" className="zk-link" onClick={() => act("/orders/substitute", { position: l.position, substitute_sku: sub[l.position], picked_qty: Number(pq[l.position] || l.qty), customer_agreed: L.substitution === "call" ? window.confirm("Did the customer agree to this substitute?") : undefined }, "Substituted.")}>Substitute</button></div>}</div>; })}
      <div className="zk-rt"><b>Total {rupees(L.total_paise)}</b><small>Substitutions: {human(L.substitution)}</small></div></>}
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
      {o.status === "placed" && <button type="button" className="zk-link" onClick={() => act("/orders/pick-start", {}, "Picking started.")}>Start picking</button>}
      {o.status === "picking" && <button type="button" className="zk-link" onClick={() => act("/orders/pack", {}, "Packed. Stock updated.")}>Pack</button>}
      {o.status === "packed" && o.mode === "pickup" && <button type="button" className="zk-link" onClick={() => act("/orders/ready", {}, "Ready for pickup.")}>Ready for pickup</button>}
      {o.status === "packed" && o.mode === "delivery" && <button type="button" className="zk-link" onClick={() => act("/orders/dispatch", {}, "Marked out for delivery.")}>Out for delivery</button>}
      {o.status === "ready" && <button type="button" className="zk-link" onClick={() => act("/orders/collected", {}, "Marked collected.")}>Collected</button>}
      {o.status === "out_for_delivery" && <button type="button" className="zk-link" onClick={() => act("/orders/delivered", {}, "Marked delivered.")}>Delivered</button>}
      {["placed", "picking"].includes(o.status) && <button type="button" className="zk-link" onClick={() => { const r = window.prompt("Why is this order being cancelled?"); if (r && r.trim().length > 2) act("/orders/cancel", { reason: r.trim() }, "Order cancelled."); }}>Cancel</button>}</div></ZCard>;
}
const Orders2 = (statuses, what) => function O({ space, ctx }) {
  const [st, retry] = useGet(G + "/orders", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={st} retry={retry} what={what}>{(d) => { const r = d.rows.filter((o) => statuses.includes(o.status)); return r.length ? r.map((o) => <OrderCard key={o.code + o.status} o={o} run={run} ctx={ctx} space={space} />) : <None t="Nothing here right now." />; }}</Read>{note}
    <ZNote kind="info"><span>Stock leaves the shelf only when an order is packed. "Out for delivery" and "Delivered" are recorded by staff; no courier is booked and no payment is taken.</span></ZNote></>;
};

function ReturnQueue({ space, ctx }) {
  const [status, setStatus] = useState("requested");
  const [st, retry] = useGet(`${G}/returns?status=${status}`, space.code, { ctx });
  const [code, setCode] = useState(null); const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(null);
  const [reason, setReason] = useState(""); const [received, setReceived] = useState({});
  const load = async (c) => {
    setCode(c); setDetail(null); setMsg(null);
    try { setDetail((await ctx.api(`${G}/returns/detail?code=${encodeURIComponent(c)}`, { headers: { "X-HOWDI-Space": space.code } })).item); }
    catch (e) { setMsg({ ok: false, text: say(e) }); }
  };
  const act = async (path, body, text) => {
    setBusy(true); setMsg(null);
    try {
      const result = await send(ctx, space.code, G + path, body);
      setMsg({ ok: true, text: text || `${human(result.status || "completed")}.` });
      setCode(null); setDetail(null); retry();
    } catch (e) { setMsg({ ok: false, text: say(e) }); }
    setBusy(false);
  };
  const item = detail;
  return <ZSection title="Return requests"><ZCard><div style={{ display: "grid", gap: 8 }}>
    <ZField label="Show returns"><select className="zk-input" value={status} onChange={(e) => { setStatus(e.target.value); setCode(null); setDetail(null); }}>
      {[["requested", "Needs review"], ["approved", "Approved · awaiting receipt"], ["received", "Received"], ["rejected", "Rejected"], ["cancelled", "Cancelled"]].map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </select></ZField>
  </div></ZCard>
    <Read st={st} retry={retry} what="return requests">{(d) => d.rows.length ? <ZList>{d.rows.map((r) => <ZRow key={r.code} icon={ZI.doc} title={`${r.code} · order ${r.order_code}`} sub={`${human(r.reason)} · ${r.units} unit${r.units === 1 ? "" : "s"} · ${when(r.created_at)}`} right={<button type="button" className="zk-link" onClick={() => load(r.code)}>Details</button>} />)}</ZList> : <None t="No returns in this queue." />}</Read>
    {msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.text}</span></ZNote>}
    {item && item.code === code && <ZCard><div style={{ display: "grid", gap: 8 }}>
      <b>{item.code} · order {item.order} · {human(item.status)}</b><p style={{ margin: 0 }}>Reason: {human(item.reason)}{item.note ? ` · ${item.note}` : ""}</p>
      {item.lines.map((l) => <div key={l.sku} className="zk-rt"><span>{l.name} ({l.sku}) · requested {l.qty_requested}{item.status === "approved" ? ` · received ${l.qty_received ?? "not recorded"}` : ""}</span>
        {item.status === "approved" && <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><label>Received <input className="zk-input" style={{ width: 76 }} type="number" min="0" max={l.qty_requested} value={received[l.sku]?.qty ?? l.qty_requested} onChange={(e) => setReceived({ ...received, [l.sku]: { ...received[l.sku], qty: e.target.value } })} /></label><label><input type="checkbox" checked={received[l.sku]?.resellable ?? false} onChange={(e) => setReceived({ ...received, [l.sku]: { ...received[l.sku], resellable: e.target.checked } })} /> Resellable</label></div>}
      </div>)}
      {item.status === "requested" && <><ZField label="Reason for rejection (required to reject)"><ZInput value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} /></ZField><div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><button type="button" className="zk-link" disabled={busy} onClick={() => act("/returns/decide", { code: item.code, decision: "approve" }, "Return approved. Refund is arranged directly with the store; HOWDI did not issue one.")}>Approve return</button><button type="button" className="zk-link" disabled={busy || reason.trim().length < 3} onClick={() => act("/returns/decide", { code: item.code, decision: "reject", note: reason.trim() }, "Return rejected.")}>Reject return</button></div></>}
      {item.status === "approved" && <button type="button" className="zk-link" disabled={busy} onClick={() => act("/returns/receive", { code: item.code, lines: item.lines.map((l) => ({ sku: l.sku, qty_received: Number(received[l.sku]?.qty ?? l.qty_requested), resellable: received[l.sku]?.resellable === true })) }, "Physical receipt recorded. No refund was issued.")}>Record physical receipt</button>}
      {item.status === "received" && !item.restocked && <button type="button" className="zk-link" disabled={busy} onClick={() => act("/returns/restock", { code: item.code }, "Restock result recorded. No refund was issued.")}>Restock eligible items</button>}
      {item.status === "received" && item.restocked && <ZPill>Restock recorded</ZPill>}
      <ZNote kind="info"><span>{item.note_to_customer || "Any refund is arranged directly with the store. HOWDI does not issue refunds."} Restocking only adds physically received, resellable, non batch tracked items.</span></ZNote>
    </div></ZCard>}
  </ZSection>;
}
function GroceryHandover(props) {
  const HandoverOrders = Orders2(["packed", "ready", "out_for_delivery", "delivered", "collected"], "orders for handover");
  return <><HandoverOrders {...props} /><ReturnQueue {...props} /></>;
}

export const SALES_WORK = {
  CRM001: frame("CRM001", "Sales workspace", Workspace), CRM002: frame("CRM002", "Lead capture", Capture), CRM003: frame("CRM003", "Lead import", Import), CRM004: frame("CRM004", "Lead assignment", Assign), CRM005: frame("CRM005", "Lead pipeline", Pipeline),
  CRM006: frame("CRM006", "Customer profile", Customers), CRM007: frame("CRM007", "Call activity", Activity("call", "Log a call")), CRM008: frame("CRM008", "Visit planning", (p) => <Followups {...p} kind="visit" />),
  CRM009: frame("CRM009", "Product demonstration", Activity("demo", "Log a demonstration")), CRM010: frame("CRM010", "Quotation creation", Quotes), CRM011: frame("CRM011", "Sales order", Orders), CRM012: frame("CRM012", "Follow-up scheduler", (p) => <Followups {...p} />), CRM016: frame("CRM016", "Sales reporting", Report),
  GRO002: frame("GRO002", "Local store selection", Config), GRO003: frame("GRO003", "Grocery categories", Categories), GRO004: frame("GRO004", "Weight and unit selection", Detail), GRO005: frame("GRO005", "Fresh produce detail", Produce),
  GRO006: frame("GRO006", "Repeat basket", Baskets), GRO007: frame("GRO007", "Delivery slot", Slots), GRO008: frame("GRO008", "Substitution preferences", Place),
  GRO009: frame("GRO009", "Picking and packing", Orders2(["placed", "picking"], "orders to pick")), GRO010: frame("GRO010", "Delivery or pickup confirmation", GroceryHandover),
};
