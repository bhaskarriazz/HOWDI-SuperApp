// Business OS screens BZ01–BZ06 (Zen V2 approved). Real data: /api/vendor/me, /api/vendor/products, /api/vendor/orders (+PUT status),
// /api/onboarding/vendor/draft + /submit. Store design is local preview (no storefront-settings API for sellers).
import { useEffect, useRef, useState } from "react";
import { S, useLoad, useVendor, useVendorOrders, useVendorProducts, VendorGate, Loading, ErrorBox, Empty, PreviewTag, ZPreviewBanner, PREVIEW_MSG, orderStage, initial, firstName, dTime, rupee, itemNames, itemCount, RI } from "./rolesShared.jsx";
import { ZI, ZCard, ZList, ZRow, ZBtn, ZSteps, ZField, ZInput, ZArea, ZNote, ZChips, ZSeg, ZSearch, ZToggle, ZTeal, ZStat, ZPill, ZCheck, ZKeyVal, ZAvatar, ZPhoto, ZSection, useDirtyGuard, useRootBack } from "../ZenKit.jsx";

const CATS = ["Crochet & Handmade", "Food & snacks", "Fashion", "Home & decor", "Other"];

// ---- BZ01 Apply -----------------------------------------------------------------------------------------------------------
export function BZ01({ go, back, replace, say, ctx }) {
  const vendor = useVendor(ctx);
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ businessName: "", ownerName: "", phone: "", city: "", category: CATS[0], pickup: "", gstin: "", consent: false });
  const [saved, setSaved] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [done, setDone] = useState(null);
  const [touched, setTouched] = useState(false); // R3-B R8: edits on the current step not yet saved as a draft
  const set = (k) => (e) => { setSaved(false); setTouched(true); setF((x) => ({ ...x, [k]: e.target.value })); };
  useDirtyGuard(touched && !saved && !done);
  useEffect(() => { if (!ctx.user) return; let live = true;
    ctx.api("/api/onboarding/vendor/draft").then((d) => { const dr = d.draft; if (!live || !dr?.updatedAt) return; setF((x) => ({ ...x, ...(dr.fields || {}), pickup: dr.fields?.pickup || String(dr.fields?.productSummary || "").replace(/^Pickup: /, ""), consent: false })); setStep(Math.max(0, Math.min(3, Number(dr.step || 1) - 1))); setSaved(true); }).catch(() => {});
    return () => { live = false; }; }, [ctx]);
  const titles = ["Tell us about your shop", "Where do orders leave from?", "How you get paid", "Review and send"];
  const valid = [f.businessName.trim() && f.ownerName.trim() && f.phone.trim() && f.city.trim(), f.pickup.trim().length > 5, true, f.consent][step];
  const next = async () => {
    if (!ctx.user) return ctx.requireLogin?.();
    setErr(""); setBusy(true);
    try {
      if (step < 3) { await ctx.api("/api/onboarding/vendor/draft", { method: "PUT", body: JSON.stringify({ step: step + 2, fields: { businessName: f.businessName, ownerName: f.ownerName, phone: f.phone, city: f.city, category: f.category, gstin: f.gstin, productSummary: f.pickup ? `Pickup: ${f.pickup}` : "" } }) }); setSaved(true); setStep(step + 1); }
      else { const d = await ctx.api("/api/onboarding/vendor/submit", { method: "POST", body: JSON.stringify({ businessName: f.businessName.trim(), ownerName: f.ownerName.trim(), phone: f.phone.trim(), city: f.city.trim(), category: f.category, gstin: f.gstin.trim(), productSummary: `Pickup: ${f.pickup.trim()}`, businessType: "Individual Creator", consent: true }) }); setDone(d.application || {}); }
    } catch (e) { setErr(e.message || "Couldn't save. Try again."); } finally { setBusy(false); }
  };
  if (done) return <S id="BZ01" title="Sell on HOWDI Shop" onBack={back}><ZCard><div style={{ display: "flex", flexDirection: "column", gap: 10 }}><ZPill kind="ok">Application sent</ZPill><h2 className="sub-h">We're reviewing your shop</h2><p className="muted">{done.applicationCode ? `Reference ${done.applicationCode}. ` : ""}We'll tell you here when your store is approved.</p></div></ZCard><ZBtn onClick={back}>Done</ZBtn></S>;
  return (
    <S id="BZ01" title="Sell on HOWDI Shop" onBack={back}>
      {vendor.data && <ZCard onClick={() => replace("BZ02")}><b>You already have a store</b><p className="muted">{vendor.data.businessName} · open Business OS</p></ZCard>}
      <ZSteps check tone="done-accent" steps={["Business", "Location & tax", "Payout", "Review"]} current={step} />
      <ZCard>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div><span className="kick">STEP {step + 1} OF 4</span><h2 className="sub-h" style={{ fontSize: 22, marginTop: 4 }}>{titles[step]}</h2></div>
          {step === 0 && <>
            <ZField label="Shop name"><ZInput value={f.businessName} onChange={set("businessName")} placeholder="e.g. Lakshmi's Stitches" /></ZField>
            <ZField label="Your name"><ZInput value={f.ownerName} onChange={set("ownerName")} /></ZField>
            <ZField label="Phone" hint="Only HOWDI sees this — never shown to buyers."><ZInput value={f.phone} onChange={set("phone")} inputMode="tel" /></ZField>
            <ZField label="City"><ZInput value={f.city} onChange={set("city")} /></ZField>
            <ZField label="What do you sell?"><ZChips items={CATS} value={f.category} onChange={(c) => { setSaved(false); setTouched(true); setF((x) => ({ ...x, category: c })); }} /></ZField>
          </>}
          {step === 1 && <>
            <ZField label="Pickup address" hint="Only shown to your delivery partner, never to buyers."><ZInput value={f.pickup} onChange={set("pickup")} placeholder="House, street, area, pincode" /></ZField>
            <ZField label={<span style={{ display: "flex", justifyContent: "space-between" }}>GSTIN<span style={{ fontWeight: 500, color: "var(--z-muted)" }}>Optional</span></span>}><ZInput value={f.gstin} onChange={set("gstin")} placeholder="If you have one" /></ZField>
            <ZNote icon={ZI.info}>Small seller without a GSTIN? You can still apply and add it later from Business OS.</ZNote>
          </>}
          {step === 2 && <><ZNote icon={ZI.wallet}>Payouts go to your HOWDI wallet once your store is approved. You'll set this up from Business OS — nothing to enter now.</ZNote><PreviewTag>Payout setup — preview</PreviewTag></>}
          {step === 3 && <>
            <ZKeyVal rows={[["Shop", f.businessName], ["Owner", f.ownerName], ["City", f.city], ["Category", f.category], ["Pickup", f.pickup], ["GSTIN", f.gstin || "Not added"]]} />
            <ZCheck checked={f.consent} onChange={(v) => setF((x) => ({ ...x, consent: v }))}>I confirm these details are correct and agree to HOWDI's seller terms.</ZCheck>
          </>}
        </div>
      </ZCard>
      {err && <ZNote kind="err">{err}</ZNote>}
      <ZBtn disabled={!valid || busy} onClick={next}>{busy ? "Saving…" : step === 3 ? "Send application" : "Continue"}</ZBtn>
      {step > 0 && <ZBtn kind="ghost" onClick={() => setStep(step - 1)}>Back</ZBtn>}
      {saved && <p className="muted" style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--z-ink2)" }}><span style={{ color: "var(--z-cobalt)", display: "grid" }}>{ZI.check}</span>Progress saved — you can finish later</p>}
    </S>
  );
}

