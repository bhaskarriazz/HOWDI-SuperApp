import CommerceMessageSheet from "./CommerceMessageSheet.jsx";
import OrderSupportRequest from "./OrderSupportRequest.jsx";
// SH06 Order tracking · SH07 Return or refund · SH08 Write a purchase-bound review (moderation required).
// Data: GET /api/orders/me, GET /api/orders/:id/returns/status, POST /api/orders/:id/returns/items.
import { useMemo, useRef, useState } from "react";
import { ZI, ZTimeline, ZBtn, ZLink, ZChips, ZRadio, ZCard, ZRow, ZNote, ZPill, ZToggle, ZArea, ZPreview, ZPreviewBanner, money, useDirtyGuard } from "../ZenKit.jsx";
import { Screen, useLoad, Loading, ErrorBox, Empty, fmtDay } from "./shared.jsx";
import { allShipmentsDelivered, parseReceiptConfirmation, receiptFromOrderReadModel } from "./shopC29Contracts.mjs";
import { moduleSessionKey, moduleSessionReady } from "../sessionRequest.mjs";
import { bagOwner } from "./bag.js";
import { sessionBag } from "./sessionBag.mjs";
import { describeShopReorderError, parseShopOrderReorder } from "./shopOrderReorder.mjs";
import { shopWriteAvailable } from "./shopC29WriteAvailability.mjs";

const SHOP_TEST_UI = import.meta.env.VITE_HOWDI_SHOP_TEST_MODE === "1";

const stage = (o) => {
  const orderState=String(o?.status || '').toLowerCase();
  if(/cancel/.test(orderState))return -1;
  const items=(o?.items || []).filter(i=>!/cancel/i.test(String(i.fulfillment_status || '')));
  const states=[orderState,...items.map(i=>String(i.fulfillment_status || '').toLowerCase()),...(o?.shipments || []).flatMap(s=>[s.tracking_status,s.status].filter(Boolean).map(v=>String(v).toLowerCase()))];
  if(/delivered|completed/.test(orderState) || (items.length>0 && items.every(i=>/delivered/.test(String(i.fulfillment_status).toLowerCase()))))return 3;
  if(states.some(v=>/out[_ ]for[_ ]delivery/.test(v)))return 2.5;
  if(states.some(v=>/shipped|in[_ ]transit|awb|pickup/.test(v)))return 2;
  if(states.some(v=>/packed/.test(v)))return 1.5;
  return 1;
};
const selectOrder=(orders,id)=>id ? orders.find(o=>String(o.id)===String(id)) : orders[0];
const itemName = (i) => i?.product_name || i?.name || "Item";
const itemPrice = (i) => Number(i?.unit_price ?? i?.price ?? i?.line_total ?? 0);
const orderTitle = (o) => { const it = o?.items || []; return it.length ? `${itemName(it[0])}${it.length > 1 ? ` + ${it.length - 1} more` : ""}` : "HOWDI order"; };
const total = (o) => Number(o?.grand_total ?? o?.amount ?? 0);
const makerOf = (o) => { const s = o?.shop || o?.vendor_name || o?.items?.[0]?.vendor_name || o?.items?.[0]?.business_name; return s && !/^howdi/i.test(s) ? s : ""; };
function useOrders(ctx) {
  const r = useLoad(() => (ctx.user ? ctx.api("/api/orders/me") : Promise.reject(new Error("Sign in to see your orders."))), [ctx, ctx.user]);
  return { ...r, orders: (r.data?.orders || []).slice().sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)) };
}

