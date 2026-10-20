// SH06 Order tracking · SH07 Return or refund · SH08 Write a review (review = preview, no endpoint).
// Data: GET /api/orders/me, GET /api/orders/:id/returns/status, POST /api/orders/:id/returns/items.
import { useRef, useState } from "react";
import { ZI, ZTimeline, ZBtn, ZLink, ZChips, ZRadio, ZCard, ZRow, ZNote, ZPill, ZToggle, ZArea, ZPreview, ZPreviewBanner, money, useDirtyGuard } from "../ZenKit.jsx";
import { Screen, useLoad, Loading, ErrorBox, Empty, fmtDay } from "./shared.jsx";

const stage = (o) => {
  const items = Array.isArray(o?.items) ? o.items : [];
  const all = [String(o?.status || "placed"), ...items.map((i) => String(i?.fulfillment_status || "")), ...(Array.isArray(o?.shipments) ? o.shipments : []).flatMap((s) => [String(s?.tracking_status || ""), String(s?.status || "")])].map((v) => v.toLowerCase()).filter(Boolean);
  if (all.some((v) => v.includes("cancel"))) return -1;
  if (all.some((v) => v.includes("delivered"))) return 3;
  if (all.some((v) => v.includes("out_for_delivery") || v.includes("out for delivery"))) return 2;
  if (all.some((v) => v.includes("shipped") || v.includes("in_transit") || v.includes("in transit") || v.includes("awb") || v.includes("pickup"))) return 2;
  return 1;
};
const itemName = (i) => i?.product_name || i?.name || "Item";
const itemPrice = (i) => Number(i?.unit_price ?? i?.price ?? i?.line_total ?? 0);
const orderTitle = (o) => { const it = o?.items || []; return it.length ? `${itemName(it[0])}${it.length > 1 ? ` + ${it.length - 1} more` : ""}` : "HOWDI order"; };
const total = (o) => Number(o?.grand_total ?? o?.amount ?? 0);
const makerOf = (o) => { const s = o?.shop || o?.vendor_name || o?.items?.[0]?.vendor_name || o?.items?.[0]?.business_name; return s && !/^howdi/i.test(s) ? s : ""; };
function useOrders(ctx) {
  const r = useLoad(() => (ctx.user ? ctx.api("/api/orders/me") : Promise.reject(new Error("Sign in to see your orders."))), [ctx, ctx.user]);
  return { ...r, orders: (r.data?.orders || []).slice().sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)) };
}

