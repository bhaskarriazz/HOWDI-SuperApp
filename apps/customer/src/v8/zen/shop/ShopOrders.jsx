// SH06 Order tracking · SH07 Return or refund · SH08 Write a purchase-bound review (moderation required).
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
  return (
    <Screen id="SH07" title="Return or refund" onBack={back}>
      {status === "loading" || (o && rs.status === "loading") ? <Loading label="Checking what you can return…" /> : status === "error" ? <ErrorBox msg={error} onRetry={reload} /> : !o ? <Empty title="No orders to return" action="Browse handmade" onAction={() => go("SH02", { q: "" })} />
        : rs.status === "error" ? <ErrorBox msg={rs.error} onRetry={rs.reload} /> : done ? <>
          <div className="zs-done"><i>{ZI.check}</i><span><b>Return requested</b><small>We'll update the order as it moves along.</small></span></div>
          <ZBtn onClick={() => { setDirty?.(false); back(); }}>Back to your order</ZBtn></> : <>
        {!eligible.length ? <><ZNote kind="info">{elig?.message || elig?.reason || "Nothing in this order can be returned right now."}</ZNote>{stage(o) === 1 && <ZLink onClick={() => go("R03", { orderId: o.id })}>Cancel this order instead</ZLink>}</> : <>
        <ZNote kind="lock">Return requests are temporarily unavailable. Nothing was sent and your order is unchanged. Ask us for help and we'll start it with you.</ZNote>
        <ZCard>{eligible.map((x) => { const full = (o.items || []).find((i) => String(i.id) === String(x.order_item_id)); return <p key={x.order_item_id}><b>{x.product_name || itemName(full)}</b></p>; })}</ZCard>
        <ZBtn kind="sec" onClick={back}>Back to your order</ZBtn></>}
      </>}
    </Screen>
  );
}

export function SH08({ back, ctx, say, params }) {
  const { orders, status, error, reload } = useOrders(ctx);
  const o = orders.find((x) => String(x.id) === String(params.orderId));
  const items = (o?.items || []).filter((i) => String(i.fulfillment_status).toUpperCase() === "DELIVERED");
  const [itemId, setItemId] = useState("");
  const selected = items.find((i) => String(i.id) === itemId) || items[0];
  const [stars, setStars] = useState(0); const [tags, setTags] = useState([]); const [text, setText] = useState(""); const [thank, setThank] = useState(true);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [done, setDone] = useState(false);
  const request = useRef(null);
  useDirtyGuard(!done && Boolean(stars || tags.length || text));
  const maker = makerOf(o);
  async function post() {
    if (busy || done || !selected || !stars || !text.trim()) return;
    const payload = { order_item_id: selected.id, rating: stars, text: text.trim(), tags, thank_maker: thank };
    const fingerprint = JSON.stringify(payload);
    if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, key: globalThis.crypto.randomUUID() };
    setBusy(true); setErr("");
    try {
      await ctx.api("/api/shop/reviews", { method: "POST", body: { ...payload, idempotency_key: request.current.key } });
      setDone(true);
    } catch (e) { setErr(e?.message || "Unable to confirm your review. Try again with the same details."); }
    finally { setBusy(false); }
  }
  return (
    <Screen id="SH08" title="Write a review" onBack={back}>
      {status === "loading" ? <Loading label="Loading your purchase…" /> : status === "error" ? <ErrorBox msg={error} onRetry={reload} />
        : !selected ? <Empty title="No delivered items to review" sub="Open a delivered order to write a review." action="Back to orders" onAction={back} />
        : done ? <><ZNote kind="info">Review received for moderation. It will appear publicly only after approval.</ZNote><ZBtn onClick={back}>Back to your order</ZBtn></> : <>
      <ZNote kind="info">Only delivered purchases can be reviewed. Reviews are checked before publication.</ZNote>
      {items.length > 1 && <label>Item<select aria-label="Item to review" value={selected.id} disabled={busy} onChange={(e) => setItemId(e.target.value)}>{items.map((i) => <option key={i.id} value={i.id}>{itemName(i)}</option>)}</select></label>}
      <p style={{ color: "var(--z-muted)", fontSize: 13.5 }}>{itemName(selected)}{maker ? ` · by ${maker}` : ""}</p>
      <div className="zs-stars" role="radiogroup" aria-label="Rating">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" disabled={busy} role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} className={n <= stars ? "on" : ""} onClick={() => setStars(n)}>{ZI.star}</button>)}</div>
      <ZChips multi items={["Beautiful finish", "Warm", "Fast delivery"]} value={tags} onChange={(t) => !busy && setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])} />
      <b style={{ fontSize: 16 }}>Your words</b>
      <ZArea aria-label="Your review" maxLength={2000} disabled={busy} value={text} onChange={(e) => setText(e.target.value)} placeholder="What did you love about it?" rows={4} />
      <div className="zk-card zk-list">
        <ZRow icon={ZI.camera} title="Add a photo" right="Unavailable" />
        <ZRow tile={false} title={`Thank ${maker || "the maker"}`} sub="Include thanks with your review" right={<ZToggle on={thank} onChange={(v) => !busy && setThank(v)} label="Thank the maker" />} />
      </div>
      {err && <ZNote kind="err">{err}</ZNote>}
      <ZBtn disabled={busy || !stars || !text.trim()} onClick={post}>{busy ? "Posting…" : "Post review"}</ZBtn>
      </>}
    </Screen>
  );
}
