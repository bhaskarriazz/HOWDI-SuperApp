// Shared helpers for the Zen V2 Work / Teach / Workplace screens (W01–W12, WP01, T01–T04).
import { useCallback, useEffect, useRef, useState } from "react";
import { ZPage, ZNote, ZBtn, ZSheet, ZCard, ZI, ZAvatar, ZRow, ZList } from "../ZenKit.jsx";
import { isNoShow, lateMinutes, lateText } from "./bookLogic.mjs";
import "./zen-work.css";

export const API = "/api/v8/works";
export const IST = "Asia/Kolkata";
export const when = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? d.toLocaleString("en-IN", { timeZone: IST, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""; };
export const hhmm = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? d.toLocaleTimeString("en-IN", { timeZone: IST, hour: "numeric", minute: "2-digit" }) : ""; };
export const rupee = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
export const first = (s) => String(s || "").trim().split(/\s+/)[0] || "";
export const wname = (w) => w?.person?.display_name || (w?.person?.public_username ? `@${w.person.public_username}` : "Worker");
export const errMsg = (e) => (e && e.message) || "Something went wrong. Please try again.";
// Ticking clock so time-based notices (running late) appear without a reload.
export function useNow(ms = 30000) { const [n, setN] = useState(() => Date.now()); useEffect(() => { const id = setInterval(() => setN(Date.now()), ms); return () => clearInterval(id); }, [ms]); return n; }

// Screen root: the testid div carries the module scope class and the kit's column gap.
export function Scr({ id, children, ...page }) {
  return <ZPage {...page}><div className="zw" data-testid={id}>{children}</div></ZPage>;
}

// Generic loader: { status: loading|ready|error, data, error, reload }
export function useLoad(fn, deps, { poll = 0, enabled = true } = {}) {
  const [s, setS] = useState({ status: enabled ? "loading" : "idle", data: null, error: "" });
  const ref = useRef(fn); ref.current = fn;
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const reload = useCallback(async (quiet) => {
    if (!quiet) setS((x) => ({ ...x, status: "loading", error: "" }));
    try { const data = await ref.current(); if (alive.current) setS({ status: "ready", data, error: "" }); }
    catch (e) { if (alive.current) setS((x) => (quiet && x.status === "ready" ? x : { status: "error", data: null, error: errMsg(e), code: e?.status })); }
  }, []);
  useEffect(() => { if (!enabled) return undefined; reload(); if (!poll) return undefined; const id = setInterval(() => reload(true), poll); return () => clearInterval(id); }, [...deps, enabled, poll]); // eslint-disable-line
  return { ...s, reload };
}

export const Skeleton = ({ h = 90 }) => <div className="zk-card" style={{ height: h, opacity: 0.55 }} aria-busy="true" />;
export function ErrorCard({ message, onRetry, title = "Couldn't load this" }) {
  return <ZCard><div className="zw" style={{ gap: 10 }}><ZNote kind="err">{title}{message ? ` — ${message}` : ""}</ZNote>{onRetry && <ZBtn kind="sec" onClick={onRetry}>Try again</ZBtn>}</div></ZCard>;
}
export function EmptyCard({ title, children, action, onAction }) {
  return <ZCard><div className="zw" style={{ gap: 8, alignItems: "flex-start" }}><b style={{ fontSize: 15 }}>{title}</b>{children && <span style={{ fontSize: 13, color: "var(--z-muted)" }}>{children}</span>}{action && <ZBtn kind="sec" full={false} onClick={onAction}>{action}</ZBtn>}</div></ZCard>;
}
export function SignIn({ ctx, what = "Sign in to use Work." }) {
  return <EmptyCard title="Sign in first" action="Sign in" onAction={() => ctx.requireLogin?.()}>{what}</EmptyCard>;
}

// Booking helpers ----------------------------------------------------------------------------------------------------------------------------
export const fetchBooking = (ctx, code) => ctx.api(`${API}/bookings/${code}`).then((j) => j.booking);
export const postBooking = (ctx, code, sub, body = {}) => ctx.api(`${API}/bookings/${code}/${sub}`, { method: "POST", body });

