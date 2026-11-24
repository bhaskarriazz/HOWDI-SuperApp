// HOWDI Connect — Zen v2 C04 "New story" (project/C04-Connect-Story-Create.dc.html, founder-approved).
// Full page: Close + "New story"; media preview with music chip; Text / Music / Sticker / Mention / Link tools;
// licensed Story Music; "Share with" Everyone / Friends / Close friends / Only me; "Share story".
// Backend: POST /api/connect/stories {content, media_data, media_type, music_track, filter_name, audience}.
// Sticker uses the existing Prompt contract; Mention and Link remain unavailable until typed Story metadata contracts exist.
// Native excerpt playback reuses the exact reviewed PR83 recording/rights ledger; no unlicensed audio is uploaded.
import { useEffect, useRef, useState } from "react";
import {LICENSED_STORY_TRACKS,storyTrackLabel,LicensedPicker,useLicensedStoryPreview} from './StoryLicensedMusic.jsx';

import { PromptSticker, PI, useOverlayBack } from "./PromptsV2.jsx";
import { promptErrorKind, saveDraft, loadDraft, clearDraft, restoreCreatedPrompt, STORY_AUDIENCES } from "./prompts.js";
import StoryAudienceManager from "./StoryAudienceManager.jsx";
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
const MAX_IMG = 8000000, MAX_VID = 30000000;
const INVALID_STORY_AUDIENCE = "__invalid__";
function newStoryPublishKey() {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    if (globalThis.crypto?.getRandomValues) {
      const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 0x0f) | 0x40; bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  } catch { /* fail closed when secure randomness is unavailable */ }
  return "";
}

