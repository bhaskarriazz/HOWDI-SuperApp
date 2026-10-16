// HOWDI Connect — Zen v2 C10 Article (project/C10-Connect-Article.dc.html, founder-approved) + an Articles index.
// C10 (approved): Back · Article; title; author avatar · "Name · N-min read · date"; cover; body paragraphs; "Open in SmartView"
// with a Preview chip; Save · Share · Ask Spark.
// Real APIs: GET /api/connect/articles?mode=DISCOVER|FOLLOWING, GET /api/connect/articles/:id, POST …/:id/history (read receipt),
// POST /api/connect/posts/:id/save (toggle), POST /api/connect/posts/:id/share, GET /api/connect/profile-content (saved ids —
// the article routes take the viewer from ?userId, so their *_by_viewer flags are always false: Codex A-ID1).
// Not wired because no backend / module exists (CODEX-API-CONTRACT §G10): SmartView reader (C10-SV1 — the chip says Preview
// and the link explains), Spark prefill with the article (C10-SP1 — "Ask Spark" opens Spark without context).
// ZEN V2 CONSISTENT — NEW PROPOSAL / FOUNDER VISUAL APPROVAL PENDING: the Articles index (C01's "Articles" chip links straight
// to C10, so a list is needed to choose one) — built from C08 rows + C01 cards.
import { useCallback, useEffect, useRef, useState } from "react";
import { useZenPageTop } from "./zenPage.js";
import "./article-v2.css";

const sv = (d, o = {}) => <svg width={o.s || 18} height={o.s || 18} viewBox="0 0 24 24" fill="none" stroke={o.stroke || "currentColor"} strokeWidth={o.w || 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const I = {
  back: sv(<path d="M15 6l-6 6 6 6" />, { s: 22, w: 1.9 }),
  save: (on) => <svg width="18" height="18" viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 4h12v16l-6-4-6 4z" /></svg>,
  share: sv(<><path d="M4 13v6h16v-6" /><path d="M12 3v12" /><path d="M8 7l4-4 4 4" /></>),
  spark: sv(<path d="M12 3.5l1.8 5.2 5.2 1.8-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8z" />, { w: 1.8 }),
  doc: sv(<><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /><path d="M9 12h6M9 16h6" /></>, { s: 22 }),
  chev: sv(<path d="M9 6l6 6-6 6" />, { w: 2, stroke: "#8793AB" }),
};
const first = (s) => String(s || "").replace(/\s*\(.*\)\s*$/, "").split(/\s+/)[0] || "";
const initial = (s) => String(s || "H").trim().slice(0, 1).toUpperCase();
const dateOf = (t) => { const d = new Date(t); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }); };
const paras = (t) => String(t || "").split(/\n{2,}|\r\n\r\n/).map((x) => x.trim()).filter(Boolean);

function useApi(apiBase, getAuthHeaders) {
  const authRef = useRef(getAuthHeaders); authRef.current = getAuthHeaders;
  return useCallback(async (path, opts = {}) => {
    const r = await fetch(`${apiBase}${path}`, { cache: "no-store", ...opts, headers: { "Content-Type": "application/json", ...authRef.current(), ...(opts.headers || {}) } });
    const d = await r.json().catch(() => ({})); if (!r.ok || d.status === "error") { const e = new Error(d.message || "Request failed"); e.status = r.status; throw e; } return d;
  }, [apiBase]);
}

