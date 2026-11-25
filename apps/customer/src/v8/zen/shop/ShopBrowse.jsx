import ContentReport from "../ContentReport.jsx";
import ProductReviews from "./ProductReviews.jsx";
import { WishlistAction } from "./ShopWishlist.jsx";
// SH01 Home · SH02 Search results · SH03 Product — Zen V2. Data: GET /api/shop/catalogue/products(/:id), POST /api/shop/cart/validate.
import { useMemo, useState } from "react";
import { ZI, ZSection, ZSearch, ZChips, ZCard, ZBtn, ZLink, ZPill, ZSheet, ZRadio, ZInput, ZField, ZRow, ZAvatar, ZNote, money } from "../ZenKit.jsx";
import { Screen, BagButton, useLoad, Loading, ErrorBox, Empty, Tile, makerName } from "./shared.jsx";
import { sessionBag } from "./sessionBag.mjs";
import { FollowedMakers, MakerVideo, VoiceProductSearch } from "./ShopDiscovery.jsx";

const CATS = ["Handmade", "Crochet", "Handloom", "Home", "Gifts"];
const COLOURS = ["Cream", "Indigo", "Sky", "Black", "White", "Red", "Green", "Yellow"];
const SORTS = [["newest", "Newest"], ["price_asc", "Price: low to high"], ["price_desc", "Price: high to low"], ["relevance", "Best match"]];
const qs = (o) => { const p = new URLSearchParams(); Object.entries(o).forEach(([k, v]) => { if (v !== "" && v != null && v !== false) p.set(k, String(v)); }); return p.toString(); };

export function SH01({ go, ctx, say }) {
  const [q, setQ] = useState("");
  const [sheet, setSheet] = useState("");
  const [cat, setCat] = useState("Handmade"); // A1 SH01: the proof shows the first category chip pre-selected
  const newest = useLoad(() => ctx.api(`/api/shop/catalogue/products?${qs({ sort: "newest", limit: 12 })}`), [ctx]);
  const cheap = useLoad(() => ctx.api(`/api/shop/catalogue/products?${qs({ maxPrice: 199, sort: "newest", limit: 8 })}`), [ctx]);
  const search = (term, extra = {}) => go("SH02", { q: term, ...extra });
  const open = (p) => go("SH03", { id: p.id });
  return (
    <Screen id="SH01" kicker="SHOP" title="Handmade, nearby" right={<BagButton go={go} />}>
      <ZSearch value={q} onChange={setQ} placeholder="Search crochet, handloom, gifts" onSubmit={(v) => v.trim() && search(v.trim())} onMic={() => setSheet("voice")} />
      <ZChips scroll items={CATS} value={cat} onChange={(c) => {
        setCat(c);
        const actual = (newest.data?.facets?.categories || []).find(x => x.name.toLowerCase() === c.toLowerCase());
        actual ? search("", { category: actual.name, title: actual.name }) : search(c);
      }} />
      <ZSection title="Made for you" action="See all" onAction={() => search("")}>
        {newest.status === "loading" ? <Loading label="Loading handmade pieces…" /> : newest.status === "error" ? <ErrorBox msg={newest.error} onRetry={newest.reload} />
          : !(newest.data?.products || []).length ? <Empty title="Nothing listed yet" sub="New handmade pieces from makers will show up here." />
          : <div className="zs-hrow">{newest.data.products.map((p) => <Tile key={p.id} p={p} onClick={() => open(p)} />)}</div>}
      </ZSection>
      <ZSection title="Under ₹199" action="See all" onAction={() => search("", { maxPrice: 199, title: "Under ₹199" })}>
        {cheap.status === "loading" ? <Loading /> : cheap.status === "error" ? <ErrorBox msg={cheap.error} onRetry={cheap.reload} />
          : !(cheap.data?.products || []).length ? <Empty title="Nothing under ₹199 right now" />
          : <div className="zs-grid zs-fixed">{cheap.data.products.slice(0, 4).map((p) => <Tile key={p.id} p={p} showMaker={false} onClick={() => open(p)} />)}</div>}
      </ZSection>
      <ZCard onClick={() => setSheet("following")}>
        <ZRow avatar={<ZAvatar name="M" size={40} />} title="Makers you follow" sub="Published pieces from people you follow" chev tile={false} />
      </ZCard>
    <ZLink onClick={() => go("SH13")}>Your wishlist</ZLink>
      <ZLink onClick={() => go("SH11")}>Open a grocery store</ZLink>
      <ZLink onClick={() => go("SH12")}>Your grocery orders</ZLink>
      <ZLink onClick={() => go("BZ02")}>Seller workspace</ZLink>
      {sheet === "following" && <FollowedMakers ctx={ctx} go={go} onClose={() => setSheet("")} />}
      {sheet === "voice" && <VoiceProductSearch onClose={() => setSheet("")} onSearch={words => { setQ(words); setSheet(""); search(words); }} />}
    </Screen>
  );
}

