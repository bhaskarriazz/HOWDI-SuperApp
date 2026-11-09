// HOWDI Zen v2 shared UI kit — every approved Zen v2 screen outside Connect is built from these pieces so that spacing, radii,
// colours and states match the Design canvas proofs (project/<ID>.dc.html, scratchpad/proofs/z/gallery/screens/<ID>.png).
// Tokens: cobalt #1F5AF6 · ink #0D1A3A · ink2 #22304F · soft #E8EFFF · tile #DBE6FF · page #F3F6FC · line #E1E8F4 · line2 #D3DDEF · muted #5A6784.
// Red only for destructive actions (SOS, Cancel, Clear). 18px cards. Inter. Header + six-item dock come from the shell and never change.
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useZenPageTop } from "../connect/zenPage.js";
import "./zen-kit.css";
import "./zen-glow.css";

const sv = (d, o = {}) => <svg width={o.s || 20} height={o.s || 20} viewBox="0 0 24 24" fill="none" stroke={o.stroke || "currentColor"} strokeWidth={o.w || 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
export const ZI = {
  back: sv(<path d="M15 6l-6 6 6 6" />, { s: 22, w: 1.9 }), chev: sv(<path d="M9 6l6 6-6 6" />, { s: 16, w: 2 }), down: sv(<path d="M6 9l6 6 6-6" />, { s: 16, w: 2 }),
  check: sv(<path d="M5 12.5l4.5 4.5L19 7.5" />, { w: 2.2 }), plus: sv(<path d="M12 5v14M5 12h14" />, { w: 2 }), minus: sv(<path d="M5 12h14" />, { w: 2 }), x: sv(<path d="M6 6l12 12M18 6L6 18" />, { w: 2 }),
  search: sv(<><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>), mic: sv(<><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0014 0M12 18v3" /></>),
  camera: sv(<><path d="M4 8h3l1.5-2h7L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>), photo: sv(<><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><circle cx="9" cy="10" r="1.8" /><path d="M20.5 15.5l-5-5-9 9" /></>),
  bag: sv(<><path d="M5 8h14l-1 12H6z" /><path d="M9 8V6a3 3 0 016 0v2" /></>), shield: sv(<><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" /><path d="M9 12l2 2 4-4" /></>),
  lock: sv(<><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>), pin: sv(<><path d="M12 21s-6-5.2-6-10a6 6 0 0112 0c0 4.8-6 10-6 10z" /><circle cx="12" cy="11" r="2.2" /></>),
  clock: sv(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>), home: sv(<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />), book: sv(<><path d="M4 5.5C6 4.5 9 4.5 12 6c3-1.5 6-1.5 8-.5V19c-2-1-5-1-8 .5-3-1.5-6-1.5-8-.5z" /><path d="M12 6v13" /></>),
  user: sv(<><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c.5-4 3.5-6 7-6s6.5 2 7 6" /></>), users: sv(<><circle cx="9" cy="9" r="3" /><circle cx="17" cy="10" r="2.4" /><path d="M3.5 19c.5-3.5 2.8-5 5.5-5s5 1.5 5.5 5M15 15c2.5-.2 4.5 1 5 4" /></>),
  bell: sv(<><path d="M6 17V11a6 6 0 0112 0v6l1.5 2h-15z" /><path d="M10 21h4" /></>), msg: sv(<path d="M4 5h16v11H9l-5 4z" />), flag: sv(<><path d="M5 21V4" /><path d="M5 5h12l-2 4 2 4H5" /></>),
  star: sv(<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9L3.5 9.7l5.9-.8z" />), phone: sv(<path d="M6 4h4l1.5 4.5-2.3 1.4a11 11 0 005 5l1.4-2.3L20 14v4a2 2 0 01-2 2A14 14 0 014 6a2 2 0 012-2z" />),
  send: sv(<><path d="M21 4L10 15" /><path d="M21 4l-6.5 17-3.5-8-8-3.5z" /></>), share: sv(<><path d="M4 13v6h16v-6" /><path d="M12 3v12" /><path d="M8 7l4-4 4 4" /></>), download: sv(<><path d="M12 3v12" /><path d="M8 11l4 4 4-4" /><path d="M4 19h16" /></>),
  spark: sv(<path d="M12 3.5l1.8 5.2 5.2 1.8-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8z" />), wallet: sv(<><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M16 12.5h3" /></>), card: sv(<><rect x="3" y="6" width="18" height="12" rx="2.5" /><path d="M3 10h18" /></>),
  bike: sv(<><circle cx="6" cy="16" r="3" /><circle cx="18" cy="16" r="3" /><path d="M6 16l4-8h4l4 8M10 8H8" /></>), car: sv(<><path d="M4 16V12l2-5h12l2 5v4z" /><circle cx="8" cy="16" r="1.6" /><circle cx="16" cy="16" r="1.6" /></>),
  tool: sv(<path d="M14.5 6a4 4 0 00-5 5L4 16.5 7.5 20l5.5-5.5a4 4 0 005-5l-2.5 2.5-2.5-.5-.5-2.5z" />), bolt: sv(<path d="M13 3L5 13h6l-1 8 8-10h-6z" />), settings: sv(<><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /></>),
  eye: sv(<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>), trend: sv(<><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></>), doc: sv(<><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /><path d="M9 12h6M9 16h6" /></>),
  qr: sv(<><rect x="4" y="4" width="6" height="6" /><rect x="14" y="4" width="6" height="6" /><rect x="4" y="14" width="6" height="6" /><path d="M14 14h3v3M20 14v6M14 20h3" /></>), globe: sv(<><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17" /></>),
  heart: sv(<path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z" />), cart: sv(<><path d="M3 4h3l2 11h10l2-8H7" /><circle cx="9" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></>),
  alert: sv(<><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17v.5" /></>), info: sv(<><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8v.5" /></>), refresh: sv(<><path d="M20 12a8 8 0 10-2.4 5.7" /><path d="M20 5v6h-6" /></>),
  filter: sv(<path d="M4 6h16M7 12h10M10 18h4" />), sort: sv(<><path d="M8 4v16M4 16l4 4 4-4M16 20V4M12 8l4-4 4 4" /></>), nav: sv(<path d="M4 11l16-7-7 16-2-7z" />), play: sv(<path d="M8 5l11 7-11 7z" />),
  hand: sv(<><path d="M8 12V6.5a1.5 1.5 0 013 0V11M11 11V5a1.5 1.5 0 013 0v6M14 11V6.5a1.5 1.5 0 013 0V14c0 4-2 6-5.5 6S6 17.5 6 14v-2a1.5 1.5 0 013 0" /></>), edit: sv(<><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></>),
  trash: sv(<><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></>), mail: sv(<><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M4 7l8 6 8-6" /></>), dots: sv(<><circle cx="5" cy="12" r="1.4" fill="currentColor" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /><circle cx="19" cy="12" r="1.4" fill="currentColor" /></>),
  store: sv(<><path d="M4 9l1.5-5h13L20 9" /><path d="M4 9a3 3 0 006 0 3 3 0 006 0 3 3 0 004 0V20H4z" /></>), cap: sv(<><path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5" /></>), briefcase: sv(<><rect x="3.5" y="7" width="17" height="12" rx="2.5" /><path d="M9 7V5h6v2M3.5 12.5h17" /></>),
  route: sv(<><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h6a3 3 0 000-6h-4a3 3 0 010-6h6" /></>), calendar: sv(<><rect x="4" y="5" width="16" height="15" rx="2.5" /><path d="M4 10h16M9 3v4M15 3v4" /></>), award: sv(<><circle cx="12" cy="9" r="5" /><path d="M9 13.5L8 21l4-2 4 2-1-7.5" /></>),
};

// ---- toast ---------------------------------------------------------------------------------------------------------------------------------
export function useToast() {
  const [t, setT] = useState(""); const timer = useRef(null);
  const say = useCallback((m) => { setT(m); clearTimeout(timer.current); timer.current = setTimeout(() => setT(""), 3000); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [t ? <div className="zk-toast" role="status">{t}</div> : null, say];
}

// ---- router ----------------------------------------------------------------------------------------------------------------------------------
// screens: { ID: Component } — each gets { go, back, params, ctx, say }. A deep link `#zen=SH03` (or SH03?x=1) jumps to a screen (used by the tests).
const Ctx = createContext(null); export const useZen = () => useContext(Ctx);
const ZEN_STACKS = new Map(); // last in-app stack per module (memory only), used by ctx.resume
export const zenForgetStacks = () => ZEN_STACKS.clear(); // a new sign-in must not restore the previous account's screens
// R3-B shell bridge (memory only). ACTIVE = the mounted Zen module, so the shell's single Back path (appBack: in-app Back, browser Back,
// swipe-back) and its leave-guards can reach it. SHEETS = open ZSheets, top-most last (Escape / Back close only the top one).
let ACTIVE = null; const SHEETS = [];
export const zenCloseTopSheet = () => { const t = SHEETS[SHEETS.length - 1]; if (!t) return false; t.close(); return true; };
// Shell Back for the active module: top sheet → one screen back (dirty-guarded). Returns true when something was handled.
export const zenAppBack = () => { if (zenCloseTopSheet()) return true; if (ACTIVE && ACTIVE.depth() > 1) { ACTIVE.back(); return true; } return false; };
// Leaving the active module (dock, header, openArea/openZen/openAccount, exit): run proceed now, or after "Discard changes" if the screen is dirty.
export const zenGuardLeave = (proceed) => (ACTIVE ? ACTIVE.guard(proceed) : proceed());
// Same-module entry (e.g. header Notifications while on Zen Home): push inside the mounted module instead of remounting it.
export const zenPushInActive = (area, id, params) => { if (!ACTIVE || ACTIVE.area !== area || !ACTIVE.has(id)) return false; ACTIVE.guard(() => ACTIVE.go(id, params || {})); return true; };
export const zenActiveArea = () => ACTIVE?.area || null;
export function ZenModule({ screens, initial, ctx = {}, area = "" }) {
  const fromHash = () => { const m = /zen=([A-Za-z0-9_-]+)/.exec(window.location.hash || ""); return m && screens[m[1]] ? m[1] : null; };
  // Initial stack, in priority order: URL deep link (#zen=ID, review/tests) › ctx.entry (screen chosen by a real in-app tap, R3 N1)
  // › ctx.resume (returning to this module after Back from another module: restore its last stack) › the module root.
  const [stack, setStack] = useState(() => {
    const h = fromHash(); if (h) return [{ id: h, params: {} }];
    if (ctx.entry && screens[ctx.entry]) return [{ id: ctx.entry, params: ctx.entryParams || {} }];
    if (ctx.resume && ZEN_STACKS.get(area)?.length) return ZEN_STACKS.get(area);
    return [{ id: initial, params: {} }];
  });
  useEffect(() => { if (area) ZEN_STACKS.set(area, stack); }, [area, stack]);
  useEffect(() => { const h = () => { const id = fromHash(); if (id) setStack([{ id, params: {} }]); }; window.addEventListener("hashchange", h); return () => window.removeEventListener("hashchange", h); }, []); // eslint-disable-line
  const go = useCallback((id, params = {}) => setStack((s) => [...s, { id, params }]), []);
  const replace = useCallback((id, params = {}) => setStack((s) => [...s.slice(0, -1), { id, params }]), []);
  const home = useCallback(() => setStack([{ id: initial, params: {} }]), [initial]);
  const stackRef = useRef(stack); stackRef.current = stack;
  // R3-B R8 dirty-form guard: the current screen registers unsaved input (useDirtyGuard); any leave asks "Discard changes?" first.
  const dirtyRef = useRef(false); const [confirm, setConfirm] = useState(null);
  const setDirty = useCallback((d) => { dirtyRef.current = Boolean(d); }, []);
  const guard = useCallback((proceed) => { if (!dirtyRef.current) { proceed(); return; } setConfirm({ proceed }); }, []);
  // Back pops the stack; on the root it hands over to the shell (ctx.exit → where the person came from). Kept out of the state
  // updater so StrictMode's double-invoked updaters can't call exit twice.
  const rawBack = useCallback(() => { if (stackRef.current.length > 1) setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)); else ctx.exit?.(); }, [ctx]);
  const back = useCallback(() => guard(rawBack), [guard, rawBack]);
  useEffect(() => {
    const me = { area, depth: () => stackRef.current.length, back, guard, go, has: (id) => Boolean(screens[id]) };
    ACTIVE = me; return () => { if (ACTIVE === me) ACTIVE = null; };
  }, [area, back, guard, go, screens]);
  const cur = stack[stack.length - 1]; const Screen = screens[cur.id] || screens[initial];
  useEffect(() => { dirtyRef.current = false; }, [cur.id, stack.length]); // a new screen starts clean
  const [toastEl, say] = useToast();
  const prevId = stack.length > 1 ? stack[stack.length - 2].id : null; // R3-B R10: lets a screen return (back) instead of pushing a copy of the screen below
  const value = useMemo(() => ({ go, back, replace, home, say, ctx, depth: stack.length, id: cur.id, prevId, setDirty }), [go, back, replace, home, say, ctx, stack.length, cur.id, prevId, setDirty]);
  const keep = () => setConfirm(null);
  const discard = () => { const p = confirm?.proceed; dirtyRef.current = false; setConfirm(null); p?.(); };
  return <Ctx.Provider value={value}><div className="zen-host" data-zen-area={area} data-zen-screen={cur.id}><Screen key={cur.id + stack.length} {...value} params={cur.params} /></div>{toastEl}
    {confirm && <ZSheet title="Discard changes?" sub="Your changes on this screen haven't been saved." onClose={keep}>
      <div className="zk-confirm" data-testid="zen-discard"><ZBtn kind="sec" onClick={keep}>Keep editing</ZBtn><ZBtn kind="danger" onClick={discard}>Discard changes</ZBtn></div>
    </ZSheet>}</Ctx.Provider>;
}
// Screens with user input call useDirtyGuard(hasUnsavedInput). Cleared automatically when the screen changes or unmounts.
export function useDirtyGuard(dirty) {
  const z = useContext(Ctx); const set = z?.setDirty;
  useEffect(() => { set?.(dirty); }, [dirty, set]);
  useEffect(() => () => set?.(false), [set]);
}
// Root Back (R5): only when this module was entered from somewhere it can return to (ctx.hasExit) and the screen is the module root.
export function useRootBack() { const z = useContext(Ctx); return z && z.depth === 1 && z.ctx?.hasExit ? z.back : undefined; }

// ---- page frame ------------------------------------------------------------------------------------------------------------------------------
// Root screens of a pillar: <ZPage kicker="SHOP" title="Handmade, nearby">; inner screens: <ZPage title="Bag" sub="Basket Delight · 2 items" onBack>.
export function ZPage({ title, kicker, sub, onBack, rootBack: rootBackProp, right, dark, children, className = "", foot, bare }) {
  const top = useZenPageTop(true);
  // R3B-C2 contextual return: a pillar root entered from another screen (the return stack has a caller) shows the approved T01-style Back
  // to that caller; entered from the dock it keeps its approved root head (no Back). rootBack={false} opts a screen out.
  const autoBack = useRootBack(); const rootBack = rootBackProp === false ? undefined : rootBackProp || autoBack;
  return (
    <div className={`zk zk-page${dark ? " zk-dark" : ""} ${className}`} style={{ top }} role="region" aria-label={title}>
      <div className="zk-in">
        {!bare && (onBack ? <div className="zk-head"><div className="l"><button className="zk-ib" aria-label="Back" onClick={onBack}>{ZI.back}</button><div className="t"><h1>{title}</h1>{sub && <small>{sub}</small>}</div></div>{right && <div className="r">{right}</div>}</div>
          : <div className="zk-root-head">{rootBack && <button className="zk-ib zk-rootback" aria-label="Back" onClick={rootBack}>{ZI.back}</button>}<div>{kicker && <span className="zk-kick">{kicker}</span>}<h1>{title}</h1>{sub && <small>{sub}</small>}</div>{right && <div className="r">{right}</div>}</div>)}
        {children}
      </div>
      {foot}
    </div>
  );
}

// ---- building blocks -------------------------------------------------------------------------------------------------------------------------
const cx = (...a) => a.filter(Boolean).join(" ");
export const ZSection = ({ title, action, onAction, children, className }) => <section className={cx("zk-sec", className)}>{(title || action) && <div className="zk-sec-h">{title && <h2>{title}</h2>}{action && <button className="zk-link" onClick={onAction}>{action}</button>}</div>}{children}</section>;
export const ZCard = ({ children, className, pad = true, onClick, as = "div", ...r }) => createElement(onClick ? "button" : as, { className: cx("zk-card", !pad && "np", onClick && "tap", className), onClick, type: onClick ? "button" : undefined, ...r }, children);
export const ZPill = ({ children, kind, className }) => <span className={cx("zk-pill", kind, className)}>{children}</span>;
export const ZPreview = ({ children = "Preview" }) => <span className="zk-pill prev">{children}</span>;
export function ZBtn({ kind = "pri", children, icon, full = true, className, ...r }) { return <button type="button" className={cx("zk-btn", kind, full && "full", className)} {...r}>{icon}{children}</button>; }
export function ZLink({ children, className, ...r }) { return <button type="button" className={cx("zk-link", className)} {...r}>{children}</button>; }
export function ZRow({ icon, avatar, title, sub, right, onClick, chev, className, tile }) {
  const inner = <>{(icon || avatar) && <span className={cx("zk-ric", tile !== false && "tile", avatar && "av")}>{avatar || icon}</span>}<span className="zk-rt"><b>{title}</b>{sub && <small>{sub}</small>}</span>{right != null && <span className="zk-rr">{right}</span>}{chev && <span className="zk-rch">{ZI.chev}</span>}</>;
  return onClick ? <button type="button" className={cx("zk-row", className)} onClick={onClick}>{inner}</button> : <div className={cx("zk-row", className)}>{inner}</div>;
}
export const ZList = ({ children, className }) => <div className={cx("zk-card zk-list", className)}>{children}</div>;
export function ZChips({ items, value, onChange, scroll, className, multi }) {
  return <div className={cx("zk-chips", scroll && "scroll", className)} role={multi ? "group" : "radiogroup"}>{items.map((it) => { const [k, l] = Array.isArray(it) ? it : [it, it]; const on = multi ? (value || []).includes(k) : value === k;
    return <button type="button" key={k} role={multi ? undefined : "radio"} aria-checked={multi ? undefined : on} aria-pressed={multi ? on : undefined} className={on ? "on" : ""} onClick={() => onChange?.(k)}>{l}</button>; })}</div>;
}
export function ZSeg({ items, value, onChange, className }) { return <div className={cx("zk-seg", className)} role="tablist">{items.map(([k, l]) => <button type="button" role="tab" key={k} aria-selected={value === k} onClick={() => onChange?.(k)}>{l}</button>)}</div>; }
export function ZTabs({ items, value, onChange }) { return <div className="zk-tabs" role="tablist">{items.map(([k, l]) => <button type="button" role="tab" key={k} aria-selected={value === k} onClick={() => onChange?.(k)}>{l}</button>)}</div>; }
export function ZToggle({ on, onChange, label, disabled }) { return <button type="button" role="switch" aria-checked={Boolean(on)} aria-label={label} disabled={disabled} className="zk-toggle" onClick={() => onChange?.(!on)}><i /></button>; }
export function ZRadio({ items, value, onChange, className }) { return <div className={cx("zk-card zk-list", className)} role="radiogroup">{items.map(([k, l, sub, right]) => <button type="button" key={k} role="radio" aria-checked={value === k} className="zk-row radio" onClick={() => onChange?.(k)}><span className="zk-dot" /><span className="zk-rt"><b>{l}</b>{sub && <small>{sub}</small>}</span>{right && <span className="zk-rr">{right}</span>}</button>)}</div>; }
export function ZCheck({ checked, onChange, children, disabled }) { return <label className={cx("zk-check", disabled && "off")}><input type="checkbox" checked={Boolean(checked)} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} /><span className="zk-cb" /><span>{children}</span></label>; }
export function ZField({ label, hint, children, className }) { return <label className={cx("zk-field", className)}>{label && <span className="zk-fl">{label}</span>}{children}{hint && <small className="zk-fh">{hint}</small>}</label>; }
export const ZInput = (p) => <input className="zk-input" {...p} />;
export const ZArea = (p) => <textarea className="zk-input zk-area" rows={3} {...p} />;
export function ZSearch({ value, onChange, placeholder, onSubmit, onMic, className }) { return <form className={cx("zk-search", className)} onSubmit={(e) => { e.preventDefault(); onSubmit?.(value); }}>{ZI.search}<input value={value} onChange={(e) => onChange?.(e.target.value)} placeholder={placeholder} aria-label={placeholder} />{onMic && <button type="button" aria-label="Voice" onClick={onMic}>{ZI.mic}</button>}</form>; }
export const ZNote = ({ children, kind = "info", icon, className }) => <p className={cx("zk-note", kind, className)} role={kind === "err" ? "alert" : "status"}>{icon || (kind === "lock" ? ZI.lock : kind === "shield" ? ZI.shield : kind === "info" ? ZI.info : null)}<span>{children}</span></p>;
export const ZPhoto = ({ label, src, ratio = "16/9", className, children }) => <div className={cx("zk-photo", className)} style={{ aspectRatio: ratio }}>{src ? <img src={src} alt="" /> : label ? <span>[{label}]</span> : null}{children}</div>;
export const ZAvatar = ({ name = "H", src, size = 40, ring }) => <span className={cx("zk-av", ring && "ring")} style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}>{src ? <img src={src} alt="" /> : String(name).trim().slice(0, 1).toUpperCase()}</span>;
export const ZStat = ({ label, value, className }) => <div className={cx("zk-stat", className)}><small>{label}</small><b>{value}</b></div>;
export const ZMoney = ({ children, className }) => <b className={cx("zk-money", className)}>{children}</b>;
export const ZHero = ({ kick, title, children, action, onAction, sub, className }) => <div className={cx("zk-hero", className)}>{kick && <small className="k">{kick}</small>}{title && <h2>{title}</h2>}{children}{(sub || action) && <div className="f">{sub && <small>{sub}</small>}{action && <button type="button" onClick={onAction}>{action}</button>}</div>}</div>;
export const ZTeal = ({ kick, value, sub, onClick, className }) => <button type="button" className={cx("zk-teal", className)} onClick={onClick}>{kick && <small>{kick}</small>}<b>{value}</b>{sub && <span>{sub}</span>}{onClick && ZI.chev}</button>;
export function ZProgress({ pct = 0, className, label }) { const v = Math.max(0, Math.min(100, Math.round(pct))); return <div className={cx("zk-prog", className)} role="progressbar" aria-label={label || "Progress"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}><i style={{ width: `${v}%` }} /></div>; }
// ZSteps: default render unchanged (M09/W09 proofs). Opt-in `check` adds ✓ before done labels; `tone` picks which label is accented,
// matching the two approved variants: "done-accent" (BZ01 proof: done = cobalt ✓, current = bold ink) and "current-accent" (G09 proof: done = ink ✓, current = cobalt).
export function ZSteps({ steps, current = 0, check = false, tone }) { return <div className={cx("zk-steps", check && "chk", tone && `t-${tone}`)}>{steps.map((s, i) => <div key={s} className={cx(i < current && "done", i === current && "cur")} aria-current={i === current ? "step" : undefined}><i />{check && i < current ? <span className="lbl"><b className="ck" aria-hidden="true">{ZI.check}</b>{s}</span> : s}</div>)}</div>; }
export function ZTimeline({ items }) { return <ol className="zk-tl">{items.map((it, i) => <li key={i} className={it.done ? "done" : it.now ? "now" : ""}><i>{it.done ? ZI.check : null}</i><span><b>{it.title}</b>{it.sub && <small>{it.sub}</small>}</span>{it.time && <em>{it.time}</em>}</li>)}</ol>; }
export function ZKeyVal({ rows, className }) { return <div className={cx("zk-kv", className)}>{rows.map(([k, v, strong], i) => <div key={i} className={strong ? "strong" : ""}><span>{k}</span><b>{v}</b></div>)}</div>; }
const FOCUSABLE_SEL = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
export function ZSheet({ title, sub, onClose, children }) {
  // R3-B: registered in SHEETS so Escape and the shell Back close only the top-most sheet (one layer per key/gesture).
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const FOCUSABLE_SEL = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const sectionRef = useRef(null);
  useEffect(() => {
    const usable = (el) => el?.isConnected && !el.matches?.(':disabled') && !el.closest?.('[inert], [hidden], [aria-hidden="true"]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
    const focusables = () => Array.from(sectionRef.current?.querySelectorAll(FOCUSABLE_SEL) || []).filter(usable);
    const focusInside = () => (focusables()[0] || sectionRef.current)?.focus?.({ preventScroll: true });
    const me = { close: () => closeRef.current?.(), section: () => sectionRef.current, focusInside };
    // R2: remember the opener, move focus into the sheet, and restore it on close (only if it is still in the document).
    const opener = typeof document !== "undefined" ? document.activeElement : null;
    SHEETS.push(me);
    const first = focusables()[0] || sectionRef.current;
    if (first && !sectionRef.current?.contains(document.activeElement)) first.focus?.({ preventScroll: true });
    const k = (e) => {
      if (SHEETS[SHEETS.length - 1] !== me) return; // only the top-most sheet handles keys (nested sheets, background dialogs)
      if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); me.close(); return; }
      if (e.key !== "Tab" || !sectionRef.current) return;
      // Tab / Shift+Tab stay inside the top-most sheet: wrap at the ends, and pull focus back in if it has escaped.
      const list = focusables();
      if (!list.length) { e.preventDefault(); sectionRef.current.focus?.(); return; }
      const idx = list.indexOf(document.activeElement);
      const outside = !sectionRef.current.contains(document.activeElement);
      if (outside || (e.shiftKey && idx <= 0)) { e.preventDefault(); list[list.length - 1].focus(); }
      else if (!e.shiftKey && idx === list.length - 1) { e.preventDefault(); list[0].focus(); }
    };
    let redirecting = false;
    const containFocus = (e) => {
      if (redirecting || SHEETS[SHEETS.length - 1] !== me || !sectionRef.current || sectionRef.current.contains(e.target)) return;
      redirecting = true;
      try { focusInside(); } finally { redirecting = false; }
    };
    document.addEventListener("focusin", containFocus);
    window.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("focusin", containFocus);
      window.removeEventListener("keydown", k);
      const wasTop = SHEETS[SHEETS.length - 1] === me;
      const i = SHEETS.indexOf(me); if (i >= 0) SHEETS.splice(i, 1);
      if (!wasTop) return;
      const parent = SHEETS[SHEETS.length - 1];
      if (usable(opener) && typeof opener.focus === "function" && (!parent || parent.section()?.contains(opener))) opener.focus({ preventScroll: true });
      if (parent && !parent.section()?.contains(document.activeElement)) parent.focusInside();
    };
  }, []);
  return createPortal(<div className="zk zk-sheet-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}><section ref={sectionRef} tabIndex={-1} className="zk-sheet" role="dialog" aria-modal="true" aria-label={title}><i className="zk-grab" /><div className="zk-sheet-h"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button className="zk-ib" aria-label="Close" onClick={onClose}>{ZI.x}</button></div>{children}</section></div>, document.body);
}
// A ZMap is a quiet stylised map tile (no tiles are fetched) — used by Move; pass children for pins/routes (absolute, % coordinates).
export const ZMap = ({ children, className, label }) => <div className={cx("zk-map", className)} role="img" aria-label={label || "Map preview"}><svg viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden="true"><path d="M0 60h400M0 130h400M80 0v220M200 0v220M310 0v220" /></svg>{children}</div>;
export const ZBar = ({ values, labels, max, className }) => { const m = max || Math.max(1, ...values); return <div className={cx("zk-bars", className)}>{values.map((v, i) => <div key={i}><i style={{ height: `${Math.round((v / m) * 100)}%` }} /><small>{labels?.[i] ?? ""}</small></div>)}</div>; };

// Honest unavailable / preview states: a screen whose backend does not exist calls <ZPreviewBanner/> once at the top and uses say("…") on actions.
export const ZPreviewBanner = ({ children = "Preview — this isn't connected yet. Nothing is saved or sent." }) => <ZNote kind="info" className="prev">{children}</ZNote>;
export const money = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
