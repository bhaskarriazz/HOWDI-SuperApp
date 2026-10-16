// HOWDI Connect — Zen v2 C14 Create (project/C14-Connect-Studio.dc.html, founder-approved).
// Back · Create · Drafts; type chips Vibe · Story · Article · Hype · Tip; Title + text card with Add photo / Add video;
// Audience Everyone · Followers · Circle; Disclosure None · Sponsored · Affiliate link · Gifted; Post; "Boost after posting".
// Real routing: Vibe → C06 New Vibe, Story → C04 New story, Article → POST /api/connect/articles {title, content, coverData, status PUBLISHED}.
// Shown but not available (no backend — CODEX-API-CONTRACT §G10): Hype / Tip post types (C14-HY1, C14-TP1), article audience
// (server stores EVERYONE: C14-AU1), disclosure labels (C14-DS1), Drafts (needs /articles/mine on the session: A-ID2),
// Boost after posting (Boost on HOLD). Nothing is faked: each explains itself and Post only sends what the server stores.
import { useEffect, useRef, useState } from "react";
import { useZenPageTop } from "./zenPage.js";
import "./create-v2.css";

const sv = (d, o = {}) => <svg width={o.s || 18} height={o.s || 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={o.w || 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const I = {
  back: sv(<path d="M15 6l-6 6 6 6" />, { s: 22, w: 1.9 }),
  photo: sv(<><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><circle cx="9" cy="10" r="1.8" /><path d="M20.5 15.5l-5-5-9 9" /></>),
  video: sv(<><rect x="3" y="6.5" width="12.5" height="11" rx="2.5" /><path d="M15.5 10.5l5-3v9l-5-3" /></>),
};
const TYPES = [["VIBE", "Vibe"], ["STORY", "Story"], ["ARTICLE", "Article"], ["HYPE", "Hype"], ["TIP", "Tip"]];
const OFF = { HYPE: "Hype posts are not available on HOWDI yet.", TIP: "Tip posts are on hold while HOWDI Pay is on hold." };
const MAX_IMG = 8000000;

export default function CreateV2({ api, user, onBack, onRequireLogin, onOpenVibeCreate, onOpenStoryCreate, onPosted }) {
  const [type, setType] = useState("HYPE"); const [title, setTitle] = useState(""); const [text, setText] = useState("");
  const [cover, setCover] = useState(null); const [aud, setAud] = useState("EVERYONE"); const [disc] = useState("NONE");
  const [busy, setBusy] = useState(false); const [note, setNote] = useState(null); const fileRef = useRef(null); const top = useZenPageTop(true);
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(null), 3200); return () => clearTimeout(t); }, [note]);
  const info = (t) => setNote({ k: "info", t }); const fail = (t) => setNote({ k: "err", t });
  const pickType = (k) => { if (k === "VIBE") return onOpenVibeCreate?.(); if (k === "STORY") return onOpenStoryCreate?.(); setType(k); };
  const pick = (f) => { if (!f) return; if (!f.type.startsWith("image/")) return fail("Choose a photo for the cover."); const r = new FileReader();
    r.onload = () => { const data = String(r.result || ""); if (data.length > MAX_IMG) return fail("Please choose a cover up to about 5 MB."); setCover({ data, type: f.type, name: f.name }); }; r.readAsDataURL(f); };
  const post = async () => {
    if (OFF[type]) return info(OFF[type]);
    if (!user) return onRequireLogin?.();
    if (title.trim().length < 3) return fail("Give your article a title (at least 3 letters).");
    if (text.trim().length < 20) return fail("Write at least a couple of sentences.");
    setBusy(true); setNote(null);
    try {
      const d = await api("/api/connect/articles", { method: "POST", body: JSON.stringify({ title: title.trim(), content: text.trim(), status: "PUBLISHED", category: "COMMUNITY", ...(cover ? { coverData: cover.data, coverMime: cover.type } : {}) }) });
      onPosted?.(d.article);
    } catch (e) { fail(e.message || "Unable to post."); } finally { setBusy(false); }
  };
  const canPost = !OFF[type] && title.trim().length >= 3 && text.trim().length >= 20 && !busy;
  return (
    <div className="cr2 page" role="region" aria-label="Create" style={{ top }}>
      <main className="cr2-in">
        <div className="cr2-head">
          <div className="l"><button className="cr2-ib" aria-label="Back" onClick={onBack}>{I.back}</button><h1>Create</h1></div>
          <button className="cr2-link off" aria-disabled="true" onClick={() => info("Drafts are coming — article drafts need the drafts contract.")}>Drafts</button>
        </div>
        <div className="cr2-types" role="radiogroup" aria-label="Post type">
          {TYPES.map(([k, l]) => <button key={k} role="radio" aria-checked={type === k} onClick={() => pickType(k)}>{l}</button>)}
        </div>
        <div className="cr2-card">
          <label className="cr2-field"><span>Title</span><input value={title} maxLength={240} onChange={(e) => setTitle(e.target.value)} placeholder="New blankets for winter" aria-label="Title" /></label>
          <div className="cr2-sep" />
          <textarea aria-label="Text" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Three hand-stitched blankets from Hanamkonda. Ready this week." />
          {cover && <div className="cr2-cover"><img src={cover.data} alt="" /><button onClick={() => setCover(null)} aria-label="Remove cover">Remove</button></div>}
          <div className="cr2-media">
            <button onClick={() => fileRef.current?.click()}>{I.photo}{cover ? "Change photo" : "Add photo"}</button>
            <button className="off" aria-disabled="true" onClick={() => info("Videos go in a Vibe — choose Vibe above.")}>{I.video}Add video</button>
            <input ref={fileRef} type="file" accept="image/*" hidden data-testid="create-cover" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
        </div>
        <section className="cr2-sec"><h2>Audience</h2>
          <div className="cr2-aud" role="group" aria-label="Audience">
            {[["EVERYONE", "Everyone"], ["FOLLOWERS", "Followers"], ["CLOSE_FRIENDS", "Circle"]].map(([k, l]) => <button key={k} aria-pressed={aud === k} className={k !== "EVERYONE" ? "off" : ""} aria-disabled={k !== "EVERYONE" ? "true" : undefined} onClick={() => (k === "EVERYONE" ? setAud(k) : info("Articles are shared with everyone for now — audience choice is coming."))}>{l}</button>)}
          </div>
        </section>
        <section className="cr2-sec"><h2>Disclosure</h2>
          <div role="radiogroup" aria-label="Disclosure" className="cr2-disc">
            {[["NONE", "None"], ["SPONSORED", "Sponsored"], ["AFFILIATE", "Affiliate link"], ["GIFTED", "Gifted"]].map(([k, l]) => <label key={k} className={`${disc === k ? "on" : ""}${k !== "NONE" ? " off" : ""}`}>
              <input type="radio" name="cr2-disc" checked={disc === k} readOnly aria-disabled={k !== "NONE" ? "true" : undefined} onClick={() => k !== "NONE" && info("Disclosure labels aren't saved yet — coming with the disclosure contract.")} />{l}</label>)}
          </div>
          <p className="cr2-hint">Required if you were paid or gifted.</p>
        </section>
        {OFF[type] && <p className="cr2-note" role="status" data-testid="cr2-off">{OFF[type]} You can still write it here, but it can't be published yet — choose Article, Story or Vibe to post now.</p>}
        {note && <p className={`cr2-note ${note.k}`} role={note.k === "err" ? "alert" : "status"}>{note.t}</p>}
        <div className="cr2-foot">
          <button className="cr2-cta" disabled={!canPost} onClick={post}>{busy ? "Posting…" : "Post"}</button>
          <button className="cr2-link off" aria-disabled="true" onClick={() => info("Boost is on hold until payments are cleared.")}>Boost after posting</button>
        </div>
      </main>
    </div>
  );
}