export function SH02({ go, back, replace, ctx, say, params }) {
  // R3-B: filters live in this screen's stack entry (params.filters) so product → Back restores them.
  const defaults = { q: params.q || "", category: params.category || "", subcategory: "", creator: params.creator || "", minPrice: "", maxPrice: params.maxPrice || "", colour: "", inStock: false, sort: params.q ? "relevance" : "newest", offset: 0 };
  const [f, setFilters] = useState({ ...defaults, ...params.filters });
  const setF = next => setFilters({ ...next, offset: 0 });
  const [sheet, setSheet] = useState("");
  const [draft, setDraft] = useState(f);
  const key = JSON.stringify(f);
  const res = useLoad(() => ctx.api(`/api/shop/catalogue/products?${qs({ ...f, sort: f.sort === "relevance" && !f.q.trim() ? "newest" : f.sort, limit: 24 })}`), [ctx, key]);
  const list = res.data?.products || [];
  const categories = res.data?.facets?.categories || [];
  const selectedCategory = categories.find(c => c.name === f.category);
  const total = Number(res.data?.total ?? list.length);
  const title = f.creator ? `Pieces by @${f.creator}` : f.q ? `“${f.q}”` : f.subcategory || f.category || (f.maxPrice && !f.minPrice ? `Under ₹${f.maxPrice}` : "All handmade");
  const apply = () => { setF(draft); setSheet(""); };
  const priceOn = f.minPrice || f.maxPrice;
  return (
    <Screen id="SH02" title={title} onBack={back} right={<BagButton go={go} />}>
      <ZLink onClick={() => go("SH13")}>Your wishlist</ZLink>
      <div className="zs-filters" role="group" aria-label="Filters">
        <button type="button" className={priceOn ? "on" : ""} onClick={() => { setDraft(f); setSheet("price"); }}>Price {ZI.down}</button>
        <button type="button" className={f.colour ? "on" : ""} onClick={() => { setDraft(f); setSheet("colour"); }}>{f.colour || "Colour"} {ZI.down}</button>
        <button type="button" onClick={() => setSheet("nearby")}>Made nearby</button>
        <button type="button" className={f.inStock ? "on" : ""} aria-pressed={f.inStock} onClick={() => setF({ ...f, inStock: !f.inStock })}>Ready to ship</button>
      </div>
      <ZLink onClick={() => setSheet("category")}>{f.subcategory || f.category || "Browse categories"}</ZLink>
      {f.creator && <ZPill>By @{f.creator}</ZPill>}
      <div className="zs-meta"><span>{res.status === "ready" ? `${total} result${total === 1 ? "" : "s"}${list.length ? ` · ${Number(f.offset) + 1}–${Number(f.offset) + list.length}` : ""}` : "Searching…"}</span>
        <button type="button" onClick={() => { setDraft(f); setSheet("sort"); }}>{ZI.sort} {SORTS.find((s) => s[0] === f.sort)?.[1] || "Sort"}</button></div>
      {res.status === "loading" ? <Loading label="Finding pieces…" /> : res.status === "error" ? <ErrorBox msg={res.error} onRetry={res.reload} />
        : !list.length ? <Empty title="No matches" sub="Try a different word or clear a filter." action="Clear filters" onAction={() => setF({ ...defaults, q: "", category: "", subcategory: "", creator: "", minPrice: "", maxPrice: "", colour: "", inStock: false, sort: "newest" })} />
        : <div className="zs-grid">{list.map((p) => <Tile key={p.id} p={p} onClick={() => { replace("SH02", { ...params, filters: f }); go("SH03", { id: p.id }); }} />)}</div>}
      {res.status === "ready" && (Number(f.offset) > 0 || res.data?.hasMore) && <div className="zs-two">
        <ZBtn kind="sec" disabled={!Number(f.offset)} onClick={() => setFilters({ ...f, offset: Math.max(0, Number(f.offset) - 24) })}>Previous products</ZBtn>
        <ZBtn kind="sec" disabled={!res.data?.hasMore} onClick={() => setFilters({ ...f, offset: Number(f.offset) + 24 })}>More products</ZBtn>
      </div>}
      {sheet === "category" && <ZSheet title="Categories" onClose={() => setSheet("")}>
        <ZRadio value={f.category} items={[["", "All categories"], ...categories.map(c => [c.name, `${c.name} (${c.count})`])]} onChange={category => { setF({ ...f, category, subcategory: "" }); }} />
        {selectedCategory?.subcategories?.length > 0 && <ZRadio value={f.subcategory} items={[["", "All in this category"], ...selectedCategory.subcategories.map(c => [c.name, `${c.name} (${c.count})`])]} onChange={subcategory => setF({ ...f, subcategory })} />}
        {res.status === "error" && <ErrorBox msg={res.error} onRetry={res.reload} />}
        <ZBtn onClick={() => setSheet("")}>Show products</ZBtn>
      </ZSheet>}
      {sheet === "nearby" && <ZSheet title="Made nearby" onClose={() => setSheet("")}>
        <ZNote kind="info">Location-based catalogue filtering is not connected yet. Your location has not been requested or shared. Browse a maker's storefront or use a category to narrow the catalogue.</ZNote>
        <ZBtn kind="sec" onClick={() => setSheet("category")}>Browse categories</ZBtn>
      </ZSheet>}
      {sheet === "price" && <ZSheet title="Price" onClose={() => setSheet("")}>
        <div className="zs-two"><ZField label="Min ₹"><ZInput inputMode="numeric" value={draft.minPrice} onChange={(e) => setDraft({ ...draft, minPrice: e.target.value.replace(/\D/g, "") })} /></ZField>
          <ZField label="Max ₹"><ZInput inputMode="numeric" value={draft.maxPrice} onChange={(e) => setDraft({ ...draft, maxPrice: e.target.value.replace(/\D/g, "") })} /></ZField></div>
        <ZBtn onClick={apply}>Apply</ZBtn><ZBtn kind="ghost" onClick={() => { setF({ ...f, minPrice: "", maxPrice: "" }); setSheet(""); }}>Clear</ZBtn></ZSheet>}
      {sheet === "colour" && <ZSheet title="Colour" onClose={() => setSheet("")}>
        <ZChips items={res.data?.facets?.colours?.length ? res.data.facets.colours.map(c => c.name) : COLOURS} value={draft.colour} onChange={(c) => setDraft({ ...draft, colour: draft.colour === c ? "" : c })} />
        <ZBtn onClick={apply}>Apply</ZBtn><ZBtn kind="ghost" onClick={() => { setF({ ...f, colour: "" }); setSheet(""); }}>Clear</ZBtn></ZSheet>}
      {sheet === "sort" && <ZSheet title="Sort by" onClose={() => setSheet("")}>
        <ZRadio items={SORTS.map(([k, l]) => [k, l])} value={f.sort} onChange={(k) => { setF({ ...f, sort: k }); setSheet(""); }} /></ZSheet>}
    </Screen>
  );
}

