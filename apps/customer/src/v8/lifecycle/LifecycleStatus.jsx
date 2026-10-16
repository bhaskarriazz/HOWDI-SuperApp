import { useLayoutEffect, useRef } from "react";
import { emptyLine, loadingLine, messageFor } from "./messages.js";
import { showRetry } from "./machine.js";
import { dismissConnectionNotice } from "./connection.js";
import { useConnection } from "./useLifecycle.js";
import "./lifecycle.css";

const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };
const ICONS = {
  spin: <><circle cx="12" cy="12" r="9" opacity=".25" /><path className="lc-spin" d="M12 3a9 9 0 0 1 9 9" /></>,
  refresh: <g className="lc-slow"><path d="M20 11a8 8 0 0 0-14-4" /><path d="M4 4v4h4" /><path d="M4 13a8 8 0 0 0 14 4" /><path d="M20 20v-4h-4" /></g>,
  wifi: <><path d="M2 9a15 15 0 0 1 20 0" /><path d="M5.5 12.5a10 10 0 0 1 13 0" /><path d="M9 16a5 5 0 0 1 6 0" /><circle cx="12" cy="19.5" r="1" /></>,
  wifiOff: <><path d="M2 9a15 15 0 0 1 20 0" /><path d="M5.5 12.5a10 10 0 0 1 13 0" /><path d="M9 16a5 5 0 0 1 6 0" /><circle cx="12" cy="19.5" r="1" /><path d="M3 3l18 18" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  alert: <><path d="M12 3l10 18H2z" /><path d="M12 10v5" /><circle cx="12" cy="18" r=".6" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l3 3 5-6" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><circle cx="12" cy="8" r=".6" /></>,
  inbox: <><path d="M3 13l3-8h12l3 8v6H3z" /><path d="M3 13h5l1 3h6l1-3h5" /></>,
  page: <><path d="M5 5h14v14H5z" /><path d="M12 5v14" opacity=".5" /><path className="lc-ln" d="M7.5 9h2.5" /><path className="lc-ln2" d="M7.5 13h2.5" /><path className="lc-ln" d="M14 9h2.5" /><path className="lc-ln2" d="M14 13h2.5" /></>,
};

export function StatusIcon({ name = "info", size = 28 }) {
  return <svg className="lc-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...P}>{ICONS[name] || ICONS.info}</svg>;
}

// Pillar motifs: small CSS-only SVG loops. The dock icons are never reused or changed.
const MOTIFS = {
  connect: <><path d="M22 28h76a8 8 0 0 1 8 8v40a8 8 0 0 1-8 8H56l-18 16V84H22a8 8 0 0 1-8-8V36a8 8 0 0 1 8-8z" /><circle className="lc-f lc-d1" cx="42" cy="56" r="5" /><circle className="lc-f lc-d2" cx="60" cy="56" r="5" /><circle className="lc-f lc-d3" cx="78" cy="56" r="5" /></>,
  shop: <><path d="M30 44h60l6 56H24z" /><path d="M44 44v-8a16 16 0 0 1 32 0v8" /><circle className="lc-fc lc-drop" cx="60" cy="72" r="7" /></>,
  spark: <><circle className="lc-r1" cx="60" cy="60" r="34" /><circle className="lc-r2" cx="60" cy="60" r="34" /><path className="lc-fc lc-tw" d="M60 40l5 15 15 5-15 5-5 15-5-15-15-5 15-5z" /></>,
  move: <><path d="M20 82c24-4 28-34 52-30s22 24 32 14" strokeDasharray="3 7" opacity=".7" /><circle className="lc-fc lc-trav" cx="20" cy="82" r="6" /></>,
  work: <><rect className="lc-f lc-b1" x="26" y="58" width="20" height="40" rx="4" /><rect className="lc-f lc-b2" x="50" y="40" width="20" height="58" rx="4" /><rect className="lc-fc lc-b3" x="74" y="24" width="20" height="74" rx="4" /></>,
  learn: <><path d="M24 30h72v64H24z" /><path d="M60 30v64" opacity=".5" /><path className="lc-ln" d="M34 48h18" /><path className="lc-ln2" d="M34 62h18" /><path className="lc-ln" d="M68 48h18" /><path className="lc-ln2" d="M68 62h18" /></>,
  shared: <><circle className="lc-fc" cx="60" cy="60" r="12" /><circle className="lc-f lc-s lc-s1" cx="60" cy="60" r="7" /><circle className="lc-f lc-s lc-s2" cx="60" cy="60" r="7" /><circle className="lc-f lc-s lc-s3" cx="60" cy="60" r="7" /><circle className="lc-f lc-s lc-s4" cx="60" cy="60" r="7" /><circle className="lc-f lc-s lc-s5" cx="60" cy="60" r="7" /><circle className="lc-f lc-s lc-s6" cx="60" cy="60" r="7" /></>,
};

