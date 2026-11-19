// SH04 Bag · SH05 Checkout (preview — HPay HOLD: no payment, no order is created).
import { useEffect, useMemo, useState } from "react";
import { ZI, ZPhoto, ZBtn, ZToggle, ZInput, ZChips, ZRow, ZCard, ZRadio, ZPill, ZPreview, ZSheet, ZNote, money } from "../ZenKit.jsx";
import { Screen, useLoad, Loading, ErrorBox, Empty } from "./shared.jsx";
import { useBag, bagCount, bagSubtotal } from "./bag.js";
import { sessionBag } from "./sessionBag.mjs";
import ShopSandboxCheckout, { SANDBOX_BASE } from './ShopSandboxCheckout.jsx';

// Preview delivery fee per the approved SH04 proof (flat sample; real delivery pricing is set at checkout, which stays preview/HOLD).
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
        if (!Array.isArray(d?.lines) || d.lines.length !== b.lines.length || d.lines.some(r => !r || typeof r.status !== "string" || (r.status === "ok" && (!Number.isFinite(Number(r.unitPrice)) || r.unitPrice == null || Number(r.unitPrice) < 0)))) throw new Error("Couldn't confirm every item in your bag. Try again.");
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
              <button type="button" aria-label="Increase" disabled={cartBusy || l.quantity >= 10} onClick={() => changeQuantity(k, l.quantity + 1)}>{ZI.plus}</button></span>
          </div>); })}</div>
        {/* A1 SH04: "Savings corner" add-on card per the approved proof — display only, the add-on isn't connected. */}
        <div className="zs-savings"><span className="zk-rt" style={{ flex: 1, minWidth: 0 }}><span className="zs-kick2">SAVINGS CORNER</span><small style={{ color: "var(--z-ink2)", fontSize: 13.5 }}>Add a handmade card for ₹49 and we'll write the note</small></span><button type="button" className="zk-link" style={{ flex: "none" }} disabled aria-label="Card add-on is not supported by the current order service">Not available</button></div>
        <div className="zk-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="rowf" style={{ justifyContent: "space-between" }}><b style={{ fontSize: 16 }}>Add a gift note</b><ZToggle on={b.gift} label="Add a gift note" onChange={(v) => bag.setGift({ gift: v })} /></div>
          {b.gift && <ZInput value={b.giftText} maxLength={200} placeholder="Write your note" aria-label="Gift note" onChange={(e) => bag.setGift({ giftText: e.target.value })} />}
          {b.gift && <small style={{ color: "var(--z-muted)" }}>Preview — gift notes aren't sent with orders yet.</small>}
        </div>
        <div className="zs-sum">
          <div><span>Items</span><span>{money(sub)}</span></div>
          {/* A1 SH04: gift-wrap total row per the approved proof — display only, no order or payment logic. */}
          {b.gift && <div><span>Gift wrap with note · sample</span><span>{money(100)}</span></div>}
          <div><span>Delivery · sample</span><span>{money(DELIVERY)}</span></div>
          <div className="t"><span>Sample total</span><b>{money(sub + DELIVERY + (b.gift ? 100 : 0))}</b></div>
        </div>
        <ZBtn disabled={!validated || bad || cartBusy || Boolean(cartError)} onClick={goCheckout}>Checkout</ZBtn>
        {bad && <ZNote kind="err">Remove or fix unavailable items to continue.</ZNote>}
      </>}
    </Screen>
  );
}

