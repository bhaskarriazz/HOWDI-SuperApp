// HOWDI Connect — Messaging V2, Group A (core conversation).
// Visual authority (Founder, 14 Oct 2026: every Claude visual set is approved; newest wins):
//   HOWDI Zen v2 Screen Gallery (12 Oct) C11 Messages + C12 Chat + O03 design system = layout and style;
//   MSG-V2-VIS-20261011 (MSG-A01…A10) only for states Zen v2 does not draw (requests, search, empty,
//   sending/failed, read, edit/delete, reactions). Data comes data comes only from the
// existing session-scoped Connect API (no new backend, no mock success):
//   GET  /api/connect/conversations                     list (direct chats, unread_count, last message)
//   GET  /api/connect/conversations/:id/messages        thread (+ per-message `seen` for own messages)
//   POST /api/connect/conversations/:id/messages        send   (expireMode Keep | 24 hours)
//   PATCH/DELETE /api/connect/messages/:id              edit / delete for everyone
//   POST /api/connect/messages/:id/reaction             react
//   GET  /api/search?q=&type=people                     people results for the search field
//   POST /api/connect/conversations/username/:u/start   new message
//   GET  /api/connect/groups-channels?type=GROUP + GET/POST …/:id/messages   group chats (joined groups only)
//   GET  /api/shop/catalogue/products(/:id)            product picker + product cards for shared /shop/product/:id links
// Not shown because no backend exists yet (recorded as gaps, never faked): HPay chat payments (HOLD), group unread counts,
// message requests, reply/quote, "delivered" receipts (M-D2: never show Delivered unconfirmed),
// "delete for me", "after viewing" / 7-day disappearing, presence ("Online").
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useZenPageTop } from "./zenPage.js";
import { previewOf } from "./messagePreview.js";
import "./messages-v2.css";
import { conversationListView, peopleSearchView, listErrorText, peopleSearchErrorText, isCurrentRequest, sameAuthScope, visibleForSession, canSearchPeople } from "./message-list-state.mjs";
import { REQUEST_GATE, boundaryOf, gateError, mayStartRequest, settleIfCurrent } from "./connect-request-gate.mjs";
import CommerceCardPicker from "../zen/shop/CommerceCardPicker.jsx";

const Ico = {
  back: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m14 6-6 6 6 6"/></svg>,
  close: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6 6 18"/></svg>,
  plus: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14"/></svg>,
  phone: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 3h3l2 5-2.5 1.5a12 12 0 0 0 6 6L16 13l5 2v3a2 2 0 0 1-2.2 2A17 17 0 0 1 4 5.2 2 2 0 0 1 6 3z"/></svg>,
  video: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 11 6-3v8l-6-3z"/></svg>,
  chat: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 5h16v11H9l-5 4z"/></svg>,
  user: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5"/></svg>,
  eye: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.6"/></svg>,
  clock: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>,
  send: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 12 20 4l-6 16-3-7z"/></svg>,
  pencil: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/></svg>,
  search: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>,
  shield: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6z"/></svg>,
  mic: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v2.5"/></svg>,
  add: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>,
  file: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/></svg>,
  group: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M15.5 5.2a3.2 3.2 0 0 1 0 6.4"/><path d="M17.5 14.2c2 .6 3.5 2.4 3.5 5.3"/></svg>,
  tPhoto: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20 16l-5-5-8 8"/></svg>,
  tCam: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>,
  tVideo: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5l5-3v9l-5-3"/></svg>,
  tPin: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>,
  tPoll: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 20V11M12 20V5M19 20v-6"/></svg>,
  pay: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>,
  request: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 11l5-5 5 5M12 6v12"/></svg>,
  recharge: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg>,
  bills: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16l3-2 3 2 3-2 3 2 3-2 3 2V8l-6-6z"/><path d="M14 2v6h6"/></svg>,
  booking: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>,
  product: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>,
  more: <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>,
};
const REACTIONS = ["👍", "❤️", "😂"];

const initials = (name, handle) => {
  const s = String(name || handle || "H").trim();
  const parts = s.split(/\s+/).filter((p) => /[A-Za-z0-9]/.test(p[0] || ""));
  return ((parts[0]?.[0] || "H") + (parts[1]?.[0] || "")).toUpperCase();
};
const firstName = (name, handle) => String(name || handle || "").trim().split(/\s+/)[0] || "them";
const dayKey = (d) => new Date(d).toDateString();
function dayLabel(d) {
  const t = new Date(d), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
  if (t.toDateString() === now.toDateString()) return "Today";
  if (t.toDateString() === y.toDateString()) return "Yesterday";
  return t.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}