export function SH06({ go, back, replace, ctx, say, params }) {
  const { status, error, reload, orders } = useOrders(ctx);
  const o = orders.find((x) => String(x.id) === String(params.orderId)) || orders[0];
  const st = o ? stage(o) : 0; const maker = makerOf(o);
  const gift = o?.gift_note || o?.gift_message;
  const issues = Array.isArray(o?.delivery_resolution?.issues) ? o.delivery_resolution.issues : []; // open delivery problems → R04
  const items = [
    { title: "Placed", sub: fmtDay(o?.created_at), done: true },
    { title: `${maker || "The maker"} ${st >= 2 ? "packed your order" : "packing your order"}`, sub: gift ? `"${gift}"` : undefined, done: st >= 2, now: st === 1 },
    { title: "Out for delivery", done: st >= 3, now: st === 2, sub: o?.courier_name || o?.shipments?.[0]?.courier_name ? `Via ${o.courier_name || o.shipments[0].courier_name}` : undefined },
    { title: "Delivered", done: st >= 3 },
  ].map((x) => ({ ...x, done: x.done, now: x.now }));
  return (
    <Screen id="SH06" title="Your order" onBack={back}>
      {status === "loading" ? <Loading label="Loading your order…" /> : status === "error" ? <ErrorBox msg={error} onRetry={ctx.user ? reload : () => ctx.requireLogin?.()} />
        : !o ? <Empty title="No orders yet" sub="Your Shop orders will appear here." action="Browse handmade" onAction={() => go("SH02", { q: "" })} /> : <>
        <div className="zs-done"><i>{ZI.check}</i><span><b>{st === -1 ? "Order cancelled" : st === 3 ? "Delivered" : "Order placed"}</b><small>{orderTitle(o)} · {money(total(o))}</small></span></div>
        <div className="zk-card">{st === -1 ? <ZTimeline items={[{ title: "Placed", sub: fmtDay(o.created_at), done: true }, { title: "Cancelled", done: true }]} /> : <ZTimeline items={items} />}</div>
        {issues.length > 0 && <div className="zk-card zk-list"><ZRow icon={ZI.alert} title={issues[0].title} sub="See what you can do" chev onClick={() => go("R04", { orderId: o.id })} /></div>}
        <ZBtn icon={ZI.msg} onClick={() => ctx.openArea?.("connect", "messages")}>Message {maker || "the maker"}</ZBtn>
        <div className="zs-links">
          <ZLink onClick={() => (st === 3 ? go("SH08", { orderId: o.id }) : say("You can rate once it arrives"))}>Rate when it arrives</ZLink>
          <ZLink onClick={() => go("SH07", { orderId: o.id })}>Return or refund</ZLink>
          {st === 1 && <ZLink onClick={() => go("R03", { orderId: o.id })}>Cancel order</ZLink>}
        </div>
        {orders.length > 1 && <><b style={{ fontSize: 15 }}>Earlier orders</b><div className="zk-card zk-list">{orders.filter((x) => x.id !== o.id).slice(0, 6).map((x) => <ZRow key={x.id} title={orderTitle(x)} sub={fmtDay(x.created_at)} right={money(total(x))} chev tile={false} onClick={() => replace("SH06", { orderId: x.id })} />)}</div></>}
      </>}
    </Screen>
  );
}

