// Connect post action row — Cheer · Comment · Repost (+ Quote) · Hype · Views · Bookmark · Share. Founder review 15 Oct 2026 ("only Cheer and Comment are visible").
// Every action calls an EXISTING backend route and shows the server's count; nothing is invented. Counts of 0 are hidden.
//   Cheer   POST /api/connect/posts/:id/reaction   → {reacted, reaction_count}        (handled by the parent: onCheer)
//   Comment opens the comments (parent: onComment)
//   Repost  POST /api/connect/posts/:id/repost     → {reposted, repost_count}  toggle · hidden-disabled when the author set allow_repost=false
//   Quote   POST /api/connect/posts/:id/quote {quoteText} → {quote}   (Codex 16 Oct: publishes a QUOTE feed row, reads quote.published_post — earlier note: see CODEX-PROMPTS-CONTRACT.md §6)
//   Hype    POST /api/connect/posts/:id/spark      → {sparked, spark_count}  toggle ("Hype" = the backend's spark)
//   Views   POST /api/connect/posts/:id/view once per device per post when ≥50% visible → {view_count}; display only
//   Bookmark POST /api/connect/posts/:id/save      (parent: onSave)  — private
//   Share   parent: onShare (native share / copy link; POST /share records it)
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { pushOverlayBack } from "./overlayBack.js";
import { count } from "./prompts.js";
import { contentShareUrl } from "./contentLinks.mjs";

const sv = (d, f) => <svg width="20" height="20" viewBox="0 0 24 24" fill={f ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
export const AI = {
  heart: (f) => sv(<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />, f),
  comment: sv(<path d="M4.5 5.5h15v10h-8l-4 3.5v-3.5h-3z" />),
  repost: (f) => sv(<><path d="M17 3l3 3-3 3" /><path d="M4 11V9a3 3 0 0 1 3-3h13" /><path d="M7 21l-3-3 3-3" /><path d="M20 13v2a3 3 0 0 1-3 3H4" /></>, false),
  hype: (f) => sv(<path d="M12 3c1 3.5 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .3 1.2 1 2 2 2 0-3-1-5 1-8z" />, f),
  eye: sv(<><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="2.8" /></>),
  save: (f) => sv(<path d="M6.5 4h11v16L12 16l-5.5 4z" />, f),
  share: sv(<><path d="M4 13v6h16v-6" /><path d="M12 15V4M8 8l4-4 4 4" /></>),
  quote: sv(<path d="M5 5h14v10h-7l-4 4v-4H5z" />),
  trend: sv(<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />),
  x: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>,
};
const useBack = (fn) => { const r = useRef(fn); r.current = fn; useEffect(() => pushOverlayBack(() => r.current?.()), []); };

const viewed = new Set(); // per page-load; the server de-duplicates per viewer anyway
const deviceKey = () => { try { let k = localStorage.getItem("howdi.device.key"); if (!k) { k = `dev:${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`; localStorage.setItem("howdi.device.key", k); } return k; } catch { return "anon"; } };
const seenKey = (id) => `howdi.postviewed.${id}`;
const wasViewed = (id) => { try { return viewed.has(id) || sessionStorage.getItem(seenKey(id)) === "1"; } catch { return viewed.has(id); } };

/** Records one view when the node is ≥50 % visible for 800 ms. Guests send a device key (server default would merge every guest into "anon"). */
export function useViewOnce(ref, post, user, api, patch) {
  useEffect(() => {
    const el = ref.current; const id = post?.id; if (!el || id == null || wasViewed(id) || typeof IntersectionObserver === "undefined") return undefined;
    let t = 0; const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && e.intersectionRatio >= 0.5) { if (!t) t = setTimeout(async () => { if (wasViewed(id)) return; viewed.add(id); try { sessionStorage.setItem(seenKey(id), "1"); } catch { /* ignore */ }
      try { const d = await api(`/api/connect/posts/${id}/view`, { method: "POST", body: JSON.stringify(user ? {} : { viewerKey: deviceKey() }) }); if (d && d.view_count !== undefined) patch?.(id, (x) => ({ ...x, view_count: Number(d.view_count) })); } catch { /* views are best-effort */ } }, 800); } else { clearTimeout(t); t = 0; } }, { threshold: [0, 0.5, 1] });
    io.observe(el); return () => { clearTimeout(t); io.disconnect(); };
  }, [ref, post?.id, user, api, patch]);
}

