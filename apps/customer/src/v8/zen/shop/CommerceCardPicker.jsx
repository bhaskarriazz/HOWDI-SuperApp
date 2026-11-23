import { useMemo, useState } from "react";
import { ZBtn, ZField, ZInput, ZNote, ZRow, ZTabs } from "../ZenKit.jsx";
import { moduleSessionReady } from "../sessionRequest.mjs";
import { Loading, ErrorBox, Empty, useLoad, fmtDay } from "./shared.jsx";
import { shopOrderCard, shopProductCard } from "./commerceCards.mjs";

// Inline picker for the canonical Connect + tray. Gemini owns the tray, thread,
// confirmation and server card renderer; this module only selects CW2 records.
export default function CommerceCardPicker({ ctx, onSelect, onCancel, initialKind = "product", allowedKinds = ["product", "order"] }) {
  const [kind, setKind] = useState(() => allowedKinds.includes(initialKind) ? initialKind : allowedKinds[0]);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const account = String(ctx.user?.id || ctx.user?.user_id || ctx.user?.public_username || "");
  const key = `${account}:${kind}:${query}`;
  const productData = useLoad(() => kind === "product"
    ? ctx.api(`/api/shop/catalogue/products?limit=24${query ? `&q=${encodeURIComponent(query)}` : ""}`)
    : Promise.resolve({ products: [] }), [ctx, key]);
  const orderData = useLoad(() => kind === "order" && ctx.user
    ? ctx.api("/api/orders/me")
    : Promise.resolve({ orders: [] }), [ctx, key]);
  const products = productData.data?.products || [];
  const orders = useMemo(() => (orderData.data?.orders || [])
    .slice().sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)), [orderData.data]);
  const pick = (record) => {
    setError("");
    if (!ctx.user) { ctx.requireLogin?.(); return; }
    if (!moduleSessionReady(ctx) || String(ctx.user?.id || ctx.user?.user_id || ctx.user?.public_username || "") !== account) {
      setError("Your account changed. Reopen the message tray before selecting a record."); return;
    }
    try {
      const card = kind === "product" ? shopProductCard(record) : shopOrderCard(record);
      onSelect?.(card);
    } catch (e) { setError(e.message || "This record could not be selected."); }
  };
  const searching = kind === "product" ? productData : orderData;
  return <div aria-label="Share a Shop record" style={{ display: "grid", gap: 12 }}>
    {allowedKinds.length > 1 && <ZTabs items={[["product", "Product"], ["order", "Order"]].filter(([key]) => allowedKinds.includes(key))} value={kind} onChange={(value) => { setKind(value); setError(""); }} />}
    {kind === "product" && <form style={{ display: "grid", gap: 10 }} onSubmit={(e) => { e.preventDefault(); setQuery(draft.trim()); }}>
      <ZField label="Find a published product"><ZInput value={draft} maxLength={80} onChange={(e) => setDraft(e.target.value)} placeholder="Search the Shop catalogue" /></ZField>
      <ZBtn type="submit" kind="sec">Search products</ZBtn>
    </form>}
    {searching.status === "loading" ? <Loading label={kind === "product" ? "Loading products…" : "Loading your orders…"} />
      : searching.status === "error" ? <ErrorBox msg={searching.error} onRetry={searching.reload} />
      : kind === "product" ? !products.length ? <Empty title="No published products found" sub="Try another search." />
        : <div className="zk-card zk-list">{products.map((p) => <ZRow key={p.id} title={p.name || "Shop product"} sub={p.creator?.display_name || p.creator?.public_username ? `By ${p.creator.display_name || `@${p.creator.public_username}`}` : "Published Shop product"} chev tile={false} onClick={() => pick(p)} />)}</div>
      : !orders.length ? <Empty title="No Shop orders yet" sub="Orders on your account will appear here." />
        : <div className="zk-card zk-list">{orders.slice(0, 24).map((o) => <ZRow key={o.id} title={o.order_number || o.code || "Shop order"} sub={`${(o.items || []).length} item${(o.items || []).length === 1 ? "" : "s"}${o.created_at ? ` · ${fmtDay(o.created_at)}` : ""}`} chev tile={false} onClick={() => pick(o)} />)}</div>}
    {kind === "order" && <ZNote kind="info">Order details are private. This returns an opaque order reference; the message host must obtain a recipient-safe server projection before rendering or sending an order card.</ZNote>}
    {error && <ZNote kind="err">{error}</ZNote>}
    {onCancel && <ZBtn kind="sec" onClick={onCancel}>Cancel</ZBtn>}
  </div>;
}
