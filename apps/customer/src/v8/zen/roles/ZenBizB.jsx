// Business OS screens BZ07–BZ12. Real data derived from /api/vendor/orders + /api/vendor/products; sections with no backend are labelled previews.
import { useEffect, useMemo, useState } from "react";
import { S, useLoad, useVendorOrders, useVendorProducts, useVendorOrderReport, VendorGate, Loading, ErrorBox, Empty, PreviewTag, ZPreviewBanner, PREVIEW_MSG, orderStage, firstName, dShort, rupee, RI } from "./rolesShared.jsx";
import { ZI, ZCard, ZList, ZRow, ZBtn, ZNote, ZSeg, ZStat, ZPill, ZBar, ZAvatar, ZSheet, ZSteps, ZField, ZInput, ZSection, ZToggle } from "../ZenKit.jsx";

import { moduleSessionReady } from "../sessionRequest.mjs";
import { commerceHandle } from "../shop/commerceHandoffs.mjs";
import CommerceMessageSheet from "../shop/CommerceMessageSheet.jsx";

export const userName = (ctx) => ctx.user?.name || ctx.user?.full_name || ctx.user?.fullName || "You";
const live = (o) => orderStage(o) !== "cancelled";
const within = (o, days) => Date.now() - new Date(o.createdAt).getTime() <= days * 864e5;

// ---- BZ07 Domain (preview) ------------------------------------------------------------------------------------------------
export function BZ07({ go, back, say, ctx }) {
  const [dom, setDom] = useState("");
  return <S id="BZ07" title="Domain" onBack={back}><VendorGate ctx={ctx} go={go}>{(v) => <>
    <ZPreviewBanner>Custom domains aren't connected yet. This shows how setup will work.</ZPreviewBanner>
    <ZCard><div className="minirow"><span className="zk-ric tile" style={{ width: 52, height: 52 }}>{ZI.globe}</span><span className="zk-rt"><b>{v.businessName}</b><small>Your HOWDI store address will appear here</small></span><PreviewTag /></div></ZCard>
    <ZCard><div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div><h2 className="sub-h" style={{ fontSize: 20 }}>Use your own domain</h2><p className="muted" style={{ marginTop: 4, fontSize: 14 }}>Your HOWDI address keeps working too.</p></div>
      <ZField label="Domain"><ZInput value={dom} onChange={(e) => setDom(e.target.value)} placeholder="yourshop.in" /></ZField>
      <ol className="zk-tl">
        <li><i /><span><b>Add DNS record</b><small>At your domain provider</small></span></li>
        <li><i /><span><b>Wait for check</b><small>Changes can take a few hours to show up.</small></span></li>
        <li><i /><span><b style={{ color: "var(--z-muted)" }}>Live</b></span></li>
      </ol>
      <ZNote kind="lock">SSL (https) is set up automatically once your domain is verified.</ZNote>
    </div></ZCard>
    <div className="pair"><ZBtn kind="sec" icon={ZI.doc} style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)" }} onClick={async()=>{const handle=commerceHandle(ctx.user?.public_username);if(!handle)return say("A public @username is required for your store link.");try{await navigator.clipboard.writeText(`@${handle}`);say("Public store handle copied.");}catch{say("Your browser could not copy the store link.");}}}>Copy store handle</ZBtn><ZBtn onClick={back}>Done</ZBtn></div>
  </>}</VendorGate></S>;
}