// ---- BZ02 Home ------------------------------------------------------------------------------------------------------------
export function BZ02({ go, say, ctx }) {
  const rootBack = useRootBack(); // R3-B R5: Back only when opened from My roles (G07/G09); dock/role entry keeps the approved root head
  return <S id="BZ02" kicker="BUSINESS OS" title="Business OS" rootBack={rootBack}><VendorGate ctx={ctx} go={go}>{(v) => <Home v={v} go={go} say={say} ctx={ctx} />}</VendorGate></S>;
}
function Home({ v, go, say, ctx }) {
  const o = useVendorOrders(ctx);
  const list = o.data || [];
  const newN = list.filter((x) => orderStage(x) === "new").length;
  const pack = list.filter((x) => (x.items || []).some((i) => String(i.status).toUpperCase() === "ACCEPTED")).length;
  const rows = [[ZI.store, "Seller profile", "BZ13"], [RI.truck, "Delivery settings", "BZ14"], [ZI.plus, "Add product", "BZ04"], [RI.box, "Orders", "BZ05"], [ZI.store, "Store design", "BZ06"], [RI.tag, "Offers", "BZ08"], [RI.chart, "Analytics", "BZ10"]];
  return <>
    <div><span className="kick">BUSINESS OS</span><h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-.02em", margin: "4px 0 10px" }}>{v.businessName}</h1><span className="live">Store {String(v.storeStatus || v.status || "—").toLowerCase()}</span></div>
    {o.err && <ErrorBox msg={o.err} onRetry={o.reload} />}
    <div className="stats3">
      <ZStat label="New orders" value={o.loading ? "…" : o.err ? "—" : newN} />
      <ZStat label="To pack" value={o.loading ? "…" : o.err ? "—" : pack} />
      <ZStat label="Messages" value="—" />
    </div>
    <ZTeal kick="NEXT PAYOUT" value="—" sub="Payouts to HPay aren't connected yet" onClick={() => say("Payouts — preview, not connected yet")} />
    <ZSection title="Run your store">
      <ZList>{rows.map(([ic, t, to]) => <ZRow key={t} icon={ic} title={t} chev onClick={() => (to === "BZ13" || to === "BZ14") && ctx.area !== "shop" ? ctx.openZen?.("shop",to) : go(to)} />)}</ZList>
    </ZSection>
    <ZSection title="More">
      <ZList>
        <ZRow icon={ZI.bag} title="Catalog" sub="All your products" chev onClick={() => go("BZ03")} />
        <ZRow icon={ZI.users} title="Customers & reviews" chev onClick={() => go("BZ09")} />
        <ZRow icon={ZI.user} title="Staff" chev onClick={() => go("BZ11")} />
        <ZRow icon={ZI.msg} title="Seller support" chev onClick={() => go("BZ12")} />
        <ZRow icon={RI.layout} title="Desktop dashboard" sub="Wider view for a laptop" chev onClick={() => go("BZD1")} />
      </ZList>
    </ZSection>
  </>;
}

