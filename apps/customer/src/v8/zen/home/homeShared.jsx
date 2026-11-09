// Shared helpers for the Zen V2 Home / Global module (G01, G03–G19 and the ZEN-Z account/activity screens).
import { useCallback, useEffect, useState } from "react";
import { ZPage, ZI } from "../ZenKit.jsx";
import { accountKeyOf } from "../sessionEnded.js";
import "./home.css";

// Wrap a ZPage so every screen root carries data-testid="<ID>" and the module-scope class .zh.
export function Page({ id, className = "", ...p }) { return <div data-testid={id}><ZPage {...p} className={`zh ${className}`} /></div>; }

// Own header (back + title + optional right slot) for screens whose proof puts extra things beside the title.
export function Head({ title, onBack, right, pill }) {
  return (
    <div className="zk-head"><div className="l">{onBack && <button type="button" className="zk-ib" aria-label="Back" onClick={onBack}>{ZI.back}</button>}<div className="t"><h1>{title}</h1></div>{pill}</div>{right && <div className="r">{right}</div>}</div>
  );
}

export const firstName = (ctx) => String(ctx?.user?.full_name || ctx?.user?.name || ctx?.user?.display_name || "").trim().split(/\s+/)[0] || "";
export const signedIn = (ctx) => Boolean(ctx?.user);

// Only render images that are http(s) or same-API paths.
export function safeImg(src, apiBase = "") {
  const s = String(src || ""); if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith("/api/")) return `${String(apiBase || "").replace(/\/+$/, "")}${s}`;
  return "";
}

// ---- per-viewer conveniences (localStorage, guarded) ----
export function lsGet(key, fallback) { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; } }
export function lsSet(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } }

export const HOME_SECTION_DEFS = [
  ["continue", "Continue"], ["today", "Today for you"], ["quote", "Daily Quote"], ["following", "Following updates"], ["stories", "Stories"],
  ["hype", "Hype & Tips"], ["shop", "Shop offers"], ["work", "Work nearby"], ["learn", "Learn & Earn"], ["affairs", "Current affairs"],
];
const DEFAULT_OFF = ["shop", "affairs"];
export const HOME_LAYOUT_KEY = "howdi.zen.homeLayout";
export function loadHomeLayout() {
  const saved = lsGet(HOME_LAYOUT_KEY, null);
  const ids = HOME_SECTION_DEFS.map((d) => d[0]);
  if (saved && Array.isArray(saved.order)) {
    const order = [...saved.order.filter((i) => ids.includes(i)), ...ids.filter((i) => !saved.order.includes(i))];
    return { order, off: Array.isArray(saved.off) ? saved.off.filter((i) => ids.includes(i)) : DEFAULT_OFF };
  }
  return { order: ids, off: DEFAULT_OFF };
}

export const clock = (iso) => { const t = Date.parse(iso || ""); if (!Number.isFinite(t)) return ""; const d = new Date(t); const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }).replace(" ", " ").toLowerCase();
  return Math.abs(now - d) < 6 * 864e5 ? d.toLocaleDateString("en-IN", { weekday: "short" }) : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }); };
export const isToday = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) && new Date(t).toDateString() === new Date().toDateString(); };

export function Skel({ w = "100%", h = 14, r = 10, style }) { return <div className="zh-skel" style={{ width: w, height: h, borderRadius: r, ...style }} aria-hidden="true" />; }

// Account-data loader for signed-in screens: load() -> promise. status "guest" when no account is signed in (the caller shows its own sign-in prompt).
// R1: every result is stamped with the account it was loaded for. Another account's data is never returned, not even in the first frame after a switch.
export function useApi(ctx, load, deps = []) {
  // Q-012B: sign-in responses carry no id and a new account has no public handle yet, so the key falls back to the fields the server sends.
  const key = signedIn(ctx) ? accountKeyOf(ctx.user) : "";
  const [st, setSt] = useState({ key: null, status: "loading", data: null, error: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!key) { setSt({ key: "", status: "guest", data: null, error: null }); return undefined; }
    let live = true;
    setSt((s) => ({ key, status: "loading", data: s.key === key ? s.data : null, error: null })); // a reload keeps its own account's data only
    Promise.resolve().then(load).then((data) => { if (live) setSt({ key, status: "ready", data, error: null }); }).catch((error) => { if (live) setSt({ key, status: "error", data: null, error }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ctx, tick, ...deps]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  if (!key) return { status: "guest", data: null, error: null, reload };
  if (st.key !== key) return { status: "loading", data: null, error: null, reload };
  return { status: st.status, data: st.data, error: st.error, reload };
}

// Honest error copy: offline, timeout, the server's own message, or a plain fallback. Never implies a save that did not happen.
export function errText(e, fallback = "Something went wrong. Try again.") {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "You're offline. Check your connection and try again.";
  if (e?.timedOut) return "This is taking too long. Check your connection and try again.";
  if (e?.sent && !e?.status) return "We couldn't confirm this. Reload to check before trying again.";
  return e?.message || fallback;
}
