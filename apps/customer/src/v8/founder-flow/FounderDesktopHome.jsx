import { useCallback, useEffect, useRef, useState } from "react";
import HowdiIcon from "../../components/HowdiIcon.jsx";
import { Companion, DESTINATIONS, FlowBackdrop, FounderDesktopHeader, FounderPillarDock, ICON, PILLARS } from "./FounderDesktopShell.jsx";
const DESCRIPTIONS = Object.freeze({
  Connect: ["Social connections, creators and communities", "Messaging, Stories and calls"],
  Shop: ["Products, local sellers and creators", "Shopping and orders"],
  Spark: ["Contextual HOWDI assistant", "Navigation and action guidance"],
  Move: ["Mobility, rides and transport", "Parcel journeys and delivery"],
  Work: ["Local workers and services", "Professional opportunities, jobs and bookings"],
  Learn: ["Education, courses and schools", "Skills, assessments and opportunities"],
});

export default function FounderDesktopHome({ user, theme = "light", selected = [], aura = "blue", nickname = "Ask HOWDI", onThemeChange, onOpenNative, onEditPreferences, onSignOut, notice = "", onDismissNotice }) {
  const [active, setActive] = useState("");
  useEffect(() => {
    const resolved = theme === "dark" ? "dark" : "light";
    try {
      document.documentElement.setAttribute("data-theme", resolved);
      const prev = JSON.parse(localStorage.getItem("howdi_v8_prefs") || "{}");
      localStorage.setItem("howdi_v8_prefs", JSON.stringify({ ...prev, theme: resolved }));
    } catch {}
  }, [theme]);
  const rootRef = useRef(null);
  const open = (area) => {
    const pillar = PILLARS.find((item) => DESTINATIONS[item] === area);
    if (pillar) setActive(pillar);
    onOpenNative?.(area);
  };
  const handleRemoteNavigation = useCallback((event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape") {
      if (notice && typeof onDismissNotice === "function") {
        event.preventDefault();
        onDismissNotice();
      }
      return;
    }
    const directions = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const direction = directions[event.key];
    if (!direction) return;
    const target = event.target;
    if (target?.matches?.("input, textarea, select, video, audio, [role='slider'], [contenteditable='true']") || target?.closest?.("input, textarea, select, video, audio, [role='slider'], [contenteditable='true']")) return;
    const root = rootRef.current;
    const candidates = [...(root?.querySelectorAll("button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex='-1'])") || [])]
      .filter(item => item.getClientRects().length && getComputedStyle(item).visibility !== "hidden");
    if (!candidates.length) return;
    const currentIndex = candidates.indexOf(document.activeElement);
    if (currentIndex < 0) { event.preventDefault(); candidates[0].focus({ preventScroll: true }); return; }
    const current = candidates[currentIndex].getBoundingClientRect();
    const cx = current.left + current.width / 2; const cy = current.top + current.height / 2;
    let best = null; let bestScore = Infinity;
    for (const candidate of candidates) {
      if (candidate === document.activeElement) continue;
      const rect = candidate.getBoundingClientRect(); const dx = rect.left + rect.width / 2 - cx; const dy = rect.top + rect.height / 2 - cy;
      const forward = dx * direction[0] + dy * direction[1];
      if (forward <= 1) continue;
      const cross = Math.abs(dx * direction[1] - dy * direction[0]);
      const score = forward + cross * 1.65;
      if (score < bestScore) { best = candidate; bestScore = score; }
    }
    if (best) { event.preventDefault(); best.focus({ preventScroll: true }); }
  }, [notice, onDismissNotice]);

  useEffect(() => {
    window.addEventListener("keydown", handleRemoteNavigation);
    return () => window.removeEventListener("keydown", handleRemoteNavigation);
  }, [handleRemoteNavigation]);

  return <div ref={rootRef} onKeyDown={handleRemoteNavigation} className={`fhv-root fhv-workspace ${theme === "dark" ? "dark" : ""}`} data-howdi-home-source="cw2-desktop-v3">
    <FlowBackdrop/>
    <FounderDesktopHeader user={user} theme={theme} onThemeChange={onThemeChange} onOpenNative={open}/>
    <main className="fhv-content screen-home">
      <div className="fhv-home">
        <section className="fhv-home-welcome"><div><span className="fhv-eyebrow">One identity. Many opportunities.</span><h1>Welcome, {String(user?.name || "HOWDI member").trim().split(/\s+/)[0]}</h1><p>Your existing HOWDI areas are ready where their account and service contracts are available.</p></div><Companion small aura={aura}/></section>
        <div className="fhv-home-body">
          <section className="fhv-home-pillars"><header><div><span className="fhv-eyebrow">ALL SIX PILLARS</span><h2>Open a HOWDI area</h2></div><button type="button" className="fhv-link" onClick={() => open("profile")}>My Profile</button></header>
            <div className="fhv-home-grid">{PILLARS.map((label) => <article key={label}><div className={`fhv-pillar-icon icon-${label.toLowerCase()}`}><HowdiIcon name={ICON[label]} size={22}/></div><h3>{label}</h3><p>{DESCRIPTIONS[label][0]}. {DESCRIPTIONS[label][1]}</p><button type="button" onClick={() => open(DESTINATIONS[label])}>Open {label} <span aria-hidden="true">→</span></button></article>)}</div>
          </section>
          <aside className="fhv-home-side"><span className="fhv-eyebrow">MY HOWDI</span><h2>Account</h2><p>{user?.public_username && user.public_username !== "undefined" && user.public_username !== "null" ? `@${String(user.public_username).replace(/^@/, "")}` : "Public username not set"}</p><p>Companion: {nickname || "Ask HOWDI"}</p><p>Prioritized: {selected.length ? selected.join(", ") : "Explore all six pillars"}</p><button type="button" onClick={onEditPreferences}>Edit setup preferences</button><button type="button" className="fhv-logout" onClick={onSignOut}>Sign out</button></aside>
        </div>
      </div>
    </main>
    <FounderPillarDock active={active} onOpenNative={open}/>
    {notice && <div className="fhv-notice" role="alert"><span>{notice}</span><button type="button" aria-label="Dismiss message" onClick={onDismissNotice}>×</button></div>}
  </div>;
}