export default function ArticleV2({ apiBase = "", getAuthHeaders = () => ({}), user, initialId = null, onBack, onRequireLogin, onOpenProfile, onAskSpark }) {
  const api = useApi(apiBase, getAuthHeaders); const top = useZenPageTop(true);
  const [mode, setMode] = useState("DISCOVER"); const [list, setList] = useState(null); const [err, setErr] = useState("");
  const [openId, setOpenId] = useState(initialId); const [article, setArticle] = useState(null); const [aErr, setAErr] = useState("");
  const [savedIds, setSavedIds] = useState(() => new Set()); const [toast, setToast] = useState("");
  useEffect(() => { let live = true; setList(null);
    api(`/api/connect/articles?mode=${mode}`).then((d) => live && setList(d.articles || [])).catch((e) => { if (live) { setList([]); setErr(e.message); } }); return () => { live = false; }; }, [api, mode]);
  useEffect(() => { if (!user) return undefined; let live = true;
    api("/api/connect/profile-content").then((d) => live && setSavedIds(new Set((d.saved || []).map((p) => String(p.id))))).catch(() => {}); return () => { live = false; }; }, [api, user]);
  useEffect(() => { if (!openId) { setArticle(null); return undefined; } let live = true; setArticle(null); setAErr("");
    api(`/api/connect/articles/${openId}`).then((d) => { if (!live) return; setArticle(d.article || null); if (user) api(`/api/connect/articles/${openId}/history`, { method: "POST", body: "{}" }).catch(() => {}); })
      .catch((e) => live && setAErr(e.message || "Unable to open this article.")); return () => { live = false; }; }, [api, openId, user]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(""), 2600); return () => clearTimeout(t); }, [toast]);
  const save = async (a) => { if (!user) return onRequireLogin?.();
    try { const d = await api(`/api/connect/posts/${a.id}/save`, { method: "POST", body: "{}" }); setSavedIds((s) => { const n = new Set(s); d.saved ? n.add(String(a.id)) : n.delete(String(a.id)); return n; }); setToast(d.saved ? "Saved to your reading list" : "Removed from saved"); }
    catch (e) { setToast(e.message || "Unable to save."); } };
  const share = async (a) => { const url = `${location.origin}${location.pathname}#article-${a.id}`;
    try { if (navigator.share) await navigator.share({ title: a.article_title, url }); else { await navigator.clipboard?.writeText(url); setToast("Link copied"); } } catch { setToast("Link copied"); }
    if (user) api(`/api/connect/posts/${a.id}/share`, { method: "POST", body: JSON.stringify({ shareType: "COPY_LINK" }) }).catch(() => {}); };
  if (openId) {
    const a = article; const saved = a && savedIds.has(String(a.id));
    return (
      <div className="ar2 page" role="region" aria-label="Article" style={{ top }}>
        <main className="ar2-in">
          <div className="ar2-head"><button className="ar2-ib" aria-label="Back" onClick={() => (initialId ? onBack?.() : setOpenId(null))}>{I.back}</button><h1>Article</h1></div>
          {aErr && <p className="ar2-empty" role="alert">{aErr}</p>}
          {!a && !aErr && <p className="ar2-muted" role="status">Opening…</p>}
          {a && <>
            <header className="ar2-top">
              <h2>{a.article_title}</h2>
              <div className="ar2-by"><button className="ar2-av" aria-label={`Open ${a.full_name}`} onClick={() => a.public_username && onOpenProfile?.(a.public_username)}>{a.profile_image ? <img src={a.profile_image} alt="" /> : initial(a.full_name)}</button>
                <span><b>{first(a.full_name) || `@${a.public_username}`}</b> · {Number(a.article_read_minutes || 1)}-min read · {dateOf(a.created_at)}</span></div>
            </header>
            {(a.article_cover_data || a.article_cover_url) && <div className="ar2-cover"><img src={a.article_cover_data || a.article_cover_url} alt="" /></div>}
            <div className="ar2-body">
              {paras(a.content).map((p, i) => <p key={i}>{p}</p>)}
              <button className="ar2-sv" onClick={() => setToast("SmartView reader is not available on HOWDI yet.")}>Open in SmartView<span className="ar2-chip">Preview</span></button>
            </div>
            <div className="ar2-acts">
              <button aria-pressed={Boolean(saved)} onClick={() => save(a)}>{I.save(saved)}{saved ? "Saved" : "Save"}</button>
              <button onClick={() => share(a)}>{I.share}Share</button>
              <button className="pri" onClick={() => onAskSpark?.(a)}>{I.spark}Ask Spark</button>
            </div>
          </>}
        </main>
        {toast && <div className="ar2-toast" role="status">{toast}</div>}
      </div>
    );
  }
  return (
    <div className="ar2 page" role="region" aria-label="Articles" style={{ top }}>
      <main className="ar2-in">
        <div className="ar2-head"><button className="ar2-ib" aria-label="Back" onClick={onBack}>{I.back}</button><h1>Articles</h1></div>
        <div role="tablist" aria-label="Articles" className="ar2-seg">
          {[["DISCOVER", "Discover"], ["FOLLOWING", "Following"]].map(([k, l]) => <button key={k} role="tab" aria-selected={mode === k} onClick={() => setMode(k)}>{l}</button>)}
        </div>
        {err && <p className="ar2-empty" role="alert">{err}</p>}
        {list === null ? <p className="ar2-muted" role="status">Loading…</p>
          : !list.length ? <p className="ar2-empty">{mode === "FOLLOWING" ? "Articles from people you follow appear here." : "No articles yet."}</p>
          : <div className="ar2-card">{list.map((a) => <button key={a.id} className="ar2-row" onClick={() => setOpenId(a.id)}>
              {a.article_cover_data || a.article_cover_url ? <img className="ar2-th" src={a.article_cover_data || a.article_cover_url} alt="" /> : <span className="ar2-th ic">{I.doc}</span>}
              <span className="ar2-t"><b>{a.article_title}</b><small>{first(a.full_name) || `@${a.public_username}`} · {Number(a.article_read_minutes || 1)}-min read · {dateOf(a.created_at)}</small></span>{I.chev}</button>)}</div>}
      </main>
      {toast && <div className="ar2-toast" role="status">{toast}</div>}
    </div>
  );
}