function OrderMakerMessage({ctx,order}) {
  const [item,setItem]=useState(''),[open,setOpen]=useState(false);
  const items=(order.items || []).filter(i=>i.product_id || i.productId);
  const selected=items.find(i=>String(i.id)===item) || items[0];
  const product=useLoad(()=>selected ? ctx.api(`/api/shop/catalogue/products/${encodeURIComponent(selected.product_id || selected.productId)}`) : null,[ctx,selected?.product_id,selected?.productId]);
  const handle=product.data?.product?.creator?.public_username;
  return <>{items.length>1&&<label className="zk-field"><span>Item to discuss</span><select value={selected?.id || ''} onChange={e=>{setItem(e.target.value);setOpen(false);}}>{items.map(i=><option key={i.id} value={i.id}>{itemName(i)}</option>)}</select></label>}
    {product.status==='error'?<ErrorBox msg="The maker contact for this item could not be loaded." onRetry={product.reload}/>:<ZBtn icon={ZI.msg} disabled={!handle || product.status==='loading'} onClick={()=>setOpen(true)}>Message the maker</ZBtn>}
    {product.status==='ready'&&!handle&&<ZNote>No public maker contact is available for this purchased item. You can send an order support request instead.</ZNote>}
    {open&&<CommerceMessageSheet key={handle} ctx={ctx} username={handle} subject={`Shop order ${order.order_number || ''} · ${itemName(selected)}`} onClose={()=>setOpen(false)}/>}
  </>;
}

export function SH06(props) {
  const scope = moduleSessionKey(props.ctx);
  const order = String(props.params?.orderId || "latest");
  return <SH06Screen key={`${scope}:${order}`} {...props} sessionScope={scope} />;
}