// ---- BZ08 Offers ---------------------------------------------------------------------------------------------------------
export function BZ08({ go, back, say, ctx }) {
  return <S id="BZ08" title="Offers & promotions" onBack={back}><VendorGate ctx={ctx} go={go}>{() => <Offers go={go} say={say} ctx={ctx} />}</VendorGate></S>;
}
function Offers({ go, say, ctx }) {
  const pr = useVendorProducts(ctx); const [editor,setEditor] = useState(null), [notice,setNotice] = useState(""); const on = (pr.data || []).filter((p) => p.vendorOfferEnabled);
  const tiles = [[RI.tag, "Discount", "% or ₹ off"], [ZI.cart, "Bundle", "Buy together & save"], [RI.truck, "Free delivery", "Above an order value"], [ZI.card, "Coupon code", "Create a code"]];
  return <>
    <div className="zk-sec-h"><h2 style={{ fontSize: 20, fontWeight: 800 }}>Active offers</h2><small className="muted">{on.length} running</small></div>
    {pr.loading ? <Loading /> : pr.err ? <ErrorBox msg={pr.err} onRetry={pr.reload} /> : on.length === 0 ? <Empty title="No offers running" sub="Create an offer below to bring shoppers back." />
      : <ZList>{on.map((p) => <ZRow key={p.id} icon={RI.pct} title={p.name} sub={`${p.vendorOfferValue ?? ""}${p.vendorOfferType === "percentage" ? "% off" : " off"}${p.vendorOfferEnd ? ` · ends ${dShort(p.vendorOfferEnd)}` : ""}`} right={<span className="chipbtn">Edit</span>} onClick={() => setEditor(p)} />)}</ZList>}
    <h2 style={{ fontSize: 20, fontWeight: 800 }}>Create an offer</h2>
    <div className="tilegrid">{tiles.map(([ic, t, s]) => <ZCard key={t} onClick={() => t === "Discount" ? setEditor({}) : setNotice(`${t} needs a dedicated pricing contract. Product percentage and flat discounts are available now; other options are not created by this screen.`)}><span className="ic">{ic}</span><b>{t}</b><small>{s}</small></ZCard>)}</div>{notice && <ZNote>{notice}</ZNote>}
    <ZList><ZRow icon={ZI.share} title="Boost your store" sub="Open your store promotion review" chev onClick={() => ctx.openZen?.("spark","B08",{kind:"store",target:{type:"store",public_username:commerceHandle(ctx.user?.public_username)},source:"seller"})} /></ZList>
    {editor && <OfferEditor ctx={ctx} products={pr.data || []} initial={editor} onClose={() => setEditor(null)} onSaved={() => {setEditor(null);pr.reload();setNotice("Product offer saved. Checkout still uses server-authoritative prices and the configured order mode.");}}/>}
  </>;
}

function OfferEditor({ctx,products,initial,onClose,onSaved}) {
  const [id,setId]=useState(String(initial.id || products[0]?.id || ""));
  const product=products.find(p=>String(p.id)===id);
  const initialForm=p=>({enabled:p?.vendorOfferEnabled!==false,type:p?.vendorOfferType || "percentage",value:p?.vendorOfferValue == null?"":String(p.vendorOfferValue),start:p?.vendorOfferStart?String(p.vendorOfferStart).slice(0,10):"",end:p?.vendorOfferEnd?String(p.vendorOfferEnd).slice(0,10):"",stock:p?.offerStock == null?"":String(p.offerStock)});
  const [form,setForm]=useState(initialForm(product)),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const set=(key,value)=>setForm(f=>({...f,[key]:value}));
  const save=async()=>{
    if(busy || !product)return;
    const value=Number(form.value),stock=form.stock===""?null:Number(form.stock);
    if(form.enabled && (!Number.isFinite(value) || value<=0 || (form.type==="percentage" && value>100) || (form.type==="flat" && value>Number(product.price))))return setError("Enter a positive discount no greater than the product price or 100%.");
    if(stock!==null && (!Number.isSafeInteger(stock) || stock<0))return setError("Offer stock must be a whole non-negative quantity.");
    if(form.start && form.end && form.end<form.start)return setError("The end date must follow the start date.");
    setBusy(true);setError("");
    try{const d=await ctx.api(`/api/vendor/products/${encodeURIComponent(id)}`,{method:"PUT",body:{vendorOfferEnabled:form.enabled,vendorOfferType:form.type,vendorOfferValue:form.enabled?value:null,vendorOfferStart:form.start || null,vendorOfferEnd:form.end || null,offerStock:stock}});if(!d.product)throw Error("The saved offer was not confirmed.");onSaved();}
    catch(e){setError(e.message || "The offer could not be saved.");}finally{setBusy(false);}
  };
  return <ZSheet title="Product discount" onClose={busy?()=>{}:onClose}>{!products.length?<Empty title="Add a product first" sub="An offer must belong to one of your existing products."/>:<>
    <ZField label="Product"><select className="zk-input" value={id} disabled={busy} onChange={e=>{setId(e.target.value);setForm(initialForm(products.find(p=>String(p.id)===e.target.value)));setError("");}}>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></ZField>
    <ZToggle label="Offer enabled" on={form.enabled} onChange={v=>!busy&&set("enabled",v)}/>
    <ZField label="Discount type"><select className="zk-input" value={form.type} disabled={busy} onChange={e=>set("type",e.target.value)}><option value="percentage">Percentage off</option><option value="flat">Rupees off</option></select></ZField>
    <ZField label={form.type==="percentage"?"Discount %":"Discount ₹"}><ZInput inputMode="decimal" value={form.value} disabled={busy} onChange={e=>set("value",e.target.value)}/></ZField>
    <div className="pair"><ZField label="Starts (optional)"><ZInput type="date" value={form.start} disabled={busy} onChange={e=>set("start",e.target.value)}/></ZField><ZField label="Ends (optional)"><ZInput type="date" value={form.end} disabled={busy} onChange={e=>set("end",e.target.value)}/></ZField></div>
    <ZField label="Offer stock (optional)"><ZInput inputMode="numeric" value={form.stock} disabled={busy} onChange={e=>set("stock",e.target.value)}/></ZField>
    {error&&<ZNote kind="err">{error}</ZNote>}<ZBtn disabled={busy} onClick={save}>{busy?"Saving…":"Save product offer"}</ZBtn>
  </>}</ZSheet>;
}

