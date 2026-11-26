// Founder-approved Aurora v2.1, Issue #36 / comment 6806748345.
// Spark prepares navigation only. Owning pillars retain authentication and final confirmation.
import { useEffect, useRef, useState } from "react";
import { ZI, ZPage } from "../ZenKit.jsx";
import { firstName } from "./common.jsx";
import { SparkSectionNav } from "./SparkNews.jsx";
import "./spark-aurora.css";

const ACTIONS = {
  ask: { title: "Ask HOWDI", icon: "msg", color: "purple", sub: "Chat & plan safely", destination: "Spark chat", description: "Continue to your existing Spark conversation. Test answers are labelled; no live paid AI is activated.", screen: "SP02" },
  shop: { title: "Find a product", icon: "bag", color: "blue", sub: "HOWDI Shop", destination: "HOWDI Shop", description: "Search the existing Shop catalogue. Shop owns product availability, prices and checkout.", area: "shop", screen: "SH02" },
  work: { title: "Find a service", icon: "tool", color: "mint", sub: "HOWDI Work", destination: "HOWDI Work", description: "Explore workers and services in Work. Describe your needs there; hiring requires Work’s own review and confirmation.", area: "work", screen: "W01" },
  learn: { title: "Find a class", icon: "cap", color: "gold", sub: "HOWDI Learn", destination: "HOWDI Learn", description: "Explore existing classes, teachers and skills. Any unavailable learning feature remains labelled preview in Learn.", area: "learn", screen: "L01" },
  ride: { title: "Prepare a ride", icon: "car", color: "blue", destination: "HOWDI Move", description: "Open Move to review availability and safety. Live matching and booking remain disabled.", area: "move", screen: "M01" },
  parcel: { title: "Send items", icon: "bag", color: "blue", destination: "HOWDI Move", description: "Explore the existing Move preview. No delivery, quote or dispatch is created here.", area: "move", screen: "M01" },
};
const PRIMARY = ["ask", "shop", "work", "learn"];
const icon = (name) => ZI[name] || ZI.spark;

function useViewport() {
  const mode = () => window.innerWidth < 600 ? "mobile" : window.innerWidth < 1000 ? "tablet" : "desktop";
  const [value, setValue] = useState(mode);
  useEffect(() => { const update = () => setValue(mode()); window.addEventListener("resize", update); return () => window.removeEventListener("resize", update); }, []);
  return value;
}

// Check both the immutable caller and the live host before using delegated navigation.
export function isCurrent(origin, live) {
  try {
  if (origin.sessionBoundary !== live.sessionBoundary || origin.authEpoch !== live.authEpoch) return false;
  if (origin.user) return Boolean(origin.sessionBoundary && origin.isLiveInstance?.() && origin.isCurrentBoundary?.(origin.sessionBoundary));
  return Boolean(origin.isLiveGuest?.());
  } catch { return false; }
}

export default function SparkAurora({ go, ctx, back, depth }) {
  // Clear private UI in the same render as a boundary change, rather than waiting for a passive effect.
  // A same-session token refresh keeps the key and therefore retains the draft.
  const scope = `${ctx.sessionBoundary || ctx.authPhase}:${ctx.authEpoch}`;
  return <SparkAuroraSession key={scope} go={go} ctx={ctx} back={back} depth={depth} />;
}