function SH06Screen({ go, back, replace, ctx, say, params, sessionScope }) {
  const { status, error, reload, orders } = useOrders(ctx);
  const o = selectOrder(orders, params.orderId);
  const st = o ? stage(o) : 0; const maker = makerOf(o);
  const [receiptBusy, setReceiptBusy] = useState(false), [receiptError, setReceiptError] = useState(""), [receipt, setReceipt] = useState(null);
  const [reorder, setReorder] = useState({ phase: "idle", result: null, message: "", cartMessage: "", cartChecked: false, cartRefreshing: false, locked: false });
  const cartSession = useMemo(() => sessionBag(ctx), [ctx]);
  const reorderBusy = useRef(false);
  const reorderScopeIsCurrent = (owner) => moduleSessionReady(ctx) && moduleSessionKey(ctx) === sessionScope && bagOwner() === owner;
  const refreshReorderCart = async (owner) => {
    if (!reorderScopeIsCurrent(owner)) throw Object.assign(new Error("Your session changed. Open this screen again."), { code: "SESSION_CHANGED" });
    const refreshed = await cartSession.syncPersistentCart();
    if (!reorderScopeIsCurrent(owner)) throw Object.assign(new Error("Your session changed. Open this screen again."), { code: "SESSION_CHANGED" });
    if (!["synced", "reconciled"].includes(refreshed.status)) throw refreshed.error || new Error("Your account bag could not be refreshed.");
    return refreshed;
  };
  const refreshAfterReorder = async () => {
    if (reorderBusy.current || !ctx.user || !o?.id) return;
    const owner = bagOwner();
    if (owner === "guest") return setReorder((s) => ({ ...s, cartMessage: "Your account bag is not ready. Sign in again, then open this order." }));
    setReorder((s) => ({ ...s, phase: s.phase === "idle" ? "refreshing" : s.phase, cartMessage: "Refreshing your account bag…", cartRefreshing: true }));
    try {
      await refreshReorderCart(owner);
      if (!reorderScopeIsCurrent(owner)) return;
      setReorder((s) => ({ ...s, cartChecked: true, cartRefreshing: false, cartMessage: "Your account bag was refreshed." }));
    } catch (e) {
      if (!reorderScopeIsCurrent(owner)) return;
      setReorder((s) => ({ ...s, cartChecked: false, cartRefreshing: false, cartMessage: e?.message || "Your account bag could not be refreshed. Try again." }));
    }
  };
  const reorderOrder = async () => {
    if (reorderBusy.current || reorder.locked || !o?.id) return;
    if (!ctx.user) { ctx.requireLogin?.(); return; }
    const owner = bagOwner();
    if (owner === "guest") { setReorder((s) => ({ ...s, message: "Your account bag is not ready. Sign in again before reordering." })); return; }
    if (!reorderScopeIsCurrent(owner)) return;
    reorderBusy.current = true;
    setReorder({ phase: "posting", result: null, message: "Adding eligible items to your bag…", cartMessage: "", cartChecked: false, cartRefreshing: false, locked: false });
    try {
      const prepared = await cartSession.syncPersistentCart();
      if (!reorderScopeIsCurrent(owner)) return;
      if (prepared.status === "unresolved") {
        setReorder({ phase: "uncertain", result: null, message: "An earlier bag update could not be confirmed. Reorder was not sent. Refresh and review your bag first.", cartMessage: prepared.error?.message || "Refresh your account bag before continuing.", cartChecked: false, cartRefreshing: false, locked: true });
        return;
      }
      if (!['synced', 'reconciled'].includes(prepared.status)) {
        setReorder({ phase: "preflight_error", result: null, message: "Your account bag could not be refreshed, so Reorder was not sent.", cartMessage: prepared.error?.message || "Refresh your account bag before continuing.", cartChecked: false, cartRefreshing: false, locked: false });
        return;
      }
      const response = await ctx.api(`/api/shop/cart/reorder/${encodeURIComponent(o.id)}`, { method: "POST" });
      if (!reorderScopeIsCurrent(owner)) return;
      const result = parseShopOrderReorder(response);
      setReorder({ phase: "confirmed", result, message: "HOWDI confirmed these Reorder results.", cartMessage: "Refreshing your account bag…", cartChecked: false, cartRefreshing: true, locked: true });
      try {
        await refreshReorderCart(owner);
        if (!reorderScopeIsCurrent(owner)) return;
        setReorder((s) => ({ ...s, phase: "complete", cartRefreshing: false, cartChecked: true, cartMessage: "Your account bag was refreshed." }));
      } catch (e) {
        if (!reorderScopeIsCurrent(owner)) return;
        setReorder((s) => ({ ...s, phase: "confirmed", cartRefreshing: false, cartMessage: e?.message || "Reorder was confirmed, but your account bag could not be refreshed. Refresh it before continuing." }));
      }
    } catch (e) {
      if (!reorderScopeIsCurrent(owner)) return;
      const issue = describeShopReorderError(e);
      // A submitted write with no definitive response is never replayed from this screen.
      setReorder({ phase: issue.kind, result: null, message: issue.message, cartMessage: issue.uncertain ? "Checking your account bag…" : "", cartChecked: false, cartRefreshing: issue.uncertain, locked: issue.uncertain || issue.kind !== "offline" });
      if (issue.uncertain) {
        try {
          await refreshReorderCart(owner);
          if (!reorderScopeIsCurrent(owner)) return;
          setReorder((s) => ({ ...s, cartChecked: true, cartRefreshing: false, cartMessage: "Your account bag was refreshed. Check it before deciding what to do next." }));
        } catch (readError) {
          if (!reorderScopeIsCurrent(owner)) return;
          setReorder((s) => ({ ...s, cartChecked: false, cartRefreshing: false, cartMessage: readError?.message || "Your account bag could not be refreshed. Use Refresh account bag before deciding what to do next." }));
        }
      }
    } finally {
      reorderBusy.current = false;
    }
  };
  const currentReceipt = receipt || receiptFromOrderReadModel(o);
  const receiptAllowed = SHOP_TEST_UI && shopWriteAvailable("receiptConfirmation") && allShipmentsDelivered(o);
  const confirmReceipt = async () => {
    if (!receiptAllowed || receiptBusy || !o?.id) return;
    setReceiptBusy(true); setReceiptError("");
    try {
      const result = await ctx.api(`/api/orders/${encodeURIComponent(o.id)}/confirm-receipt`, { method: "POST", body: {} });
      if (!moduleSessionReady(ctx) || moduleSessionKey(ctx) !== sessionScope) return;
      setReceipt(parseReceiptConfirmation(result));
      reload();
    } catch (e) {
      if (moduleSessionReady(ctx) && moduleSessionKey(ctx) === sessionScope) setReceiptError(e?.message || "Receipt confirmation was not accepted by the server.");
    }
    finally { setReceiptBusy(false); }
  };
  const gift = o?.gift_note || o?.gift_message;
  const issues = Array.isArray(o?.delivery_resolution?.issues) ? o.delivery_resolution.issues : []; // open delivery problems → R04
  const items = [
    { title: "Placed", sub: fmtDay(o?.created_at), done: true },
    { title: `${maker || "The maker"} ${st >= 1.5 ? "packed your order" : "packing your order"}`, sub: gift ? `"${gift}"` : undefined, done: st >= 1.5, now: st === 1 },
    { title: st === 2 ? "In transit" : "Out for delivery", done: st >= 3, now: st >= 2 && st < 3, sub: o?.courier_name || o?.shipments?.[0]?.courier_name ? `Via ${o.courier_name || o.shipments[0].courier_name}` : undefined },
    { title: "Delivered", done: st >= 3 },
  ].map((x) => ({ ...x, done: x.done, now: x.now }));
  return (
    <Screen id="SH06" title="Your order" onBack={back}>
      {status === "loading" ? <Loading label="Loading your order…" /> : status === "error" ? <ErrorBox msg={error} onRetry={ctx.user ? reload : () => ctx.requireLogin?.()} />
        : !o ? <Empty title="No orders yet" sub="Your Shop orders will appear here." action="Browse handmade" onAction={() => go("SH02", { q: "" })} /> : <>
        <div className="zs-done"><i>{ZI.check}</i><span><b>{st === -1 ? "Order cancelled" : st === 3 ? "Delivered" : "Order placed"}</b><small>{orderTitle(o)} · {money(total(o))}</small></span></div>
        {params.cartClearPending && <ZNote kind="warn">HOWDI confirmed the order, but your account bag could not be cleared. Check the bag before placing another order.</ZNote>}
        <div className="zk-card">{st === -1 ? <ZTimeline items={[{ title: "Placed", sub: fmtDay(o.created_at), done: true }, { title: "Cancelled", done: true }]} /> : <ZTimeline items={items} />}</div>
        {issues.length > 0 && <div className="zk-card zk-list"><ZRow icon={ZI.alert} title={issues[0].title} sub="See what you can do" chev onClick={() => go("R04", { orderId: o.id })} /></div>}
        <ZNote kind="info">Status comes from the recorded order and shipments. This is not live GPS tracking.</ZNote>
        {currentReceipt
          ? <ZNote kind="ok">Receipt confirmed by HOWDI for {currentReceipt.shipmentCount} delivered shipment{currentReceipt.shipmentCount === 1 ? "" : "s"}. This confirmation does not change payment status.</ZNote>
          : allShipmentsDelivered(o) ? <>
            <ZNote kind="info">All shipments are marked delivered by the server. Confirming receipt records a non-financial customer event.</ZNote>
            {receiptAllowed ? <>
              {receiptError && <ZNote kind="err">{receiptError}</ZNote>}
              <ZBtn disabled={receiptBusy} onClick={confirmReceipt}>{receiptBusy ? "Confirming receipt…" : "Confirm receipt"}</ZBtn>
            </> : <ZNote kind="warn">Receipt confirmation is unavailable while C29 closes <code>POST /api/orders/:id/confirm-receipt</code> with <code>404 SHOP_FEATURE_DISABLED</code>. The delivered status remains unchanged.</ZNote>}
          </> : null}
        <section className="zk-card" aria-live="polite" aria-label="Reorder this purchase">
          <b style={{ display: "block", marginBottom: 8 }}>Order again</b>
          {!ctx.user ? <><ZNote kind="info">Sign in to add eligible items from this purchase to your account bag.</ZNote><ZBtn kind="sec" onClick={() => ctx.requireLogin?.()}>Sign in to reorder</ZBtn></>
            : <>
              {reorder.message && <ZNote kind={reorder.phase === "complete" || reorder.phase === "confirmed" ? "ok" : reorder.phase === "posting" || reorder.phase === "refreshing" ? "info" : "err"}>{reorder.message}</ZNote>}
              {reorder.phase === "idle" && <ZNote kind="info">Add currently available items from this purchase to your bag. This does not place an order.</ZNote>}
              {reorder.result && <>
                <div className="zk-list" style={{ margin: "8px 0" }}>
                  {reorder.result.items.map((item, index) => {
                    const orderItem = (o.items || []).find((line) => String(line.product_id ?? line.productId ?? "") === item.productId && String(line.variant_id ?? line.variantId ?? "") === String(item.variantId ?? ""))
                      || (o.items || []).find((line) => String(line.product_id ?? line.productId ?? "") === item.productId);
                    const labels = { added: "Added to bag", already_in_cart: "Already in bag", unavailable: "Unavailable", cart_full: "Bag full — not added" };
                    const title = !item.productId && item.status === "unavailable" ? "Unavailable item" : itemName(orderItem);
                    const quantity = item.quantity == null ? "quantity not reported" : `quantity ${item.quantity}`;
                    return <ZRow key={`${item.productId || "unknown"}:${item.variantId || ""}:${index}`} title={title} sub={`${labels[item.status]} · ${quantity}`} tile={false} />;
                  })}
                </div>
                <ZNote kind="info">{reorder.result.summary.added} added · {reorder.result.summary.alreadyInCart} already in bag · {reorder.result.summary.unavailable} unavailable · {reorder.result.summary.cartFull} not added because the bag is full.</ZNote>
              </>}
              {reorder.cartMessage && <ZNote kind={reorder.cartChecked ? "ok" : reorder.cartMessage.includes("Refreshing") || reorder.cartMessage.includes("Checking") ? "info" : "warn"}>{reorder.cartMessage}</ZNote>}
              {(reorder.phase === "idle" || reorder.phase === "offline" || reorder.phase === "preflight_error") && <ZBtn disabled={reorderBusy.current || reorder.phase === "posting"} onClick={reorderOrder}>{reorder.phase === "idle" ? "Reorder" : "Try Reorder again"}</ZBtn>}
              {reorder.phase === "posting" && <ZBtn disabled>Adding to bag…</ZBtn>}
              {reorder.phase === "auth" && <ZBtn kind="sec" onClick={() => ctx.requireLogin?.()}>Sign in again</ZBtn>}
              {reorder.phase === "missing" && <ZBtn kind="sec" onClick={reload}>Refresh orders</ZBtn>}
              {(reorder.cartMessage && !reorder.cartChecked && !reorder.cartRefreshing && reorder.locked) && <ZBtn kind="sec" onClick={refreshAfterReorder}>Refresh account bag</ZBtn>}
              {(reorder.result || reorder.phase === "uncertain") && <ZBtn kind="sec" onClick={() => go("SH04")}>View bag</ZBtn>}
            </>}
        </section>
        <OrderMakerMessage key={o.id} ctx={ctx} order={o}/>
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
  const o = selectOrder(orders, params.orderId);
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
        <ZNote kind="info">Eligible items are shown below. Send a request for staff review; this does not issue a refund or start a courier pickup.</ZNote>
        <ZCard>{eligible.map((x) => { const full = (o.items || []).find((i) => String(i.id) === String(x.order_item_id)); return <p key={x.order_item_id}><b>{x.product_name || itemName(full)}</b></p>; })}</ZCard>
        <OrderSupportRequest key={o.id} ctx={ctx} order={o} kind="return review" instruction={`Eligible items: ${eligible.map(x=>x.product_name || itemName((o.items || []).find(i=>String(i.id)===String(x.order_item_id)))).join(', ')}`} />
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
      {items.length > 1 && <label>Item<select aria-label="Item to review" value={selected.id} disabled={busy} onChange={(e) => { setItemId(e.target.value); setStars(0); setTags([]); setText(""); setErr(""); request.current=null; }}>{items.map((i) => <option key={i.id} value={i.id}>{itemName(i)}</option>)}</select></label>}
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