function Sheet({ title, sub, onClose, children }) {
  useBack(onClose);
  useEffect(() => { const k = (e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }; window.addEventListener("keydown", k, true); return () => window.removeEventListener("keydown", k, true); }, [onClose]);
  return createPortal(<div className="rp2-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="rp2 ch-sheet" role="dialog" aria-modal="true" aria-label={title}><i className="rp2-grab" />
      <div className="rp2-h"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button className="rp2-x" aria-label="Close" onClick={onClose}>{AI.x}</button></div>{children}</section></div>, document.body);
}

export function PostInlinePanel({ title, sub, onClose, children }) {
  const closeRef = useRef(null);
  useLayoutEffect(() => {
    const opener = document.activeElement;
    const closeButton = closeRef.current;
    closeButton?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected && (!document.activeElement || document.activeElement === document.body || closeButton?.closest("section")?.contains(document.activeElement))) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);
  return <section className="ch-inline-panel" aria-label={title} onKeyDown={(event) => {
    if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
    event.stopPropagation();
    onClose();
  }}>
    <div className="ch-inline-head">
      <div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>
      <button ref={closeRef} type="button" className="ch-inline-close" aria-label={`Close ${title}`} onClick={onClose}>Close</button>
    </div>
    {children}
  </section>;
}

