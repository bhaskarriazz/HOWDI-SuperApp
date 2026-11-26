// HOWDI Shop — post-purchase screens in the approved V8 family (SHOP-FU-001).
//   My Orders ............ V8__28 My HOWDI "Shopping" pattern (Cart · Wishlist · My Orders + Recent-order cards)
//   Order Details ........ p64_11 panel 3 "Order Detail — tracking, cancellation and help" (Founder-approved authority)
//   Tracking / Return / Refund ... V8__16 "Order tracking", "Return request", "Refund tracking" frames
// Presentational only: every value comes from the real order / return / fulfilment payloads passed in. Nothing is
// invented — missing ETA, tracking number, carrier, timestamps, eligibility or refund rails render as unavailable.
import { useState } from "react";
import { createPortal } from "react-dom";
import "./ShopPostPurchaseV8.css";

const money = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const day = (v, opts = { day: "numeric", month: "short", year: "numeric" }) => { if (!v) return ""; const d = new Date(v); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", opts); };
const stamp = (v) => { if (!v) return ""; const d = new Date(v); return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); };
const human = (s) => String(s || "").replaceAll("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

export function orderTotal(order) { return order.total || money(order.grand_total ?? order.amount); }
export function firstItem(order) { return (Array.isArray(order.items) ? order.items : [])[0] || null; }
function itemImage(item) { return item?.image_url || item?.image || ""; }

// Status tone only (no green): done/active = HOWDI blue, attention = amber text on white, cancelled = red text.
/* Order rows can lag their shipment (no shipment→order sync in the backend); show the further-along real state. */
const SHIP_AHEAD = ["SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"];
export function effectiveStatus(order) {
  const o = String(order?.status || "").toUpperCase();
  if (["CANCELLED", "CANCELED", "PAYMENT_EXPIRED", "RETURNED", "REFUNDED", "DELIVERED", "COMPLETED"].includes(o)) return order.status;
  const sh = String(order?.fulfillment?.shipments?.[0]?.status || order?.shipments?.[0]?.status || "").toUpperCase();
  return SHIP_AHEAD.includes(sh) ? sh.toLowerCase() : order?.status;
}
const LABELS = { placed: "Placed", pending: "Placed", accepted: "Accepted", packed: "Packed", returned: "Returned", refunded: "Refunded", completed: "Completed", payment_expired: "Payment expired", payment_pending: "Payment pending", return_requested: "Return requested" };
const statusText = (statusLabel, status) => LABELS[String(status || "").toLowerCase()] || statusLabel(status);
function tone(status) { const s = String(status || "").toLowerCase(); if (["cancelled", "canceled", "payment_expired"].includes(s)) return "is-cancelled"; if (s === "delivered") return "is-done"; return "is-active"; }

const ICON_PATHS = {
  truck: "M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01",
  pay: "M3 6h18v12H3zM3 10h18M7 15h4",
  track: "M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10zM12 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  cancel: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9l6 6M15 9l-6 6",
  ret: "M9 14l-5-5 5-5M4 9h11a5 5 0 0 1 0 10h-3",
  doc: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  help: "M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H4zM17 14h3v5h-3",
  again: "M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6",
};
function RowIcon({ name }) { return <span className="ppv8-row-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={ICON_PATHS[name]} /></svg></span>; }

/* ---------- shared sheet (same family as checkout / confirmation) ---------- */
// Portalled to the app root (outside My HOWDI's stacking context) and laid out below the global header, which stays usable.
export function PpSheet({ title, onBack, onClose, children, label, z = 10004 }) {
  return createPortal(
    <div className="ppv8-overlay" style={{ zIndex: z }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <section className="ppv8-sheet" role="dialog" aria-modal="true" aria-label={label || title}>
        <header className="ppv8-bar">
          {onBack ? <button type="button" className="ppv8-icon" aria-label="Back" onClick={onBack}>‹</button> : <span />}
          <h2>{title}</h2>
          {onClose ? <button type="button" className="ppv8-icon" aria-label="Close" onClick={onClose}>×</button> : <span />}
        </header>
        <div className="ppv8-body">{children}</div>
      </section>
    </div>,
    document.querySelector(".howdi-app") || document.body
  );
}

function Thumb({ item, size = 56 }) {
  const src = itemImage(item);
  return <span className="ppv8-thumb" style={{ width: size, height: size }}>{src ? <img src={src} alt="" /> : <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8" /></svg>}</span>;
}
function ItemCard({ order, item, sub }) {
  return (
    <div className="ppv8-itemcard">
      <Thumb item={item} />
      <div><b>{item?.product_name || item?.name || order.title || "HOWDI order"}</b><small>{sub}</small></div>
    </div>
  );
}

/* ---------- My Orders (V8__28 Shopping pattern) ---------- */
export function MyOrdersV8({ orders, loading, statusLabel, onOpen, onTab, counts, onRefresh, onShop, notice }) {
  return (
    <section className="ppv8-orders" aria-labelledby="ppv8-orders-title">
      <div className="ppv8-orders-head">
        <h3 id="ppv8-orders-title">Shopping</h3>
        <button type="button" className="ppv8-link" onClick={onRefresh} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
      </div>
      <div className="ppv8-tabs" role="tablist" aria-label="Shopping">
        <button type="button" role="tab" aria-selected="false" onClick={() => onTab("shopping-cart")}>Cart ({counts.cart})</button>
        <button type="button" role="tab" aria-selected="false" onClick={() => onTab("wishlist")}>Wishlist ({counts.wishlist})</button>
        <button type="button" role="tab" aria-selected="true" className="is-active">My Orders</button>
      </div>
      {notice ? <p className="ppv8-notice" role="status">{notice}</p> : null}
      {loading && !orders.length ? <p className="ppv8-empty">Loading your orders…</p> : !orders.length ? (
        <div className="ppv8-empty"><b>No orders yet</b><span>Your HOWDI Shop purchases appear here after checkout.</span><button type="button" className="ppv8-primary" onClick={onShop}>Continue shopping</button></div>
      ) : (
        <div className="ppv8-order-list">
          {orders.map((order) => {
            const item = firstItem(order); const count = order.item_count || order.items?.length || 1;
            return (
              <article key={order.id || order.order_number} className="ppv8-order-card">
                <Thumb item={item} size={64} />
                <div className="ppv8-order-main">
                  <b>{item?.product_name || order.title || "HOWDI order"}{count > 1 ? ` + ${count - 1} more` : ""}</b>
                  <small>Order #{order.order_number || "—"}</small>
                  <small>{day(order.created_at) || "Date not available"}</small>
                </div>
                <div className="ppv8-order-side">
                  <span className={`ppv8-pill ${tone(effectiveStatus(order))}`}>{statusText(statusLabel, effectiveStatus(order))}</span>
                  <strong>{orderTotal(order)}</strong>
                  <button type="button" className="ppv8-outline" onClick={() => onOpen(order)}>View order</button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* ---------- tracking model from real fulfilment data ---------- */
const STEP_DEF = [
  ["Order confirmed", () => true],
  ["Preparing", (s) => ["ACCEPTED", "PACKED", "READY_FOR_HANDOVER", "SHIPPED", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"].includes(s)],
  ["Shipped", (s) => ["SHIPPED", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"].includes(s)],
  ["Out for delivery", (s) => ["OUT_FOR_DELIVERY", "DELIVERED"].includes(s)],
  ["Delivered", (s) => s === "DELIVERED"],
];
export function trackingModel(order) {
  const shipments = order.fulfillment?.shipments || [];
  const sh = shipments[0] || null; const raw = order.shipments?.[0] || {};
  const status = String(sh?.status || raw.status || "").toUpperCase();
  const evAt = (...names) => { for (const n of names) { const e = (sh?.events || []).find((x) => String(x.status || "").toUpperCase() === n); if (e?.at) return e.at; } return null; };
  const confirmed = Boolean(order.confirmed_at || /CONFIRMED/i.test(String(order.confirmation_state || "")));
  const ats = [order.confirmed_at || null, evAt("ACCEPTED", "PACKED") || raw.packed_at || raw.accepted_at || null, evAt("SHIPPED") || raw.shipped_at || null, evAt("OUT_FOR_DELIVERY"), evAt("DELIVERED") || raw.delivered_at || order.delivered_at || null];
  const cancelled = ["cancelled", "canceled"].includes(String(order.status || "").toLowerCase()) || status === "CANCELLED";
  const steps = STEP_DEF.map(([label, test], i) => ({ label, done: !cancelled && (i === 0 ? confirmed : test(status)), at: ats[i] }));
  const current = steps.findIndex((s) => !s.done);
  const courier = sh?.courier_name || raw.courier_name || order.courier_name || null;
  const trackingNo = order.tracking_number || raw.awb_code || raw.own_tracking_number || null;
  const trackingUrl = sh?.tracking_url || raw.tracking_url || order.tracking_url || null;
  const eta = order.estimated_delivery || null;
  return { steps, current: current === -1 ? steps.length : current, courier, trackingNo, trackingUrl, eta, cancelled, shipmentStatus: status, split: shipments.length > 1, shipmentCount: shipments.length };
}

function Timeline({ steps, current, compact }) {
  return (
    <ol className={`ppv8-timeline${compact ? " is-compact" : ""}`}>
      {steps.map((s, i) => (
        <li key={s.label} className={`${s.done ? (s.failed ? "is-failed" : "is-done") : i === current ? "is-current" : ""}${s.failed && !s.done ? " is-alt" : ""}`} aria-current={i === current ? "step" : undefined}>
          <i aria-hidden="true">{s.done ? (s.failed ? "×" : "✓") : ""}</i>
          <span><b>{s.label}</b>{s.at ? <small>{stamp(s.at)}</small> : s.note ? <small>{s.note}</small> : !s.done ? <small>Pending</small> : null}{s.extra || null}</span>
        </li>
      ))}
    </ol>
  );
}

/* ---------- Order Details (p64_11 panel 3) ---------- */
export function OrderDetailV8({ order, statusLabel, returnStatus, cancellation, docs, docsBusy, documentDownloadBusy, invoiceBlockReason, notice, onBack, onClose, onTrack, onCancel, cancelAllowed, onReturn, onRefund, onLoadDocs, onPrint, onExport, onExportSummary, onExportReceipt, onHelp, onReorder, extras }) {
  const t = trackingModel(order);
  const items = Array.isArray(order.items) ? order.items : [];
  const stepper = [t.steps[0], t.steps[1], t.steps[2], t.steps[3]].map((s, i) => ({ ...s, label: ["Order placed", "Packed", "Shipped", "Out for delivery"][i] }));
  const eligible = Boolean(returnStatus?.eligibility?.eligible);
  const hasReturn = Boolean(returnStatus?.returns?.length);
  const addr = [order.delivery_address_line1, order.delivery_address_line2, order.delivery_city, order.delivery_state, order.delivery_pincode].filter(Boolean).join(", ");
  const payLabel = order.payment_method === "COD" ? "Cash on Delivery" : order.payment_method ? human(order.payment_method) : "Not recorded";
  const canRequestPaymentReceipt = [order.payment_status, order.payment_lifecycle?.payment_status]
    .some((value) => ["PAID", "REFUND_PENDING", "REFUNDED"].includes(String(value || "").toUpperCase()));
  return (
    <PpSheet title={`Order #${order.order_number || "—"}`} onBack={onBack} onClose={onClose} label="Order details">
      <section className="ppv8-card ppv8-status" aria-label="Order status">
        <div className="ppv8-status-head">
          <span className={`ppv8-dot ${tone(effectiveStatus(order))}`} aria-hidden="true">{t.cancelled ? "×" : "✓"}</span>
          <b>{t.cancelled ? "Order cancelled" : statusText(statusLabel, effectiveStatus(order))}</b>
          {!t.cancelled ? <button type="button" className="ppv8-link" onClick={onTrack}>Track Package</button> : null}
        </div>
        <p className="ppv8-muted">{t.eta ? `Estimated delivery ${t.eta}` : "Delivery estimate not available yet"} · Placed {day(order.created_at) || "—"}</p>
        {!t.cancelled ? <Timeline steps={stepper} current={t.current} compact /> : null}
      </section>

      <section className="ppv8-card" aria-label="Items">
        <h3 className="ppv8-h">Items</h3>
        {items.map((item, i) => (
          <div key={item.id || i} className="ppv8-item-row">
            <Thumb item={item} size={64} />
            <div><b>{item.product_name || item.name || "Item"}</b>{[item.variant_name, item.selected_colour, item.selected_size].filter(Boolean).length ? <small>{[item.variant_name, item.selected_colour, item.selected_size].filter(Boolean).join(" · ")}</small> : null}<small>{item.unit_price != null ? money(item.unit_price) : item.price || "—"} × {item.quantity || 1}{Number(item.discount_amount)>0?` · Item discount ${money(item.discount_amount)}`:""}</small>{item.line_total != null ? <small>Item total {money(item.line_total)}</small> : null}</div>
          </div>
        ))}
        <div className="ppv8-order-breakdown" aria-label="Order price summary">
          <div><span>Subtotal</span><b>{money(order.subtotal)}</b></div>
          <div><span>Discounts</span><b>−{money(order.discount_total)}</b></div>
          <div><span>Delivery</span><b>{money(order.shipping_total)}</b></div>
          <div><span>Tax</span><b>{money(order.tax_total)}</b></div>
          <div className="ppv8-total-row"><span>Total</span><strong>{orderTotal(order)}</strong></div>
        </div>
        <button type="button" className="ppv8-link ppv8-summary-download" onClick={onExportSummary} disabled={!onExportSummary || documentDownloadBusy}>
          {documentDownloadBusy ? "Preparing PDF…" : "Download order summary PDF"}
        </button>
      </section>

      {notice ? <p className="ppv8-notice" role="status">{notice}</p> : null}
      {extras}

      <nav className="ppv8-rows" aria-label="Order actions">
        <details className="ppv8-row-details">
          <summary className="ppv8-row"><RowIcon name="truck" /><span><b>Delivery Details</b><small>{order.delivery_name || "Delivery address"}{t.courier ? ` · ${t.courier}` : ""}</small></span><i aria-hidden="true">›</i></summary>
          <dl className="ppv8-dl">
            <div><dt>Deliver to</dt><dd>{order.delivery_name ? `${order.delivery_name}, ` : ""}{addr || "Address not recorded"}</dd></div>
            <div><dt>Delivery status</dt><dd>{t.cancelled ? "Cancelled" : human(t.shipmentStatus) || statusText(statusLabel, order.status)}</dd></div>
            <div><dt>Estimated delivery</dt><dd>{t.eta || "Delivery estimate not available yet"}</dd></div>
            <div><dt>Carrier</dt><dd>{t.courier || (t.steps[2].done ? "Not available" : "Assigned when the order is dispatched")}</dd></div>
            <div><dt>Tracking reference</dt><dd>{t.trackingNo || (t.steps[2].done ? "Not available" : "Generated after dispatch")}</dd></div>
          </dl>
        </details>
        <div className="ppv8-row is-static"><RowIcon name="pay" /><span><b>Payment</b><small>{payLabel} · {human(order.payment_lifecycle?.payment_status || order.payment_status) || "Status not recorded"}</small></span></div>
        {canRequestPaymentReceipt?<button type="button" className="ppv8-link ppv8-summary-download" onClick={onExportReceipt} disabled={!onExportReceipt||documentDownloadBusy}>{documentDownloadBusy?"Preparing receipt…":"Download payment receipt PDF"}</button>:null}
        <button type="button" className="ppv8-row" onClick={onTrack} disabled={t.cancelled}><RowIcon name="track" /><span><b>View tracking</b><small>{t.trackingNo ? `Tracking ${t.trackingNo}` : t.steps[2].done ? "Shipped · tracking reference not available" : "Tracking reference generated after dispatch"}</small></span><i aria-hidden="true">›</i></button>
        <button type="button" className={`ppv8-row${cancelAllowed ? " is-danger" : ""}`} onClick={onCancel} disabled={!cancelAllowed}><RowIcon name="cancel" /><span><b>Cancel Order</b><small>{t.cancelled ? "Order already cancelled" : cancelAllowed ? "Available until shipped" : cancellation ? "Not available for this order now" : "Checking cancellation availability…"}</small></span><i aria-hidden="true">›</i></button>
        <button type="button" className="ppv8-row" onClick={hasReturn ? onRefund : onReturn} disabled={!hasReturn && !eligible}><RowIcon name="ret" /><span><b>{hasReturn ? "Return & refund status" : "Return or refund"}</b><small>{hasReturn ? human(returnStatus.returns[0].status) + (returnStatus.returns[0].refund_status ? ` · refund ${String(returnStatus.returns[0].refund_status).toLowerCase()}` : "") : eligible ? `${returnStatus.eligibility.eligible_items?.length || 0} item(s) can be returned` : returnStatus ? (returnStatus.eligibility?.reasons || []).map(human).join(" · ") || "Not eligible" : "Checking eligibility…"}</small></span><i aria-hidden="true">›</i></button>
        <details className="ppv8-row-details" onToggle={(e) => { if (e.currentTarget.open) onLoadDocs(); }}>
          <summary className="ppv8-row"><RowIcon name="doc" /><span><b>Receipt &amp; invoices</b><small>Tax invoice and credit notes for this order</small></span><i aria-hidden="true">›</i></summary>
          <div className="ppv8-docs">
            {docsBusy ? <p className="ppv8-muted">Loading documents…</p> : !(docs || []).length ? <p className="ppv8-muted">{invoiceBlockReason === "COUPON_ALLOCATION_REQUIRES_REVIEW" ? "Tax invoice is paused because the coupon discount has no approved seller/tax allocation. Your order summary is still available." : invoiceBlockReason === "SHIPPING_TAX_ALLOCATION_REQUIRES_REVIEW" ? "Tax invoice is paused because delivery charges have no recorded tax allocation. Your order summary is still available." : invoiceBlockReason === "SELLER_TAX_DETAILS_INCOMPLETE" ? "Tax invoice is paused because required seller tax details are missing. Your order summary is still available." : "The invoice appears once the order reaches an eligible confirmed state."}</p> :
              docs.map((doc, i) => <div key={`${doc.document_number}-${i}`} className="ppv8-doc"><span><b>{doc.document_type === "CREDIT_NOTE" ? "Credit note" : "Tax invoice"}</b><small>{doc.document_number} · {day(doc.issued_at)}</small>{doc.download_available===false?<small className="ppv8-doc-unavailable">Unavailable pending reconciliation</small>:null}</span><strong>{money(doc.grand_total)}</strong><button type="button" className="ppv8-link" onClick={() => onPrint(doc)} disabled={doc.download_available===false}>View</button><button type="button" className="ppv8-link" onClick={() => onExport(doc)} disabled={documentDownloadBusy||doc.download_available===false}>{documentDownloadBusy ? "Preparing…" : "Download PDF"}</button></div>)}
          </div>
        </details>
        <button type="button" className="ppv8-row" onClick={onHelp}><RowIcon name="help" /><span><b>Get Help</b><small>Chat with support</small></span><i aria-hidden="true">›</i></button>
        <button type="button" className="ppv8-row" onClick={onReorder}><RowIcon name="again" /><span><b>Buy again</b><small>Add these items to your cart</small></span><i aria-hidden="true">›</i></button>
      </nav>
    </PpSheet>
  );
}

/* ---------- Tracking (V8__16 "Order tracking") ---------- */
export function OrderTrackingV8({ order, onBack, onClose, onHelp, onRefresh, refreshing, notice }) {
  const t = trackingModel(order); const item = firstItem(order);
  const [asked, setAsked] = useState(false); // only surface the notice produced by this sheet's own refresh
  const steps = t.steps.map((s, i) => (i === 2 && s.done ? { ...s, extra: <small className="ppv8-ref">{t.trackingNo ? `Tracking: ${t.trackingNo}` : "Tracking reference not provided"}{t.courier ? ` · ${t.courier}` : ""}</small> } : s));
  return (
    <PpSheet title="Order tracking" onBack={onBack} onClose={onClose} label="Order tracking" z={10005}>
      <div className="ppv8-track-head"><b>#{order.order_number || "—"}</b><small>Placed on {day(order.created_at) || "—"}</small>
        {onRefresh ? <button type="button" className="ppv8-link" onClick={() => { setAsked(true); onRefresh(); }} disabled={refreshing}>{refreshing ? "Refreshing…" : "Refresh status"}</button> : null}</div>
      {asked && notice ? <p className="ppv8-notice" role="status">{notice}</p> : null}
      <ItemCard order={order} item={item} sub={`${orderTotal(order)} · Qty ${item?.quantity || 1}`} />
      {t.cancelled ? <p className="ppv8-notice">This order was cancelled.</p> : <Timeline steps={steps} current={t.current} />}
      {t.split ? <p className="ppv8-muted">This order ships in {t.shipmentCount} parts; the first shipment is shown.</p> : null}
      <p className="ppv8-muted">{t.eta ? `Estimated delivery ${t.eta}` : "Delivery estimate not available yet"}</p>
      {t.trackingUrl ? <a className="ppv8-primary" href={t.trackingUrl} target="_blank" rel="noreferrer">Track on carrier site</a>
        : <button type="button" className="ppv8-primary" disabled aria-disabled="true">Track on carrier site</button>}
      {!t.trackingUrl ? <p className="ppv8-muted ppv8-center">Carrier tracking link not available yet.</p> : null}
      <button type="button" className="ppv8-row" onClick={onHelp}><RowIcon name="help" /><span><b>Having an issue?</b><small>Chat with support</small></span><i aria-hidden="true">›</i></button>
    </PpSheet>
  );
}

/* ---------- Return request (V8__16 "Return request") ---------- */
export const RETURN_REASONS = [["DAMAGED", "Item arrived damaged"], ["WRONG_ITEM", "Wrong item received"], ["NOT_AS_DESCRIBED", "Not as described"], ["SIZE_FIT", "Size or fit issue"], ["CHANGED_MIND", "Changed my mind"], ["OTHER", "Other"]];
export function ReturnRequestV8({ order, returnStatus, items, setItems, reasonCode, setReasonCode, busy, notice, onSubmit, onBack, onClose }) {
  const elig = returnStatus?.eligibility; const eligible = Boolean(elig?.eligible);
  const first = firstItem(order); const selected = Object.values(items || {}).some((x) => x.selected);
  return (
    <PpSheet title="Return request" onBack={onBack} onClose={onClose} label="Return request" z={10100}>
      <ItemCard order={order} item={first} sub={`${first?.unit_price != null ? money(first.unit_price) : orderTotal(order)} · Order #${order.order_number || "—"}`} />
      <h3 className="ppv8-h">Is this eligible?</h3>
      <div className={`ppv8-elig ${eligible ? "is-ok" : "is-no"}`}>
        <i aria-hidden="true">{eligible ? "✓" : "!"}</i>
        <span><b>{!returnStatus ? "Checking eligibility…" : eligible ? "Eligible for return" : "Not eligible for return"}</b>
          <small>{eligible ? (elig.eligible_items || []).map((x) => `${x.product_name}: up to ${x.remaining_quantity}${x.window_days ? ` · within ${x.window_days} days of delivery` : ""}`).join(" · ") : (elig?.reasons || []).map(human).join(" · ")}</small></span>
      </div>
      {eligible ? (
        <div className="ppv8-return-items">
          {Object.entries(items || {}).map(([id, x]) => (
            <label key={id} className={`ppv8-option${x.selected ? " is-selected" : ""}`}>
              <input type="checkbox" checked={x.selected} onChange={(e) => setItems((p) => ({ ...p, [id]: { ...p[id], selected: e.target.checked } }))} />
              <span><b>{x.name}</b><small>Returnable: {x.max}</small></span>
              <input type="number" min={1} max={x.max} value={x.quantity} aria-label={`Quantity to return for ${x.name}`} onChange={(e) => setItems((p) => ({ ...p, [id]: { ...p[id], quantity: Math.max(1, Math.min(x.max, Number(e.target.value) || 1)) } }))} />
            </label>
          ))}
        </div>
      ) : null}
      <label className="ppv8-field"><span>Reason for return <em aria-hidden="true">*</em></span>
        <select value={reasonCode} onChange={(e) => setReasonCode(e.target.value)} disabled={!eligible}>{RETURN_REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </label>
      <div className="ppv8-unavailable"><b>Add photos (optional)</b><small>Photo evidence upload isn’t supported yet.</small></div>
      <h3 className="ppv8-h">How would you like to return it?</h3>
      <div className="ppv8-options" role="radiogroup" aria-label="Return method">
        {[["Pickup", "Not available yet."], ["Drop-off", "Not available yet."]].map(([t, s]) => <div key={t} className="ppv8-option is-disabled" aria-disabled="true"><i className="ppv8-radio" aria-hidden="true" /><span><b>{t}</b><small>{s}</small></span></div>)}
      </div>
      <p className="ppv8-muted">The seller confirms how the item comes back after reviewing your request.</p>
      {notice ? <p className="ppv8-notice" role="status">{notice}</p> : null}
      <button type="button" className="ppv8-primary" disabled={!eligible || !selected || busy} onClick={onSubmit}>{busy ? "Submitting…" : "Submit return request"}</button>
    </PpSheet>
  );
}

/* ---------- Refund tracking (V8__16 "Refund tracking") ---------- */
export function refundModel(returnStatus) {
  const r = returnStatus?.returns?.[0] || null; const tl = returnStatus?.timeline || [];
  const at = (type) => tl.find((x) => x.type === type)?.at || null;
  const rs = String(r?.status || "").toUpperCase(); const refund = String(r?.refund_status || "").toLowerCase();
  const qcPassed = (r?.items || []).some((x) => String(x.qc_status || "").toUpperCase() === "PASSED") || Boolean(at("QC_PASSED"));
  const failed = (returnStatus?.recovery?.retry_items || []).length > 0 || ["failed", "rejected"].includes(refund);
  const rejected = ["REJECTED", "CANCELLED"].includes(rs) || Boolean(at("QC_REJECTED"));
  const processing = Boolean(at("REFUND_REQUESTED")) || ["requested", "processing", "initiated"].includes(refund);
  const completed = Boolean(at("REFUND_PROCESSED")) || ["processed", "completed", "refunded", "succeeded"].includes(refund);
  const steps = [
    { label: "Return requested", done: Boolean(r), at: at("RETURN_REQUESTED") || r?.created_at || null },
    { label: rejected ? "Not approved" : "Approved", done: qcPassed || rejected, at: at("QC_PASSED") || at("QC_REJECTED") },
    { label: "Processing refund", done: processing || completed, at: at("REFUND_REQUESTED") },
    { label: "Completed", done: completed, at: at("REFUND_PROCESSED") },
    { label: "Failed", done: failed, at: null, note: failed ? "HOWDI can retry this refund." : "Only if there's a problem", failed: true },
  ];
  // The last two rows are alternative outcomes (V8__16): progress is measured over the first four.
  const open = steps.slice(0, 4).findIndex((s) => !s.done);
  const current = completed || failed ? steps.length : open;
  const amount = (r?.items || []).reduce((s, x) => s + Number(x.refund_amount || 0), 0);
  return { r, steps, current: current === -1 ? 4 : current, failed, completed, rejected, amount, refundStatus: refund };
}
export function RefundTrackingV8({ order, returnStatus, onBack, onClose, onRetry, busy }) {
  const m = refundModel(returnStatus); const item = firstItem(order);
  return (
    <PpSheet title="Refund tracking" onBack={onBack} onClose={onClose} label="Refund tracking" z={10100}>
      <ItemCard order={order} item={item} sub={`#${order.order_number || "—"}${m.amount ? ` · Refund ${money(m.amount)}` : ""}`} />
      {!m.r ? <p className="ppv8-notice">No return has been requested for this order.</p> : <Timeline steps={m.steps} current={m.current} />}
      <div className="ppv8-unavailable is-info"><b>Refund destination</b>
        <small>{m.completed ? "Refund recorded as completed by HOWDI." : "Refund processing is not yet connected to a payment provider. HOWDI records the refund status here; nothing has been paid out yet."}{order.payment_method === "COD" ? " This was a Cash on Delivery order." : ""}</small></div>
      {m.failed && onRetry ? <button type="button" className="ppv8-outline" disabled={busy} onClick={onRetry}>Retry refund</button> : null}
      <h3 className="ppv8-h">Write a review (optional)</h3>
      <div className="ppv8-unavailable"><b>Reviews aren’t available yet</b><small>Product reviews open once HOWDI supports verified-purchase reviews.</small></div>
    </PpSheet>
  );
}
