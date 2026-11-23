// HOWDI Connect — Zen v2 C05 Vibe (project/C05-Connect-Vibe.dc.html, founder-approved).
// Presentational: HowdiVibeCore keeps the data, autoplay/IntersectionObserver, events, sheets (comments, save, more/report,
// commerce) and passes them in. Dark vertical feed: Back · For you / Following / Explore / Learn; per Vibe the action column
// Cheer / Comment / Remix / Share / Save with counts, then Hype / Tip (founder-approved addition 2026-10-14: Hype unavailable
// until its backend exists, Tip on hold with HPay), author + Follow, caption, sound chip.
// Additions beyond the proof (documented): "More options" in the header's right slot (Report / Not interested — safety access),
// conditional bridge chips (Product / Course / Service / Community) only when the Vibe carries one.
import { useEffect, useState } from "react";
import { useZenPageTop } from "./zenPage.js";
import { vibeFeedViewState } from "./vibe-feed-state.mjs";
import "./vibe-feed-v2.css";

// The gallery proofs draw content only; the approved global header and six-item dock stay (as on C01/C11/C19). The feed fills the
// space between the shell header (Connect strip hidden, as for other Zen pages) and the dock, wherever the dock sits.
function useDockInset() {
  const [ins, setIns] = useState({ bottom: 0, left: 0 });
  useEffect(() => { const m = () => { const d = document.querySelector(".howdi-dock-v2"); if (!d) { setIns({ bottom: 0, left: 0 }); return; }
      const r = d.getBoundingClientRect(); if (!r.width || !r.height) { setIns({ bottom: 0, left: 0 }); return; }
      if (r.height > r.width && r.left === 0) setIns({ bottom: 0, left: Math.round(r.right) }); else setIns({ bottom: Math.max(0, Math.round(innerHeight - r.top)), left: 0 }); };
    m(); const t = setTimeout(m, 400); addEventListener("resize", m); return () => { clearTimeout(t); removeEventListener("resize", m); }; }, []);
  return ins;
}

