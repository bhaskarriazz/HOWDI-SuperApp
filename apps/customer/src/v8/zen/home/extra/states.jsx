// A4 states — Connect results as Zen screens: R01 Vibe upload (stopped → draft kept) · R02 Posted (approved Zen V2 amendments, built from the frames).
// Reached from the Connect composer via ctx.openZen("home","R01",{pct, title}) / ctx.openZen("home","R02",{vibe}) — see the report's REQUESTED SHARED EDITS.
// Real: the draft is the composer's own IndexedDB draft (howdi-vibe-drafts / drafts / draft:v2:<account>); Retry upload runs the same real calls
// (POST /api/v1/vibes/media/upload → POST /api/v1/vibes → POST /:id/publish); Share uses POST /:id/share + the device share sheet.
// No backend exists for: background "upload on Wi-Fi later", caption edit, undo post — each is shown inactive with the plain reason.
import { useEffect, useRef, useState } from "react";
import { ZI, ZBtn, ZCard, ZToggle, ZNote } from "../../ZenKit.jsx";
import { ZrPage, ZrTop, ZrHelp, ZrGetHelp, ZrEmpty, ZrSignIn, ZrPrev, ZG, useOnline, ZrOffline, fmtClock } from "../../zr/zrKit.jsx";
import { lsGet, lsSet } from "../homeShared.jsx";
import { draftOwnerOf } from "../../../connect/prompts.js";

