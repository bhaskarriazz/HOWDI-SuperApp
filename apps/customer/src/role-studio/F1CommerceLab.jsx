import { useMemo, useState } from "react";
import { F1_FINANCE_SCENARIO, F1_PRODUCTS, makeSyntheticVendorOrders, rupeesFromPaise, summarizeOrderStatuses } from "./commerceDemo.mjs";

const CURRENCY = value => rupeesFromPaise(value);
const CHECKOUT_STEPS = ["Browse", "Details", "Cart", "Address", "Quote", "Order", "Tracking"];

function Pill({ children, tone = "neutral" }) { return <span className={`f1-pill ${tone}`}>{children}</span>; }
function Metric({ label, value, detail }) { return <article className="f1-metric"><small>{label}</small><b>{value}</b>{detail && <span>{detail}</span>}</article>; }

export default function F1CommerceLab({ onOpenVendorSource }) {
  const [actor, setActor] = useState("customer");
  const [stage, setStage] = useState("browse");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(F1_PRODUCTS[0].id);
  const [quantities, setQuantities] = useState({});
  const [detailQuantity, setDetailQuantity] = useState(1);
  const [inventory, setInventory] = useState(F1_PRODUCTS.map(product => ({ ...product })));
  const [editingProductId, setEditingProductId] = useState("");
  const [productDraft, setProductDraft] = useState(null);
  const [address, setAddress] = useState({ name: "Demo shopper", line: "Fictional test address", city: "Hyderabad", postal: "500001" });
  const [payment, setPayment] = useState("cod_test");
  const [paymentOutcome, setPaymentOutcome] = useState("success");
  const [order, setOrder] = useState(null);
  const [history, setHistory] = useState([]);
  const [message, setMessage] = useState("");

  const filtered = useMemo(() => inventory.filter(item => item.status === "published" && `${item.name} ${item.category} ${item.sku}`.toLowerCase().includes(query.trim().toLowerCase())), [inventory, query]);
  const selected = inventory.find(item => item.id === selectedId) || inventory[0];
  const cartLines = inventory.filter(item => Number(quantities[item.id]) > 0).map(item => ({ ...item, quantity: Number(quantities[item.id]) }));
  const subtotal = cartLines.reduce((sum, item) => sum + item.unitPricePaise * item.quantity, 0);
  const discount = subtotal > 0 ? Math.min(5000, subtotal) : 0;
  const taxableBase = subtotal - discount;
  const shipping = subtotal > 0 ? 4000 : 0;
  const packing = subtotal > 0 ? 1500 : 0;
  const indicative = taxableBase + shipping + packing;
  const orderRows = makeSyntheticVendorOrders();
  const statusCounts = summarizeOrderStatuses(orderRows);
  const inventoryCounts = inventory.reduce((totals, product) => {
    totals.units += product.stock;
    if (product.stock === 0) totals.outOfStock += 1;
    else if (product.stock <= product.lowStockThreshold) totals.lowStock += 1;
    return totals;
  }, { units: 0, lowStock: 0, outOfStock: 0 });
  const currentSteps = ({ browse: 0, details: 1, cart: 2, address: 3, quote: 4, tracking: 6, history: 6 })[stage] ?? 0;
  const canFulfil = Boolean(order && order.paymentStatus !== "SIMULATED_DECLINED" && order.status !== "CANCELLED_TEST");

  const setStock = (id, value) => setInventory(items => items.map(item => item.id === id ? { ...item, stock: Math.max(0, Math.min(9999, Math.trunc(Number(value) || 0))) } : item));
  const setProductStatus = id => setInventory(items => items.map(item => item.id === id ? { ...item, status: item.status === "published" ? "draft" : "published" } : item));
  const reset = () => {
    setActor("customer"); setStage("browse"); setQuery(""); setSelectedId(F1_PRODUCTS[0].id);
    setQuantities({}); setDetailQuantity(1); setInventory(F1_PRODUCTS.map(product => ({ ...product })));
    setEditingProductId(""); setProductDraft(null);
    setAddress({ name: "Demo shopper", line: "Fictional test address", city: "Hyderabad", postal: "500001" });
    setPayment("cod_test"); setPaymentOutcome("success"); setOrder(null); setHistory([]); setMessage("All F1 fixture changes were reset in memory.");
  };

  const startOrder = () => {
    if (!cartLines.length) { setMessage("Add a fictional product before checkout."); setStage("browse"); return; }
    const declined = payment === "test_wallet" && paymentOutcome === "decline";
    const nextOrder = {
      reference: `DEMO-148-${String((history.length + 1)).padStart(3, "0")}`,
      status: declined ? "PAYMENT_DECLINED_TEST" : "PLACED_TEST",
      paymentMethod: payment,
      paymentStatus: payment === "cod_test" ? "UNPAID_TEST_COD" : declined ? "SIMULATED_DECLINED" : "SIMULATED_PAID",
      subtotalPaise: subtotal, discountPaise: discount, shippingPaise: shipping, packingPaise: packing,
      indicativePaise: indicative,
      items: cartLines.map(({ id, sku, name, quantity, unitPricePaise }) => ({ id, sku, name, quantity, unitPricePaise })),
      address: { ...address },
      events: [{ actor: "Customer", label: declined ? "Sandbox test declined — no fulfilment created" : "Local test scenario created — no order sent", at: new Date().toISOString() }],
      confirmation: false,
    };
    setOrder(declined ? null : nextOrder);
    if (declined) {
      setMessage("The simulated test wallet declined. No order or fulfilment scenario was created. Change the test outcome and try again.");
      setStage("quote");
    } else {
      setHistory(items => [nextOrder, ...items]);
      setStage("tracking");
      setMessage("Local-only test scenario created. This is not backend persistence, payment confirmation, or a production order.");
    }
  };

  const appendStatus = (status, label, actorName) => {
    if (!order || !canFulfil) return;
    const event = { actor: actorName, label, at: new Date().toISOString() };
    setOrder(current => ({ ...current, status, events: [...current.events, event] }));
    setHistory(items => items.map(item => item.reference === order.reference ? { ...item, status, events: [...item.events, event] } : item));
    setMessage(`${label} — temporary demo state only; no service or delivery event was sent.`);
  };
  const addProduct = () => {
    const id = `demo-product-new-${Date.now()}`;
    const product = { id, sku: `DEMO-NEW-${inventory.length + 1}`, name: "New fictional draft product", category: "Draft", description: "Created in temporary browser memory.", unitPricePaise: 22000, stock: 0, status: "draft", lowStockThreshold: 5 };
    setInventory(items => [...items, product]);
    setEditingProductId(id);
    setProductDraft(product);
    setMessage("A fictional product draft was added in this page only. No API request or saved product was created.");
  };
  const editProduct = product => { setEditingProductId(product.id); setProductDraft({ ...product }); };
  const saveProductDraft = () => {
    if (!productDraft || !productDraft.name.trim() || !productDraft.category.trim() || productDraft.unitPricePaise < 0) return;
    setInventory(items => items.map(item => item.id === editingProductId ? { ...productDraft, name: productDraft.name.trim(), category: productDraft.category.trim() } : item));
    setEditingProductId(""); setProductDraft(null);
    setMessage("Fictional product edits are active in this page only. Nothing was published or saved to a server.");
  };

  const cancelOrder = () => {
    if (!order || order.status !== "PLACED_TEST") return;
    appendStatus("CANCELLED_TEST", "Customer cancelled before vendor acceptance", "Customer");
  };
  const requestReturn = () => {
    if (!order || !["DELIVERED_TEST", "CUSTOMER_CONFIRMED_TEST"].includes(order.status)) return;
    appendStatus("RETURN_REQUESTED_TEST", "Local return request preview", "Customer");
  };
  const reorder = () => {
    const prior = order || history[0];
    if (!prior) return;
    const nextQty = Object.fromEntries(prior.items.map(item => [item.id, item.quantity]));
    setQuantities(nextQty); setSelectedId(prior.items[0]?.id || F1_PRODUCTS[0].id); setDetailQuantity(prior.items[0]?.quantity || 1); setOrder(null); setStage("cart"); setActor("customer");
    setMessage("Previous synthetic items were copied into this page’s temporary cart. No real order was duplicated.");
  };

  const renderQuote = () => <div className="f1-quote" aria-label="Synthetic checkout amount breakdown">
    <div><span>Fictional item subtotal</span><b>{CURRENCY(subtotal)}</b></div>
    <div><span>Fixture discount</span><b>−{CURRENCY(discount)}</b></div>
    <div><span>Taxable base example</span><b>{CURRENCY(taxableBase)}</b></div>
    <div><span>GST / tax rule</span><b className="unavailable">NOT CONFIGURED</b></div>
    <div><span>Shipping · fixture</span><b>{CURRENCY(shipping)}</b></div>
    <div><span>Packing · fixture</span><b>{CURRENCY(packing)}</b></div>
    <div><span>HOWDI commission</span><b className="unavailable">NOT CONFIGURED</b></div>
    <div><span>Gateway / provider cost</span><b className="unavailable">NOT CONFIGURED</b></div>
    <div className="total"><span>Indicative subtotal before unconfigured tax / fees</span><b>{CURRENCY(indicative)}</b></div>
    <p>This is a fictional test calculation, not a payable quote or seller receivable. No price, tax rate, commission, settlement, payment, or ledger is approved by this example.</p>
  </div>;

  return <section className="f1-commerce" aria-labelledby="f1-title" data-testid="f1-commerce">
    <div className="f1-head">
      <div><p className="ars-kicker">ISSUE #148 · FIRST PLAYABLE SLICE</p><h1 id="f1-title">Shop & Business OS lab</h1><p>Mounted HOWDI Seller screens plus a deterministic, in-memory customer/vendor walkthrough.</p></div>
      <div className="f1-safe-badge"><b>TEST / SYNTHETIC</b><span>No real orders, payment, COD collection, stock reservation, dispatch or ledger.</span></div>
    </div>
    <div className="f1-fact-row" aria-label="Persistence status">
      <Pill tone="source">Native source: BZ02 Business OS</Pill><Pill tone="local">Journey state: browser memory only</Pill><Pill tone="locked">Checkout backend: unavailable here</Pill><Pill tone="locked">MONEY_DISABLED=true</Pill>
    </div>
    <div className="f1-actor-tabs" role="tablist" aria-label="Synthetic order actor">
      {[["customer", "Customer"], ["vendor", "Vendor"], ["delivery", "Delivery partner"]].map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={actor === value} onClick={() => setActor(value)}>{label}</button>)}
      <button type="button" className="f1-reset" onClick={reset}>Reset local scenario</button>
    </div>

    <div className="f1-body">
      <div className="f1-main-panel">
        {actor === "customer" && <>
          <div className="f1-stagebar" aria-label="Customer checkout steps">{CHECKOUT_STEPS.map((label, i) => <span key={label} className={i <= currentSteps ? "active" : ""}>{label}</span>)}</div>
          {stage === "browse" && <>
            <div className="f1-panel-heading"><div><h2>Browse fictional products</h2><p>Search and open a deterministic catalog sample.</p></div><label className="f1-search"><span>Search</span><input aria-label="Search fictional products" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, SKU or category" /></label></div>
            <div className="f1-products">{filtered.map(product => <article key={product.id} className="f1-product"><div className="f1-product-image" aria-hidden="true">{product.name.slice(0, 1)}</div><div><small>{product.category} · {product.sku}</small><h3>{product.name}</h3><p>{product.description}</p><b>{CURRENCY(product.unitPricePaise)}</b></div><button type="button" className="ars-primary" onClick={() => { setSelectedId(product.id); setDetailQuantity(quantities[product.id] || 1); setStage("details"); }}>View details</button></article>)}{filtered.length === 0 && <div className="ars-empty">No fictional product matches this search.</div>}</div>
          </>}
          {stage === "details" && selected && <div className="f1-detail"><button type="button" className="f1-back" onClick={() => setStage("browse")}>← Browse</button><div className="f1-product-image large" aria-hidden="true">{selected.name.slice(0, 1)}</div><small>{selected.category} · {selected.sku}</small><h2>{selected.name}</h2><p>{selected.description}</p><div className="f1-detail-meta"><b>{CURRENCY(selected.unitPricePaise)}</b><span>Fixture stock: {selected.stock} · no inventory reservation</span></div><label className="f1-qty">Quantity<input aria-label="Product quantity" type="number" min="1" max={Math.max(1, selected.stock)} value={detailQuantity} onChange={event => setDetailQuantity(Math.max(1, Math.min(10, Number(event.target.value) || 1)))} /></label><button type="button" className="ars-primary" disabled={selected.stock <= 0} onClick={() => { setQuantities(values => ({ ...values, [selected.id]: detailQuantity })); setStage("cart"); }}>Add to temporary cart</button></div>}
          {stage === "cart" && <div className="f1-step-panel"><div className="f1-panel-heading"><div><h2>Temporary cart</h2><p>Cart entries stay in React memory and reset when this page reloads.</p></div><button type="button" className="f1-back" onClick={() => setStage("browse")}>Continue shopping</button></div>{cartLines.length ? <div className="f1-cart-lines">{cartLines.map(item => <div key={item.id}><span><b>{item.name}</b><small>{CURRENCY(item.unitPricePaise)} each · {item.sku}</small></span><label>Qty<input type="number" min="0" max="10" aria-label={`Quantity for ${item.name}`} value={item.quantity} onChange={event => setQuantities(values => ({ ...values, [item.id]: Math.max(0, Math.min(10, Number(event.target.value) || 0)) }))} /></label><b>{CURRENCY(item.unitPricePaise * item.quantity)}</b></div>)}</div> : <div className="ars-empty">Your temporary cart is empty.</div>}<div className="f1-inline-total"><span>Item subtotal</span><b>{CURRENCY(subtotal)}</b></div><button type="button" className="ars-primary" disabled={!cartLines.length} onClick={() => setStage("address")}>Continue to fictional address</button></div>}
          {stage === "address" && <div className="f1-step-panel"><button type="button" className="f1-back" onClick={() => setStage("cart")}>← Cart</button><h2>Delivery address preview</h2><p>This is a fictional address form. Nothing is stored or sent.</p><div className="f1-address-grid"><label>Name<input value={address.name} onChange={event => setAddress(values => ({ ...values, name: event.target.value }))} /></label><label>Address<input value={address.line} onChange={event => setAddress(values => ({ ...values, line: event.target.value }))} /></label><label>City<input value={address.city} onChange={event => setAddress(values => ({ ...values, city: event.target.value }))} /></label><label>Postal code<input inputMode="numeric" value={address.postal} onChange={event => setAddress(values => ({ ...values, postal: event.target.value.replace(/\D/g, "").slice(0, 6) }))} /></label></div><button type="button" className="ars-primary" disabled={!address.name.trim() || !address.line.trim() || !address.city.trim() || address.postal.length !== 6} onClick={() => setStage("quote")}>Review TEST-MODE quote</button></div>}
          {stage === "quote" && <div className="f1-step-panel"><button type="button" className="f1-back" onClick={() => setStage("address")}>← Address</button><div className="f1-panel-heading"><div><h2>Checkout preview</h2><p>Illustrative calculation only; no payable total is established.</p></div><Pill tone="local">TEST MODE</Pill></div>{renderQuote()}<fieldset className="f1-payment"><legend>Choose a local test outcome</legend><label><input type="radio" name="f1-payment" value="cod_test" checked={payment === "cod_test"} onChange={() => setPayment("cod_test")} /> COD scenario <small>unpaid; no cash collection or dispatch</small></label><label><input type="radio" name="f1-payment" value="test_wallet" checked={payment === "test_wallet"} onChange={() => setPayment("test_wallet")} /> Test wallet scenario <small>local outcome only; no wallet or ledger</small></label>{payment === "test_wallet" && <label>Outcome<select aria-label="Simulated test payment outcome" value={paymentOutcome} onChange={event => setPaymentOutcome(event.target.value)}><option value="success">Simulated success</option><option value="decline">Simulated decline</option></select></label>}</fieldset><button type="button" className="ars-primary" disabled={!cartLines.length} onClick={startOrder}>Run local TEST scenario</button></div>}
          {stage === "tracking" && <div className="f1-step-panel"><div className="f1-panel-heading"><div><h2>Order tracking preview</h2><p>Reference {order?.reference} · local only</p></div><Pill tone="local">{order?.paymentStatus === "UNPAID_TEST_COD" ? "COD TEST · UNPAID" : "TEST PAYMENT · SIMULATED"}</Pill></div><div className="f1-order-summary"><b>{order?.status?.replaceAll("_", " ")}</b><span>{CURRENCY(order?.indicativePaise || 0)} indicative only</span></div><ol className="f1-event-list">{(order?.events || []).map((event, index) => <li key={`${index}-${event.label}`}><b>{event.label}</b><small>{event.actor} · {new Date(event.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small></li>)}</ol><div className="f1-actions">{order?.status === "PLACED_TEST" && <button type="button" className="ars-secondary" onClick={cancelOrder}>Cancel demo before acceptance</button>}{order?.status === "DELIVERED_TEST" && <button type="button" className="ars-secondary" onClick={() => appendStatus("CUSTOMER_CONFIRMED_TEST", "Customer confirmed receipt in the local scenario", "Customer")}>Confirm received · local</button>}{["DELIVERED_TEST", "CUSTOMER_CONFIRMED_TEST"].includes(order?.status) && <button type="button" className="ars-secondary" onClick={requestReturn}>Request return · local</button>}<button type="button" className="ars-secondary" onClick={reorder}>Reorder this fixture</button><button type="button" className="ars-secondary" onClick={() => { setStage("history"); }}>Order history</button></div></div>}
          {stage === "history" && <div className="f1-step-panel"><button type="button" className="f1-back" onClick={() => setStage(order ? "tracking" : "browse")}>← Back</button><h2>Local order history</h2><p>Only in-memory examples from this page are listed.</p>{history.length ? history.map(item => <article key={item.reference} className="f1-history-row"><b>{item.reference}</b><span>{item.status.replaceAll("_", " ")}</span><button type="button" className="ars-secondary" onClick={() => { setOrder(item); setStage("tracking"); }}>Open scenario</button></article>) : <div className="ars-empty">No local scenario has been created.</div>}</div>}
        </>}

        {actor === "vendor" && <>
          <div className="f1-panel-heading"><div><p className="ars-kicker">SYNTHETIC SELLER SUMMARY</p><h2>Fictional Vendor Business OS</h2><p>Counts and amounts below are deterministic examples, not seller records.</p></div><button type="button" className="ars-secondary" onClick={onOpenVendorSource}>Open mounted Business OS · BZ02</button></div>
          <div className="f1-period-grid"><Metric label="Today · order value" value={CURRENCY(F1_FINANCE_SCENARIO.today.orderValuePaise)} detail={`${F1_FINANCE_SCENARIO.today.orderCount} fixture orders`} /><Metric label="Last 7 days" value={CURRENCY(F1_FINANCE_SCENARIO.sevenDays.orderValuePaise)} detail={`${F1_FINANCE_SCENARIO.sevenDays.orderCount} fixture orders`} /><Metric label="Current month" value={CURRENCY(F1_FINANCE_SCENARIO.currentMonth.orderValuePaise)} detail={`${F1_FINANCE_SCENARIO.currentMonth.orderCount} fixture orders`} /></div>
          <div className="f1-status-grid">{Object.entries(statusCounts).filter(([key]) => key !== "exceptions").map(([key, value]) => <Metric key={key} label={key === "outForDelivery" ? "Out for delivery" : key === "returnRequested" ? "Return requested" : key.replace(/[A-Z]/g, letter => ` ${letter.toLowerCase()}`)} value={value} />)}</div>
          <div className="f1-stock-grid"><Metric label="Units in hand" value={inventoryCounts.units} /><Metric label="Low-stock products" value={inventoryCounts.lowStock} /><Metric label="Out-of-stock products" value={inventoryCounts.outOfStock} /></div>
          <div className="f1-finance-card"><div className="f1-panel-heading"><div><h3>Vendor finance · TEST MODE example</h3><p>Amount lines are fictional examples only; no rate or settlement policy is implied.</p></div><Pill tone="local">NOT A LEDGER</Pill></div><div className="f1-finance-grid"><Metric label="Gross item subtotal" value={CURRENCY(F1_FINANCE_SCENARIO.exampleOrder.subtotalPaise)} /><Metric label="Discount" value={`−${CURRENCY(F1_FINANCE_SCENARIO.exampleOrder.discountPaise)}`} /><Metric label="Taxable base example" value={CURRENCY(F1_FINANCE_SCENARIO.exampleOrder.taxableBasePaise)} /><Metric label="Shipping / packing" value={CURRENCY(F1_FINANCE_SCENARIO.exampleOrder.shippingPaise + F1_FINANCE_SCENARIO.exampleOrder.packingPaise)} /><Metric label="GST breakdown" value="NOT CONFIGURED" /><Metric label="Commission" value="NOT CONFIGURED" /><Metric label="Gateway cost" value="NOT CONFIGURED" /><Metric label="Receivable / settlement" value="NOT CONFIGURED" /><Metric label="Indicative before unknowns" value={CURRENCY(F1_FINANCE_SCENARIO.exampleOrder.indicativeBeforeUnconfiguredItemsPaise)} detail="not payable; excludes tax and fee policy" /></div></div>
          <div className="f1-inventory"><div className="f1-panel-heading"><div><h3>Fixture inventory & catalog</h3><p>Edit product details and stock, add a draft, or toggle a local publication state. Refresh resets this demo.</p></div><button type="button" className="ars-secondary" onClick={addProduct}>Add local draft</button></div>{inventory.map(item => <div key={item.id} className="f1-inventory-row"><span><b>{item.name}</b><small>{item.sku} · {item.status.toUpperCase()} · {item.stock <= 0 ? "Out of stock" : item.stock <= item.lowStockThreshold ? "Low stock" : `${item.stock} in hand`}</small></span><label>Stock<input aria-label={`Stock for ${item.name}`} type="number" min="0" value={item.stock} onChange={event => setStock(item.id, event.target.value)} /></label><button type="button" className="ars-secondary" onClick={() => editProduct(item)}>Edit · local</button><button type="button" className="ars-secondary" onClick={() => setProductStatus(item.id)}>{item.status === "published" ? "Set draft · local" : "Publish · local"}</button>{editingProductId === item.id && productDraft && <div className="f1-product-edit"><label>Product name<input aria-label="Local product name" value={productDraft.name} onChange={event => setProductDraft(value => ({ ...value, name: event.target.value }))} /></label><label>Category<input aria-label="Local product category" value={productDraft.category} onChange={event => setProductDraft(value => ({ ...value, category: event.target.value }))} /></label><label>Price · fixture ₹<input aria-label="Local product price in rupees" inputMode="decimal" type="number" min="0" step="0.01" value={(productDraft.unitPricePaise / 100).toFixed(2)} onChange={event => setProductDraft(value => ({ ...value, unitPricePaise: Math.max(0, Math.round((Number(event.target.value) || 0) * 100)) }))} /></label><label>Description<input aria-label="Local product description" value={productDraft.description} onChange={event => setProductDraft(value => ({ ...value, description: event.target.value }))} /></label><div className="f1-actions"><button type="button" className="ars-primary" disabled={!productDraft.name.trim() || !productDraft.category.trim()} onClick={saveProductDraft}>Save edits · local</button><button type="button" className="ars-secondary" onClick={() => { setEditingProductId(""); setProductDraft(null); }}>Cancel edit</button></div></div>}</div>)}</div>
          <div className="f1-orders"><div className="f1-panel-heading"><div><h3>Order inbox · shared test scenario</h3><p>Use the same fictional order while switching Customer, Vendor, and Delivery partner.</p></div><Pill tone={order ? "local" : "neutral"}>{order ? order.reference : "NO ACTIVE SCENARIO"}</Pill></div>{order ? <><div className="f1-order-summary"><b>{order.status.replaceAll("_", " ")}</b><span>{order.items.map(item => `${item.quantity} × ${item.name}`).join(" · ")}</span></div>{canFulfil && <div className="f1-actions">{order.status === "PLACED_TEST" && <button type="button" className="ars-primary" onClick={() => appendStatus("ACCEPTED_TEST", "Vendor accepted in the local scenario", "Vendor")}>Accept · local</button>}{order.status === "ACCEPTED_TEST" && <button type="button" className="ars-primary" onClick={() => appendStatus("PREPARING_TEST", "Vendor started preparation in the local scenario", "Vendor")}>Start preparing · local</button>}{order.status === "PREPARING_TEST" && <button type="button" className="ars-primary" onClick={() => appendStatus("PACKED_TEST", "Package marked packed in the local scenario", "Vendor")}>Mark packed · local</button>}{order.status === "PACKED_TEST" && <p className="f1-inline-block">Carrier integration is not connected. Change actor to Delivery partner to advance only a local scan.</p>}{order.status === "RETURN_REQUESTED_TEST" && <p className="f1-inline-block">Return request is a local preview. No return approval or refund is sent.</p>}</div>}</> : <div className="ars-empty">Create a test-only customer scenario first to see a matching inbox entry.</div>}</div>
          {order?.status === "RETURN_REQUESTED_TEST" && <div className="f1-local-return" role="group" aria-label="Local return review"><b>Return review · TEST MODE</b><span>Local scenario only. No real return eligibility, refund or settlement is asserted.</span><button type="button" className="ars-primary" onClick={() => appendStatus("RETURN_ACCEPTED_TEST", "Vendor accepted the local return request (no refund)", "Vendor")}>Accept return · local</button><button type="button" className="ars-secondary" onClick={() => appendStatus("RETURN_DECLINED_TEST", "Vendor declined the local return request", "Vendor")}>Decline return · local</button></div>}
        </>}

        {actor === "delivery" && <>
          <div className="f1-panel-heading"><div><p className="ars-kicker">DELIVERY PARTNER · PREVIEW</p><h2>Test delivery timeline</h2><p>There is no active dispatch or real carrier connected to this view.</p></div><Pill tone="locked">CARRIER NOT CONNECTED</Pill></div>
          {!order ? <div className="ars-empty">Create a customer scenario and have the vendor pack it first.</div> : <><div className="f1-order-summary"><b>{order.status.replaceAll("_", " ")}</b><span>{order.reference} · no AWB or tracking URL</span></div><ol className="f1-event-list">{order.events.map((event, index) => <li key={`${index}-${event.label}`}><b>{event.label}</b><small>{event.actor}</small></li>)}</ol><div className="f1-actions">{order.status === "PACKED_TEST" && <button type="button" className="ars-primary" onClick={() => appendStatus("OUT_FOR_DELIVERY_TEST", "Synthetic out-for-delivery scan (no dispatch)", "Delivery preview")}>Add local out-for-delivery scan</button>}{order.status === "OUT_FOR_DELIVERY_TEST" && <button type="button" className="ars-primary" onClick={() => appendStatus("DELIVERED_TEST", "Synthetic delivered scan (no dispatch)", "Delivery preview")}>Add local delivered scan</button>}{!(["PACKED_TEST", "OUT_FOR_DELIVERY_TEST"].includes(order.status)) && <p className="f1-inline-block">The next local step appears after the Vendor actor advances the scenario.</p>}</div></>}
        </>}
      </div>

      <aside className="f1-side-panel"><h2>What works here</h2><ul><li>Existing BZ02 is mounted with deterministic GET-only read fixtures.</li><li>Customer browse, details, cart, address, quote, local payment outcome, history, cancel / return request, and reorder are clickable React interactions.</li><li>Vendor inventory edits, draft/publish state, order lifecycle, and delivery scan steps share one in-memory example.</li><li>All scenario state disappears on reload; none of it is saved to an account or backend.</li></ul><h3>Real source contracts found</h3><code>GET /api/vendor/me</code><code>GET /api/vendor/orders</code><code>GET /api/vendor/products</code><code>GET /api/shop/catalogue/products</code><code>POST /api/v8/sandbox/checkout/orders</code><p className="f1-side-note">Existing opt-in sandbox checkout implementation: <code>ShopSandboxCheckout.jsx</code> and <code>backend/sandbox-checkout.cjs</code>. It requires an authenticated account, preview-only database gate and provisioned schema. No backend is available in this workspace, so this Studio does not call it or claim that a test order was persisted.</p><h3>Exact gaps</h3><ul><li>Current Seller source screens reject writes in this isolated view. Product CRUD and fulfillment mutation require authorized vendor API verification.</li><li>Test checkout persistence, payment provider verification, address readback, order tracking and returns require the accepted sandbox/API service.</li><li>Carrier tracking, GST configuration, commission, provider cost and seller receivable policy are unavailable or unconfigured.</li></ul></aside>
    </div>
    {message && <div className="f1-toast" role="status">{message}</div>}
  </section>;
}
