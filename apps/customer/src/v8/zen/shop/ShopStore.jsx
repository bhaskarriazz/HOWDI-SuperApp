// SH09 Storefront · SH10 custom enquiries reuse the native Connect messaging contract; no order/payment is created.
// Data: GET /api/connect/public-profile/username/:u, GET /api/shop/catalogue/products?creator=:u, POST /api/connect/profile/username/:u/follow.
import { useEffect, useState } from "react";
import { ZI, ZAvatar, ZBtn, ZCard, ZChips, ZTabs, ZInput, ZField, ZRow, ZPhoto, ZPill, ZPreview, ZPreviewBanner, ZNote, money } from "../ZenKit.jsx";
import { Screen, useLoad, Loading, ErrorBox, Empty, Tile } from "./shared.jsx";
import CommerceMessageSheet from "./CommerceMessageSheet.jsx";
import {commerceHandle,sendCommerceMessage,openCommerceMessages} from "./commerceHandoffs.mjs";

export function SH09({ go, back, ctx, say, params }) {
  const u = commerceHandle(params.username) || "";
  const prof = useLoad(() => (u ? ctx.api(`/api/connect/public-profile/username/${encodeURIComponent(u)}`) : Promise.reject(new Error("No store selected."))), [ctx, u]);
  const prods = useLoad(() => (u ? ctx.api(`/api/shop/catalogue/products?creator=${encodeURIComponent(u)}&limit=24`) : Promise.resolve({ products: [] })), [ctx, u]);
  const [tab, setTab] = useState("all"); const [following, setFollowing] = useState(null); const [busy, setBusy] = useState(false); const [message,setMessage]=useState(false);
  useEffect(()=>{setFollowing(null);setMessage(false);},[u,ctx]);
  const presentation=useLoad(async()=>{if(!u)return null;try{return (await ctx.api(`/api/v1/vibes/storefront/${encodeURIComponent(u)}`)).storefront || null;}catch(e){if(e.status===404)return null;throw e;}},[ctx,u]);
  const settings=presentation.data?.settings || {};
  const p = prof.data?.profile || prof.data || {};
  const list = (prods.data?.products || []).filter((x) => String(x.creator?.public_username || "").toLowerCase() === u);
  const cats = [...new Set(list.map((x) => x.category).filter(Boolean))].slice(0, 2);
  const name = presentation.data?.store?.name || p.name || p.display_name || list[0]?.creator?.display_name || (u ? `@${u}` : "Store");
  const shown = tab === "all" ? list : list.filter((x) => x.category === tab);
  const isFollowing = following ?? Boolean(p.is_following ?? p.following);
  const follow = async () => {
    if (!ctx.user) { ctx.requireLogin?.(); return; } setBusy(true);
    try { const d = await ctx.api(`/api/connect/profile/username/${encodeURIComponent(u)}/follow`, { method: "POST" }); setFollowing(typeof d?.following === "boolean" ? d.following : !isFollowing); }
    catch (e) { setFollowing(null);prof.reload();say(e.message || "Your follow change could not be confirmed. The store status is being refreshed."); } finally { setBusy(false); }
  };
  return (
    <Screen id="SH09" title={prof.status === "ready" ? String(name) : "Store"} onBack={back}>{/* R3 V6: store name verbatim, as in the proof — never a synthesised possessive */}
      {prof.status === "loading" ? <Loading label="Loading the store…" /> : prof.status === "error" ? <ErrorBox msg={prof.error} onRetry={u ? prof.reload : back} /> : <>
        <ZCard pad={false}>
          <ZPhoto className="zs-cover" src={settings.cover_url || p.cover_url || p.cover_image} label={settings.cover_url || p.cover_url || p.cover_image ? undefined : "Cover"} />
          <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="zs-sh-id"><ZAvatar name={name} src={p.avatar_url || p.avatar} size={52} />
              <span className="zk-rt"><span className="nm">{name}{p.is_verified || p.verified ? <><span style={{ color: "var(--z-cobalt)" }}>{ZI.check}</span><small style={{ color: "var(--z-cobalt)", fontWeight: 800 }}>Verified</small></> : null}</span>
                <small>{[cats[0], p.city || p.location].filter(Boolean).join(" · ") || `@${u}`}</small></span></div>
            <div className="zs-two"><ZBtn disabled={busy} kind={isFollowing ? "sec" : "pri"} onClick={follow}>{isFollowing ? "Following" : "Follow"}</ZBtn><ZBtn kind="sec" onClick={()=>ctx.user?setMessage(true):ctx.requireLogin?.()}>Message</ZBtn></div>
          </div>
        </ZCard>
        {settings.headline&&<ZNote>{settings.headline}</ZNote>}{settings.bio&&<ZCard><b>Maker story</b><p>{settings.bio}</p></ZCard>}{presentation.status==="error"&&<ZNote>Published presentation could not be loaded. The catalogue below remains available.</ZNote>}
        <ZTabs items={[["all", "All"], ...cats.map((c) => [c, c]), ["custom", "Custom"]]} value={tab} onChange={(t) => (t === "custom" ? go("SH10", { maker: name, person: p.full_name || p.first_name || "", username: u }) : setTab(t))} />
        {prods.status === "loading" ? <Loading /> : prods.status === "error" ? <ErrorBox msg={prods.error} onRetry={prods.reload} />
          : !shown.length ? <Empty title="Nothing listed yet" sub="This maker hasn't published pieces yet." />
          : <div className="zs-grid zs-loose">{shown.map((x) => <Tile key={x.id} p={x} showMaker={false} onClick={() => go("SH03", { id: x.id })} />)}</div>}
        {message&&<CommerceMessageSheet key={u} ctx={ctx} username={u} subject={`About ${name}`} onClose={()=>setMessage(false)}/>}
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
export function SH10({ back, say, params, ctx }) {
  const pr = params.product; const who = makerFirstName(params.person || params.maker); // R3 V8
  const [size, setSize] = useState("Double"); const [colours, setColours] = useState(""); const [emb, setEmb] = useState(""); const [budget, setBudget] = useState("2"); const [date, setDate] = useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[sent,setSent]=useState(null);
  const handle=commerceHandle(params.username);
  const send=async()=>{if(busy)return;if(!ctx.user)return ctx.requireLogin?.();setBusy(true);setError("");try{const text=["Custom piece enquiry",pr?.name?`Based on: ${pr.name}`:"",`Size: ${size}`,colours.trim()?`Colours: ${colours.trim()}`:"",emb.trim()?`Embroidery: ${emb.trim()}`:"",`Budget: ${{1:"Up to ₹2,000",2:"₹2,000–3,000",3:"₹3,000+"}[budget]}`,date?`Needed by: ${date}`:""].filter(Boolean).join("\n");setSent(await sendCommerceMessage(ctx,handle,text,"Custom enquiry — no order or payment created"));}catch(e){setError(e.message || "The enquiry could not be confirmed. Check messages before sending again.");}finally{setBusy(false);}};
  return (
    <Screen id="SH10" title={who ? `Ask ${who} to make it` : "Ask the maker to make it"} onBack={back}>
      <ZPreviewBanner>Custom enquiries are sent to the maker as Connect messages. No order, accepted quote or payment is created.</ZPreviewBanner>
      {/* A1 SH10: thumbnail constrained to a 64px square row layout so the text and price never crush or overlap at any width. */}
      {pr && <ZCard><div className="rowf"><div style={{ width: 64, flex: "none" }}><ZPhoto src={pr.image} ratio="1/1" className="" children={null} /></div><span className="zk-rt" style={{ flex: 1, minWidth: 0 }}><small>Based on</small><b>{pr.name}</b></span>{pr.price != null && <small style={{ color: "var(--z-muted)", flex: "none" }}>from {money(pr.price)}</small>}</div></ZCard>}
      <ZCard style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <ZField label="Size"><ZChips items={["Baby", "Single", "Double"]} value={size} onChange={v=>!busy&&!sent&&setSize(v)} /></ZField>
        <ZField label="Colours"><ZInput value={colours} maxLength={160} disabled={busy || !!sent} onChange={(e) => setColours(e.target.value)} placeholder="Describe the colours you want" /></ZField>
        <ZField label="Name embroidery (optional)"><ZInput value={emb} maxLength={160} disabled={busy || !!sent} onChange={(e) => setEmb(e.target.value)} /></ZField>
      </ZCard>
      <ZField label="Budget"><ZChips items={[["1", "Up to ₹2,000"], ["2", "₹2,000–3,000"], ["3", "₹3,000+"]]} value={budget} onChange={v=>!busy&&!sent&&setBudget(v)} /></ZField>
      <div className="zs-two"><ZField label="Needed by"><ZInput type="date" value={date} disabled={busy || !!sent} onChange={(e) => setDate(e.target.value)} /></ZField>
        <ZField label="Reference photos"><div className="zs-slots"><button type="button" disabled className="zs-slot" aria-label="Reference photo attachments unavailable" title="This enquiry supports text only. Reference-photo upload needs the permitted messaging attachment service.">{ZI.plus}</button></div></ZField></div>
      {error&&<ZNote kind="err">{error}</ZNote>}{!handle&&<ZNote>Open this enquiry from a maker with a public @username.</ZNote>}{sent?<><ZNote kind="ok">Your enquiry was sent to @{handle}. A reply is not an accepted order.</ZNote><ZBtn onClick={()=>openCommerceMessages(ctx,sent)}>Open messages</ZBtn></>:<ZBtn disabled={busy || !handle} onClick={send}>{busy?"Sending…":"Send enquiry"}</ZBtn>}
      <small style={{ color: "var(--z-muted)" }}>{who || "The maker"} replies with a quote — you approve before paying</small>
    </Screen>
  );
}
