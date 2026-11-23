// HOWDI Connect — Zen v2 C04 "New story" (project/C04-Connect-Story-Create.dc.html, founder-approved).
// Full page: Close + "New story"; media preview with music chip; Text / Music / Sticker / Mention / Link tools;
// licensed Story Music; "Share with" Everyone / Friends / Close friends / Only me; "Share story".
// Backend: POST /api/connect/stories {content, media_data, media_type, music_track, filter_name, audience}.
// Sticker uses the existing Prompt contract; Mention and Link remain unavailable until typed Story metadata contracts exist.
// Native excerpt playback reuses the exact reviewed PR83 recording/rights ledger; no unlicensed audio is uploaded.
import { useEffect, useId, useRef, useState } from "react";
import {LICENSED_STORY_TRACKS,storyTrackLabel,LicensedPicker,useLicensedStoryPreview} from './StoryLicensedMusic.jsx';

import { PromptSticker, PI, useOverlayBack } from "./PromptsV2.jsx";
import { promptErrorKind, saveDraft, loadDraft, clearDraft, restoreCreatedPrompt, STORY_AUDIENCES } from "./prompts.js";
import "./story-create-v2.css";
import "./prompts-v2.css";

import { withCustomerScope, useCustomerApi } from './CustomerScope.jsx';
import HowdiImageAdapter from '../../components/HowdiImageAdapter.jsx';
const sv = (d, o = {}) => <svg width={o.s || 20} height={o.s || 20} viewBox="0 0 24 24" fill={o.fill || "none"} stroke={o.fill ? "none" : (o.stroke || "currentColor")} strokeWidth={o.w || 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const I = {
  x: sv(<path d="M6 6l12 12M18 6L6 18" />, { s: 22, w: 1.9 }),
  text: sv(<><path d="M5 6V5h14v1" /><path d="M12 5v14" /><path d="M9 19h6" /></>),
  music: sv(<><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>),
  musicChip: sv(<><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>, { s: 14, w: 2, stroke: "#1F5AF6" }),
  sticker: sv(<><path d="M20 12v-6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6z" /><path d="M12 20c0-4.4 3.6-8 8-8" /></>),
  mention: sv(<><circle cx="12" cy="12" r="3.5" /><path d="M15.5 12v1.5a2.5 2.5 0 0 0 5 0V12a8.5 8.5 0 1 0-3.4 6.8" /></>),
  link: sv(<><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>),
  play: sv(<path d="M7 4l13 8-13 8z" />, { s: 16, fill: "currentColor" }),
  image: sv(<><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 9" /></>, { s: 22 }),
};
const sub=t=>[t.artist,t.genre].filter(Boolean).join(' · ');
const chip=t=>[t.title,t.genre].filter(Boolean).join(' · ');
const MAX_VID = 30000000;
const INVALID_STORY_AUDIENCE = "__invalid__";

// CONNECT-STORY-ADDYOURS-001 (founder-approved 15 Oct 2026): additive only — a prompt sticker on the canvas (pre-attached on Join, or chosen under Sticker),
// a draft that survives a failed publish / reload, and Try again / Save draft above the dock. Text / Music / Sticker / Mention / Link, the Story Music card,
// "Find more songs" and "Share with" are unchanged. A NEW prompt ({draft:true}) is created only when its first story is shared (no empty prompts).
function StoryCreateV2({ api: send, sessionScope, onClose, onShared, onSaved, onStartPrompt, prompt: promptProp = null, owner = null, initialTrack = null, openPicker = false, inline = false, initialAudience = "Everyone" }) {
  const api = useCustomerApi(sessionScope, send);
  const music=useLicensedStoryPreview(sessionScope);
  const [editing,setEditing]=useState(null); const writing=useRef(false);
  const [media, setMedia] = useState(null); // {data, type}
  const [readingMedia, setReadingMedia] = useState(false);
  const [text, setText] = useState(""); const [tool, setTool] = useState("music");
  const [track, setTrack] = useState(initialTrack);
  const defaultAudience = STORY_AUDIENCES.includes(initialAudience) ? initialAudience : INVALID_STORY_AUDIENCE;
  const [audience, setAudience] = useState(defaultAudience);
  const [busy, setBusy] = useState(false); const [note, setNote] = useState(null); // {kind:"info"|"err", t}
  const [prompt, setPrompt] = useState(promptProp); const [failed, setFailed] = useState(false); const [restored, setRestored] = useState(null);
  const [picker, setPicker] = useState(Boolean(openPicker)); const [stk, setStk] = useState({ status: "idle", items: [] });
  const fileRef = useRef(null); const cameraPhotoRef = useRef(null); const cameraVideoRef = useRef(null); const textRef = useRef(null); const createdRef = useRef(null); const doneRef = useRef(false); const restoredRef = useRef(false);
  const closeRef = useRef(null);
  const mediaReader = useRef(null);
  const titleId = useId();
  useEffect(() => {
    if (!inline) return;
    const opener = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [inline]);
  useEffect(() => () => { mediaReader.current?.abort(); mediaReader.current = null; }, []);
  // restore this person's saved draft (own plain story, a new prompt, or the same prompt they were joining)
  useEffect(() => { const d = sessionScope.isCurrent() ? loadDraft(owner) : null; if (!d) return;
    if (promptProp && !promptProp.draft && String(d.prompt?.id) !== String(promptProp.id)) return;
    restoredRef.current = true; if (d.text) setText(d.text); if (d.media) setMedia(d.media); if (d.track) setTrack(d.track);
    if (Object.prototype.hasOwnProperty.call(d, "audience")) {
      if (STORY_AUDIENCES.includes(d.audience)) setAudience(d.audience);
      else { setAudience(INVALID_STORY_AUDIENCE); setNote({ kind: "err", t: "This draft has an unsupported audience. Choose a listed audience before sharing." }); }
    } else if (d.audience) {
      setAudience(d.audience);
    }
    const restoredCreatedPrompt = restoreCreatedPrompt(promptProp, d);
    if (restoredCreatedPrompt) createdRef.current = restoredCreatedPrompt;
    if (!promptProp && (restoredCreatedPrompt || d.prompt)) setPrompt(restoredCreatedPrompt || d.prompt);
    if (d.text || d.media || d.track) setTool(d.text ? "text" : "music");
    setRestored({ mediaDropped: d.mediaDropped }); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const hasContent = Boolean(text.trim() || media || track || prompt);
  const persist = () => sessionScope.isCurrent() ? saveDraft(owner, { text, media, track, audience, prompt, createdPrompt: createdRef.current }) : {ok:false};
  const close = () => {
    if (editing) { setEditing(null); return; }
    if (busy) return;
    if (!doneRef.current && hasContent) {
      const r = persist();
      if (!r.ok) { fail("Couldn't save this draft on this device. Keep the editor open and try again."); return; }
      onSaved?.(r);
    }
    onClose?.();
  };
  useOverlayBack(() => { if (picker) setPicker(false); else close(); });
  useEffect(() => { if (tool === "text") textRef.current?.focus(); }, [tool]);
  const info = (t) => setNote({ kind: "info", t }); const fail = (t) => setNote({ kind: "err", t });
  const useImage = (image) => {
    if (!sessionScope.isCurrent()) return;
    setMedia({ data: image.data, type: image.type });
    setNote(null);
    setEditing(null);
  };
  const pick = (f) => {
    if (!f || writing.current || !sessionScope.isCurrent()) return;
    const isV = f.type.startsWith("video/"), isI = f.type.startsWith("image/");
    if (!isV && !isI) return fail("Choose a photo or a video for your story.");
    mediaReader.current?.abort();
    mediaReader.current = null;
    setReadingMedia(false);
    if(isI){setEditing(f);return;}
    const encodedLength = Math.ceil(f.size / 3) * 4 + `data:${f.type};base64,`.length;
    if (encodedLength > MAX_VID) return fail("Please choose a story video up to about 20 MB.");
    const r = new FileReader();
    mediaReader.current = r;
    setReadingMedia(true);
    r.onload = () => {
      if (!sessionScope.isCurrent() || mediaReader.current !== r) return;
      mediaReader.current = null;
      setReadingMedia(false);
      const data = String(r.result || "");
      if (data.length > MAX_VID) return fail("Please choose a story video up to about 20 MB.");
      setMedia({ data, type: f.type });
      setNote(null);
    };
    r.onerror = () => {
      if (!sessionScope.isCurrent() || mediaReader.current !== r) return;
      mediaReader.current = null;
      setReadingMedia(false);
      fail("Couldn't open this video. Choose it again or try another video.");
    };
    r.readAsDataURL(f);
  };
  const share = async () => {
    if (writing.current || !sessionScope.isCurrent()) return;
    if (!text.trim() && !media) return fail("Add a photo, a video or some text before sharing.");
    if (!STORY_AUDIENCES.includes(audience)) return fail("Choose a listed audience before sharing.");
    music.stop(); writing.current=true; setBusy(true); setNote(null); setFailed(false);
    try {
      let pr = prompt && !prompt.draft ? prompt : createdRef.current;
      if (prompt?.draft && !pr) { // first story starts the prompt: create it once (a retry after a failed story never creates a second one)
        const pd = await api("/api/connect/prompts", { method: "POST", body: JSON.stringify({ text: prompt.text, kind: prompt.kind, community_id: prompt.community_id, audience: prompt.audience, duration_hours: prompt.duration_hours }) });
        if(!sessionScope.isCurrent())return; pr = createdRef.current = pd.prompt; }
      const body = { content: text.trim(), media_data: media?.data || "", media_type: media?.type || "", music_track: storyTrackLabel(track), filter_name: "None", audience };
      if (pr?.id !== undefined && pr?.id !== null) body.prompt_id = pr.id;
      const d = await api("/api/connect/stories", { method: "POST", body: JSON.stringify(body) });
      if(!sessionScope.isCurrent())return;
      doneRef.current = true; if (restoredRef.current || loadDraft(owner)) clearDraft(owner);
      onShared?.(d.story, pr || null);
    } catch (e) {
      if (!sessionScope.isCurrent()) return;
      const kind = promptErrorKind(e); const saved = persist();
      const keep = !saved.ok
        ? "This draft couldn't be saved on this device. Keep the editor open and try again."
        : saved.mediaDropped
          ? "Your text, music and prompt are saved on this device; choose the photo or video again before retrying."
          : "Your draft is saved on this device.";
      setFailed(true);
      if (kind === "limited") { fail(`Prompts for only some people aren't available yet. Choose "Everyone" or remove the prompt sticker. ${keep}`); return; }
      if (kind === "audience") { fail(`That audience isn't supported. Pick Everyone, Friends, Close friends or Only me. ${keep}`); return; }
      if (e && e.status === 429) { fail(`You're doing that too fast. Wait a moment and try again. ${keep}`); return; }
      fail(prompt?.draft && !createdRef.current && kind === "unavailable" ? `Join the Vibe isn't available yet, so this prompt couldn't start. ${keep} Remove the prompt sticker to share without it.`
        : kind === "network" ? `Couldn't share your story. ${keep} Check your connection and try again.` : `${e.message || "Unable to share story."} ${keep}`);
    } finally { writing.current=false; setBusy(false); }
  };
  const saveNow = () => {
    const r = persist();
    if (!r.ok) { fail("Couldn't save this draft on this device. Keep the editor open and try again."); return; }
    doneRef.current = true; onSaved?.(r); onClose?.();
  };
  const discardDraft = () => {
    if (busy || !sessionScope.isCurrent()) return;
    clearDraft(owner);
    setText("");
    setMedia(null);
    setTrack(initialTrack);
    setAudience(defaultAudience);
    setRestored(null);
    setNote(null);
    setFailed(false);
    setPrompt(promptProp);
    createdRef.current = null;
    restoredRef.current = false;
  };
  const loadStickers = async () => { setStk({ status: "loading", items: [] }); try { const d = await api("/api/connect/prompts?tab=trending&limit=4"); setStk({ status: "ready", items: (d.prompts || []).filter((p) => p.status !== "ended" && p.can_join !== false) }); } catch (e) { setStk({ status: promptErrorKind(e), items: [] }); } };
  const toggleSticker = () => { const on = tool === "sticker"; setTool(on ? "" : "sticker"); if (!on && stk.status === "idle") loadStickers(); };
  const soon = (what) => info(`${what} on stories is not available yet.`);
  const canShare = !!(text.trim() || media) && STORY_AUDIENCES.includes(audience) && !editing && !readingMedia;
  const Heading = inline ? "h2" : "h1";
  const Content = inline ? "div" : "main";
  return (
    <section className={inline ? "sc2 sc2-inline" : "sc2 full"} role={inline ? undefined : "dialog"} aria-labelledby={titleId} aria-busy={busy || readingMedia}>
      <Content className="sc2-in">
        <div className="sc2-head"><button type="button" ref={closeRef} className="sc2-ib" aria-label={inline ? "Close story composer" : "Close"} disabled={busy} onClick={close}>{I.x}</button><Heading id={titleId}>New story</Heading></div>
        {restored && <div className="sc2-draftbar" role="status"><span>Draft restored{restored.mediaDropped ? " — choose your photo or video again" : ""}.</span><button type="button" disabled={busy} onClick={discardDraft}>Discard</button></div>}
        <div className="sc2-prev">
          {media ? (media.type.startsWith("video/") ? <video src={media.data} muted playsInline loop autoPlay aria-label="Story video preview" /> : <img src={media.data} alt="Story preview" />)
            : <button className="sc2-add" onClick={() => fileRef.current?.click()}>{I.image}<span>Add a photo or video</span></button>}
          {!media && <div className="sc2-camera-actions" role="group" aria-label="Capture a story">
            <button type="button" className="sc2-camera" onClick={() => cameraPhotoRef.current?.click()}>Take photo</button>
            <button type="button" className="sc2-camera" onClick={() => cameraVideoRef.current?.click()}>Record video</button>
          </div>}
          {media && <button className="sc2-change" onClick={() => fileRef.current?.click()}>Change</button>}
          {text.trim() && <p className="sc2-overlay">{text.trim()}</p>}
          {track && <span className="sc2-mchip">{I.musicChip}{chip(track)}</span>}
          {prompt && <PromptSticker prompt={prompt} onRemove={() => { setPrompt(null); createdRef.current = null; }} />}
          <input ref={fileRef} type="file" accept="image/*,video/*" hidden data-testid="story-file" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={cameraPhotoRef} type="file" accept="image/*" capture="environment" hidden data-testid="story-camera-photo" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={cameraVideoRef} type="file" accept="video/*" capture="environment" hidden data-testid="story-camera-video" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        {inline && editing && <HowdiImageAdapter inline source={editing} aspectRatio="9:16" scope={sessionScope} onCancel={()=>setEditing(null)} onError={fail} onUse={useImage}/>}
        {readingMedia && <p className="sc2-note" role="status">Preparing video…</p>}
        <div role="toolbar" aria-label="Story tools" className="sc2-tools">
          <button aria-pressed={tool === "text"} onClick={() => setTool(tool === "text" ? "" : "text")}>{I.text}Text</button>
          <button aria-pressed={tool === "music"} onClick={() => setTool(tool === "music" ? "" : "music")}>{I.music}Music</button>
          <button aria-pressed={tool === "sticker"} className={prompt ? "sticker-on" : ""} onClick={toggleSticker}>{I.sticker}Sticker</button>
          <button aria-disabled="true" className="off" onClick={() => soon("Mentions")}>{I.mention}Mention</button>
          <button aria-disabled="true" className="off" onClick={() => soon("Links")}>{I.link}Link</button>
        </div>
        {tool === "text" && <label className="sc2-text"><span>Story text</span>
          <textarea ref={textRef} rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Say something about this moment" /></label>}
        {tool === "sticker" && <section className="sc2-stk" aria-label="Stickers">
          <h2>Join the Vibe</h2><p>Add a prompt so people can answer it with their own story.</p>
          {prompt && <button type="button" className="opt" aria-pressed="true" onClick={() => { setPrompt(null); createdRef.current = null; }}><span className="t"><b>{prompt.text}</b><small>Attached · tap to remove</small></span></button>}
          {stk.status === "loading" && <p role="status">Loading prompts…</p>}
          {stk.status === "ready" && !stk.items.length && <p>No trending prompts right now.</p>}
          {stk.status === "ready" && stk.items.filter((p) => String(p.id) !== String(prompt?.id)).map((p) => <button key={p.id} type="button" className="opt" aria-pressed="false" onClick={() => { setPrompt(p); createdRef.current = null; setTool(""); }}><span className="t"><b>{p.text}</b><small>{p.participant_count !== undefined ? `${p.participant_count} joined` : "Trending"}</small></span></button>)}
          {stk.status === "unavailable" && <p role="status">Join the Vibe isn't available yet.</p>}
          {stk.status === "network" && <p role="alert">Couldn't load prompts. <button type="button" className="sc2-more" onClick={loadStickers}>Retry</button></p>}
          {onStartPrompt && <button type="button" className="opt" onClick={() => { const r = persist(); if (!r.ok) { fail("Couldn't save this draft on this device. Keep the editor open and try again."); return; } doneRef.current = true; onSaved?.({ ...r, silent: true }); onStartPrompt(); }}><span className="t"><b>Start a prompt</b><small>Your story is kept as a draft while you write it</small></span></button>}
        </section>}
        {tool === "music" && !(inline && picker) && <section className="sc2-music" aria-label="Story Music">
          <div className="sc2-mh"><h2>Story Music</h2><span className="sc2-badge">Licensed music</span></div>
          <p className="sc2-sub">Music by Kevin MacLeod (incompetech.com) · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Story playback credits the selected excerpt.</p>
          {music.state.error&&<p className="sc2-note err" role="alert">{music.state.error}</p>}
          {track&&!track.music_ref&&<p className="sc2-sub">Saved song label only. Choose a licensed recording to add audio.</p>}
          <div className="sc2-tracks">
            {LICENSED_STORY_TRACKS.map((t) => { const on = track?.id === t.id; return (
              <div key={t.id} className="sc2-tr">
                <button className={`sc2-play${on ? " on" : ""}`} aria-label={`${music.state.status==='playing'&&music.state.track?.id===t.id?'Pause':'Play'} ${t.title}`} onClick={()=>music.preview(t).catch(()=>{})}>{music.state.status==='playing'&&music.state.track?.id===t.id?<span aria-hidden="true">Ⅱ</span>:I.play}</button>
                <button className="sc2-tt" aria-pressed={on} onClick={() => setTrack(on ? null : t)}><b>{t.title}</b><span>{sub(t)}</span></button>
                <span className={on ? "st on" : "st"}>{on ? "Added" : "Add"}</span>
              </div>); })}
          </div>
          <button className="sc2-more" onClick={() => setPicker(true)}>Find more songs</button>
        </section>}
        {inline && picker && <LicensedPicker inline scope={sessionScope} selected={track?.music_ref||''} onClose={()=>setPicker(false)} onUse={t=>{music.stop();setTrack(t);setNote(null)}}/>}
        <div className="sc2-aud" role="group" aria-label="Share with"><span>Share with</span>
          {(inline ? STORY_AUDIENCES : ["Close friends", "Everyone"]).map((a) => <button type="button" key={a} aria-pressed={audience === a} onClick={() => setAudience(a)}>{a}</button>)}
        </div>
        {note && <p className={`sc2-note ${note.kind}`} role={note.kind === "err" ? "alert" : "status"}>{note.t}</p>}
        {failed
          ? <div className="sc2-fail" role="group" aria-label="Story not shared"><button type="button" className="pri" disabled={busy || !canShare} onClick={share}>{PI.refresh}{busy ? "Trying…" : "Try again"}</button><button type="button" className="sec" disabled={busy} onClick={saveNow}>Save draft</button></div>
          : <div className="sc2-publish-actions">
            {inline && <button type="button" className="sc2-save-draft" disabled={busy || !hasContent || Boolean(editing) || readingMedia} onClick={saveNow}>Save draft</button>}
            <button type="button" className="sc2-cta" disabled={busy || !canShare} onClick={share}>{busy ? "Sharing…" : "Share story"}</button>
          </div>}
      </Content>
      {!inline && editing && <HowdiImageAdapter source={editing} aspectRatio="9:16" scope={sessionScope} onCancel={()=>setEditing(null)} onError={fail} onUse={useImage}/>}
      {!inline && picker && <LicensedPicker scope={sessionScope} selected={track?.music_ref||''} onClose={()=>setPicker(false)} onUse={t=>{music.stop();setTrack(t);setNote(null)}}/>}
    </section>
  );
}

export { StoryCreateV2 };
export default withCustomerScope(StoryCreateV2);
