// HOWDI Connect — Zen v2 C14 Create (project/C14-Connect-Studio.dc.html, founder-approved).
// Back · Create · Drafts; type chips Vibe · Story · Article · Hype · Tip; Title + text card with Add photo / Add video;
// Audience Everyone · Followers · Circle; Disclosure None · Sponsored · Affiliate link · Gifted; Post; "Boost after posting".
// Real routing: Vibe → C06 New Vibe, Story → C04 New story, Article → POST /api/connect/articles {title, content, coverData, status PUBLISHED}.
// Shown but not available (no backend — CODEX-API-CONTRACT §G10): Hype / Tip post types (C14-HY1, C14-TP1), article audience
// (server stores EVERYONE: C14-AU1), disclosure labels (C14-DS1),
// Boost after posting (Boost on HOLD). Nothing is faked: each explains itself and Post only sends what the server stores.
import { useEffect, useRef, useState } from "react";
import { useZenPageTop } from "./zenPage.js";
import "./create-v2.css";

import { withCustomerScope, useCustomerApi } from './CustomerScope.jsx';
import HowdiImageAdapter from '../../components/HowdiImageAdapter.jsx';
import {ZSheet,ZBtn,ZCard,ZNote} from '../zen/ZenKit.jsx';
import { PostInlinePanel } from "./PostActions.jsx";
const sv = (d, o = {}) => <svg width={o.s || 18} height={o.s || 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={o.w || 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const I = {
  back: sv(<path d="M15 6l-6 6 6 6" />, { s: 22, w: 1.9 }),
  photo: sv(<><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><circle cx="9" cy="10" r="1.8" /><path d="M20.5 15.5l-5-5-9 9" /></>),
  video: sv(<><rect x="3" y="6.5" width="12.5" height="11" rx="2.5" /><path d="M15.5 10.5l5-3v9l-5-3" /></>),
};
const TYPES = [["POST", "Post"], ["ARTICLE", "Article"], ["VIBE", "Vibe"], ["STORY", "Story"]];
const OFF = {};
// Drafts use the existing K5 session-owned GET /articles/mine and owner-checked POST/PUT.

function CreateV2({ api: send, sessionScope, user, onBack, onRequireLogin, onOpenVibeCreate, onOpenStoryCreate, onPosted, inline = false }) {
  const api = useCustomerApi(sessionScope, send);
  // Keep the selected draft and its content stable until its write settles. A synchronous
  // ref also fences retained callbacks before React applies the disabled controls.
  const [editing,setEditing]=useState(null); const writing=useRef(false);
  const [draftId,setDraftId]=useState(null),[draftOpen,setDraftOpen]=useState(false),[drafts,setDrafts]=useState({status:'idle',items:[]});
  const draftSeq=useRef(0),draftAbort=useRef(null),coverTouched=useRef(false);
  useEffect(()=>()=>{draftSeq.current++;draftAbort.current?.abort()},[]);
  const closeDrafts=()=>{draftSeq.current++;draftAbort.current?.abort();setDraftOpen(false)};
  const loadDrafts=async()=>{if(writing.current||!sessionScope.isCurrent()||editing)return;const n=++draftSeq.current;draftAbort.current?.abort();const controller=new AbortController();draftAbort.current=controller;setDraftOpen(true);setDrafts({status:'loading',items:[]});try{const d=await api('/api/connect/articles/mine',{signal:controller.signal});if(sessionScope.isCurrent()&&n===draftSeq.current)setDrafts({status:'ready',items:(d.articles||[]).filter(x=>String(x.post_status).toUpperCase()==='DRAFT')})}catch(e){if(sessionScope.isCurrent()&&n===draftSeq.current)setDrafts({status:'error',items:[],message:e.message})}};
  const openDraft=d=>{if(writing.current||!sessionScope.isCurrent())return;setDraftId(d.id);setType('ARTICLE');setTitle(d.article_title||'');setText(d.content||'');const image=d.article_cover_data||d.article_cover_url||'';const mime=/^data:(image\/(?:jpeg|png|webp));base64,/i.exec(image)?.[1];setCover(mime?{data:image,type:mime,name:'cover'}:/^https?:\/\//i.test(image)?{data:image,type:'url',name:'cover'}:null);coverTouched.current=false;closeDrafts()};
  const [type, setType] = useState("POST"); const [title, setTitle] = useState(""); const [text, setText] = useState("");
  const [cover, setCover] = useState(null); const [aud, setAud] = useState("EVERYONE"); const [disc] = useState("NONE");
  const [busy, setBusy] = useState(false); const [note, setNote] = useState(null); const fileRef = useRef(null); const cameraRef = useRef(null); const top = useZenPageTop(!inline);
  const DraftPanel = inline ? PostInlinePanel : ZSheet;
  const Content = inline ? "div" : "main";
  const operationIdRef = useRef(null);
  const lastPayloadHashRef = useRef(null);
  const getOperationIdForPayload = (payloadStr) => {
    if (lastPayloadHashRef.current !== payloadStr || !operationIdRef.current) {
      lastPayloadHashRef.current = payloadStr;
      operationIdRef.current = 'op_post_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
    }
    return operationIdRef.current;
  };
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(null), 3200); return () => clearTimeout(t); }, [note]);
  const info = (t) => setNote({ k: "info", t }); const fail = (t) => setNote({ k: "err", t });
  const pickType = (k) => { if(writing.current)return; if (k === "VIBE") return onOpenVibeCreate?.(); if (k === "STORY") return onOpenStoryCreate?.(); setType(k); };
  const pick = f => {if(writing.current||!f)return;if(!f.type.startsWith('image/'))return fail('Choose a photo for the cover.');if(sessionScope.isCurrent())setEditing(f)};
  const post = async (status='PUBLISHED') => {
    if(writing.current||!sessionScope.isCurrent())return;
    if (OFF[type]) return info(OFF[type]);
    if (!user) return onRequireLogin?.();
    const finalTitle = title.trim() || text.trim().slice(0, 40) || (cover ? "Community Photo" : "Community Post");
    const finalContent = text.trim() || title.trim() || (cover ? "Shared a photo with the HOWDI community." : "");
    if (!finalContent && !cover) return fail("Write something or add a photo to post.");
    writing.current=true; setBusy(true); setNote(null);
    try {
      if (type === "POST") {
        const coverFingerprint = cover ? `${cover.type || ''}_${(cover.data || '').slice(0, 100)}_${(cover.data || '').length}` : null;
        const rawPayload = JSON.stringify({
          content: finalContent,
          article_title: title.trim() || undefined,
          post_type: "POST",
          audience_scope: aud,
          cover_fingerprint: coverFingerprint
        });
        const opId = getOperationIdForPayload(rawPayload);
        const body = {
          content: finalContent,
          article_title: title.trim() || undefined,
          post_type: "POST",
          audience_scope: aud,
          client_operation_id: opId,
          ...(cover ? { media_data: cover.data, media_type: cover.type || "image/jpeg" } : {})
        };
        const d = await api("/api/connect/posts", {
          method: "POST",
          headers: { "Idempotency-Key": opId },
          body: JSON.stringify(body)
        });
        if (sessionScope.isCurrent()) {
          operationIdRef.current = null;
          lastPayloadHashRef.current = null;
          onPosted?.(d.post, "POST");
        }
      } else {
        const d = await api(draftId?`/api/connect/articles/${encodeURIComponent(draftId)}`:'/api/connect/articles', { method: draftId?'PATCH':'POST', body: JSON.stringify({ title:finalTitle,content:finalContent,status,category:'COMMUNITY',...(cover?cover.type==='url'?{coverUrl:cover.data}:{coverData:cover.data,coverMime:cover.type}:coverTouched.current?{clearCoverData:true,coverUrl:''}:{}) }) });
        if(sessionScope.isCurrent()){if(status==='DRAFT'){setDraftId(d.article.id);setNote({k:'info',t:'Draft saved to your account.'});closeDrafts()}else onPosted?.(d.article, "ARTICLE");}
      }
    } catch (e) { fail(e.message || "Unable to post."); } finally { writing.current=false; setBusy(false); }
  };
  const hasContent = title.trim().length > 0 || text.trim().length > 0 || Boolean(cover);
  const canPost = !OFF[type] && hasContent && !busy;
  const content = (
    <div className={inline ? "cr2 cr2-inline" : "cr2 page"} role={inline ? undefined : "region"} aria-label={inline ? undefined : "Create"} style={inline ? undefined : { top }}>
      {editing && <HowdiImageAdapter source={editing} aspectRatio="16:9" scope={sessionScope} onCancel={()=>setEditing(null)} onError={fail} onUse={m=>{if(!sessionScope.isCurrent())return;coverTouched.current=true;setCover(m);setEditing(null)}}/>}
      {draftOpen && <DraftPanel title="Article drafts" sub="Saved to your HOWDI account" onClose={closeDrafts}>
        {note?.k==='err'&&<ZNote kind="err">{note.t}</ZNote>}
        {type==='ARTICLE'&&<ZBtn disabled={!canPost} onClick={()=>post('DRAFT')}>{busy?'Saving…':'Save current draft'}</ZBtn>}
        {drafts.status==='loading'&&<ZNote>Loading drafts…</ZNote>}
        {drafts.status==='error'&&<><ZNote kind="err">{drafts.message||'Drafts could not load.'}</ZNote><ZBtn kind="sec" onClick={loadDrafts}>Retry drafts</ZBtn></>}
        {drafts.status==='ready'&&!drafts.items.length&&<ZNote>No saved article drafts yet.</ZNote>}
        {drafts.status==='ready'&&drafts.items.length>0&&<><ZNote>Opening a draft replaces the current unsaved text.</ZNote>{drafts.items.map(d=><ZCard key={d.id} disabled={busy} onClick={()=>openDraft(d)}>{d.article_title||'Untitled draft'}</ZCard>)}</>}
      </DraftPanel>}
      <Content className="cr2-in">
        <div className="cr2-head">
          {!inline && <div className="l"><button className="cr2-ib" aria-label="Back" onClick={onBack}>{I.back}</button><h1>Create</h1></div>}
          <button className="cr2-link" disabled={busy} onClick={loadDrafts}>Drafts</button>
        </div>
        <div className="cr2-types" role="radiogroup" aria-label="Post type">
          {TYPES.map(([k, l]) => <button key={k} role="radio" disabled={busy} aria-checked={type === k} onClick={() => pickType(k)}>{l}</button>)}
        </div>
        <div className="cr2-card">
          {type === "ARTICLE" ? (
            <>
              <label className="cr2-field"><span>Title</span><input disabled={busy} value={title} maxLength={240} onChange={(e) => setTitle(e.target.value)} placeholder="Article title" aria-label="Title" /></label>
              <div className="cr2-sep" />
              <textarea disabled={busy} aria-label="Text" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write your article…" />
            </>
          ) : (
            <>
              <textarea disabled={busy} aria-label="Text" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Share a thought, moment or memory…" />
              {title && <label className="cr2-field" style={{ marginTop: 8 }}><span>Topic / Title (optional)</span><input disabled={busy} value={title} maxLength={240} onChange={(e) => setTitle(e.target.value)} placeholder="Optional title or topic" aria-label="Title" /></label>}
            </>
          )}
          {cover && <div className="cr2-cover"><img src={cover.data} alt="" /><button disabled={busy} onClick={() => {if(writing.current)return;coverTouched.current=true;setCover(null)}} aria-label="Remove cover">Remove</button></div>}
          <div className="cr2-media">
            <button disabled={busy} onClick={() => fileRef.current?.click()}>{I.photo}{cover ? "Change photo" : "Add photo"}</button>
            {inline ? <><button disabled={busy} onClick={() => cameraRef.current?.click()}>{I.photo}Camera</button>
              <button disabled={busy || !onOpenVibeCreate} onClick={onOpenVibeCreate}>{I.video}Video in Vibe</button>
              <input ref={cameraRef} disabled={busy} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} /></>
              : <button className="off" aria-disabled="true" onClick={() => info("Videos go in a Vibe — choose Vibe above.")}>{I.video}Add video</button>}
            <input ref={fileRef} disabled={busy} type="file" accept="image/*" hidden data-testid="create-cover" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
        </div>
        <section className="cr2-sec"><h2>Audience</h2>
          <div className="cr2-aud" role="group" aria-label="Audience">
            {[["EVERYONE", "Everyone"], ["FOLLOWERS", "Followers"], ["CLOSE_FRIENDS", "Circle"]].map(([k, l]) => (
              <button
                key={k}
                aria-pressed={aud === k}
                className={type !== "POST" && k !== "EVERYONE" ? "off" : ""}
                aria-disabled={type !== "POST" && k !== "EVERYONE" ? "true" : undefined}
                onClick={() => {
                  if (type === "POST") {
                    setAud(k);
                  } else {
                    if (k === "EVERYONE") setAud(k);
                    else info("Articles are shared with everyone for now — audience choice is coming.");
                  }
                }}
              >
                {l}
              </button>
            ))}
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
          <button className="cr2-cta" disabled={!canPost} onClick={()=>post('PUBLISHED')}>{busy ? "Posting…" : "Post"}</button>
          <button className="cr2-link off" aria-disabled="true" onClick={() => info("Boost is on hold until payments are cleared.")}>Boost after posting</button>
        </div>
      </Content>
    </div>
  );
  return inline ? <PostInlinePanel title="Create post" onClose={onBack}>{content}</PostInlinePanel> : content;
}

export default withCustomerScope(CreateV2);
