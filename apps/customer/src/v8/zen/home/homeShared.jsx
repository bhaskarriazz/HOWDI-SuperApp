// Shared helpers for the Zen V2 Home / Global module (G01, G03–G19).
import { ZPage, ZI } from "../ZenKit.jsx";
import "./home.css";

// Wrap a ZPage so every screen root carries data-testid="<ID>" and the module-scope class .zh.
export function Page({ id, className = "", ...p }) {
  return (
    <div data-testid={id} style={{ position: "fixed", inset: 0, pointerEvents: "none" }}>
      <div style={{ pointerEvents: "auto", width: "100%", height: "100%" }}>
        <ZPage {...p} data-testid={id} className={`zh ${className}`} />
      </div>
    </div>
  );
}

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
  ["today", "Today for you"], ["continue", "Continue your journey"], ["circle", "Your circle"], ["recommendations", "Recommended for you"],
  ["quote", "Daily Quote"], ["following", "Following updates"], ["stories", "Stories"],
  ["hype", "Hype & Tips"], ["shop", "Shop offers"], ["work", "Work nearby"], ["learn", "Learn & Earn"], ["affairs", "Current affairs"],
];
const DEFAULT_OFF = ["quote", "following", "stories", "hype", "shop", "work", "learn", "affairs"];
export const HOME_LAYOUT_KEY = "howdi.zen.homeLayout";
export function getHomeLayoutKey(accountRef) {
  if (!accountRef || accountRef === "guest") return HOME_LAYOUT_KEY;
  const ref = String(accountRef).trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "_");
  return `${HOME_LAYOUT_KEY}:${ref}`;
}

export function loadHomeLayout(accountRef) {
  const key = getHomeLayoutKey(accountRef);
  const saved = lsGet(key, null) || lsGet(HOME_LAYOUT_KEY, null);
  const ids = HOME_SECTION_DEFS.map((d) => d[0]);
  if (saved && Array.isArray(saved.order)) {
    const order = [...saved.order.filter((i) => ids.includes(i)), ...ids.filter((i) => !saved.order.includes(i))];
    return { order, off: Array.isArray(saved.off) ? saved.off.filter((i) => ids.includes(i)) : DEFAULT_OFF };
  }
  return { order: ids, off: DEFAULT_OFF };
}

export function saveHomeLayout(layout, accountRef) {
  const key = getHomeLayoutKey(accountRef);
  lsSet(key, layout);
  lsSet(HOME_LAYOUT_KEY, layout);
}

export const clock = (iso) => { const t = Date.parse(iso || ""); if (!Number.isFinite(t)) return ""; const d = new Date(t); const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }).replace(" ", " ").toLowerCase();
  return Math.abs(now - d) < 6 * 864e5 ? d.toLocaleDateString("en-IN", { weekday: "short" }) : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }); };
export const isToday = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) && new Date(t).toDateString() === new Date().toDateString(); };

export function Skel({ w = "100%", h = 14, r = 10, style }) { return <div className="zh-skel" style={{ width: w, height: h, borderRadius: r, ...style }} aria-hidden="true" />; }
