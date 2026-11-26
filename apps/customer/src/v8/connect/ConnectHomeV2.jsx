// HOWDI Connect — Home, Zen v2 C01 (founder-approved ZEN-V2-GALLERY-20261012, Design canvas project/C01-Connect-Home.dc.html)
// and Post, C02 (project/C02-Connect-Post.dc.html). Stories open the approved C03 viewer (Journey, shared with C19).
//
// Real API only (no sample cards, no mock counts):
//   stories ........ GET /api/connect/stories (audience-checked by the server) · grouped by author; "seen" rings are remembered on this device
//                    (the server has no viewed flag on this route — Codex F-S1)
//   groups ring .... GET /api/connect/groups-channels?type=GROUP (joined) → opens the group chat (C12)
//   feed ........... GET /api/connect/feed (viewer-scoped: audience, subscribers, blocks, private profiles)
//                    For you = the feed · Following = posts whose author you follow · Nearby = posts tagged with your service area
//   cheer .......... POST /api/connect/posts/:id/reaction (toggle) · save: POST …/save · share: POST …/share {channel}
//   comments ....... GET/POST /api/connect/posts/:id/comments {content}
//   follow ......... POST /api/connect/profile/username/:u/follow (toggle)
// "Buy this piece" is shown only when the post carries a HOWDI product link (resource_url → /shop/product/:id) — never guessed.
// Not drawn because no backend exists: comment role badges (F-C1), post author profession · area on feed rows (F-A1),
// video duration from the server (read from the loaded file instead).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { HandleStep } from "../../components/HowdiOnboardingV2.jsx";
import { createPortal } from "react-dom";
import { Journey } from "./ProfileV2.jsx";
import { PromptsHub, PromptCreate, MutedSheet, PI } from "./PromptsV2.jsx";
import { loadMuted, setMuted, syncMute, pullMuted, draftOwnerOf, saveDraft } from "./prompts.js";
import "./prompts-v2.css";
import StoryCreateV2 from "./StoryCreateV2.jsx";
import FounderStoryWorkflow from "../founder-flow/FounderStoryWorkflow.jsx";
import StoryAudienceManager from "./StoryAudienceManager.jsx";
import { PostBar } from "./PostActions.jsx";
import "./connect-home-v2.css";
import { REQUEST_GATE, boundaryOf, gateError, mayStartRequest, settleIfCurrent } from "./connect-request-gate.mjs";
import { scopeOf, useScopedState } from "./connect-scoped-state.mjs";
import { mediaAspectRatio, mediaAspectRatioFromPost } from "./connect-media-layout.mjs";
import { connectPostMediaItems } from "./connect-post-media.mjs";