const clock = (d) => (d ? new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "");
function listTime(d) {
  if (!d) return "";
  const t = new Date(d), now = new Date();
  if (t.toDateString() === now.toDateString()) return clock(d);
  const diff = (now - t) / 86400000;
  if (diff < 2) return "Yesterday";
  if (diff < 7) return t.toLocaleDateString("en-IN", { weekday: "short" });
  return t.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
const highlight = (text, q) => {
  const s = String(text || ""); if (!q) return s;
  const i = s.toLowerCase().indexOf(q.toLowerCase()); if (i < 0) return s;
  return <>{s.slice(0, i)}<b className="mv2-hit">{s.slice(i, i + q.length)}</b>{s.slice(i + q.length)}</>;
};

const PRODUCT_RE = /\/shop\/product\/(\d+)\/?$/;
// Presence line for the C12 chat header (MSG-E01 / MSG-A05). Only what the server exposes for THIS viewer is shown:
// the profile DTO returns presence_status 'HIDDEN' and last_seen_at null when the member turned activity visibility off,
// a minimal DTO for private profiles and 404 when blocked — so a hidden member shows no presence or last-seen at all.
// Rules: Typing… / Recording… (peer_activity, when the server provides it) › Do not disturb / Busy (availability the member set)
// › Online / Away (heartbeat within the last 2 minutes — the client heartbeats every 45 s, so a stale ONLINE row is NOT online)
// › Last seen … › personal status quote (status_message, user-set) is appended after " · ".
const PRESENCE_FRESH_MS = 120000;
const lastSeen = (t) => { const m = Math.round((Date.now() - new Date(t).getTime()) / 60000);
  if (m < 1) return "Last seen just now"; if (m < 60) return `Last seen ${m} min ago`; const h = Math.round(m / 60); if (h < 24) return `Last seen ${h} h ago`;
  const d = new Date(t), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `Last seen yesterday ${clock(t)}`; return `Last seen ${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`; };
export function presenceOf(peer, activity) {
  if (!peer) return { text: "", online: false, hidden: true };
  if (activity?.state === "TYPING") return { text: "Typing…", online: true, live: true };
  if (activity?.state === "RECORDING") return { text: "Recording…", online: true, live: true };
  const avail = String(peer.availability_status || "").toUpperCase();
  if (avail === "DO_NOT_DISTURB") return { text: "Do not disturb", online: false, dnd: true };
  if (avail === "BUSY") return { text: "Busy", online: false, dnd: true };
  const st = String(peer.presence_status || "").toUpperCase();
  if (st === "HIDDEN" || !peer.last_seen_at) return { text: "", online: false, hidden: true };
  const fresh = Date.now() - new Date(peer.last_seen_at).getTime() < PRESENCE_FRESH_MS;
  if (fresh && st === "ONLINE") return { text: "Online", online: true };
  if (fresh && st === "BUSY") return { text: "Busy", online: false, dnd: true };
  if (fresh && st === "AWAY") return { text: "Away", online: false };
  return { text: lastSeen(peer.last_seen_at), online: false };
}
const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
// C12 product card — rendered for a shared HOWDI product link; data from the public catalogue (no price is ever taken from the message)
function ProductCard({ id, api, onOpen }) {
  const [p, setP] = useState(null); const [gone, setGone] = useState(false);
  useEffect(() => { let live = true; api(`/api/shop/catalogue/products/${encodeURIComponent(id)}`).then((d) => live && setP(d.product || null)).catch(() => live && setGone(true)); return () => { live = false; }; }, [id, api]);
  if (gone) return <span className="mv2-pcard gone">This product is no longer available</span>;
  if (!p) return <span className="mv2-pcard"><span className="ph" /><span className="g"><b>Loading product…</b></span></span>;
  return (
    <span className="mv2-pcard" onClick={(e) => e.stopPropagation()}>
      <span className="ph">{p.image ? <img src={p.image} alt="" /> : null}</span>
      <span className="g"><b>{p.name}</b><span className="r"><em>{inr(p.price?.current)}</em><button type="button" className="add" onClick={() => onOpen?.(p.id)}>Add to bag</button></span></span>
    </span>
  );
}

function HPayRequestCard({ m, api, onActionComplete }) {
  const [loading, setLoading] = useState(false);
  const [liveReq, setLiveReq] = useState(null);
  const [err, setErr] = useState("");

  const reqId = m.attachment_data || m.attachment_meta?.request_id;
  const initialAmount = m.attachment_meta?.amount_minor ? (m.attachment_meta.amount_minor / 100).toFixed(2) : "";
  const status = liveReq?.state || m.attachment_meta?.state || "PENDING";
  const amount = liveReq ? (liveReq.amount_minor / 100).toFixed(2) : initialAmount;
  const note = liveReq?.note || m.attachment_meta?.note;
  const isMine = m.is_mine;
  const allowed = liveReq?.allowed_actions || (status === "PENDING" ? (isMine ? ["cancel"] : ["decline"]) : []);

  const refresh = useCallback(() => {
    if (!reqId) return;
    api(`/api/hpay/requests/${reqId}`).then((d) => {
      if (d?.request) setLiveReq(d.request);
    }).catch(() => {});
  }, [api, reqId]);

  useEffect(() => { refresh(); }, [refresh]);

  const doAction = async (action) => {
    if (loading || !reqId) return;
    setLoading(true);
    setErr("");
    try {
      await api(`/api/hpay/requests/${reqId}/${action}`, { method: "POST" });
      refresh();
      onActionComplete?.();
    } catch (e) {
      setErr(e.message || `Couldn't ${action} request`);
    } finally {
      setLoading(false);
    }
  };

  const statusColor = status === "PENDING" ? "#d97706" : status === "PAID" ? "#16a34a" : "#64748b";

  return (
    <div className="mv2-hpay-card" style={{ background: "var(--z-card, #fff)", border: "1px solid var(--z-line2, #e2e8f0)", borderRadius: 12, padding: "12px 14px", margin: "6px 0", minWidth: 220 }} onClick={(e) => e.stopPropagation()}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.5px", color: "var(--z-muted, #64748b)" }}>HPay Request</span>
        <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: status === "PENDING" ? "#fef3c7" : "#f1f5f9", color: statusColor }}>{status}</span>
      </div>
      <div style={{ fontSize: 20, fontWeight: 800, color: "var(--z-ink, #0f172a)", marginBottom: 4 }}>₹{amount}</div>
      {note && <div style={{ fontSize: 13, color: "var(--z-ink2, #334155)", marginBottom: 8 }}>{note}</div>}
      <div style={{ fontSize: 11, color: "var(--z-muted, #94a3b8)", marginBottom: 8 }}>Non-commercial record · Safe preview</div>
      {err && <div style={{ fontSize: 12, color: "#dc2626", marginBottom: 6 }}>{err}</div>}
      {status === "PENDING" && (
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          {allowed.includes("cancel") && (
            <button type="button" className="mv2-btn sm dang" disabled={loading} onClick={() => doAction("cancel")}>{loading ? "Cancelling…" : "Cancel Request"}</button>
          )}
          {allowed.includes("decline") && (
            <button type="button" className="mv2-btn sm" disabled={loading} onClick={() => doAction("decline")}>{loading ? "Declining…" : "Decline"}</button>
          )}
        </div>
      )}
    </div>
  );
}