// ---- BZ03 Catalog ---------------------------------------------------------------------------------------------------------
export function BZ03({ go, back, say, ctx }) {
  return <S id="BZ03" title="Catalog" onBack={back}><VendorGate ctx={ctx} go={go}>{() => <Catalog go={go} say={say} ctx={ctx} />}</VendorGate></S>;
}
const stockSub = (p) => p.status !== "published" ? "Not published yet" : p.stock <= 0 ? "Out of stock" : p.stock <= (p.lowStockThreshold || 5) ? `Only ${p.stock} left` : `${p.stock} in stock`;
function Catalog({ go, say, ctx }) {
  const pr = useVendorProducts(ctx); const [tab, setTab] = useState("p"); const [q, setQ] = useState("");
  const all = pr.data || []; const live = all.filter((p) => p.status === "published").length;
  const shown = all.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const Thumb = ({ p }) => <span className="zk-ric tile" style={{ width: 46, height: 46, fontSize: 10, fontWeight: 700 }}>{p.imageUrls?.[0] ? <img src={p.imageUrls[0]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : "[Photo]"}</span>;
  return <>
    <ZSeg items={[["p", "Products"], ["c", "Collections"], ["i", "Inventory"]]} value={tab} onChange={setTab} />
    {pr.loading ? <Loading /> : pr.err ? <ErrorBox msg={pr.err} onRetry={pr.reload} /> : tab === "c" ? <><ZPreviewBanner>Collections aren't connected yet.</ZPreviewBanner><Empty title="No collections yet" sub="Group products into collections like Festive or Gifts — coming soon." /></> : <>
      {tab === "p" && <ZSearch value={q} onChange={setQ} placeholder="Search your products" />}
      <div className="zk-sec-h"><h2 style={{ fontSize: 17, fontWeight: 800 }}>{all.length} product{all.length === 1 ? "" : "s"}</h2><small className="muted">{live} live · {all.length - live} draft</small></div>
      {all.length === 0 ? <Empty title="No products yet" sub="Add your first product with photos and a price." action="Add product" onAction={() => go("BZ04")} />
        : shown.length === 0 ? <Empty title="Nothing matches" sub="Try a different search." />
        : <ZList>{shown.map((p) => <ZRow key={p.id} avatar={<Thumb p={p} />} tile={false} title={p.name} sub={tab === "i" ? `SKU ${p.sku} · alert at ${p.lowStockThreshold}` : stockSub(p)} onClick={() => go("BZ04", { product: p })}
          right={tab === "i" ? <b>{p.stock} left</b> : <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}><b style={{ fontSize: 15 }}>{rupee(p.price)}</b><ZPill kind={p.status === "published" ? "" : "warn"}>{p.status === "published" ? "Live" : "Draft"}</ZPill></span>} />)}</ZList>}
      <ZBtn icon={ZI.plus} onClick={() => go("BZ04")}>Add product</ZBtn>
    </>}
  </>;
}

