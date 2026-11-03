// Zen V2 — Organisation OS: Store Operations (STR) and POS foundation (POS) screens connected to org-store.cjs / org-pos.cjs (migrations 0008, 0009).
//   STR002 Stock by location    GET /store/stock, /store/items; POST /store/items          stock.view / stock.manage
//   STR003 Stock inward         POST /store/inward                                          stock.manage
//   STR004 Suppliers            GET/POST /store/suppliers                                   stock.view / stock.manage
//   STR005 Stock transfer       POST /store/transfer          STR006 Adjustment  POST /store/adjust
//   STR007 Low stock & reorder  GET /store/low; POST /store/reorder
//   STR008 Batch & expiry       GET /store/batches            STR010 Movement ledger  GET /store/ledger
//   POS001 Counters & cashiers  GET/POST /pos/counters, /pos/assignments, GET /pos/my-counters
//   POS003 Open shift  POS004 New sale  POS005 Item search  POS006 Discount approval  POS007 Payment method (label only)  POS008 Receipt
//   POS009 Returns  POS010 Void with approval  POS011 Held bills  POS013 Close shift & cash count  POS014 Daily summary
// Not built, so they stay "not available": POS002 cashier PIN, POS012 offline queue. (STR009 barcode labels live in orgOps.jsx.) No payment is collected and no refund is issued:
// tender is a label and returns only restore stock. The server decides who may do what and its refusal is shown in words.
import { useEffect, useRef, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZList, ZNote, ZPill, ZRow, ZSection } from "../../ZenKit.jsx";
import { Read, useGet, send, say, human, when } from "./org.jsx";
import { Make, useDo, frame } from "./orgWork.jsx";
import { onAccountBoundary } from "../../../../howdiAccountCache.js";
import { scopeOf, scoped } from "./orgScope.jsx";