// ---- the composer's draft store (same DB, store and key; every access guarded) ----
const DB = "howdi-vibe-drafts", ST = "drafts";
const idb = () => new Promise((res, rej) => { try { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } });
// Q-010-R2 N3: the same owner-scoped key as the composer (VibeCreateV2 draftKeyOf). It replaces draft:<handle|id|"me">, which
// fell back to a key shared by everyone on the device and never matched what the composer writes. No account → no key → no read.
const draftKey = (u) => { const o = draftOwnerOf(u); return o ? `draft:v2:${o}` : null; };
async function draftGet(k) { try { const db = await idb(); return await new Promise((res) => { const q = db.transaction(ST).objectStore(ST).get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch { return null; } }
async function draftDel(k) { try { const db = await idb(); await new Promise((res) => { const t = db.transaction(ST, "readwrite"); t.objectStore(ST).delete(k); t.oncomplete = res; t.onerror = res; }); } catch { /* nothing kept */ } }
const WIFI_KEY = "howdi.zen.vibe.wifiLater";
// review / test deep link: #zenmod=home&zen=R01?pct=62 (the module router passes no params for hash entries)
const hashQ = (id) => { try { const m = new RegExp(`zen=${id}\\?([^#]*)$`).exec(window.location.hash || ""); return m ? Object.fromEntries(new URLSearchParams(m[1])) : {}; } catch { return {}; } };
const AUD = { public: "Everyone", followers: "Followers", private: "Only you" };
const AUD_NOTE = { public: "Everyone on HOWDI can see it. Change who sees it anytime.", followers: "Only your Followers see it. Change who sees it anytime.", private: "Only you can see it. Change who sees it anytime." };
const Thumb = ({ media, label = "Vibe" }) => <span className="zr-thumb" aria-hidden="true">{media?.dataUrl ? (String(media.type).startsWith("image/") ? <img src={media.dataUrl} alt="" /> : <video src={media.dataUrl} muted playsInline preload="metadata" />) : media?.url ? <img src={media.url} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} /> : `[Photo — ${label}]`}</span>;

// ---- R01 · Vibe upload ---------------------------------------------------------------------------------------------------------------------
export function R01({ go, replace, back, ctx, params, say }) {
  const online = useOnline(); const key = draftKey(ctx.user);
  const [draft, setDraft] = useState(undefined); // undefined = loading, null = none
  const [pct, setPct] = useState(() => { const p = params.pct ?? hashQ("R01").pct; return Number.isFinite(Number(p)) ? Math.max(0, Math.min(100, Number(p))) : 0; });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [wifi, setWifi] = useState(() => lsGet(WIFI_KEY, false));
  const live = useRef(true); useEffect(() => () => { live.current = false; }, []);
  useEffect(() => { let on = true; if (!key) { setDraft(null); return () => { on = false; }; } const owner = draftOwnerOf(ctx.user); draftGet(key).then((d) => on && setDraft(d && d.owner === owner ? d : null)); return () => { on = false; }; }, [key]);
  const title = draft?.caption?.trim() || draft?.topic?.trim() || params.title || "Your Vibe";
  const retry = async () => {
    if (!ctx.user) { ctx.requireLogin?.(); return; } if (!draft?.media || busy) return;
    setBusy(true); setErr(""); setPct(0);
    try {
      const up = await new Promise((res, rej) => {
        const x = new XMLHttpRequest(); x.open("POST", `${ctx.apiBase}/api/v1/vibes/media/upload`); x.setRequestHeader("Content-Type", "application/json");
        Object.entries(ctx.headers() || {}).forEach(([k, v]) => v && x.setRequestHeader(k, v));
        x.upload.onprogress = (e) => { if (e.lengthComputable && live.current) setPct(Math.min(99, Math.round((e.loaded / e.total) * 100))); };
        x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* */ } if (x.status >= 200 && x.status < 300 && d.media?.url) res(d.media); else rej(Object.assign(new Error(d.message || "Upload failed"), { status: x.status })); };
        x.onerror = () => rej(Object.assign(new Error("The network dropped again."), { network: true })); x.ontimeout = x.onerror; x.timeout = 120000;
        x.send(JSON.stringify({ kind: "media", file: draft.media }));
      });
      const vibeType = String(draft.media.type).startsWith("image/") ? "photo" : "video"; const tags = [draft.topic, draft.place].map((t) => String(t || "").trim()).filter(Boolean);
      const v = (await ctx.api("/api/v1/vibes", { method: "POST", body: { vibeType, caption: String(draft.caption || "").trim(), visibility: "public", tags, allowRemix: draft.remix !== false, allowDownload: Boolean(draft.download), media: [{ type: up.type || (vibeType === "photo" ? "image" : "video"), url: up.url, mimeType: up.mimeType, fileSizeBytes: up.fileSizeBytes }] } })).vibe;
      const pub = (await ctx.api(`/api/v1/vibes/${v.id}/publish`, { method: "POST" })).vibe;
      if (key) await draftDel(key); if (live.current) replace("R02", { vibe: { ...v, ...pub }, media: draft.media });
    } catch (e) { if (e?.status === 401) ctx.requireLogin?.(); else if (live.current) setErr(e?.network || !e?.status ? "The network dropped again. Your draft is still here." : e.message || "Couldn't post this time."); }
    finally { if (live.current) setBusy(false); }
  };
  const edit = () => { window.dispatchEvent(new CustomEvent("howdi:vibe-create")); ctx.openArea?.("connect", "home"); }; // the composer restores this draft itself
  return (
    <ZrPage id="R01" title="Vibe upload" onBack={back}>
      {!online && <ZrOffline />}
      {!ctx.user ? <ZrSignIn ctx={ctx} what="your draft" /> : draft === undefined ? <ZCard className="zr-card" aria-busy="true"><div className="zr-skel" style={{ width: "60%" }} /></ZCard> : !draft ? <ZrEmpty icon={ZG.cloudOff} title="No draft on this phone" action="Back to Connect" onAction={() => ctx.openArea?.("connect", "home")}>When an upload stops, your Vibe is kept here as a draft until you post it.</ZrEmpty> : <>
        <ZCard className="zr-card">
          <ZrTop icon={ZG.cloudOff} title="Your Vibe is saved as a draft"><p>The network got weak, so the upload stopped. Nothing was posted and nobody can see it yet.</p></ZrTop>
          <div className="zr-sep"><div className="zr-file"><Thumb media={draft.media} /><div className="zr-prog pct"><div className="row"><b>{title}</b><em>{pct}%</em></div><div className="zr-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Upload stopped at ${pct} percent`}><i style={{ width: `${pct}%` }} /></div><small>{busy ? `Uploading ${pct}%` : `Stopped at ${pct}% · draft kept on this phone`}</small></div></div></div>
        </ZCard>
        <div className="zk-card zk-list zr-list"><div className="zr-link-row"><span className="zk-rt"><b>Upload on Wi-Fi later</b><small>Posts by itself when you're on Wi-Fi · <ZrPrev sm>Not available yet</ZrPrev></small></span><ZToggle on={wifi} label="Upload on Wi-Fi later" onChange={(v) => { setWifi(v); lsSet(WIFI_KEY, v); if (v) say("Background upload isn't connected yet — tap Retry upload when you're on Wi-Fi."); }} /></div></div>
        {err && <ZNote kind="err">{err}</ZNote>}
        <div className="zr-actions"><ZBtn disabled={busy || !online} onClick={retry}>{busy ? `Uploading ${pct}%` : "Retry upload"}</ZBtn><ZBtn kind="sec" disabled={busy} onClick={edit}>Edit draft</ZBtn></div>
        <ZrHelp shield>Your draft stays private until you choose to post. No data was lost. <ZrGetHelp ctx={ctx} /></ZrHelp>
      </>}
    </ZrPage>
  );
}

