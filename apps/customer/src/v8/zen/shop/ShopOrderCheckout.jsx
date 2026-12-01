import { useEffect, useMemo, useRef, useState } from "react";
import { ZBtn, ZCard, ZNote, ZRadio, ZRow, ZSeg, ZPill, ZField, ZInput, ZKeyVal, money } from "../ZenKit.jsx";
import { Screen, Loading, ErrorBox, Empty } from "./shared.jsx";
import { useBag, bagSubtotal } from "./bag.js";
import { sessionBag } from "./sessionBag.mjs";
import { moduleSessionKey, moduleSessionReady } from "../sessionRequest.mjs";
import { orderItemsFromBag, parseCreatedOrder, parseOrderQuote } from "./shopC29Contracts.mjs";
import { checkoutFingerprint, isQuoteUnexpired, quoteForFingerprint } from "./shopC29Safety.mjs";
import { shopWriteAvailable, SHOP_S3_WRITE_BLOCKER } from "./shopC29WriteAvailability.mjs";

// This non-secret build flag enables only the test-order UI. The backend still
// requires MONEY_DISABLED=true, HOWDI_SHOP_TEST_MODE=1, and an allowlisted DB.
const SHOP_TEST_UI = import.meta.env.VITE_HOWDI_SHOP_TEST_MODE === "1";
const moneyINR = value => money(Number(value));
const requestKey = () => globalThis.crypto?.randomUUID?.() || `checkout-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function ShopOrderCheckout(props) {
  const scope = moduleSessionKey(props.ctx);
  return <CheckoutSession key={scope} {...props} scope={scope} />;
}

function CheckoutSession({ go, back, ctx, scope }) {
  const bag = useBag();
  const accountBag = useMemo(() => sessionBag(ctx), [ctx]);
  const items = useMemo(() => {
    try { return orderItemsFromBag(bag.lines); } catch { return []; }
  }, [bag.lines]);
  const [addresses, setAddresses] = useState([]);
  const [addressState, setAddressState] = useState({ loading: true, error: "" });
  const [addressId, setAddressId] = useState("");
  const [quoteRecord, setQuoteRecord] = useState(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const idem = useRef(null);
  const quoteRequest = useRef(0);
  const quoteAbort = useRef(null);
  const scopeIsCurrent = () => moduleSessionReady(ctx) && moduleSessionKey(ctx) === scope;
  const address = addresses.find(a => String(a.id) === String(addressId)) || addresses.find(a => a.is_default) || addresses[0];
  const fingerprint = checkoutFingerprint(scope, items, address?.id ?? addressId, bag.gift);
  const currentFingerprint = useRef(fingerprint);
  currentFingerprint.current = fingerprint;
  const quote = quoteForFingerprint(quoteRecord, fingerprint);
  const quoteExpired = Boolean(quote && !isQuoteUnexpired(quote, clockNow));

  useEffect(() => {
    if (!ctx.user) {
      setAddressState({ loading: false, error: "Sign in to check out with your HOWDI Shop bag." });
      return undefined;
    }
    let active = true;
    const controller = new AbortController();
    setAddressState({ loading: true, error: "" });
    ctx.api("/api/addresses/me", { signal: controller.signal }).then(result => {
      if (!active || !scopeIsCurrent()) return;
      if (!Array.isArray(result?.addresses)) throw new Error("Saved address data was incomplete.");
      setAddresses(result.addresses);
      const preferred = result.addresses.find(a => a.is_default) || result.addresses[0];
      setAddressId(preferred ? String(preferred.id) : "");
      setAddressState({ loading: false, error: "" });
    }).catch(e => {
      if (active && scopeIsCurrent()) setAddressState({ loading: false, error: e?.message || "Saved addresses could not be loaded." });
    });
    return () => { active = false; controller.abort(); };
  }, [ctx, scope]);

  useEffect(() => {
    // A response for a previous cart/address/session must never resurrect its quote.
    quoteRequest.current += 1;
    quoteAbort.current?.abort();
    quoteAbort.current = null;
    setQuoteRecord(null);
    idem.current = null;
    setError("");
    setBusy(current => current === "quote" ? "" : current);
  }, [fingerprint]);

  useEffect(() => {
    if (!quote) return undefined;
    const expiresAt = Date.parse(quote.expires_at);
    const timer = setTimeout(() => setClockNow(Date.now()), Math.max(0, expiresAt - Date.now() + 1));
    return () => clearTimeout(timer);
  }, [quote?.quote_token, quote?.expires_at]);

  useEffect(() => () => {
    quoteRequest.current += 1;
    quoteAbort.current?.abort();
  }, []);

  const getQuote = async () => {
    if (busy || !scopeIsCurrent() || !ctx.user) return;
    if (!shopWriteAvailable("checkoutQuote")) return setError(SHOP_S3_WRITE_BLOCKER.message);
    if (!items.length) return setError("Your bag is empty or has an invalid item. Refresh the bag before checkout.");
    if (!address) return setError("Add or select a saved delivery address before requesting a quote.");
    if (bag.gift) return setError("Gift notes are not part of the current order API. Turn off the gift note before continuing so it is not silently dropped.");
    const requestedFingerprint = currentFingerprint.current;
    const requestId = ++quoteRequest.current;
    quoteAbort.current?.abort();
    const controller = new AbortController();
    quoteAbort.current = controller;
    setBusy("quote"); setError(""); setNotice(""); setQuoteRecord(null); idem.current = null;
    try {
      const result = await ctx.api("/api/orders/pricing-quote", {
        method: "POST", body: { items, address_id: String(address.id) }, signal: controller.signal,
      });
      if (!scopeIsCurrent() || quoteRequest.current !== requestId || currentFingerprint.current !== requestedFingerprint) return;
      const fresh = parseOrderQuote(result);
      if (!isQuoteUnexpired(fresh, Date.now())) throw new Error("The server quote expired before it could be used. Request a new quote.");
      setQuoteRecord({ fingerprint: requestedFingerprint, quote: fresh });
      setClockNow(Date.now());
    } catch (e) {
      if (scopeIsCurrent() && quoteRequest.current === requestId && currentFingerprint.current === requestedFingerprint && e?.name !== "AbortError")
        setError(e?.message || "The server could not prepare an authoritative checkout quote.");
    } finally {
      if (scopeIsCurrent() && quoteRequest.current === requestId) {
        if (quoteAbort.current === controller) quoteAbort.current = null;
        setBusy("");
      }
    }
  };

  const placeTestOrder = async () => {
    if (busy || !scopeIsCurrent() || !ctx.user || !SHOP_TEST_UI) return;
    if (!shopWriteAvailable("orderCreate")) return setError(SHOP_S3_WRITE_BLOCKER.message);
    const orderQuote = quoteForFingerprint(quoteRecord, currentFingerprint.current);
    if (!orderQuote || !isQuoteUnexpired(orderQuote, Date.now())) return setError("Request a fresh server quote before placing this test order.");
    if (!address) return setError("Select a saved delivery address before continuing.");
    if (bag.gift) return setError("Gift notes are not supported by this order request. Remove the gift note and request a new quote.");
    if (!idem.current || idem.current.quote !== orderQuote.quote_token) idem.current = { quote: orderQuote.quote_token, key: requestKey() };
    setBusy("order"); setError(""); setNotice("");
    try {
      const result = await ctx.api("/api/orders", {
        method: "POST",
        headers: { "Idempotency-Key": idem.current.key },
        body: { items, quote_token: orderQuote.quote_token, address_id: String(address.id), payment_method: "COD" },
      });
      if (!scopeIsCurrent()) return;
      const order = parseCreatedOrder(result);
      // The backend response is the only success signal. No client fixture or
      // local order record is written here.
      let cartClearPending = false;
      for (const line of bag.lines) {
        if (!scopeIsCurrent()) return;
        try {
          const cleared = await accountBag.setQty(bag.key(line), 0);
          if (!cleared) { cartClearPending = true; break; }
        } catch { cartClearPending = true; break; }
      }
      go("SH06", { orderId: order.id, cartClearPending });
    } catch (e) {
      if (scopeIsCurrent()) {
        setError(e?.message || "The test order was not confirmed by the server. Check My Orders before retrying.");
        setNotice("The order result was not confirmed. Its idempotency key is retained for this quote; review order history before starting another checkout.");
      }
    } finally { if (scopeIsCurrent()) setBusy(""); }
  };

  if (!ctx.user) return <Screen id="SH05" title="Checkout" onBack={back}><Empty title="Sign in to check out" sub="Your address and bag are tied to your HOWDI account." action="Sign in" onAction={() => ctx.requireLogin?.()} /></Screen>;

  return <Screen id="SH05" title="Checkout" onBack={back}>
    <ZNote kind="info"><b>Authenticated Shop order history and address data.</b> Product, address and existing order records come from HOWDI APIs.</ZNote>
    {!shopWriteAvailable("checkoutQuote") && <ZNote kind="warn">Checkout quotation is currently unavailable. C29 closes <code>POST /api/orders/pricing-quote</code> with <code>404 SHOP_FEATURE_DISABLED</code> because it writes an order quote lock. The order endpoint is closed by the same gate. No quote, order or payment request will be sent.</ZNote>}
    {addressState.loading ? <Loading label="Loading your saved delivery addresses…" /> : addressState.error ? <ErrorBox msg={addressState.error} onRetry={() => {
      setAddressState({ loading: true, error: "" });
      ctx.api("/api/addresses/me").then(result => {
        if (!scopeIsCurrent()) return;
        if (!Array.isArray(result?.addresses)) throw new Error("Saved address data was incomplete.");
        setAddresses(result.addresses); setAddressId(String((result.addresses.find(a => a.is_default) || result.addresses[0])?.id || ""));
        setAddressState({ loading: false, error: "" });
      }).catch(e => scopeIsCurrent() && setAddressState({ loading: false, error: e?.message || "Saved addresses could not be loaded." }));
    }} /> : !addresses.length ? <ZCard><ZRow title="No saved delivery address" sub="Add an address in My HOWDI before requesting a checkout quote." right={<ZBtn full={false} onClick={() => ctx.openAccount?.("addresses")}>Add address</ZBtn>} /></ZCard> : <>
      <ZCard><b>Deliver to</b><ZRadio value={String(address?.id || "")} onChange={id => setAddressId(id)} items={addresses.map(a => [String(a.id), a.label || a.full_name || "Saved address", [a.address_line1, a.city, a.state, a.pincode].filter(Boolean).join(", "), a.is_default ? <ZPill key="default">Default</ZPill> : null])} /></ZCard>
      <ZCard><b>Items from your account bag</b>{bag.lines.map(line => <ZRow key={`${line.productId}:${line.variantId || ""}`} title={`${line.name} × ${line.quantity}`} sub={line.maker || "HOWDI Shop catalogue"} right={moneyINR(Number(line.price) * Number(line.quantity))} />)}
        {bag.gift && <ZNote kind="warn">A gift note is present in this bag, but the current order contract does not accept it. Disable it before checkout to avoid losing it.</ZNote>}
      </ZCard>
      <ZCard><b>Server quote</b>
        {!quote ? <p className="muted">No quote has been requested. Sample cart totals are not used for checkout.</p> : quoteExpired ? <ZNote kind="warn">This quote expired. Request a fresh price before continuing.</ZNote> : <>
          <ZKeyVal rows={[["Items", moneyINR(quote.pricing.subtotal)], ["Discounts", moneyINR(quote.pricing.discountTotal)], ["Shipping", moneyINR(quote.pricing.shippingTotal)], ["Tax", moneyINR(quote.pricing.taxTotal)], ["Server total", moneyINR(quote.pricing.grandTotal), true]]} />
          <small className="muted">Quote expires {new Date(quote.expires_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}. Final pricing is server-authoritative.</small>
        </>}
      </ZCard>
      {error && <ZNote kind="err">{error}</ZNote>}
      {notice && <ZNote kind="warn">{notice}</ZNote>}
      <ZBtn kind="sec" disabled={!shopWriteAvailable("checkoutQuote") || busy !== "" || addressState.loading || !address} onClick={getQuote}>{busy === "quote" ? "Requesting server quote…" : !shopWriteAvailable("checkoutQuote") ? "Checkout quote unavailable" : quote && !quoteExpired ? "Refresh server quote" : "Get server checkout quote"}</ZBtn>
      <ZNote>Payment simulation is not available in this frontend contract yet. The current PR #151 simulator requires an online test attempt, while the order-creation path creates a standard HOWDI attempt. No online payment is started here.</ZNote>
      <ZBtn disabled={!SHOP_TEST_UI || !shopWriteAvailable("orderCreate") || busy !== "" || !quote || quoteExpired || bag.gift || !address || addressState.loading} onClick={placeTestOrder}>
        {busy === "order" ? "Submitting test order…" : SHOP_TEST_UI && shopWriteAvailable("orderCreate") ? "Place COD test order" : "Order submission unavailable"}
      </ZBtn>
      {!shopWriteAvailable("orderCreate") && <ZNote kind="info">Order submission remains disabled while the backend C29 order-write gate is closed. <code>MONEY_DISABLED=true</code>; no payment operation is available.</ZNote>}
      <ZNote kind="info">COD test orders do not collect money. Carrier dispatch and delivery updates remain controlled by server shipment state; this screen does not simulate them.</ZNote>
      <small className="muted">Sample cart subtotal (display only): {moneyINR(bagSubtotal(bag))}</small>
    </>}
  </Screen>;
}