export const LIVE = new Set(["STR002", "STR003", "STR004", "STR005", "STR006", "STR007", "STR008", "STR010", "POS001", "POS003", "POS004", "POS005", "POS006", "POS007", "POS008", "POS009", "POS010", "POS011", "POS013", "POS014"]);
const O = "/api/v8/org", ST = O + "/store", PS = O + "/pos";
const rupees = (p) => (p == null ? "" : "₹" + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: p % 100 ? 2 : 0 }));
const toPaise = (s) => { const n = Number(String(s || "0").replace(/[^\d.]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : 0; };
const None = ({ t }) => <ZCard><p>{t}</p></ZCard>;
const Pay = () => <ZNote kind="info"><span>HOWDI does not collect money here. Tender is only a record of how the customer paid, and returns restore stock without issuing a refund.</span></ZNote>;

// ---------------------------------------------------------------- Store operations
function StockByLocation({ space, ctx }) {
  const [st, retry] = useGet(ST + "/stock", space.code, { ctx }); const [itick, setItick] = useState(0);
  return <><Read st={st} retry={retry} what="stock">{(d) => d.stock.length ? <ZList>{d.stock.map((x) => <ZRow key={x.sku + x.branch} icon={ZI.store} title={x.name} sub={`${x.branch} · ${x.sku}`} right={<span>{x.on_hand} {x.unit}{x.low && <> <ZPill>Low</ZPill></>}</span>} />)}</ZList> : <None t="No stock recorded yet. Record stock inward to start the ledger." />}</Read>
    <ItemList key={itick} space={space} ctx={ctx} reload={retry} />
    <Make title="Add an item" ok="Item added." done={() => { retry(); setItick((n) => n + 1); }} run={(v) => send(ctx, space.code, ST + "/items", { sku: v.sku.trim(), name: v.name.trim(), unit: (v.unit || "").trim() || undefined, barcode: (v.barcode || "").trim() || undefined, price_paise: toPaise(v.price), tracks_batches: v.batches === "yes" })}
      fields={[{ k: "sku", label: "SKU", ph: "RICE1", max: 32 }, { k: "name", label: "Name", max: 100 }, { k: "unit", label: "Unit (optional)", opt: true, max: 12, ph: "pcs" }, { k: "barcode", label: "Barcode (optional)", opt: true, max: 40 }, { k: "price", label: "Selling price in ₹ (optional)", opt: true, max: 12 }, { k: "batches", label: "Track batch and expiry?", options: [["no", "No"], ["yes", "Yes"]] }]} /></>;
}
// STR002 items (org-store.cjs listItems / archiveItem). Archiving stops an item being sold or rung up; the backend has no un-archive,
// so it takes two steps. The server decides who may archive (stock.manage) and its refusal is shown in words.
function ItemList({ space, ctx, reload }) {
  const [st, retry] = useGet(ST + "/items", space.code, { ctx }); const [ask, setAsk] = useState(null);
  const [run, note] = useDo(space, ctx, () => { retry(); reload(); setAsk(null); });
  return <ZSection title="Items"><Read st={st} retry={retry} what="items">{(d) => d.items.length ? <ZList>{d.items.map((x) => <ZRow key={x.sku} icon={ZI.store} title={x.name} sub={`${x.sku} · ${rupees(x.price_paise)}${x.tracks_batches ? " · batch item" : ""}`}
    right={x.status === "archived" ? <ZPill>Archived</ZPill> : ask === x.sku ? <span><button type="button" className="zk-link" onClick={() => run(ST + "/items/archive", { sku: x.sku }, `${x.name} archived. It can no longer be sold; its stock history stays.`)}>Confirm archive</button> <button type="button" className="zk-link" style={{ marginLeft: 8 }} onClick={() => setAsk(null)}>Keep</button></span> : <button type="button" className="zk-link" onClick={() => setAsk(x.sku)}>Archive</button>} />)}</ZList> : <None t="No items yet." />}</Read>{note}
    <ZNote kind="info"><span>Archiving stops an item being sold or rung up. It cannot be undone here, and its stock history stays in the ledger.</span></ZNote></ZSection>;
}
const itemBranchFields = [{ k: "sku", label: "Item SKU", max: 32 }, { k: "branch", label: "Branch code", max: 16 }];
function Inward({ space, ctx }) {
  return <><Make title="Record stock inward" ok="Stock recorded." done={() => {}} run={(v) => send(ctx, space.code, ST + "/inward", { sku: v.sku.trim(), branch: v.branch.trim(), qty: Number(v.qty), supplier: (v.supplier || "").trim() || undefined, ref: (v.ref || "").trim() || undefined, batch: (v.batch || "").trim() || undefined, expiry_on: v.expiry || undefined })}
    fields={[...itemBranchFields, { k: "qty", label: "Quantity", max: 7 }, { k: "supplier", label: "Supplier code (optional)", opt: true, max: 16 }, { k: "ref", label: "Invoice / reference (optional)", opt: true, max: 40 }, { k: "batch", label: "Batch (if the item tracks batches)", opt: true, max: 24 }, { k: "expiry", label: "Expiry (if tracked)", type: "date", opt: true }]} />
    <ZNote kind="info"><span>Every inward is added to the ledger and cannot be edited later; correct mistakes with an adjustment.</span></ZNote></>;
}
function Suppliers({ space, ctx }) {
  const [st, retry] = useGet(ST + "/suppliers", space.code, { ctx });
  return <><Read st={st} retry={retry} what="suppliers">{(d) => d.suppliers.length ? <ZList>{d.suppliers.map((s) => <ZRow key={s.code} icon={ZI.users} title={s.name} sub={s.code} right={s.status !== "active" ? <ZPill>Archived</ZPill> : null} />)}</ZList> : <None t="No suppliers yet." />}</Read>
    <Make title="Add a supplier" ok="Supplier added." done={retry} run={(v) => send(ctx, space.code, ST + "/suppliers", { code: v.code.trim(), name: v.name.trim() })} fields={[{ k: "code", label: "Short code", max: 16, ph: "AGRO" }, { k: "name", label: "Name", max: 100 }]} />
    <ZNote kind="shield"><span>No bank or payment details are kept for suppliers.</span></ZNote></>;
}
const Transfer = ({ space, ctx }) => <Make title="Transfer stock between branches" ok="Transfer recorded." done={() => {}} run={(v) => send(ctx, space.code, ST + "/transfer", { sku: v.sku.trim(), from: v.from.trim(), to: v.to.trim(), qty: Number(v.qty), batch: (v.batch || "").trim() || undefined, note: (v.note || "").trim() || undefined })}
  fields={[{ k: "sku", label: "Item SKU", max: 32 }, { k: "from", label: "From branch", max: 16 }, { k: "to", label: "To branch", max: 16 }, { k: "qty", label: "Quantity", max: 7 }, { k: "batch", label: "Batch (if tracked)", opt: true, max: 24 }, { k: "note", label: "Note (optional)", opt: true, max: 200 }]} />;
const Adjust = ({ space, ctx }) => <><Make title="Adjust stock (damage, loss, count correction)" ok="Adjustment recorded." done={() => {}} run={(v) => send(ctx, space.code, ST + "/adjust", { sku: v.sku.trim(), branch: v.branch.trim(), delta: Number(v.delta), reason: v.reason.trim(), batch: (v.batch || "").trim() || undefined })}
  fields={[...itemBranchFields, { k: "delta", label: "Change (use − for damage or loss)", max: 8, ph: "-3" }, { k: "reason", label: "Reason", max: 200 }, { k: "batch", label: "Batch (if tracked)", opt: true, max: 24 }]} />
  <ZNote kind="info"><span>Stock can't go below zero. The reason and your name go into the audit trail.</span></ZNote></>;
function Low({ space, ctx }) {
  const [st, retry] = useGet(ST + "/low", space.code, { ctx });
  return <><Read st={st} retry={retry} what="low stock">{(d) => d.low.length ? <ZList>{d.low.map((x) => <ZRow key={x.sku + x.branch} icon={ZI.alert} title={x.name} sub={`${x.branch} · reorder at ${x.reorder_level}`} right={<b>{x.on_hand}</b>} />)}</ZList> : <None t="Nothing is at or below its reorder level." />}</Read>
    <Make title="Set a reorder level" ok="Reorder level saved." done={retry} run={(v) => send(ctx, space.code, ST + "/reorder", { sku: v.sku.trim(), branch: v.branch.trim(), level: Number(v.level) })} fields={[...itemBranchFields, { k: "level", label: "Reorder at or below", max: 7 }]} /></>;
}
function Batches({ space, ctx }) {
  const [w, setW] = useState(""); const [st, retry] = useGet(ST + "/batches" + (w ? `?within_days=${w}` : ""), space.code, { ctx });
  return <><ZField label="Expiring within (days, optional)"><ZInput value={w} maxLength={4} onChange={(e) => setW(e.target.value.replace(/\D/g, ""))} /></ZField>
    <Read st={st} retry={retry} what="batches">{(d) => d.batches.length ? <ZList>{d.batches.map((b) => <ZRow key={b.sku + b.branch + b.batch_code} icon={ZI.calendar} title={`${b.name} · ${b.batch_code}`} sub={`${b.branch} · ${b.expiry_on ? "expires " + b.expiry_on : "no expiry set"}`} right={<b>{b.on_hand}</b>} />)}</ZList> : <None t="No batches match." />}</Read></>;
}
function Ledger({ space, ctx }) {
  const [st, retry] = useGet(ST + "/ledger", space.code, { ctx });
  return <Read st={st} retry={retry} what="the ledger">{(d) => d.ledger.length ? <ZList>{d.ledger.map((m) => <ZRow key={m.id} icon={ZI.doc} title={`${human(m.kind)} · ${m.name}`} sub={`${m.branch} · ${when(m.created_at)}${m.ref ? " · " + m.ref : ""}${m.note ? " · " + m.note : ""}`} right={<b>{m.qty > 0 ? "+" : ""}{m.qty}</b>} />)}</ZList> : <None t="The ledger is empty." />}</Read>;
}

// ---------------------------------------------------------------- POS
// The bill pointer: the number of the bill being rung up on this device. It belongs to one account and one organisation (`scope`).
// Every read goes through billFor(), which drops the number when the scope differs. Every write comes from a POS screen that is still
// mounted for that same scope, so a late response from an earlier account or organisation cannot set it.
let pointer = { scope: null, no: null };
const clearPointer = () => { pointer = { scope: null, no: null }; };
const billFor = (ctx, space) => { const s = scopeOf(ctx, space); if (s !== pointer.scope) pointer = { scope: s, no: null }; return pointer.no; };
const rememberBill = (scope, no) => { if (scope !== pointer.scope) pointer = { scope, no: null }; pointer.no = no; };
// Sign-out and a sign-in as a different account are reported by the account cache, so the pointer is dropped at that moment,
// without waiting for a POS screen to render again.
onAccountBoundary(clearPointer);
// `alive` is false once this screen has unmounted, so its in-flight responses are discarded instead of applied.
function usePosScreen() {
  const alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  return alive;
}
function Counters({ space, ctx, go }) {
  const [st, retry] = useGet(PS + "/counters", space.code, { ctx }); const [mine] = useGet(PS + "/my-counters", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><ZSection title="Counters"><Read st={st} retry={retry} what="counters">{(d) => d.counters.length ? <ZList>{d.counters.map((c) => <ZRow key={c.code} icon={ZI.store} title={`${c.name} (${c.code})`} sub={`${c.branch} · ${c.cashiers} cashier${c.cashiers === 1 ? "" : "s"}${c.shift_open ? " · shift open" : ""}`} right={c.status !== "active" ? <ZPill>Closed</ZPill> : null} />)}</ZList> : <None t="No counters yet." />}</Read></ZSection>
    <Make title="Add a counter" ok="Counter added." done={retry} run={(v) => send(ctx, space.code, PS + "/counters", { code: v.code.trim(), name: v.name.trim(), branch: v.branch.trim() })} fields={[{ k: "code", label: "Counter code", max: 16, ph: "C1" }, { k: "name", label: "Name", max: 60 }, { k: "branch", label: "Branch code", max: 16 }]} />
    <Make title="Assign a cashier" ok="Cashier assigned." done={retry} run={(v) => send(ctx, space.code, PS + "/assignments", { counter: v.counter.trim(), handle: v.handle.trim() })} fields={[{ k: "counter", label: "Counter code", max: 16 }, { k: "handle", label: "Member's @handle", max: 41, ph: "@name" }]} />{note}
    <ZSection title="Your counters"><Read st={mine} retry={() => {}} what="your counters">{(d) => d.my_counters.length ? <ZList>{d.my_counters.map((c) => <ZRow key={c.code} icon={ZI.store} title={c.name} sub={`${c.branch} · ${c.shift_open ? "shift open" : "no shift open"}`} right={<button type="button" className="zk-link" onClick={() => go("POS003", { space: space.code })}>Open shift</button>} />)}</ZList> : <None t="You aren't assigned to a counter." />}</Read></ZSection>
    <ZSection title="POS screens"><ZList>{[["POS003", "Open shift"], ["POS004", "New sale"], ["POS005", "Item search"], ["POS006", "Discount approval"], ["POS007", "Payment method"], ["POS008", "Receipts"], ["POS009", "Returns"], ["POS010", "Void with approval"], ["POS011", "Held bills"], ["POS013", "Close shift & cash count"], ["POS014", "Daily summary"]].map(([id, t]) => <ZRow key={id} icon={ZI.doc} title={t} onClick={() => go(id, { space: space.code })} />)}</ZList></ZSection>
    <ZNote kind="info"><span>Sign-in is your HOWDI account plus a counter assignment; a separate cashier PIN isn't built yet.</span></ZNote></>;
}
function OpenShift({ space, ctx, go }) {
  const [cur, reload] = useGet(PS + "/shift", space.code, { ctx });
  return <Read st={cur} retry={reload} what="your shift">{(d) => d.shift ? <><ZCard><div className="zk-rt"><b>Shift open on {d.shift.counter}</b><small>{d.shift.branch} · float {rupees(d.shift.opening_float_paise)} · since {when(d.shift.opened_at)}</small></div></ZCard><ZBtn onClick={() => go("POS004", { space: space.code })}>Start selling</ZBtn></>
    : <Make title="Open a shift" ok="Shift opened." done={reload} run={(v) => send(ctx, space.code, PS + "/shift/open", { counter: v.counter.trim(), opening_float_paise: toPaise(v.float) })} fields={[{ k: "counter", label: "Counter code", max: 16 }, { k: "float", label: "Cash in the drawer, ₹", opt: true, max: 12 }]} />}</Read>;
}
function BillView({ bill }) {
  return <ZCard><div className="zk-rt"><b>{bill.number} · {human(bill.status)}</b></div>
    {bill.lines.map((l, i) => <div key={i} className="zk-rt"><span>{i + 1}. {l.name} × {l.qty}{l.batch_code ? ` (batch ${l.batch_code})` : ""}</span><small>{rupees(l.line_paise)}</small></div>)}
    {bill.discount_paise > 0 && <div className="zk-rt"><small>Discount {rupees(bill.discount_paise)} · {human(bill.discount_status)}</small></div>}
    <div className="zk-rt"><b>Total {rupees(bill.total_paise)}</b>{bill.receipt_no && <small>Receipt {bill.receipt_no} · paid by {bill.tender}</small>}</div></ZCard>;
}
function Sale({ space, ctx, go }) {
  const alive = usePosScreen(); const scope = scopeOf(ctx, space); const cur = billFor(ctx, space);
  const [bill, setBill] = useState(null); const [msg, setMsg] = useState(null); const [code, setCode] = useState(""); const [qty, setQty] = useState("1"); const [disc, setDisc] = useState(""); const [why, setWhy] = useState("");
  const [pick, setPick] = useState(null); const seq = useRef(0); const [drop, setDrop] = useState(""); const [notice, setNotice] = useState(null);
  // The cashier's own open drafts, so a draft survives an account switch (the device pointer is cleared, the server keeps the draft).
  const [drafts, retryDrafts] = useGet(PS + "/bills?status=draft", space.code, { ctx });
  // A response for a screen that has gone is dropped. Of the live responses, only the latest request may change what is on screen.
  const apply = (r, my) => { if (!alive.current) return; const b = r.bill; if (b.status === "draft") rememberBill(scope, b.number); else if (billFor(ctx, space) === b.number) rememberBill(scope, null); if (my === seq.current) { setBill(b); setPick(null); } };
  const reportErr = (my, e) => { if (alive.current && my === seq.current) setMsg(say(e)); };
  const call = async (path, body) => { const my = ++seq.current; setMsg(null); try { const r = await send(ctx, space.code, PS + path, body); apply(r, my); return r.bill; } catch (e) {
    if (path === "/bill/line" && /choose a batch/i.test(say(e))) { try { const b = await ctx.api(`${PS}/batches?number=${encodeURIComponent(body.number)}&sku=${encodeURIComponent(body.sku)}`, { headers: { "X-HOWDI-Space": space.code } }); if (alive.current && my === seq.current) { setPick({ body, rows: b.batches || [] }); setMsg("This item is batch-tracked. Choose the batch being sold."); } } catch (e2) { reportErr(my, e2); } return null; }
    reportErr(my, e); return null; } };
  const open = async (n) => { const my = ++seq.current; setMsg(null); try { const r = await ctx.api(`${PS}/bill?number=${encodeURIComponent(n)}`, { headers: { "X-HOWDI-Space": space.code } }); if (!alive.current) return; if (r.bill.status === "draft") rememberBill(scope, r.bill.number); if (my === seq.current) setBill(r.bill); } catch (e) { reportErr(my, e); } };
  const begin = () => { setNotice(null); return call("/bill/new", {}); };
  // POS004 abandon (org-pos.cjs abandon: own draft or held bill, reason 3-200 characters, becomes void). Nothing is charged and no stock moves.
  const cancelBill = async (e) => { e.preventDefault(); const b = await call("/bill/abandon", { number: bill.number, reason: drop.trim() }); if (!b || !alive.current) return; setBill(null); setDrop(""); setNotice(`Bill ${b.number} cancelled. Nothing was charged and no stock moved.`); retryDrafts(); };
  return <>{!bill ? <><ZBtn onClick={begin}>New bill</ZBtn>{cur && <ZBtn onClick={() => open(cur)}>Continue {cur}</ZBtn>}<Read st={drafts} retry={retryDrafts} what="your open bills">{(d) => d.bills.length ? <ZList>{d.bills.map((x) => <ZRow key={x.number} icon={ZI.doc} title={`${x.number} · ${human(x.status)}`} sub={`${x.counter} · ${when(x.created_at)}`} right={<button type="button" className="zk-link" onClick={() => open(x.number)}>Continue</button>} />)}</ZList> : null}</Read></> : <>
    <BillView bill={bill} />
    {bill.status === "draft" && <ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); call("/bill/line", { number: bill.number, sku: code.trim(), qty: Number(qty) || 1 }).then((b) => b && setCode("")); }}>
      <ZField label="Scan or type SKU / barcode"><ZInput value={code} maxLength={40} onChange={(e) => setCode(e.target.value)} /></ZField><ZField label="Quantity"><ZInput value={qty} maxLength={6} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} /></ZField>
      <ZBtn type="submit" disabled={!code.trim()}>Add</ZBtn></form>
      {pick && <ZSection title="Choose a batch (earliest expiry first)">{pick.rows.length ? <ZList>{pick.rows.map((r) => <ZRow key={r.batch} icon={ZI.doc} title={`Batch ${r.batch}`} sub={`${r.on_hand} in stock${r.expiry_on ? " · expires " + r.expiry_on : ""}${r.expired ? " · EXPIRED" : ""}`}
        right={r.expired ? <ZPill>Expired</ZPill> : <button type="button" className="zk-link" onClick={() => call("/bill/line", { ...pick.body, batch: r.batch })}>Sell from this batch</button>} />)}</ZList> : <ZNote kind="info"><span>No batch has stock at this branch.</span></ZNote>}</ZSection>}
      {bill.lines.length > 0 && <button type="button" className="zk-link" onClick={() => call("/bill/line/remove", { number: bill.number, position: bill.lines.length })}>Remove last line</button>}</ZCard>}
    {bill.status === "draft" && bill.lines.length > 0 && <>
      <ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); call("/bill/discount", { number: bill.number, discount_paise: toPaise(disc), reason: why.trim() }); }}>
        <ZField label="Discount in ₹ (needs approval)"><ZInput value={disc} maxLength={10} onChange={(e) => setDisc(e.target.value)} /></ZField><ZField label="Reason (3 to 120 characters)"><ZInput value={why} maxLength={120} onChange={(e) => setWhy(e.target.value)} /></ZField>
        {toPaise(disc) > bill.lines.reduce((a, l) => a + l.line_paise, 0) && <ZNote kind="err" icon={ZI.alert}><span>A discount cannot exceed the bill subtotal.</span></ZNote>}
        <ZBtn type="submit" disabled={!(toPaise(disc) > 0) || why.trim().length < 3 || toPaise(disc) > bill.lines.reduce((a, l) => a + l.line_paise, 0)}>Ask for approval</ZBtn></form>
        {/* org-pos.cjs requestDiscount: an amount of 0 clears the discount; it needs no reason and no approval. */}
        {bill.discount_paise > 0 && <button type="button" className="zk-link" onClick={() => call("/bill/discount", { number: bill.number, discount_paise: 0 }).then((b) => { if (b && alive.current) { setDisc(""); setWhy(""); } })}>Remove discount</button>}</ZCard>
      <ZBtn onClick={() => go("POS007", { space: space.code })}>Go to payment method</ZBtn><button type="button" className="zk-link" onClick={async () => { if (await call("/bill/hold", { number: bill.number })) setBill(null); }}>Hold this bill</button></>}
    {bill.status === "draft" && <ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={cancelBill}>
      <ZField label="Why cancel this bill?"><ZInput value={drop} maxLength={200} onChange={(e) => setDrop(e.target.value)} /></ZField>
      <ZBtn type="submit" kind="sec" disabled={drop.trim().length < 3}>Cancel this bill</ZBtn></form></ZCard>}
    <button type="button" className="zk-link" onClick={() => setBill(null)}>Switch bill</button></>}
    {notice && !bill && <ZNote kind="info"><span role="status">{notice}</span></ZNote>}
    {msg && <ZNote kind="err" icon={ZI.alert}><span>{msg}</span></ZNote>}<Pay /></>;
}
function Search({ space, ctx }) {
  const alive = usePosScreen();
  const [q, setQ] = useState(""); const [res, setRes] = useState(null); const [msg, setMsg] = useState(null); const seq = useRef(0);
  const find = async (e) => { e.preventDefault(); const my = ++seq.current; setMsg(null); try { const l = (await ctx.api(`${PS}/lookup?q=${encodeURIComponent(q.trim())}`, { headers: { "X-HOWDI-Space": space.code } })).lookup; if (alive.current && my === seq.current) setRes(l); } catch (er) { if (alive.current && my === seq.current) { setRes(null); setMsg(say(er)); } } };
  // The bill is the one this device is ringing up for this account and organisation at the moment of the click.
  const add = async (sku) => { if (!alive.current) return; const my = ++seq.current; try { const n = billFor(ctx, space); if (!n) throw new Error("Start a bill on the New sale screen first."); await send(ctx, space.code, PS + "/bill/line", { number: n, sku, qty: 1 }); if (alive.current && my === seq.current) setMsg("Added to " + n + "."); } catch (er) { if (alive.current && my === seq.current) setMsg(say(er)); } };
  return <><ZCard><form onSubmit={find} style={{ display: "grid", gap: 8 }}><ZField label="Name, SKU or barcode"><ZInput value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} /></ZField><ZBtn type="submit" disabled={!q.trim()}>Search</ZBtn></form></ZCard>
    {res && (res.length ? <ZList>{res.map((x) => <ZRow key={x.sku} icon={ZI.store} title={x.name} sub={`${x.sku} · ${rupees(x.price_paise)} · ${x.on_hand} in stock${x.tracks_batches ? " · batch item" : ""}`} right={x.tracks_batches ? <ZPill>Not sellable yet</ZPill> : <button type="button" className="zk-link" onClick={() => add(x.sku)}>Add</button>} />)}</ZList> : <None t="No items match." />)}
    {msg && <ZNote kind="info"><span>{msg}</span></ZNote>}</>;
}
function Tender({ space, ctx }) {
  const alive = usePosScreen(); const scope = scopeOf(ctx, space); const cur = billFor(ctx, space);
  const [res, setRes] = useState(null); const [msg, setMsg] = useState(null); const seq = useRef(0);
  const [st] = useGet(cur ? `${PS}/bill?number=${cur}` : null, cur ? space.code : null, { ctx });
  const done = async (t) => { const n = billFor(ctx, space); if (!n) return; const my = ++seq.current; setMsg(null); try { const r = await send(ctx, space.code, PS + "/bill/finalise", { number: n, tender: t }); if (!alive.current) return; if (billFor(ctx, space) === n) rememberBill(scope, null); if (my === seq.current) setRes(r.bill); } catch (e) { if (alive.current && my === seq.current) setMsg(say(e)); } };
  if (!cur && !res) return <None t="No bill is open. Start one on the New sale screen." />;
  return <>{res ? <><BillView bill={res} /><ZNote kind="info"><span>Receipt recorded.</span></ZNote></> : <><Read st={st} retry={() => {}} what="the bill">{(d) => <><BillView bill={d.bill} /><ZSection title="How did the customer pay?"><div style={{ display: "flex", gap: 8 }}>{["cash", "upi", "card"].map((t) => <ZBtn key={t} onClick={() => done(t)}>{t.toUpperCase()}</ZBtn>)}</div></ZSection></>}</Read></>}
    {msg && <ZNote kind="err" icon={ZI.alert}><span>{msg}</span></ZNote>}<Pay /></>;
}
function Discounts({ space, ctx }) {
  const [st, retry] = useGet(PS + "/discounts", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={st} retry={retry} what="discount requests">{(d) => d.discounts.length ? <ZList>{d.discounts.map((x) => <ZRow key={x.number} icon={ZI.doc} title={`${x.number} · ${rupees(x.discount_paise)} off`} sub={x.discount_reason}
    right={<span><button type="button" className="zk-link" onClick={() => run(PS + "/bill/discount/decide", { number: x.number, approve: true }, "Approved.")}>Approve</button> <button type="button" className="zk-link" style={{ marginLeft: 8 }} onClick={() => run(PS + "/bill/discount/decide", { number: x.number, approve: false }, "Rejected.")}>Reject</button></span>} />)}</ZList> : <None t="No discounts are waiting." />}</Read>{note}
    <ZNote kind="shield"><span>You can't approve a discount on your own bill.</span></ZNote></>;
}
function Receipts({ space, ctx }) {
  const [st, retry] = useGet(PS + "/bills?status=finalised", space.code, { ctx }); const [open, setOpen] = useState(null); const [b, setB] = useState(null);
  const show = async (n) => { setOpen(n); setB(null); try { setB((await ctx.api(`${PS}/bill?number=${n}`, { headers: { "X-HOWDI-Space": space.code } })).bill); } catch { setB(null); } };
  return <><Read st={st} retry={retry} what="receipts">{(d) => d.bills.length ? <ZList>{d.bills.map((x) => <ZRow key={x.number} icon={ZI.doc} title={`${x.receipt_no} · ${rupees(x.total_paise)}`} sub={`${x.number} · ${x.counter} · ${when(x.created_at)}`} right={<button type="button" className="zk-link" onClick={() => show(x.number)}>View</button>} />)}</ZList> : <None t="No receipts yet." />}</Read>{open && b && <BillView bill={b} />}</>;
}
const Returns = ({ space, ctx }) => <><Make title="Record a return" ok="Return recorded. No refund has been issued." done={() => {}} run={(v) => send(ctx, space.code, PS + "/bill/return", { number: v.number.trim(), sku: v.sku.trim(), qty: Number(v.qty), batch: (v.batch || "").trim() || undefined, reason: v.reason.trim() })} fields={[{ k: "number", label: "Bill number", max: 24, ph: "B12" }, { k: "sku", label: "Item SKU", max: 32 }, { k: "qty", label: "Quantity", max: 6 }, { k: "batch", label: "Batch (for batch-tracked items)", max: 24, opt: true }, { k: "reason", label: "Reason", max: 200 }]} /><Pay />
  <ZNote kind="shield"><span>Needs approval rights, and not on your own bill.</span></ZNote></>;
const Void = ({ space, ctx }) => <><Make title="Void a finalised bill" ok="Bill voided and stock restored." done={() => {}} run={(v) => send(ctx, space.code, PS + "/bill/void", { number: v.number.trim(), reason: v.reason.trim() })} fields={[{ k: "number", label: "Bill number", max: 24 }, { k: "reason", label: "Reason", max: 200 }]} />
  <ZNote kind="shield"><span>Needs approval rights, and not on your own bill. Voiding does not refund anyone.</span></ZNote></>;
function Held({ space, ctx }) {
  const alive = usePosScreen(); const scope = scopeOf(ctx, space);
  const [st, retry] = useGet(PS + "/bills?status=held", space.code, { ctx }); const [msg, setMsg] = useState(null);
  // Resume and cancel are only applied while this screen is still the live one for its account and organisation.
  const act = async (path, body, okText, onOk) => { setMsg(null); try { await send(ctx, space.code, path, body); if (!alive.current) return; setMsg({ ok: true, t: okText }); onOk(); retry(); } catch (e) { if (alive.current) setMsg({ ok: false, t: say(e) }); } };
  return <><Read st={st} retry={retry} what="held bills">{(d) => d.bills.length ? <ZList>{d.bills.map((x) => <ZRow key={x.number} icon={ZI.doc} title={x.number} sub={`${x.counter} · ${when(x.created_at)}`} right={<span><button type="button" className="zk-link" onClick={() => act(PS + "/bill/hold", { number: x.number, resume: true }, "Resumed. Continue it on New sale.", () => rememberBill(scope, x.number))}>Resume</button> <button type="button" className="zk-link" style={{ marginLeft: 8 }} onClick={() => act(PS + "/bill/abandon", { number: x.number, reason: "Abandoned from held list" }, "Bill cancelled.", () => { if (billFor(ctx, space) === x.number) rememberBill(scope, null); })}>Cancel</button></span>} />)}</ZList> : <None t="No held bills." />}</Read>
    {msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.t}</span></ZNote>}</>;
}
function CloseShift({ space, ctx }) {
  const [res, setRes] = useState(null);
  return res ? <ZCard><div className="zk-rt"><b>Shift closed</b><small>Expected {rupees(res.expected_cash_paise)} · counted {rupees(res.counted_cash_paise)} · difference {rupees(res.variance_paise)}</small></div></ZCard>
    : <><Make title="Count the drawer and close" ok="Shift closed." done={() => {}} run={async (v) => setRes((await send(ctx, space.code, PS + "/shift/close", { counted_cash_paise: toPaise(v.counted), note: (v.note || "").trim() || undefined })).shift)} fields={[{ k: "counted", label: "Cash counted, ₹", max: 12 }, { k: "note", label: "Note (optional)", opt: true, max: 200 }]} />
      <ZNote kind="info"><span>Held and draft bills must be finished first. Nothing is banked or settled.</span></ZNote></>;
}
function Summary({ space, ctx }) {
  const [st, retry] = useGet(PS + "/summary", space.code, { ctx }); const [sh] = useGet(PS + "/shifts", space.code, { ctx });
  return <><Read st={st} retry={retry} what="today's summary">{(d) => <ZCard><div className="zk-rt"><b>{d.summary.bills} bill{d.summary.bills === 1 ? "" : "s"} · {rupees(d.summary.total_paise)}</b><small>{d.summary.voided} voided · {d.summary.held} held · {d.summary.returned_units} unit(s) returned</small></div></ZCard>}</Read>
    <ZSection title="Shifts"><Read st={sh} retry={() => {}} what="shifts">{(d) => d.shifts.length ? <ZList>{d.shifts.map((s, i) => <ZRow key={i} icon={ZI.users} title={`${s.counter} · ${s.handle || "Cashier"}`} sub={s.status === "open" ? `Open since ${when(s.opened_at)}` : `Counted ${rupees(s.counted_cash_paise)} vs expected ${rupees(s.expected_cash_paise)}`} right={s.status === "closed" && s.variance_paise ? <ZPill>{rupees(s.variance_paise)}</ZPill> : null} />)}</ZList> : <None t="No shifts yet." />}</Read></ZSection></>;
}