// ---- BZ04 Product studio --------------------------------------------------------------------------------------------------
const SUGGEST = { name: "Hand-crocheted sky blue blanket", desc: "Soft, breathable cotton yarn, crocheted by hand. Machine-wash cold.", tags: ["baby", "handmade", "crochet", "gift"] };
export function BZ04({ go, back, say, ctx, params }) {
  return <S id="BZ04" title="Product Studio" onBack={back}><VendorGate ctx={ctx} go={go}>{() => <Studio back={back} say={say} ctx={ctx} edit={params?.product} />}</VendorGate></S>;
}
function Studio({ back, say, ctx, edit }) {
  const [f, setF] = useState({ name: edit?.name || "", desc: edit?.description || "", price: edit ? String(edit.price) : "", stock: edit ? String(edit.stock) : "", colors: edit?.variantOptions?.colors || [], mto: false });
  const [newC, setNewC] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [ok, setOk] = useState(false);
  const [didPublish, setDidPublish] = useState(false);
  const [adv, setAdv] = useState(!!edit); // proof: Name/Description stay hidden until Edit (or when editing an existing product)
  const [photos, setPhotos] = useState(edit?.imageUrls || []);
  const [uploading, setUploading] = useState(false);
  const photoInput = useRef(null);
  const upload = async (event) => {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    setErr("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) return setErr("Choose a JPG, PNG or WEBP image under 5 MB.");
    if (photos.length >= 12) return setErr("A product can have up to 12 photos.");
    setUploading(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(new Error("Could not read this image.")); r.readAsDataURL(file); });
      const result = await ctx.api("/api/vendor/product-media", { method: "POST", body: { file: { name: file.name, dataUrl } } });
      if (typeof result.url !== "string" || !/^https?:\/\//i.test(result.url)) throw new Error("The image upload did not return a usable URL.");
      setPhotos(x => [...x, result.url]);
    } catch (e) { setErr(e.message || "Could not upload this image. Try again."); } finally { setUploading(false); }
  };
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const initial = useRef(JSON.stringify({f,photos})); useDirtyGuard(!ok && JSON.stringify({f,photos}) !== initial.current); // R3-B R8: unpublished product edits
  const publish = async (publishExisting = false) => {
    if (uploading || busy) return;
    setErr("");
    if (!f.name.trim()) { setAdv(true); return setErr("Add a product name first."); } const price = Number(f.price); if (!Number.isFinite(price) || !(price > 0)) return setErr("Enter a price.");
    if (!Number.isSafeInteger(Number(f.stock || 0)) || Number(f.stock || 0) < 0) return setErr("Enter a whole, non-negative stock quantity.");
    setBusy(true);
    try {
      const body = { name: f.name.trim(), description: f.desc.trim(), price, ...(!edit ? { mrp: price, status: "published" } : publishExisting === true ? { status: "published" } : {}), stock: Math.max(0, Math.floor(Number(f.stock || 0))), variantOptions: { colors: f.colors, sizes: edit?.variantOptions?.sizes || [] }, imageUrls: photos, sku: edit?.sku || `${f.name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 24)}-${Date.now().toString().slice(-5)}`, category: edit?.category };
      if (edit) await ctx.api(`/api/vendor/products/${edit.id}`, { method: "PUT", body: JSON.stringify(body) }); else await ctx.api("/api/vendor/products", { method: "POST", body: JSON.stringify(body) });
      setDidPublish(!edit || publishExisting === true); setOk(true);
    } catch (e) { setErr(e.message || "Couldn't publish."); } finally { setBusy(false); }
  };
  if (ok) return <><ZCard><div style={{ display: "flex", flexDirection: "column", gap: 8 }}><ZPill kind="ok">{didPublish ? "Published" : "Saved"}</ZPill><h2 className="sub-h">{f.name}</h2><p className="muted">It's in your catalog now.</p></div></ZCard><ZBtn onClick={back}>Back to catalog</ZBtn></>;
  return <>
    <div className="photo-row">{[0, 1, 2].map((i) => <ZPhoto key={i} ratio="1" src={photos[i]} label={`Photo ${i + 1}`} />)}<button type="button" className="addtile" disabled={uploading || busy || photos.length >= 12} onClick={() => photoInput.current?.click()}>{ZI.plus}{uploading ? "Uploading…" : "Add"}</button><input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Product photo" hidden onChange={upload} /></div>
    <ZCard><div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <span className="sugg-k">{ZI.spark}SPARK SUGGESTS · FROM YOUR PHOTOS <PreviewTag /></span>
      <b style={{ fontSize: 18 }}>{SUGGEST.name}</b><p className="muted" style={{ fontSize: 14, color: "var(--z-ink2)" }}>{SUGGEST.desc}</p>
      <div className="tagrow">{SUGGEST.tags.map((t) => <span key={t}>{t}</span>)}</div>
      <div className="pair"><ZBtn onClick={() => setF((x) => ({ ...x, name: SUGGEST.name, desc: SUGGEST.desc }))}>Use</ZBtn><ZBtn kind="sec" onClick={() => { setAdv(true); setTimeout(() => document.getElementById("bz04-name")?.focus(), 0); }} style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)" }}>Edit</ZBtn></div>
    </div></ZCard>
    <ZCard><div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {adv && <>
        <ZField label="Name"><ZInput id="bz04-name" value={f.name} onChange={set("name")} /></ZField>
        <ZField label="Description"><ZArea value={f.desc} onChange={set("desc")} /></ZField>
        <hr />
      </>}
      <div className="pair"><ZField label="Price"><ZInput value={f.price} onChange={set("price")} inputMode="numeric" placeholder="₹" /></ZField><ZField label="Stock"><ZInput value={f.stock} onChange={set("stock")} inputMode="numeric" /></ZField></div>
      <hr />
      <div><b style={{ fontSize: 14 }}>Colour</b><div className="swatch" style={{ marginTop: 8 }}>
        {f.colors.map((c) => <button key={c} className="on" onClick={() => setF((x) => ({ ...x, colors: x.colors.filter((y) => y !== c) }))} aria-label={`Remove ${c}`}>{c}</button>)}
        {newC === null ? <button className="plus" aria-label="Add colour" onClick={() => setNewC("")}>{ZI.plus}</button> : <input autoFocus value={newC} placeholder="Colour" onChange={(e) => setNewC(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && newC.trim()) { setF((x) => ({ ...x, colors: [...x.colors, newC.trim()] })); setNewC(null); } }} onBlur={() => { if (newC.trim()) setF((x) => ({ ...x, colors: [...x.colors, newC.trim()] })); setNewC(null); }} />}
      </div></div>
      <hr />
      <div className="tog"><span><b>Made to order</b><small>Buyers can order when stock runs out</small></span><ZToggle on={f.mto} onChange={(v) => { setF((x) => ({ ...x, mto: v })); say("Made to order — preview, not saved yet"); }} label="Made to order" /></div>
    </div></ZCard>
    {err && <ZNote kind="err">{err}</ZNote>}
    <ZBtn disabled={busy || uploading} onClick={() => publish(false)}>{busy ? "Saving…" : edit ? "Save changes" : "Publish"}</ZBtn>
    {edit?.status === "draft" && <ZBtn kind="sec" disabled={busy || uploading} onClick={() => publish(true)}>Publish</ZBtn>}
  </>;
}