function HPayRequestSheet({ active, api, onClose, onSent }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    const parsed = parseFloat(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setErr("Enter a valid amount");
      return;
    }
    const amountMinor = Math.round(parsed * 100);
    setBusy(true);
    setErr("");
    const opId = `op_hpreq_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    try {
      await api("/api/hpay/requests", {
        method: "POST",
        body: JSON.stringify({
          conversation_id: String(active.id),
          client_operation_id: opId,
          amount_minor: amountMinor,
          currency: "INR",
          note: note.trim() || undefined
        })
      });
      onSent?.();
      onClose();
    } catch (e) {
      setErr(e.message || "Couldn't send payment request");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mv2-modal-bg" style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ background: "var(--z-bg, #fff)", borderRadius: 16, width: "100%", maxWidth: 360, padding: 20, boxShadow: "0 8px 30px rgba(0,0,0,0.18)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Request money via HPay</h3>
          <button type="button" className="mv2-iconbtn plain" onClick={onClose}>×</button>
        </div>
        <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
          <div>
            <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--z-muted, #64748b)", marginBottom: 4 }}>Amount (₹)</label>
            <input type="number" step="0.01" min="1" max="100000" className="mv2-input" placeholder="e.g. 250" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--z-muted, #64748b)", marginBottom: 4 }}>Note (optional)</label>
            <input type="text" maxLength={120} className="mv2-input" placeholder="What's this request for?" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {err && <div style={{ fontSize: 13, color: "#dc2626" }}>{err}</div>}
          <div style={{ fontSize: 11, color: "var(--z-muted, #94a3b8)" }}>HPay peer requests are conversational non-commercial records. No financial settlement occurs in beta.</div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
            <button type="button" className="mv2-btn" onClick={onClose} disabled={busy}>Cancel</button>
            <button type="submit" className="mv2-btn pri" disabled={busy || !amount}>{busy ? "Requesting…" : `Request ₹${amount || 0}`}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function MessagesV2({ onBack, apiBase = "", getAuthHeaders = () => ({}), user, onCall, onRequireLogin, onOpenProfile, initialHandle, onOpenProduct, initialGroupId, initialConversationId, sessionBoundary: hostSessionBoundary }) {
  const [convs, setConvs] = useState([]);
  const [convsScope, setConvsScope] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [listStateScope, setListStateScope] = useState(null);
  const listRequestId = useRef(0);
  const [listErr, setListErr] = useState("");
  const [listErrorStatus, setListErrorStatus] = useState(0);
  const [listRetrying, setListRetrying] = useState(false);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [people, setPeople] = useState([]);
  const [peopleStatus, setPeopleStatus] = useState("idle");
  const [peopleErrorStatus, setPeopleErrorStatus] = useState(0);
  const [peopleErrorMessage, setPeopleErrorMessage] = useState("");
  const [peopleRetry, setPeopleRetry] = useState(0);
  const [peopleScope, setPeopleScope] = useState(null);
  const [active, setActive] = useState(null);
  const [activeScope, setActiveScope] = useState(null);
  const activeRef = useRef(null);
  const threadRequestId = useRef(0);
  const peopleRequestId = useRef(0);
  const [threadUnavailable, setThreadUnavailable] = useState(false);
  const [threadAccessStatus, setThreadAccessStatus] = useState(0);
  const [msgs, setMsgs] = useState([]);
  const [pending, setPending] = useState([]); // optimistic sends: {key,text,state:'sending'|'failed'}
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState("Keep");
  const [editing, setEditing] = useState(null);
  const [menuFor, setMenuFor] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [notice, setNoticeState] = useState("");
  const [noticeScope, setNoticeScope] = useState(null);
  const [peerScope, setPeerScope] = useState(null);
  const [activityScope, setActivityScope] = useState(null);
  const endRef = useRef(null);
  const rootRef = useRef(null);
  // keep the chat header clear of the sticky HOWDI header / Connect tabs when a chat opens or closes
  const reveal = () => requestAnimationFrame(() => { const el = rootRef.current; if (!el) return;
    const hdr = [...document.querySelectorAll("header")].reduce((m, h) => { const r = h.getBoundingClientRect(); return getComputedStyle(h).position.match(/sticky|fixed/) ? Math.max(m, r.bottom) : m; }, 0);
    el.style.scrollMarginTop = `${Math.round(hdr + 8)}px`; el.scrollIntoView({ block: "start" }); });

  const top = useZenPageTop();
  // Public usernames and bearer credentials are not UI scope keys. Create an
  // opaque random boundary when the authenticated public account changes.
  const authRef = useRef(getAuthHeaders); authRef.current = getAuthHeaders;
  // The host boundary (App.jsx) is the only scope. No local fallback: a missing, malformed or null host boundary is
  // no scope, so every account-bound request below is refused (fail closed).
  const authScope = boundaryOf(hostSessionBoundary);
  const authScopeRef = useRef(authScope);
  authScopeRef.current = authScope;
  const lastSessionScope = useRef(authScope);
  const setNotice = (message) => { if (!sameAuthScope(authScope, authScopeRef.current)) return; setNoticeState(message); setNoticeScope(authScope); };
  // Signed-in requests need the current host boundary; a response for a boundary that has since changed is dropped.
  const userRef = useRef(user); userRef.current = user;
  const api = useCallback((path, opts = {}) => {
    const scope = authScopeRef.current;
    if (!mayStartRequest({ signedIn: Boolean(userRef.current), boundary: scope })) return Promise.reject(gateError(REQUEST_GATE.NO_SESSION));
    return settleIfCurrent(scope, () => authScopeRef.current, (async () => {
      const r = await fetch(`${apiBase}${path}`, { cache: "no-store", ...opts, headers: { "Content-Type": "application/json", ...authRef.current(), ...(opts.headers || {}) } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.status === "error") { const e = new Error(d.message || "Request failed"); e.status = r.status; throw e; }
      return d;
    })());
  }, [apiBase]); // stable: the parent passes a new header function every render

  const [groups, setGroups] = useState([]);
  const [groupsScope, setGroupsScope] = useState(null);
  const groupsRequestId = useRef(0);
  const [me, setMe] = useState(user?.public_username || "");
  useEffect(() => { if (!user || me) return; api("/api/v8/me/profile").then((d) => setMe(d.profile?.me?.public_username || "")).catch(() => {}); }, [user, me, api]);
  const loadGroups = useCallback(async (requestScope = authScope) => {
    const requestId = ++groupsRequestId.current;
    try {
      const d = await api("/api/connect/groups-channels?type=GROUP"); const joined = (d.spaces || []).filter((g) => g.joined);
      const rows = await Promise.all(joined.slice(0, 30).map(async (g) => { let last = null;
        try { const m = (await api(`/api/connect/groups-channels/${g.id}/messages`)).messages || []; last = m[m.length - 1] || null; } catch { /* hidden */ }
        return { id: `g${g.id}`, gid: g.id, kind: "group", full_name: g.name, member_count: g.member_count,
          last_message: last ? `${String(last.full_name || last.public_username || "").split(" ")[0]}: ${last.body || (last.message_type === "IMAGE" ? "Photo" : last.message_type === "LINK" ? "Link" : last.message_type === "DOCUMENT" ? "Document" : "")}` : "No messages yet",
          last_message_at: last?.created_at || g.created_at, unread_count: 0 }; }));
      if (!isCurrentRequest(requestId, groupsRequestId.current, requestScope, authScopeRef.current)) return;
      setGroups(rows);
      setGroupsScope(requestScope);
    } catch {
      if (!isCurrentRequest(requestId, groupsRequestId.current, requestScope, authScopeRef.current)) return;
      setGroups([]);
      setGroupsScope(requestScope);
    }
  }, [api, authScope]);
  const loadList = useCallback(async (retry = false) => {
    const requestId = ++listRequestId.current;
    const requestScope = authScope;
    if (!user || !requestScope) {
      setConvs([]);
      setConvsScope(null);
      setGroups([]);
      setGroupsScope(null);
      groupsRequestId.current += 1;
      setListErr("Sign in to view your conversations.");
      setListErrorStatus(401);
      setLoaded(true);
      setListStateScope(null);
      return;
    }
    setListRetrying(Boolean(retry));
    loadGroups(requestScope);
    try {
      const d = await api("/api/connect/conversations");
      if (!isCurrentRequest(requestId, listRequestId.current, requestScope, authScopeRef.current)) return;
      setConvs(d.conversations || []);
      setConvsScope(requestScope);
      setListErr("");
      setListErrorStatus(0);
    } catch (e) {
      if (!isCurrentRequest(requestId, listRequestId.current, requestScope, authScopeRef.current)) return;
      const status = Number(e.status) || 0;
      if (status === 401 || status === 403) { setConvs([]); setConvsScope(null); }
      if (status === 401) setGroups([]);
      setListErr(e.message || "Chats couldn't load.");
      setListErrorStatus(status);
    } finally {
      if (isCurrentRequest(requestId, listRequestId.current, requestScope, authScopeRef.current)) {
        setLoaded(true);
        setListStateScope(requestScope);
        if (retry) setListRetrying(false);
      }
    }
  }, [api, user, authScope, loadGroups]);

  const loadThread = useCallback(async (c) => {
    if (!c || !authScope || activeScope !== authScope) return;
    const requestId = ++threadRequestId.current;
    const requestScope = authScope;
    try {
      if (c.kind === "group") {
        const d = await api(`/api/connect/groups-channels/${c.gid}/messages`);
        if (!isCurrentRequest(requestId, threadRequestId.current, requestScope, authScopeRef.current) || activeRef.current !== c) return;
        setMsgs((d.messages || []).map((m) => ({ id: m.id, group: true, message_text: m.body, created_at: m.created_at, edited_at: m.edited_at, full_name: m.full_name, public_username: m.public_username,
          is_mine: Boolean(me) && m.public_username === me, attachment_type: ["IMAGE", "VIDEO", "DOCUMENT", "LINK"].includes(m.message_type) ? m.message_type : null, attachment_data: m.media_data, attachment_meta: m.attachment_meta || {} })));
        setThreadUnavailable(false); setThreadAccessStatus(0);
        return;
      }
      const d = await api(`/api/connect/conversations/${c.id}/messages`);
      if (!isCurrentRequest(requestId, threadRequestId.current, requestScope, authScopeRef.current) || activeRef.current !== c) return;
      setMsgs(d.messages || []);
      setThreadUnavailable(false); setThreadAccessStatus(0);
      if ("peer_activity" in d) { activityApi.current = true; const a = d.peer_activity; setActivity(a && (!a.until || new Date(a.until).getTime() > Date.now()) ? a : null); setActivityScope(requestScope); } }
    catch (e) {
      if (!isCurrentRequest(requestId, threadRequestId.current, requestScope, authScopeRef.current) || activeRef.current !== c) return;
      const status = Number(e.status) || 0;
      if ([401, 403, 404].includes(status)) {
        setMsgs([]); setPending([]); setDraft(""); setEditing(null); setMenuFor(null);
        setPeer(null); setPeerScope(null); setActivity(null); setActivityScope(null); setShowSettings(false); setThreadUnavailable(true); setThreadAccessStatus(status);
        setNotice(status === 401 ? "Sign in to view this conversation." : "This conversation is no longer available.");
      } else setNotice(e.message);
    }
  }, [api, me, authScope, activeScope]);

  useEffect(() => { loadList(); const t = setInterval(loadList, 10000); return () => { clearInterval(t); listRequestId.current += 1; groupsRequestId.current += 1; }; }, [loadList]);
  useEffect(() => {
    if (!active || activeScope !== authScope) return undefined;
    loadThread(active); const t = setInterval(() => loadThread(active), 4000); return () => { clearInterval(t); threadRequestId.current += 1; };
  }, [active, activeScope, authScope, loadThread]);
  useEffect(() => {
    if (lastSessionScope.current === authScope) return;
    lastSessionScope.current = authScope;
    activeRef.current = null;
    threadRequestId.current += 1;
    setActive(null); setActiveScope(null); setMsgs([]); setPending([]); setDraft(""); setEditing(null); setThreadUnavailable(false); setThreadAccessStatus(0);
    setMenuFor(null); setNotice(""); setPeer(null); setPeerScope(null); setActivity(null); setActivityScope(null); setShowSettings(false);
    setAttachOpen(false); setPickOpen(false); setInfo("");
    activityApi.current = false;
  }, [authScope]);
  const threadRef = useRef(null);
  useEffect(() => { const el = threadRef.current; if (el) el.scrollTop = el.scrollHeight; }, [msgs.length, pending.length, active]);


  // People search for MSG-A03. Each query owns its response so an older request cannot
  // overwrite a newer result after the user keeps typing.
  useEffect(() => {
    const term = q.trim().replace(/^@/, "");
    if (!canSearchPeople(authScope, term)) {
      peopleRequestId.current += 1;
      setPeople([]);
      setPeopleScope(null);
      setPeopleStatus("idle");
      setPeopleErrorStatus(0);
      setPeopleErrorMessage("");
      return undefined;
    }
    let live = true;
    const requestId = ++peopleRequestId.current;
    setPeople([]);
    setPeopleScope(authScope);
    setPeopleStatus("loading");
    setPeopleErrorStatus(0);
    setPeopleErrorMessage("");
    const t = setTimeout(async () => {
      try {
        const d = await api(`/api/search?q=${encodeURIComponent(term)}&type=people&limit=5`);
        if (live && isCurrentRequest(requestId, peopleRequestId.current, authScope, authScopeRef.current)) { setPeople(d.results || []); setPeopleScope(authScope); setPeopleStatus("success"); }
      } catch (e) {
        if (live && isCurrentRequest(requestId, peopleRequestId.current, authScope, authScopeRef.current)) {
          setPeople([]);
          setPeopleScope(authScope);
          setPeopleErrorStatus(Number(e.status) || 0);
          setPeopleErrorMessage(e.message || "");
          setPeopleStatus("error");
        }
      }
    }, 250);
    return () => { live = false; clearTimeout(t); if (peopleRequestId.current === requestId) peopleRequestId.current += 1; };
  }, [q, api, peopleRetry, authScope]);

  const [peer, setPeer] = useState(null);
  useEffect(() => { setPeer(null); setPeerScope(null); const h = active?.public_username; const conversation = active; const requestScope = authScope;
    if (!h || !requestScope || activeScope !== requestScope) return undefined; let live = true;
    const load = () => api(`/api/connect/public-profile/username/${encodeURIComponent(h)}`).then((d) => {
      if (live && sameAuthScope(requestScope, authScopeRef.current) && activeRef.current === conversation) { setPeer(d.profile || null); setPeerScope(requestScope); }
    }).catch(() => {});
    load(); const t = setInterval(load, 30000); // presence / status refresh while the chat is open
    return () => { live = false; clearInterval(t); }; }, [active?.public_username, active, activeScope, authScope, api]);
  // Typing / Recording: rendered from `peer_activity` on the thread payload and sent with POST …/activity — both only once the
  // server advertises them (the thread response carries a `peer_activity` key). Until Codex ships M-TY1 nothing is sent or shown.
  const [activity, setActivity] = useState(null);
  const activityApi = useRef(false); const lastTyping = useRef(0);
  const signal = (state) => { if (!activityApi.current || !active || active.kind === "group") return;
    api(`/api/connect/conversations/${active.id}/activity`, { method: "POST", body: JSON.stringify({ state }) }).catch(() => {}); };
  const onTyping = () => { const now = Date.now(); if (now - lastTyping.current > 3000) { lastTyping.current = now; signal("TYPING"); } };
  useEffect(() => { if (!draft) return undefined; const t = setTimeout(() => { lastTyping.current = 0; signal("IDLE"); }, 2500); return () => clearTimeout(t); /* eslint-disable-next-line */ }, [draft]);
  const visiblePeer = visibleForSession(peer, peerScope, authScope, null);
  const visibleActivity = visibleForSession(activity, activityScope, authScope, null);
  const visibleNotice = visibleForSession(notice, noticeScope, authScope, "");
  const presence = presenceOf(visiblePeer, visibleActivity);
  // C12 composer: "+" attachments (IMAGE / VIDEO / DOCUMENT / LINK — the server's validateHowdiAttachment rules) and quick actions
  const [attachOpen, setAttachOpen] = useState(false);
  const [hpayRequestOpen, setHpayRequestOpen] = useState(false);
  const [commercePickerOpen, setCommercePickerOpen] = useState(false);
  const commerceCtx = useMemo(() => ({
    user,
    api,
    requireLogin: onRequireLogin
  }), [user, api, onRequireLogin]);
  const handleCommerceSelect = (card) => {
    setCommercePickerOpen(false);
    if (!card) return;
    if (card.kind === "shop_product") {
      const url = `${window.location.origin}/shop/product/${card.product_id}`;
      sendAttachment({ attachmentType: "LINK", linkUrl: url, messageText: draft.trim() || undefined }, card.title || "Shop product");
      setDraft("");
    } else if (card.kind === "shop_order") {
      setNotice("Order references require recipient-authorized server projection before sharing.");
    }
  };
  const fileRef = useRef(null); const [fileKind, setFileKind] = useState("IMAGE");
  const sendAttachment = async (payload, label) => {
    if (!active || threadUnavailable || activeScope !== authScope || !authScope || !sameAuthScope(authScope, authScopeRef.current) || activeRef.current !== active) return;
    const requestScope = authScope; const conversation = active; const key = `a${Date.now()}`;
    setPending((p) => [...p, { key, text: label, state: "sending" }]); setAttachOpen(false);
    try {
      if (conversation.kind === "group") await api(`/api/connect/groups-channels/${conversation.gid}/messages`, { method: "POST", body: JSON.stringify({ body: payload.messageText || "", attachmentType: payload.attachmentType, attachmentMime: payload.attachmentMime, mediaData: payload.attachmentData, attachmentName: payload.attachmentName, linkUrl: payload.linkUrl }) });
      else await api(`/api/connect/conversations/${conversation.id}/messages`, { method: "POST", body: JSON.stringify({ expireMode: mode, ...payload }) });
      if (!sameAuthScope(requestScope, authScopeRef.current) || activeRef.current !== conversation) return;
      await loadThread(conversation);
      if (!sameAuthScope(requestScope, authScopeRef.current) || activeRef.current !== conversation) return;
      setPending((p) => p.filter((x) => x.key !== key)); loadList(); }
    catch (e) {
      if (!sameAuthScope(requestScope, authScopeRef.current) || activeRef.current !== conversation) return;
      setPending((p) => p.filter((x) => x.key !== key)); setNotice(e.message);
    }
  };
  const pickFile = (kind) => { setFileKind(kind); setTimeout(() => fileRef.current?.click(), 0); };
  const onFile = (f) => { if (!f) return; const r = new FileReader();
    r.onload = () => sendAttachment({ attachmentType: fileKind, attachmentMime: f.type, attachmentData: String(r.result || ""), attachmentName: f.name, messageText: draft.trim() || undefined }, f.name);
    r.readAsDataURL(f); setDraft(""); };
  const [capture, setCapture] = useState(false);
  const shareLocation = () => {
    if (!navigator.geolocation) { setNotice("Location isn't available on this device."); return; }
    navigator.geolocation.getCurrentPosition((pos) => { const { latitude: la, longitude: lo } = pos.coords;
      sendAttachment({ attachmentType: "LINK", linkUrl: `https://www.openstreetmap.org/?mlat=${la.toFixed(5)}&mlon=${lo.toFixed(5)}#map=17/${la.toFixed(5)}/${lo.toFixed(5)}`, messageText: "📍 My location" }, "📍 My location"); },
    () => setNotice("Location permission was not given."), { enableHighAccuracy: false, timeout: 10000 });
  };
  const [info, setInfo] = useState("");
  useEffect(() => { if (!info) return undefined; const t = setTimeout(() => setInfo(""), 3200); return () => clearTimeout(t); }, [info]);
  const unavailable = (what) => setInfo(what);
  const [pickOpen, setPickOpen] = useState(false); const [pq, setPq] = useState(""); const [picks, setPicks] = useState([]);
  useEffect(() => { if (!pickOpen) return undefined; const t = setTimeout(() => api(`/api/shop/catalogue/products?limit=6${pq.trim() ? `&q=${encodeURIComponent(pq.trim())}` : ""}`).then((d) => setPicks(d.products || [])).catch(() => setPicks([])), 250); return () => clearTimeout(t); }, [pickOpen, pq, api]);
  const shareProduct = (p) => { setPickOpen(false); setPq(""); sendAttachment({ attachmentType: "LINK", linkUrl: `${window.location.origin}/shop/product/${p.id}`, messageText: draft.trim() || undefined }, p.name); setDraft(""); };
  const openChat = (c) => { if (!authScope || !sameAuthScope(authScope, authScopeRef.current)) return; activeRef.current = c; setActive(c); setActiveScope(authScope); setMsgs([]); setPending([]); setDraft(""); setEditing(null); setNotice(""); setThreadUnavailable(false); setThreadAccessStatus(0); setShowSettings(false); setConvs((cs) => (convsScope === authScope ? cs.map((x) => (x.id === c.id ? { ...x, unread_count: 0 } : x)) : cs)); };
  const startWith = async (handle) => {
    const requestScope = authScope;
    if (!user || !requestScope || !sameAuthScope(requestScope, authScopeRef.current)) { onRequireLogin?.(); return; }
    try {
      const d = await api(`/api/connect/conversations/username/${encodeURIComponent(handle)}/start`, { method: "POST", body: "{}" });
      if (!sameAuthScope(requestScope, authScopeRef.current)) return;
      await loadList();
      if (!sameAuthScope(requestScope, authScopeRef.current)) return;
      const id = d.conversation_id ?? d.conversation?.id;
      const fresh = (await api("/api/connect/conversations")).conversations || [];
      if (!sameAuthScope(requestScope, authScopeRef.current)) return;
      setConvs(fresh);
      setConvsScope(requestScope);
      const c = fresh.find((x) => String(x.id) === String(id)) || fresh.find((x) => x.public_username === handle);
      if (c) openChat(c);
      setQ("");
    } catch (e) { if (sameAuthScope(requestScope, authScopeRef.current)) setNotice(e.message); }
  };
  useEffect(() => { if (initialHandle && user) startWith(initialHandle); /* eslint-disable-next-line */ }, [initialHandle, user]);
  const openedGroup = useRef(null);
  useEffect(() => { if (!initialGroupId || openedGroup.current === initialGroupId) return; const g = groups.find((x) => x.gid === initialGroupId); if (g) { openedGroup.current = initialGroupId; openChat(g); } /* eslint-disable-next-line */ }, [initialGroupId, groups]);
  const openedConv = useRef(null);
  useEffect(() => {
    if (!initialConversationId || openedConv.current === initialConversationId) return;
    const c = convs.find((x) => String(x.id) === String(initialConversationId));
    if (c) { openedConv.current = initialConversationId; openChat(c); }
  }, [initialConversationId, convs]);

  const send = async (text, retryKey) => {
    const body = String(text || "").trim(); if (!body || threadUnavailable || !active || !authScope || activeScope !== authScope || !sameAuthScope(authScope, authScopeRef.current) || activeRef.current !== active) return;
    const requestScope = authScope; const conversation = active;
    const key = retryKey || `p${Date.now()}`;
    setPending((p) => [...p.filter((x) => x.key !== key), { key, text: body, state: "sending" }]);
    if (!retryKey) setDraft("");
    try {
      if (conversation.kind === "group") await api(`/api/connect/groups-channels/${conversation.gid}/messages`, { method: "POST", body: JSON.stringify({ body }) });
      else await api(`/api/connect/conversations/${conversation.id}/messages`, { method: "POST", body: JSON.stringify({ messageText: body, expireMode: mode }) });
      if (!sameAuthScope(requestScope, authScopeRef.current) || activeRef.current !== conversation) return;
      await loadThread(conversation);
      if (!sameAuthScope(requestScope, authScopeRef.current) || activeRef.current !== conversation) return;
      setPending((p) => p.filter((x) => x.key !== key));
      loadList();
    } catch (e) {
      if (!sameAuthScope(requestScope, authScopeRef.current) || activeRef.current !== conversation) return;
      setPending((p) => p.map((x) => (x.key === key ? { ...x, state: "failed", why: e.message } : x)));
    }
  };
  const saveEdit = async () => {
    const body = editing?.text?.trim(); if (!body || threadUnavailable || !authScope || activeScope !== authScope || !sameAuthScope(authScope, authScopeRef.current)) return;
    const requestScope = authScope; const conversation = active;
    try { await api(`/api/connect/messages/${editing.id}`, { method: "PATCH", body: JSON.stringify({ messageText: body }) }); if (!sameAuthScope(requestScope, authScopeRef.current) || activeRef.current !== conversation) return; setEditing(null); setDraft(""); loadThread(conversation); }
    catch (e) { if (sameAuthScope(requestScope, authScopeRef.current) && activeRef.current === conversation) setNotice(e.message); }
  };
  const del = async (m) => { const requestScope = authScope; const conversation = active; if (threadUnavailable || !requestScope || activeScope !== requestScope || !sameAuthScope(requestScope, authScopeRef.current)) return; setMenuFor(null); try { await api(`/api/connect/messages/${m.id}`, { method: "DELETE" }); if (sameAuthScope(requestScope, authScopeRef.current) && activeRef.current === conversation) loadThread(conversation); } catch (e) { if (sameAuthScope(requestScope, authScopeRef.current) && activeRef.current === conversation) setNotice(e.message); } };
  const react = async (m, emoji) => { const requestScope = authScope; const conversation = active; if (threadUnavailable || !requestScope || activeScope !== requestScope || !sameAuthScope(requestScope, authScopeRef.current)) return; setMenuFor(null); try { await api(`/api/connect/messages/${m.id}/reaction`, { method: "POST", body: JSON.stringify({ emoji }) }); if (sameAuthScope(requestScope, authScopeRef.current) && activeRef.current === conversation) loadThread(conversation); } catch (e) { if (sameAuthScope(requestScope, authScopeRef.current) && activeRef.current === conversation) setNotice(e.message); } };

  const visibleConvs = visibleForSession(convs, convsScope, authScope, []);
  const visibleGroups = visibleForSession(groups, groupsScope, authScope, []);
  const visiblePeople = visibleForSession(people, peopleScope, authScope, []);
  const visibleMsgs = visibleForSession(msgs, activeScope, authScope, []);
  const visiblePending = visibleForSession(pending, activeScope, authScope, []);
  const listLoadedForScope = loaded && listStateScope === authScope;
  const unreadN = visibleConvs.filter((c) => Number(c.unread_count) > 0).length;
  const term = q.trim().replace(/^@/, "").toLowerCase();
  const msgHits = term.length >= 2 ? visibleConvs.filter((c) => String(c.last_message || "").toLowerCase().includes(term)) : [];
  const shown = useMemo(() => {
    const t = (c) => new Date(c.last_message_at || c.updated_at || 0).getTime();
    let list = [...visibleConvs, ...visibleGroups].sort((a, b) => t(b) - t(a));
    if (filter === "unread") list = list.filter((c) => Number(c.unread_count) > 0);
    if (filter === "groups") list = visibleGroups;
    if (filter === "payments" || filter === "requests") list = [];
    if (term.length >= 1 && term.length < 2) list = list.filter((c) => `${c.full_name} ${c.public_username}`.toLowerCase().includes(term));
    return list;
  }, [visibleConvs, visibleGroups, filter, term]);

  if (!user) {
    return (
      <div className="mv2 page" ref={rootRef} style={{ top }}><div className="mv2-in">
        <div className="mv2-head"><h1 className="mv2-title">Messages</h1></div>
        <div className="mv2-card"><div className="mv2-state"><span className="ic">{Ico.chat}</span><b>Sign in to see your messages</b><span>Your chats stay private to your HOWDI account.</span><button className="mv2-btn sm pri" onClick={() => onRequireLogin?.()}>Sign in</button></div></div>
      </div></div>
    );
  }

  // ------------------------------------------------------------------ chat (MSG-A05…A10)
  const visibleActive = visibleForSession(active, activeScope, authScope, null);
  if (visibleActive) {
    const name = active.full_name || (active.public_username ? `@${active.public_username}` : "HOWDI member");
    const items = [...visibleMsgs.map((m) => ({ kind: "m", m, at: m.created_at })), ...visiblePending.map((p) => ({ kind: "p", p, at: new Date().toISOString() }))];
    let lastDay = "";
    return (
      <div className="mv2 page chat" ref={rootRef} style={{ top }}><div className="mv2-in">
        <div className="mv2-chathead">
          <button className="mv2-iconbtn plain" aria-label="Back to messages" onClick={() => { activeRef.current = null; threadRequestId.current += 1; setActive(null); setActiveScope(null); loadList(); }}>{Ico.back}</button>
          {active.kind === "group" ? <span className="mv2-ava sq" aria-hidden="true">{Ico.group}</span> : <button className="mv2-ava" aria-label={`Open ${name}'s profile`} onClick={() => active.public_username && onOpenProfile?.(active.public_username)}>{initials(active.full_name, active.public_username)[0]}{presence.online && <i className="mv2-online" aria-label="Online" />}</button>}
          <button className="g mv2-peer" onClick={() => active.public_username && onOpenProfile?.(active.public_username)}><b>{name}</b><small className={presence.live ? "live" : presence.online ? "on" : ""} aria-live="polite">{active.kind === "group" ? `Group · ${active.member_count || 0} member${Number(active.member_count) === 1 ? "" : "s"}`
              : presence.live ? presence.text : [presence.text, String(peer?.status_message || "").trim()].filter(Boolean).join(" · ") || [peer?.profession_title || peer?.headline, peer?.service_area].filter(Boolean).join(" · ") || (active.public_username ? `@${active.public_username}` : "HOWDI Connect")}</small></button>
          {active.kind !== "group" && <><button className="mv2-iconbtn soft" aria-label="Voice call" onClick={() => onCall?.(active.public_username, "VOICE", name)} disabled={!active.public_username}>{Ico.phone}</button>
          <button className="mv2-iconbtn soft" aria-label="Video call" onClick={() => onCall?.(active.public_username, "VIDEO", name)} disabled={!active.public_username}>{Ico.video}</button></>}
        </div>
        <div className="mv2-dayrow"><span>{items.length ? dayLabel(items[0].at) : "Today"}</span>
          {active.kind !== "group" && !threadUnavailable && <button className="mv2-pill" aria-expanded={showSettings} onClick={() => setShowSettings((v) => !v)}>{Ico.clock} Disappearing: {mode === "24 hours" ? "24 hours" : "off"}</button>}</div>

        {showSettings && !threadUnavailable && (
          <div className="mv2-card" role="region" aria-label="Disappearing messages">
            <div className="mv2-h2">Disappearing messages</div>
            <div className="mv2-m">New messages you send in this chat disappear after the time you choose.</div>
            <div className="mv2-row" style={{ marginTop: 10 }}>
              {[["Keep", "Off"], ["24 hours", "24 hours"]].map(([v, l]) => <button key={v} className={`mv2-chip${mode === v ? " on" : ""}`} aria-pressed={mode === v} onClick={() => setMode(v)}>{l}</button>)}
            </div>
          </div>
        )}
        <div className="mv2-threadcard" ref={threadRef} aria-live="polite">
          {!items.length && !threadUnavailable && <div className="mv2-state"><span className="ic">{Ico.chat}</span><b>Say hello</b><span>Messages you send to {firstName(active.full_name, active.public_username)} appear here.</span></div>}
          <div className="mv2-thread">
            {items.map((it) => {
              const first = !lastDay; const sep = dayKey(it.at) !== lastDay ? (lastDay = dayKey(it.at), first ? null : <div key={`d${it.at}`} className="mv2-day">{dayLabel(it.at)}</div>) : null;
              if (it.kind === "p") {
                const p = it.p;
                return [sep, p.state === "failed"
                  ? <button key={p.key} className="mv2-msg me failed" onClick={() => send(p.text, p.key)}>{p.text}<span className="t">Could not send · Tap to retry</span></button>
                  : <div key={p.key} className="mv2-msg me">{p.text}<span className="t">{Ico.clock} Sending</span></div>];
              }
              const m = it.m;
              const rx = Array.isArray(m.reactions) ? m.reactions : [];
              const counts = rx.reduce((a, e) => ({ ...a, [e]: (a[e] || 0) + 1 }), {});
              if (m.deleted_at) return [sep, <div key={m.id} className={`mv2-msg ${m.is_mine ? "me" : "them"} gone`}>This message was deleted<span className="t">{clock(m.created_at)}</span></div>];
              return [sep,
                <div key={m.id} className={`mv2-msgwrap ${m.is_mine ? "me" : "them"}`}>
                  <div className={`mv2-msg${m.group ? "" : " has-menu"} ${m.is_mine ? "me" : "them"}${m.attachment_type === "LINK" && PRODUCT_RE.test(m.attachment_meta?.url || "") ? " prod" : ""}`} onClick={() => !m.group && setMenuFor(menuFor === m.id ? null : m.id)}>
                    {m.group && !m.is_mine && <span className="mv2-sender">{m.full_name || `@${m.public_username}`}</span>}
                    {m.message_text}
                    {m.attachment_type === "IMAGE" && /^data:image\//.test(m.attachment_data || "") && <img className="mv2-att-img" src={m.attachment_data} alt={m.attachment_meta?.filename || "Photo"} />}
                    {m.attachment_type === "VIDEO" && /^data:video\//.test(m.attachment_data || "") && <video className="mv2-att-img" src={m.attachment_data} controls playsInline preload="metadata" />}
                    {m.attachment_type === "DOCUMENT" && <a className="mv2-att-file" href={/^data:/.test(m.attachment_data || "") ? m.attachment_data : undefined} download={m.attachment_meta?.filename || "document"} onClick={(e) => e.stopPropagation()}>{Ico.file}<span>{m.attachment_meta?.filename || "Document"}</span></a>}
                    {m.attachment_type === "HPAY_REQUEST" && <HPayRequestCard m={m} api={api} onActionComplete={() => loadThread(active)} />}
                    {m.attachment_type === "LINK" && PRODUCT_RE.test(m.attachment_meta?.url || "") && <ProductCard id={(m.attachment_meta.url.match(PRODUCT_RE) || [])[1]} api={api} onOpen={onOpenProduct} />}
                    {m.attachment_type === "LINK" && m.attachment_meta?.url && !PRODUCT_RE.test(m.attachment_meta.url) && <a className="mv2-link" href={m.attachment_meta.url} target="_blank" rel="noreferrer noopener">{m.attachment_meta.domain || m.attachment_meta.url}</a>}
                    <span className="t">{m.expires_at && <>{Ico.clock} </>}{clock(m.created_at)}{m.edited_at ? " · Edited" : ""}{m.is_mine && <> · <span className="mv2-tick">{!m.group && m.seen ? "✓✓ Read" : "✓ Sent"}</span></>}</span>
                  </div>
                  {!m.group && <button className="mv2-more" aria-label="Message actions" aria-expanded={menuFor === m.id} onClick={() => setMenuFor(menuFor === m.id ? null : m.id)}>{Ico.more}</button>}
                  {!!rx.length && <div className="mv2-row mv2-rx">{Object.entries(counts).map(([e, n]) => <button key={e} className="mv2-chip xs" onClick={() => react(m, e)}>{e} {n}</button>)}</div>}
                  {menuFor === m.id && (
                    <div className="mv2-menu" role="menu">
                      <div className="mv2-row">{REACTIONS.map((e) => <button key={e} role="menuitem" className="mv2-chip" aria-label={`React ${e}`} onClick={() => react(m, e)}>{e}</button>)}</div>
                      {m.is_mine && <div className="mv2-row" style={{ marginTop: 8 }}>
                        <button role="menuitem" className="mv2-btn sm" onClick={() => { setEditing({ id: m.id, text: m.message_text }); setMenuFor(null); }}>Edit</button>
                        <button role="menuitem" className="mv2-btn sm dang" onClick={() => del(m)}>Delete for everyone</button>
                      </div>}
                    </div>
                  )}
                </div>];
            })}
            <div ref={endRef} />
          </div>
        </div>

        {visibleNotice && <div className="mv2-note err" role="alert">{visibleNotice}{threadAccessStatus === 401 && onRequireLogin && <> {" "}<button type="button" className="mv2-btn sm" onClick={onRequireLogin}>Sign in</button></>}</div>}
        {info && !threadUnavailable && <div className="mv2-note info" role="status">{info}</div>}
        {editing && !threadUnavailable && <div className="mv2-card mv2-replybar"><div className="mv2-row nw"><div className="g mv2-quote"><small className="mv2-xs">Editing message</small><b>{msgs.find((x) => x.id === editing.id)?.message_text}</b></div><button className="mv2-iconbtn plain" aria-label="Cancel edit" onClick={() => setEditing(null)}>{Ico.close}</button></div></div>}
        {pickOpen && !threadUnavailable && <div className="mv2-card mv2-pick" role="dialog" aria-label="Share a product">
          <input className="mv2-input" aria-label="Search products" placeholder="Search Shop products" value={pq} onChange={(e) => setPq(e.target.value)} autoFocus />
          <div className="list">{picks.map((p) => <button key={p.id} onClick={() => shareProduct(p)}><b>{p.name}</b><em>{inr(p.price?.current)}</em></button>)}
            {!picks.length && <small>No products match.</small>}</div>
        </div>}
        {attachOpen && !threadUnavailable && <div className="mv2-card mv2-drawer" role="menu" aria-label="Share in chat">
          {[
            ["Pay", "PAY", Ico.pay, () => unavailable("Peer-to-peer HPay transfer is on hold in beta; use Request to send a payment request.")],
            ["Request", "REQUEST", Ico.request, () => { setAttachOpen(false); setHpayRequestOpen(true); }],
            ["Recharge", "RECHARGE", Ico.recharge, () => unavailable("Mobile recharge in chat is coming soon.")],
            ["Bills", "BILLS", Ico.bills, () => unavailable("Bills and utilities in chat are coming soon.")],
            ["Bookings", "BOOKING", Ico.booking, () => unavailable("Booking appointments from chat is coming soon.")],
            ["Shop & Orders", "PRODUCT", Ico.product, () => { setAttachOpen(false); setCommercePickerOpen(true); }],
            ["Photos", "IMAGE", Ico.tPhoto, () => pickFile("IMAGE")],
            ["Camera", "CAMERA", Ico.tCam, () => { setCapture(true); pickFile("IMAGE"); }],
            ["Video", "VIDEO", Ico.tVideo, () => pickFile("VIDEO")],
            ["Location", "LOC", Ico.tPin, () => { setAttachOpen(false); shareLocation(); }],
            ["File", "DOCUMENT", Ico.file, () => pickFile("DOCUMENT")],
            ["Audio", null, Ico.mic, () => unavailable("Voice notes aren't available yet.")],
            ["Contact", null, Ico.user, () => unavailable("Sharing a contact isn't available yet.")],
            ["Poll", null, Ico.tPoll, () => unavailable("Polls aren't available yet.")]
          ].map(([l, k, ic, fn]) =>
            <button key={l} role="menuitem" className={k ? "" : "dim"} aria-disabled={!k} onClick={fn}>
              <i>{ic}</i><span>{l}</span></button>)}
        </div>}
        {hpayRequestOpen && (
          <HPayRequestSheet
            active={active}
            api={api}
            onClose={() => setHpayRequestOpen(false)}
            onSent={() => { loadThread(active); setNotice("Payment request sent"); }}
          />
        )}
        {commercePickerOpen && (
          <div className="mv2-modal-bg" style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <div style={{ background: "var(--z-bg, #fff)", borderRadius: 16, width: "100%", maxWidth: 420, maxHeight: "85vh", overflowY: "auto", padding: 20, boxShadow: "0 8px 30px rgba(0,0,0,0.18)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Share Shop Product or Order</h3>
                <button type="button" className="mv2-iconbtn plain" onClick={() => setCommercePickerOpen(false)}>×</button>
              </div>
              <CommerceCardPicker
                ctx={commerceCtx}
                onSelect={handleCommerceSelect}
                onCancel={() => setCommercePickerOpen(false)}
              />
            </div>
          </div>
        )}
        <input ref={fileRef} type="file" hidden data-testid="chat-file" capture={capture ? "environment" : undefined} accept={fileKind === "IMAGE" ? "image/*" : fileKind === "VIDEO" ? "video/*" : ".pdf,.doc,.docx,.xls,.xlsx,.txt"} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
        {!threadUnavailable && <form className="mv2-compose" onSubmit={(e) => { e.preventDefault(); if (editing) saveEdit(); else send(draft); }}>
          <button type="button" className="mv2-cbtn pri" aria-label="Actions" aria-expanded={attachOpen} onClick={() => { setAttachOpen((v) => !v); setPickOpen(false); }} disabled={Boolean(editing)}>{Ico.add}</button>
          <label className="mv2-cin"><input aria-label="Message" placeholder={`Message ${firstName(active.full_name, active.public_username)}`}
            value={editing ? editing.text : draft} maxLength={4000}
            onChange={(e) => { if (editing) setEditing({ ...editing, text: e.target.value }); else { setDraft(e.target.value); onTyping(); } }} /></label>
          {(editing ? editing.text : draft).trim()
            ? <button className="mv2-cbtn pri" aria-label={editing ? "Save edit" : "Send"} type="submit">{Ico.send}</button>
            : <button type="button" className="mv2-cbtn soft" aria-label="Voice note" aria-disabled="true" onClick={() => unavailable("Voice notes aren't available yet.")}>{Ico.mic}</button>}
        </form>}
      </div></div>
    );
  }

  // ------------------------------------------------------------------ list (MSG-A01…A04)
  const searching = term.length >= 2;
  const peopleView = peopleSearchView({ query: q, status: peopleScope === authScope ? peopleStatus : "loading", results: visiblePeople, errorStatus: peopleErrorStatus });
  const visibleListErr = listStateScope === authScope ? listErr : "";
  const visibleListErrorStatus = listStateScope === authScope ? listErrorStatus : 0;
  const listView = conversationListView({ loaded: listLoadedForScope, hasResults: shown.length > 0, hasError: Boolean(visibleListErr) });
  const searchErrorText = peopleSearchErrorText(peopleErrorStatus, peopleErrorMessage);
  const conversationErrorText = listErrorText(visibleListErrorStatus, visibleListErr);
  return (
    <div className="mv2 page" ref={rootRef} style={{ top }}><div className="mv2-in">
      <div className="mv2-head">
        {onBack && <button className="mv2-iconbtn plain" aria-label="Back" onClick={onBack}>{Ico.back}</button>}
        <h1 className="mv2-title">Messages</h1>
        <button className="mv2-iconbtn soft" aria-label="New message" onClick={() => document.querySelector(".mv2 .mv2-search input")?.focus()}>{Ico.pencil}</button>
      </div>

      <label className="mv2-search">{Ico.search}<input aria-label="Search people and groups" placeholder="Search people and groups" value={q} onChange={(e) => setQ(e.target.value)} /></label>

      {!searching && (
        <div className="mv2-scroll" role="tablist" aria-label="Filter chats">
          {[["all", "All", 0], ["unread", "Unread", unreadN], ["groups", "Groups", 0], ["requests", "Requests", 0]].map(([k, l, n]) => (
            <button key={k} role="tab" aria-selected={filter === k} className={`mv2-chip${filter === k ? " on" : ""}`} onClick={() => setFilter(k)}>{l}{n ? <span className="mv2-count">{n}</span> : null}</button>
          ))}
        </div>
      )}

      {visibleNotice && <div className="mv2-note err" role="alert">{visibleNotice}</div>}
      {!searching && visibleListErr && shown.length > 0 && <div className="mv2-note err" role="alert">
        {conversationErrorText}{" "}
        {visibleListErrorStatus === 401
          ? (onRequireLogin && <button type="button" className="mv2-btn sm" onClick={onRequireLogin}>Sign in</button>)
          : visibleListErrorStatus === 403 ? null
            : <button type="button" className="mv2-btn sm" onClick={() => loadList(true)} disabled={listRetrying}>{listRetrying ? "Retrying…" : "Try again"}</button>}
      </div>}

      {searching ? (
        <>
          <div className="mv2-card"><div className="mv2-h2">People</div>
            {peopleView === "loading" && <div className="mv2-xs" role="status" aria-live="polite" style={{ padding: "8px 2px" }}>Searching people…</div>}
            {peopleView === "sign-in-required" && <div className="mv2-state" role="alert">
              <b>Sign in to search people.</b>
              {onRequireLogin && <button type="button" className="mv2-btn sm pri" onClick={onRequireLogin}>Sign in</button>}
            </div>}
            {peopleView === "permission-denied" && <div className="mv2-xs" role="alert" style={{ padding: "8px 2px" }}>People search isn’t available for this account.</div>}
            {peopleView === "error" && <div className="mv2-xs" role="alert" style={{ padding: "8px 2px" }}>
              <span>{searchErrorText}</span>{" "}
              <button type="button" className="mv2-btn sm" onClick={() => setPeopleRetry((n) => n + 1)} disabled={peopleStatus === "loading"}>Try again</button>
            </div>}
            {peopleView === "empty" && <div className="mv2-xs" style={{ padding: "8px 2px" }}>No people match “{q.trim()}”.</div>}
            {peopleView === "results" && visiblePeople.map((p) => (
              <button key={p.public_username} className="mv2-item" onClick={() => startWith(p.public_username)}>
                <span className="mv2-ava">{initials(p.display_name, p.public_username)[0]}</span>
                <div className="g"><b>{highlight(p.display_name || p.public_username, term)}</b><small>@{highlight(p.public_username, term)}{p.headline ? ` · ${p.headline}` : ""}</small></div>
              </button>
            ))}
          </div>
          <div className="mv2-card"><div className="mv2-h2">Messages</div>
            {!msgHits.length && <div className="mv2-xs" style={{ padding: "8px 2px" }}>No recent messages match.</div>}
            {msgHits.map((c) => (
              <button key={c.id} className="mv2-item" onClick={() => openChat(c)}>
                <span className="mv2-ava">{initials(c.full_name, c.public_username)[0]}</span>
                <div className="g"><b>{c.full_name || `@${c.public_username}`}</b><small>{highlight(c.last_message, term)}</small></div>
                <span className="mv2-xs">{listTime(c.last_message_at)}</span>
              </button>
            ))}
          </div>
          {peopleView === "empty" && !msgHits.length && <div className="mv2-card"><div className="mv2-state"><span className="ic">{Ico.eye}</span><b>Nothing found</b><span>No people or messages match that search.</span></div></div>}
        </>
      ) : filter === "requests" ? (
        <div className="mv2-card"><div className="mv2-state" role="status" aria-live="polite">
          <span className="ic">{Ico.user}</span><b>Message requests are unavailable right now.</b>
          <span>You can’t view or respond to message requests here.</span>
        </div></div>
      ) : listView === "loading" ? (
        <div className="mv2-card"><div className="mv2-xs" role="status" aria-live="polite" style={{ padding: 10 }}>Loading chats…</div></div>
      ) : listView === "error" ? (
        <div className="mv2-card"><div className="mv2-state" role="alert">
          <span className="ic">{Ico.chat}</span><b>Chats couldn’t load</b><span>{conversationErrorText}</span>
          {visibleListErrorStatus === 401
            ? (onRequireLogin && <button type="button" className="mv2-btn sm pri" onClick={onRequireLogin}>Sign in</button>)
            : visibleListErrorStatus === 403 ? null
              : <button className="mv2-btn sm pri" type="button" onClick={() => loadList(true)} disabled={listRetrying}>{listRetrying ? "Retrying…" : "Try again"}</button>}
        </div></div>
      ) : listView === "empty" ? (
        <div className="mv2-card"><div className="mv2-state">
          {filter === "groups" ? <><span className="ic">{Ico.chat}</span><b>No group chats yet</b><span>Group chats you join will appear here.</span></>
            : filter === "unread" ? <><span className="ic">{Ico.chat}</span><b>You're all caught up</b><span>No unread messages.</span></>
            : <><span className="ic">{Ico.chat}</span><b>No messages yet</b><span>Start a conversation with anyone on HOWDI using their @username.</span><button className="mv2-btn sm pri" onClick={() => document.querySelector(".mv2 .mv2-search input")?.focus()}>New message</button></>}
        </div></div>
      ) : (
        <div className="mv2-card mv2-list">
          {shown.map((c) => (
            <button key={c.id} className="mv2-item" onClick={() => openChat(c)}>
              {c.kind === "group" ? <span className="mv2-ava sq">{Ico.group}</span> : <span className="mv2-ava">{initials(c.full_name, c.public_username)[0]}</span>}
              <div className="g"><b>{c.full_name || `@${c.public_username}`}</b><small className={Number(c.unread_count) > 0 ? "strong" : ""}>{previewOf(c)}</small></div>
              <div className="mv2-meta"><span className={`mv2-time${Number(c.unread_count) > 0 ? " new" : ""}`}>{listTime(c.last_message_at || c.updated_at)}</span>{Number(c.unread_count) > 1 ? <span className="mv2-badge">{c.unread_count}</span> : Number(c.unread_count) === 1 ? <span className="mv2-dot" aria-label="1 unread" /> : null}</div>
            </button>
          ))}
        </div>
      )}
      <div className="mv2-foot">{Ico.shield}<span>Your number is never shown</span></div>
    </div></div>
  );
}