// ---- BZ09 Customers & reviews ---------------------------------------------------------------------------------------------
export function BZ09({ go, back, say, ctx }) {
  return <S id="BZ09" title="Customers & reviews" onBack={back}><VendorGate ctx={ctx} go={go}>{() => <Customers go={go} say={say} ctx={ctx} />}</VendorGate></S>;
}
function Customers({ go, say, ctx }) {
  const o = useVendorOrders(ctx); const [message,setMessage]=useState(null);
  const cust = useMemo(() => { const m = new Map(); (o.data || []).filter(live).forEach((x) => { const handle = String(x.customerName || "").startsWith("@") ? commerceHandle(x.customerName) : null; const k = handle || `private:${x.id}`; const c = m.get(k) || { name: x.customerName || "Customer", handle, n: 0, last: 0 }; c.n += 1; c.last = Math.max(c.last, +new Date(x.createdAt)); m.set(k, c); }); return [...m.values()].sort((a, b) => b.last - a.last); }, [o.data]);
  return <>
    <div className="zk-sec-h"><h2 style={{ fontSize: 20, fontWeight: 800 }}>Customers</h2><button className="zk-link" onClick={() => go("BZ05")}>See orders</button></div>
    {o.loading ? <Loading /> : o.err ? <ErrorBox msg={o.err} onRetry={o.reload} /> : cust.length === 0 ? <Empty title="No customers yet" sub="People who order from you will show up here." />
      : <ZList>{cust.slice(0, 8).map((c, i) => <ZRow key={i} avatar={initial(c.name)} title={<>{firstName(c.name)}{c.n > 1 && <span className="pillk">Repeat</span>}</>} sub={`${c.n} order${c.n > 1 ? "s" : ""} · last ${dShort(c.last)}`} right={<button className="iconbtn" aria-label={`Message ${firstName(c.name)}`} disabled={!c.handle} onClick={(e) => { e.stopPropagation(); setMessage(c.handle); }}>{ZI.msg}</button>} />)}</ZList>}
    <h2 style={{ fontSize: 20, fontWeight: 800 }}>Reviews</h2>
    <ApprovedReviews ctx={ctx} />
    <ZNote>Message a customer using their published @username. Private or undiscoverable customers remain anonymous; separate anonymous orders are not counted as repeat buyers.</ZNote>{message && <CommerceMessageSheet ctx={ctx} username={message} subject="About your HOWDI Shop order" onClose={()=>setMessage(null)}/>}
  </>;
}
// Only the public approved-review contract is used; pending moderation/replies are not seller APIs.
function ApprovedReviews({ ctx }) {
  const products = useVendorProducts(ctx), [retry, setRetry] = useState(0);
  const [state, setState] = useState({ status: "loading", items: [] });
  useEffect(() => {
    let live = true; const ctl = new AbortController();
    const current = () => live && !ctl.signal.aborted && moduleSessionReady(ctx);
    setState({ status: "loading", items: [] });
    if (!products.loading && !products.err) (async () => {
      try {
        const items = [];
        for (const p of (products.data || []).filter(p => p.status === "published")) {
          if (!current()) return;
          const d = await ctx.api(`/api/shop/products/${encodeURIComponent(p.id)}/reviews`, { signal: ctl.signal });
          if (!current()) return;
          if (!Array.isArray(d?.reviews)) throw new Error("The approved reviews could not be confirmed.");
          items.push(...d.reviews.filter(r => r.status === "APPROVED").map(r => ({ ...r, productName: p.name })));
        }
        if (current()) setState({ status: "ready", items });
      } catch (e) { if (current()) setState({ status: "error", items: [], message: e.message || "Approved reviews are unavailable." }); }
    })();
    return () => { live = false; ctl.abort(); };
  }, [ctx, products.loading, products.err, products.data, retry]);
  if (products.loading) return <Loading label="Loading your products…" />;
  if (products.err) return <ErrorBox msg={products.err} onRetry={products.reload} />;
  if (state.status === "loading") return <Loading label="Loading approved reviews…" />;
  if (state.status === "error") return <ErrorBox msg={state.message} onRetry={() => setRetry(n => n + 1)} />;
  return <>
    <p className="muted">Latest approved reviews on your published products, up to 50 per product. Pending reviews and seller replies are unavailable here.</p>
    {!state.items.length ? <Empty title="No approved reviews to show" sub="Approved reviews on published products will appear here." /> :
      <ZList>{state.items.map(r => <ZRow key={r.code} title={r.productName} sub={<><span>{r.author} · {r.rating}/5</span><br /><span>{r.text}</span></>} />)}</ZList>}
  </>;
}
const initial = (s) => String(s || "?").trim().slice(0, 1).toUpperCase();

