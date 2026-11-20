// HOWDI Connect — Zen v2 C07 Live (project/C07-Connect-Live.dc.html, founder-approved) over the existing HOWDI realtime
// engine in App.jsx (WebRTC host → viewer peers, signalling via /api/connect/realtime/:id/{signal,signals}, state poll 1.8 s).
// Nothing is simulated: the video area shows the real local / remote MediaStream, or says plainly that it is connecting,
// not live yet or ended.
//
// Approved (C07, viewer): host avatar + "Name · Title", "Profession · Area", Close; lifecycle / Members only / N watching;
// last chat lines; React · Raise hand · Tip · HPay · Share.
//   React      → POST /api/connect/realtime/:id/reaction (❤️)
//   Raise hand → POST /api/connect/live/:id/guest-request (the LIVE "hand"; host approves → GUEST)
//   Tip · HPay → on hold (HPay HOLD) — no tip or payment request is made
//   Share      → POST /api/connect/live/:id/share + native share / copy link (App's shareConnectSpace)
// ZEN V2 CONSISTENT — NEW PROPOSAL / FOUNDER VISUAL APPROVAL PENDING (no approved screen exists; built from C07 + C13):
//   "No one is live" + Go live setup, host lobby (camera check), host controls Mic · Camera · Requests · End, guest-request sheet.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useZenPageTop } from "./zenPage.js";
import { liveStatusLabel, liveShareMessage } from "./liveV2Contracts.mjs";
import "./live-v2.css";

