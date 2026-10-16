// SH09 Storefront · SH10 Ask the maker to make it (custom order — preview, no endpoint).
// Data: GET /api/connect/public-profile/username/:u, GET /api/shop/catalogue/products?creator=:u, POST /api/connect/profile/username/:u/follow.
import { useState } from "react";
import { ZI, ZAvatar, ZBtn, ZCard, ZChips, ZTabs, ZInput, ZField, ZRow, ZPhoto, ZPill, ZPreview, ZPreviewBanner, money } from "../ZenKit.jsx";
import { Screen, useLoad, Loading, ErrorBox, Empty, Tile } from "./shared.jsx";

export function SH09({ go, back, ctx, say, params }) {
  const u = String(params.username || "").toLowerCase();
  const prof = useLoad(() => (u ? ctx.api(`/api/connect/public-profile/username/${encodeURIComponent(u)}`) : Promise.reject(new Error("No store selected."))), [ctx, u]);
  const prods = useLoad(() => (u ? ctx.api(`/api/shop/catalogue/products?creator=${encodeURIComponent(u)}&limit=24`) : Promise.resolve({ products: [] })), [ctx, u]);
  const [tab, setTab] = useState("all"); const [following, setFollowing] = useState(null); const [busy, setBusy] = useState(false);
  const p = prof.data?.profile || prof.data || {};
  const list = (prods.data?.products || []).filter((x) => String(x.creator?.public_username || "").toLowerCase() === u);
  const cats = [...new Set(list.map((x) => x.category).filter(Boolean))].slice(0, 2);
  const name = p.name || p.display_name || list[0]?.creator?.display_name || (u ? `@${u}` : "Store");
  const shown = tab === "all" ? list : list.filter((x) => x.category === tab);
  const isFollowing = following ?? Boolean(p.is_following ?? p.following);
  const follow = async () => {
    if (!ctx.user) { ctx.requireLogin?.(); return; } setBusy(true);
    try { const d = await ctx.api(`/api/connect/profile/username/${encodeURIComponent(u)}/follow`, { method: "POST" }); setFollowing(typeof d?.following === "boolean" ? d.following : !isFollowing); }
    catch (e) { say(e.message || "Couldn't update follow"); } finally { setBusy(false); }
  };
  return (
    <Screen id="SH09" title={prof.status === "ready" ? String(name) : "Store"} onBack={back}>{/* R3 V6: store name verbatim, as in the proof — never a synthesised possessive */}
      {prof.status === "loading" ? <Loading label="Loading the store…" /> : prof.status === "error" ? <ErrorBox msg={prof.error} onRetry={u ? prof.reload : back} /> : <>
        <ZCard pad={false}>
          <ZPhoto className="zs-cover" src={p.cover_url || p.cover_image} label={p.cover_url || p.cover_image ? undefined : "Cover"} />
          <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="zs-sh-id"><ZAvatar name={name} src={p.avatar_url || p.avatar} size={52} />
              <span className="zk-rt"><span className="nm">{name}{p.is_verified || p.verified ? <><span style={{ color: "var(--z-cobalt)" }}>{ZI.check}</span><small style={{ color: "var(--z-cobalt)", fontWeight: 800 }}>Verified</small></> : null}</span>
                <small>{[cats[0], p.city || p.location].filter(Boolean).join(" · ") || `@${u}`}</small></span></div>
            <div className="zs-two"><ZBtn disabled={busy} kind={isFollowing ? "sec" : "pri"} onClick={follow}>{isFollowing ? "Following" : "Follow"}</ZBtn><ZBtn kind="sec" onClick={() => ctx.openArea?.("connect", "messages")}>Message</ZBtn></div>
          </div>
        </ZCard>
        <ZTabs items={[["all", "All"], ...cats.map((c) => [c, c]), ["custom", "Custom"]]} value={tab} onChange={(t) => (t === "custom" ? go("SH10", { maker: name, person: p.full_name || p.first_name || "", username: u }) : setTab(t))} />
        {prods.status === "loading" ? <Loading /> : prods.status === "error" ? <ErrorBox msg={prods.error} onRetry={prods.reload} />
          : !shown.length ? <Empty title="Nothing listed yet" sub="This maker hasn't published pieces yet." />
          : <div className="zs-grid zs-loose">{shown.map((x) => <Tile key={x.id} p={x} showMaker={false} onClick={() => go("SH03", { id: x.id })} />)}</div>}
        <small style={{ color: "var(--z-muted)" }}>Powered by HOWDI Business OS</small>
      </>}
    </Screen>
  );
}

// A person's first name for "Ask <name> to make it": the person's name when given; from a store name like "Lakshmi's Stitches" take
// "Lakshmi"; otherwise the first word. Never returns words like "the", and never a possessive.
export function makerFirstName(raw) {
  const t = String(raw || "").replace(/\(.*?\)/g, "").trim(); if (!t || /^the maker$/i.test(t)) return "";
  const pos = /^([^\s']+)['’]s\b/.exec(t); if (pos) return pos[1];
  const w = t.split(/\s+/)[0].replace(/['’]s$/, ""); return /^(the|a|an)$/i.test(w) ? "" : w;
}
export function SH10({ back, say, params }) {
  const pr = params.product; const who = makerFirstName(params.person || params.maker); // R3 V8
  const [size, setSize] = useState("Double"); const [colours, setColours] = useState(""); const [emb, setEmb] = useState(""); const [budget, setBudget] = useState("2"); const [date, setDate] = useState("");
  return (
    <Screen id="SH10" title={who ? `Ask ${who} to make it` : "Ask the maker to make it"} onBack={back}>
      <ZPreviewBanner>Preview — custom requests aren't connected yet. Nothing is sent to the maker.</ZPreviewBanner>
      {/* A1 SH10: thumbnail constrained to a 64px square row layout so the text and price never crush or overlap at any width. */}
      {pr && <ZCard><div className="rowf"><div style={{ width: 64, flex: "none" }}><ZPhoto src={pr.image} ratio="1/1" className="" children={null} /></div><span className="zk-rt" style={{ flex: 1, minWidth: 0 }}><small>Based on</small><b>{pr.name}</b></span>{pr.price != null && <small style={{ color: "var(--z-muted)", flex: "none" }}>from {money(pr.price)}</small>}</div></ZCard>}
      <ZCard style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <ZField label="Size"><ZChips items={["Baby", "Single", "Double"]} value={size} onChange={setSize} /></ZField>
        <ZField label="Colours"><ZInput value={colours} onChange={(e) => setColours(e.target.value)} placeholder="Describe the colours you want" /></ZField>
        <ZField label="Name embroidery (optional)"><ZInput value={emb} onChange={(e) => setEmb(e.target.value)} /></ZField>
      </ZCard>
      <ZField label="Budget"><ZChips items={[["1", "Up to ₹2,000"], ["2", "₹2,000–3,000"], ["3", "₹3,000+"]]} value={budget} onChange={setBudget} /></ZField>
      <div className="zs-two"><ZField label="Needed by"><ZInput type="date" value={date} onChange={(e) => setDate(e.target.value)} /></ZField>
        <ZField label="Reference photos"><div className="zs-slots"><button type="button" className="zs-slot" aria-label="Add reference photo" onClick={() => say("Preview — photo upload isn't connected yet")}>{ZI.plus}</button></div></ZField></div>
      <ZBtn onClick={() => say("Preview — custom requests aren't connected yet. Nothing was sent.")}>Send request</ZBtn>
      <small style={{ color: "var(--z-muted)" }}>{who || "The maker"} replies with a quote — you approve before paying</small>
    </Screen>
  );
}