function SparkAuroraSession({ go, ctx, back, depth }) {
  const mode = useViewport();
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState(null);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const dialog = useRef(null); const closeButton = useRef(null); const opener = useRef(null);
  const input = useRef(null); const current = useRef(ctx); current.current = ctx;
  const mounted = useRef(true); const request = useRef(0);
  const name = firstName(ctx.user);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; request.current++; }; }, []);
  useEffect(() => {
    request.current++; setQuery(""); setDraft(null); setPending(null); setError(""); setBusy(false);
  }, [ctx.sessionBoundary, ctx.authEpoch]);
  useEffect(() => { const update = () => setOnline(navigator.onLine); window.addEventListener("online", update); window.addEventListener("offline", update); return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); }; }, []);
  useEffect(() => {
    if (!pending) return undefined;
    const element = dialog.current;
    element.showModal(); closeButton.current?.focus();
    return () => {
      element.close();
      const target = opener.current;
      if (target?.isConnected && !target.disabled && target.getClientRects().length) target.focus();
      else input.current?.focus();
    };
  }, [pending]);
  const prepare = (key, text = query) => {
    if (!isCurrent(ctx, current.current)) { setError("Your session is changing. Wait for sign-in to finish, then try again."); return; }
    const next = { key, query: String(text).trim().slice(0, 2000), origin: ctx };
    opener.current = document.activeElement; setError(""); setDraft(next); setPending(next);
  };
  const close = () => { request.current++; setPending(null); setBusy(false); setError(""); };
  const continueTo = async () => {
    if (busy || !pending) return;
    if (!isCurrent(pending.origin, current.current)) { setError("Your session changed. Close this draft and prepare it again."); return; }
    const action = ACTIONS[pending.key]; const generation = ++request.current;
    setBusy(true); setError("");
    try {
      if (action.area) {
        if (typeof pending.origin.openZen === "function") await pending.origin.openZen(action.area, action.screen, action.area === "shop" ? { q: pending.query } : {});
        else if (typeof pending.origin.openArea === "function") await pending.origin.openArea(action.area);
        else throw new Error(`${action.destination} cannot be opened here yet. Your request has not been submitted.`);
      } else go(action.screen, { q: pending.query });
      if (mounted.current && request.current === generation) { setPending(null); setBusy(false); }
    } catch (e) {
      if (mounted.current && request.current === generation && isCurrent(pending.origin, current.current)) { setError(e.message || "Could not open this feature. Nothing was submitted. Try again."); setBusy(false); }
    }
  };
  const submit = (e) => { e.preventDefault(); if (query.trim()) prepare("ask"); else { setError("Type a question to prepare a draft."); input.current?.focus(); } };
  const trapTab = (e) => {
    if (e.key !== "Tab") return;
    const controls = [...e.currentTarget.querySelectorAll('button:not([disabled]), input:not([disabled]), [href], [tabindex="0"]')].filter((el) => el.getClientRects().length);
    const first = controls[0]; const last = controls[controls.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  };
  const cards = () => PRIMARY.map((key) => {
    const a = ACTIONS[key];
    return <button key={key} type="button" className="action-tile" onClick={() => prepare(key)}><span className={`action-icon ${a.color}`}>{icon(a.icon)}</span><div><strong>{a.title}</strong><small>{a.sub}</small></div><span className="aurora-tile-arrow" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M7 17 17 7M7 7h10v10" /></svg></span></button>;
  });
  const composer = (mobile = false) => <form className={mobile ? "mobile-form mobile-only" : "search-input-wrap"} onSubmit={submit}>
    <span className="input-spark" aria-hidden="true">{ZI.spark}</span>
    <input ref={mobile === (mode === "mobile") ? input : undefined} value={query} maxLength={2000} onChange={(e) => setQuery(e.target.value)} aria-label="Ask Spark or search HOWDI" placeholder={mobile ? "Ask Spark anything…" : "Ask Spark or search HOWDI…"} autoComplete="off" />
    <button className={mobile ? "voice-btn" : "icon-button"} type="button" aria-label="Open Spark voice" onClick={() => go("SP03")}>{ZI.mic}</button>
    <button className={mobile ? "" : "gradient-button"} type="submit" aria-label="Prepare question">{mobile ? "→" : "Ask AI"}</button>
  </form>;
  const active = pending && ACTIONS[pending.key];
  return <div data-testid="SP01"><ZPage title="Spark" bare className={`zsp-aurora mode-${mode}`}>
    <div className={`system-line${!online ? " is-warning" : ""}`} role="status"><span className="status-msg"><span className="dot" /><span>{!online ? "You’re offline — drafts stay on this screen." : "Test preview · No live AI, bookings or payments."}</span></span><button className="tiny-link" onClick={() => ctx.openZen?.("spark", "SV01")}>Open SmartView</button><button className="tiny-link" onClick={() => go("SP06")}>Your privacy</button></div>
    <SparkSectionNav active="discover" go={go} />
    <main className="spark-view" aria-label="Spark Aurora">
      <div className="intro-line"><h1>{name ? `Hi ${name}` : "Hi there"} <span className="preview-chip">Spark preview</span></h1><div className="move-pills"><button type="button" className="primary" onClick={() => prepare("ride")}>{icon("car")} Ride</button><button type="button" onClick={() => prepare("parcel")}>{icon("bag")} Send items</button></div></div>
      {depth === 1 && ctx.hasExit && <button type="button" className="aurora-back" onClick={back}>{ZI.back} Back</button>}
      {error && !pending && <p className="aurora-error" role="alert">{error}</p>}
      <div className="spark-layout"><div className="spark-central">
        <div className="search-outer">{composer()}<div className="suggestions"><span>Try asking:</span>{[["Crochet kit", "Find a crochet starter kit", "shop"], ["AC repair", "Find an AC repair technician", "work"], ["Explain a topic", "Help me understand a topic", "ask"]].map(([label, q, key]) => <button type="button" key={label} onClick={() => { setQuery(q); prepare(key, q); }}>{label}</button>)}</div></div>
        {minimized ? <button type="button" className="aurora-restore" onClick={() => setMinimized(false)}>{ZI.spark} Show Spark concierge</button> : <section className="concierge" aria-labelledby="aurora-title">
          <div className="concierge-top"><div className="concierge-copy"><span className="eyebrow">{ZI.spark} SPARK CONCIERGE <span className="eyebrow-dot" /> YOU’RE IN CONTROL</span><h2 id="aurora-title">Ask, <span className="gradient-word">discover</span>, prepare.</h2><p>Spark prepares your requests across HOWDI. You review every detail before the owning feature can complete an action.</p></div><span className="spark-hologram" aria-hidden="true"><i className="ring ring-one" /><i className="ring ring-two" /><i className="ring ring-three" /><i className="spark-glyph">{ZI.spark}</i></span><button type="button" className="close-visual" aria-label="Minimize Spark card" onClick={() => setMinimized(true)}>{ZI.x}</button></div>
          {composer(true)}<div className="actions-grid">{cards()}</div><div className="journey-steps" aria-label="How Spark works"><span><b>01</b> Ask or discover</span><i aria-hidden="true">→</i><span><b>02</b> Review the draft</span><i aria-hidden="true">→</i><span><b>03</b> Continue safely</span></div><div className="secondary-lower"><span className="lock">{ZI.shield} Nothing is ordered, paid or sent here.</span><button onClick={() => go("SP06")}>Your privacy</button></div>
        </section>}
        <section className="mobile-only mobile-actions" aria-label="Spark shortcuts"><div className="mobile-actions-head"><b>Explore with Spark</b><small>4 smart shortcuts</small></div><div className="mobile-grid">{cards()}</div></section>
      </div><aside className="tablet-side"><span className="eyebrow">SPARK WORKFLOW</span><h3>One assistant, six pillars</h3><p>Search or ask once. Spark prepares a draft and helps you continue in the feature that owns the action.</p><div className="side-step">{ZI.search} Ask or select a quick action</div><div className="side-step">{ZI.spark} Review prepared details</div><div className="side-step">{ZI.shield} Confirm only in the owning pillar</div><p>Live AI and external actions are not enabled.</p></aside></div>
      <section className="drafts" aria-label="Prepared drafts"><div className="drafts-header"><b><span className="draft-spark">✦</span> Prepared drafts</b><small>On this screen only</small></div><div className="draft-row"><span className="draft-icon">{icon(draft ? ACTIONS[draft.key].icon : "spark")}</span><div className="text"><strong>{draft ? ACTIONS[draft.key].title : "No prepared drafts yet"}</strong><small>{draft ? draft.query || "Review before continuing. Nothing submitted." : "Ask or select a shortcut to get started."}</small></div><button type="button" disabled={!draft} onClick={() => prepare(draft.key, draft.query)}>Review</button></div></section>
      <div className="aurora-tools"><button type="button" onClick={() => go("SP02", { q: "Help me prepare a lesson" })}>Teacher help</button><button type="button" onClick={() => go("SP04")}>Snap preview</button><button type="button" onClick={() => go("SP05")}>Sample plan</button><button type="button" onClick={() => go("SP06")}>What Spark uses</button></div>
    </main>
    <dialog ref={dialog} className={`overlay${mode === "mobile" ? " is-mobile" : ""}`} aria-labelledby="aurora-dialog-title" aria-describedby="aurora-dialog-description" onKeyDown={trapTab} onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      {active && <section className="dialog"><div className="sheet-handle" aria-hidden="true" /><header className="dialog-head"><span className="dialog-icon">{icon(active.icon)}</span><div className="title-area"><span>SPARK PREPARED ACTION</span><h3 id="aurora-dialog-title">{active.title}</h3></div><button ref={closeButton} type="button" className="x" onClick={close} aria-label="Close action preview">{ZI.x}</button></header>
        <p className="aurora-flow">Ask → Prepare → Review → Continue</p><div className="dialog-info"><div className="aurora-status"><span>Status</span><strong>Draft · Not submitted</strong></div><p id="aurora-dialog-description">{active.description}</p>{pending.query && <p className="aurora-query">{pending.query}</p>}<div className="kv"><div><span>Destination</span><strong>{active.destination}</strong></div><div><span>Payment or booking</span><strong>Not initiated</strong></div></div></div><div className="safe-line">{ZI.lock}<span>Continue opens the owning feature. Its sign-in, permissions and confirmation still apply. Spark has not submitted your request.</span></div>
        {error && <p className="aurora-error" role="alert">{error}</p>}<footer className="dialog-actions"><button type="button" onClick={close}>Cancel</button><button type="button" className="primary" disabled={busy} onClick={continueTo}>{busy ? "Opening…" : `Continue to ${active.destination}`}</button></footer>
      </section>}
    </dialog>
  </ZPage></div>;
}
