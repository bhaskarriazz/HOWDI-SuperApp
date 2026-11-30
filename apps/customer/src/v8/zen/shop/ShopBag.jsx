// SH04 Bag · SH05 authenticated checkout.
import { useEffect, useMemo, useState } from "react";
import { ZI, ZPhoto, ZBtn, ZToggle, ZInput, ZCard, ZNote, money } from "../ZenKit.jsx";
import { Screen, Loading, ErrorBox, Empty } from "./shared.jsx";
import { useBag, bagCount, bagSubtotal } from "./bag.js";
import { sessionBag } from "./sessionBag.mjs";
import { canIncreaseCartQuantity } from "./shopC29Contracts.mjs";
import ShopSandboxCheckout from './ShopSandboxCheckout.jsx';
import ShopOrderCheckout from './ShopOrderCheckout.jsx';

const SHOP_TEST_UI = import.meta.env.VITE_HOWDI_SHOP_TEST_MODE === "1";
// Fictional sample amounts are visible only in the isolated test UI; checkout
// always uses the authoritative server quote.
const DELIVERY = 40;
export function SH04({ go, back, ctx, say }) {
  const bag = useMemo(() => sessionBag(ctx), [ctx]);
  const b = useBag(); const n = bagCount(b); const sub = bagSubtotal(b);
  const [checks, setChecks] = useState({}); const [vErr, setVErr] = useState("");
  const [validation, setValidation] = useState({ sig: null, status: "idle" });
  const [retry, setRetry] = useState(0);
  const [cartBusy, setCartBusy] = useState(false); const [cartError, setCartError] = useState("");
  const changeQuantity = async (key, quantity) => {
    if (cartBusy) return; setCartBusy(true); setCartError("");
    try { if (!await bag.setQty(key, quantity)) throw new Error("Your session changed. Open your bag again."); }
    catch (error) { setCartError(error.message || "Your bag change could not be confirmed."); }
    finally { setCartBusy(false); }
  };
  const sig = JSON.stringify(b.lines.map((l) => [l.productId, l.variantId, l.quantity]));
  useEffect(() => {
    setChecks({}); setVErr("");
    if (!b.lines.length) { setValidation({ sig, status: "ready" }); return undefined; }
    let live = true; setValidation({ sig, status: "loading" });
    ctx.api("/api/shop/cart/validate", { method: "POST", body: { items: b.lines.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity })) } })
      .then((d) => {
        if (!live) return;
        if (!Array.isArray(d?.lines) || d.lines.length !== b.lines.length || d.lines.some((r, i) => !r || typeof r.status !== "string" || (r.status === "ok" && (!Number.isFinite(Number(r.unitPrice)) || r.unitPrice == null || Number(r.unitPrice) < 0 || !Number.isSafeInteger(r.maxQuantity) || r.maxQuantity < b.lines[i].quantity)))) throw new Error("Couldn't confirm every item in your bag. Try again.");
        const c = {};
        d.lines.forEach((r, i) => { const l = b.lines[i]; c[bag.key(l)] = r; if (r.status === "ok") bag.setPrice(bag.key(l), Number(r.unitPrice)); });
        setChecks(c); setValidation({ sig, status: "ready" });
      })
      .catch((e) => { if (live) { setVErr(e.message || "Couldn't confirm prices right now."); setValidation({ sig, status: "error" }); } });
    return () => { live = false; }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, sig, retry]);
  const validated = validation.sig === sig && validation.status === "ready";
  const checking = validation.sig !== sig || validation.status === "loading";
  const bad = validated && b.lines.some((l) => checks[bag.key(l)] && checks[bag.key(l)].status !== "ok");
  const makers = [...new Set(b.lines.map((l) => l.maker).filter(Boolean))];
  const goCheckout = () => { if (!validated || bad || cartBusy || cartError) return; if (!ctx.user) { ctx.requireLogin?.(); return; } go("SH05"); };
  return (
    <Screen id="SH04" className="zs-bagpg" title="Bag" sub={n ? `${makers.length === 1 ? `${makers[0]} · ` : ""}${n} item${n === 1 ? "" : "s"}` : undefined} onBack={back}>
      {!b.lines.length ? <Empty title="Your bag is empty" sub="Pieces you add show up here." action="Browse handmade" onAction={() => go("SH02", { q: "" })} /> : <>
        {checking && <Loading label="Checking prices and availability…" />}
        {cartError && <><ZNote kind="err">{cartError}</ZNote><ZBtn kind="sec" disabled={cartBusy} onClick={async () => {
          setCartBusy(true);
          try { const result = await bag.syncPersistentCart(); if (!["synced", "reconciled", "skipped"].includes(result.status)) throw result.error || new Error("Your bag could not be refreshed."); setCartError(""); setRetry(n => n + 1); }
          catch (error) { setCartError(error.message || "Your bag could not be refreshed."); }
          finally { setCartBusy(false); }
        }}>Refresh account bag</ZBtn></>}
        {vErr && <><ZNote kind="err">{vErr} Your bag is kept unchanged.</ZNote><ZBtn kind="sec" onClick={() => setRetry(n => n + 1)}>Retry bag check</ZBtn></>}
        <div className="zk-card zk-list">{b.lines.map((l) => { const k = bag.key(l); const c = validated ? checks[k] : null; return (
          <div className="zs-bag-line" key={k}>
            <ZPhoto src={l.image} label={l.image ? undefined : "Photo"} ratio="1/1" />
            <span className="zk-rt"><b>{l.name}</b><small>{[l.maker, l.option].filter(Boolean).join(" · ")}</small><b style={{ fontSize: 15 }}>{money(l.price)}</b>
              {c && c.status !== "ok" && <small style={{ color: "var(--z-red)" }}>{c.message || (c.status === "insufficient_stock" ? `Only ${c.available} left` : "No longer available")}</small>}</span>
            <span className="zs-stepper" role="group" aria-label={`Quantity for ${l.name}`}>
              <button type="button" aria-label="Decrease" disabled={cartBusy} onClick={() => changeQuantity(k, l.quantity - 1)}>{ZI.minus}</button><span>{l.quantity}</span>
              <button type="button" aria-label="Increase" disabled={cartBusy || !canIncreaseCartQuantity(l.quantity, c)} onClick={() => changeQuantity(k, l.quantity + 1)}>{ZI.plus}</button></span>
          </div>); })}</div>
        {/* A1 SH04: display-only add-on; do not advertise an unconfigured price. */}
        <div className="zs-savings"><span className="zk-rt" style={{ flex: 1, minWidth: 0 }}><span className="zs-kick2">SAVINGS CORNER</span><small style={{ color: "var(--z-ink2)", fontSize: 13.5 }}>Handwritten card add-on is not available yet</small></span><button type="button" className="zk-link" style={{ flex: "none" }} disabled aria-label="Card add-on is not supported by the current order service">Not available</button></div>
        <div className="zk-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="rowf" style={{ justifyContent: "space-between" }}><b style={{ fontSize: 16 }}>Add a gift note</b><ZToggle on={b.gift} label="Add a gift note" onChange={(v) => bag.setGift({ gift: v })} /></div>
          {b.gift && <ZInput value={b.giftText} maxLength={200} placeholder="Write your note" aria-label="Gift note" onChange={(e) => bag.setGift({ giftText: e.target.value })} />}
          {b.gift && <small style={{ color: "var(--z-muted)" }}>Preview — gift notes aren't sent with orders yet.</small>}
        </div>
        <div className="zs-sum">
          <div><span>Items</span><span>{money(sub)}</span></div>
          {/* Test fixtures must never look like a live quote or total. */}
          {SHOP_TEST_UI && b.gift && <div><span>Gift wrap with note · sample</span><span>{money(100)}</span></div>}
          {SHOP_TEST_UI ? <>
            <div><span>Delivery · sample</span><span>{money(DELIVERY)}</span></div>
            <div className="t"><span>Sample total</span><b>{money(sub + DELIVERY + (b.gift ? 100 : 0))}</b></div>
          </> : <div><span>Delivery</span><span>Quoted at checkout</span></div>}
        </div>
        <ZBtn disabled={!validated || bad || cartBusy || Boolean(cartError)} onClick={goCheckout}>Checkout</ZBtn>
        {bad && <ZNote kind="err">Remove or fix unavailable items to continue.</ZNote>}
      </>}
    </Screen>
  );
}

export function SH05(props) {
  return props.params?.sandbox === '1' ? <ShopSandboxCheckout {...props} /> : <ShopOrderCheckout {...props} />;
}
