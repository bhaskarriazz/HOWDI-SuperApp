// HOWDI V8 Vendor workspace — "My store" (proof HOWDI_V8_ROLES_VENDOR_screens.pdf p.7 "Vendor workspace — add and publish a
// product" + p.5 orders card: store header card with "● Store online", stat tiles Live in Shop / Drafts / Out of stock / Orders,
// "+ Add product", Products rows (name · ₹price · MRP · stock · "● Live in Shop", Edit / Unpublish), Orders card with tabs
// New / To ship / Done and actions Accept order → Mark packed → Ship → Delivered. LOCAL-E2E-01: every number comes from the
// real local backend (/api/vendor/me, /api/vendor/products, /api/vendor/orders) — no sample data, no mock success.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { V8Icon, V8State } from "../V8Shell";
import { useV8Ui } from "../V8System";
import { Sheet, Skel, Tabs, useApi } from "../connect/common";
import { inr } from "../connect/HPayUtilities";
import "./vendor-store.css";

import {withCustomerScope,useCustomerApi} from '../connect/CustomerScope.jsx';
import HowdiImageAdapter from '../../components/HowdiImageAdapter.jsx';

const EMPTY_FORM = { id: null, name: "", price: "", mrp: "", stock: "", description: "", sku: "", imageUrls: [] };
const ORDER_TABS = [{ value: "new", label: "New" }, { value: "ship", label: "To ship" }, { value: "done", label: "Done" }];
const NEXT_ACTION = { NEW: ["ACCEPTED", "Accept order"], ACCEPTED: ["PACKED", "Mark packed"], PACKED: ["SHIPPED", "Ship"], SHIPPED: ["DELIVERED", "Delivered"] };
const STEPS = ["Placed", "Accepted", "Packed", "Shipped", "Delivered"];
const STEP_INDEX = { NEW: 0, PLACED: 0, ACCEPTED: 1, CONFIRMED: 1, PACKED: 2, SHIPPED: 3, DELIVERED: 4 };

function itemState(o) { // vendor-side state of this vendor's lines in the order (the order's own status is derived by the server)
  const st = (o.items || []).map((i) => String(i.status || "NEW").toUpperCase());
  if (String(o.status).toUpperCase() === "CANCELLED" || st.every((s) => s === "CANCELLED")) return "CANCELLED";
  const order = ["NEW", "ACCEPTED", "PACKED", "SHIPPED", "DELIVERED"];
  return order.find((s) => st.includes(s)) || "NEW";
}
function tabOf(state) { return state === "NEW" ? "new" : ["DELIVERED", "CANCELLED"].includes(state) ? "done" : "ship"; }
function skuFrom(name) { return `${String(name).toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "ITEM"}-${Date.now().toString(36).toUpperCase().slice(-4)}`; }