// Booking page scaffold: signed-out / no code / loading / error / ready for every screen that shows one booking.
export function useBook(ctx, code, poll) { return useLoad(() => fetchBooking(ctx, code), [code], { enabled: Boolean(code && ctx.user), poll }); }
export function NeedBooking({ id, title, back, ctx, code, L, children }) {
  if (!ctx.user) return <Scr id={id} title={title} onBack={back}><SignIn ctx={ctx} /></Scr>;
  if (!code) return <Scr id={id} title={title} onBack={back}><EmptyCard title="No booking selected" action="Back to Work" onAction={back}>Open a booking from your Work home to see this screen.</EmptyCard></Scr>;
  if (L.status === "loading") return <Scr id={id} title={title} onBack={back}><Skeleton h={110} /><Skeleton h={160} /></Scr>;
  if (L.status === "error") return <Scr id={id} title={title} onBack={back}><ErrorCard title="Couldn't load this booking" message={L.error} onRetry={L.reload} /></Scr>;
  return children(L.data);
}
// Which Zen screen shows a booking in its current state.
export const screenForBooking = (b) => (["in_progress", "disputed", "completed_issue"].includes(b.state) ? "W06" : b.state === "completed" ? "W07" : b.state === "closed" ? "W07" : "W04");
// Same, but a booking opened from the worker's side (role "worker") belongs on the job card.
export const bookingScreen = (b) => (b?.role === "worker" ? "W11" : screenForBooking(b));

// "{name} hasn't arrived (N min late)" — a way into R10, shown only while a confirmed / on-the-way booking is 15+ minutes past its start (real booking data).
// NO APPROVED FRAME for this entry row (R10 itself is an approved frame): Zen-consistent proposal, founder visual approval pending.
export function LateNote({ b, go, code }) {
  const now = useNow(30000); if (!isNoShow(b, now)) return null;
  const nm = first(wname(b.worker));
  return <ZList><ZRow tile icon={ZI.clock} title={`${nm} hasn't arrived (${lateText(lateMinutes(b, now))})`} sub="See your options" chev onClick={() => go("R10", { code })} /></ZList>;
}
export const STATE_TEXT = { requested: "Waiting for the worker", accepted: "Accepted — share your details", confirmed: "Booking confirmed", en_route: "On the way", arrived: "Arrived", in_progress: "Job in progress", completed: "Done — please confirm", closed: "Completed", declined: "Declined", expired: "Expired", cancelled: "Cancelled", disputed: "Problem reported" };

// Booking chat sheet (works for customer and worker) — GET/POST /bookings/{code}/messages
export function ChatSheet({ ctx, code, onClose }) {
  const [t, setT] = useState(""); const [err, setErr] = useState(""); const box = useRef(null);
  const L = useLoad(() => ctx.api(`${API}/bookings/${code}/messages`).then((j) => j.items || []), [code], { poll: 5000 });
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [L.data]);
  const send = async () => { if (!t.trim()) return; try { await ctx.api(`${API}/bookings/${code}/messages`, { method: "POST", body: { text: t } }); setT(""); setErr(""); L.reload(true); } catch (e) { setErr(errMsg(e)); } };
  return (
    <ZSheet title="Booking chat" sub="Numbers stay hidden — keep payments inside HOWDI." onClose={onClose}>
      <div className="zw">
        <div className="zw-chat" ref={box} role="log" aria-live="polite">
          {L.status === "loading" && <small style={{ color: "var(--z-muted)" }}>Loading messages…</small>}
          {L.status === "error" && <ZNote kind="err">{L.error}</ZNote>}
          {L.status === "ready" && !L.data.length && <small style={{ color: "var(--z-muted)" }}>No messages yet. Say hello.</small>}
          {(L.data || []).map((m, i) => <p key={i} className={m.mine ? "me" : ""}>{m.text}<small>{when(m.at)}</small></p>)}
        </div>
        {err && <ZNote kind="err">{err}</ZNote>}
        <div className="zw-chatrow"><input className="zk-input" value={t} maxLength={1000} placeholder="Message…" aria-label="Message" onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} /><ZBtn full={false} disabled={!t.trim()} onClick={send}>Send</ZBtn></div>
      </div>
    </ZSheet>
  );
}

export const Av = ({ w, size = 44 }) => <ZAvatar name={wname(w)} src={w?.person?.avatar_url} size={size} />;
export { ZI };
