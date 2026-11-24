import { useState } from "react";
import HowdiIcon from "../../components/HowdiIcon.jsx";
import { Companion, DESTINATIONS, FlowBackdrop, FounderDesktopHeader, FounderPillarDock, ICON, PILLARS } from "./FounderDesktopShell.jsx";
const DESCRIPTIONS = Object.freeze({
  Connect: ["Friends, conversations and communities", "Posts, Stories, Vibe and trusted local circles"],
  Shop: ["Handmade goods and local merchants", "Pharmacy listings remain prohibited"],
  Spark: ["Ask HOWDI", "Voice assistance, search and useful discoveries"],
  Move: ["Rides and safer travel", "Women Special stays unavailable unless an eligible driver can be verified; no fallback is offered"],
  Work: ["Find work and services", "Local skilled workers and opportunities"],
  Learn: ["Courses and learning", "Learning paths and course discovery"],
});

export default function FounderDesktopHome({ user, theme = "light", selected = [], aura = "blue", nickname = "Ask HOWDI", onThemeChange, onOpenNative, onEditPreferences, onSignOut, notice = "", onDismissNotice }) {
  const [active, setActive] = useState("Connect");
  const open = (area) => {
    const pillar = PILLARS.find((item) => DESTINATIONS[item] === area);
    if (pillar) setActive(pillar);
    onOpenNative?.(area);
  };
  return <div className={`fhv-root ${theme === "dark" ? "dark" : ""}`} data-howdi-home-source="cw2-desktop-v3">
    <FlowBackdrop/>
    <FounderDesktopHeader user={user} theme={theme} onThemeChange={onThemeChange} onOpenNative={open}/>
    <main className="fhv-content screen-home">
      <div className="fhv-home">
        <section className="fhv-home-welcome"><div><span className="fhv-eyebrow">YOUR HOWDI</span><h1>Welcome, {String(user?.name || "HOWDI member").trim().split(/\s+/)[0]}</h1><p>Your existing HOWDI areas are ready where their account and service contracts are available.</p></div><Companion small aura={aura}/></section>
        <div className="fhv-home-body">
          <section className="fhv-home-pillars"><header><div><span className="fhv-eyebrow">ALL SIX PILLARS</span><h2>Open a HOWDI area</h2></div><button type="button" className="fhv-link" onClick={() => open("profile")}>My Profile</button></header>
            <div className="fhv-home-grid">{PILLARS.map((label) => <article key={label}><div className={`fhv-pillar-icon icon-${label.toLowerCase()}`}><HowdiIcon name={ICON[label]} size={22}/></div><h3>{label}</h3><p>{DESCRIPTIONS[label][0]}. {DESCRIPTIONS[label][1]}</p><button type="button" onClick={() => open(DESTINATIONS[label])}>Open {label} <span aria-hidden="true">→</span></button></article>)}</div>
          </section>
          <aside className="fhv-home-side"><span className="fhv-eyebrow">MY HOWDI</span><h2>Account</h2><p>{user?.public_username ? `@${user.public_username}` : "Public username not set"}</p><p>Companion: {nickname || "Ask HOWDI"}</p><p>Prioritized: {selected.length ? selected.join(", ") : "Explore all six pillars"}</p><button type="button" onClick={onEditPreferences}>Edit setup preferences</button><button type="button" className="fhv-logout" onClick={onSignOut}>Sign out</button></aside>
        </div>
      </div>
    </main>
    <FounderPillarDock active={active} onOpenNative={open}/>
    {notice && <div className="fhv-notice" role="alert"><span>{notice}</span><button type="button" aria-label="Dismiss message" onClick={onDismissNotice}>×</button></div>}
  </div>;
}
