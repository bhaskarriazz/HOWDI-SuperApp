// HOWDI Connect — social profile, Zen v2 C19 (founder-approved ZEN-V2-GALLERY-20261012, Design canvas project/C19-Connect-Profile.dc.html).
// "Visit store" / Shop highlight → SH09 storefront (project/SH09-Shop-Storefront.dc.html); Journey highlight → C03 story (project/C03-Connect-Story.dc.html);
// Classes highlight → L04 course page (V8 Learn courses/CRS-…). States not drawn by C19: private profile, follow requested, own profile (V8 board 29).
//
// Every element is data-driven from server sources that join by the owner's user id server-side (never by a client-typed name):
//   identity, Follow, Message ...... GET /api/connect/public-profile/username/:u · POST …/follow (toggle) · POST …/block
//   Verified badge ................. profile.identity_verified
//   Premium badge .................. profile.premium (Codex DTO contract, C19-P1) — until it ships: the teacher DTO of the owner's published class
//                                    (authorCols rule: creator_mode AND an active paid creator plan), or /api/v8/me/profile for your own profile
//   Store card + Shop highlight .... GET /api/shop/catalogue/products?creator=:u (published, moderated products of the store owned by this member)
//   Classes highlight .............. GET /api/v8/learn/courses (published) filtered by teacher.public_username === :u
//   Journey highlight .............. GET /api/connect/stories (audience-checked server-side) filtered by public_username === :u; own profile also saved highlights
// Each highlight / the store card / a badge renders only when its source has data — nothing is invented when it does not.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useZenPageTop } from "./zenPage.js";
import { PromptSticker, PI, useOverlayBack } from "./PromptsV2.jsx";
import { setMuted, syncMute, muteDeviceSaved, muteResultMessage } from "./prompts.js";
import { boundaryOf } from "./connect-request-gate.mjs";
import { safeVideo } from "./common.jsx";
import {LicensedJourneyMusic} from './StoryLicensedMusic.jsx';
import { HowdiStoryMusicPrompt } from "../../components/HowdiStoryMusic.jsx";
import { profileToBody } from "./profileBody.js";
import { ZSheet } from "../zen/ZenKit.jsx";
import { PostBar } from "./PostActions.jsx";
import "./profile-v2.css";