// ---- BZ05 Orders ----------------------------------------------------------------------------------------------------------
export function BZ05({ go, back, say, ctx }) {
  return <S id="BZ05" title="Orders" onBack={back}><VendorGate ctx={ctx} go={go}>{() => <Orders back={back} say={say} ctx={ctx} />}</VendorGate></S>;
}
function Orders({ back, say, ctx }) {
  const o = useVendorOrders(ctx); const [tab, setTab] = useState("new"); const [busy, setBusy] = useState(""); const [err, setErr] = useState(""); const [note, setNote] = useState({});
  const list = o.data || [];
  const by = (s) => list.filter((x) => orderStage(x) === s);
  const tabs = [["new", `New (${by("new").length})`], ["packing", "Packing"], ["shipped", "Shipped"], ["returns", "Returns"]];
  const shown = tab === "returns" ? [] : by(tab);
  const pack = async (ord) => { setErr(""); setBusy(String(ord.id)); try { await ctx.api(`/api/vendor/orders/${encodeURIComponent(ord.id)}/status`, { method: "PUT", body: JSON.stringify({ status: "PACKED" }) }); o.reload(); } catch (e) { setErr(e.message || "Couldn't update the order."); } finally { setBusy(""); } };
  return <>
    <ZChips scroll items={tabs} value={tab} onChange={setTab} />
    {err && <ZNote kind="err">{err}</ZNote>}
    {o.loading ? <Loading /> : o.err ? <ErrorBox msg={o.err} onRetry={o.reload} /> : tab === "returns" ? <><ZPreviewBanner>Seller returns aren't connected yet.</ZPreviewBanner><Empty title="No returns" sub="Return requests will show here." /></>
      : shown.length === 0 ? <Empty title={`No ${tab} orders`} sub="New orders appear here as buyers check out." />
      : <ZCard pad={false}>{shown.map((ord) => <div className="ob" key={ord.id}>
        <div className="oc-top"><ZAvatar name={ord.customerName} size={44} /><span className="zk-rt"><b>{firstName(ord.customerName)} · {itemCount(ord)} item{itemCount(ord) === 1 ? "" : "s"}</b><small>{itemNames(ord)} · {dTime(ord.createdAt)}</small></span><span className="oc-amt"><b>{rupee(ord.vendorTotal || ord.grandTotal)}</b><small>{tab === "new" ? "New" : tab === "packing" ? "Packing" : "Shipped"}</small></span></div>
        {tab === "new" && <>
          <div className="btnpair"><ZBtn kind="sec" icon={RI.print} style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)" }} onClick={() => say("Label printing — preview, not connected yet")}>Print label</ZBtn><ZBtn disabled={busy === String(ord.id)} onClick={() => pack(ord)}>{busy === String(ord.id) ? "Saving…" : "Mark packed"}</ZBtn></div>
          <div style={{ marginTop: 12 }}><ZCheck checked={note[ord.id]} onChange={(v) => setNote((n) => ({ ...n, [ord.id]: v }))}>Add a handwritten note</ZCheck></div>
        </>}
      </div>)}</ZCard>}
    <ZNote icon={RI.truck}><span><b style={{ display: "block", color: "var(--z-ink)", fontSize: 14 }}>Pickup by Shiprocket — planned</b>Courier pickup isn't live yet. For now, drop off or deliver locally.</span></ZNote>
    <ZBtn kind="sec" style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)" }} onClick={back}>Back to Business OS</ZBtn>
  </>;
}