const sv = (d, o = {}) => <svg width={o.s || 20} height={o.s || 20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={o.w || 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const I = {
  x: sv(<path d="M6 6l12 12M18 6L6 18" />, { s: 22, w: 1.9 }),
  lock: sv(<><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>, { s: 12, w: 2.2 }),
  eye: sv(<><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z" /><circle cx="12" cy="12" r="2.5" /></>, { s: 14, w: 2 }),
  react: sv(<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />),
  hand: sv(<><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11" /><path d="M11 10.5V4.5a1.5 1.5 0 0 1 3 0V11" /><path d="M14 10.5V6a1.5 1.5 0 0 1 3 0v7c0 4-2.5 7-6 7s-5-2-6.5-5l-1-2a1.5 1.5 0 0 1 2.6-1.5L8 13" /></>),
  tip: sv(<><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M3 10h18" /><path d="M16 15h2" /></>),
  share: sv(<><path d="M4 13v6h16v-6" /><path d="M12 3v12" /><path d="M8 7l4-4 4 4" /></>),
  mic: sv(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v3" /></>),
  micOff: sv(<><path d="M9 9v2a3 3 0 0 0 5.1 2.1M15 9.3V6a3 3 0 0 0-5.7-1.3" /><path d="M5 11a7 7 0 0 0 11.7 5.2M19 11a7 7 0 0 1-.6 2.8" /><path d="M12 18v3" /><path d="M3 3l18 18" /></>),
  cam: sv(<><rect x="3" y="6.5" width="12.5" height="11" rx="2.5" /><path d="M15.5 10.5l5-3v9l-5-3" /></>),
  camOff: sv(<><path d="M15.5 13.5v1.5a2.5 2.5 0 0 1-2.5 2.5H5.5A2.5 2.5 0 0 1 3 15V9a2.5 2.5 0 0 1 2.5-2.5h1" /><path d="M10 6.5h3a2.5 2.5 0 0 1 2.5 2.5v1.5l5-3v9" /><path d="M3 3l18 18" /></>),
  people: sv(<><circle cx="9" cy="8.5" r="3.2" /><path d="M3 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" /><path d="M15.5 5.2a3.2 3.2 0 0 1 0 6.4" /><path d="M17.5 14.2c2 .6 3.5 2.4 3.5 5.3" /></>),
  end: sv(<path d="M4.5 15.5c4.4-4 10.6-4 15 0l-1.8 2.2-3.2-1.6v-2.3a10 10 0 0 0-5 0v2.3l-3.2 1.6z" />),
  live: sv(<><circle cx="12" cy="12" r="2.5" /><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14" /></>),
  studio: sv(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 1.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.1h-2.6v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1-1.8-1.8.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H6.4v-2.6h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1 1.8-1.8.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5v-.1H15v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.8 1.8-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.1V14h-.1a1.7 1.7 0 0 0-1.5 1z" /></>),
  send: sv(<><path d="M4 12l16-8-5.5 16-2.3-6.2L4 12z" /><path d="M12.2 13.8L20 4" /></>),
};
const first = (s) => String(s || "").replace(/\s*\(.*\)\s*$/, "").split(/\s+/)[0] || "";
const initial = (s) => String(s || "H").trim().slice(0, 1).toUpperCase();

// The dark C07 stage between the approved shell header and the six-item dock (both kept, as on C05).
function useStageBox() {
  const top = useZenPageTop(true); const [ins, setIns] = useState({ bottom: 0, left: 0 });
  useEffect(() => { const m = () => { const d = document.querySelector(".howdi-dock-v2"); const r = d?.getBoundingClientRect();
      if (!r || !r.width) return setIns({ bottom: 0, left: 0 }); if (r.height > innerHeight / 2) setIns({ bottom: 0, left: Math.round(r.right) }); else setIns({ bottom: Math.max(0, Math.round(innerHeight - r.top)), left: 0 }); };
    m(); const t = setTimeout(m, 400); addEventListener("resize", m); return () => { clearTimeout(t); removeEventListener("resize", m); }; }, []);
  return { top, left: ins.left, "--lv2-dock": `${ins.bottom}px` };
}

// Entry when nobody is live (C01 "Live" chip / X02 "Live now" open C07 on the current live session).
export function LiveEntryV2({ rooms, loading, error, canHost, onOpen, onCreate, onClose, onRequireLogin }) {
  const box = useStageBox(); const [setup, setSetup] = useState(false); const [title, setTitle] = useState(""); const [aud, setAud] = useState("PUBLIC"); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const upcoming = (rooms || []).filter((r) => ["SCHEDULED", "CREATED"].includes(String(r.session_status || "").toUpperCase())).slice(0, 3);
  const go = async () => { if (!title.trim()) return setErr("Give your live a title."); setBusy(true); setErr(""); try { await onCreate({ name: title.trim(), privacy: aud }); } catch (e) { setErr(e.message || "Unable to go live."); } finally { setBusy(false); } };
  return createPortal(
    <div className="lv2" role="dialog" aria-label="Live" style={box}>
      <div className="lv2-in">
        <div className="lv2-head"><span className="lv2-h1">Live</span><button className="lv2-ib" aria-label="Close" onClick={onClose}>{I.x}</button></div>
        {loading ? <p className="lv2-state" role="status">Looking for live sessions…</p> : <>
          {!setup && <div className="lv2-empty">
            <span className="lv2-empty-ic">{I.live}</span>
            <p className="lv2-empty-t">No one you can watch is live right now</p>
            <p className="lv2-empty-s">When someone goes live, you'll see them here.</p>
            {upcoming.length > 0 && <ul className="lv2-up" aria-label="Coming up">{upcoming.map((r) => <li key={r.id}><button onClick={() => onOpen(r)}><b>{r.name}</b><span>{first(r.owner_name)} · {String(r.session_status).toUpperCase() === "SCHEDULED" ? "Scheduled" : "Not started"}</span></button></li>)}</ul>}
            <button className="lv2-cta" onClick={() => (canHost ? setSetup(true) : onRequireLogin?.())}>{I.live}Go live</button>
          </div>}
          {setup && <div className="lv2-setup" aria-label="Go live">
            <label className="lv2-field"><span>Title</span><input value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} placeholder="Live crochet class" /></label>
            <div className="lv2-aud" role="group" aria-label="Who can watch"><span>Who can watch</span>
              {[["PUBLIC", "Everyone"], ["PRIVATE", "Members only"]].map(([k, l]) => <button key={k} aria-pressed={aud === k} onClick={() => setAud(k)}>{l}</button>)}</div>
            <p className="lv2-hint">Your camera and microphone are checked on the next step. Nothing is broadcast until you tap Go live there.</p>
            <div className="lv2-row2"><button className="lv2-sec" onClick={() => setSetup(false)}>Back</button><button className="lv2-cta" disabled={busy} onClick={go}>{busy ? "Setting up…" : "Continue"}</button></div>
          </div>}
          {(err || error) && <p className="lv2-note err" role="alert">{err || error}</p>}
        </>}
      </div>
    </div>, document.body);
}

export default function LiveV2({ room, state, meId, lobby, error, muted, cameraOff, connection, localVideoRef, remoteVideoRef, api,
  onClose, onStart, onEnd, onToggleMute, onToggleCamera, onShare, onRespondGuest, onSendChat, onOpenStudio }) {
  const box = useStageBox();
  const isHost = Number(room?.owner_user_id) === Number(meId);
  // After the host ends, the server closes every participant row, so the next poll answers "not in this room" — that is the end.
  const goneErr = /not in this room|join this room first|has ended|room not found/i.test(String(error || ""));
  const status = goneErr ? "ENDED" : String(state?.room?.session_status || room?.session_status || "CREATED").toUpperCase();
  const [owner, setOwner] = useState(null); const [note, setNote] = useState(null); const [hand, setHand] = useState(false); const [sheet, setSheet] = useState(false); const [hasVideo, setHasVideo] = useState(false);
  const [chatDraft, setChatDraft] = useState(""); const [chatBusy, setChatBusy] = useState(false); const [chatFeedback, setChatFeedback] = useState("");
  const participants = state?.participants || [];
  const hostP = participants.find((p) => String(p.participant_role) === "HOST");
  const ownerName = room?.owner_name || hostP?.full_name || "";
  const watching = Math.max(0, participants.filter((p) => String(p.participant_role) !== "HOST").length);
  const requests = (state?.liveGuestRequests || []).filter((r) => String(r.request_status) === "PENDING");
  const chat = (state?.chat || []).slice(-3);
  const myRole = participants.find((p) => Number(p.user_id) === Number(meId))?.participant_role;
  const apiRef = useRef(api); apiRef.current = api; // the parent passes a new function each render; fetch once per host
  const ownerHandle = room?.owner_username || hostP?.public_username || "";
  useEffect(() => { if (!ownerHandle) return undefined; let live = true;
    apiRef.current(`/api/connect/public-profile/username/${encodeURIComponent(ownerHandle)}`).then((d) => live && setOwner(d.profile || null)).catch(() => {}); return () => { live = false; }; }, [ownerHandle]);
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(null), 3200); return () => clearTimeout(t); }, [note]);
  useEffect(() => { if (myRole === "GUEST") setHand(false); }, [myRole]);
  // Track whether a real video track is actually rendering (no placeholder pretends to be video).
  useEffect(() => { const el = (isHost ? localVideoRef : remoteVideoRef)?.current; if (!el) return undefined;
    const chk = () => setHasVideo(Boolean(el.srcObject && el.videoWidth > 0)); const t = setInterval(chk, 700); chk(); el.addEventListener("loadeddata", chk); el.addEventListener("resize", chk);
    return () => { clearInterval(t); el.removeEventListener("loadeddata", chk); el.removeEventListener("resize", chk); }; }, [isHost, localVideoRef, remoteVideoRef]);
  const sub = [owner?.profession_title || owner?.headline, owner?.service_area || owner?.local_city].filter(Boolean).join(" · ") || (room?.topic || "");
  const react = async () => { try { await api(`/api/connect/realtime/${room.id}/reaction`, { method: "POST", body: JSON.stringify({ emoji: "❤️" }) }); setNote({ k: "info", t: "Reaction sent" }); } catch (e) { setNote({ k: "err", t: e.message || "Unable to react." }); } };
  const raise = async () => { if (hand) return; try { await api(`/api/connect/live/${room.id}/guest-request`, { method: "POST", body: JSON.stringify({}) }); setHand(true); setNote({ k: "info", t: "Hand raised — the host can invite you on." }); } catch (e) { setNote({ k: "err", t: e.message || "Unable to raise hand." }); } };
  const share = async () => {
    try {
      const result = await onShare?.(room);
      const outcome = result?.status || result?.outcome;
      if (outcome === "cancelled") return;
      const message = liveShareMessage({ status: outcome, message: result?.message });
      if (!message && outcome === "cancelled") return;
      if (outcome !== "shared" && outcome !== "copied") {
        setNote({ k: "err", t: message || "Unable to share Live link." });
        return;
      }
      try {
        await api(`/api/connect/live/${room.id}/share`, { method: "POST", body: JSON.stringify({}) }).catch(() => {});
        setNote({ k: "info", t: message });
      } catch {
        setNote({ k: "err", t: `${message} HOWDI couldn't record the share.` });
      }
    } catch (e) {
      if (e?.name === "AbortError") return;
      setNote({ k: "err", t: e?.message || liveShareMessage({ status: "failed" }) });
    }
  };
  const sendChat = async (event) => {
    event.preventDefault();
    const message = chatDraft.trim();
    if (!message || chatBusy || status !== "LIVE") return;
    if (!onSendChat) { setChatFeedback("Chat sending isn't connected in this entry yet."); return; }
    setChatBusy(true); setChatFeedback("");
    try {
      const result = await onSendChat(message);
      if (result?.ok !== true) {
        setChatFeedback(result?.message || "Couldn't confirm that your message was sent. Your draft is still here.");
        return;
      }
      setChatDraft(""); setChatFeedback("");
    } catch (e) {
      setChatFeedback(e?.message || "Couldn't send your message. Your draft is still here.");
    } finally { setChatBusy(false); }
  };
  const statusLabel = liveStatusLabel(status, connection, isHost, lobby);
  const connectionState = String(connection || "").toUpperCase();
  const reconnecting = status === "LIVE" && ["FAILED", "RECONNECTING", "DISCONNECTED"].includes(connectionState);
  const cameraCheckFailed = connectionState === "FAILED" || /camera|permission|device/i.test(String(error || ""));
  const stageMsg = status === "ENDED" ? "This live has ended."
    : reconnecting ? "Connection lost. Reconnecting to the live video…"
      : !isHost && status !== "LIVE" ? (status === "SCHEDULED" ? "Scheduled — the host hasn't started." : "Not live yet — the host hasn't started.")
        : !hasVideo ? (isHost ? cameraOff ? "Camera is off. Turn it on to preview." : cameraCheckFailed ? "Camera check couldn't complete. Check your camera and connection." : "Starting your camera…"
          : connectionState === "FAILED" ? "Couldn't connect to the live video. Retrying…" : "Connecting to the live video…") : "";
  const chatDisabled = status !== "LIVE" || !onSendChat;
  const chatDisabledMessage = status === "ENDED" ? "This Live has ended. Chat is closed."
    : status !== "LIVE" ? "Chat is available when the Live starts."
      : !onSendChat ? "Chat sending isn't connected in this entry yet." : "";
  return createPortal(
    <div className="lv2 room" role="dialog" aria-label={`Live: ${room?.name || ""}`} style={box}>
      <div className="lv2-stage">
        {isHost ? <video ref={localVideoRef} className="lv2-video mirror" autoPlay muted playsInline /> : <video ref={remoteVideoRef} className="lv2-video" autoPlay playsInline />}
        {stageMsg && <p className="lv2-stage-msg" role="status">{stageMsg}</p>}
      </div>
      <div className="lv2-top">
        <div className="lv2-who">
          <span className="lv2-av">{owner?.avatar_data ? <img src={owner.avatar_data} alt="" /> : initial(ownerName)}</span>
          <span className="lv2-names"><b>{first(ownerName) || "Host"} · {room?.name}</b><small>{sub}</small></span>
          <button className="lv2-ib" aria-label="Close" onClick={onClose}>{I.x}</button>
        </div>
        <div className="lv2-chips">
          <span className="lv2-chip status">{statusLabel}</span>
          {String(state?.room?.privacy || room?.privacy || "PUBLIC").toUpperCase() !== "PUBLIC" && <span className="lv2-chip mem">{I.lock}Members only</span>}
          {status === "LIVE" && !reconnecting && <span className="lv2-watch">{I.eye}{watching} watching</span>}
        </div>
      </div>
      {chat.length > 0 && <div className="lv2-chat" aria-label="Live chat">{chat.map((c) => <p key={c.id}><span>{first(c.full_name) || "Member"}</span> {c.message_text}</p>)}</div>}
      <div className="lv2-chat-controls">
        {!chatFeedback && chatDisabledMessage && <p className="lv2-chat-feedback" role="status">{chatDisabledMessage}</p>}
        {chatFeedback && <p className={`lv2-chat-feedback${chatFeedback.startsWith("Couldn't") ? " err" : ""}`} role={chatFeedback.startsWith("Couldn't") ? "alert" : "status"}>{chatFeedback}</p>}
        <form className="lv2-chat-compose" onSubmit={sendChat}>
          <label className="sr-only" htmlFor={`lv2-chat-${room.id}`}>Message to Live chat</label>
          <input id={`lv2-chat-${room.id}`} value={chatDraft} onChange={(event) => setChatDraft(event.target.value)} placeholder="Message the Live…" disabled={chatDisabled || chatBusy} />
          <button type="submit" disabled={chatDisabled || chatBusy || !chatDraft.trim()}>{I.send}Send</button>
        </form>
      </div>
      {(note || (error && !goneErr)) && <p className={`lv2-note ${note?.k === "err" || (!note && error) ? "err" : "info"}`} role={note?.k === "err" ? "alert" : "status"}>{note?.t || error}</p>}
      {!isHost ? <div className="lv2-acts">
          <button disabled={status !== "LIVE"} onClick={react}>{I.react}React</button>
          <button aria-pressed={hand || myRole === "GUEST"} disabled={status !== "LIVE"} onClick={raise}>{I.hand}{myRole === "GUEST" ? "On stage" : hand ? "Hand raised" : "Raise hand"}</button>
          <button className="tip" aria-disabled="true" aria-label="Tip · HPay, on hold" onClick={() => setNote({ k: "info", t: "Tips are on hold while HOWDI Pay is on hold." })}>{I.tip}Tip · HPay</button>
          <button disabled={status === "ENDED"} onClick={share}>{I.share}Share</button>
        </div>
        : lobby || status !== "LIVE" ? <div className="lv2-acts host">
          <button aria-pressed={!muted} onClick={onToggleMute}>{muted ? I.micOff : I.mic}{muted ? "Mic off" : "Mic on"}</button>
          <button aria-pressed={!cameraOff} onClick={onToggleCamera}>{cameraOff ? I.camOff : I.cam}{cameraOff ? "Camera off" : "Camera on"}</button>
          <button className="go" disabled={status === "ENDED"} onClick={onStart}>{I.live}Go live</button>
        </div>
        : <div className="lv2-acts host-live">
          <button aria-pressed={!muted} onClick={onToggleMute}>{muted ? I.micOff : I.mic}{muted ? "Mic off" : "Mic on"}</button>
          <button aria-pressed={!cameraOff} onClick={onToggleCamera}>{cameraOff ? I.camOff : I.cam}{cameraOff ? "Camera off" : "Camera on"}</button>
          <button onClick={() => setSheet(true)}>{I.people}{requests.length ? `Requests ${requests.length}` : "Requests"}</button>
          <button disabled={!onOpenStudio} aria-disabled={!onOpenStudio} title={onOpenStudio ? "Open Live Studio" : "Studio controls aren't connected in this entry yet"} onClick={onOpenStudio}>{I.studio}Studio</button>
          <button className="end" onClick={onEnd}>{I.end}End</button>
        </div>}
      {sheet && <div className="lv2-sheet-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) setSheet(false); }}>
        <section className="lv2-sheet" role="dialog" aria-label="Raised hands">
          <div className="lv2-sh-h"><b>Raised hands</b><button className="lv2-ib" aria-label="Close" onClick={() => setSheet(false)}>{I.x}</button></div>
          {!requests.length ? <p className="lv2-sh-empty">No one has raised a hand yet.</p> : requests.map((r) => <div className="lv2-req" key={r.user_id}>
            <span className="lv2-av sm">{initial(r.full_name)}</span><b>{r.full_name}</b>
            <button className="ok" onClick={() => onRespondGuest(r.user_id, true)}>Invite on</button><button onClick={() => onRespondGuest(r.user_id, false)}>Not now</button></div>)}
          <p className="lv2-sh-note">Invited guests join as on-stage guests. Two-way guest video is not connected yet.</p>
        </section>
      </div>}
    </div>, document.body);
}