export const Ico = {
  back: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>,
  more: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5.5 12h.01M12 12h.01M18.5 12h.01"/></svg>,
  check: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>,
  store: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9.5L5.5 4.5h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 12v7.5h13V12"/></svg>,
  lock: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>,
  grid: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>,
  flag: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#22304F" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 21V4h12l-2 4 2 4H5"/></svg>,
  dots: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg>,
  close: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>,
  heart: <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>,
  music: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>,
  seal: <svg width="16" height="16" viewBox="0 0 24 24" fill="#1F5AF6" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2.5l2.4 1.8 3-.2.9 2.9 2.4 1.8-.9 2.9.9 2.9-2.4 1.8-.9 2.9-3-.2L12 21.5l-2.4-1.8-3 .2-.9-2.9-2.4-1.8.9-2.9-.9-2.9 2.4-1.8.9-2.9 3 .2z"/><path d="M8.5 12.2l2.3 2.3 4.7-4.7"/></svg>,
};
const TABS = [["posts", "Posts"], ["vibe", "Vibe"], ["shop", "Shop"], ["tagged", "Tagged"]];
const SELF_TABS = [...TABS, ["saved", "Saved"]]; // own profile only — Saved content, V8 board 29 (visible to you only)
const pretty = (s) => String(s || "").toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const clean = (s) => String(s || "").trim();
const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
const ago = (t) => { const m = Math.max(1, Math.round((Date.now() - new Date(t).getTime()) / 60000)); return m < 60 ? `${m} m` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
const initials = (s) => clean(s).replace(/^@/, "").split(/[\s']+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "H";
const andList = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1].toLowerCase()}`);
const isImg = (s) => /^(data:image\/|https?:\/\/)/i.test(String(s || ""));

export default function ProfileV2({ sessionScope, username, apiBase = "", getAuthHeaders = () => ({}), sessionBoundary, user, isSelf, onClose, onMessage, onRequireLogin, onEditProfile, initial, inline, saved, onOpenPrivacy, onOpenProduct, onOpenCourse, onOpenVibe, onOpenPost, onCreatePost }) {
  const [data, setData] = useState(initial || null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("posts");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState("");
  const [view, setView] = useState("profile"); // profile | store | journey
  const [statusOpen, setStatusOpen] = useState(false); // MSG-E01 "Your status" (own profile)
  const [shop, setShop] = useState(null);       // { products, categories, name } | null
  const [classes, setClasses] = useState([]);   // published courses taught by this member
  const [stories, setStories] = useState([]);   // active stories visible to the viewer
  const [mePerson, setMePerson] = useState(null);
  const [highlights, setHighlights] = useState([]);
  const [selectedPost, setSelectedPost] = useState(null);

  const authRef = useRef(getAuthHeaders); authRef.current = getAuthHeaders;
  const api = useCallback(async (path, opts = {}) => {
    const r = await fetch(`${apiBase}${path}`, { cache: "no-store", ...opts, headers: { "Content-Type": "application/json", ...authRef.current(), ...(opts.headers || {}) } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.status === "error") throw new Error(d.message || d.error?.message || "Request failed");
    return d;
  }, [apiBase]); // stable: the parent passes a new header function every render
  const load = useCallback(async () => {
    if (!username) return;
    try { setData(await api(`/api/connect/public-profile/username/${encodeURIComponent(username)}`)); setErr(""); }
    catch (e) { setErr(e.message); }
  }, [api, username]);
  useEffect(() => { load(); }, [load]);
  const h = String(data?.profile?.public_username || username || "").toLowerCase();
  const isPrivate = Boolean(data?.private);
  // linked sources (each independent; a failure only hides that element)
  useEffect(() => {
    if (!h || isPrivate) return undefined; let live = true;
    api(`/api/shop/catalogue/products?creator=${encodeURIComponent(h)}&limit=24`).then((d) => {
      if (!live) return; const products = (d.products || []).filter((p) => String(p.creator?.public_username || "").toLowerCase() === h);
      if (!products.length) { setShop(null); return; }
      const count = {}; products.forEach((p) => { if (p.category) count[p.category] = (count[p.category] || 0) + 1; });
      const categories = Object.keys(count).sort((a, b) => count[b] - count[a] || a.localeCompare(b));
      setShop({ products, categories, name: products[0].creator?.display_name || "" });
    }).catch(() => live && setShop(null));
    api(`/api/v8/learn/courses`).then((d) => live && setClasses((d.items || []).filter((c) => String(c.teacher?.public_username || "").toLowerCase() === h))).catch(() => live && setClasses([]));
    api(`/api/connect/stories`).then((d) => live && setStories((d.stories || []).filter((s) => String(s.public_username || "").toLowerCase() === h).sort((a, b) => new Date(a.created_at) - new Date(b.created_at)))).catch(() => live && setStories([]));
    if (isSelf) {
      api(`/api/v8/me/profile`).then((d) => live && setMePerson(d.profile?.me || null)).catch(() => {});
      api(`/api/connect/profile-content`).then((d) => live && setHighlights(d.highlights || [])).catch(() => {});
    }
    return () => { live = false; };
  }, [api, h, isPrivate, isSelf]);

  const top = useZenPageTop(!inline);
  useEffect(() => { const k = (e) => { if (e.key === "Escape") { if (view !== "profile") setView("profile"); else onClose?.(); } }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose, view]);
  const scroller = useRef(null);
  useEffect(() => { scroller.current?.scrollTo?.(0, 0); }, [view]);

  const p = data?.profile || {};
  const name = p.full_name || (p.public_username ? `@${p.public_username}` : "HOWDI member");
  const first = clean(name).split(" ")[0];
  const sub = [p.profession_title || p.headline || (p.professional_category && !["GENERAL", "UNDEFINED", "NULL"].includes(String(p.professional_category).toUpperCase()) ? pretty(p.professional_category) : ""), p.service_area].filter(Boolean).join(" · ");
  const premium = Boolean(p.premium ?? (isSelf ? mePerson?.premium : undefined) ?? classes.find((c) => c.teacher)?.teacher?.premium);
  const journey = stories.length ? stories : (isSelf ? highlights.map((x) => ({ ...x, highlight: true, full_name: p.full_name, public_username: h })) : []);

  const follow = async () => {
    if (!user) { onRequireLogin?.(); return; }
    setBusy(true);
    try { const d = await api(`/api/connect/profile/username/${encodeURIComponent(h)}/follow`, { method: "POST" });
      setData((prev) => (prev ? { ...prev, profile: { ...prev.profile, viewer_following: Boolean(d.following), viewer_requested: Boolean(d.requested) } } : prev)); // server's answer is authoritative
      setToast(d.requested ? "Follow request sent" : d.following ? `You're following ${first}` : "Unfollowed"); load(); }
    catch (e) { setToast(e.message); } finally { setBusy(false); }
  };
  const message = () => (user ? onMessage?.(h) : onRequireLogin?.());
  const block = async () => {
    setMenu(false);
    if (!user) { onRequireLogin?.(); return; }
    // the block route TOGGLES (no idempotent set-state yet): say what the server says it is now, and never retry on a lost answer
    try { const d = await api(`/api/connect/profile/username/${encodeURIComponent(h)}/block`, { method: "POST" }); setToast(d.blocked === false ? "Unblocked." : "Blocked. They can't follow or message you."); await load(); }
    catch (e) { setToast(e.status ? e.message : "We couldn't confirm that. Check before trying again."); }
  };
  const share = async () => {
    setMenu(false);
    const url = `${window.location.origin}/@${h}`;
    try { await navigator.clipboard.writeText(url); setToast("Profile link copied"); } catch { setToast(url); }
  };
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(""), 2600); return () => clearTimeout(t); }, [toast]);

  const posts = data?.recent_posts || [];
  const vibes = data?.vibes || [];
  const tiles = tab === "posts" ? posts.map((x) => ({ key: `p${x.id || x.created_at}`, id: x.id, post_type: x.post_type, img: x.media_data || "", label: x.content || "Post", raw: x }))
    : tab === "vibe" ? vibes.map((v) => ({ key: `v${v.vibe_code}`, img: v.cover_url || "", label: v.caption || "Vibe", vibe: v.vibe_code, raw: v }))
    : tab === "shop" ? (shop?.products || []).map((x) => ({ key: `s${x.id}`, img: x.image || "", label: clean(x.name), price: x.price?.current, product: x.id, raw: x }))
    : tab === "saved" ? (saved || []).map((x) => ({ key: `sv${x.id || x.created_at}`, id: x.id, img: x.media_data || "", label: x.content || "Saved post", raw: x }))
    : [];
  const emptyText = { posts: "No posts yet", vibe: "No Vibes yet", shop: "No products in this profile yet", tagged: "No tagged posts yet", saved: "Nothing saved yet" }[tab];
  const followLabel = p.viewer_following ? "Following" : p.viewer_requested ? "Requested" : p.private_profile ? "Request to follow" : "Follow";
  const canMsg = data?.canMessage !== false;
  const openCourse = (c) => { if (c) onOpenCourse?.(c.public_key); };

  const shell = (children, cls = "") => (
    <div className={`pv2${inline ? " inline" : ""}${cls}`} ref={scroller} role={inline ? "region" : "dialog"} aria-label={`${clean(name)} profile`} style={inline ? undefined : { top }}>
      {children}
      {toast && <div className="pv2-toast" role="status">{toast}</div>}
      {statusOpen && isSelf && <StatusSheet p={p} api={api} onClose={() => setStatusOpen(false)} onSaved={(d) => { setStatusOpen(false); setToast("Status saved"); if (d?.profile) setData((prev) => (prev ? { ...prev, profile: { ...prev.profile, ...d.profile } } : prev)); load(); }} />}
      {selectedPost && <ZSheet title="Post" onClose={() => setSelectedPost(null)}>
        <div style={{ padding: "16px 20px 24px", display: "grid", gap: "12px" }}>
          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            <span className="pv2-ava sm" style={{ width: 36, height: 36 }}>{initials(name)}</span>
            <div><b>{clean(name)}</b><small style={{ display: "block", color: "var(--z-muted)" }}>@{h}</small></div>
          </div>
          {selectedPost.media_data && <img src={selectedPost.media_data} alt="" style={{ width: "100%", maxHeight: 360, objectFit: "cover", borderRadius: "12px" }} />}
          {selectedPost.content && <p style={{ fontSize: "15px", lineHeight: 1.5, whiteSpace: "pre-wrap", color: "var(--z-ink)" }}>{selectedPost.content}</p>}
          <small style={{ color: "var(--z-muted)" }}>{selectedPost.created_at ? new Date(selectedPost.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : ""}</small>
          <PostBar p={selectedPost} user={user} api={api} patch={(id, update) => setSelectedPost((current) => current && String(current.id) === String(id) ? update(current) : current)} setToast={setToast} onPublished={load} onDeleted={() => setSelectedPost(null)} onRequireLogin={onRequireLogin} />
        </div>
      </ZSheet>}
    </div>
  );

  if (view === "journey" && journey.length) {
    const viewer = shell(<Journey sessionScope={sessionScope} inline={inline} items={journey} name={name} area={p.service_area} api={api} user={user} isSelf={isSelf} muteScope={boundaryOf(sessionBoundary) || ""} onClose={() => setView("profile")} onRequireLogin={onRequireLogin} setToast={setToast} />, inline ? " pv2-dark pv2-story-inline" : " pv2-dark");
    return inline ? viewer : createPortal(viewer, document.body);
  }
  if (view === "store" && shop) return shell(
    <Storefront shop={shop} p={p} name={name} premium={premium} followLabel={followLabel} busy={busy} isSelf={isSelf} canMsg={canMsg} onBack={() => setView("profile")} onFollow={follow} onMessage={message} onOpenProduct={onOpenProduct} />);

  return shell(
    <div className="pv2-in">
      <div className="pv2-head">
        <div className="l">
          {onClose && <button className="pv2-iconbtn" aria-label="Back" onClick={onClose}>{Ico.back}</button>}
          <h1>Profile</h1>
        </div>
        <button className="pv2-iconbtn more" aria-label="More options" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>{Ico.more}</button>
        {menu && <div className="pv2-menu" role="menu">
          <button role="menuitem" onClick={share}>Share profile</button>
          {isSelf && <button role="menuitem" onClick={() => { setMenu(false); setStatusOpen(true); }}>Your status</button>}
          {isSelf ? <button role="menuitem" onClick={() => { setMenu(false); onOpenPrivacy?.(); }}>Privacy and audience</button>
            : <button role="menuitem" className="dang" onClick={block}>Block @{h}</button>}
        </div>}
      </div>

      {err && !data ? <div className="pv2-card pv2-state"><b>Profile unavailable</b><span>{err}</span></div> : !data ? <div className="pv2-card pv2-state"><span>Loading profile…</span></div> : <>
        <div className="pv2-id">
          <span className="pv2-ava">{isImg(p.profile_image) ? <img src={p.profile_image} alt="" /> : clean(name).replace(/^@/, "")[0]?.toUpperCase()}</span>
          <div className="g">
            <span className="pv2-name">{clean(name)}</span>
            {(p.identity_verified || premium) && <span className="pv2-badges">
              {p.identity_verified && <span className="pv2-badge on">{Ico.check}Verified</span>}
              {premium && <span className="pv2-badge">Premium</span>}
            </span>}
            {sub && <span className="pv2-sub">{sub}</span>}
          </div>
        </div>

        {(p.about || p.headline || p.joined_at || p.created_at || p.email || p.phone || p.birthday) && <div className="pv2-about-card" style={{ padding: "8px 16px 14px", borderBottom: "1px solid var(--z-line)" }}>
          {(p.about || p.headline) && <p style={{ margin: "0 0 6px", fontSize: "14px", lineHeight: "1.45", color: "var(--z-ink)" }}>{p.about || p.headline}</p>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 14px", color: "var(--z-muted)", fontSize: "12px", marginTop: 4 }}>
            {(p.joined_at || p.created_at) && <span>Joined {new Date(p.joined_at || p.created_at).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}</span>}
            {p.birthday && <span>🎂 {p.birthday}</span>}
            {p.email && <span>✉️ {p.email}</span>}
            {p.phone && <span>📞 {p.phone}</span>}
          </div>
        </div>}

        <div className="pv2-actions">
          {isSelf ? <>
            <button className="pv2-btn pri" onClick={onEditProfile}>Edit profile</button>
            <button className="pv2-btn" onClick={share}>Share profile</button>
          </> : <>
            <button className={`pv2-btn ${p.viewer_following || p.viewer_requested ? "" : "pri"}`} disabled={busy} onClick={follow}>{followLabel}</button>
            {canMsg && <button className="pv2-btn" onClick={message}>Message</button>}
          </>}
        </div>

        {!isPrivate && (journey.length > 0 || shop || classes.length > 0) && <div className="pv2-hl" role="list" aria-label="Highlights">
          {journey.length > 0 && <button role="listitem" className="pv2-hli" onClick={() => setView("journey")}>
            <span className={`ring${stories.length ? " new" : ""}`}><span className="in">{isImg(journey[0].media_data) ? <img src={journey[0].media_data} alt="" /> : null}</span></span>Journey</button>}
          {shop && <button role="listitem" className="pv2-hli" onClick={() => setView("store")}>
            <span className="ring"><span className="in">{shop.products.find((x) => x.image)?.image ? <img src={shop.products.find((x) => x.image).image} alt="" /> : null}</span></span>Shop</button>}
          {classes.length > 0 && <button role="listitem" className="pv2-hli" onClick={() => openCourse(classes[0])}>
            <span className="ring"><span className="in">{classes[0].image ? <img src={classes[0].image} alt="" /> : null}</span></span>Classes</button>}
        </div>}

        {!isPrivate && shop && <button className="pv2-store" onClick={() => setView("store")}>
          <span className="ic">{Ico.store}</span>
          <span className="g"><b>{clean(shop.name)}</b><small>{andList(shop.categories.slice(0, 2))}</small></span>
          <span className="go">Visit store</span>
        </button>}

        {isPrivate ? <div className="pv2-card pv2-state"><span className="ic">{Ico.lock}</span><b>This account is private</b><span>Follow this account to see their posts and Vibes.</span></div> : <section className="pv2-sec">
          <div className="pv2-tabs" role="tablist" aria-label="Profile content" style={{ gridTemplateColumns: `repeat(${(isSelf ? SELF_TABS : TABS).length}, minmax(0,1fr))` }}>
            {(isSelf ? SELF_TABS : TABS).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
          </div>
          {tiles.length ? <div className="pv2-grid">
            {tiles.map((t) => t.product ? <button key={t.key} type="button" className="pv2-tile" onClick={() => onOpenProduct?.(t.product)}>{t.img ? <img src={t.img} alt="" loading="lazy" /> : <span>{t.label}<em>{inr(t.price)}</em></span>}</button>
              : t.vibe && onOpenVibe ? <button key={t.key} type="button" className="pv2-tile" aria-label={`Open Vibe: ${clean(t.label).slice(0, 60)}`} onClick={() => onOpenVibe(t.vibe)}>{isImg(t.img) ? <img src={t.img} alt="" loading="lazy" /> : <span>{clean(t.label).slice(0, 48)}</span>}</button>
              : <button key={t.key} type="button" className="pv2-tile" aria-label={`Open Post: ${clean(t.label).slice(0, 60)}`} onClick={() => onOpenPost ? onOpenPost(t.raw || t) : setSelectedPost(t.raw || t)}>{isImg(t.img) ? <img src={t.img} alt="" loading="lazy" /> : <span>{clean(t.label).slice(0, 48)}</span>}</button>)}
          </div> : <div className="pv2-state"><span className="ic">{Ico.grid}</span><b>{emptyText}</b>{isSelf && tab === "posts" && <button type="button" className="pv2-btn pri" style={{ marginTop: 12 }} onClick={() => onCreatePost ? onCreatePost() : window.dispatchEvent(new CustomEvent("howdi:create-post"))}>Create post</button>}</div>}
        </section>}
      </>}
    </div>
  );
}

// SH09 — Shop storefront (project/SH09-Shop-Storefront.dc.html). Products, collections and the store name come from the Shop catalogue
// (owner-joined server-side). Not drawn because no store data exists for them (never invented): cover photo, rating, Returns / Delivery terms.
function Storefront({ shop, p, name, followLabel, busy, isSelf, canMsg, onBack, onFollow, onMessage, onOpenProduct }) {
  const [col, setCol] = useState("");
  const items = useMemo(() => shop.products.filter((x) => !col || x.category === col), [shop, col]);
  const store = clean(shop.name);
  const sub = [shop.categories[0], p.service_area].filter(Boolean).join(" · ");
  return (
    <div className="pv2-in sf">
      <div className="pv2-head"><div className="l"><button className="pv2-iconbtn" aria-label="Back" onClick={onBack}>{Ico.back}</button><h1>{store}</h1></div></div>
      <div className="sf-card">
        <span className="sf-cover" aria-hidden="true" />
        <div className="sf-body">
          <div className="sf-id">
            <span className="sf-ava">{initials(store)}</span>
            <span className="g">
              <span className="n"><b>{clean(name).split(" ")[0]}</b>{p.identity_verified && <>{Ico.seal}<em>Verified</em></>}</span>
              {sub && <small>{sub}</small>}
            </span>
          </div>
          {!isSelf && <div className="sf-actions">
            <button className={`sf-btn ${p.viewer_following || p.viewer_requested ? "" : "pri"}`} disabled={busy} onClick={onFollow}>{followLabel}</button>
            {canMsg && <button className="sf-btn" onClick={onMessage}>Message</button>}
          </div>}
        </div>
      </div>
      <section className="sf-sec">
        <div className="sf-tabs" role="tablist" aria-label="Collections">
          {["", ...shop.categories].map((c) => <button key={c || "all"} role="tab" aria-selected={col === c} className={col === c ? "on" : ""} onClick={() => setCol(c)}>{c || "All"}</button>)}
        </div>
        <div className="sf-grid">
          {items.map((x) => <button key={x.id} className="sf-prod" onClick={() => onOpenProduct?.(x.id)}>
            <span className="ph">{x.image ? <img src={x.image} alt="" loading="lazy" /> : null}</span>
            <span className="t"><b>{clean(x.name)}</b><em>{inr(x.price?.current)}</em></span>
          </button>)}
        </div>
      </section>
      <p className="sf-foot">Powered by HOWDI Business OS</p>
    </div>
  );
}

// C03 — story (project/C03-Connect-Story.dc.html). View is registered with the server; reply and react use the real story routes.
// "…" menu (C03-M1 + Join the Vibe, founder-approved 15 Oct 2026): Mute <name>'s stories (device-local — no server route yet, so it says "on this device"),
// Report (POST /api/connect/trust-moderation/report {entityType:"STORY"}), Report this prompt (entityType "STORY_PROMPT", only when the story carries a prompt),
// Block <name> (POST /api/connect/profile/username/:handle/block). A story with a prompt shows the prompt sticker with Join.
// Video stories play (muted by default, sound toggle); progress follows the video. Shared by Connect Home, prompts and the profile highlight viewer.
export function Journey({ sessionScope, items, name, area, api, user, isSelf, onClose, onRequireLogin, setToast, start = 0, muteScope = "", onJoinPrompt, onOpenPrompt, onMuted, onBlocked, onAddStory, onNextStories, inline = false, onShare }) {
  const [i, setI] = useState(Math.min(Math.max(0, start), Math.max(0, items.length - 1))); const [pct, setPct] = useState(0); const [text, setText] = useState(""); const [liked, setLiked] = useState({});
  const s = items[i] || items[0];
  const who = clean(s.full_name || name); const handle = clean(s.public_username || "").replace(/^@/, "");
  const isVid = String(s.media_type || "").startsWith("video/") && Boolean(safeVideo(s.media_data)); const [vidErr, setVidErr] = useState(false); const [muted, setMutedSnd] = useState(true); const vref = useRef(null);
  const asVideo = isVid && !vidErr;
  useEffect(() => { setPct(0); setVidErr(false); if (s && !s.highlight) api(`/api/connect/stories/${s.id}/view`, { method: "POST", body: JSON.stringify({ viewerKey: "profile-journey" }) }).catch(() => {}); }, [s, api]);
  const [hold, setHold] = useState(false); const [end, setEnd] = useState(false); const [musicOpen,setMusicOpen]=useState(false);
  const [paused, setPaused] = useState(false);
  const [replyBusy, setReplyBusy] = useState(false);
  const sendingReply = useRef(false);
  const closeRef = useRef(null);
  useEffect(() => {
    if (!inline) return;
    const opener = document.activeElement;
    closeRef.current?.focus();
    return () => { if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, [inline]);
  const next = useCallback(() => { if (i < items.length - 1) setI(i + 1); else onClose(); }, [i, items.length, onClose]);
  const own = isSelf || s.mine;
  const finish = useCallback(() => { if (own && !s.highlight && onAddStory) setEnd(true); else next(); }, [own, s.highlight, onAddStory, next]); // own last story → "Add another Story 🎵" (existing end-state flow)
  useEffect(() => { if (paused || hold || musicOpen || asVideo || end || replyBusy || text.trim()) return undefined; const t = setInterval(() => setPct((v) => { if (v >= 100) { if (i < items.length - 1) setI(i + 1); else finish(); return 0; } return v + 2; }), 100); return () => clearInterval(t); }, [i, items.length, finish, paused, hold, musicOpen, asVideo, end, replyBusy, text]);
  useEffect(() => { const v = vref.current; if (!v) return; if (paused || hold || end || musicOpen || replyBusy || text.trim()) v.pause?.(); else v.play?.().catch?.(() => {}); }, [hold, paused, end, musicOpen, i, asVideo, replyBusy, text]);
  const reply = async (e) => {
    e.preventDefault();
    if (!user) { onRequireLogin?.(); return; }
    if (!text.trim() || sendingReply.current) return;
    sendingReply.current = true; setReplyBusy(true);
    try {
      await api(`/api/connect/stories/${s.id}/reply`, { method: "POST", body: JSON.stringify({ reply: text.trim() }) });
      setText(""); setToast(`Reply sent to ${who.split(" ")[0]}`);
    } catch (er) { setToast(er.status ? er.message : "Couldn't confirm this reply. Check before sending it again."); }
    finally { sendingReply.current = false; setReplyBusy(false); }
  };
  const react = async () => { if (!user) { onRequireLogin?.(); return; }
    try { const d = await api(`/api/connect/stories/${s.id}/react`, { method: "POST", body: JSON.stringify({ reaction: "❤️" }) }); setLiked((m) => ({ ...m, [s.id]: Boolean(d.reaction) })); } catch (er) { setToast(er.message); } };
  const [menu, setMenu] = useState(""); // "" | "menu" | "reasons" | "reasons-prompt" | "block"
  const pr = s.prompt && s.prompt.id !== undefined ? s.prompt : null;
  const report = async (reason, prompt) => { setMenu(""); if (!user) { onRequireLogin?.(); return; }
    try { await api(`/api/connect/trust-moderation/report`, { method: "POST", body: JSON.stringify({ entityType: prompt ? "STORY_PROMPT" : "STORY", entityId: String(prompt ? pr.id : s.id), reason }) }); setToast(prompt ? "Thanks — HOWDI will review this prompt" : "Thanks — HOWDI will review this story"); } catch (er) { setToast(er.message); } };
  const mute = async () => { setMenu(""); if (!handle) return; setMuted(muteScope, handle, who, true); const deviceSaved = muteDeviceSaved(muteScope, handle); onMuted?.(handle, who); const r = user ? await syncMute(api, handle, true, muteScope) : "device";
    setToast(muteResultMessage(who, r, deviceSaved)); onClose(); };
  const block = async () => { setMenu(""); if (!user) { onRequireLogin?.(); return; }
    try { const d = await api(`/api/connect/profile/username/${encodeURIComponent(handle)}/block`, { method: "POST" }); onBlocked?.(handle);
      // the block route TOGGLES (no idempotent set-state yet): report what the server says it is now, and never retry on a lost answer
      setToast(d.blocked === false ? `Unblocked ${who.split(" ")[0]}.` : `Blocked ${who.split(" ")[0]}. They can't see your stories or prompts.`); onClose(); } catch (er) { setToast(er.status ? er.message : "We couldn't confirm that. Check before trying again."); } };
  useEffect(() => { setHold(Boolean(menu) || end); }, [menu, end]);
  useOverlayBack(() => { if (menu) setMenu(""); else if (end) setEnd(false); else onClose(); });
  const first = who.split(" ")[0];
  const shareable = s.audience === "Everyone" && !s.highlight && typeof onShare === "function";
  const nextStory = () => { if (replyBusy) return; setText(""); if (i < items.length - 1) setI(i + 1); else finish(); };
  const previousStory = () => { if (replyBusy) return; setText(""); setI(Math.max(0, i - 1)); };
  const endCard = end && <div className={inline ? "jy-end-inline" : "hsm-end-sheet"}>
    <button type="button" className="hsm-close hsm-end-close" aria-label="Close story suggestions" onClick={() => setEnd(false)}>×</button>
    <HowdiStoryMusicPrompt variant="end" onUse={(t) => { setEnd(false); onAddStory?.({ track: t }); }} onFindMore={() => { setEnd(false); onAddStory?.({ picker: true }); }} onCreatePlain={() => { setEnd(false); onAddStory?.({}); }} onNext={onNextStories ? () => { setEnd(false); onNextStories(); } : null} />
  </div>;
  return (
    <div className={inline ? "jy jy-inline" : "jy"}>
      <div className="jy-bars" aria-label={`Story ${i + 1} of ${items.length}`}>{items.map((x, k) => <span key={x.id || k}><span style={{ width: `${k < i ? 100 : k === i ? pct : 0}%` }} /></span>)}</div>
      <div className={`jy-head${own || s.highlight ? "" : " m"}`}>
        <span className="jy-ava">{who[0]?.toUpperCase()}</span>
        <span className="g"><b>{first}</b><small>{[area, s.highlight ? "Highlight" : ago(s.created_at)].filter(Boolean).join(" · ")}</small></span>
        {own && !s.highlight && <button type="button" className="jy-more" aria-label="Add to highlights" title="Add to highlights" onClick={async () => {
          try {
            await api(`/api/connect/highlights`, { method: "POST", body: JSON.stringify({ story_id: s.id, title: s.highlight_title || "Highlight" }) });
            setToast("Added to your profile highlights.");
          } catch (err) {
            setToast(err.message || "Couldn't add to highlights.");
          }
        }} style={{ color: "#fff", fontSize: 13, fontWeight: 700 }}>✦</button>}
        {!own && !s.highlight && <button className="jy-more" aria-label="More options" aria-haspopup="menu" aria-expanded={Boolean(menu)} onClick={() => setMenu(menu ? "" : "menu")}>{Ico.dots}</button>}
        <button ref={closeRef} className="jy-x" aria-label={inline ? "Close story viewer" : "Close"} onClick={onClose}>{Ico.close}</button>
        {menu === "menu" && <div className="jy-menu" role="menu">
          {handle && <button role="menuitem" onClick={mute}>{PI.mute}<span>Mute {first}'s stories</span></button>}
          <button role="menuitem" onClick={() => setMenu("reasons")}>{Ico.flag}Report</button>
          {pr && <button role="menuitem" onClick={() => setMenu("reasons-prompt")}>{Ico.flag}<span>Report this prompt</span></button>}
          {handle && <button role="menuitem" className="dang" onClick={() => setMenu("block")}>{PI.block}<span>Block {first}</span></button>}</div>}
        {(menu === "reasons" || menu === "reasons-prompt") && <div className="jy-menu" role="menu" aria-label={menu === "reasons" ? "Why are you reporting this story?" : "Why are you reporting this prompt?"}><small>Why are you reporting this?</small>
          {[["SPAM", "Spam"], ["HARASSMENT", "Harassment or bullying"], ["INAPPROPRIATE", "Inappropriate content"], ["OTHER", "Something else"]].map(([k, l]) => <button key={k} role="menuitem" onClick={() => report(k, menu === "reasons-prompt")}>{l}</button>)}</div>}
        {menu === "block" && <div className="jy-menu" role="alertdialog" aria-label={`Block ${first}?`}><small>Block {first}? They won't see your stories or prompts, and you won't see theirs.</small>
          <button role="menuitem" className="dang" onClick={block}>Block {first}</button><button role="menuitem" onClick={() => setMenu("")}>Cancel</button></div>}
      </div>
      <div className="jy-media" onPointerDown={() => setHold(true)} onPointerUp={() => setHold(false)} onPointerLeave={() => setHold(false)}>
        {asVideo && <video ref={vref} className="jy-vid" src={safeVideo(s.media_data)} muted={muted} autoPlay playsInline aria-label={`${first}'s story video`}
            onTimeUpdate={(e) => { const d = e.currentTarget.duration; if (d > 0) setPct(Math.min(100, (e.currentTarget.currentTime / d) * 100)); }} onEnded={nextStory} onError={() => { setPaused(true); setVidErr(true); }} />}
        {!asVideo && isImg(s.media_data) && String(s.media_type || "").startsWith("image") && <img src={s.media_data} alt="" />}
        {clean(s.content) && <span className={`cap${(asVideo || (isImg(s.media_data) && String(s.media_type || "").startsWith("image"))) ? " jy-overlay-cap" : ""}`}>{clean(s.content)}</span>}
        {!inline && <button className="jy-nav prev" aria-label="Previous story" onClick={previousStory} />}
        {!inline && <button className="jy-nav next" aria-label="Next story" onClick={nextStory} />}
        {s.music_track && <LicensedJourneyMusic scope={sessionScope} value={s.music_track} onActive={setMusicOpen}/>}
        {asVideo && <button type="button" className="jy-snd" aria-label={muted ? "Turn sound on" : "Turn sound off"} aria-pressed={!muted} onClick={() => setMutedSnd(!muted)}>{muted ? "Sound off" : "Sound on"}</button>}
        {pr && <PromptSticker prompt={pr} onJoin={!own && onJoinPrompt ? () => onJoinPrompt(pr) : undefined} onOpen={onOpenPrompt ? () => onOpenPrompt(pr) : undefined} />}
      </div>
      {vidErr && <div className="jy-recovery" role="status">Story video couldn't play. <button type="button" onClick={() => { setVidErr(false); setPaused(false); }}>Retry</button></div>}
      {inline && <div className="jy-inline-actions" aria-label="Story actions">
        <button type="button" disabled={replyBusy || i === 0} onClick={previousStory}>Previous</button>
        <button type="button" aria-pressed={paused} onClick={() => setPaused((value) => !value)}>{paused ? "Play" : "Pause"}</button>
        <button type="button" disabled={replyBusy} onClick={nextStory}>Next</button>
        {shareable && <button type="button" onClick={() => onShare(s)}>Share</button>}
      </div>}
      {!own && !s.highlight && <form className="jy-foot" onSubmit={reply}>
        <label><input value={text} maxLength={500} readOnly={replyBusy} onChange={(e) => setText(e.target.value)} onFocus={() => setHold(true)} onBlur={() => setHold(false)} placeholder={`Reply to ${first}`} aria-label={`Reply to ${first}`} /></label>
        <button type="button" className={`jy-react${liked[s.id] ? " on" : ""}`} aria-label="React" aria-pressed={Boolean(liked[s.id])} onClick={react}>{Ico.heart}</button>
        {inline && <button type="submit" className="jy-send" disabled={!text.trim() || replyBusy}>{replyBusy ? "Sending…" : "Send"}</button>}
      </form>}
      {end && (inline ? <div data-story-end-sheet>{endCard}</div> : createPortal(<div className="hsm-end-overlay" data-story-end-sheet onMouseDown={(e) => { if (e.target === e.currentTarget) setEnd(false); }}>{endCard}</div>, document.body))}
    </div>
  );
}

// MSG-E01 "Your status" (approved Messaging V2 Group E), Zen v2 styling. Saves through PUT /api/connect/profile/me with the complete
// current profile (the route replaces the row). Audience chips that have no backend are dimmed and say so (Codex M-PS1):
// the status quote is visible to anyone who can view the profile; "online" visibility is the existing on/off setting (activity_visible).
// Availability (Available / Busy / Do not disturb) sets the state the chat header shows — ZEN V2 CONSISTENT — NEW PROPOSAL (tracked).
function StatusSheet({ p, api, onClose, onSaved }) {
  const [text, setText] = useState(p.status_message || "");
  const cur = String(p.availability_status || "AVAILABLE").toUpperCase();
  const [avail, setAvail] = useState(["AVAILABLE", "BUSY", "DO_NOT_DISTURB"].includes(cur) ? cur : "AVAILABLE");
  const [online, setOnline] = useState(p.activity_visible !== false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const save = async (e) => { e.preventDefault(); setBusy(true); setErr("");
    try { const d = await api("/api/connect/profile/me", { method: "PUT", body: JSON.stringify(profileToBody(p, { statusMessage: text.trim().slice(0, 160), availabilityStatus: avail, activityVisible: online })) }); onSaved?.(d); }
    catch (er) { setErr(er.message); } finally { setBusy(false); } };
  const Chip = ({ on, dim, children, onClick }) => <button type="button" className={`pv2-chip${on ? " on" : ""}${dim ? " dim" : ""}`} aria-pressed={on} aria-disabled={dim} onClick={dim ? () => setErr("Audience controls aren't available yet.") : onClick}>{children}</button>;
  return createPortal(
    <div className="pv2-sheet-bg" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="pv2-sheet" role="dialog" aria-modal="true" aria-label="Your status" onSubmit={save}>
        <div className="pv2-head"><h1>Your status</h1><button type="button" className="pv2-iconbtn" aria-label="Close" onClick={onClose}>{Ico.close}</button></div>
        <label className="pv2-field"><input value={text} maxLength={160} placeholder="At work · back by 6pm" aria-label="Status" onChange={(e) => setText(e.target.value)} /><small>{160 - text.length} left · shown in chat headers</small></label>
        <div className="pv2-sub2">Availability</div>
        <div className="pv2-chips">{[["AVAILABLE", "Available"], ["BUSY", "Busy"], ["DO_NOT_DISTURB", "Do not disturb"]].map(([k, l]) => <Chip key={k} on={avail === k} onClick={() => setAvail(k)}>{l}</Chip>)}</div>
        <div className="pv2-sub2">Who can see it</div>
        <div className="pv2-chips"><Chip dim>Contacts</Chip><Chip on>Everyone</Chip><Chip dim>Nobody</Chip></div>
        <div className="pv2-sub2">Who can see when you're online</div>
        <div className="pv2-chips"><Chip dim>Contacts</Chip><Chip on={online} onClick={() => setOnline(true)}>Everyone</Chip><Chip on={!online} onClick={() => setOnline(false)}>Nobody</Chip></div>
        {err && <p className={/aren't available/.test(err) ? "pv2-info" : "pv2-err"} role={/aren't available/.test(err) ? "status" : "alert"}>{err}</p>}
        <button className="pv2-btn pri" type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
      </form>
    </div>, document.body);
}