const REASONS = [["DAMAGED", "Damaged"], ["NOT_AS_DESCRIBED", "Not as shown"], ["SIZE_FIT", "Wrong size"], ["CHANGED_MIND", "Changed mind"]];
export function SH07({ go, back, replace, ctx, say, params, setDirty }) {
  const { status, error, reload, orders } = useOrders(ctx);
  const o = orders.find((x) => String(x.id) === String(params.orderId)) || orders[0];
  const rs = useLoad(() => (o?.id ? ctx.api(`/api/orders/${encodeURIComponent(o.id)}/returns/status`) : Promise.resolve(null)), [ctx, o?.id]);
  const [item, setItem] = useState(""); const [reason, setReason] = useState("DAMAGED"); const [refund, setRefund] = useState("hpay");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [done, setDone] = useState(false);
  useDirtyGuard(!done && (item !== "" || reason !== "DAMAGED" || refund !== "hpay")); // R3-B R8: a started return request
  const idem = useRef(globalThis.crypto?.randomUUID?.() || `return-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const elig = rs.data?.eligibility; const eligible = elig?.eligible_items || [];
  const sel = eligible.find((x) => String(x.order_item_id) === item) || eligible[0];
  const submit = async () => {
    if (!sel || !o) return; setBusy(true); setErr("");
    try {
      await ctx.api(`/api/orders/${encodeURIComponent(o.id)}/returns/items`, { method: "POST", body: { items: [{ order_item_id: sel.order_item_id, quantity: Math.max(1, Number(sel.remaining_quantity || 1)) }], reason: REASONS.find((r) => r[0] === reason)[1], reason_code: reason, idempotency_key: idem.current } });
      setDone(true);
    } catch (e) { setErr(e.message || "Unable to request return"); } finally { setBusy(false); }
  };
  return (
    <Screen id="SH07" title="Return or refund" onBack={back}>
      {status === "loading" || (o && rs.status === "loading") ? <Loading label="Checking what you can return…" /> : status === "error" ? <ErrorBox msg={error} onRetry={reload} /> : !o ? <Empty title="No orders to return" action="Browse handmade" onAction={() => go("SH02", { q: "" })} />
        : rs.status === "error" ? <ErrorBox msg={rs.error} onRetry={rs.reload} /> : done ? <>
          <div className="zs-done"><i>{ZI.check}</i><span><b>Return requested</b><small>We'll update the order as it moves along.</small></span></div>
          <ZBtn onClick={() => { setDirty?.(false); back(); }}>Back to your order</ZBtn></> : <>
        {!eligible.length ? <><ZNote kind="info">{elig?.message || elig?.reason || "Nothing in this order can be returned right now."}</ZNote>{stage(o) === 1 && <ZLink onClick={() => go("R03", { orderId: o.id })}>Cancel this order instead</ZLink>}</> : <>
        <ZRadio value={String(sel?.order_item_id)} onChange={setItem} items={eligible.map((x) => { const full = (o.items || []).find((i) => String(i.id) === String(x.order_item_id)); return [String(x.order_item_id), x.product_name || itemName(full), null, full ? money(itemPrice(full)) : null]; })} />
        <b style={{ fontSize: 16 }}>What went wrong?</b>
        <ZChips items={REASONS} value={reason} onChange={setReason} />
        <div className="zs-slots"><button type="button" className="zs-slot" aria-label="Add a photo" onClick={() => say("Preview — photo upload isn't connected yet")}>{ZI.camera}</button><span className="zs-slot empty" /><span className="zs-slot empty" /><small style={{ color: "var(--z-muted)" }}>Up to 3 photos <ZPreview /></small></div>
        <b style={{ fontSize: 16 }}>Refund to</b>
        <ZRadio value={refund} onChange={setRefund} items={[["hpay", "HPay", null, <ZPill key="i" kind="ok">Instant</ZPill>], ["orig", "Original method", null, "5–7 days"]]} />
        <small style={{ color: "var(--z-muted)" }}>Refund destination is confirmed when your return is reviewed.</small>
        {err && <ZNote kind="err">{err}</ZNote>}
        <ZBtn disabled={busy || !sel} onClick={submit}>{busy ? "Sending…" : "Request return"}</ZBtn>
        <small style={{ color: "var(--z-muted)" }}>7-day easy returns · the maker sees your request first</small></>}
      </>}
    </Screen>
  );
}

export function SH08({ back, ctx, say, params }) {
  const { orders } = useOrders(ctx);
  const o = orders.find((x) => String(x.id) === String(params.orderId)) || orders[0];
  const [stars, setStars] = useState(0); const [tags, setTags] = useState([]); const [text, setText] = useState(""); const [thank, setThank] = useState(true);
  const maker = makerOf(o);
  return (
    <Screen id="SH08" title="Write a review" onBack={back}>
      <ZPreviewBanner>Preview — reviews aren't connected yet. Nothing you write here is posted.</ZPreviewBanner>
      {o && <p style={{ color: "var(--z-muted)", fontSize: 13.5 }}>{itemName(o.items?.[0])}{maker ? ` · by ${maker}` : ""}</p>}
      <div className="zs-stars" role="radiogroup" aria-label="Rating">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} className={n <= stars ? "on" : ""} onClick={() => setStars(n)}>{ZI.star}</button>)}</div>
      <ZChips multi items={["Beautiful finish", "Warm", "Fast delivery"]} value={tags} onChange={(t) => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])} />
      <b style={{ fontSize: 16 }}>Your words</b>
      <ZArea value={text} onChange={(e) => setText(e.target.value)} placeholder="What did you love about it?" rows={4} />
      <div className="zk-card zk-list">
        <ZRow icon={ZI.camera} title="Add a photo" right={ZI.plus} onClick={() => say("Preview — photo upload isn't connected yet")} />
        <ZRow tile={false} title={`Thank ${maker || "the maker"}`} sub="Sends a short note with your review" right={<ZToggle on={thank} onChange={setThank} label="Thank the maker" />} />
      </div>
      <ZBtn onClick={() => say("Preview — reviews aren't connected yet. Nothing was posted.")}>Post review</ZBtn>
    </Screen>
  );
}