// ---- BZ06 Store design (local preview) ------------------------------------------------------------------------------------
export function BZ06({ go, back, say, ctx }) {
  return <S id="BZ06" title="Store design" onBack={back} right={<button className="zk-link" onClick={() => go("BZ07")}>Domain</button>}><VendorGate ctx={ctx} go={go}>{(v) => <Design v={v} go={go} say={say} />}</VendorGate></S>;
}
function Design({ v, say }) {
  const [theme, setTheme] = useState("Calm"); const [tag, setTag] = useState("");
  const [sec, setSec] = useState({ Hero: true, "Featured collection": true, "Maker story": true, Reviews: true, "Custom orders": false });
  return <>
    <ZPreviewBanner>Store design is a local preview — publishing isn't connected yet.</ZPreviewBanner>
    <div className="storecard"><div className="cover">[Cover photo]</div><div className="id"><ZAvatar name={v.businessName} size={34} /><span><b>{v.businessName}</b><small>{tag || "Your tagline"}</small></span><em>PREVIEW</em></div><div className="sk"><i /><i /><i /></div></div>
    <div className="themes">{["Calm", "Classic", "Bold"].map((t) => <button key={t} className={theme === t ? "on" : ""} onClick={() => setTheme(t)}><i><s /><s /><s /></i>{t}</button>)}</div>
    <ZCard><b style={{ fontSize: 14 }}>Brand</b><div className="minirow" style={{ marginTop: 10 }}><span className="logo">Logo</span><span className="logo sq">Cover</span><ZInput value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Handmade in your town" style={{ flex: 1 }} /></div></ZCard>
    <ZCard pad={false}><div style={{ padding: "14px 14px 4px" }}><b style={{ fontSize: 14 }}>Sections</b></div>
      {Object.keys(sec).map((k) => <div key={k} className="zk-row"><span className="grip">⋮⋮</span><span className="zk-rt"><b style={{ fontSize: 15 }}>{k}</b></span><ZToggle on={sec[k]} onChange={(on) => setSec((s) => ({ ...s, [k]: on }))} label={k} /></div>)}</ZCard>
    <ZBtn onClick={() => say(PREVIEW_MSG)}>Publish changes</ZBtn>
  </>;
}