function SH03Inner({ go, back, ctx, say, params }) {
  const bag = useMemo(() => sessionBag(ctx), [ctx]);
  const res = useLoad(() => ctx.api(`/api/shop/catalogue/products/${encodeURIComponent(params.id)}`), [ctx, params.id]);
  const [colour, setColour] = useState(""); const [size, setSize] = useState(""); const [busy, setBusy] = useState(""); const [err, setErr] = useState("");
  const [video, setVideo] = useState(false);
  const p = res.data?.product;
  const variants = useMemo(() => (Array.isArray(p?.variants) ? p.variants : []), [p]);
  const colours = useMemo(() => [...new Set(variants.map((v) => v.colour).filter(Boolean))], [variants]);
  const aColour = colour || (colours.length === 1 ? colours[0] : "");
  const availableColour = useMemo(() => colours.length && !aColour ? []
    : variants.filter((option) => !colours.length || option.colour === aColour), [variants, colours, aColour]);
  const sizes = useMemo(() => [...new Set(availableColour.map((option) => option.size).filter(Boolean))], [availableColour]);
  const aSize = size || (sizes.length === 1 && availableColour.every((option) => option.size) ? sizes[0] : "");
  const matches = availableColour.filter((option) => aSize ? option.size === aSize : !option.size);
  // Respect a uniquely identified variant. Never send the parent product in
  // place of an unresolved variant or guess between duplicate catalogue rows.
  const variant = colours.length && !aColour ? null : availableColour.length === 1 ? availableColour[0]
    : aSize && matches.length === 1 ? matches[0] : null;
  const needsChoice = variants.length > 0 && !variant;
  const unavailableChoice = needsChoice && (!colours.length || aColour) && (sizes.length === 0 || (aSize && matches.length !== 1));
  const soldOut = (variant?.availability || p?.availability)?.state === "out_of_stock";
  const price = variant?.price?.current ?? p?.price?.current;
  const add = async (buy) => {
    if (!p || needsChoice || soldOut || busy) return;
    setBusy(buy ? "buy" : "add"); setErr("");
    try {
      const d = await ctx.api("/api/shop/cart/validate", { method: "POST", body: { items: [{ productId: String(p.id), variantId: variant ? String(variant.id) : null, quantity: 1 }] } });
      const l = d?.lines?.[0]; if (!l || l.status !== "ok") throw new Error(l?.message || "This item can't be added right now.");
      const added = await bag.add({ productId: String(p.id), variantId: variant ? String(variant.id) : null, name: p.name, maker: makerName(p), option: [variant?.colour, variant?.size].filter(Boolean).join(" · "), price: l.unitPrice ?? price, image: variant?.images?.[0] || p.images?.[0] || "", quantity: 1 });
      if (!added) throw new Error("Your session changed. Open this product again.");
      if (buy) go("SH04"); else say("Added to your bag");
    } catch (e) { setErr(e.message || "We couldn't add this item."); } finally { setBusy(""); }
  };
  const username = p?.creator?.public_username;
  return (
    <Screen id="SH03" title={p?.name || "Product"} onBack={back} right={<BagButton go={go} />}>
      {res.status === "loading" ? <Loading label="Loading this piece…" /> : res.status === "error" ? <ErrorBox msg={res.error} onRetry={res.reload} /> : !p ? <Empty title="This product isn't available" action="Back" onAction={back} /> : <>
        <div className="zk-photo" style={{ aspectRatio: "16/9", borderRadius: 18, alignItems: "end", justifyItems: "start", padding: 10 }}>
          {(variant?.images?.[0] || p.images?.[0]) ? <img src={variant?.images?.[0] || p.images[0]} alt={p.name} style={{ position: "absolute", inset: 0 }} /> : <span style={{ alignSelf: "center", justifySelf: "center", position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>[{p.name}]</span>}
          <button type="button" className="zk-btn sec" disabled={!p.videoUrl} style={{ position: "relative", minHeight: 36, padding: "7px 14px", fontSize: 13, background: "var(--z-card)", border: 0, color: "var(--z-cobalt)" }} onClick={() => setVideo(true)}>{ZI.play}{p.videoUrl ? "Watch it being made" : "No maker video yet"}</button>
        </div>
        <div className="zs-priceline"><span className="big">{money(price)}</span>
</div>
        {colours.length > 0 && <ZChips items={colours} value={aColour} onChange={(c) => { setColour(c); setSize(""); }} />}
        {sizes.length > 0 && <ZChips items={sizes} value={aSize} onChange={setSize} />}
        {needsChoice && <ZNote>{unavailableChoice ? "This option is currently unavailable."
          : colours.length && !aColour ? "Choose a colour to continue." : "Choose a size to continue."}</ZNote>}
        <ZCard onClick={username ? () => go("SH09", { username }) : undefined} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {p.creator && <ZRow avatar={<ZAvatar name={makerName(p) || "M"} src={p.creator.avatar} size={40} />} title={makerName(p)} sub={[p.category, p.creator.city].filter(Boolean).join(" · ") || "Maker"} chev={Boolean(username)} tile={false} />}
          {(p.makerNote || p.shortDescription || p.description) && <div style={{ borderTop: "1px solid var(--z-line)", paddingTop: 10 }}>
            <div className="zs-kick2">{p.makerNote ? `A NOTE FROM ${(makerName(p) || "THE MAKER").toUpperCase()}` : "ABOUT THIS PIECE"}</div>
            <p className={p.makerNote ? "zs-quote" : ""} style={{ marginTop: 4, fontSize: 14.5, lineHeight: 1.45 }}>{p.makerNote ? `"${p.makerNote}"` : (p.shortDescription || p.description)}</p></div>}
        </ZCard>
        <div className="zs-info">{ZI.bike}<span>{p.processingDays > 0 ? `Made to order in ${p.processingDays} ${p.processingDays === 1 ? "day" : "days"}` : "Delivery estimate is shown at checkout"}</span></div>
        {err && <ZNote kind="err">{err}</ZNote>}
        {soldOut && <ZNote kind="err">Currently out of stock.</ZNote>}
        <div className="zs-two">
          <ZBtn kind="sec" disabled={needsChoice || soldOut || Boolean(busy)} onClick={() => add(false)}>{busy === "add" ? "Adding…" : "Add to bag"}</ZBtn>
          <ZBtn disabled={needsChoice || soldOut || Boolean(busy)} onClick={() => add(true)}>{busy === "buy" ? "Please wait…" : "Buy now"}</ZBtn>
        </div>
        <WishlistAction ctx={ctx} productId={p.id} />
        <ProductReviews ctx={ctx} productId={p.id} />
        <ContentReport ctx={ctx} entityType="PRODUCT" entityId={p.id} label="product" />
        <ZLink onClick={() => go("SH10", { product: { id: p.id, name: p.name, price, image: p.images?.[0] || "" }, maker: makerName(p), username })} style={{ alignSelf: "flex-start" }}>Ask {makerName(p) || "the maker"} for a custom one</ZLink>
        {video && <MakerVideo url={p.videoUrl} name={p.name} onClose={() => setVideo(false)} />}
      </>}
    </Screen>
  );
}

// A product screen opened without a product (deep link / refresh) shows a calm "choose one" state instead of an API error.
export function SH03(props) {
  if (props.params?.id) return <SH03Inner {...props} />;
  return <Screen id="SH03" title="Product" onBack={props.back} right={<BagButton go={props.go} />}>
    <ZCard><h2 style={{ fontSize: 16, margin: "0 0 4px" }}>No product selected</h2><p style={{ margin: "0 0 12px", color: "var(--z-muted)", fontSize: 13 }}>Pick something from the shop to see its details.</p><ZBtn full={false} onClick={() => props.go("SH02")}>Browse handmade</ZBtn></ZCard>
  </Screen>;
}