const sv = (d, o = {}) => <svg width={o.s || 22} height={o.s || 22} viewBox="0 0 24 24" fill={o.fill || "none"} stroke={o.stroke || "currentColor"} strokeWidth={o.w || 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const I = {
  back: sv(<path d="M15 6l-6 6 6 6" />, { w: 1.9 }),
  more: sv(<><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></>, { w: 1.6 }),
  cheer: (on) => sv(<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />, on ? { fill: "currentColor" } : {}),
  comment: sv(<path d="M4.5 5.5h15v10h-8l-4.5 3.5v-3.5h-2.5z" />),
  remix: sv(<><path d="M4 9h12l-3-3" /><path d="M20 15H8l3 3" /></>),
  share: sv(<><path d="M4 13v6h16v-6" /><path d="M12 3v12" /><path d="M8 7l4-4 4 4" /></>),
  save: (on) => sv(<path d="M6 4h12v16l-6-4-6 4z" />, on ? { fill: "currentColor" } : {}),
  music: sv(<><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>, { s: 14, w: 2, stroke: "#8FB0FF" }),
  hype: sv(<path d="M13 3L5 14h6l-1 7 8-11h-6z" />),
  tip: sv(<><circle cx="12" cy="12" r="8.5" /><path d="M9 8.5h6M9 11.5h6M12.5 8.5c1.6 0 2.5 1 2.5 2.4 0 1.5-1.1 2.4-2.8 2.4H9.5l4.5 4.2" /></>),
  play: sv(<path d="M7 4l13 8-13 8z" />, { s: 28, fill: "currentColor", stroke: "none" }),
};
const TABS = [["for-you", "For you"], ["following", "Following"], ["learn", "Learn"]];
const n = (x) => { const v = Number(x || 0); return v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : String(v); };
const first = (s) => String(s || "").replace(/\s*\(.*\)\s*$/, "").split(/\s+/)[0] || "";
const EMPTY = { "for-you": "No Vibes to show yet.", following: "Vibes from people you follow appear here.", learn: "No Learn Vibes yet." };

export default function VibeFeedV2({ contextPanel, items = [], feed, onFeed, loading, error, onRetry, onDismissError, activeIndex = 0, viewerRef, slideRefs, videoRefs, muted, paused,
  onTimeUpdate, togglePlay, onUnmute, onAction, onFollow, onCreator, onMore, onCreate, onBack, onBridge, selfUsername }) {
  const current = items[activeIndex] || null;
  const viewState = vibeFeedViewState({ loading, error, hasItems: items.length > 0 });
  const top = useZenPageTop(true); const ins = useDockInset();
  const [note, setNote] = useState("");
  const [expandedCaptions, setExpandedCaptions] = useState({});
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(""), 3200); return () => clearTimeout(t); }, [note]);
  return (
    <div className={contextPanel ? "vf2 vf2-with-context" : "vf2"} role="region" aria-label="Vibe" style={{ top, bottom: 0, left: ins.left, "--vf2-dock": `${ins.bottom}px` }}>
      {contextPanel && <aside className="vf2-context" aria-label="Vibe interaction">{contextPanel}</aside>}
      <div className="vf2-top">
        <button className="vf2-ib" aria-label="Back to Connect" onClick={onBack}>{I.back}</button>
        <nav role="tablist" aria-label="Vibe feeds" className="vf2-tabs">
          {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={feed === k} onClick={() => onFeed(k)}>{l}</button>)}
        </nav>
        <button className="vf2-ib" aria-label="More options" disabled={!current} onClick={() => current && onMore(current)}>{I.more}</button>
      </div>
      {viewState === "content" && error && <button className="vf2-note" role="alert" onClick={onDismissError}>{error}</button>}
      {!error && note && <p className="vf2-note" role="status">{note}</p>}
      {viewState === "loading" ? <div className="vf2-state" role="status">Loading Vibes…</div>
        : viewState === "error" ? <div className="vf2-state">
          <p role="alert">{error}</p>
          <button type="button" className="vf2-cta" onClick={onRetry}>Retry Vibes</button>
        </div>
        : viewState === "empty" ? <div className="vf2-state"><p>{EMPTY[feed] || EMPTY["for-you"]}</p><button className="vf2-cta" onClick={onCreate}>Create a Vibe</button></div>
        : <div className="vf2-viewer" ref={viewerRef}>
          {items.map((v, i) => { const m = (v.media || [])[0] || {}; const cr = v.creator || {}; const self = selfUsername && cr.username === selfUsername;
            const legacy = String(v.id).startsWith("legacy-"); const st = v.stats || {}; const vs = v.viewerState || {};
            const remixOff = v.permissions?.remix === false; const b = v.bridges || {};
            return (
              <article key={v.id || i} className="vf2-slide" data-index={i} ref={(el) => { slideRefs.current[i] = el; }} aria-label={`Vibe by ${cr.name || "a creator"}`}>
                <div className="vf2-media" onDoubleClick={() => { if (!vs.liked && !legacy) onAction(v, "like"); }}>
                  {m.type === "image" ? <img src={m.url} alt={v.caption || "HOWDI Vibe"} />
                    : m.url ? <video ref={(el) => { videoRefs.current[i] = el; }} src={m.url} playsInline loop muted={muted} preload={Math.abs(i - activeIndex) <= 1 ? "auto" : "metadata"} onTimeUpdate={(e) => onTimeUpdate(v, i, e)} onClick={() => (muted ? onUnmute?.() : togglePlay())} />
                    : <div className="vf2-ph">{v.caption || "HOWDI Vibe"}</div>}
                  {i === activeIndex && muted && !paused && m.type !== "image" && m.url && <button className="vf2-snd" onClick={onUnmute}>Tap for sound</button>}
                  {i === activeIndex && paused && m.type !== "image" && m.url && <button className="vf2-play" aria-label="Play" onClick={togglePlay}>{I.play}</button>}
                </div>
                <div className="vf2-acts" aria-label="Actions">
                  <button aria-label={`Cheer, ${Number(st.likes || 0)}`} aria-pressed={Boolean(vs.liked)} className={vs.liked ? "on" : ""} disabled={legacy} onClick={() => onAction(v, "like")}><span>{I.cheer(vs.liked)}</span>{n(st.likes)}</button>
                  <button aria-label={`Comment, ${Number(st.comments || 0)}`} disabled={legacy || v.permissions?.comment === false} onClick={() => onAction(v, "comment")}><span>{I.comment}</span>{n(st.comments)}</button>
                  <button aria-label={`Remix, ${Number(st.remixes || 0)}`} aria-disabled={remixOff || legacy} className={remixOff ? "off" : ""} onClick={() => onAction(v, "remix")}><span>{I.remix}</span>{n(st.remixes)}</button>
                  <button aria-label={`Share, ${Number(st.shares || 0)}`} disabled={legacy || v.permissions?.share === false} onClick={() => onAction(v, "share")}><span>{I.share}</span>{n(st.shares)}</button>
                  <button aria-label={`Save, ${Number(st.saves || 0)}`} aria-pressed={Boolean(vs.saved)} className={vs.saved ? "on" : ""} disabled={legacy} onClick={() => onAction(v, "save")}><span>{I.save(vs.saved)}</span>{n(st.saves)}</button>
                  {/* Founder-approved 2026-10-14 (ledger row 21): Hype and Tip below Save. Hype ≠ Cheer; no Hype backend yet (V-HY1). */}
                  <button aria-label="Hype, not available yet" aria-disabled="true" className="off" data-ctl="hype" onClick={() => setNote("Hype is not available on HOWDI yet.")}><span>{I.hype}</span>Hype</button>
                  {/* Tip payments stay disabled until HPay security approval (HOLD); no tip or payment request is made. */}
                  <button aria-label="Tip, on hold" aria-disabled="true" className="off" data-ctl="tip" onClick={() => setNote("Tips are on hold while HOWDI Pay is on hold.")}><span>{I.tip}</span>Tip</button>
                </div>
                <div className="vf2-copy">
                  <div className="vf2-who">
                    <button className="vf2-av" aria-label={`Open ${cr.name || "creator"}`} onClick={() => onCreator(v)}>{cr.avatar ? <img src={cr.avatar} alt="" /> : String(cr.name || "H").slice(0, 1).toUpperCase()}</button>
                    <button className="vf2-name" onClick={() => onCreator(v)}>{first(cr.name) || `@${cr.username || "creator"}`}</button>
                    {!self && !legacy && <button className={`vf2-follow${vs.followingCreator ? " on" : ""}`} aria-pressed={Boolean(vs.followingCreator)} onClick={() => onFollow(v)}>{vs.followingCreator ? "Following" : "Follow"}</button>}
                  </div>
                  {v.caption && (
                    <div className="vf2-caption-box">
                      <p className={expandedCaptions[v.id || i] ? "expanded" : ""}>{v.caption}</p>
                      {(v.caption.length > 90 || v.caption.includes("\n")) && (
                        <button
                          type="button"
                          className="vf2-more-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedCaptions((prev) => ({ ...prev, [v.id || i]: !prev[v.id || i] }));
                          }}
                          style={{ background: "none", border: 0, color: "#fff", fontWeight: 700, fontSize: 13, cursor: "pointer", padding: "2px 0", opacity: 0.9 }}
                        >
                          {expandedCaptions[v.id || i] ? "less" : "more"}
                        </button>
                      )}
                    </div>
                  )}
                  {(b.productId || b.courseId || b.serviceId || b.communityId) && <div className="vf2-bridges">
                    {b.productId && <button onClick={() => onBridge(v, "product")}>Product</button>}
                    {b.courseId && <button onClick={() => onBridge(v, "course")}>Course</button>}
                    {b.serviceId && <button onClick={() => onBridge(v, "service")}>Service</button>}
                    {b.communityId && <button onClick={() => onBridge(v, "community")}>Community</button>}
                  </div>}
                  <span className="vf2-sound">{I.music}<span>{v.music?.title ? `${v.music.title}${v.music.genre ? ` · ${String(v.music.genre).toLowerCase()}` : ""}` : `Original sound · ${first(cr.name) || "creator"}`}</span></span>
                </div>
              </article>); })}
        </div>}
    </div>
  );
}
