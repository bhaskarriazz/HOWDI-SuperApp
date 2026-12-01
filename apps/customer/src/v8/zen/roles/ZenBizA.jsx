// Business OS screens BZ01–BZ06 (Zen V2 approved). Real data: /api/vendor/me, /api/vendor/products, /api/vendor/orders (+PUT status),
// /api/onboarding/vendor/draft + /submit. BZ06 manages the existing shared storefront presentation; website drafts remain in Site Studio.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { S, useLoad, useVendor, useVendorOrders, useVendorProducts, useVendorOrderReport, VendorGate, Loading, ErrorBox, Empty, PreviewTag, ZPreviewBanner, PREVIEW_MSG, orderStage, initial, firstName, dTime, rupee, itemNames, itemCount, RI } from "./rolesShared.jsx";
import { ZI, ZCard, ZList, ZRow, ZBtn, ZSteps, ZField, ZInput, ZArea, ZNote, ZChips, ZSeg, ZSearch, ZToggle, ZTeal, ZStat, ZPill, ZCheck, ZKeyVal, ZAvatar, ZPhoto, ZSection, ZSheet, useDirtyGuard, useRootBack } from "../ZenKit.jsx";
import { moduleSessionKey, moduleSessionReady, sessionRequests } from "../sessionRequest.mjs";
import { updateSparkShopDraftStatus } from "../spark/sparkShopDraftSession.mjs";
import { sparkProductMatchesExpected } from "../spark/sparkShopDraft.mjs";

import {commerceHandle} from "../shop/commerceHandoffs.mjs";
import { canFulfilVendorOrder, pendingVendorAction, vendorActionResultConfirmed } from "../shop/shopC29Safety.mjs";
import { shopWriteAvailable, SHOP_S3_WRITE_BLOCKER } from "../shop/shopC29WriteAvailability.mjs";
import { parseVendorShipmentEvents } from "../shop/shopVendorShipmentEvents.mjs";
import { describeProductEditStockError, describeVariantStockError, isValidVariantStock, parseVariantStockReceipt, vendorStockDraft } from "./vendorProductStock.mjs";

const CATS = ["Crochet & Handmade", "Food & snacks", "Fashion", "Home & decor", "Other"];

// ---- BZ01 Apply -----------------------------------------------------------------------------------------------------------
export function BZ01(props) {
  const { ctx } = props;
  const identity = ctx?.user?.id ?? ctx?.user?.public_username ?? ctx?.user?.username ?? "guest";
  const scope = JSON.stringify([moduleSessionKey(ctx), identity]);
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const isCurrent = useCallback(() => activeScope.current === scope && moduleSessionReady(ctx), [ctx, scope]);
  const scoped = useMemo(() => sessionRequests(ctx), [ctx]);
  return <VendorApplication key={scope} {...props} ctx={scoped} isCurrent={isCurrent} />;
}