// ---- BZ10 Analytics -------------------------------------------------------------------------------------------------------
export function BZ10({ go, back, say, ctx }) {
  return <S id="BZ10" title="Analytics" onBack={back} right={null}><VendorGate ctx={ctx} go={go}>{() => <Analytics ctx={ctx} />}</VendorGate></S>;
}
function Analytics({ ctx }) {
  const [period, setPeriod] = useState("week");
  const report = useVendorOrderReport(ctx, period);
  const d = report.data;
  const fulfillment = Object.entries(d?.orders.fulfilmentCounts || {}).sort((a, b) => b[1] - a[1]);
  return <>
    <ZNote>Read-only owner report. Placed order value is not payment, earnings or settlement. Test mode keeps real payments and money operations disabled.</ZNote>
    <ZSeg items={[["day", "Today"], ["week", "Last 7 days"], ["month", "Last 30 days"]]} value={period} onChange={setPeriod} />
    {report.loading ? <Loading label="Loading the server-confirmed Vendor report…" /> : report.err ? <ErrorBox msg={report.err} onRetry={report.reload} /> : d && <>
      <div className="grid2"><ZStat label="Orders received" value={d.orders.total} /><ZStat label="Provider-confirmed payments" value={d.orders.providerConfirmed} /><ZStat label="Cancelled orders" value={d.orders.cancelled} /><ZStat label="Exceptions" value={d.orders.exceptions} /></div>
      <ZCard><div className="zk-sec-h"><b>Fulfilment status</b><small className="muted">{period === "day" ? "Today" : period === "week" ? "Last 7 days" : "Last 30 days"}</small></div>
        {fulfillment.length ? fulfillment.map(([state, count]) => <ZRow key={state} title={state.replaceAll("_", " ")} right={count} />) : <p className="muted" style={{ marginTop: 8 }}>No fulfilment records in this period.</p>}</ZCard>
      <div className="grid2"><ZStat label="Published products" value={d.inventory.publishedProducts} /><ZStat label="Low stock" value={d.inventory.lowStockProducts} /><ZStat label="Out of stock" value={d.inventory.outOfStockProducts} /><ZStat label="Units in non-cancelled orders" value={d.sales.units} /></div>
      <ZCard><b>Non-settlement financial estimate</b>
        <ZRow title="Placed line total" sub="Not a collected or paid total" right={rupee(d.sales.placedLineTotal)} />
        <ZRow title="Recorded platform commission" right={rupee(d.sales.recordedPlatformCommission)} />
        <ZRow title="Estimated vendor net before provider fees, tax and refunds" sub={d.sales.estimatedNetUnavailableReason || d.sales.providerFeeStatus} right={d.sales.expectedVendorNetBeforeProviderFeesTaxRefunds == null ? "Unavailable" : rupee(d.sales.expectedVendorNetBeforeProviderFeesTaxRefunds)} />
        <ZNote>Provider fees are not deducted unless configured. Settlement status: not a settlement or payment confirmation.</ZNote>
      </ZCard>
      <ZBtn kind="sec" onClick={report.reload}>Refresh report</ZBtn>
    </>}
  </>;
}