export const STORE_WORK = {
  STR002: frame("STR002", "Stock by location", scoped(StockByLocation)), STR003: frame("STR003", "Stock inward", scoped(Inward)), STR004: frame("STR004", "Suppliers", scoped(Suppliers)), STR005: frame("STR005", "Stock transfer", scoped(Transfer)),
  STR006: frame("STR006", "Adjustment / damage", scoped(Adjust)), STR007: frame("STR007", "Low stock & reorder", scoped(Low)), STR008: frame("STR008", "Batch & expiry", scoped(Batches)), STR010: frame("STR010", "Movement ledger", scoped(Ledger)),
  POS001: frame("POS001", "Counters & cashiers", scoped(Counters)), POS003: frame("POS003", "Open shift", scoped(OpenShift)), POS004: frame("POS004", "New sale", scoped(Sale)), POS005: frame("POS005", "Item search", scoped(Search)), POS006: frame("POS006", "Discount approval", scoped(Discounts)),
  POS007: frame("POS007", "Payment method", scoped(Tender)), POS008: frame("POS008", "Receipt", scoped(Receipts)), POS009: frame("POS009", "Returns", scoped(Returns)), POS010: frame("POS010", "Void with approval", scoped(Void)),
  POS011: frame("POS011", "Held bills", scoped(Held)), POS013: frame("POS013", "Close shift & cash count", scoped(CloseShift)), POS014: frame("POS014", "Daily summary", scoped(Summary)),
};