function VendorApplication({ go, back, replace, say, ctx, isCurrent }) {
  const vendor = useVendor(ctx);
  const role = useLoad(ctx, ctx.user ? "/api/my-howdi/roles" : "", d => {
    if (!Array.isArray(d?.roles)) throw new Error("The role-status response was incomplete.");
    return d.roles.find(x => x.code === "VENDOR") || null;
  }, !!ctx.user);
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ businessName: "", ownerName: "", phone: "", city: "", category: CATS[0], pickup: "", gstin: "", consent: false });
  const [saved, setSaved] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [done, setDone] = useState(null);
  const [draftState, setDraftState] = useState(() => ({ status: ctx.user ? "loading" : "guest", error: "" }));
  const [draftRetry, setDraftRetry] = useState(0);
  const [touched, setTouched] = useState(false); // R3-B R8: edits on the current step not yet saved as a draft
  const set = (k) => (e) => { setSaved(false); setTouched(true); setF((x) => ({ ...x, [k]: e.target.value })); };
  useDirtyGuard(touched && !saved && !done);
  useEffect(() => {
    if (!ctx.user) { setDraftState({ status: "guest", error: "" }); return undefined; }
    let live = true;
    setDraftState({ status: "loading", error: "" });
    ctx.api("/api/onboarding/vendor/draft").then((d) => {
      if (!live || !isCurrent()) return;
      const dr = d?.draft;
      if (!dr || String(dr.role || "").toLowerCase() !== "vendor" || !dr.fields || typeof dr.fields !== "object" || Array.isArray(dr.fields)) {
        throw new Error("The saved shop application response was incomplete.");
      }
      if (dr.updatedAt) {
        setF((x) => ({ ...x, ...(dr.fields || {}), pickup: dr.fields?.pickup || String(dr.fields?.productSummary || "").replace(/^Pickup: /, ""), consent: false }));
        setStep(Math.max(0, Math.min(3, Number(dr.step || 1) - 1)));
        setSaved(true);
      }
      setDraftState({ status: "ready", error: "" });
    }).catch((error) => {
      if (!live || !isCurrent()) return;
      setDraftState({ status: "error", error: error?.message || "Couldn't check your saved shop application." });
    });
    return () => { live = false; };
  }, [ctx, isCurrent, draftRetry]);
  const titles = ["Tell us about your shop", "Where do orders leave from?", "How you get paid", "Review and send"];
  const valid = [f.businessName.trim() && f.ownerName.trim() && f.phone.trim() && f.city.trim(), f.pickup.trim().length > 5, true, f.consent][step];
  const next = async () => {
    if (!ctx.user) return ctx.requireLogin?.();
    if (!isCurrent()) return setErr("Your sign-in changed. Reopen the application before continuing.");
    if (draftState.status !== "ready" || role.loading || role.err) return setErr("The saved application and current role status must load before continuing.");
    setErr(""); setBusy(true);
    try {
      if (step < 3) { await ctx.api("/api/onboarding/vendor/draft", { method: "PUT", body: JSON.stringify({ step: step + 2, fields: { businessName: f.businessName, ownerName: f.ownerName, phone: f.phone, city: f.city, category: f.category, gstin: f.gstin, productSummary: f.pickup ? `Pickup: ${f.pickup}` : "" } }) }); setSaved(true); setStep(step + 1); }
      else { const d = await ctx.api("/api/onboarding/vendor/submit", { method: "POST", body: JSON.stringify({ businessName: f.businessName.trim(), ownerName: f.ownerName.trim(), phone: f.phone.trim(), city: f.city.trim(), category: f.category, gstin: f.gstin.trim(), productSummary: `Pickup: ${f.pickup.trim()}`, businessType: "Individual Creator", consent: true }) }); setDone(d.application || {}); }
    } catch (e) { setErr(e.message || "Couldn't save. Try again."); } finally { setBusy(false); }
  };
  if (!done && ctx.user && (role.loading || draftState.status === "loading")) return <S id="BZ01" title="Sell on HOWDI Shop" onBack={back}><Loading label="Checking your saved shop application…" /></S>;
  if (!done && ctx.user && role.err) return <S id="BZ01" title="Sell on HOWDI Shop" onBack={back}><ErrorBox msg="We couldn't confirm whether a shop application already exists. No application was sent." onRetry={role.reload} /><ZBtn kind="ghost" onClick={back}>Back</ZBtn></S>;
  if (!done && ctx.user && draftState.status === "error") return <S id="BZ01" title="Sell on HOWDI Shop" onBack={back}><ErrorBox msg={`We couldn't load your saved application. Your details haven't been changed. ${draftState.error}`} onRetry={() => setDraftRetry((n) => n + 1)} /><ZBtn kind="ghost" onClick={back}>Back</ZBtn></S>;
  if (!done && vendor.data && role.data?.status === "ACTIVE") return <S id="BZ01" title="Sell on HOWDI Shop" onBack={back}><ZCard><ZPill kind="ok">Seller account active</ZPill><h2 className="sub-h">{vendor.data.businessName}</h2><p className="muted">Your existing store is ready. Manage its catalogue and setup from Business OS.</p></ZCard><ZBtn onClick={()=>replace("BZ02")}>Open Business OS</ZBtn></S>;
  if (!done && role.data?.status === "PENDING") return <S id="BZ01" title="Sell on HOWDI Shop" onBack={back}><ZCard><ZPill>Application in review</ZPill><h2 className="sub-h">Your shop application is saved</h2><p className="muted">{role.data.onboardingState === "VERIFICATION" ? "Your application has reached verification. Store access appears after the checks are complete." : "HOWDI is reviewing your submitted details. Do not send a second application."}</p>{role.data.rejectionReason && <ZNote>{role.data.rejectionReason}</ZNote>}</ZCard><ZBtn onClick={role.reload}>Refresh application status</ZBtn><ZBtn kind="sec" onClick={back}>Back</ZBtn></S>;
  if (done) return <S id="BZ01" title="Sell on HOWDI Shop" onBack={back}><ZCard><div style={{ display: "flex", flexDirection: "column", gap: 10 }}><ZPill kind="ok">Application sent</ZPill><h2 className="sub-h">We're reviewing your shop</h2><p className="muted">{done.applicationCode ? `Reference ${done.applicationCode}. ` : ""}We'll tell you here when your store is approved.</p></div></ZCard><ZBtn onClick={back}>Done</ZBtn></S>;
  return (
    <S id="BZ01" title="Sell on HOWDI Shop" onBack={back}>
      {role.data?.status === "REJECTED" && <ZNote kind="warn">Your previous application needs changes. {role.data.rejectionReason || "Review your details and submit the corrected application."}</ZNote>}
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
      <ZBtn disabled={!valid || busy || (ctx.user && draftState.status !== "ready") || (ctx.user && (role.loading || role.err))} onClick={next}>{busy ? "Saving…" : step === 3 ? "Send application" : "Continue"}</ZBtn>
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
  const [period, setPeriod] = useState("day");
  const report = useVendorOrderReport(ctx, period);
  const list = o.data || [];
  const newN = list.filter((x) => orderStage(x) === "new").length;
  const pack = list.filter((x) => (x.items || []).some((i) => String(i.status).toUpperCase() === "ACCEPTED")).length;
  const rows = [[ZI.store, "Seller profile", "BZ13"], [RI.truck, "Delivery settings", "BZ14"], [ZI.plus, "Add product", "BZ04"], [RI.box, "Orders", "BZ05"], [ZI.store, "My Store", "BZ06"], [RI.tag, "Offers", "BZ08"], [RI.chart, "Analytics", "BZ10"]];
  return <>
    <div><span className="kick">BUSINESS OS</span><h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-.02em", margin: "4px 0 10px" }}>{v.businessName}</h1><span className="live">Store {String(v.storeStatus || v.status || "—").toLowerCase()}</span></div>
    {o.err && <ErrorBox msg={o.err} onRetry={o.reload} />}
    <div className="stats3">
      <ZStat label="New orders" value={o.loading ? "…" : o.err ? "—" : newN} />
      <ZStat label="To pack" value={o.loading ? "…" : o.err ? "—" : pack} />
      <ZStat label="Messages" value="—" />
    </div>
    <ZSection title="Order and inventory report">
      <ZSeg items={[["day", "Today"], ["week", "7 days"], ["month", "30 days"]]} value={period} onChange={setPeriod} />
      {report.loading ? <Loading label="Loading server-confirmed totals…" /> : report.err ? <ErrorBox msg={report.err} onRetry={report.reload} /> : report.data && <>
        <div className="stats3"><ZStat label="Orders received" value={report.data.orders.total} /><ZStat label="Placed line total" value={rupee(report.data.sales.placedLineTotal)} /><ZStat label="Published products" value={report.data.inventory.publishedProducts} /></div>
        <ZRow title="Low stock products" right={report.data.inventory.lowStockProducts} />
        <ZRow title="Out of stock products" right={report.data.inventory.outOfStockProducts} />
        <ZRow title="Recorded platform commission" right={rupee(report.data.sales.recordedPlatformCommission)} />
        <ZRow title="Estimated vendor net" sub={report.data.sales.estimatedNetUnavailableReason || report.data.sales.providerFeeStatus} right={report.data.sales.expectedVendorNetBeforeProviderFeesTaxRefunds == null ? "Unavailable" : rupee(report.data.sales.expectedVendorNetBeforeProviderFeesTaxRefunds)} />
        <ZNote>Placed order value is not payment, earnings or settlement. Real payments and money operations are disabled in this report.</ZNote>
      </>}
    </ZSection>
    <ZTeal kick="NEXT PAYOUT" value="—" sub="Payouts to HPay aren't connected yet" onClick={() => say("Payouts — preview, not connected yet")} />
    <ZSection title="Run your store">
      <ZList>{rows.map(([ic, t, to]) => <ZRow key={t} icon={ic} title={t} sub={t === "My Store" ? "Store presentation and website drafts" : undefined} chev onClick={() => (to === "BZ13" || to === "BZ14") && ctx.area !== "shop" ? ctx.openZen?.("shop",to) : go(to)} />)}</ZList>
    </ZSection>
    <ZSection title="More">
      <ZList>
        <ZRow icon={ZI.spark} title="Prepare product photos in Spark" sub="Review your photo draft in Shop Product Studio" chev onClick={() => {
          if (!moduleSessionReady(ctx)) { say("Your session changed. Reopen Business OS before continuing."); return; }
          ctx.openZen?.("spark", "SP11");
        }} />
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
  const shown = all.filter((p) => String(p.name || "").toLowerCase().includes(q.trim().toLowerCase()));
  const collections = [...new Set(all.map(p => String(p.subcategory || "").trim()).filter(Boolean))].sort();
  const Thumb = ({ p }) => <span className="zk-ric tile" style={{ width: 46, height: 46, fontSize: 10, fontWeight: 700 }}>{p.imageUrls?.[0] ? <img src={p.imageUrls[0]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : "[Photo]"}</span>;
  return <>
    <ZSeg items={[["p", "Products"], ["c", "Collections"], ["i", "Inventory"]]} value={tab} onChange={setTab} />
    {pr.loading ? <Loading /> : pr.err ? <ErrorBox msg={pr.err} onRetry={pr.reload} /> : tab === "c" ? <><ZNote>Collections group products by their saved collection / subcategory. Open a product to assign or change its collection.</ZNote>{!collections.length ? <Empty title="No collections yet" sub="Add a collection name while editing a product." action="Add product" onAction={() => go("BZ04")} /> : collections.map(name => <ZSection key={name} title={name}><ZList>{all.filter(p => p.subcategory === name).map(p => <ZRow key={p.id} avatar={<Thumb p={p}/>} title={p.name} sub={stockSub(p)} chev onClick={() => go("BZ04", {product:p})}/>)}</ZList></ZSection>)}</> : <>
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
  const scope = moduleSessionKey(ctx);
  const scoped = useMemo(() => sessionRequests(ctx), [ctx]);
  const sparkDraft = params?.sparkDraftSession === scope && params?.sparkDraft?.source === "SPARK_STUDIO_DRAFT" && params?.sparkDraft?.requiresVendorReview === true
    ? params.sparkDraft : null;
  const apiCtx = sparkDraft ? scoped : ctx;
  const edit = sparkDraft ? null : params?.product;
  return <S id="BZ04" title="Product Studio" onBack={back} className={sparkDraft ? "bz04-spark-page" : undefined}><VendorGate ctx={apiCtx} go={go}>{() => <Studio key={`${scope}:${edit?.id || sparkDraft?.tempId || "new"}`} back={back} say={say} ctx={apiCtx} edit={edit} sparkDraft={sparkDraft} sparkDraftSession={params?.sparkDraftSession} />}</VendorGate></S>;
}
function Studio({ back, say, ctx, edit, sparkDraft, sparkDraftSession }) {
  const [f, setF] = useState({ category: edit?.category || sparkDraft?.category || CATS[0], collection: edit?.subcategory || sparkDraft?.collection || "", video: edit?.videoUrl || "", processingDays: String(edit?.processingDays || 3), personalisationEnabled: edit?.personalisationEnabled === true, personalisationDetails: edit?.personalisationDetails || "", name: edit?.name || sparkDraft?.name || "", desc: edit?.description || sparkDraft?.description || "", price: edit ? String(edit.price) : sparkDraft?.price || "", stock: edit ? String(edit.stock) : sparkDraft?.stock || "", colors: edit?.variantOptions?.colors || sparkDraft?.variantOptions?.colors || [], sizes: edit?.variantOptions?.sizes || sparkDraft?.variantOptions?.sizes || [], mto: false });
  const startingVariants = Array.isArray(edit?.variantMatrix) ? edit.variantMatrix : [];
  const [variantRows, setVariantRows] = useState(startingVariants);
  const [variantStocks, setVariantStocks] = useState(() => vendorStockDraft(startingVariants));
  const committedVariantStocks = useRef(vendorStockDraft(startingVariants));
  const [newC, setNewC] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [ok, setOk] = useState(false);
  const [detailsSaved, setDetailsSaved] = useState(false); const [stockErr, setStockErr] = useState(""); const [stockNote, setStockNote] = useState("");
  const [stockBusy, setStockBusy] = useState(false); const [stockReadbackRequired, setStockReadbackRequired] = useState(false);
  const [didPublish, setDidPublish] = useState(false);
  const [sparkOutcomeUnknown, setSparkOutcomeUnknown] = useState(false);
  const [sparkSavedDraft, setSparkSavedDraft] = useState(false);
  const [sparkReadbackBusy, setSparkReadbackBusy] = useState(false);
  const [sparkReadbackMessage, setSparkReadbackMessage] = useState("");
  const [adv, setAdv] = useState(Boolean(edit || sparkDraft)); // proof: Name/Description stay hidden until Edit (or when reviewing a Spark draft)
  const [photos, setPhotos] = useState(edit?.imageUrls || sparkDraft?.imageUrls || []);
  const [uploading, setUploading] = useState(false);
  const variantHints = (edit?.variantOptions?.colors?.length || edit?.variantOptions?.sizes?.length) && !Array.isArray(edit?.variantMatrix);
  const draftVariants = Array.isArray(sparkDraft?.variantMatrix) ? sparkDraft.variantMatrix : [];
  const variantBacked = Boolean((edit && (variantRows.length > 0 || variantHints)) || draftVariants.length);
  const variantStockDirty = variantRows.some(row => String(variantStocks[String(row.id)] ?? row.stock ?? "0") !== String(committedVariantStocks.current[String(row.id)] ?? row.stock ?? "0"));
  const activeAggregate = draftVariants.length
    ? draftVariants.filter(row => String(row.status || "active").toLowerCase() === "active").reduce((sum,row) => sum + (Number(row.stock)||0),0)
    : variantRows.filter(row => String(row.status || "active").toLowerCase() === "active").reduce((sum, row) => sum + (Number(variantStocks[String(row.id)] ?? row.stock) || 0), 0);
  const photoInput = useRef(null);
  const sparkExpected = useRef(null);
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
      setDetailsSaved(false); setPhotos(x => [...x, result.url]);
    } catch (e) { setErr(e.message || "Could not upload this image. Try again."); } finally { setUploading(false); }
  };
  const set = (k) => (e) => { setDetailsSaved(false); setF((x) => ({ ...x, [k]: e.target.value })); };
  const initial = useRef({ f, photos, variantStocks: vendorStockDraft(startingVariants) });
  useDirtyGuard(!ok && JSON.stringify({f,photos,variantStocks}) !== JSON.stringify(initial.current)); // R3-B R8: unpublished product edits and variant stock
  const checkSparkCatalog = async () => {
    if (!sparkDraft || !sparkOutcomeUnknown || sparkReadbackBusy) return;
    setSparkReadbackBusy(true); setSparkReadbackMessage("");
    try {
      const value = await ctx.api("/api/vendor/products");
      const product = (Array.isArray(value?.products) ? value.products : []).find(row => String(row?.sku || "").toUpperCase() === String(sparkExpected.current?.sku || "").toUpperCase());
      if (!product || !sparkProductMatchesExpected(product, sparkExpected.current)) {
        setSparkReadbackMessage("HOWDI did not return a matching published product. No retry was sent; keep this draft blocked and check the catalog again later.");
        return;
      }
      const savedAsDraft = sparkExpected.current?.status === "draft";
      updateSparkShopDraftStatus(sparkDraftSession, sparkDraft.tempId, savedAsDraft ? "saved_draft" : "published");
      setSparkOutcomeUnknown(false); setSparkSavedDraft(savedAsDraft); setDidPublish(!savedAsDraft); setOk(true);
    } catch (error) {
      setSparkReadbackMessage(error?.message || "The catalog could not be checked. No retry was sent.");
    } finally { setSparkReadbackBusy(false); }
  };
  const publish = async (publishExisting = false, newProductStatus = "published") => {
    if (uploading || busy || sparkOutcomeUnknown) return;
    setErr(""); setStockErr(""); setStockNote(""); setDetailsSaved(false);
    if (!f.name.trim()) { setAdv(true); return setErr("Add a product name first."); } const price = Number(f.price); if (!Number.isFinite(price) || !(price > 0)) return setErr("Enter a price.");
    if (f.video && !/^https:\/\//i.test(f.video.trim())) return setErr("Use an HTTPS link for the maker video.");
    if (!Number.isInteger(Number(f.processingDays)) || Number(f.processingDays) < 1 || Number(f.processingDays) > 365) return setErr("Processing time must be between 1 and 365 whole days.");
    if ((!edit || !variantBacked) && (!Number.isSafeInteger(Number(f.stock || 0)) || Number(f.stock || 0) < 0)) return setErr("Enter a whole, non-negative stock quantity.");
    if (edit && variantBacked && publishExisting && variantStockDirty) return setErr("Save the variant stock changes first, then publish the product details.");
    setBusy(true);
    try {
      const body = { name: f.name.trim(), description: f.desc.trim(), price, ...(!edit ? { mrp: price, status: newProductStatus } : publishExisting === true ? { status: "published" } : {}), ...(!edit || !variantBacked ? { stock: Math.max(0, Math.floor(Number(f.stock || 0))) } : {}), variantOptions: { colors: f.colors, sizes: edit?.variantOptions?.sizes || sparkDraft?.variantOptions?.sizes || [] }, imageUrls: photos, sku: edit?.sku || sparkDraft?.sku || `${f.name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 24)}-${Date.now().toString().slice(-5)}`, category: f.category, subcategory: f.collection.trim(), videoUrl: f.video.trim(), processingDays: Number(f.processingDays), personalisationEnabled: f.personalisationEnabled, personalisationDetails: f.personalisationDetails.trim(), ...(!edit && draftVariants.length ? { variantMatrix: draftVariants.map(row => ({ ...row, imageUrls: [...photos] })) } : {}) };
      if (sparkDraft) sparkExpected.current = { sku: body.sku, name: body.name, price: body.price, stock: body.stock, status: newProductStatus, imageUrls: [...photos], variantMatrix: draftVariants };
      const receipt = edit
        ? await ctx.api(`/api/vendor/products/${encodeURIComponent(edit.id)}`, { method: "PUT", body: JSON.stringify(body) })
        : await ctx.api("/api/vendor/products", { method: "POST", body: JSON.stringify(body) });
      if (sparkDraft && (receipt?.status !== "success" || !receipt?.product?.id || !sparkProductMatchesExpected(receipt.product, sparkExpected.current))) {
        const unknown = Object.assign(new Error("The Product Studio did not confirm this product. No retry was sent; check the catalog before taking another action."), { outcomeUnknown: true });
        throw unknown;
      }
      if (sparkDraft) updateSparkShopDraftStatus(sparkDraftSession, sparkDraft.tempId, newProductStatus === "draft" ? "saved_draft" : "published");
      setSparkSavedDraft(Boolean(sparkDraft && newProductStatus === "draft"));
      setDidPublish(edit ? publishExisting === true : newProductStatus === "published");
      if (edit && variantBacked && !publishExisting) {
        initial.current = { ...initial.current, f, photos };
        setDetailsSaved(true);
      } else setOk(true);
    } catch (e) {
      const conflict = describeProductEditStockError(e);
      if (sparkDraft && (e?.outcomeUnknown || e?.sent === true || Number(e?.status) >= 500 || (Number(e?.status) === 409 && e?.code !== "VENDOR_ACTIVATION_REQUIRED"))) {
        updateSparkShopDraftStatus(sparkDraftSession, sparkDraft.tempId, "outcome_unknown");
        setSparkOutcomeUnknown(true);
        setSparkReadbackMessage(e.message || "HOWDI may have received this request. No retry was sent.");
      } else setErr(conflict.kind === "other" ? (e.message || "Couldn't publish. No automatic retry was sent.") : conflict.message);
    } finally { setBusy(false); }
  };
  const saveVariantStock = async () => {
    if (!edit?.id || !variantRows.length || stockBusy || busy || uploading || stockReadbackRequired) return;
    setErr(""); setStockErr(""); setStockNote("");
    const changed = variantRows.filter(row => String(variantStocks[String(row.id)] ?? row.stock ?? "0") !== String(committedVariantStocks.current[String(row.id)] ?? row.stock ?? "0"));
    if (!changed.length) return;
    const invalid = changed.find(row => !isValidVariantStock(variantStocks[String(row.id)]));
    if (invalid) return setStockErr(`Enter a whole stock quantity from 0 to 2,147,483,647 for ${[invalid.colour, invalid.size].filter(Boolean).join(" · ") || "this variant"}.`);
    setStockBusy(true);
    let savedCount = 0;
    try {
      for (const row of changed) {
        const variantId = String(row.id), stock = Number(variantStocks[variantId]);
        try {
          const result = await ctx.api(`/api/vendor/products/${encodeURIComponent(edit.id)}/stock`, { method: "PUT", body: { stock, variantId } });
          const receipt = parseVariantStockReceipt(result, { variantId, stock });
          const committed = { ...committedVariantStocks.current, [variantId]: String(stock) };
          committedVariantStocks.current = committed;
          initial.current = { ...initial.current, variantStocks: { ...initial.current.variantStocks, [variantId]: String(stock) } };
          setVariantRows(receipt.matrix);
          setVariantStocks(current => ({ ...current, [variantId]: String(stock) }));
          savedCount += 1;
        } catch (e) {
          const issue = describeVariantStockError(e, savedCount);
          setStockErr(issue.message);
          if (issue.uncertain || issue.kind === "variant_required") setStockReadbackRequired(true);
          break; // A failed/ambiguous variant stops the sequence; later variants are never sent automatically.
        }
      }
      if (savedCount) setStockNote(`${savedCount} variant stock update${savedCount === 1 ? " was" : "s were"} confirmed by HOWDI.`);
    } finally { setStockBusy(false); }
  };
  const refreshVariantStock = async () => {
    if (!edit?.id || stockBusy || busy) return;
    setStockBusy(true); setStockErr(""); setStockNote("Refreshing variant stock from your catalog…");
    try {
      const value = await ctx.api("/api/vendor/products");
      const product = (Array.isArray(value?.products) ? value.products : []).find(row => String(row?.id) === String(edit.id));
      if (!product || !Array.isArray(product.variantMatrix)) throw new Error("HOWDI did not return this product's variant stock. Try again later.");
      const remote = vendorStockDraft(product.variantMatrix);
      committedVariantStocks.current = remote;
      initial.current = { ...initial.current, variantStocks: remote };
      setVariantRows(product.variantMatrix);
      setVariantStocks(remote);
      setStockReadbackRequired(false);
      setStockNote("Variant stock refreshed from your catalog.");
    } catch (e) { setStockNote(""); setStockErr(e.message || "Variant stock could not be refreshed."); }
    finally { setStockBusy(false); }
  };
  if (sparkOutcomeUnknown) return <><ZCard><div style={{ display: "flex", flexDirection: "column", gap: 8 }}><ZPill kind="warn">Publish result not confirmed</ZPill><h2 className="sub-h">{f.name}</h2><p className="muted">No second publish request was sent. Check the authenticated vendor catalog for the exact Spark draft SKU before taking another action.</p>{sparkReadbackMessage && <ZNote kind="info">{sparkReadbackMessage}</ZNote>}<ZBtn disabled={sparkReadbackBusy} onClick={checkSparkCatalog}>{sparkReadbackBusy ? "Checking catalog…" : "Check current catalog"}</ZBtn></div></ZCard><ZBtn kind="sec" onClick={back}>Back to Spark drafts</ZBtn></>;
  if (ok) return <><ZCard><div style={{ display: "flex", flexDirection: "column", gap: 8 }}><ZPill kind="ok">{didPublish ? "Published" : "Saved"}</ZPill><h2 className="sub-h">{f.name}</h2><p className="muted">{sparkSavedDraft ? "Saved as a Shop draft. It is not published." : "It's in your catalog now."}</p></div></ZCard><ZBtn onClick={back}>{sparkSavedDraft ? "Back to catalog" : "Back to catalog"}</ZBtn></>;
  return <>
    {sparkDraft && <ZCard><div style={{ display: "flex", flexDirection: "column", gap: 10 }}><ZPill>Review Spark product draft</ZPill><p className="muted">Reviewing a Spark draft creates no Shop product. Save as Shop draft sends an unpublished product through the existing Shop API. Publish to Shop is a separate seller-confirmed action.</p><ZNote kind="info">English fields are persisted by the existing Shop API. Telugu and Hindi remain review-only until an approved translation contract is available.</ZNote></div></ZCard>}
    <div className={sparkDraft ? "bz04-spark-review-layout" : "bz04-spark-review-layout bz04-ordinary-product-layout"}>
    <div className="bz04-spark-media-column">
    <div className="photo-row">{photos.length ? photos.map((src,i) => <div key={`${src}:${i}`} style={{minWidth:0}}><ZPhoto ratio="1" src={src} label={`Photo ${i+1}`} /><button type="button" className="zk-link" style={{aspectRatio:"auto",minHeight:24}} disabled={busy || uploading} aria-label={`Remove photo ${i+1}`} onClick={() => setPhotos(p => p.filter((_,n) => n !== i))}>Remove</button></div>) : [0,1,2].map(i => <ZPhoto key={i} ratio="1" label={`Photo ${i+1}`} />)}<button type="button" className="addtile" disabled={uploading || busy || photos.length >= 12} onClick={() => photoInput.current?.click()}>{ZI.plus}{uploading ? "Uploading…" : "Add"}</button><input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Product photo" hidden onChange={upload} /></div>
    {!sparkDraft && <ZCard><div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <span className="sugg-k">{ZI.spark}SPARK SUGGESTS · FROM YOUR PHOTOS <PreviewTag /></span>
      <b style={{ fontSize: 18 }}>{SUGGEST.name}</b><p className="muted" style={{ fontSize: 14, color: "var(--z-ink2)" }}>{SUGGEST.desc}</p>
      <div className="tagrow">{SUGGEST.tags.map((t) => <span key={t}>{t}</span>)}</div>
      <div className="pair"><ZBtn onClick={() => { setDetailsSaved(false); setF((x) => ({ ...x, name: SUGGEST.name, desc: SUGGEST.desc })); }}>Use</ZBtn><ZBtn kind="sec" onClick={() => { setAdv(true); setTimeout(() => document.getElementById("bz04-name")?.focus(), 0); }} style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)" }}>Edit</ZBtn></div>
    </div></ZCard>}
    {sparkDraft && <ZCard><ZSection title="Copy review"><div style={{ display: "flex", flexDirection: "column", gap: 10 }}><div><b>English · sent to Shop</b><p>{f.name || "No English title"}</p><p className="muted">{f.desc || "No English description"}</p></div>{[["Telugu",sparkDraft.translations?.te],["Hindi",sparkDraft.translations?.hi]].map(([language,copy])=><div key={language}><b>{language} · review draft only</b><p>{copy?.title || "No title provided"}</p><p className="muted">{copy?.description || "No description provided"}</p></div>)}</div></ZSection>
      {draftVariants.length > 0 && <ZSection title={`Variants · ${draftVariants.length}`}><div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{draftVariants.map((row,index)=><ZRow key={`${row.sku}-${index}`} title={row.sku} sub={`${[row.colour,row.size].filter(Boolean).join(" · ") || "Variant"} · ${row.status || "active"}`} right={`${rupee(row.price)} · ${Number(row.stock).toLocaleString("en-IN")} stock`} />)}<ZNote kind="info">Available product stock: {draftVariants.filter(row=>String(row.status||"active").toLowerCase()==="active").reduce((sum,row)=>sum+Number(row.stock||0),0).toLocaleString("en-IN")}</ZNote></div></ZSection>}
    </ZCard>}
    </div>
    <div className="bz04-spark-details-column">
    <ZCard><div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {adv && <>
        <ZField label="Name"><ZInput id="bz04-name" value={f.name} onChange={set("name")} /></ZField>
        <ZField label="Description"><ZArea value={f.desc} onChange={set("desc")} /></ZField>
        <ZField label="Category"><select className="zk-input" value={f.category} onChange={set("category")}>{[...new Set([...CATS,f.category])].map(c => <option key={c}>{c}</option>)}</select></ZField>
        <ZField label="Collection / subcategory" hint="Products with the same name appear together in your catalogue collections."><ZInput value={f.collection} maxLength={120} onChange={set("collection")} /></ZField>
        <ZField label="Maker video (HTTPS URL)"><ZInput type="url" value={f.video} maxLength={1000} onChange={set("video")} /></ZField>
        <ZField label="Processing days"><ZInput inputMode="numeric" value={f.processingDays} onChange={set("processingDays")} /></ZField>
        <ZToggle label="Allow personalisation" on={f.personalisationEnabled} onChange={v => { setDetailsSaved(false); setF(x => ({...x,personalisationEnabled:v})); }}/>{f.personalisationEnabled && <ZField label="Personalisation instructions"><ZArea value={f.personalisationDetails} maxLength={1500} onChange={set("personalisationDetails")} /></ZField>}
        <hr />
      </>}
      <div className="pair"><ZField label="Price"><ZInput value={f.price} onChange={set("price")} inputMode="numeric" placeholder="₹" /></ZField>{!variantBacked && <ZField label="Stock"><ZInput value={f.stock} onChange={set("stock")} inputMode="numeric" /></ZField>}</div>
      {variantBacked && edit && <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <ZNote kind="info">Stock is tracked per variant. The parent quantity is the active variant total ({activeAggregate.toLocaleString("en-IN")}); changing product details will leave variant stock unchanged.</ZNote>
        {variantRows.length ? <>
          {variantRows.map((row) => {
            const label = [row.colour, row.size].filter(Boolean).join(" · ") || row.sku || "Product option";
            return <ZField key={String(row.id)} label={`Stock · ${label}`} hint={`${String(row.status || "active").replaceAll("_", " ")} · current ${Number(row.stock || 0).toLocaleString("en-IN")}`}>
              <ZInput aria-label={`Stock for ${label}`} value={variantStocks[String(row.id)] ?? String(row.stock ?? 0)} inputMode="numeric" disabled={stockBusy || busy || uploading || stockReadbackRequired} onChange={(event) => { setStockErr(""); setStockNote(""); setVariantStocks(current => ({ ...current, [String(row.id)]: event.target.value })); }} />
            </ZField>;
          })}
          <ZBtn kind="sec" disabled={stockBusy || busy || uploading || stockReadbackRequired || !variantStockDirty} onClick={saveVariantStock}>{stockBusy ? "Saving variant stock…" : "Save variant stock"}</ZBtn>
          {stockReadbackRequired && <ZBtn kind="sec" disabled={stockBusy || busy} onClick={refreshVariantStock}>Refresh variant stock</ZBtn>}
        </> : <><ZNote kind="warn">This product has variant options, but its variant stock rows were not returned. Refresh the catalog before changing stock.</ZNote><ZBtn kind="sec" disabled={stockBusy || busy} onClick={refreshVariantStock}>{stockBusy ? "Refreshing…" : "Refresh variant stock"}</ZBtn></>}
      </div>}
      <hr />
      <div><b style={{ fontSize: 14 }}>Colour</b><div className="swatch" style={{ marginTop: 8 }}>
        {f.colors.map((c) => <button key={c} className="on" onClick={() => { setDetailsSaved(false); setF((x) => ({ ...x, colors: x.colors.filter((y) => y !== c) })); }} aria-label={`Remove ${c}`}>{c}</button>)}
        {newC === null ? <button className="plus" aria-label="Add colour" onClick={() => setNewC("")}>{ZI.plus}</button> : <input autoFocus value={newC} placeholder="Colour" onChange={(e) => setNewC(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && newC.trim()) { setDetailsSaved(false); setF((x) => ({ ...x, colors: [...x.colors, newC.trim()] })); setNewC(null); } }} onBlur={() => { if (newC.trim()) { setDetailsSaved(false); setF((x) => ({ ...x, colors: [...x.colors, newC.trim()] })); } setNewC(null); }} />}
      </div></div>
      <hr />
      <div className="tog"><span><b>Made to order</b><small>Available stock remains authoritative</small></span><ZToggle on={false} onChange={() => setErr("Ordering past available stock is not supported. Use processing days and personalisation for made-on-request details.")} label="Made to order" /></div>
    </div></ZCard>
    {detailsSaved && <ZNote kind="ok">Product details saved. Variant stock was left unchanged.</ZNote>}
    {err && <ZNote kind="err">{err}</ZNote>}
    {stockErr && <ZNote kind="err">{stockErr}</ZNote>}
    {stockNote && <ZNote kind={stockNote.startsWith("Refreshing") ? "info" : "ok"}>{stockNote}</ZNote>}
    <ZBtn disabled={busy || uploading || stockBusy || sparkOutcomeUnknown} onClick={() => publish(false)}>{busy ? "Saving…" : edit ? "Save changes" : sparkDraft ? "Publish to Shop" : "Publish"}</ZBtn>
    {sparkDraft && <ZBtn kind="sec" disabled={busy || uploading || stockBusy || sparkOutcomeUnknown} onClick={() => publish(false, "draft")}>{busy ? "Saving…" : "Save as Shop draft"}</ZBtn>}
    {edit?.status === "draft" && <ZBtn kind="sec" disabled={busy || uploading || stockBusy} onClick={() => publish(true)}>Publish</ZBtn>}
    </div>
    </div>
  </>;
}