// ---- R02 · Posted --------------------------------------------------------------------------------------------------------------------------
export function R02({ back, ctx, params, say }) {
  const online = useOnline();
  const [mine, setMine] = useState(params.vibe ? { v: params.vibe } : undefined); // no params (deep link / reload): the person's newest published Vibe, from the server
  useEffect(() => { if (params.vibe || !ctx.user) { if (!ctx.user) setMine({ v: null }); return undefined; } let on = true;
    ctx.api("/api/v1/vibes/mine").then((d) => on && setMine({ v: (d?.items || []).find((x) => x.published_at || String(x.status || "").toLowerCase() === "published") || null })).catch((e) => on && setMine({ v: null, err: e?.message || "" }));
    return () => { on = false; }; }, [ctx, ctx.user, params.vibe]);
  const v = mine?.v || null; const media = params.media || v?.media?.[0] || null;
  const title = String(v?.caption || "").trim() || "Your Vibe"; const aud = AUD[v?.visibility] || "Everyone";
  const share = async () => {
    if (!v) return; const url = `${window.location.origin}${window.location.pathname}#vibe-${v.id}`;
    ctx.api(`/api/v1/vibes/${v.id}/share`, { method: "POST", body: { channel: navigator.share ? "native" : "copy" } }).catch(() => {});
    if (navigator.share) { navigator.share({ title: "HOWDI Vibe", text: v.caption || "HOWDI Vibe", url }).catch(() => {}); return; }
    try { await navigator.clipboard.writeText(url); say("Vibe link copied"); } catch { say(url); }
  };
  return (
    <ZrPage id="R02" title="Posted" onBack={back}>
      {!online && <ZrOffline />}
      {mine === undefined ? <ZCard className="zr-card" aria-busy="true"><div className="zr-skel" style={{ width: "60%" }} /></ZCard> : !v ? <ZrEmpty icon={ZI.check} title="No new post here" action="Back to Connect" onAction={() => ctx.openArea?.("connect", "home")}>This screen shows a Vibe right after you post it.</ZrEmpty> : <>
        <ZCard className="zr-card"><div className="zr-file"><span style={{ position: "relative", flex: "none" }}><Thumb media={media} /><span className="zr-ic" style={{ position: "absolute", right: -6, bottom: -6, width: 22, height: 22, background: "var(--z-cobalt)", color: "#fff" }} aria-hidden="true"><span style={{ display: "grid", transform: "scale(.6)" }}>{ZI.check}</span></span></span>
          <div className="zr-tx"><h2>Your Vibe is live</h2><p className="zr-ink">{title}</p><div className="zr-pills" style={{ marginTop: 8 }}><span className="zk-pill" style={{ padding: "5px 10px", fontSize: 12, gap: 6 }}>{ZI.users} {aud}</span><small style={{ color: "var(--z-muted)", fontSize: 12.5 }}>{fmtClock(v.published_at || v.created_at) || ""}</small></div></div></div></ZCard>
        <div className="zk-card zk-list zr-list">
          <button type="button" className="zr-link-row" onClick={share}><span className="zk-ric tile">{ZI.share}</span><span className="zk-rt"><b>Share</b></span><span className="zk-rch">{ZI.chev}</span></button>
          <button type="button" className="zr-link-row off" aria-disabled="true" onClick={() => say("Editing a caption after posting isn't available yet.")}><span className="zk-ric tile">{ZI.edit}</span><span className="zk-rt"><b>Edit caption</b><small>Not available yet</small></span><span className="zk-rch">{ZI.chev}</span></button>
          <button type="button" className="zr-link-row off" aria-disabled="true" onClick={() => say("Undo isn't available yet. You can report or hide a post from the Vibe itself.")}><span className="zk-ric tile">{ZG.undo}</span><span className="zk-rt"><b>Undo post</b><small>Not available yet</small></span><span className="zk-rch">{ZI.chev}</span></button>
        </div>
        <div className="zr-actions"><ZBtn onClick={() => ctx.openArea?.("connect", "home")}>Back to Connect</ZBtn><ZBtn kind="sec" onClick={() => ctx.openZen?.("spark", "B01", { vibeId: v.id })}>Boost this post</ZBtn></div>
        <ZrHelp shield>{AUD_NOTE[v.visibility] || AUD_NOTE.public} <ZrGetHelp ctx={ctx} /></ZrHelp>
      </>}
    </ZrPage>
  );
}

export const SCREENS = { R01, R02 };