// ---- BZ11 Staff (preview) -------------------------------------------------------------------------------------------------
export function BZ11({ go, back, say, ctx }) {
  const roles = [["Owner", "All access, payouts, staff"], ["Manager", "Orders and products, no payouts"], ["Packing", "Orders to pack and ship only"], ["Catalog", "Products, photos, prices"]];
  return <S id="BZ11" title="Staff" onBack={back}><VendorGate ctx={ctx} go={go}>{() => <>
    <ZPreviewBanner>Staff accounts aren't connected yet. Only you have access for now.</ZPreviewBanner>
    <div className="zk-sec-h"><h2 style={{ fontSize: 20, fontWeight: 800 }}>Team</h2><small className="muted">1 member</small></div>
    <ZList><ZRow avatar={userName(ctx).slice(0, 1).toUpperCase()} title={<>{firstName(userName(ctx))} <small style={{ fontWeight: 500, color: "var(--z-muted)" }}>(you)</small></>} sub="Full access, payouts, staff" right={<ZPill className="" kind="">Owner</ZPill>} /></ZList>
    <ZBtn icon={RI.userplus} onClick={() => say("Inviting staff — preview, not connected yet")}>Invite staff</ZBtn>
    <h2 style={{ fontSize: 20, fontWeight: 800 }}>Roles explained</h2>
    <ZCard><div className="roles-tbl">{roles.map(([a, b]) => <div key={a}><b>{a}</b><span>{b}</span></div>)}</div></ZCard>
    <p className="muted">Staff never see customers' phone numbers or your HPay.</p>
  </>}</VendorGate></S>;
}