// ---- BZ05 Orders ----------------------------------------------------------------------------------------------------------
export function BZ05({ go, back, say, ctx }) {
  return <S id="BZ05" title="Orders" onBack={back}><VendorGate ctx={ctx} go={go}>{vendor => <Orders back={back} say={say} ctx={ctx} vendor={vendor} activationVerified />}</VendorGate></S>;
}
function Orders({ back, say, ctx, vendor, activationVerified }) {
  const o = useVendorOrders(ctx); const returns = useLoad(ctx, "/api/vendor/returns", d => d.returns || []); const [tab, setTab] = useState("new"); const [busy, setBusy] = useState(""); const [err, setErr] = useState(""); const [detail, setDetail] = useState(null);
  const fulfilmentWriteAvailable = shopWriteAvailable("vendorFulfilment");
  const list = o.data || [];
  const by = (s) => list.filter((x) => orderStage(x) === s);
  const tabs = [["new", `New (${by("new").length})`], ["packing", "Packing"], ["shipped", "Shipped"], ["returns", "Returns"]];
  const shown = tab === "returns" ? [] : by(tab);
  const updateStatus = async (ord, target) => {
    if (!shopWriteAvailable("vendorFulfilment")) { setErr(SHOP_S3_WRITE_BLOCKER.message); return; }
    setErr(""); setBusy(String(ord.id));
    try {
      const result = await ctx.api(`/api/vendor/orders/${encodeURIComponent(ord.id)}/status`, { method: "PUT", body: { status: target } });
      if (!vendorActionResultConfirmed(result, target)) throw new Error("The server response did not confirm this fulfilment action. Orders are being refreshed; do not submit it again until they reload.");
      setDetail(null);
      setTab("packing");
      o.reload();
    } catch (e) {
      // A lost response can happen after a transaction committed. Re-read the server state;
      // never replay the write automatically or claim it succeeded without confirmation.
      setErr(e.message || "Couldn't confirm the fulfilment update. Orders are being refreshed.");
      o.reload();
    } finally { setBusy(""); }
  };
  const canFulfil = (ord, target) => fulfilmentWriteAvailable && canFulfilVendorOrder(ord, target, { vendor, activationVerified });
  const pendingTarget = pendingVendorAction;
  const trackingHref = value => { try { const u = new URL(String(value || "")); return u.protocol === "https:" ? u.href : ""; } catch { return ""; } };
  return <>
    <ZChips scroll items={tabs} value={tab} onChange={setTab} />
    {err && <ZNote kind="err">{err}</ZNote>}
    {o.loading ? <Loading /> : o.err ? <ErrorBox msg={o.err} onRetry={o.reload} /> : tab === "returns" ? <>{returns.loading ? <Loading label="Loading return requests…"/> : returns.err ? <ErrorBox msg={returns.err} onRetry={returns.reload}/> : !returns.data?.length ? <Empty title="No return requests" sub="Requests for your existing orders appear here."/> : <ZList>{returns.data.map((r,i) => <ZRow key={r.id || i} title={`Order ${r.order_number || "return"}`} sub={<>{String(r.reason_text || r.reason_code || r.return_type || "Return request").slice(0,500)}<br/>{dTime(r.created_at)}</>} right={<ZPill>{String(r.status || "REQUESTED").replace(/_/g," ")}</ZPill>}/>)}</ZList>}<ZNote>Existing commerce return records are read-only here. Return approval, courier booking and refunds need the configured order-domain service; viewing a request does not issue a refund.</ZNote></>
      : shown.length === 0 ? <Empty title={`No ${tab} orders`} sub="New orders appear here as buyers check out." />
      : <ZCard pad={false}>{shown.map((ord) => <div className="ob" key={ord.id}>
        <div className="oc-top"><ZAvatar name={ord.customerName} size={44} /><span className="zk-rt"><b>{firstName(ord.customerName)} · {itemCount(ord)} item{itemCount(ord) === 1 ? "" : "s"}</b><small>{itemNames(ord)} · {dTime(ord.createdAt)}</small></span><span className="oc-amt"><b>{rupee(ord.vendorTotal || ord.grandTotal)}</b><small>{tab === "new" ? "New" : tab === "packing" ? "Packing" : "Shipped"}</small></span></div>
        <div className="btnpair"><ZBtn kind="sec" icon={RI.file} style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)" }} onClick={() => setDetail(ord)}>Order details</ZBtn>{pendingTarget(ord) && <ZBtn disabled={busy === String(ord.id) || !canFulfil(ord, pendingTarget(ord))} onClick={() => updateStatus(ord, pendingTarget(ord))}>{busy === String(ord.id) ? "Saving…" : !fulfilmentWriteAvailable ? pendingTarget(ord) === "ACCEPTED" ? "Accept unavailable" : "Pack unavailable" : pendingTarget(ord) === "ACCEPTED" ? "Accept order" : "Mark packed"}</ZBtn>}{pendingTarget(ord) && !fulfilmentWriteAvailable && <ZNote kind="warn">{SHOP_S3_WRITE_BLOCKER.message} Accept and Pack stay read only until the backend reopens this route.</ZNote>}{pendingTarget(ord) && fulfilmentWriteAvailable && !canFulfil(ord, pendingTarget(ord)) && <ZNote kind="info">Fulfilment is unavailable until the vendor service returns an explicit action permission and confirmed payment/COD state for this order.</ZNote>}</div>
      </div>)}</ZCard>}
    {detail && <ZSheet title={`Order ${detail.orderNumber || "details"}`} sub="Authenticated vendor order projection" onClose={() => setDetail(null)}>
      <ZKeyVal rows={[["Order status", String(detail.status || "—").replaceAll("_", " ")], ["Payment status", String(detail.paymentStatus || "—").replaceAll("_", " ")], ["Payment confirmation", detail.confirmationState ? String(detail.confirmationState).replaceAll("_", " ") : "Not returned by the vendor API"], ["Payment method", detail.paymentMethod || "—"], ["Vendor line total", rupee(detail.vendorTotal)], ["Placed", dTime(detail.createdAt)]]} />
      {detail.confirmationState === "CONFIRMED_SIMULATED" && detail.paymentStatus === "SIMULATED" && <ZNote kind="info">TEST payment simulation only. No funds were collected or settled.</ZNote>}
      {detail.confirmationState === "CONFIRMED_COD" && detail.paymentMethod === "COD" && detail.paymentStatus === "PENDING" && <ZNote kind="info">COD is confirmed for fulfilment; this does not mean cash was collected.</ZNote>}
      <ZSection title="Items">{(detail.items || []).map(item => <ZRow key={item.id} title={`${item.name || "Item"} × ${item.qty || 1}`} sub={[item.variant, item.selectedColour, item.selectedSize, item.sku && `SKU ${item.sku}`].filter(Boolean).join(" · ")} right={String(item.status || "NEW").replaceAll("_", " ")} />)}</ZSection>
      <ZSection title="Shipment status & recorded milestones">{(detail.shipments || []).length ? detail.shipments.map((shipment, index) => {
        const milestones = [["Accepted", shipment.acceptedAt], ["Packed", shipment.packedAt], ["Shipped", shipment.shippedAt], ["Delivered", shipment.deliveredAt]]
          .filter(([, at]) => at && Number.isFinite(Date.parse(at)));
        return <ZCard key={shipment.id || index}>
        <ZRow title={String(shipment.status || "Status unavailable").replaceAll("_", " ")} sub={[shipment.courierName, shipment.provider, shipment.trackingStatus].filter(Boolean).join(" · ") || "No carrier update returned"} />
        {shipment.awbCode && <ZRow title="Tracking reference" right={shipment.awbCode} />}
        {shipment.lastTrackedAt && <ZRow title="Last carrier update" right={dTime(shipment.lastTrackedAt)} />}
        {milestones.map(([label, at]) => <ZRow key={label} title={label} right={dTime(at)} />)}
        {trackingHref(shipment.trackingUrl) && <a href={trackingHref(shipment.trackingUrl)} target="_blank" rel="noopener noreferrer">Open carrier tracking</a>}
        <VendorShipmentEventHistory key={`${moduleSessionKey(ctx)}:${shipment.id || index}`} ctx={ctx} shipment={shipment} />
      </ZCard>}) : <Empty title="No shipment timeline yet" sub="Shipment details appear after the server creates a shipment." />}</ZSection>
      <ZNote>HOWDI must receive provider evidence before a vendor can mark an order shipped or delivered. This dashboard cannot create carrier scans or delivery confirmations.</ZNote>
      <ZNote>Customer receipt confirmation is recorded in the customer’s own order history and is not part of this Vendor response.</ZNote>
      {pendingTarget(detail) && <ZBtn disabled={busy === String(detail.id) || !canFulfil(detail, pendingTarget(detail))} onClick={() => updateStatus(detail, pendingTarget(detail))}>{busy === String(detail.id) ? "Saving…" : !fulfilmentWriteAvailable ? pendingTarget(detail) === "ACCEPTED" ? "Accept unavailable" : "Pack unavailable" : pendingTarget(detail) === "ACCEPTED" ? "Accept order" : "Mark packed"}</ZBtn>}
      {pendingTarget(detail) && !fulfilmentWriteAvailable && <ZNote kind="warn">{SHOP_S3_WRITE_BLOCKER.message} The server projection may include per-order action grants, but the global C29 S3 gate refuses the write.</ZNote>}
      {pendingTarget(detail) && fulfilmentWriteAvailable && !canFulfil(detail, pendingTarget(detail)) && <ZNote kind="info">This order cannot be advanced until the API confirms active vendor access, the exact item/order status, payment or COD confirmation, and the action grant.</ZNote>}
    </ZSheet>}
    <ZNote icon={RI.truck}><span><b style={{ display: "block", color: "var(--z-ink)", fontSize: 14 }}>Pickup by Shiprocket — planned</b>Courier pickup isn't live yet. For now, drop off or deliver locally.</span></ZNote>
    <ZBtn kind="sec" style={{ color: "var(--z-ink)", borderColor: "var(--z-line2)" }} onClick={back}>Back to Business OS</ZBtn>
  </>;
}