const PRODUCT_RE = /\/shop\/product\/(\d+)\/?$/;
const I = {
  plus: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>,
  plusS: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>,
  group: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M15.5 5.2a3.2 3.2 0 0 1 0 6.4"/><path d="M17.5 14.2c2 .6 3.5 2.4 3.5 5.3"/></svg>,
  heart: (f) => <svg width="20" height="20" viewBox="0 0 24 24" fill={f ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>,
  comment: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4.5 5.5h15v10h-8l-4.5 3.5v-3.5h-2.5z"/></svg>,
  share: <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 13v6h16v-6"/><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/></svg>,
  save: (f) => <svg width="21" height="21" viewBox="0 0 24 24" fill={f ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 4h12v16l-6-4-6 4z"/></svg>,
  bag: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>,
  play: <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>,
  back: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>,
  up: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>,
  upS: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>,
  refresh: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg>,
  send: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>,
};
const first = (s) => String(s || "").trim().split(/\s+/)[0] || "";
const initial = (s) => (String(s || "H").trim()[0] || "H").toUpperCase();
const secureOperationKey = () => {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    if (!globalThis.crypto?.getRandomValues) return "";
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
    const h = [...bytes].map((x) => x.toString(16).padStart(2, "0")).join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  } catch { return ""; }
};
const isImg = (s) => /^(data:image\/|https?:\/\/)/.test(String(s || ""));
const ago = (t) => { const m = Math.max(1, Math.round((Date.now() - new Date(t).getTime()) / 60000)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const seenKey = (u) => `howdi.stories.seen.${u || "guest"}`;
const readSeen = (u) => { try { return new Set(JSON.parse(localStorage.getItem(seenKey(u)) || "[]")); } catch { return new Set(); } };
const writeSeen = (u, set) => { try { localStorage.setItem(seenKey(u), JSON.stringify([...set].slice(-300))); } catch { /* per-device convenience only */ } };
// Overlay ownership (P1-02): an overlay is shown only while the boundary that created it is still the current boundary.
// The check runs during render, so a previous session's overlay is absent from the first committed frame of a new session.
// Stable empty values for scoped state (the hook requires a stable initial).
const NO_ROWS = []; const FY0 = { next: null, more: false, busy: false }; const FOL0 = { posts: null, next: null, more: false, busy: false, err: "" }; const REFRESH0 = { state: "idle", msg: "" };
const ownedBy = (x, b) => (x && b && x.__scope === b ? x : null);
const stamp = (v, ref) => (v ? { ...(typeof v === "object" ? v : {}), __scope: ref.current } : null);

export function ConnectPostMedia({ post, compact }) { // preserve intrinsic proportions for mixed-aspect feed media
  const [dur, setDur] = useState(0);
  const items = connectPostMediaItems(post);
  const [index, setIndex] = useState(0);
  const active = items[Math.min(index, Math.max(0, items.length - 1))];
  const m = active?.src || "";
  const knownRatio = index === 0 ? mediaAspectRatioFromPost(post) : null;
  const [ratio, setRatio] = useState(knownRatio);
  const [mediaState, setMediaState] = useState("loading");
  useEffect(() => { setIndex(0); setRatio(knownRatio); setDur(0); setMediaState("loading"); }, [post.id, post.media_data, post.media_gallery]);
  useEffect(() => { setRatio(knownRatio); setDur(0); setMediaState("loading"); }, [post.id, m, knownRatio]);
  const measure = (element) => {
    const measured = mediaAspectRatio(element?.naturalWidth || element?.videoWidth, element?.naturalHeight || element?.videoHeight);
    if (measured) setRatio(measured);
  };
  if (!active) return null;
  const frameStyle = { aspectRatio: String(ratio || 1) };
  const move = (event, next) => {
    event.stopPropagation();
    setIndex(Math.max(0, Math.min(items.length - 1, next)));
  };
  return (
    <span className={`ch-media${compact ? " sm" : ""}`} style={frameStyle} data-media-aspect={ratio || "unmeasured"} role={items.length > 1 ? "group" : undefined} aria-label={items.length > 1 ? `Post media, ${items.length} items` : undefined} aria-busy={mediaState === "loading"}>
      {mediaState === "error" ? <span className="ch-media-error" role="status">Media unavailable</span>
        : active.type === "video"
          ? <video src={m} playsInline preload="metadata" controls={!compact} onLoadedMetadata={(e) => { measure(e.currentTarget); if (Number.isFinite(e.target.duration)) setDur(e.target.duration); setMediaState("loaded"); }} onError={() => setMediaState("error")} />
          : <img src={m} alt="" loading="lazy" onLoad={(e) => { measure(e.currentTarget); setMediaState("loaded"); }} onError={() => setMediaState("error")} />}
      {mediaState === "loading" && <span className="ch-media-loading" role="status">Loading media…</span>}
      {active.type === "video" && dur > 0 && <span className="ch-dur">{I.play}{mmss(dur)}</span>}
      {items.length > 1 && <>
        <span className="ch-media-position" aria-live="polite">{index + 1} / {items.length}</span>
        <button type="button" className="ch-media-nav prev" disabled={index === 0} aria-label="Previous post media item" onClick={(event) => move(event, index - 1)}>{I.back}</button>
        <button type="button" className="ch-media-nav next" disabled={index === items.length - 1} aria-label="Next post media item" onClick={(event) => move(event, index + 1)}>{I.back}</button>
      </>}
    </span>);
}

// Quote / Repost rows (Codex contract 16 Oct 2026): post_type QUOTE|REPOST + parent_post_id; `source_post` is present only while the original is still visible.
function SourcePost({ post, onOpen }) {
  const t = String(post.post_type || "").toUpperCase(); if (t !== "QUOTE" && t !== "REPOST") return null;
  const sp = post.source_post;
  return (<div className="ch-src" role="group" aria-label={t === "QUOTE" ? "Quoted post" : "Reposted post"}>
    <span className="ch-src-k">{t === "QUOTE" ? "Quoted post" : "Reposted"}</span>
    {sp ? (<div className="ch-src-b"><b>{sp.full_name || "HOWDI member"}</b>{sp.public_username ? <small> @{sp.public_username}</small> : null}
      {sp.content ? <p className="ch-text">{sp.content}</p> : null}<ConnectPostMedia post={sp} compact /></div>)
      : <div className="ch-src-b"><small>The original post isn't available.</small></div>}
  </div>);
}

// feed rows carry no profession / area (Codex F-A1), so each distinct author's public profile is read once and cached
const authorCache = new Map();
function useAuthorInfo(api, handle) {
  const [info, setInfo] = useState(() => authorCache.get(handle) || null);
  useEffect(() => { if (!handle || authorCache.has(handle)) { setInfo(authorCache.get(handle) || null); return undefined; } let live = true;
    const pending = authorCache.get(`p:${handle}`) || api(`/api/connect/public-profile/username/${encodeURIComponent(handle)}`).then((d) => { const v = { profession: d.profile?.profession_title || d.profile?.headline || "", area: d.profile?.service_area || "" }; authorCache.set(handle, v); return v; }).catch(() => { authorCache.set(handle, {}); return {}; });
    authorCache.set(`p:${handle}`, pending); pending.then((v) => live && setInfo(v)); return () => { live = false; }; }, [api, handle]);
  return info || {};
}
function Author({ p, onOpen, api }) {
  const username = p.public_username || p.author?.public_username || p.username || p.author?.username || "";
  const cleanHandle = username && username !== "undefined" && username !== "null" ? String(username).replace(/^@/, "") : "";
  const fullName = p.full_name || p.author?.full_name || p.name || p.author?.name || (cleanHandle ? `@${cleanHandle}` : "HOWDI member");
  const a = useAuthorInfo(api, cleanHandle);
  return (
    <button type="button" className="ch-author" onClick={() => cleanHandle && onOpen?.(cleanHandle)}>
      <span className="ch-ava">{isImg(p.profile_image) ? <img src={p.profile_image} alt="" /> : initial(fullName || cleanHandle || "H")}</span>
      <span className="g"><b>{first(fullName) || (cleanHandle ? `@${cleanHandle}` : "HOWDI member")}</b><small>{[a.profession || (cleanHandle ? `@${cleanHandle}` : ""), p.location_name || p.local_city || a.area || "", ago(p.published_at || p.created_at)].filter(Boolean).join(" · ")}</small></span>
    </button>);
}

export default function ConnectHomeV2({ sessionScope, apiBase = "", getAuthHeaders = () => ({}), sessionBoundary, user, me, onOpenProfile, onCreateStory, onCreatePost, onOpenVibe, onOpenLive, onOpenSpaces, onOpenArticles, onOpenPodcasts, onOpenCreator, onOpenExplore, onOpenGroup, onOpenProduct, onRequireLogin, onOpenMessages, openStoryKey = 0, initialPost, onClearInitialPost, onOpenDateSearch }) {
  const authRef = useRef(getAuthHeaders); authRef.current = getAuthHeaders;
  // The host boundary is the only scope (no local fallback). A signed-in account without a valid boundary may not start
  // a request; a response for a boundary that has since changed (sign-out, sign-in, account switch) is dropped.
  const boundary = boundaryOf(sessionBoundary);
  const boundaryRef = useRef(boundary); boundaryRef.current = boundary;
  const userRef = useRef(user); userRef.current = user;
  // Scope of THIS render. Feed, Story, group and related account state is stamped with it and shown only under it (render-time gate).
  const scopeNow = scopeOf(boundary, user); const scopeLive = useRef(scopeNow); scopeLive.current = scopeNow;
  const api = useCallback((path, opts = {}) => {
    const scope = boundaryRef.current;
    if (!mayStartRequest({ signedIn: Boolean(userRef.current), boundary: scope })) return Promise.reject(gateError(REQUEST_GATE.NO_SESSION));
    return settleIfCurrent(scope, () => boundaryRef.current, (async () => {
      const r = await fetch(`${apiBase}${path}`, { cache: "no-store", ...opts, headers: { "Content-Type": "application/json", ...authRef.current(), ...(opts.headers || {}) } });
      const d = await r.json().catch(() => ({})); if (!r.ok || d.status === "error") { const e = new Error(d.message || "Request failed"); e.status = r.status; e.code = d.code || ""; throw e; } return d;
    })());
  }, [apiBase]);
  const [tab, setTab] = useState("foryou");
  const [pickHandle, setPickHandle] = useState(false);
  const [posts, setPosts] = useScopedState(scopeNow, null); const [stories, setStories] = useScopedState(scopeNow, NO_ROWS); const [groups, setGroups] = useScopedState(scopeNow, NO_ROWS);
  const [convs, setConvs] = useScopedState(scopeNow, NO_ROWS); const [suggest, setSuggest] = useScopedState(scopeNow, NO_ROWS); const [live, setLive] = useScopedState(scopeNow, NO_ROWS); // X02 desktop rail
  const [quickTargets, setQuickTargets] = useScopedState(scopeNow, { state: "idle", recipients: [], groups: [] });
  const [err, setErr] = useScopedState(scopeNow, ""); const [toast, setToast] = useScopedState(scopeNow, "");
  const [viewRaw, setViewRaw] = useState(null); const view = ownedBy(viewRaw, boundary); const setView = (v) => setViewRaw(stamp(v, boundaryRef)); // {kind:"journey", items, name, area} | {kind:"post", post}
  // Account-scoped device caches (seen, muted) are keyed by the authoritative session boundary, never by a username that can lag it.
  const [seen, setSeen] = useState(() => (boundary ? readSeen(boundary) : new Set()));
  const [hubRaw, setHubRaw] = useState(null); const hub = ownedBy(hubRaw, boundary); const setHub = (v) => setHubRaw(stamp(v, boundaryRef));
  const [creatingRaw, setCreatingRaw] = useState(null); const creating = Boolean(ownedBy(creatingRaw, boundary)); const setCreating = (on) => setCreatingRaw(on ? stamp({}, boundaryRef) : null);
  const [mutedRaw, setMutedRaw] = useState(null); const mutedOpen = Boolean(ownedBy(mutedRaw, boundary)); const setMutedOpen = (on) => setMutedRaw(on ? stamp({}, boundaryRef) : null);
  // The muted list is valid only for the boundary that loaded it; a list loaded for another session is never rendered.
  const [mutedState, setMutedState] = useState(() => ({ scope: boundary, list: boundary ? loadMuted(boundary) : [] }));
  const muted = boundary && mutedState.scope === boundary ? mutedState.list : [];
  const setMutedList = (list, scope = boundaryRef.current) => setMutedState({ scope, list });
  // The server's muted list for THIS session is authoritative; the device cache is read back under the same boundary key only.
  useEffect(() => { if (!boundary) return; pullMuted(api, boundary).then((l) => { if (l) setMutedList(loadMuted(boundary), boundary); }); }, [boundary]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (openStoryKey && user) setView({ kind: "story-create" }); }, [openStoryKey, user]); // C14 "Story" chip → C04
  useEffect(() => {
    if (view?.kind !== "quick-send") return undefined;
    if (!user || !boundary) { setQuickTargets({ state: "error", recipients: [], groups: [] }); return undefined; }
    let active = true;
    const requestBoundary = boundary;
    setQuickTargets({ state: "loading", recipients: [], groups: [] });
    Promise.all([api("/api/connect/conversations"), api("/api/connect/groups-channels?type=GROUP")]).then(([conversationData, groupData]) => {
      if (!active || boundaryRef.current !== requestBoundary) return;
      const recipients = (conversationData.conversations || []).filter(row => row?.id != null && (row.public_username || row.username)).map(row => ({
        id: row.id, public_username: String(row.public_username || row.username).replace(/^@/, ""), full_name: row.full_name || "HOWDI member", profile_image: row.profile_image || "",
      }));
      const authorizedGroups = (groupData.spaces || []).filter(row => row?.id != null && row.joined === true && String(row.space_type || "GROUP").toUpperCase() === "GROUP").map(row => ({ id: row.id, name: row.name, joined: true, privacy: row.privacy }));
      setQuickTargets({ state: "ready", recipients, groups: authorizedGroups });
    }).catch(() => {
      if (active && boundaryRef.current === requestBoundary) setQuickTargets({ state: "error", recipients: [], groups: [] });
    });
    return () => { active = false; };
  }, [view?.kind, api, user, boundary]);
  useEffect(() => {
    if (initialPost) {
      setView({ kind: "post", post: initialPost });
      onClearInitialPost?.();
    }
  }, [initialPost]); // eslint-disable-line
  // C01 sits under the approved shell header AND the Connect section strip (home keeps the strip; sub-pages hide it)
  // the page starts at the header box (so its background sits behind the strip's transparent padding) and pads down past the strip
  const [top, setTop] = useState(0); const [pad, setPad] = useState(0);
  useEffect(() => {
    const m = () => {
      const hd = [document.querySelector(".fhv-header"), document.querySelector("header.header .header-inner"), document.querySelector("header.header")]
        .find((el) => el && el.getBoundingClientRect().height > 0);
      if (!hd) { setTop(0); setPad(0); return; }
      const hb = hd.getBoundingClientRect().bottom;
      const kids = hd.classList.contains("fhv-header")
        ? []
        : [...hd.querySelectorAll("*")].map((n) => n.getBoundingClientRect()).filter((r) => r.height > 0 && r.height < 90 && r.width > 40 && r.bottom <= hb + 60);
      const low = Math.round(Math.max(hb, ...kids.map((r) => r.bottom)));
      setTop(Math.round(hb));
      setPad(Math.max(0, low - Math.round(hb)));
    };
    m(); const t = setTimeout(m, 400); window.addEventListener("resize", m);
    return () => { clearTimeout(t); window.removeEventListener("resize", m); };
  }, []);
  // CONNECT-FEED-REFRESH-001 (founder-approved FR01–FR05): the feed is fetched by ONE single-flight request at a time and MERGED by post id
  // (the list is never wholesale-replaced under the reader, so post DOM — incl. any video and its position — is kept).
  // Pull / Refresh / Retry insert new posts at the top; the 30 s poll only CHECKS and shows the "N new posts" pill.
  // Codex contract 16 Oct 2026 (GET /api/connect/feed?tab=for_you|following&limit&cursor&since): Following is filtered by the SERVER (own list, Bearer session),
  // `cursor` loads older rows, `since=<ISO>` returns only strictly newer rows (used by the 30 s check). There is no newer_count: the pill count is the number
  // of genuinely new ids. Pull / Refresh re-read the first page and merge (so counts of posts already on screen update). Nearby is still a device filter
  // of For you (no server contract). Not yet exercised against a live server (Codex: PostgreSQL/HTTP verification pending).
  const postsRef = useRef(null); postsRef.current = posts;
  const flight = useRef(new Map()); const [pending, setPending] = useScopedState(scopeNow, NO_ROWS); const [refresh, setRefresh] = useScopedState(scopeNow, REFRESH0); // idle | busy | failed
  const [live2, setLive2] = useState(""); // aria-live text
  const [fy, setFy] = useScopedState(scopeNow, FY0); // For you paging
  const [fol, setFol] = useScopedState(scopeNow, FOL0); // Following list (server-filtered)
  const folRef = useRef(null); folRef.current = fol.posts;
  // Feed cursor v2 (16 Oct 2026): a first-page response carries an exact refresh watermark (refresh_since + refresh_since_id, microsecond-precise). When the server sends it the
  // 30 s check uses it (no repeats, nothing missed); an older server without it falls back to the millisecond time of the newest row (repeats possible, de-duplicated by id).
  // Refresh watermarks belong to the scope that produced them; another scope never reads them.
  const wmRef = useRef({ scope: null, for_you: null, following: null });
  const getWm = (t) => (wmRef.current.scope === scopeLive.current ? wmRef.current[t] : null);
  const setWm = (t, v) => { if (wmRef.current.scope !== scopeLive.current) wmRef.current = { scope: scopeLive.current, for_you: null, following: null }; wmRef.current[t] = v; };
  const newest = (list) => { let m = 0; for (const p of list || []) { const t = Date.parse(p.published_at || p.created_at || ""); if (Number.isFinite(t) && t > m) m = t; } return m ? new Date(m).toISOString() : ""; };
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  const merge = (cur, incoming) => { const byId = new Map((cur || []).map((p) => [p.id, p])); const out = []; const seenIds = new Set();
    for (const p of incoming) { if (seenIds.has(p.id)) continue; seenIds.add(p.id); out.push(byId.has(p.id) ? { ...byId.get(p.id), ...p } : p); }
    for (const p of cur || []) if (!seenIds.has(p.id)) out.push(p); // keep what the reader already has (dedupe by id)
    return out; };
  const fetchFeed = useCallback((o = {}) => { const q = new URLSearchParams({ tab: o.tab === "following" ? "following" : "for_you", limit: "50" }); if (o.cursor) q.set("cursor", o.cursor); if (o.since) q.set("since", o.since); if (o.since && o.sinceId) q.set("since_id", String(o.sinceId));
    const key = `${String(scopeLive.current)}|${q.toString()}`; const m = flight.current; if (m.has(key)) return m.get(key); // single-flight per query: concurrent pulls/polls share one request
    const f = api(`/api/connect/feed?${q.toString()}`).then((d) => { if (!o.cursor && !o.since && d.refresh_since && d.refresh_since_id) setWm(o.tab === "following" ? "following" : "for_you", { t: d.refresh_since, id: d.refresh_since_id }); return { posts: d.posts || [], next: d.next_cursor || null, more: Boolean(d.has_more) }; }).finally(() => { m.delete(key); }); m.set(key, f); return f; }, [api]);
  const loadFollowing = useCallback(async () => { if (!user) { setFol({ posts: [], next: null, more: false, busy: false, err: "login" }); return; }
    setFol((f) => ({ ...f, busy: true, err: "" }));
    try { const d = await fetchFeed({ tab: "following" }); setFol({ posts: d.posts, next: d.next, more: d.more, busy: false, err: "" }); }
    catch (e) { setFol((f) => ({ ...f, posts: f.posts || [], busy: false, err: e.status === 401 ? "login" : (e.message || "Couldn't load Following.") })); } }, [fetchFeed, user]);
  useEffect(() => { if (tab === "following" && fol.posts === null && !fol.busy) loadFollowing(); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPending([]); }, [tab]);
  const loadOlder = useCallback(async () => { const f = tab === "following"; const cur = f ? fol : fy; if (!cur.next || cur.busy) return;
    (f ? setFol : setFy)((x) => ({ ...x, busy: true }));
    try { const d = await fetchFeed({ tab: f ? "following" : "for_you", cursor: cur.next });
      if (f) { setFol((x) => ({ ...x, posts: merge(x.posts, [...(x.posts || []), ...d.posts]), next: d.next, more: d.more, busy: false })); }
      else { setPosts((c) => merge(c, [...(c || []), ...d.posts])); setFy({ next: d.next, more: d.more, busy: false }); }
    } catch { (f ? setFol : setFy)((x) => ({ ...x, busy: false })); setToast("Couldn't load older posts. Try again."); } }, [tab, fol, fy, fetchFeed]); // eslint-disable-line react-hooks/exhaustive-deps
  const refreshFeed = useCallback(async (why = "pull") => {
    if (refresh.state === "busy") return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) { setOffline(true); setLive2("You're offline. Showing what you already had."); return; }
    setRefresh({ state: "busy", msg: "" }); setLive2("Refreshing your feed");
    try { const f = tab === "following"; const d = await fetchFeed({ tab: f ? "following" : "for_you" }); const incoming = d.posts; const have = new Set(((f ? folRef.current : postsRef.current) || []).map((p) => p.id)); const fresh = incoming.filter((p) => !have.has(p.id));
      if (f) setFol((x) => ({ ...x, posts: merge(x.posts, incoming), err: "", ...(x.posts === null ? { next: d.next, more: d.more } : {}) })); else { setPosts((cur) => merge(cur, incoming)); setFy((x) => (postsRef.current === null ? { next: d.next, more: d.more, busy: false } : x)); }
      setPending([]); setErr("");
      setRefresh({ state: "idle", msg: fresh.length ? `${fresh.length} new post${fresh.length === 1 ? "" : "s"}` : "You're all caught up" });
      setLive2(fresh.length ? `${fresh.length} new post${fresh.length === 1 ? "" : "s"} loaded` : "You're all caught up");
    } catch (e) { setRefresh({ state: "failed", msg: "" }); setLive2("Couldn't refresh. Showing what you already had."); }
    void why; }, [fetchFeed, refresh.state, tab]);
  const checkNew = useCallback(async () => { if (typeof document !== "undefined" && document.hidden) return; if (flight.current.size) return; // single-flight: a refresh or page load already in flight covers this poll
    try { const f = tab === "following"; const cur = f ? folRef.current : postsRef.current; if (cur === null) return; const wm = getWm(f ? "following" : "for_you"); const since = wm ? wm.t : newest(cur);
      const incoming = (await fetchFeed({ tab: f ? "following" : "for_you", ...(since ? { since } : {}), ...(wm ? { sinceId: wm.id } : {}) })).posts; const have = new Set(cur.map((p) => p.id)); const fresh = incoming.filter((p) => !have.has(p.id));
      setPending(fresh); if (fresh.length) setLive2(`${fresh.length} new post${fresh.length === 1 ? "" : "s"} available`); } catch { /* the check is silent; Retry lives on explicit refresh */ } }, [fetchFeed, tab]);
  const load = useCallback(async () => {
    try { const d = await fetchFeed({ tab: "for_you" }); setPosts((cur) => (cur === null ? d.posts : merge(cur, d.posts))); setFy((x) => ({ ...x, next: d.next, more: d.more })); setErr(""); } catch (e) { setErr(e.message); setPosts((p) => p || []); }
    loadSide(); }, [fetchFeed]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadSide = useCallback(() => {
    api("/api/connect/stories").then((d) => setStories(d.stories || [])).catch(() => setStories([]));
    if (user) api("/api/connect/groups-channels?type=GROUP").then((d) => { const all = d.spaces || []; setGroups(all.filter((g) => g.joined)); setSuggest(all.filter((g) => !g.joined && g.privacy === "PUBLIC").slice(0, 3)); }).catch(() => { setGroups([]); setSuggest([]); });
    if (user) api("/api/connect/conversations").then((d) => setConvs((d.conversations || []).slice(0, 2))).catch(() => setConvs([]));
    api("/api/connect/live-discovery").then((d) => setLive((d.rooms || []).filter((r) => String(r.session_status || "").toUpperCase() === "LIVE").slice(0, 1))).catch(() => setLive([]));
  }, [api, user]);
  // first load once; every 30 s: side panels refresh as before, the feed is only CHECKED (no replacement under the reader)
  // Session boundary changed (sign-in, sign-out, account switch): drop everything the previous boundary loaded and any
  // in-flight single-flight entries, so nothing from the previous account can merge into the new session.
  useEffect(() => {
    flight.current.clear(); wmRef.current = { scope: null, for_you: null, following: null };
    setPosts(null); setFy({ next: null, more: false, busy: false }); setFol({ posts: null, next: null, more: false, busy: false, err: "" });
    setStories([]); setGroups([]); setSuggest([]); setConvs([]); setLive([]); setPending([]); setErr("");
    // Account-scoped overlays and transient UI from the previous boundary must not survive the transition.
    setView(null); setHub(null); setCreating(false); setMutedOpen(false); setToast("");
    // A request abandoned by the boundary change is held (never settles), so refresh must not stay busy.
    setRefresh({ state: "idle", msg: "" }); setLive2("");
    // Per-account local state follows the new account (keyed by username; never reused across accounts).
    setSeen(boundary ? readSeen(boundary) : new Set()); setMutedList(boundary ? loadMuted(boundary) : [], boundary);
  }, [boundary]);
  // Following reloads when the authoritative boundary changes while the user stays on the Following tab.
  const followBoundary = useRef(boundary);
  useEffect(() => {
    if (followBoundary.current === boundary) return;
    followBoundary.current = boundary;
    if (tab === "following") loadFollowing();
  }, [boundary]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); const t = setInterval(() => { loadSide(); checkNew(); }, 30000); return () => clearInterval(t); }, [load, loadSide, checkNew, boundary]);
  // offline: keep the feed, say so, and refresh once the connection is back
  const refreshRef = useRef(null); refreshRef.current = refreshFeed;
  useEffect(() => { const off = () => setOffline(true); const on = () => { setOffline(false); refreshRef.current?.("online"); };
    window.addEventListener("offline", off); window.addEventListener("online", on); return () => { window.removeEventListener("offline", off); window.removeEventListener("online", on); }; }, []);
  useEffect(() => { if (!refresh.msg) return undefined; const t = setTimeout(() => setRefresh((r) => (r.state === "idle" ? { ...r, msg: "" } : r)), 2600); return () => clearTimeout(t); }, [refresh.msg]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(""), 2600); return () => clearTimeout(t); }, [toast]);

  // stories grouped by author (oldest first inside a ring); your own first
  const rings = useMemo(() => {
    const m = new Map();
    for (const s of [...stories].filter((x) => {
      const u = x.public_username || x.author?.public_username;
      return !muted.some((m) => m.handle === u);
    }).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))) {
      const u = s.public_username || s.author?.public_username;
      const cleanU = u && u !== "undefined" && u !== "null" ? String(u).replace(/^@/, "") : "";
      const fn = s.full_name || s.author?.full_name || s.author?.name || s.name || (cleanU ? `@${cleanU}` : "Story");
      const k = cleanU || `s_${s.id || fn}`;
      if (!m.has(k)) m.set(k, { key: k, name: fn, handle: cleanU, mine: Boolean(s.mine), items: [] });
      m.get(k).items.push(s);
    }
    const list = [...m.values()].map((r) => ({ ...r, unseen: r.items.some((s) => !seen.has(String(s.id))) }));
    return [...list.filter((r) => r.mine), ...list.filter((r) => !r.mine).sort((a, b) => Number(b.unseen) - Number(a.unseen))];
  }, [stories, seen, muted]);
  const openRing = (r) => { setView({ kind: "journey", items: r.items, name: r.name, area: r.items[0]?.service_area || "" });
    const next = new Set(seen); r.items.forEach((s) => next.add(String(s.id))); setSeen(next); if (boundary) writeSeen(boundary, next); };

  // scroll container = this page (.ch). Per-tab scroll memory; ↑ after about one screen; pull-to-refresh at the very top.
  const rootRef = useRef(null); const scrollMem = useRef({}); const [showUp, setShowUp] = useState(false); const [fab, setFab] = useState(null); const [pull, setPull] = useState(0);
  const switchTab = (k) => { if (k === tab) return; scrollMem.current[tab] = rootRef.current?.scrollTop || 0; setTab(k); };
  useLayoutEffect(() => { const el = rootRef.current; if (el) el.scrollTop = scrollMem.current[tab] || 0; }, [tab]);
  const placeFab = useCallback(() => { // FR03: 12 px above the dock; phones/tablets at the right edge (action rows are left-aligned), desktop in the gutter
    const dock = document.querySelector(".howdi-dock-v2")?.getBoundingClientRect(); const col = rootRef.current?.querySelector(".ch-in")?.getBoundingClientRect(); const size = 44;
    const bottom = dock && dock.height ? Math.max(16, Math.round(window.innerHeight - dock.top + 12)) : 24;
    const right = window.innerWidth >= 700 && col ? Math.max(12, Math.round(window.innerWidth - col.right - size - 16)) : 12; setFab({ bottom, right }); }, []);
  // "never obstructs a control": while a control (Follow, Cheer/Comment, menu, video controls, rail buttons…) passes under the ↑ it steps aside (hidden, not
  // tappable). A control counts as obstructed when the ↑ would cover ≥20% of it or its centre; large tap surfaces (the post body, the author row) only
  // lose an empty corner and stay usable, so the ↑ does not hide for them.
  const [fabOff, setFabOff] = useState(false); const coverRaf = useRef(0);
  const checkCover = useCallback(() => { cancelAnimationFrame(coverRaf.current); coverRaf.current = requestAnimationFrame(() => { const root = rootRef.current; const f = root?.querySelector(".ch-up"); if (!f) return; const r = f.getBoundingClientRect();
    const hit = [...root.querySelectorAll("button, a[href], video, input, select, textarea, [role=button], [role=link], [role=tab]")].some((e) => { if (e === f || f.contains(e)) return false; const q = e.getBoundingClientRect(); if (!(q.width > 0 && q.height > 0)) return false;
      const ix = Math.min(q.right, r.right + 4) - Math.max(q.left, r.left - 4), iy = Math.min(q.bottom, r.bottom + 4) - Math.max(q.top, r.top - 4); if (ix <= 0 || iy <= 0) return false;
      const cx = q.left + q.width / 2, cy = q.top + q.height / 2; return ix * iy >= 0.2 * q.width * q.height || (cx >= r.left - 4 && cx <= r.right + 4 && cy >= r.top - 4 && cy <= r.bottom + 4); });
    setFabOff(hit); }); }, []);
  const onScroll = () => { const el = rootRef.current; if (!el) return; const on = el.scrollTop > el.clientHeight * 0.8; if (on !== showUp) { setShowUp(on); if (on) placeFab(); } if (on) checkCover(); };
  useEffect(() => { if (showUp && fab) checkCover(); }, [showUp, fab, checkCover]);
  useEffect(() => { window.addEventListener("resize", placeFab); return () => window.removeEventListener("resize", placeFab); }, [placeFab]);
  // the shell's header/sub-nav can overlap the top of .ch (desktop); keep the sticky "N new posts" pill below it (measured; shell untouched)
  const [stick, setStick] = useState(8);
  useEffect(() => { if (!pending.length) return undefined; const m = () => { const ch = rootRef.current?.getBoundingClientRect(); const hd = [document.querySelector(".fhv-header"), document.querySelector("header.header")].find((el) => el && el.getBoundingClientRect().height > 0);
      const bottom = hd ? Math.max(0, ...[hd, ...hd.children].map((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && getComputedStyle(e).visibility !== "hidden" ? r.bottom : 0; })) : 0; // header + its sub-nav row
      setStick(8 + (ch ? Math.max(0, Math.round(bottom - ch.top)) : 0)); };
    m(); window.addEventListener("resize", m); return () => window.removeEventListener("resize", m); }, [pending.length]);
  const toTop = () => { const el = rootRef.current; if (!el) return;
    // React restores the scroll offset of a focused element's scroll parents on every commit, which cancels a smooth scroll in flight (the ↑ is re-rendered while it scrolls) → release focus first; it moves to the heading afterwards
    if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur();
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" }); window.setTimeout(() => el.querySelector(".ch-h1")?.focus({ preventScroll: true }), reduce ? 0 : 450); };
  const showPending = () => { if (pending.length) { if (tab === "following") setFol((x) => ({ ...x, posts: merge(x.posts, [...pending, ...(x.posts || [])]) })); else setPosts((cur) => merge(cur, [...pending, ...(cur || [])])); } setPending([]); toTop(); };
  const touch = useRef(null);
  const onTouchStart = (e) => { const el = rootRef.current; touch.current = el && el.scrollTop <= 0 && view === null && !hub && !creating && !mutedOpen ? e.touches[0].clientY : null; };
  const onTouchMove = (e) => { if (touch.current === null) return; const dy = e.touches[0].clientY - touch.current; if (dy <= 0) { setPull(0); return; } setPull(Math.min(96, Math.round(dy * 0.5))); };
  const onTouchEnd = () => { if (touch.current === null) return; touch.current = null; const go = pull >= 64; setPull(0); if (go) refreshFeed("pull"); };
  useEffect(() => { const k = (e) => { if (e.key !== "r" && e.key !== "R") return; if (e.metaKey || e.ctrlKey || e.altKey || view || hub || creating || mutedOpen) return;
      const t = e.target; if (!rootRef.current?.contains(t) || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return; e.preventDefault(); refreshFeed("key"); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [refreshFeed, view, hub, creating, mutedOpen]);
  const myArea = String(me?.service_area || "").trim().toLowerCase();
  const shown = useMemo(() => { const all = posts || [];
    if (tab === "following") return fol.posts || [];
    if (tab === "nearby") return myArea ? all.filter((p) => [p.location_name, p.local_city].some((x) => String(x || "").trim().toLowerCase() === myArea)) : [];
    return all; }, [posts, fol.posts, tab, myArea]);

  const patch = (id, fn) => { setPosts((ps) => (ps || []).map((p) => (p.id === id ? fn(p) : p))); setFol((f) => (f.posts ? { ...f, posts: f.posts.map((p) => (p.id === id ? fn(p) : p)) } : f)); };
  const cheer = async (p) => { if (!user) { onRequireLogin?.(); return; }
    try { const d = await api(`/api/connect/posts/${p.id}/reaction`, { method: "POST", body: "{}" }); patch(p.id, (x) => ({ ...x, reacted_by_viewer: Boolean(d.reacted), reaction_count: Number(d.reaction_count ?? (x.reaction_count + (d.reacted ? 1 : -1))) })); }
    catch (e) { setToast(e.message); } };
  const save = async (p) => { if (!user) { onRequireLogin?.(); return; }
    try { const d = await api(`/api/connect/posts/${p.id}/save`, { method: "POST", body: "{}" }); patch(p.id, (x) => ({ ...x, saved_by_viewer: d.saved !== undefined ? Boolean(d.saved) : !x.saved_by_viewer })); setToast(d.saved === false ? "Removed from saved" : "Saved"); }
    catch (e) { setToast(e.message); } };
  const share = async (p) => {
    let code = p.public_key || p.post_code || p.public_code;
    if (!code && p.id) {
      try {
        const d = await api(`/api/connect/posts/${p.id}/share`, { method: "POST", body: JSON.stringify({ channel: navigator.share ? "native" : "copy" }) });
        if (d?.public_code) code = d.public_code;
      } catch {}
    }
    const shareKey = code || (p.id ? `PST-${String(p.id).padStart(12, '0')}` : "");
    const url = `${window.location.origin}/posts/${shareKey}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "HOWDI", text: p.content || "", url });
        setToast("Shared successfully");
      } catch (err) {
        if (err.name !== "AbortError") {
          try { await navigator.clipboard.writeText(url); setToast("Link copied"); } catch { setToast(url); }
        }
      }
      return;
    }
    try { await navigator.clipboard.writeText(url); setToast("Link copied"); } catch { setToast(url); }
  };
  const follow = async (p) => { if (!user) { onRequireLogin?.(); return; }
    try { const d = await api(`/api/connect/profile/username/${encodeURIComponent(p.public_username)}/follow`, { method: "POST" }); setPosts((ps) => (ps || []).map((x) => (x.public_username === p.public_username ? { ...x, author_followed_by_viewer: Boolean(d.following) } : x))); setToast(d.requested ? "Follow request sent" : d.following ? `You're following ${first(p.full_name)}` : "Unfollowed"); }
    catch (e) { setToast(e.message); } };
  const productOf = (p) => (String(p.resource_url || "").match(PRODUCT_RE) || [])[1];

  const chips = [["Vibe", onOpenVibe], ["Live", onOpenLive], ["Spaces", onOpenSpaces], ["Articles", onOpenArticles], ["Podcasts", onOpenPodcasts || onOpenSpaces], ...(user && onOpenCreator ? [["Creator", onOpenCreator]] : [])];
  const joinGroup = async (g) => { if (!user) { onRequireLogin?.(); return; } try { const d = await api(`/api/connect/groups-channels/${g.id}/join`, { method: "POST", body: "{}" }); setToast(d.message || "Joined"); load(); } catch (e) { setToast(e.message); } };
  const quickScopeCurrent = (scope) => boundaryRef.current === scope && (typeof sessionScope?.isCurrent !== "function" || sessionScope.isCurrent());
  const quickDataFor = async (media) => {
    if (typeof media?.data === "string" && /^data:(image|video)\//.test(media.data)) return media.data;
    const file = media?.file;
    if (!(file instanceof Blob)) throw new Error("Choose a photo or video before sharing.");
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("The selected media could not be read."));
      reader.readAsDataURL(file);
    });
  };
  const sendQuick = async ({ media, destination, recipient, audience, audienceList, requestKey, audience_list_code, audience_list_version, client_request_key }) => {
    const requestBoundary = boundaryRef.current;
    if (!user || !sessionScope?.isCurrent?.() || !requestBoundary) throw new Error("Sign in again before sharing.");
    const selectedAudience = audienceList || (audience_list_code ? { code: audience_list_code, version: audience_list_version } : null);
    const publishRequestKey = requestKey || client_request_key || "";
    let mediaData;
    try { mediaData = await quickDataFor(media); }
    catch (error) { throw error; }
    if (!quickScopeCurrent(requestBoundary)) return { outcomeUnknown: true, message: "Your account changed while preparing this share. Check the destination before trying again." };
    const mime = String(media?.type || media?.file?.type || "");
    if (!(mime.startsWith("image/") || mime.startsWith("video/")) || mediaData.length > (mime.startsWith("video/") ? 30_000_000 : 8_000_000)) {
      throw new Error(mime.startsWith("video/") ? "Choose a supported video up to about 20 MB." : "Choose a supported image up to about 5 MB.");
    }
    const uncertain = (error) => !Number.isFinite(Number(error?.status)) || Number(error.status) >= 500;
    let result;
    try {
      if (destination === "story") {
        const body = { content: "", media_data: mediaData, media_type: mime, audience: audience || "Everyone" };
        if (audience === "Named list") {
          if (!selectedAudience?.code || !Number.isSafeInteger(Number(selectedAudience.version)) || Number(selectedAudience.version) < 1 || !publishRequestKey) throw new Error("Choose the saved private list again. This Story will not be shared publicly.");
          body.audience_list_code = selectedAudience.code; body.audience_list_version = Number(selectedAudience.version); body.client_request_key = publishRequestKey;
        }
        result = await api("/api/connect/stories", { method: "POST", body: JSON.stringify(body) });
        if (!quickScopeCurrent(requestBoundary)) return { outcomeUnknown: true };
        if (!result?.story?.id) return { outcomeUnknown: true, message: "HOWDI returned no Story confirmation. Check Stories before trying again." };
        setToast("HOWDI confirmed your Story."); load();
      } else if (destination === "post") {
        const operationKey = secureOperationKey();
        if (!operationKey) throw new Error("Secure post retry protection is unavailable in this browser. Nothing was posted.");
        result = await api("/api/connect/posts", { method: "POST", headers: { "Idempotency-Key": operationKey }, body: JSON.stringify({
          client_operation_id: operationKey, content: "", media_data: mediaData, media_type: mime, category: "GENERAL", post_type: "POST", audience_scope: "EVERYONE", allow_comments: true, allow_repost: true,
        }) });
        if (!quickScopeCurrent(requestBoundary)) return { outcomeUnknown: true };
        if (!result?.post?.id) return { outcomeUnknown: true, message: "HOWDI returned no post confirmation. Check your Feed before trying again." };
        setToast("HOWDI confirmed your post."); load();
      } else if (destination === "person") {
        const target = quickTargets.recipients.find(row => String(row.id) === String(recipient?.id) && row.public_username === recipient?.public_username);
        if (!target) throw new Error("That recipient is no longer available in your authorized conversations. Refresh and choose again.");
        result = await api(`/api/connect/conversations/${encodeURIComponent(target.id)}/messages`, { method: "POST", body: JSON.stringify({
          messageText: "", attachmentType: mime.startsWith("video/") ? "VIDEO" : "IMAGE", attachmentMime: mime, attachmentData: mediaData, attachmentName: String(media?.name || media?.file?.name || "Shared media").slice(0, 200),
        }) });
        if (!quickScopeCurrent(requestBoundary)) return { outcomeUnknown: true };
        if (!result?.message?.id) return { outcomeUnknown: true, message: "HOWDI returned no message confirmation. Check the conversation before trying again." };
        setToast(`HOWDI confirmed the share to ${PUBLIC_NAME(target)}.`);
      } else if (destination === "group") {
        const target = quickTargets.groups.find(row => String(row.id) === String(recipient?.id) && row.joined === true);
        if (!target) throw new Error("You are no longer a member of that group. Refresh and choose an authorized group.");
        result = await api(`/api/connect/groups-channels/${encodeURIComponent(target.id)}/messages`, { method: "POST", body: JSON.stringify({
          body: "", attachmentType: mime.startsWith("video/") ? "VIDEO" : "IMAGE", attachmentMime: mime, mediaData, attachmentName: String(media?.name || media?.file?.name || "Shared media").slice(0, 200),
        }) });
        if (!quickScopeCurrent(requestBoundary)) return { outcomeUnknown: true };
        if (!result?.message?.id) return { outcomeUnknown: true, message: "HOWDI returned no group message confirmation. Check the group before trying again." };
        setToast(`HOWDI confirmed the share to ${target.name}.`);
      } else throw new Error("Choose an available destination.");
      return { ...result, ok: true, message: "HOWDI confirmed the share." };
    } catch (error) {
      if (uncertain(error)) return { outcomeUnknown: true, message: "HOWDI could not confirm delivery. Check the destination before trying again; duplicate protection is active." };
      throw error;
    }
  };
  const saveQuickDraft = async ({ media, audience, audienceList, requestKey, audience_list_code, audience_list_version, client_request_key }) => {
    const requestBoundary = boundaryRef.current;
    if (!user || !quickScopeCurrent(requestBoundary)) throw new Error("Sign in again before saving a Story draft.");
    const selectedAudience = audienceList || (audience_list_code ? { code: audience_list_code, version: audience_list_version } : null);
    const publishRequestKey = requestKey || client_request_key || "";
    let data = "";
    if (media) data = await quickDataFor(media);
    if (!quickScopeCurrent(requestBoundary)) throw new Error("Your account changed. The draft was not saved.");
    const saved = saveDraft(draftOwnerOf(user), { text: "", audience: audience || "Everyone", audienceListCode: selectedAudience?.code || "", audienceListSummary: audienceList || null, publishRequestKey, media: data ? { data, type: media.type || media.file?.type || "", name: media.name || media.file?.name || "" } : null });
    if (!saved.ok) return { ok: false, message: "HOWDI could not save this draft on this device." };
    return { ok: true, message: saved.mediaDropped ? "Draft saved. This media is too large for device storage; choose it again when you resume." : "Draft saved on this device." };
  };
  // X02 Connect desktop (project/X02-Connect-Desktop.dc.html): right rail with Messages · Suggested communities · Live now — real data only;
  // a card is left out when its source is empty (no sample rooms or people)
  const rail = (
    <section className="ch-rail" aria-label="Connect desktop rail">
      {user && <section className="ch-card ch-rcard"><div className="h"><b>Messages</b><button type="button" onClick={() => onOpenMessages?.()}>Open</button></div>
        {convs.length ? convs.map((c) => <button type="button" key={c.id} className="row" onClick={() => onOpenMessages?.(c.public_username)}><span className="ch-ava sm">{initial(c.full_name || c.public_username)}</span><span className="g"><b>{first(c.full_name) || `@${c.public_username}`}</b><small>{c.last_message || "Start chatting"}</small></span><em>{c.last_message_at ? new Date(c.last_message_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : ""}</em></button>)
          : <p className="empty">No messages yet.</p>}</section>}
      {suggest.length > 0 && <section className="ch-card ch-rcard"><div className="h"><b>Suggested communities</b></div>
        {suggest.map((g) => <div key={g.id} className="row"><span className="ch-ava sm soft">{I.group}</span><span className="g"><b>{g.name}</b><small>{[g.category, g.member_count ? `${g.member_count} members` : ""].filter(Boolean).join(" · ")}</small></span><button type="button" className="join" onClick={() => joinGroup(g)}>Join</button></div>)}</section>}
      {live.length > 0 && <section className="ch-card ch-rcard"><div className="h"><b>Live now</b><button type="button" onClick={() => onOpenLive?.()}>Preview</button></div>
        {live.map((r) => <div key={r.id} className="row"><span className="ch-ava sm live">LIVE</span><span className="g"><b>{[first(r.owner_name), r.name].filter(Boolean).join(" · ")}</b><small>{[r.category, r.started_at ? `started ${ago(r.started_at)} ago` : ""].filter(Boolean).join(" · ")}</small></span></div>)}</section>}
    </section>);
  const body = (
    <div className="ch-in">
      {(pull > 0 || refresh.state === "busy") && <div className="ch-ptr" style={{ height: refresh.state === "busy" ? 56 : pull }} aria-hidden="true">
        <span className={`ch-spin${refresh.state === "busy" ? " on" : ""}`} style={{ transform: refresh.state === "busy" ? undefined : `rotate(${pull * 3}deg)` }}>{I.refresh}</span>
        <span>{refresh.state === "busy" ? "Refreshing…" : pull >= 64 ? "Release to refresh" : "Pull to refresh"}</span></div>}
      <div className="ch-titlerow"><div><p className="ch-eyebrow">CONNECT</p><h1 className="ch-h1" tabIndex={-1}>Your people, close by</h1></div>
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <button type="button" className="ch-create-top pri" onClick={() => (user ? onCreatePost?.() : onRequireLogin?.())} aria-label="Create post" style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "8px 14px", borderRadius: "999px", background: "var(--z-cobalt, #1F5AF6)", color: "#fff", fontWeight: 700, fontSize: "13px", border: 0, cursor: "pointer" }}>{I.plus} Create post</button>
          <button type="button" className="ch-refresh" onClick={() => refreshFeed("button")} disabled={refresh.state === "busy"} aria-label="Refresh feed" aria-keyshortcuts="R">{I.refresh}{refresh.state === "busy" ? "Refreshing…" : "Refresh"}</button>
        </div></div>

      <nav className="ch-stories" aria-label="Stories">
        <button type="button" className="ch-story" onClick={() => (user ? setView({ kind: "story-create" }) : onRequireLogin?.())}><span className="ring add">{I.plus}</span><span className="l">Your story</span></button>
        <button type="button" className="ch-story" onClick={() => (user ? setView({ kind: "quick-send" }) : onRequireLogin?.())}><span className="ring add">{I.send}</span><span className="l wrap">Quick send</span></button>
        <button type="button" className="ch-story" aria-label="Join the Vibe" onClick={() => setHub({ n: Date.now() })}><span className="ring vibe">{PI.waveL}</span><span className="l wrap">Join the Vibe</span></button>
        {rings.map((r) => {
          const displayLabel = r.mine ? "You" : (first(r.name) || (r.handle && r.handle !== "undefined" && r.handle !== "null" ? `@${r.handle}` : "Story"));
          return (
            <button type="button" key={r.key} className="ch-story" onClick={() => openRing(r)}>
              <span className={`ring${r.unseen ? " new" : ""}`}><span className="in">{initial(r.name || r.handle || "H")}</span></span>
              <span className="l">{displayLabel}</span>
            </button>
          );
        })}
        {muted.length > 0 && <button type="button" className="ch-story" onClick={() => setMutedOpen(true)}><span className="ring"><span className="in soft">{PI.mute || "·"}</span></span><span className="l wrap">Muted · {muted.length}</span></button>}
        {groups.slice(0, 6).map((g) => <button type="button" key={`g${g.id}`} className="ch-story" onClick={() => onOpenGroup?.(g)}>
          <span className="ring new"><span className="in soft">{I.group}</span></span><span className="l ell">{g.name}</span></button>)}
      </nav>

      <div className="ch-composer-invite" onClick={() => (user ? onCreatePost?.() : onRequireLogin?.())} style={{ background: "var(--z-card, #fff)", border: "1px solid var(--z-line, #e2e8f0)", borderRadius: "14px", padding: "12px 16px", margin: "14px 0", cursor: "pointer", boxShadow: "0 1px 3px rgba(0,0,0,0.03)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", color: "var(--z-muted, #64748b)" }}>
          <span className="ch-ava sm" style={{ width: 34, height: 34, borderRadius: "50%", background: "var(--z-cobalt-soft, #eff6ff)", color: "var(--z-cobalt, #1F5AF6)", display: "grid", placeItems: "center", fontSize: 13, fontWeight: 700 }}>
            {user ? initial(user.full_name || user.name || user.public_username) : I.plus}
          </span>
          <span style={{ fontSize: "14px", flex: 1, color: "var(--z-ink, #0f172a)", opacity: 0.85 }}>Share a thought, moment or memory…</span>
        </div>
        <div style={{ display: "flex", gap: "8px", marginTop: "10px", paddingTop: "8px", borderTop: "1px solid var(--z-line-soft, #f1f5f9)", overflowX: "auto" }}>
          {[["Thoughts", "💭"], ["Moment", "📸"], ["Memory", "✨"], ["Ask", "❓"], ["Opinion", "💡"]].map(([lbl, emoji]) => (
            <button key={lbl} type="button" onClick={(e) => { e.stopPropagation(); if (user) onCreatePost?.({ prompt: lbl }); else onRequireLogin?.(); }} style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "4px 10px", borderRadius: "999px", background: "var(--z-btn-sec, #f8fafc)", border: "1px solid var(--z-line, #e2e8f0)", fontSize: "12px", fontWeight: 600, color: "var(--z-ink, #0f172a)", cursor: "pointer" }}>
              <span>{emoji}</span> {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="ch-seg" role="tablist" aria-label="Feed">
        {[["foryou", "For you"], ["following", "Following"], ["nearby", "Nearby"]].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => switchTab(k)}>{l}</button>)}
        {onOpenDateSearch && <button type="button" className="ch-date-search-btn" onClick={onOpenDateSearch} title="Date search" style={{marginLeft:"auto",background:"none",border:"none",color:"var(--z-muted,#64748b)",fontSize:13,cursor:"pointer",display:"inline-flex",alignItems:"center",gap:4}}>📅 Date search</button>}
      </div>

      {pending.length > 0 && <button type="button" className="ch-newpill" style={{ top: stick }} onClick={showPending}>{I.upS}{pending.length} new post{pending.length === 1 ? "" : "s"}</button>}
      {refresh.state === "idle" && refresh.msg && <div className="ch-caught" role="status">{refresh.msg}</div>}
      {offline && <div className="ch-retry ch-offline" role="status"><span><b>You're offline.</b> Showing what you already had.</span></div>}
      {!offline && refresh.state === "failed" && <div className="ch-retry" role="alert"><span><b>Couldn't refresh.</b> Showing what you already had.</span><button type="button" onClick={() => refreshFeed("retry")}>Retry</button></div>}
      {err && refresh.state !== "failed" && <div className="ch-retry" role="alert"><span>{err}</span><button type="button" onClick={() => refreshFeed("retry")}>Retry</button></div>}
      {user && !String(user.public_username || user.publicUsername || "").trim() ? <><div className="ch-card ch-state" role="status"><b>Choose your public @handle</b><span>Your community opens once your account has a public @handle.</span><button type="button" className="ch-follow" onClick={() => setPickHandle(true)}>Choose my @handle</button></div>
        {pickHandle && createPortal(<div className="ch-handle-layer" style={{ position: "fixed", inset: 0, zIndex: 2147481200, overflowY: "auto", background: "var(--v-page, #f3f6fc)" }}><HandleStep apiBase={apiBase} user={user} onBack={() => setPickHandle(false)} onNext={({ handle }) => { try { const u = JSON.parse(localStorage.getItem("howdiUser") || "{}"); localStorage.setItem("howdiUser", JSON.stringify({ ...u, public_username: handle })); } catch { /* storage unavailable: reload still re-validates the session */ } window.location.reload(); }} /></div>, document.body)}</>
        : (tab === "following" ? fol.posts === null || (fol.busy && !fol.posts.length) : posts === null) ? <div className="ch-card ch-state"><span>Loading your community…</span></div>
        : tab === "following" && fol.err === "login" ? <div className="ch-card ch-state"><b>Log in to see people you follow</b><span>Your Following feed is private to you.</span><button type="button" className="ch-follow" onClick={() => onRequireLogin?.()}>Log in</button></div>
        : tab === "following" && fol.err && !fol.posts.length ? <div className="ch-card ch-state" role="alert"><b>Couldn't load Following</b><span>{fol.err}</span><button type="button" className="ch-follow" onClick={() => loadFollowing()}>Retry</button></div>
        : !shown.length ? <div className="ch-card ch-state"><b>{tab === "following" ? "Nothing from people you follow yet" : tab === "nearby" ? (myArea ? `Nothing tagged ${me.service_area} yet` : "Add your area to your profile to see nearby posts") : "No posts yet"}</b><span>{tab === "foryou" ? "Be the first to share something." : "Posts appear here as people share them."}</span><button type="button" className="ch-follow pri" onClick={() => (user ? onCreatePost?.() : onRequireLogin?.())} style={{ marginTop: 12 }}>Create post</button></div>
        : shown.map((p) => <article key={p.id} className="ch-card ch-post">
          <div className="ch-body" onClick={(e) => { if (e.target.closest?.("button, a, video")) return; setView({ kind: "post", post: p, opener: e.currentTarget }); }} role="link" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && setView({ kind: "post", post: p, opener: e.currentTarget })}>
            <Author p={p} onOpen={onOpenProfile} api={api} />
            <ConnectPostMedia post={p} compact />
            {p.content && <p className="ch-text">{p.content}</p>}
            <SourcePost post={p} />
          </div>
          <PostBar p={p} user={user} api={api} patch={patch} setToast={setToast} onPublished={() => refreshFeed("quote")} trackView onCheer={cheer} onComment={(x) => setView({ kind: "post", post: x, opener: document.activeElement })} onSave={save} onShare={share} onRequireLogin={onRequireLogin} />
          {productOf(p) && <div className="ch-buyrow"><button type="button" className="ch-buy" onClick={() => onOpenProduct?.(productOf(p))}>{I.bag}Buy this piece</button></div>}
        </article>)}
      {tab !== "nearby" && (tab === "following" ? fol : fy).more && <div className="ch-older"><button type="button" className="ch-follow" disabled={(tab === "following" ? fol : fy).busy} onClick={loadOlder}>{(tab === "following" ? fol : fy).busy ? "Loading…" : "Show older posts"}</button></div>}

      <nav className="ch-more" aria-label="More in Connect">
        {chips.map(([l, fn]) => <button type="button" key={l} onClick={() => fn?.()}>{l}</button>)}
        <button type="button" className="pri" onClick={() => (user ? onCreatePost?.() : onRequireLogin?.())}>{I.plusS}Create</button>
      </nav>
    </div>
  );

  return (
    <div className="ch" role="region" aria-label="Connect home" style={{ top }} ref={rootRef} onScroll={onScroll} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
      <span className="ch-sr" aria-live="polite">{live2}</span>
      {showUp && fab && <button type="button" className={`ch-up${fabOff ? " off" : ""}`} style={{ bottom: fab.bottom, right: fab.right }} onClick={toTop} aria-label="Back to top" aria-hidden={fabOff || undefined} tabIndex={fabOff ? -1 : undefined}>{I.up}</button>}
      <div className="ch-wrap" style={{ paddingTop: pad }}>{body}{rail}</div>
      {toast && <div className="ch-toast" role="status">{toast}</div>}
      {view?.kind === "journey" && createPortal(<div className="pv2 pv2-dark" style={{ top: 0 }}><Journey sessionScope={sessionScope} items={view.items} name={view.name} area={view.area} start={view.start || 0} api={api} user={user} isSelf={view.items[0]?.mine} muteScope={boundary || ""} onClose={() => setView(null)} onRequireLogin={onRequireLogin} setToast={setToast}
        onJoinPrompt={(pr) => setView({ kind: "story-create", prompt: pr })} onOpenPrompt={(pr) => { setView(null); setHub({ n: Date.now(), startId: pr.id }); }}
        onMuted={() => setMutedList(boundary ? loadMuted(boundary) : [])} onBlocked={() => load()}
        onAddStory={(o) => setView({ kind: "story-create", ...(o || {}) })} /></div>, document.body)}
      {view?.kind === "story-create" && createPortal(<StoryCreateV2 sessionScope={sessionScope} onRequireLogin={onRequireLogin} api={api} owner={draftOwnerOf(user)} prompt={view.prompt || null} initialTrack={view.track || null} openPicker={Boolean(view.picker)} onClose={() => setView(null)}
        initialMedia={view.initialMedia || null}
        initialAudience={view.initialAudience || null}
        initialAudienceList={view.initialAudienceList || null}
        initialPublishRequestKey={view.initialPublishRequestKey || ""}
        onStartPrompt={() => { setView(null); setCreating(true); }} onSaved={(r) => setToast(r && r.ok ? "Saved to drafts on this device." : "Couldn't save this draft on this device.")}
        onShared={() => { setView(null); setToast("Your story is live for 24 hours."); load(); }} />, document.body)}
      {view?.kind === "quick-send" && createPortal(<FounderStoryWorkflow api={api} sessionScope={sessionScope} owner={draftOwnerOf(user)} recipients={quickTargets.recipients || []} groups={quickTargets.groups || []} sessionReady={Boolean(user && sessionScope?.isCurrent?.())} theme={document.documentElement.classList.contains("dark") ? "dark" : "light"}
        onCancel={() => setView(null)} onQuickSend={sendQuick} onSaveDraft={saveQuickDraft}
        renderAudienceManager={(props) => <StoryAudienceManager api={api} sessionScope={sessionScope} selectedCode={props.selectedCode} onClose={props.onClose} onSelect={props.onSelect} onArchive={props.onArchive} />}
        onEditStory={(media, storyState = {}) => setView({ kind: "story-create", initialMedia: media?.data ? { data: media.data, type: media.type || media.file?.type || "", name: media.name || media.file?.name || "" } : media?.file ? { file: media.file, type: media.type || media.file.type || "", name: media.name || media.file.name || "" } : null, initialAudience: storyState.audience || "Everyone", initialAudienceList: storyState.audienceList || null, initialPublishRequestKey: storyState.clientRequestKey || storyState.requestKey || "" })} />, document.body)}
      {hub && createPortal(<PromptsHub api={api} user={user} me={me} top={top} startId={hub.startId || null} onClose={() => setHub(null)} onRequireLogin={onRequireLogin} setToast={setToast}
        onJoin={(p) => { setHub(null); setView({ kind: "story-create", prompt: p }); }} onStart={() => { setHub(null); setCreating(true); }}
        onOpenStories={({ items, index, prompt }) => setView({ kind: "journey", items: items.map((x) => ({ ...x, prompt: x.prompt || prompt })), name: items[index]?.full_name || "", area: items[index]?.service_area || "", start: index })}
        onBlocked={() => load()} />, document.body)}
      {creating && createPortal(<PromptCreate communities={groups} onClose={() => setCreating(false)} onNext={(d) => { setCreating(false); setView({ kind: "story-create", prompt: d }); }} />, document.body)}
      {mutedOpen && <MutedSheet muted={muted} onUnmute={(m) => { if (boundary) setMutedList(setMuted(boundary, m.handle, m.name, false)); if (user && boundary) syncMute(api, m.handle, false, boundary); }} onClose={() => setMutedOpen(false)} />}
      {view?.kind === "post" && <PostV2 sessionScope={sessionScope} post={[...(posts || []), ...(fol.posts || [])].find((x) => x.id === view.post.id) || view.post} api={api} user={user} patch={patch} setToast={setToast} onClose={() => { const opener = view.opener; setView(null); window.requestAnimationFrame(() => { if (opener?.isConnected) opener.focus?.({ preventScroll: true }); }); }} onOpenProfile={onOpenProfile} onCheer={cheer} onSave={save} onShare={share} onFollow={follow} onOpenProduct={onOpenProduct} onRequireLogin={onRequireLogin} onCommented={(n) => patch(view.post.id, (x) => ({ ...x, comment_count: n }))} />}
    </div>
  );
}

// C02 — Post (project/C02-Connect-Post.dc.html): the card with Following, media, caption, Cheer / Comment / Share / Save, Buy this piece;
// Comments; "Add a kind comment". Comment role badges ("Teacher") are not drawn — the comments route carries no role (F-C1).
export function PostV2({ sessionScope, post, api, user, patch, setToast, onClose, onOpenProfile, onCheer, onSave, onShare, onFollow, onOpenProduct, onRequireLogin, onCommented }) {
  const [comments, setComments] = useState(null); const [text, setText] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [commentsLoadError, setCommentsLoadError] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [page, setPage] = useState({ total: 0, more: false, cursor: null, loading: false });
  const [replies, setReplies] = useState({}); const [expanded, setExpanded] = useState({});
  const [editingComment, setEditingComment] = useState(null); const [commentBusy, setCommentBusy] = useState("");
  const commentCursor = useRef(null); const closeButtonRef = useRef(null);
  const [top, setTop] = useState(0);
  useEffect(() => { const h = [document.querySelector(".fhv-header"), document.querySelector("header.header")].find((el) => el && el.getBoundingClientRect().height > 0); setTop(h ? Math.round(h.getBoundingClientRect().bottom) : 0); }, []);
  useEffect(() => { closeButtonRef.current?.focus?.({ preventScroll: true }); }, []);
  const loadC = useCallback(async ({ append = false } = {}) => {
    if (sessionScope && !sessionScope.isCurrent()) return;
    const cursor = append ? commentCursor.current : null;
    setCommentsLoadError("");
    setPage((x) => ({ ...x, loading: true }));
    try {
      const suffix = append && cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
      const d = await api(`/api/connect/posts/${post.id}/comments${suffix}`);
      if (sessionScope && !sessionScope.isCurrent()) return;
      setComments((previous) => append ? [...(previous || []), ...(d.comments || [])] : (d.comments || []));
      commentCursor.current = d.next_cursor || null;
      setPage({ total: Number(d.total_count || 0), more: Boolean(d.has_more), cursor: d.next_cursor || null, loading: false });
      setErr("");
    } catch (e) {
      if (sessionScope && !sessionScope.isCurrent()) return;
      setCommentsLoadError(e.message || "Comments could not load.");
      setPage((x) => ({ ...x, loading: false }));
    }
  }, [api, post.id, sessionScope]);
  useEffect(() => { loadC(); }, [loadC]);
  useEffect(() => { const k = (e) => { if (e.key === "Escape") onClose?.(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const send = async (e) => { e.preventDefault(); if (!user) { onRequireLogin?.(); return; } const c = text.trim(); if (!c) return; setBusy(true); setErr("");
    try {
      const payload = { content: c, ...(replyTo?.id ? { parent_comment_id: replyTo.id } : {}) };
      const result = await api(`/api/connect/posts/${post.id}/comments`, { method: "POST", body: JSON.stringify(payload) });
      if (sessionScope && !sessionScope.isCurrent()) return;
      setText(""); setReplyTo(null);
      if (payload.parent_comment_id) {
        const rootId = payload.parent_comment_id;
        setExpanded((x) => ({ ...x, [rootId]: true }));
        setReplies((x) => ({ ...x, [rootId]: null }));
        const d = await api(`/api/connect/posts/${post.id}/comments?parentId=${encodeURIComponent(rootId)}`);
        if (sessionScope && !sessionScope.isCurrent()) return;
        setReplies((x) => ({ ...x, [rootId]: { items: d.comments || [], total: Number(d.total_count || 0), more: Boolean(d.has_more), cursor: d.next_cursor || null } }));
      }
      await loadC(); onCommented?.(Number(result.comment_count || 0));
    }
    catch (er) { setErr(er.message); } finally { setBusy(false); } };
  const loadReplies = async (rootId, { append = false } = {}) => {
    if (sessionScope && !sessionScope.isCurrent()) return;
    const prior = replies[rootId]; const cursor = append ? prior?.cursor : null;
    setReplies((x) => ({ ...x, [rootId]: { ...(x[rootId] || {}), loading: true } }));
    try {
      const query = new URLSearchParams({ parentId: String(rootId), ...(cursor ? { cursor } : {}) });
      const d = await api(`/api/connect/posts/${post.id}/comments?${query}`);
      if (sessionScope && !sessionScope.isCurrent()) return;
      setReplies((x) => ({ ...x, [rootId]: { items: append ? [...(x[rootId]?.items || []), ...(d.comments || [])] : (d.comments || []), total: Number(d.total_count || 0), more: Boolean(d.has_more), cursor: d.next_cursor || null, loading: false } }));
    } catch (e) { if (!sessionScope || sessionScope.isCurrent()) { setReplies((x) => ({ ...x, [rootId]: { ...(x[rootId] || {}), loading: false, error: e.message || "Replies could not load." } })); } }
  };
  const toggleReplies = (root) => { const next = !expanded[root.id]; setExpanded((x) => ({ ...x, [root.id]: next })); if (next && !replies[root.id]) void loadReplies(root.id); };
  const reactComment = async (comment, rootId) => {
    if (!user) return onRequireLogin?.(); const id = String(comment.id); setCommentBusy(`like:${id}`);
    try {
      const d = await api(`/api/connect/comments/${encodeURIComponent(id)}/like`, { method: "POST", body: "{}" });
      if (sessionScope && !sessionScope.isCurrent()) return;
      const update = (items) => (items || []).map((x) => String(x.id) === id ? { ...x, liked_by_viewer: Boolean(d.liked), like_count: Number(d.like_count || 0) } : x);
      if (rootId) setReplies((x) => ({ ...x, [rootId]: { ...x[rootId], items: update(x[rootId]?.items) } })); else setComments(update);
    } catch (e) { setToast?.(e.message || "Couldn't react to this comment."); } finally { setCommentBusy(""); }
  };
  const saveCommentEdit = async (e) => { e.preventDefault(); if (!editingComment || !text.trim()) return; setCommentBusy(`edit:${editingComment.id}`);
    try { await api(`/api/connect/comments/${encodeURIComponent(editingComment.id)}`, { method: "PATCH", body: JSON.stringify({ content: text.trim() }) }); if (sessionScope && !sessionScope.isCurrent()) return; const rootId = Number(editingComment.parent_comment_id || 0); setEditingComment(null); setText(""); if (rootId) await loadReplies(rootId); else await loadC(); }
    catch (e2) { setErr(e2.message || "Comment could not be saved."); } finally { setCommentBusy(""); }
  };
  const removeComment = async (comment, rootId) => { if (!window.confirm("Delete this comment? Replies will stay in their thread.")) return; setCommentBusy(`delete:${comment.id}`);
    try { await api(`/api/connect/comments/${encodeURIComponent(comment.id)}`, { method: "DELETE", body: "{}" }); if (sessionScope && !sessionScope.isCurrent()) return; if (rootId) await loadReplies(rootId); else await loadC(); }
    catch (e) { setErr(e.message || "Comment could not be deleted."); } finally { setCommentBusy(""); }
  };
  const beginReply = (comment) => { const handle = comment.public_username ? `@${comment.public_username}` : "@member"; setEditingComment(null); setReplyTo({ id: comment.parent_comment_id || comment.id, author: handle }); commentRef.current?.focus(); };
  const renderComment = (c, rootId = null) => {
    const deleted = Boolean(c.is_deleted); const handle = c.public_username ? `@${c.public_username}` : "HOWDI member";
    return <div key={c.id} className={`ch-c${rootId ? " ch-c-reply-indented" : ""}`} style={rootId ? { marginLeft: 24, borderLeft: "2px solid var(--z-line, #e2e8f0)", paddingLeft: 8 } : {}}>
      <span className="ch-ava sm">{isImg(c.profile_image) ? <img src={c.profile_image} alt="" /> : initial(c.full_name || handle)}</span>
      <span className="g" style={{ width: "100%" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}><b>{c.full_name || handle}</b>{c.edited_at && !deleted && <small>Edited</small>}</div>
        {editingComment && String(editingComment.id) === String(c.id) ? <form onSubmit={saveCommentEdit} style={{ display: "grid", gap: 6, marginTop: 6 }}><textarea aria-label="Edit comment" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} /><span style={{ display: "flex", gap: 8 }}><button type="submit" disabled={!text.trim() || commentBusy === `edit:${c.id}`}>{commentBusy === `edit:${c.id}` ? "Saving…" : "Save"}</button><button type="button" onClick={() => { setEditingComment(null); setText(""); }}>Cancel</button></span></form>
          : <span>{deleted ? <i>This comment was deleted.</i> : renderMentionContent(c.content)}</span>}
        {!deleted && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 4, fontSize: 12 }}>
          {(!rootId || !c.is_deleted) && <button type="button" disabled={deleted} onClick={() => beginReply(c)}>Reply</button>}
          <button type="button" aria-pressed={Boolean(c.liked_by_viewer)} disabled={commentBusy === `like:${c.id}`} onClick={() => reactComment(c, rootId)}>{c.liked_by_viewer ? "Liked" : "Like"}{Number(c.like_count) > 0 ? ` · ${c.like_count}` : ""}</button>
          {c.is_mine && <><button type="button" onClick={() => { setEditingComment(c); setReplyTo(null); setText(c.content || ""); commentRef.current?.focus(); }}>Edit</button><button type="button" disabled={commentBusy === `delete:${c.id}`} onClick={() => removeComment(c, rootId)}>Delete</button></>}
        </div>}
        {!rootId && Number(c.reply_count) > 0 && <button type="button" className="ch-replies-toggle" aria-expanded={Boolean(expanded[c.id])} onClick={() => toggleReplies(c)}>{expanded[c.id] ? "Hide replies" : `View ${c.reply_count} ${Number(c.reply_count) === 1 ? "reply" : "replies"}`}</button>}
      </span>
    </div>;
  };
  const pid = (String(post.resource_url || "").match(PRODUCT_RE) || [])[1];
  const commentRef = useRef(null);
  const renderMentionContent = (str) => {
    if (!str) return null;
    const parts = str.split(/(@[a-zA-Z0-9_.-]+)/g);
    return parts.map((part, idx) => {
      if (part.startsWith("@") && part.length > 1) {
        const handle = part.slice(1);
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => { e.stopPropagation(); onOpenProfile?.(handle); }}
            style={{ background: "none", border: 0, padding: 0, color: "var(--z-cobalt, #1F5AF6)", fontWeight: 600, cursor: "pointer", font: "inherit" }}
          >
            {part}
          </button>
        );
      }
      return part;
    });
  };
  return createPortal(
    <div className="ch page" role="dialog" aria-modal="true" aria-label="Post" style={{ top }}>
      <div className="ch-in post">
        <div className="ch-head"><button ref={closeButtonRef} type="button" className="ch-ib" aria-label="Back" onClick={onClose}>{I.back}</button><h1>Post</h1></div>
        <article className="ch-card ch-post">
          <div className="ch-row"><Author p={post} onOpen={onOpenProfile} api={api} />
            {!post.is_mine && <button type="button" className={`ch-follow${post.author_followed_by_viewer ? " on" : ""}`} onClick={() => onFollow?.(post)}>{post.author_followed_by_viewer ? "Following" : "Follow"}</button>}</div>
          <ConnectPostMedia post={post} />
          {post.content && <p className="ch-text">{post.content}</p>}
          <SourcePost post={post} />
          <PostBar p={post} user={user} api={api} patch={patch} setToast={setToast} onPublished={loadC} trackView onCheer={onCheer} onComment={() => commentRef.current?.focus()} onSave={onSave} onShare={onShare} onRequireLogin={onRequireLogin} />
          {pid && <div className="ch-buyrow"><button type="button" className="ch-buy pill" onClick={() => onOpenProduct?.(pid)}>{I.bag}Buy this piece</button></div>}
        </article>
        <section className="ch-sec">
          <h2>Comments {page.total > 0 ? `· ${page.total}` : ""}</h2>
          <div className="ch-card ch-comments">
            {comments === null ? commentsLoadError
              ? <div className="ch-comment-load-error" role="alert"><span>{commentsLoadError}</span><button type="button" disabled={page.loading} onClick={() => loadC()}>{page.loading ? "Retrying…" : "Retry"}</button></div>
              : <div className="ch-c"><span className="g"><small>{page.loading ? "Loading comments…" : "Preparing comments…"}</small></span></div>
              : !comments.length ? <div className="ch-c"><span className="g"><small>No comments yet. Be the first to say something kind.</small></span></div>
              : comments.map((c) => <div key={c.id}>{renderComment(c)}{expanded[c.id] && <div className="ch-reply-thread">{replies[c.id]?.loading && <small>Loading replies…</small>}{replies[c.id]?.error && <div role="alert">{replies[c.id].error}<button type="button" onClick={() => loadReplies(c.id)}>Retry</button></div>}{(replies[c.id]?.items || []).map((reply) => renderComment(reply, c.id))}{replies[c.id]?.more && <button type="button" disabled={replies[c.id].loading} onClick={() => loadReplies(c.id, { append: true })}>Show more replies</button>}</div>}</div>)}
            {commentsLoadError && comments !== null && <div className="ch-comment-load-error" role="alert"><span>{commentsLoadError}</span><button type="button" disabled={page.loading} onClick={() => loadC({ append: true })}>{page.loading ? "Retrying…" : "Retry"}</button></div>}
            {page.more && !commentsLoadError && <button type="button" disabled={page.loading} onClick={() => loadC({ append: true })}>{page.loading ? "Loading…" : "Show older comments"}</button>}
          </div>
        </section>
        {err && <div className="ch-note" role="alert">{err}</div>}
        {(replyTo || editingComment) && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 12px", background: "var(--z-card-soft, #f1f5f9)", borderRadius: 8, margin: "6px 0", fontSize: 13, border: "1px solid var(--z-line, #e2e8f0)" }}>
            <span>{editingComment ? "Editing your comment" : <>Replying to <b>{replyTo.author}</b></>}</span>
            <button type="button" onClick={() => { setReplyTo(null); setEditingComment(null); setText(""); }} aria-label="Cancel" style={{ border: 0, background: "none", cursor: "pointer", fontSize: 16, lineHeight: 1 }}>×</button>
          </div>
        )}
        {!editingComment && <form className="ch-compose" onSubmit={send}>
          <input ref={commentRef} value={text} maxLength={1000} placeholder={replyTo ? `Reply to ${replyTo.author}…` : "Add a kind comment"} aria-label="Add a comment" onChange={(e) => setText(e.target.value)} />
          <button type="submit" aria-label="Post comment" disabled={busy || !text.trim()}>{I.send}</button>
        </form>}
      </div>
    </div>, document.body);
}
