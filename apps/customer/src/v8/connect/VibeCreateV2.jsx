// HOWDI Connect — New Vibe, Zen v2 C06 (founder-approved ZEN-V2-GALLERY-20261012, Design canvas project/C06-Connect-Vibe-Create.dc.html)
// with the Amendment Review result states R01 "Vibe upload" (upload stopped → draft kept) and R02 "Posted" (AMENDMENT-REVIEW-20261012).
//
// Real API only:  POST /api/v1/vibes/media/upload {kind, file:{name,type,size,dataUrl}} (XHR, so the % is the real upload progress)
//                 POST /api/v1/vibes {vibeType, caption, tags[], allowRemix, allowDownload, media[]} → POST /api/v1/vibes/:id/publish
//                 POST /api/v1/vibes/:id/share {channel}
// Field mapping:  Topic and Place → Vibe tags (normalised by the server, discoverable). Caption → caption. Allow remix / downloads → permissions.
// Not wired because no backend exists (never faked — each is shown as unavailable or not drawn, see CODEX-API-CONTRACT §G3):
//   People tags (C06-T1), Auto subtitles (C06-S1), Edit / Music steps (C06-M1), R01 "Upload on Wi-Fi later" (client background upload),
//   R02 Edit caption (C06-E1), Undo post (C06-U1), Boost this post (Boost is a commercial flow on HOLD).
// Draft: when an upload stops, the draft (media + fields) is kept in this browser's IndexedDB and restored the next time New Vibe opens.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useZenPageTop } from "./zenPage.js";
import "./vibe-create-v2.css";
import { draftOwnerOf } from "./prompts.js";
import { contentShareUrl } from "./contentLinks.mjs";
import HowdiImageStudio from "../../components/HowdiImageStudio.jsx";
import { vibeImageForUpload } from "./vibeImageEdit.mjs";

const I = {
  close: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>,
  back: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>,
  rec: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>,
  up: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/></svg>,
  cloudOff: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M8.5 6.2A6 6 0 0 1 17.7 10H18a4 4 0 0 1 2.3 7.3"/><path d="M17 19H7a5 5 0 0 1-1.6-9.7"/></svg>,
  shield: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1F5AF6" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/></svg>,
  tick: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>,
  people: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2A4.5 4.5 0 0 1 21 19"/></svg>,
  share: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/></svg>,
  chev: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8793AB" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>,
};
const STEPS = ["Record", "Edit", "Music", "Tags", "Post"];
const MAX_REC_S = 15;
const AUD = { public: "Everyone", followers: "Followers", private: "Only you" };
const AUD_NOTE = { public: "Everyone on HOWDI can see it.", followers: "Only your Followers see it.", private: "Only you can see it." };

// ---- draft store (IndexedDB; every access guarded — private windows can refuse it)
const DB = "howdi-vibe-drafts", ST = "drafts";
const idb = () => new Promise((res, rej) => { try { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } });
// Drafts are owned by the verified account id; with no id there is no draft key and every read, write and delete is skipped (fail closed).
const draftKeyOf = (owner) => (owner ? `draft:v2:${owner}` : null);
async function draftGet(k) { try { const db = await idb(); return await new Promise((res) => { const q = db.transaction(ST).objectStore(ST).get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch { return null; } }
async function draftPut(k, v) { try { const db = await idb(); await new Promise((res) => { const t = db.transaction(ST, "readwrite"); t.objectStore(ST).put(v, k); t.oncomplete = res; t.onerror = res; }); return true; } catch { return false; } }
async function draftDel(k) { try { const db = await idb(); await new Promise((res) => { const t = db.transaction(ST, "readwrite"); t.objectStore(ST).delete(k); t.oncomplete = res; t.onerror = res; }); } catch { /* nothing kept */ } }
const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || "")); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });

export default function VibeCreateV2({ apiBase = "", getAuthHeaders = () => ({}), user, onClose, onPublished, onRequireLogin, remixOf = null }) {
  const [source, setSource] = useState("upload");
  const [media, setMedia] = useState(null); // {name,type,size,dataUrl}
  const [people] = useState("");
  const [topic, setTopic] = useState("");
  const [place, setPlace] = useState("");
  const [caption, setCaption] = useState(remixOf ? `Remix of @${remixOf.username} — ` : "");
  const [remix, setRemix] = useState(true);
  const [download, setDownload] = useState(false);
  const [stage, setStage] = useState("form"); // form | failed | posted
  const [pct, setPct] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [toast, setToast] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [shareError, setShareError] = useState("");
  const [posted, setPosted] = useState(null);
  const [kept, setKept] = useState(false);
  const fileRef = useRef(null);
  const owner = draftOwnerOf(user); const key = draftKeyOf(owner);
  const ownerRef = useRef(owner); ownerRef.current = owner;
  const [editing, setEditing] = useState(null);
  useEffect(() => { setEditing(null); }, [owner]);

  useEffect(() => { let live = true; if (!key) return undefined; draftGet(key).then((d) => { if (!live || !d || d.owner !== owner) return;
    setMedia(d.media || null); setTopic(d.topic || ""); setPlace(d.place || ""); setCaption(d.caption || ""); setRemix(d.remix !== false); setDownload(Boolean(d.download)); setSource(d.source || "upload"); });
    return () => { live = false; }; }, [key]);
  useEffect(() => { setToast(""); }, [stage]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(""), 2600); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { const k = (e) => { if (e.key === "Escape" && !busy) onClose?.(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose, busy]);

  const top = useZenPageTop(stage !== "form");

  // ---- choose / record
  const pick = async (f) => {
    if (!f) return; setErr("");
    if (!/^(image\/(jpeg|png|webp)|video\/(mp4|webm|quicktime))$/.test(f.type)) { setErr("Choose a JPG, PNG, WEBP photo or an MP4, WEBM, MOV video."); return; }
    if (f.size > 8 * 1024 * 1024) { setErr("This file is over 8 MB. Choose a shorter video or a smaller photo."); return; }
    setMedia({ name: f.name, type: f.type, size: f.size, dataUrl: await toDataUrl(f) });
  };
  const [cam, setCam] = useState(null); const [recOn, setRecOn] = useState(false); const [recS, setRecS] = useState(0);
  const recRef = useRef(null); const camRef = useRef(null); const chunks = useRef([]);
  const stopCam = useCallback(() => { try { cam?.getTracks().forEach((t) => t.stop()); } catch { /* already stopped */ } setCam(null); }, [cam]);
  useEffect(() => () => { try { cam?.getTracks().forEach((t) => t.stop()); } catch { /* */ } }, [cam]);
  useEffect(() => { if (camRef.current && cam) camRef.current.srcObject = cam; }, [cam]);
  const openCam = async () => {
    setErr("");
    try { setCam(await navigator.mediaDevices.getUserMedia({ video: { width: 720, height: 1280, facingMode: "user" }, audio: true })); }
    catch { setErr("Camera or microphone permission was not given. You can upload a video instead."); setSource("upload"); }
  };
  useEffect(() => { if (source === "record" && !media && !cam) openCam(); if (source !== "record" && cam) stopCam(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [source]);
  const startRec = () => {
    if (!cam) return; chunks.current = [];
    const type = ["video/webm;codecs=vp8,opus", "video/webm"].find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || "";
    const r = new MediaRecorder(cam, { mimeType: type || undefined, videoBitsPerSecond: 1_200_000 });
    r.ondataavailable = (e) => { if (e.data?.size) chunks.current.push(e.data); };
    r.onstop = async () => { const blob = new Blob(chunks.current, { type: "video/webm" }); stopCam();
      if (blob.size > 8 * 1024 * 1024) { setErr("That recording is over 8 MB. Record a shorter clip."); return; }
      setMedia({ name: `vibe-${Date.now()}.webm`, type: "video/webm", size: blob.size, dataUrl: await toDataUrl(blob) }); };
    recRef.current = r; r.start(250); setRecOn(true); setRecS(0);
  };
  const stopRec = () => { try { recRef.current?.stop(); } catch { /* */ } setRecOn(false); };
  useEffect(() => { if (!recOn) return undefined; const t = setInterval(() => setRecS((s) => { if (s + 1 >= MAX_REC_S) { stopRec(); return MAX_REC_S; } return s + 1; }), 1000); return () => clearInterval(t); }, [recOn]);

  // ---- publish (real upload progress via XHR)
  const upload = () => new Promise((res, rej) => {
    const x = new XMLHttpRequest(); x.open("POST", `${apiBase}/api/v1/vibes/media/upload`);
    x.setRequestHeader("Content-Type", "application/json"); Object.entries(getAuthHeaders() || {}).forEach(([k, v]) => v && x.setRequestHeader(k, v));
    x.upload.onprogress = (e) => { if (e.lengthComputable) setPct(Math.min(99, Math.round((e.loaded / e.total) * 100))); };
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* */ } if (x.status >= 200 && x.status < 300 && d.media?.url) res(d.media); else rej(Object.assign(new Error(d.message || "Upload failed"), { status: x.status })); };
    x.onerror = () => rej(Object.assign(new Error("network"), { network: true })); x.ontimeout = x.onerror; x.timeout = 120000;
    x.send(JSON.stringify({ kind: "media", file: media }));
  });
  const api = async (path, body) => {
    const r = await fetch(`${apiBase}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...getAuthHeaders() }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(d.message || "Request failed"), { status: r.status }); return d;
  };
  const tags = [topic, place].map((t) => t.trim()).filter(Boolean);
  const publish = async () => {
    if (!user) { onRequireLogin?.(); return; }
    if (!media) { setErr("Add a photo or video first."); return; }
    setBusy(true); setErr(""); setPct(0);
    try {
      const up = await upload(); setPct(100);
      const vibeType = String(media.type).startsWith("image/") ? "photo" : "video";
      const v = (await api("/api/v1/vibes", { vibeType, caption: caption.trim(), visibility: "public", tags, allowRemix: remix, allowDownload: download, ...(remixOf?.id ? { remixSourceVibeId: remixOf.id } : {}),
        media: [{ type: up.type || (vibeType === "photo" ? "image" : "video"), url: up.url, mimeType: up.mimeType, fileSizeBytes: up.fileSizeBytes }] })).vibe;
      const pub = (await api(`/api/v1/vibes/${v.id}/publish`)).vibe;
      if (key) await draftDel(key); setPosted({ ...v, ...pub }); setStage("posted"); onPublished?.(pub);
    } catch (e) {
      if (e.status === 401) { onRequireLogin?.(); setBusy(false); return; }
      if (e.network || !e.status || e.status >= 500) { setKept(key ? await draftPut(key, { media, topic, place, caption, remix, download, source, owner, at: Date.now() }) : false); setStage("failed"); }
      else setErr(e.message);
    } finally { setBusy(false); }
  };
  const recordShare = (channel) => api(`/api/v1/vibes/${posted?.id}/share`, { channel }).catch(() => setToast("Vibe shared, but HOWDI couldn't record it."));
  const copyVibeLink = async (url) => {
    try {
      if (typeof navigator.clipboard?.writeText !== "function") throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(url);
      setShareError("");
      setToast("Vibe link copied");
      void recordShare("copy");
    } catch {
      setShareError("Couldn't copy automatically. Select the link below and copy it.");
      setToast("");
    }
  };
  const share = async () => {
    if (!posted) return;
    const url = contentShareUrl("vibe", posted.vibeCode, window.location.origin);
    if (!url) { setToast("This Vibe doesn't have a share code yet."); return; }
    setShareUrl(url); setShareError(""); setToast("");
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "HOWDI Vibe", text: posted.caption || "HOWDI Vibe", url });
        setToast("Vibe shared");
        void recordShare("native");
        return;
      } catch (e) {
        if (e?.name === "AbortError") return;
      }
    }
    await copyVibeLink(url);
  };

  const cur = !media ? 0 : caption.trim() ? 4 : 3; // proof: media chosen → Tags; caption written → Post
  const isImg = media && String(media.type).startsWith("image/");
  const thumb = (cls) => <span className={cls}>{media ? (isImg ? <img src={media.dataUrl} alt="" /> : <video src={media.dataUrl} muted playsInline preload="metadata" />) : null}</span>;
  const title = caption.trim() || topic.trim() || "Your Vibe";

  if (stage === "failed" || stage === "posted") return (
    <div className="vc2 page" role="region" aria-label={stage === "failed" ? "Vibe upload" : "Posted"} style={{ top }}>
      <div className="vc2-in">
        {stage === "failed" ? <>
          <div className="vc2-head"><button className="vc2-ib" aria-label="Back" onClick={() => setStage("form")}>{I.back}</button><h1>Vibe upload</h1></div>
          <section className="vc2-card vc2-r01">
            <div className="r1-top"><span className="ic">{I.cloudOff}</span><span className="g"><b>Your Vibe is saved as a draft</b><span>The network got weak, so the upload stopped. Nothing was posted and nobody can see it yet.</span></span></div>
            <div className="r1-file">{thumb("th")}<span className="g">
              <span className="r"><b>{title}</b><em>{pct}%</em></span>
              <span className="bar" role="progressbar" aria-label={`Upload stopped at ${pct} percent`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></span>
              <small>Stopped at {pct}%{kept ? " · draft kept on this device" : " · keep this page open to retry"}</small></span></div>
          </section>
          <section className="vc2-btns">
            <button className="vc2-cta" disabled={busy} onClick={publish}>{busy ? `Uploading ${pct}%` : "Retry upload"}</button>
            <button className="vc2-cta sec" onClick={() => setStage("form")}>Edit draft</button>
          </section>
          <p className="vc2-note">{I.shield}<span>Your draft stays private until you choose to post. No data was lost.</span></p>
        </> : <>
          <div className="vc2-head"><button className="vc2-ib" aria-label="Back" onClick={onClose}>{I.back}</button><h1>Posted</h1></div>
          <section className="vc2-card vc2-r02">
            <span className="pv">{thumb("th")}<i>{I.tick}</i></span>
            <span className="g"><b>Your Vibe is live</b><span className="cap">{title}</span>
              <span className="meta"><span className="aud">{I.people}{AUD[posted?.visibility] || "Everyone"}</span><small>{new Date(posted?.published_at || Date.now()).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }).toLowerCase()}</small></span></span>
          </section>
          <div className="vc2-card vc2-list">
            <button onClick={share}><span className="ic">{I.share}</span><b>Share</b>{I.chev}</button>
          </div>
          {shareError && <section className="vc2-card vc2-share">
            <p className="vc2-err" role="alert">{shareError}</p>
            <label htmlFor="vibe-share-link">Share link</label>
            <textarea id="vibe-share-link" rows={2} readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="vc2-cta sec" onClick={() => copyVibeLink(shareUrl)}>Copy link</button>
          </section>}
          <section className="vc2-btns"><button className="vc2-cta" onClick={onClose}>Back to Connect</button></section>
          <p className="vc2-note">{I.shield}<span>{AUD_NOTE[posted?.visibility] || AUD_NOTE.public}</span></p>
        </>}
      </div>
      {toast && <div className="vc2-toast" role="status">{toast}</div>}
    </div>
  );

  // C06 is full-screen (no header, no dock in the proof) → portal to <body>, above the dock
  return createPortal(
    <div className="vc2 full" role="dialog" aria-modal="true" aria-label="New Vibe">
      <main className="vc2-in c06">
        <div className="vc2-head"><button className="vc2-ib x" aria-label="Close" disabled={busy} onClick={() => { stopCam(); onClose?.(); }}>{I.close}</button><h1>New Vibe</h1></div>
        {remixOf && <p className="vc2-remix" data-testid="remix-of">Remixing <b>@{remixOf.username}</b>{remixOf.caption ? ` · ${String(remixOf.caption).slice(0, 80)}` : ""}</p>}

        <div className="vc2-seg" role="radiogroup" aria-label="Source">
          <button role="radio" aria-checked={source === "record"} className={source === "record" ? "on" : ""} onClick={() => { setSource("record"); }}>{I.rec}Record</button>
          <button role="radio" aria-checked={source === "upload"} className={source === "upload" ? "on" : ""} onClick={() => { setSource("upload"); if (!media) fileRef.current?.click(); }}>{I.up}Upload</button>
        </div>
        <input ref={fileRef} type="file" hidden accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} data-testid="vibe-file" />

        <ol className="vc2-steps" aria-label="Steps">
          {STEPS.map((s, i) => <li key={s} aria-current={i === cur ? "step" : undefined} className={i === cur ? "cur" : i < cur ? "done" : "next"}>
            {s === "Edit" && isImg
              ? <button type="button" className="vc2-step-action" aria-label="Edit photo" onClick={() => setEditing({ owner, source: media.dataUrl })}>{s}</button>
              : s}
          </li>)}
        </ol>

        {source === "record" && !media && <section className="vc2-card vc2-cam">
          {cam ? <video ref={camRef} autoPlay muted playsInline /> : <span className="ph">Waiting for the camera…</span>}
          <div className="cam-bar">
            <span className="t" aria-live="polite">{recOn ? `● ${recS}s / ${MAX_REC_S}s` : `Up to ${MAX_REC_S} seconds`}</span>
            <button className={`recbtn${recOn ? " on" : ""}`} disabled={!cam} aria-label={recOn ? "Stop recording" : "Start recording"} onClick={recOn ? stopRec : startRec}><span /></button>
          </div>
        </section>}
        {media && <section className="vc2-card vc2-media">{thumb("th")}<span className="g"><b>{media.name}</b><small>{isImg ? "Photo" : "Video"} · {media.size < 1048576 ? `${Math.max(1, Math.round(media.size / 1024))} KB` : `${(media.size / 1048576).toFixed(1)} MB`}</small></span>
          <button className="lnk" onClick={() => { setMedia(null); if (source === "upload") fileRef.current?.click(); else openCam(); }}>Change</button></section>}


        <section className="vc2-sec">
          <h2>Tags</h2>
          <div className="vc2-card vc2-rows">
            <label className="row dis" title="Tagging people needs a backend route (C06-T1)"><span>People</span><input value={people} disabled placeholder="Not available yet" aria-describedby="vc2-people-note" /></label>
            <label className="row"><span>Topic</span><input value={topic} onChange={(e) => setTopic(e.target.value.slice(0, 60))} placeholder="Crochet basics" /></label>
            <label className="row"><span>Place</span><input value={place} onChange={(e) => setPlace(e.target.value.slice(0, 60))} placeholder="Hanamkonda" /></label>
          </div>
          <span id="vc2-people-note" hidden>Tagging people is not available yet.</span>
        </section>

        <div className="vc2-card vc2-pad">
          <label className="cap"><span>Caption</span><input value={caption} onChange={(e) => setCaption(e.target.value.slice(0, 2200))} placeholder="Say something about your Vibe" /></label>
          <div className="sw"><span className="g"><b>Auto subtitles</b><small>Instead of a typed caption</small></span>
            <button role="switch" aria-checked="false" aria-disabled="true" aria-label="Auto subtitles" className="tg dis" onClick={() => setToast("Auto subtitles aren't available yet")}><span /></button></div>
        </div>

        <div className="vc2-card vc2-pad">
          <div className="sw bd"><span className="g"><b>Allow remix</b><small>Others can build on your Vibe</small></span>
            <button role="switch" aria-checked={remix} aria-label="Allow remix" className={`tg${remix ? " on" : ""}`} onClick={() => setRemix((v) => !v)}><span /></button></div>
          <div className="sw"><span className="g"><b>Allow downloads</b><small>You decide, always</small></span>
            <button role="switch" aria-checked={download} aria-label="Allow downloads" className={`tg${download ? " on" : ""}`} onClick={() => setDownload((v) => !v)}><span /></button></div>
        </div>

        {err && <p className="vc2-err" role="alert">{err}</p>}
        <button className="vc2-cta" disabled={busy || !media} onClick={publish}>{busy ? (pct < 100 ? `Uploading ${pct}%` : "Publishing…") : "Publish Vibe"}</button>
      </main>
      {editing && <HowdiImageStudio
        source={editing.source}
        aspectRatio="free"
        maxDimension={1280}
        watermark={{ enabled: false }}
        isCurrent={() => ownerRef.current === editing.owner}
        onCancel={() => setEditing(null)}
        onConfirm={(result) => {
          if (ownerRef.current !== editing.owner) return;
          setMedia(vibeImageForUpload(result));
          setEditing(null);
        }}
      />}
      {toast && <div className="vc2-toast" role="status">{toast}</div>}
    </div>, document.body);
}