function VendorShipmentEventHistory({ ctx, shipment }) {
  const scope = moduleSessionKey(ctx);
  const [events, setEvents] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef({ id: 0, controller: null, inFlight: false });
  useEffect(() => () => {
    request.current.id += 1;
    request.current.controller?.abort();
    request.current.controller = null;
    request.current.inFlight = false;
  }, [scope, shipment?.id]);

  const loadEvents = async () => {
    if (request.current.inFlight || !shipment?.id || !moduleSessionReady(ctx) || moduleSessionKey(ctx) !== scope) return;
    request.current.inFlight = true;
    request.current.controller?.abort();
    const controller = new AbortController();
    const requestId = ++request.current.id;
    request.current.controller = controller;
    setLoading(true);
    setError("");
    const stillCurrent = () => request.current.id === requestId && moduleSessionReady(ctx) && moduleSessionKey(ctx) === scope;
    try {
      const response = await ctx.api(`/api/vendor/shipments/${encodeURIComponent(shipment.id)}/events`, { signal: controller.signal });
      const parsed = parseVendorShipmentEvents(response);
      if (stillCurrent()) setEvents(parsed);
    } catch (e) {
      if (stillCurrent() && e?.name !== "AbortError") setError(e?.message || "Shipment event history could not be loaded.");
    } finally {
      if (stillCurrent()) {
        request.current.inFlight = false;
        request.current.controller = null;
        setLoading(false);
      }
    }
  };

  return <div>
    <ZNote kind="info">Shipment event history is loaded from the vendor-scoped, read-only event endpoint.</ZNote>
    <ZBtn kind="sec" disabled={loading || !shipment?.id || !moduleSessionReady(ctx)} onClick={loadEvents}>{loading ? "Loading recorded events…" : events === null ? "Load recorded events" : "Refresh recorded events"}</ZBtn>
    {error && <ZNote kind="err">{error}</ZNote>}
    {error && <ZBtn kind="sec" disabled={loading} onClick={loadEvents}>Try again</ZBtn>}
    {events?.length === 0 && <ZNote>No shipment events have been recorded for this shipment.</ZNote>}
    {events?.length > 0 && <ZSection title="Recorded shipment events">{events.map(event => <ZRow key={event.id} title={event.status.replaceAll("_", " ")} sub={event.note || undefined} right={dTime(event.createdAt)} />)}</ZSection>}
  </div>;
}

