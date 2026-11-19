// SH11 Grocery store (by organisation code) · SH12 My grocery orders.
// These are real store requests under the native customer session, not synthetic checkout or in-app payments.
import { useRef, useState } from "react";
import { ZI, ZBtn, ZCard, ZCheck, ZField, ZInput, ZList, ZNote, ZRow, ZSection } from "../ZenKit.jsx";
import { Screen, useLoad, Loading, ErrorBox, Empty, fmtDay } from "./shared.jsx";

const O = "/api/v8/org/shop";
const rs = (p) => "₹" + (Number(p) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const say = (e) => (e && e.message) || "That didn't work. Please try again.";
const q = (o) => "?" + new URLSearchParams(Object.fromEntries(Object.entries(o).filter(([, v]) => v))).toString();
const un = (r) => (r && (r.item || r)) || {};
const spaceFrom = (params) => /^ORG-[A-Z2-7]{6}$/.test(String(params?.space || "").toUpperCase()) ? String(params.space).toUpperCase() : "";
const RETURNABLE = ["ready", "out_for_delivery", "collected", "delivered"];
const unknownWrite = (e) => e?.sent !== false && (!e?.status || e.status >= 500 || e?.code === "SESSION_CHANGED");
const quantityText = (qty, unit) => `${qty} ${unit === "g" ? "g" : "item" + (qty === 1 ? "" : "s")}`;

export function SH11({ back, go, ctx, params }) {
  const [code, setCode] = useState(spaceFrom(params)); const [space, setSpace] = useState(spaceFrom(params) || null);
  return <Screen id="SH11" title="Grocery store" kicker="Order from a store" onBack={back} ctx={ctx}>
    {!ctx.user ? <ZCard><p>Sign in to order from a store.</p><ZBtn onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></ZCard> : <>
      <ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); setSpace(code.trim().toUpperCase()); }}><ZField label="Store code (ORG-ABC234)"><ZInput value={code} maxLength={10} onChange={(e) => setCode(e.target.value)} /></ZField><ZBtn type="submit" disabled={!code.trim()}>Open store</ZBtn></form></ZCard>
      {space && <Store key={space} ctx={ctx} space={space} go={go} />}
      <ZRow icon={ZI.bag} title="My grocery orders" chev onClick={() => go("SH12", space ? { space } : {})} /></>}
    <ZNote kind="info">No payment is taken in the app. The store confirms your request and handles payment itself.</ZNote></Screen>;
}
function Store({ ctx, space, go }) {
  const info = useLoad(() => ctx.api(`${O}/store${q({ space })}`), [ctx, space]);
  const [selectedBranch, setSelectedBranch] = useState(""); const [placing, setPlacing] = useState(false);
  if (info.status === "loading") return <Loading />;
  if (info.status === "error") return <ErrorBox msg={info.error} onRetry={info.reload} />;
  const store = un(info.data), branches = Array.isArray(store.branches) ? store.branches : [];
  const branch = branches.find((b) => b.code === selectedBranch)?.code || branches[0]?.code;
  if (!branch) return <Empty title="No branch is taking orders" sub="Try this store again later." />;
  return <>
    {branches.length > 1 && <ZField label="Store branch"><select className="zk-input" value={branch} disabled={placing} onChange={(e) => setSelectedBranch(e.target.value)}>{branches.map((b) => <option key={b.code} value={b.code}>{b.name || b.code}</option>)}</select><small>Changing branch starts a new basket and clears the previous slot and address consent.</small></ZField>}
    <BranchStore key={`${space}:${branch}`} ctx={ctx} space={space} branch={branch} name={store.name} go={go} onPlacing={setPlacing} />
  </>;
}
function BranchStore({ ctx, space, branch, name: storeName, go, onPlacing }) {
  const addresses = useLoad(() => ctx.api("/api/addresses/me"), [ctx]);
  const cat = useLoad(() => ctx.api(`${O}/catalogue${q({ space, branch })}`), [ctx, space, branch]);
  const sl = useLoad(() => ctx.api(`${O}/slots${q({ space, branch })}`), [ctx, space, branch]);
  const [bag, setBag] = useState({}); const [slot, setSlot] = useState(""); const [name, setName] = useState(""); const [note, setNote] = useState("");
  const [addrId, setAddrId] = useState(""); const [consent, setConsent] = useState(false); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false); const [uncertain, setUncertain] = useState(false); const pending = useRef(false);
  const items = cat.data?.rows || [], slots = sl.data?.rows || [], addrs = Array.isArray(addresses.data?.addresses) ? addresses.data.addresses : [];
  const lines = Object.entries(bag).filter(([, n]) => n > 0).map(([sku, qty]) => ({ sku, qty }));
  const chosenSlot = slots.find((x) => String(x.slot) === slot), isDelivery = chosenSlot?.mode === "delivery";
  const chosen = addrs.find((a) => String(a.id) === addrId);
  const set = (item, direction) => {
    if (pending.current || uncertain) return;
    const step = item.sell_by === "weight" ? Math.max(1, Number(item.weight_step_g) || 100) : 1;
    setBag((old) => ({ ...old, [item.sku]: Math.max(0, Math.min(Math.floor(1000000 / step) * step, (old[item.sku] || 0) + direction * step)) }));
  };
  const place = async () => {
    if (pending.current || uncertain || !lines.length || !chosenSlot || chosenSlot.left < 1 || (isDelivery && !(chosen && consent))) return;
    pending.current = true; setBusy(true); onPlacing(true); setMsg(null);
    try {
      const result = un(await ctx.api(`${O}/orders`, { method: "POST", body: { space, branch, slot, lines, name: name.trim() || undefined, note: note.trim() || undefined,
        ...(isDelivery && chosen ? { delivery_address: { name: chosen.full_name, phone: chosen.phone, line1: chosen.address_line1, line2: chosen.address_line2 || undefined, landmark: chosen.landmark || undefined, city: chosen.city, pincode: chosen.pincode }, address_consent: true } : {}) } }));
      if (!result.number) throw Object.assign(new Error("The store response did not confirm an order number."), { sent: true });
      setMsg({ ok: true, t: `Request ${result.number} saved. Payment is arranged with the store.`, number: result.number }); setBag({}); setConsent(false); sl.reload();
    } catch (e) {
      const unknown = unknownWrite(e); setUncertain(unknown);
      setMsg({ ok: false, t: unknown ? "The order result could not be confirmed. Check your grocery orders before placing another request." : say(e) });
    } finally { pending.current = false; setBusy(false); onPlacing(false); }
  };
  return <>
    <ZSection title={storeName || "Store"}>
      {cat.status === "loading" ? <Loading /> : cat.status === "error" ? <ErrorBox msg={cat.error} onRetry={cat.reload} /> : items.length ? <ZList>{items.map((i) => <ZRow key={i.sku} icon={ZI.bag} title={i.name} sub={`${rs(i.price_paise)}${i.sell_by === "weight" ? " per kg" : ""}${i.in_stock ? "" : " · out of stock"}`}
        right={i.in_stock ? <span style={{ whiteSpace: "nowrap" }}><button type="button" className="zk-link" aria-label={`Remove ${i.name}`} disabled={busy || uncertain || !bag[i.sku]} onClick={() => set(i, -1)}>−</button> {i.sell_by === "weight" ? `${bag[i.sku] || 0} g` : bag[i.sku] || 0} <button type="button" className="zk-link" aria-label={`Add ${i.name}`} disabled={busy || uncertain} onClick={() => set(i, 1)}>+</button></span> : null} />)}</ZList> : <Empty title="Nothing to order" sub="This branch has no items online yet." />}
    </ZSection>
    {lines.length > 0 && <ZSection title="Your order"><ZCard><div style={{ display: "grid", gap: 12 }}>
      {sl.status === "loading" ? <Loading /> : sl.status === "error" ? <ErrorBox msg={sl.error} onRetry={sl.reload} /> : !slots.length ? <ZNote>No pickup or delivery slots are open for this branch.</ZNote> : <ZField label="Delivery or pickup slot"><select className="zk-input" value={slot} disabled={busy || uncertain} onChange={(e) => { setSlot(e.target.value); setConsent(false); }}><option value="">Choose a slot</option>{slots.map((s) => <option key={s.slot} value={s.slot} disabled={s.left < 1}>{`${s.day} ${s.starts_at}–${s.ends_at} · ${s.mode}${s.left < 1 ? " (full)" : ""}`}</option>)}</select></ZField>}
      <ZField label="Your name (first order only)"><ZInput value={name} disabled={busy || uncertain} maxLength={100} onChange={(e) => setName(e.target.value)} /></ZField><ZField label="Note (optional)"><ZInput value={note} disabled={busy || uncertain} maxLength={300} onChange={(e) => setNote(e.target.value)} /></ZField>
      {isDelivery && <ZField label="Delivery address">{addresses.status === "loading" ? <Loading /> : addresses.status === "error" ? <ErrorBox msg={addresses.error} onRetry={addresses.reload} /> : addrs.length ? <select className="zk-input" value={addrId} disabled={busy || uncertain} onChange={(e) => { setAddrId(e.target.value); setConsent(false); }}><option value="">Choose a saved address</option>{addrs.map((a) => <option key={a.id} value={a.id}>{`${a.label || "Address"} · ${a.address_line1}, ${a.city} ${a.pincode}`}</option>)}</select> : <small>Save an address in your account first.</small>}</ZField>}
      {isDelivery && chosen && <ZCheck checked={consent} disabled={busy || uncertain} onChange={setConsent}>Share this address and phone number with the store for this order only. It is removed when the order ends.</ZCheck>}
      <ZBtn disabled={!chosenSlot || chosenSlot.left < 1 || busy || uncertain || cat.status !== "ready" || sl.status !== "ready" || (isDelivery && !(chosen && consent))} onClick={place}>{busy ? "Sending request…" : "Place order"}</ZBtn>
    </div></ZCard></ZSection>}
    {msg && <><ZNote kind={msg.ok ? "info" : "err"}>{msg.t}</ZNote>{(msg.number || uncertain) && <ZBtn kind="sec" onClick={() => go("SH12", { space, ...(msg.number ? { number: msg.number } : {}) })}>View my grocery orders</ZBtn>}</>}
  </>;
}
export function SH12({ back, ctx, params }) {
  const [code, setCode] = useState(spaceFrom(params)); const [space, setSpace] = useState(spaceFrom(params) || null);
  return <Screen id="SH12" title="My grocery orders" onBack={back} ctx={ctx}>
    {!ctx.user ? <ZCard><p>Sign in to see your orders.</p><ZBtn onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></ZCard> : <>
      <ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); setSpace(code.trim().toUpperCase()); }}><ZField label="Store code"><ZInput value={code} maxLength={10} onChange={(e) => setCode(e.target.value)} /></ZField><ZBtn type="submit" disabled={!code.trim()}>Show my orders</ZBtn></form></ZCard>
      {space && <Orders key={space} ctx={ctx} space={space} number={params?.number} />}</>}
    <ZNote kind="info">You only ever see your own orders. Returns ask the store to review; HOWDI does not issue a refund.</ZNote></Screen>;
}
function Orders({ ctx, space, number }) {
  const l = useLoad(() => ctx.api(`${O}/orders${q({ space })}`), [ctx, space]);
  const [msg, setMsg] = useState(null), [selected, setSelected] = useState(number || ""), [busy, setBusy] = useState(""); const pending = useRef(false);
  const cancel = async (reference) => {
    if (pending.current) return; pending.current = true; setBusy(reference); setMsg(null);
    try { const result = un(await ctx.api(`${O}/orders/cancel`, { method: "POST", body: { space, number: reference } })); if (result.status !== "cancelled") throw new Error("The cancellation was not confirmed. Refresh the order."); setMsg({ ok: true, t: `Order ${reference} cancelled.` }); l.reload(); }
    catch (e) { setMsg({ ok: false, t: `${say(e)} Refresh the order before retrying.` }); }
    finally { pending.current = false; setBusy(""); }
  };
  return <>
    {l.status === "loading" ? <Loading /> : l.status === "error" ? <ErrorBox msg={l.error} onRetry={l.reload} /> : !(l.data?.rows || []).length ? <Empty title="No orders" sub="You haven't ordered from this store." /> : <ZList>{l.data.rows.map((o) => <ZRow key={o.number} icon={ZI.bag} title={o.number} sub={`${String(o.status).replace(/_/g, " ")} · ${o.mode} · ${fmtDay(o.day + "T" + (o.starts_at || "00:00"))}`}
      right={<span style={{ display: "flex", flexWrap: "wrap", gap: 12 }}><button type="button" className="zk-link" onClick={() => setSelected(selected === o.number ? "" : o.number)}>{selected === o.number ? "Close" : "View order"}</button>{o.status === "placed" && <button type="button" className="zk-link" disabled={Boolean(busy)} onClick={() => cancel(o.number)}>{busy === o.number ? "Cancelling…" : "Cancel"}</button>}</span>} />)}</ZList>}
    <ZBtn kind="sec" disabled={Boolean(busy)} onClick={l.reload}>Refresh orders</ZBtn>
    {selected && <GroceryOrder key={`${selected}:${l.status}`} ctx={ctx} space={space} number={selected} onMessage={(t) => setMsg({ ok: true, t })} />}
    {msg && <ZNote kind={msg.ok ? "info" : "err"}>{msg.t}</ZNote>}
  </>;
}
function GroceryOrder({ ctx, space, number, onMessage }) {
  const detail = useLoad(() => ctx.api(`${O}/order${q({ space, number })}`), [ctx, space, number]);
  if (detail.status === "loading") return <Loading />;
  if (detail.status === "error") return <ErrorBox msg={detail.error} onRetry={detail.reload} />;
  const order = un(detail.data);
  if (!order.number) return <Empty title="Order unavailable" sub="Refresh your orders to choose a request saved to your account." />;
  return <ZSection title={`Order ${order.number}`}>
    <ZCard><b>{String(order.status || "").replace(/_/g, " ")}</b><p>{order.mode} · {order.day} · {order.starts_at}–{order.ends_at}</p>
      {(order.lines || []).map((line, i) => <p key={`${line.sku}:${i}`}>{line.name} · {quantityText(line.qty, line.unit)}{line.line_status === "substituted" ? ` · substituted with ${line.substitute_sku}` : line.line_status === "short" ? " · partially available" : ""}</p>)}
      <b>Order total {rs(order.total_paise)}</b><p>No in-app payment. The store handles payment and any refund.</p>
    </ZCard>
    {RETURNABLE.includes(order.status) && <ReturnForm ctx={ctx} space={space} order={order} onDone={onMessage} />}
  </ZSection>;
}
// Only picked items with known quantities are selectable. Rejected/cancelled requests release their quantity;
// requested/approved/received requests consume it. The server remains the eligibility authority at submission.
function eligibleLines(order, requests) {
  const used = new Map();
  for (const request of requests) if (["requested", "approved", "received"].includes(request.status)) for (const line of request.lines || []) used.set(line.sku, (used.get(line.sku) || 0) + Number(line.qty_requested || 0));
  const duplicate = new Set(), seen = new Set();
  for (const line of order.lines || []) { const sku = line.line_status === "substituted" ? line.substitute_sku : line.sku; if (seen.has(sku)) duplicate.add(sku); seen.add(sku); }
  return (order.lines || []).filter((line) => ["picked", "substituted"].includes(line.line_status)).map((line) => {
    const sku = line.line_status === "substituted" ? line.substitute_sku : line.sku;
    // The current customer DTO omits picked_qty. For 'picked', backend rules guarantee qty === picked_qty;
    // never infer a substituted item's quantity from the originally ordered SKU.
    const quantity = Number(line.picked_qty ?? (line.line_status === "picked" ? line.qty : NaN));
    return { sku, name: line.line_status === "substituted" ? `Substitute for ${line.name}` : line.name, unit: line.unit, remaining: Math.max(0, quantity - (used.get(sku) || 0)), unavailable: !sku || !Number.isInteger(quantity) || duplicate.has(sku) };
  });
}
const REASONS = [["damaged", "Damaged"], ["wrong_item", "Wrong item"], ["quality", "Quality problem"], ["missing", "Missing item"], ["other", "Other"]];
function ReturnForm({ ctx, space, order, onDone }) {
  const number = order.number;
  const mine = useLoad(() => ctx.api(`${O}/returns${q({ space, number })}`), [ctx, space, number]);
  const [reason, setReason] = useState("damaged"), [note, setNote] = useState(""), [quantities, setQuantities] = useState({}), [msg, setMsg] = useState(null), [busy, setBusy] = useState(false); const pending = useRef(false);
  const requests = mine.data?.rows || [], items = eligibleLines(order, requests), selectable = items.filter((item) => !item.unavailable && item.remaining > 0);
  const lines = selectable.filter((item) => Number(quantities[item.sku]) > 0).map((item) => ({ sku: item.sku, qty: Number(quantities[item.sku]) }));
  const valid = mine.status === "ready" && lines.length > 0 && lines.length <= 30 && lines.every((line) => Number.isInteger(line.qty) && line.qty > 0 && line.qty <= selectable.find((item) => item.sku === line.sku).remaining);
  const send = async () => {
    if (!valid || pending.current) return; pending.current = true; setBusy(true); setMsg(null);
    try {
      const result = un(await ctx.api(`${O}/returns`, { method: "POST", body: { space, number, reason, note: note.trim() || undefined, lines } }));
      if (!result.code) throw new Error("The return reference could not be confirmed. Refresh the return history before retrying.");
      setQuantities({}); setNote(""); mine.reload(); onDone(`Return ${result.code} requested. The store will review it; no refund is issued automatically.`);
    } catch (e) { setMsg(`${say(e)} Refresh return history before retrying if the result is unclear.`); mine.reload(); }
    finally { pending.current = false; setBusy(false); }
  };
  const cancel = async (code) => {
    if (pending.current) return; pending.current = true; setBusy(true); setMsg(null);
    try { const result = un(await ctx.api(`${O}/returns/cancel`, { method: "POST", body: { space, code } })); if (result.status !== "cancelled") throw new Error("The withdrawal was not confirmed."); mine.reload(); onDone(`Return ${code} withdrawn.`); }
    catch (e) { setMsg(`${say(e)} Refresh return history before retrying.`); }
    finally { pending.current = false; setBusy(false); }
  };
  return <ZCard><div style={{ display: "grid", gap: 12 }}><b>Request a return</b>
    {mine.status === "loading" ? <Loading /> : mine.status === "error" ? <ErrorBox msg={mine.error} onRetry={mine.reload} /> : <>
      {requests.map((r) => <div key={r.code} className="zk-rt"><b>{r.code} · {String(r.status).replace(/_/g, " ")}</b><span>{(r.lines || []).map((line) => `${line.name} × ${line.qty_requested}`).join(", ")}{r.review_note ? ` · ${r.review_note}` : ""}</span>{r.status === "requested" && <button type="button" className="zk-link" disabled={busy} onClick={() => cancel(r.code)}>Withdraw request</button>}</div>)}
      {selectable.length ? <><ZField label="Reason"><select className="zk-input" value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)}>{REASONS.map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select></ZField>
        <ZList>{selectable.map((item) => <ZRow key={item.sku} icon={ZI.bag} title={item.name} sub={`${quantityText(item.remaining, item.unit)} available to request`} right={<ZInput type="number" inputMode="numeric" min={0} max={item.remaining} step={1} disabled={busy} aria-label={`Return quantity for ${item.name}`} style={{ width: 88 }} value={quantities[item.sku] || ""} placeholder="0" onChange={(e) => setQuantities({ ...quantities, [item.sku]: e.target.value })} />} />)}</ZList>
        <ZField label="What went wrong (optional)"><ZInput value={note} disabled={busy} maxLength={300} onChange={(e) => setNote(e.target.value)} /></ZField>
        <ZBtn disabled={busy || !valid} onClick={send}>{busy ? "Saving…" : "Send return request"}</ZBtn></> : <ZNote>No more picked items with confirmed quantities are available to request here.</ZNote>}
      {items.some((item) => item.unavailable) && <ZNote>Some items need a confirmed picked quantity from the store before they can be selected here. Contact the store about those items.</ZNote>}
    </>}
    <ZBtn kind="sec" disabled={busy} onClick={mine.reload}>Refresh return history</ZBtn>
    {msg && <ZNote kind="err">{msg}</ZNote>}
    <ZNote kind="info">This only asks the store to review. Stock and any refund are handled by the store after it receives the items.</ZNote>
  </div></ZCard>;
}