export function PostBar({ p, user, sessionScope, api, patch, setToast, onPublished, onDeleted, onCheer, onComment, onSave, onShare, onBoost, resolveShareCode, onRequireLogin, trackView = false, inline = false, commentsOpen, className = "" }) {
  const ref = useRef(null); useViewOnce(ref, trackView ? p : null, user, api, patch);
  const [sheet, setSheet] = useState(""); const [q, setQ] = useState(""); const [busy, setBusy] = useState("");
  const [editText, setEditText] = useState("");
  const quoteOperation = useRef(null);
  const [shareUrl, setShareUrl] = useState(""); const [shareError, setShareError] = useState("");
  const Panel = inline ? PostInlinePanel : Sheet;
  const shareScopeIsCurrent = () => !user || !sessionScope || sessionScope.isCurrent();
  const need = (fn) => (...a) => { if (!user) { onRequireLogin?.(); return; } return fn(...a); };
  const canRepost = p.allow_repost !== false;
  // Ownership comes from the authenticated backend projection only. Never compare user_id in the browser.
  const isMine = p.is_mine === true || p.is_owner === true;
  const doRepost = need(async () => { setSheet(""); setBusy("repost");
    try { const d = await api(`/api/connect/posts/${p.id}/repost`, { method: "POST", body: "{}" }); patch?.(p.id, (x) => ({ ...x, reposted_by_viewer: Boolean(d.reposted), repost_count: Number(d.repost_count ?? 0) })); setToast?.(d.reposted ? "Reposted to your feed" : "Repost removed"); onPublished?.(); }
    // the repost route TOGGLES and is not idempotent: never retry automatically; if the answer was lost, say so instead of guessing
    catch (e) { setToast?.(e.status ? (e.message || "Couldn't repost") : "We couldn't confirm that. Check your feed before trying again."); } finally { setBusy(""); } });
  const doHype = need(async () => { if (busy) return; setBusy("hype");
    try { const d = await api(`/api/connect/posts/${p.id}/spark`, { method: "POST", body: "{}" }); patch?.(p.id, (x) => ({ ...x, sparked_by_viewer: Boolean(d.sparked), spark_count: Number(d.spark_count ?? 0) })); }
    catch (e) { setToast?.(e.message || "Couldn't send Hype"); } finally { setBusy(""); } });
  const newQuoteOperation = () => { if (!quoteOperation.current) quoteOperation.current = `op_quote_${Date.now()}_${Math.random().toString(36).slice(2,10)}`; return quoteOperation.current; };
  const doQuote = async (e) => { e.preventDefault(); const t = q.replace(/\s+/g, " ").trim(); if (!t) return; setBusy("quote");
    const operationId = newQuoteOperation();
    try { const d = await api(`/api/connect/posts/${p.id}/quote`, { method: "POST", headers: { "Idempotency-Key": operationId }, body: JSON.stringify({ quoteText: t, client_operation_id: operationId }) }); patch?.(p.id, (x) => ({ ...x, quote_count: Number(x.quote_count || 0) + (d.idempotent_replay ? 0 : 1) })); setSheet(""); setQ(""); quoteOperation.current = null; setToast?.("Quote posted to your feed"); if (d?.quote?.published_post) onPublished?.(); }
    catch (er) { setToast?.(er.message || "Couldn't post your quote"); } finally { setBusy(""); } };
  const recordShare = async (channel) => {
    if (!user || p?.id == null || !shareScopeIsCurrent()) return;
    try {
      const d = await api(`/api/connect/posts/${p.id}/share`, { method: "POST", body: JSON.stringify({ shareType: channel }) });
      if (d?.share_count !== undefined) patch?.(p.id, (x) => ({ ...x, share_count: Number(d.share_count) }));
    } catch {
      if (shareScopeIsCurrent()) setToast?.(channel === "NATIVE" ? "Shared, but HOWDI couldn't record it." : "Link copied, but HOWDI couldn't record it.");
    }
  };
  const copyShareUrl = async (url) => {
    if (!shareScopeIsCurrent()) return;
    try {
      if (typeof navigator.clipboard?.writeText !== "function") throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(url);
      if (!shareScopeIsCurrent()) return;
      setSheet("");
      setShareError("");
      setToast?.("Link copied");
      void recordShare("COPY_LINK");
    } catch {
      if (!shareScopeIsCurrent()) return;
      setShareUrl(url);
      setShareError("Couldn't copy automatically. Select the link below and copy it.");
      setToast?.("");
      setSheet("share");
    }
  };
  const canSharePublicly = !inline || (
    p.audience_scope === "EVERYONE" && p.subscribers_only !== true &&
    p.allow_share !== false
  );
  const doShare = async (action = "native") => {
    if (!shareScopeIsCurrent()) return;
    if (!canSharePublicly) { setToast?.("A public link isn't available for this post."); return; }
    if (onShare) return onShare(p);
    if (busy) return;
    setBusy("share"); setToast?.(""); setShareError("");
    try {
      const codeFromPost = p.public_key || p.public_code || p.post_code || p.content_code;
      const code = codeFromPost || (resolveShareCode ? await resolveShareCode(p) : null);
      if (!shareScopeIsCurrent()) return;
      const isArticle = String(p.post_type || p.type || "").toUpperCase() === "ARTICLE" || String(code || "").startsWith("ART-");
      const url = contentShareUrl ? contentShareUrl(isArticle ? "article" : "post", code, window.location.origin) : null;
      if (!url) { setToast?.("A public link isn't available for this post yet. Nothing was shared."); return; }
      setShareUrl(url);
      if (action !== "copy" && typeof navigator.share === "function") {
        try {
          await navigator.share(inline ? { title: "HOWDI", url } : { title: p.article_title || p.title || "HOWDI", text: p.content || p.article_title || "HOWDI", url });
          if (!shareScopeIsCurrent()) return;
          setSheet("");
          setToast?.("Shared");
          void recordShare("NATIVE");
          return;
        } catch (e) {
          if (e?.name === "AbortError") return;
        }
      }
      await copyShareUrl(url);
    } catch (e) {
      setToast?.(e?.message || "Couldn't prepare a share link.");
    } finally { setBusy(""); }
  };
  const openBoost = () => {
    if (onBoost) return onBoost({ kind: "post", post: p });
    setSheet("boost");
  };
  const saveEdit = async (e) => { e.preventDefault(); if (busy || !editText.trim()) return; setBusy("edit");
    try { const d = await api(`/api/connect/posts/${p.id}/edit`, { method: "PATCH", body: JSON.stringify({ content: editText.trim() }) }); patch?.(p.id, (x) => ({ ...x, ...(d.post || {}) })); setSheet(""); setToast?.("Post updated"); onPublished?.(); }
    catch (e2) { setToast?.(e2.message || "Couldn't update this post."); } finally { setBusy(""); }
  };
  const removeOwnPost = need(async () => {
    if (!inline && !window.confirm("Delete this post? It will be removed from feeds and your profile.")) return;
    setBusy("delete");
    try { await api(`/api/connect/posts/${p.id}`, { method: "DELETE", body: "{}" }); patch?.(p.id, (x) => ({ ...x, post_status: "DELETED" })); setSheet(""); setToast?.("Post deleted"); onDeleted?.(p); onPublished?.(); }
    catch (e) { setToast?.(e.status ? (e.message || "Couldn't delete this post.") : "We couldn't confirm deletion. Refresh before trying again."); }
    finally { setBusy(""); }
  });
  const n = (v) => (Number(v) > 0 ? count(v) : "");
  return (<>
    <div ref={ref} className={`ch-actions bar ${className}`} role="group" aria-label="Post actions">
      <button type="button" className={`ch-act${p.reacted_by_viewer ? " on" : ""}`} aria-label={`Cheer${Number(p.reaction_count) ? `, ${p.reaction_count}` : ""}`} aria-pressed={Boolean(p.reacted_by_viewer)} onClick={() => onCheer?.(p)}>{AI.heart(p.reacted_by_viewer)}<b>{n(p.reaction_count)}</b></button>
      <button type="button" className="ch-act" aria-label={`Comment${Number(p.comment_count) ? `, ${p.comment_count}` : ""}`} aria-expanded={commentsOpen} onClick={() => { setSheet(""); onComment?.(p); }}>{AI.comment}<b>{n(p.comment_count)}</b></button>
      <button type="button" className={`ch-act${p.reposted_by_viewer ? " on" : ""}`} aria-label={`Repost or quote${Number(p.repost_count) ? `, ${p.repost_count} reposts` : ""}`} aria-haspopup={inline ? undefined : "dialog"} aria-expanded={inline ? ["repost", "quote"].includes(sheet) : undefined} disabled={!canRepost} title={canRepost ? undefined : "The author turned off reposts"} onClick={need(() => setSheet(sheet === "repost" ? "" : "repost"))}>{AI.repost()}<b>{n(p.repost_count)}</b></button>
      <button type="button" className={`ch-act${p.sparked_by_viewer ? " on" : ""}`} aria-label={`Hype${Number(p.spark_count) ? `, ${p.spark_count}` : ""}`} aria-pressed={Boolean(p.sparked_by_viewer)} disabled={busy === "hype"} onClick={doHype}>{AI.hype(p.sparked_by_viewer)}<b>{n(p.spark_count)}</b></button>
      <span className="ch-act static" role="img" aria-label={`${Number(p.view_count) || 0} views`}>{AI.eye}<b>{n(p.view_count)}</b></span>
      <button type="button" className={`ch-act${p.saved_by_viewer ? " on" : ""}`} aria-label={inline ? "Save post" : "Bookmark"} aria-pressed={Boolean(p.saved_by_viewer)} onClick={() => onSave?.(p)}>{AI.save(p.saved_by_viewer)}</button>
      <button type="button" className="ch-act" aria-label={busy === "share" ? "Preparing share" : "Share"} aria-expanded={inline ? sheet === "share" : undefined} disabled={busy === "share"} onClick={() => inline ? setSheet(sheet === "share" ? "" : "share") : doShare()}>{AI.share}</button>
      {isMine && <button type="button" className="ch-act boost" aria-label="Boost post" title="Boost Post" onClick={openBoost}>{AI.trend}<b>Boost</b></button>}
      {isMine && <button type="button" className="ch-act" aria-label="Manage your post" aria-haspopup={inline ? undefined : "dialog"} aria-expanded={inline ? ["manage", "edit", "delete"].includes(sheet) : undefined} onClick={() => setSheet(sheet === "manage" ? "" : "manage")}>•••</button>}
    </div>
    {sheet === "boost" && inline && <Panel title="Boost post" onClose={() => setSheet("")}><p>Paid promotion is unavailable in beta.</p></Panel>}
    {sheet === "boost" && !inline && <Sheet title="Boost post" sub="Reach more people across HOWDI Connect" onClose={() => setSheet("")}>
      <div style={{ padding: "16px 20px 24px", display: "grid", gap: "12px" }}>
        <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "12px", padding: "12px 14px", color: "#166534", fontSize: "13px" }}>
          <strong>Reach wider audiences</strong>
          <p style={{ margin: "4px 0 0", fontSize: "12px", color: "#15803d" }}>Boost places your post across District feeds, Explore topics, and Community recommendations.</p>
        </div>
        <div style={{ display: "grid", gap: "8px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 12px", border: "1px solid #e2e8f0", borderRadius: "10px", fontSize: "13px" }}>
            <span>Estimated reach</span>
            <strong>+1,500 – 3,000 views</strong>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 12px", border: "1px solid #e2e8f0", borderRadius: "10px", fontSize: "13px" }}>
            <span>Duration</span>
            <strong>3 days</strong>
          </div>
        </div>
        <div style={{ background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: "10px", padding: "10px 12px", color: "#9a3412", fontSize: "12px" }}>
          <em>Non-commercial preview: Paid promotion will connect in production.</em>
        </div>
        <button
          type="button"
          style={{ height: "42px", border: 0, borderRadius: "11px", background: "var(--v8-primary, #1f5af6)", color: "#fff", fontWeight: 700, cursor: "pointer" }}
          onClick={() => {
            setSheet("");
            window.dispatchEvent(new CustomEvent("howdi:open-boost", { detail: { post: p } }));
          }}
        >
          Configure Boost
        </button>
      </div></Sheet>}
    {sheet === "share" && <Panel title="Share this post" onClose={() => setSheet("")}>
      {canSharePublicly ? <div className="ch-quote">
        {shareError && <p role="alert">{shareError}</p>}
        {shareUrl && <><label className="sr-only" htmlFor={`share-link-${p.id}`}>Share link</label>
          <textarea id={`share-link-${p.id}`} rows={2} readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} /></>}
        <div className="ch-quote-f">
          {inline && typeof navigator.share === "function" && <button type="button" className="ch-quote-go" disabled={busy === "share"} onClick={() => doShare()}>Share via device</button>}
          <button type="button" className="ch-quote-go" disabled={busy === "share"} onClick={() => shareUrl ? copyShareUrl(shareUrl) : doShare("copy")}>Copy link</button>
        </div>
      </div> : <p>This post is shared with a limited audience.</p>}
    </Panel>}
    {sheet === "manage" && <Panel title="Manage your post" sub="Only you can edit or delete this post." onClose={() => setSheet("")}>
      <div className="rp2-list ch-sheet-list">
        <button type="button" className="ch-sheet-row" onClick={() => { setEditText(String(p.content || "")); setSheet("edit"); }}><span aria-hidden="true">✎</span><span><b>Edit post</b><small>Update the text on your post</small></span></button>
        <button type="button" className="ch-sheet-row" disabled={busy === "delete"} onClick={inline ? () => setSheet("delete") : removeOwnPost}><span aria-hidden="true">⌫</span><span><b>Delete post</b><small>Remove it from feeds and your profile</small></span></button>
      </div>
    </Panel>}
    {sheet === "delete" && <Panel title="Delete post" onClose={() => setSheet("")}>
      <p>Remove this post from feeds and your profile?</p>
      <button type="button" className="ch-follow" disabled={busy === "delete"} onClick={removeOwnPost}>{busy === "delete" ? "Deleting…" : "Delete post"}</button>
    </Panel>}
    {sheet === "edit" && <Panel title="Edit post" sub="Your changes are saved to this post." onClose={() => setSheet("")}>
      <form className="ch-quote" onSubmit={saveEdit}>
        <label className="sr-only" htmlFor={`edit-post-${p.id}`}>Post text</label>
        <textarea id={`edit-post-${p.id}`} rows={5} maxLength={10000} value={editText} onChange={(e) => setEditText(e.target.value)} />
        <div className="ch-quote-f"><small>{editText.length} / 10000</small><button type="submit" className="ch-quote-go" disabled={busy === "edit" || !editText.trim()}>{busy === "edit" ? "Saving…" : "Save changes"}</button></div>
      </form>
    </Panel>}
    {sheet === "repost" && <Panel title="Repost or quote" sub="Repost it to your feed, or add your own words." onClose={() => setSheet("")}>
      <div className="rp2-list ch-sheet-list">
        <button type="button" className="ch-sheet-row" onClick={doRepost} disabled={busy === "repost"}>{AI.repost()}<span><b>{p.reposted_by_viewer ? "Undo repost" : "Repost"}</b><small>{p.reposted_by_viewer ? "Remove it from your feed" : "Shows on your feed"}</small></span></button>
        <button type="button" className="ch-sheet-row" onClick={() => { newQuoteOperation(); setSheet("quote"); }}>{AI.quote}<span><b>Quote</b><small>Add your comment{Number(p.quote_count) > 0 ? ` · ${count(p.quote_count)} quotes` : ""}</small></span></button>
      </div></Panel>}
    {sheet === "quote" && <Panel title="Quote this post" onClose={() => setSheet("")}>
      <form className="ch-quote" onSubmit={doQuote}><blockquote>{(p.content || p.article_title || "Post").slice(0, 140)}</blockquote>
        <label className="sr-only" htmlFor={`q-${p.id}`}>Your comment</label>
        <textarea id={`q-${p.id}`} rows={3} maxLength={500} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add your thoughts" autoFocus={!inline} />
        <div className="ch-quote-f"><small>{q.length} / 500</small><button type="submit" className="ch-quote-go" disabled={busy === "quote" || !q.trim()}>{busy === "quote" ? "Posting…" : "Post quote"}</button></div></form></Panel>}
  </>);
}
