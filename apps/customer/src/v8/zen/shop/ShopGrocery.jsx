// SH11 Grocery store (by organisation code) · SH12 My grocery orders.
// Uses the signed-in Shop identity against /api/v8/org/shop/*. You see only your own orders. No checkout and no payment: the store is told what you want and collects payment itself.
import { useEffect, useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZList, ZNote, ZRow, ZSection } from "../ZenKit.jsx";
import { Screen, useLoad, Loading, ErrorBox, Empty, fmtDay } from "./shared.jsx";

const O = "/api/v8/org/shop";
const rs = (p) => "₹" + (Number(p) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const say = (e) => (e && e.message) || "That didn't work. Please try again.";
const q = (o) => "?" + new URLSearchParams(Object.fromEntries(Object.entries(o).filter(([, v]) => v))).toString();
const un = (r) => (r && (r.item || r)) || {};

export function SH11({ back, go, ctx }) {
  const [code, setCode] = useState(""); const [space, setSpace] = useState(null);
  return <Screen id="SH11" title="Grocery store" kicker="Order from a store" onBack={back} ctx={ctx}>
    {!ctx.user ? <ZCard><p>Sign in to order from a store.</p><ZBtn onClick={() => ctx.requireLogin()}>Sign in</ZBtn></ZCard> : <>
      <ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); setSpace(code.trim().toUpperCase()); }}><ZField label="Store code (ORG-ABC234)"><ZInput value={code} maxLength={10} onChange={(e) => setCode(e.target.value)} /></ZField><ZBtn type="submit" disabled={!code.trim()}>Open store</ZBtn></form></ZCard>
      {space && <Store key={space} ctx={ctx} space={space} go={go} />}
      <ZRow icon={ZI.bag} title="My grocery orders" chev onClick={() => go("SH12")} /></>}
    <ZNote kind="info"><span>No payment is taken in the app. The store confirms your order and handles payment itself.</span></ZNote></Screen>;
}
function Store({ ctx, space }) {
  const [addrs, setAddrs] = useState([]); const [addrId, setAddrId] = useState(""); const [consent, setConsent] = useState(false);
  useEffect(() => { let on = true; ctx.api("/api/addresses/me").then((j) => on && setAddrs(Array.isArray(j?.addresses) ? j.addresses : [])).catch(() => {}); return () => { on = false; }; }, [ctx]);
  const info = useLoad(() => ctx.api(`${O}/store${q({ space })}`), [space]);
  const br = un(info.data).branches?.[0]; const branch = br?.code || br;
  const cat = useLoad(() => (branch ? ctx.api(`${O}/catalogue${q({ space, branch })}`) : Promise.resolve({ rows: [] })), [space, branch]);
  const sl = useLoad(() => (branch ? ctx.api(`${O}/slots${q({ space, branch })}`) : Promise.resolve({ rows: [] })), [space, branch]);
  const [bag, setBag] = useState({}); const [slot, setSlot] = useState(""); const [name, setName] = useState(""); const [note, setNote] = useState(""); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false);
  if (info.status === "loading") return <Loading />;
  if (info.status === "error") return <ErrorBox msg={info.error} onRetry={info.reload} />;
  const items = cat.data?.rows || []; const slots = sl.data?.rows || []; const lines = Object.entries(bag).filter(([, n]) => n > 0).map(([sku, qty]) => ({ sku, qty }));
  const set = (sku, d) => setBag({ ...bag, [sku]: Math.max(0, (bag[sku] || 0) + d) });
  const isDelivery = slots.find((x) => x.slot === slot)?.mode === "delivery"; const chosen = addrs.find((a) => a.id === addrId);
  const place = async () => { setBusy(true); setMsg(null); try { const r = un(await ctx.api(`${O}/orders`, { method: "POST", body: { space, branch, slot, lines, name: name.trim() || undefined, note: note.trim() || undefined, ...(isDelivery && chosen ? { delivery_address: { name: chosen.full_name, phone: chosen.phone, line1: chosen.address_line1, line2: chosen.address_line2 || undefined, landmark: chosen.landmark || undefined, city: chosen.city, pincode: chosen.pincode }, address_consent: consent } : {}) } })); setMsg({ ok: true, t: `Order ${r.number} placed. Payment isn't taken here.` }); setBag({}); } catch (e) { setMsg({ ok: false, t: say(e) }); } setBusy(false); };
  return <>
    <ZSection title={un(info.data).name || "Store"}>{items.length ? <ZList>{items.map((i) => <ZRow key={i.sku} icon={ZI.bag} title={i.name} sub={`${rs(i.price_paise)}${i.sell_by === "weight" ? " per kg" : ""}${i.in_stock ? "" : " · out of stock"}`}
      right={i.in_stock ? <span><button type="button" className="zk-link" onClick={() => set(i.sku, -1)}>−</button> {bag[i.sku] || 0} <button type="button" className="zk-link" onClick={() => set(i.sku, 1)}>+</button></span> : null} />)}</ZList> : <Empty title="Nothing to order" sub="This store has no items online yet." />}</ZSection>
    {lines.length > 0 && <ZSection title="Your order"><ZCard><ZField label="Delivery or pickup slot"><select className="zk-input" value={slot} onChange={(e) => setSlot(e.target.value)}><option value="">Choose a slot</option>{slots.map((s) => <option key={s.slot} value={s.slot} disabled={s.left < 1}>{`${s.day} ${s.starts_at}–${s.ends_at} · ${s.mode}${s.left < 1 ? " (full)" : ""}`}</option>)}</select></ZField>
      <ZField label="Your name (first order only)"><ZInput value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></ZField><ZField label="Note (optional)"><ZInput value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></ZField>
      {isDelivery && <ZField label="Delivery address">{addrs.length ? <select className="zk-input" value={addrId} onChange={(e) => { setAddrId(e.target.value); setConsent(false); }}><option value="">Choose a saved address</option>{addrs.map((a) => <option key={a.id} value={a.id}>{`${a.label || "Address"} · ${a.address_line1}, ${a.city} ${a.pincode}`}</option>)}</select> : <small>Save an address in your account first.</small>}</ZField>}
      {isDelivery && chosen && <label style={{ display: "flex", gap: 8 }}><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />Share this address and phone number with the store for this order only. It is removed when the order ends.</label>}
      <ZBtn disabled={!slot || busy || (isDelivery && !(chosen && consent))} onClick={place}>Place order</ZBtn></ZCard></ZSection>}
    {msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.t}</span></ZNote>}</>;
}
export function SH12({ back, ctx }) {
  const [code, setCode] = useState(""); const [space, setSpace] = useState(null);
  return <Screen id="SH12" title="My grocery orders" onBack={back} ctx={ctx}>
    {!ctx.user ? <ZCard><p>Sign in to see your orders.</p><ZBtn onClick={() => ctx.requireLogin()}>Sign in</ZBtn></ZCard> : <>
      <ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); setSpace(code.trim().toUpperCase()); }}><ZField label="Store code"><ZInput value={code} maxLength={10} onChange={(e) => setCode(e.target.value)} /></ZField><ZBtn type="submit" disabled={!code.trim()}>Show my orders</ZBtn></form></ZCard>
      {space && <Orders key={space} ctx={ctx} space={space} />}</>}
    <ZNote kind="info"><span>You only ever see your own orders.</span></ZNote></Screen>;
}
function Orders({ ctx, space }) {
  const l = useLoad(() => ctx.api(`${O}/orders${q({ space })}`), [space]); const [msg, setMsg] = useState(null); const [ret, setRet] = useState(null);
  if (l.status === "loading") return <Loading />;
  if (l.status === "error") return <ErrorBox msg={l.error} onRetry={l.reload} />;
  const cancel = async (number) => { setMsg(null); try { await ctx.api(`${O}/orders/cancel`, { method: "POST", body: { space, number } }); setMsg({ ok: true, t: "Order cancelled." }); l.reload(); } catch (e) { setMsg({ ok: false, t: say(e) }); } };
  const rows = l.data?.rows || [];
  return <>{rows.length ? <ZList>{rows.map((o) => <ZRow key={o.number} icon={ZI.bag} title={o.number} sub={`${String(o.status).replace(/_/g, " ")} · ${o.mode} · ${fmtDay(o.day + "T" + (o.starts_at || "00:00"))}`} right={o.status === "placed" ? <button type="button" className="zk-link" onClick={() => cancel(o.number)}>Cancel</button> : ["ready", "out_for_delivery", "collected", "delivered"].includes(o.status) ? <button type="button" className="zk-link" onClick={() => setRet(ret === o.number ? null : o.number)}>Return</button> : null} />)}</ZList> : <Empty title="No orders" sub="You haven't ordered from this store." />}
    {ret && <ReturnForm key={ret} ctx={ctx} space={space} number={ret} onDone={(t) => { setMsg({ ok: true, t }); setRet(null); }} />}
    {msg && <ZNote kind={msg.ok ? "info" : "err"}><span>{msg.t}</span></ZNote>}</>;
}
// GRORET2 (Zen V2 proposal awaiting final visual acceptance): ask the store to take items back after packing. A request only — the store reviews it, and any refund is arranged with the store.
const REASONS = [["damaged", "Damaged"], ["wrong_item", "Wrong item"], ["quality", "Quality problem"], ["missing", "Missing item"], ["other", "Other"]];
function ReturnForm({ ctx, space, number, onDone }) {
  const mine = useLoad(() => ctx.api(`${O}/returns${q({ space, number })}`), [space, number]); const [v, setV] = useState({ reason: "damaged" }); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false);
  const lines = String(v.lines || "").split("\n").map((x) => x.trim()).filter(Boolean).map((x) => { const m = x.split(/[\s,x×:]+/).filter(Boolean); return { sku: m[0], qty: Number(m[1]) }; });
  const go = async () => { setMsg(null); if (!lines.length || lines.some((x) => !Number.isInteger(x.qty) || x.qty < 1)) return setMsg("Write each item as SKU quantity, e.g. SOAP 1."); setBusy(true);
    try { const r = await ctx.api(`${O}/returns`, { method: "POST", body: { space, number, reason: v.reason, note: (v.note || "").trim() || undefined, lines } }); onDone(`Return ${un(r).code} requested. The store will review it; no refund is issued automatically.`); } catch (e) { setMsg(say(e)); } setBusy(false); };
  const cancel = async (code) => { try { await ctx.api(`${O}/returns/cancel`, { method: "POST", body: { space, code } }); mine.reload(); } catch (e) { setMsg(say(e)); } };
  return <ZCard><div style={{ display: "grid", gap: 8 }}><b>Request a return · {number}</b>
    {(mine.data?.rows || []).map((r) => <div key={r.code} className="zk-rt"><span>{r.code} · {String(r.status).replace(/_/g, " ")}{r.review_note ? " · " + r.review_note : ""}</span>{r.status === "requested" && <button type="button" className="zk-link" onClick={() => cancel(r.code)}>Cancel</button>}</div>)}
    <ZField label="Reason"><select className="zk-input" value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })}>{REASONS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></ZField>
    <ZField label="Items to return, one per line: SKU quantity"><textarea className="zk-input" rows={3} value={v.lines || ""} onChange={(e) => setV({ ...v, lines: e.target.value })} /></ZField><ZField label="What went wrong (optional)"><ZInput value={v.note || ""} maxLength={300} onChange={(e) => setV({ ...v, note: e.target.value })} /></ZField>
    <ZBtn disabled={busy || !v.lines} onClick={go}>Send return request</ZBtn>{msg && <ZNote kind="err"><span>{msg}</span></ZNote>}
    <ZNote kind="info"><span>Zen V2 proposal awaiting final visual acceptance. This only asks the store to review. Stock and any refund are handled by the store after it receives the items.</span></ZNote></div></ZCard>;
}
