// Business OS screens BZ07–BZ12. Real data derived from /api/vendor/orders + /api/vendor/products; sections with no backend are labelled previews.
import { useEffect, useMemo, useState } from "react";
import { S, useLoad, useVendorOrders, useVendorProducts, VendorGate, Loading, ErrorBox, Empty, PreviewTag, ZPreviewBanner, PREVIEW_MSG, orderStage, firstName, dShort, rupee, RI } from "./rolesShared.jsx";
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
  const o = useVendorOrders(ctx); const [r, setR] = useState("7");
  const d = useMemo(() => {
    const days = Number(r); const list = (o.data || []).filter((x) => live(x) && within(x, days));
    const rev = list.reduce((a, x) => a + Number(x.vendorTotal || x.grandTotal || 0), 0);
    const buckets = days === 7 ? 7 : 4; const span = days / buckets; const vals = Array(buckets).fill(0); const labels = [];
    list.forEach((x) => { const age = (Date.now() - new Date(x.createdAt)) / 864e5; const idx = buckets - 1 - Math.min(buckets - 1, Math.floor(age / span)); vals[idx] += 1; });
    for (let i = 0; i < buckets; i++) { if (days === 7) labels.push(new Date(Date.now() - (6 - i) * 864e5).toLocaleDateString("en-IN", { weekday: "short" })); else labels.push(`Wk ${i + 1}`); }
    const tp = new Map(); list.forEach((x) => (x.items || []).forEach((i) => { const t = tp.get(i.name) || { n: 0, amt: 0 }; t.n += Number(i.qty || 1); t.amt += Number(i.lineTotal || 0); tp.set(i.name, t); }));
    return { count: list.length, rev, vals, labels, top: [...tp.entries()].sort((a, b) => b[1].amt - a[1].amt).slice(0, 3) };
  }, [o.data, r]);
  const range = r === "7" ? `${dShort(Date.now() - 6 * 864e5)} – ${dShort(Date.now())}` : `${dShort(Date.now() - 29 * 864e5)} – ${dShort(Date.now())}`;
  return <>
    <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: -4 }}>{["7", "30"].map((k) => <button key={k} className={`chipbtn`} aria-pressed={r === k} onClick={() => setR(k)} style={r === k ? { background: "var(--z-cobalt)", color: "#fff", borderColor: "var(--z-cobalt)", borderRadius: 999 } : { borderRadius: 999 }}>{k}d</button>)}</div>
    {o.loading ? <Loading /> : o.err ? <ErrorBox msg={o.err} onRetry={o.reload} /> : <>
      <div className="grid2"><ZStat label="Visits" value="—" /><ZStat label="Orders" value={d.count} /><ZStat label="Conversion" value="—" /><ZStat label="Order value" value={rupee(d.rev)} /></div>
      <p className="muted">Order value is not a settlement or paid-revenue total. Visits and conversion aren't tracked yet.</p>
      <ZCard><div className="zk-sec-h"><b>{r === "7" ? "Orders per day" : "Orders per week"}</b><small className="muted">{range}</small></div>
        {d.count === 0 ? <p className="muted" style={{ marginTop: 10 }}>No orders in this period.</p> : <div style={{ marginTop: 10 }}><ZBar values={d.vals} labels={d.labels} />
        <div className="zk-bars" style={{ height: "auto", marginTop: 4 }} aria-hidden="true">{d.vals.map((v, i) => <small key={i} style={{ flex: 1, textAlign: "center", fontSize: 12, fontWeight: 700 }}>{v}</small>)}</div></div>}</ZCard>
      <ZCard><b>Top products</b>{d.top.length === 0 ? <p className="muted" style={{ marginTop: 8 }}>Nothing sold in this period.</p> : d.top.map(([n, t]) => <div key={n} className="zk-row" style={{ padding: "12px 0" }}><span className="zk-rt"><b>{n} <small style={{ fontWeight: 500 }}>· {t.n} sold</small></b></span><b>{rupee(t.amt)}</b></div>)}</ZCard>
      <ZCard><b>Where visitors come from</b><p className="muted" style={{ marginTop: 8 }}>Visitor sources aren't tracked yet.</p></ZCard></>}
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
  const o = useVendorOrders(ctx); const pr = useVendorProducts(ctx); const [q, setQ] = useState("");
  const all = o.data || []; const wk = all.filter((x) => live(x) && within(x, 7)); const sales = wk.reduce((a, x) => a + Number(x.vendorTotal || x.grandTotal || 0), 0);
  const newN = all.filter((x) => orderStage(x) === "new").length; const low = (pr.data || []).filter((p) => p.status === "published" && p.stock <= (p.lowStockThreshold || 5)).length;
  const bars = Array.from({ length: 7 }, (_, i) => wk.filter((x) => Math.floor((Date.now() - new Date(x.createdAt)) / 864e5) === 6 - i).length);
  const labels = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 864e5).toLocaleDateString("en-IN", { weekday: "narrow" }));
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
      <div className="kp"><ZStat label="Order value · 7 days" value={rupee(sales)} /><ZStat label="Orders · 7 days" value={wk.length} /><ZStat label="Store visits · 7 days" value="—" /><ZStat label="Conversion" value="—" /></div>
      <div className="cols"><ZCard><div className="zk-sec-h"><h2 style={{ fontSize: 18, fontWeight: 800 }}>Recent orders</h2><button className="zk-link" onClick={() => go("BZ05")}>All orders</button></div>
        {o.loading ? <p className="muted">Loading…</p> : o.err ? <ErrorBox msg={o.err} onRetry={o.reload} /> : rows.length === 0 ? <p className="muted">No orders yet.</p> :
        <><div className="tw"><table><thead><tr><th>Order</th><th>Customer</th><th>Item</th><th className="amt">Amount</th><th>Status</th></tr></thead><tbody>{rows.map((x) => <tr key={x.id}><td><b>#{x.orderNumber}</b></td><td>{firstName(x.customerName)}</td><td>{(x.items || [])[0]?.name}</td><td className="amt">{rupee(x.vendorTotal || x.grandTotal)}</td><td><ZPill kind={orderStage(x) === "new" ? "" : "ok"}>{stageLbl[orderStage(x)]}</ZPill></td></tr>)}</tbody></table></div><small className="swipecue" aria-hidden="true">Swipe to see all columns →</small></>}</ZCard>
        <div className="colr"><ZCard><div className="zk-sec-h"><b>Sales this week</b><button className="zk-link" onClick={() => go("BZ10")}>Analytics</button></div><div style={{ marginTop: 8 }}><ZBar values={bars} labels={labels} /></div></ZCard>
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
  return <><div style={{ padding: "0 0 10px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><button className="zk-ib" aria-label="Back" onClick={back}>{ZI.back}</button><ZPreviewBanner>Preview of your storefront as buyers will see it — not published.</ZPreviewBanner></div>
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
