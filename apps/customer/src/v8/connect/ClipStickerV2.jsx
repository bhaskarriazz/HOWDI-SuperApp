// HOWDI Connect — Zen v2 C17 Clip2Sticker (project/C17-Connect-Clip2Sticker.png, founder-approved).
// Back · Clip2Sticker · Pick a clip; clip preview; trim strip with "Trim 0:04 – 0:07 · 3 sec"; sticker preview with Remove background / Add text / Loop;
// "Organisation stickers" packs; "Only from clips you own or are allowed to remix."; Save sticker.
// Real: your own Vibes as the clip source (GET /api/v1/vibes/mine → media), real <video> preview that plays only the trimmed range, Loop and
// Add text applied to the preview. Not available (CODEX-API-CONTRACT §G11): C17-BG1 background removal, C17-ST1 sticker storage + Save
// (no sticker table / render pipeline / ownership-or-remix licence check), C17-OR1 organisation sticker packs (no org-pack route).
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useZenPageTop } from "./zenPage.js";
import "./sticker-v2.css";

const back = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const MAX_STICKER = 3;

function useApi(apiBase, getAuthHeaders) {
  const authRef = useRef(getAuthHeaders); authRef.current = getAuthHeaders;
  return useCallback(async (path, opts = {}) => {
    const r = await fetch(`${apiBase}${path}`, { cache: "no-store", ...opts, headers: { "Content-Type": "application/json", ...authRef.current(), ...(opts.headers || {}) } });
    const d = await r.json().catch(() => ({})); if (!r.ok || d.status === "error") throw new Error(d.message || "Request failed"); return d;
  }, [apiBase]);
}
const clipUrl = (v) => (v.media || []).find((m) => /video/i.test(m.type || m.mimeType || ""))?.url || "";

export default function ClipStickerV2({ apiBase = "", getAuthHeaders = () => ({}), user, onBack, onRequireLogin }) {
  const api = useApi(apiBase, getAuthHeaders); const top = useZenPageTop(true); const vid = useRef(null);
  const [clips, setClips] = useState(null); const [clip, setClip] = useState(null); const [picking, setPicking] = useState(false);
  const [dur, setDur] = useState(0); const [start, setStart] = useState(0); const [loop, setLoop] = useState(true); const [addText, setAddText] = useState(false); const [text, setText] = useState(""); const [toast, setToast] = useState("");
  useEffect(() => { if (!user) { onRequireLogin?.(); return undefined; } let live = true; api("/api/v1/vibes/mine").then((d) => { if (!live) return; const c = (d.items || []).filter((v) => clipUrl(v)); setClips(c); if (c[0]) setClip(c[0]); }).catch(() => live && setClips([])); return () => { live = false; }; }, [api, user, onRequireLogin]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(""), 2800); return () => clearTimeout(t); }, [toast]);
  const end = Math.min(dur || 0, start + MAX_STICKER);
  useEffect(() => { const v = vid.current; if (v && dur) { v.currentTime = start; v.play().catch(() => {}); } }, [start, dur, clip]);
  const tick = () => { const v = vid.current; if (!v || !dur) return; if (v.currentTime >= end - 0.05 || v.currentTime < start - 0.3) { if (loop) { v.currentTime = start; v.play().catch(() => {}); } else { v.pause(); v.currentTime = start; } } };
  const maxStart = Math.max(0, (dur || 0) - Math.min(MAX_STICKER, dur || 0));
  const strip = useMemo(() => Array.from({ length: 9 }), []);
  const shown = Math.max(0, end - start);
  return (
    <div className="cs2 page" role="region" aria-label="Clip2Sticker" style={{ top }}>
      <main className="cs2-in">
        <div className="cs2-head"><div className="l"><button className="cs2-ib" aria-label="Back" onClick={onBack}>{back}</button><h1>Clip2Sticker</h1></div><button className="cs2-pill" onClick={() => setPicking(true)}>Pick a clip</button></div>
        {clips === null ? <p className="cs2-muted" role="status">Loading your clips…</p>
          : !clip ? <p className="cs2-empty" data-testid="cs2-noclip">You have no video Vibes yet. Post a Vibe, then pick it here to make a sticker.</p>
          : <>
            <div className="cs2-clip"><video ref={vid} key={clip.id} src={clipUrl(clip)} muted playsInline onLoadedMetadata={(e) => { setStart(0); setDur(e.currentTarget.duration || 0); }} onTimeUpdate={tick} aria-label="Clip preview" />
              <span className="cs2-cap">{String(clip.caption || "Your Vibe").slice(0, 40)} · {mmss(dur)}</span></div>
            <div className="cs2-trim">
              <div className="cs2-strip" aria-hidden="true">{strip.map((_, i) => <i key={i} />)}<span className="cs2-win" style={{ left: `${dur ? (start / dur) * 100 : 0}%`, width: `${dur ? (shown / dur) * 100 : 0}%` }} /></div>
              <input type="range" aria-label="Trim start" min="0" max={maxStart} step="0.1" value={start} disabled={!dur} onChange={(e) => setStart(Number(e.target.value))} />
              <div className="cs2-trimrow"><span>Trim {mmss(start)} – {mmss(end)}</span><span>{Math.round(shown)} sec</span></div>
            </div>
            <div className="cs2-card">
              <div className="cs2-stk"><div className="cs2-ring"><video key={`${clip.id}-${start}-${loop}`} src={`${clipUrl(clip)}#t=${start.toFixed(1)},${end.toFixed(1)}`} muted playsInline autoPlay loop={false} onEnded={(e) => { if (loop) { e.currentTarget.currentTime = start; e.currentTarget.play().catch(() => {}); } }} aria-hidden="true" tabIndex={-1} />{addText && text && <b>{text}</b>}</div></div>
              <div className="cs2-opts">
                <label className="off"><input type="checkbox" disabled /><span className="cs2-cb" />Remove background<small>Not available yet</small></label>
                <label><input type="checkbox" checked={addText} onChange={(e) => setAddText(e.target.checked)} /><span className="cs2-cb" />Add text</label>
                {addText && <input className="cs2-txt" aria-label="Sticker text" maxLength={24} value={text} onChange={(e) => setText(e.target.value)} placeholder="Sticker text" />}
                <label><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /><span className="cs2-cb" />Loop</label>
              </div>
            </div>
          </>}
        <section className="cs2-org"><h2>Organisation stickers</h2><p className="cs2-muted" data-testid="cs2-org">No organisation packs yet. Packs from places you belong to appear here once they're available.</p></section>
        <p className="cs2-muted">Only from clips you own or are allowed to remix.</p>
        {toast && <p className="cs2-note" role="status">{toast}</p>}
        <button className="cs2-cta off" aria-disabled="true" onClick={() => setToast("Saving stickers isn't available yet — there's no sticker library on HOWDI yet.")}>Save sticker</button>
      </main>
      {picking && createPortal(<div className="cs2 cs2-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) setPicking(false); }}><section className="cs2-sheet" role="dialog" aria-label="Pick a clip"><div className="cs2-sh"><b>Pick a clip</b><button className="cs2-ib" aria-label="Close" onClick={() => setPicking(false)}>×</button></div>
        {!clips?.length ? <p className="cs2-empty">No video Vibes yet.</p> : clips.map((c) => <button key={c.id} className="cs2-pick" onClick={() => { setClip(c); setPicking(false); }}><span>{String(c.caption || "Untitled Vibe").slice(0, 60)}</span><small>{new Date(c.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</small></button>)}</section></div>, document.body)}
    </div>
  );
}
