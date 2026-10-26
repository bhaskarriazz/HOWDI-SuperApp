// A4 states — the small pieces the approved result / state screens (R01–R08, R11, R12) share.
// UI primitives (page, cards, buttons, chips, sheet, icons, tokens) all come from ZenKit; this file only adds the frame-specific glue:
// status card, right-hand radio rows, countdown, honest loading / error / empty / signed-out blocks and plain-words error text.
import { Fragment, useCallback, useEffect, useState } from "react";
import { ZPage, ZI, ZBtn, ZCard, ZNote } from "../ZenKit.jsx";
import { keyForError, writeMessage } from "../../lifecycle/errors.js";
import { messageFor } from "../../lifecycle/messages.js";
import "./zr.css";

// ---- glyphs the kit does not have (same 24px stroke style as the kit icons) -----------------------------------------------------------------
const g = (d) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
export const ZG = {
  truck: g(<><path d="M3 7h11v9H3z" /><path d="M14 10h4l3 3v3h-7" /><circle cx="7.5" cy="17.5" r="1.9" /><circle cx="17" cy="17.5" r="1.9" /></>),
  pause: g(<><circle cx="12" cy="12" r="8.5" /><path d="M10 9v6M14 9v6" /></>),
  cloudOff: g(<><path d="M3 3l18 18" /><path d="M7.5 7.6A5.5 5.5 0 0 0 7 18h10.5a3.5 3.5 0 0 0 1.6-.4" /><path d="M10 5.3A5.5 5.5 0 0 1 17.5 9a4 4 0 0 1 3.2 3.3" /></>),
  undo: g(<><path d="M9 14L4 9l5-5" /><path d="M4 9h9.5a6 6 0 010 12H10" /></>),
  womenShield: g(<><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" /><circle cx="12" cy="10" r="2" /><path d="M8.6 16c.5-1.7 1.7-2.5 3.4-2.5s2.9.8 3.4 2.5" /></>),
  box: g(<><path d="M4 8l8-4 8 4v8l-8 4-8-4z" /><path d="M4 8l8 4 8-4M12 12v8" /></>),
  cross: g(<path d="M6 6l12 12M18 6L6 18" />),
};

// ---- page + frame pieces --------------------------------------------------------------------------------------------------------------------
// ZPage itself is position:fixed, so the testid sits on a wrapper (same convention as every other Zen module).
export function ZrPage({ id, title, onBack, right, className = "", children }) {
  return <div data-testid={id}><ZPage title={title} onBack={onBack} right={right} className={`zr ${className}`}>{children}</ZPage></div>;
}
// Icon tile + bold title + body text (the white status card of every frame).
export function ZrTop({ icon, title, sq, children }) {
  return <div className="zr-top"><span className={`zr-ic${sq ? " sq" : ""}`} aria-hidden="true">{icon}</span><div className="zr-tx"><h2>{title}</h2>{children}</div></div>;
}
export const ZrSafe = ({ children, icon = ZI.shield }) => <div className="zr-safe">{icon}<span>{children}</span></div>;
export const ZrPrev = ({ children = "Preview", sm }) => <span className={`zr-prev${sm ? " sm" : ""}`}>{children}</span>;
export const ZrHead = ({ title, hint, right }) => <div className="zr-h"><h2>{title}{hint && <small>{hint}</small>}</h2>{right}</div>;
export const ZrHelp = ({ children, shield }) => <div className={`zr-help${shield ? " shield" : ""}`}>{shield && ZI.shield}{shield ? <span>{children}</span> : children}</div>;
export const ZrThumb = ({ src, label, icon = ZI.bag }) => <span className="zr-thumb" aria-hidden="true">{src ? <img src={src} alt="" /> : label ? label : icon}</span>;

// Radio rows with the dot on the right (R03 / R04 frames). items: [{ key, title, sub, right, disabled, extra }]; `extra` shows under the row when it is selected.
// A disabled row stays focusable (aria-disabled) so a screen-reader user can still hear why it is unavailable.
export function ZrChoice({ items, value, onChange, label }) {
  return <div className="zk-card zk-list zr-opts" role="radiogroup" aria-label={label}>{items.map((it) => {
    const on = value === it.key; const joined = on && it.extra;
    return <Fragment key={it.key}>
      <button type="button" role="radio" aria-checked={on} aria-disabled={it.disabled || undefined} className={`zr-opt${it.disabled ? " off" : ""}`} style={joined ? { borderBottom: 0, paddingBottom: 10 } : undefined} onClick={() => { if (!it.disabled) onChange?.(it.key); }}>
        <span className="zk-rt"><b>{it.title}</b>{it.sub && <small>{it.sub}</small>}</span>{it.right}<span className="zk-dot" aria-hidden="true" />
      </button>
      {joined && <div className="zr-sub">{it.extra}</div>}
    </Fragment>;
  })}</div>;
}

// ---- time + money helpers (IST, like the Move screens) --------------------------------------------------------------------------------------
const IST = { timeZone: "Asia/Kolkata" };
export const fmtClock = (v) => { const t = Date.parse(v || ""); return Number.isFinite(t) ? new Date(t).toLocaleTimeString("en-IN", { ...IST, hour: "numeric", minute: "2-digit" }).replace(/\s+/g, "\u00A0").toLowerCase() : ""; };
export const fmtDate = (v, opts = { day: "numeric", month: "short", year: "numeric" }) => { const t = Date.parse(v || ""); return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-IN", { ...IST, ...opts }) : ""; };
export const isSameDayIST = (a, b = Date.now()) => { const f = (x) => new Date(x).toLocaleDateString("en-CA", IST); return f(a) === f(b); };
// "2:10 pm" for today, "Fri 16 Oct · 2:10 pm" otherwise.
export const fmtWhen = (v) => { const c = fmtClock(v); if (!c) return ""; return isSameDayIST(Date.parse(v)) ? c : `${fmtDate(v, { weekday: "short", day: "numeric", month: "short" })} · ${c}`; };
export const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// ---- hooks ----------------------------------------------------------------------------------------------------------------------------------
// Read loader: {status: loading|ready|error, data, error, reload}. A failed read is tried once more, quietly, when the connection comes back.
export function useLoad(fn, deps) {
  const [s, setS] = useState({ status: "loading", data: null, error: null }); const [k, setK] = useState(0);
  useEffect(() => {
    let live = true; setS((p) => ({ status: "loading", data: p.data, error: null }));
    Promise.resolve().then(fn).then((data) => { if (live) setS({ status: "ready", data, error: null }); }).catch((error) => { if (live) setS({ status: "error", data: null, error }); });
    return () => { live = false; }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, k]);
  const failed = s.status === "error";
  useEffect(() => { if (!failed) return undefined; const f = () => setK((x) => x + 1); window.addEventListener("online", f); return () => window.removeEventListener("online", f); }, [failed]);
  return { ...s, reload: useCallback(() => setK((x) => x + 1), []) };
}
export function useOnline() {
  const [on, setOn] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  useEffect(() => { const f = () => setOn(navigator.onLine !== false); window.addEventListener("online", f); window.addEventListener("offline", f); return () => { window.removeEventListener("online", f); window.removeEventListener("offline", f); }; }, []);
  return on;
}
// Cooldown: [secondsLeft, start(seconds)]. 0 = ready.
export function useCountdown() {
  const [until, setUntil] = useState(0); const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!until) return undefined; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [until]);
  const start = useCallback((s) => { const n = Date.now(); setNow(n); setUntil(n + s * 1000); }, []);
  return [until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0, start];
}