// ---- BZ12 Seller support ---------------------------------------------------------------------------------------------------
const TOPICS = [[ZI.card, "Payouts", "When and how you get paid", "Payouts to HPay are being set up. Once live, you'll see each payout and its date in Business OS."], [RI.returnI, "Returns", "Approve, refund or replace", "When a buyer asks for a return, you'll review it from Orders. Seller returns aren't connected yet."], [RI.truck, "Delivery", "Pickups, labels, delays", "Courier pickup isn't live yet. For now, drop off or deliver locally and mark orders packed."], [RI.layout, "Store design", "Themes, banner, your domain", "Pick a theme and sections from Store design. Custom domains are coming soon."]];
export function BZ12({ go, back, say, ctx }) {
  const [sheet, setSheet] = useState(null);
  const tickets = useLoad(ctx, ctx.user ? "/api/support/tickets/me" : "", d => d.tickets || [], !!ctx.user);
  return <S id="BZ12" title="Seller support" onBack={back}><VendorGate ctx={ctx} go={go}>{() => <>
    <h2 style={{ fontSize: 20, fontWeight: 800 }}>Help topics</h2>
    <ZList>{TOPICS.map((t) => <ZRow key={t[1]} icon={t[0]} title={t[1]} sub={t[2]} chev onClick={() => setSheet(t)} />)}</ZList>
    <h2 style={{ fontSize: 20, fontWeight: 800 }}>Your tickets</h2>
    <>{tickets.loading?<Loading label="Loading support tickets…"/>:tickets.err?<ErrorBox msg={tickets.err} onRetry={tickets.reload}/>:!tickets.data?.length?<Empty title="No support tickets" sub="Your account support requests appear here."/>:<ZList>{tickets.data.map((t,i)=><ZRow key={t.id || t.ticket_number || i} title={t.subject || t.title || "Support request"} sub={String(t.status || "Open").replace(/_/g," ")} chev onClick={()=>ctx.openAccount?.("support")}/>)}</ZList>}</>
    <ZBtn icon={ZI.msg} onClick={() => ctx.openAccount?.("support")}>Talk to seller support</ZBtn>
    <ZRow className="zk-card" title={<><span className="kick" style={{ display: "block" }}>SELLER ACADEMY</span>Free courses to grow your store</>} chev onClick={() => ctx.openArea?.("learn")} />
    {sheet && <ZSheet title={sheet[1]} sub={sheet[2]} onClose={() => setSheet(null)}><p style={{ fontSize: 14.5, lineHeight: 1.5 }}>{sheet[3]}</p><ZBtn onClick={() => setSheet(null)}>Got it</ZBtn></ZSheet>}
  </>}</VendorGate></S>;
}