export function PillarMotif({ pillar = "shared", size = 96, label }) {
  return (
    <svg className="lc-motif" width={size} height={size} viewBox="0 0 120 120" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : "true"} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      {MOTIFS[pillar] || MOTIFS.shared}
    </svg>
  );
}

// One status component. variant: "card" (block), "inline" (one line), "banner" (strip).
// state: a catalog key. Retry is shown only when the state allows it AND the request is safe to repeat.
export function LifecycleStatus({ state, pillar = "shared", variant = "card", method = "GET", idempotent = false, onRetry, onSecondary, secondaryLabel, retryLabel = "Try again", detail, text, motif = false }) {
  if (!state) return null;
  const m = messageFor(state);
  const line = text || (state === "loading" ? loadingLine(pillar) : state === "empty" ? emptyLine(pillar) : m.text);
  const retry = typeof onRetry === "function" && showRetry(m.retry, method, { idempotent });
  const role = m.live === "assertive" ? "alert" : m.live === "polite" ? "status" : undefined;
  return (
    <div className={`lc lc-${variant} lc-${m.tone}`} role={role} data-lc-state={state}>
      <span className="lc-visual">{motif && (state === "loading" || state === "empty") ? <PillarMotif pillar={pillar} size={variant === "card" ? 88 : 36} /> : <StatusIcon name={m.icon} size={variant === "card" ? 40 : 24} />}</span>
      <div className="lc-body">
        <p className="lc-text">{line}</p>
        {detail ? <p className="lc-detail">{detail}</p> : null}
        {(retry || onSecondary) ? (
          <div className="lc-actions">
            {retry ? <button type="button" className="lc-btn lc-pri" onClick={onRetry}>{retryLabel}</button> : null}
            {onSecondary ? <button type="button" className="lc-btn lc-sec" onClick={onSecondary}>{secondaryLabel || "Not now"}</button> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

// App-level strip: offline (persistent), shaky (dismissible), back online (auto-hides, dismissible).
export function ConnectionBanner() {
  const c = useConnection();
  const key = !c.online ? "offline" : c.backOnline ? "online" : c.shaky ? "unstable" : null;
  const ref = useRef(null);
  // The banner pushes the app down instead of covering it: publish its height as --lc-banner-h and
  // flag <html> so lifecycle.css can offset the page and the fixed-position shell chrome.
  useLayoutEffect(() => {
    const root = document.documentElement;
    // Existing shell code measures the header on resize/scroll; nudge it once whenever our offset actually changes.
    const nudge = () => requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    if (!key || !ref.current) {
      if (root.classList.contains("lc-offset")) { root.classList.remove("lc-offset"); root.style.removeProperty("--lc-banner-h"); nudge(); }
      return undefined;
    }
    const el = ref.current;
    const apply = () => {
      const h = Math.ceil(el.getBoundingClientRect().height) + "px";
      if (root.style.getPropertyValue("--lc-banner-h") === h && root.classList.contains("lc-offset")) return;
      root.style.setProperty("--lc-banner-h", h); root.classList.add("lc-offset"); nudge();
    };
    apply();
    let ro = null;
    if (typeof ResizeObserver !== "undefined") { ro = new ResizeObserver(apply); ro.observe(el); }
    window.addEventListener("resize", apply);
    return () => { if (ro) ro.disconnect(); window.removeEventListener("resize", apply); };
  }, [key]);
  if (!key) return null;
  const m = messageFor(key);
  return (
    <div className="lc-banner-host" ref={ref}>
      <div className={`lc lc-banner lc-${m.tone}`} role="status" data-lc-state={key}>
        <span className="lc-visual"><StatusIcon name={m.icon} size={22} /></span>
        <p className="lc-text">{m.text}</p>
        {key !== "offline" ? <button type="button" className="lc-x" aria-label="Dismiss" onClick={dismissConnectionNotice}>×</button> : null}
      </div>
    </div>
  );
}