function VendorStore({ sessionScope, apiBase, getAuthHeaders, user, onApply, onOpenShop }) {
  const legacy = useApi(apiBase, getAuthHeaders);
  const request = useCustomerApi(sessionScope,(path,opts)=>legacy(opts.method||'GET',path,opts.body,{signal:opts.signal}));
  const api = useCallback(async(method,path,body,opts={})=>{try{return await request(path,{...opts,method,body})}catch(e){return{ok:false,aborted:e.code==='SESSION_CHANGED'||e.name==='AbortError',status:e.status||0,json:{message:e.message}}}},[request]); const ui = useV8Ui();
  const [me, setMe] = useState({ status: "loading" });
  const [products, setProducts] = useState({ status: "loading", items: [] });
  const [orders, setOrders] = useState({ status: "loading", items: [] });
  const [tab, setTab] = useState("new");
  const [form, setForm] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [editing,setEditing]=useState(null),[uploading,setUploading]=useState(false);
  const photoInput=useRef(null),photoEpoch=useRef(0),photoAbort=useRef(null);
  useEffect(()=>()=>photoAbort.current?.abort(),[]);
  const cancelPhoto=()=>{photoEpoch.current++;photoAbort.current?.abort();setEditing(null);setUploading(false)};
  const closeForm=()=>{cancelPhoto();setForm(null)};
  const uploadPhoto=async image=>{
    if(!sessionScope.isCurrent()||uploading)return;
    const epoch=photoEpoch.current,controller=new AbortController();photoAbort.current=controller;setUploading(true);setErr('');
    try{const r=await api('POST','/api/vendor/product-media',{file:{name:image.name,dataUrl:image.data}},{signal:controller.signal});
      if(!sessionScope.isCurrent()||controller.signal.aborted||epoch!==photoEpoch.current)return;
      if(!r.ok)throw Error(r.json.message||'Could not upload this image. Try again.');
      const url=r.json.url;if(typeof url!=='string'||!/^https?:\/\//i.test(url)||url.length>2000)throw Error('The upload did not return a usable image.');
      setForm(f=>f?{...f,imageUrls:[...(f.imageUrls||[]),url].slice(0,12)}:f);setEditing(null);
    }catch(e){if(sessionScope.isCurrent()&&!controller.signal.aborted&&epoch===photoEpoch.current){throw e}}
    finally{if(epoch===photoEpoch.current)setUploading(false)}
  };
  const [orderBusy, setOrderBusy] = useState("");

  const loadMe = useCallback(async () => {
    if (!user) { setMe({ status: "guest" }); return; }
    const r = await api("GET", "/api/vendor/me");
    if(r.aborted||!sessionScope.isCurrent())return;
    setMe(r.ok ? { status: "ready", vendor: r.json.vendor || r.json } : r.status === 403 ? { status: "none" } : { status: "error", message: r.json.message });
  }, [api, user]);
  const loadProducts = useCallback(async () => { const r = await api("GET", "/api/vendor/products"); if(r.aborted||!sessionScope.isCurrent())return;setProducts(r.ok ? { status: "ready", items: r.json.products || [] } : { status: "error", items: [], message: r.json.message }); }, [api]);
  const loadOrders = useCallback(async () => { const r = await api("GET", "/api/vendor/orders"); if(r.aborted||!sessionScope.isCurrent())return;setOrders(r.ok ? { status: "ready", items: r.json.orders || [] } : { status: "error", items: [], message: r.json.message }); }, [api]);
  useEffect(() => { loadMe(); }, [loadMe]);
  useEffect(() => { if (me.status !== "ready") return; loadProducts(); loadOrders(); const id = window.setInterval(loadOrders, 8000); return () => window.clearInterval(id); }, [me.status, loadProducts, loadOrders]);

  const stats = useMemo(() => {
    const p = products.items; const live = p.filter((x) => x.status === "published" && !x.archivedAt);
    return { live: live.length, drafts: p.filter((x) => x.status === "draft" && !x.archivedAt).length, out: live.filter((x) => Number(x.stock) <= 0).length, orders: orders.items.filter((o) => itemState(o) === "NEW").length };
  }, [products.items, orders.items]);
  const visibleOrders = useMemo(() => orders.items.filter((o) => tabOf(itemState(o)) === tab), [orders.items, tab]);

  if (me.status === "loading") return <div className="v8vs"><Skel h={120} r={16} /><Skel h={80} r={16} /></div>;
  if (me.status === "guest") return <div className="v8vs"><V8State icon="store" title="Sign in to open your store" message="Your vendor workspace is tied to your HOWDI account." /></div>;
  if (me.status === "none") return <div className="v8vs"><V8State icon="store" title="You don’t have a HOWDI store yet" message="Apply to sell on HOWDI Shop. HOWDI Admin verifies your business before your products go live." actionLabel="Sell on HOWDI Shop" onAction={onApply} /></div>;
  if (me.status === "error") return <div className="v8vs"><V8State kind="error" title="Your store didn’t load" message={me.message} actionLabel="Retry" onAction={loadMe} /></div>;
  const v = me.vendor || {};
  const storeName = v.businessName || v.business_name || "My store"; const online = String(v.status || "active") === "active";

  const openAdd = () => { setErr(""); setForm({ ...EMPTY_FORM }); };
  const openEdit = (p) => { setErr(""); setForm({ id: p.id, name: p.name, price: String(p.price), mrp: p.mrp ? String(p.mrp) : "", stock: String(p.stock), description: p.description || "", sku: p.sku, imageUrls: [...(p.imageUrls||[])], initialImageUrls: [...(p.imageUrls||[])] }); };
  const save = async (publish) => {
    if(uploading||editing||busy||!sessionScope.isCurrent())return;
    const name = form.name.trim(); const price = Number(form.price); const mrp = form.mrp === "" ? 0 : Number(form.mrp); const stock = Number(form.stock);
    if (!name) return setErr("Product name is required.");
    if (!(price > 0)) return setErr("Price must be more than ₹0 so customers can buy it.");
    if (mrp && mrp < price) return setErr("MRP can’t be lower than the price.");
    if (!Number.isInteger(stock) || stock < 0) return setErr("Stock must be a whole number.");
    const imageUrls = form.imageUrls || [];
    const galleryChanged = JSON.stringify(imageUrls) !== JSON.stringify(form.initialImageUrls || []);
    // Canonical PUT currently caps explicitly supplied galleries at10. Do not silently
    // lose existing images; Main owns the server correction to match POST's12.
    if (form.id && galleryChanged && imageUrls.length > 10) return setErr("Up to 10 photos can currently be saved when editing a product. Your changes are kept.");
    setBusy(true); setErr("");
    const body = { name, price, mrp, stock, description: form.description.trim(),
      ...(!form.id ? { imageUrls, status: publish ? "published" : "draft" } : galleryChanged ? { imageUrls } : {}) };

    const r = form.id ? await api("PUT", `/api/vendor/products/${form.id}`, body) : await api("POST", "/api/vendor/products", { ...body, sku: skuFrom(name), category: v.category || "Crochet & Handmade" });
    setBusy(false);
    if(r.aborted||!sessionScope.isCurrent())return;
    if (!r.ok) { setErr(r.json.message || "Couldn’t save the product."); return; }
    setForm(null); await loadProducts();
    ui?.toast({ title: form.id ? "Product updated" : publish ? "Live in HOWDI Shop." : "Product added as a draft" });
  };
  const setStatus = async (p, status) => {
    const r = await api("PUT", `/api/vendor/products/${p.id}`, { status });
    if(r.aborted||!sessionScope.isCurrent())return;
    if (!r.ok) { ui?.toast({ kind: "error", title: r.json.message || "Couldn’t update" }); return; }
    await loadProducts(); ui?.toast({ title: status === "published" ? "Live in HOWDI Shop." : "Removed from Shop (kept as draft)" });
  };
  const advance = async (o) => {
    const state = itemState(o); const next = NEXT_ACTION[state]; if (!next) return;
    setOrderBusy(o.id);
    const r = await api("PUT", `/api/vendor/orders/${o.id}/status`, { status: next[0] });
    setOrderBusy("");
    if(r.aborted||!sessionScope.isCurrent())return;
    if (!r.ok) { ui?.toast({ kind: "error", title: r.json.message || "Couldn’t update the order" }); return; }
    await loadOrders(); ui?.toast({ title: `Order ${o.orderNumber}: ${next[1].replace("Mark ", "")}` });
  };

  return (
    <div className="v8vs">
      <div className="v8vs-top"><button type="button" className="v8-btn" onClick={onOpenShop}><V8Icon name="back" size={16} />Shop</button><h1>My store</h1></div>
      <section className="v8-card v8vs-store">
        <span className="v8vs-logo"><V8Icon name="store" size={22} /></span>
        <div><h2>{storeName}</h2><p className="v8c-muted">{[v.category, v.city, v.vendorCode || v.vendor_code].filter(Boolean).join(" · ")}{v.kycStatus === "verified" || v.kyc_status === "verified" ? " · Verified vendor" : ""}</p></div>
        <span className={`v8vs-pill ${online ? "on" : ""}`}>● {online ? "Store online" : "Store offline"}</span>
      </section>
      <div className="v8vs-tiles">
        <div className="v8-card v8vs-tile"><small>Live in Shop</small><b>{stats.live}</b></div>
        <div className="v8-card v8vs-tile"><small>Drafts</small><b>{stats.drafts}</b></div>
        <div className="v8-card v8vs-tile"><small>Out of stock</small><b>{stats.out}</b></div>
        <div className="v8-card v8vs-tile"><small>Orders</small><b>{stats.orders}</b><small>new</small></div>
      </div>
      <div><button type="button" className="v8-btn v8-btn-primary" onClick={openAdd}><V8Icon name="x" size={16} className="v8vs-plus" />Add product</button></div>

      <section className="v8-card v8vs-block">
        <h3>Products</h3>
        {products.status === "loading" ? <Skel h={64} r={12} /> : null}
        {products.status === "error" ? <V8State kind="error" title="Products didn’t load" message={products.message} actionLabel="Retry" onAction={loadProducts} /> : null}
        {products.status === "ready" && !products.items.length ? <p className="v8c-muted">No products yet. Add one — it starts as a draft until you publish it to Shop.</p> : null}
        {products.items.filter((p) => !p.archivedAt).map((p) => (
          <div key={p.id} className="v8vs-prow">
            <span className="v8vs-thumb">{p.imageUrls?.[0] ? <img src={p.imageUrls[0]} alt="" /> : <V8Icon name="box" size={20} />}</span>
            <div className="v8vs-ptext">
              <b>{p.name}</b>
              <small>{inr(p.price)}{p.mrp > p.price ? ` · MRP ${inr(p.mrp)}` : ""} · {Number(p.stock) > 0 ? `${p.stock} in stock` : "Out of stock"} · SKU {p.sku}</small>
              <small className={`v8vs-state ${p.status === "published" ? "live" : ""}`}>● {p.status === "published" ? "Live in Shop" : "Draft"}</small>
            </div>
            <div className="v8vs-pact">
              <button type="button" className="v8-btn" onClick={() => openEdit(p)}>Edit</button>
              {p.status === "published" ? <button type="button" className="v8-btn" onClick={() => setStatus(p, "draft")}>Unpublish</button> : <button type="button" className="v8-btn v8-btn-soft" onClick={() => setStatus(p, "published")}>Publish</button>}
            </div>
          </div>
        ))}
      </section>

      <section className="v8-card v8vs-block">
        <h3>Orders, dispatch &amp; returns</h3>
        <Tabs compact label="Orders" tabs={ORDER_TABS.map((t) => ({ ...t, count: orders.items.filter((o) => tabOf(itemState(o)) === t.value).length || undefined }))} value={tab} onChange={setTab} />
        {orders.status === "loading" ? <Skel h={80} r={12} /> : null}
        {orders.status === "error" ? <V8State kind="error" title="Orders didn’t load" message={orders.message} actionLabel="Retry" onAction={loadOrders} /> : null}
        {orders.status === "ready" && !visibleOrders.length ? <p className="v8c-muted">{tab === "new" ? "No new orders. Buyer orders appear here to accept, pack and ship." : tab === "ship" ? "Nothing to ship right now." : "No completed or cancelled orders yet."}</p> : null}
        {visibleOrders.map((o) => { const state = itemState(o); const next = NEXT_ACTION[state]; const accepted = state !== "NEW"; const cancelled = state === "CANCELLED"; const step = cancelled ? -1 : STEP_INDEX[state] ?? 0;
          return (
            <article key={o.id} className={`v8vs-order ${cancelled ? "cancelled" : ""}`}>
              <header><b>{o.orderNumber}</b><span className={`v8vs-state ${cancelled ? "bad" : "live"}`}>● {cancelled ? "Cancelled by customer" : state === "NEW" ? "New order" : state.charAt(0) + state.slice(1).toLowerCase()}</span></header>
              <ul className="v8vs-lines">{(o.items || []).map((i) => <li key={i.id}><span>{i.name}{i.variant ? ` · ${i.variant}` : ""} × {i.qty}</span><span>{inr(i.lineTotal)}</span></li>)}</ul>
              <p className="v8vs-money">You receive {inr(o.vendorTotal)} · {String(o.paymentMethod || "").toUpperCase() === "COD" ? "Cash on delivery" : o.paymentMethod}{o.paymentStatus ? ` · payment ${String(o.paymentStatus).toLowerCase()}` : ""}</p>
              {accepted && !cancelled ? <p className="v8vs-addr"><V8Icon name="pin" size={14} />{[o.shippingAddress?.name, o.shippingAddress?.line1, o.shippingAddress?.city, o.shippingAddress?.pincode].filter(Boolean).join(", ")}</p> : !cancelled ? <p className="v8c-muted small">Delivery address is shown after you accept the order.</p> : null}
              {!cancelled ? <ol className="v8vs-steps">{STEPS.map((s, i) => <li key={s} className={i <= step ? "done" : ""}>{s}</li>)}</ol> : null}
              {next && !cancelled ? <div className="v8vs-oact"><button type="button" className="v8-btn v8-btn-primary" disabled={orderBusy === o.id} onClick={() => advance(o)}>{next[1]}</button></div> : null}
            </article>
          ); })}
      </section>

      {editing && <HowdiImageAdapter source={editing} aspectRatio="1:1" scope={sessionScope} onCancel={cancelPhoto} onUse={uploadPhoto}/>}
      <Sheet open={Boolean(form)&&!editing} title={form?.id ? "Edit product" : "Add product"} onClose={() => (busy ? null : closeForm())}>
        {form ? (
          <form className="v8vs-form" onSubmit={(e) => { e.preventDefault(); save(true); }}>
            <div className="v8-field"><span>Product photos</span><div className="v8vs-photo-actions">{(form.imageUrls||[]).map((url,i)=><span key={url}><img className="v8vs-thumb" src={url} alt={`Product photo ${i+1}`}/><button type="button" className="v8-btn" aria-label={`Remove product photo ${i+1}`} disabled={busy||uploading} onClick={()=>setForm(f=>({...f,imageUrls:f.imageUrls.filter((_,n)=>n!==i)}))}>Remove</button></span>)}<button type="button" className="v8-btn" disabled={busy||uploading||(form.imageUrls||[]).length>=12} onClick={()=>photoInput.current?.click()}>Add photo</button></div><input ref={photoInput} type="file" hidden aria-label="Product photo" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file&&sessionScope.isCurrent()){photoEpoch.current++;setEditing(file)}}}/></div>
            <label className="v8-field"><span>Product name</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={140} autoFocus /></label>
            <div className="v8vs-2col">
              <label className="v8-field"><span>Price (₹)</span><input inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></label>
              <label className="v8-field"><span>MRP (₹, optional)</span><input inputMode="decimal" value={form.mrp} onChange={(e) => setForm({ ...form, mrp: e.target.value })} /></label>
            </div>
            <label className="v8-field"><span>Stock</span><input inputMode="numeric" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} /></label>
            <label className="v8-field"><span>Description</span><textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={500} /></label>
            {err ? <p className="v8-field-err" role="alert"><V8Icon name="alert" size={14} />{err}</p> : null}
            <div className="v8vs-fact">
              <button type="button" className="v8-btn" disabled={busy} onClick={closeForm}>Cancel</button>
              {!form.id ? <button type="button" className="v8-btn" disabled={busy||uploading||!!editing} onClick={() => save(false)}>Save as draft</button> : null}
              <button type="submit" className="v8-btn v8-btn-primary" disabled={busy||uploading||!!editing}>{form.id ? "Save" : "Save & publish"}</button>
            </div>
          </form>
        ) : null}
      </Sheet>
    </div>
  );
}

export default withCustomerScope(VendorStore);