const escapeSlip = value => String(value || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function printPackingSlip(order) {
  const reference = String(order.orderNumber || "Order");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Packing slip</title></head><body><h1>Packing slip</h1><p>Order ${escapeSlip(reference)}</p><p>Internal packing summary — not a carrier label or dispatch confirmation.</p><table><thead><tr><th>Item</th><th>Quantity</th></tr></thead><tbody>${(order.items || []).map(item => `<tr><td>${escapeSlip(item.name)}</td><td>${escapeSlip(item.qty)}</td></tr>`).join("")}</tbody></table></body></html>`;
  const url = URL.createObjectURL(new Blob([html], {type:"text/html"}));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = `packing-${reference.replace(/[^a-zA-Z0-9_-]/g, "_")}.html`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
}

// ---- BZ06 Store design (local preview) ------------------------------------------------------------------------------------
export function BZ06({ go, back, say, ctx }) {
  return <S id="BZ06" title="Store design" onBack={back} right={<button className="zk-link" onClick={() => go("BZ07")}>Domain</button>}><VendorGate ctx={ctx} go={go}>{(v) => <Design v={v} go={go} say={say} ctx={ctx} />}</VendorGate></S>;
}
function Design({ v, go, ctx }) {
  const r=useLoad(ctx,"/api/v1/vibes/storefront/settings",d=>d.settings || {});
  const [theme,setTheme]=useState("Calm"),[draft,setDraft]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(null);
  useDirtyGuard(draft!==null);
  if(r.loading)return <Loading label="Loading storefront presentation…"/>;
  if(r.err)return <ErrorBox msg={r.err} onRetry={r.reload}/>;
  const source=r.data || {},f=draft || {enabled:source.enabled!==false,headline:source.headline || "",bio:source.bio || "",coverUrl:source.cover_url || "",featuredVibeId:source.featured_vibe_id || null,showSeenInVibes:source.show_seen_in_vibes!==false,showBestSellers:source.show_best_sellers!==false,showRecentVibes:source.show_recent_vibes!==false,showLearning:source.show_learning!==false,showServices:source.show_services!==false,productLimit:source.product_limit || 24};
  const change=(key,value)=>setDraft({...f,[key]:value});
  const publish=async()=>{
    if(busy)return;
    if(f.coverUrl && !/^https:\/\//i.test(f.coverUrl.trim()))return setMessage({bad:true,text:"Use an HTTPS image URL for the store cover."});
    const handle=commerceHandle(ctx.user?.public_username);
    if(!handle)return setMessage({bad:true,text:"Set your public @username before publishing a storefront."});
    setBusy(true);setMessage(null);
    try{
      const d=await ctx.api("/api/v1/vibes/storefront/settings",{method:"PATCH",body:{...f,coverUrl:f.coverUrl.trim(),headline:f.headline.trim(),bio:f.bio.trim()}});
      if(!d.settings)throw Error("The saved storefront settings were not confirmed.");
      setDraft(null);r.reload();
      try{const published=await ctx.api(`/api/v1/vibes/storefront/${encodeURIComponent(handle)}`);if(!published.storefront)throw Error("Public storefront not returned");setMessage({text:f.enabled?"Storefront presentation published. Your catalogue remains separate from checkout and fulfillment.":"Storefront settings saved."});}
      catch(e){setMessage({bad:true,text:f.enabled?"Settings saved, but your public creator/storefront profile is not available yet. The shared profile must be provisioned before this presentation can be published.":"Storefront is hidden. Settings saved."});}
    }catch(e){setMessage({bad:true,text:e.message || "Your storefront presentation could not be saved."});}finally{setBusy(false);}
  };
  return <>
    <ZCard><div style={{ display: "grid", gap: 10 }}><div><b style={{ fontSize: 16 }}>Website template studio</b><p className="muted" style={{ marginTop: 4 }}>Choose a free layout, customize the page, preview it, and save a draft on this device.</p></div><ZNote kind="info">This website draft is separate from your Shop presentation. Saving it does not publish a website, change inventory, or configure a domain.</ZNote><ZBtn kind="sec" onClick={() => go("WEB003")}>Choose a website template</ZBtn></div></ZCard>
    <ZNote>Updates below affect the existing shared creator/storefront presentation: headline, story, cover and supported sections. Theme previews stay on this device; no custom domain or new public website is created.</ZNote>
    <div className="storecard"><div className="cover">{f.coverUrl?<img src={f.coverUrl} alt="Store cover" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:"[Cover photo]"}</div><div className="id"><ZAvatar name={v.businessName} size={34}/><span><b>{v.businessName}</b><small>{f.headline || "Your tagline"}</small></span><em>PREVIEW</em></div><div className="sk"><i/><i/><i/></div></div>
    <div className="themes">{["Calm","Classic","Bold"].map(t=><button key={t} disabled={busy} className={theme===t?"on":""} onClick={()=>setTheme(t)}><i><s/><s/><s/></i>{t}</button>)}</div>
    <ZCard><div style={{display:"grid",gap:12}}><ZField label="Store headline"><ZInput value={f.headline} maxLength={120} disabled={busy} onChange={e=>change("headline",e.target.value)} placeholder="Handmade in your town"/></ZField><ZField label="Maker story"><ZArea value={f.bio} maxLength={280} disabled={busy} onChange={e=>change("bio",e.target.value)}/></ZField><ZField label="Cover image URL"><ZInput type="url" value={f.coverUrl} maxLength={1000} disabled={busy} onChange={e=>change("coverUrl",e.target.value)}/></ZField><ZToggle label="Public storefront enabled" on={f.enabled} onChange={on=>!busy&&change("enabled",on)}/></div></ZCard>
    <ZCard pad={false}><div style={{padding:"14px 14px 4px"}}><b style={{fontSize:14}}>Sections</b></div>{[["showSeenInVibes","Seen in Vibes"],["showBestSellers","Best sellers"],["showRecentVibes","Recent Vibes"],["showLearning","Learning"],["showServices","Services"]].map(([key,label])=><div key={key} className="zk-row"><span className="zk-rt"><b style={{fontSize:15}}>{label}</b></span><ZToggle on={f[key]} onChange={on=>!busy&&change(key,on)} label={label}/></div>)}</ZCard>
    {message&&<ZNote kind={message.bad?"warn":"ok"}>{message.text}</ZNote>}<ZBtn disabled={busy} onClick={publish}>{busy?"Saving…":"Publish presentation"}</ZBtn>
  </>;
}