export function SH05(props) {
  return props.params?.sandbox === '1' ? <ShopSandboxCheckout {...props} /> : <HeldCheckout {...props} />;
}
function HeldCheckout({ go, back, ctx, say }) {
  const b = useBag(); const sub = bagSubtotal(b);
  const addr = useLoad(() => ctx.api("/api/addresses/me"), [ctx]);
  const [sel, setSel] = useState(""); const [sheet, setSheet] = useState(false);
  const [slot, setSlot] = useState("m"); const [pay, setPay] = useState("hpay");
  const [sandbox, setSandbox] = useState(false);
  useEffect(() => { let live = true; ctx.api(SANDBOX_BASE + '/config').then(d => { if (live) setSandbox(d?.enabled === true && d.sandbox === true && d.real_money === false); }, () => { if (live) setSandbox(false); }); return () => { live = false; }; }, [ctx]);
  const list = addr.data?.addresses || [];
  const a = list.find((x) => String(x.id) === sel) || list.find((x) => x.is_default) || list[0];
  const first = (s) => String(s || "").trim().split(/\s+/)[0];
  return (
    <Screen id="SH05" title="Checkout" onBack={back}>
      <ZNote kind="info" className="prev">Review your catalogue bag. The current test service uses separate synthetic items; it cannot yet quote or place an order for this catalogue bag.</ZNote>
      {sandbox && <button type="button" className="zk-link" onClick={() => go('SH05', { sandbox: '1' })}>Open synthetic checkout</button>}
      {addr.status === "loading" ? <Loading label="Loading your address…" /> : addr.status === "error" ? <ErrorBox msg={addr.error} onRetry={addr.reload} />
        : !a ? <ZCard><ZRow icon={ZI.pin} title="No saved address" sub="Add a delivery address in your account." right={<button className="zk-link" onClick={() => ctx.openAccount?.("addresses")}>Add</button>} /></ZCard>
        : <ZCard><ZRow icon={ZI.pin} title={`Saved address for ${first(a.full_name) || "you"}`} sub={[a.address_line1, a.city, a.state].filter(Boolean).join(", ")} right={list.length > 1 ? <button className="zk-link" onClick={() => setSheet(true)}>Change</button> : <button className="zk-link" onClick={() => ctx.openAccount?.("addresses")}>Change</button>} /></ZCard>}
      <div className="rowf" style={{ justifyContent: "space-between" }}><b style={{ fontSize: 17 }}>Sample delivery slot</b><ZPreview /></div>
      <ZChips scroll items={[["m", "Morning 10 am–1 pm"], ["a", "Afternoon 4–7 pm"], ["w", "Weekend"]]} value={slot} onChange={setSlot} />
      <b style={{ fontSize: 17 }}>Pay with</b>
      <ZRadio value="hpay" onChange={()=>{}} items={[["hpay", "HPay test wallet", "Separate synthetic items only"]]} />
      <ZCard>{[["COD — test order","Not available for this catalogue bag"],["Razorpay — Test","Not available for this catalogue bag"],["Cashfree — Sandbox","Not available for this catalogue bag"]].map(([title,sub])=><ZRow key={title} tile={false} title={title} sub={sub} right="Unavailable"/>)}</ZCard>
      <div className="zs-total"><ZPill kind="">Catalogue quote not available</ZPill><span>Sample total <b>{money(sub + DELIVERY + (b.gift ? 100 : 0))}</b></span></div>
      <ZNote kind="info">The selected saved address, sample slot and gift draft are not sent to synthetic checkout. No real delivery or stock reservation occurs.</ZNote>
      <ZBtn disabled={!sandbox} onClick={()=>go("SH05",{sandbox:"1"})}>Continue with synthetic test items</ZBtn>
      {!sandbox&&<ZNote kind="info">The isolated synthetic checkout service is not enabled on this host.</ZNote>}
      <p className="zk-fh" style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--z-muted)", fontSize: 12.5 }}>{ZI.shield}You confirm before you pay</p>
      {sheet && <ZSheet title="Deliver to" onClose={() => setSheet(false)}><ZRadio value={String(a?.id)} onChange={(k) => { setSel(k); setSheet(false); }} items={list.map((x) => [String(x.id), x.label || x.full_name || "Address", [x.address_line1, x.city, x.pincode].filter(Boolean).join(", ")])} /></ZSheet>}
    </Screen>
  );
}