// CONNECT-STORY-ADDYOURS-001 (founder-approved 15 Oct 2026): additive only — a prompt sticker on the canvas (pre-attached on Join, or chosen under Sticker),
// a draft that survives a failed publish / reload, and Try again / Save draft above the dock. Text / Music / Sticker / Mention / Link, the Story Music card,
// "Find more songs" and "Share with" are unchanged. A NEW prompt ({draft:true}) is created only when its first story is shared (no empty prompts).
function StoryCreateV2({ api: send, sessionScope, onClose, onShared, onSaved, onStartPrompt, prompt: promptProp = null, owner = null, initialTrack = null, initialMedia = null, initialAudience = null, initialAudienceList = null, initialPublishRequestKey = "", openPicker = false }) {
  const api = useCustomerApi(sessionScope, send);
  const music=useLicensedStoryPreview(sessionScope);
  const [editing,setEditing]=useState(null); const writing=useRef(false);
  const [media, setMedia] = useState(null); // {data, type}
  const [text, setText] = useState(""); const [tool, setTool] = useState("music");
  const [track, setTrack] = useState(initialTrack); const [audience, setAudience] = useState("Everyone");
  const [audienceList, setAudienceList] = useState(null); const [audienceManagerOpen, setAudienceManagerOpen] = useState(false);
  const publishRequestKeyRef = useRef("");
  const audienceBackRef = useRef(null);
  const registerAudienceBack = useRef((fn) => { audienceBackRef.current = fn; }).current;
  const [busy, setBusy] = useState(false); const [note, setNote] = useState(null); // {kind:"info"|"err", t}
  const [prompt, setPrompt] = useState(promptProp); const [failed, setFailed] = useState(false); const [restored, setRestored] = useState(null);
  const [picker, setPicker] = useState(Boolean(openPicker)); const [stk, setStk] = useState({ status: "idle", items: [] });
  const fileRef = useRef(null); const cameraPhotoRef = useRef(null); const cameraVideoRef = useRef(null); const textRef = useRef(null); const createdRef = useRef(null); const doneRef = useRef(false); const restoredRef = useRef(false);
  const audienceButtonRef = useRef(null);
  // restore this person's saved draft (own plain story, a new prompt, or the same prompt they were joining)
  useEffect(() => { const d = sessionScope.isCurrent() ? loadDraft(owner) : null; if (!d) return;
    if (promptProp && !promptProp.draft && String(d.prompt?.id) !== String(promptProp.id)) return;
    restoredRef.current = true; if (d.text) setText(d.text); if (d.media) setMedia(d.media); if (d.track) setTrack(d.track);
    if (Object.prototype.hasOwnProperty.call(d, "audience")) {
      if (d.audience === "Named list") {
        setAudience("Named list");
        if (/^aud_[A-Za-z0-9_-]{32}$/.test(String(d.audienceListCode || "")) && d.audienceListSummary?.name) {
          setAudienceList({ code: d.audienceListCode, name: String(d.audienceListSummary.name), emoji: String(d.audienceListSummary.emoji || ""), memberCount: Number(d.audienceListSummary.memberCount || 0), version: Number(d.audienceListSummary.version || 0) });
          if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(d.publishRequestKey || ""))) publishRequestKeyRef.current = d.publishRequestKey;
        } else { setAudienceList(null); setNote({ kind: "err", t: "This private-audience draft needs you to choose its saved list again. It will not be shared publicly." }); }
      } else if (STORY_AUDIENCES.includes(d.audience)) { setAudience(d.audience); setAudienceList(null); }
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
  useEffect(() => {
    if (!initialMedia || !sessionScope.isCurrent()) return;
    let cancelled = false;
    const acceptData = (data, type, name = "") => {
      const maxLength = type.startsWith("video/") ? MAX_VID : MAX_IMG;
      if (cancelled || !sessionScope.isCurrent()) return;
      if (!(type.startsWith("image/") || type.startsWith("video/")) || String(data || "").length > maxLength) {
        setNote({ kind: "err", t: "The selected media is not supported by the Story editor. Choose a smaller photo or video." });
        return;
      }
      setMedia({ data: String(data), type, name: String(name || "").slice(0, 200) });
    };
    const type = String(initialMedia.type || initialMedia.file?.type || "");
    if (typeof initialMedia.data === "string") {
      acceptData(initialMedia.data, type, initialMedia.name);
      return () => { cancelled = true; };
    }
    if (initialMedia.file instanceof Blob) {
      if (initialMedia.file.size > (type.startsWith("video/") ? MAX_VID : MAX_IMG)) {
        setNote({ kind: "err", t: "The selected media exceeds the Story editor size limit. Choose a smaller photo or video." });
        return () => { cancelled = true; };
      }
      const reader = new FileReader();
      reader.onload = () => acceptData(String(reader.result || ""), type, initialMedia.name || initialMedia.file.name);
      reader.onerror = () => { if (!cancelled && sessionScope.isCurrent()) setNote({ kind: "err", t: "The selected media could not be read. Choose it again." }); };
      reader.readAsDataURL(initialMedia.file);
      return () => { cancelled = true; reader.abort?.(); };
    }
    return () => { cancelled = true; };
  }, [initialMedia, sessionScope]);
  useEffect(() => {
    if (!initialAudience || !sessionScope.isCurrent()) return;
    if (initialAudience === "Named list") {
      setAudience("Named list");
      const list = initialAudienceList;
      if (list && /^aud_[A-Za-z0-9_-]{32}$/.test(String(list.code || "")) && String(list.name || "").trim() && Number.isSafeInteger(Number(list.version)) && Number(list.version) > 0) {
        const memberCount = Number(list.memberCount);
        setAudienceList({ code: String(list.code), name: String(list.name).trim(), emoji: String(list.emoji || ""), memberCount: Number.isSafeInteger(memberCount) && memberCount > 0 ? memberCount : 0, version: Number(list.version) });
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(initialPublishRequestKey || ""))) publishRequestKeyRef.current = initialPublishRequestKey;
        else publishRequestKeyRef.current = "";
        setNote(null);
      } else {
        setAudienceList(null);
        publishRequestKeyRef.current = "";
        setNote({ kind: "err", t: "The selected private audience could not be restored. Choose a saved list before sharing; this Story will not be made public." });
      }
    } else if (STORY_AUDIENCES.includes(initialAudience)) {
      setAudience(initialAudience);
      setAudienceList(null);
      publishRequestKeyRef.current = "";
    } else {
      setAudience(INVALID_STORY_AUDIENCE);
      setAudienceList(null);
      publishRequestKeyRef.current = "";
      setNote({ kind: "err", t: "The selected audience is unsupported. Choose a listed audience before sharing." });
    }
  }, [initialAudience, initialAudienceList, initialPublishRequestKey, sessionScope]);
  const hasContent = Boolean(text.trim() || media || track || prompt);
  const resetPublishKey = () => { publishRequestKeyRef.current = ""; };
  const persist = () => sessionScope.isCurrent() ? saveDraft(owner, { text, media, track, audience, audienceListCode: audienceList?.code, audienceListSummary: audienceList, publishRequestKey: publishRequestKeyRef.current, prompt, createdPrompt: createdRef.current }) : {ok:false};
  const close = () => {
    if (audienceManagerOpen) { setAudienceManagerOpen(false); return; }
    if (editing) { setEditing(null); return; }
    if (busy) return;
    if (!doneRef.current && hasContent) {
      const r = persist();
      if (!r.ok) { fail("Couldn't save this draft on this device. Keep the editor open and try again."); return; }
      onSaved?.(r);
    }
    onClose?.();
  };
  useOverlayBack(() => { if (audienceManagerOpen) audienceBackRef.current?.(); else if (picker) setPicker(false); else close(); });
  useEffect(() => { if (tool === "text") textRef.current?.focus(); }, [tool]);
  const info = (t) => setNote({ kind: "info", t }); const fail = (t) => setNote({ kind: "err", t });
  const pick = (f) => {
    if (!f) return; const isV = f.type.startsWith("video/"), isI = f.type.startsWith("image/");
    if (!isV && !isI) return fail("Choose a photo or a video for your story.");
    if(!sessionScope.isCurrent())return;
    const r = new FileReader(); r.onload = () => { if(!sessionScope.isCurrent())return; const data = String(r.result || "");
      if (data.length > (isV ? MAX_VID : MAX_IMG)) return fail(isV ? "Please choose a story video up to about 20 MB." : "Please choose a story image up to about 5 MB.");
      resetPublishKey(); setMedia({ data, type: f.type }); setNote(null); }; r.onerror = () => fail("The selected media could not be read. Choose it again."); r.readAsDataURL(f);
  };
  const share = async () => {
    if (writing.current || !sessionScope.isCurrent()) return; if (!text.trim() && !media) return fail("Add a photo, a video or some text before sharing.");
    if (audience === "Named list" && (!audienceList?.code || !/^aud_[A-Za-z0-9_-]{32}$/.test(audienceList.code) || !Number.isSafeInteger(audienceList.version) || audienceList.version < 1)) return fail("Choose a saved private audience again before sharing. This Story will not be made public.");
    if (!STORY_AUDIENCES.includes(audience) && audience !== "Named list") return fail("Choose an audience before sharing. Your saved audience selection has not changed.");
    let requestKey = publishRequestKeyRef.current;
    if (audience === "Named list" && !requestKey) {
      requestKey = newStoryPublishKey();
      if (!requestKey) return fail("Secure retry protection is unavailable in this browser. Your private Story was not shared.");
      publishRequestKeyRef.current = requestKey;
    }
    music.stop(); writing.current=true; setBusy(true); setNote(null); setFailed(false);
    try {
      let pr = prompt && !prompt.draft ? prompt : createdRef.current;
      if (prompt?.draft && !pr) { // first story starts the prompt: create it once (a retry after a failed story never creates a second one)
        const pd = await api("/api/connect/prompts", { method: "POST", body: JSON.stringify({ text: prompt.text, kind: prompt.kind, community_id: prompt.community_id, audience: prompt.audience, duration_hours: prompt.duration_hours }) });
        if(!sessionScope.isCurrent())return; pr = createdRef.current = pd.prompt; }
      const body = { content: text.trim(), media_data: media?.data || "", media_type: media?.type || "", music_track: storyTrackLabel(track), filter_name: "None", audience };
      if (audience === "Named list") { body.audience_list_code = audienceList.code; body.audience_list_version = audienceList.version; body.client_request_key = requestKey; }
      if (pr?.id !== undefined && pr?.id !== null) body.prompt_id = pr.id;
      const d = await api("/api/connect/stories", { method: "POST", body: JSON.stringify(body) });
      if(!sessionScope.isCurrent())return;
      doneRef.current = true; publishRequestKeyRef.current = ""; if (restoredRef.current || loadDraft(owner)) clearDraft(owner);
      onShared?.(d.story, pr || null, d.audience_summary || null);
    } catch (e) {
      const kind = promptErrorKind(e); const saved = persist();
      const keep = !saved.ok
        ? "This draft couldn't be saved on this device. Keep the editor open and try again."
        : saved.mediaDropped
          ? "Your text, music and prompt are saved on this device; choose the photo or video again before retrying."
          : "Your draft is saved on this device.";
      setFailed(true);
      if (kind === "limited") { fail(`Prompts for only some people aren't available yet. Choose "Everyone" or remove the prompt sticker. ${keep}`); return; }
      if (kind === "audience") { fail(`That audience isn't supported. Choose one of the available audiences and review it before sharing. ${keep}`); return; }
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
  const loadStickers = async () => { setStk({ status: "loading", items: [] }); try { const d = await api("/api/connect/prompts?tab=trending&limit=4"); setStk({ status: "ready", items: (d.prompts || []).filter((p) => p.status !== "ended" && p.can_join !== false) }); } catch (e) { setStk({ status: promptErrorKind(e), items: [] }); } };
  const toggleSticker = () => { const on = tool === "sticker"; setTool(on ? "" : "sticker"); if (!on && stk.status === "idle") loadStickers(); };
  const soon = (what) => info(`${what} on stories is not available yet.`);
  const canShare = !!(text.trim() || media);
  return (
    <div className="sc2 full" role="dialog" aria-label="New story">
      <main className="sc2-in">
        <div className="sc2-head"><button className="sc2-ib" aria-label="Close" disabled={busy} onClick={close}>{I.x}</button><h1>New story</h1></div>
        {restored && <div className="sc2-draftbar" role="status"><span>Draft restored{restored.mediaDropped ? " — choose your photo or video again" : ""}.</span><button type="button" onClick={() => { clearDraft(owner); resetPublishKey(); setText(""); setMedia(null); setTrack(null); setAudience("Everyone"); setAudienceList(null); setRestored(null); if (!promptProp) setPrompt(null); restoredRef.current = false; }}>Discard</button></div>}
        <div className="sc2-prev">
          {media ? (media.type.startsWith("video/") ? <video src={media.data} muted playsInline loop autoPlay aria-label="Story video preview" /> : <img src={media.data} alt="Story preview" />)
            : <button className="sc2-add" onClick={() => fileRef.current?.click()}>{I.image}<span>Add a photo or video</span></button>}
          {!media && <div className="sc2-camera-actions" role="group" aria-label="Capture a story">
            <button type="button" className="sc2-camera" onClick={() => cameraPhotoRef.current?.click()}>Take photo</button>
            <button type="button" className="sc2-camera" onClick={() => cameraVideoRef.current?.click()}>Record video</button>
          </div>}
          {media && <button className="sc2-change" onClick={() => fileRef.current?.click()}>Change</button>}
          {media?.type?.startsWith("image/") && <button type="button" className="sc2-edit-image" onClick={() => setEditing(media.data)}>Edit photo</button>}
          {text.trim() && <p className="sc2-overlay">{text.trim()}</p>}
          {track && <span className="sc2-mchip">{I.musicChip}{chip(track)}</span>}
          {prompt && <PromptSticker prompt={prompt} onRemove={() => { resetPublishKey(); setPrompt(null); createdRef.current = null; }} />}
          <input ref={fileRef} type="file" accept="image/*,video/*" hidden data-testid="story-file" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={cameraPhotoRef} type="file" accept="image/*" capture="environment" hidden data-testid="story-camera-photo" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={cameraVideoRef} type="file" accept="video/*" capture="environment" hidden data-testid="story-camera-video" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        <div role="toolbar" aria-label="Story tools" className="sc2-tools">
          <button aria-pressed={tool === "text"} onClick={() => setTool(tool === "text" ? "" : "text")}>{I.text}Text</button>
          <button aria-pressed={tool === "music"} onClick={() => setTool(tool === "music" ? "" : "music")}>{I.music}Music</button>
          <button aria-pressed={tool === "sticker"} className={prompt ? "sticker-on" : ""} onClick={toggleSticker}>{I.sticker}Sticker</button>
          <button aria-disabled="true" className="off" onClick={() => soon("Mentions")}>{I.mention}Mention</button>
          <button aria-disabled="true" className="off" onClick={() => soon("Links")}>{I.link}Link</button>
        </div>
        {tool === "text" && <label className="sc2-text"><span>Story text</span>
          <textarea ref={textRef} rows={3} maxLength={1000} value={text} onChange={(e) => { resetPublishKey(); setText(e.target.value); }} placeholder="Say something about this moment" /></label>}
        {tool === "sticker" && <section className="sc2-stk" aria-label="Stickers">
          <h2>Join the Vibe</h2><p>Add a prompt so people can answer it with their own story.</p>
          {prompt && <button type="button" className="opt" aria-pressed="true" onClick={() => { resetPublishKey(); setPrompt(null); createdRef.current = null; }}><span className="t"><b>{prompt.text}</b><small>Attached · tap to remove</small></span></button>}
          {stk.status === "loading" && <p role="status">Loading prompts…</p>}
          {stk.status === "ready" && !stk.items.length && <p>No trending prompts right now.</p>}
          {stk.status === "ready" && stk.items.filter((p) => String(p.id) !== String(prompt?.id)).map((p) => <button key={p.id} type="button" className="opt" aria-pressed="false" onClick={() => { resetPublishKey(); setPrompt(p); createdRef.current = null; setTool(""); }}><span className="t"><b>{p.text}</b><small>{p.participant_count !== undefined ? `${p.participant_count} joined` : "Trending"}</small></span></button>)}
          {stk.status === "unavailable" && <p role="status">Join the Vibe isn't available yet.</p>}
          {stk.status === "network" && <p role="alert">Couldn't load prompts. <button type="button" className="sc2-more" onClick={loadStickers}>Retry</button></p>}
          {onStartPrompt && <button type="button" className="opt" onClick={() => { const r = persist(); if (!r.ok) { fail("Couldn't save this draft on this device. Keep the editor open and try again."); return; } doneRef.current = true; onSaved?.({ ...r, silent: true }); onStartPrompt(); }}><span className="t"><b>Start a prompt</b><small>Your story is kept as a draft while you write it</small></span></button>}
        </section>}
        {tool === "music" && <section className="sc2-music" aria-label="Story Music">
          <div className="sc2-mh"><h2>Story Music</h2><span className="sc2-badge">Licensed music</span></div>
          <p className="sc2-sub">Music by Kevin MacLeod (incompetech.com) · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Story playback credits the selected excerpt.</p>
          {music.state.error&&<p className="sc2-note err" role="alert">{music.state.error}</p>}
          {track&&!track.music_ref&&<p className="sc2-sub">Saved song label only. Choose a licensed recording to add audio.</p>}
          <div className="sc2-tracks">
            {LICENSED_STORY_TRACKS.map((t) => { const on = track?.id === t.id; return (
              <div key={t.id} className="sc2-tr">
                <button className={`sc2-play${on ? " on" : ""}`} aria-label={`${music.state.status==='playing'&&music.state.track?.id===t.id?'Pause':'Play'} ${t.title}`} onClick={()=>music.preview(t).catch(()=>{})}>{music.state.status==='playing'&&music.state.track?.id===t.id?<span aria-hidden="true">Ⅱ</span>:I.play}</button>
                <button className="sc2-tt" aria-pressed={on} onClick={() => { resetPublishKey(); setTrack(on ? null : t); }}><b>{t.title}</b><span>{sub(t)}</span></button>
                <span className={on ? "st on" : "st"}>{on ? "Added" : "Add"}</span>
              </div>); })}
          </div>
          <button className="sc2-more" onClick={() => setPicker(true)}>Find more songs</button>
        </section>}
        <div className="sc2-aud" role="group" aria-label="Share with"><span>Share with</span>
          {STORY_AUDIENCES.map((a) => <button key={a} aria-pressed={audience === a} onClick={() => { resetPublishKey(); setAudience(a); setAudienceList(null); }}>{a}</button>)}
          <button ref={audienceButtonRef} type="button" aria-pressed={audience === "Named list"} onClick={() => setAudienceManagerOpen(true)}>{audience === "Named list" && audienceList ? `${audienceList.emoji || "👥"} ${audienceList.name}` : "Choose private list"}</button>
        </div>
        <div className="sc2-audience-summary" role="status" aria-live="polite">
          {audience === "Named list"
            ? audienceList ? <><strong>Private audience · {audienceList.emoji} {audienceList.name}</strong><span>{audienceList.memberCount} selected HOWDI accounts can view. They cannot see other members.</span></> : <><strong>Private audience not selected</strong><span>Choose a saved list to continue. This Story will not switch to public.</span></>
            : <><strong>Audience: {audience}</strong><span>{audience === "Only me" ? "Only you can view this Story." : audience === "Close friends" ? "Only your saved Close friends can view this Story." : audience === "Friends" ? "Only mutual follows can view this Story." : "This Story can be viewed by everyone."}</span></>}
        </div>
        {note && <p className={`sc2-note ${note.kind}`} role={note.kind === "err" ? "alert" : "status"}>{note.t}</p>}
        {busy && <div className="sc2-upload" role="status" aria-live="polite"><progress aria-label="Story upload and publishing in progress" /><span>Uploading and publishing securely…</span></div>}
        {failed
          ? <div className="sc2-fail" role="group" aria-label="Story not shared"><button type="button" className="pri" disabled={busy} onClick={share}>{PI.refresh}{busy ? "Trying…" : "Try again"}</button><button type="button" className="sec" disabled={busy} onClick={saveNow}>Save draft</button></div>
          : <><button className="sc2-save-draft" type="button" disabled={busy || !hasContent} onClick={saveNow}>Save draft</button><button className="sc2-cta" disabled={busy || !canShare} onClick={share}>{busy ? "Sharing…" : "Share story"}</button></>}
      </main>
      {editing && <HowdiImageAdapter source={editing} aspectRatio="9:16" scope={sessionScope} onCancel={()=>setEditing(null)} onError={fail} onUse={m=>{if(!sessionScope.isCurrent())return;resetPublishKey();setMedia({data:m.data,type:m.type});setNote(null);setEditing(null)}}/>}
      <>{picker&&<LicensedPicker scope={sessionScope} selected={track?.music_ref||''} onClose={()=>setPicker(false)} onUse={t=>{music.stop();resetPublishKey();setTrack(t);setNote(null)}}/>}</>
      {audienceManagerOpen && <StoryAudienceManager api={api} sessionScope={sessionScope} selectedCode={audienceList?.code || ""} registerBack={registerAudienceBack} onClose={() => { setAudienceManagerOpen(false); setTimeout(() => audienceButtonRef.current?.focus(), 0); }} onArchive={(item) => {
        if (audienceList?.code !== item.code) return;
        resetPublishKey(); setAudience("Named list"); setAudienceList(null);
        fail("The selected private audience was removed. Choose another saved list before sharing; this Story will not be made public.");
      }} onSelect={(item) => {
        if (!sessionScope.isCurrent()) return;
        resetPublishKey(); setAudience("Named list"); setAudienceList({ code: item.code, name: item.name, emoji: item.emoji || "", memberCount: Number(item.memberCount || 0), version: Number(item.version || 0) });
        setAudienceManagerOpen(false); setNote(null); setTimeout(() => audienceButtonRef.current?.focus(), 0);
      }} />}
    </div>
  );
}

export default withCustomerScope(StoryCreateV2);