// ---- BZD1 Desktop dashboard ----------------------------------------------------------------------------------------------
export function BZD1({ go, back, say, ctx }) {
  const nav = [["Home", ZI.home, null], ["Orders", RI.box, "BZ05"], ["Products", RI.tag, "BZ03"], ["Customers", ZI.users, "BZ09"], ["Offers", RI.pct, "BZ08"], ["Store design", RI.layout, "BZ06"], ["Analytics", RI.chart, "BZ10"], ["Settings", ZI.settings, "x"]];
  return <S id="BZD1" bare className="zr-deskpage" title="Business OS"><VendorGate ctx={ctx} go={go}>{(v) => <Dash v={v} nav={nav} go={go} back={back} say={say} ctx={ctx} />}</VendorGate></S>;
}
function Dash({ v, nav, go, back, say, ctx }) {
  const o = useVendorOrders(ctx); const pr = useVendorProducts(ctx); const report = useVendorOrderReport(ctx, "week"); const [q, setQ] = useState("");
  const all = o.data || []; const r = report.data;
  const newN = all.filter((x) => orderStage(x) === "new").length; const low = (pr.data || []).filter((p) => p.status === "published" && p.stock <= (p.lowStockThreshold || 5)).length;
  const rows = all.filter((x) => !q || `${x.customerName} ${(x.items || []).map((i) => i.name).join(" ")} ${x.orderNumber}`.toLowerCase().includes(q.toLowerCase())).slice(0, 6);
  const stageLbl = { new: "To pack", packing: "Packing", shipped: "Shipped", cancelled: "Cancelled" };
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  return <div className="zr-desk">
    <aside><div className="brand">HOWDI<i>.</i></div><div className="osk">BUSINESS OS</div>
      {nav.map(([l, ic, to]) => <button key={l} className={`nav${!to ? " on" : ""}`} onClick={() => to === "x" ? ctx.openZen?.("shop","BZ13") : to && go(to)}>{ic}{l}{l === "Orders" && newN > 0 && <em>{newN}</em>}</button>)}
      <div className="foot"><span>Your merchant workspace. Connect, Shop and the rest stay in HOWDI.</span><button className="zk-link" onClick={back} style={{ textAlign: "left" }}>‹ Back to HOWDI</button></div></aside>
    <main><div className="top"><span className="sw"><ZAvatar name={v.businessName} size={28} />{v.businessName}</span>
      <input className="zk-input sr" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search orders, products, customers" aria-label="Search orders" />
      <span style={{ flex: 1 }} /><button className="btn" onClick={() => go("BZD2")}>View store</button><button className="btn pri" onClick={() => go("BZ04")}>+ Add product</button></div>
    <div className="body">
      <div className="greet"><div><small>{today}</small><h1>Good morning, {firstName(userName(ctx))}</h1></div><span className="live">Store {String(v.storeStatus || v.status || "—").toLowerCase()}</span></div>
      <div className="kp"><ZStat label="Placed line total · 7 days" value={report.loading ? "…" : report.err ? "Unavailable" : rupee(r?.sales.placedLineTotal)} /><ZStat label="Orders · 7 days" value={report.loading ? "…" : report.err ? "Unavailable" : r?.orders.total} /><ZStat label="Store visits · 7 days" value="—" /><ZStat label="Conversion" value="—" /></div>
      {report.err && <ErrorBox msg={report.err} onRetry={report.reload} />}
      {!report.err && !report.loading && <ZNote>Placed order value is not paid revenue or settlement. Provider costs and vendor net are shown only when the server returns a complete estimate.</ZNote>}
      <div className="cols"><ZCard><div className="zk-sec-h"><h2 style={{ fontSize: 18, fontWeight: 800 }}>Recent orders</h2><button className="zk-link" onClick={() => go("BZ05")}>All orders</button></div>
        {o.loading ? <p className="muted">Loading…</p> : o.err ? <ErrorBox msg={o.err} onRetry={o.reload} /> : rows.length === 0 ? <p className="muted">No orders yet.</p> :
        <><div className="tw"><table><thead><tr><th>Order</th><th>Customer</th><th>Item</th><th className="amt">Amount</th><th>Status</th></tr></thead><tbody>{rows.map((x) => <tr key={x.id}><td><b>#{x.orderNumber}</b></td><td>{firstName(x.customerName)}</td><td>{(x.items || [])[0]?.name}</td><td className="amt">{rupee(x.vendorTotal || x.grandTotal)}</td><td><ZPill kind={orderStage(x) === "new" ? "" : "ok"}>{stageLbl[orderStage(x)]}</ZPill></td></tr>)}</tbody></table></div><small className="swipecue" aria-hidden="true">Swipe to see all columns →</small></>}</ZCard>
        <div className="colr"><ZCard><div className="zk-sec-h"><b>Read-only finance summary</b><button className="zk-link" onClick={() => go("BZ10")}>Analytics</button></div>{report.loading ? <p className="muted">Loading report…</p> : report.err ? <p className="muted">Report unavailable.</p> : <><ZRow title="Placed line total" sub="Not paid revenue" right={rupee(r?.sales.placedLineTotal)} /><ZRow title="Recorded commission" right={rupee(r?.sales.recordedPlatformCommission)} /><ZRow title="Estimated net" right={r?.sales.expectedVendorNetBeforeProviderFeesTaxRefunds == null ? "Unavailable" : rupee(r.sales.expectedVendorNetBeforeProviderFeesTaxRefunds)} /></>}</ZCard>
          <ZCard><b>Tasks</b><ZRow icon={RI.box} title="To pack" right={<b style={{ fontSize: 20 }}>{newN}</b>} onClick={() => go("BZ05")} /><ZRow icon={RI.chart} title="Low stock" right={<b style={{ fontSize: 20 }}>{pr.loading ? "…" : low}</b>} onClick={() => go("BZ03")} /></ZCard>
          <button className="zk-teal" onClick={() => say("Payouts — preview, not connected yet")}><span style={{ flex: 1 }}><small>NEXT PAYOUT</small><b style={{ display: "block" }}>—</b><span>HPay payouts aren't connected yet</span></span></button></div></div>
    </div></main>
  </div>;
}

// ---- BZD2 Storefront (desktop, preview of the buyer view) -----------------------------------------------------------------
export function BZD2({ go, back, say, ctx }) {
  return <S id="BZD2" bare className="zr-deskpage" title="Storefront"><VendorGate ctx={ctx} go={go}>{(v) => <Storefront v={v} go={go} back={back} say={say} ctx={ctx} />}</VendorGate></S>;
}
const SHOP_NAV = ["Shop", "Collections", "Custom orders", "About"];
function Storefront({ v, go, back, say, ctx }) {
  const pr = useVendorProducts(ctx); const items = (pr.data || []).filter((p) => p.status === "published").slice(0, 4);
  const [mnav, setMnav] = useState(false), [navError, setNavError] = useState("");
  const openStore = () => {
    if (!moduleSessionReady(ctx)) return;
    const handle = String(ctx.user?.public_username || "").trim().replace(/^@/, "");
    if (!/^[A-Za-z][A-Za-z0-9_.]{2,29}$/.test(handle)) return setNavError("Your public @username is unavailable. Reopen your profile before viewing the store.");
    setNavError(""); go("SH09", { username: handle.toLowerCase() });
  };
  const ini = String(v.businessName || "S").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return <><div style={{ padding: "0 0 10px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><button className="zk-ib" aria-label="Back" onClick={back}>{ZI.back}</button><ZPreviewBanner>Preview of your storefront as buyers will see it — not published.</ZPreviewBanner><span style={{ flex: 1 }} /><ZBtn kind="sec" full={false} onClick={() => go("BZ06")}>Store presentation</ZBtn><ZBtn full={false} onClick={() => go("WEB003", { storeName: v.businessName })}>Choose website template</ZBtn></div>
    {navError && <ZNote kind="err">{navError}</ZNote>}
    <div className="zr-shop">
      <header><span className="lg">{ini}</span><b className="nm">{v.businessName}</b><nav>{SHOP_NAV.map((l) => <span key={l}>{l}</span>)}</nav><span aria-hidden="true">{ZI.search}</span><span aria-hidden="true">{ZI.bag}</span><button type="button" className="mbtn" aria-expanded={mnav} onClick={() => setMnav((x) => !x)}>Menu {ZI.down}</button></header>
      {mnav && <nav className="mnav" aria-label="Store menu">{SHOP_NAV.map((l) => <button key={l} type="button" onClick={() => { setMnav(false); say(PREVIEW_MSG); }}>{l}</button>)}</nav>}
      <div className="hero"><div><span className="kick">{String(v.category || "Shop").toUpperCase()}</span><h1>{v.businessName}</h1><p>{v.description || (v.city ? `Made in ${v.city}.` : "Welcome to our store.")}</p>
        <div className="rowf"><ZBtn full={false} onClick={openStore}>Shop the collection</ZBtn><ZBtn full={false} kind="sec" style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)" }} onClick={() => say(PREVIEW_MSG)}>Request a custom piece</ZBtn></div></div>
        <div className="cover">[Photo — store cover]</div></div>
      <div className="sec"><div className="h"><h2>Our products</h2><button className="zk-link" onClick={openStore}>View all</button></div>
        {pr.loading ? <p className="muted">Loading…</p> : pr.err ? <ErrorBox msg={pr.err} onRetry={pr.reload} /> : items.length === 0 ? <p className="muted">No published products yet.</p> :
          <div className="pgrid">{items.map((p) => <button type="button" aria-label={`View ${p.name}`} style={{ appearance: "none", background: "transparent", border: 0, padding: 0, color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer" }} onClick={() => { if (moduleSessionReady(ctx)) go("SH03", { id: p.id }); }} key={p.id}><div className="ph">{p.imageUrls?.[0] ? <img src={p.imageUrls[0]} alt="" /> : `[Photo — ${p.name}]`}</div><div className="pn"><span>{p.name}</span><b>{rupee(p.price)}</b></div></button>)}</div>}</div>
      <footer><span>© {v.businessName}{v.city ? ` · ${v.city}` : ""}</span><b>Powered by HOWDI Business OS</b></footer>
    </div></>;
}