// ---- plain-words error text (shared lifecycle catalog; a write that may have been sent is "unconfirmed", never "failed") ----------------------
export const readText = (e, signedIn = true) => (e?.status === 401 ? "Sign in again to see this." : messageFor(keyForError(e, { signedIn }) || "serverError").text);
export const writeText = (e, signedIn = true) => writeMessage(e, { signedIn });

// ---- honest loading / error / empty / signed-out blocks -------------------------------------------------------------------------------------
export const ZrLoading = ({ label = "Loading…" }) => <ZCard className="zr-card" aria-busy="true"><div role="status" aria-live="polite"><span className="zr-sr">{label}</span><div className="zr-skel" style={{ width: "55%", marginBottom: 12 }} /><div className="zr-skel" style={{ width: "90%", marginBottom: 8 }} /><div className="zr-skel" style={{ width: "70%" }} /></div></ZCard>;
export function ZrError({ message, onRetry, retryLabel = "Try again" }) {
  return <div className="zr-actions"><ZNote kind="err">{message}</ZNote>{onRetry && <ZBtn kind="sec" icon={ZI.refresh} onClick={onRetry}>{retryLabel}</ZBtn>}</div>;
}
export function ZrEmpty({ icon, title, children, action, onAction, kind = "sec" }) {
  return <ZCard className="zr-empty">{icon && <span className="zr-ic" aria-hidden="true">{icon}</span>}<h2>{title}</h2>{children && <p>{children}</p>}{action && <ZBtn kind={kind} full={false} onClick={onAction}>{action}</ZBtn>}</ZCard>;
}
export const ZrSignIn = ({ ctx, what = "this" }) => <ZrEmpty icon={ZI.lock} title="Sign in to continue" action="Sign in" kind="pri" onAction={() => ctx.requireLogin?.()}>{`Sign in to see ${what}.`}</ZrEmpty>;
export const ZrOffline = () => <ZNote kind="info" icon={ZG.cloudOff}>You're offline. What you see may be out of date, and nothing can be sent until you're back.</ZNote>;
export const helpTo = (ctx) => () => ctx.openZen?.("home", "G23");
export const ZrGetHelp = ({ ctx, children = "Get help" }) => <button type="button" className="zk-link" onClick={helpTo(ctx)}>{children}</button>;
